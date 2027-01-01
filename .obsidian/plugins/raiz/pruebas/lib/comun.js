// Lo común a todas las pruebas. Las rutas salen de dónde está este archivo, nunca de una carpeta fija:
// el vault puede estar en cualquier parte.
const fs = require('fs');
const os = require('os');
const path = require('path');

const PLUGIN = path.join(__dirname, '..', '..');

// Con un error puesto a propósito basta la primera falla para saber que se nota (mutaciones.js)
if (process.env.RAIZ_PRIMERA_FALLA) {
  const decir = console.log;
  console.log = (...x) => {
    decir(...x);
    if (/^FALLA/.test(x[0])) process.exit(1);
  };
}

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
  /**
   * Cuántos milisegundos trabajó de verdad: `const ms = cronometro(); … ms()`. Es el menor entre el reloj, que con la máquina
   * ocupada culpa a la herramienta, y el procesador, que con varios núcleos cuenta de más.
   */
  cronometro() {
    const reloj = process.hrtime.bigint();
    const cpu = process.cpuUsage();
    return () => {
      const { user, system } = process.cpuUsage(cpu);
      return Math.round(Math.min(Number(process.hrtime.bigint() - reloj) / 1e6, (user + system) / 1000));
    };
  },
};
