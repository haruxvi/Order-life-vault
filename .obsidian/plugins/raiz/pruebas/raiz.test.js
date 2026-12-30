// Pruebas del plugin con Obsidian simulado: se carga el main.js de verdad y se comprueba, sin abrir Obsidian, que
// el destino anunciado es el destino real, la regla de privacidad, la IA en otro equipo y la combinación de IAs.
const Module = require('module');
const pedidas = [];
class Base { constructor(app) { this.app = app; } }
class Plugin extends Base { async loadData() { return {}; } async saveData() {} }
const obsidian = {
  Plugin, PluginSettingTab: Base, Modal: Base, FuzzySuggestModal: Base, ItemView: Base, MarkdownRenderChild: Base, Setting: Base, Menu: Base,
  MarkdownView: class {}, MarkdownRenderer: {}, TFile: class {},
  Notice: class { constructor() {} hide() {} setMessage() {} },
  setIcon() {}, getIconIds: () => [], getAllTags: (c) => (c.tags || []).map((t) => t.tag),
  moment: () => ({ format: () => '', toISOString: () => '' }),
  requestUrl: async (r) => {
    pedidas.push(r.url);
    if (global.__resp) return global.__resp(r);
    return { status: 200, text: '{}', json: { choices: [{ message: { content: 'ok' } }], content: [{ type: 'text', text: 'ok' }], message: { content: 'ok' }, data: [{ index: 0, embedding: [1] }], embeddings: [[1]], models: [{ name: 'qwen2.5:3b' }, { name: 'qwen2.5:7b' }] } };
  },
};
const load = Module._load;
Module._load = function (req, ...a) { return req === 'obsidian' ? obsidian : load.call(this, req, ...a); };
const almacen = new Map();
global.window = { localStorage: { getItem: (k) => (almacen.has(k) ? almacen.get(k) : null), setItem: (k, v) => almacen.set(k, v), removeItem: (k) => almacen.delete(k) } };
global.document = { querySelectorAll: () => [] };
const { MAIN: RUTA, BOVEDA, cronometro } = require('./lib/comun');
const Raiz = require(RUTA);
const src = require('fs').readFileSync(RUTA, 'utf8');
const trozo = src.slice(src.indexOf('const NIVELES_DESTINO'), src.indexOf('// ───────────────────────────── Tipografías'));
const { clasificarUrl, esModeloNube, textoDestino, normalizarUrl, mensajeConexion } = new Function(`${trozo}; return { clasificarUrl, esModeloNube, textoDestino, normalizarUrl, mensajeConexion };`)();
const { nivelUrl } = require(BOVEDA);

let bien = 0, mal = 0;
const caso = (n, ok, det = '') => { ok ? bien++ : (mal++, console.log(`FALLA ${n}${det ? ' · ' + det : ''}`)); };

// ── 1. La clasificación, incluidas las direcciones hechas para engañar
const tabla = {
  equipo: ['http://127.0.0.1:11434', 'http://localhost:11434', 'http://LOCALHOST:11434', 'http://127.5.5.5', 'http://[::1]:11434', 'http://[::ffff:127.0.0.1]:11434', 'http://ollama.localhost', 'http://2130706433', 'http://0x7f.0.0.1', 'http://localhost.'],
  vpn: ['http://100.64.0.5:11434', 'http://100.127.255.1', 'https://pc.tailnet-1.ts.net', 'http://pc.tailnet-1.ts.net:11434', 'http://[fd7a:115c:a1e0::1]:11434'],
  lan: ['http://192.168.1.50:11434', 'http://10.0.0.2', 'http://172.16.0.1', 'http://172.31.255.255', 'http://169.254.1.1', 'http://servidor:11434', 'http://servidor.local:11434', 'http://nas.lan', 'http://ia.home.arpa', 'http://[fd00::1]', 'http://[fe80::1]', 'https://192.168.1.50', 'http://0.0.0.0:11434'],
  fuera: ['https://api.openai.com/v1', 'http://8.8.8.8', 'http://172.32.0.1', 'http://172.15.0.1', 'http://100.63.0.1', 'http://100.128.0.1', 'http://192.169.0.1', 'http://11.0.0.1', 'http://127.0.0.1.nip.io', 'http://localhost.evil.com', 'http://192.168.1.1.evil.com', 'http://evil.com/127.0.0.1', 'http://localhost@evil.com', 'http://x.ts.net.evil.com', 'http://evilts.net', 'http://ollama.midominio.com', 'http://[2606:4700::1]', 'ftp://127.0.0.1', 'file:///etc/passwd', '', 'no es una url', 'localhost:11434', '192.168.1.5:11434'],
};
for (const [nivel, urls] of Object.entries(tabla)) for (const u of urls) caso(`${u} → ${nivel}`, clasificarUrl(u).nivel === nivel, `dio ${clasificarUrl(u).nivel}`);
caso('http en la red local va sin cifrar', clasificarUrl('http://192.168.1.50').cifrado === false);
caso('https en la red local va cifrado', clasificarUrl('https://192.168.1.50').cifrado === true);
caso('la VPN cifra aunque la URL diga http', clasificarUrl('http://100.64.0.5').cifrado === true);
for (const m of ['gpt-oss:120b-cloud', 'gemma4:cloud', 'GLM-5.2:Cloud']) caso(`${m} es de la nube`, esModeloNube(m));
for (const m of ['qwen2.5:7b', 'cloudy:3b', 'mi-cloud-model:latest', '', null]) caso(`${m} no es de la nube`, !esModeloNube(m));

