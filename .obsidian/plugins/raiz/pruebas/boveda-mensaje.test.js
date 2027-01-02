// Lo que llega solo con cada mensaje cuando se pregunta por el código: quién usa una función y cómo se llega de una a otra,
// dicho de cualquier forma, y sin confundirse cuando el mensaje habla de otra cosa.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };

const base = carpetaTemporal('mensaje');
const V = path.join(base, 'vault');
const DATOS = path.join(base, 'datos');
const A = path.join(base, 'app');
fs.mkdirSync(DATOS, { recursive: true });
crearVault(V);
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS };
const correr = (cwd, a, input) => { try { return execFileSync(process.execPath, [BOVEDA, ...a], { cwd, env, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim(); } catch (e) { return `${e.stdout || ''}${e.stderr || ''}`; } };
const archivos = {
  'src/caja.js': [
    "const { pedirBanco } = require('./banco');",
    'function cobrar(p) {',
    '  return pedirBanco(p.total);',
    '}',
    'function validar(p) {',
    '  return cobrar(p);',
    '}',
    'function _abrirCaja() {',
    '  return validar({});',
    '}',
    'function añadirLinea(p) {',
    '  return cobrar(p);',
    '}',
    'module.exports = { cobrar, validar, añadirLinea, _abrirCaja };',
  ],
  'src/banco.js': ['function pedirBanco(n) {', '  return n;', '}', 'module.exports = { pedirBanco };'],
  'src/tienda.js': [
    "const { validar, añadirLinea, _abrirCaja } = require('./caja');",
    'function comprar(p) {',
    '  añadirLinea(p);',
    '  _abrirCaja();',
    '  return validar(p);',
    '}',
    'module.exports = { comprar };',
  ],
  'src/pedido.js': ['class Pedido {', '  guardar() {', '    return 1;', '  }', '  cerrar() {', '    return this.guardar();', '  }', '}', 'module.exports = { Pedido };'],
  'src/nota.js': ['function guardar(n) {', '  return n;', '}', 'function archivar(n) {', '  return guardar(n);', '}', 'module.exports = { guardar, archivar };'],
  ...Object.fromEntries([1, 2, 3, 4].map((i) => [`src/vista${i}.js`, [`function pintar() {`, `  return ${i};`, '}', `function vista${i}() {`, '  return pintar();', '}', `module.exports = { vista${i} };`]])),
  'src/señas.js': ['function señalar(x) {', '  return x;', '}', 'function destacar(x) {', '  return señalar(x);', '}', 'module.exports = { señalar, destacar };'],
  'src/estado.js': ['// Guarda una copia del estado del formulario para poder restaurarlo después de un error', 'function respaldar(f) {', '  return { ...f };', '}', 'function enviar(f) {', '  return f;', '}', 'function reintentar(f) {', '  return enviar(f);', '}', 'function salvar(f) {', '  return respaldar(f);', '}', 'module.exports = { respaldar, enviar, reintentar, salvar };'],
  'src/lista.js': ['function contiene(xs, x) {', '  return xs.indexOf(x) > -1;', '}', 'function unir(xs, x) {', '  return contiene(xs, x) ? xs : xs.concat(x);', '}', 'module.exports = { contiene, unir };'],
  'src/extra/matizar.js': ['function matizar(c) {', '  return c;', '}', 'function aclarar(c) {', '  return matizar(c);', '}', 'function pulir(c) {', '  return aclarar(c);', '}', 'module.exports = { matizar, aclarar, pulir };'],
  'src/registro.js': ['function anotarEvento(x) {', '  return x;', '}', 'module.exports = { anotarEvento };'],
  'src/muchos.js': ["const { anotarEvento } = require('./registro');", ...Array.from({ length: 60 }, (_, i) => `function paso${i}(valor) {\n  return anotarEvento('paso número ${i} del recorrido', valor);\n}`)],
  'src/duda.js': ['class Motor {', '  arrancar() {', '    return 1;', '  }', '}', 'function encender(m) {', '  return m.arrancar();', '}', 'function salir(m) {', '  return encender(m);', '}', 'class Reloj {', '  arrancar() {', '    return 2;', '  }', '}', 'module.exports = { Motor, Reloj, encender, salir };'],
};
for (const [f, t] of Object.entries(archivos)) { fs.mkdirSync(path.dirname(path.join(A, f)), { recursive: true }); fs.writeFileSync(path.join(A, f), `${t.join('\n')}\n`); }
execFileSync('git', ['init', '-q'], { cwd: A });
correr(V, ['conectar', A, '--proyecto', 'Tienda', '--resumen', 'Vende cosas']);
let sesion = 0;
const mensaje = (prompt, session_id = `s${sesion++}`) => { const o = correr(A, ['gancho'], JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt, cwd: A, session_id })); return o ? JSON.parse(o).hookSpecificOutput.additionalContext : ''; };
const SEGURO = /RESPUESTA YA COMPROBADA, recién calculada sobre el código actual: /;
let s;

