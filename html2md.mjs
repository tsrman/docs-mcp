/* HTML страниц DevDocs → Markdown. Якоря разделов сохраняются в виде {#id}: по ним docs_get вырезает нужную часть. */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', ndash: '–', mdash: '—', hellip: '…', rarr: '→', larr: '←', times: '×', middot: '·', laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', para: '¶', sect: '§', deg: '°', le: '≤', ge: '≥', ne: '≠', minus: '−', infin: '∞', zwj: '', zwnj: '', shy: '' };
const dec = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
const attr = (a, n) => { const m = new RegExp(`(?:^|\\s)${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(a); return m ? dec(m[1] ?? m[2] ?? m[3]) : ''; };
const VOID = /^(br|hr|img|input|meta|link|wbr|col|source|area|base|embed|track)$/;
export function toMarkdown(html) {
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</g;
  let out = '', buf = [], pre = 0, lang = '', skip = null, level = 1, dl = 0, code = 0, pend = '', secId = ''; const lists = [], base = [], tbl = [];
  const put = (s) => { if (buf.length) buf[buf.length - 1] += s; else out += s; };
  const block = () => put(tbl.length ? ' ' : '\n\n');
  const ind = () => '  '.repeat(Math.max(0, lists.length - 1));
  for (const m of html.matchAll(re)) {
    const [tok, close, raw, a = ''] = m;
    if (!raw) { if (skip || tok.startsWith('<!--')) continue; const t = dec(tok); put(pre ? t : t.replace(/\s+/g, ' ')); continue; }
    const t = raw.toLowerCase();
    if (skip) { if (t === skip.t) { skip.n += close ? -1 : 1; if (!skip.n) skip = null; } continue; }
    if (!close && (/^(script|style|svg|mdn-survey|iframe|button|nav|noscript)$/.test(t) || /_attribution|baseline-indicator|headerlink|section-anchor|toc\b/.test(attr(a, 'class')) || (t === 'a' && /\b(src|srclink)\b/.test(attr(a, 'class'))))) { if (!/\/\s*$/.test(a) && !VOID.test(t)) skip = { t, n: 1 }; continue; }
    const id = close ? '' : attr(a, 'id');
    if (/^h[1-6]$/.test(t)) { if (!close) { level = +t[1]; base.length = 0; buf.push(''); pend = id || secId; secId = ''; } else if (buf.length) { const h = buf.pop().replace(/\s+/g, ' ').trim(); if (h) put(`\n\n${'#'.repeat(level)} ${h}${pend ? ` {#${pend}}` : ''}\n\n`); pend = ''; } continue; }
    switch (t) {
      case 'pre': if (!close) { if (!pre++) { lang = attr(a, 'data-language') || /(?:language|brush:?)[- ]?(\w+)/.exec(attr(a, 'class'))?.[1] || ''; buf.push(''); } } else if (pre && !--pre) { const c = buf.pop().replace(/^\n+|\s+$/g, ''); put(tbl.length ? '`' + c.replace(/\n/g, ' ') + '`' : `\n\n\`\`\`${lang}\n${c}\n\`\`\`\n\n`); } break;
      case 'code': case 'kbd': case 'samp': case 'tt': if (!pre) { if (!close) { if (!code++) put('`'); } else if (code && !--code) put('`'); } break;
      case 'strong': case 'b': if (!pre && !code) put('**'); break;
      case 'em': case 'i': case 'var': if (!pre && !code) put('*'); break;
      case 'br': put(pre ? '\n' : tbl.length ? ' ' : '\n'); break;
      case 'img': { const s = attr(a, 'alt'); if (s) put(`[рисунок: ${s}]`); break; }
      case 'ul': case 'ol': if (!close) lists.push({ o: t === 'ol', n: 0 }); else lists.pop(); if (!lists.length) block(); break;
      case 'li': if (!close) { const l = lists[lists.length - 1]; put(tbl.length ? ' • ' : `\n${ind()}${l?.o ? ++l.n + '.' : '-'} `); } break;
      case 'dl': if (!close) { dl++; base.push(level + dl); } else { dl--; base.pop(); } block(); break;
      case 'dt': if (!close) { buf.push(''); pend = id; } else if (buf.length) { const d = buf.pop().replace(/\s+/g, ' ').trim(), h = base[base.length - 1] || level + 1; if (d) put(pend && !tbl.length ? `\n\n${'#'.repeat(h)} ${d} {#${pend}}\n\n` : `\n\n**${d.replace(/\*\*/g, '')}**\n`); pend = ''; } break;
      case 'dd': block(); break;
      case 'table': if (!close) { tbl.push({ rows: [] }); } else if (tbl.length) { const q = tbl.pop(), rows = q.rows.filter((r) => r.length), w = Math.max(0, ...rows.map((r) => r.length)); if (rows.length) put(tbl.length ? rows.map((r) => r.join(' ')).join('; ') : '\n\n' + rows.map((r, i) => `| ${[...r, ...Array(w - r.length).fill('')].join(' | ')} |${i ? '' : `\n|${'---|'.repeat(w)}`}`).join('\n') + '\n\n'); } break;
      case 'tr': if (!close && tbl.length) tbl[tbl.length - 1].rows.push([]); break;
      case 'td': case 'th': if (!tbl.length) break; if (!close) { buf.push(''); tbl[tbl.length - 1].id = id; } else if (buf.length) { const c = buf.pop().replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'), q = tbl[tbl.length - 1]; (q.rows[q.rows.length - 1] || (q.rows.push([]), q.rows[0])).push(c + (q.id ? ` {#${q.id}}` : '')); } break;
      case 'section': if (!close) { if (id && !pre && !tbl.length && !buf.length) { if (/^(method|tymethod|associatedtype|associatedconstant|variant|structfield)\./.test(id)) { put(`\n\n#### ${id.replace(/^[^.]+\./, '')} {#${id}}\n\n`); secId = ''; } else secId = id; } } else secId = ''; if (!pre) block(); break;
      case 'p': case 'div': case 'blockquote': case 'figure': case 'details': case 'summary': case 'article': case 'aside': if (!pre && !(lists.length && t === 'p' && !close)) block(); break;
      default: if (!close && t === 'a' && id && !pre && !buf.length && !code && !/^(id|index-|footnote)/.test(id)) { /* якорь без заголовка */ put(`{#${id}}`); }
    }
  }
  while (buf.length) { const b = buf.pop(); put(b); }
  return out.replace(/\*\*\s*\*\*|``(?!`)(?<!```)/g, '').replace(/^ ?> ?$/gm, '').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+(?=\n)/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
