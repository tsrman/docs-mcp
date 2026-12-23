/* Сборка справочников из git-репозиториев с MDX/Markdown (например, ClickHouse).
   Используется shallow sparse checkout, чтобы не скачивать весь репозиторий. */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const GENERIC_HEADINGS = new Set([
  'syntax', 'arguments', 'parameters', 'returned value', 'returned values',
  'example', 'examples', 'see also', 'related', 'related content', 'aliases',
  'overview', 'description', 'usage', 'notes', 'note', 'settings',
  'implementation details', 'introduction', 'prerequisites', 'summary',
]);

const SKIP_FILE = /^(AGENTS\.md|navigation\.json)$/i;
const CALLOUT_RX = /<(Note|Tip|Info|Warning|Check|Caution)(?:\s+[^>]*)?>/g;
const CALLOUT_CLOSE_RX = /<\/(?:Note|Tip|Info|Warning|Check|Caution)>/g;
const TITLED_TAG_RX = /<(Tab|Accordion|Step|Card)\b[^>]*?\btitle\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/g;
const WRAPPER_TAG_RX = /<\/?(?:Tab|Tabs|Accordion|AccordionGroup|Step|Steps|Card|CardGroup|Frame|CodeGroup|Columns|Column|Tooltip|Badge|Expandable|ResponseField|ParamField|RequestExample|ResponseExample|Snippet|Update|Icon)\b[^>]*\/?>/g;
const SELF_CLOSING_JSX_RX = /<[A-Z]\w*(?:\s+[^>]*)?\/>/g;
const CLOSE_JSX_RX = /<\/[A-Z]\w*>/g;

function unquote(v) {
  const s = v.trim();
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    return s.slice(1, -1).replace(/''/g, "'").replace(/\\"/g, '"');
  }
  return s;
}

function parseFrontmatter(raw) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  if (!m) return { meta: {}, body: raw };
  const meta = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const key = kv[1];
    let val = kv[2].trim();
    if (val === '>' || val === '|' || val === '>-' || val === '|-') {
      const parts = [];
      while (i + 1 < lines.length && /^[ \t]+/.test(lines[i + 1])) {
        parts.push(lines[++i].trim());
      }
      meta[key] = parts.join(' ').trim();
    } else if ((val.startsWith("'") && !val.endsWith("'")) || (val.startsWith('"') && !val.endsWith('"'))) {
      const q = val[0];
      const parts = [val];
      while (i + 1 < lines.length && /^[ \t]+/.test(lines[i + 1])) {
        const next = lines[++i].trim();
        parts.push(next);
        if (next.endsWith(q)) break;
      }
      meta[key] = unquote(parts.join(' '));
    } else {
      meta[key] = unquote(val);
    }
  }
  return { meta, body: raw.slice(m[0].length) };
}

