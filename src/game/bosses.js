import { clamp, lerp, lerpAngle, mat4, segmentToSegmentDistSq, vec3 } from '../engine/math.js';
import { buildBossParts, buildBossWeaponGeometry, buildShadowDiscGeometry } from '../engine/mesh.js';
import { DT_BOSSES } from './data.js';

const BOSS_MOVESETS = {
  Boss_IronWarden: {
    overhead: {
      id: 'overhead',
      minRange: 0, maxRange: 4.3,
      cooldown: 2.8,
      startup: 0.85,
      lockTime: 0.58,
      activeEnd: 1.07,
      recovery: 1.10,
      dmgMult: 1.15,
      poiseDmg: 45,
      lungeSpeed: 1.8,
      shockwaveRadius: 2.4
    },
    doubleSweep: {
      id: 'doubleSweep',
      minRange: 0, maxRange: 4.6,
      cooldown: 4.2,
      startup: 0.55,
      lockTime: 0.36,
      active1End: 0.77,
      gapEnd: 1.08,
      active2End: 1.32,
      recovery: 0.95,
      dmgMult: 0.85,
      poiseDmg: 28,
      lungeSpeed: 2.4
    },
    leapSlam: {
      id: 'leapSlam',
      minRange: 6.2, maxRange: 15.0,
      cooldown: 5.8,
      startup: 0.68,
      lockTime: 0.50,
      activeEnd: 1.18,
      recovery: 1.25,
      dmgMult: 1.35,
      poiseDmg: 60,
      isLeap: true,
      shockwaveRadius: 3.3
    }
  },
  Boss_CinderInquisitor: {
    thrust: {
      id: 'thrust',
      minRange: 3.8, maxRange: 11.0,
      cooldown: 3.6,
      startup: 0.62,
      lockTime: 0.42,
      activeEnd: 0.96,
      recovery: 0.88,
      dmgMult: 1.05,
      poiseDmg: 35,
      lungeSpeed: 13.0
    },
    doubleSweep: {
      id: 'doubleSweep',
      minRange: 0, maxRange: 5.0,
      cooldown: 3.8,
      startup: 0.48,
      lockTime: 0.30,
      active1End: 0.70,
      gapEnd: 0.95,
      active2End: 1.22,
      recovery: 0.85,
      dmgMult: 0.92,
      poiseDmg: 30,
      lungeSpeed: 3.2
    },
    flameWave: {
      id: 'flameWave',
      minRange: 0, maxRange: 6.2,
      cooldown: 5.2,
      startup: 0.82,
      lockTime: 0.56,
      activeEnd: 1.06,
      recovery: 1.05,
      dmgMult: 1.25,
      poiseDmg: 50,
      lungeSpeed: 1.2,
      shockwaveRadius: 5.2
    }
  },
  Boss_SovereignCinder: {
    delayedExec: {
      id: 'overhead',
      minRange: 0, maxRange: 5.0,
      cooldown: 3.0,
      startup: 0.90,
      lockTime: 0.62,
      activeEnd: 1.12,
      recovery: 0.92,
      dmgMult: 1.25,
      poiseDmg: 55,
      lungeSpeed: 3.0,
      shockwaveRadius: 3.2
    },
    abyssCombo: {
      id: 'doubleSweep',
      minRange: 0, maxRange: 5.4,
      cooldown: 3.5,
      startup: 0.45,
      lockTime: 0.28,
      active1End: 0.66,
      gapEnd: 0.92,
      active2End: 1.16,
      recovery: 0.82,
      dmgMult: 0.95,
      poiseDmg: 34,
      lungeSpeed: 4.0
    },
    meteorLeap: {
      id: 'leapSlam',
      minRange: 5.8, maxRange: 16.5,
      cooldown: 4.8,
      startup: 0.58,
      lockTime: 0.42,
      activeEnd: 1.08,
      recovery: 1.05,
      dmgMult: 1.40,
      poiseDmg: 65,
      isLeap: true,
      shockwaveRadius: 4.8
    }
  }
};

