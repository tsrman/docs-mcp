/* node test.mjs — сервер, поиск и чтение. Сеть не нужна. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'docs mcp тест-')); fs.writeFileSync(path.join(tmp, 'Правила.md'), '# Правила отчёта\n\n## Архив по годам\nХранить в archive/ГОД.json\n\n## Прочее\nтекст\n');
const p = spawn(process.execPath, [path.join(HERE, 'server.mjs')], { env: { ...process.env, DOCS_DIRS: `мои=${tmp}` }, stdio: ['pipe', 'pipe', 'inherit'] }), w = new Map(); let b = '', n = 0, count = 0;
p.stdout.setEncoding('utf8').on('data', (d) => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const m = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); w.get(m.id)?.(m); } });
const rpc = (method, params) => new Promise((r) => { w.set(++n, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); });
const call = async (name, a = {}) => { const r = (await rpc('tools/call', { name, arguments: a })).result; return { err: !!r.isError, t: r.content[0].text }; }, ok = (v, m) => { assert.ok(v, m); count++; };
/* запрос → адрес, который должен быть среди первых N, и текст, который должен быть на странице */
const GOLD = [
  ['Array.prototype.at', 3, 'js/', /negative/i], ['csv.reader', 2, 'python/library/csv#csv.reader', /dialect/], ['try_files', 2, 'nginx/', /uri/], ['grid-template-areas', 3, 'css/', /grid-template-areas/], ['worker-src', 4, 'http/', /Firefox/],
  ['create_sheet', 3, 'openpyxl/', /def create_sheet/], ['load_workbook', 3, 'openpyxl/', /read_only/], ['AsyncSession.execute', 3, 'sqlalchemy/', /statement/], ['model_validate', 4, 'pydantic/', /strict/], ['fs.readFile', 4, 'node/', /callback|path/], ['asyncio.gather', 3, 'python/', /concurrently/],
  ['openpyxl.load_workbook', 2, 'openpyxl/', /def load_workbook/], ['UploadFile', 4, 'fastapi/', /file/i], ['add_header', 3, 'nginx/', /always/], ['ResizeObserver', 4, 'dom/', /observe/], ['page.route', 5, 'playwright/', /handler/], ['Pool.fetchrow', 3, 'asyncpg/', /row/], ['jsonb_set', 8, 'postgresql/', /jsonb_set/], ['AsyncClient', 4, 'httpx/', /timeout/], ['jwt.decode', 8, 'pyjwt/', /algorithms/], ['safe_load', 4, 'pyyaml/', /def safe_load/],
  ['abort fetch timeout', 12, 'dom/', /signal/i], ['openpyxl read only workbook large file', 20, 'openpyxl/', /read/i], ['prefers-reduced-motion', 5, 'css/', /reduce/], ['viewBox', 4, 'svg/', /min-x/], ['git rebase --onto', 8, 'git/', /onto/],
  ['setPaintProperty', 2, 'maplibre/', /layerId/], ['addProtocol', 2, 'maplibre/', /protocol/i], ['fill-extrusion-height', 2, 'maplibre-style/layer/fill-extrusion#', /meters/], ['text-font', 2, 'maplibre-style/', /font/i], ['geojson.clusterRadius', 2, 'maplibre-style/sources#', /cluster/i], ['interpolate', 2, 'maplibre-style/expressions#', /stops/],
  ['generateStaticParams', 2, 'nextjs/', /params/], ['useRouter', 3, 'nextjs/', /router/i], ['revalidatePath', 3, 'nextjs/', /cache/i], ['next.config.js output standalone', 12, 'nextjs/', /standalone/],
  ['useEffect', 2, 'react/', /cleanup/i], ['useState', 2, 'react/', /initialState/], ['Suspense', 3, 'react/', /fallback/], ['useActionState', 3, 'react/', /action/i],
  ['Vec::push', 2, 'rust/std/vec/struct.vec#method.push', /Appends an element/i], ['HashMap', 3, 'rust/std/collections/', /hash/i], ['Iterator::flat_map', 3, 'rust/std/iter/trait.iterator#method.flat_map', /flat_map/i], ['Option::unwrap_or', 3, 'rust/std/option/enum.option#method.unwrap_or', /default/i], ['ownership borrowing', 8, 'rust/book/', /borrow/i],
  ['AggregatingMergeTree', 2, 'clickhouse/reference/engines/', /aggregate/i], ['ReplacingMergeTree', 2, 'clickhouse/reference/engines/', /duplicate|dedup|version/i], ['arrayMap', 2, 'clickhouse/reference/functions/', /arrayMap/i], ['system.parts', 2, 'clickhouse/reference/system-tables/', /part/i], ['max_memory_usage', 2, 'clickhouse/reference/settings/', /memory/i],
  ['Session.request', 3, 'requests/', /method|url/i], ['monkeypatch', 4, 'pytest/', /monkeypatch/i], ['select_related', 3, 'django/', /foreign/i], ['Blueprint', 4, 'flask/', /blueprint/i], ['apply_async', 4, 'celery/', /task|args/i], ['numpy.einsum', 2, 'numpy/', /subscripts/i], ['DataFrame.groupby', 3, 'pandas/', /group/i], ['DataFrame.group_by', 3, 'polars/', /group/i], ['Axes.plot', 3, 'matplotlib/', /plot/i], ['RandomForestClassifier', 3, 'scikit-learn/', /forest|n_estimators/i], ['torch.nn.Linear', 3, 'pytorch/', /in_features/i],
  ['ClientSession', 3, 'aiohttp/', /class ClientSession/], ['BeautifulSoup', 3, 'beautifulsoup4/', /class BeautifulSoup/], ['Image.open', 3, 'pillow/', /def open/], ['redis.client.Redis', 3, 'redis/', /class Redis/], ['DefaultImpl.add_column', 3, 'alembic/', /def add_column/], ['AsyncConnection', 3, 'psycopg/', /class AsyncConnection/], ['typer.main.Typer', 3, 'typer/', /class Typer/], ['rich.console.Console', 3, 'rich/', /class Console/], ['BaseSettings', 3, 'pydantic-settings/', /class BaseSettings/], ['tenacity.retry', 3, 'tenacity/', /def retry/], ['create_client', 3, 'clickhouse-connect/', /def create_client/],
];
try {
  ok((await rpc('initialize', { protocolVersion: '2025-06-18' })).result.serverInfo.name === 'docs'); ok((await rpc('tools/list')).result.tools.length === 3);
  let t0 = Date.now(), r = await call('docs_sets'); ok(/python: .* 3\.11/.test(r.t) && /мои: /.test(r.t), r.t); const first = Date.now() - t0; let max = 0; const bad = [];
  for (const [q, top, ref, re] of GOLD) {
    t0 = Date.now(); r = await call('docs_search', { query: q }); max = Math.max(max, Date.now() - t0); const refs = [...r.t.matchAll(/^- (\S+) — /gm)].map((m) => m[1]), i = refs.findIndex((x) => x.startsWith(ref)); if (i < 0 || i >= top) { bad.push(`«${q}»: ${ref} на месте ${i + 1}\n${r.t.slice(0, 900)}`); continue; }
    const g = await call('docs_get', { ref: refs[i] }); if (g.err || !re.test(g.t)) bad.push(`«${q}» → ${refs[i]}: нет ${re}\n${g.t.slice(0, 500)}`); count++;
  }
  ok(!bad.length, bad.join('\n\n'));
  r = await call('docs_get', { ref: 'python/library/stdtypes' }); ok(/продолжение: offset 12000/.test(r.t) && /#str\.split/.test(r.t) && r.t.length < 24000, r.t.length); ok(!(await call('docs_get', { ref: 'python/library/stdtypes', offset: 12000 })).err);
  r = await call('docs_get', { ref: 'python/library/stdtypes#str.split' }); ok(/maxsplit/.test(r.t) && !/splitlines\(keepends/.test(r.t), r.t.slice(0, 1500));
  r = await call('docs_search', { query: 'архив', set: 'мои' }); ok(/мои\/Правила#архив-по-годам/.test(r.t), r.t); r = await call('docs_get', { ref: 'мои/Правила#архив-по-годам' }); ok(/ГОД\.json/.test(r.t) && !/Прочее/.test(r.t), r.t);
  for (const a of [['docs_get', { ref: 'python/нет' }], ['docs_get', { ref: 'x' }], ['docs_get', { ref: 'нет/a' }], ['docs_get', { ref: 'python/../../etc/passwd' }], ['docs_search', { query: '' }], ['docs_search', { query: 'a', set: 'нет' }]]) ok((await call(...a)).err, a[0]);
  r = await call('docs_search', { query: 'zzqqxx' }); ok(/ничего нет/.test(r.t));
  console.log(`stdio OK: ${count} проверок. Первая загрузка всех наборов ${first} мс, самый долгий поиск ${max} мс`);
  if (process.platform === 'linux') console.log('Память stdio-сервера: ' + (/VmRSS:\s*(\d+)/.exec(fs.readFileSync(`/proc/${p.pid}/status`, 'utf8'))[1] / 1024 | 0) + ' МБ');

  // HTTP multi-client mode (Streamable HTTP + Legacy SSE)
  const hs = spawn(process.execPath, [path.join(HERE, 'server.mjs'), '--port', '0'], { env: { ...process.env, DOCS_DIRS: `мои=${tmp}` }, stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    const baseUrl = await new Promise((resolve, reject) => {
      let errBuf = '';
      const to = setTimeout(() => reject(new Error('HTTP-сервер не запустился: ' + errBuf)), 5000);
      hs.stderr.setEncoding('utf8').on('data', (d) => {
        errBuf += d;
        const m = /http:\/\/[^\s/]+:\d+/.exec(errBuf);
        if (m) { clearTimeout(to); resolve(m[0]); }
      });
      hs.on('exit', (c) => { clearTimeout(to); reject(new Error(`HTTP-сервер завершился с кодом ${c}: ${errBuf}`)); });
    });

    // 1. /health
    const hRes = await fetch(`${baseUrl}/health`);
    ok(hRes.status === 200, `health status ${hRes.status}`);
    const health = await hRes.json();
    ok(health.ok === true && health.name === 'docs' && health.sets >= 57, JSON.stringify(health));

    // 2. Origin check (DNS rebinding protection)
    const badOrigin = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    });
    ok(badOrigin.status === 403, `bad origin status ${badOrigin.status}`);

    // 3. Streamable HTTP with 3 concurrent clients
    const postMcp = (body, sid) => fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(sid ? { 'Mcp-Session-Id': sid } : {}) },
      body: JSON.stringify(body),
    });

    const queries = [
      { set: 'rust', query: 'Vec::push', expect: /struct\.vec#method\.push/ },
      { set: 'clickhouse', query: 'AggregatingMergeTree', expect: /aggregatingmergetree/i },
      { set: 'мои', query: 'архив', expect: /мои\/Правила#архив-по-годам/ },
    ];
    const sids = new Set();
    await Promise.all(queries.map(async (q, idx) => {
      const init = await postMcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
      ok(init.status === 200, `client ${idx} init status ${init.status}`);
      const sid = init.headers.get('mcp-session-id');
      ok(!!sid, `client ${idx} missing Mcp-Session-Id`);
      sids.add(sid);
      const initJson = await init.json();
      ok(initJson.result?.serverInfo?.name === 'docs', `client ${idx} init name`);

      const notif = await postMcp({ jsonrpc: '2.0', method: 'notifications/initialized' }, sid);
      ok(notif.status === 202, `client ${idx} notif status ${notif.status}`);

      if (idx === 0) {
        const ac = new AbortController();
        const getSse = await fetch(`${baseUrl}/mcp`, { headers: { Accept: 'text/event-stream', 'Mcp-Session-Id': sid }, signal: ac.signal });
        ok(getSse.status === 200 && /text\/event-stream/.test(getSse.headers.get('content-type') || ''), `GET /mcp SSE status ${getSse.status}`);
        const reader = getSse.body.getReader();
        const firstChunk = new TextDecoder().decode((await reader.read()).value || new Uint8Array());
        ok(firstChunk.includes(': ok'), `GET /mcp first chunk: ${firstChunk}`);
        ac.abort();
      }

      const list = await (await postMcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, sid)).json();
      ok(list.result?.tools?.length === 3, `client ${idx} tools/list`);

      const sr = await (await postMcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'docs_search', arguments: { query: q.query, set: q.set } } }, sid)).json();
      const txt = sr.result?.content?.[0]?.text || '';
      ok(!sr.result?.isError && q.expect.test(txt), `client ${idx} search ${q.query}: ${txt.slice(0, 300)}`);
      const ref = /^- (\S+) — /m.exec(txt)?.[1];
      ok(!!ref, `client ${idx} ref`);
      const gr = await (await postMcp({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'docs_get', arguments: { ref } } }, sid)).json();
      ok(!gr.result?.isError && (gr.result?.content?.[0]?.text || '').length > 20, `client ${idx} get ${ref}`);

      const del = await fetch(`${baseUrl}/mcp`, { method: 'DELETE', headers: { 'Mcp-Session-Id': sid } });
      ok(del.status === 204, `client ${idx} DELETE status ${del.status}`);
    }));
    ok(sids.size === 3, `expected 3 distinct session ids, got ${sids.size}`);

    // 4. Legacy HTTP+SSE with 2 concurrent clients
    async function openLegacySse(clientTag, query, set, expectRe) {
      const ac = new AbortController();
      const sseRes = await fetch(`${baseUrl}/sse`, { headers: { Accept: 'text/event-stream' }, signal: ac.signal });
      ok(sseRes.status === 200, `sse ${clientTag} status ${sseRes.status}`);
      const reader = sseRes.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      const messages = new Map();
      let endpoint = '';
      const pump = (async () => {
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let idx;
            while ((idx = buf.indexOf('\n\n')) >= 0) {
              const block = buf.slice(0, idx); buf = buf.slice(idx + 2);
              const ev = /^event:\s*(.+)$/m.exec(block)?.[1]?.trim();
              const data = /^data:\s*(.+)$/m.exec(block)?.[1]?.trim();
              if (ev === 'endpoint' && data) endpoint = data;
              else if (ev === 'message' && data) { const msg = JSON.parse(data); messages.set(msg.id, msg); }
            }
          }
        } catch (e) { if (e.name !== 'AbortError') throw e; }
      })();
      const waitFor = async (fn, label) => {
        const deadline = Date.now() + 5000;
        while (!fn()) { if (Date.now() > deadline) throw new Error(`Timeout waiting for ${label} (${clientTag})`); await new Promise((r) => setTimeout(r, 10)); }
      };
      try {
        await waitFor(() => endpoint, 'endpoint');
        const r1 = await fetch(`${baseUrl}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: `${clientTag}-1`, method: 'initialize', params: { protocolVersion: '2024-11-05' } }) });
        ok(r1.status === 202, `sse ${clientTag} init POST ${r1.status}`);
        await waitFor(() => messages.has(`${clientTag}-1`), 'init msg');
        ok(messages.get(`${clientTag}-1`).result?.serverInfo?.name === 'docs', `sse ${clientTag} init`);

        const r2 = await fetch(`${baseUrl}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: `${clientTag}-2`, method: 'tools/call', params: { name: 'docs_search', arguments: { query, set } } }) });
        ok(r2.status === 202, `sse ${clientTag} search POST ${r2.status}`);
        await waitFor(() => messages.has(`${clientTag}-2`), 'search msg');
        const txt = messages.get(`${clientTag}-2`).result?.content?.[0]?.text || '';
        ok(expectRe.test(txt), `sse ${clientTag} no cross-talk: ${txt.slice(0, 200)}`);
        ok(!messages.has(clientTag === 'A' ? 'B-2' : 'A-2'), `sse ${clientTag} received other client msg`);
      } finally { ac.abort(); await pump.catch(() => {}); }
      return endpoint;
    }

    const [epA, epB] = await Promise.all([
      openLegacySse('A', 'Vec::push', 'rust', /struct\.vec#method\.push/),
      openLegacySse('B', 'arrayMap', 'clickhouse', /arrayMap/i),
    ]);
    ok(epA !== epB, 'SSE endpoints must be distinct');

    if (process.platform === 'linux') console.log('Память HTTP-сервера: ' + (/VmRSS:\s*(\d+)/.exec(fs.readFileSync(`/proc/${hs.pid}/status`, 'utf8'))[1] / 1024 | 0) + ' МБ');
    const exitCode = await new Promise((resolve) => { hs.once('exit', (c) => resolve(c)); hs.kill('SIGTERM'); });
    ok(exitCode === 0, `HTTP shutdown exit code ${exitCode}`);
  } finally { if (hs.exitCode === null) hs.kill('SIGKILL'); }
  console.log(`Готово: ${count} проверок (stdio + HTTP + SSE).`);
} finally { p.stdin.end(); fs.rmSync(tmp, { recursive: true, force: true }); }
