// Un proyecto que crece: que llegue la decisión correcta entre muchas, que lo nuevo mande, lo que llega solo al escribir y las partes de una app.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };

const base = carpetaTemporal('largo');
const V = path.join(base, 'vault');
const DATOS = path.join(base, 'datos');
fs.mkdirSync(DATOS, { recursive: true });
crearVault(V);
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS };
const correr = (cwd, a, input) => { try { return execFileSync(process.execPath, [BOVEDA, ...a], { cwd, env, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim(); } catch (e) { return `${e.stdout || ''}${e.stderr || ''}`; } };
const A = path.join(base, 'app');
const archivos = {
  'pagos/cobro.js': "const { pedirBanco } = require('./banco');\nfunction cobrarPedido(p) {\n  return pedirBanco(p.total);\n}\nfunction reembolsarPedido(p) {\n  return pedirBanco(-p.total);\n}\nmodule.exports = { cobrarPedido, reembolsarPedido };\n",
  'pagos/banco.js': "const { registrarPago } = require('./libro');\nfunction pedirBanco(n) {\n  return registrarPago(n);\n}\nmodule.exports = { pedirBanco };\n",
  'pagos/libro.js': 'function registrarPago(n) {\n  return n;\n}\nmodule.exports = { registrarPago };\n',
  'usuarios/sesion.js': "const { hallarUsuario } = require('./cuentas');\nfunction abrirSesion(u) {\n  return hallarUsuario(u);\n}\nmodule.exports = { abrirSesion };\n",
  'usuarios/cuentas.js': "const { leerPerfil } = require('./perfil');\nfunction hallarUsuario(u) {\n  return leerPerfil(u);\n}\nmodule.exports = { hallarUsuario };\n",
  'usuarios/perfil.js': 'function leerPerfil(u) {\n  return u;\n}\nmodule.exports = { leerPerfil };\n',
};
for (const [f, t] of Object.entries(archivos)) { fs.mkdirSync(path.dirname(path.join(A, f)), { recursive: true }); fs.writeFileSync(path.join(A, f), t); }
execFileSync('git', ['init', '-q'], { cwd: A });
correr(V, ['conectar', A, '--proyecto', 'Tienda', '--resumen', 'Vende cosas']);
correr(V, ['proyecto', 'crear', 'Otra app']);
const run = (...a) => correr(A, a);
const MEM = path.join(V, '15 Agentes/Memoria/memoria.jsonl');
fs.mkdirSync(path.dirname(MEM), { recursive: true });
const dia = (d) => new Date(Date.now() - d * 86400000).toISOString();
const poner = (xs) => fs.writeFileSync(MEM, xs.map((x) => JSON.stringify({ ts: dia(x.d || 1), tipo: 'decision', proyecto: 'Tienda', etiquetas: [], ...x })).join('\n') + '\n');
const ruido = Array.from({ length: 200 }, (_, i) => ({ id: `m-r${i}`, d: i, tipo: 'hecho', texto: `El módulo ${i} del panel usa la grilla ${i * 7} y su color sale de la guía.` }));

// ── Encontrar lo que importa
poner([...ruido, { id: 'm-iva', d: 330, texto: 'El cobro se redondea al peso, porque el banco rechaza los decimales.' }, { id: 'm-foto', d: 200, texto: 'Las imágenes no pasan de 4 MB.' }, { id: 'm-otra', d: 1, proyecto: 'Otra app', texto: 'Cobrar con decimales y sin redondear.' }]);
let s = run('contexto', 'revisa cómo cobramos con decimales');
caso('una decisión vieja llega entre cientos, aunque se pida con otra forma', /m-iva/.test(s), s);
caso('y va antes que la de otro proyecto', s.indexOf('m-otra') < 0 || s.indexOf('m-iva') < s.indexOf('m-otra'), s);
s = run('contexto', 'sube el tamaño máximo de las fotos');
caso('entiende sinónimos: fotos e imágenes', /m-foto/.test(s), s);
poner(Array.from({ length: 30 }, (_, i) => ({ id: `m-p${i}`, d: i, texto: `El pago con tarjeta número ${i} pasa por ${['la cola', 'el banco', 'la caja', 'el registro', 'la revisión'][i % 5]} y queda anotado en el libro del día para poder cuadrar la caja al cierre de la semana ${i}.` })));
s = run('contexto', 'pago con tarjeta');
caso('los primeros van enteros y el resto en una línea corta', (s.match(/^- .*cierre de la semana \d+\. \(m-p\d+ · /gm) || []).length >= 8 && /Más recuerdos que rozan el tema/.test(s) && (s.match(/… \(m-p\d+\)/g) || []).length >= 3, s);
caso('sin pasar el presupuesto', s.length < 3800, s.length);
caso('uno corto se puede pedir entero', /cierre de la semana 3\./.test(run('memoria', 'ver', 'm-p3')) && /No tengo el recuerdo "m-nada"/.test(run('memoria', 'ver', 'm-nada')));

// ── Lo nuevo manda
const V1 = 'Los listados de productos se paginan con offset y límite.';
const V2 = 'Los listados de productos se paginan por cursor, no con offset ni límite, porque al avanzar se repetían filas.';
poner([{ id: 'm-v1', d: 90, texto: V1 }, { id: 'm-v2', d: 10, texto: V2 }]);
s = run('contexto', 'paginar listados de productos con offset y límite');
caso('si dos se contradicen, la nueva va antes', s.indexOf('m-v2') > -1 && s.indexOf('m-v2') < s.indexOf('m-v1'), s);
fs.appendFileSync(MEM, `${JSON.stringify({ ts: dia(0), fallo: 'm-v2', motivo: 'dio error' })}\n`);
s = run('contexto', 'paginar listados de productos con offset y límite');
caso('salvo que la nueva haya fallado', s.indexOf('m-v1') < s.indexOf('m-v2'), s);
poner([{ id: 'm-v1', d: 90, texto: V1 }]);
s = run('memoria', 'guardar', 'decision', V2);
caso('al guardar algo parecido, muestra el anterior', /Ya había algo parecido/.test(s) && /m-v1/.test(s), s);
poner([{ id: 'm-v1', d: 90, texto: V1 }]);
caso('no reemplaza un recuerdo que no existe', /no guardé nada/.test(run('memoria', 'guardar', 'decision', V2, '--reemplaza', 'm-nada')) && fs.readFileSync(MEM, 'utf8').trim().split('\n').length === 1);
s = run('memoria', 'guardar', 'decision', V2, '--reemplaza', 'm-v1');
caso('reemplazar guarda la nueva y retira la vieja', /en lugar de m-v1/.test(s) && !/m-v1/.test(run('contexto', 'paginar listados')) && /cursor/.test(run('contexto', 'paginar listados')), s);

poner([{ id: 'm-largo', d: 40, texto: 'Para publicar la tienda conviene avisar antes a la bodega y a soporte, porque el panel queda fuera de línea unos minutos.' }, { id: 'm-breve', d: 5, texto: 'Publicar la tienda con make.' }]);
s = run('contexto', 'publicar la tienda');
const antesDeServir = s.indexOf('m-breve') < s.indexOf('m-largo');
for (let i = 0; i < 6; i++) run('memoria', 'sirvio', 'm-largo');
s = run('contexto', 'publicar la tienda');
caso('lo que ha servido sube', antesDeServir && s.indexOf('m-largo') < s.indexOf('m-breve'), s);

// ── Lo que llega solo al escribir un mensaje
poner([{ id: 'm-iva', d: 330, texto: 'El cobro del pedido se redondea al peso, porque el banco rechaza los decimales.' }, { id: 'm-otra', d: 1, proyecto: 'Otra app', texto: 'El cobro del pedido va sin redondear, con decimales del banco.' }]);
const mensaje = (prompt, session_id = 's', cwd = A) => { const o = correr(cwd, ['gancho'], JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt, cwd, session_id })); return o && JSON.parse(o).hookSpecificOutput; };
let h = mensaje('arregla el cobro del pedido con decimales');
caso('trae la decisión y la función', h && h.hookEventName === 'UserPromptSubmit' && /m-iva/.test(h.additionalContext) && /- pagos\/cobro\.js\n  2 cobrarPedido\(p\)/.test(h.additionalContext), JSON.stringify(h));
caso('nunca lo de otro proyecto', h && !/m-otra/.test(h.additionalContext), JSON.stringify(h));
caso('no repite lo que ya entregó en la sesión', !mensaje('arregla el cobro del pedido con decimales'));
caso('y en otra sesión vuelve a llegar', /m-iva/.test((mensaje('arregla el cobro del pedido con decimales', 's2') || {}).additionalContext));
for (const t of ['sigue', 'dale, gracias', '/compact', '!ls', '', 'escribe un poema sobre gatos azules']) caso(`calla con "${t}"`, !mensaje(t, 's3'), JSON.stringify(mensaje(t, 's4')));
const suelta = path.join(base, 'suelta');
fs.mkdirSync(suelta);
caso('calla fuera de una app conectada', !mensaje('arregla el cobro del pedido con decimales', 's5', suelta));

// ── Partes de una app: dormidas hasta que alguien pregunta por el conjunto
s = run('partes');
const grupo = (x) => (s.split('\n').find((l) => l.startsWith('- ') && l.includes(x)) || '');
caso('agrupa lo que se usa entre sí', /3 archivos/.test(grupo('pagos/')) && !/usuarios\//.test(grupo('pagos/').split(' · habla')[0]) && /3 archivos/.test(grupo('usuarios/')), s);
caso('siempre da lo mismo', s === run('partes'));
const SIN = path.join(base, 'sin-llamadas');
for (const [d, xs] of [['informes', ['ventas', 'stock', 'cierre']], ['avisos', ['correo', 'push', 'sms']]]) {
  fs.mkdirSync(path.join(SIN, d), { recursive: true });
  for (const x of xs) fs.writeFileSync(path.join(SIN, d, `${x}.js`), `export function ${x}Listo() {\n  return '${x}';\n}\n`);
}
execFileSync('git', ['init', '-q'], { cwd: SIN });
s = correr(V, ['partes', '--repo', SIN]);
caso('si nada se llama entre sí, manda la carpeta', /6 archivos en 2 grupos/.test(s) && /^- informes\/\w+ \(3 archivos\): informes\/\w+\.js, informes\/\w+\.js/m.test(s), s);
h = mensaje('explícame la arquitectura del proyecto', 's6');
caso('se activan solas con una pregunta general', h && /Partes de esta app/.test(h.additionalContext), JSON.stringify(h));
caso('también en contexto', /Partes de esta app/.test(run('contexto', 'cómo está organizado el proyecto')));
caso('y no aparecen en una tarea concreta', !/Partes de esta app/.test(run('contexto', 'arregla el cobro del pedido')) && !/Partes de esta app/.test(run('contexto', 'crea una estructura de datos para el pedido')));
const notas = (n, xs, extra = '') => xs.forEach((x, i) => fs.writeFileSync(path.join(V, '12 Conocimiento', `${x}.md`), `---\ntipo: nota\nresumen: "${n}"\n${extra}---\n# ${x}\n${xs.filter((_, j) => j !== i).map((y) => `[[${y}]]`).join(' ')}\n`));
fs.mkdirSync(path.join(V, '12 Conocimiento'), { recursive: true });
notas('De redes', ['Modelo OSI', 'Subredes', 'Enrutamiento', 'Puertos']);
notas('De cocina', ['Pan', 'Masa madre', 'Hornos', 'Harinas']);
notas('Secreto', ['Terapia uno', 'Terapia dos', 'Terapia tres'], 'privado: true\n');
const todo = ['Modelo OSI', 'Subredes', 'Enrutamiento', 'Puertos', 'Pan', 'Masa madre', 'Hornos', 'Harinas', ...Array.from({ length: 40 }, (_, i) => `Suelta ${i}`)];
for (let i = 0; i < 40; i++) fs.writeFileSync(path.join(V, '12 Conocimiento', `Suelta ${i}.md`), `# Suelta ${i}\n`);
fs.writeFileSync(path.join(V, '12 Conocimiento', 'Todo.md'), `# Todo\n${todo.map((x) => `[[${x}]]`).join(' ')}\n`);
const foto = () => fs.readdirSync(V, { recursive: true }).map(String).filter((f) => f.endsWith('.md')).sort().map((f) => f + fs.readFileSync(path.join(V, f), 'utf8')).join('');
const antes = foto();
s = correr(V, ['partes']);
const osi = s.split('\n').find((l) => l.includes('Modelo OSI')) || '';
caso('en las notas, separa los temas aunque un índice los enlace a todos', /Subredes/.test(osi) && !/Pan|Harinas/.test(osi) && /Harinas/.test(s), s);
caso('y el índice no arma un tema con todo lo suelto', !/Todo|Suelta/.test(s), s);
caso('no nombra notas privadas', !/Terapia|Secreto/.test(s), s);
caso('y no cambia ninguna nota', foto() === antes);

// ── Audio y video: una transcripción por archivo, con el minuto
const M = path.join(V, '07 Adjuntos');
const media = (f, t = 'x') => { fs.mkdirSync(M, { recursive: true }); fs.writeFileSync(path.join(M, f), t); };
media('Clase 3.mp3');
media('Terapia.m4a');
fs.writeFileSync(path.join(V, '12 Conocimiento', 'Íntimo.md'), '---\nprivado: true\n---\n![[Terapia.m4a]]\n');
s = correr(V, ['transcribir']);
caso('dice qué falta, sin nombrar lo privado', /Clase 3\.mp3/.test(s) && !/Terapia/.test(s), s);
caso('no transcribe el audio de una nota privada', /nota privada/.test(correr(V, ['transcribir', 'Terapia.m4a'])) && !fs.existsSync(path.join(V, '13 Wiki/Transcripciones/Terapia (m4a).md')));
env.RAIZ_WHISPER = path.join(base, 'no-existe');
s = correr(V, ['transcribir', 'Clase 3.mp3']);
caso('sin Whisper, explica cómo instalarlo', /pip install openai-whisper/.test(s), s);
media('Clase 3.srt', '\uFEFF1\r\n00:00:01,000 --> 00:00:04,000\r\nHoy vemos el modelo OSI.\r\n\r\n2\r\n00:12:40,500 --> 00:12:44,000\r\nLa <i>fotosíntesis</i> no entra en el certamen.\r\n\r\n3\r\n01:02:03,000 --> 01:02:05,000\r\nHasta la próxima.\r\n');
s = correr(V, ['transcribir', 'Clase 3.mp3']);
const nota = path.join(V, '13 Wiki/Transcripciones/Clase 3 (mp3).md');
const txt = fs.existsSync(nota) ? fs.readFileSync(nota, 'utf8') : '';
caso('usa los subtítulos que ya hay', /Guardado/.test(s) && /\[12:40\] La fotosíntesis no entra/.test(txt) && /\[1:02:03\] Hasta/.test(txt), s + txt);
s = correr(V, ['buscar', 'fotosíntesis certamen', '--modo', 'palabras']);
caso('buscar da la frase con su minuto', /Clase 3 \(mp3\)/.test(s) && /12:40/.test(s), s);
caso('no la repite sin que se lo pidas', /Ya está en/.test(correr(V, ['transcribir', 'Clase 3.mp3'])) && /Guardado/.test(correr(V, ['transcribir', 'Clase 3.mp3', '--rehacer'])));
fs.writeFileSync(nota, fs.readFileSync(nota, 'utf8').replace('tipo: transcripcion', 'tipo: transcripcion\nrevisado: true'));
caso('ni pisa la que revisaste', /revisada por la persona/.test(correr(V, ['transcribir', 'Clase 3.mp3', '--rehacer'])));

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exitCode = mal ? 1 : 0;
