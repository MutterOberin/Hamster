import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const webRoot = process.env.HAMSTER_WEB_ROOT || fileURLToPath(new URL('../src/Hamster.Web/', import.meta.url));
const defaultDll = fileURLToPath(new URL('../src/Hamster.Web/bin/Debug/net11.0/Hamster.Web.dll', import.meta.url));
const dll = process.env.HAMSTER_WEB_DLL || defaultDll;

test('program console streams to the viewer and clears for each run', {
  skip: !process.env.HAMSTER_WEB_DLL && !existsSync(defaultDll) && 'Build the solution first.',
  timeout: 45000
}, async t => {
  const server = spawn('dotnet', [dll, '--urls', 'http://127.0.0.1:0'], {
    cwd: webRoot,
    env: { ...process.env, 'Logging__LogLevel__Microsoft.Hosting.Lifetime': 'Information' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  t.after(() => server.kill());
  let logs = '';
  server.stderr.on('data', data => { logs += data; });
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server did not start: ' + logs)), 15000);
    server.stdout.on('data', data => {
      logs += data;
      const match = logs.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    server.once('error', error => { clearTimeout(timer); reject(error); });
    server.once('exit', code => { clearTimeout(timer); reject(new Error('Server exited: ' + code + ' ' + logs)); });
  });
  async function api(path, body) {
    const response = await fetch(base + '/api/' + path, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const data = await response.json();
    assert.equal(response.ok, true, JSON.stringify(data));
    return data;
  }
  async function waitFor(predicate) {
    const deadline = Date.now() + 12000;
    let view;
    do {
      view = await api('view?since=0');
      if (predicate(view)) return view;
      await delay(80);
    } while (Date.now() < deadline);
    assert.fail('Timed out waiting for viewer state: ' + JSON.stringify({
      status: view.status, error: view.error, output: view.consoleOutput
    }));
  }
  const initial = await api('view?since=0');
  for (const doors of ['N', 'E', 'S', 'W', 'NE', 'NS', 'NW', 'ES', 'EW', 'SW', 'NES', 'NEW', 'NSW', 'ESW', 'NESW']) {
    const tile = await fetch(base + '/maze-tiles/FloorTile_1254_' + doors + '.png');
    assert.equal(tile.status, 200, 'Maze tile ' + doors);
    assert.match(tile.headers.get('content-type'), /image\/png/);
    const bytes = new DataView(await tile.arrayBuffer());
    assert.equal(bytes.getUint32(16), 1254);
    assert.equal(bytes.getUint32(20), 1254);
  }
  for (const size of [64, 128, 256]) {
    const response = await fetch(base + '/level-images/Battery_' + size + '.png');
    assert.equal(response.status, 200);
    const bytes = new DataView(await response.arrayBuffer());
    assert.equal(bytes.getUint32(16), size);
    assert.equal(bytes.getUint32(20), size * 2);
  }
  for (let angle = 0; angle < 360; angle += 45) {
    const response = await fetch(base + '/rover-images/Rover_' + angle + '%20.png');
    assert.equal(response.status, 200, 'Rover sprite ' + angle);
    assert.match(response.headers.get('content-type'), /image\/png/);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  }
  const room = initial.level.rooms.find(r => r.id === initial.frame.roomId);
  const next = initial.level.rooms.find(r => r.id === room.doors.East);
  assert.ok(next, 'The starting level should have an east door.');
  const source = `using Hamster;
class Program {
  static void Main() {
    var hamster = HamsterWorld.Current;
    System.Console.Write("Room: ");
    System.Console.WriteLine(hamster.GetRoomName());
    System.Threading.Thread.Sleep(1500);
    hamster.StepForward();
    System.Console.WriteLine(hamster.GetRoomName());
    System.Console.Error.WriteLine("diagnostic");
  }
}`;
  await api('run?since=' + initial.version, { source });
  const live = await waitFor(view => view.consoleOutput.includes(room.name));
  assert.equal(live.running, true, 'Output should appear before the program finishes.');
  const finished = await waitFor(view => !view.running);
  assert.equal(finished.status, 'Finished', finished.error);
  assert.equal(finished.consoleOutput.replaceAll('\r\n', '\n'), 'Room: ' + room.name + '\n' + next.name + '\ndiagnostic\n');
  assert.equal(finished.consoleTruncated, false);

  await api('run?since=' + finished.version, {
    source: 'class Program { static void Main() { System.Console.Write(new string(\'x\', 40000)); } }'
  });
  const large = await waitFor(view => !view.running);
  assert.equal(large.status, 'Finished', large.error);
  assert.equal(large.consoleTruncated, true);
  assert.equal(large.consoleOutput, 'x'.repeat(32768));
  const reset = await api('reset?since=' + large.version, {});
  assert.equal(reset.consoleOutput, '');
  assert.equal(reset.consoleTruncated, false);

  await api('run?since=' + reset.version, {
    source: 'class Program { static void Main() { System.Console.WriteLine("before error"); throw new System.Exception("failure"); } }'
  });
  const failed = await waitFor(view => !view.running);
  assert.equal(failed.status, 'Error');
  assert.equal(failed.error, 'failure');
  assert.match(failed.consoleOutput, /before error/);

  const ready = await api('reset?since=' + failed.version, {});
  await api('run?since=' + ready.version, {
    source: 'using Hamster; class Program { static void Main() { HamsterWorld.Current.TurnLeft(); } }'
  });
  const intermediate = await waitFor(view => view.frame.rotation === 45);
  assert.equal(intermediate.frame.direction, 'North');
  const turned = await waitFor(view => !view.running);
  assert.equal(turned.frame.direction, 'North');
  assert.equal(turned.frame.rotation, null);

  const batteryReset = await api('reset?since=' + turned.version, {});
  const taken = await api('action?since=' + batteryReset.version, { action: 'take' });
  assert.equal(taken.frame.carriedBatteries, room.batteries);
  assert.equal(taken.changes[0].batteries, 0);
  const stepped = await api('action?since=' + taken.version, { action: 'step' });
  const used = await api('action?since=' + stepped.version, { action: 'use' });
  assert.equal(used.frame.carriedBatteries, room.batteries - 1);
  assert.equal(used.frame.energy, 100);
  const deposited = await api('action?since=' + used.version, { action: 'deposit' });
  assert.equal(deposited.frame.carriedBatteries, 0);
  assert.equal(deposited.changes[0].batteries, room.batteries - 1);

  let exitView = await api('reset?since=' + deposited.version, {});
  for (const action of ['step', 'step', 'step', 'left', 'left', 'left', 'step', 'step', 'step']) {
    exitView = await api('action?since=' + exitView.version, { action });
  }
  assert.equal(exitView.frame.roomId, 16);
  await api('run?since=' + exitView.version, {
    source: 'using Hamster; class Program { static void Main() { System.Console.WriteLine(HamsterWorld.Current.IsRoomExit()); } }'
  });
  const atExit = await waitFor(view => !view.running);
  assert.equal(atExit.status, 'Finished', atExit.error);
  assert.equal(atExit.consoleOutput.trim(), 'True');

  const levels = await api('levels');
  assert.ok(levels.some(level => level.id === 'maze-6x6' && level.size === 36));
  const maze = await api('level?since=' + atExit.version, { id: 'maze-6x6' });
  assert.equal(maze.levelId, 'maze-6x6');
  assert.equal(maze.level.rooms.length, 36);
  assert.equal(maze.frame.roomId, 1);
});
