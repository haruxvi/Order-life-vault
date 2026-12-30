// Casos escritos con marcas: cada línea dice al final a quién llama, y la herramienta tiene que decir lo mismo.
//   caja.cobrar(1); //«Caja.cobrar»     la llama seguro
//   algo.cobrar(2); //«?Caja.cobrar»    solo puede ser posible
//   app.get(cobrar); //«=cobrar»        la nombra sin llamarla
//   cobrar(3); //«!Caja.cobrar»         no es ella (hace falta si no la llama nadie)
// Un caso es [qué se prueba, cómo empieza un comentario en ese lenguaje, { archivo: código, o sus líneas }].
const fs = require('fs');
const path = require('path');

const CLASE = { '?': 'posibles', '=': 'nombradas' };

/** Separa el código de sus marcas: { limpios: archivo → código, de: función → dónde se espera }. */
function leerMarcas(coment, archivos) {
  const de = new Map();
  const limpios = {};
  const marca = new RegExp(`\\s*${coment.replace(/[*/(]/g, '\\$&')}«(.*)»(?:\\s*(?:\\*\\)|\\*/|-->))?$`);
  for (const [f, t] of Object.entries(archivos)) {
    limpios[f] = (Array.isArray(t) ? t.join('\n') : t).replace(/^\n/, '').split('\n').map((l, i) => {
      const m = l.match(marca);
      if (!m) return l;
      for (const x of m[1].split(' ')) {
        const quien = x.replace(/^[?=!]/, '');
        if (!de.has(quien)) de.set(quien, { seguras: [], posibles: [], nombradas: [] });
        if (x[0] !== '!') de.get(quien)[CLASE[x[0]] || 'seguras'].push(`${f}:${i + 1}`);
      }
      return l.slice(0, m.index);
    }).join('\n');
  }
  return { limpios, de };
}

/** Escribe cada caso en una carpeta y compara lo que dice la herramienta con las marcas. */
function revisar(casos, { usosDe, definiciones, definicionesLocales, mapaCodigo }, base, caso) {
  casos.forEach(([nombre, coment, archivos], n) => {
    const { limpios, de } = leerMarcas(coment, archivos);
    if (!de.size) caso(nombre, false, 'no tiene ninguna marca: no comprueba nada');
    const raiz = path.join(base, `r${n}`);
    for (const [f, t] of Object.entries(limpios)) {
      fs.mkdirSync(path.dirname(path.join(raiz, f)), { recursive: true });
      fs.writeFileSync(path.join(raiz, f), t);
    }
    const mapa = mapaCodigo(raiz);
    const ctx = {}; // como la herramienta: lo que aprende con una pregunta le sirve para la siguiente
    for (const [quien, espera] of de) {
      let ds = definiciones(mapa, quien);
      if (!ds.length) ds = definicionesLocales(mapa, quien, (f) => fs.readFileSync(path.join(raiz, f), 'utf8')); // una función dentro de otra no está en el mapa
      if (ds.length !== 1) { caso(`${nombre} · ${quien}`, false, `hay ${ds.length}: ${ds.map((d) => `${d.f}:${d.l}`).join(' ')}`); continue; }
      const xs = usosDe(raiz, ds[0], mapa, ctx);
      const da = { seguras: xs.filter((u) => u.seguro), posibles: xs.filter((u) => !u.seguro && !u.valor), nombradas: xs.filter((u) => !u.seguro && u.valor) };
      const junto = (x) => ['seguras', 'posibles', 'nombradas'].map((k) => `${k}: ${x[k].map((u) => (u.archivo ? `${u.archivo}:${u.linea}` : u)).sort().join(' ')}`).join('\n');
      const torcidas = xs.filter((u) => u.texto !== limpios[u.archivo].split('\n')[u.linea - 1].trim().slice(0, 90)); // cada línea se muestra como está escrita, con su comentario
      caso(`${nombre} · ${quien}`, junto(da) === junto(espera) && !torcidas.length, `${junto(da)}\n— se esperaba —\n${junto(espera)}${torcidas.map((u) => `\n${u.archivo}:${u.linea} se muestra así: ${u.texto}`).join('')}`);
    }
  });
}

module.exports = { leerMarcas, revisar };
