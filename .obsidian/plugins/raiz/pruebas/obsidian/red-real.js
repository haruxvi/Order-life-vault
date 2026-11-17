// Fase 3 dentro de Obsidian: errores de red reales y una IA "en otro equipo" (tu Ollama real detrás de un intermediario local).
const http = require('http');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { RZ, NOMBRE, TMP, conectar: conectarCdp } = require('./lib/cdp');
const path = require('path');
const LOCAL = `${RZ}/.boveda-local.json`;
const URL_REMOTA = 'http://127.0.0.1.nip.io:18997';
let log = [];
const reenviar = (hostHeader, anotar) => (req, res) => {
  const partes = [];
  req.on('data', (d) => partes.push(d));
  req.on('end', () => {
    if (anotar) log.push(`${req.method} ${req.url}`);
    const op = http.request({ host: '127.0.0.1', port: 11434, path: req.url, method: req.method, headers: { ...req.headers, host: hostHeader } }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    op.on('error', () => { res.writeHead(502); res.end(); });
    op.end(Buffer.concat(partes));
  });
};
const servidores = [
  [18997, reenviar('127.0.0.1:11434', true)],
  [18996, reenviar('mi-pc.tailnet.ts.net', false)],
  [18995, (q, s) => { s.setHeader('Content-Type', 'text/html'); s.end('<html>un router</html>'); }],
  [18994, (q, s) => { s.setHeader('Content-Type', 'application/json'); s.end(q.url.endsWith('version') ? '{"version":"9.9"}' : '{"models":[]}'); }],
  [18993, (q, s) => { if (q.url === '/v1/models') { s.setHeader('Content-Type', 'application/json'); return s.end('{"data":[{"id":"modelo-lan"}]}'); } s.writeHead(404); s.end('{}'); }],
  [18992, (q, s) => { s.writeHead(401); s.end('{}'); }],
].map(([puerto, fn]) => new Promise((ok) => { const v = http.createServer(fn); v.listen(puerto, '127.0.0.1', () => ok(v)); }));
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
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async()=>{ const w = (ms) => new Promise((r) => setTimeout(r, ms)); const P = app.plugins.plugins.raiz; const barra = () => document.querySelector('.status-bar-item.raiz-status').innerText; ${code} })()`, awaitPromise: true, returnByValue: true } }));
});
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const recargar = () => ev(`await app.plugins.disablePlugin('raiz'); await app.plugins.enablePlugin('raiz'); await w(1500); return 1;`);
const R = [];
const caso = (n, ok, det = '') => { R.push(ok); console.log(`${ok ? 'OK   ' : 'FALLA'} ${n}${det ? ' · ' + String(det).slice(0, 240) : ''}`); };
// Sin bloquear: el intermediario corre en este mismo proceso y tiene que poder atender a boveda
const bov = (...x) => new Promise((ok) => require('child_process').execFile(process.execPath, [`${RZ}/boveda.js`, ...x], { encoding: 'utf8' }, (e, out) => ok(String(out || ''))));

(async () => {
  await Promise.all(servidores);
  await conectar();
  const dataAntes = fs.readFileSync(`${RZ}/data.json`, 'utf8');

  // 1. Quien no usa nada de esto
  let r = await ev(`app.setting.open(); app.setting.openTabById('raiz'); await w(900); const d = document.querySelector('.vertical-tab-content .raiz-remoto'); const o = { hay: !!d, abierto: d?.open, dir: P.urlEquipo('ollama'), estado: barra() }; app.setting.close(); return o;`);
  caso('Sin usarla: la sección existe, cerrada', r.hay && r.abierto === false, JSON.stringify(r));
  caso('Sin usarla: ningún archivo nuevo para boveda', !fs.existsSync(LOCAL));
  caso('Sin usarla: la barra igual que siempre', /^✦ IA lista · \S+$/.test(r.estado), r.estado);

  // 2. Probar la conexión: respuestas de red reales
  for (const [nombre, url, tipo, codigo, tope] of [
    ['Una IP sin nadie', 'http://10.255.255.1:11434', 'ollama', 'no_responde', 6500],
    ['Un puerto cerrado', 'http://127.0.0.1:18991', 'ollama', 'rechaza', 6500],
    ['Un nombre que no existe', 'http://no-existe.invalid:11434', 'ollama', 'nombre', 6500],
    ['Tu Ollama real rechazando el Host', 'http://127.0.0.1:18996', 'ollama', 'host', 6500],
    ['Otra cosa en esa dirección', 'http://127.0.0.1:18995', 'ollama', 'no_es', 6500],
    ['Ollama sin modelos', 'http://127.0.0.1:18994', 'ollama', 'sin_modelos', 6500],
    ['Tu Ollama real', 'http://127.0.0.1:11434', 'ollama', 'ok', 6500],
    ['API compatible, sin /v1 en la dirección', 'http://127.0.0.1:18993', 'openai', 'ok', 6500],
    ['API que pide clave', 'http://127.0.0.1:18992', 'openai', 'clave', 6500],
  ]) {
    const x = await ev(`const t0 = Date.now(); const r = await P.probarConexion(${JSON.stringify(url)}, ${JSON.stringify(tipo)}); return { codigo: r.codigo, ms: Date.now() - t0, modelos: r.modelos.length, base: r.base, detalle: r.detalle };`);
    caso(`${nombre} → ${codigo}`, x.codigo === codigo && x.ms <= tope, `dio ${x.codigo} en ${x.ms} ms${x.detalle ? ' · ' + x.detalle : ''}`);
  }

  // 3. Una IA "en otro equipo": el índice automático no sale sin permiso
  await ev(`const f = app.vault.getAbstractFileByPath('12 Conocimiento/Prueba f3.md'); if (f) await app.vault.delete(f, true); await app.vault.create('12 Conocimiento/Prueba f3.md', '# Prueba\\nNota pública nueva para que haya algo que indexar en esta prueba.'); P.guardarUrlEquipo('ollama', ${JSON.stringify(URL_REMOTA)}); await w(500); return 1;`);
  caso('La dirección queda fuera de data.json', !fs.readFileSync(`${RZ}/data.json`, 'utf8').includes('nip.io'));
  caso('boveda la recibe en su archivo local', fs.existsSync(LOCAL) && fs.readFileSync(LOCAL, 'utf8').includes('nip.io'));
  log = [];
  await recargar();
  await dormir(27000);
  caso('Al abrir: pregunta qué modelos hay', log.includes('GET /api/tags'), log.slice(0, 4).join(', '));
  caso('Al abrir: NO envía tus notas al índice', !log.some((l) => l.includes('/api/embed')), `${log.length} pedidos: ${[...new Set(log)].join(', ')}`);
  r = await ev(`await P.checkAI(false); const f = app.vault.getAbstractFileByPath('12 Conocimiento/Prueba f3.md'); let preg = ''; try { await P.askVault('algo'); } catch (e) { preg = e.message; } const rel = await P.relatedTo(f, 3); return { barra: barra(), preg, rel: rel.length, nombre: P.etiquetaIA() };`);
  caso('La barra y el nombre muestran el otro equipo', /· nube$/.test(r.barra) && /nip\.io/.test(r.nombre), `${r.barra} · ${r.nombre}`);
  caso('Preguntar al vault lo explica en vez de enviar', /actívalo/i.test(r.preg) && !log.some((l) => l.includes('/api/embed')), r.preg);
  caso('Notas relacionadas queda vacío', r.rel === 0);
  log = [];
  r = await ev(`const t = await P.chat({ prompt: 'Responde solo con la palabra: listo', maxTokens: 10, temperature: 0 }); return t;`);
  caso('El chat real pasa por el otro equipo', /listo/i.test(r) && log.includes('POST /api/chat'), `${r} · ${log.join(', ')}`);

  // 4. boveda: una consulta de agente va a ese equipo, salvo que el límite lo prohíba
  log = [];
  const con = await bov('buscar', 'nota publica nueva');
  caso('boveda consulta en ese equipo', log.some((l) => l.includes('/api/embed')), `${log.join(', ')} · ${con.split('\n')[0]}`);
  await ev(`P.guardarPrivacidad({ limite: 'equipo' }); await w(400); return 1;`);
  log = [];
  const sal = await bov('buscar', 'nota publica nueva');
  caso('Con "solo este equipo", boveda no sale y busca por palabras', !log.length && /palabras/.test(sal), `${log.length} pedidos`);
  r = await ev(`let m = ''; try { await P.chat({ prompt: 'hola' }); } catch (e) { m = e.message; } const b = (await P.checkAI(false), barra()); P.guardarPrivacidad({ limite: 'todo' }); await w(300); return { m, b };`);
  caso('…y el chat tampoco, con la razón', /límite de privacidad/.test(r.m) && /bloqueada$/.test(r.b), `${r.b} · ${r.m}`);

  // 5. Con permiso, ahora sí
  await ev(`P.guardarPrivacidad({ indiceEn: ['127.0.0.1.nip.io'] }); return 1;`);
  log = [];
  await recargar();
  for (let i = 0; i < 45 && !log.some((l) => l.includes('/api/embed')); i++) await dormir(1000);
  caso('Con tu permiso, el índice automático sí va a ese equipo', log.some((l) => l.includes('/api/embed')), [...new Set(log)].join(', '));
  await dormir(3000);

  // 6. Sin conexión: avisa y no cambia a otra IA
  await ev(`P.guardarPrivacidad({ indiceEn: [] }); P.guardarUrlEquipo('ollama', 'http://10.255.255.1:11434'); return 1;`);
  log = [];
  r = await ev(`const t0 = Date.now(); const c = await P.checkOllama(false); const ms = Date.now() - t0; let m = ''; const t1 = Date.now(); try { await Promise.race([P.chat({ prompt: 'hola' }), w(45000).then(() => { throw new Error('(sigue esperando)'); })]); } catch (e) { m = e.message; } return { ok: c.ok, ms, barra: barra(), m, ms2: Date.now() - t1 };`);
  caso('Revisar la conexión no se cuelga', r.ok === false && r.ms <= 7000, `${r.ms} ms`);
  caso('La barra dice sin conexión', /sin conexión/.test(r.barra), r.barra);
  caso('El chat explica el problema', /no responde/.test(r.m), `${r.m} (${r.ms2} ms)`);
  caso('Nada se fue a otro destino', !log.length, log.join(', '));

  // 7. La pantalla, con clics de verdad
  r = await ev(`P.guardarUrlEquipo('ollama', ''); app.setting.open(); app.setting.openTabById('raiz'); await w(900); const c = document.querySelector('.vertical-tab-content .raiz-remoto'); c.open = true; const entrada = [...c.querySelectorAll('input[type=text]')][0]; entrada.value = 'http://127.0.0.1:11434'; entrada.dispatchEvent(new Event('input', { bubbles: true })); await w(100); [...c.querySelectorAll('button')].find((b) => b.innerText === 'Probar').click(); await w(2500); const d = document.querySelector('.vertical-tab-content .raiz-remoto'); return { ok: d.querySelector('.raiz-remoto-ok')?.innerText, usar: [...d.querySelectorAll('button')].some((b) => b.innerText === 'Usar esta IA'), selects: d.querySelectorAll('select').length };`);
  caso('En ajustes: Probar muestra el resultado y deja elegir modelos', /Conectado/.test(r.ok || '') && r.usar && r.selects >= 3, JSON.stringify(r));
  await ev(`const d = document.querySelector('.vertical-tab-content .raiz-remoto'); const e = [...d.querySelectorAll('input[type=text]')][0]; e.value = 'http://10.255.255.1:11434'; e.dispatchEvent(new Event('input', { bubbles: true })); await w(100); [...d.querySelectorAll('button')].find((b) => b.innerText === 'Probar').click(); await w(6000); return 1;`);
  try { const c = await conectarCdp(); console.log('   captura: ' + await c.captura(path.join(TMP, 'ajustes-red.png'))); await c.cerrar(); } catch (e) { console.log('   (sin captura de pantalla)'); }

  // Dejar todo como estaba
  await ev(`app.setting.close(); await w(300); P.guardarUrlEquipo('ollama', ''); P.guardarUrlEquipo('custom', ''); app.saveLocalStorage('raiz-privacidad', null); await P.escribirLocalBoveda(); await app.workspace.openLinkText('00 Dashboard/Inicio.md', '', false); await w(500); const f = app.vault.getAbstractFileByPath('12 Conocimiento/Prueba f3.md'); if (f) await app.vault.delete(f, true); return 1;`);
  await dormir(800);
  caso('Al quitarla no queda archivo para boveda', !fs.existsSync(LOCAL));
  caso('data.json no guardó ninguna dirección de prueba', !/nip\.io|10\.255\.255\.1/.test(fs.readFileSync(`${RZ}/data.json`, 'utf8')));
  r = await ev(`await P.checkAI(false); return barra();`);
  caso('La barra vuelve a ser la de siempre', /^✦ IA lista · \S+$/.test(r), r);
  console.log(`\n${R.filter(Boolean).length} OK, ${R.filter((x) => !x).length} FALLA`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(2); });
