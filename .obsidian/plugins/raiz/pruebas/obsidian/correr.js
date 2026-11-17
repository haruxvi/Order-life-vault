#!/usr/bin/env node
// Pruebas dentro de Obsidian abierto: lo que ves (paneles, botones, ajustes), las notas privadas y la red de verdad.
//
// Antes: abre Obsidian con el puerto de depuración y deja la ventana a la vista (minimizada no dibuja las notas).
//   Windows:  & "$env:LOCALAPPDATA\Programs\Obsidian\Obsidian.exe" --remote-debugging-port=9333
//   macOS:    open -a Obsidian --args --remote-debugging-port=9333
//   Linux:    obsidian --remote-debugging-port=9333
// Después:   node .obsidian/plugins/raiz/pruebas/obsidian/correr.js
//
// Trabajan sobre tu vault: crean notas de prueba en 2031 y 2001, y al final las borran. Antes de empezar guardan
// una foto del vault y de tus ajustes; al terminar restauran lo que generan (Registro, Índice, CSV, memoria de
// agentes, ajustes) y comprueban que ninguna nota tuya quedó distinta. Las que usan una IA real necesitan Ollama.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const cdp = require('./lib/cdp');
const { guardarArchivos, DATOS_PLUGIN } = require('./lib/foto');

const w = (ms) => new Promise((r) => setTimeout(r, ms));
const resultados = [];
const anotar = (suite, ok, nombre, detalle = '') => {
  resultados.push({ suite, ok, nombre });
  if (!ok) console.log(`FALLA [${suite}] ${nombre}${detalle ? ' · ' + String(detalle).slice(0, 240) : ''}`);
};

