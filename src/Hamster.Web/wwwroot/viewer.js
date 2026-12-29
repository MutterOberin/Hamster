const map = new LevelMap(byId('board'));
let version = 0, state = null, pending = false, epoch = 0;

function render(view) {
  if (view.version < version && !view.level) return;
  version = view.version;
  state = view;
  if (view.level) {
    map.load(view.levelId, view.level.rooms);
    byId('levelDescription').textContent = view.level.description;
    byId('mapSize').textContent = view.level.rooms.length.toLocaleString() + ' rooms';
    byId('levelSelect').value = view.levelId;
  }
  map.update(view.frame, view.changes, view.visited);
  const f = view.frame;
  const room = map.rooms.get(f.roomId);
  byId('roomStat').textContent = room?.name || 'Room ' + f.roomId;
  byId('roomStat').title = 'Room #' + f.roomId;
  byId('batteryStat').textContent = (room?.batteries ?? 0).toLocaleString();
  byId('directionStat').textContent = f.direction;
  byId('carriedBatteriesStat').textContent = f.carriedBatteries + ' / 100';
  byId('energyStat').textContent = f.energy + ' / 100';
  byId('energyFill').style.width = f.energy + '%';
  byId('energyFill').style.background = f.energy < 25 ? 'var(--amber)' : 'var(--blue)';
  byId('statusBadge').textContent = view.status;
  byId('statusBadge').classList.toggle('error', view.status === 'Error');
  byId('outputText').textContent = view.error || (view.running ? f.action + ' · Program running.' : f.action + ' · ' + view.status + '.');
  const consoleOutput = byId('consoleOutput');
  const output = view.consoleOutput || '';
  const display = output || 'No output yet.';
  if (consoleOutput.textContent !== display) {
    const atBottom = consoleOutput.scrollHeight - consoleOutput.scrollTop - consoleOutput.clientHeight < 24;
    consoleOutput.textContent = display;
    if (atBottom) consoleOutput.scrollTop = consoleOutput.scrollHeight;
  }
  consoleOutput.classList.toggle('empty-console', !output);
  byId('consoleTruncated').hidden = !view.consoleTruncated;
  byId('run').disabled = view.running;
  byId('stop').disabled = !view.running;
  document.querySelectorAll('[data-action]').forEach(b => b.disabled = view.running);
}
async function mutate(path, body = {}) {
  if (pending) return;
  pending = true;
  epoch++;
  try { render(await request(path + '?since=' + version, body)); }
  catch (error) { byId('outputText').textContent = error.message; }
  finally { pending = false; }
}
byId('zoomIn').onclick = () => map.zoom(1.4);
byId('zoomOut').onclick = () => map.zoom(1 / 1.4);
byId('fit').onclick = () => map.fit();
byId('focus').onclick = () => map.locate();
byId('follow').onclick = () => {
  const enable = !map.following;
  map.setFollowing(enable);
  if (enable) map.locate();
};
byId('reset').onclick = () => mutate('reset');
byId('stop').onclick = () => mutate('stop');
byId('run').onclick = async () => {
  try { await mutate('run', { source: await getSource() }); }
  catch (error) { byId('outputText').textContent = error.message; }
};
byId('levelSelect').onchange = e => mutate('level', { id: e.target.value });
document.querySelectorAll('[data-action]').forEach(b => b.onclick = () => mutate('action', { action: b.dataset.action }));

async function poll() {
  if (!pending) {
    const before = epoch;
    try {
      let view = await request('view?since=' + version);
      if (state && view.sessionId !== state.sessionId && !view.level) view = await request('view?since=0');
      if (before === epoch && !pending && (!state || view.version !== version || view.level)) render(view);
    } catch { setConnection(false); }
  }
  setTimeout(poll, state && state.running ? 300 : 1500);
}
async function initializeViewer() {
  try {
    const levels = await request('levels');
    for (const level of levels) {
      const option = document.createElement('option');
      option.value = level.id;
      option.textContent = level.name + ' · ' + level.size.toLocaleString() + ' rooms';
      byId('levelSelect').append(option);
    }
  } catch { setConnection(false); }
  poll();
}
initializeViewer();
