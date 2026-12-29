const source = byId('source');
let example = '';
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
  try { localStorage.setItem(sourceKey, source.value); byId('saveStatus').textContent = 'Saved locally'; }
  catch { byId('saveStatus').textContent = 'Browser storage unavailable'; }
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
byId('restore').onclick = () => { source.value = example; save(); };
async function initializeEditor() {
  source.readOnly = true;
  try {
    const [sample, saved] = await Promise.all([
      fetch('/example.cs.txt').then(r => { if (!r.ok) throw new Error(); return r.text(); }), getSource()
    ]);
    example = sample;
    source.value = saved;
    highlightSource();
  } catch { byId('saveStatus').textContent = 'Could not load program'; }
  finally { source.readOnly = false; }
}
initializeEditor();
