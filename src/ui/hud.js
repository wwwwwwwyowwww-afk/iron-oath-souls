import { fInterpTo } from '../engine/math.js';
import { DT_ARMORS, DT_BOSSES, DT_WEAPONS, computeDerivedStats, getRequiredSouls } from '../game/data.js';

class SoulBar {
  constructor(mainEl, ghostEl, delayTime = 0.55, interpSpeed = 3.8) {
    this.mainEl = mainEl;
    this.ghostEl = ghostEl;
    this.delayTime = delayTime;
    this.interpSpeed = interpSpeed;
    this.targetPct = 1;
    this.ghostPct = 1;
    this.waitTimer = 0;
    this.draining = false;
  }

  setPercent(newPct, immediate = false) {
    const p = Math.max(0, Math.min(1, newPct));
    this.targetPct = p;
    this.mainEl.style.width = `${(p * 100).toFixed(2)}%`;

    if (immediate || p >= this.ghostPct) {
      this.ghostPct = p;
      this.waitTimer = 0;
      this.draining = false;
      this.ghostEl.style.width = `${(p * 100).toFixed(2)}%`;
    } else {
      this.waitTimer = this.delayTime;
      this.draining = false;
    }
  }

  update(dt) {
    if (this.waitTimer > 0) {
      this.waitTimer -= dt;
      if (this.waitTimer <= 0) {
        this.draining = true;
      }
    }
    if (this.draining) {
      this.ghostPct = fInterpTo(this.ghostPct, this.targetPct, dt, this.interpSpeed);
      if (Math.abs(this.ghostPct - this.targetPct) < 0.002) {
        this.ghostPct = this.targetPct;
        this.draining = false;
      }
      this.ghostEl.style.width = `${(this.ghostPct * 100).toFixed(2)}%`;
    }
  }
}

const COMPASS_LABELS = {
  0: 'N', 45: 'NE', 90: 'E', 135: 'SE',
  180: 'S', 225: 'SW', 270: 'W', 315: 'NW'
};
const PX_PER_DEG = 2.4; // 12px per 5-deg tick

export class SoulsHUD {
  constructor(saveManager, player, audio, callbacks) {
    this.saveManager = saveManager;
    this.player = player;
    this.audio = audio;
    this.callbacks = callbacks;

    this.hpBar = new SoulBar(
      document.getElementById('player-hp-main'),
      document.getElementById('player-hp-ghost'),
      0.60, 3.5
    );
    this.staminaBar = new SoulBar(
      document.getElementById('player-stamina-main'),
      document.getElementById('player-stamina-ghost'),
      0.35, 6.2
    );
    this.bossBar = new SoulBar(
      document.getElementById('boss-hp-main'),
      document.getElementById('boss-hp-ghost'),
      0.75, 3.0
    );

    this.elBossHud = document.getElementById('boss-hud');
    this.elBossName = document.getElementById('boss-name');
    this.elBossSubtitle = document.getElementById('boss-subtitle');
    this.elBossComboDmg = document.getElementById('boss-combo-dmg');

    this.elKnightMeta = document.getElementById('hud-knight-meta');
    this.elHpNum = document.getElementById('hud-hp-num');
    this.elEquipArmor = document.getElementById('hud-armor-name');

    this.elFlaskCount = document.getElementById('flask-count');
    this.elFlaskLiquid = document.getElementById('flask-liquid');
    this.elFlaskSlot = document.getElementById('flask-slot');
    this.elSoulsTotal = document.getElementById('souls-total');
    this.elSoulsGain = document.getElementById('souls-gain');

    this.elWeaponCard = document.getElementById('weapon-card');
    this.elEquipWeapon = document.getElementById('hud-weapon-name');
    this.elWeaponDmg = document.getElementById('hud-weapon-dmg');
    this.elWeaponSub = document.getElementById('hud-weapon-sub');

    this.elCompassTrack = document.getElementById('compass-track');
    this.elCompassMarkers = document.getElementById('compass-markers');
    this.elCompassDeg = document.getElementById('compass-deg');
    this.elCenterReticle = document.getElementById('center-reticle');

    this.elInteractPrompt = document.getElementById('interact-prompt');
    this.elLockOnDot = document.getElementById('lockon-dot');
    this.elCameraFade = document.getElementById('camera-fade');
    this.elBanner = document.getElementById('banner-overlay');
    this.elBannerMain = document.getElementById('banner-main');
    this.elBannerEcho = document.getElementById('banner-echo');
    this.elBannerSub = document.getElementById('banner-sub');
    this.elNoticeToast = document.getElementById('combat-toast');

    this.elBonfireModal = document.getElementById('bonfire-modal');
    this.elShopModal = document.getElementById('shop-modal');
    this.elVictoryModal = document.getElementById('victory-modal');

    this.displayedSouls = saveManager.data.currentSouls;
    this.targetSouls = saveManager.data.currentSouls;
    this._soulsGainTimer = 0;
    this._comboDmg = 0;
    this._comboResetTimer = 0;
    this._bannerTimer = 0;
    this._toastTimer = 0;

    this.pendingVigor = 0;
    this.pendingEndurance = 0;
    this.pendingStrength = 0;
    this.activeModal = null;

    this._buildCompassTrack();
    this._bindModalEvents();
    this.refreshStats(true);
  }

