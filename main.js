import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { BLOCKS, BLOCK_NAMES, WORLD_SIZE, CHUNK_SIZE } from './constants.js';
import { initWorld, renderWorld, createBlockMesh, updateBlock, getChunkCoords, getChunkKey, loadChunk } from './world.js';
import { createPlayerMesh, updatePlayerPositions } from './players.js';
import { initBlockSelector } from './ui.js';

// Connect to the multiplayer room
const room = new window.WebsimSocket();
room.worldSeed = Math.floor(Math.random() * 1000000); // Default seed

// Setup Three.js scene
const scene = new THREE.Scene();
scene.background = new THREE.Color('#87ceeb'); // Sky blue
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);
const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
directionalLight.position.set(10, 20, 10);
scene.add(directionalLight);

// Controls
const controls = new PointerLockControls(camera, document.body);
camera.position.set(WORLD_SIZE / 2, 10, WORLD_SIZE / 2);
let moveForward = false;
let moveBackward = false;
let moveLeft = false;
let moveRight = false;
let canJump = false;
let isOnGround = false;
let velocity = new THREE.Vector3();
let direction = new THREE.Vector3();
const speed = 0.1;
const jumpVelocity = 0.2;
const gravity = 0.01;

// Mouse raycaster for block interaction
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let selectedBlock = BLOCKS.GRASS;
let blockOutline = null; // Block outline wireframe

// Global world data
let chunks = {};
let blockMeshes = {};
let playerMeshes = {};
let playerPositions = {};
let visibleChunks = new Set();

// Set selected block function
function setSelectedBlock(blockType) {
  selectedBlock = blockType;
}

// Update a block
async function placeOrBreakBlock(x, y, z, blockType) {
  // Update the block in the database and world data
  const success = await updateBlock(room, chunks, x, y, z, blockType);
  
  if (success) {
    // Update the block visually
    const worldCoords = `${x},${y},${z}`;
    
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
    
    // Broadcast the block update to other players
    room.send({
      type: 'blockUpdate',
      x, y, z, blockType,
      clientId: room.party.client.id,
      username: room.party.client.username
    });
  }
}

// Handle block interaction
function handleBlockInteraction(event) {
  if (!controls.isLocked) return;
  
  // Block interaction using raycasting
  raycaster.setFromCamera(mouse, camera);
  
  // Find intersections with blocks
  const intersects = raycaster.intersectObjects(Object.values(blockMeshes));
  
  if (intersects.length > 0) {
    const intersect = intersects[0];
    const blockCoords = intersect.object.userData.coords;
    
    // Left click: place block
    if (event.button === 0) {
      const normal = intersect.face.normal;
      const newX = blockCoords.x + normal.x;
      const newY = blockCoords.y + normal.y;
      const newZ = blockCoords.z + normal.z;
      
      // Check if the new position is already occupied
      const newCoords = `${newX},${newY},${newZ}`;
      if (!blockMeshes[newCoords]) {
        // Don't place blocks inside the player
        const playerPos = camera.position;
        const distX = Math.abs(newX - playerPos.x);
        const distY = Math.abs(newY - playerPos.y);
        const distZ = Math.abs(newZ - playerPos.z);
        
        if (!(distX < 1 && distY < 2 && distZ < 1)) {
          placeOrBreakBlock(newX, newY, newZ, selectedBlock);
        }
      }
    }
    // Right click: break block
    else if (event.button === 2) {
      placeOrBreakBlock(blockCoords.x, blockCoords.y, blockCoords.z, BLOCKS.AIR);
    }
  }
}

