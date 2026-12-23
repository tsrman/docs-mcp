#!/usr/bin/env node
/* MCP-справочник для разработки без интернета (stdio, без зависимостей, Node ≥ 18).
   Наборы — data/*.json.gz (собирает build.mjs), плюс свои каталоги с .md/.rst/.txt из DOCS_DIRS.
   В сеть сервер не обращается. stdout занят протоколом, диагностика — в stderr. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { randomUUID } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), DATA = path.resolve(process.env.DOCS_DATA || path.join(HERE, 'data'));
const VERSION = '1.0.0', PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
class UserError extends Error {}
const uniq = (a) => [...new Set(a)];

/* ------------------------------------------------------------------ наборы */
const loaded = new Map();
/* DOCS_DIRS: «имя=каталог», несколько — через ; или перевод строки. Читаются заново при изменении */
const own = (process.env.DOCS_DIRS || '').split(/[;\n]/).map((s) => s.trim()).filter(Boolean).map((s) => { const i = s.indexOf('='); return i > 0 ? [s.slice(0, i).trim(), path.resolve(s.slice(i + 1).trim())] : [path.basename(s), path.resolve(s)]; });
const ids = () => uniq([...own.map((x) => x[0]), ...(fs.existsSync(DATA) ? fs.readdirSync(DATA).filter((f) => f.endsWith('.json.gz')).map((f) => f.slice(0, -8)).sort() : [])]);
function walk(dir, rel = '', out = [], depth = 0) {
  if (depth > 12 || out.length > 5000) return out;
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    if (/^\.|^(node_modules|dist|build|venv|__pycache__)$/.test(e.name)) continue; const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(dir, r, out, depth + 1); else if (e.isFile() && /\.(md|markdown|rst|txt)$/i.test(e.name)) { const s = fs.statSync(path.join(dir, r)); if (s.size < 3e6) out.push([r, s.mtimeMs]); }
  }
  return out;
}
function loadDir(id, dir) {
  let files; try { files = walk(dir); } catch (e) { throw new UserError(`Каталог набора «${id}» не читается: ${dir} (${e.code})`); }
  const stamp = JSON.stringify(files), old = loaded.get(id); if (old?.stamp === stamp) return old;
  const pages = new Map(), index = [];
  for (const [f] of files) {
    const p = f.replace(/\.\w+$/, ''); let fence = false; const used = new Set(), L = fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => {
      if (/^\s*```/.test(l)) fence = !fence; const m = !fence && /^(#+)\s+(.+?)\s*#*$/.exec(l); if (!m) return l;
      let s = m[2].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''); while (used.has(s)) s += '-'; used.add(s); index.push([m[2].replace(/[`*]/g, ''), `${p}#${s}`, 'раздел']); return `${m[1]} ${m[2]} {#${s}}`;
    }), t = L.join('\n'); pages.set(p, { title: /^#+ (.+?)(?: \{#.*)?$/m.exec(t)?.[1].replace(/[`*]/g, '') || f, text: t }); index.push([f, p, 'файл']);
  }
  const d = { id, stamp, title: `Свои документы: ${dir}`, version: '', license: '', pages, index }; loaded.set(id, d); return d;
}
function load(id) {
  const o = own.find((x) => x[0] === id); if (o) return loadDir(id, o[1]); if (loaded.has(id)) return loaded.get(id);
  if (!ids().includes(id)) throw new UserError(`Набора «${id}» нет. Есть: ${ids().join(', ') || 'ни одного — соберите node build.mjs'}`);
  let d; try { d = JSON.parse(gunzipSync(fs.readFileSync(path.join(DATA, id + '.json.gz')))); } catch (e) { throw new UserError(`Набор «${id}» повреждён: ${e.message}`); }
  d.pages = new Map(d.pages.map(([p, title, text]) => [p, { title, text }])); loaded.set(id, d); return d;
}
const pick = (set) => { const a = set === undefined || set === '' ? ids() : [].concat(set).flatMap((s) => String(s).split(',')).map((s) => s.trim()).filter(Boolean); if (!a.length) throw new UserError('Нет ни одного набора: соберите node build.mjs'); return a.map(load); };

