import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto('http://localhost:5173');
await page.waitForTimeout(3000);

// Place buildings via the game API
await page.evaluate(() => {
  const game = window.__game;
  if (!game) { console.error('No game found!'); return; }

  game.coins = 99999;

  // Place a few buildings and upgrade them to be tall
  game.placeBuilding(8, 8, 'tower');
  for (let i = 0; i < 12; i++) game.upgradeBuilding(8, 8);

  game.placeBuilding(7, 8, 'office');
  for (let i = 0; i < 8; i++) game.upgradeBuilding(7, 8);

  game.placeBuilding(9, 8, 'house');
  for (let i = 0; i < 5; i++) game.upgradeBuilding(9, 8);

  game.placeBuilding(8, 7, 'tower');
  for (let i = 0; i < 6; i++) game.upgradeBuilding(8, 7);

  // Zoom camera in to see detail
  if (game.camera) {
    game.camera.setZoom(1.8);
  }
});

await page.waitForTimeout(3000);
await page.screenshot({ path: '/Users/mike.schmoyer/Documents/GitHub/mschmoyer/skyline-simulator/screenshot_windows.png' });
console.log('Window detail screenshot saved!');
await browser.close();
