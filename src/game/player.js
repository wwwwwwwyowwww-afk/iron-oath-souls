import { clamp, lerp, lerpAngle, mat4, normalizeAngle, smoothstep, vec3 } from '../engine/math.js';
import { buildGreatswordGeometry, buildKnightParts, buildShadowDiscGeometry } from '../engine/mesh.js';
import { COMBAT_MOVES, DT_ARMORS, DT_WEAPONS, computeDerivedStats } from './data.js';
import { RESPAWN_POS } from './world.js';

export class PlayerKnight {
  constructor(renderer, saveManager, audio, particles, trail, events) {
    this.renderer = renderer;
    this.saveManager = saveManager;
    this.audio = audio;
    this.particles = particles;
    this.trail = trail;
    this.events = events;

    this.pos = vec3.create(RESPAWN_POS[0], 0, RESPAWN_POS[2]);
    this.yaw = Math.PI; // Facing North (-Z) toward Fog Wall & Boss Arena
    this.vel = vec3.create(0, 0, 0);
    this.radius = 0.45;
    this.lastSafeGround = vec3.create(RESPAWN_POS[0], 0, RESPAWN_POS[2]);
    this._safeGroundTimer = 0;

    // Combat state machine: Idle, Attacking, Dodging, Healing, HitReact, Resting, Traversing, Dead
    this.state = 'Idle';
    this.stateTime = 0;
    this.comboIndex = 0;
    this.currentMove = null;
    this.bufferedAction = null;
    this.hitActors = new Set();
    this.invulnerable = false;
    this.hyperArmor = false;
    this.healAppliedThisCast = false;

    // Roll & traverse vectors
    this.rollDir = vec3.create(0, 0, -1);
    this.traverseStart = vec3.create();
    this.traverseEnd = vec3.create();

    // Stats
    this.flasks = 5;
    this.maxFlasks = 5;
    this.flaskHealAmount = 450;
    this.staminaRegenDelay = 0;

    // Visual meshes
    this.shadowMesh = renderer.uploadMesh(buildShadowDiscGeometry());
    this.weaponMesh = null;
    this.knightMeshes = null;
    this.bladeBaseWorld = vec3.create();
    this.bladeTipWorld = vec3.create();
    this._walkCycle = 0;
    this._flashRedTimer = 0;

    this.reloadEquipmentAndStats(true);
  }

  reloadEquipmentAndStats(refillVitals = false) {
    const s = this.saveManager.data;
    this.weapon = DT_WEAPONS[s.equippedWeaponId] || DT_WEAPONS.Weapon_IronGreatsword;
    this.armor = DT_ARMORS[s.equippedArmorId] || DT_ARMORS.Armor_KnightPlate;

    const derived = computeDerivedStats(s.vigor, s.endurance, s.strength);
    this.maxHP = derived.maxHP;
    this.maxStamina = derived.maxStamina;
    this.strengthBonus = derived.strengthBonus;

    if (refillVitals) {
      this.hp = this.maxHP;
      this.stamina = this.maxStamina;
      this.flasks = this.maxFlasks;
    } else {
      this.hp = clamp(this.hp, 1, this.maxHP);
      this.stamina = clamp(this.stamina, 0, this.maxStamina);
    }

    // Rebuild 3D meshes to match armor & sword
    const parts = buildKnightParts(this.armor.style);
    this.knightMeshes = {
      torso: this.renderer.uploadMesh(parts.torso),
      head: this.renderer.uploadMesh(parts.head),
      cape: this.renderer.uploadMesh(parts.cape),
      arm: this.renderer.uploadMesh(parts.arm),
      thigh: this.renderer.uploadMesh(parts.thigh),
      shin: this.renderer.uploadMesh(parts.shin)
    };
    this.weaponMesh = this.renderer.uploadMesh(
      buildGreatswordGeometry(this.weapon.style, this.weapon.bladeLength)
    );

    this.events.onStatsUpdate?.();
  }

  restoreAll() {
    this.hp = this.maxHP;
    this.stamina = this.maxStamina;
    this.flasks = this.maxFlasks;
    this.staminaRegenDelay = 0;
    this.invulnerable = false;
    this.hyperArmor = false;
    this.bufferedAction = null;
    this.comboIndex = 0;
    this.events.onStatsUpdate?.();
  }

