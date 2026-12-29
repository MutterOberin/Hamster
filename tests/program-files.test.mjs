import test from 'node:test';
import assert from 'node:assert/strict';
import { ProgramFiles, readProgramFile, programVersion, encodeProgram, sameVersion } from '../src/Hamster.Web/wwwroot/program-files.mjs';

class TestHandle {
  constructor(name, bytes) {
    this.name = name;
    this.bytes = bytes;
    this.permissions = [];
    this.writes = 0;
    this.allowed = 'granted';
  }
  async requestPermission({ mode }) { this.permissions.push(mode); return this.allowed; }
  async getFile() { return { name: this.name, arrayBuffer: async () => Uint8Array.from(this.bytes).buffer }; }
  async createWritable() {
    let pending;
    return {
      write: async bytes => { pending = Uint8Array.from(bytes); },
      close: async () => { this.bytes = pending; this.writes++; },
      abort: async () => {}
    };
  }
}
const bytes = text => new TextEncoder().encode(text);

test('refresh reads the same handle again and save preserves its encoding and line endings', async () => {
  const original = programVersion('class A {}\n', { encoding: 'utf-8', bom: true, newline: '\r\n' });
  const handle = new TestHandle('A.cs', encodeProgram(original));
  const files = new ProgramFiles();
  files.link = await files.open(handle);
  assert.equal(files.link.version.text, 'class A {}\n');
  handle.bytes = encodeProgram(programVersion('class External {}\n', original));
  const refreshed = await files.readCurrent();
  assert.equal(refreshed.text, 'class External {}\n');
  assert.equal(files.link.version.text, 'class A {}\n');
  files.link = { ...files.link, version: refreshed };
  assert.equal(await files.saveCurrent('class Edited {}\n', () => false), true);
  const disk = await readProgramFile(await handle.getFile());
  assert.equal(disk.raw, 'class Edited {}\r\n');
  assert.equal(disk.bom, true);
  assert.deepEqual(handle.permissions, ['read', 'readwrite']);
  assert.equal(handle.writes, 1);
});

test('external changes are protected until overwrite is confirmed', async () => {
  const handle = new TestHandle('A.cs', bytes('original'));
  const files = new ProgramFiles();
  files.link = await files.open(handle);
  handle.bytes = bytes('external');
  assert.equal(await files.saveCurrent('editor', () => false), false);
  assert.equal((await readProgramFile(await handle.getFile())).text, 'external');
  assert.equal(files.link.version.text, 'original');
  assert.equal(await files.saveCurrent('editor', name => name === 'A.cs'), true);
  assert.equal((await readProgramFile(await handle.getFile())).text, 'editor');
  assert.equal(await files.saveCurrent('editor', () => { throw Error('unexpected prompt'); }), true);
  assert.equal(handle.writes, 1);
});

test('permissions, imports and Save as do not silently overwrite the original', async () => {
  const original = new TestHandle('Original.cs', bytes('original'));
  const files = new ProgramFiles();
  files.link = await files.open(original);
  original.allowed = 'denied';
  await assert.rejects(files.readCurrent(), /permission/);
  await assert.rejects(files.saveCurrent('changed', () => true), /permission/);
  const copy = await files.import(await original.getFile());
  assert.equal(copy.handle, null);
  await assert.rejects(files.open(new TestHandle('not.txt', bytes('x'))), /\.cs/);
  const target = new TestHandle('Other.cs', bytes(''));
  await files.saveAs(target, 'changed');
  assert.equal(files.link.handle, target);
  assert.equal((await readProgramFile(await original.getFile())).text, 'original');
  assert.equal((await readProgramFile(await target.getFile())).text, 'changed');
});

test('UTF-16 byte orders round-trip and invalid UTF-8 is rejected', async () => {
  for (const encoding of ['utf-16le', 'utf-16be']) {
    const version = programVersion('π\n😀', { encoding, bom: true, newline: '\r\n' });
    const handle = new TestHandle('Unicode.cs', encodeProgram(version));
    assert.ok(sameVersion(await readProgramFile(await handle.getFile()), version));
  }
  const invalid = new TestHandle('Bad.cs', Uint8Array.of(0xff));
  await assert.rejects(readProgramFile(await invalid.getFile()), /valid UTF-8/);
});