export class BossEntity {
  constructor(renderer, audio, particles, trail, events) {
    this.renderer = renderer;
    this.audio = audio;
    this.particles = particles;
    this.trail = trail;
    this.events = events;

    this.shadowMesh = renderer.uploadMesh(buildShadowDiscGeometry());
    this.config = DT_BOSSES[0];
    this.meshes = null;
    this.weaponMesh = null;

    this.pos = vec3.create(0, 0, -6.5);
    this.yaw = 0; // Facing South (+Z) toward Fog Wall
    this.radius = 0.72;

    this.active = false;
    this.state = 'Waiting'; // Waiting, Approach, Strafe, Attacking, Staggered, PhaseTransition, Dead
    this.stateTime = 0;
    this.phase = 1;
    this.hp = 1200;
    this.maxHP = 1200;
    this.poise = 100;
    this.maxPoise = 100;
    this.poiseRegenTimer = 0;

    this.currentMove = null;
    this.cooldowns = {};
    this.strafeDir = 1;
    this.strafeTimer = 0;
    this.hitPlayerThisSwing = false;
    this.hitPlayerSwing2 = false;
    this.shockwaveFired = false;

    this.leapStart = vec3.create();
    this.leapEnd = vec3.create();
    this.bladeBaseWorld = vec3.create();
    this.bladeTipWorld = vec3.create();

    // Additive Flinch state (does NOT interrupt attack!)
    this.flinchTimer = 0;
    this.flinchDir = 1; // +1 right, -1 left
    this.flashWhiteTimer = 0;
    this._walkCycle = 0;

    this.loadBoss(DT_BOSSES[0].id);
  }

  loadBoss(bossId) {
    this.config = DT_BOSSES.find((b) => b.id === bossId) || DT_BOSSES[0];
    const parts = buildBossParts(this.config.meshId);
    this.scale = parts.scale;
    this.meshes = {
      torso: this.renderer.uploadMesh(parts.torso),
      head: this.renderer.uploadMesh(parts.head),
      cape: this.renderer.uploadMesh(parts.cape),
      arm: this.renderer.uploadMesh(parts.arm),
      leg: this.renderer.uploadMesh(parts.leg)
    };
    this.weaponMesh = this.renderer.uploadMesh(buildBossWeaponGeometry(this.config.weaponType));
    this.resetForEncounter();
  }

  resetForEncounter() {
    vec3.set(this.pos, 0, 0, -6.5);
    this.yaw = 0;
    this.active = false;
    this.state = 'Waiting';
    this.stateTime = 0;
    this.phase = 1;
    this.maxHP = this.config.maxHP;
    this.hp = this.maxHP;
    this.maxPoise = this.config.maxPoise;
    this.poise = this.maxPoise;
    this.poiseRegenTimer = 0;
    this.currentMove = null;
    this.cooldowns = {};
    this.flinchTimer = 0;
    this.flashWhiteTimer = 0;
    this.trail.clear();
  }

  awaken() {
    this.active = true;
    this.state = 'Approach';
    this.stateTime = 0;
  }

  getLockOnWorldPos() {
    return [this.pos[0], 1.38 * this.scale, this.pos[2]];
  }

  getHurtboxSegment() {
    return [
      [this.pos[0], 0.35, this.pos[2]],
      [this.pos[0], 2.05 * this.scale, this.pos[2]]
    ];
  }

