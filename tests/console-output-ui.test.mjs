import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('viewer renders console text safely and follows output at the bottom', () => {
  const elements = new Map();
  function byId(id) {
    if (!elements.has(id)) {
      const classes = new Map();
      elements.set(id, {
        textContent: '', scrollHeight: 100, scrollTop: 80, clientHeight: 20,
        style: {}, classList: { toggle: (name, value) => classes.set(name, value) },
        classes
      });
    }
    return elements.get(id);
  }
  const sandbox = {
    byId,
    document: { querySelectorAll: () => [] },
    LevelMap: class {
      rooms = new Map();
      load() {}
      update() {}
    }
  };
  const code = readFileSync(new URL('../src/Hamster.Web/wwwroot/viewer.js', import.meta.url), 'utf8')
    .replace(/initializeViewer\(\);\s*$/, 'this.render = render;');
  vm.runInNewContext(code, sandbox);
  const view = {
    version: 1, frame: { roomId: 1, direction: 'East', carriedBatteries: 0, energy: 100, action: 'Ready' },
    changes: [], visited: [], running: false, status: 'Ready', consoleOutput: ''
  };
  sandbox.render(view);
  assert.equal(byId('consoleOutput').textContent, 'No output yet.');
  sandbox.render({ ...view, version: 2, consoleOutput: '<b>Room 1</b>\n', consoleTruncated: true });
  assert.equal(byId('consoleOutput').textContent, '<b>Room 1</b>\n');
  assert.equal(byId('consoleOutput').scrollTop, 100);
  assert.equal(byId('consoleTruncated').hidden, false);
  byId('consoleOutput').scrollTop = 10;
  sandbox.render({ ...view, version: 3, consoleOutput: 'more output' });
  assert.equal(byId('consoleOutput').scrollTop, 10);
  assert.equal(byId('consoleTruncated').hidden, true);
});
