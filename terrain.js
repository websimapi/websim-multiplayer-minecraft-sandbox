// New file for terrain generation
import { BLOCKS } from './constants.js';

// Define chunk size since it's not defined in the provided constants.js
const CHUNK_SIZE = 16;

// Noise function (simplified Perlin-like)
function noise(x, z, seed) {
  // Simple deterministic noise function
  const X = Math.floor(x * 1000 + seed) % 2048;
  const Z = Math.floor(z * 1000 + seed) % 2048;
  const n = (X * 3456 + Z * 17849) % 65536;
  return n / 65536;
}

// Interpolated noise
function smoothNoise(x, z, seed) {
  const corners = (
    noise(x-1, z-1, seed) + noise(x+1, z-1, seed) + 
    noise(x-1, z+1, seed) + noise(x+1, z+1, seed)
  ) / 16;
  
  const sides = (
    noise(x-1, z, seed) + noise(x+1, z, seed) + 
    noise(x, z-1, seed) + noise(x, z+1, seed)
  ) / 8;
  
  const center = noise(x, z, seed) / 4;
  
  return corners + sides + center;
}

// Generate terrain height
function generateHeight(worldX, worldZ, seed) {
  const scale1 = 0.01;
  const scale2 = 0.05;
  const scale3 = 0.2;
  
  const height1 = smoothNoise(worldX * scale1, worldZ * scale1, seed) * 20;
  const height2 = smoothNoise(worldX * scale2, worldZ * scale2, seed) * 10;
  const height3 = smoothNoise(worldX * scale3, worldZ * scale3, seed) * 5;
  
  const baseHeight = 4;
  const height = Math.floor(baseHeight + height1 + height2 + height3);
  
  return Math.max(1, height); // Minimum height of 1
}

// Generate biome value (0-1)
function generateBiome(worldX, worldZ, seed) {
  const biomeScale = 0.005;
  return smoothNoise(worldX * biomeScale, worldZ * biomeScale, seed + 10000);
}

// Generate chunk terrain
export function generateChunkTerrain(chunkX, chunkZ, seed) {
  const blocks = {};
  const chunkBaseX = chunkX * CHUNK_SIZE;
  const chunkBaseZ = chunkZ * CHUNK_SIZE;
  
  for (let localX = 0; localX < CHUNK_SIZE; localX++) {
    for (let localZ = 0; localZ < CHUNK_SIZE; localZ++) {
      const worldX = chunkBaseX + localX;
      const worldZ = chunkBaseZ + localZ;
      
      // Generate height
      const height = generateHeight(worldX, worldZ, seed);
      
      // Generate biome value
      const biomeValue = generateBiome(worldX, worldZ, seed);
      
      // Determine surface block type based on biome
      let surfaceBlock, subsurfaceBlock;
      
      if (biomeValue < 0.3) {
        // Desert
        surfaceBlock = BLOCKS.SAND;
        subsurfaceBlock = BLOCKS.SAND;
      } else if (biomeValue < 0.6) {
        // Plains
        surfaceBlock = BLOCKS.GRASS;
        subsurfaceBlock = BLOCKS.DIRT;
      } else {
        // Mountains/Stone
        surfaceBlock = BLOCKS.STONE;
        subsurfaceBlock = BLOCKS.STONE;
      }
      
      // Water level is at height 4
      const waterLevel = 4;
      
      // Set surface block
      if (height <= waterLevel) {
        // Water area
        blocks[`${localX},${waterLevel},${localZ}`] = BLOCKS.WATER;
        blocks[`${localX},${height-1},${localZ}`] = BLOCKS.SAND;
      } else {
        // Land area
        blocks[`${localX},${height-1},${localZ}`] = surfaceBlock;
      }
      
      // Add subsurface blocks
      for (let y = height - 2; y >= height - 4; y--) {
        if (y < 0) continue;
        blocks[`${localX},${y},${localZ}`] = subsurfaceBlock;
      }
      
      // Add bedrock and stone
      for (let y = Math.min(height - 5, height - 2); y >= -8; y--) {
        if (y < -8) continue;
        blocks[`${localX},${y},${localZ}`] = BLOCKS.STONE;
      }
      
      // Add trees randomly (only on grass)
      if (surfaceBlock === BLOCKS.GRASS && Math.random() < 0.01) {
        // Tree trunk
        for (let y = height; y < height + 4; y++) {
          blocks[`${localX},${y},${localZ}`] = BLOCKS.WOOD;
        }
        
        // Tree leaves
        for (let lx = -2; lx <= 2; lx++) {
          for (let ly = 0; ly <= 2; ly++) {
            for (let lz = -2; lz <= 2; lz++) {
              // Skip the trunk area
              if (lx === 0 && lz === 0 && ly < 2) continue;
              
              // Add leaves in a sphere-like shape
              const dist = Math.sqrt(lx*lx + ly*ly + lz*lz);
              if (dist <= 2.5) {
                const leafX = localX + lx;
                const leafY = height + 3 + ly;
                const leafZ = localZ + lz;
                
                // Only add if within chunk boundaries
                if (leafX >= 0 && leafX < CHUNK_SIZE && leafZ >= 0 && leafZ < CHUNK_SIZE) {
                  blocks[`${leafX},${leafY},${leafZ}`] = BLOCKS.LEAVES;
                }
              }
            }
          }
        }
      }
    }
  }
  
  return blocks;
}