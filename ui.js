import { BLOCKS, BLOCK_COLORS, BLOCK_NAMES } from './constants.js';

// Initialize block selector
export function initBlockSelector(selectedBlock, setSelectedBlock) {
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
      setSelectedBlock(parseInt(blockType));
      document.getElementById('selected-block').textContent = BLOCK_NAMES[parseInt(blockType)];
    });
    
    selector.appendChild(blockOption);
  }
}