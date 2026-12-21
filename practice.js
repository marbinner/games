// Both trainers use the same keyboard, touch and settings controls.
function setupPractice({ prepare, renderStats, onText, onKey }) {
  const input = document.querySelector('#typing');
  const options = document.querySelector('#options');
  const dialog = document.querySelector('dialog');
  const settingsTab = dialog.querySelector('[aria-controls="groups"]');
  const statsTab = dialog.querySelector('#statsTab');
  let menuTimer;

  function showControls() {
    if (dialog.open) return;
    options.classList.remove('playing');
    options.classList.add('visible');
    clearTimeout(menuTimer);
    menuTimer = setTimeout(() => options.classList.remove('visible'), 2400);
  }

  function showStats(visible) {
    statsTab.setAttribute('aria-pressed', visible);
    settingsTab.setAttribute('aria-pressed', !visible);
    dialog.querySelector('#stats').hidden = !visible;
    dialog.querySelector('#groups').hidden = visible;
    dialog.querySelector('footer').hidden = visible;
    if (visible) renderStats();
  }

  function openOptions() {
    showStats(false);
    prepare();
    dialog.showModal();
  }

  statsTab.onclick = () => showStats(true);
  settingsTab.onclick = () => showStats(false);
  options.onclick = openOptions;
  dialog.querySelector('#close').onclick = () => dialog.close();
  dialog.onclose = () => input.focus();
  document.addEventListener('pointermove', showControls);
  input.addEventListener('pointerdown', showControls);

  // Restore the caret after the modal closes. Text input supports AltGr, dead
  // keys and on-screen keyboards without assuming a particular key layout.
  input.addEventListener('focus', () => input.setSelectionRange(0, 0));
  input.addEventListener('input', event => {
    if (event.isComposing) return;
    const text = input.value;
    input.value = '';
    if (event.inputType === 'insertFromPaste' || dialog.open) return;
    options.classList.add('playing');
    options.classList.remove('visible');
    for (const char of text) onText(char);
  });
  document.addEventListener('keydown', event => {
    if (dialog.open || event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!event.repeat) openOptions();
    } else if (event.target === document.body && event.key.length === 1) {
      input.focus();
    } else if (event.target === input) {
      if (event.repeat) event.preventDefault();
      else onKey?.(event);
    }
  });
  input.focus();
}