  respawnAtBonfire() {
    vec3.set(this.pos, RESPAWN_POS[0], 0, RESPAWN_POS[2]);
    vec3.copy(this.lastSafeGround, this.pos);
    this.yaw = Math.PI;
    this.state = 'Idle';
    this.stateTime = 0;
    this.trail.clear();
    this.restoreAll();
  }

  tryConsumeStamina(cost) {
    if (this.stamina <= 0.5) return false;
    this.stamina = Math.max(0, this.stamina - cost);
    this.staminaRegenDelay = 0.80;
    this.events.onStatsUpdate?.();
    return true;
  }

  getBladeMidPoint() {
    return [
      (this.bladeBaseWorld[0] + this.bladeTipWorld[0]) * 0.5,
      (this.bladeBaseWorld[1] + this.bladeTipWorld[1]) * 0.5,
      (this.bladeBaseWorld[2] + this.bladeTipWorld[2]) * 0.5
    ];
  }

  handleCombatInput(action, inputDir, lockOnTarget) {
    if (this.state === 'Dead' || this.state === 'HitReact' || this.state === 'Resting' || this.state === 'Traversing') {
      return;
    }
    if (this.state === 'Idle') {
      this._executeAction(action, inputDir, lockOnTarget);
      return;
    }
    // Input buffering during Attacking or Dodging
    if (this.state === 'Attacking' || this.state === 'Dodging') {
      if (this._isBufferOpen()) {
        this.bufferedAction = action;
      }
    }
  }

  _isBufferOpen() {
    if (this.state === 'Attacking' && this.currentMove) {
      return this.stateTime >= this.currentMove.bufferStart && this.stateTime <= this.currentMove.bufferEnd;
    }
    if (this.state === 'Dodging') {
      return this.stateTime >= this.armor.rollDuration * 0.42 && this.stateTime <= this.armor.rollDuration * 0.92;
    }
    return false;
  }

  _executeAction(action, inputDir, lockOnTarget) {
    this.bufferedAction = null;

    if (action === 'Dodge') {
      if (!this.tryConsumeStamina(20)) return;
      this.comboIndex = 0;
      this.state = 'Dodging';
      this.stateTime = 0;
      this._rollDustLaunch = false;
      this._rollDustLand = false;
      this.trail.clear();
      this.hyperArmor = false;
      if (Math.hypot(inputDir[0], inputDir[2]) > 0.1) {
        vec3.normalize(this.rollDir, [inputDir[0], 0, inputDir[2]]);
        this.yaw = Math.atan2(this.rollDir[0], this.rollDir[2]);
      } else {
        vec3.set(this.rollDir, Math.sin(this.yaw), 0, Math.cos(this.yaw));
      }
      this.audio.playDodge(false);
      return;
    }

    if (action === 'Heal') {
      if (this.flasks <= 0) {
        // Empty flask rattle animation penalty
        this.state = 'Healing';
        this.stateTime = 0;
        this.healAppliedThisCast = true;
        this.comboIndex = 0;
        return;
      }
      this.state = 'Healing';
      this.stateTime = 0;
      this.healAppliedThisCast = false;
      this.comboIndex = 0;
      this.hyperArmor = false;
      this.trail.clear();
      return;
    }

    if (action === 'LightAttack' || action === 'HeavyAttack') {
      let move;
      if (action === 'HeavyAttack') {
        move = COMBAT_MOVES.heavy;
        this.comboIndex = 0;
      } else {
        const keys = ['light1', 'light2', 'light3'];
        move = COMBAT_MOVES[keys[this.comboIndex]];
      }

      const cost = move.stamina * this.weapon.staminaCostMult;
      if (!this.tryConsumeStamina(cost)) return;

      if (action === 'LightAttack') {
        this.comboIndex = (this.comboIndex + 1) % 3;
      }

      // Snap/aim toward lock-on target or player input direction
      if (lockOnTarget && lockOnTarget.state !== 'Dead') {
        const dx = lockOnTarget.pos[0] - this.pos[0];
        const dz = lockOnTarget.pos[2] - this.pos[2];
        this.yaw = Math.atan2(dx, dz);
      } else if (Math.hypot(inputDir[0], inputDir[2]) > 0.1) {
        this.yaw = Math.atan2(inputDir[0], inputDir[2]);
      }

      this.state = 'Attacking';
      this.stateTime = 0;
      this.currentMove = move;
      this.hitActors.clear();
      this.invulnerable = false;
      this.audio.playSwing(action === 'HeavyAttack' || move === COMBAT_MOVES.light3);
    }
  }

