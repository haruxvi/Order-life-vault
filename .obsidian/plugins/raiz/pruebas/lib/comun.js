// Lo común a todas las pruebas. Las rutas salen de dónde está este archivo, nunca de una carpeta fija:
// el vault puede estar en cualquier parte.
const fs = require('fs');
const os = require('os');
const path = require('path');

const PLUGIN = path.join(__dirname, '..', '..');

module.exports = {
  // RAIZ_MAIN deja probar una copia de main.js (así trabajan las mutaciones)
  MAIN: process.env.RAIZ_MAIN || path.join(PLUGIN, 'main.js'),
  BOVEDA: process.env.RAIZ_BOVEDA || path.join(PLUGIN, 'boveda.js'),
  PLUGIN,
  // El vault es la carpeta que contiene .obsidian (o como se llame tu carpeta de configuración)
  VAULT: path.resolve(PLUGIN, '..', '..', '..'),
  /** Una carpeta temporal propia de esta corrida, que se borra sola al terminar. */
  carpetaTemporal(nombre) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `raiz-${nombre}-`));
    process.on('exit', () => {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch (e) {
        /* si el sistema aún tiene un archivo tomado, lo limpia después */
      }
    });
    return dir;
  },
};