// Load chunks around the player
async function updateLoadedChunks() {
  const playerX = Math.floor(camera.position.x);
  const playerZ = Math.floor(camera.position.z);
  const { chunkX, chunkZ } = getChunkCoords(playerX, playerZ);
  
  // Render distance
  const renderDistance = 3;
  const newVisibleChunks = new Set();
  
  // Load chunks around player
  for (let x = chunkX - renderDistance; x <= chunkX + renderDistance; x++) {
    for (let z = chunkZ - renderDistance; z <= chunkZ + renderDistance; z++) {
      const chunkKey = getChunkKey(x, z);
      newVisibleChunks.add(chunkKey);
      
      // Load chunk if not already loaded
      if (!chunks[chunkKey]) {
        try {
          chunks[chunkKey] = await loadChunk(room, x, z, room.worldSeed);
        } catch (error) {
          console.error(`Failed to load chunk ${chunkKey}:`, error);
        }
      }
    }
  }
  
  // Check if visible chunks have changed
  let chunksChanged = false;
  
  if (visibleChunks.size !== newVisibleChunks.size) {
    chunksChanged = true;
  } else {
    for (const chunkKey of newVisibleChunks) {
      if (!visibleChunks.has(chunkKey)) {
        chunksChanged = true;
        break;
      }
    }
  }
  
  // If chunks changed, re-render world
  if (chunksChanged) {
    visibleChunks = newVisibleChunks;
    
    // Filter chunks to only include visible ones
    const visibleChunkData = {};
    for (const chunkKey of visibleChunks) {
      if (chunks[chunkKey]) {
        visibleChunkData[chunkKey] = chunks[chunkKey];
      }
    }
    
    blockMeshes = renderWorld(scene, visibleChunkData, blockMeshes);
  }
}

// Handle messages
room.onmessage = (event) => {
  const data = event.data;
  
  switch (data.type) {
    case 'blockUpdate':
      if (data.clientId !== room.party.client.id) {
        // Another player updated a block
        const { x, y, z, blockType } = data;
        
        // Update the world data
        const { chunkX, chunkZ } = getChunkCoords(x, z);
        const chunkKey = getChunkKey(chunkX, chunkZ);
        
        if (chunks[chunkKey]) {
          // Calculate local coordinates within chunk
          const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
          const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
          const localCoords = `${localX},${y},${localZ}`;
          
          // Update the chunk data
          if (blockType === BLOCKS.AIR) {
            delete chunks[chunkKey].blocks[localCoords];
          } else {
            chunks[chunkKey].blocks[localCoords] = blockType;
          }
          
          // Update the visual blocks if in render distance
          if (visibleChunks.has(chunkKey)) {
            const worldCoords = `${x},${y},${z}`;
            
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
          }
        }
      }
      break;
    
    case 'worldSeed':
      // Sync world seed
      room.worldSeed = data.seed;
      console.log(`Received world seed: ${room.worldSeed}`);
      break;
      
    case 'playerMove':
      // Update player position
      const { clientId, position } = data;
      if (clientId !== room.party.client.id) {
        playerPositions[clientId] = new THREE.Vector3().fromArray(position);
      }
      break;
      
    case 'connected':
      console.log(`${data.username} connected`);
      // Send current world seed to the new player
      room.send({
        type: 'worldSeed',
        seed: room.worldSeed
      });
      
      // Send the current player position to the new player
      room.send({
        type: 'playerMove',
        position: camera.position.toArray(),
        clientId: room.party.client.id
      });
      break;
      
    case 'disconnected':
      console.log(`${data.username} disconnected`);
      delete playerPositions[data.clientId];
      if (playerMeshes[data.clientId]) {
        scene.remove(playerMeshes[data.clientId]);
        delete playerMeshes[data.clientId];
      }
      break;
  }
};

// Handle database updates - chunk collection subscription
room.collection('chunk').subscribe((chunkRecords) => {
  if (!chunkRecords || chunkRecords.length === 0) return;
  
  chunkRecords.forEach(chunkRecord => {
    const { chunkKey, username } = chunkRecord;
    
    // Skip updates from ourselves
    if (username === room.party.client.username) return;
    
    // Update local chunk data if we have it loaded
    if (chunks[chunkKey]) {
      chunks[chunkKey] = chunkRecord;
      
      // Re-render if the chunk is currently visible
      if (visibleChunks.has(chunkKey)) {
        const visibleChunkData = {};
        for (const visibleKey of visibleChunks) {
          if (chunks[visibleKey]) {
            visibleChunkData[visibleKey] = chunks[visibleKey];
          }
        }
        
        blockMeshes = renderWorld(scene, visibleChunkData, blockMeshes);
      }
    }
  });
});

