import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { BLOCKS, BLOCK_NAMES, WORLD_SIZE } from './constants.js';
import { initWorld, renderWorld, createBlockMesh } from './world.js';
import { createPlayerMesh, updatePlayerPositions } from './players.js';
import { initBlockSelector } from './ui.js';

// Connect to the multiplayer room
const room = new window.WebsimSocket();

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
let worldData = null;
let blockMeshes = {};
let playerMeshes = {};
let playerPositions = {};

// Set selected block function
function setSelectedBlock(blockType) {
  selectedBlock = blockType;
}

// Update a block
async function updateBlock(x, y, z, blockType) {
  const coords = `${x},${y},${z}`;
  
  // Update local world data
  if (blockType === BLOCKS.AIR) {
    delete worldData.blocks[coords];
  } else {
    worldData.blocks[coords] = blockType;
  }
  
  // Update the block visually
  if (blockMeshes[coords]) {
    scene.remove(blockMeshes[coords]);
    delete blockMeshes[coords];
  }
  
  if (blockType !== BLOCKS.AIR) {
    const mesh = createBlockMesh(x, y, z, blockType);
    if (mesh) {
      scene.add(mesh);
      blockMeshes[coords] = mesh;
    }
  }
  
  try {
    // Send update to the database - ensure we're updating the existing row
    await room.collection('world').update(worldData.id, {
      blocks: {...worldData.blocks} // Create a new object to ensure the update is detected
    });
    
    // Broadcast the block update to other players
    room.send({
      type: 'blockUpdate',
      x, y, z, blockType,
      clientId: room.party.client.id,
      username: room.party.client.username
    });
  } catch (error) {
    console.error("Failed to update world in database:", error);
  }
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

// Handle block interaction
function handleBlockInteraction(event) {
  if (!controls.isLocked) return;
  
  // Block interaction now uses the same raycasting as the outline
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
      if (!worldData.blocks[newCoords]) {
        // Don't place blocks inside the player
        const playerPos = camera.position;
        const distX = Math.abs(newX - playerPos.x);
        const distY = Math.abs(newY - playerPos.y);
        const distZ = Math.abs(newZ - playerPos.z);
        
        if (!(distX < 1 && distY < 2 && distZ < 1)) {
          updateBlock(newX, newY, newZ, selectedBlock);
        }
      }
    }
    // Right click: break block
    else if (event.button === 2) {
      updateBlock(blockCoords.x, blockCoords.y, blockCoords.z, BLOCKS.AIR);
    }
  }
}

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
  const blockBelow = worldData?.blocks[`${playerX},${playerY},${playerZ}`];
  
  if (blockBelow && blockBelow !== BLOCKS.AIR) {
    isOnGround = true;
  }
  
  // Simple boundary check
  if (camera.position.x < 0) camera.position.x = 0;
  if (camera.position.x > WORLD_SIZE) camera.position.x = WORLD_SIZE;
  if (camera.position.z < 0) camera.position.z = 0;
  if (camera.position.z > WORLD_SIZE) camera.position.z = WORLD_SIZE;
}

// Handle messages
room.onmessage = (event) => {
  const data = event.data;
  
  switch (data.type) {
    case 'blockUpdate':
      if (data.clientId !== room.party.client.id) {
        // Another player updated a block
        const { x, y, z, blockType } = data;
        const coords = `${x},${y},${z}`;
        
        // Update local world data
        if (blockType === BLOCKS.AIR) {
          delete worldData.blocks[coords];
        } else {
          worldData.blocks[coords] = blockType;
        }
        
        // Update the block visually
        if (blockMeshes[coords]) {
          scene.remove(blockMeshes[coords]);
          delete blockMeshes[coords];
        }
        
        if (blockType !== BLOCKS.AIR) {
          const mesh = createBlockMesh(x, y, z, blockType);
          if (mesh) {
            scene.add(mesh);
            blockMeshes[coords] = mesh;
          }
        }
      }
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

// Handle database updates
room.collection('world').subscribe((worlds) => {
  if (worlds.length > 0 && worldData) {
    const updatedWorld = worlds[0];
    
    // Only update if change comes from another client
    if (updatedWorld.id === worldData.id && 
        updatedWorld.username !== room.party.client.username) {
      worldData.blocks = updatedWorld.blocks;
      blockMeshes = renderWorld(scene, worldData, blockMeshes);
    }
  }
});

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

// Animation loop
let lastTime = 0;
function animate(time) {
  requestAnimationFrame(animate);
  
  const deltaTime = (time - lastTime) / 1000;
  lastTime = time;
  
  updatePlayerMovement(deltaTime);
  updatePlayerPositions(room, scene, camera, playerMeshes, playerPositions);
  updateBlockOutline(); // Update block outline position
  
  renderer.render(scene, camera);
}

// Initialize and start
initBlockSelector(selectedBlock, setSelectedBlock);
createBlockOutline(); // Create the block outline wireframe

// Wait for WebsimSocket to connect before initializing the world
room.onopen = async () => {
  try {
    console.log("WebSocket connected, initializing world...");
    document.getElementById('loading').textContent = 'Connecting to world...';
    
    // Initialize world with a shorter timeout
    worldData = await initWorld(room, scene);
    
    if (worldData) {
      console.log("World data loaded successfully:", worldData.id);
      blockMeshes = renderWorld(scene, worldData, blockMeshes);
      animate(0);
      document.getElementById('loading').style.display = 'none';
    } else {
      throw new Error("Could not load or create world data");
    }
  } catch (error) {
    console.error("Failed to initialize world:", error);
    document.getElementById('loading').textContent = 'Error loading world. Please refresh the page.';
  }
};