// ── Quién la usa, con la lista entera y sin tener que pedirla
const USOS_COBRAR = (t) => /src\/caja\.js:2 cobrar: 2 uso\(s\)/.test(t) && /caja\.js:6 validar/.test(t) && /caja\.js:12 añadirLinea/.test(t);
for (const m of ['¿quién usa cobrar?', 'oye me tinca que cobrar ya no lo llama nadie, me confirmas?', 'si borro cobrar se cae algo?', 'who calls cobrar?', 'where is cobrar used', 'Quiero cambiarle la firma a cobrar. ¿Qué otros sitios tendría que actualizar?', '¿quién llama a cobrar() en src/caja.js?', 'busca todas las referencias a `cobrar` porfa']) {
  s = mensaje(m);
  caso(`la responde con el mensaje: "${m}"`, USOS_COBRAR(s) && SEGURO.test(s) && /\(comprobado en los \d+ archivos de código: no hace falta repetirlo con grep\)/.test(s), s);
}
s = mensaje('¿Quién llama a _abrirCaja?');
caso('un nombre que empieza con guion bajo', /caja\.js:8 _abrirCaja: 1 uso/.test(s) && /tienda\.js:4 comprar/.test(s) && SEGURO.test(s), s);
s = mensaje('¿Desde dónde se llama a añadirLinea?');
caso('un nombre con ñ', /caja\.js:11 añadirLinea: 1 uso/.test(s) && /tienda\.js:3 comprar/.test(s), s);
s = mensaje('¿quién usa señalar?');
caso('y si además es una palabra corriente, también', /señas\.js:1 señalar: 1 uso/.test(s) && /señas\.js:5 destacar/.test(s), s);
s = mensaje('quién usa anotarEvento, los quiero todos');
caso('una lista larga va entera si se pregunta por ella', (s.match(/muchos\.js:\d+/g) || []).length === 60 && SEGURO.test(s) && !/ más; pide más/.test(s), s.length);
s = mensaje('anotarEvento falla cuando el valor viene vacío, arréglalo');
caso('si no, solo el comienzo, y no dice que esté entera', /anotarEvento: 60 uso/.test(s) && / más; pide más/.test(s) && !/COMPROBADA|comprobado en/.test(s) && s.length < 2000, s);
s = mensaje('quién usa a encender');
caso('sin dudas lo dice así', /duda\.js:6 encender: 1 uso/.test(s) && SEGURO.test(s), s);
s = mensaje('¿Quién llama a Motor.arrancar?');
caso('sin ningún uso seguro no se da por comprobada', /arrancar: ningún uso claro/.test(s) && /Posibles/.test(s) && !/COMPROBADA/.test(s), s);
fs.writeFileSync(path.join(A, 'src/taller.js'), "const { Motor } = require('./duda');\nfunction probar() {\n  const m = new Motor();\n  return m.arrancar();\n}\nmodule.exports = { probar };\n");
s = mensaje('¿Quién llama a Motor.arrancar?');
caso('con algo posible, avisa qué falta por mirar', /RESPUESTA YA COMPROBADA, recién calculada sobre el código actual, menos lo que dice "posible": /.test(s) && /taller\.js:4 probar/.test(s) && /Posibles[^\n]*\n- src\/duda\.js:7 encender/.test(s) && /, menos lo posible\)/.test(s), s);

s = mensaje('quiero validar el precio antes: ¿quién llama a cobrar?');
caso('si el mensaje trae varias palabras que son funciones, la más cercana a lo que pregunta', USOS_COBRAR(s) && !/ validar: \d+ uso/.test(s), s);
s = mensaje('¿cómo se llega de cobrar a comprar?');
caso('el camino también vale si se pregunta al revés', /De comprar a cobrar se llega por 2 llamada/.test(s), s);