  takeDamage(amount, poiseDmg, hitPoint) {
    if (this.state === 'Dead' || this.state === 'PhaseTransition') return { damaged: false };

    const actual = Math.max(1, Math.round(amount));
    this.hp = Math.max(0, this.hp - actual);
    this.flashWhiteTimer = 0.08;
    this.poiseRegenTimer = 5.0;

    // Determine Left vs Right side for Additive Flinch!
    const rx = -Math.cos(this.yaw);
    const rz = Math.sin(this.yaw);
    const hx = hitPoint[0] - this.pos[0];
    const hz = hitPoint[2] - this.pos[2];
    const dotRight = hx * rx + hz * rz;
    this.flinchDir = dotRight >= 0 ? 1 : -1;
    this.flinchTimer = 0.28;

    this.events.onBossDamaged?.(this.hp, this.maxHP, actual);

    if (this.hp <= 0) {
      this.state = 'Dead';
      this.stateTime = 0;
      this.active = false;
      this.trail.clear();
      this.particles.spawnDeathAsh(this.pos, 54);
      this.events.onBossDied?.(this.config);
      return { damaged: true, staggered: false, killed: true };
    }

    // Phase 2 transition at 50% HP (Sovereign of Cinder)
    if (this.phase === 1 && this.config.phase2Threshold > 0 && this.hp <= this.maxHP * this.config.phase2Threshold) {
      this.phase = 2;
      this.state = 'PhaseTransition';
      this.stateTime = 0;
      this.poise = this.maxPoise;
      this.trail.clear();
      this.particles.spawnShockwave(this.pos, this.config.auraColor, 6.8, 0.7);
      this.audio.playSlam();
      this.audio.setBossPhase2(true);
      this.events.onCameraShake?.(1.8);
      this.events.onBossPhase2?.(this.config);
      return { damaged: true, staggered: true, killed: false };
    }

    // Poise deduction & Stagger (Observer Aborts = Both equivalent!)
    if (this.state !== 'Staggered') {
      this.poise -= poiseDmg;
      if (this.poise <= 0) {
        this.poise = 0;
        this.state = 'Staggered';
        this.stateTime = 0;
        this.currentMove = null;
        this.trail.clear();
        this.particles.spawnHitSparks(hitPoint, [0, 1, 0], 55, [1.0, 0.82, 0.35]);
        return { damaged: true, staggered: true, killed: false };
      }
    }

    return { damaged: true, staggered: false, killed: false };
  }

