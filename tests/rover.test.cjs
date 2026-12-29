const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('rover sprites use north-based angles and left turns play every 45-degree step', () => {
  const images = [], draws = [];
  class Image {
    constructor() { this.complete = true; this.naturalWidth = 1024; images.push(this); }
  }
  const canvas = {
    getContext: () => ({ drawImage: (...args) => draws.push(args) }),
    getBoundingClientRect: () => ({ width: 900, height: 600 }),
    addEventListener() {}
  };
  const sandbox = {
    Image, window: { devicePixelRatio: 1 },
    ResizeObserver: class { observe() {} },
    requestAnimationFrame() {},
    byId: () => ({ setAttribute() {} })
  };
  const code = fs.readFileSync(path.join(__dirname, '../src/Hamster.Web/wwwroot/map.js'), 'utf8');
  vm.runInNewContext(code + '\nthis.LevelMap = LevelMap;', sandbox);
  const map = new sandbox.LevelMap(canvas);
  assert.deepEqual(images.slice(0, 8).map(image => image.src),
    Array.from({ length: 8 }, (_, i) => '/rover-images/Rover_' + i * 45 + '%20.png'));

  map.setRotationTarget({ direction: 'East' });
  map.setRotationTarget({ direction: 'North', rotation: 45 });
  map.setRotationTarget({ direction: 'North' });
  map.advanceRotation(0);
  assert.equal(map.rotation, 45);
  map.drawRobot({ x: 2, y: 3 });
  assert.deepEqual(draws.pop(), [images[1], 2, 3, 1, 1]);
  map.advanceRotation(149);
  assert.equal(map.rotation, 45);
  map.advanceRotation(150);
  assert.equal(map.rotation, 0);

  // A poll can miss the intermediate server frame at the 0/360 boundary.
  map.setRotationTarget({ direction: 'West' });
  map.advanceRotation(300);
  assert.equal(map.rotation, 315);
  map.advanceRotation(450);
  assert.equal(map.rotation, 270);
});
