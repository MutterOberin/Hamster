// The map uses world coordinates in room units. Only visible buckets are drawn.
class LevelMap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.rooms = new Map();
    this.buckets = new Map();
    this.paths = new WeakMap();
    this.tiles = new WeakMap();
    this.visited = new Set();
    this.visitedColors = new Map();
    this.camera = { x: 0, y: 0, scale: 80 };
    this.width = 0;
    this.height = 0;
    this.pointers = new Map();
    this.scheduled = false;
    this.levelId = null;
    this.frame = null;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.bindInput();
    this.resize();
  }
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    if (this.bounds && !this.fitted) this.fit();
    this.drawSoon();
  }
  bucketKey(x, y) { return Math.floor(x / 32) + ',' + Math.floor(y / 32); }
  load(id, rooms) {
    const newLevel = id !== this.levelId;
    this.levelId = id;
    this.rooms.clear();
    this.buckets.clear();
    this.paths = new WeakMap();
    this.tiles = new WeakMap();
    this.visited.clear();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const room of rooms) {
      this.rooms.set(room.id, room);
      const key = this.bucketKey(room.x, room.y);
      if (!this.buckets.has(key)) this.buckets.set(key, []);
      this.buckets.get(key).push(room);
      minX = Math.min(minX, room.x); minY = Math.min(minY, room.y);
      maxX = Math.max(maxX, room.x + 1); maxY = Math.max(maxY, room.y + 1);
    }
    this.bounds = { minX, minY, maxX, maxY };
    if (newLevel || !this.fitted) this.fit();
    this.drawSoon();
  }
  update(frame, changes, visited = []) {
    this.frame = frame;
    for (const change of changes) {
      const room = this.rooms.get(change.roomId);
      if (room) room.grains = change.grains;
    }
    for (const id of visited) {
      if (this.visited.has(id)) continue;
      this.visited.add(id);
      const room = this.rooms.get(id);
      if (room) this.tiles.delete(this.buckets.get(this.bucketKey(room.x, room.y)));
    }
    if (this.following) {
      const room = this.rooms.get(frame.roomId);
      if (room) { this.camera.x = room.x + .5; this.camera.y = room.y + .5; }
    }
    this.drawSoon();
  }
  fit() {
    if (!this.bounds || !this.width || !this.height) return;
    this.setFollowing(false);
    const b = this.bounds;
    this.camera.x = (b.minX + b.maxX) / 2;
    this.camera.y = (b.minY + b.maxY) / 2;
    this.camera.scale = Math.min(115, Math.max(.002, Math.min(
      (this.width - 24) / (b.maxX - b.minX), (this.height - 24) / (b.maxY - b.minY))));
    this.fitted = true;
    this.drawSoon();
  }
  locate() {
    const room = this.frame && this.rooms.get(this.frame.roomId);
    if (!room) return;
    this.camera.x = room.x + .5;
    this.camera.y = room.y + .5;
    this.camera.scale = Math.max(75, this.camera.scale);
    this.drawSoon();
  }
  setFollowing(value) {
    this.following = value;
    const button = byId('follow');
    if (button) button.setAttribute('aria-pressed', String(value));
  }
  world(x, y) {
    const c = this.camera;
    return { x: c.x + (x - this.width / 2) / c.scale, y: c.y + (y - this.height / 2) / c.scale };
  }
  zoom(factor, x = this.width / 2, y = this.height / 2) {
    const before = this.world(x, y);
    this.camera.scale = Math.max(.002, Math.min(320, this.camera.scale * factor));
    const after = this.world(x, y);
    this.camera.x += before.x - after.x;
    this.camera.y += before.y - after.y;
    this.drawSoon();
  }
  pan(dx, dy) {
    this.setFollowing(false);
    this.camera.x -= dx / this.camera.scale;
    this.camera.y -= dy / this.camera.scale;
    this.drawSoon();
  }
  bindInput() {
    const point = e => {
      const r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const gesture = () => {
      const [a, b] = this.pointers.values();
      if (!a || !b) return null;
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    this.canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.pointers.set(e.pointerId, point(e));
      this.canvas.setPointerCapture(e.pointerId);
      this.canvas.classList.add('dragging');
    });
    this.canvas.addEventListener('pointermove', e => {
      if (!this.pointers.has(e.pointerId)) return;
      const old = this.pointers.get(e.pointerId), next = point(e), before = gesture();
      this.pointers.set(e.pointerId, next);
      if (this.pointers.size === 1) this.pan(next.x - old.x, next.y - old.y);
      else if (this.pointers.size === 2) {
        const after = gesture();
        if (before.distance > 0 && after.distance > 0) this.zoom(after.distance / before.distance, before.x, before.y);
        this.pan(after.x - before.x, after.y - before.y);
      }
    });
    const release = e => {
      this.pointers.delete(e.pointerId);
      if (!this.pointers.size) this.canvas.classList.remove('dragging');
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
    this.canvas.addEventListener('lostpointercapture', release);
    this.canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const p = point(e);
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.height : 1);
      this.zoom(Math.exp(-Math.max(-200, Math.min(200, delta)) * .002), p.x, p.y);
    }, { passive: false });
    this.canvas.addEventListener('keydown', e => {
      const moves = { ArrowLeft: [50, 0], ArrowRight: [-50, 0], ArrowUp: [0, 50], ArrowDown: [0, -50] };
      if (moves[e.key]) this.pan(...moves[e.key]);
      else if (e.key === '+' || e.key === '=') this.zoom(1.3);
      else if (e.key === '-') this.zoom(1 / 1.3);
      else if (e.key === '0') this.fit();
      else if (e.key.toLowerCase() === 'f') this.locate();
      else return;
      e.preventDefault();
    });
  }
  drawSoon() {
    if (this.scheduled) return;
    this.scheduled = true;
    requestAnimationFrame(() => { this.scheduled = false; this.draw(); });
  }
  visibleBuckets(left, top, right, bottom) {
    const minX = Math.floor(left / 32), minY = Math.floor(top / 32);
    const maxX = Math.floor(right / 32), maxY = Math.floor(bottom / 32);
    const result = [];
    const collect = bucket => { if (bucket) result.push(bucket); };
    if ((maxX - minX + 1) * (maxY - minY + 1) > this.buckets.size * 2) {
      for (const bucket of this.buckets.values()) collect(bucket);
    } else {
      for (let y = minY; y <= maxY; y++)
        for (let x = minX; x <= maxX; x++) collect(this.buckets.get(x + ',' + y));
    }
    return result;
  }
  visibleRooms(left, top, right, bottom) {
    const result = [];
    for (const bucket of this.visibleBuckets(left, top, right, bottom))
      for (const r of bucket)
        if (r.x + 1 >= left && r.x <= right && r.y + 1 >= top && r.y <= bottom) result.push(r);
    return result;
  }
  bucketPaths(bucket) {
    let paths = this.paths.get(bucket);
    if (paths) return paths;
    paths = { walls: new Path2D(), doors: new Path2D() };
    const sides = { North: [0,0,1,0], East: [1,0,1,1], South: [0,1,1,1], West: [0,0,0,1] };
    for (const r of bucket) {
      for (const [side, [ax, ay, bx, by]] of Object.entries(sides)) {
        const segment = (path, a, b) => {
          path.moveTo(r.x + ax + (bx - ax) * a, r.y + ay + (by - ay) * a);
          path.lineTo(r.x + ax + (bx - ax) * b, r.y + ay + (by - ay) * b);
        };
        if (Object.hasOwn(r.doors, side)) {
          segment(paths.walls, 0, .28); segment(paths.walls, .72, 1); segment(paths.doors, .38, .62);
        } else segment(paths.walls, 0, 1);
      }
    }
    this.paths.set(bucket, paths);
    return paths;
  }
  visitedColor(hex) {
    if (this.visitedColors.has(hex)) return this.visitedColors.get(hex);
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const [r, g, b] = rgb, max = Math.max(...rgb), min = Math.min(...rgb);
    const delta = max - min, light = (max + min) / 2;
    let hue = 0, saturation = 0;
    if (delta) {
      saturation = delta / (1 - Math.abs(2 * light - 1));
      if (max === r) hue = ((g - b) / delta) % 6;
      else if (max === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
      hue = (hue * 60 + 360) % 360;
    }
    const adjustedLight = light >= .5 ? light * 100 - 10 : light * 100 + 10;
    const color = 'hsl(' + hue + ' ' + saturation * 100 + '% ' + adjustedLight + '%)';
    this.visitedColors.set(hex, color);
    return color;
  }
  tilePaths(bucket) {
    let paths = this.tiles.get(bucket);
    if (paths) return paths;
    paths = new Map();
    for (const room of bucket) {
      const base = room.color || '#B8D5EA';
      const color = this.visited.has(room.id) ? this.visitedColor(base) : base;
      if (!paths.has(color)) paths.set(color, new Path2D());
      paths.get(color).rect(room.x, room.y, 1, 1);
    }
    this.tiles.set(bucket, paths);
    return paths;
  }
  draw() {
    const ctx = this.ctx, c = this.camera, d = this.dpr || 1;
    if (!this.width || !this.height) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = '#141d28';
    ctx.fillRect(0, 0, this.width, this.height);
    const tl = this.world(0, 0), br = this.world(this.width, this.height);
    const buckets = this.visibleBuckets(tl.x, tl.y, br.x, br.y);
    ctx.setTransform(d * c.scale, 0, 0, d * c.scale,
      d * (this.width / 2 - c.x * c.scale), d * (this.height / 2 - c.y * c.scale));
    const paths = buckets.map(bucket => this.bucketPaths(bucket));
    for (const bucket of buckets)
      for (const [color, path] of this.tilePaths(bucket)) { ctx.fillStyle = color; ctx.fill(path); }
    const robot = this.frame && this.rooms.get(this.frame.roomId);
    ctx.lineWidth = Math.min(.09, 2 / c.scale);
    ctx.strokeStyle = '#465568';
    for (const p of paths) ctx.stroke(p.walls);
    ctx.lineWidth = Math.min(.035, 1 / c.scale);
    ctx.strokeStyle = '#718399';
    for (const p of paths) ctx.stroke(p.doors);
    if (c.scale >= 22) {
      const rooms = this.visibleRooms(tl.x, tl.y, br.x, br.y);
      for (const r of rooms) {
        if (c.scale >= 42) {
          ctx.fillStyle = '#344355'; ctx.font = '.13px Consolas, monospace'; ctx.textAlign = 'left';
          ctx.fillText(String(r.id), r.x + .09, r.y + .18);
        }
        if (r.grains > 0) {
          const x = r.x + .78, y = r.y + .77;
          ctx.fillStyle = '#975600';
          for (let i = 0; i < Math.min(3, r.grains); i++) {
            ctx.beginPath();
            ctx.ellipse(x + (i - 1) * .075, y + (i === 1 ? -.035 : 0), .033, .052, .5, 0, Math.PI * 2);
            ctx.fill();
          }
          if (c.scale >= 65) {
            ctx.font = '.12px Consolas, monospace'; ctx.textAlign = 'center';
            ctx.fillText(String(r.grains), x, y + .17);
          }
        }
      }
    }
    if (robot) this.drawRobot(robot);
    byId('zoomValue').textContent = c.scale < .8 ? '<1%' : Math.round(c.scale / 80 * 100) + '%';
  }
  drawRobot(room) {
    const ctx = this.ctx, scale = this.camera.scale;
    if (scale < 22) {
      ctx.beginPath(); ctx.arc(room.x + .5, room.y + .5, 4 / scale, 0, Math.PI * 2);
      ctx.fillStyle = '#78c6ff'; ctx.fill(); return;
    }
    const angle = { East: 0, South: Math.PI / 2, West: Math.PI, North: -Math.PI / 2 }[this.frame.direction];
    ctx.save(); ctx.translate(room.x + .5, room.y + .47); ctx.rotate(angle); ctx.scale(.01, .01);
    const rect = (x, y, w, h, radius, fill, stroke) => {
      ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fillStyle = fill; ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
    };
    for (const y of [-25, 13]) {
      rect(-29, y, 56, 12, 5, '#101923', '#7894ac');
      for (let x = -22; x <= 20; x += 7) rect(x, y + 2, 3, 8, 1, '#48677f');
    }
    rect(-23, -15, 44, 30, 7, '#397cae', '#92d2ff');
    rect(-17, -10, 23, 20, 4, '#244c6a', '#65b6ed');
    rect(9, -10, 9, 20, 3, '#142838');
    ctx.beginPath(); ctx.arc(14, 0, 4, 0, Math.PI * 2); ctx.fillStyle = '#f0b74d'; ctx.fill();
    rect(-13, -3, 12, 3, 1, '#80caff');
    ctx.restore();
  }
}
