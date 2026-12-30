// Lo mismo se escribe de muchas maneras: clases con prototype, cabeceras en varias líneas, sobrecargas, objetos que reúnen servicios, otro nombre para el mismo método.
// Quién llama a cada función tiene que salir igual, y lo que no se sabe va aparte, como posible.
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { revisar } = require('./lib/marcas');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('maneras');
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos'); // antes de cargar la herramienta: ahí guarda sus mapas
const { usosDe, definiciones, definicionesLocales, mapaCodigo } = require(BOVEDA);

revisar(require('./casos/maneras'), { usosDe, definiciones, definicionesLocales, mapaCodigo }, base, caso);

// Cómo se puede escribir el nombre de un método de JavaScript de antes, o de uno puesto en un objeto
const raiz = path.join(base, 'express');
const archivos = {
  'lib/respuesta.js': `
var res = Object.create(http.ServerResponse.prototype)
module.exports = res
res.enviar = function enviar (cuerpo) {
  return this
}
res.tipo = function (t) {
  return this
}
`,
  'lib/vista.js': `
function Vista (nombre) {
  this.nombre = nombre
}
Vista.prototype.buscar = function buscar (nombre) {
  return this
}
exports.armar = function (v) {
  return v
}
`,
  'lib/otra.js': `
function Otra () {
}
Otra.prototype.buscar = function (nombre) {
  return this
}
`,
  'test/busqueda.js': `
var vista = {}
vista.buscar = function (nombre) {
  return 1
}
`,
};
for (const [f, t] of Object.entries(archivos)) {
  fs.mkdirSync(path.dirname(path.join(raiz, f)), { recursive: true });
  fs.writeFileSync(path.join(raiz, f), t);
}
const mapa = mapaCodigo(raiz);
for (const [escrito, espera] of [
  ['res.enviar', 'lib/respuesta.js:4'],
  ['res.tipo', 'lib/respuesta.js:7'],
  ['Vista.prototype.buscar', 'lib/vista.js:5'],
  ['Vista.buscar', 'lib/vista.js:5'],
  ['vista.buscar', 'lib/vista.js:5'], // la clase, antes que el objeto de una prueba
  ['exports.armar', 'lib/vista.js:8'],
  ['res.nada', ''],
]) {
  const da = definiciones(mapa, escrito).map((d) => `${d.f}:${d.l}`).join(' ');
  caso(`Se puede preguntar por ${escrito}`, da === espera, `da "${da}" y se esperaba "${espera}"`);
}

// De una función escrita dentro de otra también se sabe dónde termina, aunque su firma vaya en varias líneas
const [dentro] = definicionesLocales(mapaCodigo((() => {
  const r = path.join(base, 'dentro');
  fs.mkdirSync(r);
  fs.writeFileSync(path.join(r, 'a.py'), 'def fuera(x):\n    def sumar(\n        a,\n        b,\n    ):\n        if a:\n            return b\n        return a + b\n    return sumar(x, 2)\n');
  return r;
})()), 'sumar', () => fs.readFileSync(path.join(base, 'dentro', 'a.py'), 'utf8'));
caso('Una función dentro de otra, con la firma en varias líneas, llega hasta su final', dentro && dentro.l === 2 && dentro.fin === 8, JSON.stringify(dentro));
fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
