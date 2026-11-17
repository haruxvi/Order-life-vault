// Conexión con Obsidian abierto con el puerto de depuración (--remote-debugging-port=9333).
// Las pruebas evalúan código dentro de Obsidian como si fueran tú haciendo clic.
const fs = require('fs');
const path = require('path');
const comun = require('../../lib/comun');

const PUERTO = Number(process.env.RAIZ_CDP_PUERTO) || 9333;
const VAULT = comun.VAULT.replace(/\\/g, '/');
const NOMBRE = path.basename(VAULT); // Obsidian pone el nombre del vault en el título de la ventana
const RZ = comun.PLUGIN.replace(/\\/g, '/');
// Lo que dejan las pruebas (capturas, datos de boveda) va a una carpeta temporal, nunca al vault
const TMP = process.env.RAIZ_PRUEBAS_TMP || comun.carpetaTemporal('obsidian');

/** La ventana de Obsidian de este vault, o null si Obsidian no está abierto con el puerto. */
async function pagina() {
  let lista;
  try {
    lista = await (await fetch(`http://127.0.0.1:${PUERTO}/json`, { signal: AbortSignal.timeout(4000) })).json();
  } catch (e) {
    return null;
  }
  const paginas = lista.filter((p) => p.type === 'page');
  return paginas.find((p) => p.title.includes(NOMBRE)) || (paginas.length === 1 ? paginas[0] : null);
}

/** Abre la conexión: ev(código) evalúa un cuerpo async dentro de Obsidian y devuelve lo que retorne. */
async function conectar() {
  const p = await pagina();
  if (!p) throw new Error(`No encuentro Obsidian con el vault "${NOMBRE}" en el puerto ${PUERTO}.`);
  const ws = new WebSocket(p.webSocketDebuggerUrl);
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = () => mal(new Error('No pude conectarme con Obsidian.')); });
  let sig = 0;
  const pend = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); pend.get(d.id)?.(d); pend.delete(d.id); };
  const llamar = (method, params) => new Promise((ok) => { const id = ++sig; pend.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (codigo) => {
    const d = await llamar('Runtime.evaluate', { expression: `(async()=>{ ${codigo} })()`, awaitPromise: true, returnByValue: true });
    const r = d.result || {};
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  const captura = async (archivo) => {
    const d = await llamar('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(archivo, Buffer.from(d.result.data, 'base64'));
    return archivo;
  };
  // Minimizada, la ventana mide 1 × 1 y nada cabe: mientras dure esta conexión se simula una vista grande, alta
  // para que un panel entero se dibuje sin bajar. Se borra sola al desconectar; no cambia tu ventana.
  const [ancho, alto] = (await ev('return [window.innerWidth, window.innerHeight];')) || [0, 0];
  const emulada = ancho < 800 || alto < 500;
  if (emulada) await llamar('Emulation.setDeviceMetricsOverride', { width: 1400, height: 2600, deviceScaleFactor: 1, mobile: false });
  // Hay paneles que, minimizado Obsidian, no se dibujan a propósito (no gastan). Mientras corren las pruebas la página
  // se cree visible; al terminar la última conexión vuelve a ser como era.
  await ev(`window.__pruebasVisibles = (window.__pruebasVisibles || 0) + 1;
    if (window.__pruebasVisibles === 1) { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); }
    return 1;`);
  const soltar = () => ev(`window.__pruebasVisibles = Math.max(0, (window.__pruebasVisibles || 1) - 1); if (!window.__pruebasVisibles) { delete document.hidden; delete document.visibilityState; } return 1;`).catch(() => {});
  // Windows deja de pintar una ventana tapada o minimizada y entonces las notas no se dibujan. Pedir una captura
  // de 1 píxel cada tanto la obliga a pintar, sin que tengas que mirar Obsidian.
  const pintor = setInterval(() => { llamar('Page.captureScreenshot', { format: 'jpeg', quality: 1, clip: { x: 0, y: 0, width: 1, height: 1, scale: 1 } }); }, 300);
  pintor.unref?.();
  // Electron no borra la vista simulada al desconectar: se devuelve al tamaño real de la ventana a mano
  // (minimizada, el cambio recién se aplica cuando pinta un cuadro: por eso la captura final)
  const vistaReal = async () => { clearInterval(pintor); await llamar('Emulation.setDeviceMetricsOverride', { width: 0, height: 0, deviceScaleFactor: 0, mobile: false }); await llamar('Emulation.clearDeviceMetricsOverride'); await llamar('Page.captureScreenshot', { format: 'jpeg', quality: 1 }); };
  return { ev, captura, vistaReal, cerrar: async () => { clearInterval(pintor); await soltar(); if (emulada) await vistaReal(); ws.close(); } };
}

module.exports = { PUERTO, VAULT, NOMBRE, RZ, TMP, pagina, conectar };

// Uso directo:
//   node cdp.js archivo.js     evalúa el archivo dentro de Obsidian y muestra el resultado
//   node cdp.js --restaurar    si una corrida se cortó a la mitad: Obsidian vuelve a su tamaño y visibilidad reales
if (require.main === module && process.argv[2] === '--restaurar') {
  conectar()
    .then(async (c) => { await c.ev('window.__pruebasVisibles = 1; return 1;'); await c.vistaReal(); await c.cerrar(); console.log('Obsidian quedó como antes de las pruebas.'); process.exit(0); })
    .catch((e) => { console.error(e.message); process.exit(1); });
} else if (require.main === module) {
  conectar()
    .then(async (c) => { console.log(JSON.stringify(await c.ev(fs.readFileSync(process.argv[2], 'utf8')), null, 1)); await c.cerrar(); process.exit(0); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
