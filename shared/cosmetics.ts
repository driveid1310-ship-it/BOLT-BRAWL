import { CosmeticLoadout, PlayerProfile } from './types';

export interface CosmeticItem {
  id: string;
  category: 'skin' | 'armorColor' | 'weaponStyle' | 'badge' | 'title' | 'victoryAnim';
  name: string;
  description: string;
  previewColor?: string;
  unlockRequirement: string;
}

export const DEFAULT_COSMETICS: CosmeticLoadout = {
  skin: 'standard',
  armorColor: 'gunmetal',
  weaponStyle: 'factory',
  badge: 'rookie',
  title: 'Arena Contender',
  victoryAnim: 'pulse',
};

export const ARMOR_COLOR_MAP: Record<string, { body: string; trim: string; name: string }> = {
  gunmetal: { body: '#252f3f', trim: '#475569', name: 'Gunmetal Steel' },
  crimson: { body: '#451a24', trim: '#ef4444', name: 'Crimson Forge' },
  cobalt: { body: '#172554', trim: '#3b82f6', name: 'Cobalt Reactor' },
  toxic: { body: '#1a2e1a', trim: '#84cc16', name: 'Toxic Isotope' },
  gold_alloy: { body: '#422006', trim: '#f59e0b', name: 'Gilded Alloy' },
  obsidian: { body: '#0f172a', trim: '#a855f7', name: 'Obsidian Void' },
};

export const SKIN_STYLES: Record<string, { pattern: 'solid' | 'striped' | 'carbon' | 'hazard'; name: string }> = {
  standard: { pattern: 'solid', name: 'Factory Issue' },
  striped: { pattern: 'striped', name: 'Racing Stripes' },
  carbon: { pattern: 'carbon', name: 'Carbon Weave' },
  hazard: { pattern: 'hazard', name: 'Hazard Chevrons' },
};

export const WEAPON_STYLES: Record<string, { glow: string | null; name: string }> = {
  factory: { glow: null, name: 'Standard Steel' },
  plasma_edge: { glow: '#38bdf8', name: 'Plasma Edge' },
  molten_core: { glow: '#f97316', name: 'Molten Core' },
  volt_arc: { glow: '#facc15', name: 'High-Voltage Arc' },
};

export const BADGE_ICONS: Record<string, { label: string; symbol: string }> = {
  rookie: { label: 'Rookie Bolt', symbol: '⚡' },
  brawler: { label: 'Heavy Brawler', symbol: '⚔️' },
  sharpshooter: { label: 'Rail Marksman', symbol: '🎯' },
  survivor: { label: 'Wave Survivor', symbol: '🛡️' },
  champion: { label: 'Arena Champion', symbol: '🏆' },
  grandmaster: { label: 'Grandmaster Core', symbol: '👑' },
};

export const VICTORY_ANIMS: Record<string, { name: string; color: string }> = {
  pulse: { name: 'Shockwave Pulse', color: '#38bdf8' },
  confetti: { name: 'Spark Cascade', color: '#facc15' },
  overcharge: { name: 'Reactor Overcharge', color: '#f97316' },
  crown: { name: 'Champion Halo', color: '#a855f7' },
};

