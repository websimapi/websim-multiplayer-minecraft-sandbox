// Game constants
export const WORLD_SIZE = 32; // 32x32 blocks
export const BLOCK_SIZE = 1;
export const CHUNK_SIZE = 16; // Size of each chunk (16x16 blocks)
export const RENDER_DISTANCE = 3; // Number of chunks to render in each direction
export const WORLD_HEIGHT = 64; // Maximum world height
export const WORLD_DEPTH = 16; // How deep the world goes
export const BLOCKS = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  WOOD: 4,
  LEAVES: 5,
  SAND: 6,
  WATER: 7,
  GLASS: 8
};

// Biome types
export const BIOMES = {
  PLAINS: 0,
  FOREST: 1,
  DESERT: 2,
  MOUNTAINS: 3
};

// Block colors and names
export const BLOCK_COLORS = {
  [BLOCKS.GRASS]: '#5ab552',
  [BLOCKS.DIRT]: '#8b5a2b',
  [BLOCKS.STONE]: '#888888',
  [BLOCKS.WOOD]: '#6d4c41',
  [BLOCKS.LEAVES]: '#388e3c',
  [BLOCKS.SAND]: '#e6c88e',
  [BLOCKS.WATER]: '#2196f3',
  [BLOCKS.GLASS]: '#a5d6f7'
};

export const BLOCK_NAMES = {
  [BLOCKS.GRASS]: 'Grass',
  [BLOCKS.DIRT]: 'Dirt',
  [BLOCKS.STONE]: 'Stone',
  [BLOCKS.WOOD]: 'Wood',
  [BLOCKS.LEAVES]: 'Leaves',
  [BLOCKS.SAND]: 'Sand',
  [BLOCKS.WATER]: 'Water',
  [BLOCKS.GLASS]: 'Glass'
};