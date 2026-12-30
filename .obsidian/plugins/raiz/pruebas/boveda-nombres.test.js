// De dónde viene cada nombre: el mismo nombre en dos archivos, importado con otro nombre, de un paquete de fuera, sacado de un hook o de un almacén,
// tapado por una variable, dentro de un texto de varias líneas, dentro de otra función o en la base de datos que usa la app.
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { revisar } = require('./lib/marcas');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('nombres');
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos'); // antes de cargar la herramienta: ahí guarda sus mapas
const { usosDe, usos, definiciones, definicionesLocales, mapaCodigo } = require(BOVEDA);

revisar(require('./casos/nombres'), { usosDe, definiciones, definicionesLocales, mapaCodigo }, base, caso);
fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
