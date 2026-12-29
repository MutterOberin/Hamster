const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const directions = { N: 'North', E: 'East', S: 'South', W: 'West' };
const keys = ['N', 'E', 'S', 'W', 'NE', 'NS', 'NW', 'ES', 'EW', 'SW', 'NES', 'NEW', 'NSW', 'ESW', 'NESW'];

function createMap(usePattern) {
  const calls = [], transforms = [];
  const ctx = {
    createPattern(image, repeat) {
      calls.push(['pattern', image, repeat]);
      return usePattern ? { image, setTransform: transform => transforms.push(transform) } : null;
    },
    setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, fillText() {},
    fill(path) { calls.push(['fill', this.fillStyle, path]); },
    stroke(path) { calls.push(['stroke', this.strokeStyle, path]); },
    drawImage(...args) { calls.push(['image', ...args]); }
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
      moveTo() {} lineTo() {} arc() {}
    },
    window: { devicePixelRatio: 1 }, ResizeObserver: class { observe() {} },
    requestAnimationFrame() {}, byId: () => ({ setAttribute() {} })
  };
  const code = fs.readFileSync(path.join(__dirname, '../src/Hamster.Web/wwwroot/map.js'), 'utf8');
  vm.runInNewContext(code + '\nthis.LevelMap = LevelMap;', sandbox);
  return { map: new sandbox.LevelMap(canvas), calls, transforms };
}

function doorsFor(key) {
  return Object.fromEntries([...key].reverse().map(letter => [directions[letter], 1]));
}

test('all 15 door combinations select the matching supplied PNG regardless of key order', () => {
  const { map } = createMap(true);
  const directory = path.join(__dirname, '../assets/images/maze_tiles');
  const files = fs.readdirSync(directory).filter(name => /^FloorTile_1254_[NESW]+\.png$/.test(name));
  assert.deepEqual(files.sort(), keys.map(key => 'FloorTile_1254_' + key + '.png').sort());
  for (const file of files) {
    const header = fs.readFileSync(path.join(directory, file)).subarray(0, 26);
    assert.equal(header[25], 6, file + ' should be an RGBA PNG');
  }
  for (const key of keys) {
    const selected = map.doorTileKey(doorsFor(key));
    assert.equal(selected, key);
    const tile = map.mazeTile(selected);
    assert.equal(tile.image.src, '/maze-tiles/FloorTile_1254_' + key + '.png');
    assert.equal(map.mazeTile(selected), tile);
  }
  assert.equal(map.doorTileKey({}), '');
  assert.equal(map.mazeTile(''), null);
});

test('loaded tiles repeat at room boundaries without drawing the fallback markers', () => {
  const { map, calls, transforms } = createMap(true);
  map.load('test', [
    { id: 1, x: -1, y: 0, doors: doorsFor('E'), batteries: 0 },
    { id: 2, x: 0, y: 0, doors: doorsFor('E'), batteries: 0 }
  ]);
  map.draw(0);
  const tile = map.mazeTiles.get('E');
  assert.ok(calls.some(call => call[0] === 'stroke' && call[1] === '#55aaff'));
  tile.image.onload();
  assert.equal(transforms[0].a, 1 / 1254);
  assert.equal(transforms[0].d, 1 / 1254);
  calls.length = 0;
  map.draw(0);
  const fills = calls.filter(call => call[0] === 'fill' && call[1] === tile.pattern);
  assert.equal(fills.length, 2); // Rooms lie in adjacent spatial buckets.
  const cells = fills.flatMap(call => call[2].rects);
  assert.equal(cells.length, 2);
  assert.ok(cells.some(rect => rect[0] === -1 && rect[1] === 0 && rect[2] === 1 && rect[3] === 1));
  assert.ok(cells.some(rect => rect[0] === 0 && rect[1] === 0 && rect[2] === 1 && rect[3] === 1));
  assert.ok(!calls.some(call => call[0] === 'stroke' && call[1] === '#55aaff'));
});

test('individual images work without pattern transforms and failed tiles keep the grid', () => {
  const { map, calls } = createMap(false);
  map.load('test', [
    { id: 1, x: 0, y: 0, doors: doorsFor('N'), batteries: 0 },
    { id: 2, x: 1, y: 0, doors: doorsFor('W'), batteries: 0 }
  ]);
  map.draw(0);
  const north = map.mazeTiles.get('N'), west = map.mazeTiles.get('W');
  north.image.onload();
  west.image.onerror();
  calls.length = 0;
  map.draw(0);
  const images = calls.filter(call => call[0] === 'image');
  assert.equal(images.length, 1);
  assert.equal(images[0][1], north.image);
  assert.deepEqual(images[0].slice(2), [0, 0, 1, 1]);
  assert.ok(calls.some(call => call[0] === 'stroke' && call[1] === '#55aaff'));
  assert.equal(west.ready, false);
});