  startTraverseFogWall(targetZ = 14.5) {
    this.state = 'Traversing';
    this.stateTime = 0;
    this.invulnerable = true;
    this.yaw = Math.PI;
    vec3.copy(this.traverseStart, this.pos);
    vec3.set(this.traverseEnd, 0, 0, targetZ);
    this.audio.playFogWall();
  }

  takeDamage(rawAmount, attackerPos, poiseDmg = 30) {
    if (this.state === 'Dead' || this.state === 'Resting' || this.state === 'Traversing') return false;

    if (this.invulnerable) {
      // Perfect i-frame dodge!
      if (!this._perfectDodgedThisRoll) {
        this._perfectDodgedThisRoll = true;
        this.saveManager.data.stats.perfectDodges += 1;
        this.audio.playDodge(true);
        this.particles.spawnIframeGlint(this.pos);
        this.events.onPerfectDodge?.();
      }
      return false;
    }

    const dmg = Math.max(8, Math.round(rawAmount * (1 - this.armor.damageReduction)));
    this.hp = Math.max(0, this.hp - dmg);
    this._flashRedTimer = 0.16;
    this.audio.playPlayerHit();

    // Knockback vector away from attacker
    const kx = this.pos[0] - attackerPos[0];
    const kz = this.pos[2] - attackerPos[2];
    const kl = Math.hypot(kx, kz) || 1;
    const hitNormal = [kx / kl, 0.3, kz / kl];
    this.particles.spawnHitSparks([this.pos[0], 1.15, this.pos[2]], hitNormal, 24, [0.95, 0.22, 0.12]);

    this.events.onStatsUpdate?.();
    this.events.onCameraShake?.(1.1);

    if (this.hp <= 0) {
      this.state = 'Dead';
      this.stateTime = 0;
      this.invulnerable = false;
      this.hyperArmor = false;
      this.trail.clear();
      this.events.onPlayerDied?.();
      return true;
    }

    // HyperArmor resists interruption (takes damage but finishes swing!)
    if (!this.hyperArmor) {
      this.state = 'HitReact';
      this.stateTime = 0;
      this.comboIndex = 0;
      this.bufferedAction = null;
      this.trail.clear();
      // Slight knockback
      this.pos[0] += (kx / kl) * 0.55;
      this.pos[2] += (kz / kl) * 0.55;
    }
    return true;
  }

  getAttackDamage() {
    const move = this.currentMove || COMBAT_MOVES.light1;
    return Math.round((this.weapon.baseDamage + this.strengthBonus * this.weapon.strengthScaling) * move.dmgMult);
  }

  getPoiseDamage() {
    const move = this.currentMove || COMBAT_MOVES.light1;
    return move.poiseDamage * this.weapon.poiseDamageBonus;
  }

  isWeaponActive() {
    return this.state === 'Attacking' && this.currentMove &&
      this.stateTime >= this.currentMove.startup && this.stateTime <= this.currentMove.activeEnd;
  }