// Player movement and physics
function updatePlayerMovement(deltaTime) {
  if (!controls.isLocked) return;
  
  // Apply gravity
  if (isOnGround) {
    velocity.y = 0;
  } else {
    velocity.y -= gravity;
  }
  
  // Handle jumping
  if (canJump && isOnGround && controls.isLocked) {
    velocity.y = jumpVelocity;
    isOnGround = false;
  }
  canJump = false;
  
  // Get movement direction
  direction.z = Number(moveForward) - Number(moveBackward);
  direction.x = Number(moveRight) - Number(moveLeft);
  direction.normalize();
  
  // Move player
  if (moveForward || moveBackward) {
    velocity.z = direction.z * speed;
  } else {
    velocity.z = 0;
  }
  
  if (moveLeft || moveRight) {
    velocity.x = direction.x * speed;
  } else {
    velocity.x = 0;
  }
  
  // Convert velocity to camera direction
  controls.moveRight(velocity.x);
  controls.moveForward(velocity.z);
  camera.position.y += velocity.y;
  
  // Simple collision detection with blocks
  checkCollisions();
  
  // Send position update
  room.send({
    type: 'playerMove',
    position: camera.position.toArray(),
    clientId: room.party.client.id
  });
}

// Check for collisions with blocks
function checkCollisions() {
  // Floor collision (temporary simple method)
  if (camera.position.y < 1) {
    camera.position.y = 1;
    isOnGround = true;
  } else {
    isOnGround = false;
  }
  
  // Check if standing on a block
  const playerX = Math.floor(camera.position.x);
  const playerY = Math.floor(camera.position.y - 1); // Check below feet
  const playerZ = Math.floor(camera.position.z);
  
  // Check collisions with all chunks
  for (const chunkKey in chunks) {
    const chunk = chunks[chunkKey];
    const { chunkX, chunkZ } = getChunkCoordsFromKey(chunkKey);
    
    for (const coords in chunk.blocks) {
      const [x, y, z] = coords.split(',').map(Number);
      
      if (x >= chunkX * CHUNK_SIZE && x < (chunkX + 1) * CHUNK_SIZE &&
          z >= chunkZ * CHUNK_SIZE && z < (chunkZ + 1) * CHUNK_SIZE) {
        if (y === playerY && Math.abs(x - playerX) < 1 && Math.abs(z - playerZ) < 1) {
          isOnGround = true;
        }
      }
    }
  }
  
  // Simple boundary check
  if (camera.position.x < 0) camera.position.x = 0;
  if (camera.position.x > WORLD_SIZE) camera.position.x = WORLD_SIZE;
  if (camera.position.z < 0) camera.position.z = 0;
  if (camera.position.z > WORLD_SIZE) camera.position.z = WORLD_SIZE;
}

// Create block outline wireframe
function createBlockOutline() {
  const outlineGeometry = new THREE.BoxGeometry(1.001, 1.001, 1.001);
  const outlineMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff, 
    wireframe: true, 
    opacity: 0.8,
    transparent: true
  });
  blockOutline = new THREE.Mesh(outlineGeometry, outlineMaterial);
  scene.add(blockOutline);
  blockOutline.visible = false;
}

// Update block outline position
function updateBlockOutline() {
  if (!controls.isLocked || !blockOutline) return;
  
  // Calculate mouse position - center of screen for pointer lock controls
  mouse.x = 0;
  mouse.y = 0;
  
  // Update raycaster from camera center
  raycaster.setFromCamera(mouse, camera);
  
  // Find intersections with blocks
  const intersects = raycaster.intersectObjects(Object.values(blockMeshes));
  
  if (intersects.length > 0) {
    const intersect = intersects[0];
    const blockCoords = intersect.object.userData.coords;
    
    // Update cursor info
    document.getElementById('cursor-position').textContent = 
      `(${blockCoords.x}, ${blockCoords.y}, ${blockCoords.z})`;
    
    // Position for placing a new block
    if (blockOutline) {
      const normal = intersect.face.normal;
      const newX = blockCoords.x + normal.x;
      const newY = blockCoords.y + normal.y;
      const newZ = blockCoords.z + normal.z;
      
      // Show outline for placing block
      blockOutline.position.set(newX, newY, newZ);
      blockOutline.visible = true;
    }
  } else {
    if (blockOutline) {
      blockOutline.visible = false;
    }
    document.getElementById('cursor-position').textContent = 'No target';
  }
}

