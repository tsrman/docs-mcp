"""Справочник Python-пакета из его wheel и sdist: разбор исходников через ast, код пакета не выполняется.
python3 -I build_py.py ПАКЕТ ВЕРСИЯ ФАЙЛ.json  (вызывает build.mjs)"""
import ast, hashlib, io, json, re, sys, tarfile, urllib.request, zipfile
name, ver, out = sys.argv[1:4]


def get(u):
    with urllib.request.urlopen(u, timeout=120) as r: return r.read()


meta = json.loads(get(f'https://pypi.org/pypi/{name}/{ver}/json'))
def load(kind):
    c = [u for u in meta['urls'] if u['packagetype'] == kind]
    c.sort(key=lambda u: ('none-any' not in u['filename'], 'manylinux' not in u['filename'], u['filename']))
    if not c: return None
    b = get(c[0]['url'])
    if hashlib.sha256(b).hexdigest() != c[0]['digests']['sha256']: sys.exit('контрольная сумма не совпала: ' + c[0]['filename'])
    return b


wheel, sdist, src, texts = load('bdist_wheel'), load('sdist'), {}, {}
if wheel:
    z = zipfile.ZipFile(io.BytesIO(wheel))
    src = {n: z.read(n).decode('utf-8', 'replace') for n in z.namelist() if n.endswith('.py')}
if sdist:
    with tarfile.open(fileobj=io.BytesIO(sdist)) as t:
        for m in t:
            p = m.name.split('/', 1)[-1]
            if m.isfile() and m.size < 3e6 and re.search(r'\.(rst|md|txt)$', p) and (re.match(r'docs?/', p) or re.match(r'README', p, re.I)) and not re.search(r'require|changelog|/changes?|whatsnew|release|unreleased|license|locale|contribut', p, re.I):
                texts[p] = t.extractfile(m).read().decode('utf-8', 'replace')
            elif not wheel and m.isfile() and p.endswith('.py') and not p.startswith(('test', 'setup')):
                src[re.sub(r'^(src|lib)/', '', p)] = t.extractfile(m).read().decode('utf-8', 'replace')
pages, index = [], []


def clean(d): return re.sub(r':(?:py:)?(?:class|meth|func|attr|mod|ref|paramref|exc|data|term|doc|obj|const):`[~.!]*([^`<]*?)(?:\s*<[^`]*>)?`', r'`\1`', d or '').strip()
def sig(f):
    a = ast.unparse(f.args); r = ' -> ' + ast.unparse(f.returns) if f.returns else ''
    return f'{"async " if isinstance(f, ast.AsyncFunctionDef) else ""}def {f.name}({a}){r}'


