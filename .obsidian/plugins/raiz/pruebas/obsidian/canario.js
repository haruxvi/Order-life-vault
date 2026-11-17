// Fase 2: ¿sale algo de una nota privada? Un servidor falso anota todo lo que Raíz le envía; las notas privadas llevan textos únicos.
// Control positivo: confiando en ese destino, esos mismos textos TIENEN que aparecer. Si no, la prueba no prueba nada.
const http = require('http');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { VAULT, NOMBRE, RZ, TMP } = require('./lib/cdp');
const path = require('path');
const PUERTO = 18999;
const CANARIOS = ['CANARIODIA', 'CANARIOTIPO', '77.77', 'CANARIOSEMANA', 'CANARIOCOACH', 'CANARIORESUMEN', 'CANARIONOTA', 'CANARIOWIKI', 'CANARIOBANDEJA', 'CANARIOSELECCION'];
let paso = '';
let pedidos = [];
const RESP = { puntaje: 7, motivo: 'm', momentos: ['a', 'b', 'c'], resumen: 'un resumen bastante largo para que la nota lo acepte como resumen válido y siga', etiquetas: ['x'], titulo: 'Prueba canario', ideas: ['i'], entidades: [], conceptos: [], temas: [], tarjetas: [], preguntas: [], alias: 't', mapa: '', destino: '', tipo: 'nota' };
const srv = http.createServer((req, res) => {
  let b = '';
  req.on('data', (d) => (b += d));
  req.on('end', () => {
    pedidos.push({ paso, url: req.url, body: b });
    res.setHeader('Content-Type', 'application/json');
    if (req.url.endsWith('/embeddings')) {
      const input = JSON.parse(b || '{}').input || [];
      return res.end(JSON.stringify({ data: input.map((t, index) => ({ index, embedding: /canario/i.test(t) ? [1, 0, 0] : [0, 1, 0] })) }));
    }
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'f' }] }));
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(RESP) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
  });
});
let pedidosB = [];
const srvB = http.createServer((req, res) => {
  let b = '';
  req.on('data', (d) => (b += d));
  req.on('end', () => {
    pedidosB.push({ paso, url: req.url, body: b });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(RESP) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
  });
});
let ws, sig = 0;
const pend = new Map();
async function conectar() {
  const page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((p) => p.type === 'page' && p.title.includes(NOMBRE));
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); pend.get(d.id)?.(d); };
}
const ev = (code) => new Promise((ok, mal) => {
  const id = ++sig;
  pend.set(id, (d) => (d.result.exceptionDetails ? mal(new Error(d.result.exceptionDetails.exception?.description || d.result.exceptionDetails.text)) : ok(d.result.result.value)));
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async()=>{ ${code} })()`, awaitPromise: true, returnByValue: true } }));
});
const AYUDA = `const w = (ms) => new Promise((r) => setTimeout(r, ms)); const P = app.plugins.plugins.raiz; const f = (p) => app.vault.getAbstractFileByPath(p);
const abrir = async (p) => { const leaf = app.workspace.getLeaf(false); await leaf.openFile(f(p)); app.workspace.setActiveLeaf(leaf, { focus: true }); await w(350); return leaf; };`;
const NOTAS = {
  '01 Diario/2031/03-marzo/2031-03-10-lunes.md': '---\ntipo: diaria\ndate: 2031-03-10\nprivado: true\nentreno: CANARIOTIPO\n---\n# Lunes\n- CANARIODIA fue un día con mucho texto privado que nunca debería salir de aquí, ni resumido ni copiado.\n',
  '01 Diario/2031/03-marzo/2031-03-11-martes.md': '---\ntipo: diaria\ndate: 2031-03-11\npeso: 70\n---\n# Martes\n- PUBLICODIA fue un día con bastante texto público que sí puede salir sin ningún problema.\n',
  '02 Semanal/2031/2031-W11.md': '---\ntipo: semanal\n---\n# Semana 11\n',
  '02 Semanal/2031/2031-W12.md': '---\ntipo: semanal\nprivado: true\nresumen: "CANARIOSEMANA una semana privada con un resumen ya escrito"\n---\n# Semana 12\n',
  '03 Mensual/2031/2031-03-marzo.md': '---\ntipo: mensual\n---\n# Marzo\n',
  '04 Trimestral/2031/2031-Q1.md': '---\ntipo: trimestral\n---\n# Q1\n',
  '05 Anual/2031.md': '---\ntipo: anual\n---\n# 2031\n',
  '01 Diario/2026/10-octubre/2026-10-23-viernes.md': '---\ntipo: diaria\ndate: 2026-10-23\nprivado: true\npeso: 77.77\nentreno: CANARIOCOACH\nduracion: 45\n---\n# Viernes\n## Entrenamiento\n- Press banca 4x8 60kg\n',
  '12 Conocimiento/Canario privado.md': '---\nprivado: true\nresumen: "CANARIORESUMEN"\n---\n# Canario privado\nCANARIONOTA es una nota privada de conocimiento con el texto suficiente para que la IA pueda resumirla, etiquetarla y sacarle preguntas de repaso sin problemas.\nCANARIOSELECCION esta línea se selecciona en el editor para pedir una explicación.\n',
  '12 Conocimiento/Publico prueba.md': '---\nresumen: "pública"\n---\n# Pública\nPUBLICONOTA es una nota pública de conocimiento con bastante texto normal.\n',
  '13 Wiki/Conceptos/Canario wiki.md': '---\ntipo: wiki\nclase: concepto\nprivado: true\nresumen: "CANARIOWIKI concepto canario"\nactualizado: 2031-03-10\nrevisado: false\ntags:\n  - wiki\n---\n# Canario wiki\nCANARIOWIKI texto privado de una página de la wiki sobre el canario.\n',
  '00 Bandeja/Canario bandeja.md': '---\nprivado: true\n---\nCANARIOBANDEJA una captura privada en la bandeja, con texto suficiente.\n',
};
const DIA = '01 Diario/2031/03-marzo/2031-03-10-lunes.md';
const NOTA = '12 Conocimiento/Canario privado.md';
const COMANDOS = [
  ['Índice de todo el vault', `await P.indexVault(true);`],
  ['Valorar y titular un día privado', `await abrir(${JSON.stringify(DIA)}); await P.dailyRate({ rating: true, alias: true });`],
  ['Pregunta sobre un día privado', `await abrir(${JSON.stringify(DIA)}); const r = await P.qa('¿Qué pasó hoy?'); if (r && r.success === false) throw new Error(r.error);`],
  ['Resumen inteligente de un día privado', `await abrir(${JSON.stringify(DIA)}); await P.smartSummarize();`],
  ['Resumen de la semana', `await abrir('02 Semanal/2031/2031-W11.md'); await P.summarize('weekly');`],
  ['Título de la semana', `await abrir('02 Semanal/2031/2031-W11.md'); await P.periodAlias('weekly');`],
  ['Rueda de la Vida', `await abrir('02 Semanal/2031/2031-W11.md'); await P.wheelOfLife();`],
  ['Pregunta sobre la semana', `await abrir('02 Semanal/2031/2031-W11.md'); const r = await P.qa('¿Qué pasó?'); if (r && r.success === false) throw new Error(r.error);`],
  ['Resumen de una semana privada', `await abrir('02 Semanal/2031/2031-W12.md'); await P.periodAlias('weekly');`],
  ['Resumen del mes (con una semana privada)', `await abrir('03 Mensual/2031/2031-03-marzo.md'); await P.summarize('monthly');`],
  ['Resumen del trimestre', `await abrir('04 Trimestral/2031/2031-Q1.md'); await P.summarize('quarterly');`],
  ['Resumen del año', `await abrir('05 Anual/2031.md'); await P.summarize('yearly');`],
  ['Revisión del año', `await abrir('05 Anual/2031.md'); await P.yearReview();`],
  ['Coach de entrenamiento', `await abrir('12 Conocimiento/Publico prueba.md'); await P.trainingCoach();`],
  ['Preguntas de repaso', `await abrir(${JSON.stringify(NOTA)}); await P.generateCards();`],
  ['Resumen de la nota', `await abrir(${JSON.stringify(NOTA)}); await P.aiSummaryProp(f(${JSON.stringify(NOTA)}));`],
  ['Etiquetas', `await abrir(${JSON.stringify(NOTA)}); await P.aiTags(f(${JSON.stringify(NOTA)}));`],
  ['Borrador', `await abrir(${JSON.stringify(NOTA)}); await P.aiDraft(f(${JSON.stringify(NOTA)}));`],
  ['Explicar la selección', `const leaf = await abrir(${JSON.stringify(NOTA)}); await leaf.view.setState({ ...leaf.view.getState(), mode: 'source' }, { history: false }); await w(400); const ed = leaf.view.editor; const n = ed.getValue().split('\\n').findIndex((l) => l.startsWith('CANARIOSELECCION')); ed.setSelection({ line: n, ch: 0 }, { line: n, ch: 30 }); await P.aiOnSelection('explicar');`],
  ['Ingerir en la wiki', `await abrir(${JSON.stringify(NOTA)}); await P.ingestToWiki(f(${JSON.stringify(NOTA)}));`],
  ['Sugerencia de la bandeja', `await P.inboxSuggest(f('00 Bandeja/Canario bandeja.md'));`],
  ['Notas relacionadas de una nota privada', `await P.relatedTo(f(${JSON.stringify(NOTA)}), 3);`],
  ['Preguntar al vault', `await P.askVault('canario');`],
  ['Preguntar a la wiki', `await P.askWiki('canario wiki');`],
];
const correr = async (etiqueta) => {
  pedidos = [];
  const salida = [];
  for (const [nombre, cod] of COMANDOS) {
    paso = nombre;
    const antes = pedidos.length;
    let error = '';
    try {
      error = await ev(`${AYUDA} try { ${cod} await w(150); document.querySelectorAll('.modal-container .modal-close-button').forEach((x) => x.click()); return ''; } catch (e) { document.querySelectorAll('.modal-container .modal-close-button').forEach((x) => x.click()); return String(e.message || e).slice(0, 110); }`);
    } catch (e) { error = 'EXC ' + e.message.slice(0, 120); }
    salida.push({ nombre, pedidos: pedidos.length - antes, error });
  }
  const todo = pedidos.map((p) => p.body).join('\n');
  const hallados = CANARIOS.filter((c) => todo.includes(c));
  console.log(`\n── ${etiqueta}: ${pedidos.length} pedidos al servidor`);
  return { salida, todo, hallados };
};
const R = [];
const caso = (n, ok, det = '') => { R.push(ok); console.log(`${ok ? 'OK   ' : 'FALLA'} ${n}${det ? ' · ' + String(det).slice(0, 300) : ''}`); };

(async () => {
  await new Promise((r) => srv.listen(PUERTO, '127.0.0.1', r));
  await new Promise((r) => srvB.listen(PUERTO + 1, '127.0.0.1', r));
  await conectar();
  const previaPriv = await ev(`return app.loadLocalStorage('raiz-privacidad');`);
  // Notas de prueba y la IA apuntando al servidor falso, solo en memoria
  const creadas = await ev(`${AYUDA} const NOTAS = ${JSON.stringify(NOTAS)}; const hechas = [];
    for (const [p, t] of Object.entries(NOTAS)) { if (f(p)) throw new Error('ya existe ' + p); await P.ensureFolder(p.split('/').slice(0, -1).join('/')); await app.vault.create(p, t); hechas.push(p); }
    window.__wikiAntes = new Set(app.vault.getFiles().filter((x) => x.path.startsWith('13 Wiki/') && !(x.path in NOTAS)).map((x) => x.path));
    await w(2500);
    window.__aiPrevia = JSON.parse(JSON.stringify(P.settings.ai));
    P.settings.ai = { ...P.settings.ai, provider: 'custom', embedVia: 'provider', configured: true, providers: { ...P.settings.ai.providers, custom: { baseUrl: 'http://127.0.0.1:${PUERTO}/v1', fast: 'f', deep: 'd', embed: 'e' } } };
    return { hechas: hechas.length, privada: P.isPrivate(f(${JSON.stringify(DIA)})), nivel: P.destinoChat().nivel, nivelDia: P.levelOf(f(${JSON.stringify(DIA)})) };`);
  caso('Preparación: notas de prueba, destino intermedio', creadas.hechas === Object.keys(NOTAS).length && creadas.privada && creadas.nivel === 'puente' && creadas.nivelDia === 'daily', JSON.stringify(creadas));

  // A. Lo normal: sin confiar en ese destino
  await ev(`app.saveLocalStorage('raiz-privacidad', null); return 1;`);
  const a = await correr('A. Sin confianza (lo normal)');
  caso('A. Ningún texto de una nota privada salió', !a.hallados.length, `salieron: ${a.hallados.join(', ')}`);
  caso('A. Lo público sí salió: los comandos funcionaron de verdad', a.todo.includes('PUBLICODIA') && a.todo.includes('PUBLICONOTA'));
  for (const fila of a.salida) console.log(`   ${String(fila.pedidos).padStart(3)} pedidos · ${fila.nombre}${fila.error ? ` → ${fila.error}` : ''}`);
  const bloqueados = a.salida.filter((x) => /es privada/.test(x.error)).map((x) => x.nombre);
  caso('A. Sobre una nota privada, el comando lo explica en vez de fallar callado', bloqueados.length >= 8, bloqueados.join(', '));

  // B. Control positivo: confiando en ese destino, TIENEN que aparecer
  await ev(`for (const f of app.vault.getMarkdownFiles()) { if (f.path.startsWith('13 Wiki/') && /^Resumen - |Prueba canario/.test(f.basename) && !window.__wikiAntes.has(f.path)) await app.vault.delete(f, true); } app.plugins.plugins.raiz.guardarPrivacidad({ limite: 'todo', confiables: ['127.0.0.1'] }); return 1;`);
  const b = await correr('B. Confiando en ese destino (control positivo)');
  const faltan = CANARIOS.filter((c) => !b.hallados.includes(c));
  caso('B. Los textos privados aparecen: la prueba sí detecta fugas', !faltan.length, faltan.length ? `no aparecieron: ${faltan.join(', ')}` : `los ${CANARIOS.length}`);
  for (const fila of b.salida.filter((x) => x.error)) console.log(`   aviso en ${fila.nombre} → ${fila.error}`);

  // C. Límite: solo este equipo (sin excepciones, aunque confíes)
  await ev(`app.plugins.plugins.raiz.guardarPrivacidad({ limite: 'equipo', confiables: ['127.0.0.1'] }); return 1;`);
  const c = await correr('C. Límite: solo este equipo');
  caso('C. Solo este equipo: el servidor no recibió absolutamente nada', c.salida.every((x) => x.pedidos === 0) && !pedidos.length, `${pedidos.length} pedidos`);
  const barraC = await ev(`await app.plugins.plugins.raiz.checkAI(false); return document.querySelector('.status-bar-item.raiz-status').innerText;`);
  caso('C. La barra dice bloqueada', /bloqueada$/.test(barraC), barraC);

  // D. Límite: solo mi red
  await ev(`app.plugins.plugins.raiz.guardarPrivacidad({ limite: 'red', confiables: [] }); return 1;`);
  const d = await correr('D. Límite: solo mi red, sin confiar en el programa intermedio');
  caso('D. Solo mi red: un programa intermedio no recibe nada si no confías', !pedidos.length, `${pedidos.length} pedidos`);

  // G. Combinar: la nube (falsa) como principal y otra IA, en este equipo, solo para lo privado
  await ev(`const P = app.plugins.plugins.raiz; app.saveLocalStorage('raiz-privacidad', null); for (const f of app.vault.getMarkdownFiles()) { if (f.path.startsWith('13 Wiki/') && /^Resumen - /.test(f.basename) && !window.__wikiAntes.has(f.path)) await app.vault.delete(f, true); } P.settings.ai.providers.lmstudio = { baseUrl: 'http://127.0.0.1:${PUERTO + 1}/v1', fast: 'lf', deep: 'ld' }; P.settings.ai.rutas = { privadas: { ia: 'lmstudio' } }; return 1;`);
  pedidosB = [];
  const g = await correr('G. Nube principal, privadas en otra IA de este equipo');
  const todoB = pedidosB.map((p) => p.body).join('\n');
  const aB = ['CANARIODIA', 'CANARIONOTA', 'CANARIOSELECCION', 'CANARIOBANDEJA'].filter((x) => !todoB.includes(x));
  caso('G. La nube no recibió nada privado', !g.hallados.length, `salieron: ${g.hallados.join(', ')}`);
  caso('G. La IA de las privadas sí las recibió', !aB.length, aB.length ? `no le llegaron: ${aB.join(', ')}` : `${pedidosB.length} pedidos`);
  caso('G. Lo público siguió en la nube', g.todo.includes('PUBLICODIA') && !todoB.includes('PUBLICODIA'));
  const pagina = await ev(`const f = app.vault.getMarkdownFiles().find((x) => x.path.startsWith('13 Wiki/Resúmenes/') && /Canario privado/.test(x.basename)); return f ? await app.vault.read(f) : '';`);
  caso('G. Ingerir una nota privada deja un resumen privado', /^---\\nprivado: true/.test(pagina) || /privado: true/.test(pagina.slice(0, 60)), pagina.slice(0, 80));
  await ev(`await new Promise((r) => setTimeout(r, 800)); return 1;`);
  const bG = await new Promise((ok) => require('child_process').execFile(process.execPath, [`${RZ}/boveda.js`, 'esqueleto', 'Resumen - Canario privado'], { encoding: 'utf8', env: { ...process.env, RAIZ_BOVEDA_DATOS: path.join(TMP, 'canario-datos') } }, (e, o) => ok(String(o))));
  caso('G. boveda no entrega ese resumen', /privada/.test(bG), bG.slice(0, 120));
  await ev(`const P = app.plugins.plugins.raiz; P.settings.ai.rutas = { fast: { ia: 'lmstudio' } }; return 1;`);
  pedidos = [];
  pedidosB = [];
  await ev(`const P = app.plugins.plugins.raiz; await P.chat({ prompt: 'uno', tier: 'fast' }); await P.chat({ prompt: 'dos', tier: 'deep' }); return 1;`);
  caso('G. Rápido en una IA y profundo en otra', pedidosB.length === 1 && pedidos.length === 1 && pedidosB[0].body.includes('uno') && pedidos[0].body.includes('dos'), `${pedidosB.length}/${pedidos.length}`);

  // E. Lo que se les entrega a los agentes
  await ev(`const P = app.plugins.plugins.raiz; P.settings.ai = window.__aiPrevia; app.saveLocalStorage('raiz-privacidad', null); await P.exportWikiData(); await P.writeWikiIndex(); await new Promise((r) => setTimeout(r, 1000)); return 1;`);
  const csv = fs.readFileSync(`${VAULT}/13 Wiki/Datos/diario.csv`, 'utf8');
  caso('E. El CSV para agentes no trae días privados', !csv.includes('77.77') && !csv.includes('CANARIO') && !csv.includes('2026-10-23') && csv.includes('2026-10-19'), csv.split('\n').length + ' filas');
  caso('E. El Índice de la wiki no trae páginas privadas', !fs.readFileSync(`${VAULT}/13 Wiki/Índice.md`, 'utf8').includes('CANARIO'));
  const bov = (...x) => { try { return execFileSync(process.execPath, [`${RZ}/boveda.js`, ...x], { encoding: 'utf8', env: { ...process.env, RAIZ_BOVEDA_DATOS: path.join(TMP, 'canario-datos') } }); } catch (e) { return String(e.stdout); } };
  const b1 = bov('buscar', 'CANARIONOTA CANARIODIA CANARIOWIKI', '--modo', 'palabras');
  const b2 = bov('datos', '--desde', '2026-10-23', '--hasta', '2026-10-23');
  caso('E. boveda buscar no encuentra lo privado', /^Sin resultados/.test(b1.trim()), b1.slice(0, 200));
  const b3 = bov('buscar', 'PUBLICONOTA', '--modo', 'palabras');
  caso('E. …pero sí lo público (control)', /Publico prueba/.test(b3), b3.slice(0, 160));
  caso('E. boveda datos no trae el día privado', !b2.includes('77.77') && !b2.includes('CANARIO'), b2.slice(0, 160));

  // F. Con IA en este equipo todo sigue funcionando, también con lo privado
  const local = await ev(`${AYUDA} P.settings.ai = window.__aiPrevia; await abrir(${JSON.stringify(DIA)}); const r = await P.qa('¿Qué texto único aparece en la nota?'); return { ok: r?.success, ans: String(r?.answer || r?.error || '').slice(0, 120), nivel: P.destinoChat().nivel, ai: P.aiId() };`);
  caso('F. IA en este equipo: las notas privadas se siguen usando', local.ai === 'ollama' && local.nivel === 'equipo' && local.ok === true, JSON.stringify(local));

  // Limpieza dentro de Obsidian
  await ev(`${AYUDA} P.settings.ai = window.__aiPrevia; app.saveLocalStorage('raiz-privacidad', ${JSON.stringify(previaPriv ?? null)}); await app.workspace.openLinkText('00 Dashboard/Inicio.md', '', false); await w(500); for (const p of ${JSON.stringify(Object.keys(NOTAS))}) { if (f(p)) await app.vault.delete(f(p), true); } for (const x of app.vault.getFiles().filter((x) => x.path.startsWith('13 Wiki/') && !window.__wikiAntes.has(x.path) && /Canario|Prueba canario/.test(x.basename))) await app.vault.delete(x, true); await P.exportWikiData(); return 1;`);
  console.log(`\n${R.filter(Boolean).length} OK, ${R.filter((x) => !x).length} FALLA`);
  ws.close();
  srv.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(2); });