// Animation loop
let lastTime = 0;
let chunkUpdateCounter = 0;
function animate(time) {
  requestAnimationFrame(animate);
  
  const deltaTime = (time - lastTime) / 1000;
  lastTime = time;
  
  updatePlayerMovement(deltaTime);
  updatePlayerPositions(room, scene, camera, playerMeshes, playerPositions);
  updateBlockOutline(); // Update block outline position
  
  // Check for new chunks to load every few frames
  chunkUpdateCounter++;
  if (chunkUpdateCounter > 30) { // Check every ~0.5 seconds
    chunkUpdateCounter = 0;
    updateLoadedChunks();
  }
  
  renderer.render(scene, camera);
}

// Event listeners
document.addEventListener('mousedown', handleBlockInteraction);
document.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('click', () => {
  if (!controls.isLocked) {
    controls.lock();
  }
});

document.addEventListener('keydown', (event) => {
  switch (event.code) {
    case 'KeyW':
      moveForward = true;
      break;
    case 'KeyA':
      moveLeft = true;
      break;
    case 'KeyS':
      moveBackward = true;
      break;
    case 'KeyD':
      moveRight = true;
      break;
    case 'Space':
      canJump = true;
      break;
    case 'Digit1':
    case 'Digit2':
    case 'Digit3':
    case 'Digit4':
    case 'Digit5':
    case 'Digit6':
    case 'Digit7':
    case 'Digit8':
      const blockIndex = parseInt(event.code.replace('Digit', ''));
      if (blockIndex > 0 && blockIndex < 9) {
        selectedBlock = blockIndex;
        document.getElementById('selected-block').textContent = BLOCK_NAMES[selectedBlock];
        document.querySelectorAll('.block-option').forEach(el => {
          el.classList.toggle('selected', parseInt(el.dataset.type) === selectedBlock);
        });
      }
      break;
  }
});

document.addEventListener('keyup', (event) => {
  switch (event.code) {
    case 'KeyW':
      moveForward = false;
      break;
    case 'KeyA':
      moveLeft = false;
      break;
    case 'KeyS':
      moveBackward = false;
      break;
    case 'KeyD':
      moveRight = false;
      break;
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Initialize and start
initBlockSelector(selectedBlock, setSelectedBlock);
createBlockOutline(); // Create the block outline wireframe

// Wait for WebsimSocket to connect before initializing the world
room.onopen = async () => {
  try {
    console.log("WebSocket connected, initializing world...");
    document.getElementById('loading').textContent = 'Connecting to world...';
    
    // Check if we need to create a seed
    const worldSettings = room.collection('worldSettings').getList();
    
    if (!worldSettings || worldSettings.length === 0) {
      // Create a new seed
      room.worldSeed = Math.floor(Math.random() * 1000000);
      console.log("Creating new world with seed:", room.worldSeed);
      
      try {
        await room.collection('worldSettings').create({
          seed: room.worldSeed
        });
      } catch (error) {
        console.warn("Failed to save seed, another client may have done it first:", error);
      }
    } else {
      // Use existing seed
      room.worldSeed = worldSettings[0].seed;
      console.log("Using existing world seed:", room.worldSeed);
    }
    
    // Initialize chunks
    chunks = await initWorld(room, scene, room.worldSeed);
    
    if (chunks) {
      console.log("Chunks loaded successfully");
      updateLoadedChunks(); // Initial load of chunks
      animate(0);
      document.getElementById('loading').style.display = 'none';
    } else {
      throw new Error("Could not load or create chunks");
    }
  } catch (error) {
    console.error("Failed to initialize world:", error);
    document.getElementById('loading').textContent = 'Error loading world. Please refresh the page.';
  }
};