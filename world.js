import * as THREE from 'three';
import { BLOCKS, BLOCK_COLORS, CHUNK_SIZE, WORLD_HEIGHT, WORLD_DEPTH, BIOMES } from './constants.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

// Materials
const blockMaterials = {};
for (const [blockType, color] of Object.entries(BLOCK_COLORS)) {
  blockMaterials[blockType] = new THREE.MeshLambertMaterial({ color });
}

// Noise generators
let terrainNoise;
let biomeNoise;
let caveNoise;
let treeNoise;

// Initialize noise with seed
function initNoise(seed) {
  // Convert seed string to number if needed
  const numericSeed = typeof seed === 'string' ? 
    seed.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) : seed;
  
  // Use seed to initialize noise generators
  const random = new Math.seedrandom(numericSeed);
  terrainNoise = new SimplexNoise(random);
  biomeNoise = new SimplexNoise(random);
  caveNoise = new SimplexNoise(random);
  treeNoise = new SimplexNoise(random);
  
  console.log(`Initialized noise generators with seed: ${seed}`);
}

// Create a block mesh
export function createBlockMesh(x, y, z, blockType) {
  if (blockType === BLOCKS.AIR) return null;
  
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = blockMaterials[blockType];
  const mesh = new THREE.Mesh(geometry, material);
  
  mesh.position.set(x, y, z);
  mesh.userData = { blockType, coords: { x, y, z } };
  
  return mesh;
}

// Get chunk coordinates from world coordinates
function getChunkCoords(x, z) {
  return {
    chunkX: Math.floor(x / CHUNK_SIZE),
    chunkZ: Math.floor(z / CHUNK_SIZE)
  };
}

// Get local coordinates within a chunk
export function getLocalCoords(x, z) {
  return {
    localX: ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE,
    localZ: ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE
  };
}

// Generate biome for a position
function getBiome(x, z) {
  const biomeValue = biomeNoise.noise(x * 0.01, z * 0.01);
  
  if (biomeValue > 0.6) return BIOMES.MOUNTAINS;
  if (biomeValue > 0.3) return BIOMES.FOREST;
  if (biomeValue > -0.3) return BIOMES.PLAINS;
  return BIOMES.DESERT;
}

// Generate terrain height at a position
function getTerrainHeight(x, z, biome) {
  // Base terrain
  let height = terrainNoise.noise(x * 0.05, z * 0.05) * 8;
  
  // Add smaller details
  height += terrainNoise.noise(x * 0.1, z * 0.1) * 4;
  height += terrainNoise.noise(x * 0.2, z * 0.2) * 2;
  
  // Adjust height based on biome
  switch (biome) {
    case BIOMES.MOUNTAINS:
      height += 20 + terrainNoise.noise(x * 0.03, z * 0.03) * 15;
      break;
    case BIOMES.FOREST:
      height += 5 + terrainNoise.noise(x * 0.1, z * 0.1) * 3;
      break;
    case BIOMES.PLAINS:
      height += 2;
      break;
    case BIOMES.DESERT:
      height = Math.abs(height) * 0.5 + 1; // Flatter
      break;
  }
  
  // Convert to integer
  return Math.floor(height);
}

// Check if a position should have a cave
function isCave(x, y, z) {
  const caveValue = caveNoise.noise(x * 0.1, y * 0.1, z * 0.1);
  return caveValue > 0.7; // Adjust threshold to control cave density
}

