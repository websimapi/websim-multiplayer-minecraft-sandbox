import * as THREE from 'three';
import { BLOCKS, BLOCK_COLORS } from './constants.js';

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

// Initialize the world
export async function initWorld(room, scene) {
  try {
    console.log("Attempting to load world data...");
    
    // Try to get existing world data first
    let worlds = room.collection('world').getList();
    
    // If no data yet, wait for it with a timeout
    if (!worlds || worlds.length === 0) {
      worlds = await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          console.log("World data timeout - creating new world");
          resolve([]);
        }, 2000);
        
        const unsubscribe = room.collection('world').subscribe(worldData => {
          if (worldData && worldData.length > 0) {
            clearTimeout(timeout);
            unsubscribe();
            resolve(worldData);
          }
        });
      });
    }
    
    let worldData;
    
    if (!worlds || worlds.length === 0) {
      console.log("No existing world found. Creating new world...");
      // Create a flat world with grass on top and dirt underneath
      const blocks = {};
      
      for (let x = 0; x < 32; x++) {
        for (let z = 0; z < 32; z++) {
          // Ground level is y=0
          blocks[`${x},0,${z}`] = BLOCKS.GRASS;
          
          // Dirt underneath
          for (let y = -1; y >= -3; y--) {
            blocks[`${x},${y},${z}`] = BLOCKS.DIRT;
          }
          
          // Stone below dirt
          for (let y = -4; y >= -8; y--) {
            blocks[`${x},${y},${z}`] = BLOCKS.STONE;
          }
        }
      }
      
      // Add some water features
      for (let x = 10; x < 15; x++) {
        for (let z = 10; z < 15; z++) {
          blocks[`${x},0,${z}`] = BLOCKS.WATER;
        }
      }
      
      // Create a small tree
      blocks[`16,0,16`] = BLOCKS.DIRT;
      blocks[`16,1,16`] = BLOCKS.WOOD;
      blocks[`16,2,16`] = BLOCKS.WOOD;
      blocks[`16,3,16`] = BLOCKS.WOOD;
      
      for (let x = 15; x <= 17; x++) {
        for (let y = 4; y <= 5; y++) {
          for (let z = 15; z <= 17; z++) {
            blocks[`${x},${y},${z}`] = BLOCKS.LEAVES;
          }
        }
      }
      
      // Save the world
      try {
        worldData = await room.collection('world').create({
          blocks: blocks
        });
        console.log("New world created with ID:", worldData.id);
      } catch (error) {
        console.error("Failed to create world:", error);
        throw error;
      }
    } else {
      console.log("Loading existing world...");
      worldData = worlds[0];
      console.log("World loaded with ID:", worldData.id);
    }
    
    return worldData;
  } catch (error) {
    console.error("Error initializing world:", error);
    document.getElementById('loading').textContent = 'Error loading world. Please refresh the page.';
    throw error;
  }
}

// Render the world
export function renderWorld(scene, worldData, blockMeshes) {
  // Clear existing blocks
  Object.values(blockMeshes).forEach(mesh => {
    scene.remove(mesh);
  });
  const newBlockMeshes = {};
  
  // Render blocks
  for (const [coords, blockType] of Object.entries(worldData.blocks)) {
    if (blockType === BLOCKS.AIR) continue;
    
    const [x, y, z] = coords.split(',').map(Number);
    const mesh = createBlockMesh(x, y, z, blockType);
    
    if (mesh) {
      scene.add(mesh);
      newBlockMeshes[coords] = mesh;
    }
  }
  
  return newBlockMeshes;
}