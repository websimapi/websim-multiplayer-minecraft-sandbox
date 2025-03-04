import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

// Connect to the multiplayer room
const room = new WebsimSocket();

// Constants
const WORLD_SIZE = 32; // 32x32 blocks
const BLOCK_SIZE = 1;
const BLOCKS = {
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

// Block colors and names
const BLOCK_COLORS = {
  [BLOCKS.GRASS]: '#5ab552',
  [BLOCKS.DIRT]: '#8b5a2b',
  [BLOCKS.STONE]: '#888888',
  [BLOCKS.WOOD]: '#6d4c41',
  [BLOCKS.LEAVES]: '#388e3c',
  [BLOCKS.SAND]: '#e6c88e',
  [BLOCKS.WATER]: '#2196f3',
  [BLOCKS.GLASS]: '#a5d6f7'
};

const BLOCK_NAMES = {
  [BLOCKS.GRASS]: 'Grass',
  [BLOCKS.DIRT]: 'Dirt',
  [BLOCKS.STONE]: 'Stone',
  [BLOCKS.WOOD]: 'Wood',
  [BLOCKS.LEAVES]: 'Leaves',
  [BLOCKS.SAND]: 'Sand',
  [BLOCKS.WATER]: 'Water',
  [BLOCKS.GLASS]: 'Glass'
};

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

// Materials
const blockMaterials = {};
for (const [blockType, color] of Object.entries(BLOCK_COLORS)) {
  blockMaterials[blockType] = new THREE.MeshLambertMaterial({ color });
}

// Global world data
let worldData = null;
let blockMeshes = {};
let playerMeshes = {};

// Initialize block selector
function initBlockSelector() {
  const selector = document.getElementById('block-selector');
  
  for (const [blockType, color] of Object.entries(BLOCK_COLORS)) {
    if (blockType == BLOCKS.AIR) continue;
    
    const blockOption = document.createElement('div');
    blockOption.className = 'block-option';
    blockOption.style.backgroundColor = color;
    blockOption.dataset.type = blockType;
    
    if (parseInt(blockType) === selectedBlock) {
      blockOption.classList.add('selected');
    }
    
    blockOption.addEventListener('click', () => {
      document.querySelectorAll('.block-option').forEach(el => el.classList.remove('selected'));
      blockOption.classList.add('selected');
      selectedBlock = parseInt(blockType);
      document.getElementById('selected-block').textContent = BLOCK_NAMES[selectedBlock];
    });
    
    selector.appendChild(blockOption);
  }
}

// Initialize the world
async function initWorld() {
  document.getElementById('loading').style.display = 'flex';
  
  try {
    // Check if we have a world in the database
    const worlds = room.collection('world').getList();
    
    if (worlds.length === 0) {
      console.log("Creating new world...");
      // Create a flat world with grass on top and dirt underneath
      const blocks = {};
      
      for (let x = 0; x < WORLD_SIZE; x++) {
        for (let z = 0; z < WORLD_SIZE; z++) {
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
      worldData = await room.collection('world').create({
        blocks: blocks
      });
    } else {
      console.log("Loading existing world...");
      worldData = worlds[0];
    }
    
    renderWorld();
    document.getElementById('loading').style.display = 'none';
  } catch (error) {
    console.error("Error initializing world:", error);
    document.getElementById('loading').textContent = 'Error loading world. Please refresh the page.';
  }
}

// Create a block mesh
function createBlockMesh(x, y, z, blockType) {
  if (blockType === BLOCKS.AIR) return null;
  
  const geometry = new THREE.BoxGeometry(BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
  const material = blockMaterials[blockType];
  const mesh = new THREE.Mesh(geometry, material);
  
  mesh.position.set(x, y, z);
  mesh.userData = { blockType, coords: { x, y, z } };
  
  return mesh;
}

// Render the world
function renderWorld() {
  // Clear existing blocks
  Object.values(blockMeshes).forEach(mesh => {
    scene.remove(mesh);
  });
  blockMeshes = {};
  
  // Render blocks
  for (const [coords, blockType] of Object.entries(worldData.blocks)) {
    if (blockType === BLOCKS.AIR) continue;
    
    const [x, y, z] = coords.split(',').map(Number);
    const mesh = createBlockMesh(x, y, z, blockType);
    
    if (mesh) {
      scene.add(mesh);
      blockMeshes[coords] = mesh;
    }
  }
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
  
  // Send update to the database
  await room.collection('world').update(worldData.id, {
    blocks: worldData.blocks
  });
  
  // Broadcast the block update to other players
  room.send({
    type: 'blockUpdate',
    x, y, z, blockType,
    clientId: room.party.client.id,
    username: room.party.client.username
  });
}

// Handle block interaction
function handleBlockInteraction(event) {
  if (!controls.isLocked) return;
  
  // Calculate mouse position
  mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
  
  // Update raycaster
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

// Create player representation
function createPlayerMesh(clientId, username) {
  const group = new THREE.Group();
  
  // Body
  const bodyGeometry = new THREE.BoxGeometry(0.6, 1.2, 0.6);
  const bodyMaterial = new THREE.MeshLambertMaterial({ color: 0x1e88e5 });
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  body.position.y = 0.6;
  group.add(body);
  
  // Head
  const headGeometry = new THREE.BoxGeometry(0.6, 0.6, 0.6);
  const headMaterial = new THREE.MeshLambertMaterial({ color: 0xffcc80 });
  const head = new THREE.Mesh(headGeometry, headMaterial);
  head.position.y = 1.5;
  group.add(head);
  
  // Username text
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  canvas.width = 256;
  canvas.height = 64;
  context.font = '24px Arial';
  context.fillStyle = 'white';
  context.textAlign = 'center';
  context.fillText(username, 128, 40);
  
  const texture = new THREE.CanvasTexture(canvas);
  const nameGeo = new THREE.PlaneGeometry(1.5, 0.4);
  const nameMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false
  });
  const nameMesh = new THREE.Mesh(nameGeo, nameMat);
  nameMesh.position.y = 2.1;
  nameMesh.rotation.y = Math.PI;
  group.add(nameMesh);
  
  // Make the name always face the camera
  nameMesh.onBeforeRender = function() {
    nameMesh.rotation.copy(camera.rotation);
  };
  
  scene.add(group);
  return group;
}

// Update player positions
function updatePlayerPositions() {
  for (const clientId in room.party.peers) {
    if (clientId === room.party.client.id) continue; // Skip self
    
    const username = room.party.peers[clientId].username;
    const position = playerPositions[clientId];
    
    if (position) {
      if (!playerMeshes[clientId]) {
        playerMeshes[clientId] = createPlayerMesh(clientId, username);
      }
      
      playerMeshes[clientId].position.copy(position);
    }
  }
  
  // Remove disconnected players
  for (const clientId in playerMeshes) {
    if (!room.party.peers[clientId]) {
      scene.remove(playerMeshes[clientId]);
      delete playerMeshes[clientId];
    }
  }
  
  // Update player list UI
  const playersList = document.getElementById('players-list');
  playersList.innerHTML = '';
  
  for (const clientId in room.party.peers) {
    const username = room.party.peers[clientId].username;
    const item = document.createElement('div');
    item.textContent = username + (clientId === room.party.client.id ? ' (You)' : '');
    playersList.appendChild(item);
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
  const blockBelow = worldData.blocks[`${playerX},${playerY},${playerZ}`];
  
  if (blockBelow && blockBelow !== BLOCKS.AIR) {
    isOnGround = true;
  }
  
  // Simple boundary check
  if (camera.position.x < 0) camera.position.x = 0;
  if (camera.position.x > WORLD_SIZE) camera.position.x = WORLD_SIZE;
  if (camera.position.z < 0) camera.position.z = 0;
  if (camera.position.z > WORLD_SIZE) camera.position.z = WORLD_SIZE;
}

// Track player positions
const playerPositions = {};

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
      renderWorld();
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
  updatePlayerPositions();
  
  renderer.render(scene, camera);
}

// Initialize and start
initBlockSelector();
// Wait for WebsimSocket to connect before initializing the world
room.onopen = () => {
  initWorld().then(() => {
    animate(0);
  }).catch(error => {
    console.error("Failed to initialize world:", error);
    document.getElementById('loading').textContent = 'Error loading world. Please refresh the page.';
  });
};