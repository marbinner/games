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
      // Full model imports may exceed the browser's keepalive payload limit.
      keepalive: !body.import,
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
      item.settings = { enabled: state.enabled, adaptive: state.adaptive, targetMs: state.targetMs };
    }
    write(prefix + item.id, item);
    pending.push(item);
    status.textContent = 'Saving…';
    flush();
  }

  function browserSave(saved) {
    importButton.hidden = false;
    status.textContent = 'Saved in this browser. Export progress to move it to another device.';
    return saved;
  }

  async function load() {
    const legacy = read(legacyKey);
    if (!['127.0.0.1', 'localhost'].includes(location.hostname)) return browserSave(legacy);
    const response = await fetch(endpoint, { cache: 'no-store' });
    if (response.status === 404 || !response.headers.get('content-type')?.includes('application/json')) return browserSave(legacy);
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
    const { enabled, adaptive, stats, reviews, solved, targetMs, fluency } = state;
    const snapshot = { version: 2, enabled, adaptive, stats, reviews, solved, targetMs, fluency };
    const blob = new Blob([JSON.stringify(snapshot)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'math-progress-' + new Date().toISOString().slice(0, 10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  function validSnapshot(data) {
    const count = n => Number.isSafeInteger(n) && n >= 0;
    const known = id => typeof id === 'string' && Object.hasOwn(drills, id);
    if (data?.fluency !== undefined && !Fluency.valid(data.fluency)) return false;
    if (data?.targetMs !== undefined && (!count(data.targetMs) || data.targetMs < 500 || data.targetMs > 60000)) return false;
    if (!Array.isArray(data?.enabled) || !data.enabled.length || !data.enabled.every(known) ||
        typeof data.adaptive !== 'boolean' || !count(data.solved) || !data.stats ||
        typeof data.stats !== 'object' || Array.isArray(data.stats) ||
        !Array.isArray(data.reviews) || data.reviews.length > 50) return false;
    let solved = 0;
    for (const [id, row] of Object.entries(data.stats)) {
      if (!known(id) || !count(row?.attempts) || !count(row.solved) || !count(row.misses) ||
          row.solved > row.attempts || row.misses > row.attempts ||
          !Number.isFinite(row.time) || row.time < 0) return false;
      solved += row.solved;
    }
    return solved === data.solved && data.reviews.every(task => {
      if (!known(task?.id) || !count(task.due)) return false;
      const size = task.id.startsWith('dot') ? 2 : 1;
      return [task.left, task.right].every((side, i) =>
        Array.isArray(side) && side.length === size &&
        side.every(n => count(n) && n > 0 && String(n).length === drills[task.id].digits[i]));
    });
  }

  importButton.onclick = () => picker.click();
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file) return;
    try {
      if (file.size > 262144) throw new Error('Choose a progress JSON exported by this trainer.');
      const snapshot = JSON.parse(await file.text());
      if (!validSnapshot(snapshot)) throw new Error('Choose a valid math progress export.');
      if (disk) {
        await post({ import: snapshot });
      } else {
        if (read(legacyKey) && !confirm('Replace this browser’s math progress with the selected save?')) {
          picker.value = '';
          return;
        }
        localStorage.setItem(legacyKey, JSON.stringify(snapshot));
      }
      location.reload();
    } catch (error) {
      status.textContent = error instanceof SyntaxError ? 'Choose a valid JSON export.' : error.message;
      picker.value = '';
    }
  };
  window.addEventListener('online', flush);
  return { load, save, warn };
})();
