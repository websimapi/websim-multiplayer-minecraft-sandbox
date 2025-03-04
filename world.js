import * as THREE from 'three';
import { BLOCKS, BLOCK_COLORS, CHUNK_SIZE } from './constants.js';
import { generateChunkTerrain } from './terrain.js';

// Materials
const blockMaterials = {};
for (const [blockType, color] of Object.entries(BLOCK_COLORS)) {
  blockMaterials[blockType] = new THREE.MeshLambertMaterial({ color });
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

// Get chunk coordinates from block coordinates
export function getChunkCoords(x, z) {
  return {
    chunkX: Math.floor(x / CHUNK_SIZE),
    chunkZ: Math.floor(z / CHUNK_SIZE)
  };
}

// Get chunk key from chunk coordinates
export function getChunkKey(chunkX, chunkZ) {
  return `${chunkX},${chunkZ}`;
}

// Initialize the world
export async function initWorld(room, scene, seed) {
  try {
    console.log("Initializing world with seed:", seed);
    document.getElementById('loading').textContent = 'Generating world...';
    
    // Load or generate chunks around player
    const chunks = {};
    const loadedChunks = {};
    
    // Load chunks from database
    const chunkRecords = room.collection('chunk').getList();
    
    if (chunkRecords && chunkRecords.length > 0) {
      console.log(`Found ${chunkRecords.length} existing chunks`);
      // Convert array of chunks to object keyed by chunkKey
      chunkRecords.forEach(chunk => {
        chunks[chunk.chunkKey] = chunk;
        loadedChunks[chunk.chunkKey] = true;
      });
    }
    
    // Create initial chunks around spawn if they don't exist
    const startX = -1;
    const startZ = -1;
    const endX = 2;
    const endZ = 2;
    
    for (let chunkX = startX; chunkX < endX; chunkX++) {
      for (let chunkZ = startZ; chunkZ < endZ; chunkZ++) {
        const chunkKey = getChunkKey(chunkX, chunkZ);
        
        if (!loadedChunks[chunkKey]) {
          console.log(`Generating chunk ${chunkKey}`);
          const chunkData = await generateChunk(room, chunkX, chunkZ, seed);
          chunks[chunkKey] = chunkData;
        }
      }
    }
    
    console.log("Initial chunks loaded/generated");
    return chunks;
  } catch (error) {
    console.error("Error initializing world:", error);
    document.getElementById('loading').textContent = 'Error loading world. Please refresh the page.';
    throw error;
  }
}

// Generate a new chunk
async function generateChunk(room, chunkX, chunkZ, seed) {
  try {
    const chunkKey = getChunkKey(chunkX, chunkZ);
    
    // Generate terrain
    const blocks = generateChunkTerrain(chunkX, chunkZ, seed);
    
    // Save to database
    const chunkData = await room.collection('chunk').create({
      chunkKey,
      chunkX,
      chunkZ,
      blocks
    });
    
    console.log(`Created chunk ${chunkKey} with ID ${chunkData.id}`);
    return chunkData;
  } catch (error) {
    console.error(`Error generating chunk ${chunkX},${chunkZ}:`, error);
    throw error;
  }
}

// Load a chunk that isn't currently loaded
export async function loadChunk(room, chunkX, chunkZ, seed) {
  const chunkKey = getChunkKey(chunkX, chunkZ);
  
  // Try to find existing chunk in database
  const existingChunks = room.collection('chunk').filter({chunkKey}).getList();
  
  if (existingChunks && existingChunks.length > 0) {
    console.log(`Loaded existing chunk ${chunkKey}`);
    return existingChunks[0];
  } else {
    // Generate new chunk
    console.log(`Generating new chunk ${chunkKey}`);
    return await generateChunk(room, chunkX, chunkZ, seed);
  }
}

// Render world chunks
export function renderWorld(scene, chunks, blockMeshes) {
  // Clear existing blocks
  Object.values(blockMeshes).forEach(mesh => {
    scene.remove(mesh);
  });
  const newBlockMeshes = {};
  
  // Render all blocks from all chunks
  for (const chunkKey in chunks) {
    const chunk = chunks[chunkKey];
    if (!chunk || !chunk.blocks) continue;
    
    const chunkX = chunk.chunkX;
    const chunkZ = chunk.chunkZ;
    const baseX = chunkX * CHUNK_SIZE;
    const baseZ = chunkZ * CHUNK_SIZE;
    
    // Render blocks
    for (const [blockCoords, blockType] of Object.entries(chunk.blocks)) {
      if (blockType === BLOCKS.AIR) continue;
      
      const [localX, y, localZ] = blockCoords.split(',').map(Number);
      const worldX = baseX + localX;
      const worldZ = baseZ + localZ;
      const worldCoords = `${worldX},${y},${worldZ}`;
      
      const mesh = createBlockMesh(worldX, y, worldZ, blockType);
      
      if (mesh) {
        scene.add(mesh);
        newBlockMeshes[worldCoords] = mesh;
      }
    }
  }
  
  return newBlockMeshes;
}

// Update a block in a chunk
export async function updateBlock(room, chunks, x, y, z, blockType) {
  // Get chunk coordinates
  const { chunkX, chunkZ } = getChunkCoords(x, z);
  const chunkKey = getChunkKey(chunkX, chunkZ);
  
  // Calculate local coordinates within chunk
  const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const localCoords = `${localX},${y},${localZ}`;
  
  // Get or create chunk
  if (!chunks[chunkKey]) {
    console.log(`Chunk ${chunkKey} not loaded, loading...`);
    chunks[chunkKey] = await loadChunk(room, chunkX, chunkZ, room.worldSeed);
  }
  
  const chunk = chunks[chunkKey];
  
  // Update block in chunk
  if (blockType === BLOCKS.AIR) {
    delete chunk.blocks[localCoords];
  } else {
    chunk.blocks[localCoords] = blockType;
  }
  
  try {
    // Update the database
    await room.collection('chunk').update(chunk.id, {
      blocks: {...chunk.blocks} // Create new object to ensure update is detected
    });
    
    return true;
  } catch (error) {
    console.error(`Failed to update chunk ${chunkKey}:`, error);
    return false;
  }
}