/* ------------------------------------------------------------------ разделы страницы */
const HEAD = /^(#+) (.*?)(?: \{#([^}\n]*)\})?$/;
function heads(text) { const out = []; let fence = false, pos = 0; for (const l of text.split('\n')) { if (/^\s*```/.test(l)) fence = !fence; const m = !fence && HEAD.exec(l); if (m) out.push({ lv: m[1].length, name: m[2], id: m[3] || '', pos }); pos += l.length + 1; } out.end = text.length; return out; }
function section(text, frag) {
  const H = heads(text), f = frag.toLowerCase(), i = H.findIndex((h) => h.id === frag), k = i >= 0 ? i : H.findIndex((h) => h.id.toLowerCase() === f || h.name.replace(/[`*]/g, '').toLowerCase() === f);
  if (k < 0) { const p = text.indexOf(`{#${frag}}`); if (p < 0) return null; const s = Math.max(text.lastIndexOf('\n\n', p), 0), e = text.indexOf('\n\n', p + 1500); return text.slice(s, e < 0 ? undefined : e).trim(); }
  const next = H.slice(k + 1).find((h) => h.lv <= H[k].lv); return text.slice(H[k].pos, next ? next.pos : H.end).trim();
}
const tidy = (t) => t.replace(/ ?\{#[^}\n]*\}/g, '');
const LIMIT = 12000;

/* ------------------------------------------------------------------ поиск */
const norm = (s) => s.toLowerCase().replace(/\(.*?\)|[`*]/g, '').trim(), split = (s) => norm(s).split(/[^\p{L}\p{N}_$@-]+/u).filter(Boolean);
function byName(q, sets, type) {
  const Q = norm(q), W = split(q), seg = /^[\w.:]+$/.test(Q) ? Q.split(/\.|::/).filter(Boolean) : [], hits = []; if (!W.length) return hits;
  const s0 = seg[0], sl = seg[seg.length - 1];
  for (const s of sets) for (const [name, p, t] of s.index) {
    if (type && !String(t).toLowerCase().includes(type.toLowerCase())) continue;
    const n = norm(name); let k = 0; if (n === Q) k = 100; else if (n.endsWith('.' + Q) || n.endsWith('::' + Q) || n.endsWith(' ' + Q) || n.endsWith('/' + Q) || n === ':' + Q || n === '@' + Q || n === `<${Q}>`) k = 85; else if (n.startsWith(Q + '.') || n.startsWith(Q + '::') || n.startsWith(Q + ' ')) k = 60; else if (n.startsWith(Q)) k = 50; else if (Q.length > 2 && n.includes(Q)) k = 40;
    else if (seg.length > 1 && (n.endsWith('.' + sl) || n.endsWith('::' + sl)) && (n.startsWith(s0 + '.') || n.startsWith(s0 + '::'))) k = 80;
    else if (W.length > 1) { const c = W.filter((w) => n.includes(w)).length; if (c === W.length) k = 45; else if (c > 1) k = 12 + 10 * c / W.length; }
    if (k) hits.push({ k: k - Math.min(9, n.length / 20), s, name, p, t });
  }
  return hits.sort((a, b) => b.k - a.k);
}
const rx = (w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
function byText(q, sets) {
  const W = uniq(split(q)).filter((w) => w.length > 1).slice(0, 8), all = [], df = W.map(() => 0); let N = 0; if (!W.length) return [];
  for (const s of sets) for (const [p, g] of s.pages) { N++; const c = W.map((w, i) => { let n = 0; const r = rx(w); while (n < 30 && r.test(g.text)) n++; if (n) df[i]++; return n; }); if (c.some(Boolean)) all.push({ s, p, g, c }); }
  for (const h of all) { const L = 0.4 + h.g.text.length / 9000, T = norm(h.g.title); h.k = h.c.reduce((a, n, i) => a + (n ? Math.log(1 + (N - df[i] + 0.5) / (df[i] + 0.5)) * (n * 2.2 / (n + 1.2 * L)) + (T.includes(W[i]) ? 1.5 : 0) : 0), 0) * (h.c.filter(Boolean).length / W.length) ** 2; }
  return all.sort((a, b) => b.k - a.k).slice(0, 12).map((h) => { /* самый насыщенный словами раздел страницы */
    const H = heads(h.g.text); if (!H.length || H[0].pos) H.unshift({ name: '', id: '', pos: 0 }); let best = null;
    H.forEach((x, i) => { const t = h.g.text.slice(x.pos, H[i + 1]?.pos ?? h.g.text.length), c = W.reduce((a, w) => a + (rx(w).test(t) ? 10 : 0) + Math.min(3, (t.match(rx(w)) || []).length), 0); if (!best || c > best.c) best = { c, x, t }; });
    const t = tidy(best.t).replace(/\s+/g, ' '), m = Math.max(0, Math.min(...W.map((w) => { const i = t.search(rx(w)); return i < 0 ? 1e9 : i; })) - 80); return { ...h, frag: best.x.id, sec: best.x.name, snip: (m ? '…' : '') + t.slice(m >= 1e8 ? 0 : m, (m >= 1e8 ? 0 : m) + 240) + '…' };
  });
}

/* ------------------------------------------------------------------ инструменты */
const str = (description, extra = {}) => ({ type: 'string', description, ...extra }), RO = { readOnlyHint: true, openWorldHint: false };
const SET = { type: 'string', description: 'Набор или несколько через запятую, например "css,dom". Без него — все наборы' };
const TOOLS = [
  { name: 'docs_sets', annotations: { title: 'Список справочников', ...RO }, description: 'Какие справочники есть и каких версий. Вызывайте, если неизвестно, в каком наборе искать.', inputSchema: { type: 'object', properties: {} },
    run() { return pick().map((s) => `- ${s.id}: ${s.title}${s.version ? ' ' + s.version : ''} — страниц ${s.pages.size}${s.builtAt ? `, собран ${s.builtAt}` : ''}${s.license ? `. ${s.license.slice(0, 140)}` : ''}`).join('\n') + '\n\nПоиск — docs_search, чтение — docs_get с адресом вида «набор/страница#раздел».'; } },
  { name: 'docs_search', annotations: { title: 'Поиск', ...RO },
    description: 'Найти в справочниках по имени («Array.prototype.at», «csv.reader», «try_files», «grid-template-areas», «create_sheet») или по словам («read only workbook», «abort fetch timeout»). Справочники на английском: слова пишите по-английски. Возвращает адреса для docs_get.',
    inputSchema: { type: 'object', properties: { query: str('Имя или английские слова'), set: SET, type: str('Только этот раздел указателя, например method, class, Properties'), text: { type: 'boolean', description: 'Искать сразу по тексту страниц, а не по именам' }, limit: { type: 'integer', minimum: 1, maximum: 40, description: 'Сколько имён, 12' } }, required: ['query'] },
    run({ query, set, type, text, limit = 12 }) {
      if (typeof query !== 'string' || !query.trim()) throw new UserError('Пустой запрос'); const S = pick(set), n = Math.min(40, Math.max(1, limit | 0 || 12)), seen = new Set(), names = text ? [] : byName(query, S, type).filter((h) => { const k = h.s.id + h.p; return !seen.has(k) && seen.add(k); }), strong = names.filter((h) => h.k > 70).length;
      const some = strong ? n : Math.min(n, 6); let t = names.length ? 'По именам:\n' + names.slice(0, some).map((h) => `- ${h.s.id}/${h.p} — ${h.name}${h.t && !h.name.includes(h.t) ? ` (${h.t})` : ''}`).join('\n') + (names.length > some ? `\n… всего ${names.length}; уточните set или type` : '') : '';
      if (text || !strong) { const f = byText(query, S).slice(0, 8); if (f.length) t = 'По тексту:\n' + f.map((h) => `- ${h.s.id}/${h.p}${h.frag ? '#' + h.frag : ''} — ${h.g.title}${h.sec && norm(h.sec) !== norm(h.g.title) ? ' › ' + h.sec.replace(/[`*]/g, '').slice(0, 80) : ''}\n  ${h.snip}`).join('\n') + (t ? '\n\n' + t : ''); }
      return t || `По запросу «${query}» ничего нет.${/[а-яё]/i.test(query) ? ' Справочники на английском — попробуйте английские слова.' : ''} Наборы: ${ids().join(', ')}`;
    } },
  { name: 'docs_get', annotations: { title: 'Чтение', ...RO },
    description: 'Прочитать страницу или её раздел по адресу из docs_search: «python/library/csv#csv.reader». Длинная страница без раздела возвращает начало и оглавление; дальше — по разделам или с offset.',
    inputSchema: { type: 'object', properties: { ref: str('набор/страница#раздел'), offset: { type: 'integer', minimum: 0, description: 'С какого знака продолжить' } }, required: ['ref'] },
    run({ ref, offset = 0 }) {
      const m = /^\s*([^/#\s]+)\/([^#]*?)(?:#(.*?))?\s*$/.exec(String(ref || '')); if (!m) throw new UserError('ref — «набор/страница#раздел», адрес берите из docs_search');
      const s = load(m[1]), g = s.pages.get(m[2]) || s.pages.get(m[2].replace(/\/$/, '')) || s.pages.get(m[2] + '/index'); if (!g) { const near = byName(m[2].split('/').pop(), [s]).slice(0, 6).map((h) => `${s.id}/${h.p}`); throw new UserError(`Страницы «${m[2]}» в наборе ${s.id} нет.${near.length ? ' Похожие: ' + uniq(near).join(', ') : ''}`); }
      let t = g.text, note = ''; if (m[3]) { const x = section(g.text, m[3]); if (x) t = x; else note = `Раздела «${m[3]}» нет, показана страница.\n`; }
      const head = `${s.id}/${m[2]}${m[3] && !note ? '#' + m[3] : ''} — ${s.title}${s.version ? ' ' + s.version : ''}\n${note}\n`, o = Math.max(0, offset | 0), part = t.slice(o, o + LIMIT), left = t.length - o - part.length;
      if (!part) throw new UserError(`offset больше длины (${t.length})`); let toc = '';
      if (left > 0 && !o) { const H = heads(t).filter((h) => h.id), min = Math.min(...H.map((h) => h.lv)), top = H.length > 90 ? H.filter((h) => h.lv <= min + 1) : H; if (top.length > 1) toc = `\n\n## Разделы (адрес — ${s.id}/${m[2]}#…)\n` + top.slice(0, 120).map((h) => `${'  '.repeat(Math.min(3, h.lv - min))}- #${h.id}`).join('\n') + (top.length > 120 ? `\n… ещё ${top.length - 120}` : ''); }
      return head + tidy(part) + (left > 0 ? `\n\n… показано ${o}–${o + part.length} из ${t.length} знаков, продолжение: offset ${o + part.length}` : '') + toc;
    } },
];

/* ------------------------------------------------------------------ протокол */
function handle(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Ожидается один объект JSON-RPC' } };
  const { id, method, params = {} } = msg; if (id === undefined || method === undefined) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result }), fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (method === 'initialize') return ok({ protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[1], capabilities: { tools: {} }, serverInfo: { name: 'docs', title: 'Справочники без интернета', version: VERSION },
    instructions: `Справочники для разработки без интернета: ${ids().join(', ')}. Прежде чем использовать метод, параметр, директиву или CSS-свойство, в котором не уверены, найдите его через docs_search и прочитайте docs_get. Искать по-английски или по точному имени.` });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS.map(({ run, ...t }) => t) });
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params.name); if (!tool) return fail(-32602, `Неизвестный инструмент: ${params.name}`);
    try { return ok({ content: [{ type: 'text', text: tool.run(params.arguments || {}) }] }); }
    catch (e) { if (!(e instanceof UserError)) process.stderr.write(`[docs-mcp] ${e.stack}\n`); return ok({ content: [{ type: 'text', text: e instanceof UserError ? e.message : `Внутренняя ошибка: ${e.message}` }], isError: true }); }
  }
  return fail(-32601, `Метод не поддерживается: ${method}`);
}

