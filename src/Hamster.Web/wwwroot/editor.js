import { ProgramFiles, encodeProgram, programVersion, storedFileLink } from './program-files.mjs';

const source = byId('source');
const files = new ProgramFiles();
const fileButtons = ['openFile', 'saveFile', 'saveFileAs', 'refreshFile', 'restore'];
const pickerTypes = [{ description: 'C# source files', accept: { 'text/plain': ['.cs'] } }];
let example = '';
let busy = false;

function updateFileStatus() {
  const link = files.link;
  byId('editorTabName').textContent = link?.name || 'Program.cs';
  const modified = link && source.value !== link.version.text ? ' · Modified' : '';
  byId('fileLinkStatus').textContent = link
    ? link.name + (link.handle ? ' · Linked' : ' · Imported copy') + modified
    : 'Untitled.cs · Browser draft';
  const refresh = byId('refreshFile');
  refresh.disabled = busy || !link?.handle;
  refresh.title = link?.handle ? 'Reload the linked file from disk' : 'Open or save a linked file to enable refresh';
}
function setBusy(value) {
  busy = value;
  for (const id of fileButtons) byId(id).disabled = value;
  updateFileStatus();
}
function message(text, error = false) {
  byId('fileMessage').textContent = text;
  byId('fileMessage').classList.toggle('file-error', error);
}
async function fileAction(action) {
  if (busy) return;
  setBusy(true);
  try { await action(); }
  catch (error) {
    if (error.name === 'AbortError') message('File operation cancelled.');
    else message(error.message || 'File operation failed.', true);
  } finally { setBusy(false); }
}
async function rememberLink() {
  try { await storedFileLink('write', files.link); return true; }
  catch {
    try { await storedFileLink('write'); } catch {}
    return false;
  }
}
function replaceAllowed(text) {
  const baseline = files.link?.version.text ?? example;
  return source.value === text || source.value === baseline ||
    window.confirm('Replace the current editor changes? The browser draft will be replaced.');
}
async function useFile(link) {
  if (!replaceAllowed(link.version.text)) return false;
  files.link = link;
  source.value = link.version.text;
  save();
  return true;
}
function downloadFile() {
  const name = files.link?.name || 'Program.cs';
  const version = programVersion(source.value, files.link?.version);
  const url = URL.createObjectURL(new Blob([encodeProgram(version)], { type: 'application/octet-stream' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  message('Downloaded ' + name + '. This browser cannot link the download for refresh.');
}
async function saveAs() {
  if (!window.isSecureContext || typeof window.showSaveFilePicker !== 'function') { downloadFile(); return; }
  let handle;
  try {
    handle = await window.showSaveFilePicker({ suggestedName: files.link?.name || 'Program.cs', types: pickerTypes, excludeAcceptAllOption: true });
  } catch (error) {
    if (error.name === 'SecurityError') { downloadFile(); return; }
    throw error;
  }
  if (files.link?.handle && await handle.isSameEntry(files.link.handle)) {
    await saveLinked();
    return;
  }
  await files.saveAs(handle, source.value);
  const remembered = await rememberLink();
  message('Saved ' + handle.name + (remembered ? '.' : '. The file link lasts only on this page.'));
}
async function saveLinked() {
  const saved = await files.saveCurrent(source.value, name => window.confirm(
    name + ' changed on disk. Overwrite it with the editor contents? Cancel to keep the disk file and use Refresh from disk.'));
  if (!saved) { message('Save cancelled. Refresh from disk to load the external changes.'); return; }
  const remembered = await rememberLink();
  message('Saved ' + files.link.name + (remembered ? '.' : '. The file link lasts only on this page.'));
}
byId('openFile').onclick = () => fileAction(async () => {
  if (!window.isSecureContext || typeof window.showOpenFilePicker !== 'function') { byId('fileInput').click(); return; }
  let handles;
  try { handles = await window.showOpenFilePicker({ multiple: false, types: pickerTypes, excludeAcceptAllOption: true }); }
  catch (error) {
    if (error.name === 'SecurityError') { byId('fileInput').click(); return; }
    throw error;
  }
  const link = await files.open(handles[0]);
  if (!await useFile(link)) return;
  const remembered = await rememberLink();
  message('Opened ' + link.name + (remembered ? '.' : '. The file link lasts only on this page.'));
});
byId('fileInput').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (file) fileAction(async () => {
    const link = await files.import(file);
    if (!await useFile(link)) return;
    await rememberLink();
    message('Imported ' + link.name + '. This browser cannot refresh or save back to the original file.');
  });
};
byId('saveFile').onclick = () => fileAction(() => files.link?.handle ? saveLinked() : saveAs());
byId('saveFileAs').onclick = () => fileAction(saveAs);
byId('refreshFile').onclick = () => fileAction(async () => {
  const version = await files.readCurrent();
  if (!replaceAllowed(version.text)) return;
  files.link = { ...files.link, version };
  source.value = version.text;
  save();
  const remembered = await rememberLink();
  message('Reloaded ' + files.link.name + (remembered ? ' from disk.' : ' from disk. The file link lasts only on this page.'));
});
function escapeCode(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function highlightSource() {
  const text = source.value;
  const pattern = /(\/\/[^\n]*|"(?:\\.|[^"\\])*"|\b(?:using|class|static|void|for|int|if|else|while|return|new|bool|true|false|namespace|public|private|var|break|continue)\b|\b(?:IHamster|HamsterWorld|Program)\b)/g;
  let html = '', last = 0;
  for (const match of text.matchAll(pattern)) {
    html += escapeCode(text.slice(last, match.index));
    const token = match[0];
    const cls = token.startsWith('//') ? 'comment' : token.startsWith('"') ? 'str' :
      /^(IHamster|HamsterWorld|Program)$/.test(token) ? 'type' : 'kw';
    html += '<span class="' + cls + '">' + escapeCode(token) + '</span>';
    last = match.index + token.length;
  }
  byId('highlight').innerHTML = html + escapeCode(text.slice(last)) + '\n';
  byId('lineNumbers').textContent = Array.from({ length: text.split('\n').length }, (_, i) => i + 1).join('\n');
}
function save() {
  highlightSource();
  try { localStorage.setItem(sourceKey, source.value); byId('saveStatus').textContent = 'Draft saved in browser'; }
  catch { byId('saveStatus').textContent = 'Browser storage unavailable'; }
  updateFileStatus();
}
source.addEventListener('input', save);
source.addEventListener('scroll', () => {
  byId('highlight').scrollTop = source.scrollTop;
  byId('highlight').scrollLeft = source.scrollLeft;
  byId('lineNumbers').scrollTop = source.scrollTop;
});
source.addEventListener('keydown', event => {
  if (event.key === 'Tab') {
    event.preventDefault();
    source.setRangeText('    ', source.selectionStart, source.selectionEnd, 'end');
    save();
  }
});
byId('restore').onclick = () => {
  if (!replaceAllowed(example)) return;
  source.value = example; save();
  message(files.link?.handle ? 'Example loaded into the editor. Save to update the linked file.' : 'Example loaded into the editor.');
};
async function initializeEditor() {
  source.readOnly = true;
  setBusy(true);
  try {
    const [sample, saved, link] = await Promise.all([
      fetch('/example.cs.txt').then(r => { if (!r.ok) throw new Error(); return r.text(); }), getSource(),
      storedFileLink('read').catch(() => null)
    ]);
    example = sample.replace(/\r\n?/g, '\n');
    files.link = link;
    let draft;
    try { draft = localStorage.getItem(sourceKey); } catch {}
    source.value = draft ?? link?.version.text ?? saved;
    highlightSource();
    byId('saveStatus').textContent = 'Draft saved in browser';
    if (!window.isSecureContext || typeof window.showOpenFilePicker !== 'function' || typeof window.showSaveFilePicker !== 'function')
      message('File linking requires a supported browser on localhost or HTTPS. Import and download remain available.');
  } catch { byId('saveStatus').textContent = 'Could not load program'; }
  finally { source.readOnly = false; setBusy(false); }
}
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    if (!busy) fileAction(() => files.link?.handle ? saveLinked() : saveAs());
  }
});
initializeEditor();
