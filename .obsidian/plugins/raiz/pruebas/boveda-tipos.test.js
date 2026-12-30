// De qué clase es cada cosa: dos clases que no tienen nada que ver tienen un método con el mismo nombre,
// y "quién usa Caja.cobrar" no puede traer lo que es de Cuenta. Lo que no se sabe va aparte, como posible.
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { revisar } = require('./lib/marcas');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('tipos');
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos'); // antes de cargar la herramienta: ahí guarda sus mapas
const { usosDe, definiciones, definicionesLocales, mapaCodigo } = require(BOVEDA);

revisar(require('./casos/tipos'), { usosDe, definiciones, definicionesLocales, mapaCodigo }, base, caso);
fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
