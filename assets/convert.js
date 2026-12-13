/* Convix conversion graph — formats, edges, auto-detect. */
(function (global) {
  'use strict';
  const M = global.Convix;

  const GROUPS = {
    data: 'Data & code',
    style: 'Text styles',
    gaming: 'Gaming & Roblox',
    units: 'Units & storage'
  };

  const FORMATS = [
    /* Data & code */
    { id: 'auto', label: 'Auto-detect', group: 'data', hint: 'Detects JSON, a timestamp or plain text' },
    { id: 'json', label: 'JSON', group: 'data', mono: true },
    { id: 'yaml', label: 'YAML', group: 'data', mono: true },
    { id: 'csv', label: 'CSV', group: 'data', mono: true },
    { id: 'xml', label: 'XML', group: 'data', mono: true },
    { id: 'base64', label: 'Base64', group: 'data', mono: true },
    { id: 'text', label: 'Plain Text', group: 'data' },
    { id: 'timestamp', label: 'Unix Timestamp', group: 'data', mono: true },
    { id: 'date', label: 'Human Date', group: 'data' },
    { id: 'html', label: 'HTML', group: 'data', mono: true },
    { id: 'markdown', label: 'Markdown', group: 'data', mono: true },

    /* Text styles */
    { id: 'style_normal', label: 'Normal Text', group: 'style' },
    { id: 'style_camel', label: 'camelCase', group: 'style', mono: true },
    { id: 'style_snake', label: 'snake_case', group: 'style', mono: true },
    { id: 'style_kebab', label: 'kebab-case', group: 'style', mono: true },
    { id: 'style_upper', label: 'UPPERCASE', group: 'style', mono: true },
    { id: 'style_lower', label: 'lowercase', group: 'style', mono: true },
    { id: 'style_title', label: 'Title Case', group: 'style' },

    /* Gaming */
    { id: 'robux', label: 'Robux', group: 'gaming', num: true },
    { id: 'usd', label: 'USD ($)', group: 'gaming', num: true },
    { id: 'robux_tax', label: 'Robux (after 30% tax)', group: 'gaming', num: true },
    { id: 'sens_valorant', label: 'Valorant Sensitivity', group: 'gaming', num: true },
    { id: 'sens_cs2', label: 'CS2 Sensitivity', group: 'gaming', num: true },
    { id: 'sens_apex', label: 'Apex Legends Sensitivity', group: 'gaming', num: true },

    /* Units */
    { id: 'cm', label: 'Centimeters (cm)', group: 'units', num: true },
    { id: 'in', label: 'Inches (in)', group: 'units', num: true },
    { id: 'kg', label: 'Kilograms (kg)', group: 'units', num: true },
    { id: 'lb', label: 'Pounds (lbs)', group: 'units', num: true },
    { id: 'c', label: 'Celsius (°C)', group: 'units', num: true },
    { id: 'f', label: 'Fahrenheit (°F)', group: 'units', num: true },
    { id: 'b', label: 'Bytes', group: 'units', num: true },
    { id: 'kb', label: 'KB', group: 'units', num: true },
    { id: 'mb', label: 'MB', group: 'units', num: true },
    { id: 'gb', label: 'GB', group: 'units', num: true },
    { id: 'tb', label: 'TB', group: 'units', num: true }
  ];
  const BY_ID = {};
  FORMATS.forEach(f => { BY_ID[f.id] = f; });

  /* ---------- helpers ---------- */
  function num(v) {
    const cleaned = String(v).trim().replace(/[$\s,_]/g, '').replace(/[^\d.\-eE+]/g, '');
    const n = Number(cleaned);
    if (!isFinite(n)) throw new Error('Enter a number, for example 100');
    return n;
  }
  function out(n) {
    if (!isFinite(n)) return '—';
    const abs = Math.abs(n);
    let d = 2;
    if (abs >= 1000) d = 2;
    else if (abs < 0.0001 && abs > 0) d = 8;
    else if (abs < 1) d = 6;
    else if (abs < 100) d = 4;
    return String(Number(n.toFixed(d)));
  }
  function parseCSV(src) {
    const rows = []; let row = [], cell = '', q = false;
    const s = String(src).replace(/\r\n?/g, '\n');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') q = false;
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.length && !(r.length === 1 && r[0].trim() === ''));
  }
  function toCSV(value) {
    let rows;
    if (Array.isArray(value) && value.length && value.every(v => v && typeof v === 'object' && !Array.isArray(v))) {
      const keys = [];
      value.forEach(o => Object.keys(o).forEach(k => { if (!keys.includes(k)) keys.push(k); }));
      const flat = v => (v && typeof v === 'object') ? JSON.stringify(v) : (v === null || v === undefined ? '' : v);
      rows = [keys].concat(value.map(o => keys.map(k => flat(o[k]))));
    } else if (Array.isArray(value) && value.every(v => !v || typeof v !== 'object')) {
      rows = [['value']].concat(value.map(v => [v === null || v === undefined ? '' : v]));
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      rows = [['key', 'value']].concat(Object.keys(value).map(k => [k, typeof value[k] === 'object' ? JSON.stringify(value[k]) : value[k]]));
    } else {
      rows = [['value'], [value === null || value === undefined ? '' : String(value)]];
    }
    const esc = v => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return rows.map(r => r.map(esc).join(',')).join('\n');
  }
  function xmlToValue(text, tag) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const err = doc.querySelector('parsererror');
    if (err) throw new Error('This does not look like valid XML');
    const root = doc.documentElement;
    if (!root) throw new Error('XML has no root element');
    function walk(el) {
      const kids = Array.from(el.children);
      const obj = {};
      Array.from(el.attributes).forEach(a => { obj['@' + a.name] = a.value; });
      if (!kids.length) {
        const t = (el.textContent || '').trim();
        if (!Object.keys(obj).length) return t;
        if (t) obj['#text'] = t;
        return obj;
      }
      kids.forEach(k => {
        const v = walk(k);
        if (obj[k.tagName] === undefined) obj[k.tagName] = v;
        else if (Array.isArray(obj[k.tagName])) obj[k.tagName].push(v);
        else obj[k.tagName] = [obj[k.tagName], v];
      });
      return obj;
    }
    const val = walk(root);
    const wrapped = {};
    wrapped[root.tagName] = val;
    return wrapped;
  }
  function valueToXML(value) {
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const key = 'root';
    function build(name, v, depth) {
      const pad = '  '.repeat(depth);
      if (v === null || v === undefined) return pad + '<' + name + '/>';
      if (Array.isArray(v)) {
        if (!v.length) return pad + '<' + name + '/>';
        return v.map(item => build(name, item, depth)).join('\n');
      }
      if (typeof v === 'object') {
        const attrs = Object.keys(v).filter(k => k.startsWith('@')).map(k => ' ' + k.slice(1) + '="' + esc(v[k]) + '"').join('');
        const inner = Object.keys(v).filter(k => !k.startsWith('@') && k !== '#text');
        const txt = v['#text'] !== undefined ? esc(v['#text']) : '';
        if (!inner.length) return pad + '<' + name + attrs + '>' + txt + '</' + name + '>';
        return pad + '<' + name + attrs + '>\n' + inner.map(k => build(k, v[k], depth + 1)).join('\n') + '\n' + pad + '</' + name + '>';
      }
      return pad + '<' + name + '>' + esc(v) + '</' + name + '>';
    }
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + build(key, value, 0);
  }
  function jsonParse(text) {
    try { return JSON.parse(text); }
    catch (e) {
      const m = e.message.match(/position (\d+)/);
      let extra = '';
      if (m) {
        const i = +m[1];
        const line = text.slice(0, i).split('\n').length;
        const col = i - text.lastIndexOf('\n', i - 1);
        extra = ' (line ' + line + ', column ' + col + ')';
      }
      throw new Error('Invalid JSON' + extra);
    }
  }
  function sens(which) {
    const map = { sens_valorant: 'valorant', sens_cs2: 'cs2', sens_apex: 'apex' };
    return map[which];
  }

  /* ---------- edges ---------- */
  const EDGES = {};
  function edge(from, to, fn) {
    (EDGES[from] = EDGES[from] || []).push({ to, fn });
  }
  function pair(a, b, forward, backward) {
    edge(a, b, forward); edge(b, a, backward);
  }

  /* data */
  pair('json', 'yaml', s => M.toYAML(jsonParse(s), { indent: 2 }), s => JSON.stringify(M.parseYAML(s), null, 2));
  edge('json', 'csv', s => toCSV(jsonParse(s)));
  edge('csv', 'json', s => {
    const rows = parseCSV(s);
    if (rows.length < 2) return JSON.stringify(rows[0] || [], null, 2);
    const head = rows[0].map(h => h.trim());
    return JSON.stringify(rows.slice(1).map(r => {
      const o = {};
      head.forEach((h, i) => { o[h || ('column' + (i + 1))] = r[i] === undefined ? '' : r[i]; });
      return o;
    }), null, 2);
  });
  edge('json', 'xml', s => valueToXML(jsonParse(s)));
  edge('xml', 'json', s => JSON.stringify(xmlToValue(s), null, 2));
  pair('csv', 'yaml', s => M.toYAML((function () {
    const rows = parseCSV(s); const head = (rows[0] || []).map(h => h.trim());
    return rows.slice(1).map(r => { const o = {}; head.forEach((h, i) => o[h || ('column' + (i + 1))] = r[i] === undefined ? '' : r[i]); return o; });
  })(), { indent: 2 }), s => toCSV(M.parseYAML(s)));
  pair('xml', 'yaml', s => M.toYAML(xmlToValue(s), { indent: 2 }), s => valueToXML(M.parseYAML(s)));

  pair('text', 'base64', s => M.b64encode(s), s => M.b64decode(s));
  edge('json', 'base64', s => M.b64encode(s));
  edge('base64', 'json', s => JSON.stringify(jsonParse(M.b64decode(s)), null, 2));
  edge('yaml', 'base64', s => M.b64encode(s));
  edge('base64', 'yaml', s => M.toYAML(M.parseYAML(M.b64decode(s)), { indent: 2 }));

  pair('markdown', 'html', s => M.mdToHTML(s), s => {
    const doc = new DOMParser().parseFromString(s, 'text/html');
    doc.querySelectorAll('script,style').forEach(n => n.remove());
    return Array.from(doc.body.children).map(el => blockToMd(el, 0)).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  });
  function blockToMd(el, depth) {
    const tag = el.tagName.toLowerCase();
    const txt = el.textContent || '';
    if (/^h[1-6]$/.test(tag)) return '#'.repeat(+tag[1]) + ' ' + txt.trim();
    if (tag === 'p') return el.innerHTML.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim();
    if (tag === 'ul' || tag === 'ol') {
      return Array.from(el.children).map((li, i) => (tag === 'ol' ? (i + 1) + '. ' : '- ') + (li.textContent || '').trim()).join('\n');
    }
    if (tag === 'pre') return '```\n' + txt.replace(/\n$/, '') + '\n```';
    if (tag === 'blockquote') return txt.split('\n').map(l => '> ' + l).join('\n');
    if (tag === 'hr') return '---';
    return txt.trim();
  }
  edge('html', 'text', s => {
    const doc = new DOMParser().parseFromString(s, 'text/html');
    doc.querySelectorAll('script,style').forEach(n => n.remove());
    return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  });
  edge('markdown', 'text', s => s.replace(/```[\s\S]*?```/g, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '').replace(/[*_`~>]/g, '').replace(/\n{3,}/g, '\n\n').trim());
  edge('text', 'markdown', s => s);
  edge('text', 'html', s => s.split(/\n{2,}/).map(p => '<p>' + M.esc(p).replace(/\n/g, '<br>') + '</p>').join('\n'));
  edge('text', 'json', s => JSON.stringify(s, null, 2));
  edge('json', 'text', s => {
    const v = jsonParse(s);
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) return v.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join('\n');
    if (v && typeof v === 'object') return Object.keys(v).map(k => k + ': ' + (typeof v[k] === 'object' ? JSON.stringify(v[k]) : v[k])).join('\n');
    return String(v);
  });

  pair('timestamp', 'date', s => {
    const n = num(s);
    const d = new Date(Math.abs(n) > 1e11 ? n : n * 1000);
    if (isNaN(d)) throw new Error('That timestamp is out of range');
    return d.toISOString().replace('.000', '');
  }, s => {
    const d = new Date(String(s).trim());
    if (isNaN(d)) throw new Error('Could not read that date — try 2026-01-31 or Jan 31, 2026');
    return String(Math.floor(d.getTime() / 1000));
  });

  /* text styles */
  const STYLE_IDS = ['style_normal', 'style_camel', 'style_snake', 'style_kebab', 'style_upper', 'style_lower', 'style_title'];
  const STYLE_FN = {
    style_normal: s => s,
    style_camel: s => M.cases.camel(s),
    style_snake: s => M.cases.snake(s),
    style_kebab: s => M.cases.kebab(s),
    style_upper: s => M.cases.upper(s),
    style_lower: s => M.cases.lower(s),
    style_title: s => M.cases.title(s)
  };
  STYLE_IDS.forEach(a => {
    edge('text', a, s => STYLE_FN[a](s));
    STYLE_IDS.forEach(b => { if (a !== b) edge(a, b, s => STYLE_FN[b](s)); });
  });
  edge('csv', 'text', s => parseCSV(s).map(r => r.join('  ')).join('\n'));

  /* gaming */
  edge('robux', 'usd', s => out(num(s) * 0.0125));
  edge('usd', 'robux', s => out(Math.floor(num(s) / 0.0125)));
  edge('robux', 'robux_tax', s => out(Math.floor(num(s) * 0.7)));
  edge('robux_tax', 'robux', s => out(Math.ceil(num(s) / 0.7)));
  edge('usd', 'robux_tax', s => out(Math.floor(num(s) / 0.0125 * 0.7)));
  edge('robux_tax', 'usd', s => out(num(s) / 0.7 * 0.0125));
  const SENS = ['sens_valorant', 'sens_cs2', 'sens_apex'];
  const DPI = 800;
  SENS.forEach(a => SENS.forEach(b => {
    if (a === b) return;
    edge(a, b, s => {
      const cm = M.cm360(sens(a), DPI, num(s));
      return out(M.sensFromCm360(sens(b), DPI, cm));
    });
  }));

  /* units */
  const LEN = { cm: 0.01, in: 0.0254 };
  const MASS = { kg: 1, lb: 0.45359237 };
  function cross(map) {
    Object.keys(map).forEach(a => Object.keys(map).forEach(b => {
      if (a === b) return;
      edge(a, b, s => out(num(s) * map[a] / map[b]));
    }));
  }
  cross(LEN); cross(MASS);
  pair('c', 'f', s => out(num(s) * 9 / 5 + 32), s => out((num(s) - 32) * 5 / 9));
  const SIZE = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 };
  Object.keys(SIZE).forEach(a => Object.keys(SIZE).forEach(b => {
    if (a === b) return;
    edge(a, b, s => out(num(s) * SIZE[a] / SIZE[b]));
  }));

  /* ---------- reachability ---------- */
  const targetsCache = {};
  function targetsFor(from) {
    if (targetsCache[from]) return targetsCache[from];
    if (from === 'auto') return FORMATS.filter(f => f.id !== 'auto').map(f => f.id);
    const seen = new Set();
    let frontier = [from];
    for (let depth = 0; depth < 4; depth++) {
      const next = [];
      frontier.forEach(node => (EDGES[node] || []).forEach(e => {
        if (!seen.has(e.to)) { seen.add(e.to); next.push(e.to); }
      }));
      frontier = next;
      if (!frontier.length) break;
    }
    seen.delete(from);
    const list = FORMATS.filter(f => seen.has(f.id)).map(f => f.id);
    targetsCache[from] = list;
    return list;
  }

  function findPath(from, to) {
    if (from === to) return [];
    const queue = [[from, []]];
    const seen = new Set([from]);
    while (queue.length) {
      const [node, path] = queue.shift();
      for (const e of (EDGES[node] || [])) {
        if (seen.has(e.to)) continue;
        const np = path.concat(e);
        if (e.to === to) return np;
        seen.add(e.to);
        queue.push([e.to, np]);
      }
    }
    return null;
  }

  function detect(input) {
    const s = String(input).trim();
    if (!s) return null;
    if (/^[\[{]/.test(s)) { try { JSON.parse(s); return 'json'; } catch (e) { /* keep looking */ } }
    if (/^\d{9,13}$/.test(s)) return 'timestamp';
    const b64clean = s.replace(/\s/g, '');
    if (/^[A-Za-z0-9+/=\s]{8,}$/.test(s) && /^[A-Za-z0-9+/=]+$/.test(b64clean) && b64clean.length % 4 === 0) {
      try { const d = M.b64decode(s); if (/[\x20-\x7E\u0590-\u05FF]{3,}/.test(d)) return 'base64'; } catch (e) { /* not base64 */ }
    }
    if (/^#{1,6}\s|^\s*[-*]\s|\[.+\]\(.+\)/m.test(s)) return 'markdown';
    if (/^<\?xml|^<[a-z]+[\s>]/i.test(s)) return 'xml';
    if (/^[a-zA-Z0-9_-]+\s*:\s*\S/m.test(s) && !/[:,]/.test(s.split('\n')[0])) return 'yaml';
    if (s.includes(',') && s.split('\n').length > 1) return 'csv';
    return 'text';
  }

  function identityFmt(id, input) {
    if (id === 'json') { try { return JSON.stringify(JSON.parse(input), null, 2); } catch (e) { return input; } }
    if (id === 'yaml') { try { return M.toYAML(M.parseYAML(input), { indent: 2 }); } catch (e) { return input; } }
    return input;
  }

  function convert(from, to, input) {
    if (!String(input).trim()) return { ok: true, value: '' };
    let src = from;
    if (src === 'auto') src = detect(input) || 'text';
    if (src === to) return { ok: true, value: identityFmt(to, input), via: src, hops: 0 };
    const path = findPath(src, to);
    if (!path) return { ok: false, error: 'These two formats cannot be converted directly.' };
    try {
      let v = input;
      for (const e of path) v = e.fn(v);
      return { ok: true, value: v, via: src, hops: path.length };
    } catch (e) {
      return { ok: false, error: e.message || 'Could not convert this input.' };
    }
  }

  global.ConvixConvert = { FORMATS, BY_ID, GROUPS, targetsFor, convert, detect, findPath, EDGES };
})(window);
