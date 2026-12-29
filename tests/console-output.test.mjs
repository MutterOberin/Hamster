import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const webRoot = fileURLToPath(new URL('../src/Hamster.Web/', import.meta.url));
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
});
