/* Convix app — one converter box, minimal UI. */
(function () {
  'use strict';
  const M = window.Convix;
  const C = window.ConvixConvert;
  const KEY = 'convix.simple.v1';
  const LEVELS = [0, 50, 130, 260, 450, 700, 1050, 1500, 2100, 2900];
  const BADGES = [
    { id: 'first', icon: '🎯', name: 'First conversion', need: s => s.total >= 1 },
    { id: 'five', icon: '⚡', name: 'Five formats', need: s => Object.keys(s.used).length >= 5 },
    { id: 'streak', icon: '🔥', name: '3-day streak', need: s => s.streak >= 3 },
    { id: 'ten', icon: '🏆', name: '25 conversions', need: s => s.total >= 25 }
  ];

  const $ = id => document.getElementById(id);
  const state = load();

  function blank() { return { xp: 0, total: 0, used: {}, streak: 0, lastDay: '', theme: '', from: 'auto', to: 'json', badges: {} }; }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      const s = Object.assign(blank(), JSON.parse(raw));
      s.used = s.used || {}; s.badges = s.badges || {};
      return s;
    } catch (e) { return blank(); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage blocked */ } }
  function today() { return new Date().toISOString().slice(0, 10); }
  function levelOf(xp) { let l = 1; for (let i = 0; i < LEVELS.length; i++) if (xp >= LEVELS[i]) l = i + 1; return l; }
  function levelNext(l) { return LEVELS[l] !== undefined ? LEVELS[l] : LEVELS[LEVELS.length - 1] + 900; }
  function levelFloor(l) { return LEVELS[l - 1] || 0; }

  /* ---------- toast ---------- */
  const toastStack = $('toastStack');
  function toast(title, body) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<b>' + M.esc(title) + '</b><span>' + M.esc(body || '') + '</span>';
    toastStack.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2200);
  }

  /* ---------- theme ---------- */
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    state.theme = t; save();
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = t === 'dark' ? '#05070a' : '#f5f7f8';
  }
  applyTheme(state.theme || 'dark');
  $('themeBtn').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  /* ---------- streak + xp ---------- */
  function touchDay() {
    const t = today();
    if (state.lastDay === t) return false;
    const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    state.streak = state.lastDay === y ? (state.streak || 0) + 1 : 1;
    state.lastDay = t; save(); return true;
  }

  let pending = 0, timer = null, lastGrant = 0;
  function grantXp(pairKey) {
    const now = Date.now();
    if (now - lastGrant < 650) return;
    lastGrant = now;
    pending += 4;
    state.total += 1;
    state.used[pairKey] = (state.used[pairKey] || 0) + 1;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flushXp, 400);
  }
  function flushXp() {
    timer = null;
    const before = levelOf(state.xp);
    state.xp += pending; pending = 0;
    const after = levelOf(state.xp);
    const fresh = BADGES.filter(b => !state.badges[b.id] && b.need(state));
    fresh.forEach(b => { state.badges[b.id] = true; });
    save(); renderStats();
    if (after > before) toast('Level up', 'You reached level ' + after);
    fresh.forEach((b, i) => setTimeout(() => toast('Badge unlocked', b.name), 350 + i * 500));
  }
  function renderStats() {
    const lvl = levelOf(state.xp);
    const next = levelNext(lvl);
    const pct = Math.max(0, Math.min(100, Math.round((state.xp - levelFloor(lvl)) / (next - levelFloor(lvl)) * 100)));
    $('xpPill').textContent = M.fmtNum(state.xp, 0) + ' XP';
    $('streakPill').textContent = String(state.streak || 0);
    $('statsLevel').textContent = String(lvl);
    $('statsTotal').textContent = M.fmtNum(state.total, 0);
    $('statsStreak').textContent = (state.streak || 0) + (state.streak === 1 ? ' day' : ' days');
    $('statsMeter').style.width = pct + '%';
    $('statsNote').textContent = Math.max(0, next - state.xp) + ' XP to level ' + (lvl + 1);
    $('statsBadges').innerHTML = BADGES.map(b =>
      '<li class="' + (state.badges[b.id] ? 'on' : '') + '"><i>' + b.icon + '</i>' + M.esc(b.name) + '</li>').join('');
    document.querySelectorAll('.stats-badges li').forEach(li => { li.title = ''; });
  }
  const statsPill = $('statsPill'), statsPanel = $('statsPanel');
  statsPill.addEventListener('click', () => {
    const open = statsPanel.hidden;
    statsPanel.hidden = !open;
    statsPill.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', e => {
    if (statsPanel.hidden) return;
    if (!statsPanel.contains(e.target) && !statsPill.contains(e.target)) {
      statsPanel.hidden = true; statsPill.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !statsPanel.hidden) { statsPanel.hidden = true; statsPill.setAttribute('aria-expanded', 'false'); }
  });

  /* ---------- dropdowns ---------- */
  const fromSel = $('fromSel'), toSel = $('toSel');

  function groupOptions(list, sel) {
    return Object.keys(C.GROUPS).map(g => {
      const items = list.filter(f => f.group === g);
      if (!items.length) return '';
      return '<optgroup label="' + C.GROUPS[g] + '">' + items.map(f =>
        '<option value="' + f.id + '"' + (f.id === sel ? ' selected' : '') + '>' + M.esc(f.label) + '</option>').join('') + '</optgroup>';
    }).join('');
  }
  function fillFrom() {
    fromSel.innerHTML = groupOptions(C.FORMATS, state.from);
    if (fromSel.value !== state.from) fromSel.value = state.from;
  }
  function fillTo() {
    const ids = C.targetsFor(state.from);
    const list = ids.map(id => C.BY_ID[id]).filter(Boolean);
    if (!list.length) { toSel.innerHTML = '<option>No formats available</option>'; toSel.disabled = true; return; }
    toSel.disabled = false;
    if (!list.find(f => f.id === state.to)) state.to = list[0].id;
    toSel.innerHTML = groupOptions(list, state.to);
    toSel.value = state.to;
  }

  function hints() {
    const from = C.BY_ID[state.from], to = C.BY_ID[state.to];
    if (state.from === 'auto') $('fromHint').textContent = 'Detects JSON, a timestamp or plain text';
    else if (from && from.num) $('fromHint').textContent = 'Enter a number';
    else $('fromHint').textContent = 'Paste or type your content';
    $('toHint').textContent = to ? 'Output as ' + to.label.replace(/\s*\(.*\)$/, '') : '';
  }

  function syncUrl() {
    const want = '#' + state.from + '-to-' + state.to;
    if (location.hash !== want) {
      try { history.replaceState(null, '', want); } catch (e) { /* file:// */ }
    }
  }
  function readUrl() {
    const m = (location.hash || '').match(/^#([a-z0-9_]+)-to-([a-z0-9_]+)$/i);
    if (!m) return false;
    if (!C.BY_ID[m[1]] || !C.BY_ID[m[2]]) return false;
    if (C.targetsFor(m[1]).indexOf(m[2]) === -1) return false;
    state.from = m[1]; state.to = m[2];
    return true;
  }

  /* ---------- conversion ---------- */
  const input = $('input'), output = $('output'), errorLine = $('errorLine');
  const detectChip = $('detectChip'), outType = $('outType'), inCount = $('inCount');
  let lastValue = '', lastPair = '';

  function setError(msg) {
    if (msg) {
      output.classList.add('is-error');
      output.textContent = msg;
      errorLine.hidden = false;
      errorLine.textContent = msg;
    } else {
      output.classList.remove('is-error');
      errorLine.hidden = true;
      errorLine.textContent = '';
    }
  }

  function render() {
    const text = input.value;
    inCount.textContent = Array.from(text).length.toLocaleString('en-US') + (Array.from(text).length === 1 ? ' character' : ' characters');
    detectChip.hidden = true;

    const toFmt = C.BY_ID[state.to];
    outType.textContent = toFmt ? toFmt.label : '';

    if (!text.trim()) {
      output.textContent = '';
      output.classList.remove('is-error');
      errorLine.hidden = true;
      lastValue = '';
      return;
    }

    const res = C.convert(state.from, state.to, text);
    if (!res.ok) { setError(res.error); lastValue = ''; return; }
    setError(null);
    output.textContent = res.value;
    if (res.value !== lastValue) {
      output.classList.remove('is-flash');
      void output.offsetWidth;
      output.classList.add('is-flash');
    }
    lastValue = res.value;

    if (state.from === 'auto') {
      const guess = C.detect(text);
      if (guess && C.BY_ID[guess]) {
        detectChip.hidden = false;
        detectChip.textContent = 'Detected: ' + C.BY_ID[guess].label.replace(/\s*\(.*\)$/, '');
      }
    }

    const pair = state.from + '→' + state.to;
    if (pair !== lastPair) { lastPair = pair; }
    grantXp(pair);
  }

  function refresh() {
    fillTo();
    hints();
    syncUrl();
    render();
  }

  fromSel.addEventListener('change', () => {
    state.from = fromSel.value;
    save();
    refresh();
  });
  toSel.addEventListener('change', () => {
    state.to = toSel.value;
    save();
    render();
  });

  $('swapBtn').addEventListener('click', () => {
    const from = state.from, to = state.to;
    if (from === 'auto') { toast('Pick a format first', 'Auto-detect cannot be an output'); return; }
    if (C.targetsFor(to).indexOf(from) === -1) {
      toast('Cannot swap', 'These formats have no reverse route');
      return;
    }
    state.from = to; state.to = from;
    save();
    fromSel.value = state.from;
    if (output.textContent && !output.classList.contains('is-error')) input.value = output.textContent;
    refresh();
    toast('Swapped', C.BY_ID[state.from].label + ' → ' + C.BY_ID[state.to].label);
  });

  input.addEventListener('input', render);

  /* paste */
  $('pasteBtn').addEventListener('click', async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (!t) { toast('Clipboard is empty', 'Copy something first'); return; }
      input.value = t; render(); toast('Pasted', 'Content added to the input');
    } catch (e) {
      input.focus();
      toast('Paste manually', 'Your browser blocked clipboard access — press Ctrl+V');
    }
  });

  /* clear */
  $('clearBtn').addEventListener('click', () => {
    input.value = ''; render(); input.focus();
  });

  /* upload */
  const fileInput = $('fileInput');
  $('uploadBtn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) { toast('File too large', 'Please use a file under 4 MB'); fileInput.value = ''; return; }
    const reader = new FileReader();
    reader.onload = () => {
      input.value = String(reader.result || '');
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      const map = { json: 'json', csv: 'csv', txt: 'text', md: 'markdown', yaml: 'yaml', yml: 'yaml', xml: 'xml', html: 'html' };
      const guess = map[ext];
      if (guess && guess !== state.to) {
        state.from = guess; fromSel.value = guess; refresh();
      } else render();
      toast('File loaded', file.name);
    };
    reader.onerror = () => toast('Could not read file', 'Try another file');
    reader.readAsText(file);
    fileInput.value = '';
  });

  /* drag and drop onto input */
  ['dragover', 'drop'].forEach(evt => input.addEventListener(evt, e => {
    e.preventDefault();
    if (evt !== 'drop') return;
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { input.value = String(reader.result || ''); render(); toast('File dropped', file.name); };
    reader.readAsText(file);
  }));

  /* copy */
  const copyBtn = $('copyBtn');
  copyBtn.addEventListener('click', () => {
    const text = output.classList.contains('is-error') ? '' : output.textContent;
    if (!text) { toast('Nothing to copy', 'Convert something first'); return; }
    const done = () => {
      copyBtn.classList.add('copied');
      copyBtn.querySelector('span').textContent = 'Copied! ✓';
      setTimeout(() => {
        copyBtn.classList.remove('copied');
        copyBtn.querySelector('span').textContent = 'Copy result';
      }, 1600);
      toast('Copied', 'Result is on your clipboard');
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else fallbackCopy(text, done);
  });
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed', 'Select the result and copy manually'); }
    ta.remove();
  }

  /* download */
  $('downloadBtn').addEventListener('click', () => {
    const text = output.classList.contains('is-error') ? '' : output.textContent;
    if (!text) { toast('Nothing to download', 'Convert something first'); return; }
    const ext = {
      json: 'json', yaml: 'yaml', csv: 'csv', xml: 'xml', html: 'html', markdown: 'md', text: 'txt',
      base64: 'txt', timestamp: 'txt', date: 'txt'
    }[state.to] || 'txt';
    const mime = { json: 'application/json', yaml: 'text/yaml', csv: 'text/csv', xml: 'application/xml', html: 'text/html', markdown: 'text/markdown' }[state.to] || 'text/plain';
    const blob = new Blob([text], { type: mime + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'convix-' + state.from + '-to-' + state.to + '.' + ext;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Downloaded', a.download);
  });

  /* presets */
  document.querySelectorAll('.preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const from = btn.dataset.from, to = btn.dataset.to;
      if (!C.BY_ID[from] || !C.BY_ID[to]) return;
      state.from = from; state.to = to;
      save();
      fromSel.value = from;
      refresh();
      document.getElementById('converter').scrollIntoView({ behavior: 'smooth', block: 'center' });
      input.focus();
    });
  });

  /* keyboard: cmd/ctrl+enter copies */
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); copyBtn.click(); }
  });

  /* ---------- init ---------- */
  if (!readUrl()) {
    if (!C.BY_ID[state.from]) state.from = 'auto';
    if (!C.BY_ID[state.to]) state.to = 'json';
  }
  fillFrom();
  touchDay();
  renderStats();
  refresh();
  $('year').textContent = new Date().getFullYear();
  if (state.streak > 1) toast(state.streak + '-day streak 🔥', 'Welcome back');
})();
