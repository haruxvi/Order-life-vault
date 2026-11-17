#!/usr/bin/env node
// Uso real de las páginas de estudio: una carrera completa al estilo Notion, con asignaturas, unidades y notas
// con contenido, nombres repetidos ("Introducción", "Resumen", "Ejercicios") y una cadena muy profunda.
// Se crea por el mismo camino que los botones "Página de estudio" y "Nueva entrada".
//
//   node estudio-grande.js                          6 asignaturas × 5 unidades × 8 notas (≈280 páginas)
//   node estudio-grande.js --asignaturas 10 --unidades 8 --notas 12
//   node estudio-grande.js --dejar                  no borra nada al final, para recorrerlo tú en Obsidian
//
// Necesita Obsidian abierto con el puerto de depuración (ver correr.js).
const path = require('path');
const { execFile } = require('child_process');
const cdp = require('./lib/cdp');
const { foto, diferencias, guardarArchivos } = require('./lib/foto');

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? Number(process.argv[i + 1]) || d : d; };
const CFG = { asignaturas: arg('asignaturas', 6), unidades: arg('unidades', 5), notas: arg('notas', 8), profundidad: arg('profundidad', 5) };
const DEJAR = process.argv.includes('--dejar');

const R = [];
const caso = (n, ok, det = '') => { R.push(!!ok); console.log(`${ok ? 'OK   ' : 'FALLA'} ${n}${det !== '' ? ' · ' + String(det).slice(0, 300) : ''}`); };
const medida = (n, v) => console.log(`      ${n}: ${v}`);

// Asignaturas reales con sus unidades (las que se repiten entre asignaturas son a propósito)
const CATALOGO = [
  ['Bases de Datos', 'Datos', ['Introducción', 'Modelo entidad-relación', 'Modelo relacional', 'SQL', 'Normalización', 'Transacciones', 'Índices', 'NoSQL']],
  ['Sistemas Operativos', 'Sistemas', ['Introducción', 'Procesos e hilos', 'Planificación', 'Memoria', 'Sistemas de archivos', 'Concurrencia', 'Seguridad', 'Virtualización']],
  ['Algoritmos y Estructuras de Datos', 'Algoritmos', ['Introducción', 'Complejidad', 'Listas y pilas', 'Árboles', 'Grafos', 'Ordenamiento', 'Programación dinámica', 'Hashing']],
  ['Redes de Computadores', 'Redes', ['Introducción', 'Capa física', 'Capa de enlace', 'Capa de red', 'Capa de transporte', 'Capa de aplicación', 'Seguridad', 'Redes inalámbricas']],
  ['Ingeniería de Software', 'Software', ['Introducción', 'Requisitos', 'Diseño', 'Patrones de diseño', 'Pruebas', 'Metodologías ágiles', 'Mantenimiento', 'DevOps']],
  ['Cálculo II', 'Matemáticas', ['Introducción', 'Integrales', 'Técnicas de integración', 'Sucesiones', 'Series', 'Funciones de varias variables', 'Derivadas parciales', 'Integrales múltiples']],
];

