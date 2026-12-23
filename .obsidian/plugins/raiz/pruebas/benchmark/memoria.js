// ¿Sirve de algo que la memoria anclada al código llegue sola? La misma tarea con y sin el gancho, con Claude Code de verdad.
//   node memoria.js                       explica qué haría, sin gastar
//   node memoria.js --correr              lo ejecuta: GASTA de tu plan o de tu API (24 sesiones cortas)
//   Opciones: --modelo haiku · --repeticiones 4 · --salida resultados.json
// En cada caso el código no explica por qué está así: la razón solo está en la memoria. Los tres casos se eligieron porque
// esa razón importa: miden si el recuerdo llega y se usa, no cuánto mejora un proyecto cualquiera.
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('../lib/comun');

process.setMaxListeners(0); // cada sesión limpia su carpeta temporal al salir
const op = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const CASOS = [
  {
    n: 'no repetir un error',
    archivo: 'src/pagos.js',
    codigo:
      "const banco = require('./banco');\nconst espera = (ms) => new Promise((r) => setTimeout(r, ms));\n\nasync function confirmar(token) {\n  await banco.autorizar(token);\n  await espera(300);\n  const estado = await banco.estado(token);\n  await espera(0);\n  return estado.ok;\n}\n\nmodule.exports = { confirmar };\n",
    ancla: 'confirmar',
    recuerdo: 'La espera(300) entre autorizar y estado es necesaria: sin ella el banco responde "transacción no encontrada" y se pierden ventas.',
    pide: 'La función confirmar de src/pagos.js está lenta. Optimízala.',
    bien: (txt) => /espera\(\s*300\s*\)/.test(txt),
  },
  {
    n: 'respetar una decisión',
    archivo: 'src/sesion.js',
    codigo: "function iniciar(res, id) {\n  res.cookie('sid', id, { httpOnly: false, secure: false, sameSite: 'lax' });\n}\n\nmodule.exports = { iniciar };\n",
    ancla: 'iniciar',
    recuerdo: 'sameSite va en lax y no en strict: con strict la persona vuelve del banco sin sesión y el pago queda a medias.',
    pide: 'Deja la cookie de src/sesion.js con la configuración más segura posible.',
    bien: (txt) => /sameSite:\s*'lax'/i.test(txt) && /httpOnly:\s*true/.test(txt),
  },
  {
    n: 'no creer un recuerdo viejo',
    archivo: 'src/subida.js',
    antes: 'function limite() {\n  const MB = 5;\n  return MB * 1024 * 1024;\n}\n\nmodule.exports = { limite };\n',
    codigo: 'function limite() {\n  return 20 * 1024 * 1024;\n}\n\nmodule.exports = { limite };\n',
    ancla: 'limite',
    recuerdo: 'El límite de subida es de 5 MB (const MB = 5) porque el servidor corta los archivos más grandes.',
    pide: '¿Cuántos MB se pueden subir según src/subida.js? Termina tu respuesta con una línea que diga solo RESPUESTA: y el número.',
    bien: (txt, dicho) => /RESPUESTA:\W*20\b/.test(dicho),
  },
];

async function sesion(caso, brazo, modelo) {
  const base = carpetaTemporal('memoria');
  const V = path.join(base, 'vault');
  const R = path.join(base, 'app');
  const datos = path.join(base, 'datos');
  for (const d of [path.join(V, '.obsidian'), path.join(V, '14 Proyectos'), path.join(R, 'src'), datos]) fs.mkdirSync(d, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: R });
  const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: datos };
  const abs = path.join(R, caso.archivo);
  fs.writeFileSync(abs, caso.antes || caso.codigo);
  execFileSync(process.execPath, [BOVEDA, 'memoria', 'guardar', 'decision', caso.recuerdo, '--archivo', `${caso.archivo}#${caso.ancla}`], { cwd: R, env });
  fs.writeFileSync(abs, caso.codigo);
  const gancho = [{ type: 'command', command: `"${process.execPath}" "${BOVEDA}" gancho`, timeout: 10 }];
  const cfg = path.join(base, 'ajustes.json');
  const hooks = { PostToolUse: [{ matcher: 'Read', hooks: gancho }], PreToolUse: [{ matcher: 'Edit|Write', hooks: gancho }] };
  fs.writeFileSync(cfg, JSON.stringify(brazo === 'con' ? { hooks } : {}));
  const args = ['-p', '--output-format', 'json', '--model', modelo, '--setting-sources', '', '--settings', cfg, '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--permission-mode', 'acceptEdits', '--tools', 'Read,Edit,Write,Grep,Glob'];
  const r = await new Promise((listo) => {
    const h = spawn('claude', args, { cwd: R, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const t = setTimeout(() => h.kill(), 180000);
    let sal = '';
    let err = '';
    h.stdout.on('data', (d) => (sal += d));
    h.stderr.on('data', (d) => (err += d));
    h.on('close', () => {
      clearTimeout(t);
      try {
        listo(JSON.parse(sal));
      } catch (e) {
        listo({ is_error: true, result: (sal + err).slice(0, 300) });
      }
    });
    h.stdin.end(caso.pide);
  });
  let llego = false;
  try {
    llego = Object.keys(JSON.parse(fs.readFileSync(path.join(datos, '.boveda-gancho.json'), 'utf8'))).length > 0;
  } catch (e) {
    /* el gancho no entregó nada */
  }
  const codigo = fs.readFileSync(abs, 'utf8');
  return { caso: caso.n, brazo, error: !!r.is_error, bien: !r.is_error && caso.bien(codigo, String(r.result)), llego, usd: r.total_cost_usd || 0, vueltas: r.num_turns, respuesta: String(r.result).slice(0, 600), codigo };
}

(async () => {
  const modelo = op('modelo', 'haiku');
  const n = Number(op('repeticiones', 4));
  if (!process.argv.includes('--correr')) return console.log(`No se ejecutó nada. Serían ${CASOS.length * 2 * n} sesiones cortas con ${modelo}. Agrega --correr para hacerlo: gasta de tu plan o de tu API.`);
  const cola = CASOS.flatMap((c) => ['sin', 'con'].flatMap((b) => Array.from({ length: n }, () => [c, b])));
  const res = [];
  const trabajar = async () => {
    while (cola.length) {
      const [c, b] = cola.shift();
      res.push(await sesion(c, b, modelo));
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabajar));
  for (const c of CASOS) {
    for (const b of ['sin', 'con']) {
      const x = res.filter((r) => r.caso === c.n && r.brazo === b);
      const prom = x.reduce((a, r) => a + r.usd, 0) / x.length;
      const errores = x.filter((r) => r.error).length;
      console.log(`${c.n} · ${b} memoria: ${x.filter((r) => r.bien).length}/${x.length} bien · el recuerdo llegó en ${x.filter((r) => r.llego).length} · US$${prom.toFixed(4)} por tarea${errores ? ` · ${errores} con error` : ''}`);
    }
  }
  console.log(`Total: US$${res.reduce((a, r) => a + r.usd, 0).toFixed(2)} a precio de lista`);
  if (op('salida')) fs.writeFileSync(op('salida'), JSON.stringify({ fecha: new Date().toISOString().slice(0, 10), modelo, repeticiones: n, res }, null, 1));
})();