export const COSMETIC_CATALOG: CosmeticItem[] = [
  // Skins
  { id: 'skin:standard', category: 'skin', name: 'Factory Issue', description: 'Standard brushed steel plating.', unlockRequirement: 'Unlocked by default' },
  { id: 'skin:striped', category: 'skin', name: 'Racing Stripes', description: 'Twin high-contrast speed stripes.', unlockRequirement: 'Play 3 matches' },
  { id: 'skin:carbon', category: 'skin', name: 'Carbon Weave', description: 'Tactical composite chassis finish.', unlockRequirement: 'Win 3 matches' },
  { id: 'skin:hazard', category: 'skin', name: 'Hazard Chevrons', description: 'Industrial warning-stripe plating.', unlockRequirement: 'Eliminate 25 robots' },

  // Armor Colors
  { id: 'armorColor:gunmetal', category: 'armorColor', name: 'Gunmetal Steel', description: 'Default industrial slate.', previewColor: '#475569', unlockRequirement: 'Unlocked by default' },
  { id: 'armorColor:crimson', category: 'armorColor', name: 'Crimson Forge', description: 'Heated foundry red plating.', previewColor: '#ef4444', unlockRequirement: 'Eliminate 10 robots' },
  { id: 'armorColor:cobalt', category: 'armorColor', name: 'Cobalt Reactor', description: 'Deep reactor blue finish.', previewColor: '#3b82f6', unlockRequirement: 'Win 1 match' },
  { id: 'armorColor:toxic', category: 'armorColor', name: 'Toxic Isotope', description: 'Radioactive lime trim.', previewColor: '#84cc16', unlockRequirement: 'Reach Survival Wave 3' },
  { id: 'armorColor:gold_alloy', category: 'armorColor', name: 'Gilded Alloy', description: 'Championship gold chassis.', previewColor: '#f59e0b', unlockRequirement: 'Reach Gold tier (1200+ SR)' },
  { id: 'armorColor:obsidian', category: 'armorColor', name: 'Obsidian Void', description: 'Dark matter purple trim.', previewColor: '#a855f7', unlockRequirement: 'Reach Platinum tier (1400+ SR)' },

  // Weapon Styles
  { id: 'weaponStyle:factory', category: 'weaponStyle', name: 'Standard Steel', description: 'Unmodified weapon hardware.', unlockRequirement: 'Unlocked by default' },
  { id: 'weaponStyle:plasma_edge', category: 'weaponStyle', name: 'Plasma Edge', description: 'Cyan ionized weapon glow.', previewColor: '#38bdf8', unlockRequirement: 'Deal 1,500 total damage' },
  { id: 'weaponStyle:molten_core', category: 'weaponStyle', name: 'Molten Core', description: 'Superheated orange edge.', previewColor: '#f97316', unlockRequirement: 'Eliminate 20 robots' },
  { id: 'weaponStyle:volt_arc', category: 'weaponStyle', name: 'High-Voltage Arc', description: 'Electric yellow discharge.', previewColor: '#facc15', unlockRequirement: 'Win 5 matches' },

  // Badges
  { id: 'badge:rookie', category: 'badge', name: 'Rookie Bolt', description: 'Standard pilot insignia.', unlockRequirement: 'Unlocked by default' },
  { id: 'badge:brawler', category: 'badge', name: 'Heavy Brawler', description: 'Close-combat veteran badge.', unlockRequirement: 'Eliminate 15 robots' },
  { id: 'badge:sharpshooter', category: 'badge', name: 'Rail Marksman', description: 'Precision striker insignia.', unlockRequirement: 'Deal 2,500 total damage' },
  { id: 'badge:survivor', category: 'badge', name: 'Wave Survivor', description: 'Endurance combat badge.', unlockRequirement: 'Reach Survival Wave 4' },
  { id: 'badge:champion', category: 'badge', name: 'Arena Champion', description: 'Proven match winner.', unlockRequirement: 'Win 5 matches' },
  { id: 'badge:grandmaster', category: 'badge', name: 'Grandmaster Core', description: 'Elite competitive rank.', unlockRequirement: 'Reach Diamond tier (1600+ SR)' },

  // Titles
  { id: 'title:Arena Contender', category: 'title', name: 'Arena Contender', description: 'Default pilot title.', unlockRequirement: 'Unlocked by default' },
  { id: 'title:Scrap Collector', category: 'title', name: 'Scrap Collector', description: '10+ career eliminations.', unlockRequirement: 'Eliminate 10 robots' },
  { id: 'title:Iron Tactician', category: 'title', name: 'Iron Tactician', description: '3+ career victories.', unlockRequirement: 'Win 3 matches' },
  { id: 'title:Wave Breaker', category: 'title', name: 'Wave Breaker', description: 'Survived intense bot waves.', unlockRequirement: 'Reach Survival Wave 3' },
  { id: 'title:Apex Striker', category: 'title', name: 'Apex Striker', description: 'High-ranking arena ace.', unlockRequirement: 'Reach Gold tier (1200+ SR)' },

  // Victory Animations
  { id: 'victoryAnim:pulse', category: 'victoryAnim', name: 'Shockwave Pulse', description: 'Expanding cyan victory ring.', unlockRequirement: 'Unlocked by default' },
  { id: 'victoryAnim:confetti', category: 'victoryAnim', name: 'Spark Cascade', description: 'Golden celebratory sparks.', unlockRequirement: 'Win 1 match' },
  { id: 'victoryAnim:overcharge', category: 'victoryAnim', name: 'Reactor Overcharge', description: 'Blazing orange aura burst.', unlockRequirement: 'Win 5 matches' },
  { id: 'victoryAnim:crown', category: 'victoryAnim', name: 'Champion Halo', description: 'Royal violet victory halo.', unlockRequirement: 'Reach Platinum tier (1400+ SR)' },
];

