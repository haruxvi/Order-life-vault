// Preguntas por una función con tus palabras: ¿llega con el mismo mensaje, sin que la IA la busque? Sin IA ni red.
//   node mensajes.js --src src [--idioma es,en] [--veces 3] [--boveda otra/boveda.js] [--salida r.json]
//   node mensajes.js --src otros --es es.json --en en.json      con otras funciones, sacadas con graphify.py --salida
// `src` son los repos de graphify.py, una carpeta por repo (py-werkzeug, js-axios…), con su documentación, como en un proyecto de verdad.
// De cada función se sabe lo que hace por la primera frase de su documentación, traducida en el caso del español. Esa frase va dentro de una
// de las 120 formas de preguntar de bancos/frases.json, que escribió Haiku con todo el ruido de un chat. Nadie las leyó ni ajustó nada con ellas
// antes de la corrida que se publica: si cambias boveda por lo que falle aquí, hacen falta otras.
// Se usa el aviso de verdad: lo que recibe Claude Code al enviar el mensaje. Acierta si esa función está en la lista, con su línea.
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('../lib/comun');
const op = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : d; };
if (!op('src')) {
  console.log('Falta --src, la carpeta con los repos.');
  process.exit(0);
}
const HERRAMIENTA = path.resolve(op('boveda', BOVEDA));
const FRASES = JSON.parse(fs.readFileSync(path.join(__dirname, 'bancos', 'frases.json'), 'utf8'));
const base = carpetaTemporal('mensajes');
const V = path.join(base, 'vault');
for (const d of [path.join(V, '.obsidian'), path.join(V, '14 Proyectos'), path.join(base, 'datos')]) fs.mkdirSync(d, { recursive: true });
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: path.join(base, 'datos') };
const app = (repo) => path.join(base, 'apps', repo);
const casosDe = (idioma) => JSON.parse(fs.readFileSync(op(idioma, path.join(__dirname, 'resultados', `2026-12-23-boveda-1.6-buscar-${idioma === 'es' ? 'espanol' : 'ingles'}.json`)), 'utf8')).detalle;
const enFrase = (t) => (/^[A-ZÁÉÍÓÚ][a-záéíóú]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t).replace(/\.$/, '');

let semilla = 7;
const azar = () => (semilla = (semilla * 48271) % 2147483647) / 2147483647;
const cola = op('idioma', 'es,en').split(',').flatMap((idioma) => casosDe(idioma).flatMap((c) => Array.from({ length: Number(op('veces', 3)) }, () => {
  const frase = FRASES[idioma][Math.floor(azar() * FRASES[idioma].length)];
  return { idioma, repo: c.repo, mensaje: frase.replace('@', () => enFrase(c.pregunta)), archivo: c.archivo, desde: c.desde, hasta: c.hasta };
})));
for (const repo of new Set(cola.map((x) => x.repo))) {
  fs.cpSync(path.join(op('src'), repo), app(repo), { recursive: true, filter: (f) => !/[\\/](?:\.git|node_modules)$/.test(f) });
  spawnSync(process.execPath, [HERRAMIENTA, 'conectar', app(repo), '--proyecto', repo], { cwd: V, env });
}
/** Las funciones de la lista, en su orden: "- src/pagos.js:12 cobrar(monto)", o el archivo una vez y debajo sus líneas. */
function lista(texto) {
  const out = [];
  let archivo = '';
  for (const l of (texto.split('Código que más se le parece')[1] || '').split('\n').slice(1)) {
    const suelta = l.match(/^- (\S+?):(\d+) /);
    const titulo = l.match(/^- (\S+)$/);
    const dentro = l.match(/^ +(\d+) /);
    if (suelta) out.push([suelta[1], Number(suelta[2])]);
    else if (titulo) archivo = titulo[1];
    else if (dentro && archivo) out.push([archivo, Number(dentro[1])]);
    else break;
  }
  return out;
}
const uno = (x, i) => new Promise((listo) => {
  const p = spawn(process.execPath, [HERRAMIENTA, 'gancho'], { cwd: app(x.repo), env });
  let o = '';
  p.stdout.setEncoding('utf8').on('data', (t) => (o += t));
  p.on('close', () => {
    const texto = o.trim() ? JSON.parse(o).hookSpecificOutput.additionalContext : '';
    const puesto = lista(texto).findIndex(([a, l]) => a === x.archivo && l >= x.desde - 3 && l <= x.hasta) + 1;
    listo({ ...x, puesto, tokens: Math.round(texto.length / 4) });
  });
  p.stdin.end(JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: x.mensaje, cwd: app(x.repo), session_id: `s${i}` }));
});
(async () => {
  const res = [];
  let i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < cola.length) res.push(await uno(cola[i], i++));
  }));
  for (const idioma of new Set(cola.map((x) => x.idioma))) {
    const xs = res.filter((x) => x.idioma === idioma);
    const pc = (f) => `${((100 * xs.filter(f).length) / xs.length).toFixed(1)} %`;
    console.log(`${idioma}: ${xs.length} mensajes · la función es la primera ${pc((x) => x.puesto === 1)} · entre las 3 primeras ${pc((x) => x.puesto && x.puesto < 4)} · en la lista ${pc((x) => x.puesto)} · ${Math.round(xs.reduce((a, x) => a + x.tokens, 0) / xs.length)} tokens por mensaje`);
  }
  if (op('salida')) fs.writeFileSync(op('salida'), JSON.stringify(res));
})();