  _pickAttack(dist) {
    const set = BOSS_MOVESETS[this.config.id] || BOSS_MOVESETS.Boss_IronWarden;
    const candidates = [];
    for (const key of Object.keys(set)) {
      const mv = set[key];
      const cd = this.cooldowns[mv.id] || 0;
      if (cd <= 0 && dist >= mv.minRange && dist <= mv.maxRange) {
        candidates.push(mv);
      }
    }
    if (candidates.length === 0) return null;
    // Prefer leap/gap-closer at long range, randomize close melee moves (like BTD_RandomChance)
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  _startMove(mv, player) {
    this.state = 'Attacking';
    this.stateTime = 0;
    this.currentMove = mv;
    this.hitPlayerThisSwing = false;
    this.hitPlayerSwing2 = false;
    this.shockwaveFired = false;
    this.trail.clear();

    const cdMult = this.phase === 2 ? 0.72 : 1.0;
    this.cooldowns[mv.id] = mv.cooldown * cdMult;

    if (mv.isLeap) {
      vec3.copy(this.leapStart, this.pos);
      const dx = player.pos[0] - this.pos[0];
      const dz = player.pos[2] - this.pos[2];
      const d = Math.hypot(dx, dz) || 1;
      const landDist = Math.max(0.5, d - 1.5);
      vec3.set(
        this.leapEnd,
        this.pos[0] + (dx / d) * landDist,
        0,
        this.pos[2] + (dz / d) * landDist
      );
    }
  }

  _checkWeaponHitPlayer(player, isSecondSwing = false) {
    if ((!isSecondSwing && this.hitPlayerThisSwing) || (isSecondSwing && this.hitPlayerSwing2)) return;
    if (player.state === 'Dead') return;

    const pSeg = [
      [player.pos[0], 0.25, player.pos[2]],
      [player.pos[0], 1.65, player.pos[2]]
    ];
    const { distSq } = segmentToSegmentDistSq(this.bladeBaseWorld, this.bladeTipWorld, pSeg[0], pSeg[1]);
    const hitRadius = 0.78;
    if (distSq <= hitRadius * hitRadius) {
      if (isSecondSwing) this.hitPlayerSwing2 = true;
      else this.hitPlayerThisSwing = true;

      const dmg = this.config.attackDamageBase * (this.currentMove?.dmgMult || 1.0) * (this.phase === 2 ? 1.15 : 1.0);
      player.takeDamage(dmg, this.pos, this.currentMove?.poiseDmg || 35);
    }
  }

  update(dt, realDt, player, world) {
    if (this.flashWhiteTimer > 0) this.flashWhiteTimer -= realDt;
    if (this.flinchTimer > 0) this.flinchTimer -= realDt;

    for (const k of Object.keys(this.cooldowns)) {
      if (this.cooldowns[k] > 0) this.cooldowns[k] -= dt;
    }

    if (this.state === 'Waiting' || this.state === 'Dead') {
      this._computeTransforms(false);
      return;
    }

    if (this.poiseRegenTimer > 0) {
      this.poiseRegenTimer -= dt;
    } else if (this.poise < this.maxPoise && this.state !== 'Staggered') {
      this.poise = Math.min(this.maxPoise, this.poise + 22 * dt);
    }

    // Phase 2 fiery embers
    if (this.phase === 2 && Math.random() < realDt * 28) {
      this.particles.spawnFireEmber(
        [this.pos[0], 1.2 * this.scale, this.pos[2]],
        0.55,
        this.config.auraColor,
        2.2,
        0.20
      );
    }

    this.stateTime += dt;
    const dx = player.pos[0] - this.pos[0];
    const dz = player.pos[2] - this.pos[2];
    const dist = Math.hypot(dx, dz);
    const targetYaw = Math.atan2(dx, dz);

    if (this.state === 'Staggered') {
      if (this.stateTime >= 2.5) {
        this.poise = this.maxPoise;
        this.state = 'Approach';
        this.stateTime = 0;
      }
      this._computeTransforms(false);
      return;
    }

    if (this.state === 'PhaseTransition') {
      if (this.stateTime >= 1.55) {
        this.state = 'Approach';
        this.stateTime = 0;
      }
      this._computeTransforms(false);
      return;
    }

    if (this.state === 'Approach') {
      this.yaw = lerpAngle(this.yaw, targetYaw, clamp(dt * 6.5, 0, 1));
      const mv = this._pickAttack(dist);
      if (mv) {
        this._startMove(mv, player);
      } else if (dist > 3.6) {
        const spd = this.config.moveSpeed * (this.phase === 2 ? 1.15 : 1.0);
        this.pos[0] += (dx / dist) * spd * dt;
        this.pos[2] += (dz / dist) * spd * dt;
        this._walkCycle += dt * 5.8;
      } else {
        this.state = 'Strafe';
        this.stateTime = 0;
        this.strafeTimer = 0.9 + Math.random() * 0.6;
        this.strafeDir = Math.random() < 0.5 ? 1 : -1;
      }
    } else if (this.state === 'Strafe') {
      this.yaw = lerpAngle(this.yaw, targetYaw, clamp(dt * 8.0, 0, 1));
      const mv = this._pickAttack(dist);
      if (mv) {
        this._startMove(mv, player);
      } else {
        // Circle around player while waiting on cooldowns (BTT_StrafeAroundTarget)
        const nx = dx / (dist || 1);
        const nz = dz / (dist || 1);
        const rx = -nz * this.strafeDir;
        const rz = nx * this.strafeDir;
        const spd = this.config.strafeSpeed;
        this.pos[0] += rx * spd * dt;
        this.pos[2] += rz * spd * dt;
        this._walkCycle += dt * 4.5;
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0 || dist > 4.8) {
          this.state = 'Approach';
          this.stateTime = 0;
        }
      }
    } else if (this.state === 'Attacking' && this.currentMove) {
      const m = this.currentMove;
      const t = this.stateTime;
      const speedMul = this.phase === 2 ? 1.12 : 1.0;
      const te = t * speedMul;

      // ANS_BossTracking: slowly track early windup, lock facing 0.25s before hit!
      if (te < m.lockTime) {
        this.yaw = lerpAngle(this.yaw, targetYaw, clamp(dt * 5.2, 0, 1));
        if (m.isLeap) {
          // Continuously refine leap landing point up until lockTime
          const lDist = Math.max(0.5, dist - 1.5);
          vec3.set(
            this.leapEnd,
            this.pos[0] + (dx / (dist || 1)) * lDist,
            0,
            this.pos[2] + (dz / (dist || 1)) * lDist
          );
        }
      }

      if (m.id === 'overhead' || m.id === 'flameWave') {
        const total = m.activeEnd + m.recovery;
        if (te >= m.startup && te <= m.activeEnd) {
          this.pos[0] += Math.sin(this.yaw) * m.lungeSpeed * dt;
          this.pos[2] += Math.cos(this.yaw) * m.lungeSpeed * dt;
          this.trail.addSample(this.bladeBaseWorld, this.bladeTipWorld, this.config.auraColor, 0.20);
          this._checkWeaponHitPlayer(player, false);
        }
        if (!this.shockwaveFired && te >= m.activeEnd - 0.04) {
          this.shockwaveFired = true;
          this.audio.playSlam();
          this.events.onCameraShake?.(m.id === 'flameWave' ? 1.5 : 1.0);
          const impactPos = [
            this.pos[0] + Math.sin(this.yaw) * 1.9,
            0.08,
            this.pos[2] + Math.cos(this.yaw) * 1.9
          ];
          this.particles.spawnShockwave(impactPos, this.config.auraColor, m.shockwaveRadius, 0.45);
          this.particles.spawnHitSparks(impactPos, [0, 1, 0], 26, this.config.auraColor);

          // AoE shockwave hit check (rolls with i-frames cleanly pass through!)
          const dImpact = Math.hypot(player.pos[0] - impactPos[0], player.pos[2] - impactPos[2]);
          if (dImpact <= m.shockwaveRadius && !this.hitPlayerThisSwing) {
            this.hitPlayerThisSwing = true;
            player.takeDamage(this.config.attackDamageBase * m.dmgMult, this.pos, m.poiseDmg);
          }
        }
        if (te >= total) {
          this.state = 'Strafe';
          this.stateTime = 0;
          this.strafeTimer = 0.7;
        }
      } else if (m.id === 'doubleSweep') {
        const total = m.active2End + m.recovery;
        if ((te >= m.startup && te <= m.active1End) || (te >= m.gapEnd && te <= m.active2End)) {
          this.pos[0] += Math.sin(this.yaw) * m.lungeSpeed * dt;
          this.pos[2] += Math.cos(this.yaw) * m.lungeSpeed * dt;
          this.trail.addSample(this.bladeBaseWorld, this.bladeTipWorld, this.config.auraColor, 0.18);
          this._checkWeaponHitPlayer(player, te >= m.gapEnd);
        }
        if (te >= total) {
          this.state = 'Strafe';
          this.stateTime = 0;
          this.strafeTimer = 0.85;
        }
      } else if (m.id === 'thrust') {
        const total = m.activeEnd + m.recovery;
        if (te >= m.startup && te <= m.activeEnd) {
          this.pos[0] += Math.sin(this.yaw) * m.lungeSpeed * dt;
          this.pos[2] += Math.cos(this.yaw) * m.lungeSpeed * dt;
          this.trail.addSample(this.bladeBaseWorld, this.bladeTipWorld, this.config.auraColor, 0.18);
          this._checkWeaponHitPlayer(player, false);
        }
        if (te >= total) {
          this.state = 'Strafe';
          this.stateTime = 0;
          this.strafeTimer = 0.8;
        }
      } else if (m.id === 'leapSlam') {
        const total = m.activeEnd + m.recovery;
        if (te >= m.startup && te <= m.activeEnd) {
          const f = clamp((te - m.startup) / (m.activeEnd - m.startup), 0, 1);
          this.pos[0] = lerp(this.leapStart[0], this.leapEnd[0], f);
          this.pos[2] = lerp(this.leapStart[2], this.leapEnd[2], f);
          this.trail.addSample(this.bladeBaseWorld, this.bladeTipWorld, this.config.auraColor, 0.22);
          if (f > 0.75) {
            this._checkWeaponHitPlayer(player, false);
          }
        }
        if (!this.shockwaveFired && te >= m.activeEnd) {
          this.shockwaveFired = true;
          this.audio.playSlam();
          this.events.onCameraShake?.(1.65);
          const impactPos = [
            this.pos[0] + Math.sin(this.yaw) * 1.6,
            0.08,
            this.pos[2] + Math.cos(this.yaw) * 1.6
          ];
          this.particles.spawnShockwave(impactPos, this.config.auraColor, m.shockwaveRadius, 0.52);
          this.particles.spawnHitSparks(impactPos, [0, 1, 0], 42, this.config.auraColor);
          const dImpact = Math.hypot(player.pos[0] - impactPos[0], player.pos[2] - impactPos[2]);
          if (dImpact <= m.shockwaveRadius && !this.hitPlayerThisSwing) {
            this.hitPlayerThisSwing = true;
            player.takeDamage(this.config.attackDamageBase * m.dmgMult, this.pos, m.poiseDmg);
          }
        }
        if (te >= total) {
          this.state = 'Strafe';
          this.stateTime = 0;
          this.strafeTimer = 0.9;
        }
      }
    }

    world.resolveMovementCollision(this.pos, this.radius, true);

    // Keep Boss & Player from clipping inside each other
    const sepX = this.pos[0] - player.pos[0];
    const sepZ = this.pos[2] - player.pos[2];
    const sepD = Math.hypot(sepX, sepZ);
    const minSep = this.radius + player.radius + 0.15;
    if (sepD < minSep && sepD > 1e-4) {
      const push = (minSep - sepD) * 0.5;
      this.pos[0] += (sepX / sepD) * push;
      this.pos[2] += (sepZ / sepD) * push;
      player.pos[0] -= (sepX / sepD) * push;
      player.pos[2] -= (sepZ / sepD) * push;
    }

    this._computeTransforms(false);
  }