/** El árbol completo: [título deseado, tipo, índice de la madre, categoría, cuerpo]. */
function plan() {
  const n = [];
  const add = (titulo, clase, madre, categoria, cuerpo = '') => n.push({ titulo, clase, madre, categoria, cuerpo }) - 1;
  const area = add('Ingeniería en Computación', 'area', -1, 'Carrera');
  const col = add('Ramos 2027', 'coleccion', area, '');
  let k = 0;
  for (let a = 0; a < CFG.asignaturas; a++) {
    const [nombre, cat, unidades] = CATALOGO[a % CATALOGO.length];
    const asig = add(a < CATALOGO.length ? nombre : `${nombre} ${Math.floor(a / CATALOGO.length) + 1}`, 'asignatura', col, cat);
    for (let u = 0; u < CFG.unidades; u++) {
      const unidad = unidades[u % unidades.length] + (u >= unidades.length ? ` ${Math.floor(u / unidades.length) + 1}` : '');
      const un = add(unidad, 'tema', asig, cat);
      for (let i = 1; i <= CFG.notas; i++) {
        const t = i === CFG.notas ? 'Ejercicios' : i === CFG.notas - 1 && CFG.notas > 2 ? 'Resumen' : `Clase ${i} - ${unidad}`;
        add(t, 'apunte', un, cat, cuerpo(nombre, unidad, t, ++k));
      }
    }
  }
  // Una cadena muy profunda colgando de la primera nota de clase
  let madre = n.findIndex((x) => x.clase === 'apunte');
  for (let p = 1; p <= CFG.profundidad; p++) madre = add(`Detalle nivel ${p}`, 'apunte', madre, '', cuerpo('Profundidad', `nivel ${p}`, `Detalle nivel ${p}`, ++k));
  return n;
}
function cuerpo(asig, unidad, titulo, k) {
  return [
    '',
    '## Ideas clave',
    `- En **${unidad}** de ${asig} lo central es entender el porqué, no memorizar.`,
    `- Marca única de esta nota: frase-de-carga-${k}.`,
    '- Repasar con ejercicios antes del certamen.',
    '',
    '## Ejemplo',
    '```sql',
    'SELECT alumno, AVG(nota) AS promedio',
    'FROM evaluaciones',
    'GROUP BY alumno',
    'HAVING AVG(nota) >= 4.0;',
    '```',
    '',
    '| Concepto | Qué es |',
    '|---|---|',
    `| ${unidad} | Parte de ${asig} |`,
    '| Repaso | Lo que entra en la prueba |',
    '',
    '> [!tip] Para el certamen',
    `> Explica ${titulo.toLowerCase()} con tus palabras en dos líneas.`,
    '',
    `Relacionado: [[${unidad}]] · #estudio`,
    '',
  ].join('\n');
}

const bov = (...a) => new Promise((ok) => { const t0 = Date.now(); execFile(process.execPath, [`${cdp.RZ}/boveda.js`, ...a, '--raiz', cdp.VAULT], { encoding: 'utf8', maxBuffer: 1 << 24 }, (e, out) => ok({ out: String(out || ''), ms: Date.now() - t0 })); });

