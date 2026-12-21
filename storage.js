// Directly opened files retain the original browser save. On the local server
// the log is authoritative, and browser storage holds unacknowledged writes.
const progress = (() => {
  const legacyKey = 'math-practice.v1';
  const prefix = 'math-practice.pending.';
  const status = document.querySelector('#storage-status');
  const notice = document.querySelector('#save-notice');
  const importButton = document.querySelector('#import-progress');
  const picker = document.querySelector('#progress-file');
  const endpoint = '/api/progress';
  let disk = false;
  let pending = [];
  let sending = false;
  let retry;
  let memoryOnly = false;
  let backupStatus;

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); }
    catch { return null; }
  }

  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { memoryOnly = true; }
  }

  function warn(message = '') {
    notice.textContent = message;
    notice.hidden = !message;
  }

  function showSaved() {
    const [copies, folders] = (backupStatus || '0/0').split('/').map(Number);
    const warning = copies < folders ? 'Progress saved, but a backup failed. Check the server.' : '';
    warn(warning);
    status.textContent = warning || (copies
      ? `Saved locally. Backups verified in ${copies} ${copies === 1 ? 'folder' : 'folders'}.`
      : 'Saved to the local data folder.');
  }

  async function post(body) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 409) throw new Error('This folder already has progress. Import into an empty data folder.');
    if (response.status === 400) throw new Error('Invalid progress data.');
    if (response.status !== 204) throw new Error('Could not save to disk.');
    backupStatus = response.headers.get('X-Backup-Status');
  }

  async function flush() {
    if (sending || !pending.length) return;
    sending = true;
    clearTimeout(retry);
    try {
      while (pending.length) {
        const batch = pending.slice(0, 40);
        const events = batch.filter(item => item.event).map(item => item.event);
        const settings = batch.filter(item => item.settings).at(-1)?.settings;
        await post({ events, settings });
        for (const item of batch) {
          try { localStorage.removeItem(prefix + item.id); } catch { /* Retrying an ID is safe. */ }
        }
        pending.splice(0, batch.length);
      }
      showSaved();
    } catch (error) {
      status.textContent = error.message;
      warn(memoryOnly ? 'Unsaved changes. Keep this tab open and restart the server.'
        : 'Disk save pending. Retrying automatically…');
      retry = setTimeout(flush, 4000);
    } finally {
      sending = false;
    }
  }

  function save(state, event) {
    if (!disk) {
      write(legacyKey, state);
      if (memoryOnly) warn('Browser storage unavailable. Export your stats before closing.');
      return;
    }
    const item = { id: event?.id ?? crypto.randomUUID(), created: Date.now() };
    if (event) {
      item.event = event;
      importButton.hidden = true;
    } else {
      item.settings = { enabled: state.enabled, adaptive: state.adaptive };
    }
    write(prefix + item.id, item);
    pending.push(item);
    status.textContent = 'Saving…';
    flush();
  }

  async function load() {
    const legacy = read(legacyKey);
    if (!['127.0.0.1', 'localhost'].includes(location.hostname)) return legacy;
    const response = await fetch(endpoint, { cache: 'no-store' });
    if (response.status === 404 || !response.headers.get('content-type')?.includes('application/json')) return legacy;
    if (!response.ok) throw new Error('Cannot load saved progress.');
    disk = true;
    backupStatus = response.headers.get('X-Backup-Status');
    let saved = await response.json();
    try {
      pending = Object.keys(localStorage).filter(key => key.startsWith(prefix))
        .map(read).filter(Boolean).sort((a, b) => a.created - b.created);
    } catch { memoryOnly = true; }
    if (!saved.events && legacy && !pending.length) {
      await post({ import: legacy });
      saved = await (await fetch(endpoint)).json();
    }
    if (pending.length) {
      await flush();
      if (pending.length) throw new Error('Waiting to save earlier answers.');
      saved = await (await fetch(endpoint)).json();
    }
    showSaved();
    importButton.hidden = saved.events > 0;
    return saved;
  }

  document.querySelector('#export-progress').onclick = () => {
    const { enabled, adaptive, stats, reviews, solved } = state;
    const snapshot = { version: 1, enabled, adaptive, stats, reviews, solved };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'math-progress-' + new Date().toISOString().slice(0, 10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  importButton.onclick = () => picker.click();
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file) return;
    try {
      const snapshot = JSON.parse(await file.text());
      await post({ import: snapshot });
      location.reload();
    } catch (error) {
      status.textContent = error instanceof SyntaxError ? 'Choose a valid JSON export.' : error.message;
      picker.value = '';
    }
  };
  window.addEventListener('online', flush);
  return { load, save, warn };
})();
