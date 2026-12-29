const byId = id => document.getElementById(id);
const sourceKey = 'hamster.lab.program.v1';

function setConnection(online) {
  byId('connectionDot').classList.toggle('online', online);
  byId('connectionText').textContent = online ? 'Backend connected' : 'Backend offline';
}
async function request(path, body) {
  const response = await fetch('/api/' + path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  setConnection(true);
  return data;
}
async function getSource() {
  let saved = null;
  try { saved = localStorage.getItem(sourceKey); } catch {}
  if (saved !== null) return saved;
  return fetch('/example.cs.txt').then(response => {
    if (!response.ok) throw new Error('Could not load the example program.');
    return response.text();
  });
}
request('levels').catch(() => setConnection(false));