(async () => {
  const c = await cdp.conectar();
  const nodos = plan();
  console.log(`Plan: ${nodos.length} páginas (${CFG.asignaturas} asignaturas × ${CFG.unidades} unidades × ${CFG.notas} notas, más ${CFG.profundidad} niveles de profundidad)\n`);
  const antes = foto(cdp.VAULT);
  // boveda anota cada consulta para "cuánto ahorraste": las de la prueba no cuentan
  const restaurarBoveda = guardarArchivos(cdp.RZ, ['.boveda-medicion.jsonl', '.boveda-cache.json']);
  const AYUDA = `const P = app.plugins.plugins.raiz; const w = (ms) => new Promise((r) => setTimeout(r, ms)); const f = (p) => app.vault.getAbstractFileByPath(p);`;
  const tiempoBase = await c.ev(`${AYUDA} const t0 = performance.now(); P.studyPages(); const t1 = performance.now(); return { paginas: P.studyPages().length, ms: Math.round(t1 - t0), notas: app.vault.getMarkdownFiles().length };`);
  medida('antes', `${tiempoBase.paginas} páginas de estudio, ${tiempoBase.notas} notas en el vault; listar las de estudio tarda ${tiempoBase.ms} ms`);

  // ── 1. Crear todo como lo harías tú: cada hija con "Nueva entrada" en su madre (la madre se pasa por su nombre real)
  const creado = await c.ev(`${AYUDA}
    const nodos = ${JSON.stringify(nodos)};
    const archivos = []; const tiempos = [];
    for (const nd of nodos) {
      const madre = nd.madre >= 0 ? archivos[nd.madre] : null;
      const t0 = performance.now();
      const file = await P.createStudyPage({ titulo: nd.titulo, clase: nd.clase, padre: madre ? madre.path : '', categoria: nd.categoria }, { open: false });
      if (nd.cuerpo) await app.vault.process(file, (d) => d + nd.cuerpo);
      tiempos.push(performance.now() - t0);
      archivos.push(file);
    }
    window.__carga = { rutas: archivos.map((x) => x.path) };
    await w(3000); // que Obsidian lea las propiedades de todas
    const orden = [...tiempos].sort((a, b) => a - b);
    return { rutas: window.__carga.rutas, mediana: Math.round(orden[orden.length >> 1]), peor: Math.round(orden[orden.length - 1]), total: Math.round(tiempos.reduce((a, b) => a + b, 0)) };`);
  caso('Se crearon todas las páginas', creado.rutas.length === nodos.length, `${creado.rutas.length} de ${nodos.length}`);
  medida('crear una página', `mediana ${creado.mediana} ms, la más lenta ${creado.peor} ms, todas ${Math.round(creado.total / 1000)} s`);
  const rutas = creado.rutas;
  const nombres = rutas.map((r) => path.basename(r, '.md'));

  // ── 2. ¿Cada página quedó dentro de la madre correcta, con el nombre que le pusiste?
  const rev = await c.ev(`${AYUDA}
    const nodos = ${JSON.stringify(nodos.map((x) => ({ titulo: x.titulo, madre: x.madre, clase: x.clase })))};
    const rutas = ${JSON.stringify(rutas)};
    const malMadre = [], renombradas = [], numeros = {};
    nodos.forEach((nd, i) => {
      const file = f(rutas[i]); const fm = P.fm(file);
      if (file.basename !== nd.titulo) renombradas.push(nd.titulo + ' → ' + file.basename);
      const real = P.linkTarget(fm.padre, file.path)?.path || null;
      const esperada = nd.madre >= 0 ? rutas[nd.madre] : null;
      if (real !== esperada) malMadre.push(file.basename + ': ' + (real || 'sin madre') + ' en vez de ' + esperada);
      if (nd.clase === 'apunte' && nd.madre >= 0) (numeros[rutas[nd.madre]] = numeros[rutas[nd.madre]] || []).push(Number(fm.numero));
    });
    const numMal = Object.entries(numeros).filter(([, ns]) => ns.join() !== ns.map((_, i) => i + 1).join()).map(([k, ns]) => k.split('/').pop() + ': ' + ns.join(','));
    // Un enlace escrito a mano a la unidad ("Relacionado: [[Introducción]]") tiene que llevar a la de SU asignatura
    const enlaceMal = [];
    nodos.forEach((nd, i) => { if (nd.clase !== 'apunte' || nd.madre < 0 || nodos[nd.madre].clase !== 'tema') return; const dest = app.metadataCache.getFirstLinkpathDest(nodos[nd.madre].titulo, rutas[i]); if (dest?.path !== rutas[nd.madre]) enlaceMal.push(rutas[i] + ' → ' + (dest?.path || 'nada')); });
    const plantilla = [];
    for (const r of rutas) { const t = await app.vault.cachedRead(f(r)); if (/<%|\\{\\{\\w+\\}\\}/.test(t)) plantilla.push(r); }
    return { malMadre, renombradas, numMal, enlaceMal, plantilla };`);
  caso('Cada página quedó dentro de la madre correcta', !rev.malMadre.length, `${rev.malMadre.length} mal: ${rev.malMadre.slice(0, 4).join(' | ')}`);
  caso('Las notas de clase se numeran 1, 2, 3… dentro de cada unidad', !rev.numMal.length, rev.numMal.slice(0, 4).join(' | '));
  caso('Los títulos repetidos conservan su nombre (como en Notion)', !rev.renombradas.length, `${rev.renombradas.length} quedaron con número: ${rev.renombradas.slice(0, 6).join(' | ')}`);
  caso('Un enlace a mano a "su" unidad lleva a la de su asignatura', !rev.enlaceMal.length, `${rev.enlaceMal.length} van a otra: ${rev.enlaceMal.slice(0, 3).join(' | ')}`);
  caso('Ninguna página quedó con restos de plantilla', !rev.plantilla.length, rev.plantilla.slice(0, 3).join(', '));

  // ── 3. Lo que ves en cada nivel: migas de pan, tabla de subpáginas, sin errores y cuánto tarda
  const iArea = 0, iCol = 1, iAsig = 2, iUnidad = 3, iNota = 4;
  const iHondo = nodos.length - 1;
  const esperadaMigas = (i) => { const ch = []; let m = nodos[i].madre; while (m >= 0) { ch.unshift(nombres[m]); m = nodos[m].madre; } return ch; };
  for (const [etq, i] of [['Área', iArea], ['Colección', iCol], ['Asignatura', iAsig], ['Unidad', iUnidad], ['Nota de clase', iNota], [`Nota a ${esperadaMigas(iHondo).length} niveles`, iHondo]]) {
    // Las notas de clase no traen tabla de subpáginas: sus hijas se ven como enlaces, no se cuentan
    const hijos = ['apunte', 'concepto'].includes(nodos[i].clase) ? 0 : nodos.filter((x) => x.madre === i).length;
    const v = await c.ev(`${AYUDA}
      const leaf = app.workspace.getLeaf(false); const t0 = performance.now();
      await leaf.openFile(f(${JSON.stringify(rutas[i])}));
      if (leaf.view.getMode() !== 'preview') await leaf.view.setState({ ...leaf.view.getState(), mode: 'preview' }, { history: false });
      const el = leaf.view.containerEl; let cab = false, filas = 0, migas = [];
      // Bases ya no dibuja filas de tabla: el total sale en el contador "N resultados" de su barra
      const contar = () => Number((el.querySelector('.markdown-reading-view .bases-toolbar-result-count')?.innerText.match(/\\d+/) || [0])[0]);
      // Obsidian dibuja el cuerpo a medida que te acercas: se baja de a poco, como lo harías tú
      const scr = el.querySelector('.markdown-preview-view');
      for (let k = 0; k < 100; k++) {
        await w(100);
        if (!cab || filas < ${hijos}) scr.scrollTop = Math.min(scr.scrollTop + 250, scr.scrollHeight);
        const head = el.querySelector('.markdown-reading-view .raiz-page-head');
        if (head) { cab = true; migas = [...(head.querySelector('.raiz-crumbs')?.querySelectorAll('a, .internal-link') || [])].map((a) => a.innerText.trim()); }
        filas = contar();
        if (cab && (${hijos} === 0 || filas >= ${hijos})) break;
      }
      const ms = Math.round(performance.now() - t0);
      const sc = el.querySelector('.markdown-preview-view'); const errs = new Set();
      // Solo cuentan los avisos de error que se ven (Bases deja uno vacío y oculto siempre)
      for (let y = 0; y <= sc.scrollHeight; y += 700) { sc.scrollTop = y; await w(200); el.querySelectorAll('.markdown-reading-view :is(.raiz-error, .dataview-error, .mb-error, .bases-error)').forEach((e) => { if (e.offsetParent && e.innerText.trim()) errs.add(e.innerText.slice(0, 120)); }); }
      sc.scrollTop = 0;
      return { ms, migas, filas, errores: [...errs], cabecera: cab };`);
    const migas = esperadaMigas(i);
    caso(`${etq}: se ve sin errores`, v.cabecera && !v.errores.length, v.errores.join(' | ') || (v.cabecera ? '' : 'no apareció la cabecera'));
    caso(`${etq}: migas de pan completas`, v.migas.join(' / ') === migas.join(' / '), `se ve "${v.migas.join(' / ')}"${migas.length ? `, debería ser "${migas.join(' / ')}"` : ''}`);
    if (hijos) caso(`${etq}: la tabla muestra sus ${hijos} subpáginas`, v.filas === hijos, `muestra ${v.filas}`);
    medida(`${etq} lista en`, `${v.ms} ms`);
  }

  // ── 4. El formulario "Página de estudio": ¿se puede elegir la madre correcta entre tantas?
  const form = await c.ev(`${AYUDA}
    P.newStudyPage(); await w(800);
    const sel = [...document.querySelectorAll('.modal-container select')].find((s) => [...s.options].some((o) => o.value === '(ninguna)'));
    const ops = sel ? [...sel.options].map((o) => o.value) : [];
    for (const m of document.querySelectorAll('.modal-container')) { (m.querySelector('.modal-close-x, .modal-close-button') || m.querySelector('.modal-bg'))?.click(); }
    await w(300);
    return { total: ops.length, repetidas: ops.length - new Set(ops).size, introducciones: ops.filter((o) => /^Introducción( \\d+)?( ·|$)/.test(o)), abiertos: document.querySelectorAll('.modal-container').length };`);
  caso('Formulario: lista todas las páginas como posibles madres', form.total >= nodos.length && !form.repetidas, `${form.total} opciones, ${form.repetidas} repetidas`);
  caso('Formulario: se distingue de qué asignatura es cada "Introducción"', form.introducciones.filter((o) => o === 'Introducción').length <= 1 && form.introducciones.every((o) => !/^Introducción \\d/.test(o)), `aparecen como: ${form.introducciones.slice(0, 7).join(', ')}`);
  caso('Formulario: se cierra', !form.abiertos, `${form.abiertos} abiertos`);

  // ── 4b. Tus agentes también la encuentran (boveda), antes de mover nada
  const marca = `frase-de-carga-${Math.floor(nodos.filter((x) => x.cuerpo).length / 2)}`;
  const b1 = await bov('buscar', marca, '--modo', 'palabras');
  caso('boveda encuentra una nota cualquiera por su contenido', b1.out.includes(marca), b1.out.split('\n')[0]);
  medida('boveda buscar', `${b1.ms} ms`);
  const b2 = await bov('explorar', rutas[iAsig], '--profundidad', '2');
  const unidadesAsig = nodos.map((x, i) => [x, i]).filter(([x]) => x.madre === iAsig).map(([x]) => x.titulo);
  caso('boveda recorre una asignatura con sus unidades', unidadesAsig.every((u) => b2.out.includes(`${u}.md`)), `faltan: ${unidadesAsig.filter((u) => !b2.out.includes(`${u}.md`)).join(', ')}`);
  medida('boveda explorar', `${b2.ms} ms`);

  // ── 5. Renombrar una asignatura: sus unidades la siguen teniendo de madre
  const iRen = nodos.findIndex((x, i) => i > iAsig && x.clase === 'asignatura');
  const ren = await c.ev(`${AYUDA}
    const file = f(${JSON.stringify(rutas[iRen])}); const nuevo = file.parent.path + '/' + file.basename + ' (2027).md';
    const auto = app.vault.getConfig('alwaysUpdateLinks');
    await app.fileManager.renameFile(file, nuevo); await w(2500);
    const hijas = P.childrenOf(f(nuevo)).length;
    window.__carga.rutas[${iRen}] = nuevo;
    return { hijas, auto, nuevo };`);
  rutas[iRen] = ren.nuevo;
  caso('Renombrar una asignatura: sus unidades la siguen teniendo de madre', ren.hijas === CFG.unidades, `${ren.hijas} de ${CFG.unidades} (actualizar enlaces automáticamente: ${ren.auto ? 'sí' : 'no'})`);

  // ── 6. Borrar una unidad (de la última asignatura): sus notas quedan sueltas pero se siguen viendo bien
  const iBorrar = nodos.map((x) => x.clase).lastIndexOf('tema');
  const iSuelta = nodos.findIndex((x) => x.madre === iBorrar);
  const bor = await c.ev(`${AYUDA}
    await app.vault.delete(f(${JSON.stringify(rutas[iBorrar])}), true); await w(1500);
    const leaf = app.workspace.getLeaf(false); await leaf.openFile(f(${JSON.stringify(rutas[iSuelta])}));
    if (leaf.view.getMode() !== 'preview') await leaf.view.setState({ ...leaf.view.getState(), mode: 'preview' }, { history: false });
    const el = leaf.view.containerEl.querySelector('.markdown-reading-view');
    const scr = leaf.view.containerEl.querySelector('.markdown-preview-view');
    for (let k = 0; k < 80 && !el.querySelector('.raiz-page-head'); k++) { await w(100); scr.scrollTop = Math.min(scr.scrollTop + 250, scr.scrollHeight); }
    await w(500);
    return { cabecera: !!el.querySelector('.raiz-page-head'), errores: [...el.querySelectorAll('.raiz-error, .dataview-error')].filter((e) => e.offsetParent && e.innerText.trim()).map((e) => e.innerText.slice(0, 100)), migas: el.querySelector('.raiz-crumbs')?.innerText || '' };`);
  caso('Borrar una unidad: sus notas se siguen viendo sin errores', bor.cabecera && !bor.errores.length, bor.errores.join(' | '));

  // ── 8. El resto del vault no se pone lento
  const panel = await c.ev(`${AYUDA}
    const medir = async (p) => { const leaf = app.workspace.getLeaf(false); const t0 = performance.now(); await leaf.openFile(f(p)); if (leaf.view.getMode() !== 'preview') await leaf.view.setState({ ...leaf.view.getState(), mode: 'preview' }, { history: false }); for (let k = 0; k < 100; k++) { await w(100); if (leaf.view.containerEl.querySelector('.markdown-reading-view [class*=raiz-]')) break; } await w(300); return Math.round(performance.now() - t0); };
    const t0 = performance.now(); const n = P.studyPages().length; const lista = Math.round(performance.now() - t0);
    return { inicio: await medir('00 Dashboard/Inicio.md'), academico: await medir('08 Académico/Panel académico.md'), lista, n };`);
  medida('después', `${panel.n} páginas de estudio; listar las de estudio tarda ${panel.lista} ms; Inicio ${panel.inicio} ms; Panel académico ${panel.academico} ms`);
  caso('Inicio y Panel académico siguen abriendo en menos de 3 s', panel.inicio < 3000 && panel.academico < 3000, `${panel.inicio} ms y ${panel.academico} ms`);

  // ── Limpieza
  if (DEJAR) {
    console.log(`\nQuedó creada para que la recorras: abre "${nombres[iArea]}" en 08 Académico/Estudio. Para borrarla, vuelve a correr sin --dejar después de borrar esas notas a mano, o usa la papelera de Obsidian.`);
  } else {
    // Borra las páginas y después las subcarpetas que quedaron vacías (las de los nombres repetidos)
    await c.ev(`${AYUDA} await app.workspace.openLinkText('00 Dashboard/Inicio.md', '', false);
      for (const p of window.__carga.rutas) { const x = f(p); if (x) await app.vault.delete(x, true); }
      const carpetas = [...new Set(window.__carga.rutas.map((p) => p.split('/').slice(0, -1).join('/')))].sort((a, b) => b.split('/').length - a.split('/').length);
      for (const d of carpetas) { const x = f(d); if (x && x.children && !x.children.length && d !== P.settings.folders.academic + '/Estudio') await app.vault.delete(x, true); }
      await w(2000); return 1;`);
    const d = diferencias(antes, foto(cdp.VAULT));
    caso('Limpieza: no quedó ninguna página de la prueba', !d.nuevos.length, d.nuevos.slice(0, 5).join(', '));
    caso('Limpieza: ninguna nota tuya cambió', !d.cambiados.length && !d.faltan.length, [...d.cambiados, ...d.faltan].slice(0, 5).join(', '));
  }
  restaurarBoveda();
  await c.cerrar();
  console.log(`\n${R.filter(Boolean).length} OK, ${R.filter((x) => !x).length} FALLA`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(2); });
