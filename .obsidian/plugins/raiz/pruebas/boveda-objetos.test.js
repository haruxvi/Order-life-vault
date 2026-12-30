// caja.Cobrar(1) no dice de qué clase es la caja: hay que mirar dónde se crea, qué recibe la función o qué devuelve la que la da.
// Aquí, en los lenguajes que las demás herramientas casi no miran: Pascal, VB, F#, PowerShell, OCaml, Crystal, SystemVerilog, Lua y Perl.
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { revisar } = require('./lib/marcas');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('objetos');
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos'); // antes de cargar la herramienta: ahí guarda sus mapas

revisar(require('./casos/objetos'), require(BOVEDA), base, caso);

fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
