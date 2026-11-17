// Los botones Usar esta IA y Dejar de usarla, con clics de verdad, para Ollama y para una API compatible con OpenAI.
const http = require('http');
const fs = require('fs');
const { RZ, NOMBRE } = require('./lib/cdp');
const srv = http.createServer((q, s) => {
  s.setHeader('Content-Type', 'application/json');
  // Como una API compatible con OpenAI de verdad: todo vive bajo /v1, sin /v1 no hay nada
  if (!q.url.startsWith('/v1/')) { s.statusCode = 404; return s.end('{"error":"no encontrado"}'); }
  if (q.url.endsWith('/models')) return s.end('{"data":[{"id":"modelo-a"},{"id":"modelo-b"}]}');
  let b = ''; q.on('data', (d) => (b += d));
  q.on('end', () => s.end(JSON.stringify({ choices: [{ message: { content: 'respuesta del servidor falso' } }] })));
});
let ws, sig = 0;
const pend = new Map();
const ev = (code) => new Promise((ok, mal) => {
  const id = ++sig;
  pend.set(id, (d) => (d.result.exceptionDetails ? mal(new Error(d.result.exceptionDetails.exception?.description || d.result.exceptionDetails.text)) : ok(d.result.result.value)));
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async()=>{ const w = (ms) => new Promise((r) => setTimeout(r, ms)); const P = app.plugins.plugins.raiz; const sec = () => document.querySelector('.vertical-tab-content .raiz-remoto'); const boton = (t) => [...sec().querySelectorAll('button')].find((b) => b.innerText === t); ${code} })()`, awaitPromise: true, returnByValue: true } }));
});
const R = [];
const caso = (n, ok, det = '') => { R.push(ok); console.log(`${ok ? 'OK   ' : 'FALLA'} ${n}${det ? ' · ' + String(det).slice(0, 220) : ''}`); };
const data = () => fs.readFileSync(`${RZ}/data.json`, 'utf8');
(async () => {
  await new Promise((r) => srv.listen(18993, '127.0.0.1', r));
  const page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((p) => p.type === 'page' && p.title.includes(NOMBRE));
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); pend.get(d.id)?.(d); };
  const inicial = await ev(`return { p: P.aiId(), f: P.settings.fastModel, d: P.settings.deepModel, c: P.settings.numCtx };`);

  // A. API compatible con OpenAI, en este PC, escribiendo la dirección sin /v1
  let r = await ev(`app.setting.open(); app.setting.openTabById('raiz'); await w(900); sec().open = true;
    const tipo = sec().querySelector('select'); tipo.value = 'openai'; tipo.dispatchEvent(new Event('change', { bubbles: true })); await w(300); sec().open = true;
    const e = sec().querySelector('input[type=text]'); e.value = '127.0.0.1:18993'; e.dispatchEvent(new Event('input', { bubbles: true })); await w(100);
    boton('Probar').click(); await w(1500);
    const ok = sec().querySelector('.raiz-remoto-ok')?.innerText; boton('Usar esta IA').click(); await w(2500);
    return { ok, id: P.aiId(), base: P.aiConf().baseUrl, fast: P.modelFor('fast'), deep: P.modelFor('deep'), url: P.urlEquipo('custom'), etiqueta: P.etiquetaIA(), nivel: P.destinoChat().nivel, ahora: document.querySelector('.vertical-tab-content .raiz-ai-now .setting-item-name')?.innerText };`);
  caso('API compatible: al usarla queda elegida, con /v1 corregido', r.id === 'custom' && r.base === 'http://127.0.0.1:18993/v1' && r.url === r.base && r.fast && r.deep, JSON.stringify(r));
  caso('…el encabezado la nombra', /Tu IA en 127\.0\.0\.1/.test(r.ahora || ''), r.ahora);
  caso('…y el destino sigue siendo honesto', r.nivel === 'puente', r.nivel);
  await new Promise((s) => setTimeout(s, 700));
  caso('…la dirección no quedó en data.json', !data().includes('18993'));
  r = await ev(`app.setting.close(); await w(300); const t = await P.chat({ prompt: 'hola' }); return t;`);
  caso('…y el chat llega a ese servidor', /servidor falso/.test(r), r);
  r = await ev(`app.setting.open(); app.setting.openTabById('raiz'); await w(900); const abierto = sec().open; boton('Dejar de usarla').click(); await w(1500); return { abierto, id: P.aiId(), url: P.urlEquipo('custom'), nivel: P.destinoChat().nivel, barra: document.querySelector('.status-bar-item.raiz-status').innerText };`);
  caso('Dejar de usarla: vuelve a Ollama de este equipo', r.abierto === true && r.id === 'ollama' && !r.url && r.nivel === 'equipo', JSON.stringify(r));

  // B. Ollama, con la dirección completa
  r = await ev(`sec().open = true; const e = sec().querySelector('input[type=text]'); e.value = 'http://127.0.0.1:11434/'; e.dispatchEvent(new Event('input', { bubbles: true })); await w(100); boton('Probar').click(); await w(2000);
    const sel = [...sec().querySelectorAll('select')]; const ok = sec().querySelector('.raiz-remoto-ok')?.innerText; boton('Usar esta IA').click(); await w(2500);
    return { ok, id: P.aiId(), url: P.urlEquipo('ollama'), dir: P.ollamaUrl(), fast: P.modelFor('fast'), nivel: P.destinoChat().nivel, auto: P.indiceAutorizado() };`);
  caso('Ollama: al usarla queda elegida y sin barra final', r.id === 'ollama' && r.url === 'http://127.0.0.1:11434' && r.dir === r.url && r.nivel === 'equipo' && r.auto, JSON.stringify(r));
  r = await ev(`app.setting.close(); await w(300); const t = await P.chat({ prompt: 'Responde solo con la palabra: listo', maxTokens: 10, temperature: 0 }); return t;`);
  caso('…y responde tu IA real', /listo/i.test(r), r);
  r = await ev(`app.setting.open(); app.setting.openTabById('raiz'); await w(900); boton('Dejar de usarla').click(); await w(1500); app.setting.close(); await w(300); return { url: P.urlEquipo('ollama'), dir: P.ollamaUrl(), id: P.aiId() };`);
  caso('Dejar de usarla: se borra la dirección', !r.url && r.dir === 'http://127.0.0.1:11434' && r.id === 'ollama', JSON.stringify(r));
  caso('Ningún archivo queda para boveda', !fs.existsSync(`${RZ}/.boveda-local.json`));
  console.log(`\nAntes: ${JSON.stringify(inicial)}`);
  console.log(`${R.filter(Boolean).length} OK, ${R.filter((x) => !x).length} FALLA`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(2); });
