import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { ProgramFiles, programVersion, encodeProgram } from '../src/Hamster.Web/wwwroot/program-files.mjs';

const code = readFileSync(new URL('../src/Hamster.Web/wwwroot/editor.js', import.meta.url), 'utf8')
  .replace(/^import .*?;\s*/, '')
  .replace(/\ninitializeEditor\(\);\s*$/, '\nthis.ready = initializeEditor();');

class Element {
  constructor() { this.value = ''; this.listeners = {}; this.classList = { toggle() {} }; }
  set value(value) { this._value = value.replace(/\r\n?/g, '\n'); }
  get value() { return this._value; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  click() { this.clicked = true; }
}
class Handle {
  constructor(name, text) { this.name = name; this.bytes = new TextEncoder().encode(text); }
  async requestPermission() { return 'granted'; }
  async getFile() { return { name: this.name, arrayBuffer: async () => Uint8Array.from(this.bytes).buffer }; }
  async isSameEntry(other) { return this === other; }
  async createWritable() {
    let bytes;
    return { write: async value => { bytes = value; }, close: async () => { this.bytes = bytes; }, abort: async () => {} };
  }
  replace(text) { this.bytes = new TextEncoder().encode(text); }
  text() { return new TextDecoder().decode(this.bytes); }
}
async function editor(window) {
  const elements = new Map(), storage = new Map(), links = [];
  const byId = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const sandbox = {
    ProgramFiles, programVersion, encodeProgram, window, byId, sourceKey: 'draft',
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    getSource: async () => storage.get('draft') ?? 'example\r\n',
    storedFileLink: async (action, link) => { if (action === 'read') return null; links.push(link); return true; },
    fetch: async () => ({ ok: true, text: async () => 'example\r\n' }),
    document: { addEventListener() {}, createElement: () => new Element() },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }, Blob, setTimeout() {}
  };
  vm.runInNewContext(code, sandbox);
  await sandbox.ready;
  return { byId, storage, links };
}

test('editor opens, refreshes and saves the same file while protecting draft edits', async () => {
  const original = new Handle('A.cs', 'original');
  const other = new Handle('B.cs', '');
  let confirms = 0, allow = false;
  const window = {
    isSecureContext: true,
    showOpenFilePicker: async () => [original], showSaveFilePicker: async () => other,
    confirm: () => { confirms++; return allow; }
  };
  const { byId, storage, links } = await editor(window);
  await byId('openFile').onclick();
  assert.equal(confirms, 0); // CRLF example is an unchanged draft.
  assert.equal(byId('source').value, 'original');
  assert.equal(byId('refreshFile').disabled, false);
  byId('source').value = 'local edit';
  byId('source').listeners.input();
  original.replace('external edit');
  await byId('refreshFile').onclick();
  assert.equal(byId('source').value, 'local edit');
  await byId('saveFile').onclick();
  assert.equal(original.text(), 'external edit');
  allow = true;
  await byId('refreshFile').onclick();
  assert.equal(byId('source').value, 'external edit');
  assert.equal(storage.get('draft'), 'external edit');
  byId('source').value = 'updated';
  byId('source').listeners.input();
  await byId('saveFile').onclick();
  assert.equal(original.text(), 'updated');
  await byId('saveFileAs').onclick();
  assert.equal(other.text(), 'updated');
  assert.equal(byId('editorTabName').textContent, 'B.cs');
  assert.equal(links.at(-1).handle, other);
});

test('unsupported browsers import a copy and disable disk refresh', async () => {
  const { byId } = await editor({ isSecureContext: true, confirm: () => true });
  await byId('openFile').onclick();
  assert.equal(byId('fileInput').clicked, true);
  const file = await new Handle('Copy.cs', 'imported').getFile();
  byId('fileInput').onchange({ target: { files: [file], value: '' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(byId('source').value, 'imported');
  assert.equal(byId('refreshFile').disabled, true);
  assert.match(byId('fileLinkStatus').textContent, /Imported copy/);
  await byId('saveFile').onclick();
  assert.match(byId('fileMessage').textContent, /Downloaded Copy.cs/);
});