  update(dt, realDt, inputDir, lockOnTarget, world) {
    if (this._flashRedTimer > 0) this._flashRedTimer -= realDt;

    // Record safe ground position every 0.4s for Soul Orb drop
    this._safeGroundTimer += dt;
    if (this._safeGroundTimer >= 0.4 && this.state !== 'Dead' && this.state !== 'Traversing') {
      this._safeGroundTimer = 0;
      vec3.copy(this.lastSafeGround, this.pos);
    }

    // Stamina regeneration
    if (this.state === 'Idle' || this.state === 'Healing' || this.state === 'Resting') {
      if (this.staminaRegenDelay > 0) {
        this.staminaRegenDelay -= dt;
      } else if (this.stamina < this.maxStamina) {
        this.stamina = Math.min(this.maxStamina, this.stamina + 38 * dt);
        this.events.onStatsUpdate?.();
      }
    }

    // Ambient sword fire embers (Obsidian / Cinder greatsword)
    if (this.weapon.ambientFire && this.state !== 'Dead' && Math.random() < realDt * 34) {
      const t = Math.random();
      const px = lerp(this.bladeBaseWorld[0], this.bladeTipWorld[0], t);
      const py = lerp(this.bladeBaseWorld[1], this.bladeTipWorld[1], t);
      const pz = lerp(this.bladeBaseWorld[2], this.bladeTipWorld[2], t);
      this.particles.spawnFireEmber([px, py, pz], 0.08, this.weapon.trailColor, 1.5, 0.14);
    }

    this.stateTime += dt;

    if (this.state === 'Idle') {
      this.invulnerable = false;
      this.hyperArmor = false;
      this._perfectDodgedThisRoll = false;
      const moveLen = Math.hypot(inputDir[0], inputDir[2]);
      if (moveLen > 0.05) {
        const spd = this.armor.moveSpeed * (lockOnTarget ? 0.88 : 1.0);
        this.pos[0] += inputDir[0] * spd * dt;
        this.pos[2] += inputDir[2] * spd * dt;
        this._walkCycle += dt * (lockOnTarget ? 9.0 : 10.5);

        if (lockOnTarget && lockOnTarget.state !== 'Dead') {
          const targetYaw = Math.atan2(lockOnTarget.pos[0] - this.pos[0], lockOnTarget.pos[2] - this.pos[2]);
          this.yaw = lerpAngle(this.yaw, targetYaw, clamp(dt * 12, 0, 1));
        } else {
          const targetYaw = Math.atan2(inputDir[0], inputDir[2]);
          this.yaw = lerpAngle(this.yaw, targetYaw, clamp(dt * 12, 0, 1));
        }
      } else {
        if (lockOnTarget && lockOnTarget.state !== 'Dead') {
          const targetYaw = Math.atan2(lockOnTarget.pos[0] - this.pos[0], lockOnTarget.pos[2] - this.pos[2]);
          this.yaw = lerpAngle(this.yaw, targetYaw, clamp(dt * 10, 0, 1));
        }
      }
    } else if (this.state === 'Dodging') {
      const dur = this.armor.rollDuration;
      this.invulnerable = this.stateTime >= this.armor.iframeStart && this.stateTime <= this.armor.iframeEnd;

      const normT = clamp(this.stateTime / dur, 0, 1);
      const isHeavy = this.armor.style === 'heavy';
      if (!this._rollDustLaunch && normT >= 0.14) {
        this._rollDustLaunch = true;
        this.particles.spawnRollDust(this.pos, isHeavy ? 14 : 9, isHeavy);
      }
      if (!this._rollDustLand && normT >= 0.70) {
        this._rollDustLand = true;
        this.particles.spawnRollDust(this.pos, isHeavy ? 18 : 10, isHeavy);
      }

      // 3-phase forward burst curve: dive impulse -> shoulder glide -> foot-plant deceleration
      const speedCurve = normT < 0.22 ? 1.38 : normT < 0.72 ? 1.15 : 0.24;
      const rollSpeed = (this.armor.rollDistance / dur) * speedCurve;
      this.pos[0] += this.rollDir[0] * rollSpeed * dt;
      this.pos[2] += this.rollDir[2] * rollSpeed * dt;

      if (this.bufferedAction && this.stateTime >= dur * 0.86) {
        this.invulnerable = false;
        this._executeAction(this.bufferedAction, inputDir, lockOnTarget);
      } else if (this.stateTime >= dur) {
        this.invulnerable = false;
        this.state = 'Idle';
        this.stateTime = 0;
      }
    } else if (this.state === 'Attacking') {
      const m = this.currentMove;
      this.hyperArmor = m.hyperArmor && this.stateTime >= m.startup * 0.55 && this.stateTime <= m.activeEnd + 0.12;

      // Forward lunge during swing startup -> active
      if (this.stateTime >= m.startup * 0.35 && this.stateTime <= m.activeEnd) {
        const lungeSpd = m.stepDist / Math.max(0.1, m.activeEnd - m.startup * 0.35);
        this.pos[0] += Math.sin(this.yaw) * lungeSpd * dt;
        this.pos[2] += Math.cos(this.yaw) * lungeSpd * dt;
      }

      // Sword ribbon trail active window (slightly wider than hitbox trace)
      if (this.stateTime >= m.startup - 0.05 && this.stateTime <= m.activeEnd + 0.05) {
        this.trail.addSample(this.bladeBaseWorld, this.bladeTipWorld, this.weapon.trailColor, 0.20);
        if (this.weapon.trailEmberRate > 0 && Math.random() < realDt * this.weapon.trailEmberRate) {
          this.particles.spawnFireEmber(this.bladeTipWorld, 0.12, this.weapon.trailColor, 1.8, 0.15);
        }
      }

      // Consume buffered action right at buffer window end
      if (this.bufferedAction && this.stateTime >= m.bufferEnd) {
        this.hyperArmor = false;
        this._executeAction(this.bufferedAction, inputDir, lockOnTarget);
      } else if (this.stateTime >= m.total) {
        this.hyperArmor = false;
        this.comboIndex = 0;
        this.state = 'Idle';
        this.stateTime = 0;
      }
    } else if (this.state === 'Healing') {
      const healWalk = this.armor.moveSpeed * 0.35; // 35% slow walk!
      this.pos[0] += inputDir[0] * healWalk * dt;
      this.pos[2] += inputDir[2] * healWalk * dt;
      this._walkCycle += dt * 4.5;

      // AN_ApplyHeal at 0.65s gulp frame
      if (!this.healAppliedThisCast && this.stateTime >= 0.65) {
        this.healAppliedThisCast = true;
        if (this.flasks > 0) {
          this.flasks -= 1;
          this.hp = Math.min(this.maxHP, this.hp + this.flaskHealAmount);
          this.audio.playHeal();
          this.particles.spawnHealMist(this.pos);
          this.events.onStatsUpdate?.();
        }
      }

      if (this.stateTime >= 1.25) {
        this.state = 'Idle';
        this.stateTime = 0;
      }
    } else if (this.state === 'HitReact') {
      if (this.stateTime >= 0.42) {
        this.state = 'Idle';
        this.stateTime = 0;
      }
    } else if (this.state === 'Traversing') {
      const t = clamp(this.stateTime / 0.95, 0, 1);
      this.pos[0] = lerp(this.traverseStart[0], this.traverseEnd[0], t);
      this.pos[2] = lerp(this.traverseStart[2], this.traverseEnd[2], t);
      this._walkCycle += dt * 6.5;
      if (t >= 1) {
        this.invulnerable = false;
        this.state = 'Idle';
        this.stateTime = 0;
        this.events.onFogWallTraversed?.();
      }
    }

    if (this.state !== 'Traversing') {
      world.resolveMovementCollision(this.pos, this.radius, world.fightActive);
    }

    // Update sword world socket positions immediately (even before draw)
    this._computeTransforms(false);
  }