// ── Foto del vault: cada archivo tuyo con su huella, para ver al final que nada cambió
const FUERA = new Set(['.git', '.trash', 'node_modules', '.obsidian']);
const foto = () => {
  const m = new Map();
  const ver = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!rel && (FUERA.has(e.name) || e.name.startsWith('.'))) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) ver(p, r);
      else {
        const st = fs.statSync(p);
        m.set(r, st.size > 5e6 ? `${st.size}:${st.mtimeMs}` : crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex'));
      }
    }
  };
  ver(cdp.VAULT, '');
  return m;
};
// Lo que las pruebas pueden crear (y por eso se borra al final) y lo que generan (y se restaura tal cual)
const DE_PRUEBA = [
  /^01 Diario\/(2031|2001)\//, /^0[2-4] [^/]+\/2031\//, /^05 Anual\/2031\.md$/, /\.sync-conflict-/,
  /^01 Diario\/2026\/10-octubre\/2026-10-23-viernes\.md$/, /^12 Conocimiento\/(Canario privado|Publico prueba)\.md$/,
  /^00 Bandeja\/Canario bandeja\.md$/, /^14 Proyectos\/Prueba batería\.md$/, /^08 Académico\/Estudio\/(Clase prueba batería|Prueba subpágina)\.md$/,
  /^13 Wiki\//, /^15 Agentes\//,
];
const GENERADOS = [/^13 Wiki\/(Registro|Índice|Revisión)\.md$/, /^13 Wiki\/Índices\//, /^13 Wiki\/Datos\//, /^15 Agentes\//];

// ── Cada grupo de pruebas
const dentro = async (c, archivo) => {
  // Se evalúa dentro de Obsidian y devuelve líneas "OK   …" / "FALLA …"
  const r = await c.ev(fs.readFileSync(path.join(__dirname, archivo), 'utf8'));
  return Array.isArray(r) ? r : [`FALLA devolvió ${JSON.stringify(r).slice(0, 200)}`];
};
// Sin bloquear: mientras corre, esta conexión sigue haciendo que Obsidian pinte (ver lib/cdp.js)
const afuera = (archivo) => new Promise((ok) => {
  const hijo = spawn(process.execPath, [path.join(__dirname, archivo)], { env: { ...process.env, RAIZ_PRUEBAS_TMP: cdp.TMP } });
  let out = '', err = '';
  hijo.stdout.on('data', (d) => (out += d));
  hijo.stderr.on('data', (d) => (err += d));
  const tope = setTimeout(() => hijo.kill(), 900000);
  hijo.on('close', (codigo) => {
    clearTimeout(tope);
    const lineas = out.split('\n').filter((l) => /^(OK {3}|FALLA)/.test(l));
    if (codigo !== 0 || !lineas.length) lineas.push(`FALLA ${archivo} terminó mal (código ${codigo}): ${(err || out).trim().split('\n').slice(-3).join(' | ')}`);
    ok(lineas);
  });
});
const bateria = async (c) => {
  await c.ev(fs.readFileSync(path.join(__dirname, 'bateria.js'), 'utf8'));
  const t0 = Date.now();
  let visto = 0;
  for (;;) {
    await w(10000);
    const d = await c.ev('return { listo: !!window.__t1, R: (window.__t1p || []).map((x) => ({ caso: x.caso, ok: x.ok, detalle: String(x.detalle).slice(0, 200) })) };');
    if (d.R.length > visto) { process.stdout.write(`   ${d.R.length} casos…\r`); visto = d.R.length; }
    if (d.listo) return d.R.map((x) => `${x.ok ? 'OK   ' : 'FALLA'} ${x.caso}${x.ok ? '' : ' · ' + x.detalle}`);
    if (Date.now() - t0 > 40 * 60000) return [...d.R.map((x) => `${x.ok ? 'OK   ' : 'FALLA'} ${x.caso}`), 'FALLA la batería no terminó en 40 minutos'];
  }
};

(async () => {
  if (!(await cdp.pagina())) {
    console.log(`No encuentro Obsidian con el vault "${cdp.NOMBRE}" en el puerto ${cdp.PUERTO}. Ábrelo como dice el comienzo de este archivo.`);
    process.exit(2);
  }
  let ollama = false;
  try { ollama = (await fetch('http://127.0.0.1:11434/api/version', { signal: AbortSignal.timeout(3000) })).ok; } catch (e) { /* sin Ollama */ }
  const c = await cdp.conectar();
  const visible = await c.ev('return document.visibilityState;');
  if (visible !== 'visible') console.log('Obsidian está minimizado o tapado: mientras corren las pruebas se simula una vista normal (tu ventana no cambia).');

  // Foto de antes: archivos, ajustes de la IA y lo que cada equipo guarda aparte
  const antes = foto();
  // Los datos del plugin (ajustes, índice de notas, registro de uso de la IA, boveda): se dejan como estaban con
  // el plugin apagado, para que no los vuelva a escribir desde su memoria
  const restaurarDatos = guardarArchivos(cdp.RZ, DATOS_PLUGIN);
  const huellasAntes = Object.fromEntries(['vectores.json', 'consumo.jsonl', '.boveda-medicion.jsonl'].map((n) => { const p = path.join(cdp.RZ, n); return [n, fs.existsSync(p) ? crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex') : 'no existe']; }));
  const volverAlInicio = async () => {
    await c.ev("await app.plugins.disablePlugin('raiz'); return 1;");
    restaurarDatos();
    await c.ev("await app.plugins.enablePlugin('raiz'); await new Promise((r) => setTimeout(r, 2500)); return 1;");
  };
  const contenidoAntes = new Map([...antes.keys()].filter((k) => GENERADOS.some((g) => g.test(k))).map((k) => [k, fs.readFileSync(path.join(cdp.VAULT, k))]));
  const ajustesAntes = await c.ev(`const P = app.plugins.plugins.raiz; const ls = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/raiz-/.test(k)) ls[k] = localStorage.getItem(k); } return { ai: JSON.stringify(P.settings.ai), privacidad: app.loadLocalStorage('raiz-privacidad') ?? null, ls };`);

  const grupos = [
    ['Batería general', () => bateria(c)],
    ['Guía homelab y Syncthing', () => dentro(c, 'homelab.js')],
    ['Proyectos y agentes', () => afuera('proyectos.js')],
    ['Usar y dejar una IA', () => afuera('usar-ia.js'), true],
    ['Barra y ajustes de la IA', () => dentro(c, 'barra-ia.js'), true],
    ['Combinar IAs', () => dentro(c, 'combinar-ias.js'), true],
    ['Canario de notas privadas', () => afuera('canario.js'), true],
    ['Errores de red reales', () => afuera('red-real.js'), true],
    ['Estudio al estilo Notion (≈280 páginas)', () => afuera('estudio-grande.js')],
  ];
  // node correr.js proyectos red-real → solo esos grupos (por el nombre de su archivo)
  const solo = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  for (const [nombre, correr, conIA] of grupos) {
    if (solo.length && !solo.some((s) => String(correr).includes(s))) continue;
    if (conIA && !ollama) { console.log(`SALTADA ${nombre}: necesita Ollama en este equipo`); continue; }
    const t0 = Date.now();
    let lineas;
    try { lineas = await correr(); } catch (e) { lineas = [`FALLA se cortó: ${String(e.message).slice(0, 200)}`]; }
    for (const l of lineas) anotar(nombre, l.startsWith('OK'), l.replace(/^(OK {3}|FALLA) ?/, ''));
    const mal = lineas.filter((l) => !l.startsWith('OK')).length;
    console.log(`${mal ? 'FALLA ' : 'OK    '} ${nombre}: ${lineas.length - mal} bien, ${mal} mal (${Math.round((Date.now() - t0) / 1000)} s)`);
    // Entre grupos, cada uno parte como estaba todo antes: ajustes de este equipo, datos del plugin y sin ventanas abiertas
    await c.ev(`app.saveLocalStorage('raiz-privacidad', ${JSON.stringify(ajustesAntes.privacidad)}); const ls = ${JSON.stringify(ajustesAntes.ls)}; for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (/raiz-/.test(k) && !(k in ls)) localStorage.removeItem(k); } for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); document.querySelectorAll('.modal-container').forEach((m) => (m.querySelector('.modal-close-x, .modal-close-button') || m.querySelector('.modal-bg'))?.click()); app.setting?.close?.(); await new Promise((r) => setTimeout(r, 400)); return 1;`);
    await volverAlInicio();
  }

  // ── Limpieza: borrar lo que crearon las pruebas, restaurar lo generado y ajustes
  await c.ev("await app.workspace.openLinkText('00 Dashboard/Inicio.md', '', false); return 1;");
  await w(1500);
  const despues = foto();
  const nuevos = [...despues.keys()].filter((k) => !antes.has(k));
  const borrar = nuevos.filter((k) => DE_PRUEBA.some((g) => g.test(k)));
  await c.ev(`for (const p of ${JSON.stringify(borrar)}) { const x = app.vault.getAbstractFileByPath(p); if (x) await app.vault.delete(x, true); }
    for (const d of ['01 Diario/2031', '01 Diario/2001', '02 Semanal/2031', '03 Mensual/2031', '04 Trimestral/2031']) { const x = app.vault.getAbstractFileByPath(d); if (x && !x.children?.length) await app.vault.delete(x, true); }
    return 1;`);
  for (const [k, buf] of contenidoAntes) fs.writeFileSync(path.join(cdp.VAULT, k), buf);
  await c.ev(`app.saveLocalStorage('raiz-privacidad', ${JSON.stringify(ajustesAntes.privacidad)});
    const ls = ${JSON.stringify(ajustesAntes.ls)}; for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (/raiz-/.test(k) && !(k in ls)) localStorage.removeItem(k); } for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
    return 1;`);
  await volverAlInicio();
  await c.ev('await app.plugins.plugins.raiz.checkAI(false); return 1;');
  await w(1500);
  const huella = (n) => { const p = path.join(cdp.RZ, n); return fs.existsSync(p) ? crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex') : 'no existe'; };
  const datosDistintos = ['vectores.json', 'consumo.jsonl', '.boveda-medicion.jsonl'].filter((n) => huella(n) !== huellasAntes[n]);

  // ── ¿Quedó todo como estaba?
  const final = foto();
  const sobran = [...final.keys()].filter((k) => !antes.has(k));
  const faltan = [...antes.keys()].filter((k) => !final.has(k));
  const cambiados = [...antes.keys()].filter((k) => final.has(k) && final.get(k) !== antes.get(k));
  anotar('Limpieza', !sobran.length, 'No quedó ninguna nota de prueba', sobran.slice(0, 6).join(', '));
  anotar('Limpieza', !faltan.length, 'No falta ninguna nota tuya', faltan.slice(0, 6).join(', '));
  anotar('Limpieza', !cambiados.length, 'Ninguna nota tuya quedó distinta', cambiados.slice(0, 6).join(', '));
  const ajustesFin = await c.ev(`return { ai: JSON.stringify(app.plugins.plugins.raiz.settings.ai), privacidad: app.loadLocalStorage('raiz-privacidad') ?? null };`);
  anotar('Limpieza', ajustesFin.ai === ajustesAntes.ai && JSON.stringify(ajustesFin.privacidad) === JSON.stringify(ajustesAntes.privacidad), 'Tus ajustes de IA y privacidad quedaron como estaban');
  anotar('Limpieza', !datosDistintos.length, 'Tu índice de notas y tus registros de uso quedaron como estaban', datosDistintos.join(', '));
  await c.cerrar();

  const ok = resultados.filter((r) => r.ok).length;
  console.log(`\n${ok} OK, ${resultados.length - ok} FALLA`);
  process.exit(resultados.length - ok ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
