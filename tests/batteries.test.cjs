const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createMap() {
  const images = [];
  class Image {
    constructor() { this.complete = false; this.naturalWidth = 0; images.push(this); }
  }
  const sandbox = { Image };
  const code = fs.readFileSync(path.join(__dirname, '../src/Hamster.Web/wwwroot/map.js'), 'utf8');
  vm.runInNewContext(code + '\nthis.LevelMap = LevelMap;', sandbox);
  const map = Object.create(sandbox.LevelMap.prototype);
  map.batteryImages = new Map();
  map.drawSoon = () => {};
  map.dpr = 1;
  return { map, images };
}

test('battery resolution follows room size and pixel density with cached fallbacks', () => {
  const { map, images } = createMap();
  assert.equal(map.batteryImage(64), null);
  assert.equal(images[0].src, '/level-images/Battery_64.png');
  images[0].complete = true;
  images[0].naturalWidth = 64;
  assert.equal(map.batteryImage(65), images[0]);
  assert.equal(images[1].src, '/level-images/Battery_128.png');
  images[1].complete = true;
  images[1].naturalWidth = 128;
  assert.equal(map.batteryImage(128), images[1]);
  map.dpr = 2;
  assert.equal(map.batteryImage(65), images[1]);
  assert.equal(images[2].src, '/level-images/Battery_256.png');
  images[2].complete = true;
  images[2].naturalWidth = 256;
  assert.equal(map.batteryImage(65), images[2]);
  assert.equal(map.batteryImage(32), images[0]);
  assert.equal(images.length, 3);
});

test('one battery sprite preserves its aspect ratio and shows the room quantity', () => {
  const { map } = createMap();
  const draws = [], labels = [];
  map.ctx = {
    drawImage: (...args) => draws.push(args),
    strokeText() {}, fillText: (...args) => labels.push(args)
  };
  const image = {};
  map.drawBatteries({ x: 2, y: 3, batteries: 8 }, image, 80);
  assert.equal(draws.length, 1);
  assert.ok(draws.every(([sprite, x, y, w, h]) =>
    sprite === image && x >= 2 && x + w <= 3 && y >= 3 && y + h <= 4 && h === w * 2));
  assert.equal(labels[0][0], '8');
  draws.length = 0;
  map.drawBatteries({ x: 2, y: 3, batteries: 8 }, image, 10);
  assert.equal(draws.length, 1);
  draws.length = 0;
  map.drawBatteries({ x: 2, y: 3, batteries: 0 }, image, 80);
  assert.equal(draws.length, 0);
});
