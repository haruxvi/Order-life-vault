// Paneles y botones de Proyectos y Agentes en Obsidian, con un "agente" que escribe por la terminal como lo haría uno real.
const fs = require('fs');
const { execFileSync } = require('child_process');
const { VAULT, NOMBRE, RZ, TMP } = require('./lib/cdp');
const path = require('path');
const BOV = RZ + '/boveda.js';
const agente = (...a) => { try { return execFileSync(process.execPath, [BOV, ...a], { encoding: 'utf8', cwd: TMP }).trim(); } catch (e) { return String(e.stdout || e.message).trim(); } }; // desde otra carpeta, como un agente en su repo
const R = [];
const caso = (n, ok, det = '') => { R.push(ok); console.log(`${ok ? 'OK   ' : 'FALLA'} ${n}${det ? ' · ' + String(det).slice(0, 260) : ''}`); };
const w = (ms) => new Promise((r) => setTimeout(r, ms));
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
// Abre en modo lectura y espera (bajando de a poco, como harías tú) a que el panel esté dibujado
const PREVIEW = `const abrir = async (p, listo = () => true) => { const leaf = app.workspace.getLeaf(false); await leaf.openFile(app.vault.getAbstractFileByPath(p)); await new Promise((r) => setTimeout(r, 400)); if (leaf.view.getMode() !== 'preview') await leaf.view.setState({ ...leaf.view.getState(), mode: 'preview' }, { history: false }); const v = leaf.view.containerEl.querySelector('.markdown-reading-view'); const sc = leaf.view.containerEl.querySelector('.markdown-preview-view'); for (let k = 0; k < 100 && !listo(v); k++) await new Promise((r) => setTimeout(r, 100)); await new Promise((r) => setTimeout(r, 300)); return v; };`;

