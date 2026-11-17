// Guía homelab y copias de conflicto de Syncthing, dentro de Obsidian.
const w = (ms) => new Promise((r) => setTimeout(r, ms));
const R = [];
const caso = (n, ok, det = '') => R.push(`${ok ? 'OK   ' : 'FALLA'} ${n}${det ? ' · ' + String(det).slice(0, 200) : ''}`);
const P = app.plugins.plugins.raiz;
const f = (p) => app.vault.getAbstractFileByPath(p);
const errores = [];
const oe = console.error;
console.error = (...a) => (errores.push(a.map(String).join(' ').slice(0, 200)), oe.apply(console, a));

// 1. La guía se ve bien y sus enlaces internos llevan a algo
const guia = '00 Dashboard/Guía homelab.md';
let leaf = app.workspace.getLeaf(false);
await leaf.openFile(f(guia));
await w(500);
if (leaf.view.getMode() !== 'preview') await leaf.view.setState({ ...leaf.view.getState(), mode: 'preview' }, { history: false });
await w(1500);
const cache = app.metadataCache.getFileCache(f(guia));
const titulos = (cache.headings || []).map((h) => h.heading);
const internos = (cache.links || []).filter((l) => l.link.startsWith('#')).map((l) => l.link.slice(1));
const rotos = internos.filter((l) => !titulos.includes(l));
caso('Guía: sus enlaces internos llegan a un título', internos.length >= 4 && !rotos.length, `${internos.length} enlaces · rotos: ${rotos.join(', ') || 'ninguno'}`);
const v = leaf.view.containerEl.querySelector('.markdown-preview-view');
const vistos = { tablas: new Set(), avisos: new Set(), casillas: new Set(), codigos: new Set(), errores: new Set() };
for (let y = 0; y <= v.scrollHeight + 700; y += 500) {
  v.scrollTop = y;
  await w(120);
  v.querySelectorAll('table').forEach((t) => vistos.tablas.add(t.innerText.slice(0, 40)));
  v.querySelectorAll('.callout').forEach((t) => vistos.avisos.add(t.innerText.slice(0, 40)));
  v.querySelectorAll('input.task-list-item-checkbox').forEach((t) => vistos.casillas.add(t.closest('li').innerText.slice(0, 40)));
  v.querySelectorAll('pre').forEach((t) => vistos.codigos.add(t.innerText.slice(0, 30)));
  v.querySelectorAll('.raiz-error, .dataview-error, .mb-error').forEach((t) => vistos.errores.add(t.innerText.slice(0, 40)));
}
caso('Guía: tablas, avisos, checklists y código se dibujan', vistos.tablas.size >= 5 && vistos.avisos.size >= 3 && vistos.casillas.size >= 12 && vistos.codigos.size >= 2 && !vistos.errores.size, JSON.stringify({ t: vistos.tablas.size, a: vistos.avisos.size, c: vistos.casillas.size, p: vistos.codigos.size, e: vistos.errores.size }));
const linkGuia = (app.metadataCache.getFileCache(f('00 Dashboard/Guía Raíz.md')).links || []).find((l) => l.link === 'Guía homelab');
caso('La guía principal enlaza a la guía homelab', linkGuia && !!app.metadataCache.getFirstLinkpathDest('Guía homelab', '00 Dashboard/Guía Raíz.md'));
const tGuia = await app.vault.read(f('00 Dashboard/Guía Raíz.md'));
caso('La guía principal ya no recomienda 0.0.0.0', !tGuia.includes('0.0.0.0'));

// 2. Los checklists no se cuelan en las tareas
caso('Los checklists no tienen fecha ni son notas diarias', !/\[vence::/.test(await app.vault.read(f(guia))) && !P.levelOf(f(guia)));

// 3. Copias de conflicto: no son otro día
const dia = '01 Diario/2026/10-octubre/2026-10-19-lunes.md';
const copia = '01 Diario/2026/10-octubre/2026-10-19-lunes.sync-conflict-20261102-120000-ABCDEFG.md';
const sem = '02 Semanal/2026/2026-W43.sync-conflict-20261102-120000-ABCDEFG.md';
const m = window.moment || require('obsidian').moment;
const rango = [m('2026-10-19').startOf('day'), m('2026-10-19').endOf('day')];
const antes = P.dailiesIn(...rango).length;
const original = await app.vault.read(f(dia));
const horaAntes = P.dailyFor(m('2026-10-19'))?.path;
await app.vault.create(copia, original.replace(/^---\n/, '---\npeso: 99.99\n'));
await app.vault.create(sem, '---\nresumen: "COPIACONFLICTO"\n---\n# copia\n');
await w(2000);
const conCopia = P.dailiesIn(...rango);
caso('La copia no cuenta como otro día', antes === 1 && conCopia.length === 1 && conCopia[0].file.path === dia, `${antes} → ${conCopia.length}`);
caso('La nota de ese día sigue siendo la original', P.dailyFor(m('2026-10-19'))?.path === dia && horaAntes === dia, P.dailyFor(m('2026-10-19'))?.path);
const st = await P.stats(...rango);
caso('Las estadísticas no la cuentan', JSON.stringify(st).indexOf('99.99') === -1);
caso('El índice de la IA no la toma', !P.indexableFiles().some((x) => x.path === copia));
await P.exportWikiData();
await w(800);
const csv = await app.vault.adapter.read('13 Wiki/Datos/diario.csv');
const filas = csv.split('\n').filter((l) => l.startsWith('2026-10-19')).length;
caso('El CSV para agentes la ignora', filas <= 1 && !csv.includes('99.99'), `${filas} fila(s)`);
caso('La copia sigue visible en el vault para rescatarla', !!f(copia));
for (const p of [copia, sem]) { const x = f(p); if (x) await app.vault.delete(x, true); }
await w(500);
await P.exportWikiData();
console.error = oe;
const rz = errores.filter((x) => /raiz|Raíz/i.test(x));
caso('Sin errores de Raíz en la consola', !rz.length, rz.join(' | '));
return R;
