import {
  clamp,
  lerp,
  normalizeAngle,
  projectToScreen,
  rInterpTo,
  segmentToSegmentDistSq,
  vec3
} from './engine/math.js';
import { WebGLRenderer } from './engine/renderer.js';
import { ParticleSystem } from './engine/particles.js';
import { SwordTrail } from './engine/trail.js';
import { SoundEngine } from './engine/audio.js';
import { DT_BOSSES } from './game/data.js';
import { GameSaveManager } from './game/save.js';
import {
  BLACKSMITH_POS,
  BONFIRE_POS,
  FOGWALL_POS,
  World
} from './game/world.js';
import { PlayerKnight } from './game/player.js';
import { BossEntity } from './game/bosses.js';
import { SoulsHUD } from './ui/hud.js';

class GameApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.renderer = new WebGLRenderer(this.canvas);
    this.particles = new ParticleSystem(this.renderer, 900);
    this.playerTrail = new SwordTrail(this.renderer, 44);
    this.bossTrail = new SwordTrail(this.renderer, 44);
    this.audio = new SoundEngine();
    this.saveManager = new GameSaveManager();
    this.world = new World(this.renderer);

    this.gameStarted = false;
    this.paused = false;

    // Camera state
    this.camYaw = 0; // 0 means camera behind player looking North (-Z)
    this.camPitch = -0.18;
    this.camDist = 5.2;
    this.camEye = vec3.create(-1.4, 2.7, 30.2);
    this.camTarget = vec3.create(-1.4, 1.5, 24.8);
    this.lockedOn = false;

    // Hitstop & Slow-mo & Camera Shake
    this.hitstopTimer = 0;
    this.hitstopDilation = 1.0;
    this.killSlowMoTimer = 0;
    this.shakeTimer = 0;
    this.shakeDuration = 0.24;
    this.shakeScale = 0;
    this.shakePhase = 0;

    // Input state
    this.keys = new Set();
    this.draggingMouse = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;

    // Events bridge
    this.events = {
      onStatsUpdate: () => this.hud?.refreshStats(false),
      onCameraShake: (scale) => this.triggerCameraShake(scale),
      onPerfectDodge: () => this.hud?.showToast('完美閃避 · 無敵幀'),
      onFogWallTraversed: () => this._enterBossFight(),
      onPlayerDied: () => this._handlePlayerDeath(),
      onBossDamaged: (hp, maxHP, dmg) => this.hud?.onBossDamaged(hp, maxHP, dmg),
      onBossPhase2: (cfg) => this.hud?.showToast(`${cfg.name} — 二階段覺醒！`),
      onBossDied: (cfg) => this._handleBossDied(cfg)
    };

    this.player = new PlayerKnight(
      this.renderer, this.saveManager, this.audio, this.particles, this.playerTrail, this.events
    );
    this.boss = new BossEntity(
      this.renderer, this.audio, this.particles, this.bossTrail, this.events
    );

    this.hud = new SoulsHUD(this.saveManager, this.player, this.audio, {
      onSelectBoss: (bossId) => {
        this.boss.loadBoss(bossId);
        this.world.fogWallState = 'ready';
        this.world.fightActive = false;
      },
      onResetWorld: () => this._resetEntireWorld(),
      onModalClosed: () => {
        if (this.player.state === 'Resting') {
          this.player.state = 'Idle';
          this.player.stateTime = 0;
        }
      }
    });

    // Restore saved state on boot
    this._restoreWorldFromSave();
    this._bindInputs();

    this.lastTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _restoreWorldFromSave() {
    const s = this.saveManager.data;
    // Choose selected boss (or next undefeated boss if previous selected was already cleared)
    let bossId = s.selectedBossId || DT_BOSSES[0].id;
    const valid = DT_BOSSES.find((b) => b.id === bossId);
    if (!valid) bossId = DT_BOSSES[0].id;
    this.boss.loadBoss(bossId);

    // Restore Dropped Soul Orb if saved!
    if (s.hasDroppedSouls && s.droppedSoulAmount > 0) {
      this.world.setDroppedOrb(true, s.droppedSoulLocation, s.droppedSoulAmount);
    } else {
      this.world.setDroppedOrb(false, null, 0);
    }

    // If current selected boss is already defeated, keep fog wall open or ready for rematch
    this.world.fogWallState = 'ready';
    this.world.fightActive = false;
    this.player.respawnAtBonfire();
    this.hud.refreshStats(true);
  }

  _resetEntireWorld() {
    this.player.reloadEquipmentAndStats(true);
    this.player.respawnAtBonfire();
    this.boss.loadBoss(DT_BOSSES[0].id);
    this.world.setDroppedOrb(false, null, 0);
    this.world.fogWallState = 'ready';
    this.world.fightActive = false;
    this.lockedOn = false;
    this.hud.hideBossHUD();
    this.hud.refreshStats(true);
  }

  _safePointerLock() {
    this._ignoreMouseUntil = performance.now() + 140;
    try {
      const res = this.canvas.requestPointerLock?.();
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    } catch {
      // Fallback to click-drag & arrow keys if pointer lock is unavailable
    }
  }

  _bindInputs() {
    // Title screen start button
    const titleOverlay = document.getElementById('title-overlay');
    const startBtn = document.getElementById('btn-start-game');
    startBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.gameStarted = true;
      titleOverlay.classList.add('hidden');
      this._safePointerLock();
    });

    // Sound toggle button
    const muteBtn = document.getElementById('btn-mute');
    muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.audio.setMuted(!this.audio.muted);
      muteBtn.textContent = this.audio.muted ? '[M] 音效: 關' : '[M] 音效: 開';
    });

    // Quick touch/click controls & menu buttons
    const helpBtn = document.getElementById('btn-help-toggle');
    helpBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('controls-panel').classList.toggle('collapsed');
    });

    document.getElementById('interact-prompt').addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.gameStarted && !this.hud.activeModal) {
        this.audio.unlock();
        this.tryInteract();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (!this.gameStarted) {
        if (e.code === 'Enter' || e.code === 'Space') {
          startBtn.click();
        }
        return;
      }
      this.audio.unlock();
      this.keys.add(e.code);

      if (e.code === 'Escape') {
        if (this.hud.activeModal) {
          this.hud.closeModals();
        }
        return;
      }

      if (this.hud.activeModal) return;

      if (e.code === 'KeyM') {
        muteBtn.click();
      } else if (e.code === 'KeyH') {
        helpBtn.click();
      } else if (e.code === 'KeyQ' || e.code === 'Tab') {
        e.preventDefault();
        this.toggleLockOn();
      } else if (e.code === 'Space' || e.code === 'ShiftLeft') {
        e.preventDefault();
        this.player.handleCombatInput('Dodge', this._getMoveDir(), this.lockedOn ? this.boss : null);
      } else if (e.code === 'KeyJ') {
        this.player.handleCombatInput('LightAttack', this._getMoveDir(), this.lockedOn ? this.boss : null);
      } else if (e.code === 'KeyK') {
        this.player.handleCombatInput('HeavyAttack', this._getMoveDir(), this.lockedOn ? this.boss : null);
      } else if (e.code === 'KeyR') {
        this.player.handleCombatInput('Heal', this._getMoveDir(), this.lockedOn ? this.boss : null);
      } else if (e.code === 'KeyE') {
        this.tryInteract();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    // Mouse controls on canvas
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.gameStarted || this.hud.activeModal) return;
      this.audio.unlock();

      if (document.pointerLockElement !== this.canvas && e.button === 0) {
        // Attempt pointer lock on first click; also support drag fallback
        this._safePointerLock();
      }

      if (e.button === 0) {
        this.draggingMouse = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.player.handleCombatInput('LightAttack', this._getMoveDir(), this.lockedOn ? this.boss : null);
      } else if (e.button === 2) {
        this.player.handleCombatInput('HeavyAttack', this._getMoveDir(), this.lockedOn ? this.boss : null);
      } else if (e.button === 1) {
        e.preventDefault();
        this.toggleLockOn();
      }
    });

    window.addEventListener('mouseup', () => {
      this.draggingMouse = false;
    });

    document.addEventListener('pointerlockchange', () => {
      this._ignoreMouseUntil = performance.now() + 140;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.gameStarted || this.hud.activeModal) return;
      if (this.lockedOn) return;
      if (this._ignoreMouseUntil && performance.now() < this._ignoreMouseUntil) return;

      let dx = 0, dy = 0;
      if (document.pointerLockElement === this.canvas) {
        dx = e.movementX;
        dy = e.movementY;
        if (Math.abs(dx) > 95 || Math.abs(dy) > 95) return;
      } else if (this.draggingMouse) {
        dx = e.clientX - this.lastMouseX;
        dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }

      if (dx !== 0 || dy !== 0) {
        this.camYaw = normalizeAngle(this.camYaw - dx * 0.0042);
        this.camPitch = clamp(this.camPitch - dy * 0.0032, -0.78, 0.22);
      }
    });
  }

  _getMoveDir() {
    let f = 0, r = 0;
    if (this.keys.has('KeyW')) f += 1;
    if (this.keys.has('KeyS')) f -= 1;
    if (this.keys.has('KeyD')) r += 1;
    if (this.keys.has('KeyA')) r -= 1;
    if (f === 0 && r === 0) return [0, 0, 0];

    // Forward vector from camera yaw (camYaw = 0 looks North -Z: [0, 0, -1])
    const fx = -Math.sin(this.camYaw);
    const fz = -Math.cos(this.camYaw);
    const rx = Math.cos(this.camYaw);
    const rz = -Math.sin(this.camYaw);

    let dx = fx * f + rx * r;
    let dz = fz * f + rz * r;
    const len = Math.hypot(dx, dz) || 1;
    return [dx / len, 0, dz / len];
  }

  toggleLockOn() {
    if (this.lockedOn) {
      this.lockedOn = false;
      return;
    }
    if (!this.boss || this.boss.state === 'Dead') return;
    const d = vec3.distXZ(this.player.pos, this.boss.pos);
    if (d <= 20.0) {
      this.lockedOn = true;
    } else {
      this.hud.showToast('目標距離過遠，無法鎖定');
    }
  }

  getNearestInteraction() {
    if (this.player.state === 'Dead' || this.player.state === 'Traversing') return null;

    // 1. Dropped Soul Orb
    if (this.world.droppedOrb.active) {
      const dOrb = Math.hypot(this.player.pos[0] - this.world.droppedOrb.x, this.player.pos[2] - this.world.droppedOrb.z);
      if (dOrb <= 2.3) {
        return {
          type: 'orb',
          prompt: `[E] 撿回遺失靈魂 (${this.world.droppedOrb.amount.toLocaleString()})`
        };
      }
    }

    // During boss fight, only orb pickup is allowed
    if (this.world.fightActive) return null;

    // 2. Bonfire
    const dBon = Math.hypot(this.player.pos[0] - BONFIRE_POS[0], this.player.pos[2] - BONFIRE_POS[2]);
    if (dBon <= 2.65) {
      return { type: 'bonfire', prompt: '[E] 於營火休息 · 升級與選擇試煉' };
    }

    // 3. Blacksmith
    const dSmith = Math.hypot(this.player.pos[0] - BLACKSMITH_POS[0], this.player.pos[2] - BLACKSMITH_POS[2]);
    if (dSmith <= 2.85) {
      return { type: 'blacksmith', prompt: '[E] 鐵匠鍛造所 · 購買大劍與鎧甲' };
    }

    // 4. Fog Wall
    if (this.world.fogWallState === 'ready') {
      const dFog = Math.hypot(this.player.pos[0] - FOGWALL_POS[0], this.player.pos[2] - FOGWALL_POS[2]);
      if (dFog <= 3.0 && this.player.pos[2] > FOGWALL_POS[2]) {
        return { type: 'fogwall', prompt: `[E] 穿過霧門 · 挑戰《${this.boss.config.name}》` };
      }
    }

    return null;
  }

  tryInteract() {
    if (this.player.state !== 'Idle') return;
    const target = this.getNearestInteraction();
    if (!target) return;

    if (target.type === 'orb') {
      const amt = this.world.droppedOrb.amount;
      this.world.setDroppedOrb(false, null, 0);
      this.saveManager.addOrSpendSouls(amt);
      this.saveManager.clearDroppedSouls(true);
      this.audio.playHeal();
      this.particles.spawnSoulBurst(this.player.pos, this.player.pos, 22);
      this.hud.setSouls(this.saveManager.data.currentSouls, amt);
      this.hud.showBanner('SOULS_RETRIEVED');
    } else if (target.type === 'bonfire') {
      this.player.state = 'Resting';
      this.player.stateTime = 0;
      this.player.yaw = Math.atan2(BONFIRE_POS[0] - this.player.pos[0], BONFIRE_POS[2] - this.player.pos[2]);
      this.player.restoreAll();
      this.boss.resetForEncounter();
      this.world.fogWallState = 'ready';
      this.world.fightActive = false;
      this.audio.playBonfire();
      this.hud.refreshStats(true);
      this.hud.openBonfireMenu();
    } else if (target.type === 'blacksmith') {
      this.hud.openShopMenu();
    } else if (target.type === 'fogwall') {
      this.player.startTraverseFogWall(11.5);
    }
  }

  _enterBossFight() {
    this.world.fogWallState = 'locked';
    this.world.fightActive = true;
    this.boss.resetForEncounter();
    this.boss.awaken();
    this.hud.showBossHUD(this.boss.config);
    this.audio.startBossMusic(false);
    // Automatically lock on or face boss cleanly
    this.camYaw = 0;
  }

  triggerHitstop(duration, dilation) {
    this.hitstopTimer = Math.max(this.hitstopTimer, duration);
    this.hitstopDilation = Math.min(this.hitstopDilation, dilation);
  }

  triggerCameraShake(scale) {
    this.shakeScale = Math.max(this.shakeScale, scale);
    this.shakeTimer = 0.24;
    this.shakeDuration = 0.24;
  }

  _handlePlayerWeaponTrace() {
    if (!this.player.isWeaponActive()) return;
    if (this.player.hitActors.has(this.boss)) return;
    if (this.boss.state === 'Dead' || this.boss.state === 'Waiting') return;

    const bossSeg = this.boss.getHurtboxSegment();
    const { distSq, hitPoint } = segmentToSegmentDistSq(
      this.player.bladeBaseWorld,
      this.player.bladeTipWorld,
      bossSeg[0],
      bossSeg[1]
    );
    const hitRadius = 0.92;
    if (distSq <= hitRadius * hitRadius) {
      this.player.hitActors.add(this.boss);

      const dmg = this.player.getAttackDamage();
      const poiseDmg = this.player.getPoiseDamage();
      const res = this.boss.takeDamage(dmg, poiseDmg, hitPoint);
      if (!res.damaged) return;

      const move = this.player.currentMove;
      const isHeavy = move.hitstop >= 0.08 || res.staggered;

      // Impact sparks along surface normal toward Knight
      const nx = this.player.pos[0] - this.boss.pos[0];
      const nz = this.player.pos[2] - this.boss.pos[2];
      const nl = Math.hypot(nx, nz) || 1;
      const normal = [nx / nl, 0.35, nz / nl];

      this.particles.spawnHitSparks(
        hitPoint,
        normal,
        res.staggered ? 68 : move.sparks,
        this.player.weapon.hitSparkColor
      );

      this.audio.playHit(isHeavy, res.staggered);
      this.triggerCameraShake(res.staggered ? 1.75 : move.shake);
      this.triggerHitstop(res.staggered ? 0.125 : move.hitstop, res.staggered ? 0.02 : 0.03);

      if (res.staggered && !res.killed && this.boss.state === 'Staggered') {
        this.hud.showToast('破韌硬直！把握重劈時機！');
      }
    }
  }

  _handlePlayerDeath() {
    this.lockedOn = false;
    this.hud.hideBossHUD();
    this.audio.stopBossMusic(1.0);

    // Immediately drop Souls on 0.00s & overwrite USaveGame (prevents save-scumming)
    const lostSouls = this.saveManager.data.currentSouls;
    const dropPos = [this.player.lastSafeGround[0], 0, this.player.lastSafeGround[2]];
    if (lostSouls > 0) {
      this.world.setDroppedOrb(true, dropPos, lostSouls);
      this.saveManager.saveDroppedSouls(lostSouls, dropPos);
      this.hud.setSouls(0, -lostSouls);
    } else {
      this.world.setDroppedOrb(false, null, 0);
      this.saveManager.clearDroppedSouls(false);
    }

    setTimeout(() => {
      if (this.player.state !== 'Dead') return;
      this.hud.showBanner('YOU_DIED');
    }, 350);

    setTimeout(() => {
      if (this.player.state !== 'Dead') return;
      this.hud.setFadeBlack(true);
    }, 3050);

    setTimeout(() => {
      this.hud.clearBanner();
      this.player.respawnAtBonfire();
      this.boss.resetForEncounter();
      this.world.fogWallState = 'ready';
      this.world.fightActive = false;
      this.camYaw = 0;
      this.hud.refreshStats(true);
      setTimeout(() => this.hud.setFadeBlack(false), 180);
    }, 4050);
  }

  _handleBossDied(cfg) {
    this.lockedOn = false;
    this.hud.hideBossHUD();
    this.audio.stopBossMusic(1.4);
    this.world.fogWallState = 'cleared';
    this.world.fightActive = false;

    // Dramatic slow motion on final blow
    this.killSlowMoTimer = 0.55;

    // Record defeat & reward souls
    this.saveManager.markBossDefeated(cfg.id, cfg.soulReward);

    // Automatically queue next undefeated boss for the Fog Wall after resting
    const idx = DT_BOSSES.findIndex((b) => b.id === cfg.id);
    if (idx >= 0 && idx + 1 < DT_BOSSES.length) {
      const nextBoss = DT_BOSSES[idx + 1];
      if (!this.saveManager.data.defeatedBossIds.includes(nextBoss.id)) {
        this.saveManager.data.selectedBossId = nextBoss.id;
        this.saveManager.save();
      }
    }

    setTimeout(() => {
      if (this.player.state === 'Dead') return;
      const isFinal = cfg.id === 'Boss_SovereignCinder';
      this.hud.showBanner(isFinal ? 'VICTORY' : 'BOSS_FELLED');
      this.particles.spawnSoulBurst(this.boss.pos, this.player.pos, 32);
      this.hud.setSouls(this.saveManager.data.currentSouls, cfg.soulReward);

      if (isFinal) {
        setTimeout(() => {
          if (this.player.state !== 'Dead') {
            this.hud.openVictoryScreen();
          }
        }, 3400);
      } else {
        setTimeout(() => {
          if (this.player.state !== 'Dead') {
            this.hud.showToast(`已解鎖下一位強敵：返回營火休息即可開啟下場試煉`);
          }
        }, 3500);
      }
    }, 850);
  }

  _updateCamera(realDt) {
    // Allow Arrow keys to turn camera as convenient fallback
    if (this.gameStarted && !this.hud.activeModal && !this.lockedOn) {
      if (this.keys.has('ArrowLeft')) this.camYaw = normalizeAngle(this.camYaw + 2.2 * realDt);
      if (this.keys.has('ArrowRight')) this.camYaw = normalizeAngle(this.camYaw - 2.2 * realDt);
      if (this.keys.has('ArrowUp')) this.camPitch = clamp(this.camPitch + 1.4 * realDt, -0.78, 0.22);
      if (this.keys.has('ArrowDown')) this.camPitch = clamp(this.camPitch - 1.4 * realDt, -0.78, 0.22);
    }

    // Lock-On automatic RInterpTo tracking
    if (this.lockedOn) {
      if (!this.boss || this.boss.state === 'Dead' || vec3.distXZ(this.player.pos, this.boss.pos) > 22.0) {
        this.lockedOn = false;
      } else {
        const dx = this.boss.pos[0] - this.player.pos[0];
        const dz = this.boss.pos[2] - this.player.pos[2];
        // CamYaw = 0 looks toward -Z; looking toward (dx, dz) corresponds to camYaw = atan2(-dx, -dz)
        const desiredYaw = Math.atan2(-dx, -dz);
        this.camYaw = rInterpTo(this.camYaw, desiredYaw, realDt, 7.5);
        this.camPitch = lerp(this.camPitch, -0.25, clamp(realDt * 6, 0, 1));
      }
    }

    // Compute desired camera eye & target behind Knight (subtle over-the-shoulder framing)
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);
    const shoulderOffset = this.lockedOn ? 0.14 : 0.42;

    const targetPos = [
      this.player.pos[0] + rightX * shoulderOffset,
      this.player.pos[1] + 1.56,
      this.player.pos[2] + rightZ * shoulderOffset
    ];

    if (this.lockedOn && this.boss) {
      const bPos = this.boss.getLockOnWorldPos();
      targetPos[0] = lerp(targetPos[0], bPos[0], 0.30);
      targetPos[1] = lerp(targetPos[1], bPos[1], 0.22);
      targetPos[2] = lerp(targetPos[2], bPos[2], 0.30);
    }

    const horizDist = Math.cos(this.camPitch) * this.camDist;
    const vertOffset = -Math.sin(this.camPitch) * this.camDist;
    const desiredEye = [
      this.player.pos[0] + rightX * shoulderOffset + Math.sin(this.camYaw) * horizDist,
      Math.max(0.7, this.player.pos[1] + 1.62 + vertOffset),
      this.player.pos[2] + rightZ * shoulderOffset + Math.cos(this.camYaw) * horizDist
    ];

    // Keep camera inside arena walls cleanly (never back behind the fog wall!)
    if (this.world.fightActive || this.player.pos[2] < 17.6 || desiredEye[2] <= 17.6) {
      if (this.world.fightActive || this.player.pos[2] < 17.6) {
        desiredEye[2] = Math.min(desiredEye[2], 17.0);
      }
      const r = Math.hypot(desiredEye[0], desiredEye[2]);
      if (r > 17.1) {
        desiredEye[0] = (desiredEye[0] / r) * 17.1;
        desiredEye[2] = (desiredEye[2] / r) * 17.1;
      }
    } else {
      desiredEye[0] = clamp(desiredEye[0], -7.3, 7.3);
      desiredEye[2] = clamp(desiredEye[2], 17.6, 30.2);
    }

    const smoothF = clamp(realDt * 12, 0, 1);
    vec3.lerp(this.camEye, this.camEye, desiredEye, smoothF);
    vec3.lerp(this.camTarget, this.camTarget, targetPos, smoothF);

    // Apply Perlin-like Camera Shake
    if (this.shakeTimer > 0) {
      this.shakeTimer -= realDt;
      this.shakePhase += realDt * 42;
      const env = clamp(this.shakeTimer / this.shakeDuration, 0, 1);
      const amp = this.shakeScale * env * 0.14;
      const ox = Math.sin(this.shakePhase * 1.1) * amp;
      const oy = Math.cos(this.shakePhase * 1.7) * amp * 1.3;
      this.camEye[0] += ox;
      this.camEye[1] += oy;
      this.camTarget[0] += ox * 0.5;
      this.camTarget[1] += oy * 0.8;
    } else {
      this.shakeScale = 0;
    }
  }

  _loop(now) {
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    // Hitstop affects Knight & Boss ONLY (Particles & Camera Shake run at realDt!)
    let actorDt = rawDt;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      actorDt *= this.hitstopDilation;
      if (this.hitstopTimer <= 0) {
        this.hitstopDilation = 1.0;
      }
    } else if (this.killSlowMoTimer > 0) {
      this.killSlowMoTimer -= rawDt;
      actorDt *= 0.35;
    }

    if (!this.hud.activeModal) {
      const moveDir = this.gameStarted ? this._getMoveDir() : [0, 0, 0];
      const lockTarget = this.lockedOn ? this.boss : null;

      this.player.update(actorDt, rawDt, moveDir, lockTarget, this.world);
      this.boss.update(actorDt, rawDt, this.player, this.world);
      this._handlePlayerWeaponTrace();

      this.world.update(rawDt, this.particles);
      this.particles.update(rawDt);
      this.playerTrail.update(rawDt);
      this.bossTrail.update(rawDt);

      const inter = this.gameStarted ? this.getNearestInteraction() : null;
      this.hud.setInteractPrompt(inter ? inter.prompt : null);
    }

    this._updateCamera(rawDt);
    this.hud.update(rawDt);

    // Update top compass markers
    const compassMarkers = [
      { x: BONFIRE_POS[0], z: BONFIRE_POS[2], icon: '✦', cls: 'bonfire' }
    ];
    if (this.boss && this.boss.state !== 'Dead') {
      const targetPt = this.world.fightActive ? this.boss.pos : FOGWALL_POS;
      compassMarkers.push({ x: targetPt[0], z: targetPt[2], icon: '⚔', cls: 'boss' });
    }
    if (this.world.droppedOrb.active) {
      compassMarkers.push({ x: this.world.droppedOrb.x, z: this.world.droppedOrb.z, icon: '◈', cls: 'orb' });
    }
    this.hud.updateCompass(this.camYaw, this.player.pos, compassMarkers);

    // Render 3D Scene
    const rect = this.canvas.getBoundingClientRect();
    const { w, h, aspect } = this.renderer.resize(rect.width || window.innerWidth, rect.height || window.innerHeight);
    const lights = this.world.getDynamicLights(this.player, this.boss);

    this.renderer.beginFrame(this.camEye, this.camTarget, (52 * Math.PI) / 180, aspect, lights);
    this.world.render();
    this.player.render();
    this.boss.render();

    // Translucent & Additive FX pass
    this.world.renderTranslucent();
    this.playerTrail.render();
    this.bossTrail.render();
    this.particles.render(this.camEye);

    // Update 3D -> 2D Lock-on White Reticle
    if (this.lockedOn && this.boss.state !== 'Dead') {
      const scr = projectToScreen(this.boss.getLockOnWorldPos(), this.renderer.viewProj, rect.width || window.innerWidth, rect.height || window.innerHeight);
      this.hud.updateLockOnDot(scr);
    } else {
      this.hud.updateLockOnDot(null);
    }

    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__soulsGame = new GameApp();
});
