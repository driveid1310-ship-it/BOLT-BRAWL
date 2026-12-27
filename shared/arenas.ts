import { ArenaDefinition, ArenaId } from './types';

export const ARENAS: Record<ArenaId, ArenaDefinition> = {
  foundry: {
    id: 'foundry',
    name: 'Industrial Foundry',
    subtitle: 'Smelting Floor & Grinder Pits',
    description:
      'Classic steel bunker layout with twin grinder pits, plasma vents, and four central kinetic bumper posts.',
    width: 2400,
    height: 1800,
    theme: {
      floorColor: '#0e131b',
      gridColor: 'rgba(148, 163, 184, 0.06)',
      wallFill: '#1e293b',
      wallStroke: '#475569',
      accentColor: '#ff7b00',
    },
    walls: [
      // Four corner L-shaped steel bunkers
      { id: 'nw-h', x: 360, y: 300, width: 220, height: 42 },
      { id: 'nw-v', x: 360, y: 342, width: 42, height: 180 },
      { id: 'ne-h', x: 1820, y: 300, width: 220, height: 42 },
      { id: 'ne-v', x: 1998, y: 342, width: 42, height: 180 },
      { id: 'sw-h', x: 360, y: 1458, width: 220, height: 42 },
      { id: 'sw-v', x: 360, y: 1278, width: 42, height: 180 },
      { id: 'se-h', x: 1820, y: 1458, width: 220, height: 42 },
      { id: 'se-v', x: 1998, y: 1278, width: 42, height: 180 },
      // Central diamond steel barriers
      { id: 'mid-n', x: 1120, y: 560, width: 160, height: 48 },
      { id: 'mid-s', x: 1120, y: 1192, width: 160, height: 48 },
      { id: 'mid-w', x: 780, y: 820, width: 48, height: 160 },
      { id: 'mid-e', x: 1572, y: 820, width: 48, height: 160 },
    ],
    hazards: [
      { id: 'haz-west', x: 540, y: 900, radius: 64, kind: 'grinder_pit' },
      { id: 'haz-east', x: 1860, y: 900, radius: 64, kind: 'grinder_pit' },
      { id: 'haz-north', x: 1200, y: 310, radius: 56, kind: 'plasma_vent' },
      { id: 'haz-south', x: 1200, y: 1490, radius: 56, kind: 'plasma_vent' },
    ],
    bumpers: [
      { id: 'bmp-nw', x: 1000, y: 740, radius: 26 },
      { id: 'bmp-ne', x: 1400, y: 740, radius: 26 },
      { id: 'bmp-sw', x: 1000, y: 1060, radius: 26 },
      { id: 'bmp-se', x: 1400, y: 1060, radius: 26 },
    ],
    controlZone: { x: 1200, y: 900, radius: 190 },
    spawnPoints: [
      { x: 200, y: 200 },
      { x: 2200, y: 200 },
      { x: 200, y: 1600 },
      { x: 2200, y: 1600 },
      { x: 220, y: 900 },
      { x: 2180, y: 900 },
      { x: 900, y: 200 },
      { x: 1500, y: 1600 },
    ],
  },

  factory: {
    id: 'factory',
    name: 'Abandoned Factory',
    subtitle: 'Assembly Corridors & Heavy Presses',
    description:
      'Long assembly-line walls create flanking corridors and ambushes around four corner grinder pits.',
    width: 2400,
    height: 1800,
    theme: {
      floorColor: '#111618',
      gridColor: 'rgba(163, 230, 53, 0.05)',
      wallFill: '#242b2e',
      wallStroke: '#526066',
      accentColor: '#a3e635',
    },
    walls: [
      // Assembly line horizontal dividers
      { id: 'fac-nw', x: 420, y: 460, width: 340, height: 48 },
      { id: 'fac-ne', x: 1640, y: 460, width: 340, height: 48 },
      { id: 'fac-sw', x: 420, y: 1292, width: 340, height: 48 },
      { id: 'fac-se', x: 1640, y: 1292, width: 340, height: 48 },
      // Twin central press blocks
      { id: 'fac-c1', x: 940, y: 780, width: 90, height: 240 },
      { id: 'fac-c2', x: 1370, y: 780, width: 90, height: 240 },
      // Outer flank covers
      { id: 'fac-w', x: 260, y: 780, width: 46, height: 240 },
      { id: 'fac-e', x: 2094, y: 780, width: 46, height: 240 },
    ],
    hazards: [
      { id: 'fhaz-nw', x: 640, y: 260, radius: 58, kind: 'grinder_pit' },
      { id: 'fhaz-ne', x: 1760, y: 260, radius: 58, kind: 'grinder_pit' },
      { id: 'fhaz-sw', x: 640, y: 1540, radius: 58, kind: 'grinder_pit' },
      { id: 'fhaz-se', x: 1760, y: 1540, radius: 58, kind: 'grinder_pit' },
    ],
    bumpers: [
      { id: 'fbmp-n', x: 1200, y: 520, radius: 28 },
      { id: 'fbmp-s', x: 1200, y: 1280, radius: 28 },
      { id: 'fbmp-w', x: 680, y: 900, radius: 28 },
      { id: 'fbmp-e', x: 1720, y: 900, radius: 28 },
    ],
    controlZone: { x: 1200, y: 900, radius: 175 },
    spawnPoints: [
      { x: 180, y: 220 },
      { x: 2220, y: 220 },
      { x: 180, y: 1580 },
      { x: 2220, y: 1580 },
      { x: 1200, y: 220 },
      { x: 1200, y: 1580 },
      { x: 460, y: 900 },
      { x: 1940, y: 900 },
    ],
  },

  plasma_lab: {
    id: 'plasma_lab',
    name: 'Plasma Research Facility',
    subtitle: 'Containment Wing & Vent Matrix',
    description:
      'High-tech containment sector with wide rail-slug sightlines and superheated plasma vents.',
    width: 2400,
    height: 1800,
    theme: {
      floorColor: '#0b1220',
      gridColor: 'rgba(0, 229, 255, 0.07)',
      wallFill: '#17253b',
      wallStroke: '#0284c7',
      accentColor: '#00e5ff',
    },
    walls: [
      // Containment pillars around the core
      { id: 'lab-nw', x: 740, y: 520, width: 140, height: 44 },
      { id: 'lab-ne', x: 1520, y: 520, width: 140, height: 44 },
      { id: 'lab-sw', x: 740, y: 1236, width: 140, height: 44 },
      { id: 'lab-se', x: 1520, y: 1236, width: 140, height: 44 },
      // Outer lab baffles
      { id: 'lab-w1', x: 380, y: 660, width: 44, height: 480 },
      { id: 'lab-e1', x: 1976, y: 660, width: 44, height: 480 },
    ],
    hazards: [
      { id: 'lhaz-nw', x: 560, y: 340, radius: 60, kind: 'plasma_vent' },
      { id: 'lhaz-ne', x: 1840, y: 340, radius: 60, kind: 'plasma_vent' },
      { id: 'lhaz-sw', x: 560, y: 1460, radius: 60, kind: 'plasma_vent' },
      { id: 'lhaz-se', x: 1840, y: 1460, radius: 60, kind: 'plasma_vent' },
      { id: 'lhaz-n', x: 1200, y: 260, radius: 52, kind: 'plasma_vent' },
      { id: 'lhaz-s', x: 1200, y: 1540, radius: 52, kind: 'plasma_vent' },
    ],
    bumpers: [
      { id: 'lbmp-1', x: 1020, y: 900, radius: 26 },
      { id: 'lbmp-2', x: 1380, y: 900, radius: 26 },
      { id: 'lbmp-3', x: 1200, y: 700, radius: 26 },
      { id: 'lbmp-4', x: 1200, y: 1100, radius: 26 },
    ],
    controlZone: { x: 1200, y: 900, radius: 195 },
    spawnPoints: [
      { x: 200, y: 200 },
      { x: 2200, y: 200 },
      { x: 200, y: 1600 },
      { x: 2200, y: 1600 },
      { x: 200, y: 900 },
      { x: 2200, y: 900 },
      { x: 960, y: 220 },
      { x: 1440, y: 1580 },
    ],
  },

  combat_dome: {
    id: 'combat_dome',
    name: 'Underground Combat Dome',
    subtitle: 'Close-Quarters Kinetic Pit',
    description:
      'Compact subterranean ring with dense kinetic bumpers and grinder traps built for relentless brawling.',
    width: 2400,
    height: 1800,
    theme: {
      floorColor: '#150f18',
      gridColor: 'rgba(244, 63, 94, 0.06)',
      wallFill: '#291e30',
      wallStroke: '#7e22ce',
      accentColor: '#f43f5e',
    },
    walls: [
      // Ring of diagonal-style bunker blocks
      { id: 'dome-n', x: 1040, y: 360, width: 320, height: 46 },
      { id: 'dome-s', x: 1040, y: 1394, width: 320, height: 46 },
      { id: 'dome-w', x: 520, y: 740, width: 46, height: 320 },
      { id: 'dome-e', x: 1834, y: 740, width: 46, height: 320 },
      // Inner corner shields
      { id: 'dome-nw', x: 760, y: 560, width: 110, height: 42 },
      { id: 'dome-ne', x: 1530, y: 560, width: 110, height: 42 },
      { id: 'dome-sw', x: 760, y: 1198, width: 110, height: 42 },
      { id: 'dome-se', x: 1530, y: 1198, width: 110, height: 42 },
    ],
    hazards: [
      { id: 'dhaz-w', x: 760, y: 900, radius: 58, kind: 'grinder_pit' },
      { id: 'dhaz-e', x: 1640, y: 900, radius: 58, kind: 'grinder_pit' },
      { id: 'dhaz-n', x: 1200, y: 540, radius: 54, kind: 'plasma_vent' },
      { id: 'dhaz-s', x: 1200, y: 1260, radius: 54, kind: 'plasma_vent' },
    ],
    bumpers: [
      { id: 'dbmp-c', x: 1200, y: 900, radius: 32 },
      { id: 'dbmp-nw', x: 960, y: 720, radius: 24 },
      { id: 'dbmp-ne', x: 1440, y: 720, radius: 24 },
      { id: 'dbmp-sw', x: 960, y: 1080, radius: 24 },
      { id: 'dbmp-se', x: 1440, y: 1080, radius: 24 },
    ],
    controlZone: { x: 1200, y: 900, radius: 200 },
    spawnPoints: [
      { x: 240, y: 240 },
      { x: 2160, y: 240 },
      { x: 240, y: 1560 },
      { x: 2160, y: 1560 },
      { x: 240, y: 900 },
      { x: 2160, y: 900 },
      { x: 1200, y: 180 },
      { x: 1200, y: 1620 },
    ],
  },
};

export const ARENA_IDS: ArenaId[] = ['foundry', 'factory', 'plasma_lab', 'combat_dome'];

export function isValidArenaId(raw: unknown): raw is ArenaId {
  return typeof raw === 'string' && ARENA_IDS.includes(raw as ArenaId);
}

export function getArena(id?: ArenaId): ArenaDefinition {
  if (id && ARENAS[id]) return ARENAS[id];
  return ARENAS.foundry;
}

export function getRandomArenaId(): ArenaId {
  return ARENA_IDS[Math.floor(Math.random() * ARENA_IDS.length)];
}