function slugify(text) {
  return text.toLowerCase().replace(/[`*]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
}

function cleanMdxChunk(chunk) {
  let s = chunk.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  s = s.replace(/^(?:import\s+(?:[\s\S]*?\s+from\s+)?['"][^'"]+['"];?[ \t]*|export\s+(?:const|let|var|default|function|class|type|interface|\{)[^\n]*)$/gm, '');
  s = s.replace(CALLOUT_RX, (_, tag) => `\n\n**${tag}:**\n\n`);
  s = s.replace(CALLOUT_CLOSE_RX, '\n\n');
  s = s.replace(TITLED_TAG_RX, (_, _tag, d, q) => `\n\n**${(d ?? q).trim()}**\n\n`);
  s = s.replace(WRAPPER_TAG_RX, '\n\n');
  s = s.replace(SELF_CLOSING_JSX_RX, '');
  s = s.replace(CLOSE_JSX_RX, '');
  return s;
}

function cleanAndIndexBody(rawBody, pagePath, title, type, includeH3, index) {
  const lines = rawBody.replace(/^\uFEFF/, '').split(/\r?\n/);
  const parts = [];
  let chunk = [];
  let fence = null;

  const flushChunk = () => {
    if (!chunk.length) return;
    parts.push({ isCode: false, text: cleanMdxChunk(chunk.join('\n')) });
    chunk = [];
  };

  for (const line of lines) {
    const fm = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fm) {
      if (!fence) {
        flushChunk();
        fence = { ch: fm[1][0], len: fm[1].length };
        chunk.push(line);
      } else if (fm[1][0] === fence.ch && fm[1].length >= fence.len && !fm[2].trim()) {
        chunk.push(line);
        parts.push({ isCode: true, text: chunk.join('\n') });
        chunk = [];
        fence = null;
      } else {
        chunk.push(line);
      }
      continue;
    }
    chunk.push(line);
  }
  if (fence) {
    parts.push({ isCode: true, text: chunk.join('\n') });
  } else {
    flushChunk();
  }

  const used = new Set();
  const outLines = [];
  const normTitle = title.toLowerCase().replace(/[`*]/g, '').trim();

  for (const part of parts) {
    if (part.isCode) {
      outLines.push(part.text);
      continue;
    }
    for (const line of part.text.split('\n')) {
      const hm = /^(#{1,6})\s+(.+?)\s*(?:\{#([^}\n]+)\})?\s*#*$/.exec(line);
      if (!hm) {
        outLines.push(line);
        continue;
      }
      const lv = hm[1].length;
      const rawName = hm[2].trim();
      const plainName = rawName.replace(/[`*]/g, '').trim();
      let anchor = hm[3] ? hm[3].trim() : slugify(plainName);
      if (used.has(anchor)) {
        let k = 2;
        while (used.has(`${anchor}-${k}`)) k++;
        anchor = `${anchor}-${k}`;
      }
      used.add(anchor);
      outLines.push(`${hm[1]} ${rawName} {#${anchor}}`);

      const lower = plainName.toLowerCase();
      if (
        (lv === 2 || (includeH3 && lv === 3)) &&
        plainName &&
        !GENERIC_HEADINGS.has(lower) &&
        lower !== normTitle
      ) {
        index.push([plainName, `${pagePath}#${anchor}`, type]);
      }
    }
  }

  return outLines.join('\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function docType(pagePath) {
  if (pagePath.startsWith('reference/functions/')) return 'function';
  if (pagePath.startsWith('reference/engines/table-engines/')) return 'table engine';
  if (pagePath.startsWith('reference/engines/database-engines/')) return 'database engine';
  if (pagePath.startsWith('reference/statements/')) return 'statement';
  if (pagePath.startsWith('reference/data-types/')) return 'data type';
  if (pagePath.startsWith('reference/settings/')) return 'setting';
  if (pagePath.startsWith('reference/system-tables/')) return 'system table';
  if (pagePath.startsWith('reference/formats/')) return 'format';
  if (pagePath.startsWith('reference/operators/')) return 'operator';
  if (pagePath.startsWith('concepts/')) return 'concept';
  if (pagePath.startsWith('guides/') || pagePath.startsWith('get-started/')) return 'guide';
  if (pagePath.startsWith('integrations/')) return 'integration';
  return 'reference';
}

function wantH3(pagePath) {
  return /^reference\/(functions|settings|statements|system-tables|operators)\//.test(pagePath);
}

function walkDocs(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('_') || e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      walkDocs(full, out);
    } else if (e.isFile() && /\.(mdx?|markdown)$/i.test(e.name) && !SKIP_FILE.test(e.name)) {
      if (fs.statSync(full).size <= 3e6) out.push(full);
    }
  }
  return out;
}

export function buildGitDocs(spec, tmpDir) {
  const repoDir = path.join(tmpDir, spec.id);
  execFileSync('git', [
    'clone', '--depth=1', '--filter=blob:none', '--no-checkout',
    '--branch', spec.ref, spec.repo, repoDir,
  ], { stdio: 'inherit' });
  execFileSync('git', ['-C', repoDir, 'sparse-checkout', 'set', '--no-cone', ...spec.paths.map((p) => `${p}/`)], { stdio: 'inherit' });
  execFileSync('git', ['-C', repoDir, 'checkout'], { stdio: 'inherit' });

  const rootDir = path.join(repoDir, spec.root || '');
  const files = [];
  for (const p of spec.paths) walkDocs(path.join(repoDir, p), files);
  files.sort();

  const pages = [];
  const index = [];
  const seenPages = new Set();

  for (const file of files) {
    const rel = path.relative(rootDir, file).split(path.sep).join('/');
    let pagePath = rel.replace(/\.(mdx?|markdown)$/i, '').replace(/\/index$/, '');
    if (seenPages.has(pagePath)) pagePath = rel.replace(/\.(mdx?|markdown)$/i, '');
    if (seenPages.has(pagePath)) continue;

    const raw = fs.readFileSync(file, 'utf8');
    const { meta, body } = parseFrontmatter(raw);
    const firstH1 = /^#\s+(.+?)\s*(?:\{#[^}\n]+\})?\s*#*$/m.exec(body)?.[1];
    const title = (meta.title || firstH1 || path.basename(pagePath)).replace(/[`*]/g, '').trim();
    const sidebarTitle = (meta.sidebarTitle || meta.sidebar_label || '').replace(/[`*]/g, '').trim();
    const type = docType(pagePath);

    const pageIndex = [];
    let cleaned = cleanAndIndexBody(body, pagePath, title, type, wantH3(pagePath), pageIndex);
    if (!/^#\s+/.test(cleaned)) {
      cleaned = `# ${title}\n\n${cleaned}`.trim();
    }
    if (cleaned.length <= 20) continue;

    seenPages.add(pagePath);
    pages.push([pagePath, title, cleaned]);
    index.push([title, pagePath, type]);
    if (sidebarTitle && sidebarTitle.toLowerCase() !== title.toLowerCase()) {
      index.push([sidebarTitle, pagePath, type]);
    }
    for (const entry of pageIndex) index.push(entry);
  }

  return {
    title: spec.title,
    version: spec.version || spec.ref,
    license: spec.license || '',
    pages,
    index,
  };
}
