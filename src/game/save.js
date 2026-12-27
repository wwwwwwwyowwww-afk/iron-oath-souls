// SG_SoulsSaveData & GI_SoulsGameInstance (localStorage persistence)

const SAVE_KEY = 'iron_oath_souls_save_v1';

export function createDefaultSave() {
  return {
    version: 1,
    lastBonfireId: 'Bonfire_Sanctuary',
    defeatedBossIds: [],
    selectedBossId: 'Boss_IronWarden',
    currentSouls: 0,
    ownedWeaponIds: ['Weapon_IronGreatsword'],
    equippedWeaponId: 'Weapon_IronGreatsword',
    ownedArmorIds: ['Armor_KnightPlate'],
    equippedArmorId: 'Armor_KnightPlate',
    level: 1,
    vigor: 10,
    endurance: 10,
    strength: 12,
    hasDroppedSouls: false,
    droppedSoulAmount: 0,
    droppedSoulLocation: [0, 0, 12],
    stats: {
      deaths: 0,
      perfectDodges: 0,
      bossesFelled: 0
    }
  };
}

export class GameSaveManager {
  constructor() {
    this.data = this.load();
    this.onSaveListeners = [];
  }

  onSave(fn) {
    this.onSaveListeners.push(fn);
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw);
      return {
        ...createDefaultSave(),
        ...parsed,
        stats: { ...createDefaultSave().stats, ...(parsed.stats || {}) }
      };
    } catch {
      return createDefaultSave();
    }
  }

  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
      for (const fn of this.onSaveListeners) fn();
    } catch {
      // Ignore storage quota errors
    }
  }

  resetSave() {
    this.data = createDefaultSave();
    this.save();
    return this.data;
  }

  markBossDefeated(bossId, soulReward) {
    if (!this.data.defeatedBossIds.includes(bossId)) {
      this.data.defeatedBossIds.push(bossId);
      this.data.stats.bossesFelled += 1;
    }
    this.data.currentSouls += soulReward;
    this.save();
  }

  addOrSpendSouls(delta) {
    this.data.currentSouls = Math.max(0, Math.min(9999999, this.data.currentSouls + delta));
    this.save();
  }

  saveDroppedSouls(amount, location) {
    this.data.currentSouls = 0;
    this.data.hasDroppedSouls = true;
    this.data.droppedSoulAmount = amount;
    this.data.droppedSoulLocation = [location[0], location[1], location[2]];
    this.data.stats.deaths += 1;
    this.save();
  }

  clearDroppedSouls(keepPlayerSouls) {
    this.data.hasDroppedSouls = false;
    this.data.droppedSoulAmount = 0;
    this.data.droppedSoulLocation = [0, 0, 12];
    if (!keepPlayerSouls) {
      this.data.currentSouls = 0;
      this.data.stats.deaths += 1;
    }
    this.save();
  }

  unlockAndEquipWeapon(weaponId) {
    if (!this.data.ownedWeaponIds.includes(weaponId)) {
      this.data.ownedWeaponIds.push(weaponId);
    }
    this.data.equippedWeaponId = weaponId;
    this.save();
  }

  unlockAndEquipArmor(armorId) {
    if (!this.data.ownedArmorIds.includes(armorId)) {
      this.data.ownedArmorIds.push(armorId);
    }
    this.data.equippedArmorId = armorId;
    this.save();
  }

  applyLevelUp(dVigor, dEndurance, dStrength, cost) {
    this.data.currentSouls = Math.max(0, this.data.currentSouls - cost);
    this.data.vigor += dVigor;
    this.data.endurance += dEndurance;
    this.data.strength += dStrength;
    this.data.level += dVigor + dEndurance + dStrength;
    this.save();
  }
}