  _computeTransforms(renderMeshes = false) {
    const r = this.renderer;
    const isMoving = this.state === 'Idle' || this.state === 'Healing' || this.state === 'Traversing';
    const speedMag = isMoving ? 1 : 0;

    let bodyY = 0.88;
    let bodyPitch = 0;
    let bodyRoll = 0;
    let torsoYaw = 0;
    let headPitch = 0;
    let rArmPitch = -0.55;
    let rArmYaw = 0.15;
    let rArmRoll = 0.15;
    let lArmPitch = -0.65;
    let lArmRoll = -0.25;
    let swordPitch = 0.55;
    let swordRoll = -0.35;
    let swordYaw = 0;
    let capeFlap = 0.14 + Math.abs(Math.sin(this._walkCycle * 0.5)) * 0.18 * speedMag;

    // Articulated leg joint defaults (positive hip = forward, negative knee = bend backward)
    const walkWave = Math.sin(this._walkCycle);
    let rHipPitch = walkWave * 0.52 * speedMag;
    let lHipPitch = -walkWave * 0.52 * speedMag;
    let rKneePitch = speedMag > 0 ? -Math.max(0.08, -walkWave * 0.65 + 0.15) : 0;
    let lKneePitch = speedMag > 0 ? -Math.max(0.08, walkWave * 0.65 + 0.15) : 0;

    if (this.state === 'Dodging') {
      const t = clamp(this.stateTime / this.armor.rollDuration, 0, 1);
      const isHeavy = this.armor.style === 'heavy';
      const isLight = this.armor.style === 'light';

      if (t < 0.24) {
        // Phase 1: Crouch dive & shoulder tuck (brace hand forward toward ground, knees bent tight)
        const f = smoothstep(0, 0.24, t);
        bodyY = lerp(0.88, isHeavy ? 0.42 : 0.46, f);
        bodyPitch = lerp(0, -1.18, f); // tilt head/chest FORWARD toward ground
        bodyRoll = lerp(0, 0.44, f);   // tuck right shoulder diagonally into roll
        headPitch = lerp(0, -0.52, f); // chin tucked cleanly to chest
        rHipPitch = lerp(0, 2.05, f);  // thighs tuck tight up toward chest in torso-local space
        lHipPitch = lerp(0, 1.80, f);
        rKneePitch = lerp(0, -1.75, f);
        lKneePitch = lerp(0, -1.55, f);
        lArmPitch = lerp(-0.65, 2.05, f); // reaches forward-down toward floor to brace
        lArmRoll = lerp(-0.25, 0.30, f);
        rArmPitch = lerp(-0.55, 0.65, f); // keep sword tucked safely back relative to dive
        swordPitch = lerp(0.55, 0.98, f);
        swordRoll = lerp(-0.35, -1.05, f);
        capeFlap = lerp(0.14, 0.85, f);
      } else if (t < 0.72) {
        // Phase 2: Diagonal shoulder-tuck somersault inversion
        const f = (t - 0.24) / 0.48;
        const spinEase = smoothstep(0, 1, f);
        const arcBoost = isHeavy ? 0.14 : (isLight ? 0.24 : 0.20);
        bodyY = (isHeavy ? 0.42 : 0.46) + Math.sin(f * Math.PI) * arcBoost;
        bodyPitch = lerp(-1.18, -5.12, spinEase);
        bodyRoll = lerp(0.44, -0.24, f);
        headPitch = -0.58;
        rHipPitch = 2.25;
        lHipPitch = 2.25;
        rKneePitch = -2.05;
        lKneePitch = -2.05;
        lArmPitch = lerp(2.05, 1.45, f);
        lArmRoll = lerp(0.30, 0.10, f);
        rArmPitch = 0.65;
        swordPitch = 1.05;
        swordRoll = -1.10;
        capeFlap = 1.25;
      } else {
        // Phase 3: Lead foot plant, unfurl & rise back into guard stance
        const f = smoothstep(0.72, 1.0, t);
        bodyY = lerp(isHeavy ? 0.42 : 0.46, 0.88, f);
        bodyPitch = lerp(-5.12, -Math.PI * 2, f);
        bodyRoll = lerp(-0.24, 0, f);
        headPitch = lerp(-0.58, 0, f);
        rHipPitch = lerp(1.55, 0, f);
        lHipPitch = lerp(0.65, 0, f);
        rKneePitch = lerp(-1.75, 0, f);
        lKneePitch = lerp(-0.85, 0, f);
        lArmPitch = lerp(1.45, -0.65, f);
        lArmRoll = lerp(0.10, -0.25, f);
        rArmPitch = lerp(0.65, -0.55, f);
        swordPitch = lerp(1.05, 0.55, f);
        swordRoll = lerp(-1.10, -0.35, f);
        capeFlap = lerp(1.15, 0.16, f);
      }
    } else if (this.state === 'Attacking' && this.currentMove) {
      const m = this.currentMove;
      const t = this.stateTime;
      if (m === COMBAT_MOVES.light1) {
        if (t < m.startup) {
          const f = t / m.startup;
          torsoYaw = lerp(0, -0.85, f);
          rArmPitch = lerp(-0.55, -1.25, f);
          rArmYaw = lerp(0.15, -0.95, f);
          swordRoll = -1.2;
          rHipPitch = lerp(0, 0.35, f);
          rKneePitch = lerp(0, -0.45, f);
        } else if (t < m.activeEnd) {
          const f = (t - m.startup) / (m.activeEnd - m.startup);
          torsoYaw = lerp(-0.85, 0.95, f);
          rArmPitch = lerp(-1.25, -0.95, f);
          rArmYaw = lerp(-0.95, 1.05, f);
          swordPitch = 1.35;
          swordRoll = -1.45;
          rHipPitch = 0.45;
          lHipPitch = -0.35;
          rKneePitch = -0.55;
        } else {
          const f = (t - m.activeEnd) / (m.total - m.activeEnd);
          torsoYaw = lerp(0.95, 0, f);
          rArmPitch = lerp(-0.95, -0.55, f);
          rArmYaw = lerp(1.05, 0.15, f);
          swordPitch = lerp(1.35, 0.55, f);
          swordRoll = lerp(-1.45, -0.35, f);
          rHipPitch = lerp(0.45, 0, f);
          lHipPitch = lerp(-0.35, 0, f);
          rKneePitch = lerp(-0.55, 0, f);
        }
      } else if (m === COMBAT_MOVES.light2) {
        if (t < m.startup) {
          const f = t / m.startup;
          torsoYaw = lerp(0.4, 0.95, f);
          rArmPitch = lerp(-0.55, -1.15, f);
          rArmYaw = lerp(0.15, 0.95, f);
          swordPitch = 1.15;
          swordRoll = 1.25;
        } else if (t < m.activeEnd) {
          const f = (t - m.startup) / (m.activeEnd - m.startup);
          torsoYaw = lerp(0.95, -0.95, f);
          rArmPitch = lerp(-1.15, -1.10, f);
          rArmYaw = lerp(0.95, -1.05, f);
          swordPitch = 1.35;
          swordRoll = 1.45;
          lHipPitch = 0.42;
          rHipPitch = -0.32;
          lKneePitch = -0.50;
        } else {
          const f = (t - m.activeEnd) / (m.total - m.activeEnd);
          torsoYaw = lerp(-0.95, 0, f);
          rArmPitch = lerp(-1.10, -0.55, f);
          rArmYaw = lerp(-1.05, 0.15, f);
          swordPitch = lerp(1.35, 0.55, f);
          swordRoll = lerp(1.45, -0.35, f);
          lHipPitch = lerp(0.42, 0, f);
          rHipPitch = lerp(-0.32, 0, f);
          lKneePitch = lerp(-0.50, 0, f);
        }
      } else {
        // Overhead heavy slam (light3 or heavy)
        if (t < m.startup) {
          const f = t / m.startup;
          bodyPitch = lerp(0, 0.20, f);
          rArmPitch = lerp(0.55, 3.35, f);
          lArmPitch = lerp(0.55, 3.20, f);
          swordPitch = lerp(0.55, 0.25, f);
          swordRoll = 0;
        } else if (t < m.activeEnd) {
          const f = (t - m.startup) / (m.activeEnd - m.startup);
          bodyPitch = lerp(0.20, -0.35, f);
          rArmPitch = lerp(3.35, 0.45, f);
          lArmPitch = lerp(3.20, 0.35, f);
          swordPitch = lerp(0.25, 1.45, f);
          swordRoll = 0;
          rHipPitch = 0.55;
          rKneePitch = -0.68;
          lHipPitch = -0.38;
        } else {
          const f = (t - m.activeEnd) / (m.total - m.activeEnd);
          bodyPitch = lerp(-0.35, 0, f);
          rArmPitch = lerp(0.45, -0.55, f);
          lArmPitch = lerp(0.35, -0.65, f);
          swordPitch = lerp(1.45, 0.55, f);
          swordRoll = lerp(0, -0.35, f);
          rHipPitch = lerp(0.55, 0, f);
          rKneePitch = lerp(-0.68, 0, f);
          lHipPitch = lerp(-0.38, 0, f);
        }
      }
    } else if (this.state === 'Healing') {
      const f = Math.sin(clamp(this.stateTime / 1.25, 0, 1) * Math.PI);
      lArmPitch = lerp(-0.65, 1.65, f);
      lArmRoll = lerp(-0.25, 0.45, f);
    } else if (this.state === 'HitReact') {
      bodyPitch = 0.28;
      rArmPitch = -0.2;
      rKneePitch = -0.3;
    } else if (this.state === 'Resting') {
      // Single-knee knight kneel by the Bonfire
      bodyY = 0.52;
      bodyPitch = -0.18;
      rHipPitch = 1.20;
      rKneePitch = -1.65;
      lHipPitch = 0.15;
      lKneePitch = -1.55;
      rArmPitch = 0.10;
      swordPitch = 0.95;
    } else if (this.state === 'Dead') {
      const f = clamp(this.stateTime / 0.8, 0, 1);
      bodyY = lerp(0.88, 0.22, f);
      bodyPitch = lerp(0, 1.48, f);
      rArmPitch = lerp(-0.55, 0.3, f);
    }

    // Root transform
    const root = mat4.create();
    mat4.translate(root, root, [this.pos[0], bodyY, this.pos[2]]);
    mat4.rotateY(root, root, this.yaw);
    mat4.rotateX(root, root, bodyPitch);
    mat4.rotateZ(root, root, bodyRoll);

    // Torso
    const torsoMat = mat4.create();
    mat4.copy(torsoMat, root);
    mat4.rotateY(torsoMat, torsoMat, torsoYaw);

    // Head
    const headMat = mat4.create();
    mat4.copy(headMat, torsoMat);
    mat4.translate(headMat, headMat, [0, 0.50, 0]);
    if (headPitch !== 0) mat4.rotateX(headMat, headMat, headPitch);

    // Cape
    const capeMat = mat4.create();
    mat4.copy(capeMat, torsoMat);
    mat4.translate(capeMat, capeMat, [0, 0.44, -0.17]);
    mat4.rotateX(capeMat, capeMat, -capeFlap);

    // Right Arm (Note: local +X is character's left, -X is character's right!)
    const rArmMat = mat4.create();
    mat4.copy(rArmMat, torsoMat);
    mat4.translate(rArmMat, rArmMat, [-0.30, 0.38, 0]);
    mat4.rotateY(rArmMat, rArmMat, rArmYaw);
    mat4.rotateX(rArmMat, rArmMat, rArmPitch);
    mat4.rotateZ(rArmMat, rArmMat, rArmRoll);

    // Left Arm
    const lArmMat = mat4.create();
    mat4.copy(lArmMat, torsoMat);
    mat4.translate(lArmMat, lArmMat, [0.30, 0.38, 0]);
    mat4.rotateX(lArmMat, lArmMat, lArmPitch);
    mat4.rotateZ(lArmMat, lArmMat, lArmRoll);

    // Weapon attached to Right Hand (y = -0.38 in rArm local space)
    const weapMat = mat4.create();
    mat4.copy(weapMat, rArmMat);
    mat4.translate(weapMat, weapMat, [0, -0.38, 0.04]);
    mat4.rotateY(weapMat, weapMat, swordYaw);
    mat4.rotateX(weapMat, weapMat, swordPitch);
    mat4.rotateZ(weapMat, weapMat, swordRoll);

    // Update exact world Blade_Base & Blade_Tip sockets!
    mat4.transformPoint(this.bladeBaseWorld, weapMat, [0, 0.08, 0]);
    mat4.transformPoint(this.bladeTipWorld, weapMat, [0, this.weapon.bladeLength, 0]);

    if (!renderMeshes) return;

    // Articulated Thighs & Shins
    const rThighMat = mat4.create();
    mat4.copy(rThighMat, root);
    mat4.translate(rThighMat, rThighMat, [-0.14, 0, 0]);
    mat4.rotateX(rThighMat, rThighMat, rHipPitch);

    const rShinMat = mat4.create();
    mat4.copy(rShinMat, rThighMat);
    mat4.translate(rShinMat, rShinMat, [0, -0.42, 0]);
    mat4.rotateX(rShinMat, rShinMat, rKneePitch);

    const lThighMat = mat4.create();
    mat4.copy(lThighMat, root);
    mat4.translate(lThighMat, lThighMat, [0.14, 0, 0]);
    mat4.rotateX(lThighMat, lThighMat, lHipPitch);

    const lShinMat = mat4.create();
    mat4.copy(lShinMat, lThighMat);
    mat4.translate(lShinMat, lShinMat, [0, -0.42, 0]);
    mat4.rotateX(lShinMat, lShinMat, lKneePitch);

    const opts = {};
    if (this._flashRedTimer > 0) {
      opts.emissive = [0.75, 0.12, 0.10];
    } else if (this.invulnerable) {
      opts.emissive = [0.22, 0.42, 0.65]; // Subtle i-frame shimmer!
    }

    const km = this.knightMeshes;
    r.drawMesh(km.torso, torsoMat, opts);
    r.drawMesh(km.head, headMat, opts);
    r.drawMesh(km.cape, capeMat, opts);
    r.drawMesh(km.arm, rArmMat, opts);
    r.drawMesh(km.arm, lArmMat, opts);
    r.drawMesh(km.thigh, rThighMat, opts);
    r.drawMesh(km.shin, rShinMat, opts);
    r.drawMesh(km.thigh, lThighMat, opts);
    r.drawMesh(km.shin, lShinMat, opts);

    const weapOpts = { ...opts };
    if (this.weapon.ambientFire) {
      const tc = this.weapon.trailColor;
      weapOpts.emissive = [tc[0] * 0.45, tc[1] * 0.45, tc[2] * 0.45];
    }
    r.drawMesh(this.weaponMesh, weapMat, weapOpts);

    r.drawShadowDisc(this.shadowMesh, this.pos[0], this.pos[2], 0.65, 0.46);
  }

  render() {
    this._computeTransforms(true);
  }
}
