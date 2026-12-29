const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('16,000-room map supports viewport navigation and battery updates', () => {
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
    Image: class {},
    ResizeObserver: class { observe() {} },
    Path2D: class { moveTo() {} lineTo() {} rect() {} arc() {} },
    requestAnimationFrame: cb => callbacks.push(cb),
    byId: id => {
      if (!elements.has(id)) elements.set(id, { setAttribute() {} });
      return elements.get(id);
    }
  };
  const code = fs.readFileSync(path.join(__dirname, '../src/Hamster.Web/wwwroot/map.js'), 'utf8');
  vm.runInNewContext(code + '\nthis.LevelMap = LevelMap;', sandbox);
  const map = new sandbox.LevelMap(canvas);
  let time = 0;
  const flush = () => {
    let remaining = 100;
    while (callbacks.length && remaining-- > 0) callbacks.shift()(time += 160);
    assert.ok(remaining > 0, 'animation should finish');
  };
  const rooms = Array.from({ length: 16000 }, (_, i) => ({
    id: i + 1, x: i % 200, y: Math.floor(i / 200), batteries: 0, doors: {}
  }));
  map.load('large', rooms);
  map.update({ roomId: 1, direction: 'East' }, []);
  flush();
  assert.equal(map.rooms.size, 16000);
  map.locate();
  const anchor = map.world(200, 150);
  map.zoom(2, 200, 150);
  const after = map.world(200, 150);
  assert.ok(Math.abs(anchor.x - after.x) < 1e-8 && Math.abs(anchor.y - after.y) < 1e-8);
  const tl = map.world(0, 0), br = map.world(900, 600);
  assert.ok(map.visibleRooms(tl.x, tl.y, br.x, br.y).length < 1000);
  map.update({ roomId: 1, direction: 'East' }, [{ roomId: 1, batteries: 7 }]);
  assert.equal(map.rooms.get(1).batteries, 7);
  const bucket = map.buckets.get(map.bucketKey(0, 0));
  const before = map.gridPaths(bucket);
  map.update({ roomId: 1, direction: 'East' }, [], [1]);
  assert.ok(map.visited.has(1));
  assert.equal(map.gridPaths(bucket), before);
  map.setFollowing(true);
  map.update({ roomId: 16000, direction: 'West' }, []);
  assert.equal(map.camera.x, 199.5);
  map.pan(50, 0);
  assert.equal(map.following, false);
  flush();
  map.fit();
  assert.equal(map.camera.x, 100);
});

test('fallback grids and door bars follow the room walls independently of colors', () => {
  class RecordingPath {
    constructor() { this.commands = []; }
    moveTo(...args) { this.commands.push(['move', ...args]); }
    lineTo(...args) { this.commands.push(['line', ...args]); }
    rect(...args) { this.commands.push(['rect', ...args]); }
    arc(...args) { this.commands.push(['arc', ...args]); }
  }
  const sandbox = { Path2D: RecordingPath };
  const code = fs.readFileSync(path.join(__dirname, '../src/Hamster.Web/wwwroot/map.js'), 'utf8');
  vm.runInNewContext(code + '\nthis.LevelMap = LevelMap;', sandbox);
  const map = Object.create(sandbox.LevelMap.prototype);
  map.grids = new WeakMap();
  const rooms = [
    { id: 1, x: 0, y: 0, color: '#ff0000', doors: { North: 9, East: 2 } },
    { id: 2, x: 1, y: 0, color: '#00ff00', doors: { West: 1, South: 3 } }
  ];
  const paths = map.gridPaths(rooms);
  assert.deepEqual(paths.get('NE').grid.commands, [['rect', 0, 0, 1, 1]]);
  assert.deepEqual(paths.get('SW').grid.commands, [['rect', 1, 0, 1, 1]]);
  const bars = [...paths.get('NE').doors.commands, ...paths.get('SW').doors.commands];
  assert.deepEqual(bars[0], ['move', .28, 0]);
  assert.deepEqual(bars[1], ['line', .72, 0]);
  assert.deepEqual(bars[2], ['move', 1, .28]);
  assert.deepEqual(bars[3], ['line', 1, .72]);
  assert.equal(bars.length, 8);
  for (const [, x, y] of bars) assert.ok(x === 1 || y === 0 || y === 1);
  rooms[0].color = '#000000';
  assert.equal(map.gridPaths(rooms), paths);
});
