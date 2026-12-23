/* Собрать справочники в data/. Нужны интернет и python3 — запускать на машине с сетью:
     node build.mjs            все наборы из sets.json
     node build.mjs css httpx  только названные
   Источники: documents.devdocs.io (MDN, Python, Node…) и pypi.org (wheel и sdist указанных версий). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { toMarkdown } from './html2md.mjs';
import { styleSpec } from './build_style.mjs';
import { buildGitDocs } from './build_mdx.mjs';
import { createHash } from 'node:crypto';
const HERE = path.dirname(fileURLToPath(import.meta.url)), DATA = path.join(HERE, 'data'), S = JSON.parse(fs.readFileSync(path.join(HERE, 'sets.json'), 'utf8')), only = process.argv.slice(2), want = (x) => !only.length || only.includes(x.id);
fs.mkdirSync(DATA, { recursive: true });
const json = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); };
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&copy;/g, '©').replace(/&ndash;/g, '–').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
function write(id, d) { const t = path.join(DATA, id + '.json.gz'); fs.writeFileSync(t + '.tmp', gzipSync(JSON.stringify({ id, builtAt: new Date().toISOString().slice(0, 10), ...d }), { level: 9 })); fs.renameSync(t + '.tmp', t); console.log(`${id} ${d.version || ''}: страниц ${d.pages.length}, имён ${d.index.length}, ${Math.round(fs.statSync(t).size / 1024)} КБ`); }
const dd = S.devdocs.filter(want);
if (dd.length) {
  const list = await json('https://devdocs.io/docs.json');
  for (const s of dd) {
    const info = list.find((x) => x.slug === s.slug); if (!info) { console.error(`${s.id}: набора ${s.slug} в DevDocs больше нет`); process.exitCode = 1; continue; }
    const [ix, db] = await Promise.all(['index', 'db'].map((f) => json(`https://documents.devdocs.io/${s.slug}/${f}.json`)));
    const names = new Map(ix.entries.filter((e) => !e.path.includes('#')).map((e) => [e.path, e.name]));
    const pages = Object.entries(db).map(([p, h]) => { const md = toMarkdown(h); return [p, names.get(p) || /^#+ (.+?)(?: \{#.*)?$/m.exec(md)?.[1] || p, md]; }).filter((p) => p[2].length > 20);
    write(s.id, { title: s.title, version: info.release || new Date(info.mtime * 1000).toISOString().slice(0, 10), license: strip(info.attribution || (s.id === 'http' ? '© MDN contributors. CC BY-SA 2.5 or later' : '')), pages, index: ix.entries.map((e) => [e.name, e.path, e.type]) });
  }
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-mcp-'));
/* пакеты npm: архив с проверкой целостности, распаковка системным tar */
try { for (const s of (S.npm || []).filter(want)) {
  const m = await json(`https://registry.npmjs.org/${s.package.replace('/', '%2F')}/${s.version}`), r = await fetch(m.dist.tarball); if (!r.ok) throw new Error(`${m.dist.tarball}: HTTP ${r.status}`); const buf = Buffer.from(await r.arrayBuffer());
  const [alg, sum] = m.dist.integrity.split('-'); if (createHash(alg).update(buf).digest('base64') !== sum) throw new Error(`${s.package}: контрольная сумма не совпала`);
  const d = fs.mkdtempSync(path.join(tmp, 'npm-')); fs.writeFileSync(path.join(d, 'p.tgz'), buf); execFileSync('tar', ['-xzf', 'p.tgz', 'package/' + s.file], { cwd: d });
  const spec = JSON.parse(fs.readFileSync(path.join(d, 'package', s.file), 'utf8'));
  if (s.kind === 'maplibre-style-spec') write(s.id, { ...styleSpec(spec, s.version), license: `${m.license}. © MapLibre contributors` });
} } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
try { for (const s of S.pypi.filter(want)) { const f = path.join(tmp, s.id + '.json'); execFileSync(process.env.PYTHON || 'python3', ['-I', path.join(HERE, 'build_py.py'), s.id, s.version, f], { stdio: 'inherit' }); write(s.id, JSON.parse(fs.readFileSync(f, 'utf8'))); }
  for (const s of (S.git || []).filter(want)) write(s.id, buildGitDocs(s, tmp)); }
finally { fs.rmSync(tmp, { recursive: true, force: true }); }
