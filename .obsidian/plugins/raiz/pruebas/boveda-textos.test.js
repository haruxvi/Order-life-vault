// Un texto o un comentario que nombra a una función no la llama, y el código que un texto lleva dentro sí: las reglas de comillas, escapes y comentarios de cada lenguaje.
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { revisar } = require('./lib/marcas');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('textos');
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos'); // antes de cargar la herramienta: ahí guarda sus mapas
const { usosDe, definiciones, definicionesLocales, mapaCodigo, simbolosDe } = require(BOVEDA);

revisar(require('./casos/textos'), { usosDe, definiciones, definicionesLocales, mapaCodigo }, base, caso);

// Las definiciones que van detrás de un comentario en la misma línea
const nombres = (f, t) => simbolosDe(t, f).filter((s) => s[0]).map((s) => `${s[0]}:${s[1]}-${s[7]}`).join(' ');
const encuentra = (f, t, espera) => caso(`Código detrás de un comentario · ${f}`, nombres(f, t) === espera, nombres(f, t));
encuentra('a.js', `/* istanbul ignore next */ function uno() {
  return 1;
}
/** Suma dos. */
function dos() {}
/* a */ export const tres = () => 3;
/* b
 */ function cuatro() {}
class Caja {
  /* @internal */ cobrar(x) {
    return x;
  }
}
/* function cinco() {} */
/* c */ /* d */ function seis() {}
/* e */ // function siete() {}
`, 'uno:1-3 dos:5-5 tres:6-8 Caja:9-13 Caja.cobrar:10-12');
encuentra('a.c', `/* static */ int uno(void) {
  return 1;
}
/* nota */
int dos(void) {
  return 2;
}
`, 'uno:1-3 dos:5-7');

fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