(async () => {
  const nuevo = async (conf = {}) => {
    const guardado = new Map();
    const archivos = new Map();
    const p = new Raiz({ vault: { adapter: { append: async () => {}, exists: async (x) => archivos.has(x), write: async (x, v) => archivos.set(x, v), remove: async (x) => archivos.delete(x) } }, secretStorage: { getSecret: () => 'clave-de-prueba' }, loadLocalStorage: (k) => guardado.get(k) || '', saveLocalStorage: (k, v) => (v === null ? guardado.delete(k) : guardado.set(k, v)) });
    p.archivos = archivos;
    p.manifest = { dir: 'x' };
    await p.loadSettings();
    Object.assign(p.settings, conf);
    p.statusEl = { texto: '', atributos: {}, setText(t) { this.texto = t; }, setAttribute(k, v) { this.atributos[k] = v; } };
    return p;
  };
  const conProveedor = async (id, own = {}, extra = {}) => nuevo({ ai: { provider: id, providers: { [id]: own }, embedVia: extra.embedVia || 'ollama' }, ...extra.conf });
  const hostDe = (u) => new URL(u).hostname.replace(/^\[|\]$/g, '');

  // ── 2. Sin configurar nada: lo de siempre, igual que siempre
  let p = await nuevo();
  caso('por defecto el proveedor sigue siendo Ollama', p.aiId() === 'ollama');
  caso('por defecto el destino es este equipo', p.destinoChat().nivel === 'equipo' && p.destinoIndice().nivel === 'equipo');
  await p.checkAI(false);
  caso('por defecto la barra no cambia', p.statusEl.texto === `✦ IA lista · ${p.modelFor('fast')}` || p.statusEl.texto === '✦ IA: faltan modelos', p.statusEl.texto);
  caso('por defecto el consumo sigue siendo local', p.modoConsumo(p.modelFor('fast')) === 'local');

  // ── 3. Cada proveedor: lo anunciado contra la dirección a la que de verdad se llama
  const faltaUrl = { azure: 'https://mio.openai.azure.com/openai/v1', custom: 'https://api.ejemplo.com/v1' };
  const ids = Object.keys((await nuevo()).aiProviders());
  const esperado = { ollama: 'equipo', lmstudio: 'equipo', openclaw: 'puente', custom_cli: 'puente', opencode_cli: 'puente' };
  let probados = 0;
  for (const id of ids) {
    const own = { fast: 'm', deep: 'm', ...(faltaUrl[id] ? { baseUrl: faltaUrl[id] } : {}) };
    p = await conProveedor(id, id === 'ollama' ? {} : own, { conf: id === 'ollama' ? { fastModel: 'qwen2.5:3b', deepModel: 'qwen2.5:7b' } : {} });
    const d = p.destinoChat();
    caso(`${id}: nivel`, d.nivel === (esperado[id] || 'fuera'), `dio ${d.nivel}`);
    caso(`${id}: tiene texto`, textoDestino(d).length > 10 && !/undefined/.test(textoDestino(d)), textoDestino(d));
    if (p.aiConf(id).kind === 'cli') continue;
    pedidas.length = 0;
    await p.chat({ system: 's', prompt: 'x' });
    caso(`${id}: la llamada real va a lo anunciado`, pedidas.length === 1 && hostDe(pedidas[0]) === d.host, `${pedidas[0]} vs ${d.host}`);
    probados++;
  }
  console.log(`   proveedores con llamada real comprobada: ${probados} de ${ids.length} (las CLIs no usan URL)`);

  // ── 4. Ollama apuntando a otros lugares
  for (const [url, nivel, modo, marca] of [
    ['http://192.168.1.50:11434', 'lan', 'red', ' · red local'],
    ['http://100.64.0.5:11434', 'vpn', 'red', ' · VPN'],
    ['https://ollama.midominio.com', 'fuera', 'api', ' · nube'],
  ]) {
    p = await nuevo({ ollamaUrl: url, fastModel: 'qwen2.5:3b', deepModel: 'qwen2.5:7b' });
    pedidas.length = 0;
    await p.chat({ system: 's', prompt: 'x' });
    await p.embedTexts(['x']);
    caso(`Ollama en ${url}: chat e índice van ahí`, pedidas.length === 2 && pedidas.every((u) => u.startsWith(url)), pedidas.join(' '));
    caso(`Ollama en ${url}: nivel`, p.destinoChat().nivel === nivel && p.destinoIndice().nivel === nivel);
    caso(`Ollama en ${url}: consumo`, p.modoConsumo('qwen2.5:3b') === modo, p.modoConsumo('qwen2.5:3b'));
    await p.checkAI(false);
    caso(`Ollama en ${url}: la barra lo dice`, p.statusEl.texto.endsWith(marca) && /Sale de este equipo|Se envía/.test(p.statusEl.atributos['aria-label']), p.statusEl.texto);
  }

  // ── 4b. Ningún nombre promete "local" si la dirección dice otra cosa
  p = await nuevo({ ollamaUrl: 'http://192.168.1.50:11434' });
  caso('Ollama remoto: el nombre no dice local', p.etiquetaIA() === 'Ollama en 192.168.1.50' && !/local|tu PC/i.test(p.etiquetaIA()), p.etiquetaIA());
  p = await nuevo();
  caso('Ollama en este equipo: el nombre de siempre', p.etiquetaIA() === 'Ollama (local, en tu PC)', p.etiquetaIA());
  caso('…y las filas se juntan si van al mismo lugar', p.destinosIA().length === 1 && p.destinosIA()[0][0] === 'Chat e índice');
  p = await conProveedor('lmstudio', { baseUrl: 'http://192.168.1.60:1234/v1' });
  caso('LM Studio remoto: el nombre no dice local', p.etiquetaIA() === 'LM Studio en 192.168.1.60', p.etiquetaIA());
  p = await conProveedor('openai', { fast: 'm', deep: 'm' });
  caso('Un proveedor de internet conserva su nombre', p.etiquetaIA() === 'OpenAI (ChatGPT, GPT)', p.etiquetaIA());

  // ── 5. Combinaciones: cada uso con su destino
  p = await nuevo({ fastModel: 'qwen2.5:3b', deepModel: 'gpt-oss:120b-cloud', modelMode: 'manual' });
  caso('Ollama local con modelo profundo en su nube: dos destinos', p.destinoChat('qwen2.5:3b').nivel === 'equipo' && p.destinoChat('gpt-oss:120b-cloud').nivel === 'fuera');
  caso('…se muestran por separado', p.destinosIA().length === 3 && p.destinosIA()[1][0] === 'Modelo profundo', JSON.stringify(p.destinosIA().map((f) => f[0])));
  await p.checkAI(false);
  caso('…y la barra avisa por el peor de los dos', p.statusEl.texto.endsWith(' · nube'), p.statusEl.texto);
  caso('…el consumo los distingue', p.modoConsumo('gpt-oss:120b-cloud') === 'nube' && p.modoConsumo('qwen2.5:3b') === 'local');
  p = await conProveedor('openai', { fast: 'm', deep: 'm' });
  caso('Chat en la nube e índice en Ollama local', p.destinoChat().nivel === 'fuera' && p.destinoIndice().nivel === 'equipo');
  p = await conProveedor('openai', { fast: 'm', deep: 'm', embed: 'e' }, { embedVia: 'provider' });
  pedidas.length = 0;
  await p.embedTexts(['x']);
  caso('Índice con el proveedor: la llamada real va a lo anunciado', hostDe(pedidas[0]) === p.destinoIndice().host && p.destinoIndice().nivel === 'fuera', pedidas[0]);
  p = await conProveedor('lmstudio', { baseUrl: 'http://192.168.1.60:1234/v1', fast: 'm', deep: 'm' });
  caso('LM Studio en otro equipo no dice "en este equipo"', p.destinoChat().nivel === 'lan');
  p = await conProveedor('custom', { baseUrl: 'http://127.0.0.1:4000/v1', fast: 'm', deep: 'm' });
  caso('Un programa propio en este equipo es intermedio', p.destinoChat().nivel === 'puente');
  caso('…y la barra lo dice', (await p.checkAI(false), p.statusEl.texto.endsWith(' · puente')), p.statusEl.texto);
  p = await conProveedor('openai', { baseUrl: 'http://api.ejemplo.com/v1', fast: 'm', deep: 'm' });
  caso('Internet sin cifrar se avisa', /sin cifrar/.test(textoDestino(p.destinoChat())));

  // ── 5b. La regla de privacidad
  const conPolitica = async (valor, conf) => { const q = await (conf ? conProveedor(conf.id, conf.own) : nuevo()); q.app.loadLocalStorage = (k) => (k === 'raiz-privacidad' ? valor : ''); return q; };
  const nube = { id: 'openai', own: { fast: 'm', deep: 'm' } };
  p = await conPolitica('', nube);
  caso('Por defecto sin límite: la nube sigue funcionando', p.destinoPermitido(p.destinoChat()));
  caso('Por defecto las privadas no van a la nube', !p.recibePrivadas(p.destinoChat()));
  p = await nuevo();
  caso('Por defecto las privadas sí se quedan en este equipo', p.recibePrivadas(p.destinoChat()));
  p = await conPolitica(JSON.stringify({ limite: 'todo', confiables: ['api.openai.com'] }), nube);
  caso('Confiar en un destino lo habilita para privadas', p.recibePrivadas(p.destinoChat()));
  p = await conPolitica(JSON.stringify({ limite: 'equipo', confiables: ['api.openai.com'] }), nube);
  caso('Solo este equipo no admite excepciones', !p.destinoPermitido(p.destinoChat()));
  let frenado = '';
  pedidas.length = 0;
  try { await p.chat({ system: 's', prompt: 'x' }); } catch (e) { frenado = e.message; }
  caso('…y el chat ni siquiera llama', !pedidas.length && /límite de privacidad/.test(frenado), frenado);
  pedidas.length = 0;
  await p.embedTexts(['x']);
  caso('…pero el índice en Ollama local sigue funcionando', pedidas.length === 1 && hostDe(pedidas[0]) === '127.0.0.1', pedidas[0]);
  p = await conProveedor('openai', { fast: 'm', deep: 'm', embed: 'e' }, { embedVia: 'provider' });
  p.app.saveLocalStorage('raiz-privacidad', JSON.stringify({ limite: 'equipo', confiables: [] }));
  frenado = '';
  pedidas.length = 0;
  try { await p.embedTexts(['x']); } catch (e) { frenado = e.message; }
  caso('…y el índice en la nube ni siquiera llama', !pedidas.length && /límite de privacidad/.test(frenado), frenado);
  p = await conPolitica(JSON.stringify({ limite: 'red', confiables: [] }), { id: 'lmstudio', own: { baseUrl: 'http://192.168.1.60:1234/v1' } });
  caso('Solo mi red admite la red local', p.destinoPermitido(p.destinoChat()));
  p = await conPolitica(JSON.stringify({ limite: 'red', confiables: [] }), nube);
  caso('Solo mi red no admite la nube', !p.destinoPermitido(p.destinoChat()));
  p = await conPolitica('{esto no es json', nube);
  caso('Si el ajuste está dañado, se protege de más', p.privacidad().limite === 'equipo' && !p.destinoPermitido(p.destinoChat()));
  p = await conPolitica(JSON.stringify({ limite: 'inventado' }), nube);
  caso('Un límite desconocido también protege de más', p.privacidad().limite === 'equipo');
  p = await nuevo({ fastModel: 'qwen2.5:3b', deepModel: 'gpt-oss:120b-cloud', modelMode: 'manual' });
  caso('Si uno de los dos modelos no puede recibirlas, no se envían', p.destinosDe('chat').some((x) => !p.recibePrivadas(x)));

  // ── 5c. IA en otro equipo
  for (const [a, b] of [['192.168.1.5:11434', 'http://192.168.1.5:11434'], [' http://x:1/ ', 'http://x:1'], ['https://a.ts.net/', 'https://a.ts.net'], ['', '']]) caso(`normalizarUrl(${a})`, normalizarUrl(a) === b, normalizarUrl(a));
  for (const [nivel, urls] of Object.entries(tabla)) for (const u of urls) caso(`boveda clasifica igual: ${u}`, nivelUrl(u) === clasificarUrl(u).nivel, `${nivelUrl(u)} vs ${clasificarUrl(u).nivel}`);
  p = await nuevo();
  p.guardarUrlEquipo('custom', '192.168.1.60:1234/v1');
  const antesData = JSON.stringify(p.settings);
  caso('La dirección queda en este dispositivo', p.urlEquipo('custom') === 'http://192.168.1.60:1234/v1');
  caso('…no en data.json', !JSON.stringify(p.settings).includes('192.168.1.60'));
  caso('…y manda sobre lo guardado', p.aiConf('custom').baseUrl === 'http://192.168.1.60:1234/v1');
  await p.useScanned({ id: 'custom', type: 'red', label: 'x', baseUrl: 'http://192.168.1.60:1234/v1', models: [{ name: 'm' }] }, { fast: 'm', deep: 'm' });
  caso('Elegirla desde el asistente tampoco la escribe en data.json', !JSON.stringify(p.settings).includes('192.168.1.60'));
  caso('El destino y el nombre la muestran', p.destinoChat().nivel === 'lan' && p.etiquetaIA('custom') === 'Tu IA en 192.168.1.60', p.etiquetaIA('custom'));
  p.guardarUrlEquipo('custom', '');
  p = await nuevo();
  caso('Sin dirección remota no se crea ningún archivo para boveda', (await p.escribirLocalBoveda(), p.archivos.size === 0));
  almacen.set('raiz-ollama-url', 'http://100.64.0.5:11434');
  p = await nuevo({ fastModel: 'qwen2.5:3b', deepModel: 'qwen2.5:7b', lowRamDeepModel: 'qwen2.5:3b', lowRamThresholdGB: 12, modelMode: 'auto' });
  p.totalRamGB = () => 8;
  caso('Ollama en otro equipo: mi RAM no elige el modelo', p.modelFor('deep') === 'qwen2.5:7b', p.modelFor('deep'));
  caso('…ni acorta su tiempo en memoria', p.lowRam() === false);
  const grande = p.autoModels({ id: 'ollama', type: 'red', models: [{ name: 'chico:3b', size: 2e9 }, { name: 'enorme:70b', size: 4e10 }] });
  caso('…y el automático puede elegir uno grande', grande.deep === 'enorme:70b', JSON.stringify(grande));
  caso('El índice en otro equipo necesita permiso', p.indiceAutorizado() === false);
  let negado = '';
  pedidas.length = 0;
  try { await p.indexFiles([{ path: 'x.md' }]); } catch (e) { negado = e.message; }
  caso('…sin permiso no se envía nada al indexar', !pedidas.length && /100\.64\.0\.5/.test(negado), negado);
  negado = '';
  try { await p.askVault('algo'); } catch (e) { negado = e.message; }
  caso('…ni al preguntar al vault', !pedidas.length && /actívalo/i.test(negado), negado);
  p.fm = () => ({});
  caso('…y notas relacionadas queda vacío', (await p.relatedTo({ path: 'x.md' }, 3)).length === 0 && !pedidas.length);
  p.guardarPrivacidad({ indiceEn: ['100.64.0.5'] });
  caso('Con permiso, se autoriza', p.indiceAutorizado() === true);
  // Quitar el permiso, o cambiar la dirección, con el índice a medio camino: la tanda siguiente ya no sale
  for (const [nombre, cambiar] of [['quitar el permiso', (q) => q.guardarPrivacidad({ indiceEn: [] })], ['cambiar la dirección', () => almacen.set('raiz-ollama-url', 'http://10.255.255.1:11434')]]) {
    almacen.set('raiz-ollama-url', 'http://100.64.0.5:11434');
    const q = await nuevo({ fastModel: 'qwen2.5:3b', deepModel: 'qwen2.5:7b' });
    q.guardarPrivacidad({ indiceEn: ['100.64.0.5'] });
    q.embedSource = async () => 'texto';
    q.loadVec = async () => ({ items: {} });
    q.saveVecSoon = () => {};
    q.encVec = () => 'v';
    q.indexableFiles = () => [];
    const treinta = [...Array(30)].map((_, i) => ({ path: `n${i}.md`, stat: { mtime: 1 } }));
    pedidas.length = 0;
    let vueltas = 0;
    let corte = '';
    try { await q.indexFiles(treinta, () => { if (++vueltas === 1) cambiar(q); }); } catch (e) { corte = e.message; }
    caso(`Índice a medio camino: ${nombre} detiene el envío`, pedidas.length === 1 && /actívalo/i.test(corte), `${pedidas.length} tandas · ${corte}`);
  }
  almacen.set('raiz-ollama-url', 'http://100.64.0.5:11434');
  p = await nuevo({ fastModel: 'qwen2.5:3b', deepModel: 'qwen2.5:7b' });
  p.guardarPrivacidad({ indiceEn: ['100.64.0.5'] });
  await p.escribirLocalBoveda();
  caso('boveda recibe la dirección en su archivo local', [...p.archivos.values()].some((v) => v.includes('100.64.0.5')));
  almacen.delete('raiz-ollama-url');
  await p.escribirLocalBoveda();
  caso('…y se borra al quitarla', p.archivos.size === 0);
  p = await nuevo();
  caso('En este equipo el índice sigue sin pedir permiso', p.indiceAutorizado() === true);
  p = await conProveedor('openai', { fast: 'm', deep: 'm', embed: 'e' }, { embedVia: 'provider' });
  caso('Un índice en la nube elegido a mano sigue igual que antes', p.indiceAutorizado() === true);

  // ── 5d. Probar una conexión: cada respuesta con su diagnóstico, sin enviar notas
  const conResp = async (fn, url, tipo = 'ollama', key = '') => {
    const q = await nuevo();
    global.__resp = fn;
    pedidas.length = 0;
    const r = await q.probarConexion(url, tipo, key);
    global.__resp = null;
    return { r, urls: pedidas.slice() };
  };
  const json = (o, status = 200) => ({ status, json: o, text: JSON.stringify(o) });
  const sinJson = (status = 200) => ({ status, text: '<html>', get json() { throw new Error('no es json'); } });
  const lanza = (m) => async () => { throw new Error(m); };
  const tablaProbar = [
    ['ok', async (x) => (x.url.endsWith('/api/version') ? json({ version: '0.40.13' }) : json({ models: [{ name: 'a:3b', size: 1 }] })), 'ollama'],
    ['sin_modelos', async (x) => (x.url.endsWith('/api/version') ? json({ version: '1' }) : json({ models: [] })), 'ollama'],
    ['host', async () => json({}, 403), 'ollama'],
    ['no_es', async () => sinJson(), 'ollama'],
    ['no_es', async () => json({ hola: 1 }), 'ollama'],
    ['no_es', async () => json({}, 500), 'ollama'],
    ['rechaza', lanza('net::ERR_CONNECTION_REFUSED'), 'ollama'],
    ['nombre', lanza('net::ERR_NAME_NOT_RESOLVED'), 'ollama'],
    ['certificado', lanza('net::ERR_CERT_AUTHORITY_INVALID'), 'ollama'],
    ['no_responde', lanza('net::ERR_CONNECTION_TIMED_OUT'), 'ollama'],
    ['sin_conexion', lanza('algo raro'), 'ollama'],
    ['ok', async () => json({ data: [{ id: 'm1' }] }), 'openai'],
    ['clave', async () => json({}, 401), 'openai'],
    ['sin_lista', async () => json({}, 404), 'openai'],
    ['no_es', async () => sinJson(), 'openai'],
  ];
  for (const [codigo, fn, tipo] of tablaProbar) {
    const { r, urls } = await conResp(fn, 'http://192.168.1.50:1234', tipo);
    caso(`Probar (${tipo}) → ${codigo}`, r.codigo === codigo, `dio ${r.codigo}`);
    const msg = mensajeConexion(r);
    caso(`…mensaje claro para ${codigo}`, msg.length > 15 && !/undefined/.test(msg), msg);
    caso(`…solo pregunta, no envía nada (${codigo})`, urls.every((u) => /\/api\/version$|\/api\/tags$|\/models$/.test(u)), urls.join(' '));
  }
  let { r: cor } = await conResp(async (x) => (x.url.endsWith('/v1/models') ? json({ data: [{ id: 'm' }] }) : json({}, 404)), 'http://192.168.1.50:1234', 'openai');
  caso('Si falta /v1, lo encuentra solo', cor.base === 'http://192.168.1.50:1234/v1' && cor.ok, cor.base);
  ({ r: cor } = await conResp(async () => json({}), 'no es una direccion', 'ollama'));
  caso('Una dirección inválida no llama a nadie', cor.codigo === 'url' && !pedidas.length, cor.codigo);
  let conKey = null;
  await conResp(async (x) => ((conKey = x.headers), json({ data: [] })), 'http://192.168.1.50:1234/v1', 'openai', 'k123');
  caso('La API key viaja en la cabecera', conKey?.Authorization === 'Bearer k123');

  // ── 5e. Combinar IAs
  const combinada = async (rutas, providers = {}, extra = {}) => {
    const q = await nuevo({ fastModel: 'qwen2.5:3b', deepModel: 'qwen2.5:7b', ai: { provider: extra.principal || 'openai', embedVia: extra.embedVia || 'ollama', rutas, providers: { openai: { fast: 'gpt-r', deep: 'gpt-p' }, lmstudio: { baseUrl: 'http://127.0.0.1:1234/v1', fast: 'lm-r', deep: 'lm-p' }, ...providers } } });
    q.fm = (f) => f.fm || {};
    return q;
  };
  const adonde = async (q, o) => { pedidas.length = 0; await q.chat({ system: 's', prompt: 'x', ...o }); return hostDe(pedidas[0]); };
  // Dos IAs en este mismo equipo: el destino es igual, pero se ve cuál hace qué
  p = await combinada({ deep: { ia: 'lmstudio' } }, {}, { principal: 'ollama' });
  caso('Combinar dos IAs de este equipo: el bloque separa el modelo profundo', p.destinosIA().some(([u, d]) => u === 'Modelo profundo' && d.quien === 'LM Studio') && p.destinosIA().some(([u, d]) => u === 'Modelo rápido' && d.quien === 'Ollama'), JSON.stringify(p.destinosIA().map(([u, d]) => u + ':' + d.quien)));
  const NOTA_P = { basename: 'Secreta', path: 's.md', fm: { privado: true } };
  const NOTA_N = { basename: 'Normal', path: 'n.md', fm: {} };
  p = await combinada({});
  caso('Sin elegir nada: rápido y profundo van a la principal', (await adonde(p, { tier: 'fast' })) === 'api.openai.com' && (await adonde(p, { tier: 'deep' })) === 'api.openai.com');
  caso('Sin elegir nada: los modelos de siempre', p.modelFor('fast') === 'gpt-r' && p.modelFor('deep') === 'gpt-p');
  p = await combinada({ fast: { ia: 'ollama' }, deep: { ia: 'anthropic', modelo: 'claude-x' } }, { anthropic: { fast: 'h', deep: 's' } });
  caso('Rápido en Ollama', (await adonde(p, { tier: 'fast' })) === '127.0.0.1' && p.modelFor('fast') === 'qwen2.5:3b', pedidas[0]);
  caso('Profundo en otro proveedor, con su modelo', (await adonde(p, { tier: 'deep' })) === 'api.anthropic.com' && p.modelFor('deep') === 'claude-x', pedidas[0]);
  caso('Cada uso muestra su destino', p.destinosIA().map((f) => f[0]).join() === 'Modelo rápido,Modelo profundo,Índice de notas', p.destinosIA().map((f) => f[0]).join());
  caso('Ollama solo pide los modelos de los usos que van a Ollama', p.neededModels().join() === 'qwen2.5:3b', p.neededModels().join());
  p.app.saveLocalStorage('raiz-privacidad', JSON.stringify({ limite: 'equipo', confiables: [] }));
  let bloq = '';
  caso('Con límite: lo local sigue', (await adonde(p, { tier: 'fast' })) === '127.0.0.1');
  pedidas.length = 0;
  try { await p.chat({ system: 's', prompt: 'x', tier: 'deep' }); } catch (e) { bloq = e.message; }
  caso('Con límite: lo otro se bloquea sin llamar', !pedidas.length && /límite de privacidad/.test(bloq), bloq);

  p = await combinada({ privadas: { ia: 'ollama' } });
  caso('Nube principal, privadas en Ollama: la nota privada va a Ollama', (await adonde(p, { tier: 'deep', nota: NOTA_P })) === '127.0.0.1', pedidas[0]);
  caso('…con un modelo de Ollama, no el de la nube', pedidas[0].endsWith('/api/chat'));
  caso('…la nota normal sigue en la nube', (await adonde(p, { tier: 'deep', nota: NOTA_N })) === 'api.openai.com');
  caso('…un comando de una sola nota puede leerla', p.privadaPermitida(NOTA_P, 'chat', true) === true);
  caso('…pero un resumen de varias notas la deja fuera', p.privadaPermitida(NOTA_P) === false);
  caso('…se muestra como un destino más', p.destinosIA().some((f) => f[0] === 'Notas privadas' && f[1].nivel === 'equipo'));
  caso('…y Ollama sabe qué modelo necesita', p.neededModels().join() === 'qwen2.5:3b', p.neededModels().join());
  p = await combinada({ privadas: { ia: 'anthropic' } }, { anthropic: { fast: 'h', deep: 's' } });
  caso('Privadas en la nube sin confiar: no se permite', p.privadaPermitida(NOTA_P, 'chat', true) === false);
  bloq = '';
  pedidas.length = 0;
  try { await p.chat({ system: 's', prompt: 'x', nota: NOTA_P }); } catch (e) { bloq = e.message; }
  caso('…y aunque un comando lo intente, chat no llama', !pedidas.length && /es privada/.test(bloq), bloq);
  p.app.saveLocalStorage('raiz-privacidad', JSON.stringify({ limite: 'todo', confiables: ['api.anthropic.com'], indiceEn: [] }));
  caso('…confiando en ese destino, sí', (await adonde(p, { nota: NOTA_P })) === 'api.anthropic.com' && p.privadaPermitida(NOTA_P, 'chat', true));
  caso('…y los resúmenes de varias notas siguen sin incluirla', p.privadaPermitida(NOTA_P) === false);
  p = await combinada({});
  bloq = '';
  pedidas.length = 0;
  try { await p.chat({ system: 's', prompt: 'x', nota: NOTA_P }); } catch (e) { bloq = e.message; }
  caso('Sin IA para privadas: chat tampoco la envía a la nube', !pedidas.length && /es privada/.test(bloq), bloq);

  p = await combinada({ indice: { ia: 'openai', modelo: 'text-emb' } });
  pedidas.length = 0;
  await p.embedTexts(['x']);
  caso('Índice en otro proveedor', hostDe(pedidas[0]) === 'api.openai.com' && p.destinoIndice().nivel === 'fuera' && p.embedModelId() === 'openai:text-emb', p.embedModelId());
  p = await combinada({ indice: { ia: 'ollama', modelo: 'nomic-embed-text' } }, {}, { embedVia: 'provider' });
  pedidas.length = 0;
  await p.embedTexts(['x']);
  caso('Índice en Ollama con otro modelo, aunque antes usara el proveedor', hostDe(pedidas[0]) === '127.0.0.1' && p.embedModelId() === 'nomic-embed-text', p.embedModelId());
  p = await combinada({ indice: { ia: 'lmstudio' } });
  bloq = '';
  try { await p.embedTexts(['x']); } catch (e) { bloq = e.message; }
  caso('Índice sin modelo: lo pide en vez de fallar raro', /modelo de embeddings/.test(bloq), bloq);
  p = await combinada({ fast: { ia: 'inventada' }, indice: { ia: 'inventada' }, privadas: { ia: 'inventada' } });
  caso('Una IA que ya no existe vuelve a la principal', p.rutaDe('fast').id === 'openai' && p.iaIndice() === 'ollama' && p.rutaPrivadas() === null);
  p = await combinada({ fast: { ia: 'ollama' } });
  const filas = [];
  p.app.vault.adapter.append = async (_, v) => filas.push(JSON.parse(v));
  await p.chat({ system: 's', prompt: 'x', tier: 'fast' });
  await p.chat({ system: 's', prompt: 'x', tier: 'deep' });
  caso('El consumo anota la IA que respondió', filas[0]?.proveedor === 'ollama' && filas[0]?.modo === 'local' && filas[1]?.proveedor === 'openai' && filas[1]?.modo === 'api', JSON.stringify(filas.map((f) => [f.proveedor, f.modo])));
  await p.checkAI(false);
  caso('La barra avisa por el destino más lejano', p.statusEl.texto.endsWith(' · nube'), p.statusEl.texto);
  caso('Las disponibles incluyen Ollama y las que tienen clave', p.iasDisponibles().includes('ollama') && p.iasDisponibles().includes('openai'));
  p = await combinada({ fast: { ia: 'claude_cli' } });
  caso('Una suscripción también puede ser un uso', p.destinoChat(p.modelFor('fast'), p.rutaDe('fast').id).nivel === 'fuera' && p.modeloDe('claude_cli', 'fast').length > 0);

  // ── 6. Lo automático nunca elige un modelo de la nube de Ollama
  p = await nuevo();
  const m = p.autoModels({ id: 'ollama', type: 'local', models: [{ name: 'gpt-oss:120b-cloud', size: 0 }, { name: 'qwen2.5:3b', size: 2e9 }, { name: 'qwen2.5:7b', size: 5e9 }] });
  caso('autoModels ignora los -cloud', !esModeloNube(m.fast) && !esModeloNube(m.deep) && m.fast && m.deep, JSON.stringify(m));
  const chico = p.autoModels({ id: 'ollama', type: 'local', models: [{ name: 'gpt-oss:120b-cloud', size: 0 }, { name: 'mini:1b', size: 1e9 }] });
  caso('…también si el único modelo local es chico', chico.fast === 'mini:1b' && chico.deep === 'mini:1b', JSON.stringify(chico));

  // ── 7. El botón que conecta la carpeta de una app llama a boveda de verdad
  {
    const fs = require('fs');
    const path = require('path');
    const { carpetaTemporal } = require('./lib/comun');
    const base = carpetaTemporal('conectar');
    const V = path.join(base, 'mi vault');
    const app = path.join(base, 'mi app');
    fs.mkdirSync(path.join(V, '.obsidian/plugins/raiz'), { recursive: true });
    fs.mkdirSync(app);
    fs.writeFileSync(path.join(V, '.obsidian/app.json'), '{}');
    fs.copyFileSync(BOVEDA, path.join(V, '.obsidian/plugins/raiz/boveda.js'));
    const c = await nuevo();
    c.app.vault.adapter.getBasePath = () => V;
    c.app.vault.configDir = '.obsidian';
    c.findBin = () => process.execPath;
    c.activeFile = () => ({ basename: 'Tienda' });
    c.fm = () => ({ tipo: 'proyecto' });
    const antes = Module._load;
    let elegida = { canceled: true, filePaths: [] };
    Module._load = function (req, ...a) { return req === 'electron' ? { remote: { dialog: { showOpenDialog: async () => elegida } } } : antes.call(this, req, ...a); };
    caso('Cancelar el selector no conecta nada', (await c.connectApp()) === '' && !fs.readdirSync(app).length);
    elegida = { canceled: false, filePaths: [app] };
    const salida = await c.connectApp().catch((e) => e.message);
    caso('El botón conecta la carpeta elegida al proyecto abierto', /^Conectado/.test(salida) && fs.existsSync(path.join(app, '.raiz/boveda.cjs')) && fs.existsSync(path.join(V, '14 Proyectos/Tienda.md')), salida);
    const err = await c.connectApp(V).then(() => '', (e) => e.message);
    caso('Si boveda se niega, el botón lo dice', /es la del vault/.test(err), err);
    c.findBin = () => null;
    caso('Sin Node.js explica qué instalar', /nodejs\.org/.test(await c.connectApp(app).then(() => '', (e) => e.message)));
    Module._load = antes;
  }

  // ── Una nota es privada la marque como la marque la persona (la misma regla que boveda)
  {
    const n = await nuevo();
    let cache = {};
    n.app.metadataCache = { getFileCache: () => cache };
    const es = (frontmatter, tags = []) => { cache = { frontmatter, tags: tags.map((tag) => ({ tag })) }; return n.isPrivate({ path: 'a.md' }); };
    for (const fm of [{ privado: true }, { privado: 'sí' }, { Privado: true }, { private: true }, { privada: 'true' }, { tags: ['trabajo', 'privado'] }, { tags: 'trabajo, privado' }, { tags: ['#privado'] }, { tag: 'Privado' }, { tags: ['privado/salud'] }]) caso(`Es privada: ${JSON.stringify(fm)}`, es(fm) === true);
    for (const t of ['#privado', '#Privado/salud']) caso(`Es privada por la etiqueta ${t} dentro del texto`, es({}, [t]) === true);
    for (const fm of [{}, { privado: false }, { privado: null }, { privado: '' }, { tags: ['privados', 'no-privado'] }, { tipo: 'privado' }]) caso(`No es privada: ${JSON.stringify(fm)}`, es(fm, ['#privados']) === false);
  }

  // ── Una nota rara (una página recortada, miles de marcas sin cerrar) no congela Obsidian ni cambia lo que se lee
  {
    const n = await nuevo();
    n.exigirNoPrivada = () => {};
    let texto = '---\na: 1\n---\n# Uno\nVer [[Nota|mi nota]], ![[foto.png]] y [[Otra]]: a < b y <b>negrita</b>.\n<% tp.date.now() %>Fin.\n';
    n.app.vault.cachedRead = async () => texto;
    const limpio = JSON.stringify(await n.noteText({ path: 'a.md', stat: { mtime: 0 } }));
    caso('De una nota queda solo lo escrito', limpio.includes('Ver mi nota,  y Otra: a < b y negrita.') && limpio.includes('Fin.') && !limpio.includes('tp.date'), limpio);
    let peor = [0, ''];
    let i = 0;
    for (const u of ['[', '[[', '[[a|', '![[', '[a](', '<', '<a href="', '<%', '%%', '`a']) {
      texto = u.repeat(Math.ceil(60000 / u.length));
      const tardo = cronometro();
      await n.noteText({ path: 'a.md', stat: { mtime: ++i } });
      await n.maskedText({ path: 'a.md', stat: { mtime: i } });
      const ms = tardo();
      if (ms > peor[0]) peor = [ms, u];
    }
    caso('Una nota con miles de marcas sin cerrar no congela Obsidian', peor[0] < 2000, peor.join(' ms con '));
  }

  console.log(`\n${bien} OK, ${mal} FALLA`);
  process.exit(mal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