  _buildCompassTrack() {
    // Render -180 to +540 degrees (in 5-deg increments) for seamless infinite wrap
    let html = '';
    for (let deg = -180; deg <= 540; deg += 5) {
      const norm = ((deg % 360) + 360) % 360;
      const label = COMPASS_LABELS[norm];
      const isMajor = norm % 45 === 0 || norm % 15 === 0;
      html += `<div class="compass-tick ${isMajor ? 'major' : ''}">` +
        (label ? `<span class="compass-tick-label">${label}</span>` : '') +
        `<span class="compass-tick-line"></span></div>`;
    }
    this.elCompassTrack.innerHTML = html;
  }

  updateCompass(camYaw, playerPos, markers = []) {
    const headingDeg = ((-camYaw * 180) / Math.PI % 360 + 360) % 360;
    const winW = this.elCompassTrack.parentElement.clientWidth || 420;
    const centerX = winW * 0.5;
    // Track starts at -180 deg; tick center offset = 6px
    const offset = centerX - (headingDeg + 180) * PX_PER_DEG - 6;
    this.elCompassTrack.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0)`;
    this.elCompassDeg.textContent = String(Math.round(headingDeg)).padStart(3, '0');

    // Update marker icons
    let mHtml = '';
    for (const m of markers) {
      const dx = m.x - playerPos[0];
      const dz = m.z - playerPos[2];
      const targetDeg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
      const rel = ((targetDeg - headingDeg + 540) % 360) - 180;
      if (Math.abs(rel) <= 95) {
        const px = centerX + rel * PX_PER_DEG;
        mHtml += `<span class="compass-marker ${m.cls}" style="left:${px.toFixed(1)}px">${m.icon}</span>`;
      }
    }
    this.elCompassMarkers.innerHTML = mHtml;
  }

  _bindModalEvents() {
    document.querySelectorAll('[data-stat-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stat = btn.dataset.stat;
        const delta = parseInt(btn.dataset.statDelta, 10);
        if (stat === 'vigor') this.pendingVigor = Math.max(0, this.pendingVigor + delta);
        if (stat === 'endurance') this.pendingEndurance = Math.max(0, this.pendingEndurance + delta);
        if (stat === 'strength') this.pendingStrength = Math.max(0, this.pendingStrength + delta);
        this.renderBonfireMenu();
      });
    });

    document.getElementById('btn-level-confirm').addEventListener('click', () => {
      const totalPts = this.pendingVigor + this.pendingEndurance + this.pendingStrength;
      if (totalPts <= 0) return;
      const cost = this._computePendingCost();
      if (this.saveManager.data.currentSouls < cost) return;
      this.saveManager.applyLevelUp(this.pendingVigor, this.pendingEndurance, this.pendingStrength, cost);
      this.pendingVigor = 0;
      this.pendingEndurance = 0;
      this.pendingStrength = 0;
      this.player.reloadEquipmentAndStats(true);
      this.audio.playHeal();
      this.setSouls(this.saveManager.data.currentSouls, -cost);
      this.renderBonfireMenu();
    });

    document.getElementById('btn-bonfire-leave').addEventListener('click', () => this.closeModals());
    document.getElementById('btn-shop-leave').addEventListener('click', () => this.closeModals());
    document.getElementById('btn-victory-continue').addEventListener('click', () => this.closeModals());

    document.getElementById('btn-reset-save').addEventListener('click', () => {
      this.saveManager.resetSave();
      this.pendingVigor = 0;
      this.pendingEndurance = 0;
      this.pendingStrength = 0;
      this.displayedSouls = 0;
      this.targetSouls = 0;
      this.elSoulsTotal.textContent = '0';
      this.callbacks.onResetWorld?.();
      this.closeModals();
      this.showToast('已重置存檔，展開全新輪迴');
    });
  }

  _computePendingCost() {
    const baseLv = this.saveManager.data.level;
    const pts = this.pendingVigor + this.pendingEndurance + this.pendingStrength;
    let total = 0;
    for (let i = 0; i < pts; i++) {
      total += getRequiredSouls(baseLv + i);
    }
    return total;
  }

  refreshStats(immediate = false) {
    const p = this.player;
    const s = this.saveManager.data;
    this.hpBar.setPercent(p.hp / Math.max(1, p.maxHP), immediate);
    this.staminaBar.setPercent(p.stamina / Math.max(1, p.maxStamina), immediate);

    this.elKnightMeta.textContent = `IRON KNIGHT · LV.${s.level}`;
    this.elHpNum.textContent = `${Math.ceil(p.hp)} / ${p.maxHP}`;
    this.elEquipArmor.textContent = `${p.armor.name} · ${p.armor.weightLabel}`;

    this.elFlaskCount.textContent = `${p.flasks}`;
    this.elFlaskLiquid.style.height = `${Math.round((p.flasks / p.maxFlasks) * 100)}%`;
    this.elFlaskSlot.classList.toggle('empty', p.flasks <= 0);

    const atk = Math.round(p.weapon.baseDamage + p.strengthBonus * p.weapon.strengthScaling);
    this.elEquipWeapon.textContent = p.weapon.name;
    this.elWeaponDmg.textContent = `${atk}`;
    this.elWeaponSub.textContent = `ATK · 補正 ${p.weapon.scalingGrade}`;
    this.elWeaponCard.classList.toggle('fire-enchanted', Boolean(p.weapon.ambientFire));

    this.targetSouls = s.currentSouls;
  }

  setSouls(newTotal, delta) {
    this.targetSouls = newTotal;
    if (delta > 0) {
      this.elSoulsGain.textContent = `+${delta.toLocaleString()}`;
      this.elSoulsGain.classList.add('visible');
      this._soulsGainTimer = 2.6;
    }
  }

  showBossHUD(bossConfig) {
    this.elBossName.textContent = `${bossConfig.name}`;
    this.elBossSubtitle.textContent = bossConfig.title;
    this._comboDmg = 0;
    this.elBossComboDmg.textContent = '';
    this.bossBar.setPercent(1, true);
    this.elBossHud.classList.add('visible');
  }

  hideBossHUD() {
    this.elBossHud.classList.remove('visible');
    this._comboDmg = 0;
    this.elBossComboDmg.textContent = '';
  }

  onBossDamaged(hp, maxHP, dmg) {
    this.bossBar.setPercent(hp / Math.max(1, maxHP), false);
    this._comboDmg += dmg;
    this._comboResetTimer = 1.6;
    this.elBossComboDmg.textContent = `${this._comboDmg}`;
  }

  setInteractPrompt(text) {
    if (text && !this.activeModal) {
      this.elInteractPrompt.textContent = text;
      this.elInteractPrompt.classList.add('visible');
    } else {
      this.elInteractPrompt.classList.remove('visible');
    }
  }

  updateLockOnDot(screenPos) {
    if (screenPos && screenPos.visible && !this.activeModal) {
      this.elLockOnDot.style.display = 'block';
      this.elLockOnDot.style.left = `${screenPos.x}px`;
      this.elLockOnDot.style.top = `${screenPos.y}px`;
      this.elCenterReticle.classList.add('hidden');
    } else {
      this.elLockOnDot.style.display = 'none';
      this.elCenterReticle.classList.toggle('hidden', Boolean(this.activeModal));
    }
  }

  showBanner(type) {
    this.elBanner.className = 'banner-overlay active';
    if (type === 'YOU_DIED') {
      this.elBanner.classList.add('type-died');
      this.elBannerMain.textContent = 'YOU DIED';
      this.elBannerEcho.textContent = 'YOU DIED';
      this.elBannerSub.textContent = '魂歸營火';
      this.audio.playYouDied();
    } else if (type === 'VICTORY') {
      this.elBanner.classList.add('type-felled');
      this.elBannerMain.textContent = 'HEIR OF ASH SLAIN';
      this.elBannerEcho.textContent = 'HEIR OF ASH SLAIN';
      this.elBannerSub.textContent = '深淵灰燼王已伏誅';
      this.audio.playBossFelled();
    } else if (type === 'SOULS_RETRIEVED') {
      this.elBanner.classList.add('type-souls');
      this.elBannerMain.textContent = 'SOULS RETRIEVED';
      this.elBannerEcho.textContent = 'SOULS RETRIEVED';
      this.elBannerSub.textContent = '遺失靈魂已取回';
    } else {
      this.elBanner.classList.add('type-felled');
      this.elBannerMain.textContent = 'BOSS FELLED';
      this.elBannerEcho.textContent = 'BOSS FELLED';
      this.elBannerSub.textContent = '強敵討伐';
      this.audio.playBossFelled();
    }

    void this.elBanner.offsetWidth;
    this.elBanner.classList.add('animate');
    this._bannerTimer = 3.6;
  }

  clearBanner() {
    this.elBanner.className = 'banner-overlay';
    this._bannerTimer = 0;
  }

  setFadeBlack(black) {
    this.elCameraFade.classList.toggle('black', black);
  }

  showToast(msg) {
    this.elNoticeToast.textContent = msg;
    this.elNoticeToast.classList.add('visible');
    this._toastTimer = 2.0;
  }

  openBonfireMenu() {
    this.activeModal = 'bonfire';
    this.pendingVigor = 0;
    this.pendingEndurance = 0;
    this.pendingStrength = 0;
    this.renderBonfireMenu();
    this.elBonfireModal.classList.add('open');
    this.setInteractPrompt(null);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  renderBonfireMenu() {
    const s = this.saveManager.data;
    const cost = this._computePendingCost();
    const nextLv = s.level + this.pendingVigor + this.pendingEndurance + this.pendingStrength;
    const newVigor = s.vigor + this.pendingVigor;
    const newEnd = s.endurance + this.pendingEndurance;
    const newStr = s.strength + this.pendingStrength;
    const curDerived = computeDerivedStats(s.vigor, s.endurance, s.strength);
    const nextDerived = computeDerivedStats(newVigor, newEnd, newStr);

    document.getElementById('bf-souls').textContent = s.currentSouls.toLocaleString();
    document.getElementById('bf-cost').textContent = cost.toLocaleString();
    document.getElementById('bf-level').textContent = this.pendingVigor + this.pendingEndurance + this.pendingStrength > 0
      ? `${s.level} → ${nextLv}` : `${s.level}`;

    document.getElementById('bf-vigor').textContent = this.pendingVigor > 0 ? `${s.vigor} → ${newVigor}` : `${s.vigor}`;
    document.getElementById('bf-endurance').textContent = this.pendingEndurance > 0 ? `${s.endurance} → ${newEnd}` : `${s.endurance}`;
    document.getElementById('bf-strength').textContent = this.pendingStrength > 0 ? `${s.strength} → ${newStr}` : `${s.strength}`;

    document.getElementById('bf-hp-preview').textContent = nextDerived.maxHP !== curDerived.maxHP
      ? `${curDerived.maxHP} → ${nextDerived.maxHP}` : `${curDerived.maxHP}`;
    document.getElementById('bf-stamina-preview').textContent = nextDerived.maxStamina !== curDerived.maxStamina
      ? `${curDerived.maxStamina} → ${nextDerived.maxStamina}` : `${curDerived.maxStamina}`;

    const curDmg = Math.round(this.player.weapon.baseDamage + curDerived.strengthBonus * this.player.weapon.strengthScaling);
    const nextDmg = Math.round(this.player.weapon.baseDamage + nextDerived.strengthBonus * this.player.weapon.strengthScaling);
    document.getElementById('bf-dmg-preview').textContent = nextDmg !== curDmg ? `${curDmg} → ${nextDmg}` : `${curDmg}`;

    const confirmBtn = document.getElementById('btn-level-confirm');
    const canAfford = cost > 0 && s.currentSouls >= cost;
    confirmBtn.disabled = !canAfford;
    document.getElementById('bf-cost').classList.toggle('insufficient', cost > s.currentSouls);

    const bossListEl = document.getElementById('bf-boss-list');
    bossListEl.innerHTML = '';
    DT_BOSSES.forEach((b, idx) => {
      const defeated = s.defeatedBossIds.includes(b.id);
      const prevDefeated = idx === 0 || s.defeatedBossIds.includes(DT_BOSSES[idx - 1].id);
      const unlocked = prevDefeated || defeated;
      const selected = s.selectedBossId === b.id;

      const row = document.createElement('button');
      row.className = `boss-select-row ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
      row.disabled = !unlocked;
      row.innerHTML = `
        <div class="boss-row-top">
          <span class="boss-row-name">${b.name}</span>
          <span class="boss-row-badge ${defeated ? 'cleared' : unlocked ? 'ready' : 'sealed'}">
            ${defeated ? '已討伐 · 可重戰' : unlocked ? (selected ? '當前挑戰' : '可挑戰') : '未解鎖'}
          </span>
        </div>
        <div class="boss-row-sub">${b.subtitle} · 獎勵 ${b.soulReward.toLocaleString()} 魂</div>
      `;
      row.addEventListener('click', () => {
        if (!unlocked) return;
        this.saveManager.data.selectedBossId = b.id;
        this.saveManager.save();
        this.callbacks.onSelectBoss?.(b.id);
        this.renderBonfireMenu();
      });
      bossListEl.appendChild(row);
    });
  }

  openShopMenu() {
    this.activeModal = 'shop';
    this.renderShopMenu();
    this.elShopModal.classList.add('open');
    this.setInteractPrompt(null);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  renderShopMenu() {
    const s = this.saveManager.data;
    document.getElementById('shop-souls').textContent = s.currentSouls.toLocaleString();

    const wList = document.getElementById('shop-weapons-list');
    wList.innerHTML = '';
    Object.values(DT_WEAPONS).forEach((w) => {
      const owned = s.ownedWeaponIds.includes(w.id);
      const equipped = s.equippedWeaponId === w.id;
      const bossReqMet = !w.requiresBoss || s.defeatedBossIds.includes(w.requiresBoss);
      const canBuy = !owned && bossReqMet && s.currentSouls >= w.price;

      const card = document.createElement('div');
      card.className = `shop-item ${equipped ? 'equipped' : ''}`;
      card.innerHTML = `
        <div class="shop-item-info">
          <div class="shop-item-title">
            ${w.name}
            ${w.ambientFire ? '<span class="tag-fire">火屬附魔</span>' : ''}
          </div>
          <div class="shop-item-stats">攻擊 ${w.baseDamage} · 力量補正 ${w.scalingGrade} · 精力消耗 ${Math.round(w.staminaCostMult * 100)}%</div>
          <div class="shop-item-desc">${w.desc}</div>
        </div>
        <button class="shop-btn ${equipped ? 'is-equipped' : ''}" ${(!owned && !canBuy) || equipped ? 'disabled' : ''}>
          ${equipped ? '裝備中' : owned ? '切換裝備' : !bossReqMet ? '需先討伐燼火審判者' : `購買 (${w.price.toLocaleString()} 魂)`}
        </button>
      `;
      const btn = card.querySelector('button');
      btn.addEventListener('click', () => {
        if (equipped) return;
        if (owned) {
          this.saveManager.unlockAndEquipWeapon(w.id);
          this.player.reloadEquipmentAndStats(false);
          this.audio.playAnvil();
          this.renderShopMenu();
        } else if (canBuy) {
          this.saveManager.addOrSpendSouls(-w.price);
          this.saveManager.unlockAndEquipWeapon(w.id);
          this.player.reloadEquipmentAndStats(false);
          this.audio.playAnvil();
          this.setSouls(this.saveManager.data.currentSouls, -w.price);
          this.renderShopMenu();
        }
      });
      wList.appendChild(card);
    });

    const aList = document.getElementById('shop-armors-list');
    aList.innerHTML = '';
    Object.values(DT_ARMORS).forEach((a) => {
      const owned = s.ownedArmorIds.includes(a.id);
      const equipped = s.equippedArmorId === a.id;
      const canBuy = !owned && s.currentSouls >= a.price;

      const card = document.createElement('div');
      card.className = `shop-item ${equipped ? 'equipped' : ''}`;
      card.innerHTML = `
        <div class="shop-item-info">
          <div class="shop-item-title">${a.name}</div>
          <div class="shop-item-stats">${a.weightLabel} · 物理減傷 ${Math.round(a.damageReduction * 100)}%</div>
          <div class="shop-item-desc">${a.desc}</div>
        </div>
        <button class="shop-btn ${equipped ? 'is-equipped' : ''}" ${(!owned && !canBuy) || equipped ? 'disabled' : ''}>
          ${equipped ? '裝備中' : owned ? '切換裝備' : `購買 (${a.price.toLocaleString()} 魂)`}
        </button>
      `;
      const btn = card.querySelector('button');
      btn.addEventListener('click', () => {
        if (equipped) return;
        if (owned) {
          this.saveManager.unlockAndEquipArmor(a.id);
          this.player.reloadEquipmentAndStats(false);
          this.audio.playAnvil();
          this.renderShopMenu();
        } else if (canBuy) {
          this.saveManager.addOrSpendSouls(-a.price);
          this.saveManager.unlockAndEquipArmor(a.id);
          this.player.reloadEquipmentAndStats(false);
          this.audio.playAnvil();
          this.setSouls(this.saveManager.data.currentSouls, -a.price);
          this.renderShopMenu();
        }
      });
      aList.appendChild(card);
    });
  }

  openVictoryScreen() {
    this.activeModal = 'victory';
    const s = this.saveManager.data;
    document.getElementById('vic-level').textContent = s.level;
    document.getElementById('vic-weapon').textContent = this.player.weapon.name;
    document.getElementById('vic-deaths').textContent = s.stats.deaths;
    document.getElementById('vic-dodges').textContent = s.stats.perfectDodges;
    this.elVictoryModal.classList.add('open');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  closeModals() {
    this.activeModal = null;
    this.elBonfireModal.classList.remove('open');
    this.elShopModal.classList.remove('open');
    this.elVictoryModal.classList.remove('open');
    this.callbacks.onModalClosed?.();
  }

  update(dt) {
    this.hpBar.update(dt);
    this.staminaBar.update(dt);
    this.bossBar.update(dt);

    if (Math.abs(this.displayedSouls - this.targetSouls) > 0.5) {
      this.displayedSouls = fInterpTo(this.displayedSouls, this.targetSouls, dt, 6.5);
      this.elSoulsTotal.textContent = Math.round(this.displayedSouls).toLocaleString();
    } else if (this.displayedSouls !== this.targetSouls) {
      this.displayedSouls = this.targetSouls;
      this.elSoulsTotal.textContent = Math.round(this.targetSouls).toLocaleString();
    }

    if (this._soulsGainTimer > 0) {
      this._soulsGainTimer -= dt;
      if (this._soulsGainTimer <= 0) {
        this.elSoulsGain.classList.remove('visible');
      }
    }

    if (this._comboResetTimer > 0) {
      this._comboResetTimer -= dt;
      if (this._comboResetTimer <= 0) {
        this._comboDmg = 0;
        this.elBossComboDmg.textContent = '';
      }
    }

    if (this._bannerTimer > 0) {
      this._bannerTimer -= dt;
      if (this._bannerTimer <= 0) {
        this.clearBanner();
      }
    }

    if (this._toastTimer > 0) {
      this._toastTimer -= dt;
      if (this._toastTimer <= 0) {
        this.elNoticeToast.classList.remove('visible');
      }
    }
  }
}