function runRpc(raw) {
  if (Array.isArray(raw)) {
    if (!raw.length) return { error: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Пустой пакет JSON-RPC' } } };
    const responses = []; let hasInit = false;
    for (const item of raw) {
      const r = handle(item);
      if (r) { responses.push(r); if (item?.method === 'initialize' && r.result?.protocolVersion) hasInit = true; }
    }
    return { responses, isBatch: true, hasInit };
  }
  if (!raw || typeof raw !== 'object') return { error: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Ожидается объект или массив JSON-RPC' } } };
  const r = handle(raw);
  return { responses: r ? [r] : [], isBatch: false, hasInit: !!(raw.method === 'initialize' && r?.result?.protocolVersion) };
}

/* ------------------------------------------------------------------ параметры запуска */
const truthy = (v) => /^(1|true|yes)$/i.test(String(v || '').trim());
function parseArgs(argv) {
  const cfg = { http: truthy(process.env.DOCS_HTTP), port: process.env.DOCS_PORT !== undefined ? Number(process.env.DOCS_PORT) : 8765, host: process.env.DOCS_HOST || '127.0.0.1', preload: truthy(process.env.DOCS_PRELOAD), help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--http') cfg.http = true;
    else if (a === '--preload') cfg.preload = true;
    else if (a === '--help' || a === '-h') cfg.help = true;
    else if (a === '--port' || a === '-p') { cfg.http = true; cfg.port = Number(argv[++i]); }
    else if (a.startsWith('--port=')) { cfg.http = true; cfg.port = Number(a.slice(7)); }
    else if (a === '--host' || a === '-H') cfg.host = argv[++i];
    else if (a.startsWith('--host=')) cfg.host = a.slice(7);
    else { process.stderr.write(`[docs-mcp] Неизвестный аргумент: ${a}\n`); process.exit(1); }
  }
  if (!Number.isInteger(cfg.port) || cfg.port < 0 || cfg.port > 65535) { process.stderr.write('[docs-mcp] Некорректный порт (ожидается целое 0..65535)\n'); process.exit(1); }
  if (!cfg.host) { process.stderr.write('[docs-mcp] Не указан хост\n'); process.exit(1); }
  return cfg;
}

const cfg = parseArgs(process.argv.slice(2));
if (cfg.help) {
  process.stdout.write(`docs-mcp — MCP «Офлайн-документация»

Использование:
  node server.mjs                 режим stdio (по умолчанию)
  node server.mjs --http          режим HTTP (Streamable HTTP /mcp и SSE /sse)

Параметры:
  --http                          запустить HTTP-сервер для нескольких клиентов
  -p, --port <N>                  порт (включает --http), по умолчанию 8765
  -H, --host <addr>               адрес прослушивания, по умолчанию 127.0.0.1
  --preload                       загрузить все наборы при старте
  -h, --help                      эта справка

Переменные окружения:
  DOCS_DATA, DOCS_DIRS, DOCS_HTTP, DOCS_PORT, DOCS_HOST, DOCS_PRELOAD
`);
  process.exit(0);
}
if (cfg.preload) pick();

/* ------------------------------------------------------------------ режим HTTP (Streamable HTTP + SSE) */
const MAX_BODY = 1024 * 1024;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return { ok: true, origin: null };
  try {
    const oHost = new URL(origin).hostname.toLowerCase();
    if (LOOPBACK_HOSTS.has(oHost)) return { ok: true, origin };
    if (req.headers.host) {
      const hHost = new URL(`http://${req.headers.host}`).hostname.toLowerCase();
      if (oHost === hHost) return { ok: true, origin };
    }
  } catch {}
  return { ok: false, origin };
}

function corsHeaders(origin) {
  if (!origin) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id',
  };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0, done = false;
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > MAX_BODY) { done = true; reject(Object.assign(new Error('Body too large'), { status: 413 })); return; }
      chunks.push(c);
    });
    req.on('end', () => { if (!done) resolve(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', (e) => { if (!done) { done = true; reject(e); } });
  });
}

