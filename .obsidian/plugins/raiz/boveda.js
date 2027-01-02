#!/usr/bin/env node
/**
 * boveda.js — herramienta de consulta del vault para agentes de IA (CLI y servidor MCP).
 *
 * El problema: un agente sin mapa lee notas completas, y mientras más crece el vault
 * (y su grafo), más tokens gasta por tarea. Esta herramienta sigue un contrato simple:
 * el costo de una consulta depende de cuánto es relevante, no del tamaño del vault.
 *
 *  - El índice nunca entra al contexto: el agente lo CONSULTA y recibe solo lo pertinente.
 *  - Se devuelven secciones (ruta:línea), no archivos enteros.
 *  - El índice se mantiene fresco y barato: solo se reprocesa lo que cambió (fecha y tamaño).
 *  - Cada respuesta tiene un tope duro de caracteres.
 *  - Las notas con `privado: true` nunca salen.
 *  - Todo se mide: cada llamada anota lo que devolvió y qué notas mostró; `medicion` calcula el ahorro sin contar una nota dos veces.
 *
 * Uso (desde la carpeta del vault):
 *   node .obsidian/plugins/raiz/boveda.js buscar "heap y stack" [--limite 8]
 *   node .obsidian/plugins/raiz/boveda.js seccion "08 Académico/Estudio/C++.md" "Punteros"
 *   node .obsidian/plugins/raiz/boveda.js esqueleto "08 Académico/Estudio/C++.md"
 *   node .obsidian/plugins/raiz/boveda.js vecinos "C++"
 *   node .obsidian/plugins/raiz/boveda.js datos --desde 2026-10-01 --columnas sueno,peso
 *   node .obsidian/plugins/raiz/boveda.js medicion
 *   node .obsidian/plugins/raiz/boveda.js costo [--dias 30] [--carpeta <ruta de otro proyecto>]
 *   node .obsidian/plugins/raiz/boveda.js memoria contexto "tarea" --proyecto "Mi app"
 *   node .obsidian/plugins/raiz/boveda.js ejecucion iniciar "meta" --tope 10 --plazo 07:40
 *   node .obsidian/plugins/raiz/boveda.js mcp [--perfil vault|proyectos|agente|orquestador|todo]   (servidor MCP por stdio)
 *
 * Sin dependencias: solo Node.js 18 o superior.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const VERSION = '1.9.0';
const CACHE_VERSION = 14;
const MAX_SALIDA = 6000; // caracteres por respuesta: el presupuesto duro
const MAX_TEXTO = 3e6; // lo que se lee de una nota o de un documento: unas 500.000 palabras
const SIEMPRE_FUERA = ['node_modules']; // y toda carpeta oculta (.git, .obsidian, .trash…)
const DOCUMENTO = /\.(pdf|doc[xm]|ppt[xm]|xls[xm]|od[tps]|epub|csv|txt)$/i; // lo que se lee además de las notas
const NO_ES_DOCUMENTO = /^(~\$|(requirements|robots|cmakelists|licen[cs]e)\b.*\.txt$)/i; // "~$apunte.docx" es la marca de que Word lo tiene abierto
const VACIAS = new Set(
  ('el la los las lo un una unos unas de del al a ante bajo con contra desde en entre hacia hasta para por segun sin sobre tras y e o u ni que qué cual cuál cuales ' +
    'como cómo cuando donde dónde quien quién es son era fue ser estar esta este esto estos estas ese esa eso hay muy mas más menos ya no si sí se su sus mi mis tu tus me te le les nos ' +
    'the of and or to in on for with is are was be it this that an as at by from')
    .split(/\s+/)
    .map((w) => sinAcentos(w))
);

// ───────────── Raíz del vault y rutas auxiliares ─────────────
/**
 * Dónde está el vault, sin suponer nada sobre la carpeta del usuario (escritorio, Documentos, iCloud, un disco externo…):
 * 1. --raiz <carpeta> o la variable RAIZ_VAULT, si se indican;
 * 2. si este archivo está dentro de <vault>/<carpeta de configuración>/plugins/<plugin>/, ese vault
 *    (sirve aunque la carpeta de configuración no se llame .obsidian);
 * 3. si no, se sube desde la carpeta actual hasta encontrar una que tenga una configuración de Obsidian.
 */
function esVault(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).some((e) => e.isDirectory() && e.name.startsWith('.') && fs.existsSync(path.join(dir, e.name, 'app.json')));
  } catch (e) {
    return false;
  }
}
function raizVault() {
  const arg = process.argv.indexOf('--raiz');
  if (arg > -1 && process.argv[arg + 1]) return path.resolve(process.argv[arg + 1]);
  if (process.env.RAIZ_VAULT) return path.resolve(process.env.RAIZ_VAULT);
  if (path.basename(path.dirname(__dirname)) === 'plugins') {
    const v = path.resolve(__dirname, '..', '..', '..');
    if (esVault(v)) return v;
  }
  for (let d = process.cwd(); ; d = path.dirname(d)) {
    if (esVault(d)) return d;
    if (path.dirname(d) === d) break;
  }
  return process.cwd();
}
const RAIZ = raizVault();
/** Una carpeta como la ve el sistema, sin enlaces ni los nombres cortos de Windows. La de un repo ya viene así. */
function carpetaReal(d) {
  try {
    return fs.realpathSync.native(d);
  } catch (e) {
    return d;
  }
}
/** De una carpeta a otra que está dentro: '' si es la misma, null si está en otra parte. */
const bajando = (de, a) => {
  const x = path.relative(de, a).replace(/\\/g, '/');
  return x.startsWith('..') || path.isAbsolute(x) ? null : x;
};
// La caché y la medición viven junto al plugin de ESTE vault; si se consulta otro vault, van a una carpeta propia de ese vault
function carpetaDatos() {
  if (process.env.RAIZ_BOVEDA_DATOS) return path.resolve(process.env.RAIZ_BOVEDA_DATOS);
  if (path.basename(path.dirname(__dirname)) === 'plugins' && path.resolve(__dirname, '..', '..', '..') === RAIZ) return __dirname;
  const clave = require('crypto').createHash('sha1').update(RAIZ.toLowerCase()).digest('hex').slice(0, 12);
  const dir = path.join(require('os').tmpdir(), 'raiz-boveda', clave);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (e) {
    /* sin permiso: se trabaja sin caché */
  }
  return dir;
}
const AUX = carpetaDatos();
const CACHE = path.join(AUX, '.boveda-cache.json');
const MEDICION = path.join(AUX, '.boveda-medicion.jsonl');

function sinAcentos(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
function tokens(texto) {
  return sinAcentos(texto)
    .split(/[^a-z0-9ñ+#]+/)
    .map((t) => (t[0] === '#' ? t.replace(/^#+(?=[a-zñ])/, '') : t)) // #familia es familia; C# sigue siendo C#
    .filter((t) => (t.length > 1 || /\d/.test(t)) && !VACIAS.has(t)) // un número suelto sí dice algo: "Certamen 2"
    .map(raizDe);
}
/** Singular y plural quedan iguales: clase y clases, red y redes, lesión y lesiones. */
function raizDe(t) {
  if (t.length > 3 && t.endsWith('s')) t = t.slice(0, -1);
  return t.length > 3 && t.endsWith('e') ? t.slice(0, -1) : t;
}

// ───────────── .ignore (lo que tampoco se indexa) ─────────────
function reglasIgnorar() {
  const reglas = [];
  try {
    for (const l of fs.readFileSync(path.join(RAIZ, '.ignore'), 'utf8').split(/\r?\n/)) {
      const t = l.trim();
      if (t && !t.startsWith('#') && !t.startsWith('!')) reglas.push(t.replace(/\\/g, '/'));
    }
  } catch (e) {
    /* sin .ignore */
  }
  return reglas;
}
function ignorada(rel, reglas) {
  for (const r of reglas) {
    if (r.startsWith('*.')) {
      if (rel.toLowerCase().endsWith(r.slice(1).toLowerCase())) return true;
    } else if (r.endsWith('/')) {
      if (rel === r.slice(0, -1) || rel.startsWith(r)) return true;
    } else if (rel === r || rel.startsWith(r + '/')) return true;
  }
  return false;
}
function listarNotas(sirve = (n) => /\.md$/i.test(n) || (DOCUMENTO.test(n) && !NO_ES_DOCUMENTO.test(n)), reglas = reglasIgnorar()) {
  const out = [];
  const visitar = (dir, rel) => {
    let ents;
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return;
    }
    for (const e of ents) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (e.name.startsWith('.') || SIEMPRE_FUERA.includes(e.name) || ignorada(r + '/', reglas)) continue;
        visitar(path.join(dir, e.name), r);
      } else if (e.isFile() && sirve(e.name) && !e.name.includes('.sync-conflict-') && !ignorada(r, reglas)) out.push(r); // una copia de conflicto de Syncthing repetiría lo mismo
    }
  };
  visitar(RAIZ, '');
  return out;
}

// ───────────── Lectura de una nota: frontmatter, secciones y enlaces ─────────────
function frontmatter(txt) {
  const m = txt.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?/);
  const fm = {};
  if (!m) return { fm, cuerpo: txt, lineasFm: 0 };
  let clave = null;
  for (const l of m[1].split(/\r?\n/)) {
    const kv = l.match(/^["']?([A-Za-zÀ-ÿ0-9_-]+)["']?[ \t]*:\s*(.*)$/);
    if (kv) {
      clave = kv[1];
      const v = kv[2].trim();
      const lista = v.match(/^\[(?!\[)(.*)\][ \t]*(?:#.*)?$/); // aliases: [Nona, "Rosa Pérez"]
      fm[clave] = lista ? [...lista[1].matchAll(/"([^"]*)"|'([^']*)'|([^,"'\s][^,]*)/g)].map((m) => (m[1] ?? m[2] ?? m[3]).trim()).filter(Boolean) : v === '' ? [] : v.replace(/^["']|["']$/g, '');
    } else if (clave && /^\s*-\s+/.test(l)) {
      if (!Array.isArray(fm[clave])) fm[clave] = fm[clave] ? [fm[clave]] : [];
      fm[clave].push(l.replace(/^\s*-\s+/, '').trim().replace(/^["']|["']$/g, ''));
    }
  }
  return { fm, cuerpo: txt.slice(m[0].length), lineasFm: m[0].split('\n').length - 1, propiedades: m[1] };
}
// Adornos, fechas de control y lo que ya se busca aparte (resumen, etiquetas y alias)
const DE_SISTEMA = /^(cssclass(es)?|tipo|icono?|portada|cover|image|banner.*|content-start|journal.*|importancia|resumen|tags?|alias(es)?|privad[oa]|private|revisado|actualizado|cread[ao]|created|updated|modified|publish|permalink|u?id|date|tipografico|coach.*)$/i;
const CON_SU_PROPIA_VISTA = /^(wiki|wiki-sistema|panel|proyecto|ejecucion)$/;
const PERIODICAS = /^(diaria|semanal|mensual|trimestral|anual)$/; // sus números ya están en `datos`: de ellas sirve lo que escribe la persona
/** Lo que la persona guarda en las propiedades (el autor de un libro, el profesor de un ramo, dónde fue algo), una por línea y en palabras. */
function textoPropiedades(yaml, tipo) {
  if (!yaml || CON_SU_PROPIA_VISTA.test(tipo)) return '';
  const por = [];
  for (const l of yaml.split(/\r?\n/)) {
    const kv = l.match(/^["']?([A-Za-zÀ-ÿ0-9_-]+)["']?[ \t]*:(?:\s+(.*))?$/);
    if (kv) por.push([kv[1], [kv[2] || '']]);
    else if (por.length) por[por.length - 1][1].push(l);
  }
  const utiles = por
    .filter(([k]) => !DE_SISTEMA.test(k))
    .map(([k, v]) => [k, v.map((x) => x.trim().replace(/^-\s+/, '').replace(/^[|>][-+]?$/, '').replace(/https?:\/\/\S+|\{\{.*?\}\}|\[\[|\]\]|["'[\]{}]/g, '').trim()).filter((x) => x && !/^(false|null|~|0)$/.test(x)).join(', ').slice(0, 400)])
    .filter(([, v]) => v && (!PERIODICAS.test(tipo) || v.split(/\s+/).length > 2));
  return utiles
    .filter(([k]) => k !== 'pregunta' || utiles.some((x) => x[0] === 'respuesta')) // la pregunta del día viene puesta: sin respuesta no dice nada
    .map(([k, v]) => `${k.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase()}: ${v}`)
    .join(';\n');
}
const VALLA = /^\s*(`{3,}|~{3,})\s*(.*)$/;
const PANEL = /^(?:dataview(?:js)?|base|query|tasks|meta-bind.*|raiz-.*|buttons?|tracker|compressed-json)$/i; // dibujan algo o son datos: su código no es algo que se quiera buscar
/**
 * Qué es cada línea de una nota: '' es texto; las demás, 'codigo', 'valla' (abre o cierra un bloque de código), 'panel' o 'comentario'.
 * A un bloque lo cierra una valla igual o más larga: dentro puede haber otras. Y lo que se abre y no se cierra es texto: un ``` o un %% suelto no esconde el resto de la nota.
 */
function clasesDeLinea(lineas) {
  const n = lineas.length;
  const cierra = new Array(n).fill(-1); // de atrás hacia adelante: la línea que cierra lo que se abre en cada una
  const comentario = new Array(n).fill(-1);
  const prox = { '`': [], '~': [] };
  let impar = -1;
  let vacia = n;
  for (let i = n - 1; i >= 0; i--) {
    const l = lineas[i];
    const m = l.match(VALLA);
    if (m) {
      const p = prox[m[1][0]];
      const largo = Math.min(m[1].length, 9);
      if (m[1][0] === '~' || !m[2].includes('`')) cierra[i] = p[largo] ?? -1; // ```así``` es texto
      if (!m[2]) for (let k = 3; k <= largo; k++) p[k] = i;
    }
    if (l.includes('%%') && (l.replace(/`[^`]*`/g, '').match(/%%/g) || []).length % 2) {
      comentario[i] = /^\s*%%/.test(l) || impar < vacia ? impar : -1; // a mitad de línea, un comentario no pasa de su párrafo
      impar = i;
    }
    if (!l.trim()) vacia = i;
  }
  const out = new Array(n).fill('');
  for (let i = 0; i < n; i++) {
    const fin = cierra[i] > -1 ? cierra[i] : comentario[i];
    if (fin < 0) continue;
    // Solo se oculta la línea que es entera del comentario: "pan %%nota" y "nota%% leche" también dicen algo que se ve
    if (cierra[i] < 0) out.fill('comentario', /^\s*%%/.test(lineas[i]) ? i : i + 1, lineas[fin].trimEnd().endsWith('%%') ? fin + 1 : fin);
    else if (PANEL.test(lineas[i].match(VALLA)[2].split(/[\s{]/)[0]) || !lineas.slice(i + 1, fin).some((x) => x.trim())) out.fill('panel', i, fin + 1);
    else {
      out.fill('codigo', i, fin + 1);
      out[i] = out[fin] = 'valla';
    }
    i = fin;
  }
  return out;
}
/** Lo escrito fuera del código: ahí están las etiquetas. */
const sinCodigo = (lineas, clases) => lineas.filter((_, i) => !clases[i] || clases[i] === 'comentario').join('\n').replace(/`[^`\n]*`/g, '');
/** `privado: true` o la etiqueta privado, escritas como sea: en las propiedades ([a, privado], "#privado", private) o dentro del
 *  texto (#privado, #privado/salud). Ante la duda, es privada. La misma regla está en isPrivate, de main.js. */
function esPrivada(fm, cuerpo = '') {
  for (const [k, v] of Object.entries(fm)) {
    const vs = [v].flat().map((x) => String(x ?? '').trim());
    if (/^(privad[oa]|private)$/i.test(k) && vs.some((x) => /^(true|s[ií]|yes)(?![\p{L}\p{N}_])/iu.test(x))) return true;
    if (/^(tags?|etiquetas?)$/i.test(k) && vs.some((x) => x.split(/[\s,[\]"']+/).some((t) => /^#?(privad[oa]|private)(\/|$)/i.test(t)))) return true;
  }
  if (!/privad[oa]|private/i.test(cuerpo)) return false;
  const lineas = cuerpo.split(/\r?\n/);
  const t = sinCodigo(lineas, clasesDeLinea(lineas));
  return /(^|[\s(])#(privad[oa]|private)(?![\p{L}\p{N}_-])/imu.test(t) || /^["']?(privad[oa]|private)["']?[ \t]*::?[ \t]*(true|s[ií]|yes)[ \t]*\r?$/im.test(t);
}
const CON_ARCHIVO = /\.(?:pdf|doc[xm]|ppt[xm]|xls[xm]|od[tps]|epub|csv|txt|png|jpe?g|webp|gif|mp3|m4a|wav|ogg|opus|flac|aac|webm|mp4|mov|mkv)(?![\p{L}\p{N}_])/giu;
/** Lo que hay escrito justo antes de cada extensión, enlazado como sea: ![[Foto (1).png]], ![](a/Foto%20(1).png), en una tabla o suelto. */
function archivosNombrados(txt) {
  const out = new Set();
  for (const m of txt.matchAll(CON_ARCHIVO)) {
    const t = txt.slice(Math.max(0, m.index - 250), m.index + m[0].length);
    const limpio = t.replace(/(?:%[0-9a-f]{2})+/gi, (x) => {
      try {
        return decodeURIComponent(x);
      } catch (e) {
        return x; // un % suelto
      }
    });
    for (const x of [t, limpio]) out.add(sinAcentos(x.split(/[\n/\\|<>"*?:]/).pop()));
  }
  return [...out];
}
/** Los archivos que enlaza una nota, también código y páginas web: [[caja.py]], [así](a/caja.py), [así]: a/caja.py, <iframe src="a/caja.html">, file:///a/caja.py y obsidian://open?vault=v&file=a%2Fcaja.py. */
function archivosEnlazados(txt) {
  const enlaces = txt.matchAll(/\[\[([^[\]|#^\n]{1,500})|\]\(\s{0,9}<?((?:[^()<>\n]|\([^()\n]{0,200}\)){1,500})|^ {0,3}\[[^[\]\n]{1,200}\]:\s{0,9}(\S{1,500})|\b(?:src|href|data)\s{0,9}=\s{0,9}(?:["']([^"'\n]{1,500})|([^"'\s>]{1,500}))|\b((?:file|vault|obsidian):\/\/[^\s<>"')]{1,500})/gim);
  const trozos = [...enlaces].flatMap((m) => {
    const x = m.slice(1).find(Boolean).replace(/\\$/, '');
    return /^obsidian:/i.test(x) ? x.split(/[?#&=]/) : [x.replace(/[?#].*$/, '')]; // en obsidian:// el archivo viene en los parámetros
  });
  return trozos.flatMap((x) => {
    try {
      x = decodeURIComponent(x);
    } catch (e) {
      /* un % suelto */
    }
    x = sinAcentos(x);
    // Hasta cada extensión: lo que sigue puede ser un título, [así](caja.py "la caja")
    return [...x.matchAll(/\.[\p{L}\p{N}_]{1,12}(?!\S)/gu)].map((e) => x.slice(0, e.index + e[0].length).split(/[\\/]/).pop());
  }).filter((x) => !/\.md$/.test(x));
}
/** De una lista de archivos, cuáles aparecen en esos textos: el nombre completo, no el final de otro más largo. */
function buscadorDeArchivos(rutas) {
  const por = new Map();
  for (const x of rutas) {
    const k = sinAcentos(path.basename(x));
    (por.get(k.slice(-5)) || por.set(k.slice(-5), new Set()).get(k.slice(-5))).add(k);
  }
  const fines = [5, 4, 3]; // "a.py" y "a.c" no llegan a cinco letras
  return (textos) => [...new Set(textos.flatMap((t) => fines.flatMap((n) => [...((t.length >= n && por.get(t.slice(-n))) || [])]).filter((k) => t.endsWith(k) && !/[\p{L}\p{N}_-]/u.test(t[t.length - k.length - 1] || ''))))];
}
// Un "<" que no abre una etiqueta de verdad es texto: "presión < 90 y pulso > 100", List<String>, git clone <url>
const HTML = /<!--[^<>]*-->|<\/?(?:a|abbr|audio|b|big|blockquote|br|button|center|cite|code|dd|del|details|div|dl|dt|em|figcaption|figure|font|h[1-6]|hr|i|iframe|img|input|ins|kbd|label|li|mark|ol|p|pre|q|s|small|source|span|strike|strong|style|sub|summary|sup|table|tbody|td|tfoot|th|thead|tr|u|ul|var|video|wbr)(?:\s[^<>=]*=[^<>]*|\s{1,9}(?:open|controls|hidden|checked|disabled|reversed|allowfullscreen))?\s{0,9}\/?>/gi;
const HTML_PEGADO = /^<\/?(?:a|abbr|b|big|cite|code|del|em|font|i|ins|kbd|mark|q|s|small|span|strike|strong|sub|sup|u|var|wbr)\b/i; // H<sub>2</sub>O es una palabra; leche<br>pan son dos
/** Limpia lo que no es contenido: widgets, etiquetas HTML y archivos incrustados. */
function limpiarLinea(l) {
  // Con topes y sin repetir el signo que abre: una página recortada con miles de "[" o "<" sueltos no puede colgar el índice
  return l
    .replace(/`(?:INPUT|BUTTON|VIEW)\[[^\]]{0,2000}\][^`]{0,500}`/g, '')
    .replace(HTML, (x) => (HTML_PEGADO.test(x) ? '' : ' '))
    .replace(/!\[\[[^[\]]*\]\]/g, '')
    .replace(/\[\[([^[\]|]*)\|([^\]]{0,500})\]\]/g, '$2')
    .replace(/\[\[([^[\]]*)\]\]/g, '$1')
    .trim();
}
/** Los nombres de lo que enlaza una nota: [[Nota]], [[Nota\|alias]] (en una tabla) y [texto](carpeta/Nota%20larga.md), que Obsidian escribe si se apagan los corchetes. */
function enlacesDe(txt) {
  const dobles = [...txt.matchAll(/\[\[([^[\]|#^\n]+?)\\?(?:[#^][^\]|]{0,300})?(?:\|[^\]]{0,500})?\]\]/g)].map((m) => m[1]);
  const simples = [...txt.matchAll(/\]\(<?((?:[^()<>#\n]|\([^()\n]{0,200}\)){1,500}?\.\w{2,4})(?:#[^)\n]{0,200})?>?\)/g)].map((m) => m[1]).filter((x) => !/^[a-z][\w+.-]*:/i.test(x) && (DOCUMENTO.test(x) || /\.md$/i.test(x)));
  return [...new Set([...dobles, ...simples.map((x) => {
    let r = x;
    try {
      r = decodeURIComponent(r);
    } catch (e) {
      /* un % suelto en el nombre */
    }
    return r;
  })].map((x) => x.trim().split('/').pop().replace(/\.md$/i, '')).filter(Boolean))];
}
const ENTERA = 3600; // el texto que `seccion` entrega de una vez: lo más largo va en partes
const MAX_TITULO = 160; // un párrafo con formato de título (pasa al convertir un PDF) se nombra por su comienzo, y va entero en el texto
const tituloCorto = (t) => (t.length > MAX_TITULO ? `${t.slice(0, MAX_TITULO).replace(/\s+\S*$/, '')}…` : t);
const TROZOS = /[\s\S]{1,3000}(?<=[.!?…])(?=\s|$)|[\s\S]{1,3000}(?=\s|$)|[\s\S]{1,3000}/g; // un párrafo enorme (una transcripción pegada) se corta en un punto, o entre palabras
/** [[línea, texto, clase]] → [[línea donde empieza, texto]], cada una de un tamaño que se entrega entero. Si corta un bloque de código, lo cierra y lo abre de nuevo. */
function enPartes(lineas) {
  const out = [];
  let largo = 0;
  let valla = '';
  for (const [n, l, clase] of lineas) {
    const cierre = valla && clase === 'valla';
    for (const t of l.length > ENTERA ? l.match(TROZOS) : [l]) {
      if (!out.length || (largo + t.length > ENTERA && !cierre)) {
        if (valla) out[out.length - 1][1].push(valla.match(/^[`~]+/)[0]);
        out.push([n, valla ? [valla] : []]);
        largo = valla.length;
      }
      out[out.length - 1][1].push(clase ? t : t.trim());
      largo += t.length + 1;
    }
    if (clase === 'valla') valla = valla ? '' : l.trim();
  }
  return out.map(([n, xs]) => [n, xs.join('\n')]);
}
function analizar(rel) {
  const abs = path.join(RAIZ, rel);
  const st = fs.statSync(abs);
  if (DOCUMENTO.test(rel)) return analizarDocumento(rel, st);
  if (st.size > MAX_DOCUMENTO) return { rel, bytes: st.size, mtime: st.mtimeMs, fm: {}, privada: true, secciones: [], enlaces: [], omitida: 'muy grande' };
  const txt = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  const { fm, cuerpo, lineasFm, propiedades } = frontmatter(txt);
  const base = path.basename(rel, '.md');
  const carpeta = path.basename(path.dirname(rel)).replace(/^\d+ /, ''); // "mis apuntes de Redes": el ramo suele ser la carpeta
  const uno = (v) => (Array.isArray(v) ? v.join(', ') : String(v ?? '')).trim(); // "resumen: """ llega como lista vacía
  const lista = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(x).replace(/^\[\[|\]\]$/g, '').split('|')[0].trim()).filter(Boolean);
  // Los alias y las etiquetas de Obsidian, de las propiedades o escritas en el texto: por ahí también se busca
  const alias = [fm.aliases, fm.alias].flat().map((x) => String(x ?? '').trim()).filter(Boolean);
  const lineas = cuerpo.slice(0, MAX_TEXTO).split(/\r?\n/);
  const clases = clasesDeLinea(lineas);
  const sueltas = (cuerpo.includes('#') ? sinCodigo(lineas, clases) : '').matchAll(/(?<=^|\s)#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gmu);
  const etiquetas = [...new Set([...[fm.tags, fm.tag].flat().flatMap((x) => String(x ?? '').split(/[\s,]+/)), ...[...sueltas].map((m) => m[1])].map((x) => x.replace(/^#/, '')).filter(Boolean))].slice(0, 40);
  const nota = {
    rel,
    bytes: st.size,
    mtime: st.mtimeMs,
    fm: { tipo: uno(fm.tipo), clase: uno(fm.clase), padre: lista(fm.padre)[0] || '', estado: uno(fm.estado), meta: uno(fm.meta), proyecto: lista(fm.proyecto)[0] || '', repo: uno(fm.repo), stack: uno(fm.stack), inicio: uno(fm.inicio), gasto_usd: uno(fm.gasto_usd), resumen: uno(fm.resumen), revisado: uno(fm.revisado), tags: etiquetas.join(', '), resultado: uno(fm.resultado), correccion: uno(fm.correccion), actualizado: uno(fm.actualizado), fuentes: lista(fm.fuentes), alias: alias.join(', ') },
    privada: esPrivada(fm, cuerpo),
    enlaces: enlacesDe(txt),
    secciones: [],
  };
  if (nota.privada) return { ...nota, nombra: [...new Set([...archivosNombrados(txt), ...archivosEnlazados(txt)])] };
  // Una transcripción dice de qué archivo es en su marca, y en el enlace de abajo, que Obsidian corrige si le cambias el nombre
  const medio = cuerpo.match(/^%%(?:audio|pdf (\d+)) (.+?)%%[ \t]*$(?:\r?\n!?\[\[([^[\]|#\r\n]+))?/m);
  if (medio) nota.medio = { de: medio.slice(2).filter(Boolean), bytes: Number(medio[1]) || 0 };
  if (cuerpo.length > MAX_TEXTO) nota.cortada = true;
  let actual = { titulo: base, nivel: 0, i: 0, L: [] };
  const pila = [];
  const propias = `${alias.join(' ')} ${etiquetas.join(' ').replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2')}`; // #vidaSana son dos palabras
  const cerrar = (nivel = 0) => {
    const partes = enPartes(actual.L);
    // Un título sin nada debajo también dice algo ("Llamar al dentista"). Si tiene apartados, ya sale en la ruta de ellos
    if (!partes.length && actual.nivel && nivel <= actual.nivel && sinAcentos(actual.titulo) !== sinAcentos(base)) partes.push([actual.i, '']);
    // Las palabras ya procesadas quedan en la caché: una consulta no vuelve a tokenizar el vault
    const kt = tokens(`${base} ${carpeta} ${actual.titulo} ${actual.titulo} ${uno(fm.resumen)} ${propias}`).join(' ');
    partes.forEach(([i, texto], k) => nota.secciones.push({ titulo: k ? `${actual.titulo} (parte ${k + 1})` : actual.titulo, ...(k && { parte: k + 1 }), ...(actual.de && { de: actual.de }), linea: lineasFm + (k ? i : actual.i) + 1, texto, k: tokens(texto).join(' '), kt }));
  };
  lineas.forEach((l, i) => {
    const imagen = l.startsWith('%%imagen ') && !clases[i] && l.match(/^%%imagen \w+ (.+)%%\s*$/);
    if (imagen) {
      // La sección dice qué muestra una imagen: `de` es cuál, también por su marca y por su enlace
      actual.de = [imagen[1], ...((lineas[i + 1] || '').match(/^!\[\[([^[\]|#]+)/) || []).slice(1)];
      (nota.imagenes = nota.imagenes || []).push(...actual.de);
    }
    if (clases[i] === 'panel' || clases[i] === 'comentario' || (!clases[i] && /^%%.*%%$/.test(l.trim()))) return;
    if (clases[i]) return void actual.L.push([i, l.trimEnd(), clases[i]]);
    const h = l.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const nivel = h[1].length;
      cerrar(nivel);
      while (pila.length && pila[pila.length - 1].nivel >= nivel) pila.pop();
      const entero = limpiarLinea(h[2]);
      pila.push({ nivel, titulo: tituloCorto(entero) });
      actual = { titulo: pila.map((p) => p.titulo).join(' > '), nivel, i, L: entero.length > MAX_TITULO ? [[i, entero, '']] : [] };
      return;
    }
    const c = limpiarLinea(l);
    if (c && c !== '-' && c !== '---' && !/^-\s*\[ \]\s*$/.test(c)) actual.L.push([i, c, '']);
  });
  cerrar();
  const suyas = textoPropiedades(propiedades, uno(fm.tipo));
  if (suyas) {
    const texto = !nota.secciones.some((s) => s.texto) && uno(fm.resumen) ? `${uno(fm.resumen)}\n${suyas}` : suyas;
    nota.secciones.unshift({ titulo: 'Propiedades', linea: 2, texto, k: tokens(texto).join(' '), kt: tokens(`${base} ${carpeta} ${uno(fm.resumen)} ${propias}`).join(' ') });
  }
  return nota;
}

// ───────────── PDF: su texto, página por página, sin programas aparte ni modelos ─────────────
const MAX_DOCUMENTO = 60e6;
let seCorto = false; // si al último documento le sobró texto
const sobra = (largo) => largo > MAX_TEXTO && (seCorto = true);
const CP1252 = '€\u0000‚ƒ„…†‡ˆ‰Š‹Œ\u0000Ž\u0000\u0000‘’“”•–—˜™š›œ\u0000žŸ';
const GLIFOS = { space: ' ', quoteright: '’', quoteleft: '‘', quotedblleft: '“', quotedblright: '”', endash: '–', emdash: '—', hyphen: '-', period: '.', comma: ',', colon: ':', semicolon: ';', parenleft: '(', parenright: ')', bracketleft: '[', bracketright: ']', slash: '/', bullet: '•', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', percent: '%', plus: '+', equal: '=', minus: '−', less: '<', greater: '>', asterisk: '*', ampersand: '&', at: '@', numbersign: '#', dollar: '$', question: '?', exclam: '!', questiondown: '¿', exclamdown: '¡', quotesingle: "'", quotedbl: '"', underscore: '_', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', dotlessi: 'ı', germandbls: 'ß', degree: '°', section: '§', braceleft: '{', braceright: '}', bar: '|', backslash: '\\', asciitilde: '~', asciicircum: '^', multiply: '×', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', epsilon1: 'ϵ', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', eta: 'η', nabla: '∇', partialdiff: '∂', infinity: '∞', summation: '∑', element: '∈', ordfeminine: 'ª', ordmasculine: 'º', guillemotleft: '«', guillemotright: '»', ae: 'æ', oe: 'œ', oslash: 'ø', ellipsis: '…' };
const TILDES = { acute: '\u0301', grave: '\u0300', circumflex: '\u0302', tilde: '\u0303', dieresis: '\u0308', cedilla: '\u0327', caron: '\u030c', ring: '\u030a' };
function glifo(n) {
  if (GLIFOS[n]) return GLIFOS[n];
  if (/^[A-Za-z]$/.test(n)) return n;
  let m = n.match(/^uni([0-9A-Fa-f]{4})/) || n.match(/^u([0-9A-Fa-f]{4,5})$/);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  if ((m = n.match(/^([A-Za-z])(acute|grave|circumflex|tilde|dieresis|cedilla|caron|ring)$/))) return (m[1] + TILDES[m[2]]).normalize('NFC');
  return n.includes('.') && n[0] !== '.' ? glifo(n.split('.')[0]) : '';
}
class Nombre {
  constructor(v) {
    this.v = v;
  }
}
class Ref {
  constructor(n) {
    this.n = n;
  }
}
const FIN = Symbol('fin');
/** Lee los valores de un PDF: números, nombres, textos, listas y diccionarios. */
class LectorPdf {
  constructor(s, i = 0) {
    this.s = s;
    this.i = i;
  }
  blancos() {
    const { s } = this;
    for (;;) {
      const c = s.charCodeAt(this.i);
      if (c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0) this.i++;
      else if (c === 37) while (this.i < s.length && s[this.i] !== '\n' && s[this.i] !== '\r') this.i++;
      else return;
    }
  }
  valor(refs = true, nivel = 0) {
    this.blancos();
    const { s } = this;
    if (this.i >= s.length || nivel > 60) return FIN;
    const c = s[this.i];
    if (c === '/') {
      let j = this.i + 1;
      while (j < s.length && !/[\0\t\n\f\r ()<>[\]{}/%]/.test(s[j])) j++;
      const v = s.slice(this.i + 1, j).replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
      this.i = j;
      return new Nombre(v);
    }
    if (c === '(') return this.texto();
    if (c === '<' && s[this.i + 1] === '<') {
      this.i += 2;
      const d = {};
      for (;;) {
        const k = this.valor(refs, nivel + 1);
        if (k === FIN || k === '>>op') break;
        const v = this.valor(refs, nivel + 1);
        if (v === FIN || v === '>>op') break;
        if (k instanceof Nombre) d[k.v] = v;
      }
      return d;
    }
    if (c === '<') {
      const j = s.indexOf('>', this.i);
      if (j < 0) return ((this.i = s.length), FIN);
      let h = s.slice(this.i + 1, j).replace(/[^0-9A-Fa-f]/g, '');
      if (h.length % 2) h += '0';
      this.i = j + 1;
      return { txt: Buffer.from(h, 'hex').toString('latin1') };
    }
    if (c === '>' && s[this.i + 1] === '>') return ((this.i += 2), '>>op');
    if (c === '[') {
      this.i++;
      const a = [];
      for (;;) {
        const v = this.valor(refs, nivel + 1);
        if (v === FIN || v === ']op') return a;
        a.push(v);
      }
    }
    if (c === ']') return (this.i++, ']op');
    if (/[{})>]/.test(c)) return (this.i++, `${c}op`);
    let j = this.i;
    while (j < s.length && !/[\0\t\n\f\r ()<>[\]{}/%]/.test(s[j])) j++;
    if (j === this.i) j++; // siempre se avanza: un PDF dañado no puede dejarlo dando vueltas
    const p = s.slice(this.i, j);
    this.i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)/.test(p)) {
      if (refs && /^\d+$/.test(p)) {
        const m = /^\s+\d+\s+R(?![A-Za-z])/.exec(s.slice(j, j + 24));
        if (m) return ((this.i = j + m[0].length), new Ref(Number(p)));
      }
      return parseFloat(p) || 0;
    }
    return p === 'true' ? true : p === 'false' ? false : p === 'null' ? null : `${p}op`;
  }
  texto() {
    const { s } = this;
    let n = 1;
    let out = '';
    let i = this.i + 1;
    for (; i < s.length; i++) {
      const c = s[i];
      if (c === '\\') {
        const d = s[++i];
        const oct = /^[0-7]{1,3}/.exec(s.slice(i, i + 3));
        if (oct) (out += String.fromCharCode(parseInt(oct[0], 8) & 255)), (i += oct[0].length - 1);
        else if (d === '\r') i += s[i + 1] === '\n' ? 1 : 0;
        else if (d !== '\n') out += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[d] || d || '';
        continue;
      }
      if (c === '(') n++;
      else if (c === ')' && !--n) break;
      out += c;
    }
    this.i = i + 1;
    return { txt: out };
  }
}
function descomprimir(datos, dic, de) {
  let filtros = de(dic.Filter || dic.F);
  if (!filtros) return datos;
  if (!Array.isArray(filtros)) filtros = [filtros];
  let parms = de(dic.DecodeParms || dic.DP);
  if (!Array.isArray(parms)) parms = [parms];
  filtros.forEach((f0, k) => {
    const f = (de(f0) || {}).v;
    if (/^(FlateDecode|Fl)$/.test(f)) {
      // Con el tope se evita que un PDF minúsculo llene la memoria al abrirse
      const op = { finishFlush: require('zlib').constants.Z_SYNC_FLUSH, maxOutputLength: 5e7 };
      try {
        datos = require('zlib').inflateSync(datos, op);
      } catch (e) {
        datos = require('zlib').inflateRawSync(datos.subarray(2), op);
      }
      const p = de(parms[k]);
      if (p && de(p.Predictor) >= 10) {
        const col = Math.max(1, Math.ceil(((de(p.Columns) || 1) * (de(p.Colors) || 1) * (de(p.BitsPerComponent) || 8)) / 8));
        const filas = Math.floor(datos.length / (col + 1));
        const out = Buffer.alloc(filas * col);
        for (let r = 0; r < filas; r++)
          for (let c = 0; c < col; c++) {
            const t = datos[r * (col + 1)];
            const a = c ? out[r * col + c - 1] : 0;
            const b = r ? out[(r - 1) * col + c] : 0;
            const d = r && c ? out[(r - 1) * col + c - 1] : 0;
            const q = a + b - d;
            const mejor = Math.abs(q - a) <= Math.abs(q - b) && Math.abs(q - a) <= Math.abs(q - d) ? a : Math.abs(q - b) <= Math.abs(q - d) ? b : d;
            out[r * col + c] = datos[r * (col + 1) + 1 + c] + [0, a, b, (a + b) >> 1, mejor][t || 0];
          }
        datos = out;
      }
    } else if (/^(ASCII85Decode|A85)$/.test(f)) {
      const t = datos.toString('latin1').replace(/\s|^<~|~>[\s\S]*$/g, '').replace(/z/g, '!!!!!');
      const out = [];
      for (let i = 0; i < t.length; i += 5) {
        const g = t.slice(i, i + 5);
        let n = 0;
        for (const c of g.padEnd(5, 'u')) n = n * 85 + c.charCodeAt(0) - 33;
        out.push(...[n / 16777216, n / 65536, n / 256, n].map((x) => Math.floor(x) & 255).slice(0, g.length - 1));
      }
      datos = Buffer.from(out);
    } else if (/^(ASCIIHexDecode|AHx)$/.test(f)) datos = Buffer.from(datos.toString('latin1').replace(/[^0-9A-Fa-f]/g, ''), 'hex');
    else throw new Error(`filtro ${f}`);
  });
  return datos;
}
const utf16 = (b) => {
  let o = '';
  for (let i = 0; i + 1 < b.length; i += 2) o += String.fromCharCode((b.charCodeAt(i) << 8) | b.charCodeAt(i + 1));
  return o;
};
const entero = (b) => [...b].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
/** { texto, foto } de cada página de un PDF: `foto`, si una imagen cubre al menos la mitad. Lanza un error si está cifrado o no se entiende. */
function paginasPdf(buf) {
  const s = buf.toString('latin1');
  if (!s.slice(0, 1024).includes('%PDF')) throw new Error('no es un PDF');
  const objs = new Map();
  const re = /(\d+)[ \t\r\n]+\d+[ \t\r\n]+obj\b/g;
  let m;
  const de = (v, n = 0) => (v instanceof Ref && n < 20 ? de(objs.has(v.n) ? objs.get(v.n).v : null, n + 1) : v);
  let trailer = {};
  while ((m = re.exec(s))) {
    const L = new LectorPdf(s, re.lastIndex);
    const v = L.valor();
    const o = { v: v === FIN ? null : v };
    L.blancos();
    if (s.startsWith('stream', L.i) && v && typeof v === 'object') {
      const ini = L.i + 6 + (s[L.i + 6] === '\r' ? 1 : 0) + (s[L.i + 6] === '\n' || s[L.i + 7] === '\n' ? 1 : 0);
      let fin = typeof v.Length === 'number' ? ini + v.Length : -1;
      if (fin < 0 || !/^\s*endstream/.test(s.slice(fin, fin + 14))) fin = s.indexOf('endstream', ini);
      if (fin < 0) fin = s.length;
      o.d = [ini, fin];
      L.i = fin;
      if (v.Type instanceof Nombre && v.Type.v === 'XRef') trailer = { ...v, ...trailer };
    }
    objs.set(Number(m[1]), o);
    re.lastIndex = Math.max(L.i, re.lastIndex);
  }
  for (const t of s.matchAll(/\btrailer\s*(?=<<)/g)) {
    const v = new LectorPdf(s, t.index + t[0].length).valor();
    if (v && typeof v === 'object') trailer = { ...trailer, ...v };
  }
  if (trailer.Encrypt) throw new Error('está protegido con contraseña');
  const flujo = (o) => descomprimir(buf.subarray(o.d[0], o.d[1]), o.v, de);
  for (const o of [...objs.values()]) {
    if (!o.d || !(o.v.Type instanceof Nombre) || o.v.Type.v !== 'ObjStm') continue;
    try {
      const t = flujo(o).toString('latin1');
      const L = new LectorPdf(t);
      const n = de(o.v.N);
      const pares = [];
      for (let i = 0; i < n; i++) pares.push([L.valor(false), L.valor(false)]);
      for (const [num, pos] of pares) if (!objs.has(num)) objs.set(num, { v: new LectorPdf(t, de(o.v.First) + pos).valor() });
    } catch (e) {
      /* un bloque dañado no impide leer el resto */
    }
  }
  const tipo = (v) => v && typeof v === 'object' && v.Type instanceof Nombre && v.Type.v;
  const paginas = [];
  const vistos = new Set();
  const caja = (p) => (Array.isArray(de(p.MediaBox)) ? de(p.MediaBox).map((x) => Number(de(x))) : null);
  const bajar = (ref, res, nivel, medida) => {
    if (nivel > 40 || paginas.length > 3000) return;
    if (ref instanceof Ref) {
      if (vistos.has(ref.n)) return;
      vistos.add(ref.n);
    }
    const p = de(ref);
    if (!p || typeof p !== 'object') return;
    const r = de(p.Resources) || res;
    const m = caja(p) || medida;
    if (p.Kids) for (const k of de(p.Kids) || []) bajar(k, r, nivel + 1, m);
    else paginas.push({ p, r, m });
  };
  const cat = de(trailer.Root) || [...objs.values()].map((o) => o.v).find((v) => tipo(v) === 'Catalog');
  if (cat) bajar(cat.Pages, null, 0);
  if (!paginas.length) for (const o of objs.values()) if (tipo(o.v) === 'Page') paginas.push({ p: o.v, r: de(o.v.Resources), m: caja(o.v) });

  const fuentes = new Map();
  const fuente = (ref) => {
    const clave = ref instanceof Ref ? ref.n : ref;
    if (fuentes.has(clave)) return fuentes.get(clave);
    const f = de(ref) || {};
    const doble = f.Subtype instanceof Nombre && f.Subtype.v === 'Type0';
    const mapa = new Map();
    const largos = new Set();
    const tu = f.ToUnicode instanceof Ref && objs.get(f.ToUnicode.n);
    if (tu && tu.d) {
      try {
        const t = flujo(tu).toString('latin1');
        const L = new LectorPdf(t);
        let pila = [];
        for (let v; (v = L.valor(false)) !== FIN; ) {
          if (typeof v !== 'string' || !v.endsWith('op') || v === ']op') {
            pila.push(v);
            continue;
          }
          if (v === 'endcodespacerangeop') for (const x of pila) x && x.txt !== undefined && largos.add(x.txt.length);
          if (v === 'endbfcharop') for (let i = 0; i + 1 < pila.length; i += 2) if (pila[i] && pila[i].txt !== undefined) mapa.set(entero(pila[i].txt), utf16((pila[i + 1] || {}).txt || ''));
          if (v === 'endbfrangeop')
            for (let i = 0; i + 2 < pila.length; i += 3) {
              const a = entero(pila[i].txt || '');
              const b = Math.min(entero(pila[i + 1].txt || ''), a + 65535);
              const d = pila[i + 2];
              for (let c = a; c <= b; c++) {
                if (Array.isArray(d)) d[c - a] && mapa.set(c, utf16(d[c - a].txt || ''));
                else if (d && d.txt) {
                  const u = utf16(d.txt);
                  mapa.set(c, u.slice(0, -1) + String.fromCharCode(u.charCodeAt(u.length - 1) + c - a));
                }
              }
            }
          pila = [];
        }
      } catch (e) {
        /* sin mapa: se prueba con la codificación */
      }
    }
    const ancho = new Map();
    let normal = doble ? 1000 : 500;
    if (doble) {
      const d = de((de(f.DescendantFonts) || [])[0]) || {};
      if (typeof de(d.DW) === 'number') normal = de(d.DW);
      const w = de(d.W) || [];
      for (let i = 0; i < w.length; ) {
        const sig = de(w[i + 1]);
        if (Array.isArray(sig)) sig.forEach((x, k) => ancho.set(w[i] + k, de(x))), (i += 2);
        else {
          for (let c = w[i]; c <= sig && c - w[i] < 65536; c++) ancho.set(c, de(w[i + 2]));
          i += 3;
        }
      }
    } else {
      const a = de(f.FirstChar) || 0;
      (de(f.Widths) || []).forEach((x, k) => ancho.set(a + k, de(x)));
    }
    const enc = de(f.Encoding);
    if (!doble) {
      const dif = enc && enc.Differences ? de(enc.Differences) : [];
      let c = 0;
      for (const x of dif) {
        if (typeof x === 'number') c = x;
        else if (x instanceof Nombre) {
          const g = glifo(x.v);
          if (g && !mapa.has(c)) mapa.set(c, g);
          c++;
        }
      }
    }
    const bytes = doble ? (largos.has(2) || !largos.size ? 2 : Math.max(...largos)) : 1;
    const escala = f.Subtype instanceof Nombre && f.Subtype.v === 'Type3' ? Math.abs((de(f.FontMatrix) || [0.001])[0]) || 0.001 : 0.001;
    const r = {
      leer(b) {
        let t = '';
        let w = 0;
        let n = 0;
        let esp = 0;
        for (let i = 0; i + bytes <= b.length; i += bytes) {
          const c = bytes === 1 ? b.charCodeAt(i) : entero(b.slice(i, i + bytes));
          let u = mapa.get(c);
          if (u === undefined) u = doble ? '' : c >= 128 && c < 160 ? CP1252[c - 128] : c < 32 ? { 11: 'ff', 12: 'fi', 13: 'fl', 14: 'ffi', 15: 'ffl', 21: '–', 27: 'ff', 28: 'fi', 29: 'fl', 30: 'ffi', 31: 'ffl' }[c] || '' : String.fromCharCode(c);
          t += u;
          w += (ancho.has(c) ? ancho.get(c) : normal) * escala;
          n++;
          if (c === 32 && bytes === 1) esp++;
        }
        return { t, w, n, esp };
      },
    };
    fuentes.set(clave, r);
    return r;
  };
  const x2 = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
  const dibujar = (txt, res, ctm, est, nivel) => {
    const L = new LectorPdf(txt);
    const fs2 = de(res && res.Font) || {};
    const xo = de(res && res.XObject) || {};
    let pila = [];
    const guardados = [];
    let g = { ctm, f: null, tam: 1, tc: 0, tw: 0, th: 1, tl: 0 };
    let tm = [1, 0, 0, 1, 0, 0];
    let lm = tm;
    const mostrar = (b) => {
      if (!g.f || !b) return;
      const { t, w, n, esp } = g.f.leer(b);
      const a = x2(tm, g.ctm);
      const cuerpo = Math.hypot(a[2], a[3]) * Math.abs(g.tam) || 1;
      const av = (w * g.tam + n * g.tc + esp * g.tw) * g.th;
      const [ux, uy] = [a[0] / (Math.hypot(a[0], a[1]) || 1), a[1] / (Math.hypot(a[0], a[1]) || 1)];
      if (est.y !== null && t) {
        const dx = (a[4] - est.x) * ux + (a[5] - est.y) * uy;
        const dy = Math.abs(-(a[4] - est.x) * uy + (a[5] - est.y) * ux);
        if (dy > cuerpo * 0.6 || dx < -cuerpo * 2) est.out.push('\n');
        else if (dx > cuerpo * 0.14 && !/\s$/.test(est.out[est.out.length - 1] || ' ') && !/^\s/.test(t)) est.out.push(' ');
      }
      if (t) est.out.push(t);
      tm = x2([1, 0, 0, 1, av, 0], tm);
      const z = x2(tm, g.ctm);
      if (t) (est.x = z[4]), (est.y = z[5]);
    };
    const linea = (x, y) => (tm = lm = x2([1, 0, 0, 1, x, y], lm));
    const imagen = () => (est.foto += Math.abs(g.ctm[0] * g.ctm[3] - g.ctm[1] * g.ctm[2])); // una imagen llena el cuadrado de lado 1
    for (let v; (v = L.valor(false)) !== FIN; ) {
      if (typeof v !== 'string') {
        if (pila.length < 200) pila.push(v);
        continue;
      }
      const p = pila;
      const num = (i) => (typeof p[i] === 'number' ? p[i] : 0);
      switch (v.slice(0, -2)) {
        case 'q': guardados.push(g); g = { ...g }; break;
        case 'Q': g = guardados.pop() || g; break;
        case 'cm': g.ctm = x2([0, 1, 2, 3, 4, 5].map(num), g.ctm); break;
        case 'BT': tm = lm = [1, 0, 0, 1, 0, 0]; break;
        case 'Tf': g.f = p[0] instanceof Nombre && fs2[p[0].v] ? fuente(fs2[p[0].v]) : null; g.tam = num(1); break;
        case 'Tc': g.tc = num(0); break;
        case 'Tw': g.tw = num(0); break;
        case 'Tz': g.th = num(0) / 100; break;
        case 'TL': g.tl = num(0); break;
        case 'Td': linea(num(0), num(1)); break;
        case 'TD': g.tl = -num(1); linea(num(0), num(1)); break;
        case 'Tm': tm = lm = [0, 1, 2, 3, 4, 5].map(num); break;
        case 'T*': linea(0, -g.tl); break;
        case 'Tj': p[0] && mostrar(p[0].txt); break;
        case "'": linea(0, -g.tl); p[0] && mostrar(p[0].txt); break;
        case '"': g.tw = num(0); g.tc = num(1); linea(0, -g.tl); p[2] && mostrar(p[2].txt); break;
        case 'TJ':
          for (const x of Array.isArray(p[0]) ? p[0] : []) {
            if (typeof x === 'number') tm = x2([1, 0, 0, 1, (-x / 1000) * g.tam * g.th, 0], tm);
            else if (x && x.txt) mostrar(x.txt);
          }
          break;
        case 'BI': {
          const j = L.s.slice(L.i).search(/\sEI(?=\s|$)/);
          L.i = j < 0 ? L.s.length : L.i + j + 3;
          imagen();
          break;
        }
        case 'Do': {
          const r = p[0] instanceof Nombre && xo[p[0].v];
          const o = r instanceof Ref && objs.get(r.n);
          if (o && o.d && o.v.Subtype instanceof Nombre && o.v.Subtype.v === 'Form' && nivel < 6) {
            try {
              dibujar(flujo(o).toString('latin1'), de(o.v.Resources) || res, x2((de(o.v.Matrix) || [1, 0, 0, 1, 0, 0]).map(Number), g.ctm), est, nivel + 1);
            } catch (e) {
              /* una figura dañada no impide leer la página */
            }
          } else if (o && o.d && (de(o.v.Subtype) || {}).v === 'Image') imagen();
          break;
        }
        default:
      }
      pila = [];
    }
  };
  let total = 0;
  return paginas.map(({ p, r, m: medida }) => {
    if (sobra(total)) return { texto: '', foto: false };
    const est = { out: [], x: 0, y: null, foto: 0 };
    let c = de(p.Contents);
    c = Array.isArray(c) ? c : [p.Contents];
    const partes = [];
    for (const x of c) {
      const o = x instanceof Ref && objs.get(x.n);
      if (o && Array.isArray(o.v)) for (const y of o.v) y instanceof Ref && objs.get(y.n)?.d && c.push(y);
      if (!o || !o.d) continue;
      try {
        partes.push(flujo(o).toString('latin1'));
      } catch (e) {
        /* se leen las demás partes */
      }
    }
    dibujar(partes.join('\n'), r, [1, 0, 0, 1, 0, 0], est, 0);
    const t = sinCortes(est.out
      .join('')
      .replace(/[\u0000-\u0008\u000b-\u001f\ufffd]/g, '')
      .replace(/([\p{L}])[ ]?([´`¨˜ˆ])[ ]?(?=[\p{L}])/gu, '$1$2'))
      .replace(/[ \t]+/g, ' ')
      .replace(/ ?\n ?/g, '\n')
      .replace(/\n{2,}/g, '\n')
      .trim()
      .normalize('NFC');
    total += t.length;
    const [x1, y1, x3, y3] = medida || [];
    return { texto: t, foto: est.foto >= (Math.abs((x3 - x1) * (y3 - y1)) || 612 * 792) / 2 };
  });
}

// ───────────── Word, PowerPoint, Excel, LibreOffice y EPUB son un ZIP con XML: también se leen sin programas aparte ni modelos ─────────────
/** Una función que da el texto de cada archivo de un ZIP. Descomprime solo lo que se pide, con un tope: uno minúsculo puede llenar la memoria. */
function abrirZip(buf) {
  let f = buf.length - 22;
  while (f > 0 && buf.length - f < 66000 && buf.readUInt32LE(f) !== 0x06054b50) f--;
  if (f < 0 || buf.readUInt32LE(f) !== 0x06054b50) throw new Error(buf.length > 4 && buf.readUInt32BE(0) === 0xd0cf11e0 ? 'tiene contraseña o es de un formato antiguo' : 'parece dañado');
  const dentro = new Map();
  let p = buf.readUInt32LE(f + 16);
  for (let n = buf.readUInt16LE(f + 10); n > 0 && p + 46 <= buf.length && buf.readUInt32LE(p) === 0x02014b50; n--) {
    const largo = buf.readUInt16LE(p + 28);
    dentro.set(buf.toString('utf8', p + 46, p + 46 + largo).toLowerCase(), [buf.readUInt16LE(p + 10), buf.readUInt32LE(p + 20), buf.readUInt32LE(p + 42)]);
    p += 46 + largo + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  let queda = 2e8;
  return (nombre) => {
    const [metodo, bytes, en] = dentro.get(String(nombre || '').toLowerCase()) || [];
    if (en === undefined) return '';
    const i = en + 30 + buf.readUInt16LE(en + 26) + buf.readUInt16LE(en + 28);
    const datos = metodo ? require('zlib').inflateRawSync(buf.subarray(i, i + bytes), { maxOutputLength: Math.max(1, Math.min(6e7, queda)) }) : buf.subarray(i, i + bytes);
    queda -= datos.length;
    return datos.toString('utf8');
  };
}
const SIGNOS_XML = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', iquest: '¿', iexcl: '¡', deg: '°', middot: '·', bull: '•', ordm: 'º', ordf: 'ª' };
const TILDES_XML = { acute: 'acute', grave: 'grave', circ: 'circumflex', tilde: 'tilde', uml: 'dieresis', cedil: 'cedilla', ring: 'ring' };
function sinEntidades(t) {
  if (!t.includes('&')) return t;
  return t.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z]+));/g, (todo, dec, hex, n) => {
    if (n) {
      const m = n.match(/^([A-Za-z])(acute|grave|circ|tilde|uml|cedil|ring)$/);
      return SIGNOS_XML[n] ?? (m ? (m[1] + TILDES[TILDES_XML[m[2]]]).normalize('NFC') : todo);
    }
    const c = dec ? Number(dec) : parseInt(hex, 16);
    return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : '';
  });
}
/** Recorre un XML una sola vez y avisa: `abre(nombre, etiqueta)`, `cierra(nombre)` y `texto(t)`. Los nombres llegan sin prefijo: w:p y a:p son "p". */
function recorrerXml(xml, { abre = () => {}, cierra = () => {}, texto = () => {} }) {
  for (let i = 0; i < xml.length; ) {
    const a = xml.indexOf('<', i);
    if (a < 0) return;
    if (a > i) texto(sinEntidades(xml.slice(i, a)));
    const fin = xml.startsWith('<!--', a) ? '-->' : xml.startsWith('<![CDATA[', a) ? ']]>' : '>';
    const b = xml.indexOf(fin, a);
    if (b < 0) return;
    if (fin === ']]>') texto(xml.slice(a + 9, b));
    else if (fin === '>') {
      const t = xml.slice(a + 1, b);
      const m = t.match(/^\/?(?:[\w.-]+:)?([\w.-]+)/);
      if (m && t[0] === '/') cierra(m[1]);
      else if (m) {
        abre(m[1], t);
        if (t.endsWith('/')) cierra(m[1]);
      }
    }
    i = b + fin.length;
  }
}
const ATRIBUTOS = new Map();
function atributo(etiqueta, n) {
  if (!ATRIBUTOS.has(n)) ATRIBUTOS.set(n, new RegExp(`[\\s:]${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  const m = etiqueta.match(ATRIBUTOS.get(n));
  return m ? sinEntidades(m[1] ?? m[2]) : '';
}
/** Lo que una parte de un documento de Office usa: id → { tipo, ruta }. */
function relaciones(leer, parte) {
  const { dirname, basename, join } = path.posix;
  const out = new Map();
  recorrerXml(leer(join(dirname(parte), '_rels', `${basename(parte)}.rels`)), {
    abre: (n, t) => {
      const a = n === 'Relationship' && atributo(t, 'TargetMode') !== 'External' ? atributo(t, 'Target') : '';
      if (a) out.set(atributo(t, 'Id'), { tipo: atributo(t, 'Type').split('/').pop(), ruta: a[0] === '/' ? a.slice(1) : join(dirname(parte), a) });
    },
  });
  return out;
}
const de1 = (rel, tipo) => ([...rel.values()].find((r) => r.tipo === tipo) || {}).ruta;
const varias = (leer, rel, tipo) => [...rel.values()].filter((r) => r.tipo === tipo).flatMap((r) => parrafosXml(leer(r.ruta)));

const PARRAFO = new Set('p h h1 h2 h3 h4 h5 h6 li dt dd div section article blockquote pre figcaption'.split(' '));
const FILA = new Set(['tr', 'table-row']);
const CELDA = new Set(['tc', 'td', 'th', 'table-cell']);
// Lo que no se ve al abrir el documento: lo borrado, las copias para programas viejos, estilos y programas
const NO_SE_VE = new Set('Fallback moveFrom del tabs tabLst tracked-changes annotation note-citation head script style'.split(' '));
const DE_ADORNO = /^(sldNum|dt|ftr|hdr|sldImg|page-number|footer|header|date-time|page)$/; // número de página, fecha y pie de una diapositiva
/**
 * Los párrafos de un documento, en orden: [{ nivel, texto }], con nivel 1 a 9 para los títulos; una fila de tabla es un párrafo.
 * En Office el texto va solo dentro de <t>; con `suelto` (LibreOffice y libros) vale en cualquier parte.
 */
function parrafosXml(xml, { suelto = false, estilos = null } = {}) {
  const out = [];
  const filas = []; // las tablas pueden ir una dentro de otra
  let buf = '';
  let nivel = 0;
  let punto = false;
  let titulo = false;
  let adorno = false;
  let fuera = 0;
  let enT = 0;
  const poner = (t, n) => {
    const f = filas[filas.length - 1];
    if (f && f.length) f[f.length - 1] += (f[f.length - 1] && ' ') + t.replace(/\n/g, ' ');
    else if (!f) out.push({ nivel: n, texto: t });
  };
  const soltar = () => {
    const t = buf.replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
    buf = '';
    if (t) poner(punto && !nivel && !titulo ? `- ${t}` : t, titulo ? 1 : nivel);
  };
  recorrerXml(xml, {
    abre(n, t) {
      if (NO_SE_VE.has(n)) fuera++;
      if (fuera) return;
      if (PARRAFO.has(n)) {
        soltar();
        nivel = n === 'h' ? Number(atributo(t, 'outline-level')) || 1 : /^h\d$/.test(n) ? Number(n[1]) : n === 'p' && !suelto ? 0 : nivel;
        if (n === 'p' && !suelto) punto = false;
        if (n === 'li') punto = true;
      } else if (n === 't') enT++;
      else if (n === 'tab' || n === 's') buf += ' ';
      else if (n === 'br' || n === 'cr' || n === 'line-break') buf += '\n';
      else if (n === 'noBreakHyphen') buf += '-';
      else if (n === 'pStyle' && estilos) nivel = estilos(atributo(t, 'val'));
      else if (n === 'outlineLvl') nivel = Number(atributo(t, 'val')) < 9 ? Number(atributo(t, 'val')) + 1 : nivel;
      else if (n === 'numPr' || n === 'list-item') punto = true;
      else if (FILA.has(n)) soltar(), filas.push([]);
      else if (CELDA.has(n)) soltar(), filas.length && filas[filas.length - 1].push('');
      else if (n === 'page') soltar(), out.push({ pagina: true, nivel: 0, texto: '' });
      else if (n === 'ph' || n === 'frame') {
        const clase = atributo(t, n === 'ph' ? 'type' : 'class');
        if (n === 'frame') soltar();
        titulo = /^(title|ctrTitle)$/.test(clase);
        adorno = DE_ADORNO.test(clase);
      }
    },
    cierra(n) {
      if (NO_SE_VE.has(n)) fuera = Math.max(0, fuera - 1);
      else if (fuera) return;
      else if (n === 't') enT = Math.max(0, enT - 1);
      else if (PARRAFO.has(n)) {
        soltar();
        if (n !== 'div' && n !== 'section' && n !== 'article') nivel = 0;
        if (n === 'li' || (n === 'p' && !suelto)) punto = false;
      } else if (n === 'list-item') punto = false;
      else if (n === 'sp' || n === 'frame') soltar(), (titulo = adorno = false);
      else if (CELDA.has(n)) soltar();
      else if (FILA.has(n) && filas.length) {
        soltar();
        const f = filas.pop().filter(Boolean).join(' | ');
        if (f) poner(filas.length ? f : `- ${f}`, 0);
      }
    },
    texto(t) {
      if (!fuera && !adorno && (suelto || enT)) buf += t.replace(/\s+/g, ' ');
    },
  });
  soltar();
  return out;
}
/** Word: sus títulos se reconocen por el estilo, que por dentro se llama "heading 1" en cualquier idioma. */
function parrafosWord(leer, doc) {
  const rel = relaciones(leer, doc);
  const estilos = new Map();
  let e = null;
  recorrerXml(leer(de1(rel, 'styles')), {
    abre(n, t) {
      if (n === 'style') estilos.set(atributo(t, 'styleId'), (e = { nivel: 0, base: '' }));
      else if (!e) return;
      else if (n === 'name') e.nivel = /^title$/i.test(atributo(t, 'val')) ? 1 : Number((atributo(t, 'val').match(/^heading (\d)$/i) || [])[1]) || e.nivel;
      else if (n === 'basedOn') e.base = atributo(t, 'val');
      else if (n === 'outlineLvl' && !e.nivel && Number(atributo(t, 'val')) < 9) e.nivel = Number(atributo(t, 'val')) + 1;
    },
  });
  const nivel = (id, saltos = 0) => {
    const x = estilos.get(id);
    return x && saltos < 9 ? x.nivel || nivel(x.base, saltos + 1) : 0;
  };
  const ps = parrafosXml(leer(doc), { estilos: nivel });
  for (const [tipo, titulo] of [['diagramData', 'Esquemas'], ['footnotes', 'Notas al pie'], ['endnotes', 'Notas al final'], ['comments', 'Comentarios']]) {
    const xs = varias(leer, rel, tipo);
    if (xs.length) ps.push({ nivel: 1, texto: titulo }, ...xs.map((x) => ({ nivel: 0, texto: x.texto })));
  }
  return ps;
}
/** Una diapositiva es una sección: "Diapositiva 3 · su título", con lo que escribió el orador al final. */
function seccionDiapositiva(i, ps, notas = []) {
  const titulo = ps.filter((x) => x.nivel).map((x) => x.texto.replace(/\n/g, ' ')).join(' ');
  const cuerpo = ps.filter((x) => !x.nivel && x.texto).map((x) => x.texto);
  if (notas.length) cuerpo.push(`Notas del orador: ${notas.map((x) => x.texto).join('\n')}`);
  return [{ nivel: 1, texto: `Diapositiva ${i + 1}${titulo ? ` · ${titulo.slice(0, 120)}` : ''}` }, { nivel: 0, texto: cuerpo.join('\n') || titulo }];
}
function parrafosDiapositivas(leer, doc) {
  const rel = relaciones(leer, doc);
  const orden = [];
  recorrerXml(leer(doc), { abre: (n, t) => n === 'sldId' && orden.push((rel.get(atributo(t, 'r:id')) || {}).ruta) });
  return orden.filter(Boolean).flatMap((ruta, i) => {
    const suyas = relaciones(leer, ruta);
    return seccionDiapositiva(i, [...parrafosXml(leer(ruta)), ...varias(leer, suyas, 'diagramData')], varias(leer, suyas, 'notesSlide'));
  });
}
/** Un libro EPUB, en su orden de lectura. */
function parrafosLibro(leer) {
  let opf = '';
  recorrerXml(leer('META-INF/container.xml'), { abre: (n, t) => n === 'rootfile' && (opf = opf || atributo(t, 'full-path')) });
  const archivos = new Map();
  const orden = [];
  recorrerXml(leer(opf), {
    abre(n, t) {
      if (n === 'item') archivos.set(atributo(t, 'id'), atributo(t, 'href'));
      else if (n === 'itemref') orden.push(archivos.get(atributo(t, 'idref')));
    },
  });
  let largo = 0;
  return orden.filter(Boolean).flatMap((h) => {
    if (sobra(largo)) return [];
    let ruta = h;
    try {
      ruta = decodeURIComponent(h);
    } catch (e) {
      /* un % suelto en el nombre */
    }
    const x = leer(path.posix.join(path.posix.dirname(opf), ruta));
    largo += x.length;
    return parrafosXml(x, { suelto: true });
  });
}

// ───────────── Hojas de cálculo: cada fila lleva el nombre de sus columnas, para que se entienda sola ─────────────
const MAX_CELDA = 32767; // lo que admite Excel. Un texto enorme repetido en miles de celdas llenaría la memoria
const MAX_FILAS = 200000;
const redondo = (x) => String(Number(x.toPrecision(12))); // 0.1 + 0.2 se guarda como 0.30000000000000004
const limpia = (t) => t.slice(0, MAX_CELDA).replace(/\s+/g, ' ').trim();
/** Una fecha se guarda como un número (45321) y solo el formato de la celda dice que es una fecha. */
function tipoDeFormato(id, propios) {
  const f = propios.has(id) ? propios.get(id).replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '') : '';
  if (/[dy]/i.test(f) || (id >= 14 && id <= 17) || id === 22) return 'fecha';
  if (/[hs]/i.test(f) || (id >= 18 && id <= 21) || (id >= 45 && id <= 47)) return 'hora';
  return /%/.test(f) || id === 9 || id === 10 ? 'porciento' : '';
}
function hojasExcel(leer, doc) {
  const rel = relaciones(leer, doc);
  const textos = [];
  let s = null;
  let lee = 0;
  let guia = 0; // la pronunciación que acompaña al japonés no es texto de la celda
  recorrerXml(leer(de1(rel, 'sharedStrings')), {
    abre: (n) => (n === 'si' ? (s = '') : n === 't' ? lee++ : n === 'rPh' && guia++),
    cierra: (n) => (n === 'si' ? textos.push(limpia(s || '')) : n === 't' ? lee-- : n === 'rPh' && guia--),
    texto: (t) => lee && !guia && (s += t),
  });
  const propios = new Map();
  const formatos = [];
  let enCeldas = false;
  recorrerXml(leer(de1(rel, 'styles')), {
    abre(n, t) {
      if (n === 'numFmt') propios.set(Number(atributo(t, 'numFmtId')), atributo(t, 'formatCode'));
      else if (n === 'cellXfs') enCeldas = true;
      else if (n === 'xf' && enCeldas) formatos.push(tipoDeFormato(Number(atributo(t, 'numFmtId')), propios));
    },
    cierra: (n) => n === 'cellXfs' && (enCeldas = false),
  });
  const hojas = [];
  let desde = 25569; // días entre el inicio de Excel y 1970
  recorrerXml(leer(doc), {
    abre(n, t) {
      if (n === 'workbookPr' && /^(1|true)$/.test(atributo(t, 'date1904'))) desde -= 1462;
      if (n === 'sheet') hojas.push({ nombre: atributo(t, 'name'), ruta: (rel.get(atributo(t, 'r:id')) || {}).ruta });
    },
  });
  const valor = (v, tipo, formato) => {
    if (tipo === 's') return textos[Number(v)] || '';
    if (tipo === 'b') return v === '1' ? 'sí' : 'no';
    if (v === '' || (tipo && tipo !== 'n') || isNaN(v)) return limpia(v);
    if (formato === 'fecha' || formato === 'hora') {
      const d = new Date(Math.round((Number(v) - desde) * 86400) * 1000);
      if (isNaN(d)) return v;
      const [dia, hora] = d.toISOString().split('T');
      return formato === 'hora' ? hora.slice(0, 5) : Number(v) % 1 ? `${dia} ${hora.slice(0, 5)}` : dia;
    }
    return formato === 'porciento' ? `${redondo(Number(v) * 100)} %` : redondo(Number(v));
  };
  let total = 0;
  return hojas.map(({ nombre, ruta }) => {
    const filas = [];
    let c = { col: -1 };
    let enV = false;
    recorrerXml(sobra(total) ? '' : leer(ruta), {
      abre(n, t) {
        if (sobra(total) || sobra(filas.length > MAX_FILAS ? Infinity : 0)) return;
        if (n === 'row') filas.push([]), (c = { col: -1 });
        else if (n === 'c') {
          const letras = (atributo(t, 'r').match(/^[A-Z]{1,3}/) || [''])[0];
          c = { col: letras ? [...letras].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : c.col + 1, tipo: atributo(t, 't'), estilo: atributo(t, 's'), v: '' };
        } else if (n === 'v' || n === 't') enV = true;
      },
      cierra(n) {
        if (n === 'v' || n === 't') enV = false;
        else if (n === 'c' && c.v && filas.length) {
          const x = valor(c.v, c.tipo, formatos[Number(c.estilo)]);
          if (x) filas[filas.length - 1][c.col] = { t: x, estilo: c.estilo };
          total += x.length;
          c = { col: c.col };
        }
      },
      texto: (t) => enV && c.v !== undefined && (c.v += t),
    });
    return { nombre, filas };
  });
}
function hojasLibre(xml) {
  const hojas = [];
  let fila = null;
  let c = null;
  let veces = 1;
  let total = 0;
  recorrerXml(xml, {
    abre(n, t) {
      if (n === 'table') hojas.push({ nombre: atributo(t, 'table:name'), filas: [] });
      else if (n === 'table-row' && hojas.length) hojas[hojas.length - 1].filas.push((fila = [])), (fila.col = 0);
      else if (n === 'table-cell' || n === 'covered-table-cell') (veces = Number(atributo(t, 'number-columns-repeated')) || 1), (c = { t: '', estilo: atributo(t, 'style-name') });
      else if (c && n === 'p' && c.t) c.t += ' ';
    },
    cierra(n) {
      if ((n !== 'table-cell' && n !== 'covered-table-cell') || !c || !fila) return;
      const t = limpia(c.t);
      if (t && !sobra(total)) for (let k = 0; k < Math.min(veces, 50); k++, total += t.length) fila[fila.col + k] = { t, estilo: c.estilo };
      fila.col += veces;
      c = null;
    },
    texto: (t) => c && (c.t += t),
  });
  return hojas;
}
/** Un .csv, con comas, punto y coma o tabulaciones: lo que más use su primera línea. */
function filasCsv(txt) {
  const linea1 = txt.slice(0, 5000).split('\n')[0];
  const sep = [',', ';', '\t'].sort((a, b) => linea1.split(b).length - linea1.split(a).length)[0];
  const filas = [[]];
  let v = '';
  let comillas = false;
  const celda = () => {
    const t = limpia(v);
    const f = filas[filas.length - 1];
    f.col = (f.col ?? -1) + 1;
    if (t) f[f.col] = { t, estilo: '' };
    v = '';
  };
  for (let i = 0; i < txt.length; i++) {
    const x = txt[i];
    if (comillas) {
      if (x !== '"') v += x;
      else if (txt[i + 1] === '"') (v += '"'), i++;
      else comillas = false;
    } else if (x === '"' && !v) comillas = true;
    else if (x === sep) celda();
    else if (x === '\n') celda(), filas.push([]);
    else v += x;
  }
  celda();
  return filas;
}
const NO_TEXTO = /^[-+]?[\d.,\s]+(%| ?%| ?€|\$)?$|^\d{4}-\d\d-\d\d|^\d\d:\d\d$/;
/** ¿Es una fila de nombres de columnas? Solo textos distintos, y lo de abajo se ve distinto: tiene números, o la primera fila otro estilo. */
function esCabecera(filas, i, segura) {
  const f = filas[i];
  const cols = Object.keys(f).filter((k) => k !== 'col');
  if (cols.length < 2 || new Set(cols.map((k) => f[k].t)).size < cols.length || cols.some((k) => NO_TEXTO.test(f[k].t) && !/^(19|20)\d\d$/.test(f[k].t)) || cols.every((k) => NO_TEXTO.test(f[k].t))) return false;
  const abajo = filas.slice(i + 1, i + 12).filter((x) => Object.keys(x).length > 1);
  if (!abajo.length) return false;
  return segura || cols.some((k) => abajo.filter((x) => x[k] && NO_TEXTO.test(x[k].t)).length * 2 > abajo.length) || cols.filter((k) => abajo[0][k] && abajo[0][k].estilo !== f[k].estilo).length * 2 > cols.length;
}
/** Las hojas como párrafos: "- Alumno: Ana · Nota: 6.1". Cada parte de una hoja larga dice qué filas trae. */
function seccionesHojas(hojas, segura = false) {
  const out = [];
  let total = 0;
  for (const { nombre, filas } of hojas) {
    const llenas = filas.map((f, i) => [f, i + 1]).filter(([f]) => Object.keys(f).some((k) => k !== 'col'));
    const solas = llenas.map(([f]) => f);
    let cab = null;
    let parte = { desde: 0, hasta: 0, L: [], largo: 0 };
    const partes = [parte];
    llenas.forEach(([f, num], i) => {
      if (!cab && i < 10 && esCabecera(solas, i, segura && !i)) {
        cab = f;
        return;
      }
      const celdas = Object.keys(f).filter((k) => k !== 'col').map((k) => (cab && cab[k] ? `${cab[k].t}: ${f[k].t}` : f[k].t));
      const trozos = ['-'];
      // Una fila con muchas columnas se parte, y cada trozo repite la primera: sin ella no se sabría de quién es
      for (const x of celdas.flatMap((y) => (y.length > PARTE ? y.match(TROZOS) : [y]))) {
        if (trozos[trozos.length - 1].length + x.length > PARTE && trozos[trozos.length - 1] !== '-') trozos.push(`- ${celdas[0].slice(0, 200)}`);
        trozos[trozos.length - 1] += `${trozos[trozos.length - 1] === '-' ? '' : cab ? ' ·' : ' |'} ${x}`;
      }
      for (const t of trozos) {
        if (sobra(total)) return;
        if (parte.largo + t.length > PARTE && parte.L.length) partes.push((parte = { desde: 0, hasta: 0, L: [], largo: 0 }));
        parte.desde = parte.desde || num;
        parte.hasta = num;
        parte.L.push(t);
        parte.largo += t.length + 1;
        total += t.length;
      }
    });
    if (cab) partes[0].L.unshift(`Columnas: ${Object.keys(cab).filter((k) => k !== 'col').map((k) => cab[k].t).join(' | ')}`);
    for (const p of partes) if (p.L.length) out.push({ titulo: partes.length > 1 ? `${nombre} (filas ${p.desde} a ${p.hasta})` : nombre, texto: p.L.join('\n') });
  }
  return out;
}

// ───────────── Un documento entra al índice como una nota: sus títulos, páginas, diapositivas u hojas son las secciones ─────────────
const PARTE = 3000; // caracteres por sección cuando el documento no trae títulos o el apartado es largo: leer una cuesta poco
/** Párrafos → secciones: "Capítulo > Apartado", y "(parte 2)", "(parte 3)"… si no cabe en una. */
function seccionesDeParrafos(ps, nombre) {
  const out = [];
  const pila = [];
  let titulo = nombre;
  let n = 1;
  let L = [];
  let largo = 0;
  const cerrar = () => {
    if (L.length) out.push({ titulo: n > 1 ? `${titulo} (parte ${n})` : titulo, parte: n > 1 ? n : undefined, texto: L.join('\n') });
    if (L.length) n++;
    L = [];
    largo = 0;
  };
  for (const [i, { nivel, texto }] of ps.entries()) {
    // Un título sin nada debajo es una línea más: hay documentos hechos solo de títulos
    if (nivel && i + 1 < ps.length && !(ps[i + 1].nivel && ps[i + 1].nivel <= nivel)) {
      cerrar();
      while (pila.length && pila[pila.length - 1].nivel >= nivel) pila.pop();
      const entero = texto.replace(/\s+/g, ' ');
      pila.push({ nivel, texto: tituloCorto(entero) });
      titulo = pila.map((x) => x.texto).join(' > ');
      n = 1;
      if (entero.length <= MAX_TITULO) continue;
    }
    for (const t of texto.length > PARTE ? texto.match(TROZOS) : [texto]) {
      if (largo + t.length > PARTE) cerrar();
      if (t.trim()) L.push(t.trim());
      largo += t.length + 1;
    }
  }
  cerrar();
  return out;
}
const textoPdf = (buf) => paginasPdf(buf).map((x) => x.texto);
/** Une la palabra que se cortó al final de la línea. En "English-" y "to-German" el guion es suyo: sigue otro, y "englishto" no es una palabra. */
const sinCortes = (texto) =>
  texto.replace(/(?<=\p{Ll})[-¬]\n(\p{Ll}+)(?=(-?))/gu, (_, b, otro, i, todo) => {
    const sig = otro && significado();
    return otro && !(sig && sig.id(sinAcentos(todo.slice(Math.max(0, i - 40), i).match(/\p{L}+$/u)[0] + b)) >= 0) ? `-${b}` : b;
  });
const VINETA = /^(?:[-•·*–—▪◦○●■□➢✓]\s?|\(?(?:\d{1,3}|\p{L})[.)]\s)/u;
/** En una hoja las frases se cortan donde se acaba el papel. Se juntan las líneas de un mismo párrafo, para leer y encontrar la frase entera. */
function enParrafos(texto) {
  const lineas = texto.split('\n');
  const largos = lineas.map((l) => l.length).sort((a, b) => a - b);
  const ancho = largos[Math.floor(largos.length * 0.9)];
  const prosa = (l) => (l.match(/(?<!\p{L})\p{Ll}{2,}(?!\p{L})/gu) || []).length >= 4;
  const sigue = (a, b) => a.length >= ancho * 0.6 && !/[.:;!?…{}][\])"'»”’]*$/.test(a) && !VINETA.test(b) && (/^[\p{Ll}(¿¡«“"]/u.test(b) ? prosa(a) || prosa(b) : a.length >= ancho * 0.8 && prosa(a) && prosa(b));
  let out = lineas[0];
  for (let i = 1; i < lineas.length; i++) out += `${sigue(lineas[i - 1], lineas[i]) ? ' ' : '\n'}${lineas[i]}`;
  return out;
}
/**
 * Los números de las páginas que hay que leer con los ojos: en un PDF sin texto, todas. En uno con texto, las que son una foto y a lo más
 * traen el sello del programa que las escaneó, si son tres seguidas o un tercio del total: la foto suelta de una presentación no es un escaneo.
 */
function paginasEscaneadas(paginas) {
  if (!paginas.some((p) => p.texto)) return paginas.map((_, i) => i + 1);
  const igual = (l) => l.replace(/\d+/g, '#');
  const veces = new Map();
  for (const p of paginas) for (const l of new Set(p.texto.split('\n').map(igual))) veces.set(l, (veces.get(l) || 0) + 1);
  const sello = (l) => veces.get(igual(l)) > Math.max(1, paginas.length / 2) || /\bscan|escanead|firmad[oa] (?:digital|electr)|digitally signed/i.test(l) || !/\p{L}{3}/u.test(l);
  const xs = paginas.flatMap((p, i) => (p.foto && p.texto.split('\n').every(sello) ? [i + 1] : []));
  return xs.length * 3 >= paginas.length || xs.some((x, i) => xs[i + 2] === x + 2) ? xs : [];
}
/** [{ titulo, texto }] de cualquier documento. Lanza un error, en palabras que se le pueden mostrar a la persona, si no se puede leer. */
function textoDocumento(ext, buf, nombre = 'Documento') {
  if (ext === 'pdf') {
    const paginas = paginasPdf(buf);
    const fotos = new Set(paginasEscaneadas(paginas));
    return paginas.map(({ texto }, i) => ({ titulo: `Página ${i + 1}`, texto: enParrafos(texto), ...(fotos.has(i + 1) && { foto: true }) }));
  }
  if (ext === 'txt' || ext === 'csv') {
    let t = buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le') : buf.toString('utf8');
    if (t.includes('\ufffd')) t = buf.toString('latin1'); // un archivo antiguo de Windows
    if (sobra(t.length)) t = t.slice(0, MAX_TEXTO);
    t = t.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    if (ext === 'csv') return seccionesHojas([{ nombre, filas: filasCsv(t) }], true);
    return seccionesDeParrafos(t.split('\n').filter((x) => x.trim()).map((texto) => ({ nivel: 0, texto })), nombre);
  }
  const leer = abrirZip(buf);
  if (ext === 'epub') return seccionesDeParrafos(parrafosLibro(leer), nombre);
  if (ext === 'ods') return seccionesHojas(hojasLibre(leer('content.xml')));
  if (ext[0] === 'o') {
    const ps = parrafosXml(leer('content.xml'), { suelto: true });
    if (ext === 'odt') return seccionesDeParrafos(ps, nombre);
    const paginas = [];
    for (const x of ps) x.pagina ? paginas.push([]) : paginas.length && paginas[paginas.length - 1].push(x);
    return seccionesDeParrafos(paginas.flatMap((x, i) => seccionDiapositiva(i, x)), nombre);
  }
  const doc = de1(relaciones(leer, ''), 'officeDocument');
  if (!doc) throw new Error('parece dañado');
  if (ext[0] === 'x') return seccionesHojas(hojasExcel(leer, doc));
  return seccionesDeParrafos(ext[0] === 'd' ? parrafosWord(leer, doc) : parrafosDiapositivas(leer, doc), nombre);
}
function analizarDocumento(rel, st) {
  const punto = path.extname(rel);
  const nota = { rel, bytes: st.size, mtime: st.mtimeMs, doc: true, largo: 0, fm: { tipo: '', clase: punto.slice(1).toUpperCase(), resumen: '', fuentes: [] }, privada: false, enlaces: [], secciones: [] };
  if (st.size > MAX_DOCUMENTO) return { ...nota, omitida: 'muy grande' };
  const nombre = path.basename(rel, punto);
  let partes;
  seCorto = false;
  try {
    partes = textoDocumento(punto.slice(1).toLowerCase(), fs.readFileSync(path.join(RAIZ, rel)), nombre);
  } catch (e) {
    return { ...nota, omitida: e.code === 'ERR_BUFFER_TOO_LARGE' ? 'muy grande' : e.code || e instanceof RangeError ? 'parece dañado' : e.message };
  }
  const donde = `${nombre} ${path.basename(path.dirname(rel)).replace(/^\d+ /, '')}`;
  const veces = new Map();
  partes.forEach(({ titulo, parte, texto }, i) => {
    if (!texto.trim() || sobra(nota.largo)) return;
    nota.largo += Buffer.byteLength(texto);
    const propio = parte ? titulo.replace(/ \(parte \d+\)$/, '') : titulo;
    // Dos apartados con el mismo título: el segundo es "Notas (2)". Un documento no tiene líneas con que distinguirlos
    if (!parte) veces.set(propio, (veces.get(propio) || 0) + 1);
    if (veces.get(propio) > 1) titulo = `${propio} (${veces.get(propio)})${titulo.slice(propio.length)}`;
    const suyo = propio === nombre ? '' : propio.replace(/^(Página|Diapositiva) \d+( · )?/, '');
    const kt = tokens(`${donde} ${suyo} ${suyo}`).join(' ');
    enPartes(texto.split('\n').map((l) => [i, l, ''])).forEach(([, x], k) => nota.secciones.push({ titulo: k ? `${titulo} (parte ${k + 1})` : titulo, ...((k || parte) && { parte: k + (parte || 1) }), linea: i + 1, texto: x, k: tokens(x).join(' '), kt }));
  });
  if (!nota.secciones.length) nota.omitida = nota.fm.clase !== 'PDF' ? 'no tiene texto' : partes.length ? 'no tiene texto: parece escaneado' : 'parece dañado';
  const fotos = partes.flatMap((x, i) => (x.foto ? [i + 1] : []));
  if (fotos.length) nota.fotos = fotos;
  if (seCorto) nota.cortada = true;
  return nota;
}
/** Con qué se reconoce un archivo aunque lo muevan de carpeta. */
const deMedio = (rel, bytes) => `${sinAcentos(path.basename(rel))} ${bytes}`;
/** De un PDF escaneado que ya se leyó, la nota con su texto. Si tiene texto propio, solo para una página que no lo tenga. */
function conSuTexto(idx, n, titulo) {
  const t = n && n.fotos && idx.leidos.get(deMedio(n.rel, n.bytes));
  return t && (!n.secciones.length || (titulo && !seccionesLlamadas(n, titulo).length && seccionesLlamadas(t, titulo).length)) ? t : n;
}
/** Las páginas escaneadas de un PDF que nadie ha leído. El texto de las otras está en una nota; si el archivo cambió, ya no vale. */
function porTranscribir(n, idx) {
  const t = idx.leidos.get(deMedio(n.rel, n.bytes));
  const hechas = new Set(((t && t.secciones) || []).map((s) => Number((s.titulo.match(/Página (\d+)/) || [])[1])));
  return (n.fotos || []).filter((p) => !hechas.has(p));
}
/** [1, 2, 3, 7] → "1 a 3, 7" */
const rangos = (xs) => xs.filter((x, i) => xs[i - 1] !== x - 1).map((x) => { let y = x; while (xs.includes(y + 1)) y++; return y > x ? `${x} a ${y}` : `${x}`; }).join(', ');
/** Por qué no se leyó un archivo, o no entero. Vacío si se leyó bien o si no hay nada escrito en él. */
function sinLeer(n, idx) {
  if (n.privada) return '';
  if (n.cortada) return 'muy largo: solo leí el comienzo';
  if (n.fotos) {
    const xs = porTranscribir(n, idx);
    return !xs.length ? '' : n.omitida && xs.length === n.fotos.length ? n.omitida : `páginas escaneadas: ${rangos(xs)}`;
  }
  return n.omitida === 'no tiene texto' ? '' : n.omitida || '';
}
/** Qué hacer con un PDF escaneado: el equipo lo lee, no la IA. */
const comoLeerlo = (x) => `una vez, sin gastar tokens: \`transcribir "${path.basename(x)}"\``;
/** Los archivos que `buscar` no conoce enteros. Se dice: si no, "no está en tus notas" sería falso. */
function avisoSinLeer(idx, cuantos) {
  const xs = idx.notas.filter((n) => sinLeer(n, idx));
  const van = xs.slice(0, cuantos);
  const foto = van.find((n) => n.fotos && !n.cortada);
  return xs.length ? `${xs.length} archivo(s) no se pudieron leer enteros: ${van.map((n) => `${corto(path.basename(n.rel), 80)} (${sinLeer(n, idx)})`).join(', ')}${xs.length > cuantos ? ` y ${xs.length - cuantos} más` : ''}.${foto ? ` Los escaneados se leen ${comoLeerlo(foto.rel)}.` : ''}` : '';
}

// ───────────── Leer mucho sin hacer esperar ─────────────
// Claude Code corta un aviso a los 10 s. Hasta este plazo un aviso lee archivos nuevos (y al menos 100, para avanzar siempre); el resto queda para el próximo
const PLAZO_AVISO = process.env.RAIZ_BOVEDA_PLAZO ? Number(process.env.RAIZ_BOVEDA_PLAZO) : 5000;
let plazo = Infinity;
const sinTiempo = (nuevos) => nuevos >= 100 && Date.now() > plazo;
/** Guarda cada tanto lo que se lleva leído: si cortan el proceso a medio camino, la próxima vez sigue desde ahí. */
function porTramos(guardar) {
  let desde = Date.now();
  let cada = PLAZO_AVISO * 0.6;
  return () => {
    const ahora = Date.now();
    if (ahora - desde < cada) return;
    guardar();
    desde = Date.now();
    cada = Math.max(PLAZO_AVISO * 0.6, Math.min(PLAZO_AVISO * 6, (desde - ahora) * 5)); // guardar algo enorme no puede costar más que leerlo
  };
}
/** Una caché se cambia de una vez: quien la lee mientras tanto ve la anterior entera. Si no se puede escribir, se trabaja en memoria. */
function guardarCache(abs, datos) {
  const tmp = `${abs}.${process.pid}`;
  try {
    fs.mkdirSync(path.dirname(abs), { recursive: true, mode: 0o700 });
    fs.writeFileSync(tmp, JSON.stringify(datos), { mode: 0o600 });
    fs.renameSync(tmp, abs);
  } catch (e) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch (e2) {
      /* tampoco deja borrarlo */
    }
  }
}

// ───────────── Índice fresco con caché ─────────────
let MEMO = null; // en modo servidor el índice queda en memoria entre consultas
let STAMP = 0; // sube cada vez que cambia alguna nota
function cargarIndice() {
  let cache = MEMO || { v: 0, notas: {} };
  if (!MEMO) {
    try {
      cache = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
    } catch (e) {
      /* primera vez */
    }
  }
  if (cache.v !== CACHE_VERSION) cache = { v: CACHE_VERSION, notas: {} };
  const rutas = listarNotas();
  const vivas = new Set(rutas);
  let cambios = 0;
  let faltan = false;
  const avanzar = porTramos(() => guardarCache(CACHE, cache));
  // Primero los proyectos, que es lo que pide un aviso, y al final los documentos: son lo lento, y si uno es privado se sabe por las notas
  const turno = (r) => (!/\.md$/i.test(r) ? 2 : r.startsWith(`${PROYECTOS}/`) ? 0 : 1);
  for (const rel of [0, 1, 2].flatMap((k) => rutas.filter((r) => turno(r) === k))) {
    let st;
    try {
      st = fs.statSync(path.join(RAIZ, rel));
    } catch (e) {
      continue;
    }
    const prev = cache.notas[rel];
    if (prev && prev.mtime === st.mtimeMs && prev.bytes === st.size) continue;
    if (plazo < Infinity && turno(rel) === 2) continue; // un aviso no necesita documentos: los lee la próxima búsqueda
    if (sinTiempo(cambios)) {
      delete cache.notas[rel]; // la versión de antes ya no vale: quizá ahora es privada
      faltan = true;
      continue;
    }
    try {
      cache.notas[rel] = analizar(rel);
      cambios++;
    } catch (e) {
      delete cache.notas[rel];
    }
    avanzar();
  }
  for (const rel of Object.keys(cache.notas)) if (!vivas.has(rel)) (delete cache.notas[rel], cambios++);
  if (cambios) guardarCache(CACHE, cache);
  MEMO = cache;
  // Un documento que cuelga de una nota privada es tan privado como ella. Mientras falten notas por leer, no se sabe: no sale ninguno
  const todas = rutas.map((r) => cache.notas[r]).filter(Boolean);
  // Tampoco su transcripción, ni lo que muestra una imagen suya
  const origen = (n) => (n.doc ? [n.rel] : n.medio ? n.medio.de : []);
  const deNotaPrivada = tanPrivados(todas.flatMap((n) => [...origen(n), ...(n.imagenes || [])]), todas);
  const oculto = (xs) => xs.length > 0 && (faltan || xs.some((x) => deNotaPrivada.has(sinAcentos(path.basename(x)))));
  const notas = todas.map((n) => (oculto(origen(n)) ? { ...n, privada: true, secciones: [] } : oculto(n.imagenes || []) ? { ...n, secciones: n.secciones.filter((s) => !oculto(s.de || [])) } : n));
  const leidos = new Map(notas.flatMap((n) => (n.medio && n.medio.bytes && !n.privada ? n.medio.de.map((x) => [deMedio(x, n.medio.bytes), n]) : [])));
  const porNombre = new Map();
  for (const n of notas) {
    const k = sinAcentos(path.basename(n.rel, '.md'));
    if (!porNombre.has(k)) porNombre.set(k, n);
  }
  // También por su alias, si ninguna nota se llama así
  for (const n of notas) for (const a of n.privada || !n.fm.alias ? [] : n.fm.alias.split(', ')) if (!porNombre.has(sinAcentos(a))) porNombre.set(sinAcentos(a), n);
  if (cambios) STAMP++;
  return { notas, porNombre, leidos, cambios, stamp: STAMP, faltan };
}
/** Los archivos que nombra alguna nota privada: ni se buscan ni se nombran. */
const tanPrivados = (rutas, notas) => new Set(buscadorDeArchivos(rutas)(notas.flatMap((n) => (n.privada && n.nombra) || [])));
/** Parecido entre lo que escribió el agente y una nota: palabras del nombre, de sus carpetas y de su resumen. */
function parecidos(idx, ref, k = 5) {
  const q = new Set(tokens(String(ref || '').replace(/\.md$/i, '')));
  if (!q.size) return [];
  const out = [];
  for (const n of idx.notas) {
    if (n.privada || n.fm.tipo === 'wiki-sistema') continue;
    const nombre = new Set(tokens(path.basename(n.rel, '.md')));
    const resto = new Set(tokens(`${path.dirname(n.rel)} ${n.fm.resumen}`));
    let s = 0;
    for (const t of q) s += nombre.has(t) ? 1 : resto.has(t) ? 0.5 : 0;
    if (!s) continue;
    // cubrir la consulta pesa más que el largo del nombre; un nombre que es justo lo pedido gana
    const sc = s / q.size + (nombre.size ? [...nombre].filter((t) => q.has(t)).length / nombre.size : 0) * 0.5;
    out.push({ n, sc });
  }
  return out.sort((a, b) => b.sc - a.sc).slice(0, k);
}
/** "Nota.md:45", como lo escribe `buscar`: la línea dice cuál, si la nota tiene varias secciones con el mismo título. */
const lineaDe = (ref) => Number((String(ref || '').trim().match(/:(\d+)$/) || [])[1]) || 0;
function buscarNota(idx, ref) {
  const r = String(ref || '').trim().replace(/^\[\[|\]\]$/g, '').replace(/\\/g, '/').replace(/:\d+$/, '');
  const exacta = idx.notas.find((n) => n.rel === r || n.rel === r + '.md');
  if (exacta) return exacta;
  const porNombre = idx.porNombre.get(sinAcentos(path.basename(r, '.md'))) || ['pdf', 'docx', 'pptx', 'xlsx', 'epub'].map((x) => idx.porNombre.get(sinAcentos(`${path.basename(r)}.${x}`))).find(Boolean);
  if (porNombre) return porNombre;
  // Nombre aproximado (un agente suele adivinar: "rutina de empuje" → Rutinas/Empuje.md). Solo si no hay duda.
  const p = parecidos(idx, r, 2);
  if (p.length && p[0].sc >= 1.1 && (p.length < 2 || p[0].sc - p[1].sc >= 0.3)) return Object.assign(Object.create(Object.getPrototypeOf(p[0].n)), p[0].n, { aprox: r });
  return null;
}
function noEncuentro(idx, ref) {
  const p = parecidos(idx, ref);
  return `No encuentro la nota "${ref}".${p.length ? ` Quizás quisiste decir:\n${p.map((x) => `- ${x.n.rel}${x.n.fm.resumen ? ` — ${x.n.fm.resumen}` : ''}`).join('\n')}` : ' Usa `buscar` para encontrarla.'}`;
}
const aviso = (n) => (n && n.aprox ? `(Interpreté "${n.aprox}" como ${n.rel}.)\n` : '');

// ───────────── Medición honesta ─────────────
/** `notas` son las que la respuesta mostró, en orden: [{ rel, bytes }]. El ahorro se calcula después, en resumirMedicion. */
function medir(herramienta, consulta, devueltos, notas = [], extra = {}) {
  try {
    const lista = notas.slice(0, 40).map((n) => [n.rel, n.largo || n.bytes]); // de un PDF cuenta su texto, no lo que pesa
    fs.appendFileSync(MEDICION, JSON.stringify({ ts: new Date().toISOString(), herramienta, consulta: String(consulta || '').slice(0, 120), devueltos, notas: lista, ...extra }) + '\n');
  } catch (e) {
    /* sin permiso de escritura */
  }
}
// Las mismas reglas están en main.js (resumirMedicion): una prueba comprueba que den lo mismo
const NOTAS_POR_CONSULTA = 3;
const PAUSA_SESION = 30 * 60000;
/**
 * Cuánto se ahorró, contra dos agentes sin la herramienta:
 *  - realista: por cada consulta abre hasta 3 de las notas mostradas;
 *  - techo: abre todas las mostradas.
 * En los dos, una nota ya abierta en la misma sesión no se vuelve a contar (ya está en su contexto). Una sesión termina
 * tras 30 minutos sin consultas. Lo que cuestan las definiciones MCP y las búsquedas sin resultados se resta del ahorro.
 */
function resumirMedicion(filas) {
  const r = { consultas: 0, antiguas: 0, devueltos: 0, fijo: 0, realista: 0, techo: 0, escritos: 0, reescribir: 0, por: {} };
  let ultima = 0;
  let abiertas = new Set();
  let vistas = new Set();
  for (const f of filas) {
    if (f.reescribir !== undefined) {
      r.escritos += f.devueltos;
      r.reescribir += f.reescribir;
      continue;
    }
    if (!Array.isArray(f.notas)) {
      r.antiguas++; // de una versión anterior: no dice qué notas mostró, así que no se puede evitar contarlas dos veces
      continue;
    }
    const t = Date.parse(f.ts) || 0;
    if (t - ultima > PAUSA_SESION) (abiertas = new Set()), (vistas = new Set());
    ultima = t;
    if (f.herramienta === 'definiciones') {
      r.fijo += f.devueltos;
      continue;
    }
    let realista = 0;
    let techo = 0;
    f.notas.forEach(([rel, bytes], i) => {
      if (!vistas.has(rel)) vistas.add(rel), (techo += bytes);
      if (i < NOTAS_POR_CONSULTA && !abiertas.has(rel)) abiertas.add(rel), (realista += bytes);
    });
    r.consultas++;
    r.devueltos += f.devueltos;
    r.realista += realista;
    r.techo += techo;
    const p = (r.por[f.herramienta] = r.por[f.herramienta] || { n: 0, devueltos: 0, realista: 0 });
    p.n++;
    p.devueltos += f.devueltos;
    p.realista += realista;
  }
  return r;
}
function recortar(txt, max = MAX_SALIDA) {
  return txt.length <= max ? txt : txt.slice(0, max - 80).replace(/\s+\S*$/, '') + `\n… (recortado al presupuesto de ${max} caracteres; afina la consulta)`;
}
const tok = (chars) => Math.round(chars / 4); // estimación estándar: ~4 caracteres por token

// ───────────── Significado: qué palabras quieren decir casi lo mismo. Sin modelo que cargar, sin red y sin instalar nada ─────────────
let SIG;
/** El diccionario (significado.bin, 40.000 palabras en español e inglés). Si falta o está dañado, todo sigue por palabras. */
function significado() {
  if (SIG !== undefined) return SIG;
  SIG = null;
  try {
    if (process.env.RAIZ_SIN_SIGNIFICADO) return SIG;
    const b = fs.readFileSync(path.join(__dirname, 'significado.bin'));
    const [n, dim, largo] = [4, 8, 12].map((i) => b.readUInt32LE(i));
    const ini = 16 + largo;
    if (b.toString('latin1', 0, 4) !== 'RSG1' || b.length !== ini + (n * dim) / 2) return SIG;
    const palabras = b.toString('latin1', 16, ini).split('\n');
    const filas = new Array(n);
    const fila = (i) => {
      if (filas[i]) return filas[i];
      const v = new Float32Array(dim);
      let s = 0;
      for (let j = 0, o = ini + (i * dim) / 2; j < dim; o++) {
        v[j++] = (b[o] >> 4) - 8;
        v[j++] = (b[o] & 15) - 8;
      }
      for (const x of v) s += x * x;
      s = Math.sqrt(s) || 1;
      for (let j = 0; j < dim; j++) v[j] /= s;
      return (filas[i] = v);
    };
    // La más usada gana si varias comparten raíz: la lista va de la más a la menos común
    const porRaiz = new Map();
    const indice = (raiz) => {
      if (!porRaiz.has(raiz)) {
        const m = new Map();
        palabras.forEach((p, i) => {
          const k = raiz(p);
          if (!m.has(k)) m.set(k, i);
        });
        porRaiz.set(raiz, m);
      }
      return porRaiz.get(raiz);
    };
    const igual = (x) => x;
    /** Número de una palabra, o -1. Con `raiz`, `p` ya viene sin terminación (así están los índices). */
    const id = (p, raiz) => (raiz ? indice(raiz).get(p) : indice(igual).get(p) ?? indice(raizEspanola).get(raizEspanola(p))) ?? -1;
    const punto = (u, v) => {
      let s = 0;
      for (let j = 0; j < dim; j++) s += u[j] * v[j];
      return s;
    };
    SIG = { dim, id, fila, punto, parecido: (a, b2) => punto(fila(a), fila(b2)) };
  } catch (e) {
    /* sin diccionario */
  }
  return SIG;
}

// ───────────── Herramientas ─────────────
/** Índice invertido (palabra → secciones): una consulta solo mira las secciones que tienen sus palabras. */
let INV = null;
function invertido(idx) {
  if (INV && INV.idx === idx.notas.length && !idx.cambios && INV.stamp === idx.stamp) return INV;
  const docs = [];
  const post = new Map();
  for (const n of idx.notas) {
    if (n.privada || n.fm.tipo === 'wiki-sistema') continue; // índice, registro y revisión: se leen aparte si hace falta
    const nombre = path.basename(n.rel, '.md');
    const agregar = (s, toks, partes = [s]) => {
      const id = docs.length;
      docs.push({ n, s, partes, largo: toks.length });
      const tf = new Map();
      for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      for (const [t, f] of tf) (post.get(t) || post.set(t, []).get(t)).push(id, f);
    };
    // BM25 por sección, con más peso al título de la nota, al título de la sección y al resumen
    for (let i = 0; i < n.secciones.length; i++) {
      const s = n.secciones[i];
      const palabras = (x) => (x ? x.split(' ') : []);
      let t = palabras(s.k);
      // Una sección en partes puntúa entera: repartida, sus palabras no se sumarían y la misma nota ocuparía varios lugares
      const partes = [s];
      while (!n.doc && n.secciones[i + 1]?.parte) partes.push(n.secciones[++i]), (t = t.concat(palabras(n.secciones[i].k)));
      const extra = palabras(s.kt);
      agregar(s, t.concat(extra, extra), partes);
    }
    // Una nota sin texto propio (solo paneles, o recién creada) igual se encuentra por su nombre y resumen
    if (!n.secciones.length && !(n.fotos && !sinLeer(n, idx))) {
      const t = tokens(`${nombre} ${nombre} ${n.fm.resumen} ${n.fm.alias || ''} ${n.fm.tags} ${n.fm.clase}`);
      if (t.length) agregar({ titulo: nombre, linea: 1, texto: n.fm.resumen || `(${sinLeer(n, idx) ? `no se pudo leer: ${sinLeer(n, idx)}${n.fotos ? `. Se lee ${comoLeerlo(n.rel)}` : ''}` : `nota sin texto propio${n.fm.clase ? `, ${n.fm.clase}` : ''}`})` }, t);
    }
  }
  const conTexto = docs.filter((d) => d.s.texto); // los títulos solos no cambian cuánto mide una sección normal
  const prom = conTexto.reduce((a, d) => a + d.largo, 0) / (conTexto.length || 1) || 1;
  INV = { idx: idx.notas.length, stamp: idx.stamp, docs, post, prom };
  return INV;
}
// ───────────── Búsqueda por significado (opcional y con resguardos) ─────────────
// Reutiliza los vectores que Raíz ya calculó (vectores.json, uno por nota). Solo se embebe la consulta, en local,
// y SOLO si el modelo ya está cargado en Ollama o el equipo tiene 12 GB de RAM o más: en un equipo justo de memoria
// no se carga un modelo extra. Ante cualquier duda, la búsqueda sigue siendo por palabras.
function leerJson(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return null;
  }
}
async function conTiempo(promesa, ms) {
  let t;
  return Promise.race([promesa, new Promise((_, rej) => (t = setTimeout(() => rej(new Error('tiempo')), ms)))]).finally(() => clearTimeout(t));
}
/** Dónde está una dirección: la misma regla que usa Raíz (clasificarUrl en main.js). */
function nivelUrl(url) {
  let u;
  try {
    u = new URL(String(url));
  } catch (e) {
    return 'fuera';
  }
  if (!/^https?:$/.test(u.protocol)) return 'fuera';
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const mapeada = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  const ip = mapeada ? [parseInt(mapeada[1], 16) >> 8, parseInt(mapeada[1], 16) & 255] : /^\d+\.\d+\.\d+\.\d+$/.test(host) ? host.split('.').map(Number) : null;
  if (ip) {
    const [a, b] = ip;
    if (a === 127) return 'equipo';
    if (a === 100 && b >= 64 && b <= 127) return 'vpn';
    if (a === 0 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)) return 'lan';
    return 'fuera';
  }
  if (host.includes(':')) {
    if (host === '::1') return 'equipo';
    if (host.startsWith('fd7a:115c:a1e0:')) return 'vpn';
    return /^f[cd]/.test(host) || /^fe[89ab]/.test(host) ? 'lan' : 'fuera';
  }
  if (host === 'localhost' || host.endsWith('.localhost')) return 'equipo';
  if (host.endsWith('.ts.net')) return 'vpn';
  return !host.includes('.') || /\.(local|lan|internal|home|home\.arpa)$/.test(host) ? 'lan' : 'fuera';
}
let VEC = null;
async function similitudes(consulta) {
  if (AUX !== __dirname || typeof fetch !== 'function') return null; // los vectores son de ESTE vault
  const vec = leerJson(path.join(__dirname, 'vectores.json'));
  const ajustes = leerJson(path.join(__dirname, 'data.json')) || {};
  const modelo = ajustes.embedModel || 'bge-m3';
  if (!vec || !vec.items || vec.model !== modelo) return null;
  // Lo que se eligió en este dispositivo: Raíz lo deja en un archivo que no se sube a git
  const local = leerJson(path.join(__dirname, '.boveda-local.json')) || {};
  const url = String(process.env.RAIZ_OLLAMA || local.ollamaUrl || ajustes.ollamaUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const nivel = nivelUrl(url);
  // La consulta del agente también es texto: respeta el límite. Sin esa búsqueda, se sigue buscando por palabras.
  if ((local.limite === 'equipo' && nivel !== 'equipo') || (local.limite === 'red' && nivel === 'fuera')) return null;
  try {
    const ramGB = require('os').totalmem() / 1024 ** 3;
    if (ramGB < 12 && nivel === 'equipo') {
      const ps = await conTiempo(fetch(`${url}/api/ps`).then((r) => r.json()), 1500);
      const cargado = (ps.models || []).some((m) => String(m.name || m.model).replace(/:latest$/, '') === modelo.replace(/:latest$/, ''));
      if (!cargado) return null;
    }
    const r = await conTiempo(fetch(`${url}/api/embed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: modelo, input: [consulta], keep_alive: '2m' }) }).then((x) => x.json()), 8000);
    const q = r.embeddings?.[0];
    if (!q) return null;
    let n = 0;
    for (const x of q) n += x * x;
    n = Math.sqrt(n) || 1;
    if (!VEC || VEC.raw !== vec) {
      const dec = new Map();
      for (const [rel, it] of Object.entries(vec.items)) {
        const buf = Buffer.from(it.v, 'base64');
        dec.set(rel.replace(/\\/g, '/'), new Float32Array(new Uint8Array(buf).buffer));
      }
      VEC = { raw: vec, dec };
    }
    const sim = new Map();
    for (const [rel, v] of VEC.dec) {
      if (v.length !== q.length) continue;
      let s = 0;
      for (let i = 0; i < q.length; i++) s += (q[i] / n) * v[i];
      sim.set(rel, s);
    }
    return sim;
  } catch (e) {
    return null;
  }
}
// La documentación y los paneles del vault hablan de todo (memoria, rutinas, clases) y tapaban las notas de la persona
const DEL_VAULT = /^((README|AGENTS|CLAUDE|TERCEROS|THIRD_PARTY)\.md$|00 Dashboard\/|15 Agentes\/Agentes\.md$|14 Proyectos\/Proyectos\.md$)|\/Panel [^/]*\.md$/;
/** La línea o frase que más dice sobre la consulta, y un fragmento que parte en ella (el resto de la idea suele venir después). */
function mejorLinea(texto, idfs, largo = 260) {
  const deCodigo = new Set(); // sus líneas no se juntan: dos comandos seguidos no son uno
  let partes;
  if (/```|~~~/.test(texto)) {
    partes = [];
    const lineas = texto.split('\n');
    const clases = clasesDeLinea(lineas);
    lineas.forEach((l, i) => {
      if (clases[i] === 'valla' || !l.trim()) return;
      if (clases[i] === 'codigo') deCodigo.add(partes.push(l.trimEnd()) - 1);
      else partes.push(...l.split(/(?<=[.!?;])\s+/).map((x) => x.trim()).filter(Boolean));
    });
  } else partes = texto.split(/\n|(?<=[.!?;])\s+/).map((x) => x.trim()).filter(Boolean);
  const une = (i) => (deCodigo.has(i) || deCodigo.has(i + 1) ? '\n  ' : ' '); // entre la parte i y la que sigue
  let mejor = 0;
  let peso = -1;
  partes.forEach((l, i) => {
    let x = 0;
    for (const t of new Set(tokens(l))) x += idfs.get(t) || 0;
    if (x > peso) (peso = x), (mejor = i);
  });
  let frag = partes[mejor] || '';
  let fin = mejor + 1;
  while (fin < partes.length && frag.length + partes[fin].length < largo) frag += `${une(fin - 1)}${partes[fin++]}`;
  let ini0 = mejor;
  while (largo > 260 && ini0 > 0 && frag.length + partes[ini0 - 1].length < largo) frag = `${partes[--ini0]}${une(ini0)}${frag}`;
  if (frag.length > largo + 40) {
    // una sola línea muy larga: la ventana se centra en la primera palabra buscada
    const low = sinAcentos(frag);
    const pos = Math.max(0, Math.min(...[...idfs.keys()].map((t) => low.indexOf(t)).filter((i) => i > -1).concat(frag.length)) - 60);
    const ini = pos >= frag.length - 60 ? 0 : pos;
    frag = `${ini ? '…' : ''}${frag.slice(ini, ini + largo + 20).trim()}…`;
  } else frag = `${ini0 ? '…' : ''}${frag}${fin < partes.length ? '…' : ''}`;
  return { linea: partes[mejor] || '', peso: Math.max(0, peso), fragmento: frag };
}
/** La parte de una sección que más dice sobre la consulta, y su mejor línea. Solo se leen las tres con más palabras de la consulta. */
function mejorParte(d, idfs, largo) {
  if (d.partes.length === 1) return { s: d.s, ...mejorLinea(d.s.texto, idfs, largo) };
  const valor = (s) => [...idfs].reduce((a, [w, x]) => a + (` ${s.k} `.includes(` ${w} `) ? x : 0), 0);
  const xs = d.partes.map((s) => [valor(s), s]).sort((a, b) => b[0] - a[0]).slice(0, 3);
  return xs.map(([, s]) => ({ s, ...mejorLinea(s.texto, idfs, largo) })).reduce((a, b) => (b.peso > a.peso ? b : a));
}
/** Para cada palabra de la consulta, las del vault con otra forma, otro idioma o significado cercano: Map palabra → [[palabra, parecido]]. */
function parecidas(consulta, q, post) {
  const out = new Map();
  const sig = significado();
  if (!sig) return out;
  const vocab = [...post.keys()].map((k) => [k, sig.id(k, raizDe)]).filter((v) => v[1] > -1);
  const suyas = new Set(q);
  for (const p of new Set(sinAcentos(consulta).split(/[^a-z0-9ñ+#]+/))) {
    const t = raizDe(p);
    if (!suyas.has(t) || out.has(t)) continue;
    const id = sig.id(p);
    if (id < 0) continue;
    const xs = [];
    for (const [k, i] of vocab) {
      if (k === t || i === id) continue;
      const c = sig.parecido(id, i);
      if (c >= 0.42) xs.push([k, 0.8 * c ** 1.5]);
    }
    if (xs.length) out.set(t, xs.sort((a, b) => b[1] - a[1]).slice(0, 8));
  }
  return out;
}
/** Si lo mejor que se encontró enlaza o nombra a otra nota que también calza, esa sube: la respuesta suele estar repartida entre las dos. */
function segundoSalto(idx, puntuados) {
  const nombres = nombresDeNotas(idx);
  const suben = new Set();
  const primeras = new Set();
  for (const p of puntuados) {
    if (primeras.size >= 3) break;
    if (primeras.has(p.d.n.rel)) continue;
    primeras.add(p.d.n.rel);
    for (const e of p.d.n.enlaces) {
      const n = idx.porNombre.get(sinAcentos(e));
      if (n) suben.add(n.rel);
    }
    const w = sinAcentos(p.mejor ? p.mejor.s.texto : p.d.s.texto).split(/[^a-z0-9ñ]+/).filter(Boolean).slice(0, 1500);
    for (let i = 0; i < w.length; i++) for (let j = 1, k = ''; j <= 6 && i + j <= w.length; j++) for (const r of nombres.get((k += ` ${w[i + j - 1]}`)) || []) suben.add(r);
  }
  const tope = puntuados.length ? puntuados[0].sc : 0;
  for (const p of puntuados.slice(0, 400)) if (suben.has(p.d.n.rel) && !primeras.has(p.d.n.rel)) p.sc = Math.max(p.sc, Math.min(p.sc * 2, tope * 0.999)); // suben, pero nunca sobre la mejor
  puntuados.sort((a, b) => b.sc - a.sc);
}
/** Nombre de nota ya normalizado → sus rutas. Solo nombres de dos palabras o más, o de una poco común: "Redes" sí, "Hoy" no. */
function nombresDeNotas(idx) {
  if (idx.nombres) return idx.nombres;
  const m = new Map();
  for (const n of idx.notas) {
    if (n.privada) continue;
    const base = sinAcentos(path.basename(n.rel).replace(/\.md$/i, '').replace(DOCUMENTO, ''));
    for (const v of new Set([base, base.replace(/\s*\([^)]*\)/g, '')])) {
      const w = v.split(/[^a-z0-9ñ]+/).filter(Boolean);
      if (!w.length || w.length > 6 || (w.length === 1 && w[0].length < 5) || /^\d+$/.test(w.join(''))) continue;
      const k = ` ${w.join(' ')}`;
      (m.get(k) || m.set(k, []).get(k)).push(n.rel);
    }
  }
  for (const [k, xs] of m) if (xs.length > 3) m.delete(k);
  return (idx.nombres = m);
}
// "¿Qué tengo pendiente?" no está escrito en ninguna nota: son las tareas sin marcar y los eventos que vienen, estén donde estén
const PIDE_TAREAS = /\b(tareas?|pendientes?|tasks?|por hacer|vencen?|vencer|vencidas?|agenda|eventos?)\b/;
const DE_PEDIR_TAREAS = new Set(tokens('tarea pendiente task hacer vence vencen vencer vencida agenda evento lista abierta marcar completar proxima proximo tengo tiene queda quedan hay hoy mañana ayer dia semana mes esta este my open due today tomorrow week month list upcoming'));
function tareasAbiertas(idx, consulta) {
  if (!PIDE_TAREAS.test(sinAcentos(consulta))) return null;
  const sobre = [...new Set(tokens(consulta))].filter((t) => !DE_PEDIR_TAREAS.has(t));
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hoy = iso(new Date());
  const faltan = (f) => Math.round((Date.parse(f) - Date.parse(hoy)) / 86400000);
  const todas = [];
  for (const n of idx.notas) {
    if (n.privada || n.doc || n.fm.tipo === 'wiki-sistema' || DE_RAIZ_SUELTAS.test(n.rel)) continue;
    for (const s of n.secciones) {
      const lineas = s.texto.split('\n');
      const clases = /```|~~~/.test(s.texto) ? clasesDeLinea(lineas) : [];
      for (const [i, l] of lineas.entries()) {
        const m = !clases[i] && l.match(/^(?:[-*+]|\d+[.)])\s+\[ \]\s+(.+)$/);
        const texto = m && m[1].replace(/\[[^[\]]*::[^[\]]*\]|[📅⏳🛫]\s*\d{4}-\d\d-\d\d/gu, '').replace(/\s+/g, ' ').trim();
        if (texto) todas.push({ n, texto: texto.slice(0, 160), donde: `${n.rel}:${s.linea}`, k: `${n.rel} ${s.titulo} ${texto}`, fecha: (m[1].match(/(?:\[(?:vence|fecha|due)::\s*|📅\s*)(\d{4}-\d\d-\d\d)/u) || [])[1] });
      }
    }
    const suyo = n.fm.tipo === 'evento' && n.secciones.find((s) => s.titulo === 'Propiedades');
    const de = (k) => (suyo && (suyo.texto.match(new RegExp(`^${k}: (.*?);?$`, 'm')) || [])[1]) || '';
    if (/^\d{4}-\d\d-\d\d/.test(de('fecha')) && de('fecha').slice(0, 10) >= hoy) todas.push({ n, texto: `${de('hora')} ${de('titulo') || path.basename(n.rel, '.md')}${de('lugar') ? `, ${de('lugar')}` : ''}`.trim(), donde: n.rel, k: `${n.rel} ${suyo.texto}`, fecha: de('fecha').slice(0, 10) });
  }
  const suyas = sobre.length ? todas.filter((t) => tokens(t.k).some((x) => sobre.includes(x))) : todas;
  if (!suyas.length) return null;
  // Lo que vence pronto (o venció hace poco), lo que no tiene fecha y al final lo vencido hace mucho
  const orden = (t) => (!t.fecha ? 1 : faltan(t.fecha) >= -30 ? 0 : 2);
  suyas.sort((a, b) => orden(a) - orden(b) || (a.fecha || '').localeCompare(b.fecha || '') || b.n.mtime - a.n.mtime);
  const cuando = (d) => (d === 0 ? 'hoy' : d === 1 ? 'mañana' : d > 0 ? `en ${d} días` : `venció hace ${-d} día${d < -1 ? 's' : ''}`);
  const L = [`Pendiente: ${suyas.length} tarea(s) sin marcar o evento(s) por venir${suyas.length > 12 ? '; los 12 primeros' : ''}.`, ...suyas.slice(0, 12).map((t) => `- ${t.fecha ? `${t.fecha} (${cuando(faltan(t.fecha))}) ` : ''}${t.texto} · ${t.donde}`)];
  return { L, solo: !sobre.length, notas: suyas.slice(0, 12).map((t) => t.n) };
}
// ───────────── ¿Alquilar o comprar? Buscar una y otra vez en una nota corta sale más caro que leerla una vez ─────────────
const VUELTA = 4000; // lo que cuesta una consulta más, en caracteres: pedirla y volver a leer la conversación
const MAX_ENTERA = 24000; // una nota más larga no se entrega entera nunca: ahí conviene seguir buscando
const GASTADO = path.join(AUX, '.boveda-sesion.json');
let CUENTA = null; // { t, notas: { ruta: [caracteres gastados, veces que se entregó entera] } }. Usada como biblioteca, no hay sesión y no se lleva
/** Lo que esta sesión ya gastó en cada nota. El servidor MCP lo tiene en memoria (un proceso es una conversación); la terminal, en un archivo. */
function cuentaDeSesion() {
  const t = Date.now();
  if (!CUENTA) return null;
  if (CUENTA.clave && !CUENTA.t) Object.assign(CUENTA, (leerJson(GASTADO) || {})[CUENTA.clave]);
  if (!CUENTA.notas || t - (CUENTA.t || 0) > PAUSA_SESION) CUENTA.notas = {};
  CUENTA.t = t;
  return CUENTA;
}
function guardarCuenta({ clave, t, notas }) {
  if (!clave) return;
  const todas = leerJson(GASTADO) || {};
  delete todas[clave]; // al final: se conservan las 30 sesiones más recientes
  try {
    fs.writeFileSync(GASTADO, JSON.stringify(Object.fromEntries([...Object.entries(todas).slice(-29), [clave, { t, notas }]])));
  } catch (e) {
    /* solo lectura: a lo sumo se sigue como si fuera la primera consulta */
  }
}
/** Las propiedades de una nota que dicen algo: ["estado: activo", "resumen: …"]. */
const propiedadesDe = (n) => Object.entries(n.fm).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
/** El texto entero de una nota, con sus propiedades, títulos y líneas. Lo mismo que muestra `seccion`: sin paneles ni comentarios. */
function textoEntero(n) {
  const partes = n.secciones.map((s) => {
    const camino = s.titulo.split(' > ');
    const titulo = s.parte > 1 ? '' : `${'#'.repeat(Math.min(camino.length, 6))} ${camino.pop()}${n.doc ? '' : ` (línea ${s.linea})`}`;
    return [titulo, s.texto].filter(Boolean).join('\n');
  });
  return [propiedadesDe(n).join(' · '), ...partes].filter(Boolean).join('\n');
}
/**
 * Anota que una respuesta iba a mostrar `mostrado` caracteres de una nota. Si con lo que esta sesión ya gastó en ella alcanzaba para
 * leerla, devuelve su texto entero: así en una nota de hasta MAX_ENTERA no se gasta más del doble de lo que costaba leerla.
 * La primera consulta no cambia, salvo que la nota quepa en `deInmediato`.
 */
function convieneEntera(n, mostrado, deInmediato = 0) {
  const cuenta = cuentaDeSesion();
  const [gastado, veces] = (cuenta && cuenta.notas[n.rel]) || [0, 0];
  const texto = (gastado || deInmediato) && !n.fotos && !sinLeer(n) ? textoEntero(n) : '';
  // Si después de entregarla se sigue buscando en ella, quizá la conversación se resumió: va otra vez, pero cada vez más tarde
  const toca = texto && (texto.length <= deInmediato || (gastado && texto.length <= MAX_ENTERA && gastado + VUELTA >= texto.length * 2 ** veces));
  if (cuenta) {
    cuenta.notas[n.rel] = toca ? [0, veces + 1] : [gastado + VUELTA + mostrado, veces];
    guardarCuenta(cuenta);
  }
  return toca ? `■ ${n.rel} · Va entera: es más barato que seguir buscando en ella. Lo que te pregunten de esta nota, respóndelo desde aquí sin volver a buscar; lo que no aparezca, no está en ella.\n${texto}` : '';
}
async function buscar(consulta, limite = 8, modo = 'auto') {
  const idx = cargarIndice();
  const q = [...new Set(tokens(consulta))];
  if (!q.length) return 'Escribe palabras con contenido (no solo artículos o preposiciones).';
  limite = Math.max(1, Math.min(Number(limite) || 8, 20));
  const tareas = tareasAbiertas(idx, consulta);
  if (tareas) limite = Math.min(limite, 3);
  if (tareas && tareas.solo) {
    const salida = recortar(tareas.L.join('\n'));
    medir('buscar', consulta, salida.length, [...new Set(tareas.notas)]);
    return salida;
  }
  const { docs, post, prom } = invertido(idx);
  if (!docs.length) return 'El vault no tiene notas indexables.';
  const sim = modo === 'palabras' ? null : await similitudes(consulta);
  const N = docs.length;
  const k1 = 1.2;
  const b = 0.75;
  const rareza = (t) => Math.log(1 + (N - (post.get(t)?.length || 0) / 2 + 0.5) / ((post.get(t)?.length || 0) / 2 + 0.5));
  const acum = new Map(); // id de sección → { sc, palabras }
  const cercanas = parecidas(consulta, q, post);
  const idfs = new Map(q.map((t) => [t, rareza(t)]));
  for (const t of q) {
    const mejor = new Map(); // cada palabra vale por la que mejor calce: ella misma o una de significado cercano
    for (const [w, c] of [[t, 1], ...(cercanas.get(t) || [])]) {
      const lista = post.get(w);
      if (!lista) continue;
      const idf = w === t ? idfs.get(t) : Math.min(rareza(w), idfs.get(t));
      for (let i = 0; i < lista.length; i += 2) {
        const f = lista[i + 1];
        const x = (c * idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * docs[lista[i]].largo) / prom));
        const y = mejor.get(lista[i]);
        if (!y || x > y[0]) mejor.set(lista[i], [x, c]);
      }
    }
    for (const [id, [x, c]] of mejor) {
      const a = acum.get(id) || { sc: 0, palabras: 0 };
      a.sc += x;
      a.palabras += c;
      acum.set(id, a);
    }
  }
  const puntuados = [];
  for (const [id, a] of acum) {
    const d = docs[id];
    let sc = a.sc * (1 + 0.15 * Math.max(0, a.palabras - 1)); // premia que estén varias palabras de la consulta
    if (d.n.fm.tipo === 'wiki') sc *= 1.1; // la wiki ya está destilada
    if (!d.s.texto) sc *= 0.5; // un título solo, después de los que dicen algo
    puntuados.push({ d, sc });
  }
  puntuados.sort((a, b2) => b2.sc - a.sc);
  // BM25 castiga a las secciones largas: una lista de 50 decisiones quedaba bajo secciones cortas que solo comparten el título.
  // Por eso la mejor línea también puntúa por sí sola, y más si reúne varias palabras.
  const pesoTotal = [...idfs.values()].reduce((x, y) => x + y, 0) || 1;
  for (const [t, xs] of cercanas) for (const [w, c] of xs) if (!idfs.has(w)) idfs.set(w, c * Math.min(rareza(w), idfs.get(t)));
  for (const p of puntuados.slice(0, 200)) {
    p.mejor = mejorParte(p.d, idfs);
    p.sc = (p.sc + p.mejor.peso) * (1 + p.mejor.peso / pesoTotal) * (DEL_VAULT.test(p.d.n.rel) ? 0.3 : 1);
  }
  puntuados.sort((a, b2) => b2.sc - a.sc);
  if (q.length > 2) segundoSalto(idx, puntuados);
  // Fusión por rango recíproco: las palabras siguen mandando y el significado suma, sobre todo cuando la nota usa otras palabras
  if (sim && sim.size) {
    const rangoNota = new Map([...sim.entries()].sort((a, b2) => b2[1] - a[1]).map(([rel], i) => [rel, i]));
    const tope = Math.max(...sim.values());
    const K = 60;
    for (const [i, p] of puntuados.entries()) p.f = 1 / (K + i) + (rangoNota.has(p.d.n.rel) ? 1 / (K + rangoNota.get(p.d.n.rel)) : 0);
    // Notas que las palabras no encontraron pero el significado sí (sinónimos, otro idioma): entran con su primera sección
    const conPalabras = new Set(puntuados.map((p) => p.d.n.rel));
    const extra = [...sim.entries()].filter(([rel, s]) => !conPalabras.has(rel) && s >= 0.45 && s >= tope - 0.08).sort((a, b2) => b2[1] - a[1]).slice(0, 3);
    for (const [rel] of extra) {
      const d = docs.find((x) => x.n.rel === rel);
      if (d) puntuados.push({ d, sc: 0, f: 1 / (K + rangoNota.get(rel)) });
    }
    puntuados.sort((a, b2) => b2.f - a.f);
  }
  // Máximo 2 secciones por nota. Si varias notas repiten la misma frase (un diario), se muestra una y se cuenta el resto:
  // así no tapan la nota distinta que tiene la respuesta.
  const porNota = new Map();
  const porFrase = new Map();
  const elegidos = [];
  for (const p of puntuados) {
    // Lo que queda ya casi no se parece a la consulta
    if (!(sim && sim.size) && elegidos.length >= 3 && p.sc < puntuados[0].sc * 0.3) break;
    const c = porNota.get(p.d.n.rel) || 0;
    if (c >= 2) continue;
    p.mejor = p.mejor || mejorParte(p.d, idfs);
    const frase = p.mejor.peso ? tokens(p.mejor.linea).filter((t) => !/\d/.test(t)).join(' ') : p.d.s.texto ? '' : p.d.s.titulo.split('>').pop();
    const igual = frase && porFrase.get(frase);
    if (igual) {
      igual.repite = (igual.repite || 0) + 1;
      continue;
    }
    if (elegidos.length >= limite) break;
    if (frase) porFrase.set(frase, p);
    porNota.set(p.d.n.rel, c + 1);
    elegidos.push(p);
  }
  const semantica = sim || significado() ? '' : ' (Búsqueda solo por palabras: la de significado no está disponible ahora.)';
  const ilegibles = avisoSinLeer(idx, 3);
  if (!elegidos.length) {
    const nada = `${tareas ? `${tareas.L.join('\n')}\n` : ''}Sin resultados para "${consulta}". Prueba con sinónimos o menos palabras.${semantica}${ilegibles && ` Ojo: ${ilegibles} Si puede estar ahí, ábrelo o díselo a la persona.`}`;
    medir('buscar', consulta, nada.length); // también costó, y no ahorró nada
    return nada;
  }
  const L = [`${elegidos.length} sección(es) de ${idx.notas.length} notas, por ${sim || significado() ? 'palabras y significado' : 'palabras'}. Léelas con \`seccion\` si el fragmento no basta.`];
  const bloques = elegidos.map((p, i) => {
    const { d } = p;
    if (!i) p.mejor = mejorParte(d, idfs, 520); // la primera casi siempre trae la respuesta: se muestra más de ella
    const res = d.n.fm.resumen ? ` — ${d.n.fm.resumen.length > 300 ? `${d.n.fm.resumen.slice(0, 300)}…` : d.n.fm.resumen}` : '';
    return { n: d.n, t: `■ ${d.n.rel}${d.n.doc ? '' : `:${p.mejor.s.linea}`} · ${p.mejor.s.titulo}${res}\n  ${p.mejor.fragmento || '(solo el título)'}${p.repite ? ` (${p.repite} más con la misma frase)` : ''}` };
  });
  const principal = elegidos[0].d.n;
  const entera = convieneEntera(principal, bloques.reduce((x, y) => x + (y.n === principal ? y.t.length : 0), 0));
  L.push(...bloques.filter((x) => !entera || x.n !== principal).map((x) => x.t));
  // Decir qué falta evita la peor respuesta: "no está en tus notas" cuando la nota lo llama de otra forma
  const palabras = [...new Set(String(consulta).toLowerCase().normalize('NFC').split(/[^\p{L}\p{N}+#]+/u))].filter((w) => tokens(w).length);
  const calzo = (w) => (cercanas.get(tokens(w)[0]) || []).filter((x) => x[1] >= 0.3).slice(0, 3).map((x) => x[0]);
  const ausentes = palabras.filter((w) => !post.has(tokens(w)[0]) && !calzo(w).length);
  const otras = palabras.filter((w) => !post.has(tokens(w)[0]) && calzo(w).length);
  if (otras.length) L.push(`Calzó por significado: ${otras.slice(0, 5).map((w) => `${w} ≈ ${calzo(w).join(', ')}`).join(' · ')}.`);
  const junta = Math.max(
    ...elegidos.map((p) => {
      const suyas = new Set(tokens(`${p.d.n.rel} ${p.mejor.s.titulo} ${p.mejor.s.texto}`));
      return q.filter((t) => suyas.has(t)).length;
    })
  );
  if (ausentes.length) L.push(`Ninguna nota usa: ${ausentes.join(', ')}. Si la respuesta no está arriba, busca otra vez con sinónimos o palabras más concretas (nombres, oficios, objetos) antes de decir que no existe.${ilegibles && ` Además, ${ilegibles}`}`);
  else if (!otras.length && junta < q.length) L.push('Ningún resultado reúne todas las palabras. Si la respuesta no está arriba, busca otra vez con sinónimos o palabras más concretas antes de decir que no existe.');
  const salida = `${entera && `${entera}\n\nEn otras notas:\n`}${recortar([...(tareas ? tareas.L : []), ...L].join('\n'))}`;
  const tocados = [...porNota.keys()];
  medir('buscar', consulta, salida.length, tocados.map((rel) => idx.notas.find((n) => n.rel === rel)).filter(Boolean));
  return salida;
}
/** Las secciones que calzan con un título: el completo, su último nivel, cómo termina o una parte de él; lo primero que resulte. */
function seccionesLlamadas(n, titulo) {
  const t = sinAcentos(titulo).trim();
  const deParte = /\(parte \d+\)$/.test(t);
  const xs = n.secciones.filter((s) => deParte || !(s.parte > 1)).map((s) => [sinAcentos(s.titulo), s]);
  for (const calza of [(x) => x === t, (x) => x.endsWith(` > ${t}`), (x) => x.endsWith(t), (x) => x.includes(t)]) {
    const si = xs.filter(([x]) => calza(x)).map(([, s]) => s);
    if (si.length) return si;
  }
  return [];
}
function seccion(ref, titulo) {
  const idx = cargarIndice();
  const n = conSuTexto(idx, buscarNota(idx, ref), titulo);
  if (!n) return noEncuentro(idx, ref);
  if (n.privada) return `"${n.rel}" es privada: no sale de la bóveda.`;
  const linea = lineaDe(ref);
  const calzan = titulo ? seccionesLlamadas(n, titulo) : linea ? n.secciones.filter((x) => x.linea <= linea).slice(-1) : [];
  if (!titulo && !calzan.length) return esqueleto(ref);
  // La que tiene esa línea; si no, la de más afuera: "Decisiones" es la del proyecto, no la que está dentro de "Pagos"
  const hondo = (x) => x.titulo.split(' > ').length;
  const s = (linea && calzan.filter((x) => x.linea <= linea).pop()) || calzan.reduce((a, b) => (a && hondo(a) <= hondo(b) ? a : b), undefined);
  if (!s) return recortar(`${aviso(n)}"${n.rel}" no tiene una sección "${titulo}". ${n.secciones.length ? `${n.fotos && sinLeer(n, idx) ? `Tiene ${sinLeer(n, idx)}. Se leen ${comoLeerlo(n.rel)}. ` : ''}Sus secciones:\n${conPartes(n).map((x) => `- ${x.titulo}${n.doc ? '' : ` (línea ${x.linea})`}`).join('\n')}` : sinLeer(n, idx) ? `No se pudo leer: ${sinLeer(n, idx)}.${n.fotos ? ` Se lee ${comoLeerlo(n.rel)}.` : ''}` : 'No tiene texto propio.'}\nPara ver qué notas contiene o enlaza, usa \`vecinos\` o \`explorar\`.`);
  // Lo que no va en la respuesta se dice: un agente que no lo sabe cree que leyó todo
  const sigue = n.secciones[n.secciones.indexOf(s) + 1];
  const partes = conPartes(n).filter((x) => x.linea <= s.linea).pop()?.partes;
  const dentro = n.doc ? [] : conPartes(n).filter((x) => x.titulo.startsWith(`${s.titulo} > `)).map((x) => `"${x.titulo.slice(s.titulo.length + 3)}"`);
  const otras = calzan.filter((x) => x !== s && !linea).map((x) => `"${x.titulo}"${n.doc ? '' : ` en ${path.basename(n.rel)}:${x.linea}`}`);
  const pie = [
    sigue && sigue.parte > 1 && `(Parte ${s.parte || 1} de ${partes}. Sigue en "${sigue.titulo}".)`,
    otras.length && `(También calza con: ${enumerar(otras)}.)`,
    dentro.length && `(Dentro tiene: ${enumerar(dentro)}.)`,
  ].filter(Boolean).map((x) => `\n\n${x}`).join('');
  const suya = `${aviso(n)}${n.rel}${n.doc ? '' : `:${s.linea}`} · ${s.titulo}\n\n${s.texto || '(solo el título: no tiene texto debajo)'}${pie}`;
  const entera = convieneEntera(n, suya.length);
  const salida = entera ? `${aviso(n)}${entera}` : suya;
  medir('seccion', `${n.rel} > ${titulo || s.titulo}`, salida.length, [n]);
  return salida;
}
/** "a", "b" y 40 más: los que quepan. */
function enumerar(xs, max = 400) {
  let k = 1;
  for (let largo = xs[0].length; k < xs.length && (largo += xs[k].length + 2) <= max; ) k++;
  return `${xs.slice(0, k).join(', ')}${xs.length > k ? ` y ${xs.length - k} más` : ''}`;
}
/** Las secciones de una nota sin repetir las que van en partes: [{ titulo, linea, largo, partes }]. */
function conPartes(n) {
  const out = [];
  for (const s of n.secciones) {
    if (s.parte > 1 && out.length) (out[out.length - 1].largo += s.texto.length), (out[out.length - 1].partes = s.parte);
    else out.push({ titulo: s.titulo, linea: s.linea, largo: s.texto.length, partes: 1 });
  }
  return out;
}
function esqueleto(ref) {
  const idx = cargarIndice();
  const n = conSuTexto(idx, buscarNota(idx, ref));
  if (!n) return noEncuentro(idx, ref);
  if (n.privada) return `"${n.rel}" es privada: no sale de la bóveda.`;
  const fm = propiedadesDe(n);
  const L = [`${aviso(n)}${n.rel} (${n.bytes} bytes, ~${tok(n.largo || n.bytes)} tokens si la abrieras entera)${n.omitida ? ` · No se pudo leer: ${n.omitida}.${n.fotos ? ` Se lee ${comoLeerlo(n.rel)}.` : ''}` : n.cortada ? ` · Es muy largo: solo leí los primeros ${MAX_TEXTO / 1e6} millones de caracteres.` : !n.fotos ? '' : sinLeer(n, idx) ? ` · Tiene ${sinLeer(n, idx)}. Se leen ${comoLeerlo(n.rel)}.` : ` · Las páginas ${rangos(n.fotos)} están escaneadas: su texto está en ${idx.leidos.get(deMedio(n.rel, n.bytes)).rel}.`}`, ...fm.map((x) => `  ${x}`), 'Secciones:', ...conPartes(n).map((s) => `- ${s.titulo} (${n.doc ? '' : `línea ${s.linea}, `}${s.largo ? `${s.largo} caracteres${s.partes > 1 ? ` en ${s.partes} partes` : ''}` : 'solo el título'})`)];
  // Las páginas que cuelgan de esta (padre: [[esta]]) se ven en Obsidian con un bloque base, que es código y no se indexa
  // Se muestran dos niveles, como un árbol de carpetas: área → colección → asignaturas
  const porPadre = new Map();
  for (const x of idx.notas) {
    if (!x.fm.padre) continue;
    const p = sinAcentos(x.fm.padre.split('/').pop());
    if (!porPadre.has(p)) porPadre.set(p, []);
    porPadre.get(p).push(x);
  }
  const base = (x) => path.basename(x.rel, '.md');
  const hijas = (porPadre.get(sinAcentos(base(n))) || []).filter((x) => x.rel !== n.rel);
  if (hijas.length) {
    L.push(`Páginas dentro (${hijas.length}):`);
    for (const h of hijas.slice(0, 30)) {
      const nietas = (porPadre.get(sinAcentos(base(h))) || []).filter((x) => x.rel !== h.rel && x.rel !== n.rel);
      L.push(`- ${base(h)}${h.fm.clase ? ` (${h.fm.clase})` : ''}${nietas.length ? `, contiene: ${nietas.slice(0, 12).map(base).join(', ')}${nietas.length > 12 ? `, … y ${nietas.length - 12} más` : ''}` : ''}`);
    }
    if (hijas.length > 30) L.push(`… y ${hijas.length - 30} más.`);
  }
  if (n.enlaces.length) L.push(`Enlaza a ${n.enlaces.length} nota(s); usa \`vecinos\` para verlas con su resumen.`);
  const salida = recortar(L.join('\n'));
  medir('esqueleto', n.rel, salida.length, [n]);
  return salida;
}
/** Solo cuentan las notas que de verdad aparecen en la respuesta: no las privadas ni las que cortó el presupuesto. */
const mostradas = (notas, salida) => [...new Set(notas)].filter((x) => !x.privada && salida.includes(`- ${x.rel}`));
function vecinos(ref, limite = 40) {
  const idx = cargarIndice();
  const n = buscarNota(idx, ref);
  if (!n) return noEncuentro(idx, ref);
  if (n.privada) return `"${n.rel}" es privada: no sale de la bóveda.`;
  const nombre = sinAcentos(path.basename(n.rel, '.md'));
  const linea = (x, alt) => (x ? (x.privada ? `- ${path.basename(x.rel, '.md')} (privada)` : `- ${x.rel}${x.fm.resumen ? ` — ${x.fm.resumen}` : x.fm.clase ? ` (${x.fm.clase})` : ''}`) : `- ${alt} (no existe todavía)`);
  const salen = n.enlaces.slice(0, limite).map((e) => linea(idx.porNombre.get(sinAcentos(e)), e));
  const entran = idx.notas.filter((x) => x.rel !== n.rel && x.enlaces.some((e) => sinAcentos(e) === nombre));
  const L = [`${aviso(n)}Vecinos de ${n.rel}`, `Enlaza a (${n.enlaces.length}):`, ...salen, `La enlazan (${entran.length}):`, ...entran.slice(0, limite).map((x) => linea(x))];
  if (entran.length > limite) L.push(`… y ${entran.length - limite} más.`);
  const salida = recortar(L.join('\n'));
  const vec = [...entran, ...n.enlaces.map((e) => idx.porNombre.get(sinAcentos(e))).filter(Boolean)];
  medir('vecinos', n.rel, salida.length, mostradas(vec, salida));
  return salida;
}
// ───────────── Recorrer el grafo con presupuesto (sin abrir notas) ─────────────
let GRAFO = null;
function grafo(idx) {
  if (GRAFO && GRAFO.stamp === idx.stamp && GRAFO.n === idx.notas.length) return GRAFO.ady;
  const ady = new Map(idx.notas.map((n) => [n.rel, new Set()]));
  for (const n of idx.notas) {
    for (const e of n.enlaces) {
      const t = idx.porNombre.get(sinAcentos(e));
      if (!t || t === n) continue;
      ady.get(n.rel).add(t.rel);
      ady.get(t.rel).add(n.rel);
    }
  }
  GRAFO = { stamp: idx.stamp, n: idx.notas.length, ady };
  return ady;
}
/** Hasta 3 saltos desde una nota, cada una con su resumen; lo más conectado primero, y corta al presupuesto. */
function explorar(ref, profundidad = 2) {
  const idx = cargarIndice();
  const n = buscarNota(idx, ref);
  if (!n) return noEncuentro(idx, ref);
  if (n.privada) return `"${n.rel}" es privada: no sale de la bóveda.`;
  const ady = grafo(idx);
  const prof = Math.max(1, Math.min(Number(profundidad) || 2, 3));
  const porRel = new Map(idx.notas.map((x) => [x.rel, x]));
  const visto = new Map([[n.rel, 0]]);
  let frente = [n.rel];
  // Las notas muy conectadas (guías, paneles, índices) enlazan a casi todo: se muestran, pero no se recorre a través de
  // ellas, para que el presupuesto se gaste en lo cercano al tema y no en todo el vault
  const grados = [...ady.values()].map((s) => s.size).sort((a, b2) => a - b2);
  const umbral = Math.max(8, grados[Math.floor(grados.length * 0.95)] || 8);
  const nucleo = (r) => r !== n.rel && (ady.get(r)?.size || 0) > umbral;
  for (let d = 1; d <= prof; d++) {
    const sig = [];
    for (const r of frente) {
      if (nucleo(r)) continue;
      for (const v of ady.get(r) || []) if (!visto.has(v)) (visto.set(v, d), sig.push(v));
    }
    frente = sig;
  }
  const L = [`${aviso(n)}Alrededor de ${n.rel} (hasta ${prof} salto${prof > 1 ? 's' : ''}):`];
  for (let d = 1; d <= prof; d++) {
    const anillo = [...visto.entries()].filter(([, x]) => x === d).map(([r]) => porRel.get(r)).filter((x) => x && !x.privada);
    if (!anillo.length) continue;
    anillo.sort((a, b2) => (ady.get(b2.rel)?.size || 0) - (ady.get(a.rel)?.size || 0));
    L.push(`${d} salto${d > 1 ? 's' : ''} (${anillo.length}):`);
    for (const x of anillo) L.push(`- ${x.rel}${x.fm.resumen ? ` — ${x.fm.resumen}` : ''} · ${ady.get(x.rel)?.size || 0} enlaces${nucleo(x.rel) ? ' (nota central: no se recorre a través de ella)' : ''}`);
  }
  const salida = recortar(L.join('\n'));
  const tocadas = [...visto.keys()].map((r) => porRel.get(r)).filter(Boolean);
  medir('explorar', `${n.rel} ×${prof}`, salida.length, mostradas(tocadas, salida));
  return salida;
}
/** El camino más corto entre dos notas: cómo se conectan dos ideas. */
function camino(a, b) {
  const idx = cargarIndice();
  const na = buscarNota(idx, a);
  const nb = buscarNota(idx, b);
  if (!na || !nb) return `No encuentro ${!na ? `"${a}"` : `"${b}"`}.`;
  if (na.privada || nb.privada) return 'Una de las notas es privada: no sale de la bóveda.';
  const ady = grafo(idx);
  const previo = new Map([[na.rel, null]]);
  const cola = [na.rel];
  while (cola.length && !previo.has(nb.rel)) {
    const r = cola.shift();
    for (const v of ady.get(r) || []) if (!previo.has(v)) (previo.set(v, r), cola.push(v));
  }
  if (!previo.has(nb.rel)) return `No hay un camino de enlaces entre "${na.rel}" y "${nb.rel}".`;
  const ruta = [];
  for (let r = nb.rel; r; r = previo.get(r)) ruta.unshift(r);
  const porRel = new Map(idx.notas.map((x) => [x.rel, x]));
  const salida = recortar([`Camino de ${ruta.length - 1} salto(s):`, ...ruta.map((r, i) => `${i ? '→ ' : '  '}${r}${porRel.get(r)?.fm.resumen ? ` — ${porRel.get(r).fm.resumen}` : ''}`)].join('\n'));
  medir('camino', `${na.rel} → ${nb.rel}`, salida.length, ruta.map((r) => porRel.get(r)).filter((x) => x && !x.privada));
  return salida;
}

// ───────────── Imágenes: la IA mira una vez, escribe qué muestra y desde entonces se encuentra por texto ─────────────
const IMAGENES = '13 Wiki/Imágenes.md';
const ES_IMAGEN = /\.(png|jpe?g|webp|gif)$/i;
/** Las imágenes del vault con las notas que las usan. Las de notas privadas ni se nombran. */
function imagenesDelVault() {
  // .ignore aparta las imágenes por su extensión; las carpetas que aparta (portadas) se respetan
  const rutas = listarNotas((n) => ES_IMAGEN.test(n), reglasIgnorar().filter((r) => !r.startsWith('*.')));
  const idx = cargarIndice();
  const usadas = new Map();
  const privadas = tanPrivados(rutas, idx.notas);
  const cuales = buscadorDeArchivos(rutas);
  for (const n of idx.notas) {
    if (n.doc || n.privada || n.rel === IMAGENES) continue;
    let txt = '';
    try {
      txt = fs.readFileSync(path.join(RAIZ, n.rel), 'utf8');
    } catch (e) {
      continue;
    }
    for (const k of cuales(archivosNombrados(txt))) (usadas.get(k) || usadas.set(k, []).get(k)).push(path.basename(n.rel, '.md'));
  }
  const visibles = rutas.filter((x) => !privadas.has(sinAcentos(path.basename(x))));
  return { visibles, usadas, hay: rutas.length };
}
const huellaDe = (rel) => require('crypto').createHash('sha1').update(fs.readFileSync(path.join(RAIZ, rel))).digest('hex').slice(0, 10);
const paginaImagenes = () => {
  try {
    return fs.readFileSync(path.join(RAIZ, IMAGENES), 'utf8');
  } catch (e) {
    return '';
  }
};
function imagenes() {
  const { visibles, usadas } = imagenesDelVault();
  const pag = paginaImagenes();
  const faltan = [];
  for (const x of visibles) {
    const m = pag.match(new RegExp(`%%imagen ([0-9a-f]+) ${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}%%`));
    if (!m || m[1] !== huellaDe(x)) faltan.push(`- ${x}${m ? ' (cambió desde que se describió)' : ''}${(usadas.get(sinAcentos(path.basename(x))) || []).length ? ` · en ${[...new Set(usadas.get(sinAcentos(path.basename(x))))].slice(0, 3).join(', ')}` : ''}`);
  }
  const pdf = escaneados().filter((x) => x.faltan.length);
  const tambien = pdf.length ? `\n${pdf.length} PDF escaneado(s) sin leer (con transcribir "<archivo>", sin gastar tokens):\n${listaPdf(pdf)}` : '';
  if (!faltan.length) return (visibles.length ? `Las ${visibles.length} imágenes ya tienen descripción. Se encuentran con buscar.` : 'No hay imágenes que describir.') + tambien;
  return `${faltan.length} imagen(es) sin describir. Abre cada una, y guarda qué muestra y el texto que contiene: describir "<imagen>" "…"\n${faltan.slice(0, 25).join('\n')}${faltan.length > 25 ? `\n(y ${faltan.length - 25} más)` : ''}${tambien}`;
}
function describir(ref, texto, pagina) {
  if (ES_PDF.test(String(ref || '').trim().replace(/\]\]$/, ''))) return describirPdf(ref, texto, pagina);
  const t = String(texto || '').replace(/%%/g, '').replace(/^\s*#+\s*/gm, '').trim();
  if (t.length < 15) throw new Error('Escribe qué muestra la imagen y el texto que contiene.');
  const { visibles } = imagenesDelVault();
  const r = String(ref || '').trim().replace(/^!?\[\[|\]\]$/g, '').replace(/\\/g, '/');
  const cual = visibles.filter((x) => x === r || sinAcentos(path.basename(x)) === sinAcentos(r));
  if (!cual.length) throw new Error(`No encuentro la imagen "${r}", o pertenece a una nota privada.`);
  if (cual.length > 1) throw new Error(`Hay varias con ese nombre: ${cual.join(', ')}. Usa la ruta.`);
  const x = cual[0];
  const pag = paginaImagenes() || `---\ntipo: wiki\nclase: tema\nresumen: Qué muestra cada imagen del vault, para encontrarlas por texto\n---\n# Imágenes\n`;
  const nueva = `## ${path.basename(x)}\n%%imagen ${huellaDe(x)} ${x}%%\n![[${x}]]\n${t.slice(0, 3000)}\n`;
  const partes = pag.split(/^(?=## )/m);
  const i = partes.findIndex((p) => p.includes(` ${x}%%`));
  if (i > -1) {
    if (/^revisado:\s*(true|sí|si)\s*$/im.test(partes[0])) throw new Error('La página de imágenes está revisada por la persona: solo se pueden agregar imágenes nuevas.');
    partes[i] = `${nueva}\n`;
  } else partes.push(`${partes[partes.length - 1].endsWith('\n\n') ? '' : '\n'}${nueva}`);
  const abs = path.join(RAIZ, IMAGENES);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(`${abs}.tmp`, partes.join(''));
  fs.renameSync(`${abs}.tmp`, abs);
  return `Guardado en ${IMAGENES}. Desde ahora "${path.basename(x)}" se encuentra con buscar.`;
}
// ───────────── PDF escaneados: los lee el equipo una vez, sin gastar tokens, y desde entonces se encuentran por texto, con la página ──────────
const ES_PDF = /\.pdf$/i;
const TIEMPO_LEER = Number(process.env.RAIZ_BOVEDA_LEER || 90); // segundos por vez: un agente corta un comando a los dos minutos. Lo leído queda guardado y la próxima vez sigue
/** Los PDF del vault con páginas escaneadas y las que faltan por leer. Los de notas privadas ni se nombran. */
function escaneados() {
  const idx = cargarIndice();
  return idx.notas.filter((n) => n.fotos && !n.privada).map((n) => ({ n, rel: n.rel, faltan: porTranscribir(n, idx) }));
}
const listaPdf = (xs) => `${xs.slice(0, 25).map((x) => `- ${x.rel} (${x.faltan.length} página${x.faltan.length > 1 ? 's' : ''})`).join('\n')}${xs.length > 25 ? `\n(y ${xs.length - 25} más)` : ''}`;
// Windows trae un lector de PDF y uno de texto en imágenes. Entran por el entorno la ruta y las páginas; sale una línea por página, en base64
// para que ninguna tilde dependa de la consola. Sin comillas dobles, que se pierden al pasar por la línea de comandos
const LECTOR_WINDOWS = `
$ErrorActionPreference = 'Stop'
$fin = (Get-Date).AddSeconds([int]$env:RAIZ_SEGUNDOS)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$tareas = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$conValor = $tareas | Where-Object { $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*1' } | Select-Object -First 1
$sinValor = $tareas | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1
function Termina($t) { try { $t.Wait() } catch { throw $_.Exception.GetBaseException().Message } }
function Espera($x, $tipo) { $t = $conValor.MakeGenericMethod($tipo).Invoke($null, @($x)); Termina $t; $t.Result }
$motor = [Windows.Media.Ocr.OcrEngine]
if ($env:RAIZ_IDIOMA) { $ocr = $motor::TryCreateFromLanguage([Windows.Globalization.Language]::new($env:RAIZ_IDIOMA)) } else { $ocr = $motor::TryCreateFromUserProfileLanguages() }
if (-not $ocr) { 'SIN IDIOMA'; exit 3 }
$archivo = Espera ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:RAIZ_PDF)) ([Windows.Storage.StorageFile])
$pdf = Espera ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($archivo)) ([Windows.Data.Pdf.PdfDocument])
foreach ($n in $env:RAIZ_PAGINAS.Split(',')) {
  $p = $pdf.GetPage([uint32]$n - 1)
  $s = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  $o = New-Object Windows.Data.Pdf.PdfPageRenderOptions
  $k = [Math]::Min([double]$env:RAIZ_LARGO, [double]$motor::MaxImageDimension) / [Math]::Max([double]$p.Size.Width, [double]$p.Size.Height)
  $o.DestinationWidth = [uint32]($p.Size.Width * $k)
  $o.DestinationHeight = [uint32]($p.Size.Height * $k)
  Termina ($sinValor.Invoke($null, @($p.RenderToStreamAsync($s, $o))))
  $d = Espera ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $b = Espera ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $r = Espera ($ocr.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])
  $t = ($r.Lines | ForEach-Object { $_.Text }) -join [char]10
  $n + ' ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t))
  $p.Dispose(); $s.Dispose()
  if ((Get-Date) -gt $fin) { break }
}`;
const IDIOMAS = { es: 'spa', en: 'eng', pt: 'por', fr: 'fra', it: 'ita', de: 'deu', ca: 'cat' };
const LARGO_FOTO = 3500; // píxeles del lado más largo: una hoja carta queda a 300 por pulgada y un afiche no llena la memoria
/** { textos: Map(página → texto), con } de las páginas que alcanzó a leer, con lo que trae Windows o con Tesseract. Nada sale del equipo. */
async function leerFotos(abs, paginas, idioma, segundos = TIEMPO_LEER) {
  const os = require('os');
  const correr = (p, args, { env, espera = segundos + 60 } = {}) =>
    new Promise((listo) => {
      require('child_process').execFile(p, args, { encoding: 'utf8', maxBuffer: 1e8, windowsHide: true, timeout: espera * 1000, env: { ...process.env, ...env } }, (error, stdout, stderr) => listo({ error, stdout, stderr }));
    });
  const porque = (r) => corto(String(r.stderr || r.stdout || (r.error && r.error.message) || '').trim().split('\n')[0], 200) || 'sin detalle';
  const textos = new Map();
  if (process.platform === 'win32' && !process.env.RAIZ_TESSERACT) {
    const r = await correr(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', LECTOR_WINDOWS], { env: { RAIZ_PDF: abs, RAIZ_PAGINAS: paginas.join(','), RAIZ_IDIOMA: idioma || '', RAIZ_SEGUNDOS: String(segundos), RAIZ_LARGO: String(LARGO_FOTO) } });
    for (const m of r.stdout.matchAll(/^(\d+) (\S*)\r?$/gm)) textos.set(Number(m[1]), Buffer.from(m[2], 'base64').toString('utf8'));
    if (/SIN IDIOMA/.test(r.stdout)) throw new Error(`A Windows le falta el idioma${idioma ? ` "${idioma}"` : ''} para leer imágenes: Configuración > Hora e idioma > Idioma > Agregar un idioma, con "Reconocimiento óptico de caracteres".`);
    if (!textos.size) throw new Error(`El lector de Windows no pudo con el archivo: ${porque(r)}.`);
    return { textos, con: 'el lector de Windows' };
  }
  const tesseract = process.env.RAIZ_TESSERACT || 'tesseract';
  const instalar = 'Falta un programa que lea imágenes en tu equipo sin subir nada. Instálalo una vez: `brew install tesseract tesseract-lang poppler` en Mac, `sudo apt install tesseract-ocr tesseract-ocr-spa poppler-utils` en Linux.';
  const l = await correr(tesseract, ['--list-langs']);
  if (l.error) throw new Error(instalar);
  const hay = new Set(`${l.stdout}\n${l.stderr}`.split(/\s+/));
  const pide = idioma ? [IDIOMAS[idioma] || idioma] : ['spa', 'eng'];
  const lenguas = pide.filter((x) => hay.has(x));
  if (!lenguas.length) throw new Error(`Tesseract no tiene el idioma "${pide[0]}": \`brew install tesseract-lang\` en Mac, \`sudo apt install tesseract-ocr-${pide[0]}\` en Linux.`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'boveda-pdf-'));
  const fin = Date.now() + segundos * 1000;
  const cola = [...paginas];
  let fallo = '';
  const lector = async () => {
    // Al menos una página cada vez: si no, con poco tiempo no se avanzaría nunca
    for (let p; !fallo && (p = cola.shift()); ) {
      const foto = path.join(dir, String(p));
      const a = await correr(process.env.RAIZ_PDFTOPPM || 'pdftoppm', ['-scale-to', String(LARGO_FOTO), '-gray', '-png', '-singlefile', '-f', String(p), '-l', String(p), abs, foto], { espera: 40 });
      // Un hilo por página: con varias a la vez, los de Tesseract se estorban y tarda diez veces más
      const b = a.error ? a : await correr(tesseract, [`${foto}.png`, '-', '-l', lenguas.join('+')], { espera: 40, env: { OMP_THREAD_LIMIT: '1' } });
      if (!b.error) textos.set(p, b.stdout);
      else if (b.error.killed) textos.set(p, ''); // una foto con miles de puntos: se dice que no se entiende, y se sigue con las demás
      else fallo = b.error.code === 'ENOENT' ? instalar : `No se pudo leer la página ${p}: ${porque(b)}.`;
      fs.rmSync(`${foto}.png`, { force: true });
      if (Date.now() > fin) break;
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.max(1, Math.min(4, os.cpus().length - 1)) }, lector));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (!textos.size) throw new Error(fallo);
  return { textos, con: 'Tesseract' };
}
/** El texto de una página listo para una nota: sin nada que Obsidian tome por un título, un comentario o un bloque de código. */
const textoPagina = (t) =>
  enParrafos(sinCortes(String(t || '')
    .replace(/[\u0000-\u0008\u000b-\u001f\ufffd]/g, '')
    .replace(/%%/g, ''))
    .split('\n')
    .map((l) => l.replace(/^\s*(?:#+\s*|`{3,}|~{3,})/, '').trim())
    .filter((l) => /[\p{L}\p{N}]/u.test(l))
    .join('\n')
    .slice(0, 20000)
    .normalize('NFC'));
/** Casi nada parece una palabra: una foto, letra a mano, una página girada o en blanco. */
function noSeLee(t) {
  const xs = t.split(/\s+/).filter(Boolean);
  return xs.filter((x) => /^\P{L}{0,2}\p{L}{3,}\P{L}{0,2}$/u.test(x)).length < Math.max(5, xs.length * 0.3);
}
/** Guarda el texto de esas páginas, cada una en su sección. Lo demás que haya en la nota no se toca, salvo lo leído de una versión anterior del archivo. */
function guardarPaginas(n, paginas, con, desdeCero) {
  const nombre = path.basename(n.rel);
  const marca = `%%pdf ${n.bytes} ${n.rel}%%`;
  const idx = cargarIndice();
  const vivos = new Set(idx.notas.flatMap((x) => (x.doc ? [deMedio(x.rel, x.bytes)] : [])));
  // La nota que quedó de un archivo que ya no está se aprovecha: es una versión anterior de este, u otro que borraste
  const libre = (r) => {
    const x = idx.notas.find((y) => y.rel === r);
    return x ? x.medio && x.medio.bytes && !x.medio.de.some((y) => vivos.has(deMedio(y, x.medio.bytes))) : !fs.existsSync(path.join(RAIZ, r));
  };
  // Dos archivos con el mismo nombre en carpetas distintas: el segundo lleva la suya
  const nombres = [notaDeAudio(n.rel), notaDeAudio(n.rel).replace(/\)\.md$/, `, ${path.basename(path.dirname(n.rel))}).md`)];
  const rel = (idx.leidos.get(deMedio(n.rel, n.bytes)) || {}).rel || nombres.find(libre);
  if (!rel) throw new Error(`${nombres[1]} ya existe y es de otro archivo.`);
  const abs = path.join(RAIZ, rel);
  const previa = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n') : '';
  if (/^revisado:\s*(true|sí|si)\s*$/im.test(previa)) throw new Error(`${rel} está revisada por la persona: no la cambio.`);
  const inicio = `---\ntipo: transcripcion\nresumen: ${JSON.stringify(`Texto de ${nombre}, que está escaneado`)}\n---\n# ${nombre}\n${marca}\n[[${n.rel}]]\nLeído con ${con}: puede tener errores en nombres y cifras.\n\n`;
  const numero = (x) => Number((x.match(/^## Página (\d+)\s*$/m) || [])[1]);
  let partes = previa ? previa.split(/^(?=## )/m) : [inicio];
  const otro = previa && Number(previa.match(/^%%pdf (\d+)/m)[1]) !== n.bytes;
  if ((otro || desdeCero) && partes.some(numero)) {
    // Puede ser el único texto que quedaba de un archivo borrado: va a la papelera de Obsidian, no se pierde
    let copia = '';
    for (let i = 1; !copia || fs.existsSync(copia); i++) copia = path.join(RAIZ, '.trash', path.basename(rel).replace(/\.md$/, i > 1 ? ` ${i}.md` : '.md'));
    fs.mkdirSync(path.dirname(copia), { recursive: true });
    fs.copyFileSync(abs, copia);
    partes = partes.filter((x) => !numero(x));
  }
  if (previa) partes[0] = partes[0].replace(/^%%pdf .+%%\s*$/m, () => marca).replace(/^\[\[.+\]\]$/m, () => `[[${n.rel}]]`);
  for (const [p, t] of [...paginas].sort((a, b) => a[0] - b[0])) {
    const nueva = `## Página ${p}\n${t || '(sin texto)'}\n\n`;
    const i = partes.findIndex((x) => numero(x) === p);
    const j = partes.findIndex((x) => numero(x) > p);
    if (i > -1) partes[i] = nueva;
    else partes.splice(j > -1 ? j : partes.length, 0, nueva);
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(`${abs}.tmp`, partes.map((x) => x.replace(/\n*$/, '\n')).join('\n'));
  fs.renameSync(`${abs}.tmp`, abs);
  return rel;
}
/** El PDF que nombra la persona o el agente, entre los que puede ver. */
function cualPdf(ref) {
  const r = String(ref || '').trim().replace(/^!?\[\[|\]\]$/g, '').replace(/\\/g, '/');
  const xs = cargarIndice().notas.filter((n) => n.doc && ES_PDF.test(n.rel) && !n.privada && (n.rel === r || sinAcentos(path.basename(n.rel)) === sinAcentos(r)));
  const n = xs.find((x) => x.rel === r) || xs[0];
  if (!n) throw new Error(`No encuentro "${r}" en el vault, o pertenece a una nota privada.`);
  if (xs.length > 1 && n.rel !== r) throw new Error(`Hay varios con ese nombre: ${xs.map((x) => x.rel).join(', ')}. Usa la ruta.`);
  return n;
}
async function transcribirPdf(ref, { idioma, rehacer } = {}) {
  const n = cualPdf(ref);
  const nombre = path.basename(n.rel);
  if (!n.fotos) throw new Error(n.omitida ? `${n.rel}: ${n.omitida}.` : `${n.rel} ya tiene texto: buscar lo encuentra.`);
  if (!/^[\w-]*$/.test(String(idioma || ''))) throw new Error('Idioma no válido.');
  const paginas = rehacer ? n.fotos : porTranscribir(n, cargarIndice());
  if (!paginas.length) return `Ya está leído: ${(cargarIndice().leidos.get(deMedio(n.rel, n.bytes)) || {}).rel}. Para repetirlo: --rehacer.`;
  const mirar = (p) => `describir "${nombre}" --pagina ${p} "el texto, tal cual"`;
  let leido;
  try {
    leido = await leerFotos(path.join(RAIZ, n.rel), paginas, idioma);
  } catch (e) {
    throw new Error(`${e.message}\nO míralo tú, página por página (${rangos(paginas)}), y guarda lo que dice: ${mirar(paginas[0])}`);
  }
  const textos = new Map([...leido.textos].sort((a, b) => a[0] - b[0]).map(([p, t]) => [p, textoPagina(t)]));
  const rel = guardarPaginas(n, textos, leido.con, rehacer);
  const quedan = paginas.filter((p) => !textos.has(p));
  const malas = [...textos].filter(([, t]) => noSeLee(t)).map(([p]) => p);
  const muestra = [...textos.values()].find((t) => !noSeLee(t)) || '';
  return [
    `Guardado en ${rel}: ${textos.size} página(s), con ${leido.con}. Desde ahora se encuentra con buscar, con la página.`,
    quedan.length && `Falta${quedan.length > 1 ? 'n' : ''} ${quedan.length} de ${n.fotos.length}: repite el comando${rehacer ? ', sin --rehacer,' : ''} para seguir.`,
    muestra && `Empieza: "${corto(muestra.replace(/\s+/g, ' '), 160)}"`,
    malas.length && `Casi sin texto que se entienda: ${malas.length > 1 ? 'páginas' : 'página'} ${rangos(malas)}. Si importa${malas.length > 1 ? 'n' : ''}, mírala${malas.length > 1 ? 's' : ''} tú y guarda lo que dice${malas.length > 1 ? 'n' : ''}: ${mirar(malas[0])}`,
  ].filter(Boolean).join('\n');
}
/** Lo que la IA leyó en una o varias páginas: con --pagina, o con "## Página 3" antes de cada una. */
function describirPdf(ref, texto, pagina) {
  const n = cualPdf(ref);
  const partes = String(texto || '').split(/^#{1,6}[ \t]*Página[ \t]+(\d+)[^\n]*$/gimu);
  const una = Number(pagina) || (n.fotos || []).length === 1 && n.fotos[0];
  const textos = new Map(partes.length > 1 ? partes.slice(1).flatMap((x, i, xs) => (i % 2 ? [] : [[Number(x), textoPagina(xs[i + 1])]])) : una ? [[una, textoPagina(partes[0])]] : []);
  if (!textos.size) throw new Error('¿De qué página? Agrega --pagina 3, o escribe "## Página 3" antes del texto de cada una.');
  if ([...textos.values()].some((t) => t.length < 15)) throw new Error('Escribe el texto de la página, tal cual.');
  const rel = guardarPaginas(n, textos, 'una IA');
  const quedan = (n.fotos || []).filter((p) => !textos.has(p) && porTranscribir(n, cargarIndice()).includes(p));
  return `Guardado en ${rel}. Desde ahora se encuentra con buscar, con la página.${quedan.length ? ` Faltan: ${rangos(quedan)}.` : ''}`;
}
// ───────────── Audio y video: se transcriben una vez en este equipo y desde entonces se encuentran por texto, con el minuto ──────────
const TRANSCRIPCIONES = '13 Wiki/Transcripciones';
const ES_AUDIO = /\.(mp3|m4a|wav|ogg|opus|flac|aac|webm|mp4|mov|mkv)$/i;
const TRAMO = 120; // segundos por sección
const reloj = (s) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function audiosDelVault() {
  const rutas = listarNotas((n) => ES_AUDIO.test(n), reglasIgnorar().filter((r) => !r.startsWith('*.')));
  const privadas = tanPrivados(rutas, cargarIndice().notas);
  return rutas.filter((x) => !privadas.has(sinAcentos(path.basename(x))));
}
/** Subtítulos .srt o .vtt → [[segundo, texto]] */
function leerSubtitulos(txt) {
  const out = [];
  for (const b of String(txt).replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n{2,}/)) {
    const m = b.match(/(?:(\d+):)?(\d{1,2}):(\d{2})[.,]\d+\s*-->/);
    if (!m) continue;
    const t = b.slice(b.indexOf('\n', m.index) + 1).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (t && (!out.length || out[out.length - 1][1] !== t)) out.push([Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]), t]);
  }
  return out;
}
const notaDeAudio = (rel) => `${TRANSCRIPCIONES}/${path.basename(rel).replace(/\.(\w+)$/, ' ($1)')}.md`;
function transcribir({ audio, modelo, idioma, rehacer } = {}) {
  if (ES_PDF.test(String(audio || '').trim().replace(/\]\]$/, ''))) return transcribirPdf(audio, { idioma, rehacer });
  const todos = audiosDelVault();
  const r = String(audio || '').trim().replace(/^!?\[\[|\]\]$/g, '').replace(/\\/g, '/');
  const hecho = (x) => fs.existsSync(path.join(RAIZ, notaDeAudio(x)));
  if (!r) {
    const faltan = todos.filter((x) => !hecho(x));
    const pdf = escaneados();
    const sinTexto = pdf.filter((x) => x.faltan.length);
    const L = [];
    if (faltan.length) L.push(`${faltan.length} sin transcribir (transcribir "<archivo>"):`, ...faltan.slice(0, 25).map((x) => `- ${x}`), ...(faltan.length > 25 ? [`(y ${faltan.length - 25} más)`] : []));
    if (sinTexto.length) L.push(`${sinTexto.length} PDF escaneado(s) sin leer (transcribir "<archivo>"):`, listaPdf(sinTexto));
    return L.join('\n') || (todos.length || pdf.length ? `Los ${todos.length + pdf.length} archivos con audio o escaneados ya tienen su texto.` : 'No hay audio, video ni PDF escaneados.');
  }
  const cual = todos.filter((x) => x === r || sinAcentos(path.basename(x)) === sinAcentos(r));
  if (!cual.length) throw new Error(`No encuentro "${r}" en el vault, o pertenece a una nota privada.`);
  if (cual.length > 1) throw new Error(`Hay varios con ese nombre: ${cual.join(', ')}. Usa la ruta.`);
  const x = cual[0];
  const rel = notaDeAudio(x);
  const abs = path.join(RAIZ, rel);
  if (fs.existsSync(abs)) {
    const previa = fs.readFileSync(abs, 'utf8');
    if (/^revisado:\s*(true|sí|si)\s*$/im.test(previa)) throw new Error(`${rel} está revisada por la persona: no la reemplazo.`);
    if (!previa.includes(`%%audio ${x}%%`)) throw new Error(`${rel} ya existe y es de otro archivo.`);
    if (!rehacer) return `Ya está en ${rel}. Para repetirla: --rehacer.`;
  }
  const fuente = path.join(RAIZ, x);
  // Si ya hay subtítulos al lado, no hace falta escuchar nada
  let sub = ['.srt', '.vtt'].map((e) => fuente.replace(/\.\w+$/, e)).find((f) => fs.existsSync(f));
  let como = 'los subtítulos que ya tenía';
  let tmp = null;
  try {
    if (!sub) {
      const os = require('os');
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'boveda-audio-'));
      const mod = String(modelo || 'small');
      if (!/^[\w.-]+$/.test(mod) || !/^[\w-]*$/.test(String(idioma || ''))) throw new Error('Modelo o idioma no válido.');
      const res = require('child_process').spawnSync(process.env.RAIZ_WHISPER || 'whisper', [fuente, '--model', mod, '--output_format', 'srt', '--output_dir', tmp, '--verbose', 'False', ...(idioma ? ['--language', String(idioma)] : [])], { encoding: 'utf8', maxBuffer: 1e8, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
      if (res.error) throw new Error('Falta Whisper, el programa que transcribe en tu equipo sin subir nada. Instálalo una vez: `pip install openai-whisper` y ffmpeg. O deja un .srt o .vtt con el mismo nombre junto al archivo.');
      const f = fs.readdirSync(tmp).find((n) => n.endsWith('.srt'));
      if (res.status || !f) throw new Error(`Whisper no pudo con el archivo: ${corto(String(res.stderr || '').trim().split('\n').pop(), 200) || 'sin detalle'}`);
      sub = path.join(tmp, f);
      como = `Whisper (${mod})`;
    }
    const xs = leerSubtitulos(fs.readFileSync(sub, 'utf8'));
    if (!xs.length) throw new Error('No se reconoció ninguna frase.');
    const partes = [];
    for (const [s, t] of xs) {
      const i = Math.floor(s / TRAMO);
      if (!partes.length || partes[partes.length - 1].i !== i) partes.push({ i, l: [] });
      const l = partes[partes.length - 1].l;
      // Las frases cortas se juntan: una marca de tiempo por cada una costaría más que el texto
      if (l.length && l[l.length - 1].length < 220) l[l.length - 1] += ` ${t}`;
      else l.push(`[${reloj(s)}] ${t}`);
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    const nombre = path.basename(x);
    const md = `---\ntipo: transcripcion\nresumen: ${JSON.stringify(`Transcripción de ${nombre}, hasta ${reloj(xs[xs.length - 1][0])}`)}\n---\n# ${nombre}\n%%audio ${x}%%\n![[${x}]]\nTranscrito con ${como}: puede tener errores en nombres y cifras.\n\n${partes.map((p) => `## Minuto ${reloj(p.i * TRAMO)}\n${p.l.join('\n')}`).join('\n\n')}\n`;
    fs.writeFileSync(`${abs}.tmp`, md);
    fs.renameSync(`${abs}.tmp`, abs);
    return `Guardado en ${rel}, hasta ${reloj(xs[xs.length - 1][0])}. Desde ahora se encuentra con buscar, con el minuto.`;
  } finally {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  }
}
// ───────────── Escribir por secciones (solo en 13 Wiki y 14 Proyectos, con respaldo) ─────────────
// Reescribir una página entera para cambiar una línea cuesta muchos tokens de salida. Estas herramientas cambian solo
// lo necesario y protegen lo tuyo: nada fuera de 13 Wiki, nada en Fuentes, y lo que revisaste (revisado: true) solo crece.
const WIKI = '13 Wiki';
const CARPETAS = { resumen: 'Resúmenes', entidad: 'Entidades', concepto: 'Conceptos', tema: 'Temas', respuesta: 'Respuestas' };
const DE_RAIZ = new Set(['Índice.md', 'Registro.md', 'Revisión.md', 'Wiki.md', 'Lecciones.md', 'Reglas.md', 'Imágenes.md'].map((n) => `${WIKI}/${n}`));
const hoy = () => new Date().toISOString().slice(0, 10);
function escribible(rel) {
  const abs = path.resolve(RAIZ, rel);
  const r = path.relative(RAIZ, abs).replace(/\\/g, '/');
  if (!(r.startsWith(WIKI + '/') || r.startsWith(PROYECTOS + '/')) || r.includes('..')) throw new Error('Solo escribo dentro de 13 Wiki y 14 Proyectos: el resto del vault es de la persona.');
  if (r === `${PROYECTOS}/Proyectos.md`) throw new Error('Proyectos.md es el panel: escribe en la nota de cada proyecto.');
  if (/^13 Wiki\/(Fuentes|Datos|Índices)\//.test(r)) throw new Error('Fuentes, Datos e Índices no se editan: las fuentes son de solo lectura y lo demás lo genera Raíz.');
  if (DE_RAIZ.has(r)) throw new Error(r.endsWith('Registro.md') ? 'El Registro solo crece al final: usa `registrar`.' : 'Ese archivo lo genera Raíz. Para el registro usa `registrar`.');
  if (!r.toLowerCase().endsWith('.md')) throw new Error('Solo notas .md.');
  return { abs, rel: r };
}
function respaldar(abs, rel) {
  const dir = path.join(AUX, '.boveda-respaldos');
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(abs, path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')} ${path.basename(rel)}`));
    const todos = fs.readdirSync(dir).sort();
    for (const f of todos.slice(0, Math.max(0, todos.length - 100))) fs.unlinkSync(path.join(dir, f)); // se guardan los últimos 100
  } catch (e) {
    /* sin respaldo no se escribe a ciegas: se avisa abajo */
    return false;
  }
  return true;
}
function guardar(abs, texto, eol = '\n') {
  const tmp = `${abs}.boveda-tmp`;
  fs.writeFileSync(tmp, eol === '\r\n' ? texto.replace(/\r?\n/g, '\r\n') : texto, 'utf8');
  fs.renameSync(tmp, abs); // atómico: Obsidian nunca ve un archivo a medias
}
function conActualizado(txt) {
  const m = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return txt;
  const fm = /^actualizado:.*$/m.test(m[1]) ? m[1].replace(/^actualizado:.*$/m, `actualizado: ${hoy()}`) : `${m[1]}\nactualizado: ${hoy()}`;
  return txt.replace(m[0], `---\n${fm}\n---`);
}
function ponerPropiedad(txt, clave, valor) {
  const m = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const linea = `${clave}: ${JSON.stringify(String(valor))}`;
  if (!m) return `---\n${linea}\n---\n${txt}`;
  const re = new RegExp(`^${clave}:.*$`, 'm');
  return txt.replace(m[0], `---\n${re.test(m[1]) ? m[1].replace(re, linea) : `${m[1]}\n${linea}`}\n---`);
}
/** Los títulos de una nota, cada uno con los que tiene encima. Dentro de código, de %%un comentario%% o de las propiedades no hay títulos. */
function titulosDe(lineas) {
  const out = [];
  const pila = [];
  const desde = /^---\s*$/.test(lineas[0] || '') ? lineas.findIndex((l, i) => i && /^---\s*$/.test(l)) + 1 : 0; // en las propiedades, "# algo" es un comentario
  const clases = clasesDeLinea(lineas.slice(desde));
  lineas.slice(desde).forEach((l, i) => {
    const h = !clases[i] && l.match(/^(#{1,6})\s+(.*)$/);
    if (!h) return;
    const nivel = h[1].length;
    while (pila.length && pila[pila.length - 1].nivel >= nivel) pila.pop();
    const x = { i: desde + i, nivel, visto: limpiarLinea(h[2]), padres: [...pila] };
    pila.push(x);
    out.push(x);
  });
  return out;
}
const TITULO_EXACTO = (x) => sinAcentos(limpiarLinea(x)).replace(/\s*>\s*/g, '>').replace(/\s+/g, ' ').trim();
const TITULO_SUELTO = (x) => TITULO_EXACTO(x).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''); // "📌 Pendientes:" es "Pendientes"
/** "## Semana 2 > Notas" → ['Semana 2', 'Notas']. El nombre de la nota sobra si no es también un título suyo, y "(parte 2)" lo pone `buscar`: no está en la nota. */
function rutaDeTitulo(titulo, titulos, nombre) {
  const esTitulo = (x) => titulos.some((y) => TITULO_EXACTO(y.visto) === TITULO_EXACTO(x));
  const r = String(titulo ?? '').split('>').map((x) => x.replace(/^\s*#+\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!r.length) throw new Error('Falta el título de la sección, así que no cambié nada.');
  const fin = r.length - 1;
  const parte = !esTitulo(r[fin]) && r[fin].match(/^(.+?) \(parte \d+\)$/);
  if (parte) r[fin] = parte[1];
  if (fin && TITULO_EXACTO(r[0]) === TITULO_EXACTO(nombre) && !esTitulo(r[0])) r.shift();
  return Object.assign(r, { parte: !!parte });
}
const nombreCorto = (x) => `"${tituloCorto(x)}"`;
/**
 * La sección donde se va a escribir, por su título exacto: solo o con su ruta ("Semana 2 > Notas", como la da `buscar`).
 * Para escribir no se adivina: si calza con varias se pregunta, en vez de usar la primera. `aMedias` acepta "Decisión" por "Decisiones", si es la única.
 * Con la línea ("Nota.md:45", como la da `buscar`) es la que la contiene.
 */
function ubicarSeccion(lineas, titulos, ruta, linea = 0, aMedias = false) {
  const igual = (a, b) => a === b;
  const contiene = (a, b) => !!b && ` ${a}`.includes(` ${b}`); // desde el comienzo de una palabra
  let hallados = [];
  for (const [norma, delPadre, propio] of aMedias ? [[TITULO_SUELTO, contiene, contiene]] : [TITULO_EXACTO, TITULO_SUELTO].flatMap((f) => [[f, igual, igual], [f, contiene, igual]])) {
    const r = ruta.map(norma);
    const bajo = (x, antes) => {
      let k = 0;
      for (const p of x.padres) if (k < antes.length && delPadre(norma(p.visto), antes[k])) k++;
      return k === antes.length;
    };
    // Un título puede llevar ">" escrito: "Entrada > Salida"
    hallados = titulos.filter((x) => norma(x.visto) && r.some((_, k) => propio(norma(x.visto), r.slice(k).join('>')) && bajo(x, r.slice(0, k))));
    if (hallados.length) break;
  }
  const finDe = (h) => titulos.find((x) => x.i > h.i && x.nivel <= h.nivel)?.i ?? lineas.length;
  const dicha = hallados.filter((x) => x.i < linea && linea <= finDe(x)).slice(-1);
  const hondo = Math.min(...hallados.map((x) => x.padres.length));
  const cerca = dicha.length ? dicha : hallados.filter((x) => x.padres.length === hondo); // "Decisiones" es la del proyecto, no la que está dentro de "Pagos"
  const rutaDe = (x) => [...x.padres, x].map((p) => tituloCorto(p.visto)).join(' > ');
  if (!cerca.length || (aMedias && (cerca.length > 1 || cerca[0].nivel === 1))) return null;
  if (cerca.length > 1) throw new Error(`"${ruta.join(' > ')}" calza con varias secciones: ${enumerar(cerca.map((x) => `"${rutaDe(x)}" en la línea ${x.i + 1}`))}. Llama de nuevo con la ruta completa, o con la línea después del nombre de la nota ("Nota.md:${cerca[1].i + 1}"): no cambié nada.`);
  const h = cerca[0];
  return { inicio: h.i, fin: finDe(h), nivel: h.nivel, titulo: h.visto, ruta: rutaDe(h) };
}
/** Lo que se escribe en una sección: nunca vacío (un parámetro mal escrito llega sin valor) y sin repetir su título, que ya está en la nota. */
function textoDeSeccion(texto, ...titulos) {
  const suyos = titulos.map(TITULO_SUELTO);
  const t = String((Array.isArray(texto) ? texto.join('\n') : texto) ?? '')
    .replace(/^\s*#{1,6}[ \t]+([^\n]*)(?:\n|$)/, (m, x) => (suyos.includes(TITULO_SUELTO(x)) ? '' : m))
    .trimEnd();
  if (!t.trim()) throw new Error('Falta el texto, así que no cambié nada. Si ahí ya no queda nada, escríbelo: "Sin pendientes".');
  return t;
}
function notaEscribible(ref) {
  const idx = cargarIndice();
  const n = buscarNota(idx, ref);
  if (!n) throw new Error(`${noEncuentro(idx, ref)}\nPara una página nueva usa \`crear_pagina\`.`);
  // Para escribir no se adivina: un nombre aproximado podría caer en otra página
  if (n.aprox) throw new Error(`Para escribir necesito el nombre exacto. ¿Es ${n.rel}? Si es esa, vuelve a llamar con "${path.basename(n.rel, '.md')}".`);
  const { abs, rel } = escribible(n.rel);
  const crudo = fs.readFileSync(abs, 'utf8');
  // Se trabaja en LF y se guarda con los finales de línea que tenía el archivo
  return { n, abs, rel, linea: lineaDe(ref), txt: crudo.replace(/\r\n/g, '\n'), eol: /\r\n/.test(crudo) ? '\r\n' : '\n' };
}
function reemplazarSeccion(ref, titulo, texto) {
  const { n, abs, rel, linea, txt, eol } = notaEscribible(ref);
  if (/^true$/i.test(n.fm.revisado)) return `"${rel}" la revisó la persona (revisado: true): no reemplazo su contenido. Usa \`agregar_a_seccion\` para sumar, por ejemplo bajo "Contradicciones".`;
  const lineas = txt.split(/\r?\n/);
  const titulos = titulosDe(lineas);
  const ruta = rutaDeTitulo(titulo, titulos, path.basename(rel, '.md'));
  const s = ubicarSeccion(lineas, titulos, ruta, linea);
  if (!s) return `"${rel}" no tiene la sección "${titulo}". ${titulos.length ? `Tiene: ${enumerar(titulos.map((x) => nombreCorto(x.visto)), 600)}. ` : ''}Usa el título exacto, o \`agregar_a_seccion\` para crearla.`;
  if (ruta.parte) return `"${titulo}" es solo una parte de "${s.titulo}", y reemplazarla cambiaría la sección entera: no cambié nada. Usa \`agregar_a_seccion\`, o el título sin "(parte …)" si de verdad va todo de nuevo.`;
  const nuevoTexto = textoDeSeccion(texto, s.titulo);
  // Los apartados que tenía dentro y no vienen en el texto nuevo se pierden: con el título de la nota sería casi toda
  const quedan = new Set(titulosDe(nuevoTexto.split('\n')).map((x) => TITULO_SUELTO(x.visto)));
  const seVan = titulos.filter((x) => x.i > s.inicio && x.i < s.fin && !quedan.has(TITULO_SUELTO(x.visto))).map((x) => nombreCorto(x.visto));
  const cuales = seVan.length && enumerar(seVan);
  if (seVan.length && s.nivel === 1 && s.inicio === titulos[0].i && s.fin === lineas.length) return `"${s.titulo}" es el título de toda la nota, y reemplazarlo borraría ${cuales}: no cambié nada. Reemplaza solo la sección que cambia.`;
  if (!respaldar(abs, rel)) return 'No pude guardar un respaldo, así que no modifiqué nada.';
  const nuevo = [...lineas.slice(0, s.inicio + 1), nuevoTexto, '', ...lineas.slice(s.fin)].join('\n');
  guardar(abs, conActualizado(nuevo), eol);
  medir('reemplazar_seccion', `${rel} > ${titulo}`, nuevoTexto.length, [], { reescribir: txt.length });
  return `Listo: reemplacé "${ruta.length > 1 ? s.ruta : s.titulo}" en ${rel}.${seVan.length ? ` Con ella se fueron sus apartados ${cuales}.` : ''} (Respaldo guardado.)`;
}

function agregarASeccion(ref, titulo, texto) {
  const { abs, rel, linea, txt, eol } = notaEscribible(ref);
  const lineas = txt.split(/\r?\n/);
  const titulos = titulosDe(lineas);
  const ruta = rutaDeTitulo(titulo, titulos, path.basename(rel, '.md'));
  const s = ubicarSeccion(lineas, titulos, ruta, linea) || ubicarSeccion(lineas, titulos, ruta, linea, true);
  const suma = textoDeSeccion(texto, s ? s.titulo : '', ruta[ruta.length - 1]);
  // Si no existe se crea, dentro del título de la ruta que sí esté: "Semana 2 > Tareas" va en la semana 2
  let hay = ruta.length - 1;
  let padre = null;
  while (!s && hay > 0 && !(padre = ubicarSeccion(lineas, titulos, ruta.slice(0, hay)))) hay--;
  const bloque = s ? suma : ['', ...ruta.slice(hay).map((x, i) => `${'#'.repeat(Math.min(6, (padre ? padre.nivel : 1) + 1 + i))} ${x}`), suma].join('\n');
  if (!respaldar(abs, rel)) return 'No pude guardar un respaldo, así que no modifiqué nada.';
  const en = s || padre || { inicio: -1, fin: lineas.length };
  let fin = en.fin;
  while (fin - 1 > en.inicio && !lineas[fin - 1].trim()) fin--;
  const nuevo = [...lineas.slice(0, fin), bloque, ...(en.fin < lineas.length || !s ? [''] : []), ...lineas.slice(en.fin)].join('\n');
  guardar(abs, conActualizado(nuevo), eol);
  medir('agregar_a_seccion', `${rel} > ${titulo}`, suma.length, [], { reescribir: txt.length });
  return `Listo: agregué a "${!s ? ruta.join(' > ') : ruta.length > 1 ? s.ruta : s.titulo}" en ${rel}${s ? '' : ` (la sección no existía y la creé ${padre && en.fin < lineas.length ? `dentro de "${padre.titulo}"` : 'al final'})`}.`;
}
function crearPagina({ clase, titulo, resumen, fuentes, cuerpo }) {
  const carpeta = CARPETAS[String(clase || '').toLowerCase()];
  if (!carpeta) return `Clase desconocida. Usa una de: ${Object.keys(CARPETAS).join(', ')}.`;
  const nombre = String(titulo || '').replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!nombre) return 'Falta el título.';
  const idx = cargarIndice();
  let existe = buscarNota(idx, nombre);
  if (existe && existe.aprox) existe = null; // solo cuenta el nombre exacto: "Qué es un árbol" no es "Árbol binario"
  if (existe) return `Ya existe "${existe.rel}". Agrega lo nuevo con \`agregar_a_seccion\` en vez de crear otra página.`;
  const { abs, rel } = escribible(`${WIKI}/${carpeta}/${nombre}.md`);
  const fs2 = (Array.isArray(fuentes) ? fuentes : fuentes ? String(fuentes).split(',') : []).map((f) => String(f).replace(/^\[\[|\]\]$/g, '').trim()).filter(Boolean);
  const fm = ['---', 'tipo: wiki', `clase: ${String(clase).toLowerCase()}`, `resumen: ${JSON.stringify(String(resumen || '').replace(/\s+/g, ' ').trim())}`, 'fuentes:', ...fs2.map((f) => `  - ${JSON.stringify(`[[${f}]]`)}`), `actualizado: ${hoy()}`, 'revisado: false', ...(String(clase).toLowerCase() === 'respuesta' ? ['resultado: ""'] : []), 'tags:', '  - wiki', '---'];
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  // El título ya lo pone la página: si el agente lo repitió al inicio del cuerpo, no se duplica
  const texto = String(cuerpo || '').replace(/\r\n/g, '\n').replace(/^\s*#\s+(.+)\n+/, (m, t) => (sinAcentos(t.trim()) === sinAcentos(nombre) ? '' : m)).replace(/\s+$/, '');
  guardar(abs, `${fm.join('\n')}\n# ${nombre}\n\n${texto}\n`);
  medir('crear_pagina', rel, String(cuerpo || '').length, [], { reescribir: String(cuerpo || '').length });
  // No bloquea (una página puede salir de lo que sabe el agente), pero avisa: cada dato debería llevar su fuente
  const sinFuente = fs2.filter((f) => { const m = buscarNota(idx, f); return !m || m.aprox; });
  const ojo = !fs2.length
    ? ' Ojo: no citaste fuentes. Si los datos salen del vault, agrega en la página las notas que leíste (cada dato lleva su fuente).'
    : sinFuente.length
      ? ` Ojo: estas fuentes no existen en el vault: ${sinFuente.join(', ')}. Busca el nombre exacto con \`buscar\`.`
      : '';
  return `Creada ${rel}.${ojo} Recuerda anotarla con \`registrar\`.`;
}
function registrar({ tipo, titulo, paginas }) {
  const t = sinAcentos(String(tipo || '')).replace('revision', 'revisión');
  if (!['ingesta', 'consulta', 'revisión', 'edicion', 'edición'].includes(t)) return 'Tipo: ingesta, consulta, revisión o edición.';
  const que = String(titulo ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!que) return 'Falta el título: di en pocas palabras qué hiciste.';
  const abs = path.join(RAIZ, WIKI, 'Registro.md');
  // Cada página se anota por su nombre real; las que no existen no se inventan en el Registro
  const idx = cargarIndice();
  const pedidas = (Array.isArray(paginas) ? paginas : paginas ? String(paginas).split(',') : []).map((p) => String(p).replace(/^\[\[|\]\]$/g, '').replace(/\.md$/i, '').trim()).filter(Boolean);
  const faltan = [];
  const lista = [];
  for (const p of pedidas) {
    const exacta = (x) => { const m = buscarNota(idx, x); return m && !m.aprox ? m : null; };
    const n = exacta(p) || exacta(p.split(/[\/]/).pop());
    if (n) lista.push(`[[${path.basename(n.rel, '.md')}]]`);
    else faltan.push(p);
  }
  const entrada = `\n## [${hoy()}] ${t.replace('edicion', 'edición')} | ${que}\n${lista.length ? `Páginas: ${lista.join(', ')}\n` : ''}`;
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.appendFileSync(abs, (fs.existsSync(abs) ? '' : '# Registro de la wiki\n') + entrada);
  return `Anotado en el Registro.${faltan.length ? ` No anoté ${faltan.map((p) => `"${p}"`).join(', ')}: no existe${faltan.length > 1 ? 'n' : ''} en el vault (usa el nombre de la página, sin carpeta).` : ''}`;
}
/** Cómo resultó una respuesta guardada: alimenta las lecciones para que no se repitan búsquedas inútiles. */
function marcarResultado({ nota, resultado, correccion }) {
  const r = sinAcentos(String(resultado || '')).replace(/\s+/g, '_');
  if (!['util', 'sin_salida', 'corregida'].includes(r)) return 'Resultado: util, sin_salida o corregida.';
  const { n, abs, rel, txt, eol } = notaEscribible(nota);
  if (n.fm.clase !== 'respuesta') return 'Solo las páginas de Respuestas llevan resultado.';
  if (!respaldar(abs, rel)) return 'No pude guardar un respaldo, así que no modifiqué nada.';
  let nuevo = ponerPropiedad(txt, 'resultado', r);
  if (correccion) nuevo = ponerPropiedad(nuevo, 'correccion', String(correccion).slice(0, 300));
  guardar(abs, conActualizado(nuevo), eol);
  return `Marcada como ${r}.`;
}

// ───────────── Lecciones: memoria de trabajo entre sesiones (sin IA, determinista) ─────────────
/** Lo que se aprendió de las respuestas guardadas: qué fuentes sirven, qué es callejón sin salida, qué se corrigió. */
function lecciones() {
  const idx = cargarIndice();
  const resp = idx.notas.filter((n) => n.fm.clase === 'respuesta' && n.fm.resultado && !n.privada);
  if (!resp.length) return 'Todavía no hay lecciones. Cuando una respuesta guardada sirva, no sirva o haya que corregirla, márcala con `marcar_resultado` (o en su propiedad "resultado").';
  const ahora = Date.now();
  const peso = { util: 1, sin_salida: -1, corregida: -1 };
  const fuentes = new Map(); // fuente → { puntos, positivas, negativas }
  for (const r of resp) {
    const dias = (ahora - (Date.parse(r.fm.actualizado) || r.mtime)) / 86400000;
    const w = (peso[r.fm.resultado] || 0) * Math.pow(0.5, dias / 60); // vida media de 60 días: lo reciente pesa más
    for (const f of r.fm.fuentes) {
      const e = fuentes.get(f) || { puntos: 0, pos: 0, neg: 0 };
      e.puntos += w;
      w > 0 ? e.pos++ : e.neg++;
      fuentes.set(f, e);
    }
  }
  const orden = [...fuentes.entries()].sort((a, b2) => b2[1].puntos - a[1].puntos);
  const preferidas = orden.filter(([, e]) => e.pos >= 2 && e.puntos > 0);
  const discutidas = orden.filter(([, e]) => e.pos && e.neg);
  const sinSalida = resp.filter((r) => r.fm.resultado === 'sin_salida');
  const corregidas = resp.filter((r) => r.fm.resultado === 'corregida');
  const L = ['Lecciones de sesiones anteriores (léelas antes de investigar):'];
  if (preferidas.length) L.push('Fuentes que ya sirvieron varias veces:', ...preferidas.slice(0, 10).map(([f, e]) => `- [[${f}]] (${e.pos} respuestas útiles)`));
  if (discutidas.length) L.push('Fuentes discutidas (sirvieron y fallaron; manda lo más reciente):', ...discutidas.slice(0, 6).map(([f]) => `- [[${f}]]`));
  if (sinSalida.length) L.push('Callejones sin salida (no repitas estas búsquedas):', ...sinSalida.slice(-8).map((r) => `- ${path.basename(r.rel, '.md')}`));
  if (corregidas.length) L.push('Correcciones de la persona (tienen prioridad):', ...corregidas.slice(-8).map((r) => `- ${path.basename(r.rel, '.md')}: ${r.fm.correccion || 'ver la página'}`));
  const salida = recortar(L.join('\n'), 2500);
  medir('lecciones', '', salida.length, resp);
  return salida;
}

function datos({ desde, hasta, columnas } = {}) {
  const csv = path.join(RAIZ, '13 Wiki', 'Datos', 'diario.csv');
  let txt;
  try {
    txt = fs.readFileSync(csv, 'utf8');
  } catch (e) {
    return 'No existe 13 Wiki/Datos/diario.csv todavía. Abre Obsidian (Raíz lo genera solo) o usa el comando "Wiki: actualizar índice y datos para agentes".';
  }
  const filas = txt.trim().split(/\r?\n/);
  const cab = filas[0].split(',');
  const quiero = columnas ? ['fecha'].concat(String(columnas).split(',').map((c) => c.trim()).filter((c) => c && c !== 'fecha')) : cab;
  const idxs = quiero.map((c) => cab.indexOf(c)).filter((i) => i > -1);
  const sel = filas.slice(1).filter((f) => {
    const fecha = f.slice(0, 10);
    return (!desde || fecha >= desde) && (!hasta || fecha <= hasta);
  });
  const parse = (f) => f.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, ''));
  const util = sel.map(parse).filter((c) => idxs.slice(1).some((i) => c[i] !== '' && c[i] !== undefined));
  const out = [idxs.map((i) => cab[i]).join(','), ...util.map((c) => idxs.map((i) => c[i] ?? '').join(','))];
  const salida = recortar(`${util.length} día(s) con datos (de ${sel.length} en el rango).\n${out.join('\n')}`);
  medir('datos', `${desde || ''}..${hasta || ''} ${columnas || ''}`, salida.length, [{ rel: '13 Wiki/Datos/diario.csv', bytes: Buffer.byteLength(txt) }]);
  return salida;
}
function medicion() {
  let filas = [];
  try {
    filas = fs.readFileSync(MEDICION, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  } catch (e) {
    return 'Todavía no hay mediciones: se anotan solas cada vez que un agente usa la herramienta.';
  }
  const r = resumirMedicion(filas);
  const neto = r.realista - r.devueltos - r.fijo;
  const pct = (a, b) => (b ? Math.round((1 - a / b) * 100) : 0);
  const L = [`${r.consultas} consulta(s) medidas desde ${String(filas[0].ts).slice(0, 10)}. Cifras aproximadas (4 caracteres por token).`];
  if (r.consultas) {
    L.push(
      `Gastado: ~${tok(r.devueltos)} tokens en respuestas${r.fijo ? ` y ~${tok(r.fijo)} en definiciones MCP (una vez por conexión; viajan en cada vuelta, casi siempre desde la caché)` : ''}.`,
      `Agente realista sin la herramienta (abre hasta ${NOTAS_POR_CONSULTA} notas por consulta, cada una una vez por sesión): ~${tok(r.realista)} tokens.`,
      neto >= 0 ? `Ahorro neto: ~${tok(neto)} tokens (${pct(r.devueltos + r.fijo, r.realista)} %).` : `Todavía no compensa: has gastado ~${tok(-neto)} tokens más de los que evitaste.`,
      `Techo, si abriera todas las notas mostradas: ~${tok(r.techo)} tokens. No lo uses como ahorro: casi ningún agente trabaja así.`
    );
  }
  if (r.escritos) L.push(`Escritura: ~${tok(r.escritos)} tokens por secciones, frente a ~${tok(r.reescribir)} si reescribiera las páginas enteras. También es un techo: un agente que edita por fragmentos no las reescribe.`);
  if (r.antiguas) L.push(`${r.antiguas} consulta(s) de versiones anteriores no cuentan: no guardaron qué notas mostraron y su ahorro salía inflado.`);
  L.push('Esto es una estimación. Lo que de verdad gastó tu agente: `boveda.js costo`. Si responde igual de bien: pruebas/benchmark.');
  const por = Object.entries(r.por);
  if (por.length) L.push('', ...por.map(([h, p]) => `- ${h}: ${p.n} llamada(s) · ~${tok(p.devueltos)} tokens devueltos · ~${tok(p.realista)} evitados`));
  return L.join('\n');
}

// ───────────── Costo real: lo que dicen los registros de Claude Code ─────────────
// Se leen solo los números de uso, el modelo y los nombres de las herramientas; nunca se muestra el contenido.
// Un token leído de la caché no cuesta lo mismo que uno nuevo ni que uno de salida, así que todo se lleva a "equivalentes de
// entrada nueva". Pesos y lectura del registro adaptados de TokenEconomizer (Microsoft, licencia MIT): ver TERCEROS.md.
function pesosDe(modelo) {
  const m = String(modelo || '').toLowerCase().replace(/\./g, '-');
  if (!m.includes('claude')) return null; // sin precio conocido no se inventa
  const cache = /claude-(opus|sonnet)-5-5\b/.test(m) ? 0.05 : /claude-(fable|mythos)-5-[12]\b/.test(m) ? 0.025 : 0.1;
  return { entrada: 1, cache, escribir: 1.25, escribir1h: 2, salida: 5 };
}
function usoDe(u = {}) {
  const escribir = Number(u.cache_creation_input_tokens) || 0;
  return {
    entrada: Number(u.input_tokens) || 0,
    cache: Number(u.cache_read_input_tokens) || 0,
    escribir,
    escribir1h: Math.min(escribir, Number(u.cache_creation?.ephemeral_1h_input_tokens) || 0),
    salida: Number(u.output_tokens) || 0,
  };
}
/** Costo en tokens equivalentes de entrada nueva, o null si no se conoce el precio del modelo. */
function equivalentes(uso, modelo) {
  const p = pesosDe(modelo);
  if (!p) return null;
  return uso.entrada * p.entrada + uso.cache * p.cache + (uso.escribir - uso.escribir1h) * p.escribir + uso.escribir1h * p.escribir1h + uso.salida * p.salida;
}
/** Una sesión de Claude Code. El registro repite el uso en cada bloque de un mensaje: se cuenta una vez por mensaje. */
function leerSesionClaude(archivo) {
  const mensajes = new Map();
  const usos = new Map(); // herramienta → ids de llamada
  let primera = null;
  const sub = path.join(archivo.replace(/\.jsonl$/, ''), 'subagents');
  let hijos = [];
  try {
    hijos = fs.readdirSync(sub).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(sub, f));
  } catch (e) {
    /* sin subagentes */
  }
  for (const a of [archivo, ...hijos]) {
    for (const e of leerJsonl(a)) {
      const m = e && e.type === 'assistant' && e.message;
      if (!m || m.model === '<synthetic>') continue;
      if (m.usage) {
        const id = m.id || `${a}#${mensajes.size}`;
        const uso = usoDe(m.usage);
        if (!primera && a === archivo) primera = id;
        mensajes.set(id, { uso, modelo: m.model });
      }
      for (const b of Array.isArray(m.content) ? m.content : []) {
        if (b.type !== 'tool_use') continue;
        const nombre = /raiz-boveda/.test(b.name) || (b.name === 'Bash' && /boveda\.js/.test(String(b.input?.command))) ? 'boveda' : String(b.name);
        (usos.get(nombre) || usos.set(nombre, new Set()).get(nombre)).add(b.id);
      }
    }
  }
  const p = primera && mensajes.get(primera).uso;
  return { mensajes: [...mensajes.values()], herramientas: new Map([...usos].map(([k, v]) => [k, v.size])), inicial: p ? p.entrada + p.cache + p.escribir : 0 };
}
function costo({ dias, carpeta } = {}) {
  const d = Math.max(1, Number(dias) || 30);
  const proyecto = path.resolve(carpeta || RAIZ);
  const base = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(require('os').homedir(), '.claude'), 'projects', proyecto.replace(/[^A-Za-z0-9]/g, '-'));
  let archivos = [];
  try {
    archivos = fs.readdirSync(base).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(base, f)).filter((f) => fs.statSync(f).mtimeMs >= Date.now() - d * 86400000);
  } catch (e) {
    /* nunca se usó Claude Code aquí */
  }
  const sesiones = archivos.map(leerSesionClaude).filter((s) => s.mensajes.length);
  if (!sesiones.length) return `No hay sesiones de Claude Code en ${proyecto} en los últimos ${d} días. Por ahora solo sé leer los registros de Claude Code.`;
  const t = usoDe();
  const partes = { cache: 0, escribir: 0, entrada: 0, salida: 0 };
  const sinPrecio = new Set();
  let vueltas = 0;
  let boveda = 0;
  const herr = new Map();
  for (const s of sesiones) {
    for (const { uso, modelo } of s.mensajes) {
      vueltas++;
      for (const k of Object.keys(t)) t[k] += uso[k];
      const cero = usoDe();
      if (equivalentes(uso, modelo) === null) {
        sinPrecio.add(modelo || 'desconocido');
        continue;
      }
      partes.cache += equivalentes({ ...cero, cache: uso.cache }, modelo);
      partes.escribir += equivalentes({ ...cero, escribir: uso.escribir, escribir1h: uso.escribir1h }, modelo);
      partes.entrada += equivalentes({ ...cero, entrada: uso.entrada }, modelo);
      partes.salida += equivalentes({ ...cero, salida: uso.salida }, modelo);
    }
    for (const [k, n] of s.herramientas) herr.set(k, (herr.get(k) || 0) + n);
    if (s.herramientas.has('boveda')) boveda++;
  }
  const n = (x) => Math.round(x).toLocaleString('es-CL');
  const total = Object.values(partes).reduce((a, b) => a + b, 0);
  const pc = (x) => (total ? Math.round((x / total) * 100) : 0);
  const inis = sesiones.map((s) => s.inicial).sort((a, b) => a - b);
  const L = [
    `Claude Code en ${proyecto}, últimos ${d} días: ${sesiones.length} sesión(es), ${vueltas} llamada(s) al modelo.`,
    `Costo: ${n(total)} equivalentes de entrada nueva (${n(total / sesiones.length)} por sesión).`,
    `- Releer el contexto desde la caché: ${n(t.cache)} tokens · ${pc(partes.cache)} % del costo`,
    `- Escribir la caché: ${n(t.escribir)} tokens · ${pc(partes.escribir)} %`,
    `- Entrada nueva: ${n(t.entrada)} tokens · ${pc(partes.entrada)} %`,
    `- Salida: ${n(t.salida)} tokens · ${pc(partes.salida)} %`,
    `Contexto al empezar (mediana): ${n(inis[Math.floor(inis.length / 2)])} tokens. Es lo que ya cargan tus instrucciones, plugins y herramientas en la primera llamada, junto con tu mensaje, y se vuelve a pagar en cada vuelta.`,
    `Sesiones que usaron boveda: ${boveda} de ${sesiones.length}.`,
    `Herramientas más usadas: ${[...herr].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ×${v}`).join(', ') || 'ninguna'}.`,
  ];
  if (sinPrecio.size) L.push(`Sin precio conocido, fuera del costo: ${[...sinPrecio].join(', ')}.`);
  L.push('Comparar sesiones con y sin boveda no prueba un ahorro, porque son tareas distintas. Para eso está pruebas/benchmark/ab.js.');
  return L.join('\n');
}
function estado() {
  const t0 = Date.now();
  const idx = cargarIndice();
  const privadas = idx.notas.filter((n) => n.privada).length;
  const bytes = idx.notas.reduce((a, n) => a + n.bytes, 0);
  const ilegibles = avisoSinLeer(idx, 20);
  return `Bóveda en ${RAIZ}\n${idx.notas.length} notas (${privadas} privadas) · ${idx.notas.reduce((a, n) => a + n.secciones.length, 0)} secciones · ~${tok(bytes)} tokens si se leyera todo.\nÍndice al día en ${Date.now() - t0} ms (${idx.cambios} nota(s) reprocesadas).${ilegibles && `\n${ilegibles}`}`;
}

// ───────────── Proyectos y orquestación: memoria persistente para agentes ─────────────
// El vault guarda qué pasó en cada ejecución, lo que vale la pena recordar y el estado de cada proyecto, y cada agente
// recibe solo el contexto que le sirve, con un tope de tokens.
//  - 14 Proyectos/<Proyecto>.md: contexto, estado actual, pendientes y decisiones de un proyecto (tuyo y de tus agentes).
//  - 15 Agentes/Registros/<id>.jsonl: una línea por evento y solo se agrega, así que varios agentes pueden anotar a la vez.
//  - 15 Agentes/Ejecuciones/<id>.md: el resumen de cada ejecución. Lo lees tú en Obsidian y lo encuentra `buscar`.
//  - 15 Agentes/Memoria/memoria.jsonl: recuerdos breves y reutilizables, de un proyecto o generales.
//    Nada se reescribe: se refuerza o se marca como olvidado.
const PROYECTOS = '14 Proyectos';
const AGENTES = '15 Agentes';
const TIPOS_EVENTO = ['tool_call', 'decision', 'error', 'artefacto', 'nota', 'agente'];
const TIPOS_MEMORIA = ['hecho', 'decision', 'error', 'preferencia', 'procedimiento'];
const ESTADOS_FIN = ['hecha', 'fallida', 'cancelada', 'detenida'];
const rutaAg = (...p) => path.join(RAIZ, AGENTES, ...p);
const corto = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const usd = (x) => `$${Number((Number(x) || 0).toFixed(4))}`;
const numero = (x) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : undefined);
const listaDe = (v) => (Array.isArray(v) ? v : v ? String(v).split(',') : []).map((x) => corto(x, 60)).filter(Boolean);
const dos = (n) => String(n).padStart(2, '0');
const local = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
function leerJsonl(abs) {
  let txt = '';
  try {
    txt = fs.readFileSync(abs, 'utf8');
  } catch (e) {
    return [];
  }
  const out = [];
  for (const l of txt.split('\n')) {
    if (!l.trim()) continue;
    try {
      out.push(JSON.parse(l));
    } catch (e) {
      /* una línea a medias o de otro programa no tumba la lectura */
    }
  }
  return out;
}
function anexar(abs, obj) {
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.appendFileSync(abs, JSON.stringify(obj) + '\n'); // una sola escritura por línea: varios procesos pueden anotar a la vez
}
function idEjecucion(id) {
  const s = String(id || '').trim();
  if (!/^\d{8}-\d{6}-[a-z0-9-]{0,48}$/.test(s)) throw new Error(`"${s}" no es un id de ejecución. Se ven así: 20261027-235100-producto-que-la-gente-paga (usa ejecucion lista).`);
  return s;
}
/** "07:40" es la próxima vez que el reloj marque esa hora; también sirve una fecha y hora completa. */
function plazoDe(plazo, desde) {
  if (!plazo) return null;
  const m = String(plazo).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (m) {
    const d = new Date(desde);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    if (d <= desde) d.setDate(d.getDate() + 1);
    return d.toISOString();
  }
  const t = Date.parse(plazo);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

// Totales de una ejecución. En el servidor MCP se leen solo los bytes nuevos: anotar un evento no relee todo el registro.
const nuevoResumen = () => ({ inicio: null, fin: null, n: 0, gasto: 0, tin: 0, tout: 0, llamadas: 0, errores: 0, agentes: new Map() });
function acumular(r, e) {
  if (e.tipo === 'inicio') return void (r.inicio = e);
  if (e.tipo === 'fin') return void (r.fin = e);
  r.n++;
  r.gasto += Number(e.costo_usd) || 0;
  r.tin += Number(e.tokens_entrada) || 0;
  r.tout += Number(e.tokens_salida) || 0;
  if (e.tipo === 'tool_call') r.llamadas++;
  if (e.tipo === 'error') r.errores++;
  const a = r.agentes.get(e.agente) || { n: 0, gasto: 0, tin: 0, tout: 0, errores: 0, ultimo: null };
  a.n++;
  a.gasto += Number(e.costo_usd) || 0;
  a.tin += Number(e.tokens_entrada) || 0;
  a.tout += Number(e.tokens_salida) || 0;
  if (e.tipo === 'error') a.errores++;
  a.ultimo = e;
  r.agentes.set(e.agente, a);
}
const EJECUCIONES = new Map();
function estadoEjecucion(id) {
  const abs = rutaAg('Registros', `${id}.jsonl`);
  let st;
  try {
    st = fs.statSync(abs);
  } catch (e) {
    throw new Error(`No existe la ejecución ${id}. Créala con ejecucion iniciar o busca su id con ejecucion lista.`);
  }
  let s = EJECUCIONES.get(id);
  if (!s || st.size < s.bytes) s = { bytes: 0, r: nuevoResumen(), recientes: [] };
  if (st.size > s.bytes) {
    const fd = fs.openSync(abs, 'r');
    const buf = Buffer.alloc(st.size - s.bytes);
    fs.readSync(fd, buf, 0, buf.length, s.bytes);
    fs.closeSync(fd);
    const txt = buf.toString('utf8');
    const fin = txt.lastIndexOf('\n'); // una línea que otro agente está escribiendo se lee en la próxima vuelta
    for (const l of txt.slice(0, fin + 1).split('\n')) {
      if (!l.trim()) continue;
      try {
        const e = JSON.parse(l);
        acumular(s.r, e);
        if (e.tipo !== 'inicio' && e.tipo !== 'fin') s.recientes = s.recientes.concat(e).slice(-6);
      } catch (e) {
        /* línea ajena */
      }
    }
    s.bytes += Buffer.byteLength(txt.slice(0, fin + 1));
  }
  EJECUCIONES.set(id, s);
  return s;
}
/** El guardián del presupuesto: la respuesta a cada evento dice si se puede seguir. */
function guardia(r) {
  const tope = Number(r.inicio?.tope_usd) || 0;
  const plazo = r.inicio?.plazo ? Date.parse(r.inicio.plazo) : 0;
  if (tope && r.gasto >= tope) return `DETENER: se alcanzó el tope de gasto (${usd(r.gasto)} de ${usd(tope)}). Cierra con ejecucion cerrar.`;
  if (plazo && Date.now() > plazo) return `DETENER: pasó el plazo (${r.inicio.plazo_texto || r.inicio.plazo}). Cierra con ejecucion cerrar.`;
  const base = `ok · ${r.n} evento(s) · ${usd(r.gasto)}${tope ? ` de ${usd(tope)}` : ''}`;
  return tope && r.gasto >= tope * 0.8 ? `${base} · ojo: ${Math.round((r.gasto / tope) * 100)} % del tope` : base;
}
function notaEjecucion(id, r, extra = {}) {
  const ini = r.inicio || {};
  const fm = [
    '---',
    'tipo: ejecucion',
    `estado: ${extra.estado || 'en curso'}`,
    `meta: ${JSON.stringify(ini.meta || '')}`,
    `id: ${id}`,
    ...(ini.proyecto ? [`proyecto: ${JSON.stringify(`[[${ini.proyecto}]]`)}`] : []),
    `inicio: ${ini.ts ? local(new Date(ini.ts)) : ''}`,
    `fin: ${extra.fin || ''}`,
    `tope_usd: ${ini.tope_usd ?? ''}`,
    `plazo: ${ini.plazo ? local(new Date(ini.plazo)) : ''}`,
    `gasto_usd: ${Number(r.gasto.toFixed(4))}`,
    `eventos: ${r.n}`,
    `tokens_entrada: ${r.tin}`,
    `tokens_salida: ${r.tout}`,
    'agentes:',
    ...[...new Set([...(ini.agentes || []), ...r.agentes.keys()])].map((a) => `  - ${JSON.stringify(a)}`),
    `resumen: ${JSON.stringify(corto(extra.resumen || '', 200))}`,
    'tags:',
    '  - ejecucion',
    '---',
  ];
  return `${fm.join('\n')}\n# ${corto(ini.meta || id, 120)}\n> Ejecución \`${id}\` · registro completo en \`${AGENTES}/Registros/${id}.jsonl\`\n\n${extra.cuerpo || 'En curso: este resumen se completa al cerrarla.'}\n`;
}
async function iniciarEjecucion({ meta, tope_usd, plazo, agentes, proyecto, presupuesto_tokens }) {
  const m = corto(meta, 300);
  if (!m) return 'Falta la meta de la ejecución.';
  const p = proyecto ? buscarProyecto(cargarIndice(), proyecto) : null;
  if (proyecto && !p) return `No existe el proyecto "${proyecto}". ${listaProyectos()}\nCréalo con proyecto crear o inicia sin proyecto.`;
  const ahora = new Date();
  const slug = sinAcentos(m).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  const base = `${ahora.getFullYear()}${dos(ahora.getMonth() + 1)}${dos(ahora.getDate())}-${dos(ahora.getHours())}${dos(ahora.getMinutes())}${dos(ahora.getSeconds())}-${slug}`;
  let id = base;
  for (let i = 2; fs.existsSync(rutaAg('Registros', `${id}.jsonl`)); i++) id = `${base}-${i}`;
  const tope = numero(tope_usd);
  const inicio = { ts: ahora.toISOString(), tipo: 'inicio', meta: m, tope_usd: tope ?? null, plazo: plazoDe(plazo, ahora), plazo_texto: plazo ? corto(plazo, 40) : null, agentes: listaDe(agentes), proyecto: p ? path.basename(p.rel, '.md') : undefined };
  anexar(rutaAg('Registros', `${id}.jsonl`), inicio);
  const r = nuevoResumen();
  r.inicio = inicio;
  fs.mkdirSync(rutaAg('Ejecuciones'), { recursive: true });
  guardar(rutaAg('Ejecuciones', `${id}.md`), notaEjecucion(id, r));
  const previo = await contexto({ consulta: m, alcance: 'todo', proyecto: inicio.proyecto, presupuesto_tokens: presupuesto_tokens || 600 });
  return `Ejecución ${id} iniciada${tope ? ` · tope ${usd(tope)}` : ''}${inicio.plazo ? ` · plazo ${local(new Date(inicio.plazo))}` : ''}.\nAnota cada paso con ejecucion evento (la respuesta dice si hay que DETENER) y ciérrala con ejecucion cerrar.\n\n${previo}`;
}
function eventoEjecucion({ ejecucion, agente, tipo, texto, costo_usd, tokens_entrada, tokens_salida, ms, estado }) {
  const id = idEjecucion(ejecucion);
  const s = estadoEjecucion(id);
  if (s.r.fin) return `La ejecución ${id} ya terminó (${s.r.fin.estado}): no anoto más eventos.`;
  const t = sinAcentos(tipo || 'nota');
  if (!TIPOS_EVENTO.includes(t)) return `Tipo de evento: ${TIPOS_EVENTO.join(', ')}.`;
  const e = { ts: new Date().toISOString(), agente: corto(agente, 40) || 'sin nombre', tipo: t, texto: corto(texto, 1000) };
  for (const [k, v] of Object.entries({ costo_usd, tokens_entrada, tokens_salida, ms })) if (numero(v) !== undefined) e[k] = numero(v);
  if (t === 'agente') e.estado = corto(estado || 'running', 20);
  anexar(rutaAg('Registros', `${id}.jsonl`), e);
  return guardia(estadoEjecucion(id).r); // incluye lo que anotaron los demás agentes mientras tanto
}
function verEjecucion({ ejecucion }) {
  const id = idEjecucion(ejecucion);
  const { r, recientes } = estadoEjecucion(id);
  const ini = r.inicio || {};
  const L = [
    `${ini.meta || id} · ${r.fin ? `cerrada (${r.fin.estado})` : 'en curso'}`,
    `${r.n} evento(s) · ${r.llamadas} llamada(s) a herramientas · ${r.errores} error(es) · ${usd(r.gasto)}${ini.tope_usd ? ` de ${usd(ini.tope_usd)}` : ''} · tokens ${r.tin}/${r.tout}`,
  ];
  if (ini.plazo && !r.fin) {
    const min = Math.round((Date.parse(ini.plazo) - Date.now()) / 60000);
    L.push(min >= 0 ? `Quedan ${Math.floor(min / 60)} h ${min % 60} min para el plazo.` : 'Pasó el plazo.');
  }
  if (r.agentes.size) L.push('Agentes:', ...[...r.agentes.entries()].map(([a, x]) => `- ${a}: ${x.n} evento(s), ${usd(x.gasto)}${x.errores ? `, ${x.errores} error(es)` : ''} · último: ${x.ultimo.tipo === 'agente' ? x.ultimo.estado : x.ultimo.tipo}`));
  if (recientes.length) L.push('Últimos eventos:', ...recientes.map((e) => `- ${e.ts.slice(11, 19)} [${e.agente}] ${e.tipo}: ${corto(e.texto, 120)}`));
  if (!r.fin) L.push(guardia(r));
  return recortar(L.join('\n'), 2500);
}
function cerrarEjecucion({ ejecucion, estado, resumen, resultado }) {
  const id = idEjecucion(ejecucion);
  const s = estadoEjecucion(id);
  if (s.r.fin) return `La ejecución ${id} ya estaba cerrada (${s.r.fin.estado}).`;
  const est = ESTADOS_FIN.includes(sinAcentos(estado)) ? sinAcentos(estado) : 'hecha';
  const ahora = new Date();
  anexar(rutaAg('Registros', `${id}.jsonl`), { ts: ahora.toISOString(), tipo: 'fin', estado: est, resumen: corto(resumen, 2000), resultado: corto(resultado, 500) });
  // El registro completo se lee una sola vez, al cerrar, para dejar un resumen que cualquiera puede leer barato
  const eventos = leerJsonl(rutaAg('Registros', `${id}.jsonl`));
  const r = nuevoResumen();
  for (const e of eventos) acumular(r, e);
  const de = (t, n = 15) => eventos.filter((e) => e.tipo === t).slice(-n).map((e) => `- [${e.agente}] ${corto(e.texto, 300)}`);
  const ini = r.inicio || {};
  const min = ini.ts ? Math.round((ahora - Date.parse(ini.ts)) / 60000) : 0;
  const cuerpo = [
    `**${est}** · ${min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`} · ${r.n} eventos · ${usd(r.gasto)}${ini.tope_usd ? ` de ${usd(ini.tope_usd)}` : ''} · tokens ${r.tin}/${r.tout}`,
    '',
    '## Resumen',
    corto(resumen, 2000) || '(sin resumen)',
    ...(resultado ? ['', '## Resultado', corto(resultado, 500)] : []),
    ...[['Decisiones', 'decision'], ['Errores', 'error'], ['Artefactos', 'artefacto']].flatMap(([titulo, t]) => (de(t).length ? ['', `## ${titulo}`, ...de(t)] : [])),
    ...(r.agentes.size ? ['', '## Agentes', '| Agente | Eventos | Gasto | Tokens entrada/salida | Errores |', '|---|---|---|---|---|', ...[...r.agentes.entries()].map(([a, x]) => `| ${a} | ${x.n} | ${usd(x.gasto)} | ${x.tin}/${x.tout} | ${x.errores} |`)] : []),
  ].join('\n');
  guardar(rutaAg('Ejecuciones', `${id}.md`), notaEjecucion(id, r, { estado: est, fin: local(ahora), resumen, cuerpo }));
  EJECUCIONES.delete(id);
  return `Ejecución ${id} cerrada (${est}) · ${r.n} eventos · ${usd(r.gasto)}. Resumen en ${AGENTES}/Ejecuciones/${id}.md. Si aprendiste algo que sirva la próxima vez, guárdalo con memoria guardar.`;
}
function listaEjecuciones({ limite } = {}) {
  let archivos = [];
  try {
    archivos = fs.readdirSync(rutaAg('Ejecuciones')).filter((f) => /^\d{8}-\d{6}-.*\.md$/.test(f)).sort().reverse();
  } catch (e) {
    return 'Todavía no hay ejecuciones.';
  }
  const n = Math.min(30, Math.max(1, Number(limite) || 10));
  const L = archivos.slice(0, n).map((f) => {
    const { fm } = frontmatter(fs.readFileSync(rutaAg('Ejecuciones', f), 'utf8'));
    const v = (k) => (Array.isArray(fm[k]) ? fm[k].join(', ') : fm[k] || '');
    return `- ${f.slice(0, -3)} · ${v('estado')} · ${usd(v('gasto_usd'))} · ${v('meta')}`;
  });
  return L.length ? `${archivos.length} ejecución(es); las más recientes:\n${L.join('\n')}` : 'Todavía no hay ejecuciones.';
}

// Memoria: cada recuerdo es una o dos frases. El agente recibe los que tocan su tarea, nunca el archivo entero.
const MEMORIA = () => rutaAg('Memoria', 'memoria.jsonl');
let MEMO_RECUERDOS = null;

// ── Recuerdos anclados al código: a qué archivo o función se refieren, y si ese código cambió desde entonces.
// Se guarda una huella y las palabras que el recuerdo comparte con el código, nunca el código.
const REPOS = path.join(AUX, '.boveda-repos.json'); // dónde está cada repo en ESTE equipo: no se sube ni se sincroniza con las notas
const MAX_CODIGO = 2 * 1024 * 1024;
const nombreAncla = (a) => `${a.a}${a.s ? `#${a.s}` : ''}`;
const aBarra = (x) => x.split(path.sep).join('/');
const mismaRuta = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
/** El repo que contiene una carpeta: su raíz, la del repo principal si es un worktree, y su nombre. */
function repoDe(dir) {
  let d = path.resolve(dir);
  while (!fs.existsSync(path.join(d, '.git')) && !fs.existsSync(path.join(d, '.raiz', 'boveda.cjs'))) {
    const arriba = path.dirname(d);
    if (arriba === d) return null;
    d = arriba;
  }
  try {
    d = fs.realpathSync.native(d);
  } catch (e) {
    /* se usa la ruta tal cual */
  }
  let git = path.join(d, '.git');
  let principal = d;
  try {
    if (fs.statSync(git).isFile()) {
      const m = fs.readFileSync(git, 'utf8').match(/^gitdir:\s*(.+?)[\\/]worktrees[\\/]/m);
      if (m) (git = path.resolve(d, m[1])), (principal = fs.realpathSync.native(path.dirname(git)));
    }
  } catch (e) {
    /* .git ilegible */
  }
  let remoto = '';
  try {
    remoto = (fs.readFileSync(path.join(git, 'config'), 'utf8').match(/\[remote "origin"\][^[]*?url\s*=\s*(\S+)/) || [])[1] || '';
  } catch (e) {
    /* sin remoto */
  }
  // Solo el nombre: la dirección completa podría llevar una clave
  const nombre = remoto.replace(/\/+$/, '').replace(/\.git$/, '').split(/[/:\\]/).pop();
  return { raiz: d, principal, nombre: nombre || path.basename(principal), nombres: [nombre, path.basename(principal)].filter(Boolean) };
}
function carpetaComoRepo(dir) {
  const d = path.resolve(dir);
  if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) return null;
  return repoDe(d) || { raiz: fs.realpathSync.native(d), principal: fs.realpathSync.native(d), nombre: path.basename(d), nombres: [path.basename(d)] };
}
const leerRepos = () => ({ repos: {}, proyectos: {}, ...(leerJson(REPOS) || {}) });
/** En qué repo se trabaja: el que se indica, el del proyecto en este equipo o el de la carpeta actual. */
function repoActual({ repo, proyecto } = {}) {
  if (repo) return carpetaComoRepo(repo);
  const aqui = repoDe(process.cwd());
  const guardado = proyecto && leerRepos().proyectos[proyecto];
  if (guardado && fs.existsSync(guardado) && !(aqui && mismaRuta(aqui.principal, guardado))) return carpetaComoRepo(guardado);
  if (aqui) return aqui;
  const nota = proyecto && buscarProyecto(cargarIndice(), proyecto);
  return nota && nota.fm.repo && path.isAbsolute(nota.fm.repo) ? carpetaComoRepo(nota.fm.repo) : null;
}
/** El texto de una función, clase o constante. Se guía por la sangría, así que sirve para casi cualquier lenguaje. */
function bloqueCodigo(txt, simbolo) {
  if (!simbolo) return txt;
  const partes = simbolo.split(/\.|::/).filter(Boolean);
  if (partes.length > 1) {
    const dentro = bloqueCodigo(txt, partes[0]);
    if (dentro) return bloqueCodigo(dentro, partes.slice(1).join('.'));
    return bloqueCodigo(txt, partes[partes.length - 1]); // Go: el método no está dentro del tipo
  }
  const n = partes[0].replace(/\(.*$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const lineas = txt.split(/\r?\n/);
  const define = new RegExp(`^\\s*(?:[\\w@]+(?:\\([^)]*\\))?\\s+)*(?:function\\*?|class|def|fn|func|fun|interface|type|struct|enum|trait|impl|module|namespace|object|record|const|let|var|val|static)\\s+(?:\\([^)]*\\)\\s*)?\\*?${n}(?![\\w$])`);
  const asigna = new RegExp(`^\\s*(?:[\\w$]+\\.)*${n}\\s*[:=]\\s*(?:async\\s*)?(?:function|\\(|[\\w$]+\\s*=>|\\{|\\[)`);
  const metodo = new RegExp(`^\\s*(?!(?:return|await|if|for|while|switch|throw|new|else|yield)\\b)(?:[\\w<>\\[\\],.?&*:~]+\\s+)*[#*&]?${n}\\s*(?:<[^>]*>)?\\(`);
  const abre = (i) => {
    for (let j = i; j < Math.min(lineas.length, i + 12); j++) {
      if (/[{:]\s*(\/\/.*|#.*)?$/.test(lineas[j])) return true;
      if (/;\s*$/.test(lineas[j])) return false;
      if (/\{.*\}\s*,?\s*$/.test(lineas[j])) return true;
    }
    return false;
  };
  let ini = lineas.findIndex((l) => define.test(l));
  if (ini < 0) ini = lineas.findIndex((l) => asigna.test(l));
  if (ini < 0) ini = lineas.findIndex((l, i) => metodo.test(l) && abre(i));
  if (ini < 0) return null;
  const sangria = (l) => l.match(/^\s*/)[0].replace(/\t/g, '    ').length;
  const base = sangria(lineas[ini]);
  let enTexto = false; // dentro de un texto de varias líneas la sangría no dice nada
  let fin = ini;
  for (let i = ini; i < lineas.length; i++) {
    const l = lineas[i];
    if (i > ini && l.trim() && !enTexto && sangria(l) <= base) {
      const t = l.trim();
      if (/^(end\b|[}\])])/.test(t)) {
        fin = i;
        if (/[{:(,]\s*$/.test(t)) continue; // ") {" o "} else {": la definición sigue
        break;
      }
      if (t !== '{') break;
    }
    if ((l.match(/`|"""|'''/g) || []).length % 2) enTexto = !enTexto;
    if (l.trim()) fin = i;
  }
  return lineas.slice(ini, fin + 1).join('\n');
}
/** Lo mismo, y donde la sangría no basta (Erlang, Haskell, Clojure, Perl…), las líneas que dice el mapa del código. */
function bloqueDe(txt, rel, simbolo) {
  const bloque = bloqueCodigo(txt, simbolo);
  if (bloque !== null || !POR_EXTENSION.has(extDe(rel))) return bloque;
  const n = simbolo.replace(/::/g, '.');
  const s = simbolosDe(txt, rel).find((x) => x[0] === n || x[0].endsWith(`.${n}`));
  return s ? txt.split(/\r?\n/).slice(s[1] - 1, s[7]).join('\n') : null;
}
const huella = (codigo) => require('crypto').createHash('sha1').update(codigo.replace(/\s+/g, '')).digest('hex').slice(0, 12);
const palabrasCodigo = (codigo) => new Set(codigo.toLowerCase().split(/[^\p{L}\p{N}_$]+/u));
function leerCodigo(raiz, rel) {
  const abs = path.join(raiz, rel);
  try {
    const st = fs.statSync(abs);
    if (!st.isFile() || st.size > MAX_CODIGO) return null;
    const real = path.relative(fs.realpathSync.native(raiz), fs.realpathSync.native(abs));
    if (real.startsWith('..') || path.isAbsolute(real)) return null; // un enlace que sale del repo
    return fs.readFileSync(abs, 'utf8');
  } catch (e) {
    return null;
  }
}
/** "src/auth.js#login, src/b.js" → anclas con la huella de hoy. */
function anclar(archivo, txt, { proyecto, repo } = {}) {
  const anclas = [];
  let usado = null;
  for (const ref of (Array.isArray(archivo) ? archivo : String(archivo).split(',')).map((x) => String(x).trim()).filter(Boolean).slice(0, 5)) {
    const [ruta, s] = ref.replace(/\\/g, '/').split('#');
    const abs = path.isAbsolute(ruta);
    const rep = abs ? (repo ? carpetaComoRepo(repo) : carpetaComoRepo(path.dirname(ruta))) : repoActual({ repo, proyecto });
    if (!rep) return { error: `No sé en qué repo está "${ruta}". Pasa la ruta completa del archivo o la carpeta del repo con --repo.` };
    let real = path.resolve(rep.raiz, ruta);
    try {
      real = fs.realpathSync.native(real);
    } catch (e) {
      /* no existe: se avisa abajo */
    }
    const rel = aBarra(path.relative(rep.raiz, real));
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return { error: `"${ruta}" está fuera del repo ${rep.nombre}.` };
    const codigo = leerCodigo(rep.raiz, rel);
    if (codigo === null) return { error: `No encuentro "${rel}" en ${rep.raiz} (o pesa más de 2 MB). Pasa la ruta completa o --repo.` };
    const bloque = bloqueDe(codigo, rel, s);
    if (bloque === null) return { error: `No encuentro "${s}" en ${rel}. Revisa el nombre, o ancla el archivo entero sin "#${s}".` };
    const enCodigo = palabrasCodigo(bloque);
    const propias = palabrasCodigo(`${s || ''} ${rel}`);
    const pistas = [...palabrasCodigo(txt)].filter((w) => w.length > 2 && !VACIAS.has(sinAcentos(w)) && !propias.has(w) && enCodigo.has(w)).slice(0, 8);
    anclas.push({ r: rep.nombre, a: rel, s: s || undefined, h: huella(bloque), p: pistas.length ? pistas : undefined });
    usado = rep;
  }
  try {
    const x = leerRepos();
    x.repos[usado.nombre] = usado.principal;
    if (proyecto) x.proyectos[proyecto] = usado.principal;
    fs.writeFileSync(REPOS, JSON.stringify(x, null, 1));
  } catch (e) {
    /* sin permiso de escritura: se seguirá usando la carpeta actual */
  }
  return { anclas };
}
/** Dónde está en este equipo el repo de un ancla. La carpeta actual gana, así un worktree se compara con su propio código. */
function raizDeAncla(m, a, aqui) {
  const x = leerRepos();
  const suyo = m.proyecto && x.proyectos[m.proyecto];
  if (aqui && aqui.nombres.includes(a.r) && (!suyo || mismaRuta(suyo, aqui.principal) || !fs.existsSync(suyo))) return aqui.raiz;
  return [suyo, x.repos[a.r]].find((d) => d && fs.existsSync(d)) || null;
}
/**
 * vigente: el código es el mismo · cambio: cambió, pero conserva las palabras del recuerdo ·
 * revisar: ya no están esas palabras, la función o el archivo · sin: el repo no está en este equipo
 */
function estadoAncla(m, a, aqui) {
  const raiz = raizDeAncla(m, a, aqui);
  if (!raiz) return { e: 'sin', por: `el repo ${a.r} no está en este equipo` };
  let codigo = leerCodigo(raiz, a.a);
  let movido = '';
  if (codigo === null) {
    let otros = [];
    try {
      const lista = require('child_process').execFileSync('git', ['-C', raiz, 'ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8', timeout: 4000, maxBuffer: 5e7, stdio: ['ignore', 'pipe', 'ignore'] });
      otros = lista.split('\0').filter((f) => path.posix.basename(f) === path.posix.basename(a.a) && fs.existsSync(path.join(raiz, f)));
    } catch (e) {
      /* sin git */
    }
    if (otros.length !== 1) return { e: 'revisar', por: `${a.a} ya no existe` };
    codigo = leerCodigo(raiz, otros[0]);
    if (codigo === null) return { e: 'revisar', por: `${a.a} ya no existe` };
    movido = `se movió a ${otros[0]}`;
  }
  const bloque = bloqueDe(codigo, a.a, a.s);
  if (bloque === null) return { e: 'revisar', por: `${a.s} ya no está en ${a.a}` };
  if (huella(bloque) === a.h) return { e: 'vigente', por: movido };
  const hoyTiene = palabrasCodigo(bloque);
  const faltan = (a.p || []).filter((w) => !hoyTiene.has(w));
  if (faltan.length) return { e: 'revisar', por: `${nombreAncla(a)} cambió y ya no menciona ${faltan.join(', ')}` };
  if (!a.p) return { e: 'revisar', por: `${nombreAncla(a)} cambió desde entonces` };
  return { e: 'cambio', por: `${nombreAncla(a)} cambió, pero sigue mencionando ${a.p.join(', ')}` };
}
const GRAVEDAD = { vigente: 0, sin: 1, cambio: 2, revisar: 3 };
/** El peor estado entre las anclas de un recuerdo, o null si no está anclado. */
function estadoRecuerdo(m, aqui = repoDe(process.cwd())) {
  if (!m.anclas || !m.anclas.length) return null;
  return m.anclas.map((a) => estadoAncla(m, a, aqui)).sort((x, y) => GRAVEDAD[y.e] - GRAVEDAD[x.e])[0];
}
function lineaRecuerdo(m, { pr = null, est = estadoRecuerdo(m) } = {}) {
  const datos = [idCorto(m.id), ['hecho', 'decision'].includes(m.tipo) ? '' : m.tipo, m.proyecto && m.proyecto !== pr ? m.proyecto : '', m.agente || '', String(m.ultimo || m.ts).slice(0, 10), m.refuerzos ? `×${m.refuerzos + 1}` : '', m.utiles ? `sirvió ${m.utiles}` : '', m.evidencia ? `comprobado: ${m.evidencia}` : '', ...(m.anclas || []).map(nombreAncla)].filter(Boolean);
  const falla = m.fallos ? ` ⚠ FALLÓ${m.fallos > 1 ? ` ${m.fallos} veces` : ''}: ${m.porque}.` : '';
  const marca = !est || (est.e === 'vigente' && !est.por) ? '' : est.e === 'revisar' ? ` ⚠ POR REVISAR: ${est.por}.` : ` (${est.por})`;
  return `- ${m.texto} (${datos.join(' · ')})${marca}${falla}`;
}
const lineaBreve = (m) => `- ${m.texto.length < 85 ? m.texto : `${m.texto.slice(0, 55).replace(/\s+\S*$/, '')}…`} (${idCorto(m.id)})`;
/** Con un tope de caracteres: los recuerdos que más calzan van enteros y, en lo que sobra, los siguientes en una línea corta. */
function repartirRecuerdos(ms, tope, entera) {
  const enteras = ms.map(entera);
  const total = enteras.reduce((x, l) => x + l.length + 1, 0);
  let usado = 0;
  let n = 0;
  while (n < ms.length && usado + enteras[n].length + 1 <= (total <= tope ? tope : tope * 0.85)) usado += enteras[n++].length + 1;
  const breves = [];
  for (const m of ms.slice(n)) {
    const l = lineaBreve(m);
    if ((usado += l.length + 1) > tope) break;
    breves.push(l);
  }
  return { enteras: enteras.slice(0, n), breves };
}
const FINALES = new WeakMap(); // por cada lectura de la memoria, cuántos ids terminan igual
/** El final de un id, si no se confunde con otro: basta para pedirlo y gasta la mitad de tokens. */
function idCorto(id) {
  if (!/^m-[a-z0-9]{8,}$/.test(id)) return id;
  const items = recuerdos();
  let m = FINALES.get(items);
  if (!m) {
    FINALES.set(items, (m = new Map()));
    for (const k of items.keys()) for (const n of [4, 6]) m.set(k.slice(-n), (m.get(k.slice(-n)) || 0) + 1);
  }
  const n = [4, 6].find((x) => m.get(id.slice(-x)) === 1);
  return n ? id.slice(-n) : id;
}
/** Un recuerdo por su id entero o por su final, si es de uno solo. */
function unRecuerdo(id) {
  const x = String(id || '').trim().replace(/^[^\w]+|[^\w]+$/g, '');
  const items = recuerdos();
  if (items.has(x) || x.length < 4) return items.get(x);
  const xs = [...items.keys()].filter((k) => k.endsWith(x));
  return xs.length === 1 ? items.get(xs[0]) : undefined;
}
const AVISO_REVISAR = 'Lo marcado POR REVISAR puede estar viejo: comprueba el código antes de seguirlo. Si sigue siendo cierto, `memoria confirmar <id>`; si no, `memoria olvidar <id>`.';
/** Lo que se sabe de un archivo: para pedirlo antes de tocarlo. */
function recuerdosDeArchivo(archivo, { proyecto, repo } = {}) {
  const [ruta, s] = String(archivo).trim().replace(/\\/g, '/').split('#');
  const rep = path.isAbsolute(ruta) ? repoDe(path.dirname(ruta)) || carpetaComoRepo(repo || path.dirname(ruta)) : repoActual({ repo, proyecto });
  if (!rep) return [];
  let abs = path.resolve(rep.raiz, ruta);
  try {
    abs = fs.realpathSync.native(abs);
  } catch (e) {
    /* un archivo nuevo o borrado: se compara por su ruta */
  }
  const rel = aBarra(path.relative(rep.raiz, abs));
  const x = leerRepos();
  return [...recuerdos().values()]
    .filter((m) => !retirado(m) && (m.anclas || []).some((a) => {
      const suyo = m.proyecto && x.proyectos[m.proyecto];
      if (!rep.nombres.includes(a.r) || (suyo && fs.existsSync(suyo) && !mismaRuta(suyo, rep.principal))) return false;
      if (s && a.s && a.s !== s) return false;
      return mismaRuta(a.a, rel) || (!fs.existsSync(path.join(rep.raiz, a.a)) && path.posix.basename(a.a) === path.posix.basename(rel));
    }))
    .map((m) => ({ m, est: estadoRecuerdo(m, rep) }))
    .sort((a, b) => b.m.refuerzos - a.m.refuerzos || String(b.m.ultimo).localeCompare(String(a.m.ultimo)));
}
function memoriaArchivo({ archivo, proyecto, repo, presupuesto_tokens }) {
  const tope = Math.min(3000, Math.max(100, Number(presupuesto_tokens) || 400)) * 4;
  const xs = recuerdosDeArchivo(archivo, { proyecto, repo });
  if (!xs.length) return `No hay recuerdos anclados a ${archivo}.`;
  const L = [];
  let usado = 0;
  for (const { m, est } of xs) {
    const l = lineaRecuerdo(m, { pr: proyecto, est });
    if (L.length && usado + l.length > tope) break;
    L.push(l);
    usado += l.length + 1;
  }
  if (L.length < xs.length) L.push(`(${xs.length - L.length} más; pide más presupuesto)`);
  if (L.some((l) => l.includes('⚠ POR REVISAR'))) L.push(AVISO_REVISAR);
  return `Lo que ya se sabe de ${archivo}:\n${L.join('\n')}`;
}
function confirmarMemoria({ id, agente, repo }) {
  const m = unRecuerdo(id);
  if (!m) return `No tengo el recuerdo "${id}".`;
  if (!m.anclas) return `${m.id} no está anclado a ningún archivo: no hay nada que confirmar.`;
  const aqui = repo ? carpetaComoRepo(repo) : repoDe(process.cwd());
  const anclas = [];
  for (const a of m.anclas) {
    const raiz = raizDeAncla(m, a, aqui);
    if (!raiz) return `No puedo confirmarlo: el repo ${a.r} no está en este equipo.`;
    const est = estadoAncla(m, a, aqui);
    const ruta = (est.por.match(/^se movió a (.+)$/) || [])[1] || a.a;
    const x = anclar(`${ruta}${a.s ? `#${a.s}` : ''}`, m.texto, { proyecto: m.proyecto, repo: raiz });
    if (x.error) return `${x.error} Si el código se movió, guarda el recuerdo de nuevo con su lugar actual y olvida ${m.id}.`;
    anclas.push(...x.anclas);
  }
  anexar(MEMORIA(), { ts: new Date().toISOString(), confirma: m.id, agente: corto(agente, 40) || undefined, anclas });
  return `Confirmado ${m.id}: vale para el código de hoy.`;
}
/** Todo lo que quedó por revisar, para ponerse al día de una vez. */
function porRevisar({ proyecto } = {}) {
  const pr = proyecto ? sinAcentos(proyecto) : null;
  const suyos = [...recuerdos().values()].filter((m) => !pr || sinAcentos(m.proyecto || '') === pr);
  const anclados = suyos.filter((m) => m.anclas && !retirado(m));
  const fuera = suyos.filter(retirado);
  const cola = fuera.length ? `\nRetirados porque fallaron (ya no se entregan; olvídalos o guarda la versión correcta):\n${fuera.slice(0, 15).map((m) => lineaRecuerdo(m, { pr: proyecto })).join('\n')}` : '';
  const xs = anclados.map((m) => ({ m, est: estadoRecuerdo(m) })).filter((x) => x.est.e === 'revisar');
  if (!xs.length) return `Nada por revisar (${anclados.length} recuerdo(s) anclados al código).${cola}`;
  return `${xs.length} de ${anclados.length} recuerdo(s) anclados por revisar:\n${xs.slice(0, 30).map((x) => lineaRecuerdo(x.m, { pr: proyecto, est: x.est })).join('\n')}\n${AVISO_REVISAR}${cola}`;
}
const VISTO = path.join(AUX, '.boveda-gancho.json');
/** Al abrir una sesión en una app conectada: en qué quedó el proyecto. */
async function ganchoInicio(e) {
  if (e.source === 'resume') return ''; // la conversación ya lo tiene
  const visto = leerJson(VISTO) || {};
  if (visto[e.session_id]) {
    delete visto[e.session_id]; // tras compactar o limpiar, lo entregado ya no está en la conversación
    fs.writeFileSync(VISTO, JSON.stringify(visto));
  }
  const dir = path.resolve(e.cwd || process.cwd());
  const nombre = proyectoConectado(dir);
  if (!nombre || !buscarProyecto(cargarIndice(), nombre)) return '';
  const ctx = await contexto({ proyecto: nombre, repo: dir, presupuesto_tokens: 500 });
  // Claude Code no siempre lee AGENTS.md por su cuenta: si CLAUDE.md no trae las instrucciones, van aquí
  let md = '';
  try {
    md = fs.readFileSync(path.join(repoDe(dir).raiz, 'CLAUDE.md'), 'utf8');
  } catch (e2) {
    /* no hay CLAUDE.md */
  }
  const guia = md.includes(MARCA[0]) || /@\.?\/?AGENTS\.md/.test(md) ? '' : `${instruccionesProyecto(nombre)}\n\n`;
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: `${guia}En qué quedó el proyecto:\n${ctx}` } });
}
// Qué pide un mensaje sobre el código: quién usa algo, o cómo se llega de una función a otra. Cada quien lo escribe distinto: se mira qué palabras trae
const PIDE_USOS = /\b(?:us(?:an?|os?|en?|es|ar|ando|ad[oa]s?|aban?|ed|ing|ages?)|utili[zc]\w+|ocup\w+|llam\w+|invo[ck]\w+|import\w*|hered\w+|instanci\w+|depend\w*|referenc\w+|call(?:s|ed|ers?|ing)?|consum\w+|instantiat\w+|rel(?:y|ies|ying) on|need(?:s|ed)|appears?|exercis\w+|renam\w+|renombr\w+|delet\w+|remov\w+|borr\w+|elimin\w+|quito|saco|cargo|romp\w+|pet[ae]n?|truen?\w+|ca(?:e|en|er|eria)|afect\w+|aparec\w+|impact\w*|huerfan\w+|muerto|desuso|nadie|alguien|firma|break\w*|broke\w*|affect\w*|orphan\w*|unused|dead|safe to|blow\w*|blast|signature|anymore|any\s?where|algun lado|alguna parte|go(?:es)? through)\b/;
// "There used to be a class…", "¿cómo se llama el archivo?", "el código heredado", "devuelve una instancia de…": traen una palabra de uso y no preguntan quién usa nada
const NO_ES_USO = /(?<![\p{L}\p{N}])(?:(?<!(?:is|are|was|were|be|been|being|gets?|['’]s)\s+(?:\S+\s+)?)used\s+to|c[oó]mo\s+(?:se\s+)?llam\p{L}*(?!\s+a(?!\p{L}))|(?:what|how)\s+(?:it|this|that|they)(?:['’]?s|['’]re|\s+(?:is|are|was|were))\s+called|what(?:['’]?s|\s+(?:is|are|was|were))\s+(?:it|this|that|they|the\s+\p{L}+)\s+called|(?:c[oó]digo|proyecto|repo\p{L}*|sistema|app)\s+(?:(?:que|lo|la|me|nos|te|le)\s+)*hered\p{L}+|hered(?:[eé]|amos)\s+(?:este|esta|el|la|una?)\s+(?:c[oó]digo|proyecto|repo\p{L}*|sistema|app)|(?:devuelv|retorn|regres|entreg)\p{L}*\s+(?:una?|la|otra)\s+(?:\p{L}+\s+)?instancias?)(?![\p{L}\p{N}])/giu;
const PIDE_CAMINO = /\b(?:lleg\w+|alcanza\w*|camino|cadena|ruta|recorrido|secuencia|flujo|hilo|saltos?|intermedi\w+|medio|conexion|conecta\w*|termina\w*|acab\w+|dispar\w+|entre|desde|hasta|pasan?|por donde|quien llama a quien|path|chain|trace|route|flow|sequence|stack|hops?|reach\w*|ends? up|eventually|somehow|between|entry point|indirect\w*|gets? (?:there|here|from|to)|getting (?:from|to)|leads? to|from|connect\w*|relat(?:ed|ion))\b|[-=]+>|→/;
const LETRA = '[\\p{L}\\p{N}_$]'; // las de un nombre en el código: tamañoMaximo, añadir_linea
const DEL_CODIGO = new RegExp(`[\\w./-]+#[\\p{L}\\p{N}_$.]+|\`[\\p{L}\\p{N}_$.]+(?:\\(\\))?\`|(?<![\\p{L}\\p{N}_$/.])(?!\\p{N})${LETRA}+(?:\\.(?!\\p{N})${LETRA}+)+(?![\\p{L}\\p{N}_$/])|${LETRA}+(?=\\(\\))|(?<![\\p{L}\\p{N}_$/.-])(?=${LETRA}*\\p{L})(?=${LETRA}*_)${LETRA}{3,}(?![\\p{L}\\p{N}_$/-])|(?<!${LETRA})\\p{Ll}+\\p{Lu}${LETRA}*`, 'gu');
/**
 * Las funciones del repo que el mensaje nombra (`cobrar()`, Pedido.total, _abrir_sesion), cada nombre con sus definiciones.
 * Si pregunta por ellas (`pide`), también las que se llaman con una palabra corriente: las más cercanas a lo que pregunta, hasta juntar `cuantas`.
 */
function nombradas(raiz, texto, pide, cuantas = 1) {
  const xs = [...new Set((texto.match(DEL_CODIGO) || []).map((x) => x.replace(/[`()]/g, '')))].slice(0, 12);
  if (!xs.length && !pide) return [];
  const mapa = mapaCodigo(raiz);
  const palabras = texto.match(new RegExp(`${LETRA}+`, 'gu'));
  const out = [];
  const poner = (x) => {
    let ds = definiciones(mapa, x);
    const dichas = ds.length > 1 ? ds.filter((d) => texto.includes(d.f) || palabras.includes(d.clase)) : [];
    if (dichas.length) ds = dichas;
    if (ds.length && ds.length <= (pide ? 3 : 1) && !out.some(([d]) => d.f === ds[0].f && d.l === ds[0].l)) out.push(ds);
  };
  xs.forEach(poner);
  if (pide && out.length < cuantas) {
    const hay = new Set(Object.values(mapa).flatMap(([, sims]) => sims.map((s) => s[0].split('.').pop())));
    const pregunta = palabras.map((x) => pide.test(sinAcentos(x)));
    const lejos = (i) => Math.min(...pregunta.map((si, k) => (si ? Math.abs(i - k) + (k > i ? 0.5 : 0) : Infinity)));
    const dichas = new Set(sinRodeos(texto).match(new RegExp(`${LETRA}+`, 'gu'))); // en "find the code that…", "find" es de la pregunta
    const fuera = new Set(texto.replace(RUTA_DICHA, ' ').match(new RegExp(`${LETRA}+`, 'gu'))); // la de "cobrar, de src/validar.js" es cobrar
    const sueltas = palabras.map((x, i) => ({ x, i })).filter(({ x, i }) => !pregunta[i] && x.length > 2 && dichas.has(x) && hay.has(x) && !VACIAS.has(sinAcentos(x)) && !xs.some((y) => y.split(/[.#]/).includes(x)));
    for (const { x } of sueltas.sort((a, b) => fuera.has(b.x) - fuera.has(a.x) || lejos(a.i) - lejos(b.i))) if (out.length < cuantas && (fuera.has(x) || !out.length)) poner(x);
  }
  return out.slice(0, 2);
}
/** Al escribir un mensaje en una app conectada: los recuerdos y las funciones que toca. Si nada calza bien, no dice nada. */
function ganchoPedido(e) {
  const completo = String(e.prompt || '');
  const pedido = completo.slice(0, 1500);
  const dir = path.resolve(e.cwd || process.cwd());
  const nombre = proyectoConectado(dir);
  if (!nombre || /^\s*[/!#]/.test(pedido)) return '';
  const n = conceptos(pedido, true).size;
  if (n < 2) return ''; // "sigue", "dale", "ok gracias"
  const visto = leerJson(VISTO) || {};
  const clave = e.session_id || '';
  const ya = new Set(visto[clave] || []);
  let aviso2 = '';
  let entero = false; // la respuesta exacta a lo que pregunta: no se recorta como el resto
  const largo = completo.length > 400; // un error pegado nombra de todo
  const C = [];
  let hallado = [];
  const r = repoDe(dir);
  if (r) {
    if (PIDE_PANORAMA.test(pedido)) {
      const t = partesCodigo(r.raiz, 1600);
      if (t) C.push(t);
    } else {
      const dicho = pedido.replace(NO_ES_USO, ' · ');
      const llano = sinAcentos(dicho);
      let parecidas = null;
      const candidatas = () => (parecidas = parecidas || buscarCodigo(r.raiz, completo, largo ? 8 : 5));
      const enCodigo = (pedido.match(DEL_CODIGO) || []).join(' ');
      const deCodigo = (d) => enCodigo.includes(d.n) || /[_$\d]|\p{Ll}\p{Lu}/u.test(d.n); // y no una palabra corriente, como "register"
      const pideOtra = (ds, camina) => {
        const x = ds.length ? describeOtra(dicho, ds, !ds.some(deCodigo)) : '';
        if (x !== 'quizá') return x;
        if (directa(dicho, ds, camina)) return '';
        const c = candidatas().find((y) => !ds.some((d) => d.n === y.nombre.split('.').pop()));
        return c && c.van > 3 ? 'ambas' : '';
      };
      const extremos = !largo && PIDE_CAMINO.test(llano) ? nombradas(r.raiz, dicho, PIDE_CAMINO, 2) : [];
      const camina = extremos.length > 1;
      const describe = !camina ? '' : extremos.every((ds) => ds.some(deCodigo)) ? describeOtra(dicho, extremos.flat()).replace('quizá', '') : pideOtra(extremos.flat(), true);
      const camino = camina && cadenaPedida(r.raiz, extremos);
      const contesta = camino && !describe; // si además parece hablar de otra función, van el camino y todo lo demás
      const exacto = camino ? [camino] : [];
      const pide = !contesta && PIDE_USOS.test(llano);
      const dichas = largo || contesta ? [] : camina ? extremos.flat() : nombradas(r.raiz, dicho, pide && PIDE_USOS).flat();
      const otra = camina ? describe : pideOtra(dichas);
      // Si lo que se pregunta es quién la usa, va la lista entera: pedirla aparte es otra vuelta. Si solo la nombra para describir otra, o pregunta qué
      // hay dentro de ella, van las candidatas
      const entera = pide && !otra;
      const vista = (d) => `${entera ? 'todos los ' : ''}usos ${d.f}:${d.completo}`;
      const suyas = dichas.filter((d) => !ya.has(vista(d)) && otra !== 'dentro' && (otra !== 'otra' || enCodigo.includes(d.n)));
      for (const d of suyas) {
        exacto.push(usos({ funcion: `${d.f}#${nombreDe(d)}`, repo: r.raiz, proyecto: nombre, presupuesto_tokens: Math.round(entera ? 1500 / suyas.length : otra === 'ambas' ? 600 / suyas.length : 300) }));
        ya.add(vista(d));
      }
      entero = Boolean(contesta || (entera && suyas.length));
      // Se dice antes de la lista, y así de claro: si no, la IA la vuelve a buscar con grep y gasta el doble. Si no consta que pregunten eso, con un "si"
      const siEsEso = directa(dicho, contesta ? extremos.flat() : dichas, contesta) ? '' : `Si preguntan ${contesta ? 'cómo se llega de una a otra' : 'quién la usa'}: `;
      if (camina && !camino && !otra) {
        const [desde, hasta] = extremos.map(([d]) => d).sort((a, b) => pedido.indexOf(a.n) - pedido.indexOf(b.n)).map(nombreDe);
        C.push(`${camino === null || porLeer(r.raiz) ? 'Hasta donde alcancé a leer, no' : 'No'} encontré llamadas que lleven de ${desde} a ${hasta}, ni al revés. Puede haber un paso que el código no deja claro.${suyas.length ? ' Quién usa a cada una:' : ''}`);
      } else if (entero && exacto.every((t) => t.includes(COMPROBADO))) C.push(`${siEsEso}RESPUESTA YA COMPROBADA, recién calculada sobre el código actual${exacto.some((t) => t.includes(MENOS)) ? ', menos lo que dice "posible"' : ''}: contesta con esto, sin usar herramientas para repetirlo.`);
      C.push(...exacto);
      hallado = contesta || (suyas.length && !otra) ? [] : candidatas();
      // Con una sola palabra que calce es casualidad, salvo que pregunten por una función o un archivo
      const viene = hallado.length > 0 && (hallado[0].van > 1 || otra === 'dentro' || (!largo && PREGUNTA_DONDE.test(pedido) && DE_CODIGO.test(pedido)));
      const xs = hallado.filter((c) => viene && c.sc >= hallado[0].sc * 0.5 && !ya.has(`${c.archivo}:${c.nombre}`));
      // Con una candidata muy por encima de las demás, la lista acierta casi siempre: otra búsqueda sobra. Con un empate hay que mirar
      const clara = !largo && xs[0] === hallado[0] && !(hallado[1] && hallado[1].sc > hallado[0].sc * 0.9) && !porLeer(r.raiz) && PREGUNTA_DONDE.test(pedido);
      if (xs.length) C.push(`Código que más se le parece, leído recién (línea y función · qué dice de sí misma ← quién la usa${porLeer(r.raiz) ? `; ${porLeer(r.raiz)}` : ''})${clara ? '. Si una es la que preguntan, contesta con esa línea, sin buscarla otra vez' : ''}:`, ...lineasCodigo(xs, r.raiz));
      for (const c of xs) ya.add(`${c.archivo}:${c.nombre}`);
    }
  }
  const L = [];
  const p = buscarProyecto(cargarIndice(), nombre);
  const pr = p && path.basename(p.rel, '.md');
  if (pr) {
    const items = recuerdosDe(pr);
    // Quién la usa, cómo se llega o dónde está: lo contesta el código. De la memoria va solo lo que habla de lo mismo
    const preguntaCodigo = !largo && (entero || (hallado.length > 0 && PREGUNTA_DONDE.test(pedido) && DE_CODIGO.test(pedido) && !PIDE_CAMBIO.test(pedido)));
    const puntos = puntuarRecuerdos(items, preguntaCodigo ? sinRodeos(pedido) : pedido);
    const minimo = largo ? 3 : preguntaCodigo ? 2 : 0; // palabras en común, además del significado
    const orden = items.map((m) => ({ m, s: puntos(m) * ((m.fallos || 0) > (m.utiles || 0) ? 0.4 : 1) })).filter((x) => x.s && x.m.van > 1 && x.m.iguales >= minimo).sort((a, b) => b.s - a.s);
    const cerca = nuevosAntes(orden.filter((x) => x.s >= orden[0].s * 0.35).slice(0, 24).map((x) => x.m));
    const xs = cerca.filter((m) => !ya.has(m.id));
    const muchos = items.length > MUCHOS;
    // Un error pegado, o un tema del que ningún recuerdo habla: solo unos pocos, por si acaso
    const pocos = largo || preguntaCodigo || (muchos && puntos.conoce < 0.5);
    const { enteras, breves } = pocos ? { enteras: xs.slice(0, preguntaCodigo ? 2 : 5).map((m) => lineaRecuerdo(m, { pr })), breves: [] } : repartirRecuerdos(xs, muchos ? 1500 : 2400, (m) => lineaRecuerdo(m, { pr }));
    if (enteras.length) L.push('Decisiones y errores anteriores que quizá toca (ignora lo que no venga al caso):', ...enteras);
    if (breves.length) L.push('También (enteros: `memoria ver <id> <id>`):', ...breves);
    for (const m of xs.slice(0, enteras.length)) ya.add(m.id);
    if (L.some((l) => l.includes('⚠ POR REVISAR'))) L.push(AVISO_REVISAR);
    // Con muchos recuerdos, el que decide puede estar escrito con otras palabras. Se pide una vez por tema, no en cada mensaje,
    // y no si la memoria casi no conoce las palabras del mensaje: habla de otra cosa
    if (muchos && !largo && !preguntaCodigo && puntos.conoce >= 0.25 && xs.length * 2 >= cerca.length) aviso2 = `Hay ${items.length} recuerdos y estos son los que más se parecen a tus palabras, pero la regla que manda suele estar escrita con otras. Salvo que solo pregunten por el código o sea un cambio trivial, antes de responder ejecuta UNA vez \`node ${PUENTE} memoria mas "8 a 14 sinónimos y términos formales de lo pedido" --de ${(clave.match(/^[\w-]{6}/) || ['x'])[0]}\`: trae solo los que faltan. Aplica la regla que corresponda y dila.`;
  }
  L.push(...C);
  if (!L.length && !aviso2) return '';
  anotarVisto(clave, ya, pedido);
  const additionalContext = `${recortar(`Del vault, para este mensaje:\n${L.join('\n')}`, entero ? 9000 : 3600)}${aviso2 ? `\n${aviso2}` : ''}`;
  medir('gancho', 'mensaje', additionalContext.length);
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext } });
}
/**
 * Gancho de Claude Code: cuando la IA lee o va a editar un archivo, le entrega lo que ya se sabe de él, una vez por sesión.
 * Nunca bloquea ni falla: ante cualquier problema no dice nada.
 */
async function gancho() {
  plazo = Date.now() + PLAZO_AVISO;
  try {
    const e = JSON.parse(fs.readFileSync(0, 'utf8'));
    if (e.hook_event_name === 'SessionStart') return await ganchoInicio(e);
    if (e.hook_event_name === 'UserPromptSubmit') return ganchoPedido(e);
    const archivo = e.tool_input && (e.tool_input.file_path || e.tool_input.notebook_path);
    if (!archivo || !['PreToolUse', 'PostToolUse'].includes(e.hook_event_name)) return '';
    const xs = recuerdosDeArchivo(path.resolve(e.cwd || process.cwd(), archivo));
    if (!xs.length) return '';
    const visto = leerJson(VISTO) || {};
    const clave = `${e.session_id || ''}${e.agent_id ? `/${e.agent_id}` : ''}`;
    const ya = new Set(visto[clave] || []);
    const nuevos = xs.filter(({ m }) => !ya.has(m.id)).slice(0, 6);
    if (!nuevos.length) return '';
    delete visto[clave]; // al final: se conservan las 30 sesiones más recientes
    visto[clave] = [...ya, ...nuevos.map((x) => x.m.id)];
    fs.writeFileSync(VISTO, JSON.stringify(Object.fromEntries(Object.entries(visto).slice(-30))));
    const L = nuevos.map(({ m, est: x }) => lineaRecuerdo(m, { est: x }));
    if (L.some((l) => l.includes('⚠ POR REVISAR'))) L.push(AVISO_REVISAR);
    const additionalContext = `Memoria del vault sobre ${path.basename(archivo)} (decisiones y errores anteriores):\n${L.join('\n')}`;
    medir('gancho', path.basename(archivo), additionalContext.length);
    return JSON.stringify({ hookSpecificOutput: { hookEventName: e.hook_event_name, additionalContext } });
  } catch (e) {
    return '';
  }
}

function recuerdos() {
  let st;
  try {
    st = fs.statSync(MEMORIA());
  } catch (e) {
    return new Map();
  }
  if (MEMO_RECUERDOS && MEMO_RECUERDOS.bytes === st.size && MEMO_RECUERDOS.mtime === st.mtimeMs) return MEMO_RECUERDOS.items;
  const items = new Map();
  for (const e of leerJsonl(MEMORIA())) {
    if (e.id && e.texto) items.set(e.id, { ...e, refuerzos: Number(e.refuerzos) || 0, ultimo: e.ultimo || e.ts, k: tokens(`${e.texto} ${(e.etiquetas || []).join(' ')} ${(e.anclas || []).map(nombreAncla).join(' ')}`) });
    else if (e.refuerza && items.has(e.refuerza)) {
      const m = items.get(e.refuerza);
      m.refuerzos++;
      m.ultimo = e.ts;
      if (e.anclas) m.anclas = e.anclas;
      if (e.cuando) m.cuando = e.cuando;
    } else if (e.confirma && items.has(e.confirma)) {
      // Alguien comprobó que sigue siendo cierto con el código de hoy: las huellas se renuevan
      const m = items.get(e.confirma);
      m.ultimo = e.ts;
      m.anclas = e.anclas;
      m.fallos = 0;
    } else if (e.sirvio && items.has(e.sirvio)) {
      const m = items.get(e.sirvio);
      m.utiles = (m.utiles || 0) + 1;
      m.ultimo = e.ts;
    } else if (e.fallo && items.has(e.fallo)) {
      const m = items.get(e.fallo);
      m.fallos = (m.fallos || 0) + 1;
      m.porque = e.motivo;
    } else if (e.olvida) items.delete(e.olvida);
  }
  MEMO_RECUERDOS = { bytes: st.size, mtime: st.mtimeMs, items };
  return items;
}
const MUCHOS = 60; // desde aquí, lo que más se parece a un mensaje puede no incluir la regla que decide
const recuerdosDe = (pr) => [...recuerdos().values()].filter((m) => !retirado(m) && (!m.proyecto || m.proyecto === pr));
const claveSuelta = () => `cli ${process.cwd()}`; // fuera de una sesión de Claude Code, lo entregado se recuerda por carpeta
/** Anota qué se entregó en una sesión, para no repetirlo. Se conservan las 30 más recientes. */
function anotarVisto(clave, ya, pide) {
  const visto = leerJson(VISTO) || {};
  delete visto[clave];
  visto[clave] = [...[...ya].filter((x) => !x.startsWith('pide ')), `pide ${corto(pide, 600)}`];
  try {
    fs.mkdirSync(path.dirname(VISTO), { recursive: true });
    fs.writeFileSync(VISTO, JSON.stringify(Object.fromEntries(Object.entries(visto).slice(-30))));
  } catch (e) {
    /* solo lectura: a lo sumo se repite algo ya entregado */
  }
}
/**
 * Segunda mirada, con las palabras que la IA sabe que usaría el equipo: pocos recuerdos y sin repetir los ya entregados.
 * Una regla rara vez está escrita como la pide alguien, y traducir una cosa en la otra lo hace mejor un modelo que un buscador.
 */
function masRecuerdos({ consulta, proyecto, repo, de }) {
  const q = String(consulta || '').trim();
  if (!q) return 'Escribe de 8 a 14 palabras: sinónimos y términos formales de lo que buscas.';
  const nombre = proyecto || proyectoConectado(repo ? path.resolve(repo) : undefined);
  const p = nombre ? buscarProyecto(cargarIndice(), nombre) : null;
  if (nombre && !p) return `No existe el proyecto "${nombre}". ${listaProyectos()}`;
  const visto = leerJson(VISTO) || {};
  const clave = (de && Object.keys(visto).reverse().find((k) => k.startsWith(de))) || claveSuelta();
  const ya = new Set(visto[clave] || []);
  const pide = ([...ya].find((x) => x.startsWith('pide ')) || '').slice(5);
  const items = recuerdosDe(p ? path.basename(p.rel, '.md') : undefined);
  const puntos = (t) => {
    const f = puntuarRecuerdos(items, t);
    const xs = items.map((m) => f(m) * ((m.fallos || 0) > (m.utiles || 0) ? 0.4 : 1));
    const max = xs.reduce((a, b) => Math.max(a, b), 0) || 1;
    return xs.map((x) => x / max);
  };
  const [suyas, delMensaje] = [puntos(q), pide ? puntos(pide) : []];
  const orden = items.map((m, i) => ({ m, s: suyas[i] && suyas[i] + 0.6 * (delMensaje[i] || 0) })).filter((x) => x.s && !ya.has(x.m.id)).sort((a, b) => b.s - a.s);
  const xs = nuevosAntes(orden.slice(0, 12).map((x) => x.m));
  if (!xs.length) return 'No hay más recuerdos que se parezcan a eso.';
  const pr = p && path.basename(p.rel, '.md');
  const L = xs.map((m) => lineaRecuerdo(m, { pr }));
  anotarVisto(clave, [...ya, ...xs.map((m) => m.id)], pide || q);
  const out = `Más recuerdos, sin repetir los que ya tienes:\n${L.join('\n')}${L.some((l) => l.includes('⚠ POR REVISAR')) ? `\n${AVISO_REVISAR}` : ''}`;
  medir('mas', corto(q, 80), out.length);
  return out;
}
/** Falló dos veces más de las que sirvió: deja de entregarse, pero no se borra (sale en `memoria revisar`). */
const retirado = (m) => (m.fallos || 0) - (m.utiles || 0) >= 2;
/** Qué pasó al usar un recuerdo: lo que sirve sube y lo que hace fallar baja hasta retirarse. */
function evidenciaMemoria({ id, motivo, texto, agente }, sirvio) {
  const m = unRecuerdo(id);
  if (!m) return `No tengo el recuerdo "${id}".`;
  const por = corto(motivo || texto || '', 160);
  if (!sirvio && por.length < 4) return 'Di en pocas palabras qué falló: sin el motivo, la próxima vez no se sabrá por qué dudar de él.';
  if (SECRETO.test(por)) return 'No guardo eso: parece una clave, un token o una contraseña.';
  anexar(MEMORIA(), { ts: new Date().toISOString(), [sirvio ? 'sirvio' : 'fallo']: m.id, motivo: por || undefined, agente: corto(agente, 40) || undefined });
  if (sirvio) return `Anotado: ${m.id} sirvió. Saldrá antes la próxima vez.`;
  return retirado({ ...m, fallos: (m.fallos || 0) + 1 }) ? `Anotado, y retiro ${m.id}: falló más de lo que sirvió. Ya no se entrega; si hay una versión correcta, guárdala.` : `Anotado: ${m.id} saldrá con el aviso de que falló.`;
}
// Las claves viven en el Llavero de Obsidian, nunca en notas: la memoria es texto plano dentro del vault
const SECRETO = /\b(sk-[A-Za-z0-9_-]{16,}|sk-ant-[A-Za-z0-9_-]{16,}|gh[pous]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[abpr]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,})|(contraseña|password|passwd|api[_ -]?key|token)\s*[:=]\s*\S{6,}/i;
function guardarMemoria({ texto, tipo, agente, etiquetas, ejecucion, proyecto, archivo, repo, evidencia, reemplaza, cuando }) {
  const t = sinAcentos(tipo || 'hecho');
  if (!TIPOS_MEMORIA.includes(t)) return `Tipo de recuerdo: ${TIPOS_MEMORIA.join(', ')}.`;
  const txt = corto(texto, 500);
  if (txt.length < 8) return 'El recuerdo está vacío o es muy corto: escribe una o dos frases que sirvan la próxima vez.';
  const ev = corto(evidencia, 120) || undefined;
  const cu = corto(cuando, 160) || undefined; // cómo lo pediría alguien: así aparece aunque se pregunte con otras palabras
  if ([txt, ev, cu].some((x) => x && SECRETO.test(x))) return 'No guardo eso: parece una clave, un token o una contraseña. Las claves van en el Llavero, no en el vault.';
  if (!proyecto) proyecto = proyectoConectado(repo ? path.resolve(repo) : undefined);
  const p = proyecto ? buscarProyecto(cargarIndice(), proyecto) : null;
  if (proyecto && !p) return `No existe el proyecto "${proyecto}". ${listaProyectos()}`;
  const pr = p ? path.basename(p.rel, '.md') : undefined;
  let anclas;
  if (listaDe(archivo).length) {
    const x = anclar(archivo, txt, { proyecto: pr, repo });
    if (x.error) return x.error;
    anclas = x.anclas;
  }
  const pedidos = listaDe(reemplaza);
  const sinEse = pedidos.find((x) => !unRecuerdo(x));
  if (sinEse) return `No tengo el recuerdo "${sinEse}": no guardé nada.`;
  const viejos = pedidos.map((x) => unRecuerdo(x).id);
  const k = new Set(tokens(txt));
  for (const m of viejos.length ? [] : recuerdos().values()) {
    if (m.tipo !== t || m.proyecto !== pr) continue;
    let comunes = 0;
    const suyas = new Set(tokens(`${m.texto} ${(m.etiquetas || []).join(' ')}`));
    for (const x of suyas) if (k.has(x)) comunes++;
    if (comunes / (k.size + suyas.size - comunes || 1) >= 0.8) {
      anexar(MEMORIA(), { ts: new Date().toISOString(), refuerza: m.id, agente: corto(agente, 40) || undefined, anclas, cuando: cu });
      return `Ya lo sabía (${m.id}): lo reforcé, así pesa más la próxima vez.`;
    }
  }
  const yo = { texto: txt };
  const similares = viejos.length ? [] : [...recuerdos().values()].filter((m) => m.proyecto === pr && !retirado(m) && parecidoRecuerdos(m, yo) >= 0.5).slice(-2);
  const id = `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  anexar(MEMORIA(), { id, ts: new Date().toISOString(), tipo: t, agente: corto(agente, 40) || undefined, proyecto: pr, texto: txt, etiquetas: listaDe(etiquetas).slice(0, 8), ejecucion: ejecucion ? corto(ejecucion, 70) : undefined, evidencia: ev, anclas, cuando: cu });
  for (const v of viejos) anexar(MEMORIA(), { ts: new Date().toISOString(), olvida: v, motivo: `reemplazado por ${id}` });
  // Una decisión sobre el código también la quiere ver la persona, en la nota de su proyecto
  let enNota = '';
  if (anclas && pr && t === 'decision') {
    try {
      const res = agregarASeccion(p.rel, 'Decisiones', `- ${hoy()}: ${txt} (${anclas.map((a) => `\`${nombreAncla(a)}\``).join(', ')})`);
      if (/^Listo/.test(res)) enNota = ' También quedó en las Decisiones de su nota.';
    } catch (e) {
      /* la nota no se puede escribir: el recuerdo ya está guardado */
    }
  }
  return `Guardado ${id}${pr ? ` en ${pr}` : ''}${anclas ? `, anclado a ${anclas.map(nombreAncla).join(', ')}` : ''}${viejos.length ? `, en lugar de ${viejos.join(', ')}` : ''}.${enNota}${similares.length ? `\nYa había algo parecido. Si esto lo cambia, olvida el viejo (\`memoria olvidar <id>\`):\n${similares.map((m) => `- ${corto(m.texto, 160)} (${m.id})`).join('\n')}` : ''}`;
}
function olvidarMemoria({ id, motivo }) {
  const m = unRecuerdo(id);
  if (!m) return `No tengo el recuerdo "${id}".`;
  anexar(MEMORIA(), { ts: new Date().toISOString(), olvida: m.id, motivo: corto(motivo, 200) });
  return `Olvidado ${m.id}: ya no aparece en el contexto.`;
}
/** Reescribe la memoria aplicando refuerzos y olvidos. Mecánico y sin IA; antes guarda un respaldo. */
function compactarMemoria() {
  const abs = MEMORIA();
  for (let intento = 0; intento < 3; intento++) {
    let st;
    try {
      st = fs.statSync(abs);
    } catch (e) {
      return 'No hay memoria todavía.';
    }
    const antes = leerJsonl(abs).length;
    const items = [...recuerdos().values()].map(({ k, pal, van, iguales, ...m }) => m); // sin lo que se calcula al buscar
    respaldar(abs, 'memoria.jsonl');
    const tmp = `${abs}.boveda-tmp`;
    fs.writeFileSync(tmp, items.map((m) => JSON.stringify(m)).join('\n') + (items.length ? '\n' : ''));
    if (fs.statSync(abs).size !== st.size) {
      fs.unlinkSync(tmp); // alguien anotó mientras tanto: se vuelve a intentar con lo nuevo
      continue;
    }
    fs.renameSync(tmp, abs);
    MEMO_RECUERDOS = null;
    return `Memoria compactada: ${antes} líneas → ${items.length} recuerdos.`;
  }
  return 'La memoria se está usando mucho ahora mismo; intenta compactar más tarde.';
}
// ───────────── Conectar la carpeta de una app con su proyecto ─────────────
const PUENTE = '.raiz/boveda.cjs'; // .cjs: funciona aunque la app sea de módulos ES
const MARCA = ['<!-- raiz:inicio -->', '<!-- raiz:fin -->'];
const AJUSTES_CLAUDE = '.claude/settings.local.json';
/** El proyecto conectado a una carpeta, o null. */
function proyectoConectado(dir = process.cwd()) {
  const r = repoDe(dir);
  const con = leerRepos().conectados || {};
  const k = r && Object.keys(con).find((d) => mismaRuta(d, r.principal));
  return k ? con[k] : null;
}
const instruccionesProyecto = (nombre) => [
  `Memoria en un vault de Obsidian (proyecto "${nombre}"). Si no existe \`${PUENTE}\`, ignora esta sección. \`B\` = \`node ${PUENTE}\`.`,
  `- Si el mensaje trae "Del vault, para este mensaje", parte de ahí. Si no, antes de cambiar código, una vez: \`B contexto "tarea"\` (estado, decisiones, errores y código).`,
  `- Código, en vez de grep: \`B contexto "qué hace" --alcance codigo\`, \`B usos archivo#función\`, \`B camino A B\`. Una respuesta basta: comprueba solo lo "posible".`,
  `- Guarda lo que sirva otra vez, con su porqué y sin claves: \`B memoria guardar <decision|error|procedimiento> "…" --cuando "cómo lo pediría alguien, con palabras corrientes" --archivo ruta#función\` (\`--reemplaza <id>\` si cambia otra). Si uno sirvió o falló: \`B memoria <sirvio|fallo> <id> "motivo"\`. POR REVISAR: mira el código y \`B memoria <confirmar|olvidar> <id>\`.`,
  `- Al terminar un cambio: \`B reemplazar "${nombre}" "Estado actual" "qué funciona, qué falta"\`.`,
].join('\n');
function ponerBloque(abs, cuerpo) {
  const hay = fs.existsSync(abs);
  const antes = hay ? fs.readFileSync(abs, 'utf8') : '';
  const eol = antes.includes('\r\n') ? '\r\n' : '\n';
  const limpio = quitarBloque(antes);
  const bloque = `${MARCA[0]}\n## Memoria del proyecto\n${cuerpo}\n${MARCA[1]}\n`.replace(/\n/g, eol);
  const nuevo = limpio.trim() ? `${limpio.replace(/\s+$/, '')}${eol}${eol}${bloque}` : bloque;
  if (nuevo !== antes) fs.writeFileSync(abs, nuevo);
}
function quitarBloque(txt) {
  const a = txt.indexOf(MARCA[0]);
  const b = txt.indexOf(MARCA[1], a);
  if (a < 0 || b < 0) return txt;
  const antes = txt.slice(0, a).replace(/\s+$/, '');
  const luego = txt.slice(b + MARCA[1].length).replace(/^\s+/, '');
  const eol = txt.includes('\r\n') ? '\r\n' : '\n';
  return antes && luego ? `${antes}${eol}${eol}${luego}` : antes ? antes + eol : luego;
}
/** Quita de los ajustes de Claude Code lo que puso `conectar`, y nada más. */
function sinLoNuestro(aj) {
  const hooks = {};
  for (const [ev, lista] of Object.entries(aj.hooks || {})) {
    const queda = (Array.isArray(lista) ? lista : [])
      .map((x) => ({ ...x, hooks: (x.hooks || []).filter((h) => !String(h.command || '').includes(PUENTE)) }))
      .filter((x) => x.hooks.length);
    if (queda.length) hooks[ev] = queda;
  }
  const allow = ((aj.permissions || {}).allow || []).filter((p) => !String(p).startsWith(`Bash(node ${PUENTE}`));
  const permissions = { ...(aj.permissions || {}), allow };
  if (!allow.length) delete permissions.allow;
  const out = { ...aj, hooks, permissions };
  if (!Object.keys(hooks).length) delete out.hooks;
  if (!Object.keys(permissions).length) delete out.permissions;
  return out;
}
function leerAjustes(abs) {
  if (!fs.existsSync(abs)) return {};
  const txt = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  if (!txt.trim()) return {};
  const x = JSON.parse(txt);
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error('no es un objeto');
  return x;
}
const gitDe = (r) => path.join(r.principal, '.git');
function excluir(r, poner) {
  const abs = path.join(gitDe(r), 'info', 'exclude');
  if (!fs.existsSync(gitDe(r))) return false;
  const suyas = ['/.raiz/', `/${AJUSTES_CLAUDE}`];
  const antes = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
  const lineas = antes.split(/\r?\n/).filter((l) => !suyas.includes(l.trim()));
  while (lineas.length && !lineas[lineas.length - 1].trim()) lineas.pop();
  if (poner) lineas.push(...suyas);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, lineas.length ? `${lineas.join('\n')}\n` : '');
  return true;
}
function carpetaDeApp(carpeta) {
  const dir = path.resolve(String(carpeta || process.cwd()));
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return { error: `No existe la carpeta ${dir}.` };
  const r = carpetaComoRepo(dir);
  const real = fs.realpathSync.native(RAIZ);
  const dentro = (a, b) => { const x = path.relative(a, b); return !x || (!x.startsWith('..') && !path.isAbsolute(x)); };
  if (dentro(real, r.raiz) || dentro(r.raiz, real)) return { error: 'Esa carpeta es la del vault, está dentro o lo contiene. Indica la carpeta de tu app.' };
  if (dentro(r.raiz, fs.realpathSync.native(require('os').homedir()))) return { error: 'Esa es tu carpeta personal entera. Indica la carpeta de tu app.' };
  return { r };
}
/** Una vez por app: crea su proyecto, deja un puente local y le dice a cada IA cómo usarlo. Se puede repetir sin duplicar nada. */
function conectar({ carpeta, proyecto, resumen, stack } = {}) {
  const { r, error } = carpetaDeApp(carpeta);
  if (error) return error;
  const previo = proyectoConectado(r.raiz);
  const L = [];
  let p = buscarProyecto(cargarIndice(), proyecto || previo || r.nombre);
  if (!p) {
    const res = crearProyecto({ nombre: proyecto || r.nombre, resumen, repo: r.nombre, stack });
    if (!/^Creado/.test(res)) return res;
    p = { rel: res.match(/^Creado (.+?\.md)\./)[1] };
    L.push(`Creé la nota ${p.rel}.`);
  } else L.push(`Usa la nota ${p.rel}, que ya existía.`);
  const nombre = path.basename(p.rel, '.md');
  const x = leerRepos();
  const otra = Object.entries(x.conectados || {}).find(([d, n]) => n === nombre && !mismaRuta(d, r.principal) && fs.existsSync(path.join(d, PUENTE)));
  if (otra) return `El proyecto "${nombre}" ya está conectado a ${otra[0]}. Usa otro nombre con --proyecto, o desconecta esa carpeta primero.`;
  // El puente: la ruta del vault queda solo en este archivo, que no se sube al repo
  fs.mkdirSync(path.join(r.raiz, '.raiz'), { recursive: true });
  const guion = aBarra(__filename);
  fs.writeFileSync(
    path.join(r.raiz, PUENTE),
    `// Puente local a la memoria de tu vault. Lo creó \`boveda conectar\`; no se sube al repo.\nconst guion = ${JSON.stringify(guion)};\nif (require('fs').existsSync(guion)) {\n  process.env.RAIZ_VAULT = process.env.RAIZ_VAULT || ${JSON.stringify(aBarra(RAIZ))};\n  require(guion).principal();\n} else if (process.argv[2] !== 'gancho') console.log('No encuentro el vault en ' + guion + '. Si lo moviste, vuelve a conectar esta carpeta desde ahí.');\n`
  );
  const excluido = excluir(r, true);
  x.repos[r.nombre] = r.principal;
  x.proyectos[nombre] = r.principal;
  x.conectados = Object.fromEntries(Object.entries(x.conectados || {}).filter(([d]) => !mismaRuta(d, r.principal)));
  x.conectados[r.principal] = nombre;
  fs.writeFileSync(REPOS, JSON.stringify(x, null, 1));
  // Codex, OpenCode, Cursor y otros leen AGENTS.md; Gemini CLI, GEMINI.md; Claude Code además recibe los ganchos
  const tocados = ['AGENTS.md', ...['GEMINI.md', 'CLAUDE.md'].filter((f) => fs.existsSync(path.join(r.raiz, f)) && !/@\.?\/?AGENTS\.md/.test(fs.readFileSync(path.join(r.raiz, f), 'utf8')))];
  for (const f of tocados) ponerBloque(path.join(r.raiz, f), instruccionesProyecto(nombre));
  L.push(`Agregué una sección al ${tocados.join(' y ')} de la app (sin rutas de tu equipo: puedes subirla o no).`);
  // Claude Code lee CLAUDE.md y, solo en sus versiones nuevas y si no hay otro, AGENTS.md: con esta línea le llega una vez en todas, y el aviso no la repite.
  // Si el AGENTS.md ya era de la persona no se crea: apagaría los que tenga en las subcarpetas
  const deLaPersona = quitarBloque(fs.readFileSync(path.join(r.raiz, 'AGENTS.md'), 'utf8')).trim();
  if (!deLaPersona && !['CLAUDE.md', '.claude/CLAUDE.md'].some((f) => fs.existsSync(path.join(r.raiz, f)))) {
    fs.writeFileSync(path.join(r.raiz, 'CLAUDE.md'), `${MARCA[0]}\n@AGENTS.md\n${MARCA[1]}\n`);
    L.push('Creé un CLAUDE.md de una línea que incluye ese AGENTS.md: así Claude Code lo lee una sola vez.');
  }
  const absAj = path.join(r.raiz, AJUSTES_CLAUDE);
  let seguido = false;
  try {
    require('child_process').execFileSync('git', ['-C', r.raiz, 'ls-files', '--error-unmatch', AJUSTES_CLAUDE], { stdio: 'ignore', timeout: 4000 });
    seguido = true;
  } catch (e) {
    /* no está en git: es lo normal */
  }
  if (seguido) L.push(`No toqué ${AJUSTES_CLAUDE} porque está subido a git y llevaría la ruta de tu equipo: el aviso automático de Claude Code queda apagado.`);
  else {
    try {
      const aj = sinLoNuestro(leerAjustes(absAj));
      const h = [{ type: 'command', command: `node "${aBarra(path.join(r.raiz, PUENTE))}" gancho`, timeout: 10 }];
      aj.hooks = aj.hooks || {};
      for (const [ev, matcher] of [['SessionStart', 'startup|clear|compact'], ['UserPromptSubmit'], ['PostToolUse', 'Read'], ['PreToolUse', 'Edit|Write']]) aj.hooks[ev] = [...(aj.hooks[ev] || []), { ...(matcher && { matcher }), hooks: h }];
      aj.permissions = aj.permissions || {};
      aj.permissions.allow = [...(aj.permissions.allow || []), `Bash(node ${PUENTE} contexto:*)`, `Bash(node ${PUENTE} memoria:*)`, `Bash(node ${PUENTE} usos:*)`, `Bash(node ${PUENTE} camino:*)`];
      fs.mkdirSync(path.dirname(absAj), { recursive: true });
      fs.writeFileSync(absAj, `${JSON.stringify(aj, null, 2)}\n`);
      L.push('Claude Code recibirá el estado del proyecto al abrir, lo que toca tu mensaje al enviarlo y lo que se sabe de cada archivo al tocarlo. Puede usar `contexto` y `memoria` sin pedirte permiso cada vez; lo demás te lo pregunta.');
    } catch (e) {
      L.push(`No toqué ${AJUSTES_CLAUDE}: no es un JSON válido (${e.message}). Arréglalo y vuelve a conectar para tener el aviso automático.`);
    }
  }
  try {
    const n = Object.keys(mapaCodigo(r.raiz)).length; // el primer mensaje no espera
    if (n) L.push(`Leí ${n} archivo(s) de código.${porLeer(r.raiz) ? ` ${ojoMapa(r.raiz)}` : ''}`);
  } catch (e) {
    /* se leerán en la primera pregunta */
  }
  if (!excluido) L.push(`Esta carpeta todavía no usa git. Si más adelante haces git init, vuelve a conectar: así .raiz y ${AJUSTES_CLAUDE} no se suben.`);
  return `Conectado: ${r.raiz} ↔ proyecto "${nombre}".\n${L.map((l) => `- ${l}`).join('\n')}\nSi ya tenías una IA abierta ahí, reiníciala. Para deshacerlo: desconectar "${r.raiz}".`;
}
function borrarSiVacia(dir) {
  try {
    fs.rmdirSync(dir);
  } catch (e) {
    /* tiene algo más: se deja */
  }
}
function desconectar({ carpeta } = {}) {
  const { r, error } = carpetaDeApp(carpeta);
  if (error) return error;
  const nombre = proyectoConectado(r.raiz);
  if (!nombre && !fs.existsSync(path.join(r.raiz, PUENTE))) return `${r.raiz} no está conectada.`;
  for (const f of ['AGENTS.md', 'GEMINI.md', 'CLAUDE.md']) {
    const abs = path.join(r.raiz, f);
    if (!fs.existsSync(abs)) continue;
    const antes = fs.readFileSync(abs, 'utf8');
    const queda = quitarBloque(antes);
    if (queda === antes) continue;
    if (queda.trim()) fs.writeFileSync(abs, queda);
    else fs.unlinkSync(abs); // solo tenía nuestra sección
  }
  const absAj = path.join(r.raiz, AJUSTES_CLAUDE);
  let aviso = '';
  try {
    if (fs.existsSync(absAj) && fs.readFileSync(absAj, 'utf8').includes(PUENTE)) {
      const aj = sinLoNuestro(leerAjustes(absAj));
      if (Object.keys(aj).length) fs.writeFileSync(absAj, `${JSON.stringify(aj, null, 2)}\n`);
      else {
        fs.unlinkSync(absAj);
        borrarSiVacia(path.dirname(absAj));
      }
    }
  } catch (e) {
    aviso = ` No pude limpiar ${AJUSTES_CLAUDE}: quita a mano lo que mencione ${PUENTE}.`;
  }
  if (fs.existsSync(path.join(r.raiz, PUENTE))) fs.unlinkSync(path.join(r.raiz, PUENTE));
  borrarSiVacia(path.join(r.raiz, '.raiz'));
  excluir(r, false);
  const x = leerRepos();
  for (const d of Object.keys(x.conectados || {})) if (mismaRuta(d, r.principal)) delete x.conectados[d];
  fs.writeFileSync(REPOS, JSON.stringify(x, null, 1));
  return `Desconectada ${r.raiz}. La nota del proyecto${nombre ? ` "${nombre}"` : ''} y sus recuerdos siguen en el vault.${aviso}`;
}

// ───────────── Mapa del código: qué función o archivo toca una tarea ─────────────
// Sin analizador por lenguaje: reconoce definiciones por su forma y sangría. Si la app tiene un grafo de Graphify, usa sus relaciones.

// Páginas y plantillas de páginas: pueden llevar JavaScript en un <script> o en un onclick
const CON_HTML = 'html|htm|xhtml|erb|rhtml|ejs|hbs|handlebars|mustache|jinja|jinja2|j2|twig|njk|liquid|gohtml|gotmpl|tmpl|tpl|latte|cshtml|vbhtml|razor|jsp|jspx|jspf|ftl|ftlh|eex|heex|leex|aspx|ascx';
const PAGINA = new RegExp(`\\.(?:${CON_HTML})$`, 'i');
// Lo que se escribe con código de otro lenguaje dentro: Django, Jinja, Rails, Angular, Laravel, Go, Spring, ASP.NET, Phoenix…
// Escenas y archivos de despliegue: boton.tscn dice method="tocar"; pyproject.toml, tienda.cli:main; serverless.yml, src/caja.cobrar
const NOMBRA_CODIGO = /\.(?:tscn|storyboard|xib|unity|prefab|service)$|(?:^|\/)(?:Procfile|Dockerfile[^/]*|Makefile|crontab|setup\.cfg|tox\.ini|(?:pyproject|wrangler|fly|netlify|Cargo)\.toml|(?:package|composer|manifest|vercel|app|deno|angular|function)\.jsonc?|(?:[^/]*compose[^/]*|serverless[^/]*|template|render|app|action|\.gitlab-ci|\.travis)\.ya?ml)$|^\.github\/workflows\/[^/]+\.ya?ml$/i;
const ES_PLANTILLA = new RegExp(`\\.(?:${CON_HTML}|haml|slim|tag|vm|jade|pug|xaml|axaml)$|(?:^|/)res/(?:layout|menu)[^/]*/[^/]+\\.xml$`, 'i');
const MANEJADOR = /^(?:on[a-z]+|hx-on[\w:.-]*)$/i; // onclick="vender()"
/**
 * De una página queda solo su código: lo que hay en sus <script> y en onclick="…". Lo demás pasa a espacios, para que cada cosa siga en su línea y su columna.
 * `atributo` dice en cuáles hay código; con `guiones` en falso, solo esos.
 */
function soloGuiones(html, atributo = MANEJADOR, guiones = true) {
  const out = [];
  let hecho = 0;
  const poner = (a, b, cola = '') => {
    out.push(enBlanco(html.slice(hecho, a)), html.slice(a, b), cola);
    hecho = b + cola.length;
  };
  const cierre = /<\/(?:script|style)/gi;
  let i = html.indexOf('<');
  while (i >= 0) {
    if (html.startsWith('<!--', i)) {
      const f = html.indexOf('-->', i + 4);
      i = f < 0 ? -1 : html.indexOf('<', f);
      continue;
    }
    if (!/[a-z]/i.test(html[i + 1] || '')) {
      i = html.indexOf('<', i + 1);
      continue;
    }
    let j = i + 1;
    while (j < html.length && html[j] !== '>') {
      const c = html[j];
      const nombreDe = () => (html.slice(Math.max(i, j - 80), j + 1).match(/([^\s"'<>=]+)\s*=\s*["']?$/) || [])[1];
      if (c === '=' && /[^\s"'>]/.test(html[j + 1] || ' ')) { // onclick=vender()
        let k = j + 1;
        while (k < html.length && !/[\s>]/.test(html[k])) k++;
        if (atributo.test(nombreDe() || '')) poner(j + 1, k);
        j = k;
        continue;
      }
      const f = c === '"' || c === "'" ? html.indexOf(c, j + 1) : -1;
      if (f < 0) {
        j++;
        continue;
      }
      const nombre = nombreDe();
      const url = nombre && /^(?:href|action)$/i.test(nombre) && html.slice(j + 1, Math.min(f, j + 40)).match(/^\s*javascript:/i); // href="javascript:anular(3)"
      if (nombre && (atributo.test(nombre) || url)) poner(j + 1 + (url ? url[0].length : 0), f, ';');
      j = f + 1;
    }
    const abre = html.slice(i, j).match(/^<(script|style)(?=[\s/>]|$)/i);
    if (abre && html[j - 1] !== '/') {
      cierre.lastIndex = j;
      const m = cierre.exec(html);
      const hasta = m ? m.index : html.length;
      const [tag, tipo] = [html.slice(i, j), (html.slice(i, j).match(/\btype\s*=\s*["']?([^"'\s>]*)/i) || [, ''])[1]];
      if (guiones && /script/i.test(abre[1]) && !/\ssrc\s*=/i.test(tag) && /^$|script|module|babel|jsx/i.test(tipo)) poner(Math.min(j + 1, hasta), hasta); // <script type="text/template"> no es código
      j = hasta;
    }
    i = html.indexOf('<', j);
  }
  poner(html.length, html.length);
  return out.join('');
}
// {# #} de Jinja, {% comment %} de Django, <%-- --%> de JSP y Phoenix, <%# %> de Rails, {{! }} de Handlebars, {{/* */}} de Go y @* *@ de Razor
const NOTA_PLANTILLA = [['{#', '#}', /^\{#(?!\{)/], ['{%', 'endcomment', /^\{%-?\s*comment\b/], ['<%', '--%>', /^<%!?--/], ['<%', '%>', /^<%#/], ['{{', '--}}', /^\{\{-?\s*!?--/], ['{{', '}}', /^\{\{-?\s*(?:!|\/\*)/], ['@*', '*@', /^@\*/]];
function sinNotasDePlantilla(txt) {
  const abre = /\{#|\{%|<%|\{\{|@\*/g;
  const faltan = new Set();
  let out = '';
  let hecho = 0;
  for (let m; (m = abre.exec(txt)); ) {
    const trozo = txt.slice(m.index, m.index + 40);
    const [, fin] = NOTA_PLANTILLA.find(([a, , re]) => a === m[0] && re.test(trozo)) || [];
    if (!fin || faltan.has(fin)) continue;
    const b = txt.indexOf(fin, m.index + m[0].length);
    if (b < 0) {
      faltan.add(fin);
      continue;
    }
    out += txt.slice(hecho, m.index) + enBlanco(txt.slice(m.index, b + fin.length));
    hecho = abre.lastIndex = b + fin.length;
  }
  return out + txt.slice(hecho);
}
/** Lo mismo, con espacios: cada cosa sigue en su línea y su columna. */
const enBlanco = (x) => x.replace(/[^\r\n]+/g, (y) => ' '.repeat(y.length));
/** Lo que hay entre las marcas de una plantilla: {{ }}, {% %}, <% %>, ${ }, #{ }… Lo demás pasa a espacios. */
function soloExpresiones(txt, f) {
  if (/\.(?:haml|slim|jade|pug|cshtml|vbhtml|razor|vm)$/i.test(f)) return txt; // aquí el código no lleva marcas
  const sola = /\.(?:[hl]eex|latte|tpl)$/i.test(f); // {@pedido.total}
  const abre = sola ? /\{\{|\{%|<%|<#|\{(?=\S)/g : /\{\{|\{%|<%|<#(?!-)|[$#*]\{/g;
  const CIERRE = { '{{': '}}', '{%': '%}', '<%': '%>', '<#': '>' };
  const faltan = new Set(); // los que ya no se cierran más abajo
  let out = '';
  let hecho = 0;
  for (let m; (m = abre.exec(txt)); ) {
    const fin = CIERRE[m[0]] || '}';
    const a = m.index + m[0].length;
    const b = faltan.has(fin) ? -1 : txt.indexOf(fin, a);
    if (b < 0) {
      faltan.add(fin);
      continue;
    }
    out += enBlanco(txt.slice(hecho, a)) + txt.slice(a, b);
    hecho = b;
    abre.lastIndex = b + fin.length;
  }
  return out + enBlanco(txt.slice(hecho));
}
/** Dónde termina el PHP que empieza en i: un ?> dentro de un texto o de un comentario largo no lo cierra. */
function finDePhp(x, i) {
  const re = /['"`]|\/\*|\/\/|#(?!\[)|<<<[ \t]*(["']?)(\w+)\1[ \t]*\r?\n|\?>/g;
  re.lastIndex = i;
  let cierra = -2; // el próximo ?>, para no buscarlo en cada comentario
  for (let m; (m = re.exec(x)); ) {
    const c = m[0];
    if (c === '?>') return re.lastIndex;
    let j;
    if (c === '/*') j = x.indexOf('*/', re.lastIndex) + 2;
    else if (c === '//' || c === '#') {
      if (cierra !== -1 && cierra < re.lastIndex) cierra = x.indexOf('?>', re.lastIndex);
      const linea = x.indexOf('\n', re.lastIndex);
      if (cierra >= 0 && (linea < 0 || cierra < linea)) return cierra + 2;
      j = linea + 1;
    } else {
      const fin = m[2] ? new RegExp(`\\n[ \\t]*${m[2]}\\b`, 'g') : { "'": /(?:[^'\\]|\\[\s\S])*'/y, '"': /(?:[^"\\]|\\[\s\S])*"/y, '`': /(?:[^`\\]|\\[\s\S])*`/y }[c];
      fin.lastIndex = m[2] ? re.lastIndex - 1 : re.lastIndex;
      j = fin.test(x) ? fin.lastIndex : 0;
    }
    if (j < re.lastIndex) return x.length;
    re.lastIndex = j;
  }
  return x.length;
}
/** De un archivo, lo que es código: de una página, el de sus scripts; de un PHP que hace de página, lo que va en <?php ?> y en sus scripts. */
function codigoDeArchivo(f, x) {
  if (PAGINA.test(f)) return soloGuiones(x).replace(/^.{1001,}$/gm, (l) => l.replace(/ {2,}/g, ' '));
  if (!/\.(?:php|phtml)$/i.test(f) || /\.blade\.php$/i.test(f) || (/^\s*(?:#!.*\s+)?<\?/.test(x) && !/\?>[\s\S]*\S/.test(x))) return x;
  const partes = []; // html, php, html, php…
  const abre = /<\?(?!xml\b)/g;
  let hecho = 0;
  for (let m; (m = abre.exec(x)); ) {
    const fin = finDePhp(x, abre.lastIndex);
    partes.push(x.slice(hecho, m.index), x.slice(m.index, fin));
    hecho = abre.lastIndex = fin;
  }
  partes.push(x.slice(hecho));
  const guiones = soloGuiones(partes.map((p, i) => (i % 2 ? enBlanco(p) : p)).join(''), /$^/);
  let a = 0;
  return partes.map((p, i) => ((a += p.length), i % 2 ? p : guiones.slice(a - p.length, a))).join('');
}
const leerFuente = (raiz, f) => codigoDeArchivo(f, fs.readFileSync(path.join(raiz, f), 'utf8'));
/** Una línea de una página, alrededor de lo que importa: una etiqueta puede ser muy larga. */
const recorte = (l, pos) => (l.trim().length <= 90 || pos < 70 ? l.trim().slice(0, 90) : `…${l.slice(pos - 40, pos + 49).trim()}`);

const CARPETA_AJENA = /(^|\/)(node_modules|vendor|third_party|dist|build|out|target|coverage|venv|env|__pycache__|graphify-out|\.vitepress\/cache|\.(?!(?:github|vitepress|storybook)\/)[^/]+)\//i;
const MAX_ARCHIVOS = Number(process.env.RAIZ_BOVEDA_ARCHIVOS) || 20000;
const VERSION_MAPA = 5;
const alcance = new Map(); // por carpeta: cuántos archivos de código lleva el mapa y cuántos hay
/** Que falten archivos por leer se dice: no es lo mismo que nadie use una función que no haber mirado. */
function porLeer(raiz) {
  const { van, hay, mas } = alcance.get(raiz) || {};
  return mas ? `el mapa lleva ${van} archivos de código y hay más sin leer` : van < hay ? `el mapa lleva ${van} de los ${hay} archivos de código` : '';
}
const ojoMapa = (raiz) => (porLeer(raiz) ? `Ojo: ${porLeer(raiz)}. Lo que falta puede cambiar esta respuesta.` : '');
function archivosDeCodigo(raiz) {
  let lista = [];
  let mas = false;
  try {
    if (!fs.existsSync(path.join(raiz, '.git'))) throw new Error('sin git');
    lista = require('child_process').execFileSync('git', ['-C', raiz, 'ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8', timeout: 8000, maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] }).split('\0');
  } catch (e) {
    const ver = (d, rel, nivel) => {
      if (nivel > 30 || lista.length > MAX_ARCHIVOS * 2) {
        mas = true;
        return;
      }
      let xs = [];
      try {
        xs = fs.readdirSync(d, { withFileTypes: true });
      } catch (e2) {
        return;
      }
      for (const x of xs) {
        const r2 = rel ? `${rel}/${x.name}` : x.name;
        if (x.isDirectory()) {
          if (!CARPETA_AJENA.test(`${r2}/`)) ver(path.join(d, x.name), r2, nivel + 1);
        } else if (x.isFile()) lista.push(r2);
      }
    };
    ver(raiz, '', 0);
  }
  // Si el repo está en el vault, o lo contiene, lo que enlaza una nota privada es tan privado como ella
  const real = carpetaReal(RAIZ);
  const vault = bajando(raiz, real);
  const entero = bajando(real, raiz) !== null;
  const delVault = (f) => entero || (vault && f.startsWith(`${vault}/`));
  const enVault = lista.filter(delVault);
  if (enVault.length) {
    const { notas, faltan } = cargarIndice(); // mientras falten notas por leer no se sabe cuáles son: no sale ninguno
    const privados = tanPrivados(enVault, notas);
    lista = lista.filter((f) => !delVault(f) || !(faltan || privados.has(sinAcentos(path.basename(f)))));
  }
  const todos = lista.filter((f) => esCodigo(f) && !/\.min\.|\.d\.ts$/i.test(f) && !CARPETA_AJENA.test(f));
  const plantillas = lista.filter((f) => ES_PLANTILLA.test(f) && !CARPETA_AJENA.test(f));
  const pocas = (xs) => (xs.length > 3000 ? [false, true].flatMap((x) => xs.filter((f) => DE_PRUEBAS.test(f) === x)).slice(0, 3000) : xs);
  // En la lista de los que no son código van los del repo, no los del vault: de esos se ocupan buscar e imagenes
  alcance.set(raiz, { hay: todos.length, mas, lista: vault === '' ? [] : lista.filter((f) => !/\.md$/i.test(f) && !CARPETA_AJENA.test(f) && (entero || !delVault(f))), plantillas: pocas(plantillas), datos: pocas(lista.filter((f) => NOMBRA_CODIGO.test(f) && !CARPETA_AJENA.test(f))) });
  // Si no caben todos, lo primero que queda fuera son las páginas, y después las pruebas y los ejemplos
  const orden = (f) => (PAGINA.test(f) ? 2 : DE_PRUEBAS.test(f) ? 1 : 0);
  return todos.length > MAX_ARCHIVOS ? [0, 1, 2].flatMap((x) => todos.filter((f) => orden(f) === x)).slice(0, MAX_ARCHIVOS) : todos;
}
/** save, saved y saving quedan iguales; string y red no se tocan. */
function raizInglesa(t) {
  const r = t.length > 4 ? t.replace(/(ing|ed)$/, '') : t;
  return r !== t && r.length > 2 && /[aeiouy]/.test(r) ? r : t;
}
/** getUserName, get_user_name y "get user name" quedan iguales. */
const tokensCodigo = (txt) => tokens(String(txt).replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2').replace(/_/g, ' ')).map(raizInglesa);
/** La misma terminación que quita tokensCodigo, para una palabra ya en minúsculas. */
const RAIZ_CODIGO = (p) => raizInglesa(raizDe(p));
const ASIGNA = /^\s*(?:export\s+(?:default\s+)?)?(?:(?:const|let|var|val|static|public|private)\s+)*(?:[\w$]+\.)*([\p{L}_$][\p{L}\p{N}_$]*)\s*(?::[^=]+(?:=>[^=]+)*)?[:=]\s*(?:async\s*)?(?:function\b|(?:<[^>]*>\s*)?\([^)]*\)\s*(?::[^=]+)?=>|[\w$]+\s*=>)/u;
const CLASE_ASIGNADA = /^\s*(?:export\s+)?(?:(?:const|let|var|static|public|private|readonly)\s+)*(?:[\w$]+\.)*([\p{L}_$][\p{L}\p{N}_$]*)\s*(?::[^=]+)?=\s*(?:[\w$.]+\s*=\s*)*class\b(?:\s+(?!(?:extends|implements)\b)([\p{L}_$][\p{L}\p{N}_$]*))?\s*(?:<[^{]*)?(?:\{|extends\b|implements\b|$)/u;
// JavaScript de antes de class: Caja.prototype.cobrar = function (x) {…}, y todos juntos en Caja.prototype = {…} o en Object.assign(Caja.prototype, {…})
const EN_PROTOTIPO = /^\s*(?:[\w$]+\.)*([\p{L}_$][\p{L}\p{N}_$]*)\.prototype\.([\p{L}_$][\p{L}\p{N}_$]*)\s*=\s*(?:[\w$.]+\s*=\s*)*(?:async\s*)?(?:function\b|(?:<[^>]*>\s*)?\([^)]*\)\s*(?::[^=]+)?=>|[\w$]+\s*=>)/u;
const PROTOTIPO = /^\s*(?:(?:[\w$]+\.)*([\p{L}_$][\p{L}\p{N}_$]*)\.prototype\s*=|(?:[\w$]+\.)?(?:assign|extend|mixin|augment)\s*\(\s*(?:[\w$]+\.)*([\p{L}_$][\p{L}\p{N}_$]*)\.prototype\s*,(?:\s*[\w$.]+\s*,)*)\s*\{\s*$/u;
const EN_OBJETO = /^\s*([\p{L}_$][\p{L}\p{N}_$]*)\.([\p{L}_$][\p{L}\p{N}_$]*)\s*=\s*(?:[\w$.]+\s*=\s*)*(?:async\s*)?(?:function\b|(?:<[^>]*>\s*)?\([^)]*\)\s*(?::[^=]+)?=>|[\w$]+\s*=>)/u;
const constructoras = new WeakMap();
/** Las funciones de un archivo que hacen de clase (nombre → su nombre) y las variables que son su prototipo: const proto = Caja.prototype. */
function deConstructora(lineas) {
  if (constructoras.has(lineas)) return constructoras.get(lineas);
  const out = new Map();
  constructoras.set(lineas, out);
  for (const l of lineas) {
    if (l.length > 1000) continue;
    const m = l.match(/^\s*(?:export\s+(?:default\s+)?)?(?:(?:abstract\s+)?class|function)\s+(\p{Lu}[\p{L}\p{N}_$]*)|^\s*(?:const|let|var)\s+(\p{Lu}[\p{L}\p{N}_$]*)\s*=\s*(?:function|class)\b/u);
    if (m) out.set(m[1] || m[2], m[1] || m[2]);
    const p = l.includes('.prototype') && l.match(/^\s*(?:(?:const|let|var)\s+)?([\w$]+)\s*=\s*(?:[\w$]+\s*=\s*)*(?:[\w$]+\.)*([\p{L}_$][\p{L}\p{N}_$]*)\.prototype\s*[;,]?\s*$/u);
    if (p) out.set(p[1], p[2]);
  }
  return out;
}
const METODO = /^\s+(?:[\w<>[\],.?&*:~@]+\s+)*?[#*&]?([\p{L}_$][\p{L}\p{N}_$]*)\s*(?:<[^>]*>)?\([^;]*$/u;
const METODO_DE_OBJETO = /^\s+(?:(?:async|get|set)\s+)*\*?([\p{L}_$][\p{L}\p{N}_$]*)\s*(?:<[^>()]*>)?\(/u;
const PROPIEDAD_FUNCION = /^\s+([\p{L}_$][\p{L}\p{N}_$]*)\s*:\s*(?:async\s*)?(function\b|(?:<[^>()]*>\s*)?\(|[\p{L}_$][\p{L}\p{N}_$]*\s*=>)/u;
// const cobrar = useCallback((x) => …): envuelta sigue siendo una función
const ENVUELTA = /^\s*(?:const|let|var)\s+([\p{L}_$][\p{L}\p{N}_$]*)\s*(?::[^=]+)?=\s*(?:[\w$]+\.)?(?:use\w*(?:Callback|Event|Fn|Handler)|debounce|throttle|memoize|once)\s*(?:<[^()]*>)?\(/u;
// Una función escrita dentro de otra: así empieza su firma, y la de un método no
const DE_DENTRO = /^(?:async\s+)?(?:function|const|let|var)\b/;
/** Lo que una función de JavaScript devuelve en su return { cobrar, anular } o [total, cobrar]: nombre → línea donde sale. '' es la sangría de su cuerpo, y '[]' los nombres en orden si es una lista. */
function devueltas(lineas, tipo, actual) {
  const out = new Map();
  let s = Infinity; // la sangría de lo que está directamente dentro
  let vuelve = -1;
  for (let j = actual.l; j < lineas.length && j < actual.l + 3000; j++) {
    const l = lineas[j];
    if (!l.trim() || l.length > 2000 || tipo[j] & (TEXTO | COMENTA)) continue;
    const g = sangriaDe(l);
    if (g <= actual.sang) {
      if (SIGUE.test(l.trim())) continue;
      break;
    }
    if (g < s) [s, vuelve] = [g, -1];
    if (g === s && /^\s*return\s*(?:\(\s*)?(?:[\w$.]+\(\s*)?[[{]/.test(l)) vuelve = j;
  }
  if (vuelve < 0) return out;
  let [hondo, trozo] = [0, ''];
  const desde = lineas[vuelve].search(/[[{]/);
  const lista = lineas[vuelve][desde] === '[' ? [] : null;
  const anotar = (j) => {
    const m = trozo.match(/^\s*([\w$]+)\s*(?::\s*\1\s*)?$/);
    if (m) out.set(m[1], j);
    if (lista) lista.push(m ? m[1] : '');
    trozo = '';
  };
  for (let j = vuelve; j < lineas.length && j < vuelve + 200; j++) {
    for (const c of lineas[j].slice(j === vuelve ? desde : 0, 2000).replace(/\/\*.*?\*\/|(?<!:)\/\/.*$/g, '')) {
      if (')]}'.includes(c) && !--hondo) {
        anotar(j);
        return out.set('', s).set('[]', lista);
      }
      if (c === ',' && hondo === 1) anotar(j);
      else if (hondo) trozo += c;
      if ('([{'.includes(c)) hondo++;
    }
    trozo += ' ';
  }
  return new Map();
}
const METODO_CORTO = /^\s+(?:[a-z]+\s+)*[#*]?([\p{L}_$][\p{L}\p{N}_$]*)\s*(?:<[^>()]*>)?\(/u;
const NO_ES_NOMBRE = /^(if|for|foreach|while|switch|catch|return|function|else|elseif|do|try|await|new|throw|typeof|sizeof|with|using|lock|synchronized|elif|except|assert|static_assert|decltype|print|super|and|or|not|in|is|self|this|base|when|case|defined|requires)$/;
const NO_ES_DE_JS = /^(if|for|while|switch|catch|function|with|super|this)$/;
const SOLO_METODO = /^(if|for|while|switch|catch|with|return|else|do|try|await|yield|new|throw|typeof|void|delete|in|case)$/; // con (…) { detrás; return (x) => … no lo es
/** nombre(…) { … }: tras el paréntesis viene el cuerpo, con su tipo delante o sin él. */
function conCuerpo(n, resto) {
  if (SOLO_METODO.test(n)) return /^\s*(?::[^{;=]*)?\{/.test(resto);
  const m = resto.match(/^\s*([:{])/);
  if (!m || m[1] === '{') return Boolean(m);
  for (let i = m[0].length, hondo = 0, antes = ':'; i < resto.length && i < 1500; i++) {
    const c = resto[i];
    if (c === '\n') { // sin punto y coma, un tipo sigue abajo solo si quedó a medias: Promise<⏎ Caja⏎ > {
      if (!hondo && !/[:|&<,(]$|=>$/.test(antes) && !/^\s*[|&>{]/.test(resto.slice(i, i + 200))) return false;
    } else if (c === ';' && !hondo) return false;
    else if (c === '{' && !hondo && !/[:|&]$|=>$/.test(antes)) return true; // lo que va detrás de : | & => es un tipo escrito ahí: { a: number }
    else if ('<([{'.includes(c)) hondo++;
    else if ((')]}'.includes(c) || (c === '>' && !antes.endsWith('='))) && hondo) hondo--;
    if (c.trim()) antes = (antes + c).slice(-2);
  }
  return false;
}
/** En una clase de JavaScript, if (…) { a la altura de sus miembros es un método que se llama así. */
function esMiembro(lineas, i, actual) {
  if (!actual || !actual.clase || actual.sang < 0) return false;
  let j = actual.l - 1;
  while (j < i && j < actual.l + 20 && !/\{\s*(?:\/\/.*)?$/.test(lineas[j])) j++;
  for (j++; j < i && !lineas[j].trim(); ) j++;
  return j <= i && sangriaDe(lineas[j]) === sangriaDe(lineas[i]);
}
const DE_CLASE = /^(class|interface|struct|enum|trait|impl|module|namespace|object|record)$/;
const NOMBRE = '[\\p{L}_$][\\p{L}\\p{N}_$]*';
/** [palabra clave] [receptor de Go] nombre, con los modificadores que lleve delante. */
const define = (palabras) => new RegExp(`^\\s*(?:[\\w@]+(?:\\([^)]*\\))?\\s+)*?(${palabras})\\s+(?:\\([^)]*\\)\\s*(?!use\\b))?\\*?(${NOMBRE})`, 'u');
/** Una forma de definir: el nombre en el grupo 1 (NOM es un nombre cualquiera) y si es una clase o algo que contiene funciones. */
const forma = (re, clase = false) => [new RegExp(re.source.replace(/NOM/g, NOMBRE), `${re.flags}u`), clase];
const C_LLAVES = [/^\/\*/, /\*\//];
const C_ALMOHADILLA = /^#/;
const C_LETRAS = /^(\/\/|\/\*|\*(?:[\s*/]|$))/;
const ARROBA = /^@\w/;
/**
 * Los lenguajes que definen a su manera. Los demás (Python, JavaScript, Go, GDScript…) van con la regla general.
 *   c: su comentario de una línea · bloque: el de varias · plano: el cuerpo puede no llevar sangría, así que llega hasta la siguiente definición
 *   junta: varias cláusulas seguidas son una sola función · sueltas: se llama sin paréntesis · igual: da lo mismo mayúsculas o minúsculas
 *   adorno: @algo, [Algo] o #[algo] encima de una definición: habla de ella · anota: también puede ir en la misma línea
 *   abierta: lo que sigue es de la clase aunque no lleve sangría
 */
const LENGUAJES = [
  { ext: 'sh bash zsh ksh bats', c: C_ALMOHADILLA, sueltas: true, formas: [forma(/^\s*(?:function\s+)?([\w:.@+-]+)\s*\(\s*\)/), forma(/^\s*function\s+([\w:.@+-]+)/)] },
  { ext: 'ps1 psm1', igual: true, c: C_ALMOHADILLA, bloque: [/^<#/, /#>/], sueltas: true, formas: [forma(/^\s*(?:function|filter|workflow)\s+(?:(?:global|script|local|private):)?([\w.:?-]+)/i), forma(/^\s*(?:class|enum)\s+(\w+)/i, true)], dentro: [forma(/^\s+(?:(?:static|hidden)\s+)*(?:\[[\w.[\], ]+\]\s*)?(?!(?:if|elseif|while|for|foreach|switch|until|catch|trap|param|return|throw)\b)(\w+)\s*\([^)]*\)\s*(?::\s*base\s*\([^{]*\)\s*)?(?:\{.*)?$/i)] },
  { ext: 'pl pm t', abierta: true, c: C_ALMOHADILLA, bloque: [/^=(?!cut)[a-z]+/, /^=cut/], formas: [forma(/^\s*(?:(?:my|our|state|async)\s+)?sub\s+([\w:']+)/), forma(/^\s*package\s+([\w:]+)/, true)] },
  { ext: 'rb rake cr gemspec', c: C_ALMOHADILLA, bloque: [/^=begin/, /^=end/], sueltas: true, formas: [forma(/^\s*(?:[a-z_\d]+\s+)*?def\s+(?:NOM\.)?([\p{L}_][\p{L}\p{N}_]*[?!=]?)/), forma(/^\s*(?:class|module)\s+([\w:]+)/, true), forma(/^\s*(?:define_method|scope)[\s(]+[:"'](\w+[?!]?)/), forma(/^\s*(\p{Lu}\w*)\s*=\s*(?:Struct|Class|Data|Module)\.(?:new|define)\b/, true)] },
  { ext: 'lua luau', c: /^--/, bloque: [/^--\[=*\[/, /\]=*\]/], formas: [forma(/^\s*(?:local\s+)?function\s+([\w.:]+)/), forma(/^\s*(?:local\s+)?([\w.]+)\s*=\s*function\s*\(/)] },
  { ext: 'r', c: C_ALMOHADILLA, formas: [forma(/^\s*`([^`]+)`\s*(?:<<?-|=)\s*(?:function\s*\(|\\\()/), forma(/^\s*["']?([\p{L}.][\p{L}\p{N}._]*)["']?\s*(?:<<?-|=)\s*(?:function\s*\(|\\\()/), forma(/^\s*([\w.]+)\s*(?:<-|=)\s*(?:R6::)?(?:R6Class|setRefClass|ggproto)\s*\(/, true), forma(/^\s*(?:[\w.]+\s*<-\s*)?set(?:Method|Generic|Class|Validity)\s*\(\s*["']([^"']+)/)] },
  { ext: 'jl', c: /^(#|@(?:doc|deprecate)\b)/, bloque: [/^#=/, /=#/], doc: true, formas: [forma(/^\s*(?:(?:NOM\.)*@NOM\s+)*function\s+(?:\([^)]*\)\.)?([\p{L}_][\p{L}\p{N}_!.]*)/), forma(/^\s*macro\s+(NOM)/), forma(/^\s*(?:(?:NOM\.)*@NOM\s+)*(?:mutable\s+)?struct\s+(NOM)/, true), forma(/^\s*(?:abstract|primitive)\s+type\s+(NOM)/, true), forma(/^\s*(?:bare)?module\s+(NOM)/, true)], corta: forma(/^\s*(?:(?:NOM\.)*@NOM\s+)*([\p{L}_][\p{L}\p{N}_!.]*)(?:\{[^}]*\})?\(/) },
  { ext: 'ex exs', c: /^(#|@)/, junta: true, doc: true, tubo: true, formas: [forma(/^\s*(?:def|defp|defmacrop?|defguardp?|defdelegate|defnp?)\s+([\p{L}_][\p{L}\p{N}_]*[?!]?)/), forma(/^\s*(?:defmodule|defprotocol|defimpl)\s+([\w.]+)/, true)] },
  { ext: 'erl hrl escript', c: /^%/, junta: true, formas: [forma(/^(\p{Ll}[\w@]*|'[^']+')\s*\(/), forma(/^-(?:record|type|opaque|callback|define)\s*\(?\s*(\w+)/)] },
  { ext: 'hs lhs', c: /^--/, bloque: [/^\{-/, /-\}/], junta: true, sueltas: true, directivas: true, une: /^\s*[\p{Ll}_][\p{L}\p{N}_']*\s*$/u, formas: [forma(/^\s*([\p{Ll}_][\p{L}\p{N}_']*)(?:\s*,\s*[\p{Ll}_][\p{L}\p{N}_']*)*\s*::/), forma(/^(?:data|newtype|type)\s+(?:family\s+|instance\s+)?(?:[^=]*=>\s*)?(\p{Lu}[\p{L}\p{N}_']*)/, true), forma(/^(?:class|instance)\s+(?:[^=]*=>\s*)?(\p{Lu}[\p{L}\p{N}_']*)/, true), forma(/^(?!(?:module|where|import|infix[lr]?|deriving|foreign|default|pattern)\b)([\p{Ll}_][\p{L}\p{N}_']*)(?:\s[^=|]*)?[=|](?!=)/)] },
  { ext: 'ml mli fs fsx fsi', c: /^(\(\*|\/\/)/, bloque: [/^\(\*/, /\*\)/], sueltas: true, une: /^\s*(?:let|and)\s[^=]*$/, formas: [forma(/^\s*(?:let|and)(?:\[@[^\]]*\])?\s+(?:(?:rec|nonrec|inline|private|internal|public|mutable)\s+)*(?:%NOM\s+)?([\p{Ll}_][\p{L}\p{N}_']*)\s*(?:<[^>]*>)?(?:\s+[~?(\p{L}_[{][^=]*=|\s*\([^=]*=|\s*(?::[^=]*)?=\s*(?:function|fun)\b|\s*$)/), forma(/^\s*(?:val|external|method!?)\s+(?:(?:private|virtual|mutable)\s+)*([\p{Ll}_][\p{L}\p{N}_']*)/), forma(/^\s*(?:static\s+)?(?:member|override|default|abstract)\s+(?:(?:private|inline|public|internal|member|val|mutable)\s+)*(?:NOM\.)?(NOM)/), forma(/^\s*module\s+(?:(?:type|rec|private|internal|public)\s+)*([\p{L}\p{N}_.]+)/, true), forma(/^\s*(?:type|class|exception)\s+(?:(?:nonrec|virtual|private|internal|public)\s+)*(?:\([^)]*\)\s*|[+-]?'NOM\s+)?(NOM)/, true)] },
  { ext: 'clj cljs cljc edn lisp cl lsp el scm ss rkt', c: /^;/, sueltas: true, crudo: true, une: /\^\{[^}]*$|^\s*\((?:[\w.-]+\/)?def[\w-]*\s*$/, formas: [forma(/^\s*(?:#\?@?\(:\w+\s+)?\((?:[\w.-]+\/)?(?:defn-?|defmacro-?|defmulti|defmethod|defonce|defun\*?|cl-defun|cl-defmethod|defgeneric|defsubst|defvar|defparameter|defconst|defconstant|deftest|def|define(?:-[\w/]+)*)\s+(?:#?\^(?:\{[^}]*\}|\S+)\s+)*[('"]*([^\s()[\]"'{}]+)/), forma(/^\s*\((?:defprotocol|defrecord|deftype|definterface|defclass|defstruct|defpackage|ns)\s+(?:#?\^(?:\{[^}]*\}|\S+)\s+)*[(':]*([^\s()[\]"'{}]+)/, true)] },
  { ext: 'tf tfvars hcl', c: /^(#|\/\/)/, sueltas: true, terraform: true, formas: [forma(/^\s*(resource|data|module|variable|output|provider)\s+"([^"]+)"(?:\s+"([^"]+)")?/)] },
  { ext: 'zig', c: /^\/\//, formas: [forma(/^\s*(?:pub\s+)?fn\s+(NOM)\s*\(.*\)\s*type\s*\{/, true), forma(/^\s*(?:(?:pub|export|inline|noinline|extern(?:\s+"[^"]*")?)\s+)*fn\s+(?:@")?((?<=@")[^"]+|NOM)/), forma(/^\s*(?:pub\s+)?const\s+(NOM)\s*(?::\s*type\s*)?=\s*(?:(?:packed|extern)\s+)?(?:struct|enum|union|opaque|error)\b/, true)] },
  { ext: 'rs', c: /^\/\//, adorno: /^#!?\[/, anota: true, formas: [forma(/^\s*(?:(?:pub(?:\([^)]*\))?|default|const|async|unsafe|extern(?:\s+"[^"]*")?)\s+)*fn\s+(?:r#)?(NOM)/), forma(/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:unsafe\s+)?(?:struct|enum|trait|union|mod|type)\s+(NOM)/, true), forma(/^\s*(?:unsafe\s+)?impl(?:\s*<[^{]*?>)?\s+(?:[^{]*?\bfor\s+)?&?(?:'\w+\s+)?(?:mut\s+)?(?:dyn\s+)?(?:\w+::)*(NOM)/, true), forma(/^\s*macro_rules!\s*(NOM)/)] },
  { ext: 'kt kts', c: C_LETRAS, adorno: ARROBA, anota: true, llave: true, formas: [forma(/^\s*(?:[a-z]+\s+)*fun\s+(?:[^(`]*[\s.>])?(`[^`]+`|NOM)\s*\(/), forma(/^\s*(?:[a-z]+\s+)*?(?:class|interface|object|typealias)\s+(NOM)/, true)] },
  { ext: 'swift', c: C_LETRAS, adorno: ARROBA, anota: true, llave: true, directivas: true, formas: [forma(/^\s*(?:[a-z]+(?:\([a-z]+\))?\s+)*?func\s+(`[^`]+`|NOM)/), forma(/^\s*(?:[a-z]+(?:\([a-z]+\))?\s+)*?(init|deinit|subscript)\b[?!]?\s*(?:<[^>]*>)?\s*[({]/), forma(/^\s*(?:[a-z]+(?:\([a-z]+\))?\s+)*?(?:class|struct|enum|protocol|extension|actor|typealias)\s+([\w.]+)/, true)] },
  { ext: 'scala sc', c: C_LETRAS, adorno: ARROBA, anota: true, llave: true, formas: [forma(/^\s*(?:[a-z]+(?:\[[\w.]+\])?\s+)*?def\s+([^\s([:=]+)/), forma(/^\s*(?:[a-z]+(?:\[[\w.]+\])?\s+)*?(?:class|trait|object|enum|type|given)\s+(`[^`]+`|NOM)/, true)] },
  { ext: 'php phtml', c: /^(\/\/|#(?!\[)|\*)/, adorno: /^#\[/, anota: true, formas: [forma(/^\s*(?:(?:abstract|final|public|private|protected|static|readonly)\s+)*function\s+&?(NOM)/i), forma(/^\s*(?:(?:abstract|final|readonly)\s+)*(?:class|interface|trait|enum)\s+(NOM)/i, true), forma(/^\s*\$(NOM)\s*=\s*(?:static\s+)?(?:function|fn)\s*\(/i)] },
  { ext: 'sol', c: /^(\/\/|\*)/, formas: [forma(/^\s*(?:function|modifier|event|error)\s+(NOM)/), forma(/^\s*(constructor|receive|fallback)\s*\(/), forma(/^\s*(?:abstract\s+)?(?:contract|library|interface|struct|enum)\s+(NOM)/, true)] },
  { ext: 'sql pgsql plsql ddl', igual: true, c: /^--/, plano: true, sueltas: true, hasta: /^\s*(?:insert|copy|update|delete|grant|revoke)\b/i, formas: [forma(/^\s*create\s+(?:or\s+(?:replace|alter)\s+)?(?:(?:global|local|temp|temporary|unlogged|unique|external|force|materialized|recursive|constraint|definer\s*=\s*\S+)\s+)*(?:function|procedure|proc|trigger|view|index|type|table|package(?:\s+body)?|policy|sequence|event|domain)\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?(?:(?:@\w+(?::\w+)?@|\$\{[^{}]{1,80}\}|\{\{[^{}]{1,80}\}\}|:"?\w+"?)\.)?((?:[\w$#]+|"[^"]+"|`[^`]+`|\[[^\]]+\])(?:\.(?:[\w$#]+|"[^"]+"|`[^`]+`|\[[^\]]+\]))*)/i)] },
  { ext: 'm matlab', c: /^%/, bloque: [/^%\{/, /%\}/], plano: true, une: /^\s*function\b[^%(]*\.\.\.\s*$/, formas: [forma(/^\s*function\s+(?:(?:\[[^\]]*\]|[\w.]+)\s*=\s*(?:\.\.\.\s*)?)?([\w.]+)/), forma(/^\s*classdef\s+(?:\([^)]*\)\s*)?(\w+)/, true)] },
  { ext: 'f90 f95 f03 f08 f for f77', igual: true, c: /^!/, plano: true, formas: [forma(/^(?!\s*end\b)\s*(?:[\w*()=, ]+\s)?(?:subroutine|function)\s+(\w+)/i), forma(/^\s*(?:sub)?module\s+(?!procedure\b|subroutine\b|function\b)(?:\([^)]*\)\s*)?(\w+)\s*(?:!.*)?$/i, true), forma(/^\s*program\s+(\w+)/i), forma(/^\s*type\s*(?:,[^:(]*)?(?:::)?\s*(\w+)\s*(?:!.*)?$/i)] },
  { ext: 'pas pp dpr lpr inc', sueltas: true, igual: true, c: /^(\/\/|\{|\(\*)/, bloque: [/^(?:\{|\(\*)/, /\}|\*\)/, (x) => (x.trimStart()[0] === '{' ? /\}/ : /\*\)/)], medio: /\{(?!.*\})|\(\*(?!.*\*\))/, plano: true, reinicia: /^\s*implementation\b/i, cierraClase: /^end\s*;/i, formas: [forma(/^\s*(?:class\s+)?(?:procedure|function|constructor|destructor|operator)\s+((?:\w+(?:<[^<>()]*>)?\.)*\w+)/i), forma(/^\s*(?:type\s+)?(\w+)\s*(?:<[^>]*>)?\s*=\s*(?:packed\s+)?(?:class|record|interface|object)\b(?!\s*;|\s+of\b)/i, true)] },
  { ext: 'v sv svh vh', sueltas: true, c: /^\/\//, plano: true, formas: [forma(/^\s*(?:virtual\s+)?(?:module|macromodule|interface|program|package|class)\s+(?:(?:automatic|static)\s+)?(\w+)/, true), forma(/^\s*(?:(?:virtual|static|protected|local|extern|pure|automatic)\s+)*(?:task|function)\s+(?:(?:automatic|static)\s+)?(?:[\w:$]+\s+|\[[^\]]*\]\s*)*?(\w+)\s*(?:[(;]|$)/), forma(/^\s*(?:pub\s+)?fn\s+(?:\([^)]*\)\s*)?(\w+)/)] },
  { ext: 'vhd vhdl', sueltas: true, igual: true, c: /^--/, plano: true, formas: [forma(/^\s*(?:entity|package(?:\s+body)?)\s+(\w+)\s+is\b/i, true), forma(/^\s*architecture\s+(\w+)\s+of\b/i), forma(/^\s*(?:(?:pure|impure)\s+)?(?:function|procedure)\s+(\w+)/i), forma(/^\s*(\w+)\s*:\s*process\b/i)] },
  { ext: 'vb bas frm vbs', sueltas: true, igual: true, c: /^('|rem\s)/i, plano: true, formas: [forma(/^\s*(?:<[^>]*>\s*)?(?:(?!end\b|exit\b|declare\b)[a-z]+\s+)*?(?:sub|function|property(?:\s+(?:get|let|set))?|operator)\s+(\w+)/i), forma(/^\s*(?:<[^>]*>\s*)?(?:(?!end\b)[a-z]+\s+)*?(?:class|module|structure|interface|enum)\s+(\w+)/i, true)] },
  { ext: 'adb ads', sueltas: true, igual: true, c: /^--/, plano: true, formas: [forma(/^\s*(?:(?:not\s+)?overriding\s+)?(?:procedure|function|task(?:\s+(?:body|type))?|entry)\s+([\w.]+)/i), forma(/^\s*package\s+(?:body\s+)?([\w.]+)/i, true)] },
  { ext: 'cob cbl cobol cpy', sueltas: true, igual: true, c: /^(?:\d{6})?\s*\*/, plano: true, formas: [forma(/^(?:.{6})?\s*program-id\.\s*([\w-]+)/i, true), forma(/^(?:.{6})?\s{1,3}(?!(?:end-\w+|exit|goback|continue|stop)\b)([\w-]+)(?:\s+section)?\s*\.\s*$/i)] },
  { ext: 'nim', c: C_ALMOHADILLA, sueltas: true, formas: [forma(/^\s*(?:proc|func|method|iterator|template|macro|converter)\s+`?([\p{L}\p{N}_]+)/), forma(/^\s*(?:type\s+)?(NOM)\*?(?:\[[^\]]*\])?\s*=\s*(?:(?:ref|ptr)\s+)?(?:object|enum|tuple)\b/, true)] },
  { ext: 'tcl', c: C_ALMOHADILLA, sueltas: true, formas: [forma(/^\s*proc\s+([\w:]+)/)] },
  { ext: 'proto', c: /^\/\//, sueltas: true, formas: [forma(/^\s*rpc\s+(\w+)/), forma(/^\s*(?:message|service|enum)\s+(\w+)/, true)] },
  { ext: 'graphql gql', c: C_ALMOHADILLA, sueltas: true, formas: [forma(/^\s*(?:extend\s+)?(?:type|interface|input|enum|union|scalar|query|mutation|subscription|fragment)\s+(\w+)/)] },
  { ext: 'prisma', c: /^\/\//, sueltas: true, formas: [forma(/^\s*(?:model|enum|type|view)\s+(\w+)\s*\{/)] },
];
const ATRIBUTOS_C = /\b(class|struct|union)\s+(?:(?:__declspec|__attribute__|alignas|[A-Z][A-Z\d_]*)\s*\((?:[^()]|\([^()]*\))*\)\s*|\[\[[^\]]*\]\]\s*|[A-Z][A-Z\d_]*\s+){1,3}(?=(?!final\b)[A-Za-z_])/;
const FORMAS_C = [
  // Entre "class" y el nombre puede haber macros y atributos: class Q_CORE_EXPORT QString · struct alignas(16) Vec4 · class __declspec(dllexport) Caja
  forma(/^\s*(?:(?:[a-z_]+|__\w+__\s*\(\(?[^)]*\)?\)|\[\[?[^\]]*\]\]?|template\s*<.*>|typedef)\s+)*?(?:class|struct|union|enum(?:\s+(?:class|struct))?|@?interface|record(?:\s+(?:class|struct))?|namespace|mixin|extension|trait)\s+(?:(?:(?:__declspec|__attribute__|alignas|[A-Z][A-Z\d_]*)\s*\((?:[^()]|\([^()]*\))*\)\s*|\[\[[^\]]*\]\]\s*|[A-Z][A-Z\d_]*\s+){1,3}(?=(?!(?:final|extends|implements|permits|where|with|on|is)\b)NOM(?:(?:::|\.)NOM)*\s*(?:final\b\s*)?(?:[:{<]|$)))?(NOM(?:(?:::|\.)NOM)*)(?=\s*(?:$|[{:<(;]|\/[/*]|final\b|extends\b|implements\b|permits\b|where\b|with\b|on\b|is\b))/, true),
  forma(/^\s*((?:[^=;{}"'()]|[=!<>]=)*?(?:\([^()"']*\)(?:[^=;{}"'()]|[=!<>]=)*?)*?[\s*&>\]])??((?:NOM(?:<(?:[^<>]|<[^<>]*>)*>)?(?:::|\.))*)(~?(?!(?:public|private|protected|internal|static|async|virtual|sealed|abstract|readonly|final|const|extern|partial|unsafe|void)\b)NOM)\s*(?:<(?:[^<>()]|\([^()]*\)|<(?:[^<>()]|<[^<>()]*>)*>)*>)?\(/),
];
const NO_ES_C = /^(if|for|foreach|while|switch|catch|return|else|do|try|await|new|throw|typeof|sizeof|alignof|using|lock|synchronized|assert|static_assert|decltype|super|this|base|defined|requires|fixed|checked|unchecked|delete|yield|operator|noexcept|case|when)$/;
const GENERICOS = /<(?:[^<>]|<(?:[^<>]|<[^<>]*>)*>)*>/g;
const PRUEBA_C = /^(?:TEST|TEST_F|TEST_P|TYPED_TEST|TYPED_TEST_P|BENCHMARK_F|BENCHMARK_DEFINE_F)$/;
// Las de NO_ES_C que en su lenguaje sí pueden ser el nombre de un método, si lleva su tipo delante: void delete(Long id), en Java
const NOMBRES_LIBRES = [
  [/^(?:java|groovy|gradle|pde)$/, /^(?:foreach|await|typeof|sizeof|alignof|using|lock|static_assert|decltype|base|defined|requires|fixed|checked|unchecked|delete|yield|operator|noexcept|when)$/],
  [/^dart$/, /^(?:foreach|typeof|sizeof|alignof|using|lock|synchronized|static_assert|decltype|base|defined|requires|fixed|checked|unchecked|delete|noexcept|when)$/],
  [/^(?:c|h|cc|cpp|cxx|hpp|hh|hxx|ino|cu|cuh|metal|m|mm)$/, /^(?:foreach|await|lock|synchronized|super|base|fixed|checked|unchecked|yield|when)$/],
];
/** Lo que sigue al paréntesis que se abre en la posición c de la línea i, aunque se cierre varias líneas después. */
function trasParentesis(lineas, i, c) {
  let n = 0;
  for (let j = i; j < lineas.length && j < i + 40; j++) {
    const l = lineas[j];
    for (let k = j === i ? c : 0; k < l.length; k++) {
      if (l[k] === '(') n++;
      else if (l[k] === ')' && !--n) return [l.slice(k + 1), ...lineas.slice(j + 1, j + 9)].join('\n');
    }
  }
  return ';';
}
/** C, C++, C#, Java, Dart…: sin una palabra que anuncie la función, la delata lo que viene después de sus paréntesis. */
function definicionC(linea, i, lineas, clase, ext) {
  const l = linea.replace(/^(\s*)extern\s+"C(?:\+\+)?"\s+/, '$1');
  const extiende = ext === 'dart' && l.match(/^\s*extension\s+(?:(\w+)(?:<[^{]*?>)?\s+)?on\s+([\w.]+)/);
  if (extiende) return [extiende[1] || extiende[2], true];
  const k = l.match(FORMAS_C[0][0]);
  const deC = /^(c|h|cc|cpp|cxx|hpp|hh|hxx|ino|cu|cuh|metal|m|mm)$/.test(ext);
  if (k && !(deC && /^\s*[;(]/.test(l.slice(k[0].length)))) return [k[1], true];
  if (/^\s*typedef\s+(?:struct|union|enum)\b[^;}]*$/.test(l)) {
    const fin = lineas.slice(i + 1, i + 400).find((x) => /^\s*\}/.test(x) && x.search(/\S/) <= l.search(/\S/));
    const m = fin && fin.match(/^\s*\}\s*(\w+)\s*;/);
    return m ? [m[1], true] : null;
  }
  if (!l.includes('(')) return null;
  const m = l.match(FORMAS_C[1][0]);
  if (!m || (NO_ES_C.test(m[3]) && !(((m[1] || '').trim() || m[2]) && NOMBRES_LIBRES.some(([de, x]) => de.test(ext) && x.test(m[3])))) || /(^|\s)(return|await|throw|new|yield|else|goto|delete|case|using|import|package|define|assert|in|extends)\s/.test((m[1] || '').replace(GENERICOS, ''))) return null;
  if (/\boperator\b/.test(m[1] || '') || (m[2].includes('.') && !/^(cs|dart)$/.test(ext))) return null;
  const resto = trasParentesis(lineas, i, m[0].length - 1 + linea.length - l.length).replace(/\/\/[^\n]*|\/\*.*?\*\//g, '');
  // Un constructor de C++ con su lista: Caja(int x) : total_(x), abierta_(x != 0) { … }
  if (deC && !/\?/.test(m[1] || '') && /^\s*(?:noexcept\s*)?:(?!:)\s*[A-Za-z_][\w:]*(?:<[^()]*>)?\s*[({]/.test(resto) && (m[2] || clase)) return [m[2].replace(/<[^<>]*>/g, '') + m[3], false];
  if (/^\s*(?:[,.)\]}?+*/%|]|-(?!>)|&&)/.test(resto) || (/^gr/.test(ext) && !/^\s*(?:throws\s[\w.,\s]+)?\{/.test(resto))) return null; // en Groovy, `println version()` es una llamada
  const s = resto.match(/^([^;={}"'`]*?)(\{|=>|;|=)/);
  const abre = !s || s[2] === '{' || s[2] === '=>';
  const pega = /^\s*(?:(?:const|noexcept|override|final|async\*?|sync\*|throws\s[\w.,\s]+)\s*|:[^;]*)*$/.test(s ? s[1] : resto);
  if (!(m[1] || '').trim() && !m[2]) {
    if (PRUEBA_C.test(m[3])) return abre ? [(l.slice(m[0].length).match(/^\s*(\w+)\s*,\s*(\w+)/) || [, m[3], 'x']).slice(1).join('.'), false] : null;
    // Sin tipo delante: un constructor, o el tipo va solo en la línea de arriba, como en el estilo de GNU
    const arriba = !clase && i > 0 && /^[A-Za-z_][\w\s*&<>:,]*$/.test(lineas[i - 1]) && !/\b(else|do|return)\b/.test(lineas[i - 1]);
    if (!clase && !arriba) return null;
    if (abre && pega) return [m[3], false, arriba ? `${lineas[i - 1].trim()} ` : ''];
    return clase && ext === 'dart' && s && (s[2] === ';' || s[2] === '=') ? [m[3], false] : null;
  }
  const n = ext === 'cs' ? m[3] : m[2].replace(/<(?:[^<>]|<[^<>]*>)*>/g, '') + m[3];
  // Solo la firma: lo que declara una interfaz o una clase abstracta
  return abre || (clase && !deC && (s[2] === ';' || (ext === 'dart' && /^\s*:/.test(resto)))) ? [n, false] : null;
}
/** Lo que sigue a los genéricos con que empieza un texto: <T, E extends Env<any> = any>(x) => … */
function trasGenericos(t) {
  if (t[0] !== '<') return t;
  for (let i = 0, n = 0; i < t.length; i++) {
    if (t[i] === '<') n++;
    else if (t[i] === '>' && t[i - 1] !== '=' && !--n) return t.slice(i + 1).trimStart();
  }
  return t;
}
/** const nombre = (…) => …, también envuelta (memo, forwardRef, create…) o con la firma en varias líneas. */
function flecha(l, i, lineas, clase) {
  const p = l.match(/^\s*(?:(?:static|public|private|protected|readonly|override)\s+)*#?([\p{L}_$][\p{L}\p{N}_$]*)\s*(?::[^=]+)?[:=]\s*(?:async\s*)?(?:<[^>]*>\s*)?\([^)]*$/u);
  if (p && /^\s*(?::[^;]*?)?=>/.test(trasParentesis(lineas, i, l.search(/\([^)]*$/)))) return [p[1], false];
  const m = l.match(/^\s*(?:export\s+)?(?:const|let|var)\s+([\p{L}_$][\p{L}\p{N}_$]*)\s*(?=[:=]|$)/u);
  if (!m) return null;
  const t = lineas.slice(i, i + 15).join('\n').slice(m[0].length);
  const igual = t.search(/(?<![=!<>])=(?![=>])/);
  if (igual < 0 || /[;]\s*\n(?!\s*[}\w]+\s*[:}>])/.test(t.slice(0, igual))) return null;
  const v = trasGenericos(t.slice(igual + 1).replace(/^\s*(?:async\b\s*)?/, ''));
  if (/^(?:function\b|[\p{L}_$][\p{L}\p{N}_$]*\s*=>)/u.test(v)) return [m[1], false];
  if (v[0] === '(' && /^\s*(?::[^;]*?)?=>/.test(trasParentesis(v.split('\n'), 0, 0))) return [m[1], false];
  // Lo que ocupa varias líneas arriba del todo también se busca por su nombre: un esquema, un slice, una tabla de rutas
  return !clase && /^\S/.test(l) && /[({[,]\s*$/.test(l) ? [m[1], false] : null;
}
/** La primera forma del lenguaje que calza con la línea. */
function porFormas(L, linea, i, lineas, clase) {
  const l = L.une && L.une.test(linea) ? lineas.slice(i, i + 8).join(' ') : linea; // el nombre o la firma siguen más abajo
  for (const [re, esClase] of L.formas) {
    const m = l.match(re);
    if (!m) continue;
    if (!L.terraform) return [m[1], esClase];
    // Como se nombra al usarlo: aws_vpc.this, data.aws_ami.base, module.red, var.region
    return [{ resource: `${m[2]}.${m[3]}`, data: `data.${m[2]}.${m[3]}`, variable: `var.${m[2]}` }[m[1]] || `${m[1]}.${m[2]}`, false];
  }
  if (clase && L.dentro) for (const [re] of L.dentro) if (re.test(l) && !NO_ES_NOMBRE.test(l.match(re)[1])) return [l.match(re)[1], false];
  // Julia: nombre(x) = …, sin la palabra function
  const m = L.corta && l.match(L.corta[0]);
  return m && !NO_ES_NOMBRE.test(m[1]) && /^\s*(?:::[^=\n]+?|where\b[^=\n]+?)*=(?!=)/.test(trasParentesis(lineas, i, m[0].length - 1)) ? [m[1], false] : null;
}
const GENERAL = {
  c: /^(\/\/|\/\*|\*|#|--)/,
  adorno: ARROBA,
  define: define('func|type'),
  busca(l) {
    const m = l.match(this.define);
    return m && [m[2], DE_CLASE.test(m[1])];
  },
};
const DE_PYTHON = { ...GENERAL, ext: 'py ipynb pyx', c: C_ALMOHADILLA, define: /^\s*(?:async\s+)?(def|class|cp?def\s+class|cp?def(?=[^=]*\())\s+(?:(?:inline|[\w.]+(?:\[[^\]]*\])?)\s+)*?\*?([\p{L}_][\p{L}\p{N}_]*)\s*(?=[(:[]|$)/u, busca: (l) => ((m) => m && [m[2], m[1].endsWith('class')])(l.match(DE_PYTHON.define)) };
const DE_GODOT = { ...GENERAL, ext: 'gd', c: C_ALMOHADILLA, anota: true, define: define('func|class|class_name|enum') };
const DE_JS = {
  ...GENERAL,
  ext: 'js mjs cjs jsx ts mts cts tsx vue svelte astro',
  c: /^(\/\/|\/\*|\*(?![\w$[]))/, // #algo() es un método privado y *algo() un generador, no comentarios
  anota: true,
  define: define('function\\*?|class|interface|type|enum|namespace|module'),
  busca(l, i, lineas, clase, ext, actual) {
    let m = l.match(this.define);
    if (m) return m[1] === 'type' && /\btype\s+[\w$]+(?:\s+as\s+[\w$]+)?\s*(?:[,}]|from\b)/.test(l) ? null : [m[2], DE_CLASE.test(m[1])]; // import { type Caja, … }
    if ((m = l.match(CLASE_ASIGNADA))) return [m[1] === 'exports' && m[2] ? m[2] : m[1], true]; // module.exports = class Caja extends Base {
    if (l.includes('.prototype')) {
      if ((m = l.match(EN_PROTOTIPO)) && m[1] !== 'exports') return [`${m[1]}.${m[2]}`, false];
      if ((m = l.match(PROTOTIPO))) return [m[1] || m[2], true];
    }
    if (/^\s*[\p{L}_$][\p{L}\p{N}_$]*\.[\p{L}_$]/u.test(l) && (m = l.match(EN_OBJETO)) && deConstructora(lineas).has(m[1])) return [`${deConstructora(lineas).get(m[1])}.${m[2]}`, false]; // Caja.crear = function () {…}
    if ((m = l.match(ASIGNA))) return [(m[1] === 'exports' && (l.match(/=\s*(?:async\s+)?function\s*\*?\s*([\w$]+)/) || [])[1]) || m[1], false]; // module.exports = function pagar(x) {
    if ((m = flecha(l, i, lineas, clase))) return m;
    if (clase && (m = l.match(METODO)) && (!NO_ES_DE_JS.test(m[1]) || esMiembro(lineas, i, actual)) && !/^\s*(?:(?:return|await|throw|new|yield)\b(?!\s*\()|[?:.&|])/.test(l) && /(\{|\(|,|:|\)|=>)\s*$/.test(l) && ((resto) => (SOLO_METODO.test(m[1]) ? conCuerpo(m[1], resto) : !/^\s*[?.,&|)\]]/.test(resto)))(trasParentesis(lineas, i, l.indexOf('(', l.indexOf(m[1]))))) return [m[1], false];
    if (clase && /\}\s*$/.test(l) && (m = l.match(METODO_CORTO)) && (!NO_ES_DE_JS.test(m[1]) || esMiembro(lineas, i, actual)) && conCuerpo(m[1], trasParentesis(lineas, i, m[0].length - 1))) return [m[1], false];
    return null;
  },
  /** return { cobrar(x) { … } }: dentro de una función, un nombre con paréntesis y llaves solo puede ser el método de un objeto. */
  deObjeto(l, i, lineas, actual, tipo) {
    const x = !actual.clase && (actual.corto === 'constructor' || /^\p{Lu}/u.test(actual.corto)) && l.match(EN_OBJETO); // this.cobrar = function (x) {…}, al construirlo
    if (x && (x[1] === 'this' || lineas.slice(actual.l - 1, i).some((y) => y.length < 1000 && new RegExp(`\\b(?:const|let|var)\\s+${literal(x[1])}\\s*=\\s*this\\b`).test(y)))) return [`${actual.corto === 'constructor' ? actual.n.split('.').slice(0, -1).join('.') : actual.n}.${x[2]}`, false];
    if (!actual.clase && /^\s*(?:async\s+)?(?:function|const|let|var)\b/.test(l)) { // const { cobrar } = useCaja()
      const suyas = actual.devueltas || (actual.devueltas = devueltas(lineas, tipo, actual));
      const d = suyas.size && suyas.get('') === sangriaDe(l) && (this.busca(l, i, lineas, false) || (l.match(ENVUELTA) || []).slice(1));
      return d && !d[1] && suyas.has(d[0]) ? [d[0], false] : null;
    }
    const m = l.match(METODO_DE_OBJETO);
    if (m && !NO_ES_DE_JS.test(m[1]) && !/^[gs]et$/.test(m[1]) && conCuerpo(m[1], trasParentesis(lineas, i, m[0].length - 1))) return [m[1], false];
    // const api = { cobrar: (x) => … }, y también en el objeto que se devuelve
    const p = l.match(PROPIEDAD_FUNCION);
    if (!p || (/\($/.test(p[2]) && !/^\s*(?::[^;]*?)?=>/.test(trasParentesis(lineas, i, p[0].length - 1)))) return null;
    if (/^\s*(?:export\s+)?(?:const|let|var)\s.*[=(]\s*\{\s*$/.test(lineas[actual.l - 1])) return [p[1], false];
    const s = sangriaDe(l);
    let j = i - 1;
    while (j > 0 && j > i - 120 && (!lineas[j].trim() || lineas[j].length > 1000 || sangriaDe(lineas[j]) >= s)) j--;
    return /(?:\breturn\b|=>)\s*\(?\s*(?:Object\.freeze\(\s*)?\{\s*$/.test((lineas[j] || '').slice(0, 1000)) ? [p[1], false] : null;
  },
};
const FAMILIA_C = { ext: 'c h cc cpp cxx hpp hh hxx ino cu cuh metal java cs dart groovy gradle d cls trigger', c: C_LETRAS, adorno: /^(?:@(?!interface\b)\w|\[+[A-Za-z_])/, anota: true, directivas: true, busca: definicionC };
const OBJC = {
  ext: 'mm',
  c: C_LETRAS,
  directivas: true,
  busca(l, i, lineas, clase, ext) {
    let m = l.match(/^\s*@(?:implementation|interface|protocol)\s+(\w+)(?!.*;)/);
    if (m) return [m[1], true, '', -0.5]; // sus métodos van en la misma sangría: la cierra @end
    if ((m = l.match(/^\s*[-+]\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\s*(\w+)/))) return [m[1], false];
    return definicionC(l, i, lineas, null, ext);
  },
};
LENGUAJES.push(FAMILIA_C, OBJC);
const POR_EXTENSION = new Map(LENGUAJES.flatMap((L) => L.ext.split(' ').map((e) => [e, L])));
const EXT_GENERAL = new RegExp(`\\.(m?[jt]sx?|cjs|cts|pyx?|ipynb|go|vue|svelte|astro|gd|${CON_HTML})$`, 'i');
const esCodigo = (f) => EXT_GENERAL.test(f) || POR_EXTENSION.has(path.posix.extname(f).slice(1).toLowerCase());
function lenguajeDe(rel, txt) {
  const e = extDe(rel);
  if (/^(m|h)$/.test(e) && /^\s*(?:@(?:interface|implementation|protocol|import)\b|#import\b)/m.test(txt)) return OBJC;
  if (e === 'cls' && /^\s*(?:attribute vb_|(?:public |private )?(?:sub|function) )/im.test(txt)) return POR_EXTENSION.get('vb');
  return POR_EXTENSION.get(e) || [DE_PYTHON, DE_JS, DE_GODOT].find((L) => L.ext.split(' ').includes(e)) || GENERAL;
}
/** El código de un cuaderno de Jupyter, con cada línea en el mismo número que tiene en el archivo. */
function celdas(txt) {
  let codigo = false;
  let fuente = false;
  return txt
    .split(/\r?\n/)
    .map((l) => {
      if (!fuente) {
        const m = l.match(/^\s*"cell_type":\s*"(\w+)"/);
        if (m) codigo = m[1] === 'code';
        fuente = /^\s*"source":\s*\[\s*$/.test(l);
        return '';
      }
      if (/^\s*\]/.test(l)) fuente = false;
      if (!fuente || !codigo) return '';
      try {
        return JSON.parse(l.trim().replace(/,$/, '')).replace(/\n$/, '');
      } catch (e) {
        return '';
      }
    })
    .join('\n');
}
const ANOTACION = /^(\s*)(?:(?:@(?!interface\b)[\w.:]+(?:\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?|#?\[+[\w.:]+(?:\([^\]]*\))?(?:,\s*[\w.:]+(?:\([^\]]*\))?)*\]+)\s+)+(?=[^\s([=:,;)}])/;
const sinCerrar = (t) => ((s) => s.replace(/[^([{]/g, '').length > s.replace(/[^)\]}]/g, '').length)(t.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, ''));
/** Un texto de varias líneas con su propia marca (<<EOF, @"…"@, R"(…)"): lo que lo cierra. Lo de dentro no es código, aunque lo parezca. crudo: ni lleva código dentro. */
function marcaDe(t, ext) {
  let m = null;
  const cierra = (re, crudo = true) => Object.assign(re, { crudo });
  if (/^(sh|bash|zsh|ksh|bats|rb|rake|cr|pl|pm)$/.test(ext)) {
    if (!t.includes('<<')) return null;
    // <<~SQL.squish también. Y con dos en la misma línea, el segundo empieza donde se cierra el primero: comparar(<<~UNO, <<~DOS)
    const xs = [...t.matchAll(/(?<![<\w$)])<<(?:[~-]|(?!["'\\]?\w+["']?\.))(["'\\]?)([A-Za-z_]\w*)\1?(?![\w(])/g)];
    return xs.reduceRight((otra, x) => Object.assign(cierra(new RegExp(`^${x[2]}\\b`), x[1] === "'" || (Boolean(x[1]) && /sh$|^bats$/.test(ext))), { otra }), null);
  }
  if (ext === 'php') m = t.match(/<<<\s*(["']?)([A-Za-z_]\w*)\1$/);
  else if (/^luau?$/.test(ext)) return (m = t.match(/\[(=*)\[(?!.*\]\1\])/)) && cierra(new RegExp(`\\]${m[1]}\\]`));
  else if (ext === 'rs') {
    if (!t.includes('"')) return null;
    if ((m = t.match(/\bb?r(#*)"(?!.*"\1)/))) return cierra(new RegExp(`"${m[1]}`));
    return /^(?:[^"/]|\/(?!\/))*"/.test(t.replace(/\bb?r(#*)".*?"\1|'(?:\\.|[^'\\])'|"(?:[^"\\]|\\.)*"/g, '')) ? cierra(/(?:^|[^\\])"/) : null;
  } else if (ext === 'cs') {
    m = t.includes('@') && t.replace(/(?:\$@|@\$?)"(?:[^"]|"")*"(?!")|(?<!@\$?)"(?:[^"\\]|\\.)*"|'(?:\\.|[^'\\])'/g, '""').match(/(\$?)@(\$?)"(?:[^"]|"")*$/);
    return m ? cierra(/^(?:[^"]|"")*"(?!")/, !m[1] && !m[2]) : null;
  } else if (/^psm?1$/.test(ext)) return (m = t.match(/@(["'])$/)) && cierra(new RegExp(`^${m[1]}@`), m[1] === "'");
  else if (/^(c|cc|cpp|cxx|h|hpp|hh|hxx|ino|cu|metal|mm)$/.test(ext)) return t.includes('R"') && (m = t.match(/\bR"(\w*)\((?!.*\)\1")/)) ? cierra(new RegExp(`\\)${m[1]}"`)) : null;
  return m ? cierra(new RegExp(`^${m[2]}\\b`), m[1] === "'") : null;
}
/** ¿El texto que quedó abierto en esta línea no puede llevar código dentro? Lo dice la letra de delante: solo f"""…""" en Python, solo s"""…""" en Scala, ~S""" en Elixir… */
function esCrudo(t, comilla, ext) {
  const antes = t.slice(0, t.lastIndexOf(comilla));
  if (/^(?:pyx?|ipynb)$/.test(ext)) return !/(?:^|\W)(?:[rR]?[fFtT]|[fFtT][rR])$/.test(antes);
  if (/^(?:scala|sc)$/.test(ext)) return !/\w$/.test(antes);
  if (ext === 'cs') return !/\$[@$]*$/.test(antes);
  if (/^exs?$/.test(ext)) return /~[A-Z]$/.test(antes);
  if (ext === 'swift') return /#$/.test(antes);
  if (ext === 'dart') return /(?:^|\W)r$/.test(antes);
  if (ext === 'jl') return /\braw$/.test(antes);
  if (/^(?:groovy|gradle|php)$/.test(ext)) return comilla[0] === "'";
  return ext === 'gd';
}
const porExt = (xs, hacer) => new Map(xs.flatMap(([es, ...x]) => es.split(' ').map((e) => [e, hacer(...x)])));
// Los textos de varias líneas de cada lenguaje · largas: lo que los abre · cortas: los de una línea · nota: su comentario · mete: el código que llevan dentro ·
// crudas: sin escapes
const TEXTOS = porExt(
  [
    ['js mjs cjs jsx ts mts cts tsx vue svelte astro', { largas: ['`'], cortas: `"'`, nota: '//', mete: '${', cierra: '}' }],
    ['go', { largas: ['`'], cortas: `"'`, nota: '//', crudas: true }],
    ['py pyx ipynb ex exs gd', { largas: ['"""', "'''"], cortas: `"'`, nota: '#' }],
    ['dart groovy gradle', { largas: ['"""', "'''"], cortas: `"'`, nota: '//' }],
    ['kt kts scala sc', { largas: ['"""'], cortas: '"', nota: '//', crudas: true }],
    ['jl', { largas: ['"""'], cortas: '"', nota: '#' }],
    ['sh bash zsh ksh bats', { largas: ['"', "'"], cortas: '', nota: '#', mete: '$(', cierra: ')' }],
    ['clj cljs cljc edn lisp cl lsp el scm ss rkt', { largas: ['"'], cortas: '', nota: ';' }],
    ['php', { largas: ['"', "'"], cortas: '', nota: '//' }],
    // Aquí """ es una comilla doblada: """%ruta%"" -a"
    ['vb bas frm vbs ps1 psm1 sql pgsql plsql ddl m matlab f90 f95 f03 f08 f for f77 pas pp dpr lpr vhd vhdl adb ads cob cbl cobol cpy tcl', { largas: [], cortas: '"', nota: '//' }],
  ],
  (x) => x,
);
const TEXTO_COMUN = { largas: ['"""'], cortas: '"', nota: '//' };
const CORTAS = { '"': /"(?:[^"\\]|\\.)*"/y, "'": /'(?:[^'\\]|\\.)*'/y, letra: /'(?:\\.[^']*|[^'\\])'/y, regular: /\/(?![/*])(?:[^/\\[]|\\.|\[(?:[^\]\\]|\\.)*\])+\/[a-z]*/y, dolar: /\$'(?:[^'\\]|\\.)*'/y };
/**
 * Lee una línea y deja en `pila` lo que sigue abierto al terminarla: la comilla de un texto de varias líneas, o un número dentro de su ${…} o $(…), con las llaves
 * que lleva abiertas. Una comilla dentro de otro texto, de una letra ('`'), de un comentario o de una expresión regular no abre nada.
 * Devuelve dónde se cierra el texto con que empezó la línea; en `codigo`, si se pide, junta lo que no es texto.
 */
function seguirTextos(t, pila, q, codigo) {
  if (!codigo && !pila.length && !q.largas.some((x) => t.includes(x))) return 0;
  const salta = (re, i) => {
    re.lastIndex = i;
    const m = re.exec(t);
    return m ? i + m[0].length - 1 : i;
  };
  let sale = pila.length ? -1 : 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    const en = pila[pila.length - 1];
    if (typeof en === 'string') {
      if (c === '\\' && !q.crudas && !(q.mete === '$(' && en === "'")) i++;
      else if (t.startsWith(en, i)) {
        i += pila.pop().length - 1;
        if (codigo) codigo.push('""');
        if (sale < 0 && !pila.length) sale = i + 1;
      } else if (q.mete && en !== "'" && t.startsWith(q.mete, i)) {
        pila.push(0);
        if (codigo) codigo.push(' ; ');
        i++;
      } else if (q.mete === '$(' && en === '"' && c === '`') { // "`cobrar 1`"
        pila.push(-1);
        if (codigo) codigo.push(' ; ');
      }
      continue;
    }
    const desde = i;
    if (en === -1 && c === '`') {
      pila.pop();
      if (codigo) codigo.push(' ; ');
      continue;
    }
    if (c === '\\') i++;
    else if (t.startsWith(q.nota, i) && (q.nota !== '#' || !q.mete || !i || /[\s;(]/.test(t[i - 1]))) return sale;
    else if (c === '$' && q.mete === '$(' && t[i + 1] === "'") {
      i = salta(CORTAS.dolar, i);
      if (i > desde) continue;
    } else if (q.largas.some((x) => t.startsWith(x, i) && pila.push(x))) {
      i += pila[pila.length - 1].length - 1;
      continue;
    } else if (q.cortas.includes(c)) i = salta(CORTAS[c], i);
    else if (c === "'" && q.cortas) i = salta(CORTAS.letra, i);
    else if (c === '/' && t[i + 1] === '*' && q.nota === '//') {
      const j = t.indexOf('*/', i + 2);
      if (j < 0) return sale;
      i = j + 1;
    } else if (c === '/' && q.mete === '${' && /(?:^|[(,=:[!&|?{};+*%~^-]|\b(?:return|typeof|case|in|of|do|else))\s*$/.test(t.slice(Math.max(0, i - 20), i))) i = salta(CORTAS.regular, i);
    else if (en >= 0) {
      if (c === q.mete[1]) pila[pila.length - 1]++;
      else if (c === q.cierra && !pila[pila.length - 1]--) pila.pop();
    }
    if (codigo) codigo.push(t.slice(desde, i + 1));
  }
  return sale;
}
const [TEXTO, COMENTA, ANOTA, DIRECTIVA, GUION, TRIPLE, CRUDO] = [1, 2, 4, 8, 16, 32, 64];
/**
 * Qué es cada línea de un archivo. TEXTO: empieza dentro de un texto de varias líneas (o de la plantilla de un .vue) · COMENTA: un comentario o una anotación ·
 * ANOTA: una anotación · DIRECTIVA: #algo en C · GUION: aquí se entra o se sale del <script> · TRIPLE: dentro de unas comillas de varias líneas ·
 * CRUDO: el texto con que empieza no puede llevar código dentro.
 */
function leerLineas(txt, rel) {
  const L = lenguajeDe(rel, txt);
  const ext = extDe(rel);
  const q = ((ext !== 'php' || !txt.includes('?>')) && TEXTOS.get(ext)) || TEXTO_COMUN; // un PHP mezclado con HTML lleva apóstrofes sueltos
  const lineas = (ext === 'ipynb' ? celdas(txt) : txt.replace(/^\uFEFF/, '')).split(/\r?\n/);
  const tipo = new Uint8Array(lineas.length);
  let codigo = L.anota ? new Array(lineas.length) : lineas; // sin la anotación o el comentario que va delante, en la misma línea
  const pila = []; // la comilla que abrió un texto de varias líneas: dentro no hay definiciones
  const sale = new Map(); // dónde se cierra el texto con que empieza cada línea
  const pilas = new Map(); // y en Bash, todo lo que estaba abierto
  const deBash = q.mete === '$(';
  let antes = null; // cómo estaba todo al abrirse
  let intentos = 5;
  let bloque = false; // un comentario de varias líneas
  let cierre = null; // con qué se cierra ese: en Pascal, { con } y (* con *)
  let marca = null; // un texto con su propia marca de cierre: <<EOF
  const sinFin = new Set(); // las marcas que no se cierran más abajo
  const seCierra = (m, i) => {
    if (sinFin.has(m.source)) return false;
    for (let j = i + 1; j < lineas.length; j++) if (lineas[j].length <= 2000 && m.test(lineas[j].trim())) return true;
    sinFin.add(m.source);
    return false;
  };
  let crudo = false; // el texto abierto no lleva código dentro
  let adorno = -1; // la sangría de una anotación que sigue en las líneas de abajo
  let guion = !/^(vue|svelte|astro)$/.test(ext); // en Vue, Svelte y Astro solo hay definiciones dentro de <script> (o de --- en Astro)
  const plantilla = !guion;
  const [abreBloque, cierraBloque, suCierre = () => cierraBloque] = L.bloque || (/^(sql|pgsql|plsql|ddl)$/.test(ext) || (L.c || GENERAL.c).test('// a') ? C_LLAVES : [/(?!)/, /(?!)/]); // en Bash, /*) es un caso
  if (L.medio === undefined) L.medio = /^\/(?:\^=|\(\?!\)|\^%)/.test(String(abreBloque)) ? null : new RegExp(`(?:${abreBloque.source.replace(/\^/g, '')})(?!.*(?:${cierraBloque.source}))`);
  const sigueCodigo = (queda) => /^[\s;,)}]*[\w$@[({"'`]/.test(queda) && !abreBloque.test(queda.trim()) && !(L.c || GENERAL.c).test(queda.trim());
  for (let i = 0; i < lineas.length || ((pila.length || (bloque && antes && antes.medio)) && intentos--); i++) {
    if (i >= lineas.length) {
      // Un texto o un comentario que nunca se cierra no lo era: se sigue desde ahí como si nada
      ({ i, bloque, marca, adorno, guion } = antes);
      pila.length = 0;
      sinFin.clear();
      continue;
    }
    const cruda = lineas[i];
    if (L.anota) codigo[i] = cruda;
    if (!cruda.trim() || cruda.length > 2000) continue; // vacía, o código generado
    if (L.anota) codigo[i] = cruda.replace(ANOTACION, '$1');
    const t = codigo[i].trim();
    const directiva = L.directivas && t[0] === '#';
    const enBloque = bloque;
    let cambia = false;
    if (plantilla && (/^<\/?script\b/i.test(t) || (ext === 'astro' && t === '---'))) {
      guion = t[0] === '-' ? !guion : t[1] !== '/';
      cambia = true;
      pila.length = 0;
    }
    const texto = pila.length && (!deBash || typeof pila[pila.length - 1] === 'string');
    const enTexto = texto || marca || !guion;
    const sang = sangriaDe(cruda);
    if (!bloque) cierre = suCierre(t);
    if (bloque) bloque = !cierre.test(t);
    else if (!enTexto && abreBloque.test(t)) bloque = !cierre.test(t.replace(abreBloque, ''));
    const cierra = adorno >= 0 && !enTexto && sang <= adorno;
    if (cierra && !/^[)\]}]/.test(t)) adorno = -1;
    const anotacion = adorno >= 0 || (L.adorno && !enTexto && !enBloque && L.adorno.test(t));
    if (cierra) adorno = -1;
    else if (anotacion && adorno < 0 && sinCerrar(t)) adorno = sang;
    // */ cobrar(x);   el código que sigue en la línea donde se cierra un comentario
    const tras = enBloque && !bloque && !enTexto ? t.match(cierre) : null;
    const queda = tras ? t.slice(tras.index + tras[0].length) : '';
    const sigue = sigueCodigo(queda);
    if (sigue) sale.set(i, cruda.trimEnd().length - queda.length);
    // /* nota */ cobrar(x);
    const nota = !enBloque && !enTexto && !bloque && t.match(abreBloque);
    const fin = nota && t.slice(nota[0].length).match(cierre);
    const trasNota = fin && sigueCodigo(t.slice(nota[0].length + fin.index + fin[0].length));
    if (trasNota) {
      if (codigo === lineas) codigo = lineas.slice();
      codigo[i] = cruda.match(/^\s*/)[0] + t.slice(nota[0].length + fin.index + fin[0].length).trimStart();
    }
    const comentario = !sigue && !trasNota && (enBloque || bloque || anotacion || (!directiva && !enTexto && (L.c || GENERAL.c).test(t)) || (!enTexto && abreBloque.test(t)));
    tipo[i] = (enTexto || sigue ? TEXTO : 0) | (sigue || (enTexto && (marca ? marca.crudo : texto && crudo)) ? CRUDO : 0) | (comentario ? COMENTA : 0) | (anotacion ? ANOTA : 0) | (directiva ? DIRECTIVA : 0) | (cambia ? GUION : 0) | (texto ? TRIPLE : 0);
    if (marca) {
      const m = t.match(marca);
      if (m && (ext === 'php' || (marca.source[0] !== '^' && marca.crudo))) sale.set(i, cruda.trimEnd().length - t.length + m.index + m[0].length); // )sql", cobrar(3));
      if (m) marca = marca.otra && seCierra(marca.otra, i) ? marca.otra : null;
    } else if (guion && (pila.length || !comentario || anotacion || L.doc)) {
      const eran = pila.length;
      if (deBash && eran) pilas.set(i, [...pila]);
      const c = seguirTextos(t, pila, q);
      if (eran && c > 0) sale.set(i, cruda.trimEnd().length - t.length + c);
      if (!eran && pila.length) {
        antes = { i, bloque, marca, adorno, guion };
        crudo = typeof pila[0] === 'string' && esCrudo(t, pila[0], ext);
      }
      if (typeof pila[pila.length - 1] !== 'string') marca = marcaDe(t, ext);
      if (marca && !seCierra(marca, i)) marca = null; // 1 <<BITS no abre nada
      // cobrar(x); /* un comentario que empieza a mitad de la línea y sigue abajo
      if (!pila.length && !marca && !comentario && L.medio && L.medio.test(t) && L.medio.test(soloCodigo(t, L, ext, false))) {
        antes = { i, bloque, marca, adorno, guion, medio: true };
        cierre = suCierre(soloCodigo(t, L, ext, false).match(L.medio)[0]);
        bloque = true;
      }
    }
  }
  // `lineas` va sin el comentario del final de cada una; `originales`, como están en el archivo
  const limpias = sinNotas(lineas, tipo, L, ext);
  return { L, ext, originales: lineas, lineas: limpias, codigo: codigo === lineas ? limpias : sinNotas(codigo, tipo, L, ext), tipo, sale, pilas };
}
const sangriaDe = (l) => l.match(/^\s*/)[0].replace(/\t/g, '    ').length;
// Estas líneas van al nivel de la función y son parte de ella: su llave, su "where", una etiqueta de C
const SIGUE = /^(?:[)\]{>]|\[@|(?:begin|where)\b|:(?!:)|<<[~-]?["'A-Z_]|(?:(?:internal|private|protected|public|actual|expect)\s+)*constructor\b)/i;
const ETIQUETA = /^\w+\s*:$/;
// Estas la cierran si van a su nivel; más a la izquierda, cierran la clase que la contiene
const CIERRA = /^(?:\}|end\b|(?:rescue|ensure|else|after|catch)\b(?!\s*[(=:.,])|(?:public|private|protected|signals|\w+ slots)\s*(?::|$))/i;
const CERRADA = /^(?:\}|end\b)[\s;,)]*(?:(?:\/[/*]|#|--).*)?$/i;
/** Las funciones y clases de un archivo: nombre, línea, firma, palabras que contiene, a quién llama, largo, de quién hereda y última línea. */
// En estos la cabecera de una clase puede seguir en otra línea sin avisar, y termina en su llave o su punto y coma
const CABECERA_LARGA = /^(?:kts?|scala|sc|java|cs|swift|dart|php|phtml|mm?|h|c|cc|cpp|cxx|hh|hpp|hxx|ino|cuh?|groovy|gradle|sol|d|rs|[cm]?[jt]sx?|vue|svelte|astro|ps1|psm1|v|svh?|gql|graphql)$/;
const QUEDA_CABECERA = /(?:[:,<&|]|\b(?:extends|implements|with|where|on|permits|is|derives|final|sealed))\s*$/;
const SIGUE_CABECERA = /^\s*(?:[:{<,(&|)>]|(?:extends|implements|with|where|on|permits|derives|is|final|sealed)\b|(?:@[\w.]+(?:\([^()]*\))?\s+)*(?:(?:private|protected|internal|public)\s+)?constructor\b)/;
/** De quién hereda una clase, como lo dice su cabecera: lo que sigue al nombre, sin lo que va entre paréntesis y sin pasarse a lo que hay debajo. */
function basesDe(lineas, i, n, ext) {
  const tras = (x) => x.replace(new RegExp(`^.*?${literal(n)}`), '').slice(0, 600);
  if (/^(pyx?|ipynb)$/.test(ext)) return tras(lineas.slice(i, i + 15).join(' ').split(/\)\s*:|:\s*(?:\s|$)/)[0]);
  if (/^(?:rb|rake|cr|gemspec|pl|pm|t)$/.test(ext)) return tras(lineas.slice(i, i + 15).join(' ').split('{')[0]); // include Pagable · use parent 'Caja', en las líneas de abajo
  if (/^mli?$/.test(ext)) { // class caja = object inherit base
    const suyas = lineas.slice(i, i + 15);
    const otra = suyas.findIndex((l, j) => j && /^(?:class|let|module|type|and|end)\b/.test(l));
    return ` : ${(otra < 0 ? suyas : suyas.slice(0, otra)).flatMap((l) => (l.match(/^(?:.*\bobject\b.*?)?\s*\binherit\s+(?:\[[^\]]*\]\s*)?([\w.]+)/) || []).slice(1)).join(' ')}`;
  }
  if (/^(?:pas|pp|dpr|lpr|inc)$/.test(ext)) return (lineas.slice(i, i + 3).join(' ').match(/=\s*(?:packed\s+)?(?:class|interface|object)\s*(?:(?:abstract|sealed)\s*)?\(([^()]*)\)/i) || [, ''])[1]; // TCaja = class(TBase, IPagable)
  if (/^(?:vb|bas|frm|vbs|fsx?|fsi)$/.test(ext)) { // Inherits Base · Implements IPagable · inherit Base()
    const out = [];
    for (let j = i + 1; j < lineas.length && j < i + 60 && (!lineas[j].trim() || sangriaDe(lineas[j]) > sangriaDe(lineas[i])); j++) {
      const m = lineas[j].match(/^\s*(?:Inherits|Implements)\s+([^':]+)/i) || lineas[j].match(/^\s*inherit\s+([\w.]+)/) || lineas[j].match(/^\s*interface\s+([\w.]+)(?:<[^>]*>)?\s+with\b/);
      if (m) out.push(m[1].replace(/\([^()]*\)/g, ' '));
    }
    return out.join(' ');
  }
  const larga = CABECERA_LARGA.test(ext);
  const [abre, cierra] = ext === 'jl' ? ['([{', ')]}'] : ['([', ')]'];
  const acaba = /^(?:scala|sc|gd|nim)$/.test(ext) ? /:\s*$/ : null;
  let out = '';
  let hondo = 0;
  let angulos = 0; // class Caja<T extends { a: string }> extends Base<T> {
  for (let j = i; j < lineas.length && j < i + 60 && out.length < 1500; j++) {
    const l = lineas[j].slice(0, 1000).replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\*.*?\*\//g, ' ');
    if (j > i && (!l.trim() || /^\s*(?:\/\/|\/\*|\*|#(?!\[))/.test(l))) continue; // en blanco o un comentario
    if (j > i && !hondo && !angulos) {
      if (larga ? !QUEDA_CABECERA.test(out) && !SIGUE_CABECERA.test(l) : !/(?:<:|,|\\)\s*$/.test(out)) break;
    }
    for (let k = 0; k < l.length; k++) {
      const x = l[k];
      if (abre.includes(x)) hondo++;
      else if (cierra.includes(x)) hondo = Math.max(0, hondo - 1);
      else if (larga && !hondo && x === '<' && /[\w$]/.test(l[k - 1] || '')) angulos++;
      else if (angulos && !hondo && x === '>' && !/[-=]/.test(l[k - 1] || '')) angulos--;
      else if (!hondo && !angulos) {
        if (x === '{' || x === ';') return tras(out);
        out += x;
        continue;
      }
      if (!out.endsWith(' ')) out += ' ';
    }
    if (acaba && !hondo && acaba.test(out)) break;
    out += ' ';
  }
  if (ext === 'gd' && !/\bextends\b/.test(out)) { // class Hija:⏎  extends Base
    const m = lineas.slice(i + 1, i + 4).find((l) => l.trim());
    if (m && /^\s+extends\s+\S/.test(m)) out += m;
  }
  return tras(out);
}
function simbolosDe(txt, rel) {
  const { L, ext, originales, codigo, tipo } = leerLineas(txt, rel);
  const todo = { n: '', l: 1, f: '', sang: -1, clase: true, texto: [], llama: new Set() };
  const out = [todo];
  let pila = [todo];
  let previas = []; // comentarios y decoradores justo encima de una definición: hablan de ella
  let ultimo = null;
  let corrida = Infinity; // la sangría del comentario que viene de la línea anterior
  const llamadas = L.sueltas ? /([\p{L}_][\p{L}\p{N}_]*(?:-[\p{L}\p{N}_]+)*[?!]?)/gu : L.llave ? /([\p{L}_$][\p{L}\p{N}_$]*)\s*[({]/gu : L.tubo ? /([\p{L}_][\p{L}\p{N}_]*[?!]?)(?:\(|\/\d)|\|>\s*([\p{L}_][\p{L}\p{N}_]*[?!]?)/gu : ext === 'pl' || ext === 'pm' ? /([\p{L}_]\w*)\s*\(|->\s*([\p{L}_]\w*)/gu : /([\p{L}_$][\p{L}\p{N}_$]*)\s*\(/gu;
  for (let i = 0; i < originales.length; i++) {
    const cruda = originales[i];
    if (!cruda.trim() || cruda.length > 2000) continue;
    const l = codigo[i];
    const t = l.trim();
    const enTexto = tipo[i] & TEXTO;
    const comentario = tipo[i] & COMENTA;
    const directiva = tipo[i] & DIRECTIVA;
    // Un comentario más a la izquierda no termina la función, y uno de varias líneas está donde empieza
    const suelto = comentario && !(tipo[i] & ANOTA) && !enTexto && !L.plano && !(L.doc && t[0] === '@');
    const sang = suelto ? Math.min(corrida, sangriaDe(cruda)) : sangriaDe(cruda);
    corrida = suelto ? sang : Infinity;
    if (tipo[i] & GUION || (L.reinicia && L.reinicia.test(t))) pila = [todo];
    if (L.hasta && L.hasta.test(l)) while (pila.length > 1 && !pila[pila.length - 1].clase) pila.pop();
    const sobra = (p) => sang <= p.sang && (p.cerrada || (!directiva && (CIERRA.test(t) ? sang < p.sang : !SIGUE.test(t) && !(L.directivas && ETIQUETA.test(t)) && !(L === OBJC && /^\w*\s*:\s*\(/.test(t)) && !(i && originales[i - 1].endsWith('\\')))));
    if (!enTexto && !L.plano && !suelto) while (pila.length > 1 && sobra(pila[pila.length - 1])) pila.pop();
    if (L === OBJC && /^@end\b/.test(t)) {
      if (pila.length > 1) pila[1].fin = i + 1;
      pila = [todo];
    }
    let actual = suelto ? pila.filter((p) => p.sang < sang && !p.cerrada).pop() : pila[pila.length - 1];
    if (!enTexto && !comentario && !directiva && (actual.clase || L.plano || L.deObjeto)) {
      const d = ((actual.clase || L.plano) && (L.busca ? L.busca(l, i, codigo, actual !== todo, ext, actual) : porFormas(L, l, i, codigo, actual !== todo && actual.clase))) || (L.deObjeto && L.deObjeto(l, i, codigo, actual, tipo));
      if (d) {
        const [crudo, clase, antes = '', suSangria = L.abierta && d[1] ? sang - 0.5 : sang] = d;
        const n = L.crudo ? crudo : crudo.replace(/<[^<>()]*>(?=\.)/g, '').replace(/::|:(?=.)|\\/g, '.').replace(/[`"[\]]/g, '').replace(/^\.+/, '');
        if (L.junta && ultimo && ultimo.corto === n && ultimo.sang === suSangria) (actual = ultimo).cerrada = false;
        else {
          while (pila.length > 1 && (L.plano ? clase || !pila[pila.length - 1].clase : pila[pila.length - 1].sang >= suSangria)) pila.pop();
          const en = pila[pila.length - 1];
          const bases = clase ? basesDe(codigo, i, crudo, ext) : '';
          actual = { bases, n: en !== todo && !n.includes('.') ? `${en.n}.${n}` : n, corto: n, l: i + 1, f: (antes + t).replace(/\s*[{:]\s*$/, '').slice(0, 110), sang: suSangria, clase, texto: [], llama: new Set(), cerrada: !L.doc && /[};]$/.test(t) && !sinCerrar(t) };
          out.push(actual);
          ultimo = actual;
        }
        actual.texto.push(...previas);
        pila.push(actual);
        previas = [];
      }
    }
    // En Elixir y Julia la documentación es un texto que va encima
    const documenta = L.doc && actual.clase && (tipo[i] & TRIPLE || /^(?:@\w+\s+)?(?:~\w)?"""/.test(t));
    const dice = l === cruda ? t : cruda.trim();
    if (documenta || (comentario && (actual.clase || L.plano))) previas.push(dice);
    else {
      if (previas.length) pila[pila.length - 1].texto.push(...previas);
      previas = [];
      actual.texto.push(dice);
    }
    if (!(comentario && L.sueltas)) for (const c of (L.sueltas ? t.replace(/"(?:[^"\\]|\\.)*"/g, '""') : t).matchAll(llamadas)) if ((c[1] || c[2]).length > 3) actual.llama.add(c[1] || c[2]);
    for (const p of pila) if (!suelto || (p.sang < sang && !p.cerrada)) p.fin = i + 1;
    if (!enTexto && !comentario && pila.length > 1 && sang === actual.sang && CERRADA.test(t)) actual.cerrada = true;
    if (L.cierraClase && L.cierraClase.test(t)) while (pila.slice(1).some((p) => p.clase)) pila.pop(); // también lo que la clase declaró sin cuerpo
  }
  const ruta = tokensCodigo(rel.replace(/\.[^.]+$/, ''));
  return out
    .filter((s) => s !== todo || out.length === 1 || s.texto.length > 5)
    .map((s) => {
      const tf = new Map();
      const sumar = (k, v) => tf.set(k, (tf.get(k) || 0) + v);
      const cuerpo = tokensCodigo(s.texto.join('\n'));
      for (const k of cuerpo) sumar(k, 1);
      for (const k of tokensCodigo(s.n)) sumar(k, 4);
      for (const k of new Set(ruta)) sumar(k, 1);
      const nombre = s.n.split('.').pop();
      return [s.n, s.l, s.f, ` ${[...tf].map(([k, v]) => `${k}:${v}`).join(' ')} `, ` ${[...s.llama].filter((x) => x !== nombre).join(' ')} `, cuerpo.length + 4, s.bases || '', s.fin || s.l];
    });
}
const yaLeidos = new Map(); // un aviso responde con un solo vistazo al proyecto
/** El mapa vive fuera del vault (no se sincroniza ni se sube) y solo se rehace lo que cambió. */
function mapaCodigo(raiz) {
  if (yaLeidos.has(raiz)) return yaLeidos.get(raiz);
  const dir = process.env.RAIZ_BOVEDA_DATOS ? AUX : path.join(require('os').homedir(), '.cache', 'raiz-boveda');
  const abs = path.join(dir, `.codigo-${require('crypto').createHash('sha1').update(raiz.toLowerCase()).digest('hex').slice(0, 12)}.json`);
  const guardado = leerJson(abs);
  const antes = guardado && guardado.v === VERSION_MAPA ? guardado.archivos : {};
  const archivos = {};
  let nuevos = 0;
  let faltan = 0;

  const avanzar = porTramos(() => guardarCache(abs, { v: VERSION_MAPA, archivos: { ...antes, ...archivos } }));
  const lista = archivosDeCodigo(raiz);
  for (const f of lista) {
    let st;
    try {
      st = fs.lstatSync(path.join(raiz, f));
    } catch (e) {
      continue;
    }
    if (!st.isFile() || st.size > (/\.ipynb$/i.test(f) ? 3e7 : 600000)) continue; // un cuaderno trae sus gráficos dentro
    const firma = `${st.size}-${Math.round(st.mtimeMs)}`;
    if (antes[f] && antes[f][0] === firma) archivos[f] = antes[f];
    else if (sinTiempo(nuevos)) faltan++;
    else {
      let txt;
      try {
        txt = leerFuente(raiz, f);
      } catch (e) {
        faltan++; // otro programa lo tiene tomado: uno solo no deja sin mapa a los demás
        continue;
      }
      nuevos++;
      archivos[f] = [firma, PAGINA.test(f) && !txt.trim() ? [] : simbolosDe(txt, f)];
      avanzar();
    }
  }
  alcance.get(raiz).van = lista.length - faltan;
  if (nuevos || (!faltan && Object.keys(antes).length !== Object.keys(archivos).length)) guardarCache(abs, { v: VERSION_MAPA, archivos });
  for (const f of lista) if (archivos[f] && !archivos[f][1].length) delete archivos[f]; // una página sin código solo se anota para no volver a leerla
  if (plazo < Infinity) yaLeidos.set(raiz, archivos);
  return archivos;
}
/** Quién usa cada función según el grafo de Graphify, si la app tiene uno. */
function relacionesGraphify(raiz) {
  const abs = path.join(raiz, 'graphify-out', 'graph.json');
  try {
    if (fs.statSync(abs).size > 8e7) return null;
    const g = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const nodos = new Map(g.nodes.map((n) => [n.id, n]));
    const limpio = (n) => String(n.label || '').replace(/^\.|\(\)$/g, '');
    const usos = new Map();
    for (const e of g.links || g.edges || []) {
      if (!['calls', 'indirect_call', 'inherits', 'uses'].includes(e.relation)) continue;
      const a = nodos.get(e.source);
      const b = nodos.get(e.target);
      if (!a || !b || !a.source_file || !b.source_file) continue;
      const k = `${b.source_file}#${limpio(b)}`;
      if (!usos.has(k)) usos.set(k, new Set());
      usos.get(k).add(`${a.source_file}#${limpio(a)}`);
    }
    return usos;
  } catch (e) {
    return null;
  }
}
// Se pregunta en español y el código suele estar en inglés: "cobrar" también busca payment y charge
const GLOSARIO = [
  'pago pagar cobro cobrar cobranza:payment pay charge billing|factura facturar facturacion boleta:invoice bill receipt|precio valor costo coste:price cost value',
  'compra comprar:purchase buy checkout|carro carrito cesta:cart basket|pedido orden encargo:order request',
  'envio despacho enviar manda mandar envia despachar:send shipping delivery dispatch submit|cliente:client customer|usuario:user',
  'clave contrasena contraseña:password key secret|iniciar inicio inicia arrancar arranca empezar empieza comenzar comienza:start init begin launch|sesion:session',
  'entrar ingresar ingreso acceder acceso:login access enter|salir salida sale:exit logout output leave quit|cerrar cierra cierre:close shutdown|abrir abre apertura:open',
  'guardar guarda almacenar almacena:save store persist|cargar carga:load upload|leer lee lectura:read parse|escribir escribe escritura:write',
  'borrar borra eliminar elimina quitar quita suprimir:delete remove drop clear strip|agregar agrega añadir añade anadir sumar incorporar:add append insert',
  'crear crea generar genera construir construye:create make build generate new|actualizar actualiza refrescar:update refresh',
  'cambiar cambia modificar modifica alterar:change modify alter set|obtener obtiene conseguir recuperar recupera traer trae:get fetch retrieve',
  'buscar busca busqueda encontrar encuentra hallar:search find lookup|devolver devuelve retornar regresar entregar entrega:return yield give|devolucion reembolso:refund',
  'mostrar muestra desplegar presentar:show display render print|ocultar oculta esconder:hide|dibujar dibuja pintar pinta:draw render paint|imprimir imprime:print',
  'enlace vinculo enlazar:link bind url|ruta rutas:route path|camino:path|archivo fichero:file|carpeta directorio:directory folder dir|nombre nombrar:name|lista listar:list',
  'arreglo vector matriz:array matrix|cadena texto:string text str|numero numerico:number numeric int|entero:integer int whole|decimal:decimal float|fecha dia:date day',
  'hora tiempo momento:time hour|mes:month|semana:week|año anual:year|zona:zone|plazo vencimiento vence caduca caducar expirar expira:expire expiry deadline ttl',
  'espera esperar:wait await timeout sleep|demora retraso retardo:delay|error fallo falla fallar:error fail failure|excepcion:exception|lanzar lanza:raise throw launch',
  'capturar captura atrapar:catch capture|reintentar reintenta reintento:retry|intentar intenta intento:try attempt',
  'validar valida validacion comprobar comprueba verificar verifica revisar revisa chequear:validate check verify|probar prueba:test|valido:valid|invalido:invalid',
  'permitir permite permiso autorizar autorizacion:allow permission authorize permit|negar rechazar rechaza denegar:reject deny refuse',
  'autenticar autenticacion:authenticate auth|cifrar cifrado encriptar:encrypt cipher|firmar firma:sign signature|huella resumen:hash digest summary|ficha:token card',
  'galleta:cookie|cabecera encabezado:header|pie:footer|cuerpo:body|respuesta responder responde:response reply answer|peticion solicitud solicitar pedir pide:request ask',
  'servidor:server|red:network|conexion conectar conecta:connection connect|desconectar:disconnect|escuchar escucha:listen|puerto:port|anfitrion:host',
  'direccion:address direction url|consulta consultar:query|tabla:table|fila renglon:row line|columna:column|celda:cell|campo:field',
  'registro registrar registra:register record log|base datos dato:data database|indice:index|relacion relacionar:relation relationship|nodo:node|arista borde:edge border',
  'grafo:graph|arbol:tree|hoja:leaf sheet|raiz:root|rama:branch|padre:parent|hijo hija:child|vecino:neighbor adjacent|componente:component|conexo conectado:connected',
  'dirigido:directed|peso:weight|corto:short|largo longitud:length long|tamaño tamano:size|ancho:width|alto altura:height|profundidad:depth',
  'maximo mayor:max maximum largest greatest|minimo menor:min minimum smallest least|promedio media:average mean|suma total:sum total',
  'resta restar diferencia:difference subtract diff|contar cuenta cantidad:count number amount|cuenta:account|calcular calcula calculo:compute calculate',
  'dividir divide partir separar separa:split divide separate|unir une juntar combinar combina mezclar fusionar:join merge combine union',
  'ordenar ordena ordenamiento:sort order|filtrar filtra:filter|agrupar agrupa grupo:group|convertir convierte conversion transformar transforma:convert transform to cast',
  'formatear formato:format|codificar codifica codificacion:encode encoding|decodificar decodifica:decode|escapar escapa:escape',
  'analizar analiza interpretar interpreta:parse analyze|copiar copia duplicar clonar:copy clone duplicate|mover mueve trasladar:move',
  'reemplazar reemplaza sustituir sustituye:replace substitute|comparar compara:compare|igual iguales:equal same|distinto diferente:different distinct|unico:unique single',
  'vacio vaciar:empty clear|lleno:full|primero primera:first|ultimo ultima:last|siguiente proximo:next|anterior previo:previous prev|nuevo nueva:new|viejo antiguo:old',
  'actual:current|defecto predeterminado omision:default|opcion opciones:option|configuracion configurar ajuste ajustes:config configure settings setup',
  'parametro argumento:parameter argument param arg|variable:variable|entorno ambiente:environment env|orden comando:command|bandera:flag|ayuda:help',
  'uso usar usa utilizar utiliza:use usage|ejecutar ejecuta correr corre:run execute|llamar llama llamada invocar invoca:call invoke|funcion:function func|clase:class',
  'metodo:method|objeto:object|instancia:instance|tipo:type kind|modulo:module|paquete:package|importar importa:import|exportar exporta:export|heredar hereda:inherit',
  'decorador:decorator|plantilla:template|bloque:block|bucle ciclo:loop cycle|condicion:condition|evento:event',
  'manejar maneja manejador gestionar gestiona:handle handler manage|disparar dispara emitir emite:trigger emit fire dispatch|suscribir:subscribe|cola:queue|pila:stack',
  'hilo:thread|proceso procesar procesa:process|tarea:task|trabajo:job work|bloquear bloquea bloqueo:lock block|liberar libera soltar:release free unlock',
  'cancelar cancela abortar aborta:cancel abort|detener detiene parar para:stop halt|pausar:pause|reanudar:resume|reiniciar reinicia restablecer:reset restart',
  'limite tope:limit cap|rango intervalo:range interval|limpiar limpia:clean clear sanitize|normalizar normaliza:normalize|recortar recorta:trim truncate crop',
  'redondear redondea:round|aleatorio azar:random|mensaje:message|correo:email mail|aviso avisar avisa advertencia notificacion notificar:warning warn notify notification',
  'imagen foto:image picture|pagina:page|pantalla:screen|ventana:window|boton:button|menu:menu|formulario:form|entrada:input entry|etiqueta:label tag|titulo:title|color:color',
  'estilo:style|fuente:font source|tema:theme topic|idioma lengua lenguaje:language locale|traducir traduccion:translate translation|caracter letra:character char',
  'palabra:word|linea:line|parrafo:paragraph|espacio:space|sangria:indent|margen:margin|marca marcar:mark|elemento:element item|articulo producto:item product',
  'inventario existencias:inventory stock|descuento rebaja:discount|impuesto:tax|moneda divisa:currency coin|cupon:coupon voucher|saldo:balance|banco:bank|tarjeta:card',
  'juego:game|jugador:player|puntaje puntuacion:score|nivel:level|nota apunte calificacion:note grade|alumno estudiante:student|profesor:teacher|curso ramo:course',
  'comentario:comment|publicar publica:publish post|descargar descarga bajar:download|subir sube:upload|flujo:stream flow|archivar comprimir comprime:compress zip archive',
  'extraer extrae sacar:extract|seguro seguridad:secure safe security|publico:public|privado:private|propietario dueño:owner|rol:role|equipo:team|estado:state status',
  'activo activar activa habilitar habilita:active enable activate|desactivar deshabilitar:disable deactivate|existe existir:exist exists',
  'contener contiene:contain contains include|incluir incluye:include|faltar falta ausente:missing absent',
  'necesitar necesario requerir requiere requerido obligatorio:require required need|coincidir coincide coincidencia:match|patron:pattern|expresion:expression|prefijo:prefix',
  'sufijo:suffix|redirigir redirige redireccion:redirect|intermediario:middleware proxy|tuberia:pipe pipeline|escala escalar:scale|gráfico grafico:chart plot graph|mapa:map',
  'clave llave:key|par:pair even|copia respaldo:backup|memoria:memory|cache:cache|recurso:resource|contenido:content|contexto:context|dentro:inside within|fuera:outside',
  'antes:before|despues:after|entre:between|todos todas:all every|ninguno:none|cada:each every|varios multiples:multiple several|reglas regla:rule',
  'adjuntar adjunto:attach attachment|asignar asigna:assign set|definir define:define|declarar:declare|ignorar ignora omitir omite saltar salta:ignore skip omit',
  'resolver resuelve:resolve solve|dado:given|sobrescribir:override overwrite|indicar indica señalar:indicate specify|recorrer recorre iterar itera:iterate traverse walk',
  'envolver envuelve:wrap|rellenar rellena:fill pad|vista:view|fondo:background|barra:bar slash|punto:point dot|recibir recibe:receive accept|aceptar acepta:accept',
  'desplegar despliega despliegue:deploy release|publicacion:release publish|celular movil telefono:mobile phone|administracion administrador:admin|vender vende venta:sale sell',
  'reporte informe:report|bodega almacen deposito:warehouse storage|dinero plata monto importe:money amount|devolver devuelve anular anula anulacion:refund cancel|lento lentitud demora:slow',
  'rapido velocidad rendimiento:fast speed performance|caer cae caida:crash down outage|horario agenda:schedule|panel tablero:dashboard panel|integracion integrar:integration integrate',
  'diseño maqueta:design layout|galeria carrusel:gallery carousel|documento:document|tienda negocio:store shop|repetir repetido duplicado:duplicate repeat|migracion migrar:migration migrate',
  'serializar:serialize|completar completa autocompletar:complete completion|sugerir sugiere sugerencia:suggest suggestion|ejemplo:example|version:version|hash:hash',
  'hermano hermana:sibling|digito:digit|booleano:boolean bool|verdadero cierto:true|falso:false|nulo:null none nil|conjunto:set|diccionario:dictionary dict|indexar indexa:index',
  'posicion:position|puntero:pointer|referencia:reference ref|disco:disk|insertar inserta:insert|establecer establece fijar fija:set|poner pone:put set|multiplicar multiplica:multiply',
  'parsear parsea:parse|terminar termina finalizar finaliza:end finish|dormir duerme:sleep|despertar despierta:wake|descifrar descifra:decrypt|semilla:seed|traza:trace',
  'depurar depura depuracion depurador:debug debugger|consola:console|atributo:attribute attr|propiedad:property|constante:constant const|estatico:static|dinamico:dynamic',
  'abstracto:abstract|interfaz:interface|implementar implementa implementacion:implement|renombrar renombra:rename|invertir invierte inverso:reverse invert|rotar rota:rotate',
  'distancia:distance|mediana:median|varianza:variance|interseccion:intersection|subconjunto:subset|emparejar emparejamiento:match pair|comunidad:community|ponderado:weighted',
  'cerrojo candado:lock|semaforo:semaphore|oyente:listener|promesa:promise|asincrono:async|sincrono:sync|temporizador:timer|reloj:clock|bufer:buffer|fragmento trozo pedazo:chunk fragment',
  'renderizar renderiza:render|icono:icon|casilla:checkbox|desplegable:dropdown select|pestaña:tab|arrastrar arrastra:drag|desplazar desplaza desplazamiento:scroll shift offset',
  'pulsar pulsa:press click|tecla:key|teclado:keyboard|raton:mouse|foco enfocar:focus|proveedor:provider supplier|suscripcion:subscription|perfil:profile|turno:turn shift',
  'ubicacion:location|coordenada:coordinate|esquema:schema|transaccion:transaction|restaurar restaura:restore|sincronizar sincroniza sincronizacion:sync synchronize',
  'compilar compila compilacion:compile|empaquetar empaqueta:bundle package|instalar instala instalacion:install|dependencia:dependency|subcomando:subcommand|comodin:wildcard',
  'comilla:quote|mayuscula:uppercase upper capital|minuscula:lowercase lower|tilde acento:accent|mascara:mask|signo:sign|truncar trunca:truncate|probabilidad:probability',
  'entrenar entrena entrenamiento:train|modelo:model|capa:layer|gradiente:gradient|perdida:loss|predecir predice prediccion:predict|origen:origin source|destino:target destination',
  'subproceso:subprocess thread|recargar recarga recargador:reload|marcador:marker bookmark placeholder|ancla:anchor|umbral:threshold|cuota:quota|tasa:rate|interrumpir interrumpe interrupcion:interrupt',
  'dominio:domain|protocolo:protocol|certificado:certificate cert|confianza confiable confiar:trust|malicioso:malicious|inyectar inyecta inyeccion:inject|desinfectar sanear:sanitize|puente:bridge',
  'descomprimir descomprime:decompress unzip|incrustar incrusta:embed|excluir excluye:exclude|izquierda izquierdo:left|derecha derecho:right|arriba superior:top up upper|abajo inferior:bottom down lower',
  'centro centrar centra:center|sombra:shadow|opacidad transparencia:opacity transparency|resaltar resalta:highlight|seleccionar selecciona seleccion:select|desbloquear desbloquea:unlock',
  'prohibir prohibe prohibido:forbid forbidden|confirmar confirma confirmacion:confirm|deshacer deshace:undo|rehacer rehace:redo|historial:history|reciente:recent|favorito:favorite',
  'compartir comparte:share|invitar invita invitacion:invite|seguir sigue seguidor:follow|evaluar evalua evaluacion:evaluate eval|medir mide medicion:measure|metrica:metric',
  'optimizar optimiza optimizacion:optimize|reducir reduce reduccion:reduce|aumentar aumenta incrementar incrementa:increase increment|disminuir disminuye decrementar decrementa:decrease decrement',
  'inicializar inicializa:initialize init|reservar reserva:reserve allocate booking|miembro:member|empresa compañia:company|organizacion:organization|contacto:contact|calle:street|ciudad:city|pais:country',
  'codigo:code|parentesis:parenthesis|corchete:bracket|ecuacion:equation|potencia:power|logaritmo:logarithm|angulo:angle|radio:radius|superficie:surface|perimetro:perimeter|lado:side|vertice:vertex',
  'esquina:corner|curva:curve|muestra muestreo:sample|señal:signal|primo:prime|oculto:hidden hide|recorrido:traversal path|corte cortar corta:cut',
].join('|');
/** Quita la terminación para que cobro, cobrar, cobra y cobrando sean la misma palabra. */
const raizEspanola = (t) => sinAcentos(t).replace(/(?<=.{2}[lnrdjz])es$/, '').replace(/(?<=.{3})(amientos?|imientos?|aciones|acion|iciones|icion|ando|iendo|ad[oa]s?|id[oa]s?|aron|ieron|aban?|[aei]ran?|[aei]r|[aei]n|[aeo]s|[aeo]|s)$/, '');
let EN_INGLES = null;
function enIngles(palabra) {
  if (!EN_INGLES) {
    EN_INGLES = new Map();
    for (const g of GLOSARIO.split('|')) {
      const [es, en] = g.split(':');
      for (const e of es.split(' ')) {
        const k = raizEspanola(e);
        EN_INGLES.set(k, [...new Set([...(EN_INGLES.get(k) || []), ...tokensCodigo(en)])]);
      }
    }
  }
  return EN_INGLES.get(raizEspanola(palabra)) || [];
}
/** Muchas palabras técnicas son la misma en los dos idiomas: "excentricidad" y "eccentricity", "parámetro" y "parameter". Las escribe igual. */
const formaComun = (p) => [
  [/ph/g, 'f'], [/th/g, 't'], [/y/g, 'i'], [/xc(?=[ei])/g, 'c'], [/[cq]u(?=en)|ch|ck|qu(?=[ei])|[kq]/g, 'c'], [/xion/, 'cion'], [/^e(?=s[bcdfglmnpqt])/, ''], [/(.)\1/g, '$1'],
  [/s$/, ''], [/(?:mente|li)$/, ''], [/c?[ct]ione?$/, 'ct'], [/i[dt](?:ad|i)e?$/, 'it'], [/[ae]nc(?:ia|i|e)$/, 'nc'], [/i[sz](?:a[ct](?:e|ion)?|ador|adora|ar|ad[oa]|er|e|a|o)$/, 'iz'],
  [/ic(?:al|o|a)$/, 'ic'], [/ou$/, 'o'], [/(?:er|um|u[sm])$/, (x) => (x === 'er' ? 'r' : '')], [/(?:ador|ator|ad[oa]|ar|ate?|or)$/, ''], [/[aeiou]+$/, ''],
].reduce((x, [re, por]) => x.replace(re, por), sinAcentos(p));
const PARECE_INGLES = /\b(the|of|to|is|are|and|with|for|from|if|when|that|this|an|by|it|its|be|or|on|in|into|as|which|whether|how|where|what)\b/i;
/** Lo que se dice al pedir algo, pero no dice de qué trata. */
const DE_PEDIR = new Set('oye haz hacer hazlo mete meter pon poner ponle quiero quiere necesito necesita puedes podemos podria deja dejar arregla arreglalo arreglar revisa revisalo revisar ajusta ajustalo ajustar ajustamos agrega agregar cambia cambiar mejora mejorar implementa implementar crea crear favor ahora sale salga salgan hoy cuando porque dice ver vea esta este esto aca ahi asi solo bien mal algo cosa'.split(' ').map((t) => raizEspanola(t)));
/** Palabras de una frase, sin su terminación y con su concepto: "cobrar", "cobro" y "pago" comparten uno. */
function conceptos(texto, pedido = false) {
  const g = new Map(); // palabra → las formas en que puede aparecer
  for (const t of sinAcentos(texto).split(/[^a-z0-9ñ+#]+/)) {
    if ((t.length < 2 && !/\d/.test(t)) || VACIAS.has(t)) continue;
    const r = raizEspanola(t);
    if ((pedido && DE_PEDIR.has(r)) || g.has(r)) continue;
    g.set(r, [r, ...new Set([raizInglesa(t), ...enIngles(t)].map((e) => `=${e}`))]); // también su forma en inglés: "deploy" y "despliegue"
  }
  return g;
}
const RAICES = new Map();
/** Las dos formas sin terminación de una palabra: la española y la inglesa. */
function raices(p) {
  let r = RAICES.get(p);
  if (!r) RAICES.set(p, (r = [raizEspanola(p), raizInglesa(raizDe(p))]));
  return r;
}
const LARGO_RECUERDO = 40; // palabras distintas; un recuerdo de una o dos frases tiene unas 14
/**
 * Puntúa recuerdos contra una tarea. Cada palabra de la tarea vale por la que mejor calce en el recuerdo: ella misma, otra forma
 * ("cobrar", "cobro"), su traducción o una de significado cercano. Además cuenta el parecido del recuerdo entero.
 */
function puntuarRecuerdos(items, consulta) {
  const palabras = (t) => sinAcentos(t).split(/[^a-z0-9ñ+#]+/).filter((w) => (w.length > 1 || /\d/.test(w)) && !VACIAS.has(w));
  const sig = significado();
  const post = new Map();
  const largos = items.map((m, i) => {
    if (!m.pal) {
      m.pal = new Map();
      for (const w of palabras(`${m.texto} ${m.cuando || ''} ${(m.etiquetas || []).join(' ')} ${(m.anclas || []).map(nombreAncla).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2')}`)) m.pal.set(w, (m.pal.get(w) || 0) + 1);
    }
    for (const [w, f] of m.pal) (post.get(w) || post.set(w, []).get(w)).push(i, f);
    return m.pal.size;
  });
  const N = items.length || 1;
  const prom = largos.reduce((x, y) => x + y, 0) / N || 1;
  const idf = (n) => Math.log(1 + (N - n + 0.5) / (n + 0.5));
  const vocab = [...post].map(([w, l]) => ({ w, l, r: raices(w), id: sig ? sig.id(w) : -1, x: idf(l.length / 2) }));
  const diluye = largos.map((l) => 1 + Math.max(0, l - LARGO_RECUERDO) / LARGO_RECUERDO); // un texto largo habla de todo: calza más sin responder mejor
  const puntos = new Float64Array(items.length);
  const van = new Uint8Array(items.length);
  const iguales = new Uint8Array(items.length); // sin contar las que solo se parecen por su significado
  const qv = sig && new Float32Array(sig.dim);
  const suma = (v, o, u, x) => {
    for (let j = 0; j < u.length; j++) v[o + j] += x * u[j];
  };
  const vistas = new Set();
  let conocidas = 0;
  for (const w of palabras(consulta)) {
    const [es, en] = raices(w);
    if (DE_PEDIR.has(es) || vistas.has(es)) continue;
    vistas.add(es);
    const trad = new Set([en, ...enIngles(w)]);
    const id = sig ? sig.id(w) : -1;
    const comun = id < 0 ? 1 : Math.min(1, Math.log(1 + id) / 9); // "tiene" o "después" dicen menos que "prorrateo"
    let df = 0;
    const calzan = [];
    for (const v of vocab) {
      const misma = v.w === w || v.r[0] === es || v.r[1] === en;
      const literal = misma || trad.has(v.r[1]);
      let c = misma ? 1 : literal ? 0.5 : 0;
      if (!misma && id > -1 && v.id > -1) {
        const x = sig.parecido(id, v.id);
        if (x >= 0.4) c = Math.max(c, x ** 1.5);
      }
      if (misma) df = Math.min(N, df + v.l.length / 2);
      if (c) calzan.push([v, c, misma, literal]);
    }
    if (df) conocidas++;
    const propia = idf(df);
    const mejor = new Map();
    const estan = new Set();
    for (const [v, c, misma, literal] of calzan) {
      const peso = comun * c * (misma ? propia : df ? Math.min(v.x, propia) : v.x);
      for (let k = 0; k < v.l.length; k += 2) {
        if (literal) estan.add(v.l[k]);
        const x = (peso * v.l[k + 1] * 1.6) / (v.l[k + 1] + 0.6 * (0.9 + (0.1 * largos[v.l[k]]) / prom));
        const y = mejor.get(v.l[k]);
        if (!y || x > y[0]) mejor.set(v.l[k], [x, c]);
      }
    }
    if (!/^\d{1,2}$/.test(w)) for (const i of estan) iguales[i]++; // el 21 de "index.js:21:9" calza con cualquier 21
    for (const [i, [x, c]] of mejor) {
      puntos[i] += x;
      if (c >= 0.35) van[i]++;
    }
    if (id > -1) suma(qv, 0, sig.fila(id), comun * idf(df || 2));
  }
  let tope = 0;
  for (let i = 0; i < puntos.length; i++) if ((puntos[i] *= (1 + 0.3 * Math.max(0, van[i] - 1)) / diluye[i]) > tope) tope = puntos[i];
  if (sig && tope) {
    const d = sig.dim;
    const M = new Float32Array(items.length * d);
    for (const v of vocab) if (v.id > -1) for (let k = 0; k < v.l.length; k += 2) suma(M, v.l[k] * d, sig.fila(v.id), v.x);
    const largo = (v) => Math.sqrt(sig.punto(v, v)) || 1;
    const nq = largo(qv);
    for (let i = 0; i < items.length; i++) {
      const v = M.subarray(i * d, (i + 1) * d);
      puntos[i] += 0.7 * tope * Math.max(0, sig.punto(qv, v) / (nq * largo(v)));
    }
  }
  const de = new Map(items.map((m, i) => (Object.assign(m, { van: van[i], iguales: iguales[i] }), [m, puntos[i]])));
  return Object.assign((m) => de.get(m) || 0, { conoce: conocidas / (vistas.size || 1) }); // qué parte de sus palabras sale en algún recuerdo
}
/** Qué parte de sus palabras comparten dos recuerdos, de 0 a 1. */
function parecidoRecuerdos(a, b) {
  const [x, y] = [a, b].map((m) => new Set([...conceptos(m.texto).keys()]));
  let comunes = 0;
  for (const t of x) if (y.has(t)) comunes++;
  return comunes / (Math.min(x.size, y.size) || 1);
}
/** Si dos recuerdos hablan de lo mismo, el nuevo va antes: el viejo puede estar superado. */
function nuevosAntes(xs) {
  const L = [...xs];
  for (let i = 1; i < Math.min(L.length, 20); i++) {
    if ((L[i].fallos || 0) > (L[i].utiles || 0)) continue;
    const j = L.slice(0, i).findIndex((v) => !v.anclas && !v.utiles && String(L[i].ts) > String(v.ts) && parecidoRecuerdos(v, L[i]) >= 0.45);
    if (j > -1) L.splice(j, 0, L.splice(i, 1)[0]);
  }
  return L;
}
function verMemoria({ id }) {
  const xs = listaDe(id).slice(0, 10).map((x) => unRecuerdo(x) || x);
  if (!xs.length) return 'Di qué recuerdo: memoria ver <id>.';
  return xs.map((m) => (typeof m === 'string' ? `No tengo el recuerdo "${m}".` : `${lineaRecuerdo(m)}${m.cuando ? `\n  Hace falta cuando: ${m.cuando}` : ''}`)).join('\n');
}
const EXT_PISTA = 'pyi?|[cm]?[jt]sx?|vue|svelte|astro|go|java|kts?|rb|php|rs|cs|cc|cpp|c|hpp|h|swift|dart|scala|lua|exs?|sql|sh';
// La ruta de un archivo de código dentro de un mensaje: src/caja.js:12, C:\app\caja.js
const RUTA_DICHA = new RegExp(`(?:[^\\s"'\`()<>,;:]+[/\\\\])?[^\\s"'\`()<>,;:/\\\\]+\\.(?:${EXT_PISTA})(?![\\p{L}\\p{N}_(])(?::\\d+)*`, 'giu');
const DE_PRUEBAS = /(^|[/_.-])(tests?|testing|spec|pruebas?|__tests__|examples?|docs?|benchmarks?|conftest)([/_.-]|$)/i;
/** Lo que un mensaje nombra con exactitud: archivos, líneas de una traza de error, módulos y nombres de funciones o clases. */
function pistasDe(texto) {
  const traza = [];
  const rutas = new Map();
  const nombres = new Map();
  const barra = (r) => r.replace(/\\/g, '/');
  for (const m of texto.matchAll(/File "([^"\n]+)", line (\d+)(?:, in (\S+))?/g)) traza.push([barra(m[1]), Number(m[2]), m[3] || '']);
  for (const m of texto.matchAll(/\bat (?:async )?(?:([\w$.<>]+) )?\(?([\w@.:/\\-]+?\.\w+):(\d+)(?::\d+)?\)?/g)) traza.push([barra(m[2]), Number(m[3]), (m[1] || '').split('.').pop()]);
  for (const m of texto.matchAll(new RegExp(`(?<![\\w/\\\\])((?:[\\w@.-]+[\\\\/])*[\\w.-]*\\w\\.(?:${EXT_PISTA}))\\b(?:(?::|#L)(\\d+))?`, 'g'))) rutas.set(barra(m[1]), Number(m[2]) || rutas.get(barra(m[1])) || 0);
  const modulos = new Set((texto.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+/g) || []).slice(0, 200));
  for (const m of texto.matchAll(/from\s+([\w.]+)\s+import\s+\(?([\w, \n]+)/g)) for (const n of m[2].split(/[,\s]+/)) if (/^\w+$/.test(n)) modulos.add(`${m[1]}.${n}`);
  for (const m of texto.matchAll(/[A-Za-z_$][\w$]*/g)) {
    const n = m[0];
    if (n.length < 3) continue;
    const antes = texto[m.index - 1];
    // Con forma de código (guion bajo, mayúscula en medio, comillas invertidas, punto o paréntesis) vale entero; una palabra suelta, un cuarto
    const deCodigo = /\w_\w|^_\w{3}|[a-z\d][A-Z]/.test(n) || antes === '`' || antes === '.' || texto[m.index + n.length] === '(' || (/^[A-Z][a-z]{3}/.test(n) && antes !== '\n' && m.index > 0 && !/[.!?]\s$/.test(texto.slice(Math.max(0, m.index - 2), m.index)));
    nombres.set(n, Math.max(nombres.get(n) || 0, deCodigo ? 1 : 0.25));
  }
  return { traza: traza.slice(-40), rutas: [...rutas].slice(0, 40), modulos, nombres };
}
// "¿En qué archivo está la función que valida el cupón?": solo "valida el cupón" dice qué se busca. Lo demás ("archivo", "línea") sale en cualquier código y confunde
const [COSA, PEDIR, DEL_REPO] = [
  'f[ucnt]{2,5}i?[oó]n(?:es|s)?|func|m[eé]todos?|rutinas?|c[oó]digo|archivos?|ficheros?|l[ií]neas?|partes?|m[oó]dulos?|nombres?|path|ruta|ubicaci[oó]n|l[oó]gica|lugar(?:es)?|sitios?|cosas?|pedazo|trozo|methods?|files?|filename|lines?|code(?:base)?|modules?|names?|location|logic|routines?|piece|bit|thing|stuff|place|spot|implementation',
  'busc(?:a|á|ar|ame|áme|alo)|encuentr(?:a|ame)|encontr(?:á|ar|ame|áme)|ub[ií]c(?:a|á|ar|ame|áme)|localiz(?:a|á|ar|ame)|mu[eé]str(?:a|ame)|mostr(?:á|ar|ame|áme)|d[aeé]me|d[ií]me|dec[ií]me|p[aá]same|ind[ií]ca(?:me)?|f[ií]jate|necesito|quiero|solo|show|find|locate|tell|give|point|get|need|grep|search|look(?:ing)?|jump|take|open|resp[oó]nd[ea](?:me)?|cont[eé]sta(?:me)?|c[ií]ta(?:me)?|answer|reply|respond|cite',
  '(?:en|de|del|of|in|from|inside)\\s+(?:(?:el|la|los|este|mi|the|this|our|my)\\s+)?(?:c[oó]digo|repo(?:sitorio|sitory)?|proyecto|app|codebase|code|project|here)',
].map((x) => `(?:${x})`);
const RODEOS = [
  // qué función, en qué parte del código, cuál es el nombre del archivo, which file
  [`(?:(?:en|in|de)\\s+)?(?:qu[eé]|cu[aá]l(?:es)?|which|what|alg[uú]na?|ning[uú]na?|any|(?:cu[aá]l(?:es)?\\s+(?:es|son)|what(?:['’]?s|\\s+is))(?:\\s+(?:la|el|the))?)\\s+${COSA}(?:\\s+(?:de|del|of)(?:\\s+(?:la|el|the))?\\s+${COSA})?`, '\0'],
  // la función que, la línea donde, el código encargado de, the code that. Solo la primera: en "la que sube el archivo que elijo", el archivo importa
  [`(?:(?:la|el|las|los|lo|una?|the|a|some)\\s+)?${COSA}(?:\\s+(?:de|del|of|con|with|y|and)(?:\\s+(?:la|el|the))?\\s+${COSA})*\\s*(?:que|q|donde|that|which|where|encargad[ao]s?\\s+de|responsables?\\s+de|responsible\\s+for|in\\s+charge\\s+of)`, '\0', 'iu'],
  // …y dime el archivo y la línea. Responde con archivo:línea
  [`(?:(?:y|and|then)\\s+)?${PEDIR}\\s+(?:(?:me|solo|only|just|to|for|at|con|with|as|en|in)\\s+)*(?:(?:el|la|the|su|its)\\s+)?${COSA}(?:\\s*(?:y|e|,|and|[+:/])\\s*(?:(?:el|la|the|su|its)\\s+)?${COSA})*(?=\\s*(?:[.,;:?!)]|$))`, ' '],
  [DEL_REPO, ' '],
  ["where(?:\\s+in\\s+here)?\\s+(?:do|does|did)\\s+(?:(?:the|this|our|my)\\s+)?(?:code(?:base)?|project|app(?:lication)?|program|system|repo|it|we|i)", '\0'],
  ['(d?[oó]nde|where)((?:\\s+(?:se|est[aá]n?|is|are|it|this|that|es))*)\\s+(?:define[ns]?|definid[ao]s?|declara[ns]?|implementa[ns]?|program[oó]|hacen?|viven?|andan?|quedan?|encuentran?|defined|declared|located|implemented|lives?)', '$1$2'],
  ['(?:se\\s+)?encargan?\\s+de|hacen?\\s+(?:esto|eso)|does\\s+(?:this|that)|(?:is\\s+)?responsible\\s+for|(?:es\\s+)?responsable\\s+de', '\0'],
  // busca, muéstrame… si lo que sigue ya se quitó
  [`${PEDIR}(?:\\s+(?:me|a|to|for|at|out))*(?=\\s*(?:\0|(?:la|el|the|lo)\\s*\0|d?[oó]nde|where|if|si))`, ' '],
  ["oye|hola|porfa(?:vor)?|por\\s+favor|xfa|please|pls|plz|hey|(?:can|could)\\s+(?:you|u)|help\\s+me|ay[uú]dame|me\\s+ayudas\\s+a|puedes|pod[eé]s|podr[ií]as|where(?:['’]?s|\\s+(?:is|are|exactly|would))*", ' '],
].map(([re, por, modo = 'giu']) => [new RegExp(`(?<![\\p{L}\\p{N}])(?:${re})(?![\\p{L}\\p{N}])`, modo), por]);
const PREGUNTA_DONDE = new RegExp(`(?<![\\p{L}\\p{N}])(?:d?[oó]nde|where|which|(?:qu[eé]|cu[aá]l|what|alg[uú]na?|any)\\s+${COSA}|(?:name|nombre|path|ruta|ubicaci[oó]n|location)\\s+(?:of|de|del|to)|${PEDIR}\\s+(?:(?:me|the|la|el|lo|out)\\s+)*${COSA}\\s+(?:que|q|that|which|donde|where)|(?:f[ucnt]{2,5}i?[oó]n|func|fn|m[eé]todo|rutina|c[oó]digo|l[oó]gica|method|routine|code|logic)\\s+(?:que|q|that|which))(?![\\p{L}\\p{N}])`, 'iu');
const DE_CODIGO = /(?<![\p{L}\p{N}])(?:f[ucnt]{2,5}i?[oó]n|func|fn|m[eé]todo|rutina|clase|c[oó]digo|archivo|fichero|l[ií]nea|m[oó]dulo|method|routine|class|code|file|line|module)(?:e?s)?(?![\p{L}\p{N}])/iu;
const PIDE_CAMBIO = new RegExp(`(?:^|[.,;:!?¿¡\\n]\\s*|(?<![\\p{L}\\p{N}])(?:y|and|then|luego|despu[eé]s)\\s+)(?:[\\p{L}\\p{N}]+\\s+){0,3}?(?:agr[eé]g|a[ñn][aá]d|camb[ií]|modif|arr[eé]gl|corr[ií][gj]|qu[ií]t|elim[ií]n|b[oó]rr|implem|cr[eé]a|haz|hac[eé]|hag|refact|renom|m[uú]ev|mov|optim|mej[oó]r|actual[ií]|p[oó]n|sub[eí]|b[aá]j|reempl|perm[ií]t|evit|add|chang|fix|remov|delet|updat|creat|mak|renam|improv|replac|allow|support|prevent)[\\p{L}]*(?![\\p{L}\\p{N}])|(?:quiero|necesito|debe|deber[ií]a|para)\\s+que|(?<![\\p{L}])(?:should|must|so\\s+that)(?![\\p{L}])`, 'iu');
// "¿Qué función…?", "el código que…", "dónde está lo que…": pide algo describiéndolo
const PIEZA = `(?:${COSA}|helpers?|handlers?|app|programa?|project|proyecto|one|class(?:es)?|clases?|scripts?|componente?s?|snippets?|utilidad(?:es)?|utilit(?:y|ies)|servicios?|services?|jobs?|steps?|pasos?|middlewares?|hooks?|decorators?|decorador(?:es)?|controllers?|controlador(?:es)?|parts?|bloques?|blocks?|procedures?|procedimientos?|process(?:es)?|procesos?)`;
const DESCRIBE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${PIEZA}(?:\\s+(?:somewhere|anywhere|around|(?:out\\s+)?there|(?:in\\s+)?here|(?:por\\s+)?ah[ií]|aqu[ií]|ac[aá]|all[aá]))?(?:\\s+(?:lives?|vive|called|(?:in|en|of|de|del)\\s+(?:(?:the|la|el|my|our|this|este)\\s+)?[\\p{L}\\p{N}_./]+))?\\s+(?:que|q|that|which|donde|where)|(?:qu[eé]|cu[aá]l|wh?ich|what)\\s+${PIEZA}|(?:locate|find|(?:hunt|look|search)ing\\s+for|busco|buscando|encontrar|encuentro|ubicar|localizar)\\s+(?:(?:the|an?|la|el|una?)\\s+)?${PIEZA}|(?:d?[oó]nde|where)(?:\\s+(?:se|est[aá]n?|is|are|does|do|did|hacen?|the|la|el|lo|this|our|eso|de|que))*\\s+(?:${COSA}|que)|something)(?![\\p{L}\\p{N}])`, 'giu');
// "Lo que…", "whatever…", "vi un error donde…": quizá describe algo. Se pregunta de mil formas: con la duda, decide si hay una función que calce
const PRESENTA = new RegExp(`(?<![\\p{L}\\p{N}_$])(?:que|q|that|which|whatever|something|algo|d?[oó]nde|where|what|qui[eé]n|who|(?:some|una?|alg[uú]na?|any)\\s+${COSA})(?![\\p{L}\\p{N}_$])`, 'giu');
/**
 * ¿Van casi juntos la pregunta, la palabra de uso y el nombre ("¿quién usa cobrar?", "where is it used", "cobrar ya no se usa"), o los dos extremos
 * de un `camino` ("de comprar a pagar")? Entonces pide eso, cuente lo que cuente el resto del mensaje.
 */
function directa(texto, ds, camino = false) {
  const dichas = texto.replace(RUTA_DICHA, ' ').match(/[\p{L}\p{M}\p{N}_$]+|[^\s\p{L}\p{M}\p{N}_$]/gu) || [];
  const ps = dichas.map(sinAcentos);
  const nombres = new Set(ds.map((d) => sinAcentos(d.n)));
  const todas = (re) => (x) => re.test(x);
  if (camino) {
    return ps.some((p, i) => {
      const k = nombres.has(p) ? ps.slice(i + 1, i + 9).findIndex((x) => nombres.has(x)) : -1;
      const medio = ps.slice(i + 1, i + 1 + Math.max(0, k));
      return k > 0 && (/^(?:->|→|=>)/.test(medio.join('')) || (medio.some(todas(/^(?:a|al|hasta|to|into|and|y|e)$/)) && ps.slice(Math.max(0, i - 4), i).some(todas(/^(?:de|desde|from|entre|between)$/))));
    });
  }
  const uso = (x) => PIDE_USOS.test(x) && !/^(?:nadie|alguien)$/.test(x);
  const nexo = todas(/^(?:al?|del?|el|l[oa]s?|to|of|on|the|in|en|se)$/);
  const corta = (x) => x === undefined || !/[\p{L}\p{N}]/u.test(x);
  // Después del nombre ya no es de la pregunta. Si sigue otra cosa ("who consumes the next token"), el nombre era solo una palabra
  const sigue = todas(/^(?:[yoea]|ni|and|or|so|in|on|at|from|to|for|by|with|without|as|is|are|if|when|while|before|after|until|because|then|but|now|rn|too|already|still|anymore|ourselves|directly|outside|inside|en|desde|hasta|para|por|porque|que|con|sin|de|del|como|si|cuando|mientras|antes|despues|luego|durante|pero|ahora|ya|hoy|nomas|solo|todavia|aun|tambien|directamente|dentro|fuera|porfa|please|pls|plz)$/);
  return ps.some((p, i) => {
    if (nombres.has(p)) {
      if (ps.slice(Math.max(0, i - 2), i).some(todas(/^(?:when|once|while|until|before|after|time|cuando|mientras|antes|despues|vez)$/))) return false; // "what saves the form when send is called"
      const j = ps.slice(i + 1, i + 6).findIndex(todas(/^(?:us(?:an?|ad[oa]s?|ed|ando)|utili[zc]\w+|ocup\w+|llam\w+|invo[ck]\w+|import\w+|call(?:s|ed|ing)|needed|referenc\w+)$/));
      const medio = ps.slice(i + 1, i + 1 + Math.max(0, j));
      return j > 0 && medio.some(todas(/^(?:se|is|are|was|be|been|being|gets?|getting|es|esta|siendo|l[oa])$/)) && medio.every(todas(/^(?:se|is|are|was|be|been|being|gets?|getting|es|esta|siendo|l[oa]|ya|no|aun|todavia|still|ever|even|actually|really|not|longer|only|solo)$/));
    }
    const sola = /^(?:[qk]u?ien(?:es)?|whos?|d?onde|dnde|dedonde|wheres?)$/.test(p);
    const lista = /^(?:every|all|tod[oa]s|cada)$/.test(p);
    if (!sola && !lista && !/^(?:que|cuales|cuant[oa]s|which|what|how)$/.test(p)) return false;
    if (p === 'que' && (ps[i - 1] === 'por' || (!/^qué$/i.test(dichas[i]) && !/^(?:y|ni|en|a|desde|dime|decime|saber|sabes|ver|[^\p{L}\p{N}]|)$/u.test(ps[i - 1] || '')))) return false; // "antes de que se llame", "¿por qué se cae?"
    const hasta = ps.slice(i + 1, i + 6).findIndex(corta);
    const cerca = ps.slice(i + 1, hasta < 0 ? i + 6 : i + 1 + hasta);
    const j = cerca.findIndex((x, k) => uso(x) && !/^(?:for|para|to)$/.test(cerca[k - 1] || '') && (sola || (lista ? /^(?:callers?|us(?:ages?|es|os)|llamadas|referenc\w+)$/.test(x) || cerca.slice(0, k).some(todas(/^(?:que|donde|that|which|where)$/)) : k > 0)));
    if (j < 0) return false;
    if (cerca.slice(0, j).some((x) => nombres.has(x))) return true;
    let k = i + 2 + j;
    if (corta(ps[k]) || (sigue(ps[k]) && !nexo(ps[k]))) return true;
    while (nexo(ps[k] || '')) k++;
    return nombres.has(ps[k]) ? corta(ps[k + 1]) || sigue(ps[k + 1]) : /^(?:it|this|that|them|each|these|those|es[ae]|es[ot]o|ello)$/.test(ps[k] || '');
  });
}
/**
 * "¿Qué función guarda el estado la primera vez que se llama a parse?" nombra a parse, pero pregunta por otra.
 * '' si pregunta por la nombrada; 'otra' si solo la nombra para describir; 'ambas' si la que busca es la que llama a la nombrada; 'dentro' si pregunta
 * qué llama ella; 'quizá' si no está claro. Con palabras corrientes (`sueltas`) basta que el mensaje describa algo para dudar: "merge" puede ser solo un verbo.
 */
function describeOtra(mensaje, ds, sueltas = false) {
  const llamadas = ds.map((d) => d.n.replace(/\$/g, '\\$&')).join('|');
  const nombre = new RegExp(`(?<!${LETRA})(?:${LETRA}+[.#])*(?:${llamadas})(?:\\(\\))?(?!${LETRA})`, 'gu');
  // "El método guardar de la clase Pedido, definido en src/pedido.js" es un nombre largo: dice cuál es, no qué hace
  const [q, grupo] = ['["\'`]?', `(?:${COSA}|clase|class|objeto|object|componente?|carpeta|folder|directorio|directory|paquete|package)`];
  const sitio = `,?\\s+(?:(?:definid|declarad)[ao]\\s+|de(?:fin|clar)ed\\s+)?(?:del?|en|of|in|from|inside)\\s+(?:(?:el|la|the)\\s+)?(?:${grupo}\\s+${q}${LETRA}+|${q}${LETRA}+${q}\\s+${grupo})${q}(?!${LETRA})`;
  const suelta = `(?<!(?:qu[eé]|cu[aá]l(?:es)?|wh?ich|what|alg[uú]na?|any|some)\\s+)${COSA}`; // en "which file contains…", "file" es de la pregunta
  const apodo = new RegExp(`(?<!${LETRA})(?:${suelta}\\s+)?${q}(${nombre.source})${q}(?:\\s+${COSA}(?!${LETRA}))?(?:${sitio})?`, 'giu');
  const texto = mensaje.replace(RUTA_DICHA, ' ').replace(apodo, '$1').replace(/(?<!\p{L})(?:go(?:es)?\s+through|rel(?:y|ies|ying)\s+on|alg[uú]n\s+lado|alguna\s+parte)(?!\p{L})/giu, 'usa');
  const es = (re) => new RegExp(re, 'iu').test(texto);
  if (es(`(?<![\\p{L}\\p{N}])(?:(?:qu[eé]|cu[aá]les|wh?ich|what)\\s+(?:[^\\s.,;:?!]+\\s+){0,3}?(?:does|do|did)|(?:qu[eé]|cu[aá]les)\\s+(?:otr[ao]s\\s+)?\\p{L}+s\\s+(?:usa|llama|invoca|utiliza|ocupa|importa|consume|necesita|ejecuta))\\s+${nombre.source}`)) return 'dentro';
  // "a class that register a validator", "whatever code serialize an object": ahí la palabra es el verbo de lo que se describe
  if (sueltas && es(`(?<![\\p{L}\\p{N}])(?:que|q|that|which|whatever|(?:whatever|that|which|the|an?|some|una?|el|la)\\s+${PIEZA})\\s+(?:${llamadas})\\s+(?:the|an?|this|these|all|each|every|some|any|its|el|una?|unos|unas|cada|tod[oa]s?|al|sus?)\\s`)) return 'otra';
  const deUso = (p) => PIDE_USOS.test(sinAcentos(p));
  const relleno = /^(?:todav[ií]a|a[uú]n|still|ahora|now|currently|actualmente|(?:intern|direct)(?:amente|a?ly))(?![\p{L}])/iu;
  const ubica = (p) => { // "el guardar de Pedido", "el de src/ventas": su clase o su carpeta, tampoco
    const x = p.replace(/\\/g, '/').replace(/^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_]+$/gu, '');
    return ds.some((d) => x === d.clase || (x.includes('/') && `/${d.f}`.includes(`/${x}/`)));
  };
  const dice = (t) => tokensCodigo(sinRodeos(t).replace(nombre, ' ').split(/\s+/).filter((p) => !deUso(p) && !relleno.test(p) && !ubica(p)).join(' ')).length;
  const frases = (re) => [...texto.matchAll(re)].map((k) => {
    const sigue = texto.slice(k.index + k[0].length);
    return [/^\s*(?:hacen?|does|do|performs?)\s+(?:todo\s+)?(?:est?o|this|that|lo\s+siguiente|the\s+following)\s*[:?]/iu.test(sigue) ? sigue : sigue.split(/[.?!;]\s|[?!;\n]/)[0], k[0]]; // "¿Qué función hace esto? Archiva la nota…"
  });
  const tras = (re) => frases(re).map(([resto, pide]) => [resto, resto.slice(0, Math.max(0, resto.search(nombre))), pide]).filter(([resto]) => resto.search(nombre) > -1);
  for (const [resto, antes, pide] of tras(DESCRIBE)) {
    if (dice(resto) < 2) continue;
    const ps = antes.trim().split(/\s+/);
    const verbo = ps.findIndex(deUso);
    // "Todos los componentes que usan cobrar", "which parts of the app use it": pide la lista
    if (verbo > -1 && verbo < (/^(?:of|in|on|from|inside|del?|en)$/i.test(ps[0]) ? 6 : 3) && /[^s]s(?:\s+(?:que|q|that|which|d?[oó]nde|where))?$/iu.test(pide)) return '';
    // "Estas tres funciones arman el pedido y cobrar es una. ¿Dónde se usa?": lo que pregunta va en otra frase
    return (verbo > -1 && verbo < 3 && ps.length - verbo < 5) || directa(texto.replace(resto, ' '), ds) ? 'ambas' : 'otra';
  }
  if (sueltas && frases(DESCRIBE).concat(frases(PRESENTA)).some(([resto]) => dice(resto) > 2)) return 'quizá';
  return tras(PRESENTA).some(([resto, antes]) => dice(resto) > 1 && dice(antes) > 0) ? 'quizá' : '';
}
/** Un mensaje corto que pregunta dónde está algo, sin las palabras con que lo pregunta. Si no queda nada, tal como vino. */
function sinRodeos(texto) {
  if (texto.length > 400 || !PREGUNTA_DONDE.test(texto)) return texto;
  const t = RODEOS.reduce((x, [re, por]) => x.replace(re, por), texto).replace(/\0/g, ' ');
  return tokensCodigo(t).length ? t : texto;
}
/**
 * Las funciones que más se parecen a la tarea, con su línea, su firma y quién las usa. Suma tres cosas: las palabras (ellas mismas, su
 * traducción o una de significado cercano), lo que el mensaje nombra con exactitud y lo bien que calza el archivo entero.
 */
function buscarCodigo(raiz, consulta, limite = 8) {
  const texto = sinRodeos(String(consulta).slice(0, 60000)).replace(/<!--[\s\S]*?-->/g, ' ').slice(0, 20000);
  const docs = [];
  const porArchivo = new Map();
  const porNombre = new Map();
  let largo = 0;
  for (const [f, [, sims]] of Object.entries(mapaCodigo(raiz))) {
    const suyos = sims.map((s) => ({ f, s, sc: 0, n: 0, extra: 0 }));
    for (const d of suyos) {
      docs.push(d);
      largo += d.s[5];
      const n = d.s[0].split('.').pop();
      if (n) (porNombre.get(n) || porNombre.set(n, []).get(n)).push(d);
    }
    porArchivo.set(f, suyos);
  }
  const N = docs.length;
  const prom = largo / N || 1;
  // La primera línea de un mensaje largo es su título: pesa más. Lo pegado en bloques de código, algo menos
  const corte = texto.indexOf('\n');
  const titulo = corte > 0 && corte < 300 ? texto.slice(0, corte) : texto.length < 300 ? texto : '';
  const pesos = new Map();
  const forma = new Map(); // de la palabra ya sin terminación a cómo se escribió
  const pesar = (t, w) => {
    for (const k of tokensCodigo(t)) pesos.set(k, (pesos.get(k) || 0) + w);
    for (const p of sinAcentos(t).split(/[^a-z0-9ñ]+/)) {
      const k = tokensCodigo(p)[0];
      if (k && !forma.has(k)) forma.set(k, p);
    }
  };
  pesar(titulo, 2.5);
  texto.slice(titulo.length).split('```').forEach((t, i) => pesar(t, i % 2 ? 0.7 : 1));
  if (!N || !pesos.size) return [];
  const post = new Map();
  docs.forEach((d, i) => {
    const t = d.s[3];
    for (let a = 1, e; (e = t.indexOf(' ', a)) > -1; a = e + 1) {
      const c = t.lastIndexOf(':', e);
      const k = t.slice(a, c);
      let l = post.get(k);
      if (!l) post.set(k, (l = []));
      l.push(i, Number(t.slice(c + 1, e)));
    }
  });
  const idf = (n) => Math.log(1 + (N - n + 0.5) / (n + 0.5));
  const rareza = (t) => idf((post.get(t) || []).length / 2);
  const orden = [...pesos].map(([t, w]) => ({ t, w, x: rareza(t) })).sort((a, b) => b.x * Math.min(b.w, 6) - a.x * Math.min(a.w, 6)).slice(0, 200);
  const breve = orden.length < 30;
  const traducir = !PARECE_INGLES.test(texto);
  const sig = significado();
  let vocab = null;
  let comunes = null;
  const trad = (t, p) => {
    const es = enIngles(p);
    const c = es.length ? '' : formaComun(p);
    if (c.length < 5) return es;
    if (!comunes) {
      comunes = new Map();
      for (const k of post.keys()) if (k.length > 5) comunes.set(formaComun(k), [...(comunes.get(formaComun(k)) || []), k]);
    }
    return comunes.get(c) || es;
  };
  orden.forEach(({ t, w }, puesto) => {
    const mejor = new Map();
    const sumar = (k, c, x) => {
      const l = post.get(k);
      for (let i = 0; i < l.length; i += 2) {
        const d = docs[l[i]];
        const v = (c * ((w * 7) / (w + 6)) * x * l[i + 1] * 2.4) / (l[i + 1] + 1.4 * (0.25 + (0.75 * d.s[5]) / prom));
        if (v > (mejor.get(d) || 0)) mejor.set(d, v);
      }
    };
    const propia = post.has(t) ? rareza(t) : Infinity;
    if (post.has(t)) sumar(t, 1, propia);
    const p = forma.get(t);
    if (traducir && p) for (const e of trad(t, p)) if (e !== t && post.has(e)) sumar(e, 0.9, rareza(e));
    const id = sig && p && puesto < 25 ? sig.id(p) : -1;
    if (id > -1) {
      if (!vocab) vocab = [...post.keys()].map((k) => [k, sig.id(k, RAIZ_CODIGO)]).filter((v) => v[1] > -1);
      const cerca = [];
      for (const [k, i] of vocab) {
        if (k === t || i === id) continue;
        const c = sig.parecido(id, i);
        if (c >= 0.46) cerca.push([k, c]);
      }
      for (const [k, c] of cerca.sort((a, b) => b[1] - a[1]).slice(0, 8)) sumar(k, (traducir ? 0.9 : 0.7) * c ** 1.5, Math.min(rareza(k), propia));
    }
    for (const [d, v] of mejor) {
      d.sc += v;
      d.n++;
    }
  });
  // Lo que el mensaje nombra con exactitud
  const { traza, rutas, modulos, nombres } = pistasDe(texto);
  const delArchivo = new Map();
  const alArchivo = (f, v) => delArchivo.set(f, Math.max(delArchivo.get(f) || 0, v));
  const archivos = [...porArchivo.keys()];
  const cuales = (r) => {
    const p = r.split('/').filter((x) => x && x !== '.' && x !== '..');
    for (let i = 0; i < p.length; i++) {
      const fin = p.slice(i).join('/');
      const h = archivos.filter((f) => f === fin || f.endsWith(`/${fin}`));
      if (h.length) return h.length <= 6 ? h : [];
    }
    return [];
  };
  for (const [r, l] of rutas) {
    const h = cuales(r);
    for (const f of h) {
      alArchivo(f, 18 / Math.sqrt(h.length));
      if (l) for (const d of porArchivo.get(f)) if (d.s[0] && d.s[1] <= l && l <= d.s[7]) d.extra += 9;
    }
  }
  traza.forEach(([r, , fn], i) => {
    const h = cuales(r);
    const w = 0.4 + (0.6 * (i + 1)) / traza.length; // lo último de una traza está más cerca del error
    for (const f of h) {
      alArchivo(f, (18 * w) / Math.sqrt(h.length));
      if (fn) for (const d of porArchivo.get(f)) if (d.s[0].split('.').pop() === fn) d.extra += 14 * w;
    }
  });
  for (const [n, w] of nombres) {
    const h = (porNombre.get(n) || []).filter((d) => !DE_PRUEBAS.test(d.f));
    if (h.length && h.length <= 40) for (const d of h) d.extra += (2 * w * Math.log(1 + N / h.length) * (titulo.includes(n) ? 1.6 : 1)) / Math.sqrt(h.length);
  }
  const sinExt = archivos.map((f) => [f, f.replace(/\.\w+$/, '').replace(/\/(__init__|index|mod)$/, '')]);
  for (const m of modulos) {
    const p = m.split('.');
    for (let i = p.length; i > 0; i--) {
      const c = p.slice(0, i).join('/');
      const h = sinExt.filter(([, x]) => x === c || (i > 1 && x.endsWith(`/${c}`)));
      if (!h.length) continue;
      if (h.length < 4) for (const [f] of h) alArchivo(f, i >= p.length - 1 ? 6 : 3.6);
      break;
    }
    const cola = p.slice(-2).join('.');
    for (const d of porNombre.get(p[p.length - 1]) || []) if (d.s[0].endsWith(cola)) d.extra += 12;
  }
  // El archivo entero también habla: su mejor función y algo de las demás
  const pidePruebas = DE_PRUEBAS.test((titulo || texto).replace(/\s+/g, '/'));
  const fuera = new Map(archivos.map((f) => [f, !pidePruebas && DE_PRUEBAS.test(f) ? 0.25 : 1]));
  for (const d of docs) d.t = (d.sc * (breve ? 1 + 0.15 * Math.max(0, d.n - 1) : 1) * (d.s[0] ? 1 : 0.6) + d.extra) * fuera.get(d.f);
  const puntaje = [];
  for (const [f, suyos] of porArchivo) {
    const x = suyos.map((d) => d.t).sort((a, b) => b - a);
    let v = x[0] || 0;
    for (let i = 1, p = 0.45; i < Math.min(x.length, 6); i++, p *= 0.6) v += p * x[i];
    v = (v + (delArchivo.get(f) || 0) * fuera.get(f)) * (/__init__\.py$/.test(f) ? 0.8 : 1);
    for (const d of suyos) if (d.t > 0 || delArchivo.has(f)) puntaje.push({ ...d, sc: d.t + (breve ? 0.3 : 0.75) * v });
  }
  puntaje.sort((a, b) => b.sc - a.sc);
  const cupo = new Map();
  const elegidos = [];
  const repetidos = [];
  for (const d of puntaje) {
    if (elegidos.length >= limite || d.sc < puntaje[0].sc * 0.3) break;
    const c = cupo.get(d.f) || 0;
    cupo.set(d.f, c + 1);
    (c < Math.max(3, limite * 0.45) ? elegidos : repetidos).push(d); // un archivo enorme no se queda con todo, salvo que sobre sitio
  }
  elegidos.push(...repetidos.slice(0, limite - elegidos.length));
  const grafo2 = relacionesGraphify(raiz);
  const leidos = grafo2 && new Set(docs.map((d) => d.f)); // ese grafo no sabe qué es privado: solo cuentan los archivos del mapa
  return elegidos.map(({ f, s, sc, n: van, extra }) => {
    const n = s[0].split('.').pop();
    let usan = grafo2 && grafo2.get(`${f}#${n}`) ? [...grafo2.get(`${f}#${n}`)].filter((x) => leidos.has(x.split('#')[0])) : [];
    // Un nombre repetido en varios archivos no dice a cuál llaman: mejor callar que inventar
    if (!usan.length && n.length > 3 && porNombre.get(n).length === 1) usan = docs.filter((d) => d.s[4].includes(` ${n} `)).map((d) => (d.s[0] ? `${d.f}#${d.s[0]}` : d.f));
    return { archivo: f, linea: s[1], nombre: s[0], firma: s[2], usan, sc, van: Math.max(van, extra > 9 ? 2 : 0) };
  });
}
// ── Partes de una app o de un tema: qué se usa mucho entre sí. Se calcula solo cuando alguien lo pregunta: nunca escribe ni va en cada sesión
const PIDE_PANORAMA = /(arquitectura|estructura|organizaci[oó]n|panorama|partes|esquema)\s+(general|tiene|(de|del)\s+((la|el|este|esta|mi|todo el|toda la)\s+)?(app|aplicaci[oó]n|proyecto|repo|repositorio|c[oó]digo|sistema|carpetas))|c[oó]mo\s+(est[aá]\s+(hech|armad|organizad|estructurad)[ao]|funciona\s+(todo|((la|el|este|esta|mi)\s+)?(app|aplicaci[oó]n|proyecto|repo|repositorio|sistema)\b))|vista general|visi[oó]n general|a grandes rasgos|por d[oó]nde (empiezo|empezar|parto)|expl[ií]ca(me)?\s+(la app|el proyecto|este (repo|proyecto)|el c[oó]digo)|(architecture|structure|overview) of (the|this) (app|project|repo|codebase|system)|how (is|does) (this|the) (project|repo|app|codebase) (work|organized|structured)/i;
/** Agrupa nodos por sus aristas (Louvain): Map nodo → Map vecino → peso. Siempre da lo mismo con los mismos datos. */
function agrupar(ady) {
  let nivel = new Map([...ady].map(([n, v]) => [n, new Map(v)]));
  let grupo = new Map([...ady.keys()].map((n) => [n, n]));
  for (let vuelta = 0; vuelta < 6; vuelta++) {
    const grado = new Map([...nivel].map(([n, v]) => [n, [...v.values()].reduce((a, b) => a + b, 0)]));
    const total = [...grado.values()].reduce((a, b) => a + b, 0);
    if (!total) break;
    const de = new Map([...nivel.keys()].map((n) => [n, n]));
    const suma = new Map(grado);
    let cambios = 1;
    let movio = false;
    for (let i = 0; cambios && i < 20; i++) {
      cambios = 0;
      for (const [n, vs] of nivel) {
        const suyo = de.get(n);
        const g = grado.get(n);
        const hacia = new Map([[suyo, 0]]);
        for (const [v, w] of vs) if (v !== n) hacia.set(de.get(v), (hacia.get(de.get(v)) || 0) + w);
        suma.set(suyo, suma.get(suyo) - g);
        let mejor = suyo;
        let max = hacia.get(suyo) - (g * suma.get(suyo)) / total;
        for (const [c, w] of hacia) if (w - (g * suma.get(c)) / total > max + 1e-9) (mejor = c), (max = w - (g * suma.get(c)) / total);
        suma.set(mejor, suma.get(mejor) + g);
        if (mejor !== suyo) de.set(n, mejor), cambios++, (movio = true);
      }
    }
    if (!movio) break;
    grupo = new Map([...grupo].map(([n, c]) => [n, de.get(c)]));
    const sig = new Map();
    for (const [n, vs] of nivel) {
      const c = de.get(n);
      if (!sig.has(c)) sig.set(c, new Map());
      const t = sig.get(c);
      for (const [v, w] of vs) t.set(de.get(v), (t.get(de.get(v)) || 0) + w);
    }
    nivel = sig;
  }
  const out = new Map();
  for (const [n, c] of grupo) out.set(c, [...(out.get(c) || []), n]);
  return [...out.values()].sort((a, b) => b.length - a.length || (a[0] < b[0] ? -1 : 1));
}
function arista(ady, a, b, w) {
  if (a === b) return;
  for (const [x, y] of [[a, b], [b, a]]) {
    if (!ady.has(x)) ady.set(x, new Map());
    ady.get(x).set(y, (ady.get(x).get(y) || 0) + w);
  }
}
/** Qué archivos de una app trabajan juntos: los que se usan entre sí y los que alguien puso en la misma carpeta. */
function gruposCodigo(raiz) {
  const deprueba = /(^|[/_.-])(tests?|specs?|pruebas?|__tests__|examples?|docs)([/_.-]|$)/i;
  const mapa = Object.entries(mapaCodigo(raiz)).filter(([f]) => !deprueba.test(f) && !/\.d\.[cm]?ts$/.test(f));
  if (mapa.length < 2) return null;
  const donde = new Map();
  for (const [f, [, sims]] of mapa) for (const s of sims) if (s[0]) {
    const n = s[0].split('.').pop();
    donde.set(n, donde.has(n) && donde.get(n)?.f !== f ? null : { f, l: s[1], nombre: s[0] });
  }
  const ady = new Map(mapa.map(([f]) => [f, new Map()]));
  const llamadas = new Map(); // función → archivos de fuera que la llaman
  for (const [f, [, sims]] of mapa) for (const s of sims) for (const n of new Set(s[4].split(' '))) {
    const d = donde.get(n);
    if (!d || d.f === f || n.length < 4 || COMUNES.has(n)) continue;
    if (!llamadas.has(n)) llamadas.set(n, new Set());
    llamadas.get(n).add(f);
  }
  // Lo que usa todo el mundo (un registro, un ayudante) no dice qué va junto: pesa menos cuanto más se use
  for (const [n, fs_] of llamadas) for (const f of fs_) arista(ady, donde.get(n).f, f, 1 / Math.sqrt(fs_.size));
  // La carpeta también cuenta: es la intención de quien lo escribió. Entra como un punto más, unido a sus archivos y, la mitad, a los de sus subcarpetas
  const todo = new Map([...ady].map(([f, v]) => [f, new Map(v)]));
  const media = [...ady.values()].reduce((a, v) => a + [...v.values()].reduce((x, y) => x + y, 0), 0) / ady.size || 1;
  for (const [f] of mapa) {
    const d = path.posix.dirname(f);
    for (const [carpeta, w] of [[d, 0.5], ...(path.posix.dirname(d) === d ? [] : [[path.posix.dirname(d), 0.25]])]) {
      if (!todo.has(`\0${carpeta}`)) todo.set(`\0${carpeta}`, new Map());
      arista(todo, `\0${carpeta}`, f, w * media);
    }
  }
  const grupos = agrupar(todo).map((g) => g.filter((f) => f[0] !== '\0')).filter((g) => g.length).sort((a, b) => b.length - a.length || (a[0] < b[0] ? -1 : 1));
  return { mapa, donde, ady, llamadas, grupos };
}
/** Las partes de una app: qué archivos trabajan juntos, por dónde se entra a cada parte y con cuáles habla. */
function partesCodigo(raiz, tope = 2400) {
  const todo = gruposCodigo(raiz);
  if (!todo) return '';
  const { mapa, donde, ady, llamadas, grupos } = todo;
  const de = new Map(grupos.flatMap((g, i) => g.map((f) => [f, i])));
  const peso = (f) => [...ady.get(f).values()].reduce((a, b) => a + b, 0);
  const datos = grupos.map((g, i) => {
    const centro = [...g].sort((a, b) => peso(b) - peso(a) || (a < b ? -1 : 1));
    const claves = [...llamadas].filter(([n]) => de.get(donde.get(n).f) === i).sort((a, b) => b[1].size - a[1].size || (a[0] < b[0] ? -1 : 1)).slice(0, 3).map(([n]) => `${donde.get(n).nombre} (${donde.get(n).f}:${donde.get(n).l})`);
    const con = new Map();
    for (const f of g) for (const [v, w] of ady.get(f)) if (de.get(v) !== i) con.set(de.get(v), (con.get(de.get(v)) || 0) + w);
    return { g, centro, claves, con: [...con].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([j]) => j) };
  });
  const nombre = (d) => d.centro[0].replace(/\.\w+$/, '');
  const sueltos = datos.filter((d) => d.g.length < 2);
  const L = [`Partes de esta app (${mapa.length} archivos en ${datos.length - sueltos.length} grupos que trabajan juntos; calculado de las llamadas y las carpetas):`];
  let usado = L[0].length;
  let quedan = 0;
  for (const d of datos.filter((x) => x.g.length > 1)) {
    const l = `- ${nombre(d)} (${d.g.length} archivos): ${d.centro.slice(1, 5).join(', ')}${d.g.length > 5 ? '…' : ''}${d.claves.length ? ` · se entra por ${d.claves.join(', ')}` : ''}${d.con.length ? ` · habla con ${d.con.map((j) => nombre(datos[j])).join(', ')}` : ''}`;
    if (usado + l.length > tope) quedan++;
    else L.push(l), (usado += l.length + 1);
  }
  if (quedan || sueltos.length) L.push(`(${[quedan && `${quedan} grupos más`, sueltos.length && `${sueltos.length} archivos sueltos`].filter(Boolean).join(' y ')})`);
  if (ojoMapa(raiz)) L.push(ojoMapa(raiz));
  return L.join('\n');
}
/** Los temas del vault según sus enlaces, y notas del mismo grupo que se parecen. No escribe ni crea enlaces. */
function partesNotas(tope = 2400) {
  const idx = cargarIndice();
  const notas = idx.notas.filter((n) => !n.privada && !n.doc && !DE_RAIZ_SUELTAS.test(n.rel));
  const vale = new Set(notas.map((n) => n.rel));
  const g = grafo(idx);
  const grado = (r) => [...(g.get(r) || [])].filter((v) => vale.has(v)).length;
  // Un índice enlaza a todo: si contara, juntaría temas sin relación
  const max = Math.max(30, notas.length * 0.1);
  const ady = new Map(notas.map((n) => [n.rel, new Map()]));
  for (const n of notas) for (const v of g.get(n.rel) || []) if (vale.has(v) && n.rel < v && grado(n.rel) <= max && grado(v) <= max) arista(ady, n.rel, v, 1 / Math.sqrt(Math.sqrt(grado(n.rel) * grado(v))));
  const grupos = agrupar(ady).filter((x) => x.length > 2);
  if (!grupos.length) return 'Todavía no hay grupos: las notas tienen pocos enlaces entre sí. Usa `buscar`.';
  const porRel = new Map(idx.notas.map((n) => [n.rel, n]));
  const L = [`Temas del vault según sus enlaces (${grupos.length}):`];
  let usado = L[0].length;
  let quedan = 0;
  for (const x of grupos) {
    const o = [...x].sort((a, b) => ady.get(b).size - ady.get(a).size || (a < b ? -1 : 1));
    const l = `- ${path.basename(o[0], '.md')} (${x.length} notas)${porRel.get(o[0]).fm.resumen ? `: ${corto(porRel.get(o[0]).fm.resumen, 90)}` : ''} · ${o.slice(1, 5).map((r) => path.basename(r, '.md')).join(', ')}${x.length > 5 ? '…' : ''}`;
    if (usado + l.length > tope) quedan++;
    else L.push(l), (usado += l.length + 1);
  }
  if (quedan) L.push(`(${quedan} temas más)`);
  return L.join('\n');
}
const DE_RAIZ_SUELTAS = /^(00 Dashboard|06 Plantillas|15 Agentes)\//;
function partes({ repo } = {}) {
  const r = repo || proyectoConectado() ? repoActual({ repo }) : null;
  const t = r ? partesCodigo(r.raiz) || 'No hay suficiente código para agrupar.' : partesNotas();
  medir('partes', r ? 'código' : 'notas', t.length);
  return t;
}
// ── Quién usa una función o clase, con la línea exacta
const SOBRECARGA = /^(?:java|kts?|scala|sc|groovy|cs|swift|cc|cpp|cxx|h|hh|hpp|hxx|ino|sol|[cm]?tsx?)$/; // donde dos funciones de una clase se pueden llamar igual
const DE_ACCION = new Set('run open close read write start stop send exec print log error info debug warn init main'.split(' ')); // comunes, pero que no tiene una lista, un texto ni un diccionario
const COMUNES = new Set('get set add pop put run open close read write join split update keys values items append extend insert remove delete copy clear index count find sort push map filter reduce format replace strip start stop send next call apply bind then test match search exec print log error info debug warn init main name size length has is equals tostring hashcode string'.split(' '));
const SIN_PARENTESIS = (t) => t.replace(/\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, ' ').replace(GENERICOS, ' ');
// Lo que contiene funciones sin ser una clase: se llama con su nombre delante, no con un objeto
const MODULO = /^\s*(?:(?:pub(?:\([^)]*\))?|export|declare|inline|sub|bare)\s*)*(?:module|namespace|mod|def(?:module|impl|protocol))\s/i;
const DE_SQL = /^(sql|pgsql|plsql|ddl)$/;
/** En una base de datos cada nombre es uno: una función o una tabla que varias migraciones vuelven a crear cuenta una vez, por la última, y las demás quedan en `antes`. */
function juntarSql(xs) {
  const por = new Map();
  for (const d of xs) {
    const k = DE_SQL.test(extDe(d.f)) ? d.completo.toLowerCase().replace(/^(?:public|dbo)\./, '') : d;
    por.set(k, [...(por.get(k) || []), d]);
  }
  return [...por.values()].map((ds) => {
    const d = ds.reduce((a, b) => (b.f.localeCompare(a.f, 'en', { numeric: true }) >= 0 ? b : a));
    return ds.length > 1 ? { ...d, antes: ds.filter((x) => x !== d) } : d;
  });
}
/** "login", "Sesion.login" o "src/auth.js#Sesion.login" → sus definiciones. Las sobrecargas (el mismo nombre en el mismo lugar) son una sola, con sus otras líneas en `tambien`. */
const RECEPTOR_GO = /^func\s*\(\s*(?:\w+\s+)?\*?(\w+)/;
const RECEPTOR_KT = /\bfun\s+(?:<[^>]*>\s*)?((?:\w+\.)*?\w+)(?:<[^(]*>)?\??\.[\w`]+\s*\(/; // fun Tipo.Armador.registro()
const ASIGNADA = /^(?:[cm]?[jt]sx?|vue|svelte|astro)$/;
const PUESTA_EN = /^((?:[\w$]+\.)*[\w$]+)\.[\w$]+\s*=/;
const DEFINE_ALGO = /^(?:(?:export|default|public|private|protected|static|async|pub|final|abstract|override|open|inline|local)\s+)*(?:def|function|func|fn|fun|sub|class|struct|interface|enum|trait|type|module|object|record|protocol|contract|const|let|var|val)\s+(?=[\w$`])/;
function definiciones(mapa, ref, { heredar = true } = {}) {
  let escrita = String(ref).trim().slice(0, 500).replace(DEFINE_ALGO, '').replace(/\\/g, '/').replace(/\.prototype(?=\.[\w$])/g, '');
  const enLinea = escrita.match(/^(.+?\.\w{1,8}):(\d+)(?:[-:]\d+)*$/); // cobros.py:12, como lo da una búsqueda: la función que está ahí
  if (enLinea) {
    const l = Number(enLinea[2]);
    const fs1 = mapa[enLinea[1]] ? [enLinea[1]] : Object.keys(mapa).filter((f) => f.endsWith(`/${enLinea[1]}`));
    return fs1.flatMap((f) => {
      const s = mapa[f][1].filter((y) => y[0] && y[1] <= l && y[7] >= l).pop();
      return s ? definiciones(mapa, `${f}#${s[0]}`).filter((d) => d.l === s[1] || d.tambien.includes(s[1])) : [];
    });
  }
  const separada = escrita.match(/^([^#]+?\.\w{1,8})::?(?=[^:\s])([^#]+)$/); // cobros.py::calcular, cobros.py:calcular
  if (separada && (mapa[separada[1]] || Object.keys(mapa).some((f) => f.endsWith(`/${separada[1]}`)))) escrita = `${separada[1]}#${separada[2]}`;
  const [a, b] = escrita.replace(/\(.*$/, '').split('#');
  const donde = b ? a : '';
  let espacios = null; // en C++, tienda::cobrar puede ser de una clase o de un namespace
  const esEspacio = (x) => (espacios || (espacios = new Set(Object.values(mapa).flatMap(([, sims]) => sims.filter((s) => /^(?:inline\s+)?namespace\s/.test(s[2])).flatMap((s) => s[0].split('.')))))).has(x);
  const buscar = (x, que = b || a, archivo = donde) => {
    const partes = x(que).split(/\.|::/).filter(Boolean);
    const n = partes[partes.length - 1];
    const out = new Map();
    for (const [f, [, sims]] of Object.entries(mapa)) {
      if (archivo && (mapa[archivo] ? f !== archivo : !f.endsWith(`/${archivo}`))) continue;
      for (const s of sims) {
        const ext = extDe(f);
        const p = ext === 'r' ? [s[0]] : s[0].split('.'); // en R el punto es parte del nombre: es.valido
        const suyo = p[p.length - 1];
        if (ext === 'r' ? x(suyo) !== x(que) : x(suyo) !== n) continue;
        // La clase va en la firma: el receptor de Go y las funciones que Kotlin, C# o Dart le agregan a una clase ajena
        const receptor = ext === 'go' ? s[2].match(RECEPTOR_GO) : /^kts?$/.test(ext) ? s[2].match(RECEPTOR_KT) : null;
        const recibe = receptor && receptor[1].split('.').reverse(); // Tipo.Armador.registro no es Otro.Armador.registro
        const puesta = partes.length > 1 && ASIGNADA.test(ext) && s[2].match(PUESTA_EN); // res.send = function send(…), exports.pagar = …
        if (ext !== 'r' && partes.length > 1 && x(p[p.length - 2] || '') !== partes[partes.length - 2] && !(recibe && partes.slice(0, -1).reverse().every((y, k) => !recibe[k] || x(recibe[k]) === y)) && !(puesta && x(puesta[1].split('.').pop()) === partes[partes.length - 2])) continue;
        const arriba = p.length > 1 ? p[p.length - 2] : '';
        const padre = arriba && sims.filter((c) => c[1] < s[1] && c[0] === p.slice(0, -1).join('.')).pop();
        const modulo = arriba && ((padre && MODULO.test(padre[2]) && !/^(?:rb|rake|cr)$/.test(ext)) || ext === 'jl' || (/^luau?$/.test(ext) && !s[2].includes(`:${suyo}`)) || (!padre && s[2].includes('::') && DE_LLAVES.test(ext) && esEspacio(arriba))) ? arriba : '';
        const agrega = receptor && ext !== 'go' ? true : Boolean((ext === 'sol' && padre && /\blibrary\b/.test(padre[2])) || (ext === 'cs' && arriba && /\bstatic\b/.test(s[2])) || (padre && /\bextension\b|\bimplicit\s+class\b/.test(padre[2]) && ext !== 'swift'));
        const [previo, conParentesis] = [s[2].split(suyo)[0], /^\s*(?:<[^>]*>)?\s*\(/.test(s[2].slice(s[2].indexOf(suyo) + suyo.length))];
        // `struct caja *crear(…)` es una función que devuelve un struct
        const esClase = /\b(?:class|record)\s/.test(previo) || (/^[cm]?[jt]sx?$/.test(ext) && /=\s*class\b/.test(s[2])) || (!conParentesis && /\b(?:struct|interface|enum|trait|protocol|contract|library|actor|mixin|union|object)\s/.test(previo)) || /^(?:export\s+)?(?:declare\s+)?type\s|^(?:data|newtype)\s/.test(previo);
        const d = { f, n: suyo, l: s[1], fin: s[7], completo: s[0], firma: s[2], modulo, clase: receptor ? receptor[1].split('.').pop() : modulo || ext === 'go' ? '' : arriba, agrega, esClase, tambien: [], ...(receptor && receptor[1].includes('.') ? { de: receptor[1] } : {}) };
        const k = `${f}#${d.clase}#${s[0]}`;
        const otra = out.get(k);
        if (otra) otra.tambien.push(s[1]);
        else out.set(k, d);
        if (puesta && !d.clase) d.puesta = true;
      }
    }
    // Lo que un .h declara y otro archivo define es lo mismo: cuenta la definición
    const xs = [...out.values()];
    const suyas = xs.filter((d) => !(d.firma.endsWith(';') && DE_LLAVES.test(extDe(d.f)) && xs.some((o) => o !== d && o.completo === d.completo && !o.firma.endsWith(';'))));
    return archivo ? suyas : juntarSql(suyas);
  };
  // sort.Slice, app.servicios.cobros.calcular, App\Servicios\Caja::cobrar: lo de adelante es el módulo, la carpeta o el paquete. Gana el que más calza
  const deCola = (segs, modulo) => {
    let k = 0;
    while (k < modulo.length && k < segs.length && segs[segs.length - 1 - k].replace(/-/g, '_') === modulo[modulo.length - 1 - k].replace(/-/g, '_')) k++;
    return k;
  };
  const porModulo = (x) => {
    const ps = x(a).split(/::|[./]/).filter(Boolean);
    for (const corte of [ps.length - 2, ps.length - 1]) {
      if (corte < 1) continue;
      let [mejor, suyas] = [0, []];
      for (const d of buscar(x, ps.slice(corte).join('.'))) {
        const rutas = [d.f.replace(/\.[^./]+$/, '').replace(/\/(?:index|__init__|mod)$/, ''), path.posix.dirname(d.f)];
        for (const s of mapa[d.f][1]) if (s[1] <= d.l && /^(?:inline\s+)?namespace\s/.test(s[2])) rutas.push(s[0].replace(/\./g, '/'));
        const k = Math.max(...rutas.map((r) => deCola(x(r).split('/'), ps.slice(0, corte))));
        if (k > mejor) [mejor, suyas] = [k, []];
        if (k && k === mejor) suyas.push(d);
      }
      if (suyas.length) return suyas;
    }
    return [];
  };
  // ModelAdmin.get_queryset, si ModelAdmin no lo define: el de la clase de la que hereda
  const heredados = (x, partes) => {
    if (!heredar) return []; // la clase se busca sin heredar: si no, cada punto del nombre duplicaría el trabajo
    const n = partes[partes.length - 1];
    const vistas = new Set();
    let hay = null;
    const sube = (c) => {
      const k = `${c.f}#${c.completo}`;
      if (vistas.has(k) || vistas.size > 20) return [];
      vistas.add(k);
      hay = hay || new Set(Object.values(mapa).flatMap(([, sims]) => sims.map((s) => x(s[0].split('.').pop()))));
      const suya = mapa[c.f][1].find((s) => s[1] === c.l && s[0] === c.completo);
      const bases = [...new Set((`${suya[6]} ${suya[2].slice(suya[2].indexOf(c.n) + c.n.length)}`.match(/[\p{L}_$][\p{L}\p{N}_$]*/gu) || []).filter((y) => x(y) !== x(c.n) && hay.has(x(y))))].slice(0, 12);
      for (const b of bases) {
        const todas = buscar(x, x(b), '').filter((d) => d.esClase || /^module\s/.test(d.firma)); // en Ruby también se mezclan módulos
        const cerca = todas.filter((d) => d.f === c.f);
        for (const m of cerca.length ? cerca : todas) {
          const suyos = buscar(x, `${m.n}.${n}`, m.f).filter((d) => !d.esClase);
          const y = suyos.length ? suyos : sube(m);
          if (y.length) return y;
        }
      }
      return [];
    };
    const clases = definiciones(mapa, `${donde ? `${donde}#` : ''}${partes.slice(0, -1).join('.')}`, { heredar: false }).filter((d) => d.esClase);
    const out = new Map(clases.flatMap((c) => (buscar(x, `${c.n}.${n}`, c.f).length ? [] : sube(c))).map((d) => [`${d.f}#${d.completo}`, d]));
    return [...out.values()];
  };
  let out = [];
  let puestas = []; // reply.send = … en una prueba: antes va el método de la clase Reply
  for (const x of [(y) => y, (y) => y.toLowerCase()]) { // getuser también encuentra getUser
    out = buscar(x);
    const firmes = out.filter((d) => !d.puesta);
    if (!firmes.length && !puestas.length) puestas = out;
    out = firmes;
    const partes = x(b || a).split(donde ? /::|\./ : /::|[./]/).filter(Boolean);
    if (!donde && partes.length > 2 && out.length > 1) { // bytes.Buffer.Write, Fuera.Dentro.cobrar
      const enteras = out.filter((d) => `.${x(d.completo)}`.endsWith(`.${partes.join('.')}`));
      out = enteras.length ? enteras : [porModulo(x), heredados(x, partes), out].find((y) => y.length);
    } else if (partes.length > 1 && !out.length) out = [donde ? [] : porModulo(x), heredados(x, partes)].find((y) => y.length) || [];
    else if (!donde && partes.length === 2 && out.length > 1) out = out.concat(heredados(x, partes));
    if (out.length) break;
  }
  if (!out.length) out = puestas;
  // Con el archivo delante, el nombre completo manda: envolver no es Progreso.envolver
  const exactas = donde ? out.filter((d) => nombreDe(d) === (b || a)) : [];
  return exactas.length === 1 ? exactas : out;
}
/** La función que está dentro de otra: no va en el mapa porque fuera de ahí no se ve, pero se puede preguntar por ella. Solo se busca entre las líneas de `local`. */
const ABRE_BLOQUE = /(?:\{|=>|->|\b(?:in|do|is|then))\s*$/;
const CIERRA_FIRMA = /^\s*[)\]][^;]*(?:[{:]|=>)\s*(?:(?:\/\/|#).*)?$/; // ) -> int:   ): Promise<void> {
const CLASE_METIDA = /^[ \t]+(?:\w+[ \t]+){0,4}(?:class|interface|struct|object|enum|record)[ \t]+\w/m;
/** Las clases escritas dentro de una función, con sus métodos: el mapa no las lleva y se buscan cuando hacen falta. */
function clasesMetidas({ L, ext, lineas, codigo, tipo }, sims) {
  const out = [];
  if (L.plano || L.terraform || L.sueltas) return out;
  const busca = (i, clase) => (L.busca ? L.busca(codigo[i], i, lineas, clase, ext) : porFormas(L, codigo[i], i, lineas, clase));
  const nada = (j) => !lineas[j].trim() || Boolean(tipo[j] & TEXTO);
  const bloque = (i, sang) => {
    let fin = i + 1;
    if (/^\s*\{\s*$/.test(lineas[fin] || '')) fin++;
    while (fin < lineas.length && fin - i < 2000 && (nada(fin) || sangriaDe(lineas[fin]) > sang || (sangriaDe(lineas[fin]) === sang && CIERRA_FIRMA.test(lineas[fin])))) fin++;
    return /^\s*[})\]]/.test(lineas[fin] || '') ? fin + 1 : fin;
  };
  for (let i = 0; i < codigo.length && out.length < 200; i++) {
    if (codigo[i].length > 1000 || tipo[i] & (COMENTA | TEXTO | DIRECTIVA) || !CLASE_METIDA.test(codigo[i])) continue;
    const en = sims.filter((s) => s[0] && s[1] <= i + 1 && s[7] >= i + 1).pop();
    const d = en && en[1] !== i + 1 && busca(i, false);
    if (!d || !d[1]) continue;
    const sang = sangriaDe(lineas[i]);
    const fin = bloque(i, sang);
    const metodos = [];
    for (let j = i + 1, primera = 0; j < fin; j++) {
      const s = nada(j) || lineas[j].length > 1000 ? 0 : sangriaDe(lineas[j]);
      if (s <= sang || (primera && s !== primera)) continue;
      primera = s;
      const m = busca(j, true);
      if (m && !m[1]) metodos.push({ n: m[0], l: j + 1, fin: bloque(j, s), firma: codigo[j].trim().slice(0, 110) });
    }
    // La ve lo que esté en su mismo bloque o más adentro
    let [desde, hasta] = [i, i];
    while (desde > en[1] && (nada(desde - 1) || sangriaDe(lineas[desde - 1]) >= sang)) desde--;
    while (hasta < en[7] - 1 && (nada(hasta + 1) || sangriaDe(lineas[hasta + 1]) >= sang)) hasta++;
    const madre = out.filter((c) => c.l <= i && c.fin > i).pop();
    out.push({ n: d[0], completo: `${madre ? madre.completo : en[0]}.${d[0]}`, l: i + 1, fin, firma: codigo[i].trim().slice(0, 110), bases: basesDe(lineas, i, d[0], ext), metodos, ve: [desde + 1, hasta + 1] });
  }
  return out;
}
function definicionesLocales(mapa, ref, leer) {
  const [a, b] = String(ref).trim().replace(/\\/g, '/').replace(/\(.*$/, '').split('#');
  const partes = (b || a).split(/\.|::/).filter(Boolean);
  const n = partes[partes.length - 1];
  const out = [];
  if (n) for (const [f, [, sims]] of Object.entries(mapa)) {
    if (b && (mapa[a] ? f !== a : !f.endsWith(`/${a}`))) continue;
    const txt = leer(f);
    if (!txt.includes(n)) continue;
    const x = leerLineas(txt, f);
    const { L, ext, lineas, codigo, tipo } = x;
    if (L.plano || L.terraform || L.sueltas) continue;
    const vistas = new Set();
    if (CLASE_METIDA.test(txt)) for (const c of clasesMetidas(x, sims)) {
      const una = (d) => ({ f, n, modulo: '', agrega: false, tambien: [], local: c.ve, ...d });
      const arriba = partes[partes.length - 2];
      if (c.n === n && (!arriba || c.completo.split('.').slice(-2)[0] === arriba)) out.push(una({ l: c.l, fin: c.fin, completo: c.completo, firma: c.firma, clase: '', esClase: true }));
      for (const m of c.metodos) {
        vistas.add(m.l - 1);
        if (m.n === n && (!arriba || c.n === arriba)) out.push(una({ l: m.l, fin: m.fin, completo: `${c.completo}.${n}`, firma: m.firma, clase: c.n, esClase: false }));
      }
    }
    lineas.forEach((l, i) => {
      if (!l.includes(n) || vistas.has(i) || l.length > 2000 || tipo[i] & (COMENTA | TEXTO | DIRECTIVA)) return;
      const en = sims.filter((s) => s[0] && s[1] <= i + 1 && s[7] >= i + 1).pop();
      if (!en || en[1] === i + 1) return;
      const d = L.busca ? L.busca(codigo[i], i, lineas, false, ext) : porFormas(L, codigo[i], i, lineas, false);
      if (!d || d[0] !== n || d[1] || (partes.length > 1 && en[0].split('.').pop() !== partes[partes.length - 2])) return;
      const sang = sangriaDe(l);
      let fin = i + 1;
      while (fin < lineas.length && (!lineas[fin].trim() || tipo[fin] & TEXTO || sangriaDe(lineas[fin]) > sang || (sangriaDe(lineas[fin]) === sang && CIERRA_FIRMA.test(lineas[fin])))) fin++;
      // La ve lo que esté en su mismo bloque o más adentro
      const cabe = (j) => !lineas[j].trim() || tipo[j] & TEXTO || sangriaDe(lineas[j]) >= sang;
      let [desde, hasta] = [i, i];
      while (desde > en[1] && cabe(desde - 1)) desde--;
      while (hasta < en[7] - 1 && cabe(hasta + 1)) hasta++;
      out.push({ f, n, l: i + 1, fin: /^\s*[})\]]/.test(lineas[fin] || '') ? fin + 1 : fin, completo: `${en[0]}.${n}`, firma: codigo[i].trim().slice(0, 110), modulo: '', clase: '', agrega: false, esClase: false, tambien: [], local: [desde + 1, hasta + 1] });
    });
  }
  return out;
}
const FAMILIAS = ['js jsx ts tsx mjs cjs mts cts vue svelte astro', 'java kt kts groovy gradle scala', 'c h cc cpp cxx hpp hh hxx ino cu cuh metal m mm', 'swift m mm h', 'py pyx ipynb'].map((x) => x.split(' '));
/** Una página cuenta como JavaScript: de ella solo se lee su código (soloGuiones). */
const extDe = (f) => {
  const e = path.posix.extname(f).slice(1).toLowerCase();
  return DE_PAGINA.has(e) ? 'js' : e;
};
const DE_PAGINA = new Set(CON_HTML.split('|'));
/** Las extensiones desde las que se puede llamar a algo de este archivo. */
function parientesDe(f) {
  const e = extDe(f);
  const L = POR_EXTENSION.get(e);
  return new Set([e, ...FAMILIAS.filter((x) => x.includes(e)).flat(), ...(L && L !== FAMILIA_C && L !== OBJC ? L.ext.split(' ') : [])]);
}
/** Letras, números y guion bajo de cualquier idioma, para expresiones que se arman con cada nombre: con \p{L} cuesta seis veces más armarlas. */
const LETRAS = '\\w\\u00aa\\u00b5\\u00ba\\u00c0-\\u1fff\\u2c00-\\ud7ff\\uf900-\\uffef';
const literal = (n) => n.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
const PAR = '(?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*';
const LLAVES = '(?:[^{}]|\\{[^{}]*\\})*';
/** Lo de dentro o una letra suelta, nunca las dos: si se pudiera leer de dos maneras, un texto sin cerrar con treinta ${a} no terminaría nunca. */
const deUna = (x) => `(?:${x})|(?!${x})`;
/** El código que un texto puede llevar dentro: "${total()}", "#{total}", f"{total()}", "\(total())", "$(total)". */
const INTERPOLA = porExt(
  [
    ['js mjs cjs jsx ts mts cts tsx vue svelte astro kt kts dart groovy gradle scala sc tf hcl tfvars', '\\$\\{', LLAVES, '\\}'],
    ['rb rake cr gemspec ex exs', '#\\{', LLAVES, '\\}'],
    ['php phtml', '\\{(?=\\$)', LLAVES, '\\}'],
    ['pl pm t', '@\\{\\[', '[^\\]]*(?:\\](?!\\})[^\\]]*)*', '\\]\\}'],
    ['swift', '\\\\\\(', PAR, '\\)'],
    ['ps1 psm1 jl', '\\$\\(', PAR, '\\)'],
    ['tcl', '\\[', '[^\\[\\]]*(?:\\[[^\\[\\]]*\\][^\\[\\]]*)*', '\\]'],
    ['sh bash zsh ksh bats', '(?:\\$\\(|`)', PAR, '(?:\\)|`)'],
  ],
  (a, b, c) => ({ re: new RegExp(`(?<!\\\\)${a}(${b})${c}`, 'g'), entera: deUna(`${a}${b}${c}`) }), // "\${total()}" es texto
);
/** En estos una llave mete código solo si el texto lleva su letra delante, f"{total()}", y {{ es una llave escrita. */
const PLANTILLA = porExt(
  [
    ['py pyx ipynb', '\\b(?:[rR]?[fFtT]|[fFtT][rR])'],
    ['cs', '\\$+@?|@\\$'],
    ['fs fsx fsi', '\\$+@?|@\\$'],
    ['vb', '\\$'],
    ['nim', '\\bfmt|(?<![\\w)\\]"])&'],
  ],
  (x) => ({ prefijo: x, al: new RegExp(`(?:${x})$`) }),
);
for (const e of ['py', 'pyx', 'ipynb', 'cs', 'fs', 'fsx', 'fsi', 'vb', 'nim']) INTERPOLA.set(e, { re: new RegExp(`\\{\\{|\\}\\}|\\{(?!\\{)(${LLAVES})\\}`, 'g'), entera: deUna(`\\{\\{|\\}\\}|\\{(?!\\{)${LLAVES}\\}`) });
/** Los textos de una línea. En C, Java o Rust las comillas simples son una letra; en MATLAB también trasponen. */
const comillasDe = (() => {
  const hechas = new Map();
  const de = (c, dentro, cierre = c) => `${c}(?:${dentro}(?:[^${c}\\\\]|\\\\.))*${cierre}`;
  const doblada = (c, dentro = '') => `${c}(?:${dentro}[^${c}]|${c}${c})*${c}`; // la comilla se escapa doblándola, y la barra es una letra más: "C:\\"
  return (ext) => {
    if (hechas.has(ext)) return hechas.get(ext);
    const es = (x) => x.split(' ').includes(ext);
    const dentro = INTERPOLA.has(ext) ? INTERPOLA.get(ext).entera : '';
    const letra = PLANTILLA.has(ext) ? PLANTILLA.get(ext).prefijo : '';
    const conLetra = (hacer) => (letra ? [`(?<=${letra})${hacer(dentro)}`, hacer('')] : [hacer(dentro)]);
    const xs = [];
    // Una expresión regular puede llevar comillas sueltas: x.replace(/"/g, '')
    if (es('js mjs cjs jsx ts mts cts tsx vue svelte astro rb rake cr pl pm t groovy gradle')) xs.push("(?<=(?:=~|!~|[(,=:[!&|?{;]|\\b(?:return|split|if|unless|and|or|when|grep|map))\\s*)(?:m|qr)?\\/(?![/*])(?:[^/\\\\\\n[]|\\\\.|\\[(?:[^\\]\\\\]|\\\\.)*\\])+\\/[a-z]*");
    if (es('rb rake cr gemspec')) { // %w[a b], %r{…}, %r!…!, %q(…), y = %(…)
      const pares = ['()', '[]', '{}', '<>'].map(([a, b]) => `\\${a}(?:\\\\.|[^\\\\\\${a}\\${b}]|\\${a}(?:\\\\.|[^\\\\\\${a}\\${b}])*\\${b})*\\${b}`).join('|');
      xs.push(`%[wWiIqQrsx](?:${pares}|${[...'!|/^,@~'].map((x) => `\\${x}(?:\\\\.|[^\\\\\\${x}])*\\${x}`).join('|')})`, `(?<=(?:^|[=(,[{:|&?;!]|\\b(?:puts|print|p|return|raise|and|or|not|if|unless|when)\\s)\\s*)%(?:${pares}|\\|[^|]*\\|)`);
    }
    // En una sola línea: """dice "hola""""
    if (es('py pyx ipynb ex exs gd dart groovy gradle kt kts scala sc swift java cs jl fs fsx fsi nim')) xs.push(...conLetra((d) => `"""(?:${d}(?:[^\\\\]|\\\\.))*?"""(?!")`));
    if (es('py pyx ipynb ex exs gd dart groovy gradle')) xs.push(...conLetra((d) => `'''(?:${d}(?:[^\\\\]|\\\\.))*?'''(?!')`));
    // Los textos crudos llevan comillas y barras sueltas: r#"…"#, R"(…)", @"…", ~s(…)
    if (es('rs')) xs.push('\\bb?r"[^"]*"', '\\bb?r#".*?"#', '\\bb?r##".*?"##');
    if (es('swift')) xs.push('#"(?!"").*?"#');
    // Una letra puede ser una comilla: $" en Erlang, \" en Clojure, #\" en Lisp
    if (es('erl hrl')) xs.push('\\$(?:\\\\.|\\S)');
    if (es('clj cljs cljc edn')) xs.push('\\\\["\\\\;]');
    if (es('lisp cl lsp scm ss rkt')) xs.push('#\\\\["\\\\;]');
    if (es('cs fs fsx fsi')) xs.push(`(?<=\\$@|@\\$)${doblada('"', dentro)}`, `(?<=@)${doblada('"')}`);
    if (es('nim')) xs.push(`(?<=\\bfmt)${doblada('"', dentro)}`, `(?<=\\w)${doblada('"')}`);
    if (es('dart')) xs.push('(?<=\\br)(?:"[^"]*"|\'[^\']*\')');
    if (es('r')) xs.push('(?<=\\b[rR])"-*\\(.*?\\)-*"');
    if (es('ml mli')) xs.push('\\{[a-z_]*\\|.*?\\|[a-z_]*\\}');
    if (es('ex exs')) xs.push(`~(?:[a-z](?:\\((?:${dentro}[^)\\\\]|\\\\.)*\\)|\\[(?:${dentro}[^\\]\\\\]|\\\\.)*\\]|\\{(?:${dentro}[^}\\\\]|\\\\.)*\\}|<(?:${dentro}[^>\\\\]|\\\\.)*>|${['\\/', '\\|', '"', "'"].map((c) => `${c}(?:${dentro}[^${c}\\\\]|\\\\.)*${c}`).join('|')})|[A-Z]+(?:\\([^)]*\\)|\\[[^\\]]*\\]|\\{[^}]*\\}|<[^>]*>|\\/[^/]*\\/|\\|[^|]*\\||"[^"]*"|'[^']*'))`, '(?<![\\w)\\]])\\?(?:\\\\.|["\'])');
    if (es('hs lhs')) xs.push("(?<![\\w'])'(?:\\\\.[^']*|[^'\\\\])'");
    if (es('lua luau')) xs.push('(?<!--)\\[(?:\\[.*?\\]\\]|=\\[.*?\\]=\\]|==\\[.*?\\]==\\])');
    if (es('pl pm t')) xs.push('(?<![\\w$@%&>{-])qq?\\s*(?:\\{(?:[^{}]|\\{[^{}]*\\})*\\}|\\((?:[^()]|\\([^()]*\\))*\\)|\\[[^\\[\\]]*\\])(?!\\s*=>)');
    if (es('c cc cpp cxx h hpp hh hxx ino cu metal mm')) xs.push('\\bR"\\w*\\(.*?\\)\\w*"');
    if (es('sql pgsql plsql ddl pas pp dpr lpr inc')) xs.push(doblada("'"));
    else if (es('vb bas frm vbs')) xs.push(...conLetra((d) => doblada('"', d)));
    else if (es('ps1 psm1')) xs.push(`"(?:${dentro}[^"\`]|\`.|"")*(?:"|$)`, doblada("'"));
    else if (es('f90 f95 f03 f08 f for f77 cob cbl cobol cpy')) xs.push(doblada('"'), doblada("'"));
    else if (es('vhd vhdl adb ads')) xs.push(doblada('"'), "'(?:'|[^'])'");
    else {
      // En estos un texto sigue en las líneas de abajo sin ninguna marca
      const cierre = es('rb rake cr pl pm t sh bash zsh ksh bats php phtml r jl ex exs rs ml mli erl clj cljs cljc edn lisp cl lsp el scm ss rkt') ? '(?:"|$)' : '"';
      xs.push(...(es('m matlab') ? [doblada('"')] : conLetra((d) => de('"', d, cierre))));
      if (es('js mjs cjs jsx ts mts cts tsx vue svelte astro')) xs.push(de('`', dentro));
      if (es('go d')) xs.push('`[^`]*`');
      if (es('m matlab')) xs.push("(?<![\\w)\\]}.'])'(?:[^'\\n]|'')*'");
      else if (es('sh bash zsh ksh bats')) xs.push("'[^']*'");
      else if (es('js mjs cjs jsx ts mts cts tsx vue svelte astro py pyx ipynb gd php phtml rb rake cr gemspec pl pm t lua luau r dart groovy gradle ex exs')) xs.push(...(letra ? conLetra((d) => de("'", d)) : [de("'", ext === 'dart' ? dentro : '')]));
      else if (!es('hs lhs tcl clj cljs cljc edn lisp cl lsp el scm ss rkt')) xs.push("'(?:\\\\.[^']*|[^'\\\\])'");
    }
    return hechas.set(ext, new RegExp(xs.join('|'), 'g')).get(ext);
  };
})();
/** En Go, ¿lo que empieza ahí es un método que pide una interfaz, y no una llamada? */
function enInterfaz(lineas, i, antes) {
  if (antes.trim()) return /\binterface\s*\{[^}]*$/.test(antes);
  const s = sangriaDe(lineas[i]);
  let j = i - 1;
  while (j >= 0 && i - j < 400 && (!lineas[j].trim() || sangriaDe(lineas[j]) >= s)) j--;
  return j >= 0 && /\binterface\s*\{\s*(?:\/\/.*)?$/.test(lineas[j]);
}
/** ¿Ese texto lleva código dentro? Depende de su comilla y de la letra de delante: f"…" en Python, $"…" en C#. */
function conCodigo(ext, x, antes) {
  if (x[0] === '#') return false; // #"…"# de Swift
  if (PLANTILLA.has(ext)) return PLANTILLA.get(ext).al.test(antes);
  if (/^([cm]?[jt]sx?|vue|svelte|astro)$/.test(ext)) return x[0] === '`';
  if (/^(?:scala|sc)$/.test(ext)) return /\w$/.test(antes);
  if (/^(?:%q|q\s*[^q\w]|~[A-Z]|\?)/.test(x) || (ext === 'dart' && /(?:^|\W)r$/.test(antes))) return false;
  return x[0] !== "'" || ext === 'dart';
}
/** Donde empieza el comentario del final, ya sin textos, y los que se abren y cierran en la misma línea. */
function comentariosDe(L, ext) {
  const es = (x) => (L.c || GENERAL.c).test(`${x} a`);
  const xs = [];
  if (es('/*') || /^(?:sql|pgsql|plsql|ddl)$/.test(ext)) xs.push('\\/\\*.*?\\*\\/');
  if (L.bloque && L.bloque[2]) xs.push('\\{.*?\\}|\\(\\*.*?\\*\\)'); // en Pascal, cada uno con el suyo
  else if (L.bloque && !/^\/\^=/.test(String(L.bloque[0]))) xs.push(`(?:${L.bloque[0].source.replace(/^\^/, '')}).*?(?:${L.bloque[1].source.replace(/\^/g, '')})`);
  if (es('//')) xs.push('(?:^|[\\s;{}),])\\/\\/.*$');
  if (es('#') && !L.directivas && ext !== 'go') xs.push(/^(pyx?|ipynb|r|jl|gd|nim)$/.test(ext) ? '#.*$' : '(?:^|\\s)#.*$');
  if (es('--') && ext !== 'go') xs.push('(?:^|\\s)--(?![!#$%&*+./<=>?@\\\\^|~:]).*$');
  if (es('%')) xs.push('(?<!\\$)%.*$');
  if (es('!')) xs.push('!.*$');
  if (es(';')) xs.push('(?<!\\\\);.*$');
  if (es("'")) xs.push("(?:^|\\s)'.*$");
  return xs.length ? new RegExp(xs.join('|'), 'g') : /(?!)/g;
}
/** La línea sin el comentario de su final y con sus textos tal cual: const caja = new Caja(); // la del local */
function sinNota(l, L, ext) {
  if (!L.senales) L.senales = new Map();
  let senales = L.senales.get(ext);
  if (!senales) L.senales.set(ext, (senales = ['//', '/*', '#', '--', '%', '!', ';', "'"].filter((x) => (L.c || GENERAL.c).test(`${x} a`)).concat(L.bloque || /^(?:sql|pgsql|plsql|ddl)$/.test(ext) ? [''] : [])));
  if (l.length > 2000 || !senales.some((x) => l.includes(x))) return l;
  if (!L.coment) L.coment = new Map();
  const coment = L.coment.get(ext) || L.coment.set(ext, comentariosDe(L, ext)).get(ext);
  const tapada = l.replace(comillasDe(ext), (x) => '_'.repeat(x.length));
  for (const m of tapada.matchAll(coment)) {
    const antes = m.index + (/^[;{}),]\/\//.test(m[0]) ? 1 : 0); // cobrar(x);// nota
    if (tapada.slice(0, antes).trim() && !tapada.slice(m.index + m[0].length).trim()) return l.slice(0, antes).trimEnd();
  }
  return l;
}
/** Lo mismo con el archivo entero y sin leerlo línea a línea, para lo que dice qué trae: import pagos.cobrar // el nuevo */
const NOTA_AL_FINAL = [
  [/^(?:pyx?|ipynb|rb|rake|cr|gemspec|r|jl|gd|nim|sh|bash|zsh|ksh|exs?|pl|pm|t|ps1|psm1|tf|hcl)$/, /^([^"'`\n]*?[^\s"'`\n]|[^"'`\n]*(?:"[^"\n]*"|'[^'\n]*')[^"'`\n]*?(?<![ \t]))[ \t]+#[^\n]*$/gm],
  [/^(?:hs|lhs|elm|luau?|sql|pgsql|plsql|ddl|adb|ads|vhdl?)$/, /^([^"'\n]*?[^\s"'\n]|[^"'\n]*(?:"[^"\n]*"|'[^'\n]*')[^"'\n]*?(?<![ \t]))[ \t]+--[^\n]*$/gm],
  [/^(?:clj[cs]?|edn|erl|hrl|m|f\w*|vb|bas|mli?|pas|dpr)$/, null],
  [/^/, /^([^"'`\n]*?[^\s"'`\n]|[^"'`\n]*(?:"[^"\n]*"|'[^'\n]*')[^"'`\n]*?(?<![ \t]))[ \t]+\/\/[^\n]*$/gm],
];
const textoSinNotas = (txt, ext) => ((re) => (re ? txt.replace(re, '$1') : txt))(NOTA_AL_FINAL.find(([de]) => de.test(ext))[1]);
const sinNotas = (lineas, tipo, L, ext) => lineas.map((l, i) => (tipo[i] & (TEXTO | COMENTA) ? l : sinNota(l, L, ext)));
/** El código de la línea i de un archivo ya leído. Si empieza dentro de un texto que se cierra en ella, lo que sigue también cuenta. */
function codigoDe({ L, ext, lineas, tipo, sale, pilas }, i) {
  const l = lineas[i];
  const enTexto = tipo[i] & TEXTO;
  if (/^(sh|bash|zsh|ksh|bats)$/.test(ext) && (!enTexto || pilas.has(i))) {
    const codigo = [];
    seguirTextos(l, [...(pilas.get(i) || [])], TEXTOS.get(ext), codigo);
    return codigo.join('');
  }
  const c = enTexto && sale.get(i);
  const texto = tipo[i] & CRUDO ? '' : soloCodigo(c ? l.slice(0, c) : l, L, ext, enTexto);
  return c ? `${texto} ; ${soloCodigo(l.slice(c), L, ext, false)}` : texto;
}
/** La línea sin sus textos (de los que llevan código dentro, como "${total()}", queda ese código) ni sus comentarios. */
function soloCodigo(l, L, ext, enTexto) {
  const mete = INTERPOLA.get(ext);
  const dentro = (x) => (mete ? [...x.matchAll(mete.re)].filter((m) => m[1] !== undefined).map((m) => (/["'`]/.test(m[1]) ? soloCodigo(m[1], L, ext, false) : m[1])).join(' ; ') : '');
  if (enTexto) return dentro(l);
  if (!L.coment) L.coment = new Map();
  const coment = L.coment.get(ext) || L.coment.set(ext, comentariosDe(L, ext)).get(ext);
  return l.replace(comillasDe(ext), (x, i) => ((c) => (c ? `"" ${c} ""` : '""'))(conCodigo(ext, x, l.slice(0, i)) ? dentro(x) : '')).replace(coment, ' ');
}
/** Ruby, Bash, Haskell, Terraform…: se llama sin paréntesis. Vale toda mención que no sea la definición, un comentario, una variable, una opción ni una clave. */
// Aquí un guion puede ser parte del nombre, o de una opción: Enviar-Caja, --cobrar
const CON_GUION = /^(?:sh|bash|zsh|ksh|bats|psm?1|clj[cs]?|edn|lisp|cl|lsp|el|scm|ss|rkt|cob|cbl|cobol|cpy|tcl|tf|tfvars|hcl|proto|graphql|gql|prisma)$/;
/** Lo que delante de un nombre dice que es otra cosa: $cobrar, @cobrar, ~cobrar. En los demás es un operador: -cobrar(1), x:=cobrar(1). */
const noVaDelante = (ext) =>
  /^(?:rb|rake|cr|gemspec)$/.test(ext) ? '$@~' : /^(?:hs|lhs|nim|vhdl?|ad[bs]|vb|bas|frm|vbs)$/.test(ext) ? '' : /^(?:mli?|fs[xi]?)$/.test(ext) ? '~' : /^(?:sql|pgsql|plsql|ddl)$/.test(ext) ? '$@' : /^(?:pas|pp|dpr|lpr|inc|svh?|vh?)$/.test(ext) ? '$' : /^psm?1$/.test(ext) ? '$@~-' : '$@~=-';
const TRAS_OBJETO = /(?:(?<!\.)\.|::)\s*$/; // caja.cobrar, Caja::cobrar; no 1..cobrar(2)
// end Cobrar; en Ada, VHDL y SQL · endfunction : cobrar en SystemVerilog
const SOLO_CIERRA = /\bend\s+(?:(?:function|procedure|package(?:\s+body)?|task|entity|architecture|component|module|program|class)\s+)?$|\bend[a-z]+\s*:\s*$/i;
/** Las líneas donde un archivo de Haskell, Clojure o Nim dice qué trae y qué exporta: nombran funciones sin usarlas. */
function lineasDeCabeza(x) {
  const out = new Set();
  const abre = /^(?:hs|lhs|elm)$/.test(x.ext) ? /^(?:module|import)\b/ : /^clj|^edn$/.test(x.ext) ? /^\((?:ns|require|use)\b/ : x.ext === 'nim' ? /^(?:from|import|export)\s/ : null;
  if (!abre) return out;
  for (let i = 0; i < x.lineas.length; i++) {
    if (!abre.test(x.lineas[i])) continue;
    let n = 0;
    for (let j = i; j < x.lineas.length && j < i + 400; j++) {
      const l = x.lineas[j].replace(/--.*|;.*/, '');
      if (j > i && n <= 0 && /^\S/.test(l) && !/^[()]|^where\b/.test(l)) break;
      n += (l.match(/[([]/g) || []).length - (l.match(/[)\]]/g) || []).length;
      out.add(j);
      if (/^module\b/.test(x.lineas[i]) ? /\bwhere\b/.test(l) : /^\(/.test(x.lineas[i]) && n <= 0) break;
    }
  }
  return out;
}
function mencionesDe(def, mapa, todas, abierto, leer, tipos, llega) {
  const ext = extDe(def.f);
  const L = POR_EXTENSION.get(ext) || {};
  const conGuion = CON_GUION.test(ext);
  const n = literal(def.n);
  const deRuby = /^(rb|rake|cr|gemspec)$/.test(extDe(def.f));
  // Un igual detrás suele darle un valor a otra cosa; en estos compara, o le cambia el valor a la propiedad: caja.Total = 3
  const conIgual = /^(?:pas|pp|dpr|lpr|inc|ad[bs]|vhdl?)$/.test(ext) || (/^(?:vb|bas|frm|vbs)$/.test(ext) && /\bproperty\b/i.test(def.firma)) ? '' : `|${/^(?:vb|bas|frm|vbs)$/.test(ext) ? `(?<=^\\s*${n})` : /^fs[xi]?$/.test(ext) ? `(?<!\\.${n})` : ''}\\s*=(?![=~>])`;
  const re = L.terraform
    ? new RegExp(`(?<![\\w.-])(?:data\\.)?${literal(def.clase)}\\.${n}(?![\\w-])`)
    : !L.sueltas
      ? new RegExp(`[\\w\\])"]\\s+${n}\\s*[:\\]]|@selector\\(\\s*${n}\\b|^\\s*${n}:(?!:)`) // [objeto mensaje:…]
      : new RegExp(`(?<![${LETRAS}${noVaDelante(ext)}]${L.crudo ? '' : '|(?<!\\/)\\/'})${n}(?![${LETRAS}?!${/^ad[bs]$/.test(ext) ? '' : "'"}${conGuion ? '-' : ''}]|:(?!:)${conIgual}${deRuby ? '|\\s*=>' : ''})`, L.igual ? 'iu' : 'u');
  const todasLas = new RegExp(re, `${re.flags}g`);
  const conPunto = /^(?:mli?|fsx?|fsi|pas|pp|dpr|lpr|inc|vb|bas|frm|vbs|ps1|psm1|svh?)$/.test(extDe(def.f));
  const [dePower, deVb] = [/^psm?1$/, /^(?:vb|bas|frm|vbs)$/].map((x) => x.test(extDe(def.f)));
  // En estos un método siempre lleva delante de quién es: $caja.Cobrar(1), caja#cobrar 1, this.Cobrar(1)
  const conDueño = dePower || (/^mli?$/.test(extDe(def.f)) ? /^\s*method\b/.test(def.firma) : /^fs/.test(extDe(def.f)) && /^\s*(?:static\s+)?(?:member|override|default|abstract)\b/.test(def.firma));
  const dePascal = /^(?:pas|pp|dpr|lpr|inc)$/.test(ext);
  /** De qué objetos habla una línea que no lo dice, de dentro afuera: With caja … .Cobrar(1) … End With en VB, with caja do Cobrar(1) en Pascal. [[expresión, línea]] */
  const conWith = (x, i, antes) => {
    const out = [];
    const nueva = /\bNew\s+([\w.]+)[^{}]*\bWith\s*$/i; // New Caja() With { .Total = 1 }
    if (deVb) for (let k = antes.length - 1, n = 0; k >= 0; k--) {
      if (')]}'.includes(antes[k])) n++;
      else if ('([{'.includes(antes[k]) && !n--) {
        const m = antes[k] === '{' && antes.slice(0, k).match(nueva);
        if (m) return [[`DirectCast(x, ${m[1]})`, i]];
        n = 0;
      }
    }
    const deEsta = dePascal && [...antes.matchAll(/\bwith\s+(.+?)\s+do\b/gi)].filter((m) => !/;/.test(antes.slice(m.index + m[0].length)) || /^\s*begin\b(?!.*\bend\b)/i.test(antes.slice(m.index + m[0].length))).reverse();
    for (const m of deEsta || []) out.push(...m[1].split(/,(?![^()]*\))/).reverse().map((e) => [e.trim(), i]));
    let sang = sangriaDe(x.lineas[i]);
    let espera = false; // tras un begin solo, quien lo abre va en la línea de arriba, a su misma altura
    for (let j = i - 1; j >= 0 && i - j < 600 && (sang > 0 || espera); j--) {
      const l = codigoDe(x, j);
      if (!l.trim() || l.length > 1000) continue;
      const s = sangriaDe(x.lineas[j]);
      if (s > sang || (s === sang && !espera)) continue;
      espera = dePascal && /^\s*begin\s*$/i.test(l);
      sang = s;
      const m = dePascal ? l.match(/\bwith\s+(.+?)\s+do\b\s*(?:begin\s*)?$/i) : l.match(/^\s*With\s+(.+?)\s*$/i);
      const y = m || dePascal ? null : l.match(/^(.*)\{[^{}]*$/);
      if (m) out.push(...(dePascal ? m[1].split(/,(?![^()]*\))/).reverse() : [m[1]]).map((e) => [e.trim(), j]));
      else if (y && nueva.test(y[1])) out.push([`DirectCast(x, ${y[1].match(nueva)[1]})`, j]);
      if (deVb && out.length) break; // en VB el punto es siempre del With de más adentro
    }
    return out.slice(0, 6);
  };
  /** Lo que llega por un With. undefined: no hay ninguno que lo aclare. */
  const porWith = (antes, f, i, conObjeto) => {
    const suelto = deVb ? antes.match(/(?:^|[\s({[,=&+\-*/<>])\.((?:\w+(?:\([^()]*\))?\.)*)$/) : conObjeto && antes.match(/(?:^|[^\w.])((?:\w+(?:\([^()]*\))?\.)+)$/);
    if (deVb && !suelto) return undefined;
    if (conObjeto && dePascal && (!suelto || tipos.claseDelTipo(tipos.objetoEn(antes, f, i)) !== null)) return undefined; // Fondo.Cobrar(1): se sabe qué es Fondo sin mirar el with
    let duda = false;
    for (const [e, j] of conWith(abierto(f, def.n), i, antes)) {
      const T = tipos.objetoEn(`${e}.${suelto ? suelto[1] : ''}`, f, j);
      const c = tipos.claseDelTipo(T);
      if (c && tipos.metodoDe(c, def.n)) return llega(c, T.estatica);
      if (deVb) return c === undefined && T ? (todas.length === 1 ? false : null) : c ? llega(c) : undefined;
      if (!c && !conObjeto) duda = true; // podría ser suyo
    }
    if (!duda) return undefined;
    const suya = tipos.clasesEn(f, i + 1).find((x) => tipos.metodoDe(x, def.n));
    return suya ? (llega(suya) === null ? null : false) : todas.length < 4 ? false : null;
  };
  let deClaseVb;
  /** En VB, ¿la función que envuelve esa línea recibe algo que se llama igual? */
  const recibidaVb = (f, i, orden) => {
    const s = orden.filter((y) => y[1] <= i + 1 && y[7] >= i + 1).pop();
    return Boolean(s) && new RegExp(`[(,]\\s*(?:(?:ByVal|ByRef|Optional|ParamArray)\\s+)*${n}(?:\\(\\))?\\s+As\\b`, 'i').test(s[2]);
  };
  /** ¿A quién le llega? true · false: quizás · null: a otra · undefined: no se sabe. */
  const segunTipo = (antes, m, f, i, simbolo, orden) => {
    if (!tipos || !def.clase || /&:$/.test(antes)) return undefined; // lista.map(&:cobrar) la llama en cada elemento
    if (conPunto) { // caja.Cobrar(1) en Pascal, F#, VB y PowerShell; caja#cobrar 1 en OCaml
      const tras = m.input.slice(m.index + m[0].length);
      const conObjeto = /(?:[.#]|::)\s*$/.test(antes);
      if (/\b(?:procedure|function|constructor|destructor|operator|property|sub|member|override|default|method|val|let)\s+(?:[\w']+\.)*$/i.test(antes)) return null; // la de otra clase, que la define
      if (/^\s*\[\s*$/.test(antes) && /^\s*(?:\(.*\))?\s*[\],]/.test(tras) && !dePower) return null; // [TearDown], un atributo
      if (dePower && def.n.toLowerCase() === def.clase.toLowerCase()) return /^\]::new\b/i.test(tras) || /\bNew-Object\s+(?:-TypeName\s+)?$/i.test(antes) ? true : null; // su constructor
      if (deVb && /^new$/i.test(def.n) && !conObjeto) return new RegExp(`^\\s+(?:\\w+\\.)*${literal(def.clase)}(?!\\w)`, 'i').test(tras) ? true : null;
      if (conDueño && !conObjeto) return null;
      const w = dePascal || deVb ? porWith(antes, f, i, conObjeto) : undefined;
      if (w !== undefined) return w;
      const suya = tipos.clasesEn(f, i + 1);
      if (deVb && !conObjeto && recibidaVb(f, i, orden)) return null; // Sub Poner(texto As String): ese texto no es la propiedad Texto
      if (deVb && !conObjeto && deClaseVb === undefined) deClaseVb = !/\bmodule\b/i.test((definiciones(mapa, `${def.f}#${def.clase}`)[0] || { firma: 'module' }).firma);
      if (deVb && !conObjeto && deClaseVb && !suya.some((x) => tipos.metodoDe(x, def.n)) && !new RegExp(`^\\s*Imports\\s+(?:[\\w.]+\\.)?${literal(def.clase)}\\s*$`, 'im').test(leer(f))) return null;
      const deMadre = /\.fs[xi]?$/.test(f) ? /\bbase\.\s*$/ : /\.mli?$/.test(f) ? /\bsuper\s*#\s*$/ : /\b(?:inherited\s+|MyBase\.\s*)$/i;
      if (suya.length && deMadre.test(antes)) return tipos.padres(suya[0]).some((p) => !p.fuera && llega(p) === true) ? true : null; // no llega a la que la vuelve a definir
      const T = conObjeto ? tipos.objetoEn(antes, f, i) : null;
      const c = conObjeto ? tipos.claseDelTipo(T) : suya.find((x) => tipos.metodoDe(x, def.n));
      return c ? llega(c, T && T.estatica) : c === undefined && T ? (todas.length === 1 ? false : null) : undefined; // de fuera del repo
    }
    if (deRuby && (simbolo || !TRAS_OBJETO.test(antes))) {
      const c = tipos.clasesEn(f, i + 1).find((x) => tipos.metodoDe(x, def.n));
      return c ? llega(c) : undefined;
    }
    let rec = antes;
    if (!deRuby) {
      if (m[0][0] === '@' || !/[\w\])"]\s/.test(m[0].slice(0, 2))) return undefined;
      const x = antes + m[0][0];
      const nueva = x.match(/\[\s*(?:\[\s*)?(\w+)\s+(?:new|alloc|shared\w*|default\w*|instance)\s*\](?:\s*init\w*\s*\])?$/);
      const simple = x.match(/\[\s*([\w.]+)$/);
      if (!nueva && !simple) return undefined;
      rec = `${antes.match(/^\s*/)[0]}${(nueva || simple)[1]}.`;
    }
    const T = tipos.objetoEn(rec, f, i);
    const c = tipos.claseDelTipo(T);
    if (c && c.virtual && !deRuby) return llega(c) === null ? undefined : llega(c); // una categoría, o una @implementation sin su .h: no se sabe de quién hereda
    return c ? llega(c) : c === undefined && T ? (todas.length === 1 ? false : null) : undefined;
  };
  const parientes = parientesDe(def.f);
  const unica = todas.length === 1 && def.n.length > 3 && !COMUNES.has(def.n.toLowerCase());
  const deSql = DE_SQL.test(extDe(def.f));
  const porRuta = !def.clase && !def.esClase && !deRuby && !L.terraform && POR_RUTA.test(extDe(def.f));
  const sueltas = porRuta ? todas.filter((d) => !d.clase && !d.esClase) : [];
  const funcionSql = deSql && /\b(?:function|procedure)\b/i.test(def.firma);
  const seDefine = new Set(todas.flatMap((d) => [d, ...(d.antes || [])]).flatMap((d) => [d.l, ...d.tambien].map((x) => `${d.f}:${x}`)));
  const usos = [];
  for (const [f, [, sims]] of Object.entries(mapa)) {
    if (!parientes.has(extDe(f)) || (L.terraform && path.posix.dirname(f) !== path.posix.dirname(def.f))) continue; // en Terraform cada carpeta es un módulo
    const x = abierto(f, def.n);
    if (!x) continue;
    const propia = !deSql && f !== def.f && todas.some((d) => d.f === f);
    const vienen = new Map();
    const viene = (antes) => { // Caja.cobrar en Haskell y OCaml, caja/cobrar en Clojure
      const q = (antes.match(/(?:[\p{L}_][\p{L}\p{N}_'-]*\.)+$|[\p{L}_][\p{L}\p{N}_.-]*\/$/u) || [''])[0];
      if (!vienen.has(q)) vienen.set(q, origenPorRuta(f, q, def.n, sueltas, mapa, leer, () => ''));
      return vienen.get(q);
    };
    const orden = sims.filter((s) => s[0]).sort((a, b) => a[1] - b[1]);
    const cabeza = lineasDeCabeza(x);
    x.lineas.forEach((l, i) => {
      if ((x.tipo[i] & COMENTA && !(x.tipo[i] & TEXTO)) || l.length > 2000 || cabeza.has(i)) return;
      const codigo = /^\s*(?:trap|eval)\s/.test(l) ? l : codigoDe(x, i);
      if (!re.test(codigo)) return;
      let aqui;
      /** ¿Llama a esta? true · false: quizás · null: no. */
      const quien = (m, k) => {
        const antes = codigo.slice(0, m.index);
        if (define && (k !== 1 || !conPunto || !def.clase || !/[.#]\s*$/.test(antes))) return null; // member this.Cobrar(x) = base.Cobrar(x): la segunda sí es una llamada
        if (SOLO_CIERRA.test(antes) && /^\s*(?:;|$)/.test(codigo.slice(m.index + m[0].length))) return null;
        if (funcionSql && !/^\s*\(/.test(codigo.slice(m.index + m[0].length)) && !/\b(?:function|procedure|call|execute)\s+(?:if\s+(?:not\s+)?exists\s+)?(?:\w+\.)?$/i.test(antes)) return null; // una columna que se llama igual
        const simbolo = deRuby && /(?<![:\w"')\]]):$/.test(antes); // :cobrar, en before_action o en send; no { total:cobrar(1) }
        if (simbolo && DE_RUTAS.test(f) && /^\s*(?:resources?|get|post|put|patch|delete|match)\b/.test(codigo)) return null; // resources :pedidos, only: [:index]: de qué controlador son lo sabe nombradasEnTextos
        const conObjeto = !simbolo && TRAS_OBJETO.test(antes);
        const segun = segunTipo(antes, m, f, i, simbolo, orden);
        if (segun === null) return null; // es de otra clase
        if (segun === undefined && propia && !conObjeto) return null; // el archivo tiene la suya
        const de = porRuta && (conObjeto || f !== def.f) ? viene(antes) : undefined;
        if (de === null || (de && !de.some((d) => d.f === def.f && d.l === def.l))) return null; // la trae de otro sitio
        if (aqui === undefined) aqui = orden.filter((s) => s[1] <= i + 1 && s[7] >= i + 1).pop() || null;
        if (L.junta && aqui && aqui[0].split('.').pop() === def.n && l.trim().startsWith(def.n) && sangriaDe(l) === sangriaDe(x.lineas[aqui[1] - 1])) return null; // otra cláusula de la misma función
        if (segun !== undefined) return segun;
        const claro = !simbolo || /^\s*(?:(?:prepend_|append_|skip_)?(?:before|after|around)_\w+|helper_method|validate|rescue_from|set_callback)\b/.test(antes);
        return Boolean(L.terraform || (unica && claro) || (de && de.length === 1) || (claro && f === def.f && !conObjeto && todas.filter((d) => d.f === f).length === 1));
      };
      const define = seDefine.has(`${f}:${i + 1}`);
      let mejor = null;
      let k = 0;
      for (const m of codigo.matchAll(todasLas)) { // banco.Cobrar(1) + caja.Cobrar(2): vale la mejor
        const q = quien(m, k++);
        if (q !== null && mejor !== true) mejor = q;
        if (mejor === true || k > 20) break;
      }
      if (mejor !== null) usos.push({ archivo: f, linea: i + 1, en: aqui ? aqui[0] : '', texto: x.originales[i].trim().slice(0, 90), seguro: mejor });
    });
  }
  if (deSql) usos.push(...desdeLaApp(def, mapa, funcionSql, abierto));
  return usos;
}
// Lo que se le pasa a esto es el nombre de una tabla o de una función de la base: supabase.from('pedidos'), rpc('total'), __tablename__ = 'pedidos', @Table(name = "pedidos")
const PIDE_TABLA = /(?:\b(?:from|into|update|rpc|tables?|(?:left|right|inner|outer|full|cross)?_?join|insert_?into|select_?from|delete_?from|delete|truncate|entity|collection|relation|query|create|drop|alter|\w*table(?:_?name)?)|@@map)\s*(?:<[^<>]*>)?\s*(?:\(|=>|[=:])?\s*(?:name\s*=\s*)?$/i;
/** Desde el código de la app, una tabla o una función de la base se nombra dentro de un texto. */
function desdeLaApp(def, mapa, esFuncion, abierto) {
  const n = literal(def.n);
  const entero = new RegExp(`(["'\`])(?:\\w+\\.)?${n}\\1|(?<=\\btable\\s+):${n}(?!\\w)`, 'gi');
  const enSql = esFuncion
    ? new RegExp(`\\b(?:select|from|call|perform|execute|values|where|set|join)\\b[^;]*?(?<![\\w$])${n}\\s*\\(`, 'i')
    : new RegExp(`\\b(?:from|join|into|update|table|references|truncate)\\s+(?:only\\s+|if\\s+(?:not\\s+)?exists\\s+)?["\`[]?(?:\\w+["\`\\]]?\\.["\`[]?)?${n}(?![\\w$(])`, 'i');
  const out = [];
  for (const [f, [, sims]] of Object.entries(mapa)) {
    if (DE_SQL.test(extDe(f))) continue;
    const x = abierto(f, def.n);
    if (!x) continue;
    x.lineas.forEach((l, i) => {
      if (l.length > 2000 || (x.tipo[i] & COMENTA && !(x.tipo[i] & (TEXTO | ANOTA)))) return;
      const m = [...l.matchAll(entero)];
      let mejor = m.some((y) => PIDE_TABLA.test(l.slice(Math.max(0, y.index - 200), y.index))) ? true : m.length && def.n.length > 3 && !COMUNES.has(def.n.toLowerCase()) && !DE_IMPORTAR.test(l) ? false : null;
      if (mejor !== true && (x.tipo[i] & TEXTO || /["'\`]/.test(l)) && enSql.test(l)) mejor = true;
      if (mejor === null) return;
      const aqui = sims.filter((s) => s[0] && s[1] <= i + 1 && s[7] >= i + 1).pop();
      out.push({ archivo: f, linea: i + 1, en: aqui ? aqui[0] : '', texto: x.originales[i].trim().slice(0, 90), seguro: mejor });
    });
  }
  return out;
}
const DE_LLAVES = /^(c|h|cc|cpp|cxx|hpp|hh|hxx|ino|cu|cuh|metal|m|mm|java|cs|dart|d|sol)$/;
// `int cobrar(Caja *c);` declara y `return cobrar(c);` llama: lo dice la palabra de delante
const CALIFICA = /(?:[\p{L}_$][\p{L}\p{N}_$]*\s*(?:\.|::|\\)\s*)+$/u; // app.modelos. en app.modelos.Caja
const DECLARA = /^[\w\s:<>,*&.[\]?~@]*[\w>\]]\??[\s*&]+$/;
const ANTES_DE_LLAMAR = /^\s*(?:\}\s*)?(?:return|throw|else|case|goto|delete|co_return|co_await|co_yield|await|yield|emit|assert)\b|\s&&\s*$|(?:^|\s)(?:await|yield|throw|return|new|in|is|as|not|and|or|typeof|sizeof|do|out|ref|when|from|select|where|let|join|on|equals|by|into|group|try|if|while|until)[\s*&]*$/;
// En estos un método se saca de su objeto y se llama suelto: const { cobrar } = api; cobrar(3)
const SACA_METODO = new RegExp(`\\.(?:[cm]?[jt]sx?|vue|svelte|astro|luau?|pyx?|ipynb|${CON_HTML})$`);
// Aquí un método puede llamar a otro sin poner el objeto delante
const DE_VB = /\.(?:vb|bas|frm|vbs)$/;
const SIN_OBJETO = /\.(svh?|java|kts?|cs|scala|swift|cc|cpp|cxx|hh|h|hpp|dart|groovy|m|mm|ino|sol|pl|pm|t|zig|gd|pas|pp|dpr|lpr|inc|vb|bas|frm|vbs|fsx?|fsi)$/;
// Aquí -> lleva a un método. En los demás separa un caso o una lambda de lo que hace: `ok -> cobrar(X)`
const CON_FLECHA = /^(c|h|cc|cpp|cxx|hpp|hh|hxx|ino|cu|cuh|metal|m|mm|php|phtml|pl|pm|t)$/;
const DE_IMPORTAR = /^\s*(?:(?:import|from|use|using|require|include|package)\b|#\s*include\b|export\s*(?:type\s*)?[{*]|export\s+default\s+[\w$]+\s*;?\s*$|(?:module\.)?exports\b|(?:const|let|var)\s+\{[^}]*\}\s*=\s*(?:await\s+)?(?:require|import)\s*\()/;
/** ¿La línea i es un nombre más de un import, o de un export, que ocupa varias? */
function enImport(lineas, i) {
  if (DE_IMPORTAR.test(lineas[i])) return true;
  for (let j = i; j >= 0 && j > i - 80; j--) {
    if (j < i && /^\s*(?:import|from|export|use|const|let|var|module\.exports|exports)\b.*[{(]\s*(?:\/\/.*)?$/.test(lineas[j])) return /^\s*(?:import|from|use|(?:module\.)?exports|export\s*(?:type\s*)?\{)/.test(lineas[j]) || /^\s*\}\s*=\s*(?:await\s+)?(?:require|import)\b/.test(lineas.slice(i, i + 80).find((l) => /^\s*\}/.test(l)) || '');
    if (/^\s*(?:\/\/|#(?!\[)|\/?\*)/.test(lineas[j])) continue; // una nota en medio de la lista
    if (!/^\s*(?:type\s+)?[\w$*]+(?:\s+as\s+[\w$]+)?\s*,?(?:\s*[\w$]+(?:\s+as\s+[\w$]+)?\s*,)*(?:\s*[\w$]+)?\s*(?:(?:\/\/|#).*)?$|^\s*(?:\w+::)+[\w\s:{},*]*$|^[\s},]+;?$/.test(lineas[j])) return false;
  }
  return false;
}
const EXT_JS = ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts', 'vue', 'svelte', 'astro'];
const RUTAS = new WeakMap(); // por mapa: lo que ya se resolvió, y los paquetes que viven en el mismo repo
const rutasDe = (mapa) => RUTAS.get(mapa) || RUTAS.set(mapa, { vistas: new Map(), traen: new Map(), paquetes: null }).get(mapa);
/** Los nombres de las carpetas y los archivos del repo, y de los módulos escritos dentro: lo que no está aquí es de fuera. */
function nombresDe(mapa) {
  const R = rutasDe(mapa);
  if (R.nombres) return R.nombres;
  R.nombres = new Set();
  for (const [f, [, sims]] of Object.entries(mapa)) {
    if (PAGINA.test(f)) continue;
    for (const p of f.split('/')) R.nombres.add(p.replace(/\.[^.]*$/, '').replace(/-/g, '_')).add(p.replace(/\.[^.]*$/, ''));
    for (const s of sims) if (s[0].includes('.')) for (const p of s[0].split('.').slice(0, -1)) R.nombres.add(p);
  }
  for (const p of SIN_RUTA) R.nombres.delete(p);
  return R.nombres;
}
// Lo que no dice de dónde viene un nombre: palabras del lenguaje y carpetas que están en todos los repos
const SIN_RUTA = new Set('use using import open include require require_relative source alias from as pub local const let var val static function type package qualified refer only show hiding qw return namespace module export src lib main test tests java kotlin scala php'.split(' '));
// Fuera de JavaScript, Python y Go, los lenguajes que dicen con su ruta o con su módulo de dónde viene una función suelta
const POR_RUTA = /^(?:rs|kts?|scala|sc|php|hs|lhs|mli?|fsx?|jl|dart|nim|zig|d|clj[cs]?|erl|hrl|pl|pm|t|luau?|c|cc|cpp|cxx|h|hh|hpp|hxx|sh|bash|zsh|ps1|psm1|rb|rake|cr)$/;
// En cada uno: cómo empieza la línea que lo dice, y cuándo trae todo lo que hay en ese módulo
const [NUNCA, SIEMPRE] = [/^(?!)/, /^/];
const TRAEN = [
  [/^rs$/, /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:use|mod)\s/, /\*\s*;?\s*$/],
  [/^php$/, /^\s*use\s/, NUNCA],
  [/^(?:c|cc|cpp|cxx|h|hh|hpp|hxx)$/, /^\s*(?:#\s*include\b|using\s+(?!\w+\s*=))/, /^\s*(?:#|using\s+namespace\b)/],
  [/^(?:sh|bash|zsh)$/, /^\s*(?:source|\.)\s/, SIEMPRE],
  [/^psm?1$/, /^\s*(?:\.\s|import-module\b|using\s+module\b)/i, SIEMPRE],
  [/^(?:rb|rake|cr)$/, /^\s*(?:require|require_relative|load)\b/, SIEMPRE],
  [/^(?:pl|pm|t)$/, /^\s*(?:use|require)\s/, /^\s*(?:use|require)\s+[\w:]+\s*;?\s*$/],
  [/^(?:mli?|fsx?)$/, /^\s*(?:let\s+)?(?:open|include)\s|^\s*module\s+\w+\s*=\s*[A-Z][\w.]*\s*$/, /^\s*(?:let\s+)?(?:open|include)\s/],
  [/^(?:erl|hrl)$/, /^-(?:import|include|include_lib)\b/, /^-include/],
  [/^clj/, /:(?:require|use|refer|as)\b/, NUNCA],
  [/^(?:luau?|zig)$/, /^\s*(?:(?:pub\s+)?(?:local|const|var)\s)?[^=]*=\s*(?:require\b|@import\b)/, NUNCA],
  [/^l?hs$/, /^\s*import\s/, /^(?!.*\bqualified\b)(?:[^(]*|.*\bhiding\b.*)$/],
  [/^dart$/, /^\s*(?:import|export|part)\s/, /^(?!.*\s(?:as|show)\s)/],
  [/^jl$/, /^\s*(?:using|import|include)\b/, /^\s*(?:using\s[^:]*|include\b.*)$/],
  [/^nim$/, /^\s*(?:import|from|include)\s/, /^\s*(?:import|include)\s/],
  [/^d$/, /^\s*(?:(?:public|static)\s+)*import\s/, /^[^:=]*$/],
  [/./, /^\s*(?:import|export|using|from)\s/, /[*_]\s*;?\s*$|\bgiven\s*$/],
];
const JVM_O_PHP = /^(?:kts?|java|scala|sc|groovy|gradle|php)$/;
const palabrasDe = (x, ext) => x.replace(/(?<=\w)-(?=\w)/g, '_').match(/^(?:l?hs|mli?|fsx?)$/.test(ext) ? /[\p{L}_][\p{L}\p{N}_']*/gu : /[\p{L}_][\p{L}\p{N}_]*/gu) || [];
/**
 * Lo que un archivo trae de otros en esos lenguajes, cada nombre aparte: use a::{b, c as d} son dos. Cada uno es { ruta, dice, todo }: las palabras de
 * su ruta, todas las que dice la línea, y si no nombra nada en particular (import Caja, use caja::*, #include "caja.h"). Con otro nombre: de → apodo.
 */
function traePorRuta(f, mapa, leer) {
  const R = rutasDe(mapa);
  const k = `ruta:${f}`;
  if (R.traen.has(k)) return R.traen.get(k);
  const out = [];
  R.traen.set(k, out);
  const ext = extDe(f);
  const [, TRAE, TODO] = TRAEN.find(([x]) => x.test(ext));
  const lineas = leer(f).split(/\r?\n/);
  const abre = (x) => (x.match(/[([{]/g) || []).length - (x.match(/[)\]}]/g) || []).length;
  const poner = (x) => {
    const [camino] = x.replace(/\[[^\]]*\]|(?<=\s|qw)\((?:[^()'"]|\([^()]*\))*\)/g, ' ').split(/\s(?:show|hiding|exposing)\b|\s(?:as|=>)\s/);
    const ruta = palabrasDe(camino, ext).filter((p) => !/^(?:use|using|import|open|include|alias|from|source|require|require_relative|pub|mod|part|local|const|let|var|val|static|function|type|qualified|namespace|module|given|qw)$/.test(p));
    const [, de, apodo] = x.match(/(?<![\w'])([\w']+)\s*(?:\bas\b|=>)\s*([\w']+)\s*;?\s*$/) || [];
    out.push({ ruta, dice: new Set(palabrasDe(x, ext)), todo: TODO.test(x), de, apodo });
  };
  const abrir = (antes, x) => { // a::{b::{c, d}, e as f}
    const m = x.match(/^([^{]*)\{([^]*)\}[^{}]*$/);
    if (!m) return poner(`${antes}${x}`);
    let [n, desde] = [0, 0];
    for (let i = 0; i <= m[2].length; i++) {
      if (m[2][i] === '{') n++;
      else if (m[2][i] === '}') n--;
      else if ((i === m[2].length || (m[2][i] === ',' && !n)) && m[2].slice(desde, i).trim()) {
        abrir(`${antes}${m[1]}`, m[2].slice(desde, i).trim().replace(/^self$/, ''));
        desde = i + 1;
      }
    }
  };
  for (let i = 0; i < lineas.length && i < 5000; i++) {
    let l = lineas[i];
    if (l.length > 1000 || !TRAE.test(l) || /^\s*(?:\/\/|#(?!\s*include)|--|;|%)/.test(l)) continue;
    let j = i + 1;
    for (; j < i + 60 && j < lineas.length && l.length < 6000 && (abre(l) > 0 || (/^(?:rs|php)$/.test(ext) && !/;/.test(l))); j++) l += ` ${lineas[j].trim()}`;
    if (/^clj/.test(ext)) for (const [x] of l.matchAll(/\[[\w.*+!?<>=-]+(?:\s+:[\w-]+\s+(?:\[[^\]]*\]|\([^)]*\)|:?[\w.*-]+))+\s*\]/g)) out.push({ ruta: palabrasDe(x.slice(1).split(/\s/)[0], ext), dice: new Set(palabrasDe(x, ext)), todo: /:refer\s+:all/.test(x) });
    else for (const x of l.split(';').slice(0, 4)) if (TRAE.test(x)) abrir('', x.trim());
    if (/^\s*\S+\s*[({]/.test(lineas[i]) || j > i + 1) i = Math.max(i, j - 1);
  }
  return out;
}
/**
 * De cuál de las que se llaman igual habla un archivo que la trae por su ruta. `antes`: lo que la califica, caja en caja::cobrar(…).
 * Con `apodo`, la que aquí se llama así. Devuelve las que calzan · null: es de fuera · undefined: el archivo no lo dice.
 */
function origenPorRuta(f, antes, nombre, todas, mapa, leer, paqueteDe, apodo) {
  const R = rutasDe(mapa);
  const ext = extDe(f);
  const partes = palabrasDe(antes, ext);
  const jvm = JVM_O_PHP.test(ext);
  const deC = /^(?:c|cc|cpp|cxx|h|hh|hpp|hxx)$/.test(ext);
  const directa = /(?:::|\\)\s*$/.test(antes) || /^(?:mli?|fsx?|erl|hrl)$/.test(ext);
  const trae = traePorRuta(f, mapa, leer);
  const clave = partes[0] || nombre;
  const nombran = trae.filter((x) => (apodo ? x.apodo === apodo && x.de === nombre : x.dice.has(clave) && (partes.length || (!x.todo && !(x.apodo && x.de === clave)))));
  const vecinas = jvm && !partes.length && !nombran.length && paqueteDe(f) ? todas.filter((d) => paqueteDe(d.f) === paqueteDe(f)) : [];
  if (vecinas.length) return vecinas;
  const rutas = partes.length ? [...(directa ? [partes] : []), ...nombran.map((x) => [...x.ruta, ...partes])] : (nombran.length ? nombran : trae.filter((x) => x.todo)).map((x) => x.ruta);
  const porEspacio = deC && (partes.length || nombran.length); // tienda::cobrar(1), o using tienda::cobrar;
  const puntos = (d, rutas) => {
    const suyas = d.f.replace(/\.[^./]+$/, '').replace(/-/g, '_').split('/');
    let base = suyas.pop();
    if (/^(?:mod|lib|main|init|index)$/.test(base)) base = suyas[suyas.length - 1] || base;
    if (/^mli?$|^fsx?$/.test(extDe(d.f))) base = base.replace(/^./, (x) => x.toUpperCase());
    const fuertes = new Set(d.completo.split('.').slice(0, -1));
    if (porEspacio) for (const [, x] of leer(d.f).split(/\r?\n/).slice(0, d.l).join('\n').matchAll(/^\s*(?:inline\s+)?namespace\s+([\w:]+)/gm)) for (const y of x.split('::')) fuertes.add(y);
    if (!jvm && !porEspacio) fuertes.add(base);
    const paquete = jvm ? paqueteDe(d.f) : '';
    return Math.max(0, ...rutas.map((r) => {
      const x = r.filter((p) => p !== nombre);
      if (jvm) return (paquete && x.join('.') === paquete ? 8 : 0) + x.filter((p) => fuertes.has(p)).length * 8;
      return x.reduce((a, p) => a + (fuertes.has(p) ? 8 : 0), 0) && x.reduce((a, p) => a + (fuertes.has(p) ? 8 : suyas.includes(p) && !SIN_RUTA.has(p) ? 1 : 0), 0);
    }));
  };
  // crate::banco::libre: si la ruta entera ya dice cuál es, lo que importa el archivo no cuenta
  for (const cuales of directa && partes.length > 1 ? [[partes], rutas] : [rutas]) {
    let [mejor, out] = [0, []];
    for (const d of todas) {
      const p = puntos(d, cuales);
      if (p > mejor) [mejor, out] = [p, []];
      if (p && p === mejor) out.push(d);
    }
    if (out.length) return out;
  }
  if (!nombran.length || partes.length) return undefined;
  if (ext === 'rs' && !R.cajas) {
    R.cajas = new Set(['crate', 'self', 'super', 'Self']); // y el nombre de cada paquete del repo
    const dirs = new Set(['.']);
    for (const x of Object.keys(mapa)) if (/\.rs$/.test(x)) for (let d = path.posix.dirname(x); !dirs.has(d); d = path.posix.dirname(d)) dirs.add(d);
    for (const d of dirs) for (const m of leer(d === '.' ? 'Cargo.toml' : `${d}/Cargo.toml`).matchAll(/^\s*name\s*=\s*"([^"\n]+)"/gm)) R.cajas.add(m[1].replace(/-/g, '_'));
  }
  return nombran.some((x) => x.ruta.some((p) => p !== nombre && (nombresDe(mapa).has(p) || (R.cajas && R.cajas.has(p)))) || (jvm && x.ruta.some((p) => todas.some((d) => paqueteDe(d.f).split('.').includes(p))))) ? undefined : null;
}
/**
 * Los alias que valen para los archivos de una carpeta: los "paths" y el baseUrl de su tsconfig.json o jsconfig.json (y de los que extiende), y los "imports" de su
 * package.json. Devuelve { xs: [[patrón, [a dónde lleva]]], base }.
 */
function aliasDe(dir, mapa, leer) {
  const R = rutasDe(mapa);
  if (!R.alias) R.alias = new Map();
  if (R.alias.has(dir)) return R.alias.get(dir);
  const deTs = (archivo, saltos) => {
    const t = leer(archivo).slice(0, 200000).replace(/"(?:[^"\\\n]|\\.)*"|\/\/.*|\/\*[^]*?(?:\*\/|$)/g, (x) => (x[0] === '"' ? x : ' ')); // admite comentarios
    const aqui = path.posix.dirname(archivo);
    const r = {};
    const madres = saltos < 5 && t.match(/"extends"\s*:\s*("[^"]*"|\[[^\]]*\])/);
    for (const [, m] of madres ? madres[1].matchAll(/"(\.[^"]*)"/g) : []) Object.assign(r, deTs(path.posix.join(aqui, /\.json$/.test(m) ? m : `${m}.json`), saltos + 1));
    const base = t.match(/"baseUrl"\s*:\s*"([^"]*)"/);
    if (base) r.base = path.posix.join(aqui, base[1]);
    const xs = t.match(/"paths"\s*:\s*\{([^{}]*)\}/);
    if (xs) [r.xs, r.de] = [[...xs[1].matchAll(/"([^"]+)"\s*:\s*\[([^\]]*)\]/g)].map((m) => [m[1], [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1])]), aqui];
    return r;
  };
  const out = { xs: [], base: undefined };
  let paquete = false;
  for (let d = dir; ; d = path.posix.dirname(d)) {
    for (const n of ['tsconfig.json', 'jsconfig.json', 'tsconfig.app.json', 'tsconfig.base.json']) {
      const r = out.de === undefined ? deTs(path.posix.join(d, n), 0) : {};
      if (out.base === undefined) out.base = r.base;
      if (r.xs) [out.de, out.xs] = [d, [...out.xs, ...r.xs.map(([x, ys]) => [x, ys.map((y) => path.posix.join(r.base === undefined ? r.de : r.base, y))])]];
    }
    const suyo = paquete ? '' : leer(path.posix.join(d, 'package.json'));
    if (suyo) {
      paquete = true; // el package.json más cercano es el que manda
      let x = null;
      try { x = JSON.parse(suyo).imports; } catch (e) { /* no se entiende: sin alias */ }
      const textos = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(textos) : []);
      if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) out.xs.push([k, textos(v).filter((y) => y[0] === '.').map((y) => path.posix.join(d, y))]);
    }
    if (d === '.' || d === '/') break;
  }
  const fijo = (x) => (x.includes('*') ? x.indexOf('*') : 1e6 + x.length); // gana el que dice más
  out.xs.sort((a, b) => fijo(b[0]) - fijo(a[0]));
  return R.alias.set(dir, out).get(dir);
}
/** El archivo del repo al que lleva la ruta de un import de JavaScript. null: es de un paquete instalado; undefined: no se sabe. */
function importado(f, ruta, mapa, leer) {
  const R = rutasDe(mapa);
  const aqui = path.posix.dirname(f);
  const k = `${aqui}|${ruta}`;
  if (R.vistas.has(k)) return R.vistas.get(k);
  const directo = (p) => {
    const c = path.posix.normalize(p).replace(/^\.\/|\/$/g, '');
    if (/\.\w+$/.test(c) && mapa[c]) return c;
    const sin = c.replace(/\.[cm]?[jt]sx?$/, '');
    for (const b of [sin, path.posix.join(sin, 'index')]) for (const e of EXT_JS) if (mapa[`${b}.${e}`]) return `${b}.${e}`;
    return undefined;
  };
  const buscar = () => {
    if (/^\.{1,2}(\/|$)/.test(ruta)) return directo(path.posix.join(aqui, ruta));
    const { xs: alias, base: raiz } = aliasDe(aqui, mapa, leer);
    for (const [patron, destinos] of alias) { // "@app/*": ["src/app/*"]
      const [a, b] = patron.split('*');
      if (b === undefined ? ruta !== patron : !(ruta.startsWith(a) && ruta.endsWith(b) && ruta.length >= a.length + b.length)) continue;
      const medio = b === undefined ? '' : ruta.slice(a.length, ruta.length - b.length);
      for (const d of destinos) {
        const x = directo(d.replace('*', () => medio)) || directo(d.replace('*', () => medio).replace(/(^|\/)(?:dist|build|lib|out)\//, '$1src/'));
        if (x) return x;
      }
    }
    if (/^node:/.test(ruta) || require('module').builtinModules.includes(ruta)) return null;
    const desdeRaiz = raiz !== undefined && /^\w/.test(ruta) && directo(path.posix.join(raiz, ruta));
    if (desdeRaiz) return desdeRaiz;
    const c = ruta.replace(/^(?:[@~#$]\/|\/)/, '');
    if (c === ruta) {
      if (!R.paquetes) {
        R.paquetes = new Map();
        const dirs = new Set();
        for (const x of Object.keys(mapa)) if (EXT_JS.includes(extDe(x))) for (let d = path.posix.dirname(x); !dirs.has(d); d = path.posix.dirname(d)) dirs.add(d);
        for (const d of dirs) {
          const suyo = leer(path.posix.join(d, 'package.json'));
          if (suyo) R.conPaquete = true;
          const n = (suyo.match(/^\s*\{?\s*"name"\s*:\s*"([^"\n]+)"/m) || [])[1];
          if (n && !R.paquetes.has(n)) R.paquetes.set(n, d);
        }
      }
      const partes = ruta.split('/');
      const paquete = partes.slice(0, ruta[0] === '@' ? 2 : 1).join('/');
      const dir = R.paquetes.get(paquete);
      if (dir !== undefined) {
        const resto = partes.slice(ruta[0] === '@' ? 2 : 1).join('/') || 'index';
        const suyo = leer(path.posix.join(dir, 'package.json'));
        const entradas = resto === 'index' ? ['source', 'main', 'module', 'types'].map((x) => (suyo.match(new RegExp(`"${x}"\\s*:\\s*"([^"\\n]+)"`)) || [])[1]).filter(Boolean) : [];
        for (const e of [`src/${resto}`, resto, `lib/${resto}`, `source/${resto}`, ...entradas]) {
          const x = directo(path.posix.join(dir, e));
          if (x) return x;
        }
        return undefined;
      }
      const suyo = paquete.split('/').pop();
      if (!Object.keys(mapa).some((x) => `/${x}`.includes(`/${suyo}/`))) for (let d = aqui; ; d = path.posix.dirname(d)) {
        const m = leer(path.posix.join(d, 'package.json')).match(new RegExp(`"${literal(paquete)}"\\s*:\\s*"([^"]*)"`));
        if (m) return /^(?:workspace|file|link|portal):/.test(m[1]) ? undefined : null;
        if (d === '.' || d === '/') break;
      }
    }
    // Un alias de la raíz o un paquete sin nombre conocido: el único archivo que termina así, o el único cuya raíz contiene al que lo importa
    for (const sin of new Set([c, c.replace(/^[@~#$](?=[^/]+\/)/, '')].map((x) => x.replace(/\.[cm]?[jt]sx?$/, '')))) {
      const xs = [];
      for (const x of Object.keys(mapa)) {
        const i = `/${x}`.lastIndexOf(`/${sin}`);
        if (i >= 0 && /^(?:\/index)?\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/.test(`/${x}`.slice(i + 1 + sin.length))) xs.push([x, x.slice(0, i)]);
      }
      const suyos = xs.length > 1 ? xs.filter(([, d]) => `${aqui}/`.startsWith(d)) : xs;
      if (suyos.length === 1) return suyos[0][0];
    }
    if (/^(?:npm|jsr|https?|bun|cloudflare):/.test(ruta)) return null;
    return R.conPaquete && c === ruta && /^[@\w][^:]*$/.test(ruta) && !ruta.split('/').some((p) => nombresDe(mapa).has(p.replace(/^@|\.\w+$/g, ''))) ? null : undefined;
  };
  const out = buscar();
  R.vistas.set(k, out);
  return out;
}
/** Lo que un archivo de JavaScript trae de otro: [lista, ruta, ¿lo reexporta?]. import … from 'x' · export … from 'x' · const … = require('x') */
function importaDeJs(f, mapa, leer) {
  const R = rutasDe(mapa);
  if (R.traen.has(f)) return R.traen.get(f);
  const t = leer(f);
  const out = [];
  let fin = 0;
  // De la ruta hacia atrás, y solo hasta la anterior: así un archivo enorme se lee una vez
  for (const m of t.matchAll(/(?:\bfrom\s{0,20}|=\s{0,20}(?:await\s{1,20})?(?:require|import)\(\s{0,20})['"]([^'"\n]{1,300})['"]/g)) {
    let antes = t.slice(Math.max(fin, m.index - 6000), m.index);
    fin = m.index + m[0].length;
    if (m[0][0] === '=') {
      const x = antes.slice(-1500).match(/(?:\b(?:const|let|var)\s{1,20}|,\s{0,200})(\{[^{}]*\}|[\w$]{1,100})\s{0,20}$/);
      if (x) out.push([x[1], m[1], false]);
      continue;
    }
    antes = antes.slice(Math.max(antes.lastIndexOf("'"), antes.lastIndexOf('"'), antes.lastIndexOf(';')) + 1);
    let x = null;
    for (const y of antes.matchAll(/(?:^|[\n}])[ \t]{0,40}(import|export)\b/g)) x = y;
    if (x) out.push([antes.slice(x.index + x[0].length).trim(), m[1], x[1] === 'export']);
  }
  R.traen.set(f, out);
  return out;
}
/** Lo que un archivo de JavaScript exporta sin nombre: export default cobrar · module.exports = cobrar · module.exports = require('./caja'). */
const DEFECTO = /\bexport\s+default\s+(?:(?:async\s+)?function\s*\*?|(?:abstract\s+)?class)\s+([\w$]+)|\bexport\s+default\s+([\w$]+)\s*;?[ \t]*$|\bexport\s*\{[^{}]{0,2000}?([\w$]{1,100})\s+as\s+default\b|^\s*(?:exports\s*=\s*)?module\.exports\s*=\s*(?:exports\s*=\s*)?(?:(?:(?:async\s+)?function\s*\*?|class)\s+)?([\w$]+)\s*(?:;|$|(?=\([^)]*\)\s*\{)|(?=\{|extends\b))|\bmodule\.exports\s*=\s*require\(\s*['"]([^'"\n]+)['"]\s*\)\s*;?[ \t]*$|\bexport\s*\{\s*default\s*(?:,[^{}]*)?\}\s*from\s*['"]([^'"\n]+)['"]/m;
/** Lo que trae un archivo de Python: { sube, modulo, entero, lista, en }. `entero` es import x; `en`, la línea si está dentro de una función. */
function importaDePy(f, mapa, leer) {
  const R = rutasDe(mapa);
  if (R.traen.has(f)) return R.traen.get(f);
  const txt = leer(f);
  const out = [];
  let [linea, visto] = [1, 0];
  for (const m of txt.matchAll(/^[ \t]*from[ \t]+(\.{0,10})([\w.]{0,300})[ \t]+import[ \t]+(?:\(([^)]*)\)|([^\n]*))|^[ \t]*import[ \t]+([^\n]+)/gm)) {
    for (; visto < m.index; visto++) if (txt.charCodeAt(visto) === 10) linea++;
    const antes = /^[ \t]/.test(m[0]) ? txt.slice(txt.lastIndexOf('\n', Math.max(0, m.index - 2)) + 1, m.index) : '';
    out.push({
      sube: (m[1] || '').length,
      modulo: (m[2] || '').replace(/\./g, '/'),
      entero: m[5] !== undefined,
      lista: (m[3] || m[4] || m[5] || '').replace(/#.*/g, '').split(',').map((x) => x.trim().split(/\s+as\s+/)),
      en: /^[ \t]/.test(m[0]) && !/^[ \t]*(?:try|if|else|except)\b/.test(antes) ? linea : 0,
    });
  }
  R.traen.set(f, out);
  return out;
}
/** El archivo de un módulo de Python: "app/caja" → app/caja.py o app/caja/__init__.py. Si es `suelto`, el único del repo que termina así. */
function moduloPy(p, suelto, mapa) {
  const c = path.posix.normalize(p).replace(/^\.\//, '');
  if (!suelto) return ['.py', '.pyx', '/__init__.py', '/__init__.pyx'].map((e) => (c === '.' ? e.slice(1) : c + e)).find((x) => mapa[x]);
  const R = rutasDe(mapa);
  if (!R.modulos) {
    R.modulos = new Map(); // por su último nombre
    for (const f of Object.keys(mapa)) {
      const m = f.match(/^(.*?)(?:\/__init__)?\.pyx?$/);
      if (!m) continue;
      const n = path.posix.basename(m[1]);
      R.modulos.set(n, [...(R.modulos.get(n) || []), [`/${m[1]}`, f]]);
    }
  }
  const xs = (R.modulos.get(path.posix.basename(c)) || []).filter(([x]) => x.endsWith(`/${c}`));
  return xs.length === 1 ? xs[0][1] : undefined;
}
/**
 * En Python y JavaScript, el archivo del repo que define lo que aquí se llama `nombre`, siguiendo los que solo lo reexportan: "src/caja.js", o "src/caja.js|cobrar"
 * si allá se llama de otra forma. null si se importa de un paquete de fuera; undefined si no se sabe.
 */
function vieneDe(f, nombre, buscado, mapa, leer, aqui, saltos = 0, define = (x, y) => (mapa[x][1] || []).some((s) => s[0] === y)) {
  const py = /\.(pyx?|ipynb)$/.test(f);
  const txt = leer(f);
  let [de, suyo, fuera, defecto] = [undefined, nombre, false, false];
  let cosa = false; // en Python, lo que se importó es algo de un módulo, y no el módulo
  const todo = []; // from .http import * · export * from './cobro'
  if (py) {
    for (const { sube, modulo, entero, lista, en } of importaDePy(f, mapa, leer)) {
      const carpeta = sube ? path.posix.join(path.posix.dirname(f), ...Array(sube - 1).fill('..'), modulo) : modulo;
      const x = lista.find((y) => (y[1] || y[0]) === nombre);
      if (!x) {
        if (lista[0][0] === '*') todo.push(moduloPy(carpeta, !sube, mapa));
        continue;
      }
      if (en && !saltos && !(aqui && aqui[1] < en && aqui[7] >= en)) continue; // un import dentro de una función vale solo ahí
      de = entero ? moduloPy(x[0].replace(/\./g, '/'), true, mapa) : moduloPy(`${carpeta}/${x[0]}`, !sube, mapa);
      cosa = !de;
      if (!de && !entero) de = moduloPy(carpeta, !sube, mapa);
      const raiz = (entero ? x[0].replace(/\./g, '/') : modulo).split('/')[0];
      const R = rutasDe(mapa);
      if (!R.raices) R.raices = new Set(Object.keys(mapa).filter((y) => !PAGINA.test(y)).flatMap((y) => y.split('/').map((z) => z.replace(/\.pyx?$/, ''))));
      fuera = !de && !sube && !R.raices.has(raiz);
      suyo = x[0].split('.').pop();
    }
  } else if (txt.includes(nombre)) {
    const n = literal(nombre);
    const loNombra = new RegExp(`(?:([\\w$]+)\\s*(?:\\bas\\b|:)\\s*)?(?<![\\w$])${n}(?![\\w$])(?!\\s*(?:\\bas\\b|:))`);
    for (const [lista, ruta] of importaDeJs(f, mapa, leer)) {
      const x = lista.includes(nombre) && lista.match(loNombra);
      if (!x) continue;
      de = importado(f, ruta, mapa, leer);
      fuera = de === null;
      suyo = x[1] && x[1] !== 'default' ? x[1] : nombre;
      defecto = x[1] === 'default' || new RegExp(`^\\s*(?:type\\s+)?${n}\\s*(?:,|$)`).test(lista);
    }
  }
  if (fuera) return null;
  const otra = (x, n) => (x && x !== f ? (define(x, n) ? x : saltos < 4 ? vieneDe(x, n, n, mapa, leer, null, saltos + 1, define) : undefined) : undefined);
  if (!de) {
    if (!py) for (const [lista, ruta, exporta] of importaDeJs(f, mapa, leer)) if (exporta && lista === '*') todo.push(importado(f, ruta, mapa, leer));
    for (const x of saltos < 4 ? todo : []) {
      const y = otra(x, buscado);
      if (y) return y;
    }
    return undefined;
  }
  const espacio = nombre !== buscado && !py && de !== f && saltos < 4 && new RegExp(`\\*\\s*as\\s+${literal(suyo)}(?![\\w$])`);
  if (espacio && importaDeJs(de, mapa, leer).some(([lista]) => espacio.test(lista))) return vieneDe(de, suyo, buscado, mapa, leer, null, saltos + 1, define); // export * as viejo from './viejo/caja'
  if (define(de, buscado) && !(cosa && nombre !== buscado)) return de;
  if (nombre === buscado) {
    // import { cobrar as pagar }, o el nombre que cada uno le pone a lo que se exporta sin nombre
    if (defecto) {
      if (define(de, 'default')) return `${de}|default`;
      const m = leer(de).match(DEFECTO);
      if (!m) return undefined;
      if (m[5] || m[6]) {
        const x = importado(de, m[5] || m[6], mapa, leer);
        if (!x || saltos > 3) return x;
        if (define(x, 'default')) return `${x}|default`;
        const y = leer(x).match(DEFECTO);
        [de, suyo] = [x, y && (y[1] || y[2] || y[3] || y[4])];
      } else suyo = m[1] || m[2] || m[3] || m[4];
      if (!suyo) return undefined;
    }
    if (suyo !== nombre) {
      const y = define(de, suyo) ? de : otra(de, suyo);
      return y && !y.includes('|') ? `${y}|${suyo}` : y;
    }
  }
  if (nombre !== buscado && de !== f && saltos < 4) { // y si ese módulo también lo trajo de otro: from app import cobros, con from .servicios import cobros allá
    const x = vieneDe(de, suyo, buscado, mapa, leer, null, saltos + 1, define);
    if (x !== undefined || cosa) return x;
  }
  // Un índice que reexporta: from .http import cobrar · export { cobrar } from './cobro'
  return saltos < 4 && de !== f ? vieneDe(de, suyo === nombre || !define(de, suyo) ? buscado : suyo, buscado, mapa, leer, null, saltos + 1, define) : undefined;
}
/**
 * Los otros nombres con que se conoce una función o una clase: import { cobrar as pagar }, export { cobrar as pagar }, module.exports = cobrar. Cada uno es
 * "archivo|nombre", y "archivo|default" lo que ese archivo exporta sin nombre.
 */
function apodosDe(def, mapa, leer, paqueteDe, todas) {
  const ext = extDe(def.f);
  const js = EXT_JS.includes(ext);
  const py = /^(pyx?|ipynb)$/.test(ext);
  const out = new Set([`${def.f}|${def.n}`]);
  if (def.clase || def.local || !(js || py || /^(rs|kts?|scala|sc|php)$/.test(ext))) return out;
  const parientes = parientesDe(def.f);
  const archivos = Object.keys(mapa).filter((f) => parientes.has(extDe(f)));
  const cola = [...out];
  const agregar = (f, n) => {
    if (!n || out.has(`${f}|${n}`) || out.size > 60) return;
    out.add(`${f}|${n}`);
    cola.push(`${f}|${n}`);
  };
  for (const k of cola) {
    const [f, n] = k.split('|');
    const x = `(?<![\\w$.])${literal(n)}(?![\\w$])`;
    const txt = leer(f);
    if (n !== 'default' && (js || py)) for (const m of txt.matchAll(new RegExp(`^(?:export\\s+)?(?:(?:const|let|var)\\s+)?([\\w$]+)\\s*=\\s*${x}[ \\t]*;?[ \\t]*(?:(?:#|\\/\\/).*)?$`, 'gm'))) agregar(f, m[1]); // pagar = cobrar
    if (!js) {
      const renombra = new RegExp(`(?<![\\w$])${literal(n)}\\s*(?:\\bas\\b|=>)\\s*([\\w$]+)`, 'g');
      const iguales = todas.filter((d) => !d.clase);
      for (const g of archivos) if (leer(g).includes(n)) for (const m of leer(g).matchAll(renombra)) {
        const de = py || !traePorRuta(g, mapa, leer).some((y) => y.de === n && y.apodo === m[1]) ? [] : def.esClase ? [def] : origenPorRuta(g, '', n, iguales, mapa, leer, paqueteDe, m[1]);
        if (py ? vieneDe(g, m[1], m[1], mapa, leer, [0, 0, 0, 0, 0, 0, 0, 1e9]) === k : de === undefined ? iguales.length === 1 : de && de.length === 1 && de[0].f === def.f && de[0].l === def.l) agregar(g, m[1]);
      }
      continue;
    }
    if (n !== 'default') {
      for (const m of txt.matchAll(/\bexport\s*\{([^{}]*)\}(?!\s*from\b)|\bmodule\.exports\s*=\s*\{([^{}]*)\}/g)) {
        for (const a of (m[1] || '').matchAll(new RegExp(`${x}\\s+as\\s+([\\w$]+)`, 'g'))) agregar(f, a[1]);
        for (const a of (m[2] || '').matchAll(new RegExp(`([\\w$]+)\\s*:\\s*${x}\\s*(?=,|$)`, 'g'))) agregar(f, a[1]);
      }
      for (const m of txt.matchAll(new RegExp(`\\bexports\\.([\\w$]+)\\s*=\\s*${x}[ \\t]*;?[ \\t]*$`, 'gm'))) agregar(f, m[1]);
      const d = txt.match(DEFECTO);
      if (d && [d[1], d[2], d[3], d[4]].includes(n)) agregar(f, 'default');
    }
    const base = path.posix.basename(f).replace(/\.[^.]+$/, '');
    const clave = base === 'index' ? path.posix.basename(path.posix.dirname(f)).replace(/^(?:src|lib|\.)$/, '') : base;
    const lleva = new RegExp(`(?:^|[/#@~$])${literal(clave)}(?:\\.\\w+)?\\/?$|^[./]+$|\\/index(?:\\.\\w+)?$`);
    for (const g of archivos) {
      const t = g === f ? '' : leer(g);
      if (!t.includes(clave)) continue;
      for (const [lista, ruta, exporta] of importaDeJs(g, mapa, leer)) {
        if ((clave && !lleva.test(ruta)) || importado(g, ruta, mapa, leer) !== f) continue;
        for (const a of lista.matchAll(new RegExp(`${x}\\s*(?:\\bas\\b|:)\\s*([\\w$]+)`, 'g'))) agregar(g, a[1]);
        if (n !== 'default') {
          if (exporta && (lista === '*' || new RegExp(`${x}(?!\\s*as\\b)`).test(lista))) agregar(g, n); // un índice que lo reexporta
          continue;
        }
        agregar(g, exporta ? (/^\{[^}]*\bdefault\s*(?:,|\})/.test(lista) ? 'default' : '') : (lista.match(/^(?:type\s+)?([\w$]+)\s*(?:,|$)/) || [])[1]);
      }
      if (n === 'default' && new RegExp(`\\bmodule\\.exports\\s*=\\s*require\\(\\s*['"][^'"\\n]*['"]`).test(t) && importado(g, t.match(/\bmodule\.exports\s*=\s*require\(\s*['"]([^'"\n]*)['"]/)[1], mapa, leer) === f) agregar(g, 'default');
    }
  }
  return out;
}
// ─── De qué clase es cada cosa ───
// Sin instalar nada ni compilar: se sigue lo que el propio código declara. `x.cobrar()` es de Caja si x es una Caja, y hay que saber cuál si hay varias con ese nombre.
const JVM = /^(java|kts?|scala|sc|groovy|gradle)$/;
// Lo que envuelve a otro tipo sin cambiar cómo se usa, y lo que se saca de dentro de una lista o de un Optional
const ENVUELVE = /^(?:Mapped|Optional|Option|Maybe|Nullable|Lazy|Result|Promise|PromiseLike|Awaited|Awaitable|Coroutine|Future|FutureOr|CompletableFuture|CompletionStage|Deferred|Task|ValueTask|Mono|Box|Rc|Arc|Ref|RefMut|RefCell|Cell|Mutex|RwLock|Pin|Cow|unique_ptr|shared_ptr|weak_ptr|optional|reference_wrapper|Readonly|Partial|Required|NonNullable|Annotated|Final|ClassVar|Type|RefObject|MutableRefObject|ShallowRef|ComputedRef|StateFlow|MutableStateFlow|LiveData|MutableLiveData|MutableState|WritableSignal|Provider|Supplier|WeakReference|AtomicReference)$/;
// Lo que devuelve la misma lista, o su primer argumento tal cual
const MISMA_LISTA = /^(?:values|items|entries|entrySet|iter|iter_mut|into_iter|filter|filter_by|filterNot|filterNotNull|slice|concat|reverse|reversed|sort|sorted|sort_?by\w*|sorted(?:By|With)\w*|toSorted|order_?by\w*|thenby\w*|toList|to_list|toArray|to_a|toMutableList|stream|parallelStream|collect|copy|copied|cloned|clone|to_vec|asSequence|toSet|to_set|distinct\w*|unique|uniq|compact|take\w*|drop\w*|skip\w*|limit|offset|all|exclude|select_related|prefetch_related|includes?|joins|where\w*|with|elements|await|unwrap|asNoTracking|asEnumerable|asQueryable|peekable|rev|chain|plus|minus|append|query|latest|oldest|paginate|options|execute|scalars|fetch|list|asReversed|shuffled|lazy|enumerated?|withIndex|zipWithIndex|indexed|values_mut|into_values|orEmpty|asIterable)$/i;
// Dan otra lista, con lo que devuelve la lambda para cada uno
const CAMBIA_LISTA = /^(?:map|mapNotNull|compactMap|filter_map|flatMap|flat_map|select|selectMany|collect|mapTo\w*)$/i;
// Donde una lista se pide sin paréntesis: m.values, cajas.toList
const PROPIEDADES = /^(?:dart|kts?|swift|cs|scala|sc|rb|rake|cr)$/;
// Devuelven el mismo objeto: Caja().also { … }, caja.tap { … }
const DEVUELVE_EL_MISMO = /^(?:also|apply|takeIf|takeUnless|tap|freeze|dup)$/;
// max(cajas, key=…), next(iter(cajas)), random.choice(cajas): una de ellas
const DA_UNA = /^(?:max|min|next|choice)$/;
// static_cast<Caja*>(x)
const CONVIERTE = /^(?:(?:static|dynamic|reinterpret|const|down|polymorphic|gsl)_?(?:pointer_?)?_?cast|qobject_cast|dyn_cast|cast|bit_cast|any_cast|dynamic_pointer_cast|static_pointer_cast)$/;
const MISMO_VALOR = /^(?:list|tuple|set|sorted|reversed|frozenset|iter|enumerate|deque|copy|deepcopy|requireNonNull|checkNotNull|freeze|resolve|move|forward|make_shared|make_unique|spy|some|Some|Ok|Just|Optional|ofNullable|toRaw|structuredClone|cast)$/;
const SACA = /^(?:get|first\w*|last\w*|unwrap\w*|expect|next|pop\w*|poll\w*|peek\w*|orElse\w*|getOr\w+|getValue|get_?mut|value|lock|read|write|borrow|borrow_mut|as_?ref|as_?mut|join|result|at|shift|elementAt\w*|find|findFirst|findAny|findLast|find_by|single\w*|random|sample|choice|head\w*|nth|remove\w*|current|max(?:By\w*|OrNull)?|min(?:By\w*|OrNull)?|one\w*|scalar\w*|create\w*|get_object_or_404|load|upgrade|blockingGet|block|toBlocking)$/i;
// Lo que no pide paréntesis para sacar lo de dentro: cajas.first, ref.value, ref.current, opcion.get
const SACA_SIN = /^(?:first|last|single|head|value|current|get|firstOrNull|lastOrNull|element|Value|Result|wrappedValue)$/;
// Una lambda recibe el objeto entero, y no uno de sus elementos: caja.let { it.cobrar() }, promesa.then((caja) => …)
const DA_ENTERO = /^(?:let|also|takeIf|takeUnless|use|tap|then|thenAccept|thenApply|thenCompose|thenRun|yield_self|pipe|run|Dispatch|catchError)$/;
// contenedor.get(Caja), mock(Caja.class), inject<Caja>(): devuelven lo que se les pide
const DA_LO_PEDIDO = /^(?:get(?:Bean|Instance|Service|RequiredService|_instance|_service)?|resolve|inject|mock|spy|of|locate|locator|instance|instantiate|make|read(?:Value|_value|As|As\w*Async|FromJson\w*)?|from_?(?:json|str|value|slice|dict|reader)|deserialize(?:Object|Async)?|convert(?:Value)?|provide|lookup|useContext|make_?(?:shared|unique)|get_object_or_404|ForeignKey|OneToOneField|belongsTo|hasOne|morphOne|create_?(?:instance|mock|autospec))$/i;
// Guardan un valor y lo dan: useState(new Caja()), ref<Caja>()
const GUARDA = /^(?:useState|useRef|useMemo|ref|shallowRef|reactive|shallowReactive|signal|computed|writable|readable|mutableStateOf|remember|lazy|Lazy|of|just|Just|Some|Ok|completedFuture|supplyAsync)$/;
// session.query(Caja), select(Caja): muchas de ellas
const DA_VARIAS = /^(?:ManyToManyField|hasMany|belongsToMany|morphMany|query|select|scalars|findAll|getAll|listOf|mutableListOf|arrayListOf|setOf|asList|toList)$/i;
const PRIMITIVO = /^(?:string|str|bytes|bool|boolean|number|bigint|byte|sbyte|short|ushort|char|int\d*|uint\d*|long|ulong|float\d*|double|decimal|[iu](?:8|16|32|64|128|size)|f(?:32|64)|dict|frozenset)$/; // no son una clase del repo
const NO_ES_TIPO = /^(?:return|new|throw|else|case|goto|delete|typeof|await|yield|in|is|as|not|and|or|import|package|using|var|val|let|const|auto|final|static|def|fun|func|function|public|private|protected|internal|if|while|for|foreach|switch|match|when|do|try|catch|extends|implements|instanceof|of|from|with|mut|ref|out|echo|print|assert|default|self|this|super|class|interface|struct|enum|override|abstract|open|end|begin|then|local|my|our|use|namespace|end|elif|elsif|except|lambda|del|global|nonlocal|pass|raise|break|continue|export|async|virtual|inline|unsafe|type)$/;
/** "Optional[List[Caja]]" → { n: 'List', el: 'Caja' }: el nombre del tipo, de dónde viene (`tienda.Caja`) y de qué son sus elementos. */
function leerTipo(t, prof = 0, propias = null) {
  t = String(t || '').trim().replace(/^["']|["']$/g, '').replace(/^(?:(?:const|final|readonly|mut|ref|out|inout|struct|enum|class|typename|volatile|dyn|impl|some|any|chan|<-chan|lateinit)\s+|&+\s*|\*+\s*|'\w+\s+|\?(?=\w))+/, '');
  t = t.replace(/<\s*'\w+\s*(?:,\s*'\w+\s*)*>/g, '').replace(/([<,]\s*)'\w+\s*,\s*/g, '$1').replace(/(?<=[\w>\]])\s*\.\.\.$/, '[]'); // los tiempos de vida de Rust: Caja<'a, T>. Y Caja... de Java
  if (!t || prof > 4) return null;
  for (let k = 0; k < 4 && /\(\s*of\s/i.test(t); k++) t = t.replace(/\(\s*Of\s+([^()]*)\)/i, '<$1>'); // List(Of Caja), en VB
  t = t.replace(/^(Array|Hash|Set|Slice|Deque|StaticArray|Enumerable|Iterator|Indexable)\((.*)\)$/, '$1<$2>'); // Array(Caja), en Crystal
  const suelto = t.match(/^(?:packed\s+)?(?:array\s*(?:\[[^\]]*\]\s*)?|set\s+)of\s+(\S.*)$/i) || t.match(/^(.+?)\s+(?:list|seq|array)$/); // array of TCaja, en Pascal; caja list, en OCaml y F#
  if (suelto) return { n: '[]', q: '', el: suelto[1] };
  t = t.replace(/\s+(?:option|voption|ref)$/, '');
  let m = t.match(/^(?:\[[^\]]*\](?=[\w*[])|\.\.\.)\s*(.+)$/s) || t.match(/^map\[[^\]]*\](.+)$/s) || t.match(/^\[\s*(?:[^\[\]:]+:\s*)?([^\[\]]+)\]$/); // []Caja, map[string]Caja y [Caja]
  if (m) return { n: '[]', q: '', el: m[1] };
  if ((m = t.match(/^(.+?)\s*(?:\[\d*\])+$/s)) && !/[<|&]/.test(m[1])) return { n: '[]', q: '', el: m[1] };
  if (/\|/.test(t) && !/^[^<[(]*[<[(]/.test(t)) {
    const xs = t.split('|').map((x) => x.trim()).filter((x) => x && !/^(?:null|undefined|None|nil|false|true|void|string|number|boolean|bool|int|str|float|bytes|symbol|["'`].*|-?\d+)$/.test(x));
    return new Set(xs).size === 1 ? leerTipo(xs[0], prof + 1, propias) : null; // Caja | Cuenta: puede ser cualquiera
  }
  m = t.match(/^((?:[\p{L}_$][\p{L}\p{N}_$]*\s*(?:\.|::|\\)\s*)*)\\?([\p{L}_$][\p{L}\p{N}_$]*)\s*([<[])?/u);
  if (!m) return null;
  let el = '';
  if (m[3]) {
    const [abre, cierra] = [m[3], m[3] === '<' ? '>' : ']'];
    let n = 0;
    let desde = m[0].length;
    const partes = [];
    for (let i = m[0].length - 1; i < t.length; i++) {
      if (t[i] === abre || t[i] === '(') n++;
      else if ((t[i] === cierra || t[i] === ')') && !--n) {
        partes.push(t.slice(desde, i));
        break;
      } else if (t[i] === ',' && n === 1) {
        partes.push(t.slice(desde, i));
        desde = i + 1;
      }
    }
    if (ENVUELVE.test(m[2]) && !(propias && propias.has(m[2]))) return Object.assign(leerTipo(partes[0], prof + 1, propias) || {}, { envuelto: true });
    el = (partes[partes.length - 1] || '').trim();
  }
  return NO_ES_TIPO.test(m[2]) && !(el && m[2] === 'type') ? null : { n: m[2], q: m[1].replace(/\s*(?:\.|::|\\)\s*$/, '').replace(/::|\\/g, '.'), el };
}
/** Lo que lleva de un objeto a su miembro: punto en casi todos, -> en C, PHP y Perl (en los demás abre una lambda), : en Lua, $ en R, % en Fortran, # en OCaml. */
const uneDe = (() => {
  const de = (x) => ({ fin: new RegExp(`\\s*(?:${x})\\s*$`), inicio: new RegExp(`^\\s*(?:${x})(?!\\.)`) });
  const xs = { dart: { fin: /\s*(?:\?\.\.?|!\.|(?<!\.)\.\.?)\s*$/, inicio: /^\s*(?:\?\.\.?|\.\.?)(?!\.)/ }, flecha: de('\\?->|->|::|(?<!\\.)\\.'), php: de('\\?->|->|::'), lua: de(':|\\.'), r: de('\\$|@|:::?'), fortran: de('%'), ocaml: de('#|(?<!\\.)\\.'), sinDobles: de('\\?\\.|(?<!\\.)\\.'), comun: de('\\?\\.|!!\\.|&\\.|(?<!\\.)\\.|::') };
  return (ext) => (ext === 'dart' ? xs.dart : /^(?:php|phtml|pl|pm|t)$/.test(ext) ? xs.php : CON_FLECHA.test(ext) ? xs.flecha : /^(luau?|erl|hrl)$/.test(ext) ? xs.lua : ext === 'r' ? xs.r : /^f(90|95|03|08|or|77)?$/.test(ext) ? xs.fortran : /^mli?$/.test(ext) ? xs.ocaml : /^(?:fs[xi]?|scala|sc)$/.test(ext) ? xs.sinDobles : xs.comun); // en Scala y F#, a :: b junta listas
})();
/** El primer argumento de una llamada: hasta la primera coma que no está dentro de nada. */
function primero(t) {
  t = t.replace(/^\s*<[^<>]+>\s*/, '');
  for (let i = 0, n = 0; i < t.length && i < 2000; i++) {
    if ('([{'.includes(t[i]) || (t[i] === '<' && /\w/.test(t[i - 1] || ''))) n++;
    else if (')]}'.includes(t[i]) || (t[i] === '>' && n && !/[-=]/.test(t[i - 1]))) n--;
    else if (t[i] === ',' && n <= 0) return t.slice(0, i);
  }
  return t;
}
/** Lo que hay antes del punto en `a.b(…).c[0].cobrar(`, de izquierda a derecha: a, b llamada, c con índice. null si no se entiende. */
function cadena(t, sep) {
  const segs = [];
  let i = t.length;
  const atras = (re) => {
    const m = t.slice(Math.max(0, i - 160), i).match(re);
    if (m) i -= m[0].length;
    return m && m[0];
  };
  const pareja = { ')': '(', ']': '[', '}': '{', '>': '<' };
  const abre = () => {
    const c = t[i - 1];
    for (let j = i - 1, n = 0, tope = Math.max(0, i - 3000); j >= tope; j--) {
      if (t[j] === c && !(c === '>' && /[-=]/.test(t[j - 1] || ''))) n++;
      else if (t[j] === pareja[c] && !--n) return j;
    }
    return -1;
  };
  let tras = '';
  for (let vueltas = 0; vueltas < 30; vueltas++) {
    const s = { n: '' };
    let dentro = null;
    for (let k = 0; k < 6; k++) {
      atras(/\s*[!?]*\s*$/);
      const c = t[i - 1];
      if (c !== ')' && c !== ']' && c !== '}') break;
      const j = abre();
      if (j < 0) return null;
      if (c === ']') s.indice = (s.indice || 0) + 1;
      else {
        s.llama = true;
        if (c === '}') s.bloque = t.slice(j + 1, i - 1);
        dentro = c === ')' ? t.slice(j + 1, i - 1) : null;
        s.arg = dentro === null ? undefined : primero(dentro);
        s.args = dentro || '';
      }
      i = j;
    }
    if (t[i - 1] === '>' && !/[-=]/.test(t[i - 2] || '')) {
      const j = abre();
      if (j > 0 && /[\w$:]$/.test(t.slice(0, j))) {
        s.gen = t.slice(j + 1, i - 1);
        i = j;
      }
      atras(/::$/);
    }
    const id = (atras(/(?:(?:\\?\w+\\)+(?=\p{Lu})|\\(?=\p{Lu}))?[@$]*[\p{L}_$][\p{L}\p{N}_$]*$/u) || '').replace(/^\\/, '').replace(/\\/g, '.'); // new \App\Compras\Caja()
    if (!id || (dentro !== null && /^(?:if|while|for|switch|return|and|or|not|in|await|yield|when|match|catch|with|foreach|elif|unless|until|case)$/.test(id) && !/(?:\.|->|::)\s*$/.test(t.slice(Math.max(0, i - 40), i)))) { // consulta.with(…) sí es una llamada
      if (dentro === null) return null;
      if (id) i += id.length;
      s.expr = dentro; // (…).cobrar()
      s.llama = false;
    } else s.n = id;
    if (/::/.test(tras)) s.doble = true; // caja::nueva(): el nombre de una clase, aunque vaya en minúscula
    segs.unshift(s);
    const une = s.expr === undefined && atras(sep);
    tras = une || '';
    if (une && une.trim().endsWith('..')) s.cascada = true; // Caja()..cobrar(1)..total(): las dos se le piden a la caja
    if (!une) {
      const previo = t.slice(0, i);
      if (/\bnew\s+$/.test(previo)) segs[0].nuevo = true;
      segs.desde = i;
      return segs;
    }
  }
  return null;
}
/**
 * Lo que se sabe de los tipos de un repo: qué clases hay, de quién hereda cada una, qué declara devolver cada función y qué es cada variable.
 * Un tipo es { c: clase del repo } o { t: 'texto', f, l }, tal como se escribió y desde dónde. null: no se sabe.
 */
function tiposDe(mapa, leer, abierto) {
  const leerT = (x) => {
    const y = leerTipo(x, 0, clases);
    return y && y.n ? y : null;
  };
  const clases = new Map(); // nombre → sus definiciones
  const enArchivo = new Map(); // archivo → sus clases
  const fns = new Map(); // nombre → funciones y métodos con ese nombre
  const apodos = new Map(); // type A = B
  const suma = new Map(); // impl Trait for Caja, extension Caja: Protocolo
  const nombres = (t) => t.replace(/::/g, '.').replace(/\[[^\]]*\]?|<[^>]*>?/g, ' ').match(/[\p{L}_$][\p{L}\p{N}_$.\\]*/gu) || [];
  const OTRAS_CLASES = new Map([ // cómo escribe una clase cada uno de estos
    ['vb bas frm vbs', /\b(?:class|module|structure|interface|enum)\s+(\w+)(.*)$/i],
    ['pas pp dpr lpr inc', /^(?:type\s+)?(\w+)\s*(?:<[^>]*>)?\s*=\s*(?:packed\s+)?(?:class|record|interface|object)\b(.*)$/i],
    ['fs fsx fsi', /^type\s+(?:(?:private|internal|public)\s+)*(\w+)(.*)$/],
  ].flatMap(([xs, re]) => xs.split(' ').map((x) => [x, re])));
  const padresEn = (s, m, ext) => {
    if (/^(rb|rake|cr)$/.test(ext)) return [...s[6].matchAll(/^\s*<\s*([\w:]+)|\b(?:include|extend|prepend)\s+([A-Z][\w:]*)/g)].map((x) => (x[1] || x[2]).replace(/::/g, '.'));
    if (/^(pyx?|ipynb)$/.test(ext)) return nombres((s[6].match(/\(([^]*)$/) || [, ''])[1].replace(/\w+\s*=\s*\S+/g, ''));
    if (OTRAS_CLASES.has(ext)) return nombres(s[6]);
    // Lo que pide de sus genéricos, a quién delega y lo que deriva solo no son sus madres: where T : Base · by otra · derives Eq
    const dice = SIN_PARENTESIS(s[7] > s[1] ? s[6] : m[2]).split(/\b(?:where|derives)\b/)[0].replace(/\bby\s+[\w.]+/g, ' ');
    return nombres((dice.match(/(?:\bextends\b|\bimplements\b|\bwith\b|\bis\b|\bon\b|:|<(?=\s))(.*)$/) || [, ''])[1]).filter((x) => !/^(extends|implements|with|is|on|public|private|protected|virtual|where)$/.test(x)).map((x) => x.replace(/\\/g, '.'));
  };
  const DE_CPP = /^(?:cc|cpp|cxx|h|hh|hpp|hxx|ino|cu|cuh|mm)$/;
  const espacios = new Set(); // los namespace de C++: tienda::Caja no hace de tienda una clase
  for (const [f, [, sims]] of Object.entries(mapa)) if (DE_LLAVES.test(extDe(f))) for (const s of sims) if (/^(?:inline\s+)?namespace\s/.test(s[2])) for (const x of s[0].split('.')) espacios.add(x);
  const deClase = new Set(); // los símbolos que son una clase, y no una función con el mismo nombre
  const conFuncion = (sims, n, s) => sims.some((y) => y[0] === n && y !== s && !/\.prototype\b/.test(y[2])); // function Caja () {…} y después Caja.prototype.cobrar = …
  const internas = new Set(); // funciones escritas dentro de otra, que las devuelve: ven lo mismo que ella
  for (const [f, [, sims]] of Object.entries(mapa)) {
    const ext = extDe(f);
    const suyas = new Map();
    enArchivo.set(f, suyas);
    const poner = (n, completo, s, bases, virtual, objeto) => {
      const previa = suyas.get(completo);
      if (previa) {
        previa.fin = Math.max(previa.fin, s[7]);
        if (previa.virtual && !virtual) Object.assign(previa, { l: s[1], virtual });
        previa.bases.push(...bases);
        return previa;
      }
      const c = { f, n, completo, l: s[1], fin: s[7], bases, virtual, objeto, ext };
      suyas.set(completo, c);
      if (objeto) return c; // lo que devuelve una función no es una clase con nombre
      if (!clases.has(n)) clases.set(n, []);
      clases.get(n).push(c);
      return c;
    };
    const locales = new Set(); // funciones: lo que hay dentro no es de una clase
    const modulos = new Set();
    for (const s of sims) {
      if (!s[0]) continue;
      const n = s[0].split('.').pop();
      const impl = ext === 'rs' && s[2].match(/^(?:unsafe\s+)?impl\b.*?\b(\w+)(?:<.*>)?\s+for\s+&?(?:\w+::)*(\w+)/);
      if (impl) {
        if (!suma.has(impl[2])) suma.set(impl[2], []);
        suma.get(impl[2]).push([f, impl[1]]);
        continue;
      }
      const parte = /^(?:m|mm|h)$/.test(ext) && s[2].match(/^@interface\s+(\w+)\s*\(/);
      if (parte) {
        poner(parte[1], s[0], s, [], true);
        continue;
      }
      const paquete = /^(pl|pm|t)$/.test(ext) && s[2].match(/^package\s+([\w:]+)/);
      if (paquete) {
        poner(paquete[1].split('::').pop(), s[0], s, [...s[6].matchAll(/(?:\buse\s+(?:parent|base|[\w:]*\bBase)\b|\bextends\b|^\s*with\b|@ISA\s*=)[^'";]*?['"(]\s*([\w:]+)/g)].map((m) => m[1].split('::').pop()));
        continue;
      }
      const cabeza = DE_CPP.test(ext) ? s[2].replace(ATRIBUTOS_C, '$1 ') : s[2];
      const m = cabeza.match(/\b(?:class|interface|struct|trait|object|record|enum|contract|library|protocol|actor|mixin|extension)\s+(?:[\p{L}_$][\p{L}\p{N}_$]*::)*([\p{L}_$][\p{L}\p{N}_$]*)(.*)$/u) || (ext === 'go' && s[2].match(/^type\s+(\w+)(?!.*=)()/)) || (/^psm?1$/.test(ext) && s[2].match(/^class\s+(\w+)(.*)$/i)) || (OTRAS_CLASES.has(ext) && s[2].match(OTRAS_CLASES.get(ext)));
      if (m && m[1] === n && !/^\s*\(/.test(ext === 'go' || OTRAS_CLASES.has(ext) || /\b(?:class|record|contract)\s/.test(s[2]) ? '' : m[2])) {
        const agrega = ext === 'dart' && s[2].match(/^extension\s+(?:type\s+)?\w+(?:<[^{]*>)?\s+on\s+(\w+)/);
        if (agrega) suma.set(agrega[1], [...(suma.get(agrega[1]) || []), [f, n]]);
        poner(n, s[0], s, agrega ? [] : padresEn(s, m, ext));
        deClase.add(`${f}:${s[1]}`);
        continue;
      }
      const asignada = DE_JS.ext.split(' ').includes(ext) && s[2].match(/=\s*class\b(?:\s+(?!(?:extends|implements)\b)[\w$]+)?(.*)$/); // const Caja = class extends Base {
      if (asignada) {
        poner(n, s[0], s, padresEn(s, [, , asignada[1]], ext));
        deClase.add(`${f}:${s[1]}`);
        continue;
      }
      const apodo = s[2].match(/^(?:pub\s+|export\s+|declare\s+)*(?:type(?:alias)?|using)\s+(\w+)(?:<[^=]*>)?\s*=\s*(.*)$/);
      if (apodo && /^(?:[cm]?tsx?|vue|svelte|astro)$/.test(ext) && /^(?:\{|$)|[&|]\s*(?:\{|$)|^[\w$.<>, ]+&|^(?:Pick|Omit)</.test(apodo[2].trim())) {
        const suyos = [...apodo[2].replace(/\{.*$/, '').matchAll(/(?:^|&)\s*(?:(?:Pick|Omit|Partial|Required|Readonly)\s*<\s*)*([\w$.]+)/g)].map((x) => x[1]);
        poner(n, s[0], s, suyos.filter((x) => x !== n && !/^(?:Pick|Omit|Partial|Required|Readonly)$/.test(x)));
        deClase.add(`${f}:${s[1]}`);
        continue;
      }
      if (apodo) {
        if (!apodos.has(apodo[1])) apodos.set(apodo[1], []);
        apodos.get(apodo[1]).push({ t: apodo[2], f, l: s[1] });
        continue;
      }
      const deJs = DE_JS.ext.split(' ').includes(ext);
      if (deJs && /\.prototype\s*(?:=|,(?:\s*[\w$.]+\s*,)*)$/.test(s[2])) { // Caja.prototype = {
        poner(n, s[0], s, [], !conFuncion(sims, s[0], s)).proto = true;
        continue;
      }
      if (!/^(?:export\s+)?(?:declare\s+)?(?:namespace|module)\b|^(?:export\s+)?(?:const|let|var)\s+[\w$]+\s*(?::[^=]+)?=\s*(?:Object\.freeze\(\s*)?\{?\s*$/.test(s[2])) locales.add(s[0]);
      const arriba = s[0].split('.').slice(0, -1);
      if (MODULO.test(s[2]) && !/^(rb|rake|cr)$/.test(ext)) modulos.add(s[0]);
      let c = null;
      const puesto = deJs && arriba.length > 0 && /^(?:[\w$]+\.)+[\w$]+\s*=/.test(s[2]); // lo puesto en this, en la función o en su prototipo es de una clase
      const enFuncion = arriba.length && locales.has(arriba.join('.')) && deJs && !puesto;
      if (ext === 'go') c = (s[2].match(RECEPTOR_GO) || [])[1] || '';
      else if (/^kts?$/.test(ext)) c = ((s[2].match(RECEPTOR_KT) || [''])[1] || '').split('.').pop();
      if (!c && arriba.length && !modulos.has(arriba.join('.')) && !(espacios.has(arriba[arriba.length - 1]) && !suyas.has(arriba.join('.')))) {
        c = arriba[arriba.length - 1];
        const previa = suyas.get(arriba.join('.'));
        if (!previa || previa.virtual) {
          const suya = poner(c, arriba.join('.'), s, [], !(puesto && conFuncion(sims, arriba.join('.'), s)), enFuncion);
          if (puesto) suya.proto = true;
        }
        if (enFuncion && DE_DENTRO.test(s[2])) internas.add(`${f}:${s[1]}`);
      }
      if (!fns.has(n)) fns.set(n, []);
      const de = /^kts?$/.test(ext) && (s[2].match(RECEPTOR_KT) || [''])[1]; // fun Tipo.Armador.registro()
      fns.get(n).push({ f, s, n, clase: c || '', completo: s[0], ext, ...(de && de.includes('.') ? { de } : {}) });
    }
  }
  const una = (que) => {
    const v = new Map();
    return (k, ...a) => (v.has(k) ? v.get(k) : v.set(k, que(k, ...a)).get(k));
  };
  const cabecera = una((f) => leer(f).slice(0, 60000));
  const paqueteDe = una((f) => {
    const ext = extDe(f);
    if (ext === 'go') return path.posix.dirname(f);
    if (JVM.test(ext)) return (cabecera(f).match(/^\s*package\s+([\w.`]+)/m) || [, ''])[1].replace(/`/g, '');
    if (ext === 'cs') return (cabecera(f).match(/^\s*namespace\s+([\w.]+)/m) || [, ''])[1];
    if (ext === 'php') return (cabecera(f).match(/^\s*(?:<\?php\s+)?namespace\s+([\w\\]+)/m) || [, ''])[1].replace(/\\/g, '.');
    return '';
  });
  /** De varias, la que comparte más carpetas con este archivo. null si hay empate. */
  const cercana = (f, xs) => {
    if (xs.length < 2) return xs[0] || null;
    const a = f.split('/');
    const iguales = (x) => {
      const b = x.f.split('/');
      let n = 0;
      while (n < a.length - 1 && a[n] === b[n]) n++;
      return n;
    };
    const orden = xs.map((x) => [iguales(x), x]).sort((x, y) => y[0] - x[0]);
    return orden[0][0] > orden[1][0] || misma(orden[0][1], orden[1][1]) ? orden[0][1] : null;
  };
  const locales = new Map();
  const esLocal = (c) => {
    const k = `${c.f}|${c.n}`;
    if (!locales.has(k)) locales.set(k, new RegExp(`^\\s*local\\s+${literal(c.n)}\\b`, 'm').test(leer(c.f)));
    return locales.get(k);
  };
  /** Lo que devuelve un archivo de Lua: la tabla con sus funciones, que hace de clase. */
  const moduloLua = una((k) => {
    const [f, ruta] = k.split('|');
    const r = ruta.replace(/\.luau?$/, '').replace(/\./g, '/').replace(/^\/+/, '');
    const xs = Object.keys(mapa).filter((x) => /\.luau?$/.test(x) && [r, `${r}/init`].some((y) => `/${x.replace(/\.luau?$/, '')}`.endsWith(`/${y}`)));
    const g = cercana(f, xs.map((x) => ({ f: x, completo: x, ext: '' })));
    const m = g && [...leer(g.f).matchAll(/^return\s+(?:setmetatable\s*\(\s*)?(\w+)\s*(?:$|[,;)-])/gm)].pop();
    return (m && enArchivo.get(g.f).get(m[1])) || null;
  });
  /** En C++, de qué línea a qué línea va cada namespace de un archivo, tenga o no sangría: [desde, hasta, ['tienda', 'pagos']]. */
  const espaciosEn = una((f) => {
    const [out, pila] = [[], []];
    if (!espacios.size || !/\bnamespace\b/.test(leer(f))) return out;
    const x = abierto(f);
    let espera = null;
    for (let i = 0; i < x.lineas.length; i++) {
      if (x.tipo[i] & (COMENTA | DIRECTIVA) || !/[{};]|\bnamespace\b/.test(x.lineas[i])) continue;
      for (const m of codigoDe(x, i).matchAll(/(\busing\s+)?\bnamespace\b([\w:\s]*)|[{};]/g)) {
        if (m[0] === '{') {
          pila.push([i + 1, espera]);
          espera = null;
        } else if (m[0] === '}') {
          const p = pila.pop();
          if (p && p[1]) out.push([p[0], i + 1, p[1]]);
        } else if (m[0] === ';') espera = null;
        else if (!m[1]) espera = m[2].match(/\w+/g);
      }
    }
    for (const p of pila) if (p[1]) out.push([p[0], x.lineas.length, p[1]]);
    return out.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  });
  const espacioEn = (f, l) => espaciosEn(f).filter(([a, b]) => a <= l && b >= l).flatMap((x) => x[2]);
  /** Un nombre de C++, separado en su namespace y su clase: { esp: ['tienda'], corto: 'Caja' }. El namespace lo dicen las llaves que lo envuelven o el propio nombre. */
  const separar = (completo, f, l) => {
    const xs = completo.split('.');
    let k = 0;
    while (k < xs.length - 1 && espacios.has(xs[k])) k++;
    const [dentro, dicho] = [espacioEn(f, l), xs.slice(0, k)];
    return { esp: k && dentro.slice(-k).join('.') === dicho.join('.') ? dentro : [...dentro, ...dicho], corto: xs.slice(k).join('.') };
  };
  const partesDe = (c) => c.partido || (c.partido = separar(c.completo, c.f, c.l));
  /** FMT_BEGIN_NAMESPACE: el archivo está en un namespace que no se ve cuál es. */
  const porMacro = una((f) => /^[ \t]*[A-Z][A-Z0-9_]*NAMESPACE/m.test(leer(f)));
  /** Lo que un archivo de C++ abre: using namespace tienda; */
  const usados = una((f) => [...cabecera(f).matchAll(/^\s*using\s+namespace\s+([\w:]+)/gm)].map((m) => m[1].replace(/::/g, '.')));
  const mismoEspacio = (a, b) => {
    const [x, y] = [partesDe(a), partesDe(b)];
    if (x.corto !== y.corto) return false;
    const [p, q] = [x.esp.join('.'), y.esp.join('.')];
    if (p === q || (p && q)) return p === q || `.${p}`.endsWith(`.${q}`) || `.${q}`.endsWith(`.${p}`);
    const [sin, con] = p ? [b, p] : [a, q]; // int Caja::cobrar() en un .cpp que dice using namespace tienda
    return Boolean(sin.virtual) && (!usados(sin.f).length || usados(sin.f).some((u) => `.${con}`.endsWith(`.${u}`)));
  };
  // En estos una clase se puede abrir otra vez en otro archivo. En Rust y C++ solo se le agregan métodos: declararla dos veces es hacer dos
  const misma = (a, b) => a === b || Boolean(a && b && a.n === b.n && (DE_CPP.test(a.ext) && DE_CPP.test(b.ext) ? mismoEspacio(a, b) : a.completo === b.completo) && !(a.f !== b.f && ((/^luau?$/.test(a.ext) && (esLocal(a) || esLocal(b))) || (/^(rs|cc|cpp|cxx|h|hh|hpp|hxx)$/.test(a.ext) && !a.virtual && !b.virtual))) && (a.f === b.f || /^(rb|rake|cr|swift|cs|rs|cc|cpp|cxx|h|hh|hpp|hxx|m|mm|jl|lua)$/.test(a.ext) && paqueteDe(a.f) === paqueteDe(b.f)));
  /** El directorio del repo del que viene un paquete de Go con ese nombre. undefined: es de fuera. */
  const carpetaGo = una((k) => {
    const [f, q] = k.split('|');
    const m = cabecera(f).match(new RegExp(`(?:^|[\\s(])${literal(q)}\\s+"([^"\\n]+)"`, 'm')) || cabecera(f).match(new RegExp(`"((?:[^"\\n]*\\/)?${literal(q)}(?:\\/v\\d+)?)"`)) || cabecera(f).match(new RegExp(`"([^"\\n]*\\/(?:go-)?${literal(q)}(?:-go|\\.go)?(?:\\/v\\d+)?)"`));
    if (!m) return null;
    const modulos = gomods();
    for (const [dir, mod] of modulos) if (m[1] === mod || m[1].startsWith(`${mod}/`)) return path.posix.join(dir, m[1].slice(mod.length + 1)) || '.';
    if (modulos.some(([dir, mod]) => mod === 'std' && deGo.has(path.posix.join(dir, m[1])))) return m[1]; // la biblioteca estándar no se nombra a sí misma
    if (modulos.length) return undefined;
    // Sin go.mod: la carpeta que termina como la ruta
    for (let r = m[1]; r; r = r.includes('/') ? r.slice(r.indexOf('/') + 1) : '') {
      const xs = [...deGo].filter((d) => d === r || d.endsWith(`/${r}`));
      if (xs.length) return xs.length === 1 ? xs[0] : null;
    }
    return /^[^/]*\./.test(m[1]) ? null : undefined; // github.com/… puede ser este mismo repo
  });
  let mods = null;
  const deGo = new Set(); // las carpetas con código de Go
  const gomods = () => {
    if (mods) return mods;
    mods = [];
    const dirs = new Set(['.']);
    for (const f of Object.keys(mapa)) if (/\.go$/.test(f)) deGo.add(path.posix.dirname(f));
    for (const f of Object.keys(mapa)) if (/\.go$/.test(f)) for (let d = path.posix.dirname(f); !dirs.has(d); d = path.posix.dirname(d)) dirs.add(d);
    for (const d of dirs) {
      const m = leer(d === '.' ? 'go.mod' : `${d}/go.mod`).match(/^module\s+(\S+)/m);
      if (m) mods.push([d, m[1]]);
    }
    return mods.sort((a, b) => b[1].length - a[1].length);
  };
  /** La clase del repo que en este sitio se llama así. undefined: ninguna, o viene de fuera. null: hay varias y no se sabe cuál. */
  const cual = new Map();
  /** Las clases escritas dentro de una función: se buscan la primera vez que se pregunta por su archivo. */
  const metidas = una((f) => {
    if (!mapa[f] || !CLASE_METIDA.test(leer(f))) return [];
    const x = abierto(f);
    return clasesMetidas(x, mapa[f][1]).map((m) => {
      const c = { f, n: m.n, completo: m.completo, l: m.l, fin: m.fin, bases: padresEn([m.completo, m.l, m.firma, '', '', 0, m.bases, m.fin], ['', m.n, m.bases], x.ext), virtual: false, ext: x.ext, ve: m.ve };
      enArchivo.get(f).set(m.completo, c);
      for (const y of m.metodos) {
        if (!fns.has(y.n)) fns.set(y.n, []);
        fns.get(y.n).push({ f, s: [`${m.completo}.${y.n}`, y.l, y.firma, '', '', 0, '', y.fin], n: y.n, clase: m.n, completo: `${m.completo}.${y.n}`, ext: x.ext });
      }
      return c;
    });
  });
  /** El namespace desde el que se mira una línea: el que la envuelve, y el de void tienda::Local::abrir() { … }. */
  const espacioDesde = (f, l) => {
    if (!espacios.size || !l) return [];
    const s = simbolo(f, l);
    return s ? separar(`${s[0]}.`, f, l).esp : espacioEn(f, l);
  };
  const claseEn = (f, nombre, l = 0, prof = 0) => {
    const local = l && metidas(f).filter((c) => c.n === nombre && c.ve[0] <= l && c.ve[1] >= l).pop();
    if (local) return local;
    const dentro = clasesEn(f, l).map((c) => c.completo).join(',');
    const k = `${f}|${nombre}|${dentro}${DE_CPP.test(extDe(f)) ? `|${espacioDesde(f, l).join('.')}` : ''}`;
    if (!cual.has(k)) cual.set(k, buscarClase(f, nombre, l, prof));
    return cual.get(k);
  };
  /** De varias de Rust, las del módulo que dice la ruta: mientras más de ella calce, mejor. */
  const deModulo = (f, ruta, xs) => {
    const partes = ruta.filter((p) => p && !/^(?:crate|self|super)$/.test(p));
    for (let k = 0; k < partes.length; k++) {
      const re = new RegExp(`(?:^|/)${partes.slice(k).map(literal).join('/')}(?:\\.rs|/)`);
      const ys = xs.filter((c) => re.test(c.f));
      if (ys.length) return cercana(f, ys);
    }
    return undefined;
  };
  const buscarClase = (f, nombre, l, prof) => {
    const partes = nombre.split('.').filter(Boolean);
    const n = partes.pop();
    const ext = extDe(f);
    const fam = parientesDe(f);
    let xs = (clases.get(n) || []).filter((c) => fam.has(c.ext));
    if (xs.some((c) => !c.virtual)) xs = xs.filter((c) => !c.virtual); // la clase, no el archivo que le define métodos aparte
    if (EXT_GENERAL.test(f) && !/\.gd$/.test(f) && !partes.length && prof < 4 && apodada(f, n)) {
      const de = vieneDe(f, n, n, mapa, leer, null); // import { Caja as C } from './caja' · import C from './caja'
      if (de === null) return undefined;
      const [g, o] = (de || '').split('|');
      if (o) return (clases.get(o) || []).find((c) => c.f === g);
    } else if (!xs.length && !partes.length && prof < 4) {
      const m = cabecera(f).match(new RegExp(`^\\s*(?:pub\\s+)?(?:use|import|using)\\b([^;\\n]*?)(?:(?<![\\w$.:\\\\])([\\w$.:\\\\]+)\\s*(?:\\bas\\b|=>)\\s*${n}(?![\\w$])|(?<![\\w$.])${n}\\s*=\\s*([\\w.:]+))`, 'm')); // use caja::Caja as C;
      const grupo = m && m[2] && (m[1].match(/([\w.:\\]+?)[.:\\]*\{[^}]*$/) || [])[1]; // use App\Compras\{Caja as Compra};
      const ruta = m ? [grupo, m[2] || m[3]].filter(Boolean).join('.').replace(/\\|::/g, '.').replace(/^\.+/, '') : '';
      if (m && clases.has(ruta.split('.').pop()) && ruta !== n) return claseEn(f, ruta, l, prof + 1);
    }
    if (!xs.length) {
      const a = (apodos.get(n) || []).filter((x) => fam.has(extDe(x.f)));
      const t = a.length && prof < 4 ? leerT((a.find((x) => x.f === f) || a[0]).t) : null;
      return t ? claseEn(a[0].f, t.q ? `${t.q}.${t.n}` : t.n, a[0].l, prof + 1) : undefined;
    }
    if (DE_CPP.test(ext) && espacios.size && xs.length) {
      const alias = partes.length && cabecera(f).match(new RegExp(`\\bnamespace\\s+${literal(partes[0])}\\s*=\\s*([\\w:]+)\\s*;`)); // namespace t = tienda;
      const pedida = [...(alias ? alias[1].split('::').filter(Boolean).concat(partes.slice(1)) : partes), n].join('.');
      const entero = (c) => [...partesDe(c).esp, partesDe(c).corto].join('.');
      const desde = espacioDesde(f, l);
      for (let k = desde.length; k >= 0; k--) { // de dentro afuera, como lo busca el compilador
        const ys = xs.filter((c) => entero(c) === [...desde.slice(0, k), pedida].join('.'));
        if (ys.length) return cercana(f, ys);
      }
      const abre = xs.filter((c) => usados(f).some((u) => entero(c).endsWith(`${u}.${pedida}`)) || new RegExp(`^\\s*using\\s+(?:::)?${literal(entero(c).replace(/\./g, '::'))}\\s*;`, 'm').test(cabecera(f)));
      if (abre.length) return cercana(f, abre);
      if (partes.length) {
        const ys = xs.filter((c) => `.${entero(c)}`.endsWith(`.${pedida}`));
        if (ys.length) return cercana(f, ys);
        const tapadas = partes[0] === 'std' ? [] : xs.filter((c) => porMacro(c.f) && `.${pedida}`.endsWith(`.${entero(c)}`));
        return tapadas.length ? cercana(f, tapadas) : undefined;
      }
    }
    if (partes.length) {
      if (ext === 'go') {
        const dir = carpetaGo(`${f}|${partes[0]}`);
        return dir === undefined ? undefined : cercana(f, dir === null ? xs : xs.filter((c) => path.posix.dirname(c.f) === dir)) || undefined;
      }
      const madre = prof < 4 && !(partes.length === 1 && EXT_GENERAL.test(f) && esModulo(partes[0], f)) ? claseEn(f, partes.join('.'), l, prof + 1) : null; // import caja: en caja.caja, lo primero es el módulo
      const suya = madre && xs.find((c) => c.completo === `${madre.completo}.${n}` && (c.f === madre.f || misma(claseDe(c), madre)));
      if (suya) return suya;
      const completos = xs.filter((c) => `.${paqueteDe(c.f)}.${c.completo}`.endsWith(`.${partes.join('.')}.${n}`) || c.completo.endsWith(`${partes.join('.')}.${n}`));
      if (completos.length) return cercana(f, completos);
      if (madre || JVM.test(ext)) return undefined;
      if (EXT_GENERAL.test(f) && !/\.gd$/.test(f)) { // import * as viejo from './viejo/caja' · from app import caja: viejo.Caja y caja.Caja
        const de = (partes.length > 1 && vieneDe(f, partes.join('.'), n, mapa, leer, null)) || vieneDe(f, partes[0], n, mapa, leer, null);
        if (de === null) return undefined;
        const [g, o] = (de || '').split('|');
        const suya = g && (clases.get(o || n) || []).find((c) => c.f === g);
        if (suya) return suya;
      } else if (ext === 'rs') { // crate::compras::Caja
        const suya = deModulo(f, partes, xs);
        if (suya !== undefined) return suya;
      }
    }
    // Lo que se ve desde aquí sin decir nada más: lo que lo envuelve, de dentro afuera, y su archivo
    const suyas = xs.filter((c) => c.f === f);
    if (suyas.length) {
      const visibles = suyas.filter((c) => {
        const en = claseDe(c);
        return !en || (en.l <= l && en.fin >= l);
      });
      if (visibles.length) return visibles.sort((a, b) => b.completo.length - a.completo.length)[0];
    }
    if (JVM.test(ext)) {
      const txt = cabecera(f);
      const m = txt.match(new RegExp(`^\\s*import\\s+(?:static\\s+)?([\\w.]+)\\.(?:${n}\\b|\\{[^}\\n]*\\b${n}\\b[^}\\n]*\\})`, 'm'));
      const id = (c) => [paqueteDe(c.f), c.completo].filter(Boolean).join('.');
      if (m) return cercana(f, xs.filter((c) => id(c) === `${m[1]}.${n}`)) || (xs.some((c) => id(c) === `${m[1]}.${n}`) ? null : undefined);
      const alto = xs.filter((c) => !c.completo.includes('.'));
      const vecinas = alto.filter((c) => paqueteDe(c.f) === paqueteDe(f));
      if (vecinas.length) return cercana(f, vecinas);
      const abiertas = xs.filter((c) => new RegExp(`^\\s*import\\s+(?:static\\s+)?${literal(id(c).split('.').slice(0, -1).join('.'))}\\.[*_]`, 'm').test(txt));
      if (abiertas.length) return cercana(f, abiertas);
      const juntas = alto.filter((c) => path.posix.dirname(c.f) === path.posix.dirname(f)); // no la importa y está en su carpeta: el paquete mal puesto
      return /^(scala|sc|groovy|gradle)$/.test(ext) ? cercana(f, xs) : cercana(f, juntas) || undefined;
    }
    if (ext === 'go') return cercana(f, xs.filter((c) => path.posix.dirname(c.f) === path.posix.dirname(f))) || undefined;
    if (ext === 'php') {
      const m = cabecera(f).match(new RegExp(`^\\s*use\\s+\\\\?([\\w\\\\]+?)\\\\(?:(\\w+)\\s+as\\s+${n}|${n}|\\{[^}]*\\b${n}\\b[^}]*\\})\\s*[;,]`, 'm'));
      const p = m ? m[1].replace(/\\/g, '.') : paqueteDe(f);
      const ys = xs.filter((c) => paqueteDe(c.f) === p);
      return ys.length ? cercana(f, ys) : m || xs.length > 1 ? undefined : xs[0];
    }
    if (ext === 'cs') {
      const mio = paqueteDe(f);
      const usa = new Set([...cabecera(f).matchAll(/^\s*(?:global\s+)?using\s+([\w.]+)\s*;/gm)].map((m) => m[1]));
      const ve = xs.filter((c) => { const p = paqueteDe(c.f); return !p || mio === p || mio.startsWith(`${p}.`) || usa.has(p); });
      return ve.length ? cercana(f, ve) : cercana(f, xs);
    }
    if (EXT_GENERAL.test(f) && !/\.gd$/.test(f)) {
      const de = vieneDe(f, n, n, mapa, leer, null);
      if (de === null) return undefined;
      if (de) return xs.find((c) => c.f === de) || cercana(f, xs);
      return xs.length === 1 ? xs[0] : cercana(f, xs);
    }
    if (xs.length === 1) return xs[0];
    if (ext === 'rs') {
      const m = traePorRuta(f, mapa, leer).find((x) => !x.todo && !x.apodo && x.ruta[x.ruta.length - 1] === n);
      const suya = m && m.ruta.length > 1 ? deModulo(f, m.ruta.slice(0, -1), xs) : undefined;
      if (suya !== undefined) return suya;
    }
    const incluye = xs.filter((c) => new RegExp(`\\b(?:include|import|require|part)\\b[^\\n]*\\b${literal(path.posix.basename(c.f))}`).test(cabecera(f)));
    return cercana(f, incluye.length ? incluye : xs);
  };
  /** ¿Puede ser un nombre que este archivo le puso a otra cosa al importarla? */
  const apodada = (f, n) => new RegExp(`(?:\\bas\\s+|[{,]\\s*[\\w$]+\\s*:\\s*|\\bimport\\s+(?:type\\s+)?|\\b(?:const|let|var)\\s+)${literal(n)}(?![\\w$])`).test(cabecera(f));
  /** Cómo se busca una clase que solo se conoce por sus métodos: en C++, con su namespace. */
  const nombreDeClase = (c) => (DE_CPP.test(c.ext) && espacios.size ? [...partesDe(c).esp, partesDe(c).corto].join('.') : c.n);
  /** La clase que contiene a esta, si la hay. */
  const claseDe = (c) => (c.completo.includes('.') ? (enArchivo.get(c.f) || new Map()).get(c.completo.split('.').slice(0, -1).join('.')) || null : null);
  /** Las clases que envuelven una línea, de dentro afuera. En Go y en C++ también la del receptor. */
  const simbolo = (f, l) => (mapa[f][1] || []).filter((s) => s[0] && s[1] <= l && s[7] >= l && !internas.has(`${f}:${s[1]}`)).pop();
  /** ¿Se declara fuera de toda función? const caja = new Caja({ …, en varias líneas, es a la vez un símbolo del mapa. */
  const arribaDelTodo = (f, j, r) => ((s) => !s || (s[1] === j + 1 && s[0] === r))(simbolo(f, j + 1));
  const envuelven = new Map();
  const clasesEn = (f, l) => {
    const s = l && mapa[f] && simbolo(f, l);
    if (!s) return [];
    const metida = metidas(f).filter((c) => c.l <= l && c.fin >= l).reverse();
    const k = `${f}|${s[1]}|${s[0]}|${metida.length ? metida[0].l : ''}`;
    if (envuelven.has(k)) return envuelven.get(k);
    envuelven.set(k, []);
    const out = metida;
    const receptor = /\.go$/.test(f) ? (s[2].match(RECEPTOR_GO) || [])[1] : /\.kts?$/.test(f) ? (s[2].match(RECEPTOR_KT) || [])[1] : '';
    if (receptor) {
      const c = claseEn(f, receptor, 0);
      if (c) out.push(c);
    }
    const partes = /\.go$/.test(f) ? [] : s[0].split('.');
    for (let i = partes.length; i > 0; i--) {
      const c = enArchivo.get(f).get(partes.slice(0, i).join('.'));
      if (!c || (c.objeto && i === partes.length)) continue; // en la función que arma un objeto, this todavía no es ese objeto
      const real = c.virtual && (c.proto || !/\.(js|jsx|mjs|cjs|ts|tsx|mts|cts|lua)$/.test(f)) ? claseEn(f, nombreDeClase(c), 0) || c : c; // void Caja::cobrar() vive en el .cpp y su clase en el .h
      if (!out.some((x) => misma(x, real))) out.push(real);
    }
    envuelven.set(k, out);
    return out;
  };
  /** De quién dice heredar esta parte de una clase. */
  const propios = (c) => {
    if (c.propios) return c.propios;
    c.propios = [];
    const bases = [...c.bases];
    if (c.ext === 'go') {
      const x = leer(c.f).split(/\r?\n/).slice(c.l, c.fin);
      for (const l of x) {
        const m = l.match(/^\s+\*?((?:\w+\.)?\w+)\s*(?:`[^`]*`)?\s*(?:\/\/.*)?$/);
        if (m) bases.push(m[1]);
      }
    } else if (c.ext === 'php') for (const m of leer(c.f).split(/\r?\n/).slice(c.l, c.fin).join('\n').matchAll(/^\s+use\s+([\w\\, ]+)[;{]/gm)) bases.push(...m[1].split(',').map((x) => x.trim().replace(/\\/g, '.')));
    if (/^luau?$/.test(c.ext) && /\b(?:setmetatable|extend|subclass)\b/.test(leer(c.f))) { // local Hija = setmetatable({}, { __index = Madre }) · local Hija = Madre:extend()
      const n = literal(c.n);
      const re = new RegExp(`^[ \\t]*(?:local\\s+)?(?:(?:${n}\\s*=\\s*setmetatable\\s*\\(\\s*\\{[^{}]*\\}\\s*,|setmetatable\\s*\\(\\s*${n}\\s*,)\\s*(?:\\{[^{}]*?\\b__index\\s*=\\s*)?([\\w.]+)|${n}\\s*=\\s*([\\w.]+)[:.](?:extend|subclass)\\s*\\()`, 'gm');
      for (const m of leer(c.f).matchAll(re)) {
        const b = m[1] || m[2];
        const p = b === c.n || b === 'self' ? c : claseEn(c.f, b, c.l) || claseDelTipo(tipoDe(b, c.f, leer(c.f).slice(0, m.index).split('\n').length - 1));
        if (p !== c) c.propios.push(p || { fuera: b.split('.').pop(), duda: true });
      }
    }
    if (c.proto) { // util.inherits(Hija, Madre) · Hija.prototype = Object.create(Madre.prototype)
      const n = literal(c.n);
      for (const m of leer(c.f).matchAll(new RegExp(`(?:\\b(?:inherits?|__extends)\\s*\\(\\s*${n}\\s*,\\s*|\\b${n}\\.prototype\\s*=\\s*(?:[\\w$.]+\\s*=\\s*)*(?:Object\\.create\\s*\\(\\s*|new\\s+)|\\bsetPrototypeOf\\s*\\(\\s*${n}\\.prototype\\s*,\\s*|\\b${n}\\.prototype\\.__proto__\\s*=\\s*)([\\w$.]+)`, 'g'))) if (m[1] !== 'null') bases.push(m[1].replace(/\.prototype$/, ''));
    }
    for (const [f, t] of suma.get(c.n) || []) if (/^(rs|dart)$/.test(c.ext) && misma(claseEn(f, c.n, 0) || c, c)) bases.push(t);
    for (const b of new Set(bases)) {
      const p = claseEn(c.f, b, c.l);
      if (p === c && b.includes('.')) c.propios.push({ fuera: b.split('.').pop(), duda: true }); // class Caso(otra.Caso): no se halló cuál
      else if (p !== c && /[^.]$/.test(b)) c.propios.push(p || { fuera: b.split('.').pop(), duda: p === null });
    }
    return c.propios;
  };
  /** Sus padres: clases del repo, o { fuera: nombre }. Si se abre en varios archivos, los que dice cada parte. */
  const padres = (c) => {
    if (c.padres) return c.padres;
    const partes = /^(rb|rake|cr|swift|cs)$/.test(c.ext) ? (clases.get(c.n) || []).filter((o) => o !== c && misma(o, c)) : [];
    return (c.padres = [...new Set([c, ...partes].flatMap(propios))]);
  };
  const linaje = (c) => {
    if (c.linaje) return c.linaje;
    const out = [c];
    for (let i = 0; i < out.length && out.length < 200; i++) if (!out[i].fuera) for (const p of padres(out[i])) if (!out.some((x) => (p.fuera ? x.fuera === p.fuera : !x.fuera && misma(x, p)))) out.push(p);
    return (c.linaje = out);
  };
  /** ¿a hereda de b, o la cumple? */
  const hereda = (a, b) => linaje(a).slice(1).some((x) => !x.fuera && misma(x, b));
  const duena = una((k, x) => {
    if (!x.clase) return null;
    const propia = enArchivo.get(x.f).get(x.completo.split('.').slice(0, -1).join('.'));
    if (propia && !propia.virtual) return propia;
    return claseEn(x.f, propia ? nombreDeClase(propia) : x.de || x.clase, 0) || propia || null;
  });
  const claseDeFn = (x) => duena(`${x.f}|${x.completo}|${x.clase}|${x.s[1]}`, x);
  /** Los otros nombres de sus métodos: Caja.prototype.pagar = Caja.prototype.cobrar · alias_method :pagar, :cobrar · pagar = cobrar, en una clase de Python. */
  const otrosNombres = una((k, c) => {
    const re = /^(?:rb|rake|cr)$/.test(c.ext)
      ? /^[ \t]*alias(?:_method)?[ \t(]+:?(\w+[?!]?)[ \t]*,?[ \t]+:?(\w+[?!]?)/gm
      : /^(?:pyx?|ipynb)$/.test(c.ext)
        ? /^[ \t]+([a-z]\w*)[ \t]*=[ \t]*([a-z]\w*)[ \t]*(?:#.*)?$/gm
        : /^[cm]?[jt]sx?$/.test(c.ext) && new RegExp(`^[ \\t]*${literal(c.n)}\\.prototype\\.([\\w$]+)[ \\t]*=[ \\t]*(?:[\\w$]+\\.prototype\\.[\\w$]+[ \\t]*=[ \\t]*)*${literal(c.n)}\\.prototype\\.([\\w$]+)[ \\t]*;?[ \\t]*$`, 'gm');
    const txt = re ? leer(c.f) : '';
    if (!re || (!txt.includes('alias') && !/^pyx?$/.test(c.ext) && !txt.includes('.prototype.'))) return new Map();
    const dentro = /^(?:pyx?|ipynb|rb|rake|cr)$/.test(c.ext) ? abierto(c.f).lineas.slice(c.l, c.fin).join('\n') : txt;
    const out = new Map([...dentro.matchAll(re)].map((m) => [m[1], m[2]]));
    const p = `${literal(c.n)}\\.prototype\\.`;
    if (c.proto) for (const m of txt.matchAll(new RegExp(`^[ \\t]*${p}([\\w$]+)((?:[ \\t]*=[ \\t]*${p}[\\w$]+)+)[ \\t]*=[ \\t]*(?:async\\b|function\\b|\\(|\\w+[ \\t]*=>)`, 'gm'))) for (const y of m[2].match(/[\w$]+(?=[ \t]*(?:=|$))/g)) out.set(y, m[1]); // Caja.prototype.dar = Caja.prototype.recibir = function
    return out;
  });
  /** El método n que tiene un objeto de la clase c: el suyo o el del padre más cercano. */
  const metodoDe = (c, n, conAlias = true) => {
    const xs = (fns.get(n) || []).filter((x) => x.clase);
    if (!xs.length && !conAlias) return null;
    for (const x of linaje(c)) {
      if (x.fuera) continue;
      const m = xs.find((y) => y.clase === x.n && misma(claseDeFn(y), x));
      if (m) return m;
      const otro = conAlias && otrosNombres(`${x.f}|${x.completo}|${x.l}`, x).get(n);
      const suyo = otro && otro !== n && metodoDe(c, otro, false);
      if (suyo) return suyo;
    }
    return null;
  };
  /** Lo último que se dice de una variable antes de una línea: su tipo, de dónde sale su valor o la lista que recorre. */
  const reglas = una((k) => {
    const [r, ext] = k.split('|');
    const n = literal(r);
    const x = `(?<![${LETRAS}$.])(?:(?:self|this|cls)\\.|\\$this->|this->|@)?\\$?${n}(?![${LETRAS}$])`;
    const TIPO = `(?:[${LETRAS}$]+(?:\\.|::|\\\\))*(?!\\d)[${LETRAS}$]+`;
    const [ENTRE] = [...Array(3)].reduce(([x]) => [`<(?:[^<>;(){}=]|${x})*>`], ['<[^<>;(){}=]*>']); // <String, List<Caja>>, sin pasarse al parámetro siguiente
    const out = [];
    // Cada regla dice qué pista tiene que haber en la línea, y su expresión no se arma hasta que la hay
    const [EN, COMO, TIPO_DESPUES, IGUAL, TIPO_ANTES, DE_GO, LAMBDA, LLAVES] = [1, 2, 4, 8, 16, 32, 64, 128];
    const js = /^(?:[cm]?[jt]sx?|vue|svelte|astro)$/.test(ext);
    if (js || /^(?:kts?|swift)$/.test(ext)) out.push(['fn', `${x}\\s*\\??\\s*:\\s*(?:@\\w+\\s+)*\\([^()]*\\)\\s*(?:async\\s*)?(?:throws\\s*)?(?:=>|->)\\s*(${TIPO}(?:\\s*<[^;={}]*>)?(?:\\[\\])?)`, TIPO_DESPUES]);
    if (ext === 'go') out.push(['fn', `(?<![\\w$.])${n}\\s+func\\([^()]*\\)\\s*\\(?\\s*(\\*?(?:\\w+\\.)?\\w+)`, 0]);
    if (ext === 'go') out.push(['t', `(?<![\\w$.])${n}(?:\\s*,\\s*\\w+)*\\s+((?:\\*(?=\\w)|\\[[^\\]]*\\]|map\\[[\\w.*]+\\]|(?:<-)?chan\\s+|\\.\\.\\.)*(?:\\w+\\.)?\\w+)\\s*(?:[,)={}\`;]|$|\\/\\/)`, DE_GO]);
    else {
      if (!/^(java|c|php|lua|rb|rake|cr|pl|pm)$/.test(ext)) out.push(['t', `${x}\\s*[?!]?\\s*:(?![:=])\\s*((?:["'&*?]|mut\\s|dyn\\s|readonly\\s|'\\w+\\s|\\[(?:${TIPO}\\s*:)?\\s*)*${TIPO}(?:\\s*(?:<[^;={}]*>|\\[[^=;{}]*\\]))?(?:\\s*;\\s*\\w+\\s*(?=\\]))?\\]?(?:\\s*\\|\\s*[\\w$.]+)*)`, TIPO_DESPUES]);
      if (/^(java|cs|kt|c|h|cc|cpp|cxx|hh|hpp|hxx|ino|cu|m|mm|dart|php|sol|groovy|gradle|pde|sv|svh)$/.test(ext)) out.push(['t', `(?:^|[(,;{<|]|\\b(?:${/^svh?$/.test(ext) ? 'input|output|inout|rand|randc|local|' : ''}final|const|private|protected|public|static|readonly|internal|mutable|required|covariant|late|override|virtual|volatile|struct|transient|in|ref|out|is|instanceof|case|catch\\s*\\()\\s)\\s*(\\??${TIPO}(?:\\s*${ENTRE})?(?:\\s*\\[\\])*(?:\\s*\\.\\.\\.)?)[?!]?(?:\\s*[*&]+\\s*(?:const\\s+)?|\\s+)(?:this\\.)?\\$?${n}\\s*(?=(\\[)|[=;,):{}&|]|->|when\\b|$)`, TIPO_ANTES]);
    }
    if (/^fs[xi]?$/.test(ext)) out.push(['t', `:\\?\\s*(${TIPO})\\s+as\\s+${n}\\b`, COMO]); // | :? Caja as caja ->
    if (ext === 'cr') out.push(['t', `${x}\\s+:\\s+(${TIPO}(?:\\([^()]*\\))?)\\??`, 0]);
    if (/^(?:vb|bas|frm|vbs)$/.test(ext)) { // Dim caja As New Caja() · cajas() As Caja · cajas As List(Of Caja) · Dim a, b As Caja
      const COMO_VB = `\\s+[Aa][Ss]\\s+(?:[Nn][Ee][Ww]\\s+)?(${TIPO}(?:\\(\\s*[Oo][Ff]\\b[^()]*(?:\\([^()]*\\)[^()]*)*\\))?)`;
      out.push(['t', `${x}\\([^()]*\\)${COMO_VB}`, 0, '[]'], ['t', `${x}\\s+[Aa][Ss]\\s+(${TIPO})\\(\\)`, 0, '[]'], ['t', `${x}${COMO_VB}`, 0], ['en', `\\b[Ff][Oo][Rr]\\s+[Ee][Aa][Cc][Hh]\\s+${n}\\s+[Ii][Nn]\\s+(.+)$`, 0], ['t', `\\b(?:Dim|Private|Public|Friend|Protected|Static|Shared)\\s[^()]*(?<!\\w)${n}(?:\\s*,\\s*\\w+)+${COMO_VB}`, 0]);
    }
    if (/^(?:pas|pp|dpr|lpr|inc)$/.test(ext)) for (const [de, fin] of [['(?:packed\\s+)?array\\s*(?:\\[[^\\]]*\\]\\s*)?of\\s+', '[]'], ['', '']]) out.unshift(['t', `(?<![\\w.])${n}(?:\\s*,\\s*\\w+)*\\s*:\\s*${de}(${TIPO}(?:<[^;=]*>)?)`, TIPO_DESPUES, fin]); // a, b: TCaja · cajas: array of TCaja
    if (/^(?:fs[xi]?|mli?)$/.test(ext)) out.unshift(['t', `${x}\\s*:\\s*(${TIPO}(?:<[^<>]*>)?(?:\\[\\])?(?:\\s+(?:list|seq|array|option|voption|ref)\\b)+)`, TIPO_DESPUES], ['lam', `(\\(\\s*)()fun\\s+\\(?\\s*${n}(?![\\w'])[^>]*->`, LAMBDA]); // (cajas: Caja list) · (fun caja -> …)
    if (/^psm?1$/.test(ext)) out.push(['en', `\\b[Ff][Oo][Rr][Ee][Aa][Cc][Hh]\\s*\\(\\s*\\$${n}\\s+[Ii][Nn]\\s+(.+)$`, 0], ['t', `\\[(${TIPO}(?:\\[\\])?)\\]\\s*\\$(?:\\w+:)?${n}(?![\\w$])`, 0]); // [Caja]$caja
    if (/^(?:m|mm|h)$/.test(ext)) out.push(['t', `(?::\\s*\\(\\s*(?:(?:nullable|nonnull|in|out|inout|__\\w+|const)\\s+)*(?=[^()]*\\)\\s*${n}(?![\\w$]))|@property\\s*(?:\\([^()]*\\))?\\s*(?:(?:nullable|nonnull|IBOutlet|const|__\\w+)\\s+)*(?=[^;()]*[*\\s]${n}\\s*;))(${TIPO}(?:\\s*<[^()]*>)?)`, 0]);
    out.push(['en', `\\bfor(?:each)?\\b\\s*(?:await\\s*)?\\(?\\s*(?:(?:const|let|var|val|final|auto|mut)\\b\\s*)*[&*\\s([]*(?:\\w+\\s*,\\s*)?${n}\\s*[)\\]]?\\s*(?:in|of|<-|:=\\s*range|=\\s*range|:)\\s+(.+)$`, EN]);
    if (js) out.push(['en', `\\bfor\\s*(?:await\\s*)?\\(\\s*(?:const|let|var)\\s*\\[\\s*[\\w$]*\\s*,\\s*${n}\\s*\\]\\s*of\\s+(.+)$`, EN]);
    if (/^(scala|sc|jl|ex|exs)$/.test(ext)) out.push(['en', `^\\s*(?:\\(?\\w+\\s*,\\s*)?${n}\\)?\\s*<-\\s*(.+)$`, 0]);
    if (ext === 'php') out.push(['en', `\\bforeach\\s*\\(\\s*(.+?)\\s+as\\s+(?:\\$\\w+\\s*=>\\s*)?&?\\$?${n}\\s*\\)`, EN]);
    // if (x instanceof Caja), if isinstance(x, Caja): lo que se comprueba es
    if (/^(?:pyx?|ipynb)$/.test(ext)) out.push(['zip', `\\bfor\\s+\\(?((?:\\w+\\s*,\\s*){0,4})${n}\\s*(?:,\\s*\\w+\\s*){0,4}\\)?\\s+in\\s+zip\\((.+)$`, EN], ['t', `(?<!\\bnot\\s)\\bisinstance\\(\\s*${x}\\s*,\\s*(${TIPO})\\s*\\)`, 0], ['en', `\\b(?:sorted|min|max|groupby|sum|any|all)\\s*\\(\\s*([^,]+),(?:.*,)?\\s*key\\s*=\\s*lambda\\s+${n}\\s*:`, 0], ['en', `\\b(?:map|filter)\\s*\\(\\s*lambda\\s+${n}\\s*:.*,\\s*([^,()]+(?:\\([^()]*\\))?)\\)`, 0], ['lam', `(\\.\\w+\\(\\s*(?:\\w+\\s*=\\s*)?)lambda\\s+()${n}\\s*:`, 0]);
    else if (js || /^(?:kts?|dart|php|java|groovy)$/.test(ext)) out.push(['t', `(?<!!\\s*\\(\\s*)${x}\\s+(?:instanceof|is)\\s+(${TIPO})(?!\\s*<)`, 0]);
    if (ext === 'rs') out.push(['=', `\\b(?:Some|Ok|Err)\\s*\\(\\s*(?:ref\\s+|mut\\s+|&)*${n}\\s*\\)\\s*=(?![=>])\\s*(.+)$`, 0], ['match', `\\b(?:Some|Ok)\\s*\\(\\s*(?:ref\\s+|mut\\s+|&)*(${n})\\s*\\)\\s*(?:if\\b[^=]*)?=>`, 0]);
    if (/^(pyx?|ipynb)$/.test(ext)) out.push(['=', `\\bwith\\s+(?:.*\\bas\\s+\\w+\\s*,\\s*)?(.+?)\\s+as\\s+${n}\\b`, COMO], ['t', `\\bexcept\\s+(${TIPO})\\s+as\\s+${n}\\b`, COMO]);
    // a, b = f() reparte lo que vuelve; en los demás, function ver(caja, n = 0) solo le da valor a n
    const VARIOS = /^(?:pyx?|ipynb|go|rb|rake|cr|luau?|jl|nim|gd|ex|exs|r)$/.test(ext) ? '(?:,\\s*\\w+\\s*)*' : '';
    out.push(['=', `${x}\\s*(?::[^=\\n]{1,120})?${VARIOS}(?::=|=)(?![=>~])\\s*(.+)$`, IGUAL]);
    // El parámetro de una lambda: cajas.forEach((x) => …), cajas.each { |x| … }, cajas.map { x in … }
    const [previos, siguen] = ['((?:&?[\\w$]+\\s*,\\s*){0,4})', '(?:,\\s*&?[\\w$]+\\s*){0,4}'];
    if (/^(?:rs|rb|rake|cr)$/.test(ext)) out.push(['lam', `(\\|\\s*)${previos}(?:&|mut\\s+)*${n}\\s*${siguen}\\|`, LAMBDA]);
    else if (ext === 'swift') out.push(['t', `\\b(?:let|var)\\s+${n}\\s+as[?!]?\\s+(${TIPO})`, 0], ['lam', `(\\{\\s*(?:\\[[^\\]]*\\]\\s*)?)\\(?\\s*${previos}${n}\\s*${siguen}\\)?\\s+in\\b`, LAMBDA]);
    else if (!/^(?:pyx?|ipynb|go|c|h|lua)$/.test(ext)) out.push(['lam', `([(,{]\\s*(?:case\\s+)?)(?:async\\s+|static\\s+)*(?:function\\s*[\\w$]*\\s*|fn\\s*)?\\(?\\s*${previos.replace('&?', '[&$]?')}[&$]*${n}\\s*${siguen.replace('&?', '[&$]?')}\\)?\\s*${CON_FLECHA.test(ext) ? '=>' : '(?:=>|->)'}`, LAMBDA]); // en PHP y C++, registrar(7, $caja->cobrar(1)) no es una lambda
    if (js || ext === 'dart' || ext === 'php') out.push(['lam', `([(,{]\\s*(?:async\\s+)?)${ext === 'dart' ? '' : 'function\\s*[\\w$]*\\s*'}\\(\\s*${previos.replace('&?', '[&$]?')}[&$]*${n}\\s*${siguen.replace('&?', '[&$]?')}\\)\\s*(?:async\\s*|use\\s*\\([^()]*\\)\\s*)?(?:\\{|$)`, LAMBDA]);
    if (/^kts?$/.test(ext)) out.push(['=', `\\bva[lr]\\s+${n}\\s*(?::[^=\\n]{1,120})?\\s+by\\s+(?:lazy|remember\\w*)\\s*(?:\\([^()]*\\)\\s*)?\\{\\s*(.+)$`, 0]);
    // Forma::Caja(c) => …: lo que lleva esa variante
    if (ext === 'rs') out.push(['variante', `(?<![\\w.])((?:\\w+::)+\\w+)\\s*\\(\\s*((?:[\\w&]+\\s*,\\s*){0,4})(?:ref\\s+|mut\\s+|&)*${n}\\s*[,)]`, 0]);
    if (js) out.push(['lam', `([(,]\\s*)(?:async\\s*)?\\(\\s*\\[\\s*[\\w$]*\\s*,\\s*()${n}\\s*\\][^()]*\\)\\s*=>`, LAMBDA]); // Object.entries(cajas).forEach(([k, caja]) => …)
    if (js) {
      out.push(['des', `\\{[^{}]*?(?<![\\w$.])(?:([\\w$]+)\\s*:\\s*)?${n}\\s*(?:=[^,{}]*)?(?:,[^{}]*)?\\}\\s*(?::\\s*((?:[\\w$]+\\.)*[\\w$]+(?:\\s*<[^;={}]*>)?(?:\\[\\])?|\\{[^{}]*\\})|=(?![=>])\\s*(.+)$|(?=\\)\\s*=>))`, LLAVES]);
      out.push(['sola', `^\\s*(?:([\\w$]+)\\s*:\\s*)?${n}\\s*(?:=[^,]*)?,?\\s*$`, 0]);
      out.push(['arreglo', `\\[\\s*((?:[\\w$]*\\s*,\\s*){0,4})${n}\\s*(?:,[^\\[\\]]*)?\\]\\s*(?::[^=]{1,80})?=(?![=>])\\s*(.+)$`, LLAVES]);
    }
    // Una más entre otras, sin saber qué es: for (const [caja, n] of xs), let (caja, n) = par(), catch (caja) {
    out.push(['otra', `\\b(?:const|let|var|val|local|my|auto|for|foreach|catch)\\b(?:[^=:;]{0,160}[(\\[{,|\\s])?(?:(?:mut|ref)\\s+|&)*${n}\\s*(?=[,)\\]}|])[^=;{]{0,160}(?:\\}[^=;{]{0,80})?(?:=(?![=>])|\\b(?:in|of)\\b|\\{)()`, 0]);
    return out;
  });
  // En estos una variable cambia de tipo cuando se le asigna otra cosa
  const SIN_BLOQUES = /^(?:pyx?|ipynb)$/;
  const SIN_TIPOS = /^(pyx?|ipynb|[cm]?jsx?|vue|svelte|rb|rake|cr|php|luau?|pl|pm|t|r|jl|gd|exs?|erl|sh|bash)$/;
  const deLinea = (x, i, l) => ({
    nada: l.length > 1000 || !l.trim() || (x.tipo[i] & COMENTA && !(x.tipo[i] & ANOTA)) || Boolean(x.tipo[i] & TEXTO) || (/^(?:pyx?|ipynb|gd|nim)$/.test(x.ext) ? /^\s*[)\]}]/ : /^\s*\{\s*$/).test(l), // un paréntesis que cierra en Python, y una llave sola, no empiezan ni terminan nada
    s: sangriaDe(l.slice(0, 1000)),
    define: /^\s*(?:async\s+)?(?:def|class|func|proc)\b/.test(l),
  });
  /** Las líneas de un archivo donde sale un nombre. */
  const donde = (x, r) => {
    if (!x.donde) {
      x.donde = new Map();
      x.vistas = [];
      x.lineas.forEach((l, i) => {
        if (l.length < 1001) for (const [p] of l.matchAll(/[\p{L}\p{N}_]+/gu)) {
          const a = x.donde.get(p);
          if (!a) x.donde.set(p, [i]);
          else if (a[a.length - 1] !== i) a.push(i);
        }
      });
    }
    return x.donde.get((r.match(/[\p{L}\p{N}_]+/gu) || [r]).pop()) || [];
  };
  // Los que llaman con el nombre del argumento y un igual
  const CON_NOMBRE = /^(pyx?|ipynb|kts?|scala|sc|r|jl|gd|nim)$/;
  /** Qué hay alrededor de un nombre en una línea: con eso basta para saber qué reglas no pueden cumplirse. */
  const pistas = (l, r) => {
    let p = (/\bfor/.test(l) ? 1 : 0) | (/\bas\b/i.test(l) ? 2 : 0);
    for (let i = l.indexOf(r); i >= 0; i = l.indexOf(r, i + 1)) {
      let j = i + r.length;
      while (l[j] === ' ' || l[j] === '\t') j++;
      const sigue = l[j] || ';';
      if (':?!'.includes(sigue)) p |= 4;
      if ('=:,'.includes(sigue)) p |= 8;
      if ('=;,):{[}&|'.includes(sigue)) p |= 16;
      if (sigue === ',' || (j > i + r.length && !'=:;+-/%|&!'.includes(sigue))) p |= 32;
    }
    if (/\bcase\b/.test(l)) p |= 16;
    if (/[-=]>|\||\bin\b|\)\s*(?:\{|$)/.test(l)) p |= 64;
    if (/[\]}]/.test(l)) p |= 128;
    return p;
  };
  /** const {⏎ caja,⏎ } = props: de dónde sale un nombre que está solo en su línea. */
  const deVarias = (x, i, clave) => {
    const s = sangriaDe(x.lineas[i]);
    let j = i + 1;
    while (j < x.lineas.length && j < i + 60 && (!x.lineas[j].trim() || sangriaDe(x.lineas[j]) >= s)) j++;
    const cierra = (x.lineas[j] || '').match(/^\s*\}\s*(?::\s*((?:[\w$]+\.)*[\w$]+(?:\s*<[^;={}]*>)?(?:\[\])?|\{[^{}]*\})|=(?![=>])\s*(.+)$|(?=\)))/);
    if (!cierra) return null;
    let k = i - 1;
    while (k >= 0 && k > i - 60 && (!x.lineas[k].trim() || sangriaDe(x.lineas[k]) >= s)) k--;
    return /[({,]\s*\{\s*$|\b(?:const|let|var)\s*\{\s*$/.test(x.lineas[k] || '') ? { clave, t: cierra[1], e: cierra[2], antes: x.lineas[k].replace(/\{\s*$/, ''), s: sangriaDe(x.lineas[j]) } : null;
  };
  /** func(⏎ c *Caja,⏎ ) {: el bloque al que pertenece un parámetro escrito en su propia línea: [dónde empieza, la sangría de su cabecera]. */
  const bloqueDeFirma = (x, i, hasta) => {
    const s = sangriaDe(x.lineas[i]);
    const l = codigoDe(x, i);
    let j = i + 1;
    if (!ABRE_BLOQUE.test(l)) {
      while (j < hasta && j < i + 60 && (vista(x, j).nada || sangriaDe(x.lineas[j]) >= s)) j++;
      if (/^psm?1$/.test(x.ext) && /^\s*\)\s*$/.test(x.lineas[j] || '')) return [j, sangriaDe(x.lineas[j]) - 1]; // param(⏎ [Caja]$caja ⏎)
      return j < hasta && /^\s*\)/.test(x.lineas[j]) && ABRE_BLOQUE.test(codigoDe(x, j)) ? [j, sangriaDe(x.lineas[j])] : null;
    }
    if ((l.match(/\)/g) || []).length <= (l.match(/\(/g) || []).length) return null;
    j = i - 1;
    while (j >= 0 && j > i - 60 && (vista(x, j).nada || sangriaDe(x.lineas[j]) >= s)) j--;
    return j >= 0 ? [i, sangriaDe(x.lineas[j])] : null;
  };
  const vista = (x, i) => x.vistas[i] || (x.vistas[i] = deLinea(x, i, x.lineas[i]));
  /** La menor sangría de las líneas entre a y b, sin contarlas: por bloques de 64 que se miran una vez. */
  const menor = (x, a, b) => {
    let m = Infinity;
    x.bloques = x.bloques || [];
    const una = (i) => { const v = vista(x, i); if (!v.nada && v.s < m) m = v.s; };
    for (let i = b - 1; i > a;) {
      if ((i & 63) === 63 && i - 64 >= a) {
        const k = i >> 6;
        if (x.bloques[k] === undefined) {
          const antes = m;
          m = Infinity;
          for (let j = i - 63; j <= i; j++) una(j);
          x.bloques[k] = m;
          m = antes;
        }
        m = Math.min(m, x.bloques[k]);
        i -= 64;
      } else una(i--);
    }
    return m;
  };
  /** Scala: for { c <- cajas } yield c.cobrar(2). Lo que recorre se ve también en el yield, aunque sus llaves ya cerraron. */
  const enYield = (x, i, usa) => {
    if (!/^(?:scala|sc)$/.test(x.ext) || !/^\s*[\w(][\w\s,()]*<-/.test(x.lineas[i])) return false;
    let j = i + 1;
    while (j <= usa && j < i + 60 && (!x.lineas[j].trim() || sangriaDe(x.lineas[j]) >= sangriaDe(x.lineas[i]))) j++;
    return j <= usa && /^\s*(?:\}\s*(?:yield\b|\{|do\b)|yield\b|do\b)/.test(x.lineas[j]) && (j === usa || menor(x, j, usa + 1) > sangriaDe(x.lineas[j]));
  };
  /** Dónde se dice qué es r entre dos líneas, desde la última hacia arriba. Si `ve`, solo lo que se ve desde ella: lo de un bloque que ya se cerró, no. */
  const declara = (f, r, desde, hasta, { vale, ve, firma = -1, tope = 4, sueltas } = {}) => {
    const x = abierto(f);
    if (!x) return [];
    let out = [];
    const suyas = donde(x, r);
    const ultima = Math.min(hasta, x.lineas.length) - 1;
    const primera = suyas.find((i) => i >= desde);
    if (primera === undefined || primera > ultima) return out;
    let min = Infinity; // la menor sangría entre la declaración y el uso
    const py = /^(pyx?|ipynb|gd|nim)$/.test(x.ext);
    // Solo importan las líneas que lo nombran y, en Python, las que abren otra función
    if (ve && py && !x.definen) x.definen = x.lineas.reduce((a, l, i) => (/^\s*(?:async\s+)?(?:def|class|func|proc)\b/.test(l) ? (a.push(i), a) : a), []);
    const definen = ve && py ? x.definen : [];
    const hastaDonde = (xs) => { let a = 0, b = xs.length; while (a < b) { const m = (a + b) >> 1; if (xs[m] <= ultima) a = m + 1; else b = m; } return a - 1; };
    let a = hastaDonde(suyas), b = hastaDonde(definen);
    for (let i, previa = ultima + 1; out.length < tope || (out.length < 60 && out.filter((d) => !d.debil).length < tope); previa = i) {
      const nombra = a >= 0 && suyas[a] >= primera ? suyas[a] : -1;
      if (nombra < 0 && !(out.length && b >= 0 && definen[b] > desde)) break;
      i = b >= 0 && definen[b] > nombra ? definen[b] : nombra;
      if (nombra === i) a--;
      if (definen[b] === i) b--;
      if (ve && previa - i > 1) {
        const m = menor(x, i, previa);
        min = Math.min(min, m);
        for (const d of out) d.cerca = Math.min(d.cerca, m);
      }
      const entera = x.lineas[i];
      const cortada = i === corte.i && f === corte.f;
      const l = cortada ? corte.antes : entera;
      const { nada, s, define } = cortada ? deLinea(x, i, l) : vista(x, i);
      if (nada) continue;
      if (ve && py) {
        // def otra(): x = …   lo de dentro de otra función no se ve
        if (i > desde && define) out = out.filter((d) => !(s < d.cerca && d.min <= s));
        for (const d of out) d.cerca = Math.min(d.cerca, s);
      }
      const hay = entera.includes(r) ? pistas(entera, r) : 0;
      if (hay && (!vale || vale(i, l))) for (const regla of reglas(`${r}|${x.ext}`)) {
        const [tipo] = regla;
        if ((regla[2] && !(regla[2] & hay)) || (tipo === 'otra' && (!sueltas || out.some((d) => d[2] === i)))) continue;
        if (typeof regla[1] === 'string') regla[1] = new RegExp(regla[1], 'u');
        const m = (tipo === 'en' || tipo === 'zip' ? entera : l).match(regla[1]); // [x.total() for x in cajas]
        if (!m || (tipo === 't' && NO_ES_TIPO.test(m[1].trim()))) continue;
        if (tipo === '=' && (CON_NOMBRE.test(x.ext) || (/^(?:rb|rake|cr)$/.test(x.ext) && /^[^=]*,/.test(m[0]))) && !/:=/.test(m[0]) && ((l.slice(0, m.index).match(/[([{]/g) || []).length > (l.slice(0, m.index).match(/[)\]}]/g) || []).length || (/[^=]=\S.*,\s*$/.test(l) && !/\s=/.test(l)))) continue; // pagar(caja=Otra()) no la cambia
        const varias = tipo === 'sola' ? deVarias(x, i, m[1] || r) : null;
        if (tipo === 'sola' && !varias) continue;
        if (varias && ve && i > firma && varias.s > min) continue;
        if (ve && !py && !varias && i > firma && i < hasta - 1 && !(tipo === 'en' && enYield(x, i, ultima))) {
          // Lo que declara la cabecera de un bloque solo se ve dentro: for (Caja c : cajas) {, func(c *Caja) {
          const antes = l.slice(0, m.index + m[0].search(new RegExp(`(?<![\\w$])${literal(r)}(?![\\w$])`)));
          const cabecera = /^\s*(?:\}\s*)?(?:for|foreach|if|else|while|switch|catch|try|with|using|func|function|fn|fun|def|case|match|when)\b/.test(l) || (!(x.ext === 'rs' && tipo === '=') && !/^\s*(?:let|var|val|const)\s*\(/.test(l) && (antes.match(/\(/g) || []).length > (antes.match(/\)/g) || []).length); // let Some(x) = … else {
          const firma = s > min && bloqueDeFirma(x, i, ultima);
          if (firma ? menor(x, firma[0], ultima + 1) <= firma[1] : cabecera ? s >= min : s > min) continue;
        }
        const debil = tipo === '=' && !SIN_TIPOS.test(x.ext) && !out.some((d) => d[2] === i) && !/:=/.test(m[0]) && !/\b(?:val|var|let|const|auto|final|mut|with|using|lazy)\b/.test(l.slice(0, m.index + m[0].length - m[1].length));
        let que = m[1];
        if (tipo === 'lam') que = { antes: l.slice(0, m.index + m[1].length), pos: (m[2].match(/,/g) || []).length };
        else if (tipo === 'zip') que = { pos: (m[1].match(/,/g) || []).length, e: m[2] };
        else if (tipo === 'variante') que = { de: m[1], pos: (m[2].match(/,/g) || []).length };
        else if (tipo === 'arreglo') que = { pos: (m[1].match(/,/g) || []).length, e: m[2] };
        else if (tipo === 'des') que = { clave: m[1] || r, t: m[2], e: m[3], antes: l.slice(0, m.index) };
        else if (varias) que = varias;
        else if (tipo === 't' && (m[2] === '[' || regla[3])) que += '[]'; // Caja cajas[10]
        out.push(Object.assign([tipo === 'sola' ? 'des' : tipo, que, i], { min, cerca: s, debil }));
      }
      if (ve) min = Math.min(min, s);
    }
    return out;
  };
  const entera = (e, f, i) => {
    const x = abierto(f);
    const { inicio, fin } = uneDe(x.ext);
    const abre = (t) => (t.match(/[([{]/g) || []).length - (t.match(/[)\]}]/g) || []).length;
    for (let j = i + 1, n = 0; j < x.lineas.length && n < 25; j++, n++) {
      const l = codigoDe(x, j);
      if (!l.trim()) continue;
      if (!(abre(e.replace(/"[^"]*"|'[^']*'/g, '""')) > 0) && !(inicio.test(l) && !/^\s*::/.test(l)) && !fin.test(e)) break;
      e = `${e} ${l.trim()}`;
    }
    return e;
  };
  /** Una cadena que viene de líneas de más arriba, escrita en una sola, y la línea donde empieza. */
  const unida = (t, f, i) => {
    const x = abierto(f);
    const { fin, inicio } = uneDe(x.ext);
    let en = i;
    for (let j = i - 1, n = 0; j >= 0 && n < 25; j--, n++) {
      const previa = codigoDe(x, j).trimEnd();
      if (!previa.trim() || (x.tipo[j] & COMENTA && !(x.tipo[j] & ANOTA))) continue;
      const cierra = (t.match(/[)\]}]/g) || []).length > (t.match(/[([{]/g) || []).length;
      if (!cierra && !inicio.test(t) && !(!t.trim() && fin.test(previa)) && !fin.test(previa)) break;
      t = `${previa}${fin.test(previa) ? '' : ' '}${t.trimStart()}`;
      en = j;
    }
    return { t, i: en, fin };
  };
  /** Lo que hay antes de un punto, aunque la cadena venga de líneas de más arriba. */
  const haciaArriba = (antes, f, i) => {
    const { t, fin } = unida(antes, f, i);
    const segs = cadena(t.replace(fin, ''), fin);
    if (segs && /::\s*$/.test(t)) segs[segs.length - 1].doble = true;
    return segs;
  };
  /** Dónde empieza el paréntesis o la llave que quedó abierto en un texto. -1: ninguno. */
  const abierta = (t, desde = t.length, que = '([{') => {
    for (let k = desde - 1, n = 0; k >= 0 && desde - k < 3000; k--) {
      if (')]}'.includes(t[k])) n++;
      else if ('([{'.includes(t[k]) && !n--) return que.includes(t[k]) ? k : -1;
    }
    return -1;
  };
  /** Lo que recibe una lambda en su parámetro número pos: cajas.forEach((x) => …) recibe una Caja. */
  const deLambda = (antes, pos, f, i, prof) => {
    let t = antes.trimEnd().replace(/\|$/, '').trimEnd().replace(/(?:\{|\bdo|\bcase)$/, '').trimEnd().replace(/\{$/, '').trimEnd();
    if (/[,=]$/.test(t)) t = t.slice(0, Math.max(0, abierta(t)));
    else if (t.endsWith('(')) t = t.slice(0, -1).trimEnd();
    if (t.endsWith(')')) t = t.slice(0, Math.max(0, abierta(t, t.length - 1))).trimEnd(); // fold(0) { a, x -> … }
    if (/^(?:fs[xi]?|mli?)$/.test(extDe(f))) {
      for (let j = i - 1; j >= 0 && i - j < 30 && /^\s*\|>/.test(t); j--) t = `${codigoDe(abierto(f), j).trim()} ${t.trim()}`;
      const pasos = t.split('|>');
      if (pos || pasos.length < 2 || !/^\s*(?:List|Array|Seq|Option)\.\w+\s*$/.test(pasos.pop()) || pasos.slice(1).some((x) => !/^\s*(?:List|Array|Seq)\.(?:filter|sort\w*|rev|distinct\w*|where|skip\w*|take\w*|truncate|to(?:List|Array|Seq)|of(?:List|Array|Seq))\b/.test(x))) return null;
      const U = tipoDe((pasos[0].match(/((?:[\w']+\.)*[\w']+(?:\([^()]*\))?)\s*$/) || [, ''])[1], f, i, prof + 1);
      return U && !U.mod ? elemento(U) : null;
    }
    const m = t.match(/(?:\?\.|!!\.|&\.|\.|->|::)\s*([\w$]+[!?]?)\s*(?:<[^<>]*>)?\s*$/);
    if (!m) return null;
    const segs = haciaArriba(t.slice(0, m.index) + m[0].match(/^\W+/)[0], f, i);
    const T = segs && evaluar(segs, f, i, prof + 1);
    if (!T || T.mod || T.fuera) return null;
    const c = claseDelTipo(T);
    const metodo = m[1].replace(/[!?]$/, '');
    if (DA_ENTERO.test(metodo)) return pos ? null : T;
    const E = elemento(T);
    if (!E) return c && !pos && (T.opt || (T.t && (leerT(T.t) || {}).envuelto)) ? T : null; // quizas.map((x) => …), quizas.ifPresent(x -> …)
    if (/Indexed(?:NotNull|To)?$/.test(metodo) && /^kts?$/.test(extDe(f))) return pos === (/^(?:reduce|fold|runningFold|runningReduce)/.test(metodo) ? 2 : 1) ? E : null; // forEachIndexed { i, c -> … }
    if (/^(?:reduce\w*|fold\w*|aggregate|inject|scan\w*)$/i.test(metodo)) return pos === 1 ? E : null;
    if (/^(?:to_?)?(?:sort|sorted|min|max|compar|binarySearch|chunkWhile)/i.test(metodo)) return E;
    if (/^(?:for[Ee]ach|computeIf\w+|replaceAll|merge|each_pair|each|any|all|filter|map\w*)$/.test(metodo) && pos === 1 && T.t && /(?:Map|Dictionary|Hash|dict)\b/.test(T.t) && !/^(?:[cm]?[jt]sx?|vue|svelte)$/.test(extDe(f))) return E; // mapa.forEach((k, v) -> …)
    return pos ? null : E;
  };
  /** Las llaves que envuelven un lugar, de dentro afuera: [lo que hay antes de cada una, su línea]. */
  const llaves = function* (antes, f, i) {
    const x = abierto(f);
    let t = antes;
    let n = 0;
    for (let j = i, v = 0; j >= 0 && v < 300; j--, v++) {
      if (j < i) t = codigoDe(x, j);
      for (let k = t.length - 1; k >= 0; k--) {
        if (t[k] === '}') n++;
        else if (t[k] === '{' && !n--) {
          n = 0;
          yield [t.slice(0, k), j, t.slice(k + 1)];
        }
      }
      if (j < i && /^\s*(?:(?:public|private|internal|override|suspend|static|open)\s+)*(?:fun|func|class|object|interface|struct)\b/.test(t)) return;
    }
  };
  /** `it` en Kotlin y Groovy, `$0` en Swift: lo que recibe la lambda que lo envuelve. */
  const deIt = (f, i, prof) => {
    if (i !== corte.i || f !== corte.f || prof > 20) return null;
    const mio = corte;
    for (const [antes, j, dentro] of llaves(corte.antes, f, i)) {
      if (/^\s*\(?\s*[\w\s,]+\)?\s*(?:->|\bin\b)/.test(dentro)) continue;
      if (!/(?:\?\.|!!\.|\.)\s*\w+\s*(?:\([^()]*\)\s*)?$|^\s*\.?\w+\s*$/.test(antes)) continue;
      corte = { f, i: j, antes }; // lo que va antes de la llave puede nombrar a otro `it`, el de más afuera
      try {
        return deLambda(antes, 0, f, j, prof);
      } finally {
        corte = mio;
      }
    }
    return null;
  };
  /** caja.apply { cobrar(3) }, with(caja) { … }: el objeto que una lambda de Kotlin pone sin nombrarlo. */
  const implicito = (antes, f, i) => {
    for (const [previo, j] of llaves(antes, f, i)) {
      const m = previo.match(/(\?\.|!!\.|\.)\s*(?:apply|run)\s*$/);
      const con = previo.match(/\bwith\s*\((.+)\)\s*$/);
      if (!m && !con) continue;
      const segs = m && haciaArriba(previo.slice(0, m.index) + m[1], f, j);
      const T = con ? tipoDe(con[1], f, j) : segs && evaluar(segs, f, j, 0);
      if (T && !T.mod) return T;
    }
    return null;
  };
  /** const { caja } = props, function Boton({ caja }: Props): el tipo de lo que se saca de un objeto. */
  const desarmado = ({ clave, t, e, antes }, f, i, prof) => {
    if (!t && !e) t = (antes.match(/:\s*(?:React\.)?(?:FC|VFC|FunctionComponent|NextPage|Component|ParentComponent)\s*<\s*([\w$.]+)/) || [])[1]; // const Boton: FC<Props> = ({ caja }) =>
    if (t && t[0] === '{') {
      const m = t.match(new RegExp(`(?<![\\w$])${literal(clave)}\\s*\\??\\s*:\\s*([^;,{}]+(?:<[^;{}]*>)?)`));
      return m ? { t: m[1], f, l: i + 1 } : null;
    }
    if (e && /^(?:await\s+)?(?:require|import)\b/.test(e)) return null;
    const T = t ? { t, f, l: i + 1 } : e ? tipoDe(entera(e, f, i), f, i, prof + 1) : null;
    return T && !T.mod ? miembro(T, { n: clave }, prof + 1, f, i) : null;
  };
  /** match buscar(1) { Some(x) => …: lo que se compara en Rust. */
  const comparado = (f, i, prof) => {
    const x = abierto(f);
    const s = sangriaDe(x.lineas[i]);
    for (let j = i; j >= 0 && j > i - 120; j--) {
      const m = codigoDe(x, j).match(/\bmatch\s+(.{1,300}?)\s*\{/);
      if (m && (j === i || sangriaDe(x.lineas[j]) < s)) return tipoDe(m[1], f, j, prof + 1);
    }
    return null;
  };
  /** enum Forma { Caja(Caja), Par(Caja, Cuenta) }: qué lleva la variante de Forma::Par(a, b) en cada lugar. */
  const deVariante = ({ de, pos }, f, i) => {
    const partes = de.split('::');
    const v = partes.pop();
    const c = partes[partes.length - 1] === 'Self' ? clasesEn(f, i + 1)[0] : claseEn(f, partes.join('.'), i + 1);
    if (!c || !/\benum\b/.test(abierto(c.f).lineas[c.l - 1] || '')) return null;
    for (let j = c.l; j < c.fin && j < c.l + 400; j++) {
      const m = codigoDe(abierto(c.f), j).match(new RegExp(`^\\s*${literal(v)}\\s*\\((.+)\\)`));
      if (!m) continue;
      let resto = m[1];
      for (let k = 0; k < pos; k++) resto = resto.slice(primero(resto).length).replace(/^[\s,]+/, '');
      return primero(resto).trim() ? { t: primero(resto).trim(), f: c.f, l: j + 1 } : null;
    }
    return null;
  };
  const eligeTipo = una((k) => {
    const [f, r] = k.split('|');
    const n = literal(r);
    const re = new RegExp(/\.go$/.test(f) ? `\\bswitch\\b[^\\n]{0,200}?(?<![\\w.])${n}\\s*:=[^\\n]{1,200}\\.\\(\\s*type\\s*\\)` : `\\bwhen\\s*\\(\\s*(?:val\\s+)?${n}\\s*(?:=[^\\n]{1,200})?\\)\\s*\\{`);
    return re.test(leer(f)) && re;
  });
  /** switch t := v.(type) { case *Caja: … } en Go, when (x) { is Caja -> … } en Kotlin: qué es en la rama en la que está la línea. */
  const enRama = (r, f, i) => {
    const re = /\.(?:go|kts?)$/.test(f) && eligeTipo(`${f}|${r}`);
    if (!re) return null;
    const { lineas } = abierto(f);
    let [de, s] = [null, Infinity];
    for (let j = i; j >= 0 && j > i - 300; j--) {
      const l = lineas[j];
      if (!l.trim() || l.length > 1000) continue;
      const suya = sangriaDe(l);
      if (de === null && (j === i || suya < s) && /^\s*(?:case|default|is|!is|in|else)\b/.test(l)) {
        de = (l.match(/\.go$/.test(f) ? /^\s*case\s+([^:,]+?)\s*:/ : /^\s*is\s+([\w.]+(?:<[^>]*>)?)\s*->/) || [, ''])[1];
        s = suya;
        continue;
      }
      s = Math.min(s, suya);
      if (de !== null && suya <= s && re.test(l)) return de ? { t: de, f, l: j + 1 } : null;
      if (/^\s*(?:(?:private|public|internal|override|suspend|open|protected|inline)\s+)*(?:func|fun)\b/.test(l)) return null;
    }
    return null;
  };
  /** Lo que da una lambda corta con cada elemento: cajas.map((c) => c.linea), cajas.map { it.linea }, cajas.map(&:linea), cajas.map(Caja::getLinea). */
  const loQueDa = (E, s, prof, f, i) => {
    const t = (s.bloque || s.args || '').trim();
    const nombra = t.match(/^(?:&:|\w+::)(\w+)$/);
    if (nombra) return miembro(E, { n: nombra[1], llama: true }, prof + 1, f, i);
    const m = t.match(/^(?:async\s+)?(?:fn\s*)?[|(]?\s*\$?([\w$]+)\s*(?::\s*[\w$.<>[\]]{1,60}\s*)?[|)]?\s*(?:->|=>|\bin\b|(?<=\|))\s*([^{\s][^;]*?)\s*;?$/);
    const [r, e] = m ? [m[1], m[2]] : [t[0] === '$' ? '$0' : t[0] === '_' ? '_' : 'it', t];
    const segs = cadena(e, uneDe(extDe(f)).fin);
    if (!segs || segs.desde || segs[0].n.replace(/^\$(?=\w*[a-z])/, '') !== r) return null;
    let T = sacar(E, segs[0].indice);
    for (const x of segs.slice(1)) T = T && !T.mod ? miembro(T, x, prof + 1, f, i) : null;
    return T && !T.mod ? T : null;
  };
  /** Lo que dice el comentario de arriba: @param {Caja} c, @param Caja $c, @return Caja, @var Caja. */
  const documentado = (f, l, que, r) => {
    const x = abierto(f);
    if (!/^(?:[cm]?[jt]sx?|vue|svelte|php|rb|lua|luau)$/.test(x.ext)) return null;
    const n = r && literal(r);
    const re = que === 'param'
      ? new RegExp(`@param\\s+(?:\\{\\s*([^{}]+?)\\s*\\}\\s*\\[?${n}(?![\\w$])|(\\S+)\\s+(?:&|\\.\\.\\.)?\\$${n}(?!\\w)|${n}\\s+\\[([^\\]]+)\\]|${n}\\s+([\\w.]+))`)
      : que === 'var' ? /@(?:var|type)\s+(?:\{\s*([^{}]+?)\s*\}|([\w\\|<>[\]?]+))/ : /@returns?\s+(?:\{\s*([^{}]+?)\s*\}|\[([^\]]+)\]|([\w\\|<>[\].]+))/;
    for (let j = l - 2, k = 0; j >= 0 && k < 60; j--, k++) {
      const y = x.lineas[j];
      if (/^\s*(?:@\w|#\[)/.test(y)) continue; // decoradores y atributos
      if (!(x.tipo[j] & COMENTA) && !/^\s*(?:\/\*\*|\*|--|#)/.test(y)) return null;
      const m = y.length < 1000 && y.match(re);
      if (m) {
        const T = { t: m[1] || m[2] || m[3] || m[4], f, l };
        return /^luau?$/.test(x.ext) && !claseDelTipo(T) ? null : T; // en Lua suele ser prosa: @return a date
      }
      if (/^\s*\/\*\*/.test(y)) return null;
    }
    return null;
  };
  /** for x in cajas.filter { … } {: sin las últimas llaves, que son el cuerpo. */
  const sinBloque = (t) => {
    const e = t.trimEnd();
    const k = e.endsWith('}') ? abierta(e, e.length - 1) : Math.max(abierta(e), 0);
    return e[k] === '{' ? e.slice(0, k).trimEnd() : e;
  };
  const seguir = (ds, f, prof) => {
    for (const [tipo, primera, i] of ds) {
      if (/^(?:lam|des|arreglo|match|variante|zip)$/.test(tipo)) {
        if (prof > 5) continue;
        let T = null;
        if (tipo === 'zip') { // for caja, cuenta in zip(cajas, cuentas)
          let resto = primera.e;
          for (let k = 0; k < primera.pos; k++) resto = resto.slice(primero(resto).length).replace(/^[\s,]+/, '');
          T = elemento(tipoDe(primero(resto), f, i, prof + 1));
          if (T) return T;
          continue;
        }
        if (tipo === 'variante') {
          T = deVariante(primera, f, i);
          if (T) return T;
          continue;
        }
        if (tipo === 'lam') T = deLambda(primera.antes, primera.pos, f, i, prof);
        else if (tipo === 'des') T = desarmado(primera, f, i, prof);
        else if (tipo === 'match') T = comparado(f, i, prof);
        else {
          const U = tipoDe(entera(primera.e, f, i), f, i, prof + 1); // const [caja, setCaja] = useState(new Caja())
          T = U && U.guarda ? (primera.pos ? null : U) : U && !U.mod ? elemento(U) : null;
        }
        if (T && !T.mod) return T;
        if (tipo === 'lam') return null; // es el parámetro de esa lambda, aunque no se sepa qué recibe
        continue;
      }
      if (tipo === 'fn') return { da: primera, f, l: i + 1 };
      const x = tipo === 't' ? primera : /\.swift$/.test(f) && (tipo === 'en' || (tipo === '=' && /\b(?:if|while|guard)\s+(?:let|var)\b/.test(abierto(f).lineas[i]))) ? sinBloque(primera) : entera(primera, f, i);
      if (tipo === 't') {
        const t = leerT(x);
        if (!t || !(/^\p{Lu}/u.test(t.n) || t.n === '[]' || t.el || (t.q && !(/^(?:self|this|super|cls)(?:\.|$)/.test(t.q) || /^(?:swift|kts?|dart)$/.test(extDe(f)))) || clases.has(t.n) || PRIMITIVO.test(t.n))) continue;
        const T = { t: x, f, l: i + 1 };
        // Map m = new Caja(): declarado con el tipo de fuera, pero se ve qué es
        if (claseDelTipo(T) === undefined) {
          const otro = ds.find((d) => d[0] === '=' && d[2] === i);
          const c = otro && tipoDe(entera(otro[1], f, i), f, i, prof + 1);
          if (c && claseDelTipo(c)) return c;
        }
        return T;
      }
      const dicho = tipo === '=' && i && abierto(f).tipo[i - 1] & COMENTA && /^(?:[cm]?[jt]sx?|vue|svelte|astro|php)$/.test(extDe(f)) ? documentado(f, i + 1, 'var') : null; // /** @type {Caja} */ let c = pedir();
      if (dicho) return dicho;
      const T = prof < 6 ? tipoDe(x, f, i, prof + 1) : null;
      if (T && !T.mod) return tipo === 'en' ? elemento(T) : T;
    }
    return null;
  };
  /** De qué son los elementos de una lista, un mapa o un Optional. */
  const elemento = (T, prof = 0) => {
    if (!T) return null;
    if (T.el) return T.el;
    const canal = T.t && T.t.match(/^\s*(?:<-)?\s*chan(?:<-)?\s+(.+)$/);
    if (canal) return { t: canal[1], f: T.f, l: T.l };
    if (T.t) {
      const t = leerT(T.t);
      if (t && t.el) return { t: t.el, f: T.f, l: T.l };
      const a = t && prof < 4 && !clases.has(t.n) && (apodos.get(t.n) || []).filter((x) => parientesDe(T.f).has(extDe(x.f)));
      if (a && a.length) return elemento(a.find((x) => x.f === T.f) || a[0], prof + 1); // type Cajas = Vec<Caja>
    }
    const c = claseDelTipo(T); // type nodos []*nodo
    if (c && c.ext === 'rs') {
      const de = leer(c.f).match(new RegExp(`\\bIterator\\s+for\\s+${literal(c.n)}\\b[^;]{0,400}?\\btype\\s+Item\\s*=\\s*([^;]{1,200});`)); // impl Iterator for Cajas { type Item = Caja; }
      return de ? { t: de[1], f: c.f, l: c.l } : null;
    }
    const lista = c && c.ext === 'go' && (abierto(c.f).lineas[c.l - 1] || '').match(/\btype\s+\w+\s+((?:\[|map\[).+)$/);
    return lista ? elemento({ t: lista[1].replace(/\s*(?:\/\/.*)?$/, ''), f: c.f, l: c.l }) : null;
  };
  /** La clase del repo de un tipo. undefined: es de fuera. null: no se sabe. */
  const claseDelTipo = (T) => {
    if (!T || T.el || T.mod || T.lit) return null;
    if (T.c) return T.c;
    if (T.fuera) return undefined;
    const t = leerT(T.t);
    if (!t) return null;
    if (T.opt === undefined && t.envuelto) T.opt = true;
    const c = claseEn(T.f, t.q ? `${t.q}.${t.n}` : t.n, T.l);
    return c || !(/\.(?:pas|pp|dpr|lpr|inc)$/.test(T.f) ? /^(?:T|K|V|Variant)$/ : /^(?:[A-Z]\d?|T[A-Z]\w*|_\w*|Any|any|Self|Object|object|dynamic|Dynamic|Union|TypeVar|Callable|unknown|mixed|id|var|auto)$/).test(t.n) ? c : null; // en Pascal toda clase empieza con T
  };
  const campos = new Map();
  /** El tipo de un campo o una propiedad de la clase. */
  const campo = (c, r, prof = 0) => {
    const k = `${c.f}|${c.completo}|${c.l}|${r}`;
    if (campos.has(k)) return campos.get(k);
    campos.set(k, null);
    let T = null;
    for (const p of linaje(c)) {
      if (p.fuera) continue;
      if (p.ext === 'php' || p.ext === 'js') {
        const i = donde(abierto(p.f), r).find((j) => j >= p.l && j < p.fin && new RegExp(`^\\s*(?:(?:private|public|protected|static|readonly)\\s+)*[$#]?${literal(r)}\\s*[;=]|^\\s*this\\.${literal(r)}\\s*=`).test(abierto(p.f).lineas[j]));
        T = i === undefined ? null : documentado(p.f, i + 1, 'var');
        if (T) break;
      }
      const vale = (i, l) => {
        const s = simbolo(p.f, i + 1);
        if (p.proto && !(s && (s[0] === p.completo || s[0].startsWith(`${p.completo}.`)) && new RegExp(`(?<![\\w$.])(?:this|self|that|_this|vm|me)\\.${literal(r)}(?![\\w$])`).test(l))) return false; // sus métodos van sueltos por el archivo
        return !s || s[0] === p.completo || /^(?:pas|pp|dpr|lpr|inc)$/.test(p.ext) || new RegExp(`(?:\\b(?:self|this|cls)\\.|\\$this->|this->|@|\\b(?:private|public|protected|readonly|val|var)\\s+(?:readonly\\s+)?(?:[\\w<>]+\\s+)?\\$?)${literal(r)}(?![\\w$])`).test(l);
      };
      const ds = declara(p.f, r, p.proto ? 0 : p.l - 1, p.proto ? 1e6 : p.fin, { vale, tope: 40 });
      T = seguir([...ds.filter((d) => d[0] === 't'), ...ds.filter((d) => d[0] !== 't').reverse()].slice(0, 6), p.f, prof + 1); // lo declarado manda; si no, su primer valor
      if (T) break;
      const suyo = p.virtual && DE_JS.ext.split(' ').includes(p.ext) && mapa[p.f][1].find((y) => y[0] === p.completo); // const api = { banco: new Banco(), cobrar() { this.banco… } }
      const escrito = suyo ? codigoDe(abierto(p.f), suyo[1] - 1) : '';
      const abre = escrito.search(/=\s*(?:[\w.]+\(\s*)?\{[^{}]*$/);
      if (abre >= 0 && (T = guardado({ lit: `${suyo[1] - 1}|${escrito.indexOf('{', abre)}`, f: p.f }, r, prof + 1))) break;
    }
    if (!T && !prof && c.ext === 'h' && !c.parte) for (const [f, suyas] of enArchivo) {
      const otra = /\.mm?$/.test(f) && suyas.get(c.completo);
      if (otra && otra !== c && (T = campo({ ...otra, padres: [], linaje: undefined, parte: true }, r, 1))) break;
    }
    campos.set(k, T);
    return T;
  };
  let corte = {}; // en la línea que se mira, lo declarado después del uso no cuenta: r.Route("/", func(r chi.Router) {
  const globales = new Map();
  /** Lo que se declara fuera de toda función del archivo. */
  const global = (f, r, prof) => {
    const k = `${f}|${r}`;
    if (!globales.has(k)) {
      globales.set(k, null);
      globales.set(k, seguir(declara(f, r, 0, 1e6, { vale: (j) => arribaDelTodo(f, j, r) }).reverse(), f, prof));
    }
    return globales.get(k);
  };
  /** Una variable de otro archivo del repo, y qué es: import { api } from './api' · from app.db import sesion · caja.Principal en Go. */
  const deCarpeta = una((dir) => Object.keys(mapa).filter((g) => /\.go$/.test(g) && path.posix.dirname(g) === dir));
  const enPaquete = una((k) => {
    const [dir, n] = k.split('|');
    const re = new RegExp(`^(?:var\\s+|\\t)${literal(n)}\\b`, 'm');
    for (const g of deCarpeta(dir)) {
      const T = re.test(leer(g)) && global(g, n, 1);
      if (T) return T;
    }
    return null;
  });
  /** El archivo que trae `algo` cuando se escribe q.algo: import caja as q. */
  const traido = una((k) => {
    const [f, q, n] = k.split('|');
    const de = vieneDe(f, q, n, mapa, leer, null);
    return de && !de.includes('|') ? de : undefined;
  });
  const importada = una((k) => {
    const [f, q, n] = k.split('|');
    if (/\.go$/.test(f)) {
      const dir = q ? carpetaGo(`${f}|${q}`) : path.posix.dirname(f);
      return dir ? enPaquete(`${dir}|${n}`) : null;
    }
    if (!EXT_GENERAL.test(f) || /\.gd$/.test(f)) return null;
    const deGolpe = /\bexport\s+default\s+(?:new\b|\{)|\bmodule\.exports\s*=\s*(?:new\b|\{)/;
    const enBloque = (x, y) => { // lo que un archivo de CommonJS exporta de una vez, en un objeto
      const j = leer(x).includes('module.exports') ? abierto(x).lineas.findIndex((l) => l.length < 1000 && /^\s*module\.exports\s*=\s*\{/.test(l)) : -1;
      return j >= 0 && clavesDe(`${x}|${j}|${codigoDe(abierto(x), j).indexOf('{')}`).claves.has(y) ? { lit: `${j}|${codigoDe(abierto(x), j).indexOf('{')}`, f: x } : null;
    };
    const vale = (x, y) => Boolean(y !== 'default' && enBloque(x, y)) || (y === 'default' ? deGolpe : new RegExp(`^(?:export\\s+)?(?:(?:const|let|var)\\s+)?${literal(y)}\\s*(?::[^=\\n]{1,200})?=(?!=)|\\bexports\\.${literal(y)}\\s*=(?!=)`, 'm')).test(leer(x));
    const [g, o] = (vieneDe(f, q || n, n, mapa, leer, null, 0, vale) || '').split('|');
    if (!g || g === f) return null;
    const suyo = o || n;
    const j = abierto(g).lineas.findIndex((l) => l.length < 1000 && (suyo === 'default' ? deGolpe : new RegExp(`\\bexports\\.${literal(suyo)}\\s*=(?!=)`)).test(l));
    const B = j < 0 && suyo !== 'default' && enBloque(g, suyo);
    if (B) return guardado(B, suyo, 1);
    if (j < 0) return global(g, suyo, 1);
    return tipoDe(entera(abierto(g).lineas[j].replace(/^.*?(?:=|\bdefault\b)\s*/, ''), g, j), g, j, 1);
  });
  /** En Python, ¿la línea que se mira está dentro de una lambda que recibe a r? */
  const enLambda = (r, f, i) => {
    if (i !== corte.i || f !== corte.f || !/\.(?:pyx?|ipynb)$/.test(f) || !corte.antes.includes('lambda')) return false;
    return [...corte.antes.matchAll(/\blambda\b([^:]*):/g)].some((m) => {
      if (!(m[1].match(/\w+/g) || []).includes(r)) return false;
      let hondo = 0;
      for (const c of corte.antes.slice(m.index + m[0].length)) {
        if ('([{'.includes(c)) hondo++;
        else if ((')]}'.includes(c) && !hondo--) || (c === ',' && !hondo)) return false; // ya se cerró
      }
      return true;
    });
  };
  const variables = new Map();
  const encadenadas = new Set();
  const variable = (r, f, i, prof) => {
    const s = simbolo(f, i + 1);
    const k = `${f}|${r}|${i}|${i === corte.i && f === corte.f ? corte.antes.length : ''}`;
    if (variables.has(k)) return variables.get(k);
    variables.set(k, null);
    if (s && /^result$/i.test(r) && /\.(?:pas|pp|dpr|lpr|inc)$/.test(f)) { // en Pascal, lo que va a devolver la función
      const m = abierto(f).lineas.slice(s[1] - 1, s[1] + 10).join(' ').slice(0, 1200).match(/^[^;()]*(?:\([^()]*\))?\s*:\s*([\w.]+(?:<[^;]*>)?)\s*;/);
      if (m) return variables.set(k, { t: m[1], f, l: s[1] }).get(k);
    }
    const rama = enRama(r, f, i) || (enLambda(r, f, i) && (seguir(declara(f, r, i, i + 1), f, prof) || { mod: r, f }));
    if (rama) return variables.set(k, rama.mod ? null : rama).get(k);
    const enFuncion = s && !deClase.has(`${f}:${s[1]}`);
    let firma = -1; // hasta aquí llega la firma: sus parámetros se ven siempre
    if (enFuncion) for (firma = s[1] - 1; firma < i && firma < s[1] + 40 && !/(?:[{:=]|=>|\bdo|\bthen)\s*(?:(?:\/\/|#).*)?$/.test(abierto(f).lineas[firma]); ) firma++;
    const deFuera = (j) => arribaDelTodo(f, j, r);
    const ds = declara(f, r, enFuncion ? s[1] - 1 : 0, i + 1, { ve: true, firma, vale: enFuncion ? null : deFuera });
    const firmes = ds.filter((d) => !d.debil);
    const sobreSi = firmes.length > 2 && new RegExp(`^\\s*${literal(r)}\\s*(?:\\?\\.|\\.|->)`);
    const cadenaDe = `${f}|${r}|${enFuncion ? s[1] : 0}`;
    if (sobreSi && !encadenadas.has(cadenaDe) && firmes.filter((d) => d[0] === '=' && sobreSi.test(d[1])).length > 2) {
      encadenadas.add(cadenaDe); // e = e.con(1); e = e.con(2); …: de la primera a la última, para no agotar los saltos
      const suya = new RegExp(`(?<![\\w$.])${literal(r)}\\s*:?=\\s*${literal(r)}\\s*(?:\\?\\.|\\.|->)`);
      for (const j of donde(abierto(f), r).filter((j) => j >= (enFuncion ? s[1] - 1 : 0) && j < i).slice(0, 200)) if (suya.test(abierto(f).lineas[j])) variable(r, f, j, 0);
    }
    let T = seguir(firmes, f, prof);
    const deRequire = ([tipo, que]) => /^\s*(?:await\s+)?(?:require|import)\s*\(/.test((tipo === 'des' ? que.e : tipo === '=' && que) || '');
    const recibido = enFuncion && firmes.length > 0 && firmes.every((d) => (d[0] === 'lam' || d[0] === '=') && d[2] <= firma); // const ver = (caja) => { … } · function ver(caja = otra())
    if (!T && (recibido || (!firmes.length && esRecibida(r, f, i)))) {
      if (enFuncion) T = prestada(r, f, s) || documentado(f, s[1], 'param', r); // function pagar(api) no usa el api del archivo
    } else if (!T && firmes.every(deRequire)) {
      if (SIN_OBJETO.test(f)) for (const c of clasesEn(f, i + 1)) if ((T = campo(c, r, prof))) break;
      if (!T && enFuncion) T = prestada(r, f, s) || documentado(f, s[1], 'param', r);
      if (!T) T = global(f, r, prof);
      if (!T) T = seguir(ds, f, prof);
      if (!T && ds.every(deRequire)) T = importada(`${f}||${r}`);
    }
    if (/\.luau?$/.test(f) && (!T || T.lit) && leer(f).includes('setmetatable')) { // setmetatable(o, self)
      const re = new RegExp(`\\bsetmetatable\\s*\\(\\s*${literal(r)}\\s*(?=,)`);
      for (const j of donde(abierto(f), r).filter((j) => j >= (enFuncion ? s[1] - 1 : 0) && j <= i && re.test(abierto(f).lineas[j])).slice(-3)) {
        const l = codigoDe(abierto(f), j);
        const U = metatabla(entera(l.slice(l.search(re)).replace(re, ''), f, j), f, j, prof);
        if (U) T = U;
      }
    }
    // function ver(array $cajas), con @param Caja[] $cajas: el comentario dice más que el tipo
    const SIN_DECIR = /^\??(?:array|iterable|mixed|object|\\?(?:Collection|Traversable|Iterator|Generator))$/;
    if (enFuncion && /\.php$/.test(f) && (T ? T.t && SIN_DECIR.test(T.t.trim()) : firmes.some((d) => d[0] === 't' && SIN_DECIR.test(d[1].trim())))) T = documentado(f, s[1], 'param', r) || T;
    variables.set(k, T);
    return T;
  };
  /** En pytest un parámetro sin tipo es lo que devuelve la función con su nombre: def test_x(caja) usa @pytest.fixture def caja(). */
  const prestada = (r, f, s) => {
    if (!/\.pyi?$/.test(f) || !new RegExp(`\\(([^)]*[\\s,(])?${literal(r)}\\s*[,)]`).test(abierto(f).lineas.slice(s[1] - 1, s[1] + 12).join(' '))) return null;
    const xs = (fns.get(r) || []).filter((x) => !x.clase && /@(?:\w+\.)*fixture\b/.test(abierto(x.f).lineas.slice(Math.max(0, x.s[1] - 4), x.s[1]).join('\n')));
    const x = xs.find((y) => y.f === f) || cercana(f, xs);
    return x ? devuelve(x, null, 1) : null;
  };
  const devueltos = new Map();
  /** Lo que devuelve una función: lo que declara o, si no lo dice, lo que se ve en sus return. */
  const devuelve = (x, objeto, prof = 0, llamada) => {
    if (llamada) {
      const caben = porTipo(lasQueCaben(x, llamada[0]), llamada, prof);
      const justas = caben.filter((y) => pide(`${y.f}|${y.s[1]}`, y)[1] === cuantos(llamada[0])); // sin rellenar nada con su valor por defecto ni usar los puntos suspensivos: esa gana
      const xs = justas.length ? justas : caben;
      if (xs.length > 1) { // si no todas devuelven lo mismo, no se sabe cuál es
        const Ts = xs.map((y) => devuelve(y, objeto, prof));
        const de = Ts.map((T) => (T && claseDelTipo(T)) || null);
        if (de.some((y) => y !== de[0] && !(y && de[0] && misma(y, de[0])))) return null;
      }
      x = xs[0];
    }
    const k = `${x.f}|${x.s[1]}|${x.completo}`;
    let T = devueltos.get(k);
    if (T === undefined) {
      devueltos.set(k, null);
      devueltos.set(k, (T = leerDevuelto(x, prof)));
    }
    return T && T.mismo ? objeto || (x.clase ? { c: claseDeFn(x) } : null) : llamada && T && T.t ? segunRecibe(T, x, llamada, prof) : T;
  };
  /**
   * Lo que devuelve depende de lo que recibe: def armar(cls: type[T]) -> T · get<T>(clase: Type<T>): T · <T> T dame(Class<T> clase) · igual<T>(x: T): T.
   * Manda el genérico escrito en la llamada, dame<Caja>(); si no, la clase o el objeto que se le pasa.
   */
  /** Los argumentos de una llamada, o los parámetros de una firma, por separado. */
  const partir = (y) => {
    const out = [];
    for (let resto = y; resto.trim() && out.length < 20; resto = resto.slice(primero(resto).length + 1)) out.push(primero(resto).trim());
    return out;
  };
  /** Cuántos argumentos piden esos parámetros, y cuántos admiten. */
  const admite = (parametros, ext) => {
    const xs = partir(parametros).filter((y, j) => j || !(ext === 'cs' ? /^this\s/ : /^this\s*:/).test(y));
    const muchos = (y) => /\.\.\.|\bvararg\b|\bparams\b|\*$/.test(y);
    return [xs.filter((y) => !/=(?!>)/.test(y) && !(/^[cm]?tsx?$/.test(ext) && /^\w+\s*\?/.test(y)) && !muchos(y)).length, xs.some(muchos) ? Infinity : xs.length];
  };
  const parametros = una((k, x) => {
    const firma = abierto(x.f).lineas.slice(x.s[1] - 1, x.s[1] + 10).join(' ').slice(0, 1200);
    const en = firma.search(new RegExp(`(?<![${LETRAS}$])${literal(x.n)}\\s*(?:<[^()]*>|\\[[^()]*\\])?\\s*\\(`, 'u'));
    const abre = en < 0 ? -1 : firma.indexOf('(', en + x.n.length);
    const cierra = abre < 0 ? -1 : firma.length - trasParentesis([firma], 0, abre).length - 1;
    return cierra > abre ? firma.slice(abre + 1, cierra) : null;
  });
  const pide = una((k, x) => ((y) => (y === null ? [0, Infinity] : admite(y, x.ext)))(parametros(k, x)));
  const cuantos = (s) => partir(s.args || '').length + (s.bloque ? 1 : 0);
  const cabe = (n, [min, max]) => n >= min && n <= max;
  /** De varias que se llaman igual, las que admiten esa cantidad de argumentos: caja.nombre() y caja.nombre("a") no devuelven lo mismo. */
  const lasQueCaben = (x, s) => {
    if (!s.llama || !SOBRECARGA.test(x.ext)) return [x];
    const todas = fns.get(x.n) || [];
    const n = cuantos(s);
    if (!x.clase) { // export function dar(): Nombre; export function dar(x: string): Caja;
      const xs = /^[cm]?tsx?$/.test(x.ext) ? todas.filter((y) => y.f === x.f && y.completo === x.completo) : [x];
      const firmas = xs.length > 1 ? xs.slice(0, -1).filter((y) => cabe(n, pide(`${y.f}|${y.s[1]}`, y))) : [];
      return firmas.length ? firmas : [x];
    }
    if (todas.length < 2) return [x];
    for (const p of linaje(claseDeFn(x))) { // la que cabe puede ser la de su madre
      const xs = p.fuera ? [] : todas.filter((y) => y === x || (y.clase === p.n && misma(claseDeFn(y), p)));
      if (xs.length === 1 && xs[0] === x && p === linaje(claseDeFn(x))[0] && !padres(p).some((y) => !y.fuera)) return xs;
      const ys = xs.filter((y) => cabe(n, pide(`${y.f}|${y.s[1]}`, y)));
      if (ys.length) return ys;
    }
    return [x];
  };
  /** De las que piden la misma cantidad, la que recibe esos tipos: buscar(Clave clave) y buscar(Class<?> tipo). */
  const porTipo = (xs, [s, f, i], prof) => {
    if (xs.length < 2 || prof > 3 || !(s.args || s.bloque)) return xs;
    const args = partir(s.args || '').slice(0, 6).map((a) => {
      if (/(?:\.class|::class(?:\.java)?)$/.test(a)) return { n: /^(?:Class|KClass)$/ };
      if (/^(?:""|"|')/.test(a)) return { n: /^(?:String|string|str|CharSequence|StaticString|string_view)$/ };
      if (/^-?\d/.test(a)) return { n: /^(?:u?int(?:\d+_t)?|Int|Integer|long|Long|short|double|Double|float|Float|number|decimal|size_t)$/ };
      const T = /^(?:new\s+)?[\w$.]+(?:\(.*\))?$/s.test(a) ? tipoDe(a, f, i, prof + 1) : null;
      const c2 = T && claseDelTipo(T);
      const y = T && T.t && leerT(T.t);
      return c2 ? { c: c2 } : y && /^[A-Z]\w/.test(y.n) ? { n: new RegExp(`^${literal(y.n)}$`) } : null;
    });
    const calza = (x) => {
      const pedidos = partir(parametros(`${x.f}|${x.s[1]}`, x) || '');
      const suyos = pedidos.map((y) => {
        const m = y.replace(/=(?!>).*$/s, '').match(/^[^:()]*[\w$?]\s*:(?!:)\s*(.+)$/s) || y.replace(/^(?:(?:@[\w.]+(?:\([^)]*\))?|final|const|in|out|ref|params)\s+)+/, '').match(/^(.+?)[\s&*]+\w+(?:\s*=.*)?$/s);
        const z = m && leerT(m[1]);
        return z && z.n;
      });
      let k = 0;
      if (s.bloque) { // caja.nombre("a") { … }: el bloque es el último, y ahí va una función
        if (!/[-=]>|\bsuspend\b|&\w+$/.test(pedidos[pedidos.length - 1] || '')) return -1;
        k++;
      }
      for (const [j, a] of args.entries()) {
        if (!a || !suyos[j]) continue;
        const va = a.c ? linaje(a.c).some((p) => p.n === suyos[j]) : a.n.test(suyos[j]);
        if (!va && (/^[A-Z]\w/.test(suyos[j]) || a.c || !/^\w$/.test(suyos[j]))) return -1;
        k += va ? 1 : 0;
      }
      return k;
    };
    const ks = xs.map(calza);
    const mejor = Math.max(...ks);
    return mejor > 0 ? xs.filter((_, j) => ks[j] === mejor) : xs;
  };
  /** Lo mismo con las que solo se declaran, en una clase o interfaz de TypeScript: nombre(): Nombre; nombre(x: string): Caja; */
  const declaradas = una((k, c, n) => {
    const x = abierto(c.f);
    const re = new RegExp(`^\\s*(?:(?:public|private|protected|static|abstract|override|async)\\s+)*${literal(n)}\\??\\s*(?:<[^()]*>)?\\s*\\(`);
    return donde(x, n).filter((j) => j >= c.l && j < c.fin && re.test(x.lineas[j])).flatMap((j) => {
      const junto = x.lineas.slice(j, j + 12).join('\n').slice(0, 1500);
      const abre = junto.match(re)[0].length - 1;
      const resto = trasParentesis([junto], 0, abre);
      const m = resto.match(/^\s*:\s*([^\n;{}]+)(;|\n|$)/);
      return m ? [{ t: m[1].trim(), l: j + 1, pide: admite(junto.slice(abre + 1, junto.length - resto.length - 1), 'ts') }] : [];
    });
  });
  const segunRecibe = (T, x, [s, f, i], prof) => {
    const t = leerT(T.t);
    const v = t && [t.n, (t.el || '').trim()].find((y) => /^_?(?:[A-Z]\d?|T[A-Z_]\w*|[A-Z]\w*T|[A-Z]\w*_co)$/.test(y) && !clases.has(y));
    if (!v || !s.llama || prof > 4) return T;
    const U = pasado(v, x, s, f, i, prof);
    return U ? (t.n === v ? U : { el: U }) : T;
  };
  /** Qué es el genérico `v` de la función x en esa llamada. */
  const pasado = (v, x, s, f, i, prof) => {
    const firma = abierto(x.f).lineas.slice(x.s[1] - 1, x.s[1] + 10).join(' ').slice(0, 1200);
    const en = firma.search(new RegExp(`(?<![${LETRAS}$])${literal(x.n)}\\s*[<(\\[]`, 'u'));
    if (en < 0) return null;
    const g = firma.slice(en + x.n.length).match(/^\s*[<\[]([^()]*?)[>\]]\s*\(/) || firma.slice(0, en).match(/<([^()]*)>[^<>]*$/);
    const suyos = g ? partir(g[1]) : [];
    const k = suyos.findIndex((y) => new RegExp(`^(?:(?:reified|in|out|const)\\s+)*${literal(v)}\\b`).test(y));
    const dado = s.gen && k >= 0 && partir(s.gen)[k];
    if (dado) return { t: dado, f, l: i + 1 };
    if (s.args) {
      const abre = firma.indexOf('(', en + x.n.length);
      const cierra = abre < 0 ? -1 : firma.length - trasParentesis([firma], 0, abre).length - 1;
      const pide = cierra > abre ? partir(firma.slice(abre + 1, cierra)).filter((y) => !/^(?:self|cls|\/|\*)$/.test(y)) : [];
      const con = literal(v);
      const comoClase = new RegExp(`\\w*(?:type|class|ctor|constructor|newable|token)\\w*\\s*[<\\[]\\s*(?:out\\s+|\\?\\s*extends\\s+)?${con}\\s*[>\\]]|\\bnew\\s*\\([^()]*\\)\\s*(?:=>|:)\\s*${con}\\b|\\bCallable\\[.*,\\s*${con}\\s*\\]`, 'i');
      const comoEs = new RegExp(`:\\s*${con}\\s*(?:=|$)|^(?:final\\s+)?${con}\\s+\\w+$`);
      const n = pide.findIndex((y) => comoClase.test(y));
      const j = n < 0 ? pide.findIndex((y) => comoEs.test(y)) : n;
      const arg = j >= 0 && partir(s.args)[j];
      const R = arg ? tipoDe(arg.replace(/^typeof\s*\(\s*([\w.]+)\s*\)$/, '$1').replace(/(?:\.class|::class(?:\.java)?|\.self)$/, ''), f, i, prof + 1) : null;
      if (R && !R.mod && (n < 0 || R.estatica)) return n < 0 ? R : { c: R.c };
    }
    const otro = k >= 0 && (suyos[k].match(/=\s*([A-Z]\w*)$/) || [])[1]; // get<TInput = any, TResult = TInput>
    return otro && otro !== v && prof < 5 && suyos.some((y) => y.split(/\W/)[0] === otro) ? pasado(otro, x, s, f, i, prof + 1) : null;
  };
  const leerDevuelto = (x, prof) => {
    const a = abierto(x.f);
    const armado = (enArchivo.get(x.f) || new Map()).get(x.completo);
    if (armado && armado.objeto) return { c: armado };
    const { ext, f, s, n } = x;
    if (/^(?:pl|pm|t)$/.test(ext)) return null; // Perl no dice qué devuelve, y a ? b(1) : c no es un tipo
    const zona = a.lineas.slice(s[1] - 1, Math.min(s[7], s[1] + 14));
    let firma = zona.join('\n').slice(0, 1500);
    let i = firma.search(new RegExp(`(?<![${LETRAS}$])${literal(n)}(?![${LETRAS}$])`, 'u'));
    if (i < 0) return null;
    const antes = firma.slice(0, i);
    let j = firma.indexOf('(', i);
    let cola = '';
    if (j >= 0) {
      let k = 0;
      for (let p = j; p < firma.length; p++) {
        if (firma[p] === '(') k++;
        else if (firma[p] === ')' && !--k) {
          cola = firma.slice(p + 1);
          break;
        }
      }
    }
    const tipo = (t) => {
      if (/^\??(?:self|static|Self|\$?this)\s*(?:$|[;{|])/.test(String(t || '').trim())) return { mismo: true };
      const y = t && leerT(t);
      if (!y || /^(?:void|None|Unit|bool|int|str|string|number|boolean|error)$/.test(y.n)) return null;
      return /^(?:Self|this|static|self|\$this)$/.test(y.n) || /^this\.type/.test(t) ? { mismo: true } : { t, f, l: s[1] };
    };
    let m;
    if (/^(?:fs[xi]?|mli?)$/.test(ext)) { // let abrir x : Caja = … · let abrir () = Caja()
      const r = firma.slice(i + n.length);
      let p = 0;
      for (let k = 0; p < r.length && !(r[p] === '=' && !k); p++) k += '([{'.includes(r[p]) ? 1 : ')]}'.includes(r[p]) ? -1 : 0;
      if ((m = r.slice(0, p).match(/:\s*([^:()]+?)\s*$/))) return tipo(m[1]);
      cola = r.slice(p);
    }
    if (/^psm?1$/.test(ext) && (m = antes.match(/\[([\w.]+(?:\[\])?)\]\s*$/) || firma.match(/\[OutputType\(\s*\[([\w.]+(?:\[\])?)\]/i))) return tipo(m[1]); // [Caja] Crear() { … }
    if (ext === 'go') {
      m = cola.match(/^\s*\(\s*(?:\w+\s+(?=[*[\w]))?([^,)]+)/) || cola.match(/^\s*([^\s({][^{\n]*?)\s*(?:\{|$)/);
      return m ? tipo(m[1]) : null;
    }
    if (/^(java|cs|c|h|cc|cpp|cxx|hh|hpp|hxx|ino|cu|m|mm|dart|groovy|gradle|svh?)$/.test(ext)) {
      const tipada = antes.replace(/^\s*(?:(?:public|private|protected|internal|static|final|abstract|synchronized|default|native|virtual|override|async|sealed|new|function|automatic|local|extern|pure)\s+|<[^;(){}=]*?>\s+(?=[\p{L}_$]))+/u, ''); // public <T> List<T> todas(…)
      m = tipada.match(/((?:[\p{L}_$][\p{L}\p{N}_$]*(?:\.|::))*[\p{L}_$][\p{L}\p{N}_$]*(?:\s*<[^;(){}]*>)?(?:\[\])*)[\s*&?]*(?:[\w$]+::)*$/u);
      const T = m && !NO_ES_TIPO.test(m[1]) ? tipo(m[1]) : null;
      if (T || ext !== 'dart') return T;
    }
    m = cola.match(/^\s*(?:->|:)\s*([^{\n=;]+(?:\n?[^{\n=;]+)?)/);
    if (/^kts?$/.test(ext) && x.clase && /^\s*=\s*(?:this\.)?(?:apply|also)\s*\{/.test(cola)) return { mismo: true }; // fun con(x: Int) = apply { … }
    if (m && !(ext === 'py' && !/^\s*->/.test(cola))) return tipo(m[1].replace(/[:,]\s*(?:\.\.\.|pass\b.*)?\s*$/, '').replace(/\bwhere\b.*$/, ''));
    if (/^(?:pas|pp|dpr|lpr|inc)$/.test(ext)) return (m = firma.slice(i + n.length).match(/^\s*(?:\((?:[^()]|\([^()]*\))*\))?\s*:\s*([\w.]+(?:<[^;]*>)?)/)) ? tipo(m[1]) : null;
    if (/^(?:vb|bas|frm|vbs)$/.test(ext)) return (m = firma.slice(i + n.length).match(/^\s*(?:\((?:[^()]|\([^()]*\))*\))?[ \t]+As[ \t]+(?:New[ \t]+)?([\w.]+(?:\(Of[^()]*\))?)/i)) ? tipo(m[1]) : null;
    // No lo declara: lo dice su comentario o, si todos sus return dan lo mismo, eso devuelve
    const dicho = documentado(f, s[1], 'return');
    if (dicho && tipo(dicho.t)) return tipo(dicho.t);
    if (prof > 4 || !/^(pyx?|ipynb|[cm]?[jt]sx?|vue|svelte|astro|rb|rake|cr|php|kts?|scala|sc|lua|dart|gd|fs[xi]?|mli?|psm?1)$/.test(ext)) return null;
    let T = null;
    const deBloque = /^(?:fs[xi]?|mli?|scala|sc)$/.test(ext) && /^[^=\n]*=[ \t]*(?:\{[ \t]*)?(?:\/\/.*|\(\*.*)?\n/.test(cola); // let armar () =⏎ let b = Caja()⏎ b
    const directo = !deBloque && cola.match(/^\s*=(?:>|(?!>))\s*([^\s{].*)/); // fun nueva() = Caja() · nueva() => new Caja()
    const lineas = directo ? [[directo[1], s[1] - 1]] : [];
    if (!directo) for (let k = s[1] - 1; k < s[7] && k < s[1] + 200; k++) {
      const r = a.lineas[k].match(/^\s*(?:if\b.*[:)]\s*)?return\b[ \t]*(\S.*)$/);
      if (r && !(a.tipo[k] & (COMENTA | TEXTO))) lineas.push([r[1], k]);
      const corta = !r && k === s[1] - 1 && a.lineas[k].length < 1000 && a.lineas[k].match(/\{\s*return\s+([^;{}]+)/); // abrir() { return new Caja(); }
      if (corta) lineas.push([corta[1], k]);
    }
    if (/^(?:pyx?|ipynb)$/.test(ext) && !lineas.length && /@(?:\w+\.)*(?:fixture|(?:async)?contextmanager)\b/.test(a.lineas.slice(Math.max(0, s[1] - 4), s[1]).join('\n'))) for (let k = s[1]; k < s[7] && k < s[1] + 200; k++) {
      const r = a.lineas[k].match(/^\s*yield\b[ \t]*(\S.*)$/); // lo que prestan
      if (r && !(a.tipo[k] & (COMENTA | TEXTO))) lineas.push([r[1], k]);
    }
    if (/^(?:rb|rake|cr)$/.test(ext) && !lineas.length && s[7] - s[1] > 1 && s[7] - s[1] < 200) lineas.push([a.lineas[s[7] - 2].trim(), s[7] - 2]); // en Ruby, lo último es lo que devuelve
    if ((deBloque || /^(?:fs[xi]?|mli?|psm?1)$/.test(ext)) && !lineas.length && s[7] - s[1] < 200) { // y en F#, OCaml, Scala y PowerShell
      const k = /^(?:ps|sc)/.test(ext) && /^\s*\}/.test(a.lineas[s[7] - 1]) ? s[7] - 2 : s[7] - 1;
      let j = s[1]; // la primera línea del cuerpo: si la última está más adentro, es solo el final de una expresión
      while (deBloque && j < k && !/=\s*(?:\{\s*)?(?:\/\/.*|\(\*.*)?$/.test(a.lineas[j - 1])) j++;
      if (k >= s[1] && !(deBloque && sangriaDe(a.lineas[k]) !== sangriaDe(a.lineas[j]))) lineas.push([a.lineas[k].trim(), k]);
    }
    if (/^(rb|cr)$/.test(ext) && /^\s*self\s*$/.test(a.lineas[s[7] - 2] || '')) return { mismo: true };
    for (const [e, k] of lineas.slice(0, 6)) {
      if (/^(?:None|null|nil|undefined|false|true)\b/.test(e)) continue;
      const U = /^(?:this|self|\$this)\s*;?\s*$/.test(e) ? { mismo: true } : tipoDe(e, f, k, prof + 1);
      if (U && U.lit && !T && lineas.length === 1) return U; // return { caja: new Caja() }
      const c = U && (U.mismo ? 'mismo' : claseDelTipo(U));
      if (!c) return null;
      if (T && (T.mismo ? 'mismo' : claseDelTipo(T)) !== c) return null;
      T = U;
    }
    return T;
  };
  /** La función suelta que aquí se llama así. */
  const funcionEn = (n, f, i) => {
    const fam = parientesDe(f);
    const xs = (fns.get(n) || []).filter((x) => fam.has(x.ext));
    if (!xs.length) {
      if (!EXT_GENERAL.test(f) || /\.gd$/.test(f) || !apodada(f, n)) return null;
      const [g, o] = (vieneDe(f, n, n, mapa, leer, null) || '').split('|');
      return (o && (fns.get(o) || []).find((x) => !x.clase && x.f === g)) || null;
    }
    if (SIN_OBJETO.test(f)) for (const c of clasesEn(f, i + 1)) {
      const m = metodoDe(c, n);
      if (m) return m;
    }
    const sueltas = xs.filter((x) => !x.clase);
    const aqui = sueltas.filter((x) => x.f === f);
    if (aqui.length) return aqui[0];
    if (/\.go$/.test(f)) return sueltas.find((x) => path.posix.dirname(x.f) === path.posix.dirname(f)) || null;
    if (EXT_GENERAL.test(f)) {
      const de = vieneDe(f, n, n, mapa, leer, null);
      return de ? sueltas.find((x) => x.f === de) || null : null;
    }
    const dosVeces = sueltas.length > 1 && /\.(?:pas|pp|dpr|lpr|inc)$/.test(f) && sueltas.every((x) => x.f === sueltas[0].f); // en interface y en implementation
    return sueltas.length === 1 || dosVeces ? sueltas[0] : null;
  };
  /** La clase que se pide entre <> o como argumento: contenedor.get(Caja). */
  const pedida = (s, f, i) => {
    if (!s.llama || !DA_LO_PEDIDO.test(s.n)) return null;
    const g = s.gen && leerT(s.gen);
    const n = g ? (g.q ? `${g.q}.${g.n}` : g.n) : ((s.args || '').match(/(?:^|,)\s*(?:typeof\s*\(\s*)?((?:[\p{L}_$][\w$]*\.)*\p{Lu}[\w$]*?)(?:\.class|::class(?:\.java)?|\.self|\))?\s*(?=,|$)/u) || (/^(?:ForeignKey|OneToOneField)$/.test(s.n) && (s.args || '').match(/^\s*["'](?:\w+\.)*(\p{Lu}\w*)["']/u)) || [])[1];
    const c = n && claseEn(f, n, i + 1);
    return c ? { c, opt: true } : null;
  };
  /** session.query(Caja), listOf(Caja()): muchas. */
  const varias = (s, f, i, prof) => {
    if (!s.llama || !DA_VARIAS.test(s.n) || !s.arg) return null;
    const T = tipoDe(s.arg, f, i, prof + 1);
    return T && !T.mod && !T.fuera && claseDelTipo(T) ? { el: { c: claseDelTipo(T) } } : null;
  };
  /** Lo que da un modelo de Django, Rails, Laravel, Sequelize o un repositorio de Spring: Pedido.objects.get(…), Pedido.where(…).first. */
  const deOrm = (c, s, T) => {
    const de = (extra) => ({ c, opt: true, ...extra });
    if (/^(?:java|kts?|cs|ts)$/.test(c.ext)) {
      const m = (abierto(c.f).lineas.slice(c.l - 1, c.l + 2).join(' ').match(/(?:Repository|Repo|Dao|DAO|Mapper)\s*<\s*(\w+)/) || [])[1];
      const e = m && m !== c.n && claseEn(c.f, m, c.l);
      if (e) return /^(?:findAll|saveAll|getAll|find|list|toList|query)\w*$/i.test(s.n) && !/^find(?:One|First|By)/i.test(s.n) ? { el: { c: e } } : /^(?:find|get|save|update|insert|create|load|add)\w*$/i.test(s.n) ? { c: e, opt: true } : null;
    }
    if (!linaje(c).some((x) => x.fuera)) return null; // solo si hereda de algo que no está aquí
    if (/^(?:rb|cr)$/.test(c.ext)) {
      const m = leer(c.f).split(/\r?\n/).slice(c.l, c.fin).join('\n').match(new RegExp(`^\\s*(belongs_to|has_one|has_many|has_and_belongs_to_many)\\s+:${literal(s.n)}\\b(?:[^\\n]*\\bclass_name:\\s*["'](\\w+))?`, 'm'));
      const e = m && claseEn(c.f, m[2] || s.n.replace(/ies$/, 'y').replace(/([rnlds])es$/, '$1').replace(/s$/, '').replace(/(?:^|_)(\w)/g, (_, a) => a.toUpperCase()), c.l);
      if (e) return /many/.test(m[1]) ? { el: { c: e } } : { c: e, opt: true };
    }
    if (/^(?:pyx?|ipynb)$/.test(c.ext)) return /^(?:objects|_default_manager|query|\w*_objects)$/.test(s.n) ? { el: { c } } : /^(?:get|create|get_or_none|find_one|insert|from_orm|model_validate|parse_obj|model_validate_json|parse_raw|model_construct|construct|model_copy|copy)$/.test(s.n) && s.llama ? de() : /^(?:select|filter|all|find|find_all|where)$/.test(s.n) && s.llama ? { el: { c } } : null;
    if (/^(?:rb|rake|cr)$/.test(c.ext)) return /^(?:find|find_by|find_by_\w+|find_or_\w+|first|last|take|create|build|sole)$/.test(s.n.replace(/!$/, '')) ? de() : /^(?:where|all|order|includes|joins|left_joins|limit|offset|preload|eager_load|unscoped|distinct|select|not|none|find_each)$/.test(s.n) ? { el: { c } } : null;
    if (c.ext === 'php') return /^(?:find|findOrFail|findOr\w+|first|firstOr\w+|firstWhere|create|make|updateOrCreate|forceCreate|factory|fresh|refresh|replicate|sole)$/.test(s.n) ? de() : /^(?:where\w*|all|with\w*|query|orderBy\w*|latest|oldest|select|has|doesntHave|findMany|limit|take|on|newQuery|onlyTrashed|join\w*)$/.test(s.n) ? { el: { c }, orm: 'php' } : null;
    if (/^(?:[cm]?[jt]sx?|vue|svelte)$/.test(c.ext)) return /^(?:findOne\w*|findBy\w+|findOr\w+|create|build|findUnique\w*|findFirst\w*|save|parse|upsert)$/.test(s.n) && s.llama ? de() : /^(?:find|findAll|findMany|bulkCreate|findAndCount\w*)$/.test(s.n) && s.llama ? { el: { c } } : null;
    return null;
  };
  /** Lo que queda después de tantos corchetes: xs["b"][0]. */
  const sacar = (R, veces = 0) => {
    for (let k = 0; R && k < veces; k++) R = elemento(R);
    return R;
  };
  const miembro = (T, s, prof, f0, i0) => {
    const con = (R) => sacar(R, s.indice);
    if (T.lit) {
      const R = guardado(T, s.n, prof);
      return R && con((s.llama && loQueLlama(R)) || R);
    }
    if (T.fuera) return pedida(s, f0, i0) || varias(s, f0, i0, prof) || T;
    if (T.mod) {
      const [q, f] = [T.mod, T.f];
      if (s.n === 'getState' && s.llama) { // useCaja.getState().cobrar(3), en Zustand
        const U = tipoDe(`${q}()`, f, i0, prof + 1);
        if (claseDelTipo(U)) return U;
      }
      const dir = /\.go$/.test(f) ? carpetaGo(`${f}|${q}`) : null;
      if (dir === undefined) return { fuera: true };
      const suelta = (fns.get(s.n) || []).filter((x) => !x.clase && parientesDe(f).has(x.ext));
      const trae = suelta.length && EXT_GENERAL.test(f) && !/\.gd$/.test(f) ? traido(`${f}|${q}|${s.n}`) : undefined;
      const xs = suelta.filter((x) => (trae ? x.f === trae : dir ? path.posix.dirname(x.f) === dir : new RegExp(`(?:^|/)${literal(q)}(?:\\.\\w+$|/)`).test(x.f)));
      if (xs.length && s.llama) return con(devuelve(xs[0], null, prof, [s, f0, i0]));
      const k = claseEn(f, `${q}.${s.n}`, 0);
      if (k) return con({ c: k });
      const suya = importada(`${f}|${q}|${s.n}`);
      if (suya) return con((s.llama && loQueLlama(suya)) || suya);
      if (/\.(?:pyx?|ipynb)$/.test(f) && !s.llama && importaDePy(f, mapa, leer).some((x) => x.entero && x.lista.some((y) => !y[1] && `${y[0]}.`.startsWith(`${q}.${s.n}.`)))) return { mod: `${q}.${s.n}`, f }; // import app.caja
      if (s.llama && s.arg && /^(?:Object|Array|Arrays|List|Set|Stream|Collections|Seq|ImmutableList|itertools|Optional|Promise)$/.test(q)) {
        const U = tipoDe(s.arg, f0, i0, prof + 1); // Object.values(cajas), List.of(caja), Array.from(cajas)
        if (U && !U.mod && /^(?:values|from|entries|stream|copyOf|unmodifiable\w+|chain|all|allSettled|resolve|ofNullable)$/.test(s.n)) return con(U);
        if (U && !U.mod && /^(?:of|asList|singletonList)$/.test(s.n)) return q === 'Optional' ? { ...U, opt: true } : con(elemento(U) && s.n === 'asList' ? U : { el: U });
      }
      return pedida(s, f0, i0) || varias(s, f0, i0, prof) || (EXT_GENERAL.test(f) && !/\.gd$/.test(f) && vieneDe(f, q, s.n, mapa, leer, null) === null ? { fuera: true } : null);
    }
    const saca = s.llama ? SACA : SACA_SIN;
    const pide = s.llama || PROPIEDADES.test(extDe(f0));
    if (s.llama && (s.args || s.bloque) && CAMBIA_LISTA.test(s.n) && !/^collect:.*\bto(?:Unmodifiable|Immutable)?(?:List|Set)\(\)\s*$/.test(`${s.n}:${s.args}`) && !(s.n === 'select' && /\.(?:rb|rake|cr)$/.test(f0)) && (T.el || (T.t && elemento(T)))) {
      const U = loQueDa(elemento(T), s, prof, f0, i0);
      return U ? con({ el: /^(?:flat|selectMany)/i.test(s.n) ? elemento(U) || U : U }) : null;
    }
    if (s.llama && DEVUELVE_EL_MISMO.test(s.n) && /^(?:kts?|rb|rake|cr)$/.test(extDe(f0))) return con(T);
    if (T.el) return T.orm === 'php' && /^(?:get|all|cursor)$/.test(s.n) ? con(T) : saca.test(s.n) ? con({ ...T.el, opt: true }) : pide && MISMA_LISTA.test(s.n) ? con(T) : null;
    const c = claseDelTipo(T);
    if (c) {
      const suyo = s.llama ? null : campo(c, s.n, prof); // un campo y un método pueden llamarse igual
      if (suyo) return con(suyo);
      if (s.llama && /^[cm]?tsx?$/.test(c.ext)) {
        const xs = declaradas(`${c.f}|${c.completo}|${c.l}|${s.n}`, c, s.n);
        const ys = xs.length > 1 ? xs.filter((y) => cabe(cuantos(s), y.pide)) : [];
        if (ys.length && ys.every((y) => y.t === ys[0].t)) return con(/^this\b/.test(ys[0].t) ? { c } : { t: ys[0].t, f: c.f, l: ys[0].l });
      }
      const m = metodoDe(c, s.n);
      const R = m && devuelve(m, T.c ? T : { c }, prof, [s, f0, i0]);
      if (R && s.llama && DE_VB.test(c.f) && s.args.trim() && elemento(R)) return con(elemento(R)); // uso.Cajas(0)
      if (m) return con(R || (s.n === 'new' && /^(?:pl|pm|t|luau?)$/.test(c.ext) ? { c } : null)); // bless {}, $clase
      const sub = (enArchivo.get(c.f) || new Map()).get(`${c.completo}.${s.n}`);
      if (sub) return con({ c: sub });
      const p = campo(c, s.n, prof);
      if (p) return con((s.llama && loQueLlama(p)) || p);
      const relacion = c.ext === 'php' && !s.llama && linaje(c).some((x) => x.fuera) && metodoDe(c, s.n);
      if (relacion) { // $factura->pedido es lo que da su método pedido()
        const x = abierto(relacion.f).lineas.slice(relacion.s[1] - 1, relacion.s[7]).join(' ').match(/->((?:belongsTo|hasOne|morphOne|hasMany|belongsToMany|morphMany)\w*)\(\s*([\w\\]+)::class/);
        const e = x && claseEn(relacion.f, x[2].replace(/\\/g, '.'), relacion.s[1]);
        if (e) return con(/any/.test(x[1]) ? { el: { c: e }, orm: 'php' } : { c: e, opt: true });
      }
      if (s.n === 'new') return T; // Caja::new(), Caja.new
      if (s.llama && DE_LLAVES.test(c.ext)) {
        const re = new RegExp(`^\\s*(?:virtual\\s+|static\\s+|inline\\s+|const\\s+)*((?:\\w+::)*\\w+(?:<[^;(){}]*>)?)[\\s*&]+${literal(s.n)}\\s*\\([^;{}]*\\)[^;{}]*;`); // Cuenta* cuenta(); en su .h
        const i = donde(abierto(c.f), s.n).find((j) => j >= c.l && j < c.fin && re.test(abierto(c.f).lineas[j]));
        const de = i !== undefined && abierto(c.f).lineas[i].match(re)[1];
        if (de && !NO_ES_TIPO.test(de)) return con({ t: de, f: c.f, l: i + 1 });
      }
      if (T.opt && (saca.test(s.n) || /^(?:filter|or|then|catch|finally|cloned|copied|clone|to_owned|pipe|tap|await|unwrap\w*)$/.test(s.n))) return con(T); // quizas.get(), promesa.catch(…)
      return deOrm(c, s, T);
    }
    if (T.t && saca.test(s.n) && elemento(T)) return con({ ...elemento(T), opt: true });
    if (T.t && !s.llama && /^\s*(?:(?:Readonly|Partial)\s*<\s*)?(?:Record\s*<|\{\s*\[)/.test(T.t) && elemento(T)) return con(elemento(T)); // porId.a, con porId: Record<string, Caja>
    if (T.t && pide && MISMA_LISTA.test(s.n) && elemento(T)) return con(T);
    const p = pedida(s, f0, i0) || varias(s, f0, i0, prof);
    if (p) return p;
    if (c === undefined && !(T.t && elemento(T))) return { fuera: true }; // w.Header().Clone(): lo que devuelve algo de fuera es de fuera
    // Un solo método con ese nombre en todo el repo dice qué devuelve
    const xs = s.llama && !COMUNES.has(s.n.toLowerCase()) && c === null ? fns.get(s.n) || [] : [];
    return xs.length === 1 ? con(devuelve(xs[0], null, prof, [s, f0, i0])) : null;
  };
  /** const servicios = { caja: new Caja(), banco, ...otros }: en qué línea y columna está lo que guarda cada nombre de un objeto escrito ahí mismo. */
  const clavesDe = una((k) => {
    const [f, i0, c0] = k.split('|');
    const x = abierto(f);
    const claves = new Map();
    const metodos = new Map(); // los que se escriben ahí: cobrar(x) { … }, cobrar: (x) => …
    const otros = [];
    let hondo = 0;
    let empieza = false;
    for (let j = +i0; j < x.lineas.length && j < +i0 + 600; j++) {
      const l = codigoDe(x, j);
      for (let p = j === +i0 ? +c0 : 0; p < l.length && p < 2000; p++) {
        if (empieza && hondo === 1 && /\S/.test(l[p])) {
          empieza = false;
          const m = l.slice(p, p + 300).match(/^(?:""|([\p{L}_$][\p{L}\p{N}_$]*))\s*(?:(:(?!:)|=(?![=>]))\s*|(?=[,}]|$))/u);
          const n = m && (m[1] || ((x.lineas[j].match(comillasDe(x.ext)) || [])[l.slice(0, p).split('""').length - 1] || '').slice(1, -1)); // 'banco': new Banco(), con su texto en blanco
          if (n && !claves.has(n)) claves.set(n, [j, m[2] ? p + m[0].length : p]);
          const suya = (l.slice(p).match(/^(?:(?:async|get|set)\s+)*\*?\s*([\p{L}_$][\p{L}\p{N}_$]*)\s*(?:<[^<>()]*>\s*)?\(/u) || l.slice(p).match(/^([\p{L}_$][\p{L}\p{N}_$]*)\s*[:=]\s*(?:async\b\s*)?(?:function\b|(?:<[^()]*>\s*)?\([^()]*\)\s*(?::[^=]*)?=>|\(\s*$|[\w$]+\s*=>)/u) || [])[1];
          if (suya && !metodos.has(suya)) metodos.set(suya, j + 1);
          if (l.startsWith('...', p)) otros.push([j, p + 3]);
        }
        if ('([{'.includes(l[p])) empieza = ++hondo === 1;
        else if (')]}'.includes(l[p]) && !--hondo) return { claves, metodos, otros };
        else if (l[p] === ',' && hondo === 1) empieza = true;
      }
    }
    return { claves, metodos, otros };
  });
  /** Dónde define el objeto escrito ahí mismo su propia función n: archivo:línea. */
  const escrita = (T, n) => ((l) => l && `${T.f}:${l}`)(clavesDe(`${T.f}|${T.lit}`).metodos.get(n));
  /** De qué es lo que guarda con ese nombre: servicios.caja. */
  const guardado = (T, n, prof) => {
    if (prof > 6) return null;
    const { claves, otros } = clavesDe(`${T.f}|${T.lit}`);
    const deAhi = ([j, p]) => {
      const x = abierto(T.f);
      let l = codigoDe(x, j).slice(p);
      while (!l.trim() && ++j < x.lineas.length) l = codigoDe(x, j);
      return tipoDe(entera(l, T.f, j), T.f, j, prof + 1);
    };
    if (claves.has(n)) return deAhi(claves.get(n));
    for (const en of otros.slice(0, 4)) {
      const U = deAhi(en);
      const R = U && !U.mod && miembro(U, { n }, prof + 1, T.f, en[0]);
      if (R) return R;
    }
    return null;
  };
  /** setmetatable({}, Caja), setmetatable(o, { __index = Caja }): la clase que recibe esa tabla de Lua. */
  const metatabla = (que, f, i, prof) => {
    const m = que.match(/^\s*,\s*(?:\{[^{}]*?\b__index\s*=\s*)?([\w.]+)/);
    if (!m || prof > 5) return null;
    const c = m[1] === 'self' ? clasesEn(f, i + 1)[0] : claseEn(f, m[1], i + 1) || claseDelTipo(tipoDe(m[1], f, i, prof + 1));
    if (c) return { c };
    const T = /^\w+$/.test(m[1]) ? variable(m[1], f, i, prof + 1) : null; // local mt = { __index = Caja }
    const U = T && T.lit && guardado(T, '__index', prof + 1);
    return U && U.c ? { c: U.c } : null;
  };
  /** Lo que da una función que se recibió: fabrica: () => Caja, Callable[[], Caja], Func<Caja>. */
  const loQueLlama = (T) => (T.da ? { t: T.da, f: T.f, l: T.l } : T.t && /^\s*(?:\w+\.)*(?:Func|Callable|Supplier|Provider|Factory|FactoryProvider)\s*[<[]/.test(T.t) ? elemento(T) : null);
  /** cast("Caja", x): lo que dice el texto, que en la línea leída va en blanco. */
  const conTexto = (t, f, i, que = 'cast') => (/^["']\s*["']$/.test(t) ? (abierto(f).lineas[i].match(new RegExp(`\\b${que}\\s*\\(?\\s*["']([^"'\\n]{1,80})["']`)) || [, t])[1] : t);
  const hayLocal = (n, f, i) => {
    const s = simbolo(f, i + 1);
    return declara(f, n, s ? s[1] - 1 : 0, i + 1, { ve: true, tope: 1, sueltas: true }).length > 0;
  };
  /** ¿Es un parámetro de la función o de la lambda que envuelve esa línea? */
  const esRecibida = (n, f, i) => recibida(abierto(f), (mapa[f][1] || []).filter((y) => y[0] && y[1] <= i + 1 && y[7] >= i + 1 && !deClase.has(`${f}:${y[1]}`)), i, n, i === corte.i && f === corte.f ? corte.antes : abierto(f).lineas[i]);
  /** import caja · import * as caja from './caja': ese nombre es el módulo, aunque tenga una clase que se llame igual. */
  const esModulo = (n, f) => new RegExp(`^\\s*import\\s+(?:[^\\n(]*,\\s*)?(?:\\*\\s*as\\s+)?${literal(n)}\\s*(?:$|,|\\bfrom\\b)|\\bas\\s+${literal(n)}\\s*(?:$|,)`, 'm').test(cabecera(f));
  const evaluar = (segs, f, i, prof) => {
    let s = segs[0];
    const llamada = s.nuevo && !s.llama ? segs.findIndex((x) => x.llama || x.indice || x.expr !== undefined) : -1;
    if (llamada > 0) { // new app.compras.Caja()
      s = { ...segs[llamada], n: segs.slice(0, llamada + 1).map((x) => x.n).join('.'), nuevo: true };
      segs = [s, ...segs.slice(llamada + 1)];
    }
    let T = null;
    if (/^\p{Ll}[\p{L}\p{N}_]*$/u.test(s.n) && segs.length > 2 && /^(?:java|kts?|scala|sc|groovy|gradle)$/.test(extDe(f))) { // app.viejo.Cuentas.sumar(1), con todo el paquete delante
      const k = segs.findIndex((x) => /^\p{Lu}/u.test(x.n) || x.llama || x.indice || x.expr !== undefined);
      const c = k > 0 && !segs[k].llama && !segs[k].indice && segs[k].expr === undefined ? claseEn(f, segs.slice(0, k + 1).map((x) => x.n).join('.'), i + 1) : null;
      if (c) [segs, T] = [segs.slice(k), { c }];
      s = segs[0];
    }
    const con = (R) => sacar(R, s.indice);
    const n = s.n.replace(/^[$@]+/, '');
    if (T) T = con(T);
    else if (s.expr !== undefined) T = con(tipoDe(s.expr, f, i, prof + 1));
    else if ((s.n === 'it' && /^(?:kts?|groovy|gradle)$/.test(extDe(f)) && !donde(abierto(f), 'it').some((j) => /\b(?:val|var|def)\s+it\b/.test(abierto(f).lineas[j]))) || (s.n === '$0' && /\.swift$/.test(f))) {
      const U = deIt(f, i, prof);
      if (!U) return null;
      T = con(U);
    } else if (s.n === '$_' && /\.psm?1$/.test(f)) { // $cajas | Where-Object { … } | ForEach-Object { $_.Cobrar(1) }
      const k = i === corte.i && f === corte.f ? abierta(corte.antes, corte.antes.length, '{') : -1;
      const pasos = k < 0 ? [] : corte.antes.slice(0, k).split('|');
      const vale = pasos.length > 1 && /^\s*(?:ForEach-Object|Where-Object|foreach|where|Sort-Object|Group-Object|[%?])\s*(?:-\w+\s*)?$/i.test(pasos.pop()) && pasos.slice(1).every((x) => /^\s*(?:Where-Object|where|Sort-Object|sort|Select-Object|select|[?])\s/i.test(x));
      const U = vale ? tipoDe((pasos[0].match(/((?:\$[\w:]+|\([^()]*\)|[A-Za-z]\w*(?:-\w+)+)(?:\.\w+(?:\([^()]*\))?|\[\d+\])*)\s*$/) || [, ''])[1], f, i, prof + 1) : null;
      T = U && !U.mod ? con(elemento(U) || U) : null;
    } else if (s.n === '_' && /\.(?:scala|sc)$/.test(f)) { // cajas.foreach(_.cobrar(4)), cajas.sortWith(_.total < _.total)
      if (i !== corte.i || f !== corte.f || prof > 6) return null;
      const k = abierta(corte.antes);
      const suyo = k < 0 ? '' : corte.antes.slice(k + 1);
      T = k < 0 ? null : con(deLambda(corte.antes.slice(0, k + 1), (suyo.match(/(?<![\w.])_(?![\w])/g) || []).length > 1 ? 1 : 0, f, i, prof));
    } else if (s.lista !== undefined) T = con({ el: tipoDe(s.lista, f, i, prof + 1) || { t: '', f, l: i + 1 } });
    else if ((/^(?:this|self|cls|Self|__class__|__MODULE__)$/.test(n) && !/^@/.test(s.n)) || (n === 'static' && /^(php|dart)$/.test(extDe(f))) || (n === 'shift' && /^(pl|pm|t)$/.test(extDe(f))) || (/^(?:Me|MyClass)$/i.test(n) && /^(?:vb|bas|frm|vbs)$/.test(extDe(f)))) {
      const c = clasesEn(f, i + 1)[0];
      T = c ? con({ c }) : null;
    } else if ((n === 'base' ? extDe(f) === 'cs' : n === 'parent' ? extDe(f) === 'php' : n === 'super') && (s.llama || segs.length > 1)) {
      const c = clasesEn(f, i + 1)[0];
      const p = c && padres(c)[0];
      T = p ? (p.fuera ? { fuera: true } : { c: p }) : null;
    } else {
      const mayuscula = /^\p{Lu}/u.test(n);
      const c = s.n === n ? claseEn(f, n, i + 1) : undefined;
      const x = s.llama && !s.nuevo && !c ? funcionEn(n, f, i) : null;
      if (s.gen && s.llama && CONVIERTE.test(n)) T = con({ t: s.gen, f, l: i + 1 }); // static_cast<Caja*>(x)
      else if (s.llama && n === 'cast' && s.arg) T = con({ t: conTexto(s.arg, f, i), f, l: i + 1 });
      else if (s.llama && s.args && /^(?:DirectCast|TryCast|CType)$/i.test(n) && /\.(?:vb|bas|frm|vbs)$/.test(f)) T = con({ t: partir(s.args).pop(), f, l: i + 1 }); // DirectCast(x, Caja)
      else if (s.llama && n === 'setmetatable' && s.args && /\.luau?$/.test(f)) T = con(metatabla(s.args.slice(primero(s.args).length), f, i, prof));
      else if (s.llama && n === 'require' && s.arg && /\.luau?$/.test(f)) { // require("tienda.caja").cobrar(1)
        const de = moduloLua(`${f}|${conTexto(s.arg, f, i, 'require').replace(/^["']|["']$/g, '')}`);
        T = de ? con({ c: de }) : null;
      } else if (n === 'new' && s.llama && s.args && /\.go$/.test(f)) T = { t: s.args, f, l: i + 1 }; // new(caja.Caja)
      else if (c && (s.llama || s.nuevo || mayuscula || s.doble)) T = con({ c });
      else if (x) T = con(devuelve(x, x.clase && clasesEn(f, i + 1)[0] ? { c: clasesEn(f, i + 1)[0] } : null, prof, [s, f, i]));
      else if (s.nuevo) T = segs.length === 1 || s.gen ? { t: s.gen ? `${n}<${s.gen}>` : n, f, l: i + 1 } : { mod: n, f };
      else if (s.llama && GUARDA.test(n) && (s.gen || s.arg)) {
        const U = s.gen ? { t: s.gen, f, l: i + 1 } : tipoDe(s.args.replace(/^\s*(?:async\s*)?\(\s*\)\s*=>\s*/, ''), f, i, prof + 1);
        T = U && !U.mod ? con({ ...U, opt: true, guarda: true }) : null;
      } else if (s.llama && s.arg !== undefined && MISMO_VALOR.test(n)) T = con(tipoDe(s.arg, f, i, prof + 1));
      else if (s.llama && s.arg && DA_UNA.test(n) && /\.(?:pyx?|ipynb)$/.test(f)) T = con(elemento(tipoDe(s.arg, f, i, prof + 1)));
      else if (s.llama && mayuscula && !/\.go$/.test(f)) T = { t: n, f, l: i + 1 };
      else {
        T = /^@/.test(s.n) && clasesEn(f, i + 1)[0] ? campo(clasesEn(f, i + 1)[0], n, prof) : variable(n, f, i, prof);
        if (T && s.llama) {
          const y = claseDelTipo(T); // un objeto que se llama: def __call__(self) -> Caja
          const m = y && (metodoDe(y, '__call__') || metodoDe(y, 'invoke') || metodoDe(y, 'apply'));
          T = T.estatica && T.c ? { c: T.c } : m ? devuelve(m, null, prof) : loQueLlama(T) || (DE_VB.test(f) && s.args.trim() ? elemento(T) : null); // tipo = Caja; tipo().cobrar(1)
        }
        if (!T && s.n === n && /\.(?:rb|rake|cr)$/.test(f) && !hayLocal(n, f, i)) { // linea.cobrar: un attr_reader, o un método suyo sin paréntesis
          for (const y of clasesEn(f, i + 1)) {
            const m = metodoDe(y, n);
            if ((T = campo(y, n, prof) || (m && devuelve(m, { c: y }, prof)))) break;
          }
          const suelta = !T && !s.llama && funcionEn(n, f, i); // o una función del archivo: armar.cobrar(1)
          if (suelta) T = devuelve(suelta, null, prof);
        }
        if (!T && !s.llama && /\.(?:pas|pp|dpr|lpr|inc)$/.test(f) && funcionEn(n, f, i)) T = devuelve(funcionEn(n, f, i), null, prof); // Abrir.Cobrar(1)
        T = con(T) || pedida(s, f, i) || varias(s, f, i, prof) || (/^@/.test(s.n) || s.llama || (c && esRecibida(n, f, i)) ? null : c && (c.virtual || (/^(?:pyx?|ipynb|[cm]?[jt]sx?|vue|svelte|astro)$/.test(extDe(f)) && !esModulo(n, f) && !hayLocal(n, f, i))) ? { c } : { mod: n, f }); // class pedido, en minúscula: pedido.objects.get(…)
      }
    }
    for (const x of segs.slice(1)) {
      if (!T) return T;
      if (x.cascada) continue;
      if (x.n === 'prototype' && T.c) { // Caja.prototype.cobrar.call(this)
        T = { c: T.c, estatica: true }; // el de esa clase, no el de una hija
        continue;
      }
      if (/^cast$/.test(x.n) && x.arg) return { t: conTexto(x.arg, f, i), f, l: i + 1 };
      if (T.mod && MISMO_VALOR.test(x.n) && x.llama && x.arg) T = tipoDe(x.arg, f, i, prof + 1);
      else if (T.mod === 'random' && x.n === 'choice' && x.arg) T = elemento(tipoDe(x.arg, f, i, prof + 1));
      else T = miembro(T, x, prof, f, i);
    }
    const ultimo = segs[segs.length - 1];
    if (T && T.c && ultimo.n === T.c.n && !ultimo.llama && !ultimo.nuevo) return { ...T, estatica: true }; // la clase misma, no un objeto suyo
    return T && T.mod && segs.length > 1 ? null : T;
  };
  /** El mismo texto con lo que va entre paréntesis, corchetes y llaves en blanco. */
  const sinDentro = (t) => {
    let hondo = 0;
    let out = '';
    for (const c of t) {
      if (')]}'.includes(c)) hondo = Math.max(0, hondo - 1);
      out += hondo ? '_' : c;
      if ('([{'.includes(c)) hondo++;
    }
    return out;
  };
  /** El tipo de una expresión escrita en la línea i de f. */
  const tipoDe = (e, f, i, prof = 0) => {
    if (prof > 6) return null;
    const ext = extDe(f);
    if (/^\s*\{/.test(e) && /^(?:[cm]?[jt]sx?|vue|svelte|astro|luau?)$/.test(ext) && !/\}\s*(?:as|satisfies)\s+(?!const\b)[\w.<>]+\s*;?\s*$/.test(e)) { // un objeto escrito ahí mismo
      const l = codigoDe(abierto(f), i);
      const suya = e.trim();
      for (let k = l.indexOf('{'); k >= 0; k = l.indexOf('{', k + 1)) {
        const resto = l.slice(k).trimEnd();
        if (suya.startsWith(resto) || resto.startsWith(suya)) return { lit: `${i}|${k}`, f };
      }
      return null;
    }
    // Hasta donde llega la expresión: lo que queda abierto sigue en otra línea y se da por cerrado
    const pila = [];
    let k = 0;
    let texto = '';
    for (; k < e.length && k < 2000; k++) {
      const x = e[k];
      if (texto) {
        if (x === '\\') k++;
        else if (x === texto) texto = '';
      } else if (x === '"' || x === '`' || (x === "'" && !/^(rs|c|h|cc|cpp|cxx|hh|hpp|java|cs|go|swift|scala|kts?)$/.test(ext))) texto = x;
      else if (/[([{]/.test(x)) {
        if (x === '{' && !pila.length && /\s$/.test(e.slice(0, k)) && k > 0 && !/^(?:rb|rake|cr|kts?|swift|scala|sc|groovy)$/.test(ext)) break; // if x := f(); ok {
        pila.push({ '(': ')', '[': ']', '{': '}' }[x]);
      } else if (/[)\]}]/.test(x)) {
        if (!pila.length) break;
        pila.pop();
      } else if (!pila.length && (x === ';' || (x === ',' && k && !((e.slice(0, k).match(/\w</g) || []).length > (e.slice(0, k).match(/[^-=]>/g) || []).length && e.indexOf('>', k) > 0)) || (x === '/' && e[k + 1] === '/') || (x === '#' && /^(pyx?|ipynb|rb|rake|cr|gd|nim|jl|r)$/.test(ext) && /\s/.test(e[k - 1] || ' ')))) break;
    }
    e = `${e.slice(0, k)}${pila.reverse().join('')}`.trim().replace(/:$/, '').trim().replace(/^(?:(?:await|yield|try[?!]?|&mut|&|\*(?=\w)|move)\s*)+/, '');
    if (ext === 'go' && /^<-\s*\S/.test(e)) return elemento(tipoDe(e.replace(/^<-\s*/, ''), f, i, prof + 1)); // lo que llega por un canal
    if (/^(?:swift|rs)$/.test(ext)) e = e.replace(/\s+else\s*(?:\{.*)?$/s, '').replace(/^([\w.:?()!&*'"\[\], ]+?)\s+\{\s*\}?$/, '$1').trim();
    const nueva = /^psm?1$/.test(ext) ? e.match(/^\[([\w.]+)\]::new\b/i) || e.match(/^New-Object\s+(?:-TypeName\s+)?["']?([\w.]+)/i) || e.match(/^\[([\w.]+)\]\s*[$@(\[{"']/) : /^mli?$/.test(ext) ? e.match(/^\(?\s*new\s+([\w.']+)/) : null;
    if (nueva) return { t: nueva[1], f, l: i + 1 }; // [Caja]::new() · New-Object Caja · new caja 1
    if (/^(?:fs[xi]?|mli?|psm?1)$/.test(ext)) { // abrir () · New-Caja 3
      e = e.replace(/\s+(?:in|do|with\s+get\b.*)$/, '');
      const y = e.match(/^ps/.test(ext) ? /^([A-Za-z]\w*(?:-\w+)+)(?=\s|$)/ : /^((?:[\w']+\.)*[\w']+)\s+(?![-+*/=<>|:;,&.]|(?:in|then|with|and|or|when)\b)\S/);
      const g = y && funcionEn(y[1].split('.').pop(), f, i);
      if (g) return devuelve(g, null, prof, [{ n: g.n, llama: true, args: '' }, f, i]);
    }
    const carga = /^luau?$/.test(ext) && e.match(/^require\s*\(?\s*["']([\w./-]+)["']\s*\)?$/);
    if (carga) return moduloLua(`${f}|${carga[1]}`) ? { c: moduloLua(`${f}|${carga[1]}`) } : null;
    let m = e.match(/^(.+?)\s+if\s.+?\selse\s+(.+)$/) || e.match(/^[^?"'`]+\?\s(.+?)\s:\s(.+)$/) || e.match(/^(.+?)\s*(?:\?\?|\?:|\|\||\bor\b)\s*(.+)$/);
    if (m && prof < 5) {
      const T = tipoDe(m[1], f, i, prof + 1);
      return T && !T.mod ? T : tipoDe(m[2], f, i, prof + 1);
    }
    m = e.match(/^\(\s*((?:[\w$]+(?:\.|::))*\p{Lu}[\w$]*(?:<[^()]*>)?(?:\[\])*)\s*[*&]*\s*\)\s*[\w$("'&*]/u) || (/^[cm]?ts$/.test(ext) && e.match(/^<\s*([\w$.]+(?:<[^()<>]*>)?(?:\[\])*)\s*>\s*[\w$({["'`]/)) || e.match(/\bas[?!]?\s+((?:[\w$]+\.)*[\w$]+(?:<[^()]*>)?(?:\[\])*)$/) || (ext === 'go' && (e.match(/^((?:\[[^\]]*\]|map\[[^\]]*\])+\*?[\w.]+)\{/) || e.match(/\.\(\s*(\*?[\w.]+)\s*\)$/)));
    if (!m && /^fs[xi]?$/.test(ext)) m = e.match(/:\??>\s*((?:\w+\.)*\w+(?:<[^()]*>)?)$/); // x :?> Caja
    if (m && m[1] !== 'const') return { t: m[1], f, l: i + 1 };
    if ((m = e.match(/^\[(.+)\]$/s)) && !/^(go|rs|c|h|cc|cpp)$/.test(ext)) return { el: tipoDe(m[1].replace(/\s+for\s.*$/s, ''), f, i, prof + 1) || { t: '', f, l: i + 1 } }; // [Caja(), Caja()] y [Caja(x) for x in xs]
    // Lo que viene después de la expresión no importa: nueva(x) if y
    const plana = sinDentro(e);
    const corta = [plana.search(/\s+(?:if|unless)\s/), plana.search(/(?<=[)\]}\w])\s+(?:[-+*/%<>=!]=?|&&|and|is|in|==)\s/)].filter((k) => k >= 0);
    if (corta.length) e = e.slice(0, Math.min(...corta));
    const segs = cadena(e, uneDe(ext).fin);
    if (!segs || !/^(?:new\s+)?$/.test(e.slice(0, segs.desde))) return null;
    return evaluar(segs, f, i, prof);
  };
  /** El tipo del objeto al que se le pide algo: lo que hay antes del punto, aunque la cadena venga de líneas de más arriba. */
  const objetoEn = (antes, f, i) => {
    const segs = haciaArriba(/\.psm?1$/.test(f) ? antes.replace(/\[([A-Za-z_][\w.]*)\]::(?!new\b)/gi, '$1::') : /\.fs[xi]?$/.test(f) ? antes.replace(/\.\[/g, '[') : antes, f, i); // [Caja]::Crear() · cajas.[0]
    corte = { f, i, antes };
    const T = segs ? evaluar(segs, f, i, 0) : null;
    return T && T.lit ? { ...(segs.length === 1 && segs[0].n ? { mod: segs[0].n, f } : { mod: '', f }), escrito: T } : T;
  };
  /** const { cobrar } = api · const cobrar = api.cobrar: el objeto del que salió un nombre suelto. null: no sale de ninguno que se conozca. */
  const enLista = una((k, f, completo) => {
    const s = mapa[f][1].find((y) => y[0] === completo);
    const a = abierto(f);
    return (s && devueltas(a.lineas, a.tipo, { l: s[1], sang: sangriaDe(a.lineas[s[1] - 1]) }).get('[]')) || [];
  });
  const sueltaDe = (n, f, i) => {
    corte = {}; // aquí se mira otra línea, y entera
    const s = simbolo(f, i + 1);
    const enFuncion = s && !deClase.has(`${f}:${s[1]}`);
    let ds = enFuncion ? declara(f, n, s[1] - 1, i + 1, { ve: true }) : [];
    if (!ds.length) ds = declara(f, n, 0, 1e6, { vale: (j) => arribaDelTodo(f, j, n) });
    for (const [tipo, que, j] of ds) {
      if (tipo === 'arreglo') { // const [total, cobrar] = useCaja()
        const c = claseDelTipo(tipoDe(entera(que.e, f, j), f, j));
        const suyo = c && c.objeto && enLista(`${c.f}|${c.completo}`, c.f, c.completo)[que.pos];
        if (suyo) return { c, n: suyo };
        continue;
      }
      const e = tipo === 'des' ? que.e : tipo === '=' ? que.replace(/\s*(?:;.*|\/\/.*|--.*)?$/, '') : '';
      const elige = tipo === '=' && e.match(/^([\w$]+)\(\s*\(?\s*([\w$]+)\s*\)?\s*=>\s*\2\.([\w$]+)\s*,?\s*\)$/); // useCaja((s) => s.cobrar)
      const m = tipo === 'des' ? [, e, que.clave] : elige ? [, `${elige[1]}()`, elige[3]] : e.match(/^(.+?)\s*(?:\?\.|\.|:)\s*([\w$]+)$/);
      const T = m && m[1] && !/^(?:await\s+)?import\b/.test(m[1]) ? tipoDe(entera(m[1], f, j), f, j) : tipo === 'des' && que.t ? { t: que.t, f, l: j + 1 } : null;
      const c = T && claseDelTipo(T);
      if (c) return { c, n: m[2] };
      const parte = m && String(m[1]).match(/^([\w$]+)\.[\w$]+\s*;?$/); // const { sumar } = carroSlice.actions
      const objeto = parte && enArchivo.get(f).get(parte[1]);
      if (objeto && objeto.objeto && metodoDe(objeto, m[2])) return { c: objeto, n: m[2] };
    }
    return null;
  };
  /** ¿Esto que va tras un = no termina todavía? */
  const sigueAbierto = (t) => {
    let hondo = 0;
    for (const c of t) {
      if ('([{'.includes(c)) hondo++;
      else if (')]}'.includes(c) && --hondo < 0) return false;
      else if (!hondo && (c === ';' || c === ',')) return false;
    }
    return true;
  };
  /** Lo que se le puso a la variable que se llama así en esa línea: 'caja.cobrar', o '' si no se sabe, como a la de un for. null: no hay ninguna. */
  const loPuesto = (n, f, i, antes, definida) => {
    const x = abierto(f);
    const s = simbolo(f, i + 1);
    const define = new Set([...(definida || (mapa[f][1] || []).filter((y) => y[0].split('.').pop() === n && !internas.has(`${f}:${y[1]}`)).map((y) => y[1]))].map((l) => l - 1));
    const sola = new RegExp(`(?<![${LETRAS}$.>@])\\$?${literal(n)}\\s*(?::(?:[^=(){}[\\]]|\\([^()]*\\)|\\{[^{}]*\\}|\\[[^[\\]]*\\]){0,120})?(?:,\\s*[\\w$*]+\\s*){0,8}(\\s?):?=(?=(\\s?)(.?))`, 'u');
    corte = { f, i, antes };
    for (const d of declara(f, n, s ? s[1] - 1 : 0, i + 1, { ve: true, sueltas: true, vale: (j) => !define.has(j) })) {
      const [tipo, que, j] = d;
      if (tipo === 't' || tipo === 'lam' || d.debil) continue; // los parámetros se miran aparte
      if (tipo === 'en' && j < i && SIN_BLOQUES.test(x.ext) && !/^\s*(?:async\s+)?for\b/.test(x.lineas[j])) continue; // la de [cobrar(x) for cobrar in xs] no sale de ahí
      if (tipo === 'des') return que.e ? `${que.e.replace(/\s*;.*$/, '')}.${que.clave}` : '';
      if (tipo !== '=') return TRAE_MODULO.test(x.lineas[j]) ? x.lineas[j] : ''; // const [{ cobrar }, x] = await Promise.all([import('./caja'), …])
      if (j === i && antes !== x.lineas[i] && sigueAbierto(que) && !(/=>|\bfunction\b|\blambda\b/.test(que) && SIN_TIPOS.test(x.ext.replace(/^([cm]?)t(sx?)$/, '$1j$2')))) continue; // let sesion = sesion(): a la derecha todavía es la función
      const m = x.lineas[j].match(sola);
      const e = que.replace(/\s*(?:;.*|\/\/.*|--.*)?$/, '');
      if (/\b(?:with|if|while|let)\b/.test(x.lineas[j]) ? false : !m || (!m[1] && !m[2] && (CON_NOMBRE.test(x.ext) || /[{"'`]/.test(m[3])))) continue; // this.cobrar = …, pagar(cobrar=x), <Fila cobrar={x} />
      if (e === n) continue;
      if (/^(?:None|null|undefined|nil|NULL|nullptr|false|False)?$/.test(e)) {
        if (/\b(?:const|let|var|val|local|my|auto)\b/.test(x.lineas[j])) return '';
        continue; // except ImportError: cobrar = None
      }
      return e;
    }
    return null;
  };
  /** La clase de una definición: ella misma, o la que la contiene. */
  const deDefinicion = (d) => (d.local && metidas(d.f), d.esClase ? (enArchivo.get(d.f) || new Map()).get(d.completo) || null : d.clase ? claseDeFn({ f: d.f, clase: d.clase, de: d.de, completo: d.completo, s: [d.completo, d.l] }) : null);
  return { clases, claseEn, clasesEn, deDefinicion, claseDeFn, claseDelTipo, metodoDe, linaje, hereda, misma, padres, objetoEn, unida, implicito, sueltaDe, loPuesto, fns, cercana, paqueteDe, carpetaGo, escrita };
}
// Lo que hace de un archivo de JavaScript un módulo: sus funciones ya no son de toda la página
const DE_MODULO = /^\s*(?:import\b(?!\s*\()|export\b|exports\.)|\brequire\s*\(|\bmodule\.exports\b|\bdefine\s*\(\s*["'[]/m;
const esSuelto = (f, leer) => !/\.(?:vue|svelte|astro|[cm][jt]s)$/i.test(f) && (/\btypeof\s+(?:module|exports|define)\b/.test(leer(f)) || !DE_MODULO.test(leer(f)));
/** Cuántas llaves hay abiertas al empezar cada línea: 0 es fuera de todo. */
function hondura(f, abrir, ctx) {
  const xs = ctx.honduras || (ctx.honduras = new Map());
  if (!xs.has(f)) {
    const a = abrir(f);
    let h = 0;
    xs.set(f, (a ? a.lineas : []).map((l, i) => {
      const antes = h;
      if (l.length <= 2000 && !(a.tipo[i] & COMENTA)) for (const c of codigoDe(a, i)) h += c === '{' ? 1 : c === '}' ? -1 : 0;
      return antes;
    }));
  }
  return xs.get(f);
}
/** El archivo del repo que carga un <script src="…">, también si la ruta la arma la plantilla: {% static 'js/caja.js' %}. */
function guionDe(pagina, src, mapa) {
  const s = (src.match(/[\w@./-]+\.[cm]?[jt]sx?(?!\w)/) || [])[0];
  if (!s) return undefined;
  const cerca = path.posix.join(path.posix.dirname(pagina), s);
  if (mapa[cerca]) return cerca;
  const cola = s.replace(/^(?:\.{0,2}\/)+/, '');
  const xs = Object.keys(mapa).filter((x) => x === cola || x.endsWith(`/${cola}`));
  return xs.length === 1 ? xs[0] : undefined;
}
const CARGA = /<script\b[^>]{0,500}?\ssrc\s*=\s*("[^"]{0,300}"|'[^']{0,300}'|[^\s>"']{1,300})/gi;
/** Las páginas del repo, y las plantillas y los PHP que hacen de página. */
const paginasDe = (raiz, mapa) => [...((alcance.get(raiz) || {}).plantillas || []), ...Object.keys(mapa).filter((f) => /\.(?:php|phtml)$/i.test(f))];
/** Todo lo que alguna página carga junto con este archivo. */
function cargadosCon(f, raiz, mapa, leerCrudo, ctx) {
  const paginas = ctx.paginas || (ctx.paginas = paginasDe(raiz, mapa).map((p) => new Set([p, ...[...leerCrudo(p).matchAll(CARGA)].map((m) => guionDe(p, m[1], mapa)).filter(Boolean)])));
  return new Set(paginas.filter((x) => x.has(f)).flatMap((x) => [...x]));
}
const DE_RUTAS = /(?:^|\/)config\/routes(?:\/.+)?\.rb$/;
/**
 * Los marcos nombran funciones en un texto: add_action('init', 'mi_menu') · 'pedidos#pagar' · [Caja::class, 'cobrar'] · url_for("pagar") ·
 * patch("tienda.caja.cobrar"). Borrarlas o cambiarles el nombre rompe eso igual. Solo cuentan formas que no dejan duda de que es una función.
 */
function nombradasEnTextos(def, { mapa, todas, unica, abierto, tipos, llega, deBlueprint }) {
  if (def.local || def.n.length < 3) return [];
  const ext = extDe(def.f);
  const [n, c] = [literal(def.n), def.clase && literal(def.clase)];
  const Q = '["\'`]';
  // Cada forma dice de quién es: de `Caja` si va escrito ahí; si no, del objeto que nombra o de la clase en que está. Sin saberlo, tiene que ser la única
  const formas = [];
  const forma = (re, deQuien, clave = def.n) => formas.push([new RegExp(re, 'g'), deQuien, clave]);
  const dicha = () => true;
  const deAqui = (f, i) => ((cs) => (cs.length ? cs.some((k) => llega(k) === true) : unica))(tipos.clasesEn(f, i + 1));
  const deObjeto = (f, i, m, l) => {
    const o = m[1];
    if (!o) return unica;
    if (/^(?:\$this|(?:self|static)::class|self|cls|this)$/.test(o)) return deAqui(f, i);
    const k = tipos.claseDelTipo(tipos.objetoEn(`${l.slice(0, m.index + m[0].indexOf(o))}${o.replace(/\.prototype$/, '')}${o[0] === '$' ? '->' : '.'}`, f, i));
    return k ? llega(k) === true : unica;
  };
  if (/^(?:php|phtml)$/.test(ext)) {
    if (c) {
      forma(`(?:\\b${c}::class|${Q}(?:[\\w\\\\]*\\\\)?${c}${Q})\\s*,\\s*${Q}${n}${Q}|${Q}(?:[\\w\\\\]*\\\\)?${c}(?:@|::)${n}${Q}`, dicha);
      // add_action('init', [$this, 'cobrar']) · method_exists($caja, 'cobrar'); en addLogger($log, 'log') es solo un texto
      forma(`(?:\\[|\\b(?:array|method_exists|is_callable|ReflectionMethod)\\(|\\badd_(?:action|filter|shortcode)\\([^;]*,)\\s*(\\$this|(?:self|static)::class|\\$\\w+(?:->\\w+)*)\\s*,\\s*${Q}${n}${Q}`, deObjeto);
      if (/Controller$/.test(def.clase) && /^(?:index|create|store|show|edit|update|destroy)$/.test(def.n)) forma(`\\b(?:api)?[rR]esources?\\(.*\\b${c}::class`, dicha, def.clase); // Route::resource('pedidos', PedidosController::class)
    } else if (!def.esClase) forma(`[(,[]\\s*${Q}\\\\?${n}${Q}\\s*[,)\\]]`, () => unica); // en PHP, el nombre de una función sirve para llamarla
  } else if (/^(?:rb|rake)$/.test(ext)) {
    const control = def.completo.split('.').slice(0, -1).join('/').match(/^(.+)Controller$/); // Admin::PedidosController → admin/pedidos#pagar
    if (!control) return [];
    const suRuta = control[1].replace(/([a-z\d])([A-Z])/g, '$1_$2').toLowerCase();
    forma(`${Q}/?${literal(suRuta)}#${n}${Q}|^\\s*(?:get|post|put|patch|delete)\\s*\\(?\\s*${Q}/?${literal(suRuta)}/${n}${Q}(?!.*(?:\\bto:|=>))`, dicha);
    // resources :pedidos do … post :pagar: es del recurso que lo envuelve
    forma(`^\\s*(?:get|post|put|patch|delete|match)\\s*\\(?\\s*[:"']${n}\\b(?!.*(?:\\bto:|=>))`, (f, i) => {
      if (!DE_RUTAS.test(f)) return false;
      const { lineas } = abierto(f, def.n);
      let s = lineas[i].search(/\S/);
      for (let j = i - 1; j >= 0; j--) {
        const k = lineas[j].search(/\S/);
        if (k < 0 || k >= s) continue;
        s = k;
        const de = lineas[j].match(/^\s*resources?\s*\(?\s*:(\w+)/);
        if (de) return de[1] === path.posix.basename(suRuta) || de[1] === suRuta.replace(/s$/, '');
      }
      return false;
    });
    if (/^(?:index|new|create|show|edit|update|destroy)$/.test(def.n)) { // resources :pedidos, only: [:index, :show]
      const suyo = path.posix.basename(suRuta);
      const una = todas.filter((d) => d.clase === def.clase).length === 1;
      forma(`^\\s*resources?\\b[^#]*?[\\s(,]:${literal(suyo)}\\b(.*)`, (f, i, [, resto]) => una && DE_RUTAS.test(f) && !new RegExp(`\\bexcept:[^\\]]*:${n}\\b`).test(resto) && (!/\bonly:/.test(resto) || new RegExp(`\\bonly:[^\\]]*:${n}\\b`).test(resto)), suyo);
    }
  } else if (/^(?:pyx?|ipynb)$/.test(ext)) {
    if (!c && !def.esClase) forma(`\\burl_for\\(\\s*${Q}((?:\\w+)?\\.)?${n}${Q}`, (f, i, m) => deBlueprint(m[1], f));
    if (c) forma(`\\b(?:getattr|hasattr|delattr|setattr|patch\\.object)\\(\\s*([\\w.]+)\\s*,\\s*${Q}${n}${Q}|\\bmethodcaller\\(\\s*${Q}${n}${Q}`, deObjeto);
  } else if (/^(?:[cm]?[jt]sx?|vue|svelte)$/.test(ext)) {
    forma(`\\bspyOn(?:Property)?\\(\\s*([\\w$.]+)\\s*,\\s*${Q}${n}${Q}`, deObjeto);
    forma(`\\bspyOn(?:Property)?\\(\\s*(?![\\w$.]+\\s*,)(?:[^()"'\`]|\\([^()]*\\))*,\\s*${Q}${n}${Q}`, () => unica);
  } else if (/^(?:cs|vb)$/.test(ext) && c) {
    forma(`\\b(?:RedirectToAction|Action|ActionLink)\\((?:[^()"]*"[^"]*",)?\\s*"${n}"(?:\\s*,\\s*"(\\w+)")?`, (f, i, m) => (m[1] ? def.clase === `${m[1]}Controller` || unica : deAqui(f, i))); // RedirectToAction("Pagar", "Pedidos")
    forma(`\\btypeof\\(${c}\\)\\.GetMethod\\(\\s*"${n}"`, dicha);
    forma(`(?<!\\))\\.GetMethod\\(\\s*"${n}"`, () => unica);
  } else if (/^(?:java|kts?|groovy|scala)$/.test(ext) && c) {
    forma(`\\b${c}(?:\\.class|::class\\.java)\\s*(?:\\.\\s*(?:getMethod|getDeclaredMethod)\\(|,)\\s*"${n}"|"(?:[\\w.$]+\\.)?${c}#${n}"`, dicha);
    forma(`\\bMethodSource\\([^()]*"${n}"`, deAqui);
    forma(`(?<!\\.class|\\.java)\\s*\\.\\s*(?:getMethod|getDeclaredMethod|findMethod|invokeMethod)\\([^()"]*"${n}"`, () => unica);
  }
  // "tienda.caja.cobrar": la ruta completa, como la escriben Django, Celery o mock
  const ruta = [...def.f.replace(/\.[^./]+$/, '').replace(/\/__init__$/, '').split('/'), ...def.completo.split('.')];
  const conRuta = new RegExp(`${Q}((?:\\w+\\.)+${n})${Q}`, 'g');
  const parientes = parientesDe(def.f);
  const out = [];
  for (const [f, [, sims]] of Object.entries(mapa)) {
    const x = parientes.has(extDe(f)) && !PAGINA.test(f) && [...new Set([def.n, ...formas.map((y) => y[2])])].reduce((a, clave) => a || abierto(f, clave), null);
    if (!x) continue;
    x.lineas.forEach((l, i) => {
      if (l.length > 2000 || (x.tipo[i] & COMENTA && !(x.tipo[i] & ANOTA))) return; // @patch("tienda.caja.cobrar")
      const entera = l.includes(def.n) && [...l.matchAll(conRuta)].some((m) => ((ps) => ps.length <= ruta.length && ruta.slice(-ps.length).join('.') === m[1])(m[1].split('.')));
      if (!entera && !formas.some(([re, deQuien, clave]) => l.includes(clave) && [...l.matchAll(re)].some((m) => deQuien(f, i, m, l)))) return;
      const s = sims.filter((y) => y[0] && y[1] <= i + 1 && y[7] >= i + 1).pop();
      out.push({ archivo: f, linea: i + 1, en: s ? s[0] : '', texto: x.originales[i].trim().slice(0, 90), seguro: false, valor: true });
    });
  }
  return out;
}
/** Lo mismo en las escenas de Godot, Unity y Xcode, y en los archivos con que se instala o se despliega. */
function nombradasEnDatos(raiz, def, { todas, unica, leerCrudo }) {
  const datos = (alcance.get(raiz) || {}).datos || [];
  if (def.local || def.esClase || def.n.length < 3 || !datos.length) return [];
  const ext = extDe(def.f);
  const n = literal(def.n);
  const formas = [];
  if (/^(?:gd|cs)$/.test(ext)) formas.push([/\.tscn$/i, `\\bmethod="${n}"`]);
  if (ext === 'cs') formas.push([/\.(?:unity|prefab)$/i, `\\b(?:m_MethodName|functionName): ${n}\\s*$`]);
  if (/^(?:swift|mm?)$/.test(ext)) formas.push([/\.(?:storyboard|xib)$/i, `\\bselector="${n}(?:[:W][\\w:]*)?"`]);
  const out = [];
  const anotar = (f, i, l) => out.push({ archivo: f, linea: i + 1, en: '', texto: l.trim().slice(0, 90), seguro: false, valor: true });
  const conSuRuta = !def.clase && /^(?:pyx?|[cm]?[jt]s)$/.test(ext) && new RegExp(`(?<![\\w/.-])([\\w-]+(?:[./][\\w-]+)*)[:.]${n}(?![\\w.-])`, 'g');
  const sinExt = (f) => f.replace(/\.[^./]+$/, '').split('/');
  const calza = (d, partes) => ((r) => partes.length <= r.length && r.slice(-partes.length).join('/') === partes.join('/'))(sinExt(d.f));
  for (const f of datos) {
    const forma = formas.find(([re]) => re.test(f));
    const escena = /\.(?:tscn|storyboard|xib|unity|prefab)$/i.test(f);
    if (!forma && (escena || !conSuRuta)) continue;
    const txt = leerCrudo(f);
    if (!txt.includes(def.n) || txt.length > 5e6) continue;
    const suya = () => unica || txt.includes(path.posix.basename(def.f)) || (def.clase && new RegExp(`\\b${literal(def.clase)}\\b`).test(txt));
    const re = forma && new RegExp(forma[1]);
    if (re && !suya()) continue;
    const lineas = txt.split(/\r?\n/);
    lineas.forEach((l, i) => {
      if (l.length > 2000 || !l.includes(def.n) || (!escena && /^\s*#/.test(l))) return;
      if (re) return void (re.test(l) && anotar(f, i, l));
      for (const m of l.matchAll(conSuRuta)) {
        const xs = todas.filter((d) => !d.clase && calza(d, m[1].split(/[./]/)));
        // En serverless hay un app.handler por carpeta: es la que se nombra más cerca (CodeUri: crear/)
        const lejos = (d) => Math.min(...lineas.slice(Math.max(0, i - 8), i + 9).map((y, k) => (y.split(/[^\w-]+/).includes(path.posix.basename(path.posix.dirname(d.f))) ? Math.abs(Math.max(0, i - 8) + k - i) : 99)));
        const cerca = xs.length > 1 ? xs.map((d) => [lejos(d), d]).sort((a, b) => a[0] - b[0]) : xs.map((d) => [0, d]);
        if (cerca.length && cerca[0][0] < 99 && !(cerca[1] && cerca[1][0] === cerca[0][0]) && cerca[0][1].f === def.f && cerca[0][1].l === def.l) return void anotar(f, i, l);
      }
    });
  }
  return out;
}
// Los atributos con código de Angular, Vue, Alpine, AngularJS, Thymeleaf…
const DE_MARCO = /^(?:[(\[*@:#]|v-|x-|ng-|data-ng-|th:|data-bind$|phx-)/i;
/**
 * Dónde usan una definición las plantillas: {{ pedido.total }}, <%= precio(x) %>, (click)="guardar()". Es seguro si la plantilla es de su clase,
 * si el objeto se llama como ella o si no hay otra con ese nombre; si no, posible.
 */
function usosEnPlantillas(raiz, def, { todas, unica, tipos, llega, mapa, leer, leerCrudo, deJs, deVentana, global, ctx, deBlueprint }) {
  const out = [];
  if (def.local || (alcance.get(raiz) || {}).plantillas === undefined) return out;
  const ext = extDe(def.f);
  const DE_TODOS = /^(?:py|rb|rake|php|phtml|java|kts?|groovy|scala|cs|vb|go|exs?|[cm]?[jt]sx?|vue)$/;
  if (!DE_TODOS.test(ext)) return out;
  // En Java, Kotlin, C# o Twig, getTotal() se pide como pedido.total
  const corta = def.clase && /^(?:java|kts?|groovy|scala|php|phtml)$/.test(ext) && def.n.match(/^(?:get|is|has)(\p{Lu})(.*)$/u);
  const firmas = leer(def.f).split(/\r?\n/);
  let desde = def.l - 1;
  while (ext === 'py' && desde > 0 && desde > def.l - 20 && firmas[desde - 1].trim()) desde--;
  const encima = firmas.slice(desde, def.l - 1).join('\n'); // sus decoradores
  // @register.filter(name="plata") · @app.template_filter("plata"): en la plantilla se llama plata
  const puesto = ext === 'py' && !def.clase && (encima.match(/@[\w.]+\([^)]*?\bname\s*=\s*["'](\w+)["']/) || encima.match(/@[\w.]*(?:filter|simple_tag|template_\w+)\(\s*["'](\w+)["']/) || [])[1];
  const nombres = [puesto || def.n, ...(corta ? [corta[1].toLowerCase() + corta[2]] : [])];
  const suClase = def.esClase ? def : def.clase && mapa[def.f] ? ((s) => s && { l: s[1] })(mapa[def.f][1].filter((s) => s[0] && s[0].split('.').pop() === def.clase && s[1] <= def.l).pop()) : null;
  // Angular: @Component({ selector: 'app-caja', templateUrl: './caja.component.html' }) y @Pipe({ name: 'precio' })
  const antesDe = deJs && suClase && /@(?:Component|Pipe)\s*\(/.test(leer(def.f)) ? leerCrudo(def.f).split(/\r?\n/).slice(0, suClase.l).join('\n') : '';
  const donde = Math.max(antesDe.lastIndexOf('@Component'), antesDe.lastIndexOf('@Pipe'));
  const adornos = donde < 0 ? '' : antesDe.slice(donde);
  const suUrl = (adornos.match(/\btemplateUrl\s*:\s*["'`]([^"'`]+)["'`]/) || [])[1];
  const suPlantilla = suUrl && path.posix.join(path.posix.dirname(def.f), suUrl);
  const etiqueta = def.esClase && (adornos.match(/\bselector\s*:\s*["'`]([\w-]+)["'`]/) || [])[1];
  const tubo = (def.esClase || def.n === 'transform') && /^@Pipe/.test(adornos) && (adornos.match(/\bname\s*:\s*["'`]([\w$]+)["'`]/) || [])[1];
  const helper = /^(?:rb)$/.test(ext) && (/Helper$/.test(def.clase) || /\/helpers\//.test(def.f) || new RegExp(`\\bhelper_method\\b[^\\n]*:${literal(def.n)}\\b`).test(leer(def.f)));
  const registrada = ext === 'py' && !def.clase && (/@[\w.]*(?:register|filter|tag|template_(?:filter|global|test))\b/.test(encima) || /(?:^|\/)templatetags\//.test(def.f));
  const re = new RegExp(`(?<![\\w$])((?:[\\w$)\\]!?]+\\s*)?(?:\\?\\.|&\\.|->|::|\\.)\\s*)?(${nombres.map(literal).join('|')})(?![\\w$])`, 'g');
  const suena = (r, c) => r && c && ((a, b) => a === b || a.endsWith(b) || (a.length > 3 && b.endsWith(a)))(r.replace(/_/g, '').toLowerCase(), c.replace(/_/g, '').toLowerCase());
  const parecidas = (r) => todas.filter((d) => d.clase && suena(r, d.clase));
  const llano = (x) => x.replace(/_/g, '').toLowerCase();
  const porNombre = ctx.porNombre || (ctx.porNombre = new Map([...tipos.clases].map(([k, xs]) => [llano(k), xs]))); // {{ cliente.total }} es de Cliente
  const quien = (f, l, m, suya) => {
    const rec = (m[1] || '').replace(/[\s.>:?&!-]+$/, '').replace(/^\W+/, '');
    const [antes, sigue] = [l.slice(0, m.index), l.slice(m.index + m[0].length)];
    if (!m[1] && /^\s*(?::(?!:)|=(?![=>]))/.test(sigue)) return null; // total: 3
    const llama = /^\s*\(/.test(sigue);
    if (m[1]) {
      if (def.esClase) return null;
      if (!def.clase) return def.modulo && rec === def.modulo.split('.').pop() ? true : null;
      if (suya && /^(?:Model|this|vm|\$?ctrl)$/.test(rec)) return true;
      if (rec === 'Model') { // @model Pedido
        const de = (leerCrudo(f).match(/^\s*@model\s+([\w.]+)/m) || [, ''])[1].split('.').pop();
        if (de) return de === def.clase ? true : todas.some((d) => d.clase === de) ? null : unica ? false : null;
      }
      const otras = parecidas(rec);
      if (otras.length) return otras.some((d) => d.f === def.f && d.l === def.l) ? otras.length === 1 : null;
      const cs = (porNombre.get(llano(rec)) || []).filter((c) => !c.virtual && parientesDe(def.f).has(c.ext));
      if (cs.length === 1) { // si esa clase tiene un campo que se llama igual, es el suyo
        const campo = new RegExp(`(?<![\\w$.])(?:(?:self|this)\\s*\\.\\s*)?${literal(m[2])}\\s*(?::(?!:)|=(?!=))`);
        return leer(cs[0].f).split(/\r?\n/).slice(cs[0].l, cs[0].fin).some((x) => campo.test(x)) ? null : llega(cs[0]);
      }
      return llama && unica ? true : COMUNES.has(def.n.toLowerCase()) ? null : false; // {{ x.total }}: también puede ser un dato que se llama igual
    }
    if (def.esClase) return null;
    if (suya) return true;
    if (deJs) {
      if (!llama && !/^\s*$/.test(antes + sigue.replace(/;\s*$/, ''))) return null;
      if (global) return deVentana(f);
      return !unica ? null : cargadosCon(f, raiz, mapa, leerCrudo, ctx).has(def.f);
    }
    if (ext === 'py') return registrada && (/\|\s*$/.test(antes) || /^\s*$/.test(antes) || llama) ? unica : llama && !def.clase ? false : null;
    if (def.clase) return helper ? unica : null;
    return /^(?:rb|exs?|php|phtml)$/.test(ext) && (llama || /^\s+[\w@:"'$[]/.test(sigue) || /^\s*(?:$|\|>|do\b)/.test(sigue)) ? unica : null;
  };
  const vale = (f) => !deJs || !/\.(?:erb|rhtml|haml|slim|jsp[xf]?|cshtml|vbhtml|razor|[hl]?eex|a?xaml|as[pc]x|hbs|handlebars|mustache|jinja2?|j2|twig|liquid|go(?:html|tmpl)|latte|ftlh?)$/i.test(f); // ahí, entre {{ }} no va JavaScript
  const FLUJO = /^\s*(?:\}\s*)?@(?:if|else if|for|switch|case|let|defer)\b/; // @if (cargando()) {
  const sinTextos = (x) => x.split('\n').map((l) => l.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, (y) => y[0] + ' '.repeat(y.length - 2) + y[0])).join('\n');
  const enGuion = /^(?:php|phtml)$/.test(ext) && /<script/i.test(leerCrudo(def.f)) && (soloGuiones(leerCrudo(def.f)).split(/\r?\n/)[def.l - 1] || '').includes(def.n); // <script>function imprimir() {…}</script> en un PHP
  for (const f of paginasDe(raiz, mapa)) {
    const dePhp = /\.(?:php|phtml)$/i.test(f);
    const crudo = leerCrudo(f);
    if (crudo.length > 600000 || !([...nombres, etiqueta, tubo].some((x) => x && crudo.includes(x)))) continue;
    const lineas = crudo.split(/\r?\n/);
    const limpio = sinNotasDePlantilla(crudo);
    const ya = new Set();
    const anotar = (i, seguro, pos) => {
      if (seguro === null || ya.has(i)) return;
      ya.add(i);
      out.push({ archivo: f, linea: i + 1, en: '', texto: recorte(lineas[i], pos), seguro });
    };
    const mirar = (txt, exp, ver) => txt.split(/\r?\n/).forEach((l, i) => {
      if (l.length <= 20000 && l.trim()) for (const m of l.matchAll(exp)) anotar(i, ver(l, m), m.index);
    });
    if (dePhp && ((deJs && global) || enGuion)) { // onclick="imprimir()" en un PHP
      const a = leerLineas(soloGuiones(crudo), 'x.js');
      a.lineas.forEach((l, i) => {
        if (l.includes(def.n) && !(a.tipo[i] & COMENTA)) for (const m of codigoDe(a, i).matchAll(new RegExp(`(?<![\\w$.])(?:window\\s*\\.\\s*)?${literal(def.n)}\\s*\\(`, 'g'))) if (!/\bfunction\s*$/.test(l.slice(0, m.index))) anotar(i, enGuion ? f === def.f || unica : deVentana(f), m.index);
      });
    }
    if (dePhp) continue; // lo suyo lo mira el lenguaje
    const suya = f === suPlantilla || new RegExp(`^${literal(f)}\\.(?:cs|vb)$`).test(def.f);
    if (etiqueta) mirar(limpio, new RegExp(`<${literal(etiqueta)}(?=[\\s/>]|$)`, 'g'), () => true);
    if (tubo) mirar(`${soloExpresiones(limpio, f)}\n`, new RegExp(`\\|\\s*${literal(tubo)}(?![\\w$])`, 'g'), () => true);
    if (/\.(?:a?xaml|as[pc]x|xml|razor)$/i.test(f)) mirar(crudo, new RegExp(`([\\w:@.]+)\\s*=\\s*"@?${literal(def.n)}(?:\\(\\))?"`, 'g'), (l, m) => (suya ? true : /onClick$/.test(m[1]) && /\.xml$/i.test(f) ? unica : null));
    if (ext === 'py' && !def.clase && !def.esClase) mirar(soloExpresiones(limpio, f), new RegExp(`\\burl_for\\(\\s*["']((?:\\w+)?\\.)?${literal(def.n)}["']`, 'g'), (l, m) => deBlueprint(m[1], f) || null); // {{ url_for('pagar') }}
    if (ext === 'cs' && /\.cshtml$/i.test(f)) mirar(crudo, new RegExp(`\\basp-action\\s*=\\s*"${literal(def.n)}"`, 'g'), (l) => { // asp-controller="Pedidos", o el de su carpeta: Views/Pedidos/Index.cshtml
      const control = (l.match(/\basp-controller\s*=\s*"(\w+)"/) || f.match(/(?:^|\/)Views\/(\w+)\//) || [])[1];
      return control && control !== 'Shared' ? def.clase === `${control}Controller` || null : unica;
    });
    if (/^exs?$/.test(ext) && /eex$/i.test(f)) mirar(limpio, new RegExp(`<(?:[\\w.]+)?\\.${literal(def.n)}(?=[\\s/>]|$)`, 'g'), () => unica);
    // {{formatear total}}: Handlebars y Go llaman así a una función registrada: registerHelper("formatear", …) · FuncMap{"formatear": …}
    if (!def.clase && !def.esClase && unica && (deJs ? /\.(?:hbs|handlebars)$/i.test(f) : ext === 'go')) mirar(limpio, new RegExp(`(?:\\{\\{[{#~-]*|\\(|\\|)\\s*${literal(def.n)}(?=\\s+[^\\s}]${deJs ? '' : '|\\s*-?\\}\\}'})`, 'g'), () => false);
    const exp = soloExpresiones(limpio, f);
    const entera = exp === limpio; // sin marcas: solo lo que se llama o sale de un objeto
    if (vale(f)) mirar(entera ? limpio : sinTextos(exp), re, (l, m) => (entera && !m[1] && !/^\s*\(/.test(l.slice(m.index + m[0].length)) && !(helper && /[=(,-]\s*$/.test(l.slice(0, m.index))) ? null : quien(f, l, m, suya)));
    if (suya) mirar(limpio, re, (l, m) => (FLUJO.test(l) ? quien(f, l, m, suya) : null));
    if (limpio.includes('<')) mirar(sinTextos(soloGuiones(limpio, DE_MARCO, false)), re, (l, m) => quien(f, l, m, suya));
  }
  // Angular también escribe la plantilla dentro del componente: template: `<app-caja (click)="guardar()">`
  if (deJs && (etiqueta || tubo || /\btemplate\s*:\s*`/.test(adornos))) for (const f of Object.keys(mapa)) {
    const txt = /\.ts$/i.test(f) && (f === def.f || etiqueta || tubo) ? leerCrudo(f) : '';
    if (![...nombres, etiqueta, tubo].some((x) => x && txt.includes(x))) continue;
    for (const m of txt.matchAll(/\btemplate\s*:\s*`([^`]*)`/g)) {
      const antes = txt.slice(0, m.index + m[0].length - m[1].length - 1);
      const l0 = antes.split('\n').length - 1;
      const suya = f === def.f && !txt.slice(m.index + m[0].length, txt.split('\n').slice(0, suClase ? suClase.l : 0).join('\n').length).includes('@Component') && l0 < (suClase ? suClase.l : 0);
      const exps = suya ? [sinTextos(soloExpresiones(m[1], 'x.html')), sinTextos(soloGuiones(m[1], DE_MARCO, false)), m[1]] : [];
      m[1].split('\n').forEach((l, i) => {
        const usa = (etiqueta && new RegExp(`<${literal(etiqueta)}(?=[\\s/>]|$)`).test(l)) || (tubo && new RegExp(`\\|\\s*${literal(tubo)}(?![\\w$])`).test(l)) ||
          exps.some((x, k) => (k < 2 || FLUJO.test(l)) && [...x.split('\n')[i].matchAll(re)].some((y) => !def.esClase && (!y[1] || /^this\W/.test(y[1]))));
        if (usa && !out.some((u) => u.archivo === f && u.linea === l0 + i + 1)) out.push({ archivo: f, linea: l0 + i + 1, en: '', texto: l.trim().slice(0, 90), seguro: true });
      });
    }
  }
  return out;
}
/**
 * Cada línea que usa la definición: `seguro` si el código lo deja claro; si no, posible. Lo que apunta claramente a otra se descarta.
 * `valor`: se la nombra sin llamarla (se pasa como argumento, se guarda en una tabla de rutas, se usa como tipo).
 */
function usosDe(raiz, def, mapa = mapaCodigo(raiz), ctx = {}) {
  const parientes = parientesDe(def.f);
  // Donde da lo mismo mayúscula que minúscula, Cobrar y COBRAR se llaman igual
  const enMinuscula = (POR_EXTENSION.get(extDe(def.f)) || {}).igual && def.n.toLowerCase();
  const seLlaman = enMinuscula ? [...new Set(Object.entries(mapa).flatMap(([f, [, sims]]) => (parientes.has(extDe(f)) ? sims.map((s) => s[0].split('.').pop()).filter((n) => n.toLowerCase() === enMinuscula) : [])))] : [def.n];
  const todas = def.local && !def.clase ? [def] : (def.local ? [def] : []).concat(seLlaman.flatMap((n) => definiciones(mapa, n).filter((d) => d.n === n && parientes.has(extDe(d.f)))));
  const textos = ctx.textos || (ctx.textos = new Map());
  const abiertos = ctx.abiertos || (ctx.abiertos = new Map());
  const ext = extDe(def.f);
  const n = literal(def.n);
  const leerCrudo = (f) => {
    if (!textos.has(f)) {
      try {
        textos.set(f, fs.readFileSync(path.join(raiz, f), 'utf8'));
      } catch (e) {
        textos.set(f, '');
      }
    }
    return textos.get(f);
  };
  const guiones = ctx.guiones || (ctx.guiones = new Map()); // de las páginas, su código
  const leerEntero = (f) => (/\.(?:php|phtml)$/i.test(f) || PAGINA.test(f) ? (guiones.has(f) ? guiones : guiones.set(f, codigoDeArchivo(f, leerCrudo(f)))).get(f) : leerCrudo(f));
  const limpios = ctx.limpios || (ctx.limpios = new Map());
  const leer = (f) => (limpios.has(f) ? limpios : limpios.set(f, textoSinNotas(leerEntero(f), extDe(f)))).get(f);
  const igual = (POR_EXTENSION.get(ext) || {}).igual;
  /** Las líneas de un archivo si menciona ese nombre. */
  const abierto = (f, nombre) => {
    if (PAGINA.test(f) && !leerCrudo(f).includes(nombre)) return null;
    const txt = leerEntero(f);
    if (!(igual ? txt.toLowerCase().includes(nombre.toLowerCase()) : txt.includes(nombre))) return null;
    return abiertos.get(f) || abiertos.set(f, leerLineas(txt, f)).get(f);
  };
  const tipos = ctx.tipos || (ctx.tipos = tiposDe(mapa, leer, (f) => abiertos.get(f) || abiertos.set(f, leerLineas(leerEntero(f), f)).get(f)));
  const unica = todas.length === 1 && !COMUNES.has(def.n.toLowerCase().replace(/[!?]$/, ''));
  const mia = tipos.deDefinicion(def);
  // El tipo al que se le agrega este método, si es de esos: this string s · fun String.corto()
  const agregado = def.agrega && ((leerTipo((def.firma.match(ext === 'cs' ? /\(\s*this\s+([^,)]+?)\s+\w+\s*[,)]/ : /\bfun\s+(?:<[^>]*>\s*)?([\w.]+(?:<[^(]*>)?)\??\.[\w`]+\s*\(/) || [])[1]) || {}).n || '').toLowerCase();
  const esEsta = (m) => (m.f === def.f && (m.s[1] === def.l || def.tambien.includes(m.s[1]))) || (mia && tipos.misma(tipos.claseDeFn(m), mia));
  /** Un objeto de la clase c, ¿llega a ESTA definición? true · false: quizás, si es de una hija suya · null: a otra. */
  const llega = (c, exacta) => {
    const m = tipos.metodoDe(c, def.n);
    if (m) return esEsta(m) ? true : !exacta && mia && tipos.hereda(mia, tipos.claseDeFn(m)) ? false : null;
    if (mia && tipos.hereda(mia, c)) return false;
    // Un padre suyo no se sabe cuál es, o estos lenguajes no dicen de una vez todo lo que mezclan
    const falta = tipos.linaje(c).some((x) => x.duda && x.fuera === def.clase) || /^(pl|pm|t|luau?)$/.test(ext) || (/^(rb|rake|cr)$/.test(ext) && mia && mia.virtual); // y un módulo de Ruby se mezcla por código
    return falta ? unica : tipos.linaje(c).some((x) => x.fuera) && unica ? false : null;
  };
  let familia; // todas las que se llaman así son de clases emparentadas: para una de fuera, es como si hubiera una sola
  /** De un tipo que no está en el repo, ¿puede ser un objeto de la clase de esta? */
  const quizas = (T) => {
    const x = T && T.t && leerTipo(T.t);
    if (!mia || !x || !x.n) return false;
    if (familia === undefined) familia = todas.length < 12 && !COMUNES.has(def.n.toLowerCase()) && todas.map((d) => tipos.deDefinicion(d)).every((c) => c && (tipos.misma(c, mia) || tipos.hereda(c, mia) || tipos.hereda(mia, c)));
    return familia || tipos.linaje(mia).some((c) => c.fuera === x.n);
  };
  let deArriba; // todas las demás son de clases que heredan de la suya
  const esRaiz = () => {
    if (deArriba === undefined) deArriba = Boolean(mia) && todas.length > 1 && todas.length < 12 && !COMUNES.has(def.n.toLowerCase()) && todas.map((d) => tipos.deDefinicion(d)).every((c) => c && (tipos.misma(c, mia) || tipos.hereda(c, mia)));
    return deArriba;
  };
  const suyo = abierto(def.f, def.n);
  const L = suyo ? suyo.L : POR_EXTENSION.get(ext) || {};
  const deJs = /^([cm]?[jt]sx?|vue|svelte|astro)$/.test(ext);
  // Entre scripts sin import, lo que no está dentro de nada es de toda la página: js/venta.js llama a lo que define js/caja.js
  const enVentana = deJs && new RegExp(`(?<![\\w$.])(?:window|globalThis|self)\\s*\\.\\s*${n}\\s*=(?!=)|\\bObject\\.assign\\(\\s*(?:window|globalThis)\\s*,\\s*\\{[^{}]*(?<![\\w$])${n}(?![\\w$])`);
  const esGlobal = (d) => !d.local && ((!d.clase && esSuelto(d.f, leer) && !hondura(d.f, (x) => abierto(x, ''), ctx)[d.l - 1]) || ((!d.clase || DE_DENTRO.test(d.firma)) && enVentana.test(leer(d.f))));
  const esta = (d) => d.f === def.f && d.l === def.l;
  const globales = deJs && !def.esClase && !def.local && esGlobal(def) ? todas.filter((d) => !d.esClase && esGlobal(d)) : [];
  /** Lo que se llama así desde la página o el script `f`: ¿es esta? */
  const deVentana = (f) => {
    if (!globales.length) return null;
    if (globales.length === 1) return /\.php$/i.test(f) || !mapa[f] || esSuelto(f, leer);
    const van = cargadosCon(f, raiz, mapa, leerCrudo, ctx);
    const suyas = globales.filter((d) => van.has(d.f));
    return suyas.length === 1 ? esta(suyas[0]) || null : !suyas.length || suyas.some(esta) ? false : null; // cada página carga la suya
  };
  /** url_for("blog.index") de Flask: el index del archivo que hace Blueprint("blog", …); url_for(".index"), el de este archivo. */
  const deBlueprint = (punto, f) => {
    if (!punto || todas.length < 2) return unica || (todas.length > 1 && f === def.f);
    if (punto === '.') return f === def.f;
    const hace = new RegExp(`\\bBlueprint\\(\\s*["']${literal(punto.slice(0, -1))}["']`);
    return todas.some((d) => hace.test(leer(d.f))) ? hace.test(leer(def.f)) : path.posix.basename(def.f).replace(/\.\w+$/, '') === punto.slice(0, -1) || unica;
  };
  const enPlantillas = () => usosEnPlantillas(raiz, def, { todas, unica, tipos, llega, mapa, leer, leerCrudo, deJs, deVentana, global: globales.length > 0, ctx, deBlueprint });
  /** Con lo que se ve en las plantillas y en los textos, sin repetir líneas. */
  const conLoDemas = (xs) => {
    const ya = new Set(xs.map((u) => `${u.archivo}:${u.linea}`));
    return xs.concat([...enPlantillas(), ...nombradasEnTextos(def, { mapa, todas, unica, abierto, tipos, llega, deBlueprint }), ...nombradasEnDatos(raiz, def, { todas, unica, leerCrudo })].filter((u) => !ya.has(`${u.archivo}:${u.linea}`) && ya.add(`${u.archivo}:${u.linea}`)));
  };
  if (L.sueltas || /^[-+]\s*\(/.test(def.firma)) return conLoDemas(mencionesDe(def, mapa, todas, abierto, leer, mia && tipos, llega));
  // foo(…), y además: foo { … } en Kotlin o Swift, |> foo en Elixir, ->foo en Perl, modulo:foo(…) en Lua y Erlang, objeto$foo(…) en R, objeto%foo(…) en Fortran, foo[T](…) en Go
  const letra = `${LETRAS}${ext === 'r' ? '.' : '$'}`;
  const flecha = CON_FLECHA.test(ext);
  const sep = /^(lua|luau|erl|hrl)$/.test(ext) ? '(?:\\.|:)' : ext === 'r' ? '(?:\\$|@|:::?)' : /^(?:php|phtml|pl|pm|t)$/.test(ext) ? '(?:\\?->|->|::)' : ext === 'dart' ? '(?:\\?\\.|(?<!\\.\\.)\\.)' : /^(?:scala|sc)$/.test(ext) ? '\\.' : `(?:\\?\\.|\\.|::${flecha ? '|->' : ''}${/^f(90|95|03|08|or|77)?$/.test(ext) ? '|%' : /^mli?$/.test(ext) ? '|#' : ''})`;
  const ultimo = new RegExp(`[${letra}\\])]+(?:\\([^()]*\\))?\\s*${sep}\\s*$`, 'u'); // lo último antes del punto: a.b(1). → b(1).
  const acceso = ext === 'dart' ? /(?:\?\.|(?<!\.\.)\.)\s*$/ : new RegExp(`(?<!\\.)${sep}\\s*$`); // …lista y 'a'..b no son un objeto
  // Lo que en su lenguaje se usa sin paréntesis: una propiedad de Python, un get de JavaScript, un def sin ellos en Scala
  const arriba = [];
  if (suyo) for (let i = def.l - 2; i >= 0 && /^\s*@/.test(suyo.lineas[i]); i--) arriba.push(suyo.lineas[i]);
  const propiedad = def.clase && (/@(?:\w+\.)*(?:cached_|hybrid_|class)?property\b|@\w+\.(?:setter|getter)\b/.test(arriba.join('\n')) || new RegExp(`\\bget\\s+${n}\\s*\\(`).test(def.firma) || (/^(scala|sc)$/.test(ext) && !new RegExp(`${n}\\s*[(\\[]`).test(def.firma)));
  // De una clase también cuenta crearla con llaves: Caja{…} en Go, Rust, Zig o C++, y Caja::new(…) en Rust
  const conLlaves = def.esClase && /^(go|rs|zig|c|h|cc|cpp|cxx|hpp|hh|hxx|ino|cu)$/.test(ext);
  const dePerl = /^(pl|pm|t)$/.test(ext);
  const deLua = /^luau?$/.test(ext);
  const fin = propiedad
    ? `(?![${letra}])`
    : conLlaves
      ? `(?:[({]${ext === 'rs' ? '|::\\w+\\s*\\(' : ''})`
      : /^(groovy|gradle)$/.test(ext)
        ? `(?:[({]|(?<=^\\s*${n})(?=\\s+["'\\w[](?!\\w*\\s*=[^=])))`
      : L.llave
        ? `(?:[({]${/\binfix\b/.test(def.firma) ? `|(?<=[\\w)\\]"']\\s+${n})(?=\\s+[\\w("'[{-])` : ''})`
        : L.tubo
          ? `(?:\\(|\\/\\d|(?<=\\|>\\s*${n})(?![\\p{L}\\p{N}_?!])${/^exs?$/.test(ext) ? `|(?<=(?:^|->|<-|=|\\bdo:)\\s*${n})(?=\\s+(?!(?:and|or|in|not|when|do|end|else|after|rescue|catch)\\b)["':[{%@~\\w])` : ''})`
          : dePerl
            ? `(?:\\(|(?<=->\\s*${n})(?![\\p{L}\\p{N}_])|(?<=(?:^|[\\s(!,{=])${n})(?=\\s+(?:[$@%"'\\\\&\\d[]|shift\\b|\\w+\\s*=>)|\\s*;))`
            : /^luau?$/.test(ext)
              ? '(?:[({"]|\\[=*\\[)'
            : /\bmacro_rules!/.test(def.firma)
              ? '!\\s*[(\\[{]'
              : /^(?:[cm]?[jt]sx?|vue|svelte|astro)$/.test(ext)
                ? '(?:\\(|(?:\\?\\.|\\.)(?:call|apply)\\s*\\()' // cobrar.call(this, x)
                : '\\(';
  const generico = '(?:(?:::)?<(?![^>]*(?:&&|\\|\\|))(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>|\\[[\\w\\[\\]., *]+\\](?=\\s*[({]))?';
  const conArroba = !propiedad && (ext === 'jl' ? /^macro\s/.test(def.firma) : deJs || /^(pyx?|ipynb|java|kts?|groovy|scala|sc|swift|dart)$/.test(ext)); // @caja, sin paréntesis
  const re = new RegExp(`(^|[^${letra}])((?:[${letra}\\])]+(?:\\([^()]*\\))?\\s*${sep}\\s*)?)(${n})\\)?\\s*${propiedad ? '' : generico}${fin}${deJs && /^\p{Lu}/u.test(def.n) ? `|(?<![${letra}])<${n}(?=[\\s/>]|$)` : ''}${conArroba ? `|@((?:\\w+\\.)*)${n}(?![${letra}])` : ''}`, L.igual ? 'giu' : 'gu');
  // Se la nombra sin llamarla: `path('pagar/', vistas.pagar)`, `onClick={pagar}`, y una clase, como tipo
  const valor = new RegExp(`(?<![${letra}"'\`#/\\\\-])((?:[${letra}]+\\s*${ext === 'r' ? sep : `(?:\\.|::${flecha ? '|->' : ''})`}\\s*)*)(${n})(?![${letra}"'\`(-])${def.esClase ? '(?!\\s*=(?![=>]))' : '(?=\\s*(?:[,;)\\]}.?|&>]|$|(?:or|and|if|else|for|in|is|as)\\b))'}`, L.igual ? 'giu' : 'gu');
  const PIDE_VALOR = /(?:^|[(,[{=:?&|!>]|\b(?:return|yield|await|in|else|and|or|not|default|case|then))\s*&?$/;
  const modulo = path.posix.basename(def.f).replace(/\.[^.]+$/, '');
  const paquete = /^(__init__|index|mod)$/.test(modulo) ? path.posix.basename(path.posix.dirname(def.f)) : modulo;
  // Un paquete que reexporta la función también le da nombre: util.avisar(…) aunque viva en util/avisos.py
  const paquetes = new Set([paquete, def.modulo].filter(Boolean));
  if (ext === 'r') paquetes.add((leer('DESCRIPTION').match(/^Package:\s*(\S+)/m) || [])[1]); // dplyr::filter(…)
  if (ext === 'go') paquetes.add((leer(def.f).match(/^package\s+(\w+)/m) || [])[1]); // chi.NewRouter() vive en la raíz del repo
  if (!def.clase) {
    const indices = Object.keys(mapa).filter((f) => /(^|\/)(__init__|index|mod)\.\w+$/.test(f) && !PAGINA.test(f)).map((f) => [path.posix.basename(path.posix.dirname(f)), leer(f)]);
    const loNombra = new RegExp(`(?:import|export|from)\\b[^;]*?\\b${n}\\b`, 'u');
    for (const [c, t] of indices) if (t.includes(def.n) && loNombra.test(t.replace(/\([^)]*\)/g, (x) => x.replace(/\s+/g, ' ')))) paquetes.add(c);
    for (let antes = -1; antes !== paquetes.size; ) {
      antes = paquetes.size;
      for (const [c, t] of indices) if (!paquetes.has(c)) for (const m of t.matchAll(/from\s+(\S+)\s+import\s+\*|export\s+\*\s+from\s+['"](\S+)['"]/g)) if (paquetes.has((m[1] || m[2]).replace(/\.[cm]?[jt]sx?$/, '').split(/[./]/).filter(Boolean).pop())) paquetes.add(c);
    }
  }
  const deC = DE_LLAVES.test(ext) && (L === FAMILIA_C || L === OBJC || ext === 'sol');
  const soloAqui = /^(c|cc|cpp|cxx|cu|ino|m|mm)$/.test(ext) && !def.clase && /^\s*static\b/.test(def.firma); // en C, static no sale de su archivo
  const apodos = apodosDe(def, mapa, leer, tipos.paqueteDe, todas);
  const porRuta = !def.clase && !def.esClase && !def.local && POR_RUTA.test(ext);
  const sueltas = porRuta ? todas.filter((d) => !d.clase && !d.esClase) : [];
  // La que un hook u otra función escribe dentro y devuelve: ahí se llama sola, y afuera sale de lo que devuelve
  const interna = (d) => Boolean(d.clase) && deJs && DE_DENTRO.test(d.firma);
  const casa = interna(def) && mapa[def.f][1].filter((s) => s[0] === def.completo.split('.').slice(0, -1).join('.') && s[1] <= def.l && s[7] >= def.l).pop();
  const salida = casa ? (devueltas(suyo.lineas, suyo.tipo, { l: casa[1], sang: sangriaDe(suyo.lineas[casa[1] - 1]) }).get(def.n) || 0) + 1 : 0;
  // value={{ usuario, entrar }}: un contexto la reparte y otros la sacan con useAuth()
  const reparte = def.local && !def.clase && deJs && suyo && suyo.lineas.slice(def.local[0] - 1, def.local[1]).some((l) => l.length < 2000 && new RegExp(`(?:^|(?<!=)\\{|,)\\s*${n}\\s*(?:[,}]|$)`).test(l));
  const deGancho = (e) => /(?:^|[^\w$.])(?:use[A-Z]\w*|inject)\s*(?:<[^()]*>)?\(/.test(e || '');
  const usos = [];
  const enEtiqueta = new RegExp(`\\b(?:on[a-z]{3,}\\s*=\\s*\\\\?["']|javascript:)[^"'<>]{0,300}?(?<![\\w$.])(?:window\\.)?${n}\\s*\\(`, 'i');
  const muestra = (f, i, a) => {
    const l = a.originales[i];
    if (!PAGINA.test(f)) return l.trim().slice(0, 90);
    const cruda = leerCrudo(f).split(/\r?\n/)[i] || '';
    const p = l.indexOf(def.n);
    return recorte(cruda, cruda.length > 1000 ? Math.max(0, cruda.indexOf(l.slice(Math.max(0, p - 1), p + def.n.length + 1).trim())) : p);
  };
  for (const [f, [, sims]] of Object.entries(mapa)) {
    if (def.local && f !== def.f && !reparte) continue;
    if (!parientes.has(extDe(f)) || (soloAqui && f !== def.f && !new RegExp(`#\\s*include\\s*"[^"\\n]*\\b${literal(path.posix.basename(def.f))}"`).test(leer(f)))) continue;
    const abiertoF = abierto(f, def.n);
    if (!abiertoF) continue;
    const { lineas, originales, tipo } = abiertoF;
    const txt = leer(f);
    const plantillas = DE_JS.ext.split(' ').includes(extDe(f)); // en JavaScript un texto entre comillas invertidas puede llevar llamadas dentro
    const orden = sims.filter((s) => s[0]).sort((a, b) => a[1] - b[1]);
    const mismoPaquete = f === def.f || (/\.(go|java|kt|cs)$/.test(f) && path.posix.dirname(f) === path.posix.dirname(def.f));
    const juntas = (x) => x.replace(/\s+/g, ' ');
    const importa = new RegExp(`\\b(?:import|require|use|from|export)\\b[^;\\n]*?(?<![${letra}])${n}(?![${letra}])${deJs ? `|\\{[^{}]*(?<![${letra}])${n}(?![${letra}])[^{}]*\\}\\s*=\\s*(?:await\\s+)?(?:require|import)\\b|(?<![${letra}])${n}\\s*=\\s*require\\b` : ''}`, 'u').test(txt.replace(/\([^()]*\)|\{[^{}]*\}/g, juntas).replace(/\{[^{}]*\{[^{}]*\}[^{}]*\}/g, juntas));
    const vienen = new Map();
    const siguen = EXT_GENERAL.test(f) && !/\.(go|gd)$/.test(f); // en Python y JavaScript se sabe de dónde viene cada nombre
    const varias = siguen && todas.length > 1 && !def.clase;
    const propia = todas.some((d) => d.f === f && !d.clase && !(d.f === def.f && d.l === def.l));
    /** Una cadena que sigue en la línea de abajo: caja.⏎ cobrar(…) */
    const cuelga = (i) => {
      let j = i - 1;
      while (j > 0 && !codigoDe(abiertoF, j).trim()) j--;
      return j >= 0 && (/^(php|pl|pm|t)$/.test(ext) ? /(?:->|::)\s*$/ : flecha ? /(?:[^.]\.|->|::)\s*$/ : /[^.]\.\s*$/).test(codigoDe(abiertoF, j));
    };
    const lineasDe = (ds) => new Set(ds.filter((d) => d.f === f).flatMap((d) => [d.l, ...d.tambien]));
    const definida = lineasDe(todas);
    const visible = lineasDe(todas.filter((d) => !interna(d) || (d.f === def.f && d.l === def.l)));
    const [desde, hasta] = def.local && !reparte ? [def.local[0] - 1, def.local[1]] : [0, lineas.length];
    for (let i = desde; i < hasta; i++) {
      const l = lineas[i];
      if (!(L.igual ? l.toLowerCase().includes(def.n.toLowerCase()) : l.includes(def.n)) || l.length > 2000) continue;
      const t = l.trim();
      const enTexto = tipo[i] & TEXTO;
      const atributo = abiertoF.L.doc && /^@(?!(?:module|type)?doc\b|spec\b|type[p]?\b|opaque\b|(?:macro)?callback\b|impl\b)/.test(t); // en Elixir, @algo valor; en Julia, @macro valor
      if ((tipo[i] & COMENTA && !(tipo[i] & ANOTA) && !atributo && !enTexto) || (!enTexto && /^\w{0,2}("""|''')/.test(t))) continue;
      if (dePerl && /^(?:use(?!\s+overload)|no|package|require)\s/.test(t)) continue;
      const codigo = enTexto && plantillas && !(tipo[i] & (TRIPLE | CRUDO)) ? l : codigoDe(abiertoF, i); // la plantilla de un .vue se mira entera
      const arma = globales.length && enEtiqueta.test(l); // lista.innerHTML += '<li onclick="borrar(' + id + ')">'
      if (!codigo.trim() && !arma) continue;
      const envuelven = orden.filter((s) => s[1] <= i + 1 && s[7] >= i + 1);
      const aqui = envuelven[envuelven.length - 1];
      const enCasa = Boolean(casa) && f === def.f && ((i + 1 >= casa[1] && i + 1 <= casa[7]) || (enTexto && /\.vue$/.test(f))); // lo que devuelve setup() se ve en la plantilla
      const afuera = reparte && (f !== def.f || i + 1 < def.local[0] || i + 1 > def.local[1]);
      let mejor = null;
      const anotar = (x) => {
        if (x === true || (x === false && mejor === null)) mejor = x;
      };
      if (arma) anotar(f === def.f ? true : propia ? null : deVentana(f));
      /** ¿A quién llama `delante` + nombre? true: a esta · false: quizás · null: a otra. */
      const quien = (antes, delante) => {
        let en = i;
        if (!delante && (antes.trim() ? acceso.test(antes) && !antes.replace(acceso, '').trim() : cuelga(i))) { // caja⏎ .cobrar(1)
          const u = tipos.unida(antes, f, i);
          const x = u.i < i && u.t.slice(-300).match(ultimo);
          if (x) [antes, delante, en] = [u.t.slice(0, u.t.length - x[0].length), x[0], u.i];
        }
        const encadenado = (acceso.test(antes) && !/(?:^|[^\w>)\]])::\s*$/.test(antes)) || (!antes.trim() && !delante && cuelga(i)); // a.b.esta(…); un :: suelto en C++ es el ámbito global
        const rec = delante.replace(new RegExp(`\\s*${sep}\\s*$`), '').replace(/^\$(?=(?:this|self|class)$)/, '');
        if (afuera) { // const { entrar } = useAuth() · const sesion = useAuth(); sesion.entrar()
          const e = encadenado ? '' : tipos.loPuesto(rec || def.n, f, en, antes);
          return deGancho(e) && (rec || e.endsWith(`.${def.n}`)) && !tipos.claseDelTipo(rec ? tipos.objetoEn(antes + delante, f, en) : null) && !tipos.sueltaDe(def.n, f, i) ? false : null;
        }
        if (def.local && !def.clase) return rec || encadenado ? null : true;
        if (deJs && !encadenado && !def.esClase && (rec ? /^(?:window|globalThis|self|top|parent)$/.test(rec) : f !== def.f && !importa && !propia)) {
          if (globales.length) return deVentana(f);
          if (PAGINA.test(f) && !def.clase) return unica ? false : null; // onclick="vender()" y vender está en un módulo: quizás alguien la expone
        }
        if (rec === 'MODULE' && /^[he]rl$/.test(ext)) return f === def.f ? true : /\.hrl$/.test(f) ? false : null; // ?MODULE:cobrar(1)
        if (!rec && !encadenado && ext === 'rs' && /^(?:Ok|Err|Some|None)$/.test(def.n)) return null; // los trae el lenguaje: type Err = … no es ese Err(x)
        let sinSaber = false;
        if (!rec && encadenado && !def.clase) return unica && (def.agrega || SUELTA_CON_OBJETO.test(ext)) ? true : null;
        const pasado = siguen && !encadenado && rec && recibida(abiertoF, envuelven, i, rec.split('.')[0].trim(), antes); // def ver(caja): caja.cobrar() es lo que le pasen, no el módulo caja
        if (siguen && !encadenado && !pasado && (rec || f !== def.f)) {
          const clave = `${rec}:${aqui ? aqui[1] : 0}`;
          if (!vienen.has(clave)) vienen.set(clave, vieneDe(f, rec || def.n, def.n, mapa, leer, aqui));
          const de = vienen.get(clave);
          if (de === null) return null; // se importa de un paquete de fuera
          if (de && de.includes('|')) return apodos.has(de) ? true : null; // import { pagar as cobrar }: es otra
          if (varias && de) return de === def.f ? true : null; // hay otra con ese nombre: manda de dónde se importa
          sinSaber = varias && !rec && f !== def.f; // se importa, pero no se ve de cuál de las que se llaman así
        }
        const ruta = encadenado && /::\s*$/.test(antes) ? ((antes + delante).match(CALIFICA) || [''])[0] : delante; // crate::banco::libre(3)
        if (porRuta && (!encadenado || ruta !== delante) && (rec || (!propia && f !== def.f))) {
          const clave = `>${ruta}`;
          if (!vienen.has(clave)) vienen.set(clave, origenPorRuta(f, ruta, def.n, sueltas, mapa, leer, tipos.paqueteDe));
          const xs = vienen.get(clave);
          if (xs === null) return null;
          if (xs && sueltas.length > 1) return !xs.some((d) => d.f === def.f && d.l === def.l) ? null : xs.length === 1;
        }
        if (def.esClase) {
          const c = tipos.claseEn(f, `${((antes + delante).match(CALIFICA) || [''])[0].replace(/\s+/g, '').replace(/::|\\/g, '.')}${def.n}`, i + 1);
          if (mia) return c ? (tipos.misma(c, mia) ? true : null) : c === undefined ? null : false;
          return !rec ? (mismoPaquete || importa || /\bnew\s+$/.test(antes) || (unica && !EXT_GENERAL.test(f)) ? !propia || null : false) : paquetes.has(rec) || importa ? true : false;
        }
        const aquiEn = tipos.clasesEn(f, i + 1); // de dentro afuera
        if (!rec && !encadenado) {
          if (enCasa) return true;
          if (SACA_METODO.test(f) && (def.clase || deLua)) { // const { cobrar } = api
            let de = tipos.sueltaDe(def.n, f, i);
            if (!de && deJs && importa && f !== def.f) { // import { sumar } from './carro', que la sacó de un objeto: export const { sumar } = carro.actions
              if (!vienen.has('=')) vienen.set('=', vieneDe(f, def.n, def.n, mapa, leer, aqui, 0, (x, y) => mapa[x][1].some((s) => s[0] === y) || Boolean(tipos.sueltaDe(y, x, 1e6))));
              const g = vienen.get('=');
              de = g && !g.includes('|') ? tipos.sueltaDe(def.n, g, 1e6) : null;
            }
            if (de) return de.n === def.n ? llega(de.c) : null;
          }
          if (def.clase) {
            // Sin objeto delante solo es un método donde el lenguaje lo permite
            if (/\.(?:kts?|groovy|gradle)$/.test(f) && (!/[\p{L}\p{N}_)\]}"'`]\s*$/u.test(antes) || /\b(?:return|else|in|is|do)\s*$/.test(antes))) {
              const c = tipos.claseDelTipo(tipos.implicito(antes, f, i)); // caja.apply { cobrar(3) }
              if (c && tipos.metodoDe(c, def.n)) return llega(c);
            }
            if (SIN_OBJETO.test(f)) for (const c of aquiEn) if (tipos.metodoDe(c, def.n)) return llega(c);
            if (def.agrega && ext !== 'cs') return unica;
            if (importa && dePerl) { // use Caja qw(cobrar)
              const de = traePorRuta(f, mapa, leer).filter((x) => x.dice.has(def.n) && !x.todo).map((x) => x.ruta.join('.'));
              return !de.length || de.includes(def.completo.split('.').slice(0, -1).join('.')) ? true : unica ? false : null;
            }
            const estatico = SIN_OBJETO.test(f) && txt.match(new RegExp(`\\b(?:import|using)\\b[^;\\n]*?([\\w$]+)\\.(?:${n}\\b|\\{[^}\\n]*\\b${n}\\b)`)); // import static app.Caja.cobrar
            if (estatico) return estatico[1] === def.clase ? true : /^\p{Lu}/u.test(estatico[1]) ? null : unica;
            return unica && (/\.(?:kts?|groovy|gradle)$/.test(f) || (SIN_OBJETO.test(f) && aquiEn.length > 0)) ? false : null; // en Kotlin, una lambda puede traer su objeto: caja.apply { cobrar(3) }
          }
          if (f === def.f || importa || (/\.go$/.test(f) && mismoPaquete)) return propia && f !== def.f ? null : !sinSaber;
          if (!propia && (!EXT_GENERAL.test(f) || /\.gd$/.test(f))) return todas.length === 1; // estos ven las funciones de otros archivos sin importarlas por su nombre
          return !propia && new RegExp(`from\\s+\\S*${paquete}\\s+import\\s+\\*`).test(txt) ? true : null;
        }
        const propio = !encadenado && /^(self|this|cls|Self|static|shift|class|__MODULE__)$/.test(rec);
        if (!def.clase && propio) return SUELTA_CON_OBJETO.test(ext) ? (f === def.f ? true : unica) : def.modulo && f === def.f ? true : null;
        const r = rec.replace(/\(.*$/, '').replace(/[^\p{L}\p{N}_$]/gu, '');
        if (!def.clase) {
          const m = deLua && tipos.claseDelTipo(tipos.objetoEn(antes + delante, f, en)); // la tabla que devuelve el archivo que se cargó
          if (m) return llega(m);
          if (SUELTA_CON_OBJETO.test(ext)) return unica;
          if (!r || (/\)\s*$/.test(rec) && !/^(?:require|import|import_module)\b/.test(rec))) return null; // Caja().cobrar(1) no es la función suelta
          const carpeta = /\.go$/.test(f) ? tipos.carpetaGo(`${f}|${r}`) : null; // en Go, el paquete que se importó con ese nombre
          if (carpeta !== null) return carpeta === path.posix.dirname(def.f) ? true : null;
          // modulo.funcion(…), o el alias con que se importó
          if (/\.\s*$/.test(antes) && !antes.trim().split(/[^\w.$]/).pop().split('.').filter(Boolean).every((x) => def.f.includes(x) || def.completo.includes(x))) return null;
          const alias = paquetes.has(r) || [...paquetes].some((p) => new RegExp(`\\b${p}\\s+as\\s+${literal(r)}\\b`).test(txt)) || new RegExp(`\\b${paquete}["']?\\)?\\s*(?:as|;|$)[^\\n]*\\b${literal(r)}\\b|\\b(?:${/^(?:pyx?|ipynb)$/.test(ext) ? '' : 'import|'}const|let|var)\\s+(?:\\* as )?${literal(r)}\\b[^\\n]*\\b${paquete}\\b|\\b${paquete}\\s+as\\s+${literal(r)}\\b`, 'mu').test(txt);
          if (alias || (/\.go$/.test(f) && r === path.posix.basename(path.posix.dirname(def.f)))) return !pasado;
          if (/exports$/.test(r) && f === def.f) return true;
          if (/::\s*$/.test(delante) && (deC || ext === 'rs') && !tipos.clases.has(r)) return unica; // el nombre de un namespace o de un módulo
          return /^luau?$/.test(ext) && unica ? new RegExp(`\\b${literal(r)}\\b\\s*=\\s*require\\b`).test(txt) : null;
        }
        if (!encadenado && (ext === 'php' ? /^parent$/ : ext === 'cs' ? /^base$/ : /^super(\(.*\))?$/).test(rec)) {
          const madres = aquiEn.length ? tipos.padres(aquiEn[0]).filter((p) => !p.fuera) : [];
          return madres.some((p) => llega(p) === true) ? true : unica && !aquiEn.length ? false : null;
        }
        const T = tipos.objetoEn(antes + delante, f, en);
        const suya = T && T.escrito && tipos.escrita(T.escrito, def.n); // const api = { cobrar() { … } }; api.cobrar()
        if (suya) return suya === `${def.f}:${def.l}` ? true : null;
        const c = tipos.claseDelTipo(T);
        if (c && !(def.agrega && ext === 'cs')) return llega(c, T.estatica); // Base::cobrar(1) no llega a la de una hija
        if (def.agrega) { // static total(this Caja c)
          if (c && tipos.metodoDe(c, def.n) && !tipos.misma(c, mia)) return null; // el de la propia clase gana
          const t = agregado && T && T.t && leerTipo(T.t);
          return unica || Boolean(t && t.n.toLowerCase() === agregado) || Boolean(agregado && c && tipos.linaje(c).some((x) => (x.n || x.fuera).toLowerCase() === agregado));
        }
        const modulo = T && T.mod && siguen && !encadenado && vienen.get(`${rec}:${aqui ? aqui[1] : 0}`);
        if (modulo && !modulo.includes('|') && mapa[modulo][1].some((s) => s[0] === def.n)) return null; // cobros.cobrar(1): la función suelta de ese módulo
        if (T && T.mod && /\.go$/.test(f) && tipos.carpetaGo(`${f}|${T.mod}`) !== null) return null; // la función de un paquete
        if (c === undefined) return unica || quizas(T) ? false : null; // de fuera del repo: quizás hereda de una de aquí
        if (propio) return unica ? false : null;
        // No se sabe qué es: que se llame como la clase, o que no haya otra con ese nombre
        const suena = r.replace(/_/g, '').toLowerCase();
        const comun = COMUNES.has(def.n.toLowerCase()) && !(DE_ACCION.has(def.n.toLowerCase()) && suena === def.clase.toLowerCase()); // reply.send(…) es de Reply; cache.get(…) puede ser de cualquier diccionario
        const parecidas = r.length > 2 && !encadenado && !comun ? todas.filter((d) => d.clase.toLowerCase().includes(suena)) : [];
        return (parecidas.length === 1 && parecidas[0].f === def.f && parecidas[0].l === def.l && def.clase.toLowerCase().endsWith(suena)) || unica || esRaiz();
      };
      /** servidor.Inicio, sin llamarlo: solo si se sabe de qué clase es ese objeto; si no, puede ser un dato que se llama igual. */
      const deSuTipo = (antes, delante) => {
        const T = tipos.objetoEn(antes + delante, f, i);
        const c = tipos.claseDelTipo(T);
        return Boolean(c) && llega(c, T.estatica) === true;
      };
      /** Lo que ese nombre es aquí si algo lo tapa: null, otra cosa. undefined: nada lo tapa. */
      const queEs = (antes) => {
        const v = tapada(abiertoF, f, i, def.n, antes, envuelven, tipos, visible);
        const x = v && quien('', v.de); // const cobrar = caja.cobrar
        return x && v.envuelta ? false : v && x;
      };
      if (def.esClase && new RegExp(`(?<![${letra}])${n}(?![${letra}])`, 'u').test(codigo) && (new RegExp(`(?<!\\.)\\b(class|extends|implements|struct)\\b.*\\b${n}\\b`, 'u').test(codigo) || enCabecera(lineas, aqui, i, ext)) && !(f === def.f && i + 1 === def.l)) anotar(true);
      let define = definida.has(i + 1);
      const enDefinicion = define;
      const primera = define ? codigo.search(new RegExp(`(?<![${letra}])${n}(?![${letra}])`, 'u')) : -1;
      for (const m of codigo.matchAll(re)) {
        const suelta = m[3] === undefined; // <Caja /> o @caja
        const antes = suelta ? '' : codigo.slice(0, m.index + m[1].length);
        const donde = suelta ? 0 : antes.length + m[2].length;
        if (define) {
          define = false; // la definición misma; si vuelve a salir en la línea, es una llamada: const total = (x) => caja.total(x)
          if (donde <= primera || suelta) continue;
        }
        if (suelta) {
          anotar(quien('', m[4] || ''));
          continue;
        }
        if (!propiedad && codigo[donde + def.n.length] === ')' && !/(?:^|[^\w$)\]\s])\s*\((?:\s*0\s*,)?\s*\*?\s*$|\b(?:return|await|yield)\s*\(\s*$/.test(antes)) continue; // aplicar(x)(cobrar)(y) no la llama
        if (/\b(?!defer\b)(def[a-z]*|function\*?|fn|func|fun|class|interface|struct|sub|impl|trait|enum|union)\s*$/.test(antes)) continue;
        if (!m[2] && /\.go$/.test(f) && enInterfaz(lineas, i, antes)) continue; // type Avisa interface { cobrar(x int) }
        if (!m[2] && /^\s*(?:(?:public|private|protected|static|final|abstract|async|override|synchronized|default)\s+)+(?!.*\b(?:for|in|await|return|new|with)\b)[\w<>[\], ?]*\s*$/.test(antes)) continue;
        if (!m[2] && !def.local && !acceso.test(antes) && (!def.clase || SIN_OBJETO.test(f) || enCasa)) {
          const es = queEs(antes);
          if (es !== undefined) {
            anotar(es);
            continue;
          }
        }
        if (deJs && !m[2] && (DE_FIRMA.test(antes) || /[{;,]\s*$/.test(antes)) && /^(?:\s*\{|\??:)/.test(trasParentesis([codigo, ...lineas.slice(i + 1, i + 40)], 0, codigo.indexOf('(', donde)))) continue; // cobrar(x: Caja): void; en una interfaz
        if (deC && !/(?:\.|->)\s*$/.test(m[2]) && DECLARA.test(antes) && !ANTES_DE_LLAMAR.test(antes)) continue; // la declara, no la llama
        if (L.junta && !enTexto && !m[2] && /^(?:-\w+\s+)?$/.test(antes)) continue; // otra cláusula, o su -spec
        if (conLlaves && /\{\s*$/.test(codigo) && !codigo.slice(m.index + m[0].length).trim() && m[0].endsWith('{') && /\b(?:func|fn|impl|for|if|switch|match|while|class|struct|enum|union|namespace)\b|->\s*(?:&(?:'\w+\s+)?|\*|mut\s+|dyn\s+|const\s+)*$|^\s*\)[^;={}]*$/.test(antes)) continue; // func f() Caja { · ) -> &Caja {
        if (propiedad && !m[2] && !acceso.test(antes)) continue;
        if (dePerl && !/\($/.test(m[0]) && !m[2] && !(importa || f === def.f)) continue;
        anotar(quien(antes, m[2]));
      }
      // En la plantilla de Vue o Svelte: @click="cobrar"
      let nombrada = Boolean(enTexto && plantillas && (!def.clase || enCasa) && new RegExp(`=(?:"\\s*${n}\\s*"|\\{\\s*${n}\\s*\\})`).test(l) && quien('', '') === true);
      if (mejor !== true && !enDefinicion && !propiedad && !enTexto && !(tipo[i] & (COMENTA | DIRECTIVA) && !(tipo[i] & ANOTA)) && def.n.length > 2) { // @opcion(clase=Caja) también la nombra
        for (const m of codigo.matchAll(valor)) {
          const dosPuntos = !m[1] && /^kts?$/.test(ext) && /(?:^|[^\w)\]}>?])::\s*$/.test(codigo.slice(0, m.index)); // Kotlin: ::cobrar
          const antes = dosPuntos ? codigo.slice(0, m.index).replace(/::\s*$/, '') : codigo.slice(0, m.index);
          const rec = m[1].replace(/\s*(?:\.|::|->)\s*$/, '');
          if (acceso.test(antes) || enImport(lineas, i)) break;
          if (def.clase && !def.esClase && rec && !/::\s*$/.test(m[1]) && !CAMPO_ES_METODO.test(ext)) continue; // en Java, this.monto es el campo, aunque haya un monto()
          if (deJs && !antes.trim() && (EN_PROTOTIPO.test(codigo) || PROTOTIPO.test(codigo) || EN_OBJETO.test(codigo))) break; // Caja.prototype.cobrar = function: define un método suyo
          if (deJs && !m[1] && /^\?\s*[(:]/.test(codigo.slice(m.index + m[0].length)) && (DE_FIRMA.test(antes) || /[{;,]\s*$/.test(antes))) continue; // cobrar?(x: Caja): void;
          const sacada = def.clase && !enCasa && SACA_METODO.test(f); // const { cobrar } = caja; boton.onclick = cobrar
          const enSuya = !rec && def.clase && !def.esClase && (dosPuntos || BASTA_EL_NOMBRE.test(ext)) && tipos.clasesEn(f, i + 1).some((c) => llega(c) === true); // boton.Click += Avisar
          const sola = !rec && !def.esClase && (!def.clase || enCasa || sacada || enSuya);
          const declara = sola && (LIGA.test(antes) || /^\s*(?:[\w$]+\s*:\s*)?$/.test(antes)); // const { cobrar } = …
          if (sola && (enCasa ? i + 1 === salida : declara && sacada)) continue;
          const es = !sola || sacada ? undefined : esParametro(codigo, m.index) || (declara && TRAE_MODULO.test(codigo)) ? null : queEs(declara ? codigo : antes);
          if (es === null) continue;
          if (def.esClase) {
            if (/\b(?:class|interface|struct|enum|trait|impl|type|record|object|namespace|module)\s+$|^func\s*\(\s*\w*\s*\*?$/.test(antes)) continue;
            if (quien(antes, m[1]) === true) nombrada = true;
          } else if (PIDE_VALOR.test(antes) && (!def.clase || sola || /^(?:[Ss]elf|this|cls|static)$/.test(rec) || rec.split(/\.|::/).pop() === def.clase ? (es === undefined ? quien(antes, m[1]) : es) === true : deSuTipo(antes, m[1]))) nombrada = true;
          if (nombrada) break;
        }
      }
      if (mejor !== null || nombrada) usos.push({ archivo: f, linea: i + 1, en: aqui ? aqui[0] : '', texto: muestra(f, i, abiertoF), seguro: mejor === true, ...(nombrada ? { valor: true } : {}) });
    }
  }
  // Con el nombre que le pusieron al sacarla de su objeto: const { cobrar: pagar } = useCaja() · const [total, pagar] = useCaja()
  const orden = casa ? devueltas(suyo.lineas, suyo.tipo, { l: casa[1], sang: sangriaDe(suyo.lineas[casa[1] - 1]) }).get('[]') : null;
  const madre = def.clase && literal(def.clase);
  if (def.clase && deJs) for (const f of Object.keys(mapa)) {
    const a = parientes.has(extDe(f)) && abierto(f, orden ? def.clase : def.n);
    if (!a) continue;
    const sacan = orden ? [...leer(f).matchAll(new RegExp(`\\[([^[\\]=]{0,300})\\]\\s*=\\s*${madre}\\s*(?:<[^()]*>)?\\(`, 'g'))].map((m) => (m[1].split(',')[orden.indexOf(def.n)] || '').trim()) : [...leer(f).matchAll(new RegExp(`[{,]\\s*${n}\\s*:\\s*([\\w$]+)\\s*(?:=[^,{}]*)?(?=[,}])`, 'g'))].map((m) => m[1]);
    const suyos = new Set(sacan.filter((x) => x && x !== def.n));
    for (const x of suyos) a.lineas.forEach((l, i) => {
      if (!l.includes(x) || l.length > 2000 || a.tipo[i] & (COMENTA | TEXTO) || !new RegExp(`(?<![\\w$.])${literal(x)}\\s*(?:<[^<>()]*>)?\\(`).test(codigoDe(a, i))) return;
      const de = tipos.sueltaDe(x, f, i);
      if (!de || de.n !== def.n || llega(de.c) !== true || usos.some((u) => u.archivo === f && u.linea === i + 1)) return;
      const s = mapa[f][1].filter((y) => y[0] && y[1] <= i + 1 && y[7] >= i + 1).pop();
      usos.push({ archivo: f, linea: i + 1, en: s ? s[0] : '', texto: a.originales[i].trim().slice(0, 90), seguro: true });
    });
  }
  // Con el nombre que le pusieron al importarla o al exportarla
  const otros = new Set([...apodos].map((k) => k.split('|')[1]).filter((x) => x !== def.n && x !== 'default'));
  const esElla = (f, x) => apodos.has(`${f}|${x}`);
  for (const x of otros) {
    const e = literal(x);
    const llama = new RegExp(`(?<![\\w$.])((?:[\\w$]+\\s*\\.\\s*)?)${e}\\s*(?:<[^<>()]*>)?\\(${/^\p{Lu}/u.test(x) ? `|<()${e}(?=[\\s/>]|$)|\\b(?:new|extends|implements)\\s+()${e}(?![\\w$])` : ''}`, 'g');
    for (const [f, [, sims]] of Object.entries(mapa)) {
      const a = parientes.has(extDe(f)) && abierto(f, x);
      if (!a) continue;
      a.lineas.forEach((l, i) => {
        if (!l.includes(x) || l.length > 2000 || (a.tipo[i] & COMENTA && !(a.tipo[i] & ANOTA)) || (a.tipo[i] & TEXTO && !deJs)) return;
        const codigo = a.tipo[i] & TEXTO ? l : codigoDe(a, i);
        const envuelven = sims.filter((s) => s[0] && s[1] <= i + 1 && s[7] >= i + 1);
        const aqui = envuelven[envuelven.length - 1];
        for (const m of codigo.matchAll(llama)) {
          const rec = (m[1] || '').replace(/\s*\.\s*$/, '');
          if (/\b(?:def|function\*?|fn|func|fun|class)\s+$/.test(codigo.slice(0, m.index)) || (!rec && tapada(a, f, i, x, codigo.slice(0, m.index), envuelven, tipos) !== undefined)) continue;
          if (rec || !esElla(f, x) ? !vieneDe(f, rec || x, x, mapa, leer, aqui, 0, esElla) : false) continue;
          if (!usos.some((u) => u.archivo === f && u.linea === i + 1)) usos.push({ archivo: f, linea: i + 1, en: aqui ? aqui[0] : '', texto: a.originales[i].trim().slice(0, 90), seguro: true });
          break;
        }
      });
    }
  }
  return conLoDemas(usos);
}
/** ¿Sigue ahí la cabecera de una clase, que se parte en varias líneas? class Caja(⏎ Base,⏎ ): · class Caja⏎ : public Base⏎ { */
const enCabecera = (lineas, s, i, ext) => Boolean(s && s[6]) && i >= s[1] && i < s[1] + 15 && !lineas.slice(s[1] - 1, i).some((x) => (/^(?:pyx?|ipynb|gd|nim)$/.test(ext) ? /:\s*$/ : /[{;]/).test(x));
// Lo que puede ir antes del nombre de un método en la clase o la interfaz que lo declara
const DE_FIRMA = /^\s*(?:(?:readonly|abstract|public|private|protected|static|declare|override|async|get|set|\*)\s+)*\*?$/;
// En estos cada archivo es una clase, o las funciones se cuelgan de un objeto o un módulo sin decirlo en su definición
// Dónde caja.cobrar, sin paréntesis, es el método y no un campo con ese nombre, y dónde basta el nombre dentro de la clase: onPressed: guardar
const CAMPO_ES_METODO = /^(?:go|cs|dart|swift|pyx?|ipynb|gd|[cm]?[jt]sx?|vue|svelte|astro|luau?|scala|sc)$/;
const BASTA_EL_NOMBRE = /^(?:cs|dart|swift|scala|sc)$/;
const SUELTA_CON_OBJETO = /^(gd|zig|jl|f90|f95|f03|f08|f|for|f77)$/;
// En estos una variable no tapa a la función que se llama igual: viven aparte
const APARTE = /^(?:java|php|phtml|rb|rake|cr|gemspec|pl|pm|t|exs?|erl|hrl|sh|bash|zsh|ksh|bats|ps1|psm1|sql)$/;
const TIPO_DELANTE = /^(?:c|h|cc|cpp|cxx|hh|hpp|hxx|ino|cu|cuh|metal|m|mm|cs|dart|d|groovy|gradle|sol)$/;
const PARENTESIS = '(?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*';
const LAMBDAS = new RegExp(`(?:\\((${PARENTESIS})\\)\\s*(?::\\s*[\\w$.<>[\\]| ]{1,80})?|(?<![\\w$.\\])])([\\w$]+)\\s*)(?:=>|->)|\\b(?:function|func|fn|fun|def)\\b\\s*\\*?\\s*[\\w$]*\\s*\\((${PARENTESIS})\\)|\\blambda\\s+([^:]*):|\\|([^|]*)\\||\\{\\s*\\(?([\\w$,: ]+?)\\)?\\s*(?:->|\\bin\\b)`, 'g');
/** ¿Lo que hay en esa posición es un parámetro que se está declarando? fs.map((cobrar) => …) */
const esParametro = (codigo, pos) => [...codigo.matchAll(LAMBDAS)].some((m) => m.index <= pos && m.index + m[0].length > pos);
// Lo que sigue se está declarando: const { a, …
const LIGA = /\b(?:const|let|var|val|local|my|auto|for|foreach|catch)\b(?![^{]*:)(?!.*(?:=|\b(?:of|in)\b))/;
/** ¿Lo recibe la función o la lambda que envuelve esta línea? def otra(cobrar): cobrar(3) · cajas.map((cobrar) => cobrar(3)). `envuelven`: los símbolos que la contienen. */
function recibida(x, envuelven, i, nombre, antes) {
  if (APARTE.test(x.ext)) return false;
  const n = literal(nombre);
  const liga = (texto) => {
    if (!texto || !texto.includes(nombre)) return false;
    let p = texto.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
    for (let k = 0; k < 3; k++) p = p.replace(/([:=]\s*)(?:\{[^{}]*\}|\([^()]*\)|\[[^[\]]*\])/g, '$1_'); // los tipos y los valores
    p = p.replace(/\{[^{}]*\}/g, (y) => y.replace(/[\w$]+\s*:\s*/g, '')); // { cobrar: c } le da otro nombre
    const sigue = x.ext === 'go' ? '$|[,)]|\\s+[\\w*[(]' : x.ext === 'swift' ? '$|[,):]' : '$|[,=)}\\]?|:]';
    return new RegExp(`(?:^|[,{([|&*]|\\.\\.\\.|\\b(?:mut|val|var|let|inout|out|ref|in|final|const|required|covariant|vararg|noinline|crossinline|implicit|using|_)\\s${x.ext === 'swift' ? '|[(,]\\s*\\w+\\s' : ''})\\s*${n}\\s*(?=${sigue})`).test(p)
      || (TIPO_DELANTE.test(x.ext) && new RegExp(`[\\w>\\])*&?]\\s+[*&]*${n}\\s*(?=$|[,=)[(])|\\(\\s*\\*\\s*${n}\\s*\\)`).test(p));
  };
  for (const s of envuelven) {
    if (/^\s*(?:export\s+|public\s+|abstract\s+)*(?:class|interface|struct|trait|impl|object)\b/.test(s[2]) && !/^(?:kts?|scala|sc)$/.test(x.ext)) continue;
    const texto = x.lineas.slice(s[1] - 1, s[1] + 19).join('\n').slice(0, 3000);
    const corto = s[0].split('.').pop();
    const a = texto.indexOf(corto) + corto.length;
    const b = texto.indexOf('(', a);
    if (b < 0) continue;
    const entre = texto.slice(a, b);
    let [k, hondo] = [b, 0];
    for (; k < texto.length; k++) if (texto[k] === '(') hondo++; else if (texto[k] === ')' && !--hondo) break;
    const esConst = /=/.test(entre.replace(/=>/g, ''));
    if (!(esConst ? /^\s*(?::[^=]*)?=\s*(?:async\s*)?(?:function\s*\*?\s*[\w$]*\s*)?(?:<[^>]*>)?\s*$/.test(entre) && /^\s*(?::[^;]*?)?(?:=>|\{)/.test(texto.slice(k + 1)) : /^\s*(?:<[^()]*>|\[[^()]*\])?\s*$/.test(entre))) continue;
    if (liga(texto.slice(b + 1, k))) return true;
  }
  // La lambda sigue abierta donde se usa
  const cuenta = (t, hondo) => {
    for (const c of t) {
      if ('([{'.includes(c)) hondo++;
      else if (')]}'.includes(c) && --hondo < 0) return -1;
    }
    return hondo;
  };
  const py = /^(?:pyx?|ipynb|gd)$/.test(x.ext);
  const desde = Math.max(0, i - 300, envuelven.length ? envuelven[0][1] - 1 : 0);
  for (let j = i; j >= desde; j--) {
    if (!x.lineas[j].includes(nombre) || x.lineas[j].length > 1000) continue;
    const l = j === i ? antes : codigoDe(x, j);
    for (const m of l.matchAll(LAMBDAS)) {
      if ((m[2] && m[0].endsWith('->') && CON_FLECHA.test(x.ext)) || !liga(m.slice(1).find((y) => y !== undefined))) continue;
      if (py && j < i) {
        const s = sangriaDe(x.lineas[j]);
        if (/^\s*(?:async\s+)?(?:def|func)\b/.test(l) && x.lineas.slice(j + 1, i + 1).every((y) => !y.trim() || sangriaDe(y) > s)) return true;
        continue;
      }
      let hondo = cuenta(l.slice(m.index + m[0].length), m[0][0] === '{' ? 1 : 0);
      if (j < i && hondo < 1) continue;
      for (let k = j + 1; k <= i && hondo > 0; k++) hondo = cuenta(k === i ? antes : codigoDe(x, k), hondo);
      if (j === i ? hondo >= 0 : hondo > 0) return true;
    }
  }
  return false;
}
// const { cobrar } = require('./caja') · await import('./caja') · jest.requireActual('./caja') · proxyquire('../caja', {…})
const TRAE_MODULO = /\b\w*(?:quire|import)\w*\s*\(|\(\s*["'`]\.{1,2}\//i;
/**
 * ¿Ese nombre es aquí otra cosa? null: sí, otra función de dentro, un parámetro o una variable. undefined: no.
 * { de: 'caja.' }: una variable que salió de ahí, como en const cobrar = caja.cobrar; `envuelta`, si pasó por otra función: debounce(caja.cobrar).
 */
function tapada(x, f, i, nombre, antes, envuelven, tipos, definida) {
  const n = literal(nombre);
  let aqui = envuelven[envuelven.length - 1];
  for (let k = envuelven.length - 2; k >= 0 && DE_DENTRO.test(aqui[2]) && aqui[0].startsWith(`${envuelven[k][0]}.`); k--) aqui = envuelven[k];
  const otra = new RegExp(`^\\s*(?:async\\s+)?(?:function\\s*\\*?|def|fn|fun|func|local\\s+function)\\s*(?<![\\w$])${n}\\s*[<(]`, 'u');
  if (aqui) for (let j = aqui[1]; j <= i; j++) if (x.lineas[j].includes(nombre) && otra.test(x.lineas[j]) && !(definida && definida.has(j + 1))) return null;
  if (recibida(x, envuelven, i, nombre, antes)) return null;
  const e = APARTE.test(x.ext) ? null : tipos.loPuesto(nombre, f, i, antes, definida);
  if (e === null || TRAE_MODULO.test(e)) return undefined;
  const m = e.match(new RegExp(`(?<![\\w$.)\\]])((?:[\\w$]+(?:\\?\\.|\\.|::))*[\\w$]+)\\s*(?:\\?\\.|\\.|::)\\s*${n}(?![\\w$])(?!\\s*\\()`, 'u'));
  return m ? { de: `${m[1]}.`, envuelta: m.index > 0 } : null;
}
/** Las llamadas que llevan de una función a otra. Parte del final: quien usa a quien usa… hasta llegar al inicio. */
function caminoCodigo({ desde, hasta, repo, proyecto } = {}) {
  const r = repoActual({ repo, proyecto: proyecto || proyectoConectado(repo ? path.resolve(repo) : undefined) });
  if (!r) return null;
  const mapa = mapaCodigo(r.raiz);
  const ini = definiciones(mapa, desde || '');
  const fin = definiciones(mapa, hasta || '');
  if (!ini.length || !fin.length) return null;
  const muchas = [[desde, ini], [hasta, fin]].find(([, x]) => x.length > 1);
  if (muchas) return `Hay ${muchas[1].length} con el nombre "${muchas[0]}". Repite con una de estas:\n${muchas[1].slice(0, 12).map((d) => `- ${d.f}#${nombreDe(d)}`).join('\n')}`;
  const [A, B] = [ini[0], fin[0]];
  const ctx = {};
  const paso = cadenaDeLlamadas(r.raiz, mapa, [A], B, { ctx }) || cadenaDeLlamadas(r.raiz, mapa, [A], B, { ctx, dudosos: true });
  return paso ? escribirCadena(paso) : `No encuentro llamadas que lleven de ${lugarDe(A)} a ${lugarDe(B)}. Puede haber otra relación que las llamadas no muestran. ${ojoMapa(r.raiz)}`.trim();
}
/** La cadena más corta de llamadas desde alguna de `inicios` hasta B, subiendo por quien usa a quien. Con `dudosos`, también por las llamadas sin confirmar. */
function cadenaDeLlamadas(raiz, mapa, inicios, B, { ctx = {}, dudosos = false, limite = Infinity } = {}) {
  const id = (f, l) => `${f}:${l}`;
  const visto = new Set([id(B.f, B.l)]);
  let cola = [{ d: B, sig: null }];
  for (let salto = 0; salto < 12 && cola.length && visto.size < 1500; salto++) {
    const otra = [];
    for (const nodo of cola) {
      if (Date.now() > limite) return null;
      // A un constructor se le llama con el nombre de su clase
      const ctor = /^(__init__|__new__|constructor)$/.test(nodo.d.n) && definiciones(mapa, `${nodo.d.f}#${nodo.d.clase}`).find((d) => d.esClase);
      for (const u of usosDe(raiz, ctor || nodo.d, mapa, ctx)) {
        if (!u.seguro && !dudosos) continue;
        if (!u.en) continue;
        const s = mapa[u.archivo][1].filter((x) => x[0] === u.en && x[1] <= u.linea).pop();
        if (!s || visto.has(id(u.archivo, s[1]))) continue;
        if (s[1] === u.linea && s[6]) continue; // heredar no es llamar
        visto.add(id(u.archivo, s[1]));
        const d = definiciones(mapa, `${u.archivo}#${u.en}`).find((x) => x.l === s[1] || x.tambien.includes(s[1]));
        if (!d) continue;
        const paso = { d, sig: nodo, u };
        if (inicios.some((A) => d.f === A.f && (d.l === A.l || (A.esClase && d.completo.startsWith(`${A.completo}.`))))) return paso;
        otra.push(paso);
      }
    }
    cola = otra;
  }
  return null;
}
const lugarDe = (d) => `${d.f}:${d.l} ${nombreDe(d)}`;
function escribirCadena(paso) {
  const L = [];
  let dudas = 0;
  for (let x = paso; x; x = x.sig) {
    L.push(`${L.length ? '→ ' : ''}${lugarDe(x.d)}${x.u ? ` (llama en la línea ${x.u.linea}${x.u.seguro ? '' : x.u.valor ? ', la pasa sin llamarla' : ', posible'})` : ''}`);
    if (x.u && !x.u.seguro && !x.u.valor) dudas++;
  }
  return `${L.length - 1} llamada(s)${dudas ? `, ${dudas} sin confirmar` : ''}:\n${L.join('\n')}`;
}
const COMPROBADO = '(comprobado';
const MENOS = ', menos lo posible';
/** Para el aviso de un mensaje que nombra dos funciones: cómo se llega de una a otra, en el sentido que sea; null si no alcanzó el tiempo. A lo más con una llamada "posible": con dos ya no se sabe. */
function cadenaPedida(raiz, [as, bs]) {
  if (!bs) return '';
  const mapa = mapaCodigo(raiz);
  const ctx = {};
  const limite = Date.now() + PLAZO_AVISO / 2;
  for (const dudosos of [false, true]) for (const [inicios, finales] of [[as, bs], [bs, as]]) for (const B of finales) {
    const paso = cadenaDeLlamadas(raiz, mapa, inicios, B, { ctx, dudosos, limite });
    const t = paso ? escribirCadena(paso) : '';
    const dudas = (t.match(/, (?:posible|la pasa sin llamarla)\)$/gm) || []).length;
    if (t && dudas < 2) return `De ${nombreDe(paso.d)} a ${nombreDe(B)} se llega por ${t}\n${COMPROBADO}, llamada por llamada${dudas ? MENOS : ''})`;
  }
  return Date.now() > limite ? null : '';
}
const nombreDe = (d) => (d.clase && /\.go$/.test(d.f) ? `${d.clase}.${d.n}` : d.completo);
/** Las líneas de otros archivos que importan este, por ruta relativa, por paquete o por alias. */
function quienImporta(raiz, f, mapa) {
  const sinExt = (x) => x.replace(/\.[^./]+$/, '');
  const [aqui, dir] = [sinExt(f), path.posix.dirname(f)];
  const base = path.posix.basename(aqui);
  // app/util/__init__.py y lib/util/index.js se importan con el nombre de su carpeta, y en Go y Java basta la del paquete
  const nombres = [aqui, ...(/^(index|__init__|mod|lib|main|init)$/.test(base) || /\.go$/.test(f) ? [dir] : [])].map((x) => x.toLowerCase());
  const parientes = new Set([...parientesDe(f), ...(DE_JS.ext.split(' ').includes(extDe(f)) ? DE_JS.ext.split(' ') : [])]);
  const clave = path.posix.basename(nombres[nombres.length - 1]);
  const repetido = Object.keys(mapa).filter((x) => !PAGINA.test(x) && path.posix.basename(sinExt(x)).toLowerCase() === base.toLowerCase()).length > 1;
  const out = [];
  const textos = new Map();
  const leer = (x) => {
    if (!textos.has(x)) {
      try {
        textos.set(x, fs.readFileSync(path.join(raiz, x), 'utf8'));
      } catch (e) {
        textos.set(x, '');
      }
    }
    return textos.get(x);
  };
  const deJs = EXT_JS.includes(extDe(f));
  if (deJs) for (const g of paginasDe(raiz, mapa)) { // <script src="js/caja.js">
    const txt = leer(g);
    if (txt.includes(path.posix.basename(f))) for (const m of txt.matchAll(CARGA)) if (guionDe(g, m[1], mapa) === f) out.push({ archivo: g, linea: txt.slice(0, m.index).split('\n').length, texto: m[0].trim().slice(0, 90) });
  }
  for (const g of (alcance.get(raiz) || {}).datos || []) { // "build": "node scripts/build.js" · uvicorn tienda.main:app · python -m tienda.cli
    const txt = leer(g);
    if (txt.length > 5e6 || !txt.includes(path.posix.basename(aqui))) continue;
    const suModulo = /\.pyx?$/.test(f) && aqui.replace(/^src\//, '').replace(/\/__(?:init|main)__$/, '').replace(/\//g, '.');
    txt.split(/\r?\n/).forEach((l, i) => {
      if (l.length > 2000 || /^\s*#/.test(l)) return;
      const rutas = (l.match(/[\w@.][\w@./-]*\.\w+/g) || []).map((x) => x.replace(/^(?:res:\/\/|\.?\/)+/, ''));
      const modulos = suModulo && l.includes(suModulo) ? [...l.matchAll(/(?<![\w./-])([\w.]+)(?=:[A-Za-z_])|-m\s+["']?,?\s*["']?([\w.]+)/g)].map((m) => m[1] || m[2]) : [];
      if (rutas.some((x) => x === f || path.posix.join(path.posix.dirname(g), x) === f) || modulos.includes(suModulo)) out.push({ archivo: g, linea: i + 1, texto: l.trim().slice(0, 90) });
    });
  }
  for (const g of Object.keys(mapa)) {
    if (g === f || PAGINA.test(g) || !parientes.has(extDe(g))) continue;
    const txt = leer(g);
    if (!txt.toLowerCase().includes(clave) && !(deJs && /^(?:index|main)$/.test(base))) continue;
    const de = path.posix.dirname(g);
    const calza = (x, relativa) => {
      const c = path.posix.normalize(relativa ? path.posix.join(de, x) : x).replace(/^\.\/|\/$/g, '').toLowerCase();
      return nombres.some((n) => c === n || sinExt(c) === n || (/\.go$/.test(g) && n !== '.' && c.endsWith(`/${n}`)) || (!relativa && (c.includes('/') || !repetido) && (n.endsWith(`/${c}`) || n.endsWith(`/${sinExt(c)}`))));
    };
    const lineas = txt.split(/\r?\n/);
    for (let i = 0; i < lineas.length; i++) {
      const l = lineas[i];
      if (l.length > 1000 || !(/\.go$/.test(g) && /^\s*(?:[\w.]+\s+)?"[^"\s]+"\s*$/.test(l)) && !/\b(?:import|from|require(?:_relative|_once)?|include(?:_once)?|use|using|mod|load|source|library|part|open|alias)\b|^\s*\.\s/.test(l) || /^\s*(?:\/\/|#(?!\s*(?:include|import))|\*|--)/.test(l)) continue;
      const py = l.match(/^\s*(?:from\s+(\.*)([\w.]*)\s+import\s+\(?(.*)|import\s+(.+))$/);
      let ok = false;
      if (py && /\.(pyx?|ipynb)$/.test(g)) {
        const lista = (py[3] !== undefined ? (py[3].trim() && !/\($/.test(py[3].trim()) ? py[3] : lineas.slice(i + 1, i + 40).join(' ').split(')')[0]) : py[4]).split(',').map((x) => x.replace(/#.*/, '').trim().split(/\s+/)[0]).filter(Boolean);
        const sube = (py[1] || '').length;
        const desde = [...Array(Math.max(0, sube - 1)).fill('..'), ...(py[2] || '').split('.').filter(Boolean)].join('/');
        ok = py[3] === undefined ? lista.some((x) => calza(x.replace(/\./g, '/'))) : calza(desde || '.', sube > 0) || lista.some((x) => calza(`${desde ? `${desde}/` : ''}${x}`, sube > 0));
      } else {
        let citas = [...l.matchAll(deJs ? /(?:\bfrom\s{0,20}|\bimport\s{0,20}(?:\(\s{0,20})?|\brequire(?:\.resolve)?\s{0,20}\(\s{0,20})["'`]([^"'`\s]+)["'`]/g : /["'<]([^"'<>\s]+)["'>]/g)].map((m) => m[1]);
        if (/\.luau?$/.test(g)) citas = citas.map((c) => c.replace(/\./g, '/'));
        else if (/\.(?:sh|bash|zsh|ksh|bats)$/.test(g)) citas = (l.replace(/\$(?:\{[^}]*\}|\([^()]*\)|\w+)/g, '').match(/[\w./-]+\.\w+/g) || []).map((c) => c.replace(/^\/+/, '')); // . "$DIR/red.sh"
        const sueltos = citas.length ? [] : (l.match(/[\w$]+(?:(?:::|\\|\.)[\w$]+)+|(?<=\b(?:mod|import|open|use|alias|source|library|require)\s+\(?)[\w./$]+/g) || []);
        const citada = (c) => (/^\.{1,2}(\/|$)/.test(c) ? !deJs && calza(c, true) : calza(c, true) || calza(c.replace(/^(?:[@~#$]\/|package:[^/]+\/)/, '')));
        ok = citas.some((c) => {
          const x = deJs && importado(g, c, mapa, leer); // en JavaScript, la ruta exacta
          return x === null || x ? x === f : citada(c);
        }) ||
          !deJs && sueltos.some((c) => {
            const p = c.replace(/^(?:crate|self|super)::/, '').split(/::|\\|\.(?!\/)/).filter(Boolean);
            // use crate::auth::login apunta a auth.rs; import app.Caja, a app/Caja.java
            return calza(p.join('/')) || (p.length > 1 && calza(p.slice(0, -1).join('/')) && !/\.(java|kts?|cs)$/.test(g)) || (/\bmod\s/.test(l) && calza(p.join('/'), true));
          });
      }
      if (ok) out.push({ archivo: g, linea: i + 1, texto: l.trim().slice(0, 90) });
    }
  }
  return out;
}
/** Un componente o una plantilla que se muestra, y no se importa. */
const SE_MUESTRA = (f) => ES_PLANTILLA.test(f) || /\.(?:vue|svelte|astro|razor|blade\.php)$/i.test(f);
/**
 * Quién usa un archivo que no se importa: una plantilla (render(request, "tienda/pedido.html"), {% include "fila.html" %}, view('tienda.pedido'), render "form"),
 * un componente (<CajaBoton>, <x-fila>) o cualquiera que se nombre por su ruta: open("datos/caja.json"), href="caja.css".
 */
function quienNombra(raiz, f, mapa) {
  const { lista = [], plantillas = [], datos = [] } = alcance.get(raiz) || {};
  const limpia = (x) => x.replace(/(\.[a-z\d]+)+$/i, '').replace(/(^|\/)_([^/]*)$/, '$1$2').toLowerCase(); // app/views/pedidos/_form.html.erb → app/views/pedidos/form
  const archivo = path.posix.basename(f);
  const [suya, nombre] = [limpia(f), limpia(archivo)];
  const muestra = SE_MUESTRA(f);
  const iguales = lista.filter((x) => path.posix.basename(x) === archivo);
  const vistas = muestra ? [...new Set([...plantillas, ...Object.keys(mapa).filter(SE_MUESTRA)])].filter((x) => limpia(path.posix.basename(x)) === nombre) : [];
  /** De varias, la que está más cerca de quien la nombra: tienda/views.py muestra tienda/templates/pedido.html. */
  const cercana = (xs, g) => {
    const de = new Set(g.toLowerCase().split(/[/._-]+/));
    const n = xs.map((x) => [x.toLowerCase().split(/[/._-]+/).filter((y) => de.has(y)).length, x]).sort((a, b) => b[0] - a[0]);
    return n.length && !(n[1] && n[1][0] === n[0][0]) ? n[0][1] : null;
  };
  const elige = (xs, g) => (xs.length > 1 ? cercana(xs, g) : xs[0]) === f;
  const MUESTRA = /\b(?:render|view|include|extends?|layout|partial|template|component|fragment|insert|replace)/i;
  const sinMarca = archivo.replace(/\.\w+$/, ''); // index.html.heex se pide como "index.html"
  const conDos = muestra && /\.\w+$/.test(sinMarca) && vistas.filter((x) => path.posix.basename(x).replace(/\.\w+$/, '') === sinMarca);
  const esElla = (dicho, g, l, motor) => {
    if (motor && motor !== '>') return dicho.toLowerCase() === nombre && f.endsWith(`.${motor}`) && elige(vistas.filter((x) => x.endsWith(`.${motor}`)), g); // erb :pedido, en Sinatra
    const s = dicho.trim().replace(/\\/g, '/').replace(/[?#](?!\{).*$/, '').replace(/^.*[}%]\/(?=[\w./-]+$)/, ''); // `${BASE}/caja.json?v=2`
    const n = s.replace(/^[~@]?\/+|^(?:\.\/)+/g, '');
    if (!n || /^\w+:|[^\w@~$./: -]/.test(s)) return false; // https://…
    const termina = (xs, y) => xs.filter((x) => x === y || x.endsWith(`/${y}`));
    const cola = n.replace(/^(?:\.\.\/)+/, '');
    if (path.posix.extname(n).length > 1 && path.posix.basename(n).toLowerCase() === archivo.toLowerCase()) {
      const junto = path.posix.normalize(path.posix.join(path.posix.dirname(g), s));
      return iguales.includes(junto) ? junto === f : elige(termina(iguales, cola), g);
    }
    if (!muestra) return false;
    if (conDos && path.posix.basename(n) === sinMarca) return (cola.includes('/') || MUESTRA.test(l)) && elige(conDos.filter((x) => `/${x.replace(/\.\w+$/, '')}`.endsWith(`/${cola}`)), g);
    if (!motor && !MUESTRA.test(l) && !(/\.(?:java|kts?|groovy|scala)$/.test(g) && /\breturn\b/.test(l))) return false; // return "tienda/pedido"; en Spring
    const p = limpia(n.replace(/\s*::.*$/, '').replace(/\.(?=\w)/g, '/'));
    if (limpia(path.posix.join(path.posix.dirname(g), p)) === suya) return true;
    return !/^\.\.?\//.test(s) && elige(vistas.filter((x) => `/${limpia(x)}`.endsWith(`/${p}`)), g);
  };
  // Lo que dice una línea: entre comillas · sin ellas, con su extensión: url(../fondo.png), {% include fila.html %} · {{> fila}} · include fila, en Pug · erb :pedido, render :new, render(conn, :index)
  const CITAS = [/"([^"\n]{1,200})"/g, /'([^'\n]{1,200})'/g, /`([^`\n]{1,200})`/g, /(?:[=(]|\b(?:include|extends|layout|render)\s)\s{0,4}([\w@~$./-]{1,200}\.\w{1,10})(?=[\s)>;%}]|$)/g];
  const VISTAS = [/\{\{#?(>)\s*([\w./-]+)/g, /^\s*(?:include|extends)\s+([\w./-]+)\s*$/g, /^layout:\s*["']?([\w-]+)["']?\s*$/g, /\b(?:(erb|haml|slim|liquid|markdown|builder)|render|layout|partial|template)\b:?\s{0,4}\(?\s{0,4}(?:\w+\s*,\s*)?:(\w+)/g];
  const dichos = (l) => [...CITAS, ...(muestra ? VISTAS : [])].flatMap((re) => [...l.matchAll(re)].map((m) => (m.length > 2 ? [m[2], m[1]] : [m[1]])));
  const comp = archivo.replace(/\..*$/, '');
  const deBlade = f.match(/(?:^|\/)views\/components\/(.+)\.blade\.php$/i);
  const etiqueta = /\.(?:vue|svelte|astro|razor)$/i.test(f) && /^\p{Lu}/u.test(comp) ? new RegExp(`<(?:${literal(comp)}|${literal(comp.replace(/([a-z\d])([A-Z])/g, '$1-$2').toLowerCase())})(?=[\\s/>]|$)`) : deBlade ? new RegExp(`<x-${literal(deBlade[1].replace(/\//g, '.'))}(?=[\\s/>]|$)`) : null;
  const clave = etiqueta ? new RegExp(`${literal(nombre)}|${literal(comp.replace(/([a-z\d])([A-Z])/g, '$1-$2'))}`, 'i') : new RegExp(literal(nombre), 'i');
  const out = [];
  for (const g of new Set([...Object.keys(mapa), ...plantillas, ...datos, ...lista.filter((x) => /\.(?:css|s[ac]ss|less|json|xml)$/i.test(x))])) {
    if (g === f) continue;
    let txt = '';
    try {
      if (fs.statSync(path.join(raiz, g)).size < 2e6) txt = fs.readFileSync(path.join(raiz, g), 'utf8');
    } catch (e) {
      continue;
    }
    if (!clave.test(txt)) continue;
    sinNotasDePlantilla(txt).split(/\r?\n/).forEach((l, i) => {
      if (l.length > 5000 || !clave.test(l) || /^\s*(?:\/\/|#(?!\s*(?:include|import)\b)|<!--)/.test(l)) return;
      if ((etiqueta && etiqueta.test(l)) || dichos(l).some(([x, motor]) => esElla(x, g, l, motor))) out.push({ archivo: g, linea: i + 1, texto: recorte(l, l.search(clave)) });
    });
  }
  // Rails y ASP.NET muestran la vista que se llama como la acción, sin nombrarla
  const accion = f.match(/(?:^|\/)app\/views\/(.+)\/([^/._]+)\.[^/]+$/) || f.match(/(?:^|\/)Views\/([^/]+)\/([^/.]+)\.(?:cs|vb)html$/);
  if (accion && !out.length) for (const [g, [, sims]] of Object.entries(mapa)) {
    if (!g.toLowerCase().endsWith(`/${accion[1].toLowerCase()}_controller.rb`) && !new RegExp(`(?:^|/)${literal(accion[1])}Controller\\.(?:cs|vb)$`).test(g)) continue;
    const s = sims.find((x) => x[0] && x[0].split('.').pop() === accion[2]);
    if (s) out.push({ archivo: g, linea: s[1], texto: `${s[0]} la muestra por su nombre` });
  }
  return out;
}
function usos({ funcion, repo, presupuesto_tokens, proyecto } = {}) {
  if (!String(funcion || '').trim()) return 'Di qué función: usos login, usos Sesion.login o usos src/auth.js#login. Con un archivo, quién lo importa: usos src/auth.js.';
  const r = repoActual({ repo, proyecto: proyecto || proyectoConectado(repo ? path.resolve(repo) : undefined) });
  if (!r) return 'No sé en qué repo buscar: ejecútalo desde la carpeta de la app o pasa --repo.';
  const mapa = mapaCodigo(r.raiz);
  const tope = Math.min(3000, Math.max(100, Number(presupuesto_tokens) || 800)) * 4;
  const L = [];
  let usado = 0;
  let cortada = false;
  const poner = (lista, titulo) => {
    let n = 0;
    for (const u of lista) {
      const t = `- ${u.archivo}:${u.linea}${u.en ? ` ${u.en}` : ''} · ${u.texto}`;
      if (usado + t.length > tope) break;
      if (!n++ && titulo) L.push(titulo);
      L.push(t);
      usado += t.length + 1;
    }
    if (n < lista.length) {
      cortada = true;
      L.push(`(${lista.length - n} más; pide más con --presupuesto)`);
    }
  };
  const pedido = String(funcion).trim().replace(/\\/g, '/').replace(/^\.\//, '');
  const queSeLlamen = (xs) => (xs.includes(pedido) ? [pedido] : xs.filter((f) => f.endsWith(`/${pedido}`)));
  let archivos = /[/.]/.test(pedido) && !pedido.includes('#') ? queSeLlamen(Object.keys(mapa)) : [];
  if (!archivos.length && /\.\w+$/.test(pedido) && !pedido.includes('#')) archivos = queSeLlamen((alcance.get(r.raiz) || {}).lista || []); // una plantilla, un .css, un .json
  if (!archivos.length && /^\p{Lu}[\w$]*$/u.test(pedido) && !definiciones(mapa, pedido).length) archivos = Object.keys(mapa).filter((f) => new RegExp(`(?:^|/)${literal(pedido)}\\.(?:vue|svelte|astro|razor)$`).test(f)); // <CajaBoton>
  if (archivos.length > 1) return `Hay ${archivos.length} archivos con ese nombre:\n${archivos.slice(0, 15).map((f) => `- ${f}`).join('\n')}`;
  if (archivos.length) {
    const xs = mapa[archivos[0]] ? quienImporta(r.raiz, archivos[0], mapa) : [];
    const deVista = !mapa[archivos[0]] || SE_MUESTRA(archivos[0]);
    if (deVista) for (const x of quienNombra(r.raiz, archivos[0], mapa)) if (!xs.some((y) => y.archivo === x.archivo && y.linea === x.linea)) xs.push(x);
    const cuantos = new Set(xs.map((x) => x.archivo)).size;
    L.push(`${archivos[0]}: ${xs.length ? `lo ${deVista ? 'usan' : 'importan'} ${cuantos} archivo(s)` : `ningún archivo del repo lo ${deVista ? 'nombra' : 'importa por su nombre'}`}`);
    usado = L[0].length;
    poner(xs);
    if (ojoMapa(r.raiz)) L.push(ojoMapa(r.raiz));
    return L.join('\n');
  }
  let defs = definiciones(mapa, funcion);
  if (!defs.length) defs = definicionesLocales(mapa, funcion, (f) => leerFuente(r.raiz, f));
  if (!defs.length && !pedido.includes('#')) { // usos app.servicios.cobros: un módulo, escrito como se importa
    const ruta = pedido.replace(/::|\./g, '/');
    const suyos = Object.keys(mapa).filter((f) => `/${f.replace(/\.[^./]+$/, '').replace(/\/(?:index|__init__|mod)$/, '')}`.endsWith(`/${ruta}`));
    if (suyos.length === 1 && ruta !== pedido) return usos({ funcion: suyos[0], repo, presupuesto_tokens, proyecto });
  }
  let aviso = '';
  if (!defs.length) {
    // sesion.cobrar, con el nombre de una variable: cuáles hay que se llamen así
    const n = pedido.replace(/\(.*$/, '').split(/[#./]|::?/).filter(Boolean).pop() || '';
    const iguales = n && n !== pedido ? definiciones(mapa, n) : [];
    if (!iguales.length) return `No encuentro ninguna función o clase "${funcion}". Prueba con contexto "qué hace" para hallar su nombre. ${ojoMapa(r.raiz)}`.trim();
    aviso = `No hay "${funcion}". `;
    defs = iguales;
  }
  if (defs.length > 1) return `${aviso}Hay ${defs.length} con ese nombre. Repite con una de estas:\n${defs.slice(0, 15).map((d) => `- ${d.f}#${nombreDe(d)} (línea ${d.l})`).join('\n')}${defs.length > 15 ? `\n(y ${defs.length - 15} más)` : ''}`;
  const d = defs[0];
  const xs = usosDe(r.raiz, d, mapa);
  const seguros = xs.filter((u) => u.seguro);
  const valores = xs.filter((u) => !u.seguro && u.valor);
  const posibles = xs.filter((u) => !u.seguro && !u.valor);
  L.push(`${aviso && `${aviso}La única con ese nombre: `}${d.f}:${d.l} ${d.completo}${d.tambien.length ? ` (${d.tambien.length + 1} versiones)` : ''}${d.antes ? ` (antes, en ${d.antes.slice(0, 3).map((x) => `${path.posix.basename(x.f)}:${x.l}`).join(', ')}${d.antes.length > 3 ? '…' : ''})` : ''}: ${seguros.length ? `${seguros.length} uso(s)` : valores.length ? 'sin llamadas directas' : 'ningún uso claro'}`);
  usado = L[0].length;
  poner(seguros);
  if (valores.length && valores.length <= 5) poner(valores, 'La nombran sin llamarla:');
  else if (valores.length) {
    // De una clase muy usada bastan los lugares
    const por = new Map();
    for (const u of valores) por.set(u.archivo, [...(por.get(u.archivo) || []), u.linea]);
    const partes = [...por].map(([f, ls]) => `${f}:${ls.slice(0, 6).join(',')}${ls.length > 6 ? '…' : ''}`);
    let t = '';
    let n = 0;
    while (n < partes.length && usado + t.length + partes[n].length < tope) t += `${t ? ' · ' : ''}${partes[n++]}`;
    if (n) L.push(`La nombran sin llamarla (${valores.length}): ${t}${n < partes.length ? ` y ${partes.length - n} archivos más` : ''}`);
    cortada = cortada || n < partes.length || t.includes('…');
    usado += t.length;
  }
  if (posibles.length) poner(posibles, 'Posibles (el código no deja claro de qué objeto se trata):');
  if (!xs.length && d.clase && !d.esClase) { // el get de una vista de Django o el build de un widget: lo llama el marco, y a la clase sí se la usa
    const suya = definiciones(mapa, `${d.f}#${d.completo.split('.').slice(0, -1).join('.')}`).filter((x) => x.esClase);
    const deClase = suya.length === 1 ? usosDe(r.raiz, suya[0], mapa).filter((u) => u.archivo !== d.f || !u.en || u.en.split('.')[0] !== d.clase) : [];
    if (deClase.length) L.push(`Quizás la llama un marco. A ${d.clase} la usan en ${deClase.length} lugar(es): ${deClase.slice(0, 3).map((u) => `${u.archivo}:${u.linea}`).join(' · ')}${deClase.length > 3 ? '…' : ''}`);
  }
  if (ojoMapa(r.raiz)) L.push(ojoMapa(r.raiz));
  // Sin nada "posible", la lista es exacta 97 de cada 100 veces (pruebas/benchmark). Si no se dice, la IA la repite con grep y paga dos veces
  else if (seguros.length && !cortada) L.push(`${COMPROBADO} en los ${(alcance.get(r.raiz) || {}).van} archivos de código${posibles.length ? MENOS : ': no hace falta repetirlo con grep'})`);
  return L.join('\n');
}
/** `Clase.metodo(a, b)` en vez de `async def metodo(self, a, b)`: lo mismo con menos texto. */
function firmaCorta({ nombre, firma }) {
  const n = nombre.split('.').pop();
  const i = firma.search(new RegExp(`(?<![\\w$])${n.replace(/\$/g, '\\$')}(?![\\w$])`));
  if (i < 0) return `${nombre} · ${firma}`;
  const clase = (firma.slice(0, i).match(/\b(class|struct|interface|type|enum|trait|impl|object|record|module|protocol|extension)\b/) || [''])[0];
  return `${clase ? `${clase} ` : ''}${nombre}${firma.slice(i + n.length).replace(/^\((self|cls)(, ?|(?=\)))/, '(')}`;
}
/** La primera frase de lo que una función dice de sí misma: el comentario de encima o, en Python, el texto con que empieza. */
function queHace(raiz, f, l, max = 110) {
  let lineas;
  try {
    lineas = leerFuente(raiz, f).split(/\r?\n/);
  } catch (e) {
    return '';
  }
  const dice = [];
  if (/\.(?:pyx?|pyi|gd)$/.test(f)) {
    let i = l - 1;
    let hondo = 0;
    for (; i < Math.min(lineas.length, l + 40); i++) {
      const t = lineas[i].replace(/#.*$/, '').trim();
      for (const c of t) hondo += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0;
      if (hondo <= 0 && t.endsWith(':')) break;
    }
    for (i++; i < lineas.length && !lineas[i].trim(); i++);
    const m = (lineas[i] || '').match(/^\s*[rRuUbB]{0,2}("{3}|'{3}|"|')(.*)$/);
    if (!m) return '';
    const fin = (t) => t.split(m[1])[0].trim();
    for (let t = m[2], k = i; k < i + 5; t = lineas[++k] || '') {
      if (fin(t)) dice.push(fin(t));
      else if (dice.length) break;
      if (t.includes(m[1])) break;
    }
  } else {
    let i = l - 2;
    while (i >= 0 && /^\s*(?:@[\w.]+(?:\(.*\))?|\[[^\]]*\]|#\[.*\])\s*$/.test(lineas[i])) i--;
    const es = (t) => /^\s*(?:\/\/|\/\*|\*|#(?![!\[]|\s*(?:include|define|if|endif|pragma))|--|%|;;|''')/.test(t);
    let j = i;
    while (j >= 0 && i - j < 60 && es(lineas[j])) j--;
    for (const t of lineas.slice(j + 1, i + 1)) {
      const x = t.trim().replace(/^(?:\/\*+!?|\/\/+!?|\*+(?!\/)|#+|--+|%+|;;+|'''+)\s?/, '').replace(/\*+\/\s*$/, '').replace(/<\/?(?:summary|p|remarks)>/g, '').trim();
      if (/^[@\\]\w|^-{3,}|^={3,}/.test(x)) { if (dice.length) break; continue; }
      if (x) dice.push(x);
      else if (dice.length) break;
    }
  }
  const t = dice.join(' ').replace(/\s+/g, ' ');
  if (/copyright|licen[sc]e|eslint|prettier|^\W*$/i.test(t)) return '';
  const frase = (t.match(/^.*?[.!?](?=\s+[\p{Lu}`*(<]|\s*$)/u) || [t])[0];
  return frase.length > max ? `${frase.slice(0, max).replace(/\s+\S*$/, '')}…` : frase;
}
/** Funciones agrupadas por archivo, como las muestra ripgrep: la ruta se escribe una vez. */
function lineasCodigo(xs, raiz) {
  const dice = (c) => {
    const t = raiz && c.nombre ? queHace(raiz, c.archivo, c.linea) : '';
    return t && ` · ${t}`;
  };
  const grupos = new Map();
  for (const c of xs) (grupos.get(c.archivo) || grupos.set(c.archivo, []).get(c.archivo)).push(c);
  const out = [];
  for (const [f, cs] of grupos) {
    if (cs.length > 1) out.push(`- ${f}`);
    for (const c of cs) {
      const usan = c.usan.slice(0, 2).map((u) => (u.startsWith(`${f}#`) ? u.slice(f.length + 1) : u));
      out.push(`${cs.length > 1 ? '  ' : `- ${f}:`}${c.linea}${c.nombre ? ` ${firmaCorta(c)}` : ''}${dice(c)}${usan.length ? ` ← ${usan.join(', ')}${c.usan.length > 2 ? ` y ${c.usan.length - 2} más` : ''}` : ''}`);
    }
  }
  return out;
}
/** Apuntes de la wiki, el estudio y la biblioteca que hablan de la tarea. El diario y lo personal no se ofrecen solos a una IA que programa. */
function notasDeLaTarea(q, max = 2) {
  if (q.length < 2) return [];
  const { docs, post } = invertido(cargarIndice());
  const juntas = new Map();
  for (const t of new Set(q)) for (let i = 0, l = post.get(t) || []; i < l.length; i += 2) juntas.set(l[i], (juntas.get(l[i]) || 0) + 1);
  const vistas = new Set();
  return [...juntas]
    .filter(([id, c]) => c >= Math.max(2, Math.ceil(new Set(q).size * 0.5)) && /^(13 Wiki|08 Académico|11 Biblioteca|12 Conocimiento)\//.test(docs[id].n.rel) && !DE_RAIZ.has(docs[id].n.rel) && !DEL_VAULT.test(docs[id].n.rel))
    .sort((a, b) => b[1] - a[1] || docs[a[0]].largo - docs[b[0]].largo)
    .map(([id]) => docs[id])
    .filter((d) => !vistas.has(d.n.rel) && vistas.add(d.n.rel))
    .slice(0, max)
    .map((d) => `- ${d.n.rel}:${d.s.linea} · ${corto(d.s.titulo.split('>').pop().trim(), 80)}`);
}

/** load_context: lo que ya se sabe sobre una tarea (estado del proyecto, recuerdos y ejecuciones anteriores), dentro de un presupuesto fijo. */
async function contexto({ consulta, agente, alcance, proyecto, presupuesto_tokens, archivo, repo } = {}) {
  if (archivo && !String(consulta || '').trim()) return memoriaArchivo({ archivo, proyecto, repo, presupuesto_tokens });
  const conectado = proyectoConectado(repo ? path.resolve(repo) : undefined);
  if (!proyecto && conectado) proyecto = conectado;
  const al = sinAcentos(alcance || 'todo');
  // El código entra solo si la carpeta de la app está conectada (o si se pide): el resto de los usos no cambia
  const repoTarea = String(consulta || '').trim() && (al === 'codigo' || (al === 'todo' && (conectado || repo))) ? repoActual({ repo, proyecto }) : null;
  if (al === 'codigo' && !repoTarea) return 'No sé en qué repo buscar: ejecútalo desde la carpeta de la app o pasa --repo.';
  const tope = Math.min(3000, Math.max(100, Number(presupuesto_tokens) || (repoTarea && al === 'todo' ? 900 : 600))) * 4; // caracteres
  const q = tokens(consulta || '');
  const L = [];
  let usado = 0;
  const leidas = []; // notas que el agente habría abierto para saber esto: el proyecto y las ejecuciones que se mostraron
  const lineasCod = repoTarea && !PIDE_PANORAMA.test(consulta) ? lineasCodigo(buscarCodigo(repoTarea.raiz, consulta, al === 'codigo' ? 20 : 8)) : [];
  const panorama = repoTarea && PIDE_PANORAMA.test(consulta) ? partesCodigo(repoTarea.raiz, tope * 0.5) : '';
  const lineasNotas = repoTarea && al === 'todo' ? notasDeLaTarea(q) : [];
  const TITULO_COD = `Código que más se parece a la tarea (línea y función ← quién la usa; no es todo${repoTarea && porLeer(repoTarea.raiz) ? `: ${porLeer(repoTarea.raiz)}` : ''}):`;
  // Se le guarda sitio al código: hasta un 40 %, para que el proyecto y la memoria no lo dejen fuera
  let techo = tope - Math.min(al === 'codigo' ? 0 : tope * 0.4, panorama ? panorama.length + 1 : lineasCod.length ? [TITULO_COD, ...lineasCod].join('\n').length + 1 : 0);
  const poner = (l) => (usado + l.length + 1 > techo ? false : (L.push(l), (usado += l.length + 1), true));
  // Un apartado entra con su título solo si cabe al menos una línea, y nunca pasa de su cupo
  const apartado = (titulo, items, cupo) => {
    const hasta = Math.min(techo, usado + cupo);
    let puestas = 0;
    for (const l of items) {
      if (usado + l.length + 1 + (puestas ? 0 : titulo.length + 1) > hasta) break;
      if (!puestas) poner(titulo);
      poner(l);
      puestas++;
    }
  };
  // Con un proyecto, primero su estado (hasta la mitad del presupuesto)
  let pr = null;
  if (proyecto && al !== 'codigo') {
    const p = buscarProyecto(cargarIndice(), proyecto);
    if (!p) return `No existe el proyecto "${proyecto}". ${listaProyectos()}`;
    pr = path.basename(p.rel, '.md');
    leidas.push(p);
    // Una decisión anclada también está en la nota: aquí sale solo como recuerdo, que además dice si sigue vigente
    const ancladas = al === 'ejecuciones' ? [] : [...recuerdos().values()].filter((m) => m.anclas && m.proyecto === pr).map((m) => m.texto.slice(0, 60));
    const lineas = bloqueProyecto(p, Math.round(tope * (q.length ? 0.5 : conectado ? 0.75 : 0.4)), q).split('\n').filter((l) => !ancladas.some((t) => l.includes(t)));
    // Un título que por eso se quedó sin líneas no se muestra
    const titulo = /^(?:Sobre tu tarea|Estado actual|Pendientes|Decisiones(?: \(las \d+ últimas de \d+\))?):$/;
    lineas.forEach((l, i) => (titulo.test(l) && (titulo.test(lineas[i + 1]) || /^Esto es un resumen/.test(lineas[i + 1]))) || poner(l));
  }
  // BM25 simple: la consulta contra cada documento ya tokenizado
  const puntuar = (docs) => {
    const N = docs.length || 1;
    const df = new Map();
    let largo = 0;
    for (const d of docs) {
      largo += d.k.length;
      for (const t of new Set(d.k)) df.set(t, (df.get(t) || 0) + 1);
    }
    const prom = largo / N || 1;
    return (d) => {
      let s = 0;
      for (const t of q) {
        const f = d.k.filter((x) => x === t).length;
        if (!f) continue;
        const idf = Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
        s += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.k.length / prom)));
      }
      return s;
    };
  };
  // Lo que apenas roza la consulta (una palabra suelta en común) no entra: se corta bajo un cuarto del mejor puntaje
  const relevantes = (orden) => (q.length && orden.length ? orden.filter((x) => x.s >= orden[0].s * 0.25) : orden);
  let recordados = [];
  let entera = lineaRecuerdo;
  if (al === 'todo' || al === 'memoria') {
    const items = [...recuerdos().values()].filter((m) => !retirado(m));
    const bm = puntuarRecuerdos(items, consulta || '');
    const ahora = Date.now();
    const orden = items
      .map((m) => {
        const dias = (ahora - Date.parse(m.ultimo || m.ts)) / 86400000;
        const vigencia = !q.length ? Math.pow(0.5, dias / 120) : m.tipo === 'hecho' ? 0.6 + 0.4 * Math.pow(0.5, dias / 120) : 1; // con una tarea, una decisión vale lo mismo aunque sea vieja; sin ella, manda lo reciente
        const base = q.length ? bm(m) : !pr ? 1 : m.proyecto === pr ? 1 : m.proyecto ? 0 : 0.5; // sin consulta: lo del proyecto y lo general
        const delProyecto = !pr ? 1 : m.proyecto === pr ? 2 : m.proyecto ? 0.3 : 1; // lo de otro proyecto casi nunca sirve
        return { m, s: base * delProyecto * (1 + 0.3 * Math.log2(1 + m.refuerzos + (m.utiles || 0))) * ((m.fallos || 0) > (m.utiles || 0) ? 0.4 : 1) * (m.evidencia ? 1.15 : 1) * vigencia * (agente && m.agente === agente ? 1.2 : 1) };
      })
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    const delArchivo = archivo ? recuerdosDeArchivo(archivo, { proyecto, repo }).map((x) => x.m) : [];
    const elegidos = [...new Set([...delArchivo, ...relevantes(orden).map((x) => x.m)])].slice(0, 48);
    const aqui = repo ? carpetaComoRepo(repo) : repoDe(process.cwd());
    recordados = nuevosAntes(elegidos);
    entera = (m) => lineaRecuerdo(m, { pr, est: estadoRecuerdo(m, aqui) });
  }
  let lineasRun = [];
  let runsPosibles = [];
  if (al === 'todo' || al === 'ejecuciones') {
    const idx = cargarIndice();
    const runs = idx.notas
      .filter((n) => n.fm.tipo === 'ejecucion' && n.fm.estado && n.fm.estado !== 'en curso')
      .map((n) => ({ n, k: n.secciones.flatMap((s) => s.k.split(' ')).concat(tokens(n.fm.meta || '')) }));
    const bm = puntuar(runs);
    const delProyecto = (x) => (!pr ? 1 : sinAcentos(String(x.n.fm.proyecto || '').replace(/^\[\[|\]\]$/g, '')) === sinAcentos(pr) ? 2 : 0.3);
    const orden = runs.map((x) => ({ x, s: (q.length ? bm(x) : 1) * delProyecto(x) })).filter((y) => y.s > 0).sort((a, b) => b.s - a.s);
    runsPosibles = runs.map((x) => x.n);
    lineasRun = relevantes(orden)
      .slice(0, 5)
      .map(({ x }) => {
        const f = x.n.fm;
        return `- ${String(f.inicio || '').slice(0, 10)} · "${corto(f.meta, 90)}" → ${f.estado} · ${usd(f.gasto_usd)}${f.resumen ? ` · ${corto(f.resumen, 160)}` : ''} (${path.basename(x.n.rel, '.md')})`;
      });
  }
  // Los recuerdos no se comen todo: si hay ejecuciones parecidas, se quedan con un 60 % de lo que resta
  const resto = techo - usado;
  const TITULO_MAS = 'Más recuerdos que rozan el tema (para leer uno entero: `memoria ver <id>`):';
  const { enteras, breves } = repartirRecuerdos(recordados, (lineasRun.length ? Math.round(resto * 0.6) : resto) - TITULO_MAS.length - 31, entera);
  apartado('Memoria (lo que ya se sabe):', enteras, resto);
  apartado('Ejecuciones parecidas:', lineasRun, techo - usado);
  apartado(TITULO_MAS, breves, techo - usado);
  techo = tope;
  apartado(TITULO_COD, lineasCod, tope - usado);
  apartado('Quizá te sirva, en el vault:', lineasNotas, tope - usado);
  if (panorama) poner(panorama);
  if (repoTarea && !lineasCod.length && !panorama) poner('Ninguna función del código usa esas palabras: prueba con las que usaría el código (nombres, inglés).');
  if (!L.length) return q.length ? 'Sin memoria previa sobre esto: es la primera vez que se trabaja en algo así.' : 'La memoria está vacía.';
  const mostrado = L.join('\n');
  leidas.push(...runsPosibles.filter((n) => mostrado.includes(`(${path.basename(n.rel, '.md')})`)));
  medir('contexto', corto(consulta, 80), usado, leidas); // los recuerdos no se cuentan como ahorro: sin la herramienta no existirían
  if (mostrado.includes('⚠ POR REVISAR')) L.push(AVISO_REVISAR);
  if (q.length && enteras.length && recuerdosDe(pr || undefined).length > MUCHOS) {
    L.push('Si aquí no está la regla exacta: `memoria mas "sinónimos y términos formales"` trae otros recuerdos, sin repetir estos.');
    anotarVisto(claveSuelta(), recordados.slice(0, enteras.length).map((m) => m.id), consulta);
  }
  return `${L.join('\n')}\n(~${tok(usado)} tokens; presupuesto ${tope / 4})`;
}
// Proyectos: una nota por proyecto, que escriben tú y tus agentes (por secciones). La memoria se agrupa por proyecto.
function buscarProyecto(idx, ref) {
  const r = sinAcentos(String(ref || '').replace(/^\[\[|\]\]$/g, '').replace(/\.md$/i, '').split('/').pop().trim());
  if (!r) return null;
  const ps = idx.notas.filter((n) => n.fm.tipo === 'proyecto' && n.rel.startsWith(PROYECTOS + '/') && !n.privada);
  const exacto = ps.find((n) => sinAcentos(path.basename(n.rel, '.md')) === r);
  if (exacto) return exacto;
  const parecidos = ps.filter((n) => sinAcentos(path.basename(n.rel, '.md')).includes(r));
  return parecidos.length === 1 ? parecidos[0] : null; // solo si no hay dudas: la memoria de un proyecto no debe caer en otro
}
function listaProyectos() {
  const ps = cargarIndice().notas.filter((n) => n.fm.tipo === 'proyecto' && n.rel.startsWith(PROYECTOS + '/') && !n.privada);
  if (!ps.length) return 'Todavía no hay proyectos (créalos con proyecto crear).';
  return `Proyectos (${ps.length}):\n${ps.slice(0, 40).map((n) => `- ${path.basename(n.rel, '.md')} · ${n.fm.estado || 'sin estado'}${n.fm.resumen ? ` — ${corto(n.fm.resumen, 100)}` : ''}`).join('\n')}`;
}
/**
 * Lo justo para retomar un proyecto: estado actual, pendientes y las últimas decisiones.
 * `q`: palabras de la tarea. Lo que el proyecto ya sabe de ella va primero, esté en la sección que esté.
 */
function bloqueProyecto(n, max = 2400, q = []) {
  const f = n.fm;
  // Todas las partes de una sección, sin sus bloques de código. Los títulos llegan con su ruta: "Proyecto > Estado actual"
  const sec = (t) => {
    const i = n.secciones.findIndex((s) => !s.parte && sinAcentos(s.titulo.split('>').pop().trim()) === sinAcentos(t));
    if (i < 0) return [];
    let j = i + 1;
    while (n.secciones[j]?.parte) j++;
    const lineas = n.secciones.slice(i, j).map((s) => s.texto).join('\n').split('\n');
    const clases = clasesDeLinea(lineas);
    return lineas.filter((l, k) => l.trim() && !clases[k]);
  };
  const L = [`Proyecto ${path.basename(n.rel, '.md')} (${f.estado || 'sin estado'})${f.repo ? ` · repo: ${f.repo}` : ''}${f.stack ? ` · ${f.stack}` : ''}`];
  if (f.resumen) L.push(corto(f.resumen, 300));
  const nombre = new Set(tokens(path.basename(n.rel, '.md')));
  const buscadas = [...new Set(q)].filter((t) => !nombre.has(t));
  const sobre = n.secciones
    .flatMap((s) => s.texto.split('\n').filter((l) => !VALLA.test(l)).map((l) => ({ l: l.trim(), k: new Set(tokens(l)) })))
    .map((x) => ({ ...x, sc: buscadas.filter((t) => x.k.has(t)).length }))
    .filter((x) => x.sc)
    .sort((a, b) => b.sc - a.sc)
    .slice(0, 3)
    .map((x) => corto(x.l, 220));
  if (sobre.length) L.push('Sobre tu tarea:', ...sobre);
  for (const [t, parte] of [['Estado actual', 0.4], ['Pendientes', 0.3], ['Decisiones', 0.3]]) {
    const lineas = sec(t);
    if (!lineas.length) continue;
    if (t === 'Decisiones') {
      // Las más recientes que caben enteras, y cuántas quedan fuera: sin ese aviso, un agente cree que no hay más
      const ultimas = [];
      while (ultimas.length < Math.min(6, lineas.length) && [...ultimas, lineas[lineas.length - 1 - ultimas.length]].join('\n').length <= max * parte) ultimas.unshift(lineas[lineas.length - 1 - ultimas.length]);
      if (!ultimas.length) ultimas.push(corto(lineas[lineas.length - 1], Math.round(max * parte)));
      L.push(ultimas.length < lineas.length ? `Decisiones (las ${ultimas.length} últimas de ${lineas.length}):` : 'Decisiones:', ...ultimas);
      continue;
    }
    const txt = lineas.join('\n');
    L.push(`${t}:`, txt.length > max * parte ? `${txt.slice(0, Math.round(max * parte))}…` : txt);
  }
  const resumen = L.join('\n');
  const aviso = 'Esto es un resumen. Si algo no aparece, usa `buscar` con el nombre del proyecto antes de decir que no está.';
  return `${recortar(resumen, max - aviso.length - 1)}\n${aviso}`;
}
function plantillaProyecto({ nombre, resumen, repo, stack, estado }) {
  const est = ['idea', 'activo', 'pausado', 'terminado'].includes(sinAcentos(estado)) ? sinAcentos(estado) : 'activo';
  return [
    '---',
    'tipo: proyecto',
    `estado: ${est}`,
    `resumen: ${JSON.stringify(corto(resumen, 200))}`,
    `repo: ${JSON.stringify(corto(repo, 300))}`,
    'stack:',
    ...listaDe(stack).map((s) => `  - ${JSON.stringify(s)}`),
    `inicio: ${hoy()}`,
    `actualizado: ${hoy()}`,
    'tags:',
    '  - proyecto',
    '---',
    `# ${nombre}`,
    '```raiz-botones',
    '🔌 Conectar la carpeta de tu app | comando: raiz:project-connect',
    '🤖 Instrucciones para tu agente | comando: raiz:project-agent-snippet | estilo: secundario',
    '```',
    '',
    '## Contexto',
    corto(resumen, 500) || '%% Qué es, para quién y por qué existe. %%',
    '',
    '## Estado actual',
    '%% Qué funciona, qué falta y en qué se quedó la última sesión. Se reemplaza entero al terminar cada sesión. %%',
    '',
    '## Pendientes',
    '',
    '## Decisiones',
    '%% Una viñeta por decisión: fecha, qué se decidió y por qué. Solo se agrega. %%',
    '',
    '## Aprendizajes',
    '%% Lo que conviene recordar la próxima vez: errores, trucos, comandos. %%',
    '',
  ].join('\n');
}
function crearProyecto({ nombre, proyecto, resumen, repo, stack, estado }) {
  const n = String(nombre || proyecto || '').replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+\s*/, '').slice(0, 80); // sin puntos al inicio: nada de archivos ocultos
  if (!n) return 'Falta el nombre del proyecto.';
  const rel = `${PROYECTOS}/${n}.md`;
  const abs = path.join(RAIZ, rel);
  if (fs.existsSync(abs) || buscarProyecto(cargarIndice(), n)?.rel === rel) return `Ya existe ${rel}: usa proyecto ver.`;
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  guardar(abs, plantillaProyecto({ nombre: n, resumen, repo, stack, estado }));
  return `Creado ${rel}. Escribe en sus secciones con agregar_a_seccion (Decisiones, Pendientes, Aprendizajes) y reemplazar_seccion (Estado actual).`;
}
async function proyecto(a = {}) {
  const acc = sinAcentos(a.accion || 'lista');
  if (acc === 'lista') return listaProyectos();
  if (acc === 'ver') {
    const p = buscarProyecto(cargarIndice(), a.proyecto || a.nombre);
    if (p) {
      // Si el proyecto cabe en una respuesta, va entero: con un resumen, cada pregunta siguiente es otra búsqueda
      const resumen = bloqueProyecto(p, 4000);
      const salida = convieneEntera(p, resumen.length, MAX_SALIDA - 400) || resumen;
      medir('proyecto', p.rel, salida.length, [p]);
      return salida;
    }
    return `No existe el proyecto "${a.proyecto || a.nombre || ''}". ${listaProyectos()}`;
  }
  if (acc === 'crear') return crearProyecto(a);
  return 'accion: lista, ver o crear.';
}
async function memoria(a = {}) {
  const acc = sinAcentos(a.accion || 'contexto');
  if (acc === 'contexto') return contexto(a);
  if (acc === 'mas') return masRecuerdos(a);
  if (acc === 'guardar') return guardarMemoria(a);
  if (acc === 'olvidar') return olvidarMemoria(a);
  if (acc === 'ver') return verMemoria(a);
  if (acc === 'confirmar') return confirmarMemoria(a);
  if (acc === 'sirvio') return evidenciaMemoria(a, true);
  if (acc === 'fallo') return evidenciaMemoria(a, false);
  if (acc === 'revisar') return porRevisar(a);
  if (acc === 'compactar') return compactarMemoria();
  return 'accion: contexto, mas, ver, guardar, sirvio, fallo, confirmar u olvidar.';
}
async function ejecucion(a = {}) {
  const acc = sinAcentos(a.accion || '');
  if (acc === 'iniciar') return iniciarEjecucion(a);
  if (acc === 'evento') return eventoEjecucion(a);
  if (acc === 'estado') return verEjecucion(a);
  if (acc === 'cerrar') return cerrarEjecucion(a);
  if (acc === 'lista') return listaEjecuciones(a);
  return 'accion: iniciar, evento, estado, cerrar o lista.';
}

// ───────────── Servidor MCP (stdio, JSON-RPC 2.0) ─────────────
const texto = (d) => ({ type: 'string', description: d });
const LECTURA = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const ESCRITURA = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const HERRAMIENTAS = [
  { name: 'lecciones', ann: LECTURA, description: 'Lo aprendido antes: fuentes que sirvieron, búsquedas sin salida y correcciones. Úsala al empezar un trabajo en la wiki, no para una pregunta suelta.', inputSchema: { type: 'object', properties: {} }, run: () => lecciones() },
  { name: 'buscar', ann: LECTURA, description: 'Busca en todo el vault, también dentro de PDF, Word, PowerPoint, Excel y EPUB. Devuelve las secciones más relevantes con ruta:línea y un fragmento. Úsala antes de abrir notas, con sinónimos y las palabras que habría escrito la persona.', inputSchema: { type: 'object', properties: { consulta: texto('Palabras clave o pregunta'), limite: { type: 'number', description: '1-20 secciones; 8 si no se dice' } }, required: ['consulta'] }, run: (a) => buscar(a.consulta, a.limite) },
  { name: 'seccion', ann: LECTURA, description: 'Lee una sola sección de una nota. Sin título devuelve su esqueleto.', inputSchema: { type: 'object', properties: { nota: texto('Ruta o nombre de la nota'), titulo: texto('Título de la sección (basta una parte)') }, required: ['nota'] }, run: (a) => seccion(a.nota, a.titulo) },
  { name: 'esqueleto', ann: LECTURA, description: 'Resumen, propiedades, secciones y páginas hijas de una nota, sin el contenido.', inputSchema: { type: 'object', properties: { nota: texto('Ruta o nombre') }, required: ['nota'] }, run: (a) => esqueleto(a.nota) },
  { name: 'vecinos', ann: LECTURA, description: 'Notas que enlaza una nota y las que la enlazan, con su resumen.', inputSchema: { type: 'object', properties: { nota: texto('Ruta o nombre'), limite: { type: 'number' } }, required: ['nota'] }, run: (a) => vecinos(a.nota, a.limite) },
  { name: 'explorar', ann: LECTURA, description: 'El vecindario de una nota hasta 3 saltos, con resúmenes y presupuesto fijo.', inputSchema: { type: 'object', properties: { nota: texto('Ruta o nombre'), profundidad: { type: 'number', description: '1 a 3 (por defecto 2)' } }, required: ['nota'] }, run: (a) => explorar(a.nota, a.profundidad) },
  { name: 'camino', ann: LECTURA, description: 'El camino de enlaces más corto entre dos notas.', inputSchema: { type: 'object', properties: { desde: texto('Nota de inicio'), hasta: texto('Nota de destino') }, required: ['desde', 'hasta'] }, run: (a) => camino(a.desde, a.hasta) },
  { name: 'datos', ann: LECTURA, description: 'Datos diarios de la persona (sueño, peso, metas, ánimo, entrenamiento…) en CSV, por fechas y columnas.', inputSchema: { type: 'object', properties: { desde: texto('AAAA-MM-DD'), hasta: texto('AAAA-MM-DD'), columnas: texto('Separadas por coma, ej. sueno,peso') } }, run: (a) => datos(a) },
  { name: 'crear_pagina', ann: ESCRITURA, description: 'Crea una página de la wiki con su encabezado. Falla si ya existe.', inputSchema: { type: 'object', properties: { clase: texto('resumen | entidad | concepto | tema | respuesta'), titulo: texto('Título de la página'), resumen: texto('Una línea'), fuentes: { type: 'array', items: { type: 'string' }, description: 'Nombres de las notas fuente' }, cuerpo: texto('Contenido en markdown, sin el título') }, required: ['clase', 'titulo', 'resumen'] }, run: (a) => crearPagina(a) },
  { name: 'agregar_a_seccion', ann: ESCRITURA, description: 'Agrega texto al final de una sección (la crea si no existe). Mucho más barato que reescribir la página.', inputSchema: { type: 'object', properties: { nota: texto('Página de 13 Wiki'), titulo: texto('Sección, ej. Menciones o Contradicciones'), texto: texto('Lo que se agrega') }, required: ['nota', 'titulo', 'texto'] }, run: (a) => agregarASeccion(a.nota, a.titulo, a.texto) },
  { name: 'reemplazar_seccion', ann: ESCRITURA, description: 'Reemplaza UNA sección sin tocar el resto. No funciona si la persona ya la revisó (revisado: true).', inputSchema: { type: 'object', properties: { nota: texto('Página de 13 Wiki'), titulo: texto('Sección a reemplazar'), texto: texto('Nuevo contenido de la sección') }, required: ['nota', 'titulo', 'texto'] }, run: (a) => reemplazarSeccion(a.nota, a.titulo, a.texto) },
  { name: 'registrar', ann: ESCRITURA, description: 'Agrega una entrada al Registro de la wiki.', inputSchema: { type: 'object', properties: { tipo: texto('ingesta | consulta | revisión | edición'), titulo: texto('Qué se hizo'), paginas: { type: 'array', items: { type: 'string' } } }, required: ['tipo', 'titulo'] }, run: (a) => registrar(a) },
  { name: 'marcar_resultado', ann: ESCRITURA, description: 'Marca si una respuesta guardada fue util, sin_salida o corregida.', inputSchema: { type: 'object', properties: { nota: texto('Página de 13 Wiki/Respuestas'), resultado: texto('util | sin_salida | corregida'), correccion: texto('Si fue corregida: la respuesta correcta') }, required: ['nota', 'resultado'] }, run: (a) => marcarResultado(a) },
  { name: 'memoria', ann: ESCRITURA, description: 'Memoria entre sesiones. contexto: lo que se sabe de una tarea y qué código tocar, al empezar; con archivo, antes de editarlo. mas: otros, por sinónimos. guardar: algo breve y reutilizable; con archivo, unido a ese código. sirvio, fallo (con motivo): cómo te fue. ver, confirmar, olvidar: por id.', inputSchema: { type: 'object', properties: { accion: { type: 'string', enum: ['contexto', 'mas', 'ver', 'guardar', 'sirvio', 'fallo', 'confirmar', 'olvidar'] }, consulta: { type: 'string' }, archivo: { type: 'string', description: 'src/auth.js#login' }, proyecto: { type: 'string' }, alcance: { type: 'string', enum: ['todo', 'memoria', 'ejecuciones', 'codigo'] }, presupuesto_tokens: { type: 'number' }, texto: { type: 'string' }, tipo: { type: 'string', enum: TIPOS_MEMORIA }, cuando: { type: 'string', description: 'cómo lo pediría alguien' }, agente: { type: 'string' }, etiquetas: { type: 'array', items: { type: 'string' } }, ejecucion: { type: 'string' }, id: { type: 'string' }, reemplaza: { type: 'string', description: 'id superado' } }, required: ['accion'] }, run: (a) => memoria(a) },
  { name: 'proyecto', ann: ESCRITURA, description: 'Proyectos de 14 Proyectos. lista; ver: estado actual, pendientes y últimas decisiones; crear. Para escribir en uno usa agregar_a_seccion o reemplazar_seccion.', inputSchema: { type: 'object', properties: { accion: { type: 'string', enum: ['lista', 'ver', 'crear'] }, proyecto: { type: 'string' }, nombre: { type: 'string' }, resumen: { type: 'string' }, repo: { type: 'string' }, stack: { type: 'array', items: { type: 'string' } }, estado: { type: 'string', enum: ['idea', 'activo', 'pausado', 'terminado'] } }, required: ['accion'] }, run: (a) => proyecto(a) },
  { name: 'ejecucion', ann: ESCRITURA, description: 'Registro de una ejecución de varios agentes. iniciar (meta, tope_usd, plazo HH:MM, proyecto): da id y contexto previo. evento: anota un paso en una línea; responde DETENER si se pasó el tope o el plazo. estado, cerrar (estado, resumen), lista.', inputSchema: { type: 'object', properties: { accion: { type: 'string', enum: ['iniciar', 'evento', 'estado', 'cerrar', 'lista'] }, ejecucion: { type: 'string' }, meta: { type: 'string' }, tope_usd: { type: 'number' }, plazo: { type: 'string' }, proyecto: { type: 'string' }, agentes: { type: 'array', items: { type: 'string' } }, agente: { type: 'string' }, tipo: { type: 'string', enum: TIPOS_EVENTO }, texto: { type: 'string' }, costo_usd: { type: 'number' }, tokens_entrada: { type: 'number' }, tokens_salida: { type: 'number' }, ms: { type: 'number' }, estado: { type: 'string', description: 'cerrar: hecha | fallida | cancelada | detenida · evento agente: running | idle | done' }, resumen: { type: 'string' }, resultado: { type: 'string' } }, required: ['accion'] }, run: (a) => ejecucion(a) },
  { name: 'medicion', ann: LECTURA, description: 'Estimación de tokens gastados y evitados por la herramienta.', inputSchema: { type: 'object', properties: {} }, run: () => medicion() },
];
// Cada definición viaja en cada vuelta del agente: el perfil de siempre (vault) no cambia y no cuesta más por tener lo nuevo
const PERFILES = {
  vault: ['lecciones', 'buscar', 'seccion', 'esqueleto', 'vecinos', 'explorar', 'camino', 'datos', 'crear_pagina', 'agregar_a_seccion', 'reemplazar_seccion', 'registrar', 'marcar_resultado', 'medicion'],
  proyectos: ['lecciones', 'buscar', 'seccion', 'esqueleto', 'vecinos', 'explorar', 'camino', 'datos', 'agregar_a_seccion', 'reemplazar_seccion', 'memoria', 'proyecto'],
  agente: ['buscar', 'seccion', 'esqueleto', 'memoria', 'ejecucion'],
  orquestador: ['lecciones', 'buscar', 'esqueleto', 'datos', 'memoria', 'proyecto', 'ejecucion'],
  todo: null,
};
/** Un parámetro que falta o mal escrito llega sin valor: se dice cuál es, en vez de buscar "undefined" o escribirlo en una nota. */
function loQueFalta({ inputSchema }, a) {
  const { properties = {}, required = [] } = inputSchema;
  const faltan = required.filter((k) => k !== 'accion' && (a[k] === undefined || a[k] === null || (typeof a[k] === 'object' && !Array.isArray(a[k]))));
  const raros = Object.keys(a).filter((k) => !(k in properties));
  return faltan.length ? `error: falta ${faltan.map((k) => `"${k}" (${properties[k].description})`).join(' y ')}.${raros.length ? ` No existe ${raros.slice(0, 5).map((k) => `"${k}"`).join(', ')}.` : ''} No hice nada.` : '';
}
function herramientasDelPerfil() {
  const lista = opcion('herramientas');
  const perfil = opcion('perfil') || 'vault';
  const nombres = lista ? lista.split(',').map((x) => x.trim()) : perfil in PERFILES ? PERFILES[perfil] : PERFILES.vault;
  return nombres ? HERRAMIENTAS.filter((h) => nombres.includes(h.name)) : HERRAMIENTAS;
}
const INSTRUCCIONES =
  'Notas de Obsidian de una persona, en español. `buscar` antes de abrir notas; casi siempre basta con el fragmento. Si no, lee la `seccion`. ' +
  'Si no aparece, busca con otras palabras antes de decir que no está. Para escribir usa las herramientas por sección, nunca reescribas una página entera. Reglas en AGENTS.md.';
const INSTRUCCIONES_MEMORIA =
  ' Memoria: al empezar una tarea, `memoria` accion=contexto (con el proyecto, si es de uno); al terminar, guarda solo lo que sirva la próxima vez y actualiza la sección "Estado actual" del proyecto.';
function servidorMcp() {
  CUENTA = { notas: {} };
  const expuestas = herramientasDelPerfil();
  const enviar = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
  let buffer = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buffer += chunk;
    let i;
    while ((i = buffer.indexOf('\n')) > -1) {
      const linea = buffer.slice(0, i).trim();
      buffer = buffer.slice(i + 1);
      if (!linea) continue;
      let m;
      try {
        m = JSON.parse(linea);
      } catch (e) {
        enviar({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } });
        continue;
      }
      const ok = (result) => m.id !== undefined && enviar({ jsonrpc: '2.0', id: m.id, result });
      const err = (code, message) => m.id !== undefined && enviar({ jsonrpc: '2.0', id: m.id, error: { code, message } });
      try {
        if (m.method === 'initialize') ok({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'raiz-boveda', version: VERSION }, instructions: INSTRUCCIONES + (expuestas.some((h) => h.name === 'memoria') ? INSTRUCCIONES_MEMORIA : '') });
        else if (m.method === 'ping') ok({});
        else if (m.method === 'tools/list') {
          const tools = expuestas.map(({ name, description, inputSchema, ann }) => ({ name, description, inputSchema, annotations: ann }));
          medir('definiciones', opcion('perfil') || 'vault', JSON.stringify(tools).length + INSTRUCCIONES.length);
          ok({ tools });
        }
        else if (m.method === 'tools/call') {
          const h = expuestas.find((x) => x.name === m.params?.name);
          if (!h) err(-32602, `Herramienta desconocida: ${m.params?.name}`);
          else
            Promise.resolve()
              .then(() => {
                const a = m.params.arguments || {};
                const falta = loQueFalta(h, a);
                return falta ? ok({ content: [{ type: 'text', text: falta }], isError: true }) : Promise.resolve(h.run(a)).then((text) => ok({ content: [{ type: 'text', text: String(text) }] }));
              })
              .catch((e) => ok({ content: [{ type: 'text', text: `error: ${e.message}` }], isError: true }));
        } else if (m.method && m.method.startsWith('notifications/')) {
          /* sin respuesta */
        } else err(-32601, `Método no soportado: ${m.method}`);
      } catch (e) {
        if (m.method === 'tools/call') ok({ content: [{ type: 'text', text: `error: ${e.message}` }], isError: true });
        else err(-32603, e.message);
      }
    }
  });
}

// ───────────── CLI ─────────────
function opcion(nombre) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}
async function principal() {
  CUENTA = { clave: process.env.CLAUDE_CODE_SESSION_ID || claveSuelta(), notas: {} };
  const args = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !(i > 0 && all[i - 1].startsWith('--')));
  const [cmd, ...resto] = args;
  const out = (t) => process.stdout.write(String(t) + '\n');
  const faltan = (n, orden) => {
    if (resto.length < n) throw new Error(`Falta algo. Se escribe así: ${orden}`);
  };
  try {
    // Las respuestas nombran las herramientas como se llaman por MCP: aquí valen igual
    switch ({ crear_pagina: 'crear', agregar_a_seccion: 'agregar', reemplazar_seccion: 'reemplazar', marcar_resultado: 'marcar' }[cmd] || cmd) {
      case 'buscar':
        return out(await buscar(resto.join(' '), opcion('limite'), opcion('modo')));
      case 'seccion':
        faltan(1, 'seccion "Nota" "Título"');
        return out(seccion(resto[0], resto.slice(1).join(' ')));
      case 'esqueleto':
        return out(esqueleto(resto.join(' ')));
      case 'vecinos':
        return out(vecinos(resto.join(' '), opcion('limite')));
      case 'explorar':
        return out(explorar(resto.join(' '), opcion('profundidad')));
      case 'camino':
        faltan(2, 'camino "Nota A" "Nota B"');
        const enCodigo = () => caminoCodigo({ desde: resto[0], hasta: resto[1], repo: opcion('repo') });
        const conectada = proyectoConectado() || opcion('repo');
        const enNotas = (conectada && enCodigo()) || camino(resto[0], resto[1]);
        return out((!conectada && /^No encuentro "/.test(enNotas) && enCodigo()) || enNotas); // en una app sin conectar, igual que usos
      case 'datos':
        return out(datos({ desde: opcion('desde'), hasta: opcion('hasta'), columnas: opcion('columnas') }));
      case 'lecciones':
        return out(lecciones());
      case 'crear':
        return out(crearPagina({ clase: resto[0], titulo: resto[1], resumen: opcion('resumen'), fuentes: opcion('fuentes'), cuerpo: opcion('cuerpo') }));
      case 'agregar':
        faltan(3, 'agregar "Nota" "Sección" "texto"');
        return out(agregarASeccion(resto[0], resto[1], resto.slice(2).join(' ')));
      case 'reemplazar':
        faltan(3, 'reemplazar "Nota" "Sección" "texto"');
        return out(reemplazarSeccion(resto[0], resto[1], resto.slice(2).join(' ')));
      case 'registrar':
        return out(registrar({ tipo: resto[0], titulo: resto.slice(1).join(' '), paginas: opcion('paginas') }));
      case 'marcar':
        return out(marcarResultado({ nota: resto[0], resultado: resto[1], correccion: opcion('correccion') }));
      case 'contexto':
        return out(await contexto({ consulta: resto.join(' '), proyecto: opcion('proyecto'), alcance: opcion('alcance'), presupuesto_tokens: opcion('presupuesto'), archivo: opcion('archivo'), repo: opcion('repo') }));
      case 'imagenes':
        return out(imagenes());
      case 'describir':
        return out(describir(resto[0], resto.slice(1).join(' '), opcion('pagina')));
      case 'transcribir':
        return out(await transcribir({ audio: resto.join(' '), modelo: opcion('modelo'), idioma: opcion('idioma'), rehacer: process.argv.includes('--rehacer') }));
      case 'partes':
        return out(partes({ repo: opcion('repo') }));
      case 'usos':
        return out(usos({ funcion: resto.join(' '), repo: opcion('repo'), proyecto: opcion('proyecto'), presupuesto_tokens: opcion('presupuesto') }));
      case 'conectar':
        return out(conectar({ carpeta: resto.join(' '), proyecto: opcion('proyecto'), resumen: opcion('resumen'), stack: opcion('stack') }));
      case 'desconectar':
        return out(desconectar({ carpeta: resto.join(' ') }));
      case 'memoria': {
        const sub = sinAcentos(resto[0] || 'contexto');
        if (sub === 'contexto') return out(await contexto({ consulta: resto.slice(1).join(' '), proyecto: opcion('proyecto'), agente: opcion('agente'), alcance: opcion('alcance'), presupuesto_tokens: opcion('presupuesto'), archivo: opcion('archivo'), repo: opcion('repo') }));
        if (sub === 'mas') return out(masRecuerdos({ consulta: resto.slice(1).join(' '), proyecto: opcion('proyecto'), repo: opcion('repo'), de: opcion('de') }));
        if (sub === 'archivo') return out(memoriaArchivo({ archivo: resto.slice(1).join(' '), proyecto: opcion('proyecto'), repo: opcion('repo'), presupuesto_tokens: opcion('presupuesto') }));
        if (/^(confirmar|sirvio|fallo|olvidar)$/.test(sub)) faltan(2, `memoria ${sub} <id>`);
        if (sub === 'confirmar') return out(confirmarMemoria({ id: resto[1], agente: opcion('agente'), repo: opcion('repo') }));
        if (sub === 'sirvio' || sub === 'fallo') return out(evidenciaMemoria({ id: resto[1], motivo: resto.slice(2).join(' '), agente: opcion('agente') }, sub === 'sirvio'));
        if (sub === 'revisar') return out(porRevisar({ proyecto: opcion('proyecto') }));
        if (sub === 'ver') return out(verMemoria({ id: resto.slice(1).join(',') }));
        if (sub === 'guardar') return out(guardarMemoria({ reemplaza: opcion('reemplaza'), tipo: resto[1], texto: resto.slice(2).join(' '), proyecto: opcion('proyecto'), agente: opcion('agente'), etiquetas: opcion('etiquetas'), ejecucion: opcion('ejecucion'), archivo: opcion('archivo'), repo: opcion('repo'), evidencia: opcion('evidencia'), cuando: opcion('cuando') }));
        if (sub === 'olvidar') return out(olvidarMemoria({ id: resto[1], motivo: resto.slice(2).join(' ') }));
        if (sub === 'compactar') return out(compactarMemoria());
        return out('memoria contexto <consulta> · mas <otras palabras> · archivo <ruta> · guardar <tipo> <texto> [--cuando "cómo lo pediría alguien" --archivo ruta#función --evidencia "…"] · sirvio <id> · fallo <id> <motivo> · ver <id> · confirmar <id> · olvidar <id> <motivo> · revisar · compactar');
      }
      case 'proyecto': {
        const sub = sinAcentos(resto[0] || 'lista');
        if (sub === 'crear') return out(crearProyecto({ nombre: resto.slice(1).join(' '), resumen: opcion('resumen'), repo: opcion('repo'), stack: opcion('stack'), estado: opcion('estado') }));
        return out(await proyecto({ accion: sub, proyecto: resto.slice(1).join(' ') }));
      }
      case 'ejecucion': {
        const sub = sinAcentos(resto[0] || 'lista');
        if (sub === 'iniciar') return out(await iniciarEjecucion({ meta: resto.slice(1).join(' '), tope_usd: opcion('tope'), plazo: opcion('plazo'), agentes: opcion('agentes'), proyecto: opcion('proyecto'), presupuesto_tokens: opcion('presupuesto') }));
        if (sub === 'evento') return out(eventoEjecucion({ ejecucion: resto[1], agente: resto[2], tipo: resto[3], texto: resto.slice(4).join(' '), costo_usd: opcion('costo'), tokens_entrada: opcion('entrada'), tokens_salida: opcion('salida'), ms: opcion('ms'), estado: opcion('estado') }));
        if (sub === 'estado') return out(verEjecucion({ ejecucion: resto[1] }));
        if (sub === 'cerrar') return out(cerrarEjecucion({ ejecucion: resto[1], estado: resto[2], resumen: resto.slice(3).join(' '), resultado: opcion('resultado') }));
        if (sub === 'lista') return out(listaEjecuciones({ limite: opcion('limite') }));
        return out('ejecucion iniciar <meta> · evento <id> <agente> <tipo> <texto> · estado <id> · cerrar <id> <estado> <resumen> · lista');
      }
      case 'medicion':
        return out(medicion());
      case 'costo':
        return out(costo({ dias: opcion('dias'), carpeta: opcion('carpeta') }));
      case 'gancho': {
        const g = await gancho();
        return g ? out(g) : undefined;
      }
      case 'estado':
        return out(estado());
      case 'mcp':
        return servidorMcp();
      default:
        out(
          `boveda ${VERSION} — consulta y edita el vault gastando pocos tokens.\n` +
            'Leer: lecciones · buscar <consulta> · seccion <nota> <título> · esqueleto <nota> · vecinos <nota> · explorar <nota> [--profundidad 2] · camino <nota> <nota> · datos [--desde --hasta --columnas]\n' +
            'Escribir: crear <clase> <título> --resumen "…" [--fuentes a,b --cuerpo "…"] (wiki) · agregar <nota> <sección> <texto> · reemplazar <nota> <sección> <texto> · registrar <tipo> <título> [--paginas a,b] · marcar <nota> <util|sin_salida|corregida> (agregar y reemplazar sirven en 13 Wiki y 14 Proyectos)\n' +
            'Tu app: conectar <carpeta> [--proyecto --resumen] · desconectar <carpeta> · contexto <tarea> [--presupuesto 900] (dentro de la carpeta conectada)\n' +
            'Código de tu app: contexto <qué hace> --alcance codigo · usos <archivo#función> · camino <función> <función> · partes\n' +
            'Proyectos y agentes: proyecto lista|ver <nombre>|crear <nombre> [--resumen --repo --stack a,b] · memoria contexto <consulta> [--proyecto --presupuesto 600] · memoria mas <sinónimos> · memoria guardar <tipo> <texto> [--cuando "cómo lo pediría alguien" --archivo ruta#función --reemplaza <id> --proyecto --agente] · memoria ver <id> · memoria archivo <ruta> · memoria sirvio <id> · memoria fallo <id> <motivo> · memoria confirmar <id> · memoria olvidar <id> · memoria revisar · memoria compactar\n' +
            'Ejecuciones: ejecucion iniciar <meta> [--tope 10 --plazo 07:40 --proyecto] · evento <id> <agente> <tipo> <texto> [--costo --entrada --salida --ms] · estado <id> · cerrar <id> <hecha|fallida|cancelada|detenida> <resumen> · lista\n' +
            'Imágenes, audio y PDF escaneados: imagenes · describir <imagen|pdf> <texto> [--pagina 3] · transcribir <audio|pdf> [--idioma es]\n' +
            'Otros: medicion · costo [--dias 30 --carpeta <ruta>] · estado · mcp [--perfil vault|proyectos|agente|orquestador|todo] [--herramientas a,b]'
        );
    }
  } catch (e) {
    out(`error: ${e.message}`);
    process.exitCode = 1;
  }
}
if (require.main === module) principal();
module.exports = { principal, gruposCodigo, textoPdf, textoDocumento, usos, usosDe, definiciones, definicionesLocales, mapaCodigo, conectar, desconectar, buscarCodigo, simbolosDe, bloqueCodigo, resumirMedicion, usoDe, equivalentes, costo, nivelUrl, buscar, seccion, esqueleto, vecinos, explorar, camino, datos, lecciones, crearPagina, agregarASeccion, reemplazarSeccion, registrar, marcarResultado, medicion, estado, cargarIndice, tokens, contexto, guardarMemoria, olvidarMemoria, compactarMemoria, puntuarRecuerdos, iniciarEjecucion, eventoEjecucion, verEjecucion, cerrarEjecucion, listaEjecuciones, crearProyecto, listaProyectos, proyecto, memoria, ejecucion };