  _computeTransforms(renderMeshes = false) {
    const r = this.renderer;
    const sc = this.scale;
    const speedMul = this.phase === 2 ? 1.12 : 1.0;

    let bodyY = 1.06 * sc;
    let bodyPitch = 0;
    let torsoYaw = 0;
    let torsoRoll = 0;
    let rArmPitch = -0.45;
    let rArmYaw = 0.15;
    let rArmRoll = 0.25;
    let lArmPitch = -0.35;
    let weapPitch = 0.85;
    let weapRoll = -0.20;
    let legSwing = (this.state === 'Approach' || this.state === 'Strafe') ? Math.sin(this._walkCycle) * 0.42 : 0;

    if (this.state === 'Attacking' && this.currentMove) {
      const m = this.currentMove;
      const te = this.stateTime * speedMul;

      if (m.id === 'overhead' || m.id === 'flameWave') {
        if (te < m.startup) {
          const f = te / m.startup;
          bodyPitch = lerp(0, -0.22, f);
          rArmPitch = lerp(-0.45, -2.75, Math.min(1, f * 1.4)); // Raises high & holds!
          lArmPitch = lerp(-0.35, -2.30, Math.min(1, f * 1.4));
          weapPitch = lerp(0.85, 0.20, f);
        } else if (te < m.activeEnd) {
          const f = (te - m.startup) / (m.activeEnd - m.startup);
          bodyPitch = lerp(-0.22, 0.36, f);
          rArmPitch = lerp(-2.75, -0.20, f);
          lArmPitch = lerp(-2.30, -0.20, f);
          weapPitch = lerp(0.20, 1.50, f);
        } else {
          const f = (te - m.activeEnd) / m.recovery;
          bodyPitch = lerp(0.36, 0, f);
          rArmPitch = lerp(-0.20, -0.45, f);
          lArmPitch = lerp(-0.20, -0.35, f);
          weapPitch = lerp(1.50, 0.85, f);
        }
      } else if (m.id === 'doubleSweep') {
        if (te < m.startup) {
          const f = te / m.startup;
          torsoYaw = lerp(0, -0.95, f);
          rArmPitch = -1.15;
          rArmYaw = lerp(0.15, -1.05, f);
          weapRoll = -1.40;
          weapPitch = 1.25;
        } else if (te < m.active1End) {
          const f = (te - m.startup) / (m.active1End - m.startup);
          torsoYaw = lerp(-0.95, 1.05, f);
          rArmPitch = -1.10;
          rArmYaw = lerp(-1.05, 1.15, f);
          weapRoll = -1.45;
          weapPitch = 1.35;
        } else if (te < m.gapEnd) {
          const f = (te - m.active1End) / (m.gapEnd - m.active1End);
          torsoYaw = lerp(1.05, 1.20, f);
          rArmPitch = -1.15;
          rArmYaw = 1.20;
          weapRoll = 1.40;
          weapPitch = 1.25;
        } else if (te < m.active2End) {
          const f = (te - m.gapEnd) / (m.active2End - m.gapEnd);
          torsoYaw = lerp(1.20, -1.05, f);
          rArmPitch = -1.10;
          rArmYaw = lerp(1.20, -1.10, f);
          weapRoll = 1.45;
          weapPitch = 1.35;
        } else {
          const f = (te - m.active2End) / m.recovery;
          torsoYaw = lerp(-1.05, 0, f);
          rArmPitch = lerp(-1.10, -0.45, f);
          rArmYaw = lerp(-1.10, 0.15, f);
          weapRoll = lerp(1.45, -0.20, f);
          weapPitch = lerp(1.35, 0.85, f);
        }
      } else if (m.id === 'thrust') {
        if (te < m.startup) {
          const f = te / m.startup;
          bodyPitch = lerp(0, 0.18, f);
          rArmPitch = lerp(-0.45, -1.2, f);
          weapPitch = lerp(0.85, 1.55, f);
        } else if (te < m.activeEnd) {
          const f = (te - m.startup) / (m.activeEnd - m.startup);
          bodyPitch = 0.25;
          rArmPitch = lerp(-1.2, -1.65, f);
          weapPitch = 1.58;
        } else {
          const f = (te - m.activeEnd) / m.recovery;
          bodyPitch = lerp(0.25, 0, f);
          rArmPitch = lerp(-1.65, -0.45, f);
          weapPitch = lerp(1.58, 0.85, f);
        }
      } else if (m.id === 'leapSlam') {
        if (te < m.startup) {
          const f = te / m.startup;
          bodyY = lerp(1.06 * sc, 0.72 * sc, f);
          bodyPitch = lerp(0, 0.35, f);
          rArmPitch = lerp(-0.45, -2.55, f);
          weapPitch = 0.35;
        } else if (te < m.activeEnd) {
          const f = (te - m.startup) / (m.activeEnd - m.startup);
          bodyY = 1.06 * sc + Math.sin(f * Math.PI) * 3.1;
          bodyPitch = lerp(0.25, 0.45, f);
          rArmPitch = lerp(-2.55, -0.25, f);
          weapPitch = lerp(0.35, 1.52, f);
        } else {
          const f = (te - m.activeEnd) / m.recovery;
          bodyY = lerp(0.75 * sc, 1.06 * sc, f);
          bodyPitch = lerp(0.45, 0, f);
          rArmPitch = lerp(-0.25, -0.45, f);
          weapPitch = lerp(1.52, 0.85, f);
        }
      }
    } else if (this.state === 'Staggered') {
      bodyY = 0.68 * sc;
      bodyPitch = 0.42;
      rArmPitch = 0.25;
      lArmPitch = 0.35;
    } else if (this.state === 'PhaseTransition') {
      const f = clamp(this.stateTime / 1.55, 0, 1);
      bodyY = f < 0.45 ? 0.76 * sc : 1.06 * sc;
      bodyPitch = f < 0.45 ? 0.30 : -0.28;
      rArmPitch = f < 0.45 ? 0.2 : -2.2;
      lArmPitch = f < 0.45 ? 0.2 : -2.2;
    } else if (this.state === 'Dead') {
      const f = clamp(this.stateTime / 1.1, 0, 1);
      bodyY = lerp(1.06 * sc, 0.24, f);
      bodyPitch = lerp(0, 1.50, f);
    }

    // Additive Flinch Overlay (does NOT cancel attack!)
    if (this.flinchTimer > 0 && this.state !== 'Dead') {
      const flinchAmt = Math.sin((this.flinchTimer / 0.28) * Math.PI) * 0.26;
      torsoRoll += this.flinchDir * flinchAmt;
      torsoYaw -= this.flinchDir * flinchAmt * 0.6;
    }

    const root = mat4.create();
    mat4.translate(root, root, [this.pos[0], bodyY, this.pos[2]]);
    mat4.rotateY(root, root, this.yaw);
    mat4.rotateX(root, root, bodyPitch);

    const torsoMat = mat4.create();
    mat4.copy(torsoMat, root);
    mat4.rotateY(torsoMat, torsoMat, torsoYaw);
    mat4.rotateZ(torsoMat, torsoMat, torsoRoll);

    const headMat = mat4.create();
    mat4.copy(headMat, torsoMat);
    mat4.translate(headMat, headMat, [0, 0.66 * sc, 0]);

    const capeMat = mat4.create();
    mat4.copy(capeMat, torsoMat);
    mat4.translate(capeMat, capeMat, [0, 0.58 * sc, -0.22 * sc]);
    mat4.rotateX(capeMat, capeMat, -0.18);

    const rArmMat = mat4.create();
    mat4.copy(rArmMat, torsoMat);
    mat4.translate(rArmMat, rArmMat, [-0.42 * sc, 0.50 * sc, 0]);
    mat4.rotateY(rArmMat, rArmMat, rArmYaw);
    mat4.rotateX(rArmMat, rArmMat, rArmPitch);
    mat4.rotateZ(rArmMat, rArmMat, rArmRoll);

    const lArmMat = mat4.create();
    mat4.copy(lArmMat, torsoMat);
    mat4.translate(lArmMat, lArmMat, [0.42 * sc, 0.50 * sc, 0]);
    mat4.rotateX(lArmMat, lArmMat, lArmPitch);
    mat4.rotateZ(lArmMat, lArmMat, -0.22);

    const weapMat = mat4.create();
    mat4.copy(weapMat, rArmMat);
    mat4.translate(weapMat, weapMat, [0, -0.50 * sc, 0.06]);
    mat4.rotateX(weapMat, weapMat, weapPitch);
    mat4.rotateZ(weapMat, weapMat, weapRoll);

    mat4.transformPoint(this.bladeBaseWorld, weapMat, [0, 0.35, 0]);
    mat4.transformPoint(this.bladeTipWorld, weapMat, [0, this.config.weaponReach, 0]);

    if (!renderMeshes) return;

    const rLegMat = mat4.create();
    mat4.copy(rLegMat, root);
    mat4.translate(rLegMat, rLegMat, [-0.20 * sc, 0, 0]);
    mat4.rotateX(rLegMat, rLegMat, legSwing);

    const lLegMat = mat4.create();
    mat4.copy(lLegMat, root);
    mat4.translate(lLegMat, lLegMat, [0.20 * sc, 0, 0]);
    mat4.rotateX(lLegMat, lLegMat, -legSwing);

    const opts = {};
    if (this.flashWhiteTimer > 0) {
      opts.emissive = [0.85, 0.72, 0.45];
    } else if (this.state === 'Attacking' && this.currentMove && this.stateTime * speedMul < this.currentMove.startup) {
      // Subtle telegraph emissive pulse on Boss weapon/armor during windup!
      const ac = this.config.auraColor;
      opts.emissive = [ac[0] * 0.25, ac[1] * 0.25, ac[2] * 0.25];
    } else if (this.phase === 2) {
      const ac = this.config.auraColor;
      opts.emissive = [ac[0] * 0.32, ac[1] * 0.32, ac[2] * 0.32];
    }

    const bm = this.meshes;
    r.drawMesh(bm.torso, torsoMat, opts);
    r.drawMesh(bm.head, headMat, opts);
    r.drawMesh(bm.cape, capeMat, opts);
    r.drawMesh(bm.arm, rArmMat, opts);
    r.drawMesh(bm.arm, lArmMat, opts);
    r.drawMesh(bm.leg, rLegMat, opts);
    r.drawMesh(bm.leg, lLegMat, opts);

    const weapOpts = { ...opts };
    if (this.state === 'Attacking' && this.currentMove && this.stateTime * speedMul < this.currentMove.startup) {
      const ac = this.config.auraColor;
      weapOpts.emissive = [ac[0] * 0.85, ac[1] * 0.85, ac[2] * 0.85];
    }
    r.drawMesh(this.weaponMesh, weapMat, weapOpts);

    r.drawShadowDisc(this.shadowMesh, this.pos[0], this.pos[2], 1.15 * sc, 0.50);
  }

  render() {
    if (this.state === 'Dead' && this.stateTime > 2.2) return;
    this._computeTransforms(true);
  }
}
