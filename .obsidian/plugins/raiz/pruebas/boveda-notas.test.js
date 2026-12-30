// Las notas de una persona, como las escribe de verdad: lo privado marcado de cualquier forma, enlaces de todo tipo, alias, etiquetas,
// propiedades y tareas sin marcar.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const base = carpetaTemporal('notas');
const V = path.join(base, 'vault');
fs.mkdirSync(path.join(V, '.obsidian'), { recursive: true });
process.env.RAIZ_VAULT = V;
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos');
fs.mkdirSync(process.env.RAIZ_BOVEDA_DATOS);
const run = (...a) => spawnSync(process.execPath, [BOVEDA, ...a], { cwd: V, encoding: 'utf8', env: process.env, maxBuffer: 1e8 }).stdout;
const w = (rel, txt) => {
  fs.mkdirSync(path.dirname(path.join(V, rel)), { recursive: true });
  fs.writeFileSync(path.join(V, rel), txt);
};
let ok = 0;
let mal = 0;
const caso = (nombre, cond, detalle = '') => {
  cond ? ok++ : mal++;
  console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond && detalle ? `\n      → ${String(detalle).slice(0, 400).replace(/\n/g, ' | ')}` : ''}`);
};

// ── Todas las formas razonables de marcar una nota
const SI = {
  'privado: true': '---\nprivado: true\n---\n',
  'privado: sí': '---\nprivado: sí\n---\n',
  'Privado: true': '---\nPrivado: true\n---\n',
  'private: true': '---\nprivate: true\n---\n',
  'con un comentario': '---\nprivado: true # no mostrar\n---\n',
  'entre comillas': '---\n"privado": "true"\n---\n',
  'espacio antes de los dos puntos': '---\nprivado : true\n---\n',
  'saltos de Windows': '---\r\nprivado: true\r\n---\r\n',
  'marca BOM al comienzo': '\ufeff---\nprivado: true\n---\n',
  'marca BOM y etiqueta': '\ufeff---\ntags: [privado]\n---\n',
  'espacios tras los guiones': '--- \nprivado: true\n--- \n',
  'propiedades mal puestas': '\n---\nprivado: true\n---\n',
  'tags en lista': '---\ntags:\n  - trabajo\n  - privado\n---\n',
  'tags entre corchetes': '---\ntags: [trabajo, privado]\n---\n',
  'tags entre corchetes y comillas': '---\ntags: ["trabajo", "#privado"]\n---\n',
  'tags con coma': '---\ntags: trabajo, privado\n---\n',
  'tag: privado': '---\ntag: privado\n---\n',
  'tags privado/salud': '---\nTags: [Privado/salud]\n---\n',
  '#privado en el texto': 'Hola #privado\n',
  '#privado/salud en el texto': '- hoy fui al doctor #privado/salud\n',
};
const NO = {
  'sin nada': '',
  'privado: false': '---\nprivado: false\n---\n',
  'privado vacío': '---\nprivado:\ntipo: nota\n---\n',
  'un título': '# Privado\n',
  'en código': 'Usa `#privado`, `pon #privado al final` o `privado: true`\n```\n#privado\nprivado: true\n```\n',
  'otra etiqueta': '---\ntags: [privados, no-privado]\n---\n#privados #privado-no\n',
};
const TODAS = [...Object.keys(SI), ...Object.keys(NO)];
const nota = (n) => `${TODAS.indexOf(n)} ${n.replace(/[:"#/]/g, '')}.md`; // con número: en Windows y Mac «privado» y «Privado» serían el mismo archivo
for (const [n, t] of Object.entries(SI)) w(`12 Conocimiento/Si ${nota(n)}`, `${t}La palabra zanahoria.\n`);
for (const [n, t] of Object.entries(NO)) w(`12 Conocimiento/No ${nota(n)}`, `${t}La palabra zanahoria.\n`);
const notas = require(BOVEDA).cargarIndice().notas;
const de = (rel) => notas.find((n) => path.basename(n.rel) === rel);
for (const n of Object.keys(SI)) caso(`privada: ${n}`, de(`Si ${nota(n)}`).privada && !de(`Si ${nota(n)}`).secciones.length);
for (const n of Object.keys(NO)) caso(`no privada: ${n}`, !de(`No ${nota(n)}`).privada);
let s = run('buscar', 'zanahoria', '--limite', '40');
caso('buscar solo muestra las que no son privadas', /■ .*No /.test(s) && !/■ .*Si /.test(s), s);

