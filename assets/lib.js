/* Convix conversion library — dependency free, browser only. */
(function (global) {
  'use strict';

  /* ---------- Base64 (UTF-8 safe) ---------- */
  function b64encode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }
  function b64decode(str) {
    const clean = String(str).replace(/[\s\r\n]+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = clean.length % 4 ? '='.repeat(4 - (clean.length % 4)) : '';
    const bin = atob(clean + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }

  /* ---------- JSON ---------- */
  function formatJSON(text, indent) {
    const v = JSON.parse(text);
    return JSON.stringify(v, null, indent === '\t' ? '\t' : Number(indent) || 2);
  }
  function minifyJSON(text) { return JSON.stringify(JSON.parse(text)); }

  /* ---------- YAML subset parser ---------- */
  function stripComment(line) {
    let q = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === q && line[i - 1] !== '\\') q = null; }
      else if (c === '"' || c === "'") q = c;
      else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
    }
    return line;
  }
  function scalar(raw) {
    const s = raw.trim();
    if (s === '' || s === '~' || s === 'null' || s === 'Null' || s === 'NULL') return null;
    if (s === 'true' || s === 'True' || s === 'TRUE') return true;
    if (s === 'false' || s === 'False' || s === 'FALSE') return false;
    if (/^-?\d+$/.test(s)) { const n = Number(s); return Number.isSafeInteger(n) ? n : s; }
    if (/^-?(?:\d+\.\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(s)) return Number(s);
    if (/^0x[0-9a-fA-F]+$/.test(s)) return parseInt(s, 16);
    if (/^0o[0-7]+$/.test(s)) return parseInt(s.slice(2), 8);
    if (/^\.(inf|Inf|INF)$/.test(s) || /^[-+]?\.inf$/.test(s)) return s[0] === '-' ? -Infinity : Infinity;
    if (/^\.nan$/i.test(s)) return NaN;
    if (s.startsWith('"') && s.endsWith('"') && s.length > 1) {
      try { return JSON.parse(s); } catch (e) { return s.slice(1, -1); }
    }
    if (s.startsWith("'") && s.endsWith("'") && s.length > 1) return s.slice(1, -1).replace(/''/g, "'");
    if (s.startsWith('[') || s.startsWith('{')) {
      try { return JSON.parse(s.replace(/'/g, '"')); } catch (e) { /* flow map fallback below */ }
      if (s.startsWith('{') && s.endsWith('}')) {
        const out = {};
        splitFlow(s.slice(1, -1)).forEach(pair => {
          const idx = pair.indexOf(':');
          if (idx > -1) out[unquote(pair.slice(0, idx).trim())] = scalar(pair.slice(idx + 1));
        });
        return out;
      }
      if (s.startsWith('[') && s.endsWith(']')) return splitFlow(s.slice(1, -1)).map(scalar);
    }
    return s;
  }
  function unquote(s) {
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1);
    return s;
  }
  function splitFlow(s) {
    const out = []; let depth = 0, q = null, cur = '';
    for (const c of s) {
      if (q) { cur += c; if (c === q) q = null; continue; }
      if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if (c === '[' || c === '{') depth++;
      if (c === ']' || c === '}') depth--;
      if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    if (cur.trim() !== '') out.push(cur);
    return out.map(x => x.trim());
  }

  function parseYAML(src) {
    const rawLines = String(src).replace(/\r\n?/g, '\n').replace(/\t/g, '  ').split('\n');
    const lines = [];
    rawLines.forEach((line, i) => {
      if (/^\s*(---|\.\.\.)\s*$/.test(line)) return;
      if (/^\s*#/.test(line)) return;
      const noComment = stripComment(line);
      if (noComment.trim() === '') return;
      const indent = noComment.match(/^ */)[0].length;
      lines.push({ indent: indent, text: noComment.trim(), n: i + 1 });
    });
    if (!lines.length) return null;

    let idx = 0;
    function readBlock(minIndent) {
      if (idx >= lines.length) return null;
      const first = lines[idx];
      if (first.indent < minIndent) return null;
      return first.text.startsWith('- ') || first.text === '-' ? readSeq(first.indent) : readMap(first.indent);
    }
    function readMultiline(parentIndent) {
      const parts = [];
      while (idx < lines.length && lines[idx].indent > parentIndent) { parts.push(lines[idx].text); idx++; }
      return parts.join(' ');
    }
    function readValue(rest, nodeIndent, allowNested) {
      if (rest === '' || rest === '|' || rest === '>' || rest === '|-' || rest === '>-' || rest === '|+' || rest === '>+') {
        const fold = rest.startsWith('>');
        const joined = allowNested ? null : readMultiline(nodeIndent);
        if (joined !== null) return fold ? joined : joined;
        if (idx < lines.length && lines[idx].indent > nodeIndent) return readBlock(nodeIndent + 1);
        if (fold) return readMultiline(nodeIndent);
        if (rest.startsWith('|')) return readBlockLiteral(nodeIndent, rest);
        return null;
      }
      if (rest === '|' || rest === '>') return readBlockLiteral(nodeIndent, rest);
      return scalar(rest);
    }
    function readBlockLiteral(parentIndent, marker) {
      const parts = [];
      while (idx < lines.length && lines[idx].indent > parentIndent) { parts.push(lines[idx].text); idx++; }
      return parts.join(marker.startsWith('|') ? '\n' : ' ');
    }
    function readSeq(indent) {
      const arr = [];
      while (idx < lines.length && lines[idx].indent === indent && (lines[idx].text.startsWith('- ') || lines[idx].text === '-')) {
        const t = lines[idx].text === '-' ? '' : lines[idx].text.slice(2);
        idx++;
        if (t === '') { arr.push(idx < lines.length && lines[idx].indent > indent ? readBlock(indent + 1) : null); continue; }
        const kv = t.match(/^([^：:]+?):(?:\s+)(.*)$/);
        if (kv) {
          const obj = {};
          const key = unquote(kv[1].trim());
          obj[key] = kv[2].trim() === '' ? (idx < lines.length && lines[idx].indent > indent ? readBlock(indent + 1) : null) : scalar(kv[2]);
          while (idx < lines.length && lines[idx].indent > indent && !lines[idx].text.startsWith('- ')) {
            const sub = readMap(lines[idx].indent);
            Object.assign(obj, sub || {});
          }
          arr.push(obj);
        } else {
          arr.push(readValue(t, indent, true));
        }
      }
      return arr;
    }
    function readMap(indent) {
      const obj = {};
      while (idx < lines.length && lines[idx].indent === indent && !(lines[idx].text.startsWith('- '))) {
        const line = lines[idx];
        const m = line.text.match(/^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^:]+?)\s*:(?:\s+(.*))?$/);
        if (!m) throw new Error('Line ' + line.n + ': expected a YAML key in the form "key: value"');
        const key = unquote(m[1].trim());
        let rest = (m[2] === undefined ? '' : m[2]).trim();
        idx++;
        if (rest === '' || rest === '|' || rest === '>' || /^[|>][-+]?$/.test(rest)) {
          if (idx < lines.length && lines[idx].indent > indent) obj[key] = readBlock(lines[idx].indent);
          else if (rest) obj[key] = readBlockLiteral(indent, rest);
          else obj[key] = null;
        } else if (rest === '|' || rest === '>') {
          obj[key] = readBlockLiteral(indent, rest);
        } else {
          obj[key] = scalar(rest);
          while (idx < lines.length && lines[idx].indent > indent) idx++;
        }
      }
      return obj;
    }
    const result = readBlock(0);
    if (idx < lines.length) throw new Error('Line ' + lines[idx].n + ': inconsistent indentation');
    return result;
  }

  function needsQuote(s) {
    if (s === '') return true;
    if (/^[\s]|[\s]$/.test(s)) return true;
    if (/^(true|false|null|yes|no|on|off|~)$/i.test(s)) return true;
    if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return true;
    if (/^[#&*!|>'"%@`{}\[\],:]/.test(s)) return true;
    if (/: | #|\n/.test(s)) return true;
    if (/^0x|^0o/.test(s)) return true;
    return false;
  }
  function toYAML(value, opts) {
    opts = opts || {};
    const indentSize = opts.indent || 2;
    const pad = n => ' '.repeat(n * indentSize);
    function emitScalar(v) {
      if (v === null || v === undefined) return 'null';
      if (typeof v === 'number') return Number.isFinite(v) ? String(v) : (Number.isNaN(v) ? '.nan' : (v > 0 ? '.inf' : '-.inf'));
      if (typeof v === 'boolean') return v ? 'true' : 'false';
      const s = String(v);
      if (s.includes('\n')) return '|-\n' + s.split('\n').map(l => pad(1) + l).join('\n');
      if (needsQuote(s)) return JSON.stringify(s);
      return s;
    }
    function walk(v, depth, inline) {
      if (Array.isArray(v)) {
        if (!v.length) return '[]';
        return v.map(item => {
          if (item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length) {
            const inner = walk(item, depth + 1, true);
            return pad(depth) + '- ' + inner.trimStart();
          }
          if (Array.isArray(item) && item.length) return pad(depth) + '-\n' + walk(item, depth + 1);
          return pad(depth) + '- ' + emitScalar(item);
        }).join('\n');
      }
      if (v && typeof v === 'object') {
        const keys = Object.keys(v);
        if (!keys.length) return '{}';
        return keys.map(k => {
          const child = v[k];
          const key = needsQuote(k) ? JSON.stringify(k) : k;
          if (child && typeof child === 'object' && Object.keys(child).length) {
            return pad(depth) + key + ':\n' + walk(child, depth + 1);
          }
          if (Array.isArray(child) && !child.length) return pad(depth) + key + ': []';
          if (child && typeof child === 'object' && !Object.keys(child).length) return pad(depth) + key + ': {}';
          return pad(depth) + key + ': ' + emitScalar(child);
        }).join('\n');
      }
      return emitScalar(v);
    }
    return walk(value, 0) + '\n';
  }

  /* ---------- Markdown (safe subset) ---------- */
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function mdInline(text) {
    let s = esc(text);
    const codes = [];
    s = s.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return '\u0000C' + (codes.length - 1) + '\u0000'; });
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (m, alt, src) =>
      /^(https?:|\/|\.\/|data:image\/)/i.test(src) ? '<img src="' + esc(src) + '" alt="' + alt + '" loading="lazy">' : esc(m));
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (m, txt, href) =>
      /^(https?:|mailto:|#|\/)/i.test(href) ? '<a href="' + esc(href) + '" rel="noopener noreferrer nofollow">' + txt + '</a>' : txt);
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
         .replace(/__([^_]+)__/g, '<strong>$1</strong>')
         .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
         .replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>')
         .replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/\u0000C(\d+)\u0000/g, (m, i) => '<code>' + codes[+i] + '</code>');
    return s;
  }
  function mdToHTML(src) {
    const lines = String(src).replace(/\r\n?/g, '\n').split('\n');
    const out = []; let i = 0;
    const isTableSep = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
    while (i < lines.length) {
      let line = lines[i];
      if (/^\s*$/.test(line)) { i++; continue; }
      if (/^```/.test(line)) {
        const lang = line.replace(/^```\s*/, '').trim();
        const buf = []; i++;
        while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        out.push('<pre' + (lang ? ' data-lang="' + esc(lang) + '"' : '') + '><code>' + esc(buf.join('\n')) + '</code></pre>');
        continue;
      }
      if (/^\s{0,3}([-*_])\s*(\1\s*){2,}$/.test(line)) { out.push('<hr>'); i++; continue; }
      let h = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
      if (h) { const lv = h[1].length; out.push('<h' + lv + '>' + mdInline(h[2].replace(/\s+#+\s*$/, '')) + '</h' + lv + '>'); i++; continue; }
      if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const head = line.split('|').map(c => c.trim()).filter((c, k, arr) => !(k === 0 && c === '') && !(k === arr.length - 1 && c === ''));
        i += 2; const rows = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
          rows.push(lines[i].split('|').map(c => c.trim()).filter((c, k, arr) => !(k === 0 && c === '') && !(k === arr.length - 1 && c === '')));
          i++;
        }
        out.push('<table><thead><tr>' + head.map(c => '<th>' + mdInline(c) + '</th>').join('') + '</tr></thead><tbody>' +
          rows.map(r => '<tr>' + head.map((_, k) => '<td>' + mdInline(r[k] || '') + '</td>').join('') + '</tr>').join('') +
          '</tbody></table>');
        continue;
      }
      if (/^\s*>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
        out.push('<blockquote>' + mdToHTML(buf.join('\n')) + '</blockquote>');
        continue;
      }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
        const ordered = /^\s*\d+[.)]\s+/.test(line);
        const items = [];
        while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, ''));
          i++;
        }
        const tag = ordered ? 'ol' : 'ul';
        out.push('<' + tag + '>' + items.map(t => '<li>' + mdInline(t) + '</li>').join('') + '</' + tag + '>');
        continue;
      }
      const buf = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^```/.test(lines[i]) && !/^\s{0,3}#{1,6}\s/.test(lines[i])
        && !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) && !/^\s*>\s?/.test(lines[i])) { buf.push(lines[i]); i++; }
      out.push('<p>' + mdInline(buf.join('\n')) + '</p>');
    }
    return out.join('\n');
  }

  /* ---------- Case conversion ---------- */
  const SMALL = ['a', 'an', 'the', 'and', 'or', 'but', 'nor', 'for', 'so', 'yet', 'at', 'by', 'in', 'of', 'on', 'to', 'up', 'as', 'per', 'via'];
  function words(str) {
    return String(str)
      .replace(/([a-z\d])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/([a-zA-Z])(\d)/g, '$1 $2')
      .replace(/(\d)([a-zA-Z])/g, '$1 $2')
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
  }
  function titleCase(str) {
    const w = String(str).toLowerCase().split(/(\s+)/);
    let first = true;
    return w.map(tok => {
      if (/^\s+$/.test(tok)) return tok;
      if (!tok) return tok;
      const isFirst = first; first = false;
      if (!isFirst && SMALL.includes(tok)) return tok;
      return tok.charAt(0).toUpperCase() + tok.slice(1);
    }).join('');
  }
  const cases = {
    camel: s => words(s).map((w, i) => i ? cap(w) : w.toLowerCase()).join(''),
    pascal: s => words(s).map(cap).join(''),
    snake: s => words(s).map(w => w.toLowerCase()).join('_'),
    kebab: s => words(s).map(w => w.toLowerCase()).join('-'),
    constant: s => words(s).map(w => w.toUpperCase()).join('_'),
    dot: s => words(s).map(w => w.toLowerCase()).join('.'),
    title: s => titleCase(s),
    sentence: s => { const t = String(s).trim().replace(/\s+/g, ' '); return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : ''; },
    upper: s => String(s).toUpperCase(),
    lower: s => String(s).toLowerCase(),
    capitalize: s => String(s).replace(/(^|\s)(\p{L})/gu, (m, sp, ch) => sp + ch.toUpperCase()),
    inverse: s => invertCase(s),
    toggle: s => invertCase(s)
  };
  function cap(w) { return w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w; }
  function invertCase(s) {
    return Array.from(String(s)).map(ch => {
      const up = ch.toUpperCase(), lo = ch.toLowerCase();
      return ch === up && ch !== lo ? lo : (ch === lo && ch !== up ? up : ch);
    }).join('');
  }

  /* ---------- Text stats ---------- */
  function textStats(text) {
    const s = String(text);
    const trimmed = s.trim();
    const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
    const chars = Array.from(s).length;
    const charsNoSpace = Array.from(s.replace(/\s/g, '')).length;
    const sentences = trimmed ? (trimmed.match(/[^.!?…\n]+[.!?…]*/g) || []).filter(x => x.trim()).length : 0;
    const paragraphs = trimmed ? trimmed.split(/\n\s*\n/).filter(x => x.trim()).length : 0;
    const lines = s ? s.split('\n').length : 0;
    const readingMin = words.length / 220;
    const speakingMin = words.length / 130;
    const unique = new Set(words.map(w => w.toLowerCase().replace(/[^\p{L}\p{N}'-]/gu, '')).filter(Boolean));
    return {
      words: words.length, chars, charsNoSpace, sentences, paragraphs, lines,
      unique: unique.size, readingMin, speakingMin,
      hebrew: (s.match(/[\u0590-\u05FF]/g) || []).length,
      latin: (s.match(/[A-Za-z]/g) || []).length
    };
  }
  function fmtDuration(min) {
    if (!min) return '0 sec';
    const totalSec = Math.round(min * 60);
    if (totalSec < 60) return totalSec + ' sec';
    const m = Math.floor(totalSec / 60), sec = totalSec % 60;
    if (m < 60) return m + ' min' + (sec ? ' ' + sec + ' sec' : '');
    return Math.floor(m / 60) + ' hr ' + (m % 60) + ' min';
  }

  /* ---------- Minifiers ---------- */
  function minifyCSS(src) {
    return String(src)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s*([{}:;,>~+])\s*/g, '$1')
      .replace(/;}/g, '}')
      .replace(/\s*!\s*important/g, '!important')
      .trim();
  }
  function minifyHTML(src) {
    const keep = [];
    let s = String(src).replace(/<(pre|textarea|script|style)\b([^>]*)>([\s\S]*?)<\/\1>/gi, (m) => {
      keep.push(m); return '\u0000K' + (keep.length - 1) + '\u0000';
    });
    s = s.replace(/<!--(?!\[if)[\s\S]*?-->/g, '')
      .replace(/>\s+</g, '><')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return s.replace(/\u0000K(\d+)\u0000/g, (m, i) => keep[+i].replace(/\s{2,}/g, ' '));
  }
  function minifyJS(src) {
    const str = [];
    let s = String(src).replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, m => {
      str.push(m); return '\u0000S' + (str.length - 1) + '\u0000';
    });
    s = s.replace(/\/\*[\s\S]*?\*\//g, '');
    s = s.split('\n').map(line => {
      const t = line.trim();
      if (t.startsWith('//')) return '';
      return t;
    }).join('\n');
    s = s.replace(/\n\s*\n/g, '\n')
      .replace(/[ \t]*\n[ \t]*/g, '\n')
      .replace(/\n/g, ' ')
      .replace(/\s{2,}/g, ' ');
    s = s.replace(/\s*([{};,=+\-*/()<>!&|?:[\]])\s*/g, '$1');
    return s.replace(/\u0000S(\d+)\u0000/g, (m, i) => str[+i]).trim();
  }

  /* ---------- Byte size helpers ---------- */
  const SIZE_UNITS = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4, pb: 1024 ** 5 };
  function fmtBytes(bytes, decimals) {
    const d = decimals === undefined ? 2 : decimals;
    if (bytes === 0) return '0 B';
    const neg = bytes < 0; let b = Math.abs(bytes);
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let i = 0;
    while (b >= 1024 && i < units.length - 1) { b /= 1024; i++; }
    const val = b.toFixed(i === 0 ? 0 : d).replace(/\.?0+$/, '') || '0';
    return (neg ? '-' : '') + val + ' ' + units[i];
  }
  function fmtNum(n, max) {
    if (!Number.isFinite(n)) return String(n);
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: max === undefined ? 2 : max }).format(n);
  }

  /* ---------- Sens engine ---------- */
  const GAMES = {
    valorant: { name: 'Valorant', yaw: 0.07, sens: 0.4, unit: 'at 0.4' },
    cs2: { name: 'CS2', yaw: 0.022, sens: 2, unit: 'at 2.0' },
    csgo: { name: 'CS:GO', yaw: 0.022, sens: 2 },
    apex: { name: 'Apex Legends', yaw: 0.022, sens: 1.5 },
    overwatch: { name: 'Overwatch 2', yaw: 0.022, sens: 8 },
    fortnite: { name: 'Fortnite', yaw: 0.022, sens: 5.5 },
    r6: { name: 'Rainbow Six', yaw: 0.0175, sens: 10 },
    cod: { name: 'Call of Duty', yaw: 0.022, sens: 6.5 },
    pubg: { name: 'PUBG', yaw: 0.022, sens: 35 },
    roblox: { name: 'Roblox', yaw: 0.011, sens: 0.5 },
    minecraft: { name: 'Minecraft', yaw: 0.15, sens: 100 }
  };
  function cm360(game, dpi, sens) {
    const g = GAMES[game]; if (!g) return 0;
    const effective = g.yaw * (sens / (g.sens || 1));
    if (!effective) return 0;
    return (360 / effective) / dpi * 2.54;
  }
  function sensFromCm360(game, dpi, targetCm) {
    const g = GAMES[game]; if (!g || !dpi || !targetCm) return 0;
    const counts = (360 / ((targetCm / 2.54) * dpi));
    const effective = 360 / counts;
    return effective / g.yaw * (g.sens || 1);
  }
  function edpi(dpi, sens) { return dpi * sens; }

  /* ---------- JWT ---------- */
  function decodeJWT(token) {
    const parts = String(token).trim().split('.');
    if (parts.length < 2) throw new Error('A JWT must contain at least two dot-separated parts');
    const dec = (p, label) => {
      try { return JSON.parse(b64decode(p)); }
      catch (e) { throw new Error('Could not decode the ' + label + ' — check that this is a valid JWT'); }
    };
    const header = dec(parts[0], 'header');
    const payload = dec(parts[1], 'payload');
    return { header, payload, signature: parts[2] || '', parts: parts.length };
  }
  const CLAIM_LABELS = {
    iss: 'Issuer', sub: 'Subject', aud: 'Audience', exp: 'Expires', nbf: 'Not before', iat: 'Issued at', jti: 'ID'
  };
  function timeClaims(payload) {
    const out = [];
    ['iat', 'nbf', 'exp'].forEach(k => {
      if (payload && typeof payload[k] === 'number') {
        const d = new Date(payload[k] * 1000);
        out.push({ key: k, label: CLAIM_LABELS[k], date: d, iso: d.toISOString(), rel: relTime(payload[k] * 1000) });
      }
    });
    return out;
  }
  function relTime(ms) {
    const diff = ms - Date.now();
    const abs = Math.abs(diff);
    const units = [[86400000 * 365, 'year'], [86400000 * 30, 'month'], [86400000, 'day'], [3600000, 'hour'], [60000, 'minute'], [1000, 'second']];
    for (const [size, name] of units) {
      if (abs >= size) {
        const v = Math.round(abs / size);
        const plural = v === 1 ? name : name + 's';
        return diff > 0 ? 'in ' + v + ' ' + plural : v + ' ' + plural + ' ago';
      }
    }
    return 'just now';
  }

  /* ---------- timestamp ---------- */
  function parseDateInput(value) {
    if (!value) return null;
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  function toTimestamp(date) { return Math.floor(date.getTime() / 1000); }

  global.Convix = {
    b64encode, b64decode, formatJSON, minifyJSON, parseYAML, toYAML,
    mdToHTML, mdInline, esc, cases, words, titleCase, textStats, fmtDuration,
    minifyCSS, minifyHTML, minifyJS, SIZE_UNITS, fmtBytes, fmtNum,
    GAMES, cm360, sensFromCm360, edpi, decodeJWT, timeClaims, relTime, CLAIM_LABELS,
    parseDateInput, toTimestamp
  };
})(window);
