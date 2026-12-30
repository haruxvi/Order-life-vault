// Una llamada cabe en muchos lugares: dentro de un texto con ${…}, detrás de un operador, como argumento, en una condición, tras una nota. En 46 lenguajes se prueban todos,
// con una función y con el método de un objeto, escritos con espacios y todo junto (a=[cobrar(1),2]). Cada una tiene que salir como segura, y nada más.
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const LENGUAJES = require('./casos/expresiones');
let ok = 0, mal = 0;
const base = carpetaTemporal('expresiones');
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos'); // antes de cargar la herramienta: ahí guarda sus mapas
const { usosDe, definiciones, mapaCodigo } = require(BOVEDA);

const AQUI = '\u0001';
/** Cambia la marca por AQUI. En los lenguajes donde @ también es otra cosa (@Override, m @ n), solo la que va suelta es la llamada. */
const marcar = (l, marca) => (marca ? l.split(marca).join(AQUI) : l.replace(/@(?=$|[^\w"{[(])/g, AQUI));
/** a = [ x , 2 ]  →  a=[x,2] */
const juntar = (l) => (/["'`#]|\/\/|--|\/\*/.test(l) ? l : l.replace(/[ ]*([=+*,;:?(){}[\]|&<>]+)[ ]*/g, (x, y, i) => (i ? y : x)));
const FUERA = /^\s*(?:<p>|X \.)/; // lo que en PHP va después de la función
const POR_ESPACIOS = /^(?:sh|lisp|clj|tcl)$/; // aquí un espacio de menos es otra cosa

function probar(k, q, conObjeto, junto) {
  const [define, abre, llama] = conObjeto ? q.objeto : [q.define, q.abre, q.llama];
  const lineas = [q.antes, define, '', abre].filter((x) => x !== undefined).join('\n').split('\n');
  const espera = [];
  for (const l of q.lineas.split('\n')) {
    let t = marcar(l, q.marca);
    if (conObjeto && (FUERA.test(t) || (!t.includes(AQUI) && /cobrar/i.test(t)) || (k === 'cpp' && /::\u0001|noexcept|&\u0001/.test(t)))) continue; // ahí el objeto no se ve
    if (junto) t = juntar(t);
    t = t.split(AQUI).join(llama);
    lineas.push(!t || /^\s*#(?:if|region)/.test(t) || FUERA.test(t) ? t : `${q.sangria || '  '}${t}`);
    if (/cobrar/i.test(t)) espera.push(lineas.length);
  }
  if (q.despues && !conObjeto) lineas.push(...q.despues.split('\n'));
  if (q.cierra) lineas.push(...q.cierra.split('\n'));
  const raiz = path.join(base, `${k}-${conObjeto}-${junto}`);
  fs.mkdirSync(raiz);
  fs.writeFileSync(path.join(raiz, q.archivo), `${lineas.join('\n')}\n`);
  const mapa = mapaCodigo(raiz);
  const nombre = llama.match(/cobrar(?:-caja)?/i)[0];
  const [d] = definiciones(mapa, conObjeto ? `${define.match(/\bT?[Cc]aja\b/)[0]}.${nombre}` : nombre);
  const da = d ? usosDe(raiz, d, mapa) : [];
  const seguras = new Set(da.filter((u) => u.seguro).map((u) => u.linea));
  const faltan = espera.filter((i) => !seguras.has(i));
  const sobran = [...seguras].filter((i) => !espera.includes(i));
  ok += espera.length - faltan.length;
  mal += faltan.length + sobran.length + (d ? 0 : 1);
  const que = `${path.extname(q.archivo).slice(1)} (${k}) · ${conObjeto ? 'un método' : 'una función'}${junto ? ', todo junto' : ''}: ${espera.length} lugares`;
  if (d && !faltan.length && !sobran.length) return console.log(`OK    ${que}`);
  if (!d) console.log(`FALLA ${que}\n      → no encuentra la definición`);
  for (const i of faltan) console.log(`FALLA ${que}\n      → ${da.some((u) => u.linea === i) ? 'solo posible' : 'no la ve'}: ${lineas[i - 1].trim()}`);
  for (const i of sobran) console.log(`FALLA ${que}\n      → no llama a nadie: ${lineas[i - 1].trim()}`);
}

for (const [k, q] of Object.entries(LENGUAJES)) {
  for (const conObjeto of q.objeto ? [false, true] : [false]) {
    probar(k, q, conObjeto, false);
    if (!POR_ESPACIOS.test(k)) probar(k, q, conObjeto, true);
  }
}

fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
