// La medición no debe inflar el ahorro, y el costo real debe leer bien los registros de Claude Code.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { BOVEDA, MAIN, carpetaTemporal } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
const { resumirMedicion, usoDe, equivalentes } = require(BOVEDA);
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond && detalle ? `\n      → ${String(detalle).slice(0, 400).replace(/\n/g, ' | ')}` : ''}`); };

// ── Las reglas del ahorro
const t = (min) => new Date(Date.UTC(2026, 0, 1, 10, min)).toISOString();
const fila = (min, herramienta, devueltos, notas, extra) => ({ ts: t(min), herramienta, devueltos, notas, ...extra });
let r = resumirMedicion([fila(0, 'buscar', 100, [['a', 1000]]), fila(1, 'esqueleto', 100, [['a', 1000]]), fila(2, 'seccion', 100, [['a', 1000]])]);
caso('una nota consultada tres veces en una sesión se cuenta una', r.realista === 1000 && r.techo === 1000 && r.devueltos === 300, JSON.stringify(r));
r = resumirMedicion([fila(0, 'seccion', 10, [['a', 1000]]), fila(45, 'seccion', 10, [['a', 1000]])]);
caso('en otra sesión (más de 30 minutos después) se vuelve a contar', r.realista === 2000, JSON.stringify(r));
r = resumirMedicion([fila(0, 'explorar', 10, ['a', 'b', 'c', 'd', 'e'].map((x) => [x, 100]))]);
caso('el agente realista abre 3 notas; el techo, todas', r.realista === 300 && r.techo === 500, JSON.stringify(r));
r = resumirMedicion([fila(0, 'buscar', 50, []), fila(1, 'definiciones', 6000, [])]);
caso('una búsqueda vacía y las definiciones MCP cuestan y no ahorran', r.devueltos === 50 && r.fijo === 6000 && r.realista === 0, JSON.stringify(r));
r = resumirMedicion([{ ts: t(0), herramienta: 'buscar', devueltos: 10, completos: 999999, archivos: 9 }]);
caso('las filas de versiones anteriores no suman ahorro', r.antiguas === 1 && r.techo === 0 && r.consultas === 0, JSON.stringify(r));
r = resumirMedicion([fila(0, 'agregar_a_seccion', 10, [], { reescribir: 500 })]);
caso('la escritura va aparte de la lectura', r.escritos === 10 && r.reescribir === 500 && r.consultas === 0, JSON.stringify(r));

// ── El panel de Obsidian usa las mismas reglas
const src = fs.readFileSync(MAIN, 'utf8');
const deMain = new Function(`${src.slice(src.indexOf('const NOTAS_POR_CONSULTA'), src.indexOf('module.exports = class'))}; return resumirMedicion;`)();
const mezcla = [fila(0, 'buscar', 100, [['a', 900], ['b', 800], ['c', 700], ['d', 600]]), fila(3, 'seccion', 80, [['d', 600]]), fila(50, 'definiciones', 6000, []), fila(51, 'vecinos', 70, [['a', 900]]), { ts: t(52), devueltos: 1, completos: 5 }, fila(53, 'crear_pagina', 9, [], { reescribir: 9 })];
caso('main.js y boveda.js calculan lo mismo', JSON.stringify(deMain(mezcla)) === JSON.stringify(resumirMedicion(mezcla)));

// ── De punta a punta, en un vault de prueba
const base = carpetaTemporal('medicion');
const V = path.join(base, 'vault');
const DATOS = path.join(base, 'datos');
const CONF = path.join(base, 'claude');
fs.mkdirSync(DATOS, { recursive: true });
crearVault(V);
fs.writeFileSync(path.join(V, '00 Dashboard/Diario íntimo.md'), '---\nprivado: true\n---\n# Diario íntimo\n[[Empuje]]\n');
const run = (...a) => execFileSync(process.execPath, [BOVEDA, ...a, '--raiz', V], { encoding: 'utf8', env: { ...process.env, RAIZ_BOVEDA_DATOS: DATOS, CLAUDE_CONFIG_DIR: CONF } });
run('buscar', 'press banca', '--modo', 'palabras');
run('esqueleto', 'Empuje');
run('seccion', 'Empuje', 'Ejercicios');
run('vecinos', 'Empuje');
run('buscar', 'palabrainexistente', '--modo', 'palabras');
const filas = fs.readFileSync(path.join(DATOS, '.boveda-medicion.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
const bytes = fs.statSync(path.join(V, '09 Entrenamiento/Rutinas/Empuje.md')).size;
r = resumirMedicion(filas.slice(0, 3));
caso('buscar + esqueleto + sección de una nota: una sola lectura evitada', r.realista === bytes, `${r.realista} de ${bytes}`);
caso('la medición no nombra notas privadas', !/íntimo/.test(JSON.stringify(filas.map((f) => f.notas))), JSON.stringify(filas));
caso('la búsqueda sin resultados queda anotada', filas.length === 5 && !filas[4].notas.length && filas[4].devueltos > 0);
caso('con un vault chico, medicion admite que no compensa', /no compensa/.test(run('medicion')), run('medicion'));
run('proyecto', 'crear', 'Mi app', '--resumen', 'una app');
run('memoria', 'contexto', 'app', '--proyecto', 'Mi app');
const ctx = fs.readFileSync(path.join(DATOS, '.boveda-medicion.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).slice(5);
caso('el contexto de un proyecto se anota una vez, no dos', ctx.length === 1 && ctx[0].herramienta === 'contexto' && ctx[0].notas.length === 1, JSON.stringify(ctx));

// ── Costo real
const uso = usoDe({ input_tokens: 100, cache_read_input_tokens: 1000, cache_creation_input_tokens: 200, cache_creation: { ephemeral_1h_input_tokens: 40 }, output_tokens: 10 });
caso('pesos: entrada, caché, escritura de 5 min y de 1 h, y salida', Math.abs(equivalentes(uso, 'claude-sonnet-5') - (100 + 100 + 160 * 1.25 + 40 * 2 + 50)) < 1e-9);
caso('pesos: modelos con caché más barata', Math.abs(equivalentes({ ...usoDe(), cache: 1000 }, 'claude-opus-5.5') - 50) < 1e-9 && Math.abs(equivalentes({ ...usoDe(), cache: 1000 }, 'claude-fable-5-2') - 25) < 1e-9);
caso('un modelo sin precio conocido no se inventa', equivalentes(uso, 'otro-modelo') === null);
caso('sin registros, costo lo dice', /No hay sesiones/.test(run('costo')));
const P = path.join(CONF, 'projects', path.resolve(V).replace(/[^A-Za-z0-9]/g, '-'));
const msg = (id, u, tool, model = 'claude-sonnet-5') => JSON.stringify({ type: 'assistant', message: { id, model, usage: u, content: tool ? [tool] : [{ type: 'text', text: 'TEXTO-SECRETO' }] } });
const u1 = { input_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 1000, output_tokens: 0 };
fs.mkdirSync(path.join(P, 's1', 'subagents'), { recursive: true });
fs.writeFileSync(path.join(P, 's1.jsonl'), [msg('m1', u1), msg('m1', u1, { type: 'tool_use', id: 't1', name: 'mcp__raiz-boveda__buscar', input: {} }), msg('x', { input_tokens: 9e9 }, null, '<synthetic>'), '{línea rota', msg('m2', { cache_read_input_tokens: 1000, output_tokens: 10 }, { type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'cat SECRETO' } })].join('\n'));
fs.writeFileSync(path.join(P, 's1', 'subagents', 'a.jsonl'), msg('m3', { input_tokens: 100 }));
const c = run('costo');
// 1000 × 1,25 + 1000 × 0,1 + 10 × 5 + 100 = 1500
caso('costo: cada mensaje una vez, con subagentes y sin mensajes sintéticos', /1 sesión\(es\), 3 llamada/.test(c) && /Costo: 1[.\s]?500 /.test(c), c);
caso('costo: contexto inicial y uso de boveda', /mediana\): 1[.\s]?000 /.test(c) && /boveda: 1 de 1/.test(c), c);
caso('costo: no muestra contenido de la conversación', !/SECRETO/.test(c), c);

// ── Los benchmarks corren y no gastan nada si no se les pide
const B = path.join(__dirname, 'benchmark');
const esc = execFileSync(process.execPath, [path.join(B, 'escala.js'), '--notas', '100'], { encoding: 'utf8' });
caso('benchmark de escala: corre y muestra dónde pierde', /\| 100 \|/.test(esc) && /Palabras raras/.test(esc), esc);
const plan = execFileSync(process.execPath, [path.join(B, 'ab.js')], { encoding: 'utf8' });
caso('benchmark A/B: sin --correr solo muestra el plan', /No se ejecutó nada/.test(plan), plan);
const { BANCOS, PROYECTOS, crearVaultAB, resumir } = require(path.join(B, 'ab.js'));
const PREGUNTAS = Object.values(BANCOS).flat();
const VAB = path.join(base, 'ab');
crearVaultAB(VAB, 60);
caso('benchmark A/B: el vault se genera igual cada vez', (() => { const f = (d) => fs.readdirSync(d, { recursive: true }).filter((x) => x.endsWith('.md')).sort().map((x) => fs.readFileSync(path.join(d, x), 'utf8')).join(''); const otra = path.join(base, 'ab2'); crearVaultAB(otra, 60); return f(VAB) === f(otra); })());
caso('benchmark A/B: cada respuesta modelo pasa y una equivocada no', PREGUNTAS.every((p) => p.bien(p.modelo) && !p.bien('No tengo idea, quizás 999.')), PREGUNTAS.filter((p) => !p.bien(p.modelo) || p.bien('No tengo idea, quizás 999.')).map((p) => p.id).join());
for (const banco of Object.keys(PROYECTOS)) {
  crearVaultAB(path.join(base, banco), 20, banco);
  const nota = fs.readFileSync(path.join(base, banco, `14 Proyectos/${PROYECTOS[banco].nombre}.md`), 'utf8');
  const faltan = BANCOS[banco].filter((p) => p.bien(nota) === (p.modelo === 'NO ESTÁ')).map((p) => p.id);
  caso(`benchmark A/B: todo lo que se pregunta de ${PROYECTOS[banco].nombre} está en su nota, y lo que no está, no`, !faltan.length, faltan.join());
}
const f = (brazo, rep, id, eq, bien) => ({ brazo, rep, id, eq, bien, vueltas: 1, usd: 0 });
const res = resumir([f('sin', 1, 'a', 100, true), f('con', 1, 'a', 50, true), f('sin', 1, 'b', 100, true), f('con', 1, 'b', 90, false), f('sin', 2, 'a', 100, true), { ...f('con', 2, 'a', 0, false), error: 'x' }]);
caso('benchmark A/B: compara solo pares completos y cuenta aciertos', res.con.pares === 2 && Math.round(res.con.cambio) === -30 && res.con.aciertos === 1 && res.con.errores === 1, JSON.stringify(res));

// ── El buscador: lo que se corrigió con el benchmark
const VB = path.join(base, 'buscador');
const DB = path.join(base, 'datos-buscador');
fs.mkdirSync(DB, { recursive: true });
const w = (rel, txt) => (fs.mkdirSync(path.dirname(path.join(VB, rel)), { recursive: true }), fs.writeFileSync(path.join(VB, rel), txt));
w('.obsidian/app.json', '{}');
for (let i = 10; i < 40; i++) w(`01 Diario/2026-01-${i}.md`, `# Día ${i}\nMe dolió la rodilla.\n`);
w('08 Académico/Redes/Laboratorio.md', '# Laboratorio\nLas clases prácticas usan el puerto 8443.\n');
w('08 Académico/Cálculo/Certamen 1.md', '# Certamen 1\nEntran los límites y las derivadas.\n');
w('08 Académico/Cálculo/Certamen 2.md', '# Certamen 2\nEntran las integrales impropias y las series.\n');
w('10 Agenda/Control.md', '# Control\nEl kinesiólogo vio la rodilla: es el menisco.\n');
w('14 Proyectos/Faro.md', `---\ntipo: proyecto\nestado: activo\n---\n# Faro\n## Estado actual\nFunciona.\n## Decisiones\n${Array.from({ length: 80 }, (_, i) => (i === 4 ? '- 2025-01-05: los adjuntos no pasan de 25 MB.' : `- 2025-02-${i}: cambiar el color ${i}, porque el anterior no se leía bien con el sol de frente.`)).join('\n')}\n`);
let sesion = 0; // cada consulta, una sesión distinta: en la misma, la segunda vez la nota puede venir entera (boveda-sesion.test.js)
const bus = (...a) => execFileSync(process.execPath, [BOVEDA, ...a, '--raiz', VB], { encoding: 'utf8', env: { ...process.env, RAIZ_BOVEDA_DATOS: DB, CLAUDE_CODE_SESSION_ID: `s${sesion++}` } });
let s = bus('buscar', 'rodilla especialista', '--modo', 'palabras');
caso('una frase repetida en 30 diarios sale una vez y no tapa la respuesta', /menisco/.test(s) && (s.match(/Me dolió la rodilla/g) || []).length === 1 && /29 más con la misma frase/.test(s), s);
caso('avisa qué palabra no usa ninguna nota', /Ninguna nota usa: especialista/.test(s), s);
caso('el aviso conserva la ñ y las tildes', /tamaño, máximo/.test(bus('buscar', 'tamaño máximo adjuntos', '--modo', 'palabras')));
caso('singular y plural se encuentran', /Laboratorio/.test(bus('buscar', 'clase práctica', '--modo', 'palabras')));
caso('un número suelto distingue notas', /■ [^\n]*Certamen 2/.test(bus('buscar', 'certamen 2', '--modo', 'palabras').split('\n')[1]));
caso('la carpeta cuenta: "puerto de Redes"', !/Ninguna nota usa/.test(bus('buscar', 'puerto redes', '--modo', 'palabras')));
s = bus('buscar', 'Faro tamaño máximo adjuntos fotos', '--modo', 'palabras');
caso('una línea dentro de una lista larga gana a las secciones cortas que solo comparten el título', /25 MB/.test(s.split('\n')[2]), s);
w('README.md', '# Vault\nMemoria dinámica y punteros para tus agentes. Memoria dinámica.\n');
w('08 Académico/Informática/Heap.md', '# Heap\nLa memoria dinámica se pide con new.\n');
caso('las notas de la persona van antes que la documentación del vault', /Heap\.md/.test(bus('buscar', 'memoria dinámica', '--modo', 'palabras').split('\n')[1]));
s = bus('proyecto', 'ver', 'Faro');
caso('el proyecto dice cuántas decisiones no muestra', /las 6 últimas de 80/.test(s) && /usa `buscar`/.test(s), s);
s = bus('memoria', 'contexto', 'subir adjuntos', '--proyecto', 'Faro');
caso('el contexto trae la decisión antigua que toca la tarea', /25 MB/.test(s), s);
const AG = fs.readFileSync(path.join(__dirname, '../../../../AGENTS.md'), 'utf8');
const REG = fs.readFileSync(path.join(__dirname, '../../../../13 Wiki/Reglas.md'), 'utf8');
caso('AGENTS.md solo nombra secciones que existen en Reglas', [...AG.matchAll(/seccion "Reglas" "([^"]+)"/g)].every((m) => REG.split('\n').some((l) => /^## /.test(l) && l.includes(m[1]))));

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
