// Un proyecto que crece durante un año: ¿el gasto por tarea sigue plano y llega la decisión correcta? No usa IA ni red.
//   node proyecto-largo.js [--banco gimnasio] [--recuerdos 30,100,300,0] [--solo-entrega] [--fallos] [--salida r.json]     0 = todos
// Los proyectos (bancos/) los escribió Haiku, no nosotros: 30 tareas con la decisión que hay que conocer, 10 de ellas con una
// versión anterior que la contradice, entre cientos de recuerdos de la misma app. boveda se ajustó solo con "tienda".
const fs = require('fs');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('../lib/comun');
const op = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : d; };
const HERRAMIENTA = op('boveda', BOVEDA);
const SOLO = process.argv.includes('--solo-entrega');
const banco = op('banco', 'gimnasio');
const B = JSON.parse(fs.readFileSync(path.join(__dirname, 'bancos', `${banco}.json`), 'utf8'));
const TIPOS = ['decision', 'error', 'hecho', 'procedimiento'];
const tok = (n) => Math.round(n / 4);

function medir(pedidos) {
  let s = 11;
  const azar = (n) => Math.floor(((s = (s * 48271) % 2147483647) / 2147483647) * n);
  const casos = B.casos;
  const fijos = casos.length + casos.filter((c) => c.antes).length;
  const ruido = B.ruido.map((t) => [azar(1e6), t]).sort((a, b) => a[0] - b[0]).map((x) => x[1]).slice(0, pedidos ? Math.max(0, pedidos - fijos) : undefined);
  const base = carpetaTemporal(`largo-${banco}-${pedidos}`);
  const [V, R, D] = ['vault', 'app', 'datos'].map((x) => path.join(base, x));
  for (const d of [path.join(V, '.obsidian'), path.join(V, '14 Proyectos'), path.join(V, '13 Wiki'), path.join(V, '15 Agentes/Memoria'), R, D]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(R, 'index.js'), 'export function iniciar() {\n  return 1;\n}\n');
  execFileSync('git', ['init', '-q'], { cwd: R });
  const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: D };
  const run = (...a) => spawnSync(process.execPath, [HERRAMIENTA, ...a], { cwd: R, env, encoding: 'utf8', maxBuffer: 1e8 }).stdout;
  spawnSync(process.execPath, [HERRAMIENTA, 'conectar', R, '--proyecto', 'App', '--resumen', 'La app'], { cwd: V, env });
  const dia = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const filas = [];
  casos.forEach((c, i) => {
    const d = 330 - i * 10;
    if (c.antes) filas.push({ id: `m-v${i}`, d: d + 25, tipo: 'decision', texto: c.antes });
    filas.push({ id: `m-c${i}`, d, tipo: 'decision', texto: c.decision });
  });
  ruido.forEach((t, i) => filas.push({ id: `m-r${i}`, d: azar(360), tipo: TIPOS[azar(4)], texto: t }));
  filas.sort((x, y) => y.d - x.d);
  fs.writeFileSync(path.join(V, '15 Agentes/Memoria/memoria.jsonl'), filas.map((f) => JSON.stringify({ id: f.id, ts: dia(f.d), tipo: f.tipo, proyecto: 'App', texto: f.texto, etiquetas: [] })).join('\n') + '\n');
  run('contexto', 'nada');
  const t0 = Date.now();
  const detalle = casos.map((c, i) => {
    // Con --solo-entrega, lo que llega solo al escribir el mensaje; sin ella, lo que da `contexto`
    const o = SOLO ? spawnSync(process.execPath, [HERRAMIENTA, 'gancho'], { cwd: R, env, encoding: 'utf8', input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: c.tarea, cwd: R, session_id: `s${i}` }) }).stdout : run('contexto', c.tarea);
    const ids = [...o.matchAll(/\((m-[a-z]\d+)/g)].map((x) => x[1]);
    const a = ids.indexOf(`m-c${i}`);
    const b = ids.indexOf(`m-v${i}`);
    return { tarea: c.tarea, decision: c.decision, puesto: a + 1, manda: a > -1 && (b < 0 || a < b), vieja: b > -1, tokens: tok(o.length) };
  });
  const media = (f) => Math.round(detalle.reduce((x, y) => x + f(y), 0) / detalle.length);
  return { banco, recuerdos: filas.length, tareas: detalle.length, llega: detalle.filter((x) => x.puesto).length, primeros3: detalle.filter((x) => x.puesto && x.puesto < 4).length, manda: detalle.filter((x) => x.manda).length, tokens: media((x) => x.tokens), max: Math.max(...detalle.map((x) => x.tokens)), ms: Math.round((Date.now() - t0) / casos.length), leerTodo: tok(filas.reduce((a, x) => a + x.texto.length + 30, 0)), detalle };
}
const out = op('recuerdos', '40,100,300,0').split(',').map(Number).map(medir);
console.log(`${banco}\n| Recuerdos | Llega la decisión | Entre las 3 primeras | … y antes que la vieja | Tokens por tarea (máx.) | Leerlos todos | Tiempo |\n|---:|---:|---:|---:|---:|---:|---:|`);
for (const r of out) console.log(`| ${r.recuerdos} | ${r.llega} de ${r.tareas} | ${r.primeros3} | ${r.manda} | ${r.tokens} (${r.max}) | ${r.leerTodo} | ${r.ms} ms |`);
if (process.argv.includes('--fallos')) for (const x of out[out.length - 1].detalle) if (!x.manda || x.puesto > 3) console.log(x.puesto || '—', '·', x.tarea, '⇒', x.decision.slice(0, 150));
if (op('salida')) fs.writeFileSync(op('salida'), JSON.stringify(out));
