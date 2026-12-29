const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('16,000-room map supports viewport navigation and grain updates', () => {
  const callbacks = [];
  const context = new Proxy({}, { get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => (target[key] = value, true) });
  const canvas = {
    getContext: () => context,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
    addEventListener() {},
    classList: { add() {}, remove() {} }
  };
  const elements = new Map();
  const sandbox = {
    window: { devicePixelRatio: 1 },
    ResizeObserver: class { observe() {} },
    Path2D: class { moveTo() {} lineTo() {} rect() {} },
    requestAnimationFrame: cb => callbacks.push(cb),
    byId: id => {
      if (!elements.has(id)) elements.set(id, { setAttribute() {} });
      return elements.get(id);
    }
  };
  const code = fs.readFileSync(path.join(__dirname, '../src/Hamster.Web/wwwroot/map.js'), 'utf8');
  vm.runInNewContext(code + '\nthis.LevelMap = LevelMap;', sandbox);
  const map = new sandbox.LevelMap(canvas);
  const rooms = Array.from({ length: 16000 }, (_, i) => ({
    id: i + 1, x: i % 200, y: Math.floor(i / 200), grains: 0, doors: {}
  }));
  map.load('large', rooms);
  map.update({ roomId: 1, direction: 'East' }, []);
  while (callbacks.length) callbacks.shift()();
  assert.equal(map.rooms.size, 16000);
  map.locate();
  const anchor = map.world(200, 150);
  map.zoom(2, 200, 150);
  const after = map.world(200, 150);
  assert.ok(Math.abs(anchor.x - after.x) < 1e-8 && Math.abs(anchor.y - after.y) < 1e-8);
  const tl = map.world(0, 0), br = map.world(900, 600);
  assert.ok(map.visibleRooms(tl.x, tl.y, br.x, br.y).length < 1000);
  map.update({ roomId: 1, direction: 'East' }, [{ roomId: 1, grains: 7 }]);
  assert.equal(map.rooms.get(1).grains, 7);
  const bucket = map.buckets.get(map.bucketKey(0, 0));
  const before = map.tilePaths(bucket);
  map.update({ roomId: 1, direction: 'East' }, [], [1]);
  assert.ok(map.visited.has(1));
  assert.notEqual(map.tilePaths(bucket), before);
  assert.match(map.visitedColor('#B8D5EA'), /^hsl\(/);
  map.setFollowing(true);
  map.update({ roomId: 16000, direction: 'West' }, []);
  assert.equal(map.camera.x, 199.5);
  map.pan(50, 0);
  assert.equal(map.following, false);
  while (callbacks.length) callbacks.shift()();
  map.fit();
  assert.equal(map.camera.x, 100);
});
