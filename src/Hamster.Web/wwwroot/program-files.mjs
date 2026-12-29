const normalizeLines = text => text.replace(/\r\n?/g, '\n');

export function requireCsName(name) {
  if (!name || !/\.cs$/i.test(name)) throw new Error('Choose a .cs file.');
}

// Keep the file's encoding and line endings when writing a textarea back to disk.
export async function readProgramFile(file) {
  requireCsName(file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let encoding = 'utf-8', offset = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) offset = 3;
  else if (bytes[0] === 0xff && bytes[1] === 0xfe) { encoding = 'utf-16le'; offset = 2; }
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) { encoding = 'utf-16be'; offset = 2; }
  let raw;
  try { raw = new TextDecoder(encoding, { fatal: true, ignoreBOM: true }).decode(bytes.subarray(offset)); }
  catch { throw new Error('The file is not valid UTF-8 or BOM-marked UTF-16.'); }
  return { text: normalizeLines(raw), raw, encoding, bom: offset > 0, newline: raw.match(/\r\n|\r|\n/)?.[0] || '\n' };
}

export function programVersion(text, template = {}) {
  text = normalizeLines(text);
  const { encoding = 'utf-8', bom = false, newline = '\n' } = template;
  return { text, raw: text.replace(/\n/g, newline), encoding, bom, newline };
}

export function encodeProgram(version) {
  const { raw, encoding, bom } = version;
  if (encoding === 'utf-8') {
    const body = new TextEncoder().encode(raw);
    if (!bom) return body;
    const bytes = new Uint8Array(body.length + 3);
    bytes.set([0xef, 0xbb, 0xbf]); bytes.set(body, 3);
    return bytes;
  }
  const little = encoding === 'utf-16le';
  const bytes = new Uint8Array(raw.length * 2 + (bom ? 2 : 0));
  const view = new DataView(bytes.buffer);
  let offset = 0;
  if (bom) { view.setUint16(0, 0xfeff, little); offset = 2; }
  for (let i = 0; i < raw.length; i++) view.setUint16(offset + i * 2, raw.charCodeAt(i), little);
  return bytes;
}

export function sameVersion(a, b) {
  return a.raw === b.raw && a.encoding === b.encoding && a.bom === b.bom;
}

async function permission(handle, mode) {
  if (typeof handle.requestPermission === 'function' && await handle.requestPermission({ mode }) !== 'granted')
    throw new Error('File permission was not granted.');
}

async function writeHandle(handle, version) {
  const stream = await handle.createWritable();
  try { await stream.write(encodeProgram(version)); await stream.close(); }
  catch (error) {
    try { await stream.abort(); } catch {}
    throw error;
  }
}

export class ProgramFiles {
  constructor() { this.link = null; }

  async open(handle) {
    requireCsName(handle.name);
    const version = await readProgramFile(await handle.getFile());
    return { handle, name: handle.name, version };
  }

  async import(file) {
    const version = await readProgramFile(file);
    return { handle: null, name: file.name, version };
  }

  async readCurrent() {
    const handle = this.link?.handle;
    if (!handle) throw new Error('Open a linked .cs file first.');
    await permission(handle, 'read');
    return readProgramFile(await handle.getFile());
  }

  async saveCurrent(text, confirmOverwrite) {
    const link = this.link;
    if (!link?.handle) throw new Error('Open or save a linked .cs file first.');
    await permission(link.handle, 'readwrite');
    const disk = await readProgramFile(await link.handle.getFile());
    const next = programVersion(text, disk);
    if (disk.text !== next.text) {
      if (!sameVersion(disk, link.version) && !await confirmOverwrite(link.name)) return false;
      await writeHandle(link.handle, next);
      this.link = { ...link, version: next };
    } else this.link = { ...link, version: disk };
    return true;
  }

  async saveAs(handle, text) {
    requireCsName(handle.name);
    await permission(handle, 'readwrite');
    const version = programVersion(text, this.link?.version);
    await writeHandle(handle, version);
    this.link = { handle, name: handle.name, version };
  }
}

// File handles can be structured-cloned into IndexedDB in supporting browsers.
export function storedFileLink(action, link = null) {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('File links cannot be stored in this browser.')); return; }
    const request = indexedDB.open('hamster-lab-editor-files', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('links');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('File link storage is blocked.'));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const transaction = db.transaction('links', action === 'read' ? 'readonly' : 'readwrite');
        const store = transaction.objectStore('links');
        const operation = action === 'read' ? store.get('current') :
          link ? store.put(link, 'current') : store.delete('current');
        transaction.oncomplete = () => { db.close(); resolve(action === 'read' ? operation.result || null : true); };
        transaction.onerror = transaction.onabort = () => { db.close(); reject(transaction.error || operation.error); };
      } catch (error) { db.close(); reject(error); }
    };
  });
}
