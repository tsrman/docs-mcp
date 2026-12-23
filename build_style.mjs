/* Спецификация стиля MapLibre (dist/latest.json пакета @maplibre/maplibre-gl-style-spec) → страницы справочника.
   Страницы: root, sources, layers, layer/<тип>, expressions, light, sky, terrain, projection, filter, transition. */
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), J = (v) => JSON.stringify(v);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const doc = (s) => String(s || '').replace(/\]\((?!https?:)([^)]*)\)/g, ']').replace(/\n{3,}/g, '\n\n').trim();
function prop(n, o, lv = 3) {
  const t = [`${'#'.repeat(lv)} ${n} {#${slug(n)}}`, doc(o.doc)], f = [];
  f.push(`Тип: \`${o.type || '—'}\`${o.value ? ` из \`${typeof o.value === 'string' ? o.value : 'object'}\`` : ''}${o.length ? `, длина ${o.length}` : ''}`);
  if (o.required) f.push('Обязательное'); if (o.default !== undefined) f.push(`По умолчанию: \`${J(o.default)}\``);
  if (o.minimum !== undefined || o.maximum !== undefined) f.push(`Диапазон: ${o.minimum ?? '−∞'} … ${o.maximum ?? '∞'}`); if (o.units) f.push(`Единицы: ${o.units}`);
  if (o.transition) f.push('Плавный переход: да'); if (o.requires) f.push(`Требует: \`${J(o.requires)}\``);
  if (o.expression) f.push(`Выражения: ${o.expression.interpolated ? 'с интерполяцией' : 'без интерполяции'}${o.expression.parameters ? `, зависят от ${o.expression.parameters.join(', ')}` : ''}`); if (o['property-type']) f.push(`Вид свойства: ${o['property-type']}`);
  const js = o['sdk-support'] && Object.entries(o['sdk-support']).map(([k, v]) => v.js && `${k.replace(/\[`?([^\]`]*)`?\]\([^)]*\)/g, '$1')}: ${v.js}`).filter(Boolean); if (js?.length) f.push(`MapLibre GL JS: ${js.join('; ')}`);
  t.push(f.map((x) => '- ' + x).join('\n'));
  if (isObj(o.values)) t.push('Значения:\n' + Object.entries(o.values).map(([k, v]) => `- \`${J(k)}\`: ${doc(v.doc).replace(/\n+/g, ' ')}`).join('\n')); else if (Array.isArray(o.values)) t.push(`Значения: ${o.values.map((v) => '`' + J(v) + '`').join(', ')}`);
  if (o.example !== undefined) t.push('```json\n' + J(o.example) + '\n```');
  return t.filter(Boolean).join('\n\n');
}
export function styleSpec(S, version) {
  const pages = [], index = [], add = (p, title, parts) => pages.push([p, title, `# ${title}\n\n` + parts.filter(Boolean).join('\n\n')]);
  const group = (g) => Object.entries(S[g] || {}).filter(([k, v]) => isObj(v) && k !== '*' && (v.type || v.doc));
  const page = (p, title, intro, g, kind, owner = '') => { const L = group(g); if (!L.length) return; add(p, title, [intro, ...L.map(([n, v]) => prop(n, v))]); for (const [n] of L) index.push([owner ? n : `${g.replace('$', '')}.${n}`, `${p}#${slug(n)}`, kind]); index.push([title, p, 'Разделы']); };
  page('root', 'Корень стиля', 'Свойства верхнего уровня style.json.', '$root', 'Корень стиля', 'root');
  page('layers', 'Слой: общие свойства', 'Свойства, общие для слоёв всех типов. Свойства layout и paint — на страницах layer/<тип>.', 'layer', 'Слой', 'layer');
  for (const t of Object.keys(S.layer.type.values)) {
    const L = [['layout', `layout_${t}`], ['paint', `paint_${t}`]].map(([w, g]) => [w, group(g)]), parts = [doc(S.layer.type.values[t].doc)];
    for (const [w, G] of L) if (G.length) { parts.push(`## ${w} {#${w}}`); for (const [n, v] of G) { parts.push(prop(n, v)); index.push([n, `layer/${t}#${slug(n)}`, `${w} (${t})`]); } }
    add(`layer/${t}`, `Слой ${t}`, parts); index.push([`Слой ${t}`, `layer/${t}`, 'Разделы']);
  }
  const src = Object.keys(S).filter((k) => /^source_/.test(k)), sp = [doc(S.$root.sources?.doc)];
  for (const g of src) { const t = g.slice(7).replace(/_/g, '-'); sp.push(`## ${t} {#${slug(t)}}`); for (const [n, v] of group(g)) { sp.push(prop(`${t}.${n}`, v, 3)); index.push([`${t}.${n}`, `sources#${slug(t + '.' + n)}`, 'Источник']); } index.push([`источник ${t}`, `sources#${slug(t)}`, 'Источник']); }
  add('sources', 'Источники', sp); index.push(['Источники', 'sources', 'Разделы']);
  const E = S.expression_name.values, groups = {};
  for (const [n, v] of Object.entries(E)) (groups[v.group || 'Прочие'] ||= []).push([n, v]);
  const ep = [doc(S.expression?.doc), 'Синтаксис: `["имя", аргумент, …]`.'];
  for (const [g, L] of Object.entries(groups)) { ep.push(`## ${g} {#${slug(g)}}`); for (const [n, v] of L) {
    const o = v.syntax?.overloads || [], ps = v.syntax?.parameters || [];
    ep.push(`### ${n} {#${slug('x-' + n)}}\n\n${doc(v.doc)}${o.length ? '\n\n```\n' + o.map((x) => `["${n}"${(x.parameters || []).map((p) => ', ' + p).join('')}]: ${x['output-type']}`).join('\n') + '\n```' : ''}${ps.length ? '\n\n' + ps.map((p) => `- ${p.name}: ${p.type || ''} ${doc(p.doc).replace(/\n+/g, ' ')}`).join('\n') : ''}${v.example !== undefined ? '\n\nПример: `' + J(v.example?.value ?? v.example) + '`' : ''}`);
    index.push([n, `expressions#${slug('x-' + n)}`, 'Выражение']);
  } }
  add('expressions', 'Выражения', ep); index.push(['Выражения', 'expressions', 'Разделы']);
  for (const [g, t] of [['light', 'Освещение (light)'], ['sky', 'Небо (sky)'], ['terrain', 'Рельеф (terrain)'], ['projection', 'Проекция (projection)'], ['transition', 'Переходы (transition)'], ['filter', 'Фильтр (устаревший синтаксис)']]) page(g, t, doc(S.$root[g]?.doc), g, t.split(' ')[0]);
  return { title: 'Спецификация стиля MapLibre (style.json)', version, pages, index };
}