export function evaluateCosmeticUnlocks(profile: PlayerProfile): string[] {
  const unlocked = new Set<string>(profile.unlockedCosmetics || []);
  // Defaults
  unlocked.add('skin:standard');
  unlocked.add('armorColor:gunmetal');
  unlocked.add('weaponStyle:factory');
  unlocked.add('badge:rookie');
  unlocked.add('title:Arena Contender');
  unlocked.add('victoryAnim:pulse');

  if (profile.totalMatches >= 3) unlocked.add('skin:striped');
  if (profile.wins >= 1) {
    unlocked.add('armorColor:cobalt');
    unlocked.add('victoryAnim:confetti');
  }
  if (profile.wins >= 3) {
    unlocked.add('skin:carbon');
    unlocked.add('title:Iron Tactician');
  }
  if (profile.wins >= 5) {
    unlocked.add('weaponStyle:volt_arc');
    unlocked.add('badge:champion');
    unlocked.add('victoryAnim:overcharge');
  }
  if (profile.totalKills >= 10) {
    unlocked.add('armorColor:crimson');
    unlocked.add('title:Scrap Collector');
  }
  if (profile.totalKills >= 15) unlocked.add('badge:brawler');
  if (profile.totalKills >= 20) unlocked.add('weaponStyle:molten_core');
  if (profile.totalKills >= 25) unlocked.add('skin:hazard');
  if (profile.totalDamage >= 1500) unlocked.add('weaponStyle:plasma_edge');
  if (profile.totalDamage >= 2500) unlocked.add('badge:sharpshooter');
  if (profile.bestSurvivalWave >= 3) {
    unlocked.add('armorColor:toxic');
    unlocked.add('title:Wave Breaker');
  }
  if (profile.bestSurvivalWave >= 4) unlocked.add('badge:survivor');
  if (profile.peakRating >= 1200) {
    unlocked.add('armorColor:gold_alloy');
    unlocked.add('title:Apex Striker');
  }
  if (profile.peakRating >= 1400) {
    unlocked.add('armorColor:obsidian');
    unlocked.add('victoryAnim:crown');
  }
  if (profile.peakRating >= 1600) {
    unlocked.add('badge:grandmaster');
  }

  return Array.from(unlocked);
}

export function sanitizeCosmetics(
  requested: Partial<CosmeticLoadout> | undefined,
  unlocked: string[]
): CosmeticLoadout {
  const allowed = new Set(unlocked);
  const res: CosmeticLoadout = { ...DEFAULT_COSMETICS };
  if (!requested) return res;

  if (requested.skin && allowed.has(`skin:${requested.skin}`)) res.skin = requested.skin;
  if (requested.armorColor && allowed.has(`armorColor:${requested.armorColor}`))
    res.armorColor = requested.armorColor;
  if (requested.weaponStyle && allowed.has(`weaponStyle:${requested.weaponStyle}`))
    res.weaponStyle = requested.weaponStyle;
  if (requested.badge && allowed.has(`badge:${requested.badge}`)) res.badge = requested.badge;
  if (requested.title && allowed.has(`title:${requested.title}`)) res.title = requested.title;
  if (requested.victoryAnim && allowed.has(`victoryAnim:${requested.victoryAnim}`))
    res.victoryAnim = requested.victoryAnim;

  return res;
}
