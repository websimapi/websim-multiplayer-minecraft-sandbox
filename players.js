import * as THREE from 'three';

// Create player representation
export function createPlayerMesh(clientId, username) {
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
  nameMesh.onBeforeRender = function(renderer, scene, camera) {
    nameMesh.rotation.copy(camera.rotation);
  };
  
  return group;
}

// Update player positions
export function updatePlayerPositions(room, scene, camera, playerMeshes, playerPositions) {
  for (const clientId in room.party.peers) {
    if (clientId === room.party.client.id) continue; // Skip self
    
    const username = room.party.peers[clientId].username;
    const position = playerPositions[clientId];
    
    if (position) {
      if (!playerMeshes[clientId]) {
        playerMeshes[clientId] = createPlayerMesh(clientId, username);
        scene.add(playerMeshes[clientId]);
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