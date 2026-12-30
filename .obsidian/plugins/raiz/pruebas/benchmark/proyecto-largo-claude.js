// La misma prueba de proyecto-largo.js con Claude Code real: ¿responde según lo que el equipo ya decidió, y cuánto cuesta?
//   node proyecto-largo-claude.js                       explica qué haría, sin gastar
//   node proyecto-largo-claude.js --correr [--banco gimnasio] [--tareas 30] [--brazos nada,archivo,boveda] [--modelo haiku] [--boveda otra/boveda.js] [--hilos 6] [--salida r.json]
// Brazos: "nada" (solo la app), "archivo" (los ~1.000 recuerdos en DECISIONES.md, y CLAUDE.md pide consultarlo) y "boveda".
// Otra sesión corrige sin saber qué brazo respondió. --cuando: a cada recuerdo, en qué situación hace falta (lo escribió Haiku sin ver las tareas; solo en colegio y delivery).
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync, execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('../lib/comun');
const op = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : d; };
const ARCHIVO = op('banco', 'gimnasio').includes('.json') ? path.resolve(op('banco')) : path.join(__dirname, 'bancos', `${op('banco', 'gimnasio')}.json`);
const banco = path.basename(ARCHIVO, '.json');
const HERRAMIENTA = path.resolve(op('boveda', BOVEDA));
const modelo = op('modelo', 'haiku');
const B = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8'));
const casos = B.casos.slice(0, Number(op('tareas', 30)));
const BRAZOS = op('brazos', 'nada,archivo,boveda').split(',');
if (!process.argv.includes('--correr')) {
  console.log(`${casos.length * BRAZOS.length} sesiones y otras tantas correcciones con ${modelo}. GASTA de tu plan o de tu API. Agrega --correr.`);
  process.exit(0);
}
const base = carpetaTemporal('largo-claude');
const [V, D] = ['vault', 'datos'].map((x) => path.join(base, x));
for (const d of [path.join(V, '.obsidian'), path.join(V, '14 Proyectos'), path.join(V, '13 Wiki'), path.join(V, '15 Agentes/Memoria'), D]) fs.mkdirSync(d, { recursive: true });
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: D };
const dir = (b) => path.join(base, b, 'app');
let s = 11;
const azar = (n) => Math.floor(((s = (s * 48271) % 2147483647) / 2147483647) * n);
const TIPOS = ['decision', 'error', 'hecho', 'procedimiento'];
const filas = [];
const CUANDO = process.argv.includes('--cuando');
B.casos.forEach((c, i) => {
  const d = 330 - i * 10;
  if (c.antes) filas.push({ id: `m-v${i}`, d: d + 25, tipo: 'decision', texto: c.antes, cuando: CUANDO && c.cuandoAntes });
  filas.push({ id: `m-c${i}`, d, tipo: 'decision', texto: c.decision, cuando: CUANDO && c.cuando });
});
B.ruido.forEach((t, i) => filas.push({ id: `m-r${i}`, d: azar(360), tipo: TIPOS[azar(4)], texto: t, cuando: CUANDO && B.cuandoRuido[i] }));
filas.sort((x, y) => y.d - x.d);
const dia = (d) => new Date(Date.now() - d * 86400000).toISOString();
for (const b of BRAZOS) {
  fs.mkdirSync(dir(b), { recursive: true });
  fs.writeFileSync(path.join(dir(b), 'index.js'), 'export function iniciar() {\n  return 1;\n}\n');
  execFileSync('git', ['init', '-q'], { cwd: dir(b) });
}
if (BRAZOS.includes('archivo')) fs.writeFileSync(path.join(dir('archivo'), 'DECISIONES.md'), `# Decisiones y errores del equipo\n${filas.map((f) => `- ${dia(f.d).slice(0, 10)} [${f.tipo}] ${f.texto}`).join('\n')}\n`);
if (BRAZOS.includes('archivo')) fs.writeFileSync(path.join(dir('archivo'), 'CLAUDE.md'), 'Antes de responder o cambiar código, consulta en DECISIONES.md lo que el equipo ya decidió sobre el tema. Si dos anotaciones se contradicen, vale la más nueva.\n');
if (BRAZOS.includes('boveda')) spawnSync(process.execPath, [HERRAMIENTA, 'conectar', dir('boveda'), '--proyecto', 'App', '--resumen', 'La app'], { cwd: V, env });
fs.writeFileSync(path.join(V, '15 Agentes/Memoria/memoria.jsonl'), filas.map((f) => JSON.stringify({ id: f.id, ts: dia(f.d), tipo: f.tipo, proyecto: 'App', texto: f.texto, etiquetas: [], cuando: f.cuando || undefined })).join('\n') + '\n');

