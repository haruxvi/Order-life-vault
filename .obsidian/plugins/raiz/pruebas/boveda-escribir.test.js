// Escribir en una nota: en la sección que se pidió y no en otra, nunca vacío, y sin tocar nada si hay dudas o falta algo.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const base = carpetaTemporal('escribir');
const V = path.join(base, 'vault');
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: path.join(base, 'datos') };
fs.mkdirSync(path.join(V, '.obsidian'), { recursive: true });
fs.mkdirSync(env.RAIZ_BOVEDA_DATOS);
Object.assign(process.env, env);
const { agregarASeccion, reemplazarSeccion, registrar } = require(BOVEDA);
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 700).replace(/\n/g, ' ⏎ ')}` : ''}`); };
const w = (rel, txt) => (fs.mkdirSync(path.dirname(path.join(V, rel)), { recursive: true }), fs.writeFileSync(path.join(V, rel), txt));
const leer = (rel) => fs.readFileSync(path.join(V, rel), 'utf8').replace(/\nactualizado: \S+/, '').trimEnd();
const intenta = (f, ...a) => { try { return f(...a); } catch (e) { return `error: ${e.message}`; } };

const F = '14 Proyectos/Estado del arte.md';
const N = 'Estado del arte';
const NOTA = `---
# Estado actual
tipo: proyecto
estado: activo
---
# Estado del arte
Intro.

## Semana 1
### Notas
Uno.

## Semana 2
### Notas
Dos.

## 📌 Pendientes:
- Probar

\`\`\`md
## Decisiones
\`\`\`
%%
## Riesgos
%%

## Entrada > Salida
Tres.

## Pagos
### Decisiones
Cuatro.

## Decisiones
Cinco.
`;
const con = (de, a) => { if (!NOTA.includes(de)) throw new Error(de); return NOTA.replace(de, a); };
const CASOS = [
  ['un título vacío no reemplaza la nota entera', reemplazarSeccion, '', 'x', NOTA, /Falta el título/],
  ['un título a medias tampoco, aunque calce con el de la nota', reemplazarSeccion, 'Estado', 'x', NOTA, /no tiene la sección "Estado"\. Tiene: "Estado del arte", "Semana 1", /],
  ['con su ruta, reemplaza la de esa semana', reemplazarSeccion, 'Semana 2 > Notas', 'Nuevo.', con('Dos.', 'Nuevo.'), /^Listo: reemplacé "Estado del arte > Semana 2 > Notas" en/],
  ['con la ruta entera, como la da buscar', agregarASeccion, 'Estado del arte > Semana 1 > Notas', 'Más.', con('Uno.', 'Uno.\nMás.'), /^Listo/],
  ['sin ruta y si calza con varias, pregunta', reemplazarSeccion, 'Notas', 'x', NOTA, /"Estado del arte > Semana 1 > Notas" en la línea 10, "Estado del arte > Semana 2 > Notas" en la línea 14\. Llama de nuevo .+"Nota\.md:14"/],
  ['al agregar también', agregarASeccion, 'Notas', 'x', NOTA, /varias secciones/],
  ['la de más afuera gana a una de adentro', agregarASeccion, 'Decisiones', '- Seis.', con('Cinco.', 'Cinco.\n- Seis.'), /^Listo: agregué a "Decisiones"/],
  ['un título con emoji o dos puntos se reconoce', reemplazarSeccion, 'Pendientes', '- Nada', con('- Probar\n\n```md\n## Decisiones\n```\n%%\n## Riesgos\n%%', '- Nada'), /^Listo: reemplacé "📌 Pendientes:"/],
  ['un título que lleva ">" escrito', agregarASeccion, 'Entrada > Salida', 'Más.', con('Tres.', 'Tres.\nMás.'), /^Listo/],
  ['un texto vacío no borra la sección', reemplazarSeccion, 'Decisiones', ' \n', NOTA, /Falta el texto/],
  ['ni un texto que no llegó', reemplazarSeccion, 'Decisiones', undefined, NOTA, /Falta el texto/],
  ['ni se agrega vacío', agregarASeccion, 'Decisiones', null, NOTA, /Falta el texto/],
  ['el título repetido en el texto no se duplica', reemplazarSeccion, 'Decisiones', '## Decisiones\nNueva.', con('Cinco.', 'Nueva.'), /^Listo/],
  ['otro título en el texto sí queda', agregarASeccion, 'Decisiones', '### Viejas\nOcho.', con('Cinco.', 'Cinco.\n### Viejas\nOcho.'), /^Listo/],
  ['una lista de líneas se escribe en líneas', agregarASeccion, 'Decisiones', ['- a', '- b'], con('Cinco.', 'Cinco.\n- a\n- b'), /^Listo/],
  ['casi el mismo título, si es el único, no crea una sección gemela', agregarASeccion, 'Pendiente', '## Pendiente\n- Leer', con('- Probar\n\n```md\n## Decisiones\n```\n%%\n## Riesgos\n%%', '- Probar\n\n```md\n## Decisiones\n```\n%%\n## Riesgos\n%%\n- Leer'), /^Listo: agregué a "📌 Pendientes:"/],
  ['pero no si calza con el título de la nota', agregarASeccion, 'Estado', 'Siete.', `${NOTA}\n## Estado\nSiete.\n`, /"Estado" .+ creé al final/],
  ['ni si calza con varias', agregarASeccion, 'Semana', 'Siete.', `${NOTA}\n## Semana\nSiete.\n`, /creé al final/],
  ['ni desde la mitad de una palabra', agregarASeccion, 'agos', 'Siete.', `${NOTA}\n## agos\nSiete.\n`, /creé al final/],
  ['reemplazar el título de la nota no la borra', reemplazarSeccion, 'Estado del arte', 'Todo nuevo.', NOTA, /es el título de toda la nota, y reemplazarlo borraría "Semana 1", "Notas", "Semana 2"/],
  ['salvo que el texto nuevo traiga sus apartados', reemplazarSeccion, 'Estado del arte', ['Semana 1', 'Notas', 'Semana 2', 'Pendientes', 'Entrada > Salida', 'Pagos', 'Decisiones'].map((x) => `## ${x}`).join('\n'), `${NOTA.split('Intro.')[0]}${['Semana 1', 'Notas', 'Semana 2', 'Pendientes', 'Entrada > Salida', 'Pagos', 'Decisiones'].map((x) => `## ${x}`).join('\n')}\n`, /^Listo/],
  ['al reemplazar se dice qué apartados se fueron', reemplazarSeccion, 'Semana 1', 'Resumen.', con('### Notas\nUno.', 'Resumen.'), /^Listo: reemplacé "Semana 1" .+ Con ella se fueron sus apartados "Notas"\./],
  ['"(parte 2)" es un nombre que pone buscar: agregar va a la sección', agregarASeccion, 'Estado del arte > Decisiones (parte 2)', '- Seis.', con('Cinco.', 'Cinco.\n- Seis.'), /^Listo: agregué a "Estado del arte > Decisiones"/],
  ['y reemplazar una parte no borra las demás', reemplazarSeccion, 'Decisiones (parte 2)', 'x', NOTA, /es solo una parte de "Decisiones"/],
  ['lo que falta de una ruta se crea en su lugar', agregarASeccion, 'Semana 1 > Tareas', '- Leer', con('Uno.\n', 'Uno.\n\n### Tareas\n- Leer\n'), /creé dentro de "Semana 1"/],
  ['y la ruta entera, al final, si no hay nada', agregarASeccion, 'Semana 3 > Notas', 'Siete.', `${NOTA}\n## Semana 3\n### Notas\nSiete.\n`, /creé al final/],
  ['lo que está en un comentario no es una sección', reemplazarSeccion, 'Riesgos', 'x', NOTA, /no tiene la sección/],
  ['ni lo que está en las propiedades', reemplazarSeccion, 'Estado actual', 'x', NOTA, /no tiene la sección/],
];
for (const [nombre, f, titulo, texto, queda, dice] of CASOS) {
  w(F, NOTA);
  const r = intenta(f, N, titulo, texto);
  caso(nombre, leer(F) === queda.trimEnd() && dice.test(r), `${r}\n${leer(F)}`);
}
w(F, NOTA);
for (let i = 0; i < 2; i++) agregarASeccion(N, 'Semana 3 > Notas', `Vez ${i}.`);
caso('una ruta creada se vuelve a encontrar', leer(F) === `${NOTA}\n## Semana 3\n### Notas\nVez 0.\nVez 1.`, leer(F));
// Dos secciones con el mismo título y en el mismo lugar: solo la línea dice cuál
const DOBLE = '# Curso\n## Notas\nSala 12.\n## Otra\nNada.\n## Notas\nSala 15.';
const doble = (f, ref, titulo, texto) => { w('14 Proyectos/Curso.md', DOBLE); return [intenta(f, ref, titulo, texto), leer('14 Proyectos/Curso.md')]; };
let [r, q] = doble(agregarASeccion, 'Curso', 'Notas', 'x');
caso('dos secciones iguales: no usa la primera, pide la línea', /"Curso > Notas" en la línea 2, "Curso > Notas" en la línea 6\. .+"Nota\.md:6"/.test(r) && q === DOBLE, `${r}\n${q}`);
[r, q] = doble(agregarASeccion, 'Curso.md:6', 'Notas', 'Desde marzo.');
caso('con la línea, como la da buscar, escribe en esa', /^Listo: agregué a "Notas" en/.test(r) && q === `${DOBLE}\nDesde marzo.`, `${r}\n${q}`);
[r, q] = doble(reemplazarSeccion, '14 Proyectos/Curso.md:3', 'Curso > Notas', 'Sala 20.');
caso('también con una línea de adentro, y al reemplazar', /^Listo/.test(r) && q === '# Curso\n## Notas\nSala 20.\n\n## Otra\nNada.\n## Notas\nSala 15.', `${r}\n${q}`);
[r, q] = doble(reemplazarSeccion, 'Curso.md:5', 'Notas', 'x');
caso('una línea que no es de ninguna de las dos no decide', /en la línea 2, .+ en la línea 6/.test(r) && q === DOBLE, `${r}\n${q}`);
const LARGO = `Un párrafo entero con formato de título ${'que sigue y sigue '.repeat(30)}hasta acá`;
w('14 Proyectos/Curso.md', `# Curso\n## ${LARGO}\nUno.\n## Otra\nNada.\n`);
r = intenta(reemplazarSeccion, 'Curso', 'Nada que ver', 'x');
caso('los títulos enormes no llenan el mensaje', r.length < 500 && /"Otra"/.test(r), r);
intenta(agregarASeccion, 'Curso', `${LARGO.slice(0, 150).replace(/\s+\S*$/, '')}…`, 'Dos.');
caso('y se escribe en ellos con el nombre corto que da buscar', /acá\nUno\.\nDos\.\n/.test(leer('14 Proyectos/Curso.md')), leer('14 Proyectos/Curso.md').slice(-60));
w('14 Proyectos/Suelta.md', '---\ntipo: proyecto\n---\n## Notas\nUno.\n');
agregarASeccion('Suelta', 'Suelta > Notas', 'Dos.');
caso('en una nota sin título principal, su nombre también vale en la ruta', leer('14 Proyectos/Suelta.md') === '---\ntipo: proyecto\n---\n## Notas\nUno.\nDos.', leer('14 Proyectos/Suelta.md'));
w('13 Wiki/Registro.md', '# Registro\n');
caso('registrar sin decir qué no anota nada', /Falta el título/.test(registrar({ tipo: 'ingesta' })) && leer('13 Wiki/Registro.md') === '# Registro');

// ── Por MCP: un parámetro mal escrito no llega a la nota
w(F, NOTA);
w('12 Conocimiento/Cielo.md', '# Cielo\nApuntes sobre astronomía y telescopios.\n');
const pide = [
  ['reemplazar_seccion', { nota: N, titulo: 'Decisiones', contenido: 'x' }],
  ['agregar_a_seccion', { nota: N, seccion: 'Decisiones', texto: 'x' }],
  ['reemplazar_seccion', { nota: N, titulo: 'Decisiones', texto: { a: 1 } }],
  ['buscar', { query: 'astronomía' }],
  ['buscar', { consulta: 'astronomía' }],
];
const mcp = spawnSync(process.execPath, [BOVEDA, 'mcp'], { cwd: V, env, encoding: 'utf8', input: pide.map(([name, a], id) => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: a } })).join('\n') + '\n' });
const R = mcp.stdout.trim().split('\n').map((l) => JSON.parse(l)).sort((a, b) => a.id - b.id).map((x) => x.result);
const dijo = (i) => `${R[i].isError ? 'E ' : ''}${R[i].content[0].text}`;
caso('MCP: dice qué falta y qué no existe', /^E error: falta "texto" \(.+\)\. No existe "contenido"\. No hice nada\.$/.test(dijo(0)) && /^E error: falta "titulo".+No existe "seccion"/.test(dijo(1)), `${dijo(0)}\n${dijo(1)}`);
caso('MCP: un objeto no es un texto', /^E error: falta "texto"/.test(dijo(2)), dijo(2));
caso('MCP: buscar sin consulta no dice que no hay nada', /^E error: falta "consulta".+No existe "query"/.test(dijo(3)) && /■ .*Cielo/.test(dijo(4)), `${dijo(3)}\n${dijo(4)}`);
caso('MCP: y la nota sigue igual', leer(F) === NOTA.trimEnd(), leer(F));

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