for path, code in sorted(src.items()):
    mod = path[:-3].replace('/', '.'); mod = mod[:-9] if mod.endswith('.__init__') else mod
    if re.search(r'(^|\.)(tests?|testing|_vendor|examples?|setup|conftest)(\.|$)', mod) or '.dist-info' in path or '.data' in path: continue
    try: tree = ast.parse(code)
    except SyntaxError: continue
    body, n, seen = [f'# {mod}', clean(ast.get_docstring(tree))], 0, set()
    def block(f, owner, lvl):
        q = f'{owner}.{f.name}'; doc = clean(ast.get_docstring(f)); deco = [ast.unparse(d) for d in f.decorator_list]
        if 'overload' in ' '.join(deco): body.append(f'Вариант вызова: `{sig(f)}`'); return
        if q in seen: return
        seen.add(q); body.append(f'{"#" * lvl} {f.name} {{#{q}}}\n```python\n' + ''.join(f'@{d}\n' for d in deco if len(d) < 80) + sig(f) + '\n```\n' + doc)
        index.append([q, f'{mod}#{q}', 'method' if lvl > 2 else 'function'])
    def walk(nodes):
        for x in nodes:
            if isinstance(x, (ast.If, ast.Try)): yield from walk(x.body)
            else: yield x
    for x in walk(tree.body):
        if isinstance(x, (ast.FunctionDef, ast.AsyncFunctionDef)) and not x.name.startswith('_'): block(x, mod, 2); n += 1
        elif isinstance(x, ast.ClassDef) and not x.name.startswith('_'):
            n += 1; q = f'{mod}.{x.name}'; bases = ', '.join(ast.unparse(b) for b in x.bases)
            attrs = [ast.unparse(s) if len(ast.unparse(s)) < 160 else f'{ast.unparse(s.target)}: {ast.unparse(s.annotation)[:120]}' for s in x.body if isinstance(s, ast.AnnAssign) and not ast.unparse(s.target).startswith('_')]
            attrs += [ast.unparse(s) for s in x.body if isinstance(s, ast.Assign) and len(ast.unparse(s)) < 100 and not ast.unparse(s.targets[0]).startswith('_')]
            body.append(f'## class {x.name} {{#{q}}}\n```python\nclass {x.name}({bases})\n' + ''.join(f'    {a}\n' for a in attrs[:80]) + '```\n' + clean(ast.get_docstring(x)))
            index.append([q, f'{mod}#{q}', 'class'])
            for m in walk(x.body):
                if isinstance(m, (ast.FunctionDef, ast.AsyncFunctionDef)) and (not m.name.startswith('_') or m.name in ('__init__', '__call__')): block(m, q, 3)
    if n or len(body[1]) > 200:
        pages.append([mod, mod, '\n\n'.join(b for b in body if b)]); index.append([mod, mod, 'module'])


def rst(t):
    L, o, i, lv = t.split('\n'), [], 0, []
    while i < len(L):
        a = L[i]; b = L[i + 1] if i + 1 < len(L) else ''
        if re.fullmatch(r'([=\-~^"\'*#+`])\1{2,}\s*', a) and i + 2 < len(L) and L[i + 2].strip() == a.strip() and b.strip(): o.append('# ' + b.strip()); i += 3; continue
        if a.strip() and a[0] not in ' .' and re.fullmatch(r'([=\-~^"\'*#+`])\1{2,}\s*', b) and len(b.strip()) >= len(a.strip()) - 2:
            if b[0] not in lv: lv.append(b[0])
            o.append('#' * (lv.index(b[0]) + 1) + ' ' + a.strip()); i += 2; continue
        if re.match(r'\s*\.\. (index|automodule|autoclass|currentmodule|toctree|_[^:]+:|versionadded|versionchanged)', a) and not re.match(r'\s*\.\. version', a): i += 1; continue
        o.append(a); i += 1
    return clean('\n'.join(o))


for p, t in sorted(texts.items()):
    t = t if p.endswith('.md') else rst(t)
    if len(t) < 200: continue
    h = re.search(r'^#+ (.+)$', t, re.M); title = re.sub(r'[`*]', '', h[1]) if h else p; key = 'guide/' + re.sub(r'\.\w+$', '', re.sub(r'^docs?/(build/)?', '', p))
    used, fixed, fence = set(), [], False
    for ln in t.split('\n'):
        if ln.startswith('```'): fence = not fence
        m = None if fence else re.match(r'(#+) (.+?)\s*(?:\{[^}]*\})?$', ln)
        if m:
            s = re.sub(r'[^\w]+', '-', m[2].lower()).strip('-')
            if s and s not in used: used.add(s); ln = f'{m[1]} {m[2]} {{#{s}}}'; index.append([re.sub(r'[`*]', '', m[2]), f'{key}#{s}', 'guide'])
        fixed.append(ln)
    pages.append([key, title, '\n'.join(fixed)])
lic = meta['info'].get('license_expression') or (meta['info'].get('license') or '').split('\n')[0][:80] or ', '.join(c.split('::')[-1].strip() for c in meta['info'].get('classifiers') or [] if c.startswith('License'))
json.dump({'title': f'{name} (Python)', 'version': ver, 'license': lic, 'summary': meta['info'].get('summary'), 'pages': pages, 'index': index}, open(out, 'w', encoding='utf-8'), ensure_ascii=False)