// ── De cuál se habla cuando hay varias con el mismo nombre
s = mensaje('¿dónde se usa guardar?');
caso('con dos del mismo nombre, las dos', /pedido\.js:2 Pedido\.guardar: 1 uso/.test(s) && /nota\.js:1 guardar: 1 uso/.test(s) && SEGURO.test(s), s);
s = mensaje('¿dónde se usa guardar, el de Pedido?');
caso('si dice de qué clase, solo esa', /Pedido\.guardar: 1 uso/.test(s) && !/nota\.js/.test(s), s);
s = mensaje('¿dónde se usa guardar de src/nota.js?');
caso('si dice de qué archivo, solo esa', /nota\.js:1 guardar: 1 uso/.test(s) && !/Pedido\.guardar/.test(s), s);
s = mensaje('¿quién usa pintar?');
caso('con más de tres del mismo nombre no elige ninguna', !/pintar: \d/.test(s) && !/COMPROBADA/.test(s), s);

// ── Cuando el mensaje habla de otra cosa
for (const m of ['el botón de cobrar se ve feo en el celular, déjalo más grande', 'quiero un informe con lo que se logró cobrar este mes', 'explain how the shopping cart should validate the address']) {
  s = mensaje(m);
  caso(`no la da por preguntada: "${m}"`, !/COMPROBADA/.test(s) && !/\d uso\(s\)/.test(s), s);
}
s = mensaje(`${'La pantalla se quedó pegada después de pagar y no volvió. '.repeat(8)}¿quién usa cobrar?`);
caso('un mensaje largo, que nombra de todo, busca como siempre', !/COMPROBADA/.test(s) && !/uso\(s\)/.test(s), s);
s = mensaje(`${'La pantalla se quedó pegada después de pagar y no volvió. '.repeat(8)}Creo que el error llega de comprar a pedirBanco.`);
caso('y tampoco arma un camino', !/se llega por/.test(s), s);