function startHttp() {
  const httpSessions = new Map(); // sid -> { streams: Set<{ res, timer }> }
  const sseSessions = new Map();  // sid -> { res, timer }

  const openSse = (req, res, extraHeaders = {}) => {
    req.setTimeout(0);
    res.setTimeout(0);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...extraHeaders,
    });
    const timer = setInterval(() => { if (!res.writableEnded) res.write(': ping\n\n'); }, 25000);
    timer.unref?.();
    return timer;
  };

  const server = http.createServer(async (req, res) => {
    const oc = checkOrigin(req);
    if (!oc.ok) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Forbidden origin' }));
      return;
    }
    const cors = corsHeaders(oc.origin);
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = url.pathname;
    const accept = String(req.headers.accept || '');
    const method = req.method || 'GET';

    if (method === 'OPTIONS' && (pathname === '/mcp' || pathname === '/' || pathname === '/sse' || pathname === '/messages')) {
      res.writeHead(204, { Allow: 'GET, POST, DELETE, OPTIONS', ...cors });
      res.end();
      return;
    }

    if (method === 'GET' && (pathname === '/health' || (pathname === '/' && !accept.includes('text/event-stream')))) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
      res.end(JSON.stringify({ ok: true, name: 'docs', version: VERSION, sets: ids().length, loaded: loaded.size, sessions: { http: httpSessions.size, sse: sseSessions.size } }));
      return;
    }

    // Streamable HTTP (/mcp, plus POST/DELETE /)
    if (pathname === '/mcp' || (pathname === '/' && (method === 'POST' || method === 'DELETE'))) {
      if (method === 'POST') {
        let body;
        try { body = await readBody(req); }
        catch (e) {
          res.writeHead(e.status || 400, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: e.status === 413 ? 'Тело запроса превышает 1 МБ' : e.message } }));
          return;
        }
        let parsed;
        try { parsed = JSON.parse(body); }
        catch {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Некорректный JSON' } }));
          return;
        }
        const out = runRpc(parsed);
        if (out.error) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
          res.end(JSON.stringify(out.error));
          return;
        }
        const headers = { ...cors };
        const reqSid = req.headers['mcp-session-id'];
        if (out.hasInit) {
          const sid = typeof reqSid === 'string' && reqSid ? reqSid : randomUUID();
          if (!httpSessions.has(sid)) httpSessions.set(sid, { streams: new Set() });
          headers['Mcp-Session-Id'] = sid;
        } else if (typeof reqSid === 'string' && reqSid) {
          headers['Mcp-Session-Id'] = reqSid;
        }
        if (!out.responses.length) {
          res.writeHead(202, headers);
          res.end();
          return;
        }
        const payload = JSON.stringify(out.isBatch ? out.responses : out.responses[0]);
        const wantSseOnly = accept.includes('text/event-stream') && !accept.includes('application/json') && !accept.includes('*/*');
        if (wantSseOnly) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', ...headers });
          res.end(`event: message\ndata: ${payload}\n\n`);
        } else {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
          res.end(payload);
        }
        return;
      }
      if (method === 'GET' && pathname === '/mcp') {
        if (!accept.includes('text/event-stream')) {
          res.writeHead(405, { Allow: 'POST, DELETE, OPTIONS', 'Content-Type': 'application/json; charset=utf-8', ...cors });
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }
        const reqSid = typeof req.headers['mcp-session-id'] === 'string' ? req.headers['mcp-session-id'] : '';
        const timer = openSse(req, res, cors);
        const stream = { res, timer };
        const session = reqSid ? httpSessions.get(reqSid) : null;
        if (session) session.streams.add(stream);
        res.write(': ok\n\n');
        req.on('close', () => {
          clearInterval(timer);
          if (session) session.streams.delete(stream);
        });
        return;
      }
      if (method === 'DELETE') {
        const reqSid = typeof req.headers['mcp-session-id'] === 'string' ? req.headers['mcp-session-id'] : '';
        if (reqSid && httpSessions.has(reqSid)) {
          const s = httpSessions.get(reqSid);
          for (const st of s.streams) { clearInterval(st.timer); if (!st.res.writableEnded) st.res.end(); }
          httpSessions.delete(reqSid);
        }
        res.writeHead(204, cors);
        res.end();
        return;
      }
      res.writeHead(405, { Allow: 'GET, POST, DELETE, OPTIONS', ...cors });
      res.end();
      return;
    }

    // Legacy HTTP+SSE (MCP 2024-11-05)
    if (method === 'GET' && pathname === '/sse') {
      const sid = randomUUID();
      const timer = openSse(req, res, cors);
      sseSessions.set(sid, { res, timer });
      res.write(`event: endpoint\ndata: /messages?sessionId=${sid}\n\n`);
      req.on('close', () => {
        clearInterval(timer);
        sseSessions.delete(sid);
      });
      return;
    }

    if (method === 'POST' && pathname === '/messages') {
      const sid = url.searchParams.get('sessionId') || '';
      const session = sseSessions.get(sid);
      if (!session) {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify({ error: 'Unknown or missing sessionId' }));
        return;
      }
      let body;
      try { body = await readBody(req); }
      catch (e) {
        res.writeHead(e.status || 400, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify({ error: e.status === 413 ? 'Body too large' : e.message }));
        return;
      }
      let parsed;
      try { parsed = JSON.parse(body); }
      catch {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Некорректный JSON' } }));
        return;
      }
      const out = runRpc(parsed);
      if (out.error) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify(out.error));
        return;
      }
      if (!session.res.writableEnded) {
        for (const r of out.responses) session.res.write(`event: message\ndata: ${JSON.stringify(r)}\n\n`);
      }
      res.writeHead(202, { 'Content-Type': 'text/plain; charset=utf-8', ...cors });
      res.end('Accepted');
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
    res.end(JSON.stringify({ error: 'Not Found' }));
  });

  server.requestTimeout = 0;

  const shutdown = () => {
    for (const s of sseSessions.values()) { clearInterval(s.timer); if (!s.res.writableEnded) s.res.end(); }
    sseSessions.clear();
    for (const s of httpSessions.values()) {
      for (const st of s.streams) { clearInterval(st.timer); if (!st.res.writableEnded) st.res.end(); }
    }
    httpSessions.clear();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref?.();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.listen(cfg.port, cfg.host, () => {
    const addr = server.address();
    const host = addr && typeof addr === 'object' ? (addr.address.includes(':') ? `[${addr.address}]` : addr.address) : cfg.host;
    const port = addr && typeof addr === 'object' ? addr.port : cfg.port;
    process.stderr.write(`[docs-mcp] HTTP: http://${host}:${port}/mcp (SSE: /sse, health: /health), наборов: ${ids().length}\n`);
  });
}

if (cfg.http) {
  startHttp();
} else {
  const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  readline.createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', (ln) => {
    if (!ln.trim()) return; let m; try { m = JSON.parse(ln); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Некорректный JSON' } }); }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Ожидается один объект JSON-RPC' } });
    const res = handle(m); if (res) send(res);
  });
  process.stdout.on('error', () => process.exit(0));
}
