// Todo lo que está escrito en una nota se puede encontrar y leer: lo corto, lo largo, lo que va en un bloque de código y un título solo.
// Si algo no cabe en la respuesta, o un archivo no se pudo leer, la respuesta lo dice. Las líneas ocultas con %% y el código de los paneles no salen.
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const base = carpetaTemporal('lectura');
const V = path.join(base, 'vault');
Object.assign(process.env, { RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: path.join(base, 'datos') });
fs.mkdirSync(path.join(V, '.obsidian'), { recursive: true });
fs.mkdirSync(process.env.RAIZ_BOVEDA_DATOS);
const { buscar, seccion, esqueleto, cargarIndice, tokens, estado, proyecto, crearProyecto } = require(BOVEDA);
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 700).replace(/\n/g, ' ⏎ ')}` : ''}`); };
const w = (rel, txt) => (fs.mkdirSync(path.dirname(path.join(V, rel)), { recursive: true }), fs.writeFileSync(path.join(V, rel), txt));
const nota = (nombre, txt) => w(`12 Conocimiento/${nombre}.md`, txt);

(async () => {
  // ── Lo que antes escondía el resto de la nota, o se perdía
  nota('Valla en una línea', '# Valla en una línea\n```npm install```\n\n## Después\nHay una jacaranda.\n');
  nota('Signos sueltos', '# Signos sueltos\nPara ocultar algo escribe `%%` antes.\n\n## Después\nHay una araucaria.\n\nEl descuento es 100%% real.\n\n## Al final\nHay un alerce.\n');
  nota('Valla dentro de otra', '# Valla dentro de otra\n````md\n```js\n````\n\n## Después\nHay un mañío.\n');
  nota('Valla que abre dos veces', '# Valla que abre dos veces\n```md\n```js\n# código del avellano\n```\n\n## Después\nHay un patagua.\n');
  nota('Valla sin cerrar', '# Valla sin cerrar\n```js\nconst quillay = 1;\n\n## Después\nHay un peumo.\n');
  nota('Comentario sin cerrar', '# Comentario sin cerrar\n%%\nEsto quedó abierto con un boldo.\n\n## Después\nHay un canelo.\n');
  nota('Código en un comentario', '# Código en un comentario\n%%\n```js\nconst oculto = "maitén";\n%%\n\n## Después\nHay un arrayán.\n');
  nota('Comentario a medias', '# Comentario a medias\nCompré pan %%para el regalo\ny un ulmo secreto\nque nadie vea%% y un notro.\n\n## Un tepa %%con\nnota%%\nHay un lleuque.\n');
  nota('Kubernetes', '# Kubernetes\n## Reiniciar\nPara reiniciar sin caída:\n\n```bash\nkubectl rollout restart deployment/api\nkubectl rollout status deployment/api\n```\n\n~~~python\n# esto no es un título: litre\n~~~\n');
  nota('Panel', '# Panel\nMis gráficos.\n```dataviewjs\nconst paginasOcultas = dv.pages();\n```\n```base\nviews: tablaOculta\n```\n');
  nota('Casa', '# Casa\n## Wifi\nclave77\n\n## Medidas\nEl living mide 4 por 5 metros.\n');
  nota('Ideas', '# Ideas\n## Podcast de historia\n## App para gatos\n### Nombre\nMichi.\n');
  nota('Signos vitales', '# Signos vitales\nSi la presión < 90 y el pulso > 100, avisar al turno. Usa List<Paciente> y `git clone <url>`.\nCompras: leche<br>huevos<br/>palta. El agua es H<sub>2</sub>O y <span style="color:red">urgente</span>.\n');
  const sale = async (q, re, donde = /./) => { const r = await buscar(q); return re.test(r) && donde.test(r) ? '' : r; };
  for (const [q, re] of [['jacaranda', /Hay una jacaranda/], ['araucaria', /Hay una araucaria/], ['alerce', /Hay un alerce/], ['mañío', /Hay un mañío/], ['patagua', /> Después\n +Hay un patagua/], ['avellano', /· Valla que abre dos veces\n +```js\n +# código del avellano/], ['quillay', /const quillay/], ['peumo', /> Después\n +Hay un peumo/], ['boldo', /con un boldo/], ['canelo', /> Después\n +Hay un canelo/], ['arrayán', /Hay un arrayán/], ['pan', /Compré pan/], ['notro', /y un notro/], ['lleuque', /Un tepa %%con\n +nota%%\n? *Hay un lleuque|Un tepa %%con\n +.*Hay un lleuque/], ['clave del wifi', /Casa > Wifi\n +clave77/], ['podcast', /Ideas > Podcast de historia\n +\(solo el título\)/], ['litre', /# esto no es un título: litre/]]) {
    const r = await sale(q, re);
    caso(`se encuentra "${q}"`, !r, r);
  }
  for (const q of ['paginasOcultas', 'tablaOculta', 'maitén', 'ulmo']) caso(`no sale "${q}"`, /^Sin resultados/.test(await buscar(q)), await buscar(q));
  let r = await buscar('kubectl rollout status');
  caso('dos comandos seguidos no se juntan en una línea', /\n +kubectl rollout restart deployment\/api\n +kubectl rollout status deployment\/api\n?/.test(r) && !/```/.test(r), r);
  r = seccion('Kubernetes', 'Reiniciar');
  caso('leer una sección trae su código', /sin caída:\n```bash\nkubectl rollout restart deployment\/api\nkubectl rollout status deployment\/api\n```\n~~~python/.test(r), r);
  r = seccion('Signos vitales', 'Signos vitales');
  caso('un "<" que no es una etiqueta no borra lo que sigue', /presión < 90 y el pulso > 100, avisar/.test(r) && /List<Paciente>/.test(r) && /git clone <url>/.test(r), r);
  caso('las etiquetas de HTML salen, sin pegar dos palabras', /leche huevos palta/.test(r) && /H2O y urgente\./.test(r), r);
  caso('un título con apartados no se repite como título solo', !/^- Ideas > App para gatos \(/m.test(esqueleto('Ideas')) && /^- Ideas > App para gatos > Nombre \(línea 4, 6 caracteres\)/m.test(esqueleto('Ideas')) && /^- Ideas > Podcast de historia \(línea 2, solo el título\)/m.test(esqueleto('Ideas')), esqueleto('Ideas'));
  nota('Gatos', '# Gatos\nTodo sobre los gatos de la casa: comen dos veces al día y duermen en el sillón del living, junto a la ventana.\n');
  for (let i = 0; i < 12; i++) nota(`Rutina ${i}`, `# Rutina ${i}\n## Estiramientos\n## Fuerza\nPesas ${i}.\n`);
  r = await buscar('estiramientos');
  caso('un título solo que se repite en varias notas sale una vez', r.split('(solo el título)').length === 2 && /\(11 más con la misma frase\)/.test(r), r);
  nota('Mascotas', '# Mascotas\n## Vacunar al hurón\n## Peluquería\nEl martes.\n');
  nota('Veterinaria', '# Veterinaria\nHay que vacunar al hurón antes de abril, con el carnet que está en el cajón de la cocina.\n');
  r = await buscar('vacunar hurón');
  caso('una nota que dice algo va antes que un título solo', r.indexOf('Veterinaria.md') > -1 && r.indexOf('Veterinaria.md') < r.indexOf('Mascotas.md'), r);

  // ── Dos secciones con el mismo título: se puede leer cada una, y se avisa que hay otra
  nota('Curso', '# Curso\n## Semana 1\n### Notas\nDerivadas.\n## Semana 2\n### Notas\nIntegrales.\n## Notas\nSala 12.\n## Notas\nSala 15, desde marzo.\n');
  r = seccion('Curso', 'Notas');
  caso('entrega la de más afuera y nombra las otras, con su línea', /:8 · Curso > Notas\n\nSala 12\./.test(r) && /\(También calza con: "Curso > Semana 1 > Notas" en Curso\.md:3, "Curso > Semana 2 > Notas" en Curso\.md:6, "Curso > Notas" en Curso\.md:10\.\)$/.test(r), r);
  r = seccion('Curso.md:10', 'Notas');
  caso('con la línea que da buscar, entrega esa', /:10 · Curso > Notas\n\nSala 15, desde marzo\.$/.test(r), r);
  r = seccion('12 Conocimiento/Curso.md:7');
  caso('y también sin el título', /:6 · Curso > Semana 2 > Notas\n\nIntegrales\.$/.test(r), r);
  caso('un título único no lleva avisos', /Derivadas\.$/.test(seccion('Curso', 'Semana 1 > Notas')), seccion('Curso', 'Semana 1 > Notas'));
  const parrafo = Array.from({ length: 900 }, (_, i) => `palabra${i}`).join(' ');
  nota('Convertida', `# Convertida\n## ${parrafo} con un ciruelo al final\nCuerpo.\n## Otra\nNada.\n`);
  r = await buscar('ciruelo');
  caso('un párrafo con formato de título se encuentra, con un nombre corto', /Convertida > palabra0 .{100,150}…( \(parte \d\))?\n.*con un ciruelo al final/.test(r) && r.length < 1500, r);
  caso('y no llena las otras respuestas', seccion('Convertida', 'Otra').length < 300 && esqueleto('Convertida').length < 500, esqueleto('Convertida'));
  nota('Resumida', `---\nresumen: ${'muy largo '.repeat(400)}\n---\n# Resumida\nHay un membrillo.\n`);
  r = await buscar('membrillo');
  caso('un resumen enorme tampoco', r.length < 800 && /Hay un membrillo/.test(r), r);

  // ── Lo largo va en partes: el dato del medio se encuentra, se lee, y se avisa que hay más
  const frase = (i) => `Hablamos del punto ${i} de la pauta y nadie tuvo nada que agregar esa tarde.`;
  const charla = Array.from({ length: 700 }, (_, i) => (i === 400 ? 'La llave del taller la guarda Ximena en el estante azul.' : frase(i)));
  nota('Reunión', `# Reunión\n${charla.join('\n')}\n## Acuerdos\nNinguno.\n`);
  nota('Transcripción', `# Transcripción\n${charla.join(' ').replace('Ximena', 'Yasna')}\n`);
  r = await buscar('quién guarda la llave del taller');
  caso('un dato en la mitad de una sección de 50.000 caracteres se encuentra', /Reunión\.md:\d+ · Reunión \(parte \d+\)\n.*guarda Ximena en el estante azul/.test(r) && /Transcripción \(parte \d+\)\n.*guarda Yasna en el estante azul/.test(r), r);
  const [, linea, titulo] = r.match(/Reunión\.md:(\d+) · (Reunión \(parte \d+\))/) || [];
  caso('con la línea donde empieza esa parte', Number(linea) > 300 && Number(linea) <= 402, linea);
  const parte = seccion('Reunión', titulo || 'x');
  caso('la parte se lee entera, y dice cuál sigue', /guarda Ximena/.test(parte) && parte.length <= 4000 && !/recortado/.test(parte) && /\n\(Parte (\d+) de (\d+)\. Sigue en "Reunión \(parte \d+\)"\.\)/.test(parte), parte.slice(-300));
  nota('Taller corto', '# Taller corto\nXimena llama el lunes.\n');
  r = await buscar('Ximena acta final');
  nota('Reunión con cierre', `# Reunión con cierre\n${charla.join('\n')}\nFirma el acta final la secretaria.\n`);
  r = await buscar('Ximena acta final');
  caso('las palabras de una sección se suman aunque estén en partes distintas', /■ .*Reunión con cierre\.md:\d+ /.test(r.split('\n')[1]), r);
  nota('Taller largo', `# Taller largo\nEl barniz del bote se seca en dos horas.\n${charla.join('\n')}\nCompré más barniz para la silla roja.\n`);
  r = await buscar('barniz');
  caso('una sección en partes ocupa un solo lugar en la respuesta', r.split('■').length === 2, r);
  let leido = '';
  for (let t = 'Reunión', i = 0; t && i < 60; i++) {
    const x = seccion('Reunión', t);
    leido += x;
    t = (x.match(/Sigue en "(.+?)"\./) || [])[1];
  }
  caso('siguiendo las partes se lee todo, en orden y una sola vez', charla.every((l) => leido.split(l).length === 2) && leido.indexOf(frase(10)) < leido.indexOf(frase(600)), leido.length);
  caso('la primera dice qué apartados tiene dentro', /\(Dentro tiene: "Acuerdos"\.\)$/.test(seccion('Reunión', 'Reunión')), seccion('Reunión', 'Reunión').slice(-200));
  r = esqueleto('Reunión');
  caso('el esqueleto no repite las partes', /^- Reunión \(línea 1, \d{5} caracteres en \d+ partes\)$/m.test(r) && !/\(parte 2\)/.test(r), r);
  caso('un párrafo enorme se corta donde termina una frase', cargarIndice().notas.find((n) => /Transcripción/.test(n.rel)).secciones.every((s) => /\.$/.test(s.texto)));
  nota('Guion', `# Guion\n\`\`\`bash\n${Array.from({ length: 300 }, (_, i) => `echo "paso ${i}" >> salida.txt`).join('\n')}\n\`\`\`\nFin del guion.\n`);
  const partes = cargarIndice().notas.find((n) => /Guion/.test(n.rel)).secciones.map((s) => s.texto);
  caso('un bloque de código partido sigue siendo código en cada parte', partes.length > 2 && partes.every((x) => /^```bash\necho/.test(x) && x.split('```').length === 3) && /```\nFin del guion\.$/.test(partes[partes.length - 1]), partes.map((x) => `${x.slice(0, 30)}…${x.slice(-30)}`).join('\n'));
  nota('Sin esa sección', `${Array.from({ length: 900 }, (_, i) => `## Apartado número ${i}\nTexto ${i}.`).join('\n')}\n`);
  caso('decir qué secciones hay no pasa del tope', seccion('Sin esa sección', 'Nada').length <= 6000, seccion('Sin esa sección', 'Nada').length);
  nota('Índice', `# Índice\nTexto.\n${Array.from({ length: 900 }, (_, i) => `## Apartado número ${i}\nTexto ${i}.`).join('\n')}\n`);
  r = seccion('Índice', 'Índice');
  caso('ni nombrar los apartados que tiene dentro', r.length < 700 && /"Apartado número 9", .+ y \d{3} más\.\)$/.test(r), r);
  w('12 Conocimiento/pin.txt', 'PIN: 4821');
  w('12 Conocimiento/informe.txt', charla.join(' ').replace('Ximena', 'Zunilda'));
  caso('un documento de una sola línea corta también se lee', /4821/.test(await buscar('pin')), await buscar('pin'));
  r = await buscar('informe llave del taller Zunilda');
  caso('y en uno largo se dice cómo seguir', /informe \(parte \d+\)\n.*guarda Zunilda/.test(r) && /\(Parte 1 de \d+\. Sigue en "informe \(parte 2\)"\.\)/.test(seccion('informe.txt', 'informe')), `${r}\n${seccion('informe.txt', 'informe').slice(-200)}`);

  // ── Lo que no se pudo leer se dice: "no está en tus notas" sería falso
  const PDF = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF';
  caso('sin archivos ilegibles no se dice nada', !/no se pudieron leer/.test((await buscar('zarigüeya')) + estado()), await buscar('zarigüeya'));
  w('12 Conocimiento/Contrato de arriendo.pdf', PDF);
  w('12 Conocimiento/Boleta reservada.pdf', PDF);
  w('12 Conocimiento/Presupuesto.docx', 'PKxxxx');
  w('12 Conocimiento/Vacío.txt', ' \n');
  nota('Reservada', '---\nprivado: true\n---\nMira [[Boleta reservada.pdf]].\n');
  r = await buscar('contrato arriendo');
  caso('un PDF escaneado se encuentra por su nombre y dice que no se pudo leer', /■ .*Contrato de arriendo\.pdf · .*\n +\(no se pudo leer: no tiene texto: parece escaneado\. Se lee una vez, sin gastar tokens: `transcribir "Contrato de arriendo\.pdf"`\)/.test(r) && !/sin texto propio/.test(r), r);
  r = await buscar('zarigüeya');
  caso('sin resultados: dice qué archivos no conoce, sin nombrar los privados', /Ojo: 2 archivo\(s\) no se pudieron leer enteros: Contrato de arriendo\.pdf \(no tiene texto: parece escaneado\), Presupuesto\.docx \([^()]+\)\. Los escaneados se leen una vez, sin gastar tokens: `transcribir "Contrato de arriendo\.pdf"`\. Si puede estar ahí, ábrelo o díselo a la persona\.$/.test(r), r);
  r = await buscar('zarigüeya llave taller');
  caso('con resultados también, si falta alguna palabra', /Ninguna nota usa: zarigüeya\. .+ Además, 2 archivo\(s\) no se pudieron leer enteros: Contrato de arriendo\.pdf \([^()]+\), Presupuesto\.docx \([^()]+\)\. Los escaneados se leen .+`\.$/.test(r), r);
  caso('y si están todas, no se gasta en eso', !/no se pudieron leer/.test(await buscar('llave taller')), await buscar('llave taller'));
  for (let i = 1; i < 4; i++) w(`12 Conocimiento/Acta ${i}.pdf`, PDF);
  r = await buscar('zarigüeya');
  caso('nombra tres y cuenta el resto', /Ojo: 5 archivo\(s\) [^:]+: Acta 1\.pdf \([^()]+\), Acta 2\.pdf \([^()]+\), Acta 3\.pdf \([^()]+\) y 2 más\. Los escaneados se leen una vez, sin gastar tokens: `transcribir "Acta 1\.pdf"`\. Si/.test(r), r);
  for (let i = 1; i < 4; i++) fs.unlinkSync(path.join(V, `12 Conocimiento/Acta ${i}.pdf`));
  caso('estado los nombra', /\n2 archivo\(s\) no se pudieron leer enteros: /.test(estado()) && !/Boleta/.test(estado()), estado());
  r = seccion('Contrato de arriendo.pdf', 'Página 1');
  caso('leerlo no dice que esté vacío', /No se pudo leer: no tiene texto: parece escaneado/.test(r) && !/No tiene texto propio/.test(r), r);
  const enorme = (x) => `${'Una frase del registro que nadie va a leer entera.\n'.repeat(62000)}${x}\n`;
  nota('Registro', `# Registro\nHay un zorzal.\n${enorme('Hay un picaflor.')}`);
  w('12 Conocimiento/Zeta.txt', 'Hay un tiuque.');
  w('12 Conocimiento/Libro.txt', `Hay un chincol.\n${enorme('Hay un tordo.')}`);
  r = (await buscar('zorzal')) + (await buscar('chincol'));
  caso('una nota o un texto de más de 3 millones de caracteres se leen hasta ahí', /Hay un zorzal/.test(r) && /Hay un chincol/.test(r), r.slice(0, 600));
  caso('y se dice', /solo leí los primeros 3 millones de caracteres/.test(esqueleto('Registro')) && /solo leí los primeros 3 millones de caracteres/.test(esqueleto('Libro.txt')) && /Libro\.txt \(muy largo: solo leí el comienzo\)/.test(estado()) && !/Zeta/.test(estado()), `${esqueleto('Registro').slice(0, 300)}\n${esqueleto('Libro.txt').slice(0, 300)}\n${estado()}`);
  for (const x of ['Registro.md', 'Libro.txt', 'Contrato de arriendo.pdf', 'Presupuesto.docx']) fs.unlinkSync(path.join(V, '12 Conocimiento', x));

  // ── Un proyecto con cientos de decisiones muestra las últimas de verdad
  crearProyecto({ nombre: 'Faro', resumen: 'Una app' });
  const F = path.join(V, '14 Proyectos/Faro.md');
  fs.writeFileSync(F, fs.readFileSync(F, 'utf8').replace(/## Estado actual\n.*\n/, '## Estado actual\nListo.\n').replace(/(## Decisiones\n.*\n)/, (m) => `${m}${Array.from({ length: 300 }, (_, i) => `- 2026-01-01: decisión ${i} sobre la forma de guardar los datos de cada persona.`).join('\n')}\n\`\`\`bash\nnpm run ejemplo\n\`\`\`\n`));
  r = await proyecto({ accion: 'ver', proyecto: 'Faro' });
  caso('las últimas decisiones son las últimas, aunque sean 300', /Decisiones \(las \d+ últimas de 300\):/.test(r) && /decisión 299 /.test(r) && !/decisión 200 |npm run ejemplo/.test(r), r);
  r = await require(BOVEDA).contexto({ consulta: 'npm bash ejemplo', proyecto: 'Faro' });
  caso('lo que toca la tarea puede ser un comando, sin la marca de su bloque', /Sobre tu tarea:\nnpm run ejemplo/.test(r) && !/```/.test(r), r);
  r = await proyecto({ accion: 'ver', proyecto: 'Faro' });
  caso('un estado de una palabra también sale', /Estado actual:\nListo\./.test(r), r);
  nota('Plantilla', '# Plantilla\nAsí se escribe una tarea:\n```md\n- [ ] Tarea de ejemplo\n```\n- [ ] Regar el limonero\n');
  r = await buscar('tareas pendientes');
  caso('una tarea de ejemplo, en un bloque de código, no es una tarea', /Regar el limonero/.test(r) && !/Tarea de ejemplo/.test(r), r);

  // ── Privacidad: una etiqueta de verdad cuenta aunque antes haya una valla rara; una dentro del código, no
  nota('Oculta uno', '````md\n```js\n````\n\nEl ciprés es mío. #privado\n');
  nota('Oculta dos', '```npm install```\nEl ciprés es mío. #privado\n');
  nota('Oculta tres', '```js\nEl ciprés es mío.\n\n#privado\n');
  nota('Oculta cuatro', '%%\n#privado\n%%\nEl ciprés es mío.\n');
  nota('Visible', 'Hay un ciprés.\n```md\n#privado\n```\n');
  r = await buscar('ciprés');
  caso('la etiqueta #privado se reconoce con cualquier bloque antes', /Hay un ciprés/.test(r) && !/es mío|Oculta/.test(r), r);

  // ── Notas al azar: cada palabra visible está en una sección, escrita igual, y en la línea que se dice
  let semilla = 7;
  const azar = (n) => ((semilla = (semilla * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  let cuenta = 0;
  const visibles = [];
  const ocultas = [];
  const v = () => { const x = `v${cuenta++}q`; visibles.push(x); return x; };
  const o = () => { const x = `h${cuenta++}q`; ocultas.push(x); return x; };
  const PIEZAS = [
    () => `${'#'.repeat(1 + azar(4))} Título ${v()}`,
    () => `**${v()}** _${v()}_ ==${v()}== ~~${v()}~~ \`${v()}\` [${v()}](http://x.cl/${v()}) [[Nota|${v()}]] <u>${v()}</u> ${v()}<br>${v()}`,
    () => `- ${v()}\n- [ ] ${v()}\n- [x] ${v()}\n1. ${v()}\n- `,
    () => `| ${v()} | b |\n|---|---|\n| ${v()} | ${v()} |`,
    () => `> [!note]- ${v()}\n> ${v()}`,
    () => `\`\`\`js\n# ${v()}\n%% ${v()}\n<div>${v()}</div>\n\`\`\``,
    () => `~~~~\n~~~\n\`\`\`\n## ${v()}\n~~~~`,
    () => `\`\`\`\`md\n\`\`\`bash\n${v()}\n\`\`\`\n${v()}\n\`\`\`\``,
    () => `\`\`\`${v()}\`\`\``,
    () => `usa \`%%\` ${v()}`,
    () => `100%% ${v()}\n`,
    () => `si ${v()} < 90 y ${v()} > 100 o Map<${v()}, ${v()}>`,
    () => `$$\n${v()} < 3\n$$\n[^1]: ${v()}`,
    () => `<details open><summary>${v()}</summary>\n<div class="a">${v()}</div>\n</details>`,
    () => Array.from({ length: 900 + azar(900) }, (_, i) => (i % 300 ? 'relleno.' : v())).join(' '),
    () => `\`\`\`\n${Array.from({ length: 200 + azar(200) }, (_, i) => (i % 90 ? 'x = y + z' : v())).join('\n')}\n\`\`\``,
    () => `%%\n${o()}\n\`\`\`\n${o()}\n%%`,
    () => `${v()} %%aparte\n${o()}\nfin%% ${v()}`,
    () => `## Notas\n${v()}`,
    () => `### ${Array.from({ length: 60 + azar(900) }, (_, i) => (i % 50 ? 'relleno' : v())).join(' ')}`,
    () => `%% ${o()} %%`,
    () => `\`\`\`dataviewjs\n${o()}\n\`\`\``,
    () => `\`\`\`meta-bind-button\nlabel: ${o()}\n\`\`\``,
    () => '\n---\n',
    () => '```\n\n```',
  ];
  const cuerpos = new Map();
  for (let i = 0; i < 160; i++) {
    const txt = `${azar(2) ? '---\ntipo: apunte\n---\n' : ''}${Array.from({ length: 6 + azar(30) }, () => PIEZAS[azar(PIEZAS.length)]()).join(azar(3) ? '\n' : '\n\n')}\n`;
    cuerpos.set(`Azar/Nota ${i}.md`, txt);
    w(`Azar/Nota ${i}.md`, azar(2) ? txt.replace(/\n/g, '\r\n') : txt);
  }
  const donde = new Map();
  const notas = cargarIndice().notas.filter((n) => /^Azar/.test(n.rel));
  for (const n of notas) n.secciones.forEach((s, i) => { for (const x of `${s.titulo}\n${s.texto}`.match(/[vh]\d+q/g) || []) (donde.get(x) || donde.set(x, []).get(x)).push([n, s, n.secciones[i + 1]]); });
  const faltan = visibles.filter((x) => !donde.has(x));
  caso(`las ${visibles.length} palabras visibles de 160 notas al azar están en alguna sección`, visibles.length > 5000 && !faltan.length, faltan.slice(0, 5).map((x) => [...cuerpos].find(([, t]) => t.includes(x)).map((t) => t.slice(Math.max(0, t.indexOf(x) - 200), t.indexOf(x) + 60)).join(': ')).join('\n=====\n'));
  const asoman = ocultas.filter((x) => donde.has(x));
  caso(`y ninguna de las ${ocultas.length} ocultas`, ocultas.length > 500 && !asoman.length, asoman.slice(0, 5).map((x) => [...cuerpos].find(([, t]) => t.includes(x)).map((t) => t.slice(Math.max(0, t.indexOf(x) - 300), t.indexOf(x) + 60)).join(': ')).join('\n=====\n'));
  const sinIndice = visibles.filter((x) => !donde.get(x)?.some(([, s]) => `${s.k} ${s.kt}`.split(' ').includes(tokens(x)[0])));
  caso('y la búsqueda las conoce a todas', !sinIndice.length, sinIndice.slice(0, 5));
  const fuera = [...donde].flatMap(([x, xs]) => xs.filter(([n, s, sig]) => {
    const l = cuerpos.get(n.rel).split('\n').findIndex((y) => y.includes(x)) + 1;
    return s.texto.includes(x) && (l < s.linea || (sig && !sig.parte && l >= sig.linea));
  }).map(([n, s]) => `${x} en ${n.rel}:${s.linea}`));
  caso('cada una entre la línea de su sección y la de la que sigue', !fuera.length, fuera.slice(0, 5));
  const cortadas = notas.flatMap((n, i) => (i % 3 ? [] : n.secciones.filter((s) => s.texto && !seccion(`${n.rel}:${s.linea}`, s.titulo).includes(`\n\n${s.texto}`)).map((s) => `${n.rel}:${s.linea} ${s.titulo}`)));
  caso('y cada sección se puede leer entera, con su título y su línea', !cortadas.length, cortadas.slice(0, 5));
  const largas = notas.flatMap((n) => n.secciones.filter((s) => s.texto.length > 3700).map((s) => `${n.rel} ${s.titulo}: ${s.texto.length}`));
  caso('y toda sección cabe en una respuesta', !largas.length, largas.slice(0, 5));

  console.log(`\n${ok} OK, ${mal} FALLA`);
  process.exit(mal ? 1 : 0);
})();