// ── Cuando la nombra solo para describir la que busca
const LISTA = /^Código que más se le parece/m;
const hallo = (t) => [...(t.split(LISTA)[1] || '').matchAll(/^ {0,2}(?:- \S+?:)?\d+ ([\p{L}\p{N}_$.]+)\(/gmu)].map((m) => m[1]);
for (const [m, f] of [
  ['¿Qué función archiva la nota después de que se llama a guardar?', 'archivar'],
  ['which function opens the caja before cobrar is called?', '_abrirCaja'],
  ['necesito el nombre de la función de la tienda que hace que el cliente pueda comprar antes de usar validar', 'comprar'],
  ['whats the fnction that saves the pedido after validar is called', 'Pedido.guardar'],
  ['the one that opens the caja before cobrar is called, where is it', '_abrirCaja'],
  ['¿dónde está lo que archiva la nota después de llamar a guardar?', 'archivar'],
  ['¿me dices qué archivo contiene el código que archiva la nota cuando nadie la lee?', 'archivar'],
  ['is there something to open the caja before cobrar is called?', '_abrirCaja'],
  ['¿Qué función se usa para abrir la caja y mostrarla en pantalla antes de cobrar?', '_abrirCaja'],
]) {
  s = mensaje(m);
  caso(`busca la otra: "${m}"`, hallo(s).includes(f) && !/uso\(s\)|COMPROBADA/.test(s), s);
}
s = mensaje('¿Qué función hace lo mismo que cobrar(), pero además agrega una línea al pedido?');
caso('si la escribe como código, además el comienzo de quién la usa', hallo(s).includes('añadirLinea') && USOS_COBRAR(s) && !/COMPROBADA/.test(s), s);
s = mensaje('¿Qué función llama a cobrar y después agrega la línea?', 'otra');
caso('si la que busca es la que la llama, las dos cosas, sin darla por contestada', USOS_COBRAR(s) && LISTA.test(s) && !/COMPROBADA/.test(s), s);
s = mensaje('¿y quién usa cobrar?', 'otra');
caso('y si después pregunta por ella, llega entera', USOS_COBRAR(s) && SEGURO.test(s), s);
const USOS_ENVIAR = (t) => /src\/estado\.js:5 enviar: 1 uso\(s\)/.test(t) && /estado\.js:9 reintentar/.test(t);
for (const m of ['Revisando el registro vi un error en lo que guarda una copia del estado del formulario antes de que se llame a enviar. ¿En qué archivo está?', 'some code guarda copia del estado del formulario si enviar falla, me lo ubicas? lo usan en varios lados', 'whatever guarda la copia del estado del formulario when enviar is called, show me']) {
  s = mensaje(m);
  caso(`dicho de otra forma, si hay una que calza va también: "${m.slice(0, 60)}…"`, hallo(s).includes('respaldar') && USOS_ENVIAR(s) && !/COMPROBADA/.test(s), s);
}
s = mensaje('En la reunión dijeron que la pantalla azul del vendedor usa enviar tres veces por minuto');
caso('si no hay otra que calce, pregunta por la que nombra', USOS_ENVIAR(s) && SEGURO.test(s) && !LISTA.test(s), s);
s = mensaje('Me dijeron que al guardar una copia del estado del formulario después de un error se usa respaldar');
caso('si la que calza es la misma que nombra, también', /respaldar: 1 uso/.test(s) && /salvar/.test(s) && SEGURO.test(s) && !LISTA.test(s), s);
for (const m of ['¿Quién llama a enviar cuando se guarda una copia del estado del formulario después de un error?', 'El formulario guarda una copia del estado para poder restaurarlo después de un error. ¿Quién de producción llama a enviar?']) {
  s = mensaje(m);
  caso(`lo que se cuenta alrededor no describe a otra: "${m}"`, USOS_ENVIAR(s) && SEGURO.test(s) && !LISTA.test(s), s);
}
for (const m of ['¿Desde qué líneas se llama a enviar, definida en src/estado.js? Las quiero todas y solo las que llaman a esa.', 'which function calls enviar (src\\estado.js:5)?', '¿Qué función de src/tienda.js llama a enviar?', '¿Qué función de src/extra/matizar.js llama a enviar?', '¿Qué funciones de src/tienda.js llaman a enviar?']) {
  s = mensaje(m);
  caso(`un archivo dice dónde está, no qué hace: "${m}"`, USOS_ENVIAR(s) && SEGURO.test(s) && !LISTA.test(s), s);
}
for (const m of [
  '¿Qué funciones de la tienda usan el guardar de Pedido?', '¿Qué función de la tienda usa el guardar de Pedido?', '¿Qué función de la tienda usa el guardar de "Pedido"?', '¿Qué función de la tienda usa el guardar de la clase "Pedido"?',
  '¿Qué función llama al método guardar de la clase Pedido?', 'which function calls the guardar method of the Pedido class?', '¿Qué código de la tienda usa el método "guardar", definido en la clase Pedido?',
]) {
  s = mensaje(m);
  caso(`ni su clase: ${m}`, /Pedido\.guardar: 1 uso/.test(s) && /cerrar/.test(s) && SEGURO.test(s) && !LISTA.test(s), s);
}
for (const m of ['¿Qué función llama a matizar de src/extra?', '¿Qué función llama a matizar de src\\extra?', '¿Qué función llama a matizar de src/extra/matizar.js?', '¿Qué funciones llaman a matizar de src/extra?']) {
  s = mensaje(m);
  caso(`ni su carpeta, ni un archivo que se llama igual: "${m}"`, /matizar: 1 uso/.test(s) && /aclarar/.test(s) && SEGURO.test(s) && !LISTA.test(s), s);
}
s = mensaje('¿Desde dónde se llama a aclarar, la de src/extra/matizar.js:4?');
caso('el nombre de un archivo no es otra función', /aclarar: 1 uso/.test(s) && /pulir/.test(s) && SEGURO.test(s) && !/matizar: |se llega por/.test(s), s);
s = mensaje('¿Dónde usa src/extra/matizar.js la función enviar?');
caso('ni aunque esté más cerca de la pregunta', USOS_ENVIAR(s) && !/matizar: /.test(s), s);
s = mensaje('¿Quién usa src/extra/matizar.js?');
caso('salvo que no nombre nada más', /matizar: 1 uso/.test(s) && SEGURO.test(s), s);
s = mensaje('¿Qué función llama a anotarEvento con el número siete del recorrido?');
caso('y de una muy usada, solo el comienzo', /anotarEvento: 60 uso/.test(s) && / más; pide más/.test(s) && (s.match(/muchos\.js:\d+/g) || []).length < 40, s);
s = mensaje('¿Qué función llama a validar y cobrar y deja todo en el flujo del pedido?');
caso('que haya un camino entre las que nombra no la contesta', LISTA.test(s) && USOS_COBRAR(s) && !/COMPROBADA/.test(s), s);
s = mensaje('¿Qué función llama a señalar y enviar y deja todo en el flujo del pedido?');
caso('y si no lo hay, no viene al caso', LISTA.test(s) && !/No encontré/.test(s), s);
for (const m of ['¿qué función llama directamente a cobrar?', '¿Qué funciones de la tienda usan cobrar?', '¿hay algún sitio donde se esté tirando de cobrar todavía, o ya nadie la usa?', 'Hay que imprimir la boleta. ¿Qué función imprime la boleta del cliente? Dime también quién usa cobrar']) {
  s = mensaje(m);
  caso(`esta sí pregunta por ella: "${m}"`, USOS_COBRAR(s) && SEGURO.test(s) && !LISTA.test(s), s);
}

// ── Cómo se llega de una a otra
const CADENA = /De comprar a pedirBanco se llega por 3 llamada\(s\):\nsrc\/tienda\.js:2 comprar \(llama en la línea \d\)\n→ src\/caja\.js:(?:5 validar \(llama en la línea 6\)|11 añadirLinea \(llama en la línea 12\))\n→ src\/caja\.js:2 cobrar \(llama en la línea 3\)\n→ src\/banco\.js:1 pedirBanco\n\(comprobado, llamada por llamada\)/;
for (const m of ['¿cómo se llega de comprar a pedirBanco?', 'pedirBanco se ejecuta sola cuando entro por comprar, ¿qué pasa en el medio?', 'trace comprar -> pedirBanco pls', 'why does comprar end up running pedirBanco?']) {
  s = mensaje(m);
  caso(`el camino llega con el mensaje: "${m}"`, CADENA.test(s) && SEGURO.test(s) && !/uso\(s\)/.test(s), s);
}
s = mensaje('¿cómo se llega de cobrar a cerrar?');
caso('sin camino no inventa uno', !/se llega por/.test(s), s);
s = mensaje('¿cómo se llega de cobrar a anotarEvento?');
caso('sin camino, al menos quién usa la que nombra', !/se llega por/.test(s) && /anotarEvento: 60 uso/.test(s), s);
s = mensaje('¿qué camino hay desde salir hasta Motor.arrancar?');
caso('con una llamada posible lo dice', /De salir a Motor\.arrancar se llega por 2 llamada\(s\), 1 sin confirmar:/.test(s) && /menos lo que dice "posible"/.test(s) && /\(comprobado, llamada por llamada, menos lo posible\)/.test(s), s);
fs.writeFileSync(path.join(A, 'src/lejos.js'), 'class Garaje {\n  sacar(m) {\n    return m.arrancar();\n  }\n}\nfunction pasear(g, m) {\n  return g.sacar(m);\n}\nclass Mochila {\n  sacar() {\n    return 1;\n  }\n}\nmodule.exports = { Garaje, Mochila, pasear };\n');
s = mensaje('¿qué camino hay desde pasear hasta Motor.arrancar?');
caso('con dos llamadas posibles ya no se sabe: no lo da', !/se llega por/.test(s), s);
s = mensaje('¿cómo llega Pedido.cerrar a guardar?');
caso('no toma un trozo de un nombre como si fuera otro', !/se llega por/.test(s) || /De Pedido\.cerrar a Pedido\.guardar se llega por 1 llamada/.test(s), s);

s = mensaje('Para el informe que guarda una copia del estado del formulario después de un error: ¿cómo se llega de comprar a pedirBanco?');
caso('el camino que se pide se da, aunque el mensaje describa otra cosa', CADENA.test(s) && SEGURO.test(s), s);
s = mensaje('Hazme una lista ordenada de las funciones que se van llamando desde comprar hasta llegar a pedirBanco, así la pego en la documentación');
caso('también si pide la lista de las que hay en el medio', CADENA.test(s) && SEGURO.test(s) && !LISTA.test(s), s);
s = mensaje('¿Qué función archiva la nota del cliente en algún punto entre comprar y pedirBanco?');
caso('y si pregunta por otra, va igual, con lo demás y sin darla por contestada', CADENA.test(s) && LISTA.test(s) && !/COMPROBADA/.test(s), s);

// ── Si no hay cómo llegar, lo dice: quién usa a una de las dos no es la respuesta
const SIN_CAMINO = (t, de, a) => t.includes(`No encontré llamadas que lleven de ${de} a ${a}, ni al revés.`) && !/COMPROBADA/.test(t);
s = mensaje('¿qué llamadas hay entre reintentar y señalar?');
caso('dice que no encontró el camino, y quién usa a cada una', SIN_CAMINO(s, 'reintentar', 'señalar') && /Quién usa a cada una:/.test(s) && /señalar: 1 uso/.test(s) && /reintentar: ningún uso/.test(s), s);
s = mensaje('Estoy con señalar y enviar. ¿Por dónde pasan las llamadas que van de la primera a la segunda?', 'perdido');
caso('en el orden en que se nombran', SIN_CAMINO(s, 'señalar', 'enviar') && /señalar: 1 uso/.test(s) && /enviar: 1 uso/.test(s), s);
s = mensaje('¿seguro que no hay un camino de llamadas entre señalar y enviar?', 'perdido');
caso('si ya las mostró, no las repite', SIN_CAMINO(s, 'señalar', 'enviar') && !/Quién usa a cada una|uso\(s\)/.test(s), s);
env.RAIZ_BOVEDA_PLAZO = '-1000';
s = mensaje('¿cómo se llega de comprar a pedirBanco?');
caso('si no alcanzó el tiempo, no dice que no lo hay', /Hasta donde alcancé a leer, no encontré llamadas que lleven de comprar a pedirBanco/.test(s) && !/COMPROBADA/.test(s), s);
delete env.RAIZ_BOVEDA_PLAZO;

// ── Un verbo o un sustantivo cualquiera del mensaje se llama igual que una función
fs.writeFileSync(path.join(A, 'src/campos.js'), [
  '/** Register a validator for one or several fields of the form. */', 'function validates(fields) {', '  return register(fields);', '}',
  '/** Turn the whole order into plain data that the bank can read. */', 'function dump(order) {', '  return serialize(order);', '}',
  '/** Consumes the next token of the order and checks that it closes the list. */', 'function endList(tokens) {', '  return next(tokens);', '}',
  'function register(x) {', '  return x;', '}', 'function serialize(x) {', '  return x;', '}', 'function next(x) {', '  return x;', '}',
  'function merge(a, b) {', '  return { ...a, ...b };', '}', 'function joinAll(a) {', '  return merge(a, {});', '}',
  'class OrderLine {}', 'function addLine() {', '  return new OrderLine();', '}', 'module.exports = { validates, dump, endList, joinAll, addLine };', '',
].join('\n'));
for (const [m, f] of [
  ['I swear there used to be a class that register a validator for several fields of the form, where did it go?', 'validates'],
  ['Hunting for the routine register a validator for one or several fields of the form, any pointers appreciated', 'validates'],
  ['Hunting for the routine turning the whole order into plain data the bank can read, we call it before register', 'dump'],
  ['Is there a script somewhere that serialize an order into plain data that the bank can read? Nobody calls it by its name', 'dump'],
  ['Whatever code serialize an order into plain data for the bank broke yesterday', 'dump'],
  ['¿Qué función hace esto? «Turn the whole order into plain data that the bank can read, and use the next register for that»', 'dump'],
  ['Which function does the following: serialize the whole order into plain data that the bank can read. Nobody knows', 'dump'],
]) {
  s = mensaje(m);
  caso(`busca la que se describe: "${m.slice(0, 70)}…"`, hallo(s).includes(f) && !/uso\(s\)|COMPROBADA|se llega por/.test(s), s);
}
const USOS_MERGE = (t) => /campos\.js:22 merge: 1 uso/.test(t) && /joinAll/.test(t);
for (const [m, f] of [
  ['The build broke after the last merge. Whatever code turn the whole order into plain data for the bank might be the culprit', 'dump'],
  ['QA flagged a bug in whatever consumes the next token of the order and checks that it closes the list, should I open a ticket?', 'endList'],
  ['¿Qué función hace esto? «Remove the last register of the whole order and turn it into plain data that the bank can read»', 'dump'],
  ['A teammate said some helper turn all merge data used in the order into plain data that the bank can read', 'dump'],
  ['The thing turn an order into plain data that the bank can read the first time merge is called', 'dump'],
  ['Can you see which plain data for use as a merge the bank can read from an order?', 'dump'],
]) {
  s = mensaje(m);
  caso(`si queda la duda, va la que se describe y no da nada por contestado: "${m.slice(0, 60)}…"`, hallo(s).includes(f) && !/COMPROBADA/.test(s), s);
}
for (const m of [
  'who uses merge?', 'I want to add logging around merge but not spam the logs of the whole order, which code paths call it and how often?',
  'en el tutorial dicen que merge se usa en varias pantallas que muestran datos del pedido, pero yo encuentro una', 'Identifica todos los componentes que usan merge, a fin de incluirlos en el informe de auditoría', 'kien llama a merge cuando se arma la lista del pedido',
  'es que heredé este código de otra persona que no dejó nada escrito y no entiendo quién usa merge, me muestras?',
  'show me every caller of merge, I am about to turn the order into something else', 'Necesito todas las llamadas a merge, que es la función que une los datos del pedido con los del banco',
]) {
  s = mensaje(m);
  caso(`esta pregunta por ella, aunque cuente más: "${m}"`, USOS_MERGE(s) && /^RESPUESTA YA COMPROBADA/m.test(s) && !LISTA.test(s), s);
}
s = mensaje('OrderLine used to be the code that turn the whole order into plain data for the bank, does anybody still use it?');
caso('un nombre con forma de código no es una palabra cualquiera', /OrderLine: 1 uso/.test(s) && /addLine/.test(s) && /COMPROBADA/.test(s) && !LISTA.test(s), s);
s = mensaje('There is a script somewhere that turn the whole order into plain data, added from the last merge to the next release');
caso('ni dos palabras cualquiera son un camino', hallo(s).includes('dump') && !/COMPROBADA/.test(s), s);
s = mensaje('Somehow whatever turns the whole order into plain data for the bank validates and register twice');
caso('dos palabras unidas por "and" no son un camino', hallo(s).includes('dump') && !/COMPROBADA/.test(s), s);
s = mensaje('Vi algo raro que guarda una copia del estado del formulario, ¿y cómo se llega de añadirLinea a pedirBanco?');
caso('entre dos nombres de código, el camino se contesta aunque el mensaje cuente otra cosa', /De añadirLinea a pedirBanco se llega por 2/.test(s) && /^RESPUESTA YA COMPROBADA/m.test(s) && !LISTA.test(s), s);
s = mensaje('Hay un script que guarda una copia del estado del formulario. ¿Cómo se llega de Pedido.cerrar a Pedido.guardar?');
caso('dos métodos de una clase también son dos extremos', /De Pedido\.cerrar a Pedido\.guardar se llega por 1 llamada/.test(s) && /^RESPUESTA YA COMPROBADA/m.test(s) && !LISTA.test(s), s);
s = mensaje('¿Por qué llamadas se llega de comprar (src/tienda.js) a pedirBanco (src/banco.js)?');
caso('el archivo entre paréntesis no separa los dos extremos', CADENA.test(s) && /^RESPUESTA YA COMPROBADA/m.test(s), s);
s = mensaje('El informe que guarda una copia del estado del formulario después de un error sale mal: comprar -> pedirBanco');
caso('salvo que las una una flecha', CADENA.test(s) && /^RESPUESTA YA COMPROBADA/m.test(s) && !LISTA.test(s), s);
s = mensaje('Which parts of the whole app go through merge? I need to know what to test by hand tomorrow');
caso('"qué partes de la app" pide la lista, no una parte', USOS_MERGE(s) && /COMPROBADA/.test(s) && !LISTA.test(s), s);
s = mensaje('Right where there used to be a call to merge, now I get an empty page when saving twice');
caso('"where there used to be a call to…" no pregunta dónde se llama', /^Si preguntan quién la usa: RESPUESTA/m.test(s), s);
s = mensaje('who consumes the next token when the order is saved as plain data for the bank?');
caso('"who consumes the next token" no pregunta por next', !/COMPROBADA/.test(s) && hallo(s).includes('endList'), s);
s = mensaje('Hay algo por ahí que guarda una copia del estado del formulario cuando falla pedirBanco, no me acuerdo dónde');
caso('dicho de otra forma, también describe otra', hallo(s).includes('respaldar') && !/COMPROBADA/.test(s), s);
s = mensaje('Creo que pedirBanco guarda una copia del estado del formulario, ¿la borro?');
caso('lo que se cuenta de ella misma no describe otra', /pedirBanco: 1 uso/.test(s) && /COMPROBADA/.test(s) && !LISTA.test(s), s);
s = mensaje('Vi que falla pedirBanco. Guarda una copia del estado del formulario después de un error y no sé si sirve');
caso('ni lo que se cuenta en otra frase', /pedirBanco: 1 uso/.test(s) && !LISTA.test(s), s);
s = mensaje('La función que imprime está bien. Si borro merge, ¿se rompe guardar la copia del estado del formulario?');
caso('describir algo con dos palabras no quita la respuesta', USOS_MERGE(s) && /COMPROBADA/.test(s) && !LISTA.test(s), s);
s = mensaje('We have three helpers that turn the whole order into plain data and merge is one of them. Where is each used?');
caso('si en una frase describe y en otra pregunta, las dos cosas', USOS_MERGE(s) && hallo(s).includes('dump') && !/COMPROBADA/.test(s), s);
s = mensaje('¿Quién llama a cobrar() y a validar()?');
caso('también con dos a la vez', USOS_COBRAR(s) && /caja\.js:5 validar: 2 uso/.test(s) && /^RESPUESTA YA COMPROBADA/m.test(s), s);
for (const m of ['cobrar redondea mal los centavos, corrígelo usando Decimal', '¿Por qué se cae cobrar con montos grandes?', 'wn el cobrar se cae con un TypeError, revisalo']) {
  s = mensaje(m);
  caso(`si no consta que pregunten eso, lo dice con un "si": "${m}"`, USOS_COBRAR(s) && /^Si preguntan quién la usa: RESPUESTA YA COMPROBADA/m.test(s), s);
}
s = mensaje('pedirBanco se ejecuta sola cuando entro por comprar, ¿qué pasa en el medio?');
caso('y con un camino, igual', CADENA.test(s) && /^Si preguntan cómo se llega de una a otra: RESPUESTA YA COMPROBADA/m.test(s), s);
for (const m of ['Necesito saber qué funciones invoca cobrar por dentro.', 'Which helpers does cobrar rely on internally?', 'what does cobrar() call?', '¿qué otras funciones usa cobrar?']) {
  s = mensaje(m);
  caso(`lo que hay dentro de ella no es quién la usa: "${m}"`, hallo(s).includes('cobrar') && !/uso\(s\)|COMPROBADA/.test(s), s);
}
for (const m of ['No me acuerdo cómo se llama lo de enviar el formulario', "I don't know what it's called, the thing to enviar the form", 'Heredé este proyecto y la pantalla de comprar se ve mal en el celular', 'El proyecto que me heredaron no deja comprar dos veces lo mismo', 'what is it called, the page to comprar on the phone?', 'El resumen devuelve una nueva instancia de Pedido con el total en cero', 'We used to have a button to comprar from the home page']) {
  s = mensaje(m);
  caso(`frases hechas que no preguntan quién usa nada: "${m}"`, !/uso\(s\)|ningún uso|COMPROBADA/.test(s), s);
}
for (const [m, re] of [['¿Dónde se crea una instancia de Pedido?', /Pedido: /], ['¿cómo se llama a comprar desde otra pantalla?', /comprar: /], ['is comprar used to pay for the order?', /comprar: /]]) {
  s = mensaje(m);
  caso(`y estas sí: "${m}"`, re.test(s), s);
}

// ── En la misma sesión
s = mensaje('anotarEvento falla con valores vacíos', 'misma');
let s2 = mensaje('¿y quién usa anotarEvento?', 'misma');
caso('si antes llegó el comienzo, al preguntar llega entera', / más; pide más/.test(s) && (s2.match(/muchos\.js:\d+/g) || []).length === 60, s2);
s2 = mensaje('¿y quién usa anotarEvento?', 'misma');
caso('y no se manda dos veces', !/muchos\.js:/.test(s2), s2);

// ── Lo mismo, pedido a mano
s = correr(A, ['usos', 'cobrar']);
caso('usos dice cuándo la lista está entera', USOS_COBRAR(s) && /\(comprobado en los \d+ archivos de código: no hace falta repetirlo con grep\)$/.test(s), s);
s = correr(A, ['usos', 'anotarEvento', '--presupuesto', '200']);
caso('y no lo dice si la cortó', / más; pide más/.test(s) && !/comprobado/.test(s), s);
s = correr(A, ['camino', 'comprar', 'pedirBanco']);
caso('camino sigue igual', /^3 llamada\(s\):\nsrc\/tienda\.js:2 comprar/.test(s) && /→ src\/banco\.js:1 pedirBanco$/.test(s), s);
s = correr(A, ['camino', 'pasear', 'Motor.arrancar']);
caso('camino, a mano, sí muestra las que no están confirmadas', /2 llamada\(s\), 2 sin confirmar/.test(s), s);
s = correr(A, ['camino', 'cobrar', 'comprar']);
caso('y dice cuando no hay', /No encuentro llamadas que lleven de src\/caja\.js:2 cobrar a src\/tienda\.js:2 comprar/.test(s), s);

// ── Dos funciones con el mismo nombre en la herramienta: la segunda taparía a la primera sin avisar
const veces = new Map();
for (const m of fs.readFileSync(BOVEDA, 'utf8').matchAll(/^(?:async )?function\*? (\w+)/gm)) veces.set(m[1], (veces.get(m[1]) || 0) + 1);
const repetidas = [...veces].filter(([, n]) => n > 1).map(([n]) => n);
caso('ninguna función de la herramienta tapa a otra', veces.size > 100 && !repetidas.length, repetidas.join(' '));

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
