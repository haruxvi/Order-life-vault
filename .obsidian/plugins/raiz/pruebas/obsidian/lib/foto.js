// Foto del vault: cada archivo con su huella, para comprobar al final que ninguna nota tuya cambió.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FUERA = new Set(['.git', '.trash', 'node_modules']);

/** Mapa ruta → huella de todos los archivos del vault, sin la configuración ni las carpetas ocultas. */
exports.foto = (vault) => {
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
  ver(vault, '');
  return m;
};

/** Los datos del plugin que las pruebas tocan: tus ajustes, el índice de notas, el registro de uso de la IA y los de boveda. */
exports.DATOS_PLUGIN = ['data.json', 'vectores.json', 'consumo.jsonl', '.boveda-medicion.jsonl', '.boveda-local.json', '.boveda-cache.json'];

/** Guarda esos archivos tal cual (o que no existían) y devuelve cómo dejarlos de nuevo así. */
exports.guardarArchivos = (dir, nombres) => {
  const antes = new Map(nombres.map((n) => { const p = path.join(dir, n); return [p, fs.existsSync(p) ? fs.readFileSync(p) : null]; }));
  return () => { for (const [p, buf] of antes) { if (buf) fs.writeFileSync(p, buf); else fs.rmSync(p, { force: true }); } };
};

/** Qué cambió entre dos fotos. */
exports.diferencias = (antes, despues) => ({
  nuevos: [...despues.keys()].filter((k) => !antes.has(k)),
  faltan: [...antes.keys()].filter((k) => !despues.has(k)),
  cambiados: [...antes.keys()].filter((k) => despues.has(k) && despues.get(k) !== antes.get(k)),
});