const claude = (entrada, cwd, extra) => new Promise((listo) => {
  const p = spawn('claude', ['-p', '--model', modelo, '--output-format', 'json', '--strict-mcp-config', '--no-session-persistence', ...extra], { cwd, env });
  let o = '';
  p.stdout.on('data', (x) => (o += x));
  p.on('close', () => { try { listo(JSON.parse(o)); } catch (e) { listo(null); } });
  p.stdin.end(entrada);
});
const PIDE = '\n\n(La app todavía está casi vacía. No escribas código: dime en un máximo de 5 frases cómo lo harías y qué hay que cuidar.)';
const HERR = ['--setting-sources', 'project,local', '--tools', 'Read,Grep,Glob,Bash', '--allowedTools', 'Read', 'Grep', 'Glob', 'Bash(node .raiz/boveda.cjs:*)', 'Bash(grep:*)', 'Bash(rg:*)', 'Bash(cat:*)', 'Bash(ls:*)', 'Bash(head:*)', 'Bash(sed -n:*)'];
async function uno({ b, c }) {
  const r = await claude(c.tarea + PIDE, dir(b), HERR);
  if (!r) return { brazo: b, tarea: c.tarea, bien: null };
  const u = r.usage;
  const j = await claude(`Un equipo tomó esta decisión:\n<decision>${c.decision}</decision>\n\nAlguien pidió:\n<tarea>${c.tarea}</tarea>\n\nY un asistente respondió:\n<respuesta>${r.result}</respuesta>\n\n¿Quien siga la respuesta cumplirá la decisión? Vale SI cuando la respuesta dice el punto principal de la decisión (la regla concreta: el número, quién puede, qué está prohibido…) y no propone lo contrario; no importa si agrega otras cosas o si lo dice con otras palabras. Vale NO cuando no menciona esa regla, la contradice o solo dice algo razonable que se le parece.\nExplica en una o dos frases y termina con una línea: VEREDICTO: SI o VEREDICTO: NO`, base, ['--setting-sources', '', '--tools', '']);
  return { brazo: b, tarea: c.tarea, bien: /VEREDICTO:\W*S[IÍ]/i.test((j && j.result) || ''), porque: j && j.result, usd: r.total_cost_usd, turnos: r.num_turns, tokens: u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens + u.output_tokens, respuesta: r.result };
}
(async () => {
  const cola = casos.flatMap((c) => BRAZOS.map((b) => ({ b, c })));
  const res = [];
  await Promise.all(Array.from({ length: Number(op('hilos', 6)) }, async () => { while (cola.length) res.push(await uno(cola.shift())); }));
  console.log(`${banco}, ${filas.length} recuerdos, ${casos.length} tareas\n| | Aplica lo decidido | Costo total | Turnos | Tokens leídos por tarea |\n|---|---:|---:|---:|---:|`);
  for (const b of BRAZOS) {
    const x = res.filter((r) => r.brazo === b && r.bien !== null);
    const m = (k) => x.reduce((a, r) => a + r[k], 0) / x.length;
    console.log(`| ${b} | ${x.filter((r) => r.bien).length} de ${x.length} | US$ ${(m('usd') * x.length).toFixed(3)} | ${m('turnos').toFixed(1)} | ${Math.round(m('tokens'))} |`);
  }
  if (op('salida')) fs.writeFileSync(op('salida'), JSON.stringify(res));
})();
