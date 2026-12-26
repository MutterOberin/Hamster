const el = id => document.getElementById(id);
const source = el('source');
let example = '';
let current = null;
let revision = 0;
let pending = false;
let connected = false;

function connection(online) {
  connected = online;
  el('connectionDot').classList.toggle('online', online);
  el('connectionText').textContent = online ? 'Backend connected' : 'Backend offline';
}

async function api(path, body) {
  const response = await fetch('/api/' + path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  connection(true);
  return data;
}

function drawBoard(snapshot) {
  const rooms = snapshot.rooms;
  const minX = Math.min(...rooms.map(r => r.x)), minY = Math.min(...rooms.map(r => r.y));
  const maxX = Math.max(...rooms.map(r => r.x)), maxY = Math.max(...rooms.map(r => r.y));
  const cell = 100, pad = 12;
  const width = (maxX - minX + 1) * cell + pad * 2;
  const height = (maxY - minY + 1) * cell + pad * 2;
  const board = el('board');
  board.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  board.style.aspectRatio = width + ' / ' + height;
  let tiles = '', walls = '', details = '';
  const sides = {
    North: [[0,0],[100,0]], East: [[100,0],[100,100]],
    South: [[0,100],[100,100]], West: [[0,0],[0,100]]
  };
  for (const room of rooms) {
    const x = pad + (room.x - minX) * cell, y = pad + (room.y - minY) * cell;
    const active = room.id === snapshot.roomId;
    tiles += '<rect x="' + x + '" y="' + y + '" width="100" height="100" fill="' + (active ? '#223c52' : '#1d2937') + '"/>';
    details += '<text x="' + (x + 9) + '" y="' + (y + 17) + '" fill="#8498ae" font-size="11" font-family="Consolas,monospace">' + room.id + '</text>';
    if (room.grains > 0) {
      const gx = x + (active ? 76 : 50), gy = y + (active ? 76 : 53);
      details += '<g fill="#f0b74d" stroke="#ffd681" stroke-width="1">';
      for (let i = 0; i < Math.min(5, room.grains); i++) {
        const offsets = [[0,0],[-8,4],[8,4],[-4,-7],[5,-7]];
        details += '<ellipse cx="' + (gx + offsets[i][0]) + '" cy="' + (gy + offsets[i][1]) + '" rx="3.3" ry="5" transform="rotate(32 ' + (gx + offsets[i][0]) + ' ' + (gy + offsets[i][1]) + ')"/>';
      }
      details += '</g><text x="' + gx + '" y="' + (gy + 18) + '" text-anchor="middle" fill="#f0b74d" font-size="11" font-family="Consolas,monospace">' + room.grains + '</text>';
    }
    for (const [side, points] of Object.entries(sides)) {
      const [[ax,ay],[bx,by]] = points;
      const line = (a,b, color, size) => '<line x1="' + (x + ax + (bx-ax)*a) + '" y1="' + (y + ay + (by-ay)*a) +
        '" x2="' + (x + ax + (bx-ax)*b) + '" y2="' + (y + ay + (by-ay)*b) + '" stroke="' + color + '" stroke-width="' + size + '" stroke-linecap="round"/>';
      if (Object.hasOwn(room.doors, side)) {
        walls += line(0,.29,'#53677d',4) + line(.71,1,'#53677d',4);
        walls += line(.38,.62,'#344e64',2);
      } else walls += line(0,1,'#718399',5);
    }
    if (active) {
      const rotation = {East:0, South:90, West:180, North:270}[snapshot.direction];
      details += '<g transform="translate(' + (x+50) + ' ' + (y+48) + ') rotate(' + rotation + ')">' +
        '<circle r="25" fill="#163048" stroke="#62b5f6" stroke-width="1.5"/>' +
        '<ellipse cx="-3" cy="0" rx="17" ry="13" fill="#79c5fa"/>' +
        '<circle cx="2" cy="-11" r="6" fill="#79c5fa"/><circle cx="2" cy="11" r="6" fill="#79c5fa"/>' +
        '<circle cx="2" cy="-11" r="3" fill="#f0b74d"/><circle cx="2" cy="11" r="3" fill="#f0b74d"/>' +
        '<path d="M7 -9 Q22 -5 22 0 Q22 5 7 9Z" fill="#9ad5ff"/>' +
        '<circle cx="11" cy="-5" r="2" fill="#142331"/><circle cx="21" cy="0" r="2" fill="#f0b74d"/></g>';
    }
  }
  board.innerHTML = tiles + walls + details;
}

function render(state) {
  current = state;
  const s = state.snapshot;
  drawBoard(s);
  el('levelSelect').value = state.levelId;
  el('levelDescription').textContent = state.level.description;
  el('roomStat').textContent = '#' + s.roomId;
  el('directionStat').textContent = s.direction;
  el('mouthStat').textContent = s.mouth + ' / 100';
  el('energyStat').textContent = s.energy + ' / 100';
  el('energyFill').style.width = s.energy + '%';
  el('energyFill').style.background = s.energy < 25 ? '#f0b74d' : '#62b5f6';
  el('statusBadge').textContent = state.status;
  el('statusBadge').classList.toggle('error', state.status === 'Error');
  el('outputText').textContent = state.error || (state.running ? s.action + ' · Program running.' :
    state.status === 'Ready' ? s.action + ' · Ready to run.' : s.action + ' · ' + state.status + '.');
  el('run').disabled = state.running;
  el('stop').disabled = !state.running;
  document.querySelectorAll('[data-action]').forEach(b => b.disabled = state.running);
}

async function mutate(path, body = {}) {
  if (pending) return;
  pending = true;
  revision++;
  try { render(await api(path, body)); }
  catch (error) { el('outputText').textContent = error.message; }
  finally { pending = false; }
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function updateEditor() {
  const text = source.value;
  const pattern = /(\/\/[^\n]*|"(?:\\.|[^"\\])*"|\b(?:using|class|static|void|for|int|if|else|while|return|new|bool|true|false|namespace|public|private|var|break|continue)\b|\b(?:IHamster|Hamster|Program)\b)/g;
  let html = '', last = 0;
  for (const match of text.matchAll(pattern)) {
    html += escapeHtml(text.slice(last, match.index));
    const token = match[0];
    const cls = token.startsWith('//') ? 'comment' : token.startsWith('"') ? 'str' :
      /^(IHamster|Hamster|Program)$/.test(token) ? 'type' : 'kw';
    html += '<span class="' + cls + '">' + escapeHtml(token) + '</span>';
    last = match.index + token.length;
  }
  el('highlight').innerHTML = html + escapeHtml(text.slice(last)) + '\n';
  el('lineNumbers').textContent = Array.from({length: text.split('\n').length}, (_,i) => i+1).join('\n');
}
source.addEventListener('input', updateEditor);
source.addEventListener('scroll', () => {
  el('highlight').scrollTop = source.scrollTop;
  el('highlight').scrollLeft = source.scrollLeft;
  el('lineNumbers').scrollTop = source.scrollTop;
});
source.addEventListener('keydown', event => {
  if (event.key === 'Tab') {
    event.preventDefault();
    source.setRangeText('    ', source.selectionStart, source.selectionEnd, 'end');
    updateEditor();
  }
});
el('run').onclick = () => mutate('run', { source: source.value });
el('stop').onclick = () => mutate('stop');
el('reset').onclick = () => mutate('reset');
el('levelSelect').onchange = event => mutate('level', { id: event.target.value });
el('restore').onclick = () => { source.value = example; updateEditor(); };
document.querySelectorAll('[data-action]').forEach(b => b.onclick = () => mutate('action', { action: b.dataset.action }));

async function init() {
  try {
    const [levels, state, sample] = await Promise.all([
      api('levels'), api('state'), fetch('/example.cs.txt').then(r => r.text())
    ]);
    for (const level of levels) {
      const option = document.createElement('option');
      option.value = level.id;
      option.textContent = level.name + ' · ' + level.size + ' rooms';
      el('levelSelect').append(option);
    }
    example = sample;
    source.value = example;
    updateEditor();
    render(state);
  } catch (error) { connection(false); el('outputText').textContent = error.message; }
}
async function poll() {
  if (pending) return;
  const before = revision;
  try {
    const state = await api('state');
    if (before === revision && !pending && current) render(state);
  } catch { connection(false); }
}
init();
setInterval(poll, 350);
