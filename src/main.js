import { Game } from './core/game.js';
import { TitleScreen } from './ui/titleScreen.js';

const canvas = document.getElementById('game-canvas');
const overlay = document.getElementById('ui-overlay');

// Size canvas for title screen background
canvas.width = window.innerWidth;
canvas.height = window.innerHeight;

const titleScreen = new TitleScreen(overlay);

async function main() {
  let action = await titleScreen.show();

  // Handle sub-screens that loop back to menu
  while (action === 'controls' || action === 'settings' || action === 'loadGame') {
    if (action === 'controls') {
      await titleScreen.showControlsOverlay();
    } else if (action === 'settings') {
      // No audio manager yet at title; pass null — settings will use defaults
      await titleScreen.showSettingsOverlay(null);
    } else if (action === 'loadGame') {
      const slotId = await titleScreen.showLoadGameOverlay();
      if (slotId !== null) {
        titleScreen.hide();
        const game = new Game(canvas);
        window.__game = game;
        game.loadGame(Number(slotId));
        game.start();
        return;
      }
    }
    // Return to menu
    action = await titleScreen.show();
  }

  // New Game — hide title, start game
  titleScreen.hide();
  const game = new Game(canvas);
  window.__game = game;
  game.start();
}

main();
