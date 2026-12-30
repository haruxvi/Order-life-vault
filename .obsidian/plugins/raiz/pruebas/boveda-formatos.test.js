// Quién llama a cada función no puede depender del estilo: los casos de las otras suites, escritos con tabuladores, llaves abajo,
// un argumento por línea, notas con código por todas partes o sin punto y coma, tienen que dar la misma respuesta.
//   node boveda-formatos.test.js             los cuatro estilos
//   node boveda-formatos.test.js cadenas     un solo cambio de lib/formatos.js
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { revisar } = require('./lib/marcas');
const { CAMBIOS, reescribir } = require('./lib/formatos');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('formatos');
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos'); // antes de cargar la herramienta: ahí guarda sus mapas
const { usosDe, definiciones, definicionesLocales, mapaCodigo } = require(BOVEDA);

const ESTILOS = {
  'una cosa por línea': ['argumentos', 'cadenas', 'parametros', 'imports', 'tabuladores', 'alfinal'],
  'llaves abajo y todo documentado': ['anidada', 'documenta', 'adornos', 'llavesabajo', 'comentarios'],
  'espaciado y envuelto': ['sinpunto', 'envuelta', 'demas', 'wordpress'],
  'GNU y con el resultado guardado': ['asigna', 'gnu'],
};
const pedido = process.argv[2];
if (pedido && !CAMBIOS[pedido]) {
  console.log(`No existe el cambio "${pedido}". Hay: ${Object.keys(CAMBIOS).join(', ')}`);
  process.exit(1);
}
const casos = ['tipos', 'nombres', 'textos', 'maneras', 'objetos'].flatMap((x) => require(`./casos/${x}`));
Object.entries(pedido ? { [pedido]: [pedido] } : ESTILOS).forEach(([estilo, cambios], i) => {
  revisar(reescribir(casos, cambios), { usosDe, definiciones, definicionesLocales, mapaCodigo }, path.join(base, String(i)), (n, cond, detalle) => caso(`${estilo} · ${n}`, cond, detalle));
});
fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
