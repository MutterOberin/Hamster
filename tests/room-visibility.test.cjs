const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createMap() {
  const fills = [], events = [];
  const ctx = {
    setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {},
    fillRect() { events.push(['rect', this.globalCompositeOperation, this.fillStyle]); },
    stroke() { events.push(['stroke', this.globalCompositeOperation, this.strokeStyle]); },
    createPattern() { return { setTransform() {} }; },
    fill(path) {
      fills.push({ style: this.fillStyle, path });
      events.push(['fill', this.globalCompositeOperation, this.fillStyle]);
    }
  };
  const canvas = {
    getContext: () => ctx,
    getBoundingClientRect: () => ({ width: 900, height: 600 }),
    addEventListener() {}
  };
  const sandbox = {
    Image: class { constructor() { this.naturalWidth = this.naturalHeight = 1254; } },
    Path2D: class {
      constructor() { this.rects = []; }
      rect(...args) { this.rects.push(args); }
      moveTo() {} lineTo() {}
    },
    window: { devicePixelRatio: 1 }, ResizeObserver: class { observe() {} },
    requestAnimationFrame() {}, byId: () => ({ setAttribute() {} })
  };
  const code = fs.readFileSync(path.join(__dirname, '../src/Hamster.Web/wwwroot/map.js'), 'utf8');
  vm.runInNewContext(code + '\nthis.LevelMap = LevelMap;', sandbox);
  return { map: new sandbox.LevelMap(canvas), fills, events };
}

const rooms = [
  { id: 1, x: 0, y: 0, doors: { East: 2 }, batteries: 0 },
  { id: 2, x: 1, y: 0, doors: { West: 1 }, batteries: 0 },
  { id: 3, x: 32, y: 0, doors: { West: 2 }, batteries: 0 }
];

test('background grid cells match room units at every visible zoom', () => {
  const { map } = createMap();
  const starts = [], ends = [];
  map.ctx.moveTo = (x, y) => starts.push([x + 0, y + 0]);
  map.ctx.lineTo = (x, y) => ends.push([x + 0, y + 0]);
  for (const scale of [12, 80, 320]) {
    starts.length = ends.length = 0;
    map.camera.scale = scale;
    map.drawBackdrop({ x: -1.5, y: -.5 }, { x: 2.4, y: 1.5 });
    assert.deepEqual(starts, [[-1, -.5], [0, -.5], [1, -.5], [2, -.5], [-1.5, 0], [-1.5, 1]]);
    assert.deepEqual(ends, [[-1, 1.5], [0, 1.5], [1, 1.5], [2, 1.5], [2.4, 0], [2.4, 1]]);
  }
  starts.length = ends.length = 0;
  map.camera.scale = 1;
  map.drawBackdrop({ x: -1000, y: -1000 }, { x: 1000, y: 1000 });
  assert.equal(starts.length, 0);
});

test('visited rooms brighten while unexplored rooms remain darker', () => {
  const { map, fills } = createMap();
  map.load('maze', rooms);
  map.update({ roomId: 1, direction: 'East' }, [], [1]);
  map.draw(0);
  const explored = fills.filter(f => f.style === 'rgba(0,0,0,0.22)');
  const unexplored = fills.filter(f => f.style === 'rgba(0,0,0,0.60)');
  assert.deepEqual(explored.flatMap(f => f.path.rects), [[0, 0, 1, 1]]);
  assert.deepEqual(unexplored.flatMap(f => f.path.rects), [[1, 0, 1, 1], [32, 0, 1, 1]]);
  assert.ok(fills.findIndex(f => f.style === 'rgba(0,0,0,0.60)') <
    fills.findIndex(f => f.style === '#55aaff'), 'The rover stays bright above the shading.');
});

test('shading preserves tile transparency and the grid is composited behind it', () => {
  const { map, events } = createMap();
  map.load('maze', rooms.slice(0, 2));
  map.update({ roomId: 1, direction: 'East' }, []);
  map.mazeTile('E').image.onload();
  map.mazeTile('W').image.onload();
  map.draw(0);
  const shade = events.findIndex(e => e[0] === 'fill' && e[1] === 'source-atop');
  const grid = events.findIndex(e => e[0] === 'stroke' && e[1] === 'destination-over');
  const background = events.findIndex(e => e[0] === 'rect' && e[1] === 'destination-over');
  const rover = events.findIndex(e => e[0] === 'fill' && e[1] === 'source-over' && e[2] === '#55aaff');
  assert.ok(shade >= 0 && grid > shade && background > grid && rover > background);
});

test('remote visits update only the affected bucket and reset clears history', () => {
  const { map } = createMap();
  map.load('maze', rooms);
  map.update({ roomId: 1, direction: 'East' }, []);
  const first = map.buckets.get('0,0'), other = map.buckets.get('1,0');
  const firstPaths = map.visibilityPaths(first), otherPaths = map.visibilityPaths(other);
  map.update({ roomId: 1, direction: 'East' }, [], [2]);
  assert.notEqual(map.visibilityPaths(first), firstPaths);
  assert.equal(map.visibilityPaths(first).exploredCount, 2);
  assert.equal(map.visibilityPaths(other), otherPaths);
  map.update({ roomId: 3, direction: 'East' }, []);
  assert.equal(map.visibilityPaths(other).exploredCount, 1);
  map.load('maze', rooms);
  map.update({ roomId: 1, direction: 'East' }, [ ], [1]);
  assert.equal(map.visited.size, 1);
  assert.ok(!map.visited.has(2) && !map.visited.has(3));
});
