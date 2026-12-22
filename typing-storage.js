// Keep the complete profile in a single write. Two older snapshots cover
// accidental imports or corruption, but clearing site data removes all three.
const typingStorage = (() => {
  const prefix = 'ascii-practice.';
  const current = prefix + 'v1';
  const recent = current + '.recent';
  const older = current + '.older';
  const notice = document.querySelector('#save-notice');
  const status = document.querySelector('#storage-status');
  const picker = document.querySelector('#progress-file');
  const restore = document.querySelector('#restore');
  const saved = 'Saved in this browser. Export a copy before changing devices or clearing site data.';
  let needsSnapshot;

  function warn(message = '') {
    status.textContent = message || saved;
    notice.hidden = !message;
    notice.textContent = message;
  }

  function read(key) {
    try { return localStorage.getItem(key); }
    catch { return null; }
  }

  function parse(json) {
    try { return JSON.parse(json); }
    catch { return null; }
  }

  function backups() {
    return [recent, older].map(key => parse(read(key))).filter(KeyFluency.valid);
  }

  function load(report = warn) {
    const raw = read(current);
    const state = parse(raw);
    needsSnapshot = !read(recent);
    report();
    if (KeyFluency.valid(state)) return state;
    const backup = backups()[0];
    if (backup) {
      report('Recovered typing progress from a browser backup. Check Stats before continuing.');
      return backup;
    }
    if (raw) report('Could not read typing progress. You can import a backup in Stats.');
    return KeyFluency.initial(read(prefix + 'characters'), read(prefix + 'adaptive'), parse(read(prefix + 'stats')));
  }

  function snapshot(state) {
    const last = read(recent);
    const json = JSON.stringify(state);
    if (last === json) return;
    if (KeyFluency.valid(parse(last))) localStorage.setItem(older, last);
    localStorage.setItem(recent, json);
    needsSnapshot = false;
  }

  function save(state, beforeImport) {
    try {
      if (beforeImport) snapshot(beforeImport);
      localStorage.setItem(current, JSON.stringify(state));
      if (!notice.hidden) warn();
    } catch {
      warn('Could not save typing progress. Export a copy in Stats before closing.');
      return false;
    }
    if (!beforeImport && state.turns && (needsSnapshot || state.turns % 100 === 0)) {
      try { snapshot(state); }
      catch { warn('Progress saved, but the backup failed. Export a copy in Stats.'); }
    }
    return true;
  }

  function stats(state) {
    if (notice.hidden) warn();
    const copies = backups();
    restore.hidden = !copies.length;
    const select = restore.querySelector('select');
    select.replaceChildren(...copies.map((copy, i) =>
      new Option(`${i ? 'Older' : 'Latest'} · ${copy.turns.toLocaleString()} ${copy.turns === 1 ? 'character' : 'characters'}`, i)));

    function replace(next) {
      if (!KeyFluency.valid(next)) {
        status.textContent = 'Invalid typing save. Choose a typing progress JSON file.';
        return;
      }
      if (state.turns && !confirm(`Replace your current progress and settings with this save (${next.turns.toLocaleString()} keys)? Your current progress will become a browser backup.`)) return;
      if (save(next, state.turns ? state : null)) location.reload();
    }

    restore.querySelector('button').onclick = () => replace(copies[select.value]);
    document.querySelector('#export-progress').onclick = () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'typing-progress-' + new Date().toISOString().slice(0, 10) + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    document.querySelector('#import-progress').onclick = () => picker.click();
    picker.onchange = async () => {
      const file = picker.files[0];
      if (!file) return;
      picker.value = '';
      try { replace(file.size <= 1000000 ? parse(await file.text()) : null); }
      catch { status.textContent = 'Unable to read this file.'; }
    };
  }

  // A tab left open while practicing elsewhere should resume the latest save.
  function watch(onUpdate) {
    function sync() {
      const next = parse(read(current));
      if (KeyFluency.valid(next)) onUpdate(next);
    }
    window.addEventListener('storage', event => {
      if (event.key === current) sync();
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) sync();
    });
  }

  return { load, save, stats, watch };
})();