// ── Lo que cuelga de una nota privada: con paréntesis en el nombre, dentro de una tabla, con %20, sin enlazar
w('02 Diario/Reservada.md', `---
privado: true
---
![[Foto (1).png]] y ![](../07%20Adjuntos/Radiograf%C3%ADa%20(2).png)
| a | b |
|---|---|
| ![[Informe (final).csv\\|informe]] | [examen](<../07 Adjuntos/Examen médico [3].txt>) |
El audio es Voz (4).mp3, sin enlace. ![[gran-logo.png]]
También 07%20Adjuntos/Nota%20cl%C3%ADnica.txt y obsidian://open?vault=v&file=Receta%20%C3%BAnica.txt
`);
for (const [f, t] of Object.entries({ 'Foto (1).png': 'x', 'Radiografía (2).png': 'x', 'Informe (final).csv': 'rubro,monto\nembargo,900\n', 'Examen médico [3].txt': 'colesterol altísimo\n', 'Voz (4).mp3': 'x', 'Nota clínica.txt': 'glucosa disparada\n', 'Receta única.txt': 'glucosa en ayunas\n', 'Otra foto (1).png': 'x', 'Público (1).txt': 'colesterol explicado en general\n', 'Clase (5).mp3': 'x', 'mi-Foto (1).png': 'x', 'logo.png': 'x', 'gran-logo.png': 'x' })) w(`07 Adjuntos/${f}`, t);
w('12 Conocimiento/Pública.md', '# Pública\n![[Otra foto (1).png]] ![[mi-Foto (1).png]] [[Público (1).txt]]\n');
s = run('buscar', 'colesterol', 'embargo', 'glucosa');
caso('los documentos de una nota privada no salen', /Público \(1\)\.txt/.test(s) && !/altísimo|900|médico|Informe|disparada|ayunas/.test(s), s);
s = run('imagenes');
caso('ni sus imágenes', /Otra foto \(1\)\.png/.test(s) && !/Radiograf|\/Foto \(1\)|gran-logo/.test(s), s);
caso('una imagen pública no se esconde porque otra privada termine igual', /\/logo\.png/.test(s), s);
caso('y las demás dicen qué nota las usa', /Otra foto \(1\)\.png.*Pública/.test(s) && /mi-Foto \(1\)\.png/.test(s), s);
s = run('transcribir');
caso('ni sus audios', /Clase \(5\)\.mp3/.test(s) && !/Voz/.test(s), s);
w('02 Diario/Enorme.md', `---\nprivado: true\n---\n${'una línea del diario de siempre\n'.repeat(110000)}[[Carta.txt]]\n`);
w('07 Adjuntos/Carta.txt', 'texto delicadísimo de la carta\n');
s = run('buscar', 'delicadísimo');
caso('tampoco lo que nombra una nota privada enorme', !/■/.test(s), s);
// ── Ni el código o las páginas que enlaza: esté el repo en el vault, alrededor o dentro, y se llegue al vault por donde se llegue
{
  const R = path.join(base, 'casa');
  const pon = (rel, txt) => {
    fs.mkdirSync(path.dirname(path.join(R, rel)), { recursive: true });
    fs.writeFileSync(path.join(R, rel), txt);
  };
  const py = (n) => `from libre import sumar\n\ndef secreta${n}(x):\n    return x\n\nsumar(1, secreta${n}(2))\n`;
  const js = (n) => `import { restar } from './libre.js';\nfunction secreta${n}(x) {\n  return x;\n}\nrestar(1, secreta${n}(2));\n`;
  const codigo = (dir) => {
    pon(`${dir}libre.py`, 'def sumar(a, b):\n    return a + b\n\nsumar(1, 2)\n');
    pon(`${dir}libre.js`, 'export function restar(a, b) {\n  return a - b;\n}\nrestar(1, 2);\n');
    pon(`${dir}claves.py`, py(0));
    pon(`${dir}resumen.html`, `<script type="module">\n${js(1)}</script>\n`);
    pon(`${dir}otro más (2).js`, js(2));
    pon(`${dir}ref.py`, py(3));
    pon(`${dir}marco.html`, `<script type="module">\n${js(4)}</script>\n`);
    pon(`${dir}tabla.py`, py(5));
    pon(`${dir}a.c`, 'int secreta6(int x) {\n  return x;\n}\n');
    pon(`${dir}lista.ts`, js(7));
    pon(`${dir}c#.py`, py(8));
    pon(`${dir}suelto.py`, py(9));
    pon(`${dir}objeto.html`, `<script type="module">\n${js(10)}</script>\n`);
    pon(`${dir}por parámetro.py`, py(11));
    pon(`${dir}copiado.js`, js(12));
  };
  pon('mi vault/.obsidian/app.json', '{}');
  pon('mi vault/.git/HEAD', 'ref: refs/heads/main\n');
  pon('mi vault/02 Diario/Secreta.md', `---
privado: true
---
[[claves.py]] ![[adjuntos/resumen.html|resumen]] [así](../adjuntos/otro%20m%C3%A1s%20(2).js "título") [[a.c]] [[lista.ts#L3]]
<iframe src="adjuntos/marco.html?x=1"></iframe> <object data=adjuntos/objeto.html></object>
[numeral](../adjuntos/c%23.py#L2) <file:///C:/x/adjuntos/suelto.py>
[copiada](obsidian://open?vault=mi%20vault&file=adjuntos%2Fpor%20par%C3%A1metro.py) y obsidian://open?path=%2Fx%2Fcopiado.js
| a | [[tabla.py\\|la tabla]] |
Hoy arreglé libre.py sin enlazarlo.

[r]: ../adjuntos/ref.py
`);
  codigo('mi vault/adjuntos/');
  const pide = (vault, cwd, ...a) => spawnSync(process.execPath, [BOVEDA, ...a], { cwd: path.join(R, cwd), encoding: 'utf8', env: { ...process.env, RAIZ_VAULT: path.join(R, vault), RAIZ_BOVEDA_DATOS: datos } }).stdout;
  const datos = path.join(base, 'datos-casa');
  fs.mkdirSync(datos);
  const quien = (t) => (t.match(/^- .+?:\d+/gm) || []).map((x) => x.slice(2)).sort().join(' ');
  const usan = (vault, cwd) => ['sumar', 'restar'].map((f) => quien(pide(vault, cwd, 'usos', f))).join(' ');
  let r = usan('mi vault', 'mi vault');
  caso('el código que enlaza una nota privada no sale en usos; el que solo nombra, sí', r === 'adjuntos/libre.py:4 adjuntos/libre.js:4', r);
  r = pide('mi vault', 'mi vault', 'contexto', 'secreta0 secreta1 secreta2 secreta3 secreta4 secreta5 secreta6 secreta7 secreta8 secreta9 secreta10 secreta11 secreta12', '--alcance', 'codigo');
  caso('ni en contexto', /usa esas palabras/.test(r) && !/secreta\d+\(/.test(r), r);
  r = pide('mi vault', 'mi vault', 'usos', 'a.c');
  caso('ni preguntando por el archivo', /No encuentro/.test(r), r);
  // El vault dentro de un repo más grande: lo que se llama igual fuera del vault no es suyo
  pon('.git/HEAD', 'ref: refs/heads/main\n');
  pon('src/claves.py', 'from libre import sumar\nsumar(5, 6)\n');
  fs.rmSync(path.join(R, 'mi vault/.git'), { recursive: true });
  r = usan('mi vault', '.');
  caso('ni con el vault dentro de otro repo', r === 'mi vault/adjuntos/libre.py:4 src/claves.py:2 mi vault/adjuntos/libre.js:4', r);
  fs.symlinkSync(path.join(R, 'mi vault'), path.join(base, 'enlace'), 'junction');
  r = usan('../enlace', '.');
  caso('ni si al vault se llega por un enlace', r === 'mi vault/adjuntos/libre.py:4 src/claves.py:2 mi vault/adjuntos/libre.js:4', r);
  // Un proyecto con su propio repo dentro del vault
  codigo('mi vault/14 Proyectos/app/');
  pon('mi vault/14 Proyectos/app/.git/HEAD', 'ref: refs/heads/main\n');
  r = usan('mi vault', 'mi vault/14 Proyectos/app');
  caso('ni en un repo que está dentro del vault', r === 'libre.py:4 libre.js:4', r);
}
w('12 Conocimiento/Libro.md', `# Libro\n\n## Relleno\n${'una línea cualquiera del libro\n'.repeat(20000)}\n## Final\nEl asesino es el mayordomo.\n`);
s = run('buscar', 'asesino mayordomo');
caso('una nota larga (600 KB) se busca completa', /Libro\.md:20\d+ · Libro > Final[\s\S]*mayordomo/.test(s), s);

// ── Los enlaces entre notas, en todas sus formas
w('12 Conocimiento/Destino largo.md', '# Destino largo\nLlegaste.\n');
const FORMAS = { simple: '[[Destino largo]]', 'con alias': '[[Destino largo|otro]]', 'en una tabla': '| a |\n|---|\n| [[Destino largo\\|otro]] |', 'con sección': '[[Destino largo#Uno|otro]]', 'sección en una tabla': '| [[Destino largo#Uno\\|otro]] |', 'con ruta y .md': '[[12 Conocimiento/Destino largo.md]]', 'estilo Markdown': '[otro](Destino%20largo.md)', 'Markdown con ruta y sección': '[otro](../12%20Conocimiento/Destino%20largo.md#uno)', 'Markdown entre < >': '[otro](<Destino largo.md>)' };
for (const [n, t] of Object.entries(FORMAS)) w(`12 Conocimiento/Enlaza ${n.replace(/[<>.]/g, '').trim()}.md`, `# X\n${t}\n`);
s = run('vecinos', 'Destino largo', '--limite', '30');
for (const n of Object.keys(FORMAS)) caso(`se reconoce el enlace ${n}`, s.includes(`Enlaza ${n.replace(/[<>.]/g, '').trim()}.md`), s);
w('12 Conocimiento/Web.md', '# Web\n[léeme](https://github.com/x/y/Destino.md) [pdf](http://a.cl/b.pdf)\n');
caso('una página web no es un enlace entre notas', /Enlaza a \(0\)/.test(run('vecinos', 'Web')), run('vecinos', 'Web'));

// ── Alias y etiquetas de Obsidian: también por ahí se encuentra
w('12 Conocimiento/Rosa.md', '---\naliases: [Nona, "Abuelita Rosa"]\ntags: [linaje/materno, recetario]\n---\n# Rosa\nVive en Talca y teje.\n');
w('12 Conocimiento/K8s.md', '---\naliases:\n  - Kubernetes\ntags: despliegue\n---\n# K8s\nOrquesta contenedores.\n');
w('12 Conocimiento/Casa.md', '# Casa\nVendimos el auto #mudanzaGrande y compramos cajas. Usa `#inventada` si quieres.\n');
for (const [q, f] of Object.entries({ nona: 'Rosa', 'abuelita rosa': 'Rosa', materno: 'Rosa', recetario: 'Rosa', kubernetes: 'K8s', despliegue: 'K8s', '#despliegue': 'K8s', mudanza: 'Casa' })) caso(`buscar "${q}" llega a ${f}`, new RegExp(`■ 12 Conocimiento/${f}\\.md`).test(run('buscar', q)), run('buscar', q));
caso('una nota se abre por su alias', /K8s\.md/.test(run('esqueleto', 'Kubernetes')), run('esqueleto', 'Kubernetes'));
caso('y dice sus etiquetas', /tags: linaje\/materno, recetario/.test(run('esqueleto', 'Rosa')), run('esqueleto', 'Rosa'));
caso('una etiqueta dentro de código no cuenta', !/inventada/.test(run('esqueleto', 'Casa')), run('esqueleto', 'Casa'));

// ── Lo que vive en las propiedades: el autor de un libro, la sala de un ramo, lo que se escribió en los campos del diario
w('11 Biblioteca/Rayuela.md', '---\ncssclasses:\n  - raiz-panel\ntipo: medio\ncategoria: libro\nportada: https://covers.example/rayuela.jpg\ncreador: "Julio Cortázar"\ngeneros:\n  - novela\nfavorito: false\nprogreso: 0\n---\n```dataviewjs\nx\n```\n');
w('08 Académico/Redes/Redes.md', '---\ntipo: asignatura\nprofesor: "Juan Soto"\nhorario:\n  - dia: lunes\n    inicio: "10:00"\n    sala: B12\nnotaAprobacion: 4\nresumen: "Cómo se comunican los equipos"\n---\n# Redes\n## Apuntes\nLas siete capas del modelo OSI, una por una.\n');
w('02 Diario/2026-03-01.md', '---\ntipo: diaria\nsueno: 7\npregunta: "¿Qué te hizo feliz hoy?"\nrespuesta: "Tomar once con mi hermana en Limache"\n---\n# Hoy\n- nada especial que contar\n');
w('02 Diario/2026-03-02.md', '---\ntipo: diaria\nsueno: 6\npregunta: "¿Qué te hizo feliz hoy?"\nrespuesta: ""\n---\n# Hoy\n- nada especial que contar\n');
s = run('buscar', 'libros de cortazar');
caso('el autor de un libro se encuentra', /Rayuela\.md:2 · Propiedades\n +categoria: libro; creador: Julio Cortázar; generos: novela\n/.test(s), s);
s = run('buscar', 'en qué sala es Redes');
caso('la sala de un ramo también, aunque esté anidada', /Redes\.md:2 · Propiedades[\s\S]*Juan Soto[\s\S]*sala: B12/.test(s), s);
s = run('buscar', 'hermana Limache');
caso('y lo que se respondió en el diario, sin los números', /2026-03-01\.md:2 · Propiedades\n +pregunta: ¿Qué te hizo feliz hoy\?; respuesta: Tomar once/.test(s) && !/sueno/.test(s), s);
caso('la pregunta del día sin respuesta no llena los resultados', !/2026-03-02/.test(run('buscar', 'qué te hizo feliz')), run('buscar', 'qué te hizo feliz'));
caso('se pueden leer como una sección', /creador: Julio Cortázar/.test(run('seccion', 'Rayuela', 'Propiedades')), run('seccion', 'Rayuela', 'Propiedades'));

// ── "¿Qué tengo pendiente?": las tareas sin marcar y los eventos que vienen, sin nada privado
const dia = (d) => {
  const x = new Date();
  x.setDate(x.getDate() + d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
w('12 Conocimiento/Hogar.md', `# Hogar\n## Arreglos\n- [ ] Comprar pintura 📅 ${dia(-90)}\n- [ ] Llamar al gasfiter [vence:: ${dia(1)}] [prioridad:: alta]\n- [x] Pagar la luz\n- [ ] \n- [ ] Ordenar la bodega\n`);
w('10 Agenda/Dentista.md', `---\ntipo: evento\ntitulo: "Dentista"\nfecha: ${dia(4)}\nhora: "16:30"\nlugar: "Clínica Sur"\n---\n# Dentista\n`);
w('10 Agenda/Pasado.md', `---\ntipo: evento\ntitulo: "Cumpleaños viejo"\nfecha: ${dia(-4)}\n---\n# Pasado\n`);
w('02 Diario/Terapia.md', '---\ntags: [privado]\n---\n- [ ] Hablar de lo secreto\n');
w('00 Dashboard/Guía.md', '# Guía\n- [ ] Instala esto\n');
s = run('buscar', '¿qué tengo pendiente esta semana?');
caso('las tareas sin marcar salen en orden: por vencer, sin fecha, vencidas hace mucho', s === `Pendiente: 4 tarea(s) sin marcar o evento(s) por venir.\n- ${dia(1)} (mañana) Llamar al gasfiter · 12 Conocimiento/Hogar.md:2\n- ${dia(4)} (en 4 días) 16:30 Dentista, Clínica Sur · 10 Agenda/Dentista.md\n- Ordenar la bodega · 12 Conocimiento/Hogar.md:2\n- ${dia(-90)} (venció hace 90 días) Comprar pintura · 12 Conocimiento/Hogar.md:2\n`, s);
s = run('buscar', 'tareas pendientes de la bodega');
caso('con un tema, solo las de ese tema y además las notas', /^Pendiente: 1 [\s\S]*Ordenar la bodega[\s\S]*■ 12 Conocimiento\/Hogar\.md/.test(s), s);
s = run('buscar', 'tareas de conocimiento');
caso('aunque ninguna nota hable del tema', /^Pendiente: 3 [\s\S]*gasfiter/.test(s), s);
s = run('buscar', 'tareas de agenda en Dentista');
caso('una búsqueda sin tareas del tema no las agrega', !/gasfiter/.test(s), s);
caso('una búsqueda común no las muestra', !/Pendiente:/.test(run('buscar', 'bodega')), run('buscar', 'bodega'));

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exitCode = mal ? 1 : 0;