// Generate a chunk
function generateChunk(chunkX, chunkZ, seed) {
  if (!terrainNoise) {
    initNoise(seed);
  }
  
  const blocks = {};
  const worldX = chunkX * CHUNK_SIZE;
  const worldZ = chunkZ * CHUNK_SIZE;
  
  // Generate terrain
  for (let x = 0; x < CHUNK_SIZE; x++) {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      const absX = worldX + x;
      const absZ = worldZ + z;
      
      // Determine biome
      const biome = getBiome(absX, absZ);
      
      // Get terrain height at this position
      const terrainHeight = getTerrainHeight(absX, absZ, biome);
      
      // Generate blocks from bedrock up to surface
      for (let y = -WORLD_DEPTH; y <= terrainHeight; y++) {
        // Skip if this position should be a cave
        if (y < terrainHeight - 1 && y > -WORLD_DEPTH + 2 && isCave(absX, y, absZ)) {
          continue; // Air block (don't add to blocks object)
        }
        
        let blockType;
        
        // Bedrock at bottom
        if (y <= -WORLD_DEPTH + 1) {
          blockType = BLOCKS.STONE;
        }
        // Surface block depends on biome
        else if (y === terrainHeight) {
          switch (biome) {
            case BIOMES.DESERT:
              blockType = BLOCKS.SAND;
              break;
            case BIOMES.MOUNTAINS:
              blockType = y > 20 ? BLOCKS.STONE : BLOCKS.GRASS;
              break;
            default:
              blockType = BLOCKS.GRASS;
          }
        }
        // Subsurface blocks (3 blocks below surface)
        else if (y >= terrainHeight - 3) {
          switch (biome) {
            case BIOMES.DESERT:
              blockType = BLOCKS.SAND;
              break;
            case BIOMES.MOUNTAINS:
              blockType = y > 18 ? BLOCKS.STONE : BLOCKS.DIRT;
              break;
            default:
              blockType = BLOCKS.DIRT;
          }
        }
        // Stone below that
        else {
          blockType = BLOCKS.STONE;
        }
        
        // Add block to chunk data
        blocks[`${x},${y},${z}`] = blockType;
      }
      
      // Generate water for areas below sea level
      if (terrainHeight < 0) {
        for (let y = terrainHeight + 1; y <= 0; y++) {
          blocks[`${x},${y},${z}`] = BLOCKS.WATER;
        }
      }
      
      // Generate trees in forest biomes
      if (biome === BIOMES.FOREST && terrainHeight > 0) {
        const treeValue = treeNoise.noise(absX * 0.2, absZ * 0.2);
        if (treeValue > 0.7) {
          // Tree trunk
          const treeHeight = 4 + Math.floor(Math.random() * 3);
          for (let y = terrainHeight + 1; y <= terrainHeight + treeHeight; y++) {
            blocks[`${x},${y},${z}`] = BLOCKS.WOOD;
          }
          
          // Tree leaves
          for (let lx = -2; lx <= 2; lx++) {
            for (let ly = -1; ly <= 2; ly++) {
              for (let lz = -2; lz <= 2; lz++) {
                // Skip trunk positions and corners for a more natural shape
                if ((lx === 0 && lz === 0) || (Math.abs(lx) === 2 && Math.abs(lz) === 2)) {
                  continue;
                }
                
                const leafX = x + lx;
                const leafY = terrainHeight + treeHeight + ly;
                const leafZ = z + lz;
                
                // Only add leaves that are within the chunk
                if (leafX >= 0 && leafX < CHUNK_SIZE && leafZ >= 0 && leafZ < CHUNK_SIZE) {
                  // Don't overwrite existing blocks
                  const key = `${leafX},${leafY},${leafZ}`;
                  if (!blocks[key]) {
                    blocks[key] = BLOCKS.LEAVES;
                  }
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

// Initialize the world
export async function initWorld(room, scene) {
  try {
    console.log("Initializing world...");
    
    // Try to get world seed
    let worldSeedRecord = room.collection('world_seed').getList();
    let worldSeed;
    
    if (!worldSeedRecord || worldSeedRecord.length === 0) {
      // Create a new world seed if none exists
      worldSeed = Math.floor(Math.random() * 1000000).toString();
      console.log("Creating new world with seed:", worldSeed);
      
      try {
        await room.collection('world_seed').create({
          seed: worldSeed
        });
        console.log("World seed saved");
      } catch (error) {
        console.error("Failed to save world seed:", error);
        // Continue anyway with the generated seed
      }
    } else {
      worldSeed = worldSeedRecord[0].seed;
      console.log("Using existing world seed:", worldSeed);
    }
    
    // Initialize noise generators with the seed
    initNoise(worldSeed);
    
    return {
      seed: worldSeed,
      chunks: {} // Will store loaded chunks
    };
  } catch (error) {
    console.error("Error initializing world:", error);
    document.getElementById('loading').textContent = 'Error loading world. Please refresh the page.';
    throw error;
  }
}

// Load a chunk
export async function loadChunk(room, scene, blockMeshes, chunkX, chunkZ, worldData) {
  const chunkKey = `${chunkX},${chunkZ}`;
  console.log(`Loading chunk ${chunkKey}`);
  
  // Check if we already have this chunk
  if (worldData.chunks[chunkKey]) {
    console.log(`Chunk ${chunkKey} already loaded`);
    return worldData.chunks[chunkKey];
  }
  
  // Try to get the chunk from the database
  let chunkRecords = room.collection('chunk').filter({ chunkKey }).getList();
  let chunkData;
  
  if (!chunkRecords || chunkRecords.length === 0) {
    // Generate the chunk if it doesn't exist
    console.log(`Generating new chunk ${chunkKey}`);
    const blocks = generateChunk(chunkX, chunkZ, worldData.seed);
    
    // Save the chunk
    try {
      chunkData = await room.collection('chunk').create({
        chunkKey,
        chunkX,
        chunkZ,
        blocks
      });
      console.log(`New chunk ${chunkKey} created with ID:`, chunkData.id);
    } catch (error) {
      console.error(`Failed to create chunk ${chunkKey}:`, error);
      // Continue with the generated data even if saving failed
      chunkData = {
        id: null,
        chunkKey,
        chunkX,
        chunkZ,
        blocks
      };
    }
  } else {
    console.log(`Loading existing chunk ${chunkKey} from database`);
    chunkData = chunkRecords[0];
  }
  
  // Store the chunk data
  worldData.chunks[chunkKey] = chunkData;
  
  // Render the chunk
  renderChunk(scene, chunkData, blockMeshes, chunkX, chunkZ);
  
  return chunkData;
}

// Render a chunk
export function renderChunk(scene, chunkData, blockMeshes, chunkX, chunkZ) {
  const worldX = chunkX * CHUNK_SIZE;
  const worldZ = chunkZ * CHUNK_SIZE;
  
  // Render blocks
  for (const [localCoords, blockType] of Object.entries(chunkData.blocks)) {
    if (blockType === BLOCKS.AIR) continue;
    
    const [x, y, z] = localCoords.split(',').map(Number);
    const worldCoordX = worldX + x;
    const worldCoordZ = worldZ + z;
    const worldCoords = `${worldCoordX},${y},${worldCoordZ}`;
    
    // Remove existing block if there is one
    if (blockMeshes[worldCoords]) {
      scene.remove(blockMeshes[worldCoords]);
      delete blockMeshes[worldCoords];
    }
    
    const mesh = createBlockMesh(worldCoordX, y, worldCoordZ, blockType);
    
    if (mesh) {
      scene.add(mesh);
      blockMeshes[worldCoords] = mesh;
    }
  }
}

// Update a block in the world
export async function updateBlock(room, scene, worldData, blockMeshes, x, y, z, blockType) {
  // Get chunk coordinates
  const { chunkX, chunkZ } = getChunkCoords(x, z);
  const { localX, localZ } = getLocalCoords(x, z);
  const chunkKey = `${chunkX},${chunkZ}`;
  
  // Make sure the chunk is loaded
  if (!worldData.chunks[chunkKey]) {
    await loadChunk(room, scene, blockMeshes, chunkX, chunkZ, worldData);
  }
  
  const chunkData = worldData.chunks[chunkKey];
  const localCoords = `${localX},${y},${localZ}`;
  const worldCoords = `${x},${y},${z}`;
  
  // Update local chunk data
  if (blockType === BLOCKS.AIR) {
    delete chunkData.blocks[localCoords];
  } else {
    chunkData.blocks[localCoords] = blockType;
  }
  
  // Update the block visually
  if (blockMeshes[worldCoords]) {
    scene.remove(blockMeshes[worldCoords]);
    delete blockMeshes[worldCoords];
  }
  
  if (blockType !== BLOCKS.AIR) {
    const mesh = createBlockMesh(x, y, z, blockType);
    if (mesh) {
      scene.add(mesh);
      blockMeshes[worldCoords] = mesh;
    }
  }
  
  try {
    // Send update to the database
    await room.collection('chunk').update(chunkData.id, {
      blocks: {...chunkData.blocks} // Create a new object to ensure the update is detected
    });
    
    // Broadcast the block update to other players
    room.send({
      type: 'blockUpdate',
      x, y, z, blockType,
      chunkX, chunkZ,
      clientId: room.party.client.id,
      username: room.party.client.username
    });
  } catch (error) {
    console.error("Failed to update chunk in database:", error);
  }
}

// Load chunks around player
export async function loadChunksAroundPlayer(room, scene, worldData, blockMeshes, playerX, playerZ, renderDistance) {
  const centerChunkX = Math.floor(playerX / CHUNK_SIZE);
  const centerChunkZ = Math.floor(playerZ / CHUNK_SIZE);
  
  const chunksToLoad = [];
  const loadedKeys = Object.keys(worldData.chunks);
  
  // Determine chunks to load in a spiral pattern, starting from the center
  for (let d = 0; d <= renderDistance; d++) {
    if (d === 0) {
      // Center chunk
      chunksToLoad.push({ x: centerChunkX, z: centerChunkZ });
    } else {
      // Add chunks in a square pattern around the center
      for (let i = -d; i <= d; i++) {
        chunksToLoad.push({ x: centerChunkX + i, z: centerChunkZ - d }); // Top
        chunksToLoad.push({ x: centerChunkX + i, z: centerChunkZ + d }); // Bottom
      }
      for (let i = -d + 1; i <= d - 1; i++) {
        chunksToLoad.push({ x: centerChunkX - d, z: centerChunkZ + i }); // Left
        chunksToLoad.push({ x: centerChunkX + d, z: centerChunkZ + i }); // Right
      }
    }
  }
  
  // Load chunks in order
  const loadPromises = chunksToLoad.map(({ x, z }) => 
    loadChunk(room, scene, blockMeshes, x, z, worldData)
  );
  
  // Wait for all chunks to load
  await Promise.all(loadPromises);
  
  // Unload chunks that are too far away (optional for performance)
  for (const key of loadedKeys) {
    const [chunkX, chunkZ] = key.split(',').map(Number);
    const distX = Math.abs(chunkX - centerChunkX);
    const distZ = Math.abs(chunkZ - centerChunkZ);
    
    if (Math.max(distX, distZ) > renderDistance + 1) {
      // Unload chunk meshes
      for (const worldCoords in blockMeshes) {
        const [x, y, z] = worldCoords.split(',').map(Number);
        const { chunkX: bx, chunkZ: bz } = getChunkCoords(x, z);
        
        if (bx === chunkX && bz === chunkZ) {
          scene.remove(blockMeshes[worldCoords]);
          delete blockMeshes[worldCoords];
        }
      }
      
      // Remove chunk from loaded chunks
      delete worldData.chunks[key];
    }
  }
}