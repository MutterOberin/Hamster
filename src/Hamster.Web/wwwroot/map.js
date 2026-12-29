// The map uses world coordinates in room units. Only visible buckets are drawn.
class LevelMap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.rooms = new Map();
    this.buckets = new Map();
    this.grids = new WeakMap();
    this.visibility = new WeakMap();
    this.visited = new Set();
    this.camera = { x: 0, y: 0, scale: 80 };
    this.width = 0;
    this.height = 0;
    this.pointers = new Map();
    this.scheduled = false;
    this.levelId = null;
    this.frame = null;
    this.rovers = new Map();
    this.batteryImages = new Map();
    this.mazeTiles = new Map();
    this.resetRotation();
    for (let angle = 0; angle < 360; angle += 45) {
      const image = new Image();
      image.onload = () => this.drawSoon();
      image.onerror = () => this.drawSoon();
      image.src = '/rover-images/Rover_' + angle + '%20.png';
      this.rovers.set(angle, image);
    }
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
    this.grids = new WeakMap();
    this.visibility = new WeakMap();
    this.visited.clear();
    this.resetRotation();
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
    this.setRotationTarget(frame);
    for (const change of changes) {
      const room = this.rooms.get(change.roomId);
      if (room) room.batteries = change.batteries;
    }
    for (const id of visited) this.markVisited(id);
    this.markVisited(frame.roomId);
    if (this.following) {
      const room = this.rooms.get(frame.roomId);
      if (room) { this.camera.x = room.x + .5; this.camera.y = room.y + .5; }
    }
    this.drawSoon();
  }
  markVisited(id) {
    const room = this.rooms.get(id);
    if (!room || this.visited.has(id)) return;
    this.visited.add(id);
    const bucket = this.buckets.get(this.bucketKey(room.x, room.y));
    if (bucket) this.visibility.delete(bucket);
  }
  resetRotation() {
    this.rotation = null;
    this.rotationTarget = null;
    this.turnSteps = [];
    this.nextRotationAt = null;
  }
  setRotationTarget(frame) {
    const cardinal = { North: 0, East: 90, South: 180, West: 270 }[frame.direction];
    const angle = frame.rotation ?? cardinal;
    if (!Number.isInteger(angle) || angle < 0 || angle >= 360 || angle % 45 !== 0) return;
    if (this.rotationTarget === null) {
      this.rotation = this.rotationTarget = angle;
      return;
    }
    // Turns are always left. Fill in any 45-degree frames missed between polls.
    while (this.rotationTarget !== angle) {
      this.rotationTarget = (this.rotationTarget + 315) % 360;
      this.turnSteps.push(this.rotationTarget);
    }
  }
  advanceRotation(time) {
    if (this.turnSteps.length && (this.nextRotationAt === null || time >= this.nextRotationAt)) {
      this.rotation = this.turnSteps.shift();
      this.nextRotationAt = time + 150;
    }
    if (this.turnSteps.length) this.drawSoon();
  }
  batteryImage(scale) {
    // Choose by the room's physical pixel width, including display density.
    const pixels = scale * (this.dpr || 1);
    const size = pixels <= 64 ? 64 : pixels <= 128 ? 128 : 256;
    const load = resolution => {
      if (this.batteryImages.has(resolution)) return;
      const image = new Image();
      image.onload = image.onerror = () => this.drawSoon();
      this.batteryImages.set(resolution, image);
      image.src = '/level-images/Battery_' + resolution + '.png';
    };
    load(size);
    if (size > 64) load(64);
    const order = [size, ...[128, 64].filter(n => n < size), ...[128, 256].filter(n => n > size)];
    for (const resolution of order) {
      const image = this.batteryImages.get(resolution);
      if (image?.complete && image.naturalWidth) return image;
    }
    return null;
  }
  doorTileKey(doors) {
    return [['North', 'N'], ['East', 'E'], ['South', 'S'], ['West', 'W']]
      .filter(([direction]) => Object.hasOwn(doors, direction))
      .map(([, letter]) => letter).join('');
  }
  mazeTile(key) {
    if (!key) return null;
    if (this.mazeTiles.has(key)) return this.mazeTiles.get(key);
    const image = new Image();
    const tile = { image, ready: false, pattern: null };
    this.mazeTiles.set(key, tile);
    image.onload = () => {
      tile.ready = true;
      try {
        const pattern = this.ctx.createPattern(image, 'repeat');
        if (pattern?.setTransform) {
          pattern.setTransform({
            a: 1 / image.naturalWidth, b: 0, c: 0,
            d: 1 / image.naturalHeight, e: 0, f: 0
          });
          tile.pattern = pattern;
        }
      } catch {
        // Draw individual tiles when pattern transforms are unavailable.
      }
      this.drawSoon();
    };
    image.onerror = () => this.drawSoon();
    image.src = '/maze-tiles/FloorTile_1254_' + key + '.png';
    return tile;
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
    requestAnimationFrame(time => { this.scheduled = false; this.draw(time); });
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
  gridPaths(bucket) {
    let paths = this.grids.get(bucket);
    if (paths) return paths;
    paths = new Map();
    const sides = { North: [0,0,1,0], East: [1,0,1,1], South: [0,1,1,1], West: [0,0,0,1] };
    for (const r of bucket) {
      const key = this.doorTileKey(r.doors);
      if (!paths.has(key)) paths.set(key, { grid: new Path2D(), doors: new Path2D(), rooms: [] });
      const group = paths.get(key);
      group.grid.rect(r.x, r.y, 1, 1);
      group.rooms.push(r);
      for (const [side, [ax, ay, bx, by]] of Object.entries(sides)) {
        if (Object.hasOwn(r.doors, side)) {
          group.doors.moveTo(r.x + ax + (bx - ax) * .28, r.y + ay + (by - ay) * .28);
          group.doors.lineTo(r.x + ax + (bx - ax) * .72, r.y + ay + (by - ay) * .72);
        }
      }
    }
    this.grids.set(bucket, paths);
    return paths;
  }
  visibilityPaths(bucket) {
    let paths = this.visibility.get(bucket);
    if (paths) return paths;
    paths = { explored: new Path2D(), unexplored: new Path2D(), exploredCount: 0, unexploredCount: 0 };
    for (const room of bucket) {
      if (this.visited.has(room.id)) {
        paths.explored.rect(room.x, room.y, 1, 1);
        paths.exploredCount++;
      } else {
        paths.unexplored.rect(room.x, room.y, 1, 1);
        paths.unexploredCount++;
      }
    }
    this.visibility.set(bucket, paths);
    return paths;
  }
  drawBackdrop(tl, br) {
    const ctx = this.ctx, scale = this.camera.scale;
    // Each grid cell matches one room. Hide the grid when cells become too small.
    if (scale < 12) return;
    const step = 1;
    ctx.beginPath();
    for (let x = Math.ceil(tl.x / step) * step; x <= br.x; x += step) {
      ctx.moveTo(x, tl.y);
      ctx.lineTo(x, br.y);
    }
    for (let y = Math.ceil(tl.y / step) * step; y <= br.y; y += step) {
      ctx.moveTo(tl.x, y);
      ctx.lineTo(br.x, y);
    }
    ctx.lineWidth = 1 / scale;
    ctx.strokeStyle = '#293440';
    ctx.stroke();
  }
  draw(time = performance.now()) {
    const ctx = this.ctx, c = this.camera, d = this.dpr || 1;
    if (!this.width || !this.height) return;
    this.advanceRotation(time);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const tl = this.world(0, 0), br = this.world(this.width, this.height);
    const buckets = this.visibleBuckets(tl.x, tl.y, br.x, br.y);
    ctx.setTransform(d * c.scale, 0, 0, d * c.scale,
      d * (this.width / 2 - c.x * c.scale), d * (this.height / 2 - c.y * c.scale));
    const groups = [];
    for (const bucket of buckets) {
      for (const [key, group] of this.gridPaths(bucket)) groups.push({ group, tile: this.mazeTile(key) });
    }
    // Draw the grid and door markers for tiles that have not loaded.
    ctx.lineCap = 'butt';
    for (const { group, tile } of groups) {
      if (tile?.ready) continue;
      ctx.fillStyle = '#414c5b';
      ctx.fill(group.grid);
      ctx.lineWidth = Math.min(.08, Math.max(.28 / 16, .65 / c.scale));
      ctx.strokeStyle = '#303946';
      ctx.stroke(group.grid);
      ctx.lineWidth = Math.min(.09, Math.max(.055, 1.5 / c.scale));
      ctx.strokeStyle = '#55aaff';
      ctx.stroke(group.doors);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    for (const { group, tile } of groups) {
      if (!tile?.ready) continue;
      if (tile.pattern) {
        // The pattern is aligned to the integer room coordinates.
        ctx.fillStyle = tile.pattern;
        ctx.fill(group.grid);
      } else {
        for (const room of group.rooms) {
          if (room.x + 1 >= tl.x && room.x <= br.x && room.y + 1 >= tl.y && room.y <= br.y)
            ctx.drawImage(tile.image, room.x, room.y, 1, 1);
        }
      }
    }
    const robot = this.frame && this.rooms.get(this.frame.roomId);
    if (c.scale >= 3) {
      const rooms = this.visibleRooms(tl.x, tl.y, br.x, br.y);
      let batteryImage;
      for (const r of rooms) {
        if (r.batteries > 0) {
          if (batteryImage === undefined) batteryImage = this.batteryImage(c.scale);
          this.drawBatteries(r, batteryImage, c.scale);
        }
      }
    }
    // Shade only the artwork and markers, preserving transparent tile pixels.
    ctx.globalCompositeOperation = 'source-atop';
    for (const bucket of buckets) {
      const paths = this.visibilityPaths(bucket);
      if (paths.exploredCount) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fill(paths.explored);
      }
      if (paths.unexploredCount) {
        ctx.fillStyle = 'rgba(0,0,0,0.60)';
        ctx.fill(paths.unexplored);
      }
    }
    // Put the backdrop behind the artwork so it shows through transparent areas.
    ctx.globalCompositeOperation = 'destination-over';
    this.drawBackdrop(tl, br);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#191e26';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(d * c.scale, 0, 0, d * c.scale,
      d * (this.width / 2 - c.x * c.scale), d * (this.height / 2 - c.y * c.scale));
    if (robot) this.drawRobot(robot);
    byId('zoomValue').textContent = c.scale < .8 ? '<1%' : Math.round(c.scale / 80 * 100) + '%';
  }
  drawBatteries(room, image, scale) {
    if (room.batteries <= 0) return;
    const ctx = this.ctx;
    const height = scale >= 45 ? .26 : Math.min(.48, Math.max(.26, 3 / scale));
    const width = height / 2;
    const center = room.x + .77, bottom = room.y + .95;
    const x = center - width / 2, y = bottom - height;
    if (image) ctx.drawImage(image, x, y, width, height);
    else {
      ctx.fillStyle = '#f0b74d';
      ctx.fillRect(x, y, width, height);
    }
    if (scale >= 65) {
      ctx.font = '.12px Consolas, monospace'; ctx.textAlign = 'center';
      ctx.lineWidth = .035; ctx.strokeStyle = '#191e26'; ctx.fillStyle = '#ffffff';
      ctx.strokeText(String(room.batteries), center, bottom - height - .025);
      ctx.fillText(String(room.batteries), center, bottom - height - .025);
    }
  }
  drawRobot(room) {
    const ctx = this.ctx, scale = this.camera.scale;
    const image = this.rovers.get(this.rotation);
    if (scale < 22 || !image?.complete || !image.naturalWidth) {
      ctx.beginPath(); ctx.arc(room.x + .5, room.y + .5, 4 / scale, 0, Math.PI * 2);
      ctx.fillStyle = '#55aaff'; ctx.fill(); return;
    }
    // The sprites share a 1024px canvas with the rover centered in each image.
    ctx.drawImage(image, room.x, room.y, 1, 1);
  }
}
