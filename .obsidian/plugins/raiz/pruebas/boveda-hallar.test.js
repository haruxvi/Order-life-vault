// "¿Qué función hace esto?": encontrarla por lo que hace, en español y con el código en inglés, y que el mensaje traiga con qué contestar.
// Y una memoria llena de otros temas: que no se meta en una pregunta de código, y que siga llegando cuando sí toca.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };

const base = carpetaTemporal('hallar');
const V = path.join(base, 'vault');
const DATOS = path.join(base, 'datos');
const A = path.join(base, 'app');
fs.mkdirSync(DATOS, { recursive: true });
crearVault(V);
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS };
const correr = (cwd, a, input) => { try { return execFileSync(process.execPath, [BOVEDA, ...a], { cwd, env, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim(); } catch (e) { return `${e.stdout || ''}${e.stderr || ''}`; } };
const archivos = {
  'src/cart/coupons.js': ['/**', ' * Checks that a coupon is still valid. Throws when it expired.', ' * @param {string} code', ' */', 'function checkCoupon(code) {', '  return code.length > 3;', '}', '', 'function applyDiscount(total, code) {', '  return checkCoupon(code) ? total * 0.9 : total;', '}', 'module.exports = { checkCoupon, applyDiscount };'],
  'src/net/client.js': ['// Copyright 2024 Acme. All rights reserved.', "const { sleep } = require('./sleep');", '', '// Retries a request with exponential backoff', '// until it works or runs out of attempts.', 'async function retryRequest(fn, attempts) {', '  for (let i = 0; i < attempts; i++) await sleep(2 ** i);', '  return fn();', '}', '', '// eslint-disable-next-line no-unused-vars', 'function closeSocket(socket) {', '  socket.end();', '}', 'module.exports = { retryRequest, closeSocket };'],
  'src/net/sleep.js': ['const sleep = (ms) => new Promise((r) => setTimeout(r, ms));', 'module.exports = { sleep };'],
  'src/io/files.js': ['function openFile(file, line) {', '  return readLine(file, line);', '}', 'function readLine(file, line) {', "  return `${file}:${line}`;", '}', 'function functionName(code) {', "  return code.split('function ')[1];", '}', 'function findModule(name, code) {', '  return code.includes(name);', '}', 'module.exports = { openFile, readLine, functionName, findModule };'],
  'src/crypto/keys.js': ['function decryptSeed(seed, password) {', '  return seed + password;', '}', '/**', ' * @param {string[]} keys', ' */', 'function rotateKeys(keys) {', '  return keys.reverse();', '}', 'module.exports = { decryptSeed, rotateKeys };'],
  'src/search/find.js': ['function find(list) {', '  return list[0];', '}', 'function firstOf(list) {', '  return find(list);', '}', 'module.exports = { find, firstOf };'],
  'src/io/photos.js': ['function downloadPhotos(url) {', '  return url;', '}', 'module.exports = { downloadPhotos };'],
  'src/graph/measures.py': ['import math', '', '', 'def eccentricity(G, v=None, sp=None,', '                 weight=None):', '    """Returns the eccentricity of nodes in G.', '', '    The eccentricity of a node v is the maximum distance from v.', '    """', '    return max(G[v])', '', '', 'def barycenter(G):', '    # sin docstring', '    return min(G)', '', '', '@cached(size=3)', 'def periphery(G):', "    'Nodes that are farthest away'", '    return max(G)'],
  'src/ui/tabs.ts': ['/** Paints the tab that is open. */', 'export function renderTab(tab: string): string {', '  return tab;', '}', '// ----- Ventanas -----', 'export function dragWindow(x: number, y: number) {', '  return x + y;', '}', 'export function scrollTo(offset: number) {', '  return offset;', '}'],
};
for (const [f, t] of Object.entries(archivos)) { fs.mkdirSync(path.dirname(path.join(A, f)), { recursive: true }); fs.writeFileSync(path.join(A, f), `${t.join('\n')}\n`); }
execFileSync('git', ['init', '-q'], { cwd: A });
correr(V, ['conectar', A, '--proyecto', 'Tienda', '--resumen', 'Vende cosas']);
let sesion = 0;
const mensaje = (prompt, session_id = `s${sesion++}`) => { const o = correr(A, ['gancho'], JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt, cwd: A, session_id })); return o ? JSON.parse(o).hookSpecificOutput.additionalContext : ''; };
const lista = (t) => (t.split(/^Código que más se le parece.*$/m)[1] || '').trim();
/** Las funciones de la lista, en orden. */
const hallo = (t) => [...lista(t).matchAll(/^ {0,2}(?:- \S+?:)?\d+ (?:[\w.]+ )??([\w.]+)\(/gm)].map((m) => m[1]);
const CLARA = /\. Si una es la que preguntan, contesta con esa línea, sin buscarla otra vez:?$/m;
const PREGUNTA = '¿En qué archivo y línea está la función que revisa que el cupón siga vigente?';
let s;

// ── La que hace eso, dicho de muchas formas
for (const [m, f] of [
  ['¿Qué función revisa que el cupón siga vigente?', 'checkCoupon'],
  ['¿en qué archivo y en qué línea está la función que descifra la semilla?', 'decryptSeed'],
  ['oye, búscame la parte del código donde se rotan las llaves', 'rotateKeys'],
  ['dónde se vuelve a intentar un pedido que falló', 'retryRequest'],
  ['muéstrame el método que renderiza la pestaña y dime el archivo y la línea', 'renderTab'],
  ['dime el archivo y la línea de la función que revisa el cupón', 'checkCoupon'],
  ['necesito el nombre de la función encargada de cerrar el zócalo', 'closeSocket'],
  ['¿Cuál es la función que calcula la excentricidad?', 'eccentricity'],
  ['cuál es el nombre del archivo donde se calcula la periferia del grafo', 'periphery'],
  ['which file has the function that drags the window?', 'dragWindow'],
  ['where in the codebase do we retry a request?', 'retryRequest'],
]) {
  s = mensaje(m);
  caso(`la encuentra: "${m}"`, hallo(s)[0] === f, lista(s) || s);
}
s = mensaje('find the code that is used to decrypt a seed');
caso('las palabras de la pregunta no son una función del proyecto que se llame igual', hallo(s)[0] === 'decryptSeed' && !/uso\(s\)/.test(s), s);
s = mensaje('who uses find in this project?');
caso('salvo que pregunte por ella', /find\.js:1 find: 1 uso\(s\)/.test(s) && /firstOf/.test(s), s);
s = mensaje('¿Qué función lee una línea de un archivo?');
caso('si lo que se busca es un archivo o una línea, esas palabras cuentan', hallo(s)[0] === 'readLine', lista(s));
s = mensaje('en el aviso quiero el archivo y la línea');
caso('tampoco se quitan si no preguntan dónde está algo', hallo(s)[0] === 'readLine', lista(s));
s = mensaje('¿cuál es el nombre de la función?');
caso('si solo hay esas palabras, se buscan tal cual', hallo(s)[0] === 'functionName', lista(s));

// ── Con cada una, su línea y lo que dice de sí misma
s = mensaje('¿Qué función revisa que el cupón siga vigente?');
caso('trae la línea y la primera frase de su comentario, sin el resto', /coupons\.js:5 checkCoupon\(code\) · Checks that a coupon is still valid\. ← applyDiscount/.test(lista(s)) || /5 checkCoupon\(code\) · Checks that a coupon is still valid\. ← applyDiscount/.test(lista(s)), lista(s));
caso('y con una muy por encima dice que basta', CLARA.test(s), s);
s = mensaje('where in the codebase do we retry a request?');
caso('un comentario de varias líneas con // va entero hasta el punto', /retryRequest\(fn, attempts\) · Retries a request with exponential backoff until it works or runs out of attempts\./.test(lista(s)), lista(s));
s = mensaje('¿qué función cierra el socket?');
caso('un aviso para el programa que revisa el código no dice qué hace', /closeSocket\(socket\)/.test(lista(s)) && !/eslint/.test(s), lista(s));
s = mensaje('¿Cuál es la función que calcula la excentricidad?');
caso('en Python, lo que dice al empezar, aunque su cabecera ocupe dos líneas', /eccentricity\(G, v=None.* · Returns the eccentricity of nodes in G\.$/m.test(lista(s)), lista(s));
s = mensaje('¿qué función da la periferia? periphery o algo así');
caso('también entre comillas simples y con un decorador encima', /periphery\(G\) · Nodes that are farthest away/.test(lista(s)), lista(s));
s = mensaje('¿Dónde se calcula el baricentro? barycenter');
caso('sin comentario no inventa uno', /barycenter\(G\)(?! ·)/.test(lista(s)) && !/sin docstring/.test(s), lista(s));
s = mensaje('¿Qué función arrastra la ventana?');
caso('un separador no es un comentario', /dragWindow\(/.test(lista(s)) && !/Ventanas/.test(lista(s)), lista(s));
s = mensaje('¿Qué función rota las llaves?');
caso('los parámetros tampoco dicen qué hace', /rotateKeys\(keys\)/.test(lista(s)) && !/@param/.test(lista(s)), lista(s));

// ── Cuándo no decir que basta
fs.writeFileSync(path.join(A, 'src/cart/gifts.js'), 'function parseGiftCard(card) {\n  return card;\n}\nmodule.exports = { parseGiftCard };\n');
fs.writeFileSync(path.join(A, 'src/cart/bank.js'), 'function parseBankCard(card) {\n  return card;\n}\nmodule.exports = { parseBankCard };\n');
s = mensaje('¿qué función parsea la tarjeta?');
caso('con dos que se parecen igual hay que mirar', new Set(hallo(s).slice(0, 2)).size === 2 && /Card$/.test(hallo(s)[0]) && /Card$/.test(hallo(s)[1]) && !CLARA.test(s), s);
s = mensaje('cambia el descuento del cupón para que valga hasta fin de mes');
caso('si piden un cambio, da el código pero no dice que basta', hallo(s).includes('checkCoupon') && !CLARA.test(s), s);
s = mensaje(`${'Al pagar se queda pegado y vuelve al comienzo, no sé por qué. '.repeat(9)}¿Qué función revisa que el cupón siga vigente?`);
caso('en un mensaje largo tampoco', !CLARA.test(s), s);
s = mensaje('¿Qué función revisa que el cupón siga vigente?', 'dos');
let s2 = mensaje('¿Qué función revisa que el cupón siga vigente?', 'dos');
caso('lo que ya llegó no se manda otra vez', CLARA.test(s) && !hallo(s2).includes('checkCoupon'), s2);
s = mensaje('¿Qué función lanza un error cuando el cupón expiró?', 'tres');
s2 = mensaje(PREGUNTA, 'tres');
caso('y si la que preguntan ya había llegado, no dice que baste con otra', hallo(s).join() === 'checkCoupon' && hallo(s2).join() === 'applyDiscount' && !CLARA.test(s2), `${s}\n${s2}`);

// ── Una memoria llena de otros temas, con las palabras de siempre: archivo, línea, revisar, código
const MEM = path.join(V, '15 Agentes/Memoria/memoria.jsonl');
fs.mkdirSync(path.dirname(MEM), { recursive: true });
const dia = (d) => new Date(Date.now() - d * 86400000).toISOString();
const poner = (xs) => fs.writeFileSync(MEM, xs.map((x, i) => JSON.stringify({ ts: dia(x.d || i % 300), tipo: 'decision', proyecto: 'Tienda', etiquetas: [], ...x })).join('\n') + '\n');
const ajenos = Array.from({ length: 240 }, (_, i) => ({ id: `m-a${i}`, texto: [
  `El paciente ${i} se atiende en el box ${i % 9} y su ficha se cierra el mismo día.`,
  `La función de teatro del hospital número ${i} parte a las ocho, en la línea de ensayo del archivo.`,
  `El kinesiólogo revisa la radiografía ${i} antes de dar el alta.`,
  `La enfermera de turno anota la presión del paciente ${i} en el código azul.`,
  `Las imágenes de la resonancia ${i} se descargan en el box.`,
][i % 5] }));
const CUPON = { id: 'm-cupon', d: 200, texto: 'El cupón sigue vigente hasta las 23:59 de Chile: se revisa con la hora del servidor, no la del teléfono.' };
const DE_MEMORIA = /Decisiones y errores anteriores/;
const RECUERDOS = (t) => (t.match(/\(m-\w+/g) || []).length;
poner(ajenos);
s = mensaje(PREGUNTA);
caso('una pregunta de código no trae recuerdos de otra cosa', hallo(s)[0] === 'checkCoupon' && !DE_MEMORIA.test(s) && !/Hay 240 recuerdos/.test(s), s);
s = mensaje('¿Qué función descarga las fotos?');
caso('ni aunque una palabra calce y otra se le parezca', hallo(s)[0] === 'downloadPhotos' && !DE_MEMORIA.test(s), s);
s = mensaje('¿quién usa checkCoupon?');
caso('quién la usa, tampoco', /checkCoupon: 1 uso/.test(s) && !DE_MEMORIA.test(s) && !/Hay 240 recuerdos/.test(s), s);
poner([...ajenos, CUPON, { id: 'm-c2', d: 9, texto: 'Un cupón vigente se revisa una sola vez por carrito.' }, { id: 'm-c3', d: 8, texto: 'Se revisa si el cupón vigente es de otra tienda.' }]);
s = mensaje(PREGUNTA);
caso('la que habla de lo mismo sí llega, y a lo más dos', DE_MEMORIA.test(s) && RECUERDOS(s) === 2 && !/m-a\d/.test(s) && !/Hay 243 recuerdos/.test(s), s);
s = mensaje('haz que el cupón vigente se revise también al pagar');
caso('si piden un cambio, llegan todas las que tocan y se pide otra mirada', RECUERDOS(s) >= 3 && /m-cupon/.test(s) && /Hay 243 recuerdos/.test(s), s);
s = mensaje('haz que el rayo láser gire con el satélite y revise el cupón');
caso('si la memoria casi no conoce el tema, no se pide otra mirada', !/Hay 243 recuerdos/.test(s), s);
s = mensaje(`TypeError: Cannot read properties of undefined (reading 'length')\n    at checkCoupon (src/cart/coupons.js:6:15)\n    at applyDiscount (src/cart/coupons.js:10:10)\n${'    at Object.<anonymous> (node_modules/jest/build/index.js:21:9)\n'.repeat(8)}Sale en el archivo de pruebas, línea 4.`);
caso('un error pegado no trae lo que calza de casualidad', hallo(s).includes('checkCoupon') && !/m-a\d/.test(s), s);

// ── Una conversación entera habla de todo: calza con más palabras, pero la frase corta es la que responde
const charla = (i) => `Hoy hablamos de ${['la mudanza', 'el viaje', 'la cena', 'el curso'][i % 4]} número ${i}. Me contaste que el perro de tu hermana duerme en la cocina, que quieres cambiar de color la pieza, que el cumpleaños de tu mamá es pronto y que todavía no sabes qué regalo comprar. Después vimos recetas con lentejas, un horario para estudiar guitarra, la lista del supermercado, los pasajes en bus, la clave del wifi de la oficina, dos películas y el plan para correr diez kilómetros en ${i} semanas sin lesionarte la rodilla. También salieron ${'arroz tomates cebollas zanahorias queso leche avena manzanas plátanos café azúcar harina levadura mantequilla aceite vinagre orégano canela pimienta jabón esponjas ampolletas pilas cinta pegamento tijeras cuadernos lápices mochila zapatillas calcetines polera chaqueta gorro guantes paraguas toalla almohada sábanas cortinas alfombra lámpara escritorio silla estante cuadro florero maceta tierra semillas regadera manguera pala rastrillo martillo clavos tornillos taladro brocha rodillo pintura barniz lija'.split(' ').join(', ')}.`;
poner([...Array.from({ length: 30 }, (_, i) => ({ id: `m-h${i}`, tipo: 'hecho', d: i + 1, texto: charla(i) })), { id: 'm-regalo', tipo: 'hecho', d: 300, texto: 'Al final el regalo de mamá fue una bufanda celeste.' }]);
s = correr(A, ['contexto', '¿qué le regalé a mi mamá?']);
caso('la frase corta va antes que las charlas largas', s.indexOf('m-regalo') > -1 && s.indexOf('m-regalo') < s.search(/m-h\d/), s.slice(0, 900));

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