(async () => {
  await conectar();
  await ev(`window.__err4 = []; if (!window.__err4o) { window.__err4o = console.error; console.error = (...a) => (window.__err4.push(a.map((x) => (x && x.stack) || String(x)).join(' ').slice(0, 300)), window.__err4o.apply(console, a)); } return 1;`);

  // 1. Panel de agentes vacío
  let r = await ev(`${PREVIEW} const v = await abrir('15 Agentes/Agentes.md', (x) => x.querySelector('.raiz-agentes .raiz-kpi')); const b = v.querySelector('.raiz-agentes'); return { hay: !!b, kpis: b ? b.querySelectorAll('.raiz-kpi').length : 0, texto: b ? b.innerText.slice(0, 400) : '' };`);
  caso('Panel de agentes se dibuja (vacío)', r.hay && r.kpis === 4 && /Todavía no hay ejecuciones/.test(r.texto), JSON.stringify(r).slice(0, 200));

  // 2. Panel de proyectos: botón y base
  r = await ev(`${PREVIEW} const v = await abrir('14 Proyectos/Proyectos.md', (x) => x.querySelector('.raiz-botones button') && x.querySelector('.bases-toolbar-result-count')); return { boton: [...v.querySelectorAll('.raiz-botones button')].map((b) => b.innerText.trim()), icono: !!v.querySelector('.raiz-botones button svg'), base: !!v.querySelector('.bases-view, .block-language-base, [class*="bases"]'), errores: [...v.querySelectorAll('.bases-error, .raiz-error, .mb-error')].filter((e) => e.offsetParent && e.innerText.trim()).length };`);
  caso('Panel de proyectos: botón Nuevo proyecto con ícono y tabla', r.boton.includes('Nuevo proyecto') && r.icono && r.base && !r.errores, JSON.stringify(r));

  // 3. El botón abre el formulario
  r = await ev(`const b = [...document.querySelectorAll('.markdown-reading-view .raiz-botones button')].find((x) => /Nuevo proyecto/.test(x.innerText)); if (!b) return 'no está el botón'; b.click(); await new Promise((r) => setTimeout(r, 800)); const m = document.querySelector('.modal-container .raiz-form'); const t = m ? m.innerText.slice(0, 200) : ''; document.querySelectorAll('.modal-container').forEach((x) => (x.querySelector('.modal-close-x, .modal-close-button') || x.querySelector('.modal-bg'))?.click()); return t;`);
  caso('El botón abre el formulario de proyecto', /Nuevo proyecto/.test(r) && /Repositorio/.test(r) && /Tecnologías/.test(r), r);

  // 4. Crear un proyecto desde Obsidian (lo que hace el formulario al aceptar)
  r = await ev(`const P = app.plugins.plugins.raiz; const old = app.vault.getAbstractFileByPath('14 Proyectos/Prueba batería.md'); if (old) await app.vault.delete(old, true); const f = await P.createNote(P.settings.folders.projects, 'Prueba batería', P.projectTemplate({ nombre: 'Prueba batería', resumen: 'Proyecto de prueba de la batería', repo: 'C:/dev/prueba', stack: 'Node, Obsidian', estado: 'activo' })); await new Promise((r) => setTimeout(r, 1500)); return f.path;`);
  caso('Nuevo proyecto creado desde Obsidian', r === '14 Proyectos/Prueba batería.md', r);
  r = agente('proyecto', 'ver', 'Prueba batería');
  caso('Un agente lo ve desde otra carpeta (boveda encuentra el vault sola)', /Proyecto Prueba batería \(activo\) · repo: C:\/dev\/prueba · Node, Obsidian/.test(r), r);
  r = agente('reemplazar', 'Prueba batería', 'Estado actual', 'La batería creó el proyecto y un agente dejó este estado.');
  const r2 = agente('agregar', 'Prueba batería', 'Decisiones', '- 2026-10-27: probar todo antes de subir.');
  caso('El agente escribe Estado actual y Decisiones', /Listo/.test(r) && /Listo/.test(r2), r + ' | ' + r2);

  // 5. La nota del proyecto en Obsidian: botón de instrucciones y lo que escribió el agente
  r = await ev(`${PREVIEW} const v = await abrir('14 Proyectos/Prueba batería.md', (x) => x.querySelector('.raiz-botones button') && /un agente dejó este estado/.test(x.innerText)); return { botones: [...v.querySelectorAll('.raiz-botones button')].map((b) => b.innerText.trim()), estado: /un agente dejó este estado/.test(v.innerText), decision: /probar todo antes de subir/.test(v.innerText) };`);
  caso('La nota muestra el botón de instrucciones y lo que escribió el agente', r.botones.includes('Instrucciones para tu agente') && r.estado && r.decision, JSON.stringify(r));
  r = await ev(`const b = [...document.querySelectorAll('.markdown-reading-view .raiz-botones button')].find((x) => /Instrucciones/.test(x.innerText)); b?.click(); await new Promise((r) => setTimeout(r, 800)); const t = await app.plugins.plugins.raiz.copyAgentSnippet(); let porta = ''; try { porta = await navigator.clipboard.readText(); } catch (e) { porta = '(no pude leer el portapapeles: ' + e.message + ')'; } return { t, porta: porta.slice(0, 80) };`);
  caso('Instrucciones para tu agente: nombre del proyecto y ruta real de boveda', /--proyecto "Prueba batería"/.test(r.t) && r.t.includes(BOV), r.t.split('\n')[2]);
  caso('…y quedaron en el portapapeles', /Memoria del proyecto/.test(r.porta), r.porta);
  const orden = (r.t.match(/`(node "[^`]+memoria contexto[^`]+)`/) || [])[1];
  if (orden) {
    const out = require('child_process').execSync(orden.replace('<lo que vas a hacer>', 'seguir con la batería'), { encoding: 'utf8', cwd: TMP });
    caso('La orden copiada funciona tal cual en una terminal', /Proyecto Prueba batería/.test(out) && /un agente dejó este estado/.test(out), out.split('\n')[0]);
  } else caso('La orden copiada funciona tal cual en una terminal', false, 'no encontré la orden');

  // 6. Panel de agentes en vivo: una ejecución en curso que se refresca sola
  r = agente('ejecucion', 'iniciar', 'Prueba de la batería: panel en vivo', '--tope', '1', '--plazo', '23:59', '--agentes', 'grok-bot,opus', '--proyecto', 'Prueba batería');
  const id = (r.match(/Ejecución (\S+) iniciada/) || [])[1];
  caso('Ejecución iniciada por terminal', !!id, r.split('\n')[0]);
  agente('ejecucion', 'evento', id, 'grok-bot', 'tool_call', 'x.stream_search earnings apps → 214 posts', '--costo', '0.2');
  await w(1200);
  r = await ev(`${PREVIEW} const v = await abrir('15 Agentes/Agentes.md', (x) => x.querySelector('.raiz-agentes .raiz-kpi')); const b = v.querySelector('.raiz-agentes'); return { texto: b.innerText, barra: b.querySelector('.raiz-ag-barra-in')?.style.width };`);
  caso('El panel muestra la ejecución en curso con su barra de gasto', /1 en curso/.test(r.texto) && /En curso: Prueba de la batería/.test(r.texto) && /214 posts/.test(r.texto) && r.barra === '20%', `barra ${r.barra}`);
  agente('ejecucion', 'evento', id, 'opus', 'decision', 'evento nuevo que debe aparecer solo', '--costo', '0.65');
  await w(6500);
  r = await ev(`const b = document.querySelector('.markdown-reading-view .raiz-agentes'); return { texto: b.innerText, alto: !!b.querySelector('.raiz-ag-barra-in.is-alto'), barra: b.querySelector('.raiz-ag-barra-in')?.style.width };`);
  caso('El panel se refresca solo (sin tocar nada) y avisa al pasar el 80 %', /evento nuevo que debe aparecer solo/.test(r.texto) && r.alto && r.barra === '85%', `barra ${r.barra} · alto ${r.alto}`);
  agente('memoria', 'guardar', 'procedimiento', 'Antes de subir, correr la batería completa en Obsidian.', '--proyecto', 'Prueba batería', '--agente', 'opus');
  r = agente('ejecucion', 'cerrar', id, 'hecha', 'La batería probó el panel en vivo.');
  caso('Ejecución cerrada por terminal', /cerrada \(hecha\)/.test(r), r.split('.')[0]);
  await w(6500);
  r = await ev(`const b = document.querySelector('.markdown-reading-view .raiz-agentes'); return b.innerText;`);
  caso('Al cerrarla pasa a Últimas ejecuciones y aparece lo recordado', /ninguna en curso/.test(r) && /Últimas ejecuciones/.test(r) && /hecha/.test(r) && /Antes de subir, correr la batería/.test(r), r.slice(0, 300));
  r = await ev(`const t = document.querySelector('.markdown-reading-view .raiz-agentes'); await new Promise((r) => setTimeout(r, 6000)); return t.isConnected;`);
  r = await ev(`const a = [...document.querySelectorAll('.markdown-reading-view .raiz-agentes a.internal-link')]; return a.map((x) => x.getAttribute('data-href'));`);
  caso('La tabla enlaza a la nota de la ejecución', r.some((h) => h.includes(id)), r.join(', '));

  // 7. Sin errores de Raíz en la consola
  r = await ev(`return window.__err4.filter((x) => /raiz|Raíz|agentes|proyect/i.test(x));`);
  caso('Sin errores de Raíz en la consola', !r.length, r.join(' | '));
  console.log(`\n${R.filter(Boolean).length} OK, ${R.filter((x) => !x).length} FALLA · ejecución de prueba: ${id}`);
  
  ws.close();
})();
