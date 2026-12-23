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

const VERSION = '1.7.0';
const CACHE_VERSION = 8;
const MAX_SALIDA = 6000; // caracteres por respuesta: el presupuesto duro
const MAX_SECCION = 4000;
const MAX_BYTES_NOTA = 400000;
const SIEMPRE_FUERA = ['node_modules']; // y toda carpeta oculta (.git, .obsidian, .trash…)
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
function listarNotas(sirve = (n) => /\.(md|pdf)$/i.test(n), reglas = reglasIgnorar()) {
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
  const m = txt.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const fm = {};
  if (!m) return { fm, cuerpo: txt, lineasFm: 0 };
  let clave = null;
  for (const l of m[1].split(/\r?\n/)) {
    const kv = l.match(/^([A-Za-zÀ-ÿ0-9_-]+):\s*(.*)$/);
    if (kv) {
      clave = kv[1];
      const v = kv[2].trim().replace(/^["']|["']$/g, '');
      fm[clave] = v === '' ? [] : v;
    } else if (clave && /^\s*-\s+/.test(l)) {
      if (!Array.isArray(fm[clave])) fm[clave] = fm[clave] ? [fm[clave]] : [];
      fm[clave].push(l.replace(/^\s*-\s+/, '').trim().replace(/^["']|["']$/g, ''));
    }
  }
  return { fm, cuerpo: txt.slice(m[0].length), lineasFm: m[0].split('\n').length - 1 };
}
function esPrivada(fm) {
  const p = String(Array.isArray(fm.privado) ? fm.privado[0] : fm.privado || '').toLowerCase();
  const tags = (Array.isArray(fm.tags) ? fm.tags : [fm.tags]).map((t) => String(t || '').toLowerCase());
  return p === 'true' || p === 'sí' || p === 'si' || tags.includes('privado');
}
/** Limpia lo que no es contenido: bloques de código de paneles, comentarios, widgets y HTML. */
function limpiarLinea(l) {
  return l
    .replace(/`(?:INPUT|BUTTON|VIEW)\[[^\]]*\][^`]*`/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/!\[\[[^\]]*\]\]/g, '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .trim();
}
/** [texto](carpeta/archivo.pdf): los enlaces a PDF que no usan corchetes dobles. */
function pdfEnlazados(txt) {
  return [...txt.matchAll(/\]\(<?([^)>#\n]+\.pdf)(?:#[^)]*)?>?\)/gi)].map((m) => {
    let r = m[1];
    try {
      r = decodeURIComponent(r);
    } catch (e) {
      /* un % suelto en el nombre */
    }
    return r.split('/').pop();
  });
}
function analizar(rel) {
  const abs = path.join(RAIZ, rel);
  const st = fs.statSync(abs);
  if (/\.pdf$/i.test(rel)) return analizarPdf(rel, st);
  if (st.size > MAX_BYTES_NOTA) return { rel, bytes: st.size, mtime: st.mtimeMs, fm: {}, secciones: [], enlaces: [], omitida: 'muy grande' };
  const txt = fs.readFileSync(abs, 'utf8');
  const { fm, cuerpo, lineasFm } = frontmatter(txt);
  const base = path.basename(rel, '.md');
  const carpeta = path.basename(path.dirname(rel)).replace(/^\d+ /, ''); // "mis apuntes de Redes": el ramo suele ser la carpeta
  const enlaces = [...new Set([...[...txt.matchAll(/\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g)].map((m) => m[1].trim().split('/').pop()), ...pdfEnlazados(txt)])];
  const uno = (v) => (Array.isArray(v) ? v.join(', ') : String(v ?? '')).trim(); // "resumen: """ llega como lista vacía
  const lista = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(x).replace(/^\[\[|\]\]$/g, '').split('|')[0].trim()).filter(Boolean);
  const nota = {
    rel,
    bytes: st.size,
    mtime: st.mtimeMs,
    fm: { tipo: uno(fm.tipo), clase: uno(fm.clase), padre: lista(fm.padre)[0] || '', estado: uno(fm.estado), meta: uno(fm.meta), proyecto: lista(fm.proyecto)[0] || '', repo: uno(fm.repo), stack: uno(fm.stack), inicio: uno(fm.inicio), gasto_usd: uno(fm.gasto_usd), resumen: uno(fm.resumen), revisado: uno(fm.revisado), tags: uno(fm.tags), resultado: uno(fm.resultado), correccion: uno(fm.correccion), actualizado: uno(fm.actualizado), fuentes: lista(fm.fuentes) },
    privada: esPrivada(fm),
    enlaces,
    secciones: [],
  };
  if (nota.privada) return nota;
  const lineas = cuerpo.split(/\r?\n/);
  let actual = { titulo: base, nivel: 0, linea: lineasFm + 1, texto: [] };
  const pila = [];
  let codigo = false;
  let comentario = false;
  const cerrar = () => {
    const texto = actual.texto.join('\n').trim();
    // Las palabras ya procesadas quedan en la caché: una consulta no vuelve a tokenizar el vault
    if (texto.length >= 15 || actual.nivel > 0)
      nota.secciones.push({ titulo: actual.titulo, linea: actual.linea, texto: texto.slice(0, 8000), k: tokens(texto).join(' '), kt: tokens(`${base} ${carpeta} ${actual.titulo} ${actual.titulo} ${uno(fm.resumen)}`).join(' ') });
  };
  lineas.forEach((l, i) => {
    if (/^\s*```/.test(l)) {
      codigo = !codigo;
      return;
    }
    if (codigo) return;
    if ((l.match(/%%/g) || []).length % 2 === 1) {
      comentario = !comentario;
      return;
    }
    if (comentario || /^%%.*%%$/.test(l.trim())) return;
    const h = l.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      cerrar();
      const nivel = h[1].length;
      while (pila.length && pila[pila.length - 1].nivel >= nivel) pila.pop();
      pila.push({ nivel, titulo: limpiarLinea(h[2]) });
      actual = { titulo: pila.map((p) => p.titulo).join(' > '), nivel, linea: lineasFm + i + 1, texto: [] };
      return;
    }
    const c = limpiarLinea(l);
    if (c && c !== '-' && c !== '---' && !/^-\s*\[ \]\s*$/.test(c)) actual.texto.push(c);
  });
  cerrar();
  nota.secciones = nota.secciones.filter((s) => s.texto.length >= 15);
  return nota;
}

// ───────────── PDF: su texto, página por página, sin programas aparte ni modelos ─────────────
const MAX_PDF = 60e6;
const MAX_TEXTO_PDF = 3e6;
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
/** Texto de cada página de un PDF. Lanza un error si está cifrado o no se entiende. */
function textoPdf(buf) {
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
  const bajar = (ref, res, nivel) => {
    if (nivel > 40 || paginas.length > 3000) return;
    if (ref instanceof Ref) {
      if (vistos.has(ref.n)) return;
      vistos.add(ref.n);
    }
    const p = de(ref);
    if (!p || typeof p !== 'object') return;
    const r = de(p.Resources) || res;
    if (p.Kids) for (const k of de(p.Kids) || []) bajar(k, r, nivel + 1);
    else paginas.push({ p, r });
  };
  const cat = de(trailer.Root) || [...objs.values()].map((o) => o.v).find((v) => tipo(v) === 'Catalog');
  if (cat) bajar(cat.Pages, null, 0);
  if (!paginas.length) for (const o of objs.values()) if (tipo(o.v) === 'Page') paginas.push({ p: o.v, r: de(o.v.Resources) });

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
          }
          break;
        }
        default:
      }
      pila = [];
    }
  };
  let total = 0;
  return paginas.map(({ p, r }) => {
    if (total > MAX_TEXTO_PDF) return '';
    const est = { out: [], x: 0, y: null };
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
    const t = est.out
      .join('')
      .replace(/[\u0000-\u0008\u000b-\u001f\ufffd]/g, '')
      .replace(/([\p{L}])[ ]?([´`¨˜ˆ])[ ]?(?=[\p{L}])/gu, '$1$2')
      .replace(/([\p{Ll}])-\n([\p{Ll}])/gu, '$1$2')
      .replace(/[ \t]+/g, ' ')
      .replace(/ ?\n ?/g, '\n')
      .replace(/\n{2,}/g, '\n')
      .trim()
      .normalize('NFC');
    total += t.length;
    return t;
  });
}

/** Un PDF entra al índice como una nota: una sección por página, y la "línea" es la página. */
function analizarPdf(rel, st) {
  const nota = { rel, bytes: st.size, mtime: st.mtimeMs, pdf: true, largo: 0, fm: { tipo: '', clase: 'PDF', resumen: '', fuentes: [] }, privada: false, enlaces: [], secciones: [] };
  if (st.size > MAX_PDF) return { ...nota, omitida: 'muy grande' };
  let paginas;
  try {
    paginas = textoPdf(fs.readFileSync(path.join(RAIZ, rel)));
  } catch (e) {
    return { ...nota, omitida: e.message };
  }
  const nombre = `${path.basename(rel, path.extname(rel))} ${path.basename(path.dirname(rel)).replace(/^\d+ /, '')}`;
  paginas.forEach((t, i) => {
    nota.largo += Buffer.byteLength(t);
    if (t.length >= 15) nota.secciones.push({ titulo: `Página ${i + 1}`, linea: i + 1, texto: t.slice(0, 8000), k: tokens(t).join(' '), kt: tokens(nombre).join(' ') });
  });
  if (!nota.secciones.length) nota.omitida = 'no tiene texto: parece escaneado';
  return nota;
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
  for (const rel of rutas) {
    let st;
    try {
      st = fs.statSync(path.join(RAIZ, rel));
    } catch (e) {
      continue;
    }
    const prev = cache.notas[rel];
    if (prev && prev.mtime === st.mtimeMs && prev.bytes === st.size) continue;
    try {
      cache.notas[rel] = analizar(rel);
      cambios++;
    } catch (e) {
      delete cache.notas[rel];
    }
  }
  for (const rel of Object.keys(cache.notas)) if (!vivas.has(rel)) (delete cache.notas[rel], cambios++);
  if (cambios) {
    try {
      fs.writeFileSync(CACHE, JSON.stringify(cache));
    } catch (e) {
      /* solo lectura: se trabaja en memoria */
    }
  }
  MEMO = cache;
  // Un PDF que cuelga de una nota privada es tan privado como ella
  const deNotaPrivada = new Set(Object.values(cache.notas).filter((n) => n.privada).flatMap((n) => n.enlaces.map(sinAcentos)));
  const notas = Object.values(cache.notas).map((n) => (n.pdf && deNotaPrivada.has(sinAcentos(path.basename(n.rel))) ? { ...n, privada: true, secciones: [] } : n));
  const porNombre = new Map();
  for (const n of notas) {
    const k = sinAcentos(path.basename(n.rel, '.md'));
    if (!porNombre.has(k)) porNombre.set(k, n);
  }
  if (cambios) STAMP++;
  return { notas, porNombre, cambios, stamp: STAMP };
}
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
function buscarNota(idx, ref) {
  const r = String(ref || '').trim().replace(/^\[\[|\]\]$/g, '').replace(/\\/g, '/');
  const exacta = idx.notas.find((n) => n.rel === r || n.rel === r + '.md');
  if (exacta) return exacta;
  const porNombre = idx.porNombre.get(sinAcentos(path.basename(r, '.md'))) || idx.porNombre.get(sinAcentos(`${path.basename(r)}.pdf`));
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
    const agregar = (s, toks) => {
      const id = docs.length;
      docs.push({ n, s, largo: toks.length });
      const tf = new Map();
      for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      for (const [t, f] of tf) (post.get(t) || post.set(t, []).get(t)).push(id, f);
    };
    // BM25 por sección, con más peso al título de la nota, al título de la sección y al resumen
    for (const s of n.secciones) {
      const t = s.k !== undefined ? (s.k ? s.k.split(' ') : []) : tokens(s.texto);
      const extra = s.kt !== undefined ? (s.kt ? s.kt.split(' ') : []) : tokens(`${nombre} ${s.titulo} ${s.titulo} ${n.fm.resumen || ''}`);
      agregar(s, t.concat(extra, extra));
    }
    // Una nota sin texto propio (solo paneles, o recién creada) igual se encuentra por su nombre y resumen
    if (!n.secciones.length) {
      const t = tokens(`${nombre} ${nombre} ${n.fm.resumen} ${n.fm.tags} ${n.fm.clase}`);
      if (t.length) agregar({ titulo: nombre, linea: 1, texto: n.fm.resumen || `(nota sin texto propio${n.fm.clase ? `, ${n.fm.clase}` : ''})` }, t);
    }
  }
  const prom = docs.reduce((a, d) => a + d.largo, 0) / (docs.length || 1);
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
function mejorLinea(texto, idfs) {
  const partes = texto.split(/\n|(?<=[.!?;])\s+/).map((x) => x.trim()).filter(Boolean);
  let mejor = 0;
  let peso = -1;
  partes.forEach((l, i) => {
    let x = 0;
    for (const t of new Set(tokens(l))) x += idfs.get(t) || 0;
    if (x > peso) (peso = x), (mejor = i);
  });
  let frag = partes[mejor] || '';
  let fin = mejor + 1;
  while (fin < partes.length && frag.length + partes[fin].length < 260) frag += ` ${partes[fin++]}`;
  if (frag.length > 300) {
    // una sola línea muy larga: la ventana se centra en la primera palabra buscada
    const low = sinAcentos(frag);
    const pos = Math.max(0, Math.min(...[...idfs.keys()].map((t) => low.indexOf(t)).filter((i) => i > -1).concat(frag.length)) - 60);
    const ini = pos >= frag.length - 60 ? 0 : pos;
    frag = `${ini ? '…' : ''}${frag.slice(ini, ini + 280).trim()}…`;
  } else frag = `${mejor ? '…' : ''}${frag}${fin < partes.length ? '…' : ''}`;
  return { linea: partes[mejor] || '', peso: Math.max(0, peso), fragmento: frag };
}
async function buscar(consulta, limite = 8, modo = 'auto') {
  const idx = cargarIndice();
  const q = [...new Set(tokens(consulta))];
  if (!q.length) return 'Escribe palabras con contenido (no solo artículos o preposiciones).';
  limite = Math.max(1, Math.min(Number(limite) || 8, 20));
  const { docs, post, prom } = invertido(idx);
  if (!docs.length) return 'El vault no tiene notas indexables.';
  const sim = modo === 'palabras' ? null : await similitudes(consulta);
  const N = docs.length;
  const k1 = 1.2;
  const b = 0.75;
  const acum = new Map(); // id de sección → { sc, palabras }
  for (const t of q) {
    const lista = post.get(t);
    if (!lista) continue;
    const df = lista.length / 2;
    const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
    for (let i = 0; i < lista.length; i += 2) {
      const d = docs[lista[i]];
      const f = lista[i + 1];
      const a = acum.get(lista[i]) || { sc: 0, palabras: 0 };
      a.sc += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.largo) / prom));
      a.palabras++;
      acum.set(lista[i], a);
    }
  }
  const puntuados = [];
  for (const [id, a] of acum) {
    const d = docs[id];
    let sc = a.sc * (1 + 0.15 * (a.palabras - 1)); // premia que estén varias palabras de la consulta
    if (d.n.fm.tipo === 'wiki') sc *= 1.1; // la wiki ya está destilada
    puntuados.push({ d, sc });
  }
  puntuados.sort((a, b2) => b2.sc - a.sc);
  // BM25 castiga a las secciones largas: una lista de 50 decisiones quedaba bajo secciones cortas que solo comparten el título.
  // Por eso la mejor línea también puntúa por sí sola, y más si reúne varias palabras.
  const idfs = new Map(q.map((t) => [t, Math.log(1 + (N - (post.get(t)?.length || 0) / 2 + 0.5) / ((post.get(t)?.length || 0) / 2 + 0.5))]));
  const pesoTotal = [...idfs.values()].reduce((x, y) => x + y, 0) || 1;
  for (const p of puntuados.slice(0, 200)) {
    p.mejor = mejorLinea(p.d.s.texto, idfs);
    p.sc = (p.sc + p.mejor.peso) * (1 + p.mejor.peso / pesoTotal) * (DEL_VAULT.test(p.d.n.rel) ? 0.3 : 1);
  }
  puntuados.sort((a, b2) => b2.sc - a.sc);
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
    p.mejor = p.mejor || mejorLinea(p.d.s.texto, idfs);
    const frase = p.mejor.peso ? tokens(p.mejor.linea).filter((t) => !/\d/.test(t)).join(' ') : '';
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
  const semantica = sim ? '' : ' (Búsqueda solo por palabras: la de significado no está disponible ahora.)';
  if (!elegidos.length) {
    const nada = `Sin resultados para "${consulta}". Prueba con sinónimos o menos palabras.${semantica}`;
    medir('buscar', consulta, nada.length); // también costó, y no ahorró nada
    return nada;
  }
  const L = [`${elegidos.length} sección(es) de ${idx.notas.length} notas, por ${sim ? 'palabras y significado' : 'palabras'}. Léelas con \`seccion\` si el fragmento no basta.`];
  for (const p of elegidos) {
    const { d } = p;
    const res = d.n.fm.resumen ? ` — ${d.n.fm.resumen}` : '';
    L.push(`■ ${d.n.rel}${d.n.pdf ? '' : `:${d.s.linea}`} · ${d.s.titulo}${res}`, `  ${p.mejor.fragmento}${p.repite ? ` (${p.repite} más con la misma frase)` : ''}`);
  }
  // Decir qué falta evita la peor respuesta: "no está en tus notas" cuando la nota lo llama de otra forma
  const palabras = [...new Set(String(consulta).toLowerCase().normalize('NFC').split(/[^\p{L}\p{N}+#]+/u))].filter((w) => tokens(w).length);
  const ausentes = palabras.filter((w) => !post.has(tokens(w)[0]));
  const junta = Math.max(
    ...elegidos.map((p) => {
      const suyas = new Set(tokens(`${p.d.n.rel} ${p.d.s.titulo} ${p.d.s.texto}`));
      return q.filter((t) => suyas.has(t)).length;
    })
  );
  if (ausentes.length) L.push(`Ninguna nota usa: ${ausentes.join(', ')}. Si la respuesta no está arriba, busca otra vez con sinónimos o palabras más concretas (nombres, oficios, objetos) antes de decir que no existe.`);
  else if (junta < q.length) L.push('Ningún resultado reúne todas las palabras. Si la respuesta no está arriba, busca otra vez con sinónimos o palabras más concretas antes de decir que no existe.');
  const salida = recortar(L.join('\n'));
  const tocados = [...porNota.keys()];
  medir('buscar', consulta, salida.length, tocados.map((rel) => idx.notas.find((n) => n.rel === rel)).filter(Boolean));
  return salida;
}
function seccion(ref, titulo) {
  const idx = cargarIndice();
  const n = buscarNota(idx, ref);
  if (!n) return noEncuentro(idx, ref);
  if (n.privada) return `"${n.rel}" es privada: no sale de la bóveda.`;
  if (!titulo) return esqueleto(ref);
  const t = sinAcentos(titulo);
  const s = n.secciones.find((x) => sinAcentos(x.titulo) === t) || n.secciones.find((x) => sinAcentos(x.titulo).endsWith(t)) || n.secciones.find((x) => sinAcentos(x.titulo).includes(t));
  if (!s) return `${aviso(n)}"${n.rel}" no tiene una sección "${titulo}". ${n.secciones.length ? `Sus secciones:\n${n.secciones.map((x) => `- ${x.titulo} (línea ${x.linea})`).join('\n')}` : 'No tiene texto propio.'}\nPara ver qué notas contiene o enlaza, usa \`vecinos\` o \`explorar\`.`;
  const salida = recortar(`${aviso(n)}${n.rel}:${s.linea} · ${s.titulo}\n\n${s.texto}`, MAX_SECCION);
  medir('seccion', `${n.rel} > ${titulo}`, salida.length, [n]);
  return salida;
}
function esqueleto(ref) {
  const idx = cargarIndice();
  const n = buscarNota(idx, ref);
  if (!n) return noEncuentro(idx, ref);
  if (n.privada) return `"${n.rel}" es privada: no sale de la bóveda.`;
  const fm = Object.entries(n.fm)
    .filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
  const L = [`${aviso(n)}${n.rel} (${n.bytes} bytes, ~${tok(n.bytes)} tokens si la abrieras entera)`, ...fm.map((x) => `  ${x}`), 'Secciones:', ...n.secciones.map((s) => `- ${s.titulo} (línea ${s.linea}, ${s.texto.length} caracteres)`)];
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
  const privadas = new Set();
  for (const n of idx.notas) {
    if (n.pdf || n.rel === IMAGENES) continue;
    let txt = '';
    try {
      txt = fs.readFileSync(path.join(RAIZ, n.rel), 'utf8');
    } catch (e) {
      continue;
    }
    for (const m of txt.matchAll(/([^/\\[\]()|"'<>\n]+\.(?:png|jpe?g|webp|gif))/gi)) {
      let k = m[1];
      try {
        k = decodeURIComponent(k);
      } catch (e) {
        /* un % suelto */
      }
      k = sinAcentos(k.trim());
      if (n.privada) privadas.add(k);
      else (usadas.get(k) || usadas.set(k, []).get(k)).push(path.basename(n.rel, '.md'));
    }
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
  if (!faltan.length) return visibles.length ? `Las ${visibles.length} imágenes ya tienen descripción. Se encuentran con buscar.` : 'No hay imágenes que describir.';
  return `${faltan.length} imagen(es) sin describir. Abre cada una, y guarda qué muestra y el texto que contiene: describir "<imagen>" "…"\n${faltan.slice(0, 25).join('\n')}${faltan.length > 25 ? `\n(y ${faltan.length - 25} más)` : ''}`;
}
function describir(ref, texto) {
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
// ───────────── Audio y video: se transcriben una vez en este equipo y desde entonces se encuentran por texto, con el minuto ──────────
const TRANSCRIPCIONES = '13 Wiki/Transcripciones';
const ES_AUDIO = /\.(mp3|m4a|wav|ogg|opus|flac|aac|webm|mp4|mov|mkv)$/i;
const TRAMO = 120; // segundos por sección
const reloj = (s) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function audiosDelVault() {
  const rutas = listarNotas((n) => ES_AUDIO.test(n), reglasIgnorar().filter((r) => !r.startsWith('*.')));
  const privadas = new Set();
  for (const n of cargarIndice().notas.filter((x) => x.privada && !x.pdf)) {
    let txt = '';
    try {
      txt = fs.readFileSync(path.join(RAIZ, n.rel), 'utf8');
    } catch (e) {
      continue;
    }
    for (const m of txt.matchAll(/([^/\\[\]()|"'<>\n]+\.(?:mp3|m4a|wav|ogg|opus|flac|aac|webm|mp4|mov|mkv))/gi)) {
      let k = m[1];
      try {
        k = decodeURIComponent(k);
      } catch (e) {
        /* un % suelto */
      }
      privadas.add(sinAcentos(k.trim()));
    }
  }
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
  const todos = audiosDelVault();
  const r = String(audio || '').trim().replace(/^!?\[\[|\]\]$/g, '').replace(/\\/g, '/');
  const hecho = (x) => fs.existsSync(path.join(RAIZ, notaDeAudio(x)));
  if (!r) {
    const faltan = todos.filter((x) => !hecho(x));
    return faltan.length ? `${faltan.length} sin transcribir (transcribir "<archivo>"):\n${faltan.slice(0, 25).map((x) => `- ${x}`).join('\n')}${faltan.length > 25 ? `\n(y ${faltan.length - 25} más)` : ''}` : todos.length ? `Los ${todos.length} audios y videos ya están transcritos.` : 'No hay audios ni videos en el vault.';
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
/** Ubica una sección en el texto crudo: línea del título y dónde termina su cuerpo. */
function ubicarSeccion(lineas, titulo) {
  const t = sinAcentos(titulo).replace(/^#+\s*/, '').trim();
  let codigo = false;
  const titulos = [];
  lineas.forEach((l, i) => {
    if (/^\s*```/.test(l)) codigo = !codigo;
    const h = !codigo && l.match(/^(#{1,6})\s+(.*)$/);
    if (h) titulos.push({ i, nivel: h[1].length, texto: sinAcentos(limpiarLinea(h[2])) });
  });
  const ultimo = t.split('>').pop().trim();
  const h = titulos.find((x) => x.texto === ultimo) || titulos.find((x) => x.texto.includes(ultimo));
  if (!h) return null;
  const fin = titulos.find((x) => x.i > h.i && x.nivel <= h.nivel);
  return { inicio: h.i, fin: fin ? fin.i : lineas.length };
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
  return { n, abs, rel, txt: crudo.replace(/\r\n/g, '\n'), eol: /\r\n/.test(crudo) ? '\r\n' : '\n' };
}
function reemplazarSeccion(ref, titulo, texto) {
  const { n, abs, rel, txt, eol } = notaEscribible(ref);
  if (/^true$/i.test(n.fm.revisado)) return `"${rel}" la revisó la persona (revisado: true): no reemplazo su contenido. Usa \`agregar_a_seccion\` para sumar, por ejemplo bajo "Contradicciones".`;
  const lineas = txt.split(/\r?\n/);
  const s = ubicarSeccion(lineas, titulo);
  if (!s) return `"${rel}" no tiene la sección "${titulo}". Usa \`agregar_a_seccion\` para crearla.`;
  if (!respaldar(abs, rel)) return 'No pude guardar un respaldo, así que no modifiqué nada.';
  const nuevo = [...lineas.slice(0, s.inicio + 1), String(texto).replace(/\s+$/, ''), '', ...lineas.slice(s.fin)].join('\n');
  guardar(abs, conActualizado(nuevo), eol);
  medir('reemplazar_seccion', `${rel} > ${titulo}`, String(texto).length, [], { reescribir: txt.length });
  return `Listo: reemplacé "${titulo}" en ${rel}. (Respaldo guardado.)`;
}
function agregarASeccion(ref, titulo, texto) {
  const { abs, rel, txt, eol } = notaEscribible(ref);
  const lineas = txt.split(/\r?\n/);
  const s = ubicarSeccion(lineas, titulo);
  if (!respaldar(abs, rel)) return 'No pude guardar un respaldo, así que no modifiqué nada.';
  let nuevo;
  if (s) {
    let fin = s.fin;
    while (fin - 1 > s.inicio && !lineas[fin - 1].trim()) fin--;
    nuevo = [...lineas.slice(0, fin), String(texto).replace(/\s+$/, ''), ...(s.fin < lineas.length ? [''] : []), ...lineas.slice(s.fin)].join('\n');
  } else nuevo = `${txt.replace(/\s+$/, '')}\n\n## ${titulo.split('>').pop().trim()}\n${String(texto).replace(/\s+$/, '')}\n`;
  guardar(abs, conActualizado(nuevo), eol);
  medir('agregar_a_seccion', `${rel} > ${titulo}`, String(texto).length, [], { reescribir: txt.length });
  return `Listo: agregué a "${titulo}" en ${rel}${s ? '' : ' (la sección no existía y la creé al final)'}.`;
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
  const entrada = `\n## [${hoy()}] ${t.replace('edicion', 'edición')} | ${String(titulo || '').replace(/\n/g, ' ').slice(0, 120)}\n${lista.length ? `Páginas: ${lista.join(', ')}\n` : ''}`;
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
  return `Bóveda en ${RAIZ}\n${idx.notas.length} notas (${privadas} privadas) · ${idx.notas.reduce((a, n) => a + n.secciones.length, 0)} secciones · ~${tok(bytes)} tokens si se leyera todo.\nÍndice al día en ${Date.now() - t0} ms (${idx.cambios} nota(s) reprocesadas).`;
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
    const bloque = bloqueCodigo(codigo, s);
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
  const bloque = bloqueCodigo(codigo, a.s);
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
  const datos = [m.tipo, m.proyecto && m.proyecto !== pr ? m.proyecto : '', m.agente || '', String(m.ultimo || m.ts).slice(0, 10), m.refuerzos ? `×${m.refuerzos + 1}` : '', m.utiles ? `sirvió ${m.utiles}` : '', m.evidencia ? `comprobado: ${m.evidencia}` : ''].filter(Boolean);
  const falla = m.fallos ? ` ⚠ FALLÓ${m.fallos > 1 ? ` ${m.fallos} veces` : ''}: ${m.porque}.` : '';
  const marca = !est || (est.e === 'vigente' && !est.por) ? '' : est.e === 'revisar' ? ` ⚠ POR REVISAR: ${est.por}.` : ` (${est.por})`;
  return `- [${datos.join(' · ')}] ${m.texto} (${m.id}${m.anclas ? ` · ${m.anclas.map(nombreAncla).join(', ')}` : ''})${marca}${falla}`;
}
const lineaBreve = (m) => (m.texto.length < 110 ? `- ${m.texto} (${m.id})` : `- ${m.texto.slice(0, 80).replace(/\s+\S*$/, '')}… (${m.id})`);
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
  const m = recuerdos().get(String(id || '').trim());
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
/** Las funciones del repo que el mensaje nombra (`cobrar()`, Pedido.total, abrir_sesion), si no hay dudas de cuál es. */
function nombradas(raiz, texto) {
  const xs = [...new Set((texto.match(/[\w./-]+#[\w.]+|`[\w.]+(?:\(\))?`|(?<![\w/])[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+(?![\w/])|\b\w+(?=\(\))|\b[A-Za-z]+_\w+\b|\b[a-z]+[A-Z]\w*\b/g) || []).map((x) => x.replace(/[`()]/g, '')))].slice(0, 12);
  if (!xs.length) return [];
  const mapa = mapaCodigo(raiz);
  const out = new Map();
  for (const x of xs) {
    let d = definiciones(mapa, x);
    if (d.length > 1) d = d.filter((y) => texto.includes(y.f));
    if (d.length === 1) out.set(`${d[0].f}:${d[0].l}`, d[0]);
  }
  return [...out.values()].slice(0, 2);
}
/** Al escribir un mensaje en una app conectada: los recuerdos y las funciones que toca. Si nada calza bien, no dice nada. */
function ganchoPedido(e) {
  const pedido = String(e.prompt || '').slice(0, 1500);
  const dir = path.resolve(e.cwd || process.cwd());
  const nombre = proyectoConectado(dir);
  if (!nombre || /^\s*[/!#]/.test(pedido)) return '';
  const n = conceptos(pedido, true).size;
  if (n < 2) return ''; // "sigue", "dale", "ok gracias"
  const visto = leerJson(VISTO) || {};
  const clave = e.session_id || '';
  const ya = new Set(visto[clave] || []);
  const L = [];
  let aviso2 = '';
  const p = buscarProyecto(cargarIndice(), nombre);
  const pr = p && path.basename(p.rel, '.md');
  if (pr) {
    const items = [...recuerdos().values()].filter((m) => !retirado(m) && (!m.proyecto || m.proyecto === pr));
    const puntos = puntuarRecuerdos(items, pedido);
    const orden = items.map((m) => ({ m, s: puntos(m) * ((m.fallos || 0) > (m.utiles || 0) ? 0.4 : 1) })).filter((x) => x.s && x.m.van > 1).sort((a, b) => b.s - a.s);
    const xs = nuevosAntes(orden.filter((x) => x.s >= orden[0].s * 0.35).slice(0, 24).map((x) => x.m)).filter((m) => !ya.has(m.id));
    if (xs.length) L.push('Decisiones y errores anteriores que quizá toca (búsqueda por palabras: ignora lo que no venga al caso):', ...xs.slice(0, 8).map((m) => lineaRecuerdo(m, { pr })));
    if (xs.length > 8) L.push('También (enteros: `memoria ver <id> <id>`):', ...xs.slice(8).map(lineaBreve));
    for (const m of xs) ya.add(m.id);
    if (L.some((l) => l.includes('⚠ POR REVISAR'))) L.push(AVISO_REVISAR);
    // Con muchos recuerdos, el que decide puede estar escrito con otras palabras, y eso lo sabe mejor la IA que un buscador
    if (items.length > 60) aviso2 = `Hay ${items.length} recuerdos y esto es lo que calzó por palabras. Si no ves la regla exacta de lo que te piden, busca UNA vez con sinónimos y términos técnicos: \`node ${PUENTE} memoria contexto "…" --alcance memoria\`. Aplica lo que encuentres y dilo.`;
  }
  const r = repoDe(dir);
  if (r) {
    if (PIDE_PANORAMA.test(pedido)) {
      const t = partesCodigo(r.raiz, 1600);
      if (t) L.push(t);
    } else {
      const suyas = nombradas(r.raiz, pedido).filter((d) => !ya.has(`usos ${d.f}:${d.completo}`));
      for (const d of suyas) {
        L.push(usos({ funcion: `${d.f}#${nombreDe(d)}`, repo: r.raiz, proyecto: nombre, presupuesto_tokens: 300 }));
        ya.add(`usos ${d.f}:${d.completo}`);
      }
      const xs = suyas.length ? [] : buscarCodigo(r.raiz, pedido, 5).filter((c, _, t) => t[0].van > 1 && c.sc >= t[0].sc * 0.5).filter((c) => !ya.has(`${c.archivo}:${c.nombre}`));
      if (xs.length) L.push('Código que más se le parece:', ...xs.map(lineaCodigo));
      for (const c of xs) ya.add(`${c.archivo}:${c.nombre}`);
    }
  }
  if (!L.length && !aviso2) return '';
  delete visto[clave];
  visto[clave] = [...ya];
  fs.writeFileSync(VISTO, JSON.stringify(Object.fromEntries(Object.entries(visto).slice(-30))));
  const additionalContext = `${recortar(`Del vault, para este mensaje:\n${L.join('\n')}`, 3600)}${aviso2 ? `\n${aviso2}` : ''}`;
  medir('gancho', 'mensaje', additionalContext.length);
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext } });
}
/**
 * Gancho de Claude Code: cuando la IA lee o va a editar un archivo, le entrega lo que ya se sabe de él, una vez por sesión.
 * Nunca bloquea ni falla: ante cualquier problema no dice nada.
 */
async function gancho() {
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
/** Falló dos veces más de las que sirvió: deja de entregarse, pero no se borra (sale en `memoria revisar`). */
const retirado = (m) => (m.fallos || 0) - (m.utiles || 0) >= 2;
/** Qué pasó al usar un recuerdo: lo que sirve sube y lo que hace fallar baja hasta retirarse. */
function evidenciaMemoria({ id, motivo, texto, agente }, sirvio) {
  const m = recuerdos().get(String(id || '').trim());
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
function guardarMemoria({ texto, tipo, agente, etiquetas, ejecucion, proyecto, archivo, repo, evidencia, reemplaza }) {
  const t = sinAcentos(tipo || 'hecho');
  if (!TIPOS_MEMORIA.includes(t)) return `Tipo de recuerdo: ${TIPOS_MEMORIA.join(', ')}.`;
  const txt = corto(texto, 500);
  if (txt.length < 8) return 'El recuerdo está vacío o es muy corto: escribe una o dos frases que sirvan la próxima vez.';
  const ev = corto(evidencia, 120) || undefined;
  if (SECRETO.test(txt) || (ev && SECRETO.test(ev))) return 'No guardo eso: parece una clave, un token o una contraseña. Las claves van en el Llavero, no en el vault.';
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
  const viejos = listaDe(reemplaza);
  const sinEse = viejos.find((x) => !recuerdos().has(x));
  if (sinEse) return `No tengo el recuerdo "${sinEse}": no guardé nada.`;
  const k = new Set(tokens(txt));
  for (const m of viejos.length ? [] : recuerdos().values()) {
    if (m.tipo !== t || m.proyecto !== pr) continue;
    let comunes = 0;
    const suyas = new Set(tokens(`${m.texto} ${(m.etiquetas || []).join(' ')}`));
    for (const x of suyas) if (k.has(x)) comunes++;
    if (comunes / (k.size + suyas.size - comunes || 1) >= 0.8) {
      anexar(MEMORIA(), { ts: new Date().toISOString(), refuerza: m.id, agente: corto(agente, 40) || undefined, anclas });
      return `Ya lo sabía (${m.id}): lo reforcé, así pesa más la próxima vez.`;
    }
  }
  const yo = { texto: txt };
  const similares = viejos.length ? [] : [...recuerdos().values()].filter((m) => m.proyecto === pr && !retirado(m) && parecidoRecuerdos(m, yo) >= 0.5).slice(-2);
  const id = `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  anexar(MEMORIA(), { id, ts: new Date().toISOString(), tipo: t, agente: corto(agente, 40) || undefined, proyecto: pr, texto: txt, etiquetas: listaDe(etiquetas).slice(0, 8), ejecucion: ejecucion ? corto(ejecucion, 70) : undefined, evidencia: ev, anclas });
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
  const m = recuerdos().get(String(id || '').trim());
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
    const items = [...recuerdos().values()].map(({ k, ...m }) => m);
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
  `- Guarda lo que sirva otra vez, con su porqué y sin claves: \`B memoria guardar <decision|error|procedimiento> "…" --archivo ruta#función\` (\`--reemplaza <id>\` si cambia otra). Si uno sirvió o falló: \`B memoria <sirvio|fallo> <id> "motivo"\`. POR REVISAR: mira el código y \`B memoria <confirmar|olvidar> <id>\`.`,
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
  if (!excluido) L.push(`Esta carpeta todavía no usa git. Si más adelante haces git init, vuelve a conectar: así .raiz y ${AJUSTES_CLAUDE} no se suben.`);
  return `Conectado: ${r.raiz} ↔ proyecto "${nombre}".\n${L.map((l) => `- ${l}`).join('\n')}\nSi ya tenías una IA abierta ahí, reiníciala. Para deshacerlo: desconectar "${r.raiz}".`;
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
      else fs.unlinkSync(absAj);
    }
  } catch (e) {
    aviso = ` No pude limpiar ${AJUSTES_CLAUDE}: quita a mano lo que mencione ${PUENTE}.`;
  }
  if (fs.existsSync(path.join(r.raiz, PUENTE))) fs.unlinkSync(path.join(r.raiz, PUENTE));
  try {
    fs.rmdirSync(path.join(r.raiz, '.raiz')); // solo si quedó vacía
  } catch (e) {
    /* tiene algo más: se deja */
  }
  excluir(r, false);
  const x = leerRepos();
  for (const d of Object.keys(x.conectados || {})) if (mismaRuta(d, r.principal)) delete x.conectados[d];
  fs.writeFileSync(REPOS, JSON.stringify(x, null, 1));
  return `Desconectada ${r.raiz}. La nota del proyecto${nombre ? ` "${nombre}"` : ''} y sus recuerdos siguen en el vault.${aviso}`;
}

// ───────────── Mapa del código: qué función o archivo toca una tarea ─────────────
// Sin analizador por lenguaje: reconoce definiciones por su forma y sangría. Si la app tiene un grafo de Graphify, usa sus relaciones.
const EXT_CODIGO = /\.(m?[jt]sx?|cjs|cts|py|go|rs|java|kts?|cs|php|rb|swift|[ch]|cc|cpp|hpp|scala|dart|lua|vue|svelte|exs?|sh|ps1|sql|gd)$/i;
const CARPETA_AJENA = /(^|\/)(node_modules|vendor|third_party|dist|build|out|target|coverage|venv|env|__pycache__|graphify-out|\.[^/]+)\//i;
const MAX_ARCHIVOS = 8000;
const VERSION_MAPA = 2;
function archivosDeCodigo(raiz) {
  let lista = [];
  try {
    if (!fs.existsSync(path.join(raiz, '.git'))) throw new Error('sin git');
    lista = require('child_process').execFileSync('git', ['-C', raiz, 'ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8', timeout: 8000, maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] }).split('\0');
  } catch (e) {
    const ver = (d, rel, nivel) => {
      if (nivel > 12 || lista.length > MAX_ARCHIVOS * 2) return;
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
  return lista.filter((f) => EXT_CODIGO.test(f) && !/\.min\.|\.d\.ts$/i.test(f) && !CARPETA_AJENA.test(f)).slice(0, MAX_ARCHIVOS);
}
/** save, saved y saving quedan iguales; string y red no se tocan. */
function raizInglesa(t) {
  const r = t.length > 4 ? t.replace(/(ing|ed)$/, '') : t;
  return r !== t && r.length > 2 && /[aeiouy]/.test(r) ? r : t;
}
/** getUserName, get_user_name y "get user name" quedan iguales. */
const tokensCodigo = (txt) => tokens(String(txt).replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2').replace(/_/g, ' ')).map(raizInglesa);
const DEFINE = /^\s*(?:[\w@]+(?:\([^)]*\))?\s+)*?(function\*?|class|def|fn|func|fun|interface|type|struct|enum|trait|impl|module|namespace|object|record)\s+(?:\([^)]*\)\s*)?\*?([\p{L}_$][\p{L}\p{N}_$]*)/u;
const ASIGNA = /^\s*(?:export\s+(?:default\s+)?)?(?:(?:const|let|var|val|static|public|private)\s+)*(?:[\w$]+\.)*([\p{L}_$][\p{L}\p{N}_$]*)\s*(?::[^=]+)?[:=]\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[\w$]+\s*=>)/u;
const METODO = /^\s+(?:[\w<>[\],.?&*:~@]+\s+)*?[#*&]?([\p{L}_$][\p{L}\p{N}_$]*)\s*(?:<[^>]*>)?\([^;]*$/u;
const NO_ES_NOMBRE = /^(if|for|while|switch|catch|return|function|else|do|try|await|new|throw|typeof|with|using|lock|elif|except|assert|print|super|and|or|not|in|is|self|this)$/;
const DE_CLASE = /^(class|interface|struct|enum|trait|impl|module|namespace|object|record)$/;
/** Las funciones y clases de un archivo: nombre, línea, firma, palabras que contiene y a quién llama. */
function simbolosDe(txt, rel) {
  const lineas = txt.split(/\r?\n/);
  const todo = { n: '', l: 1, f: '', sang: -1, clase: true, texto: [], llama: new Set() };
  const out = [todo];
  let pila = [todo];
  let previas = []; // comentarios y decoradores justo encima de una definición: hablan de ella
  let texto = ''; // la comilla que abrió un texto de varias líneas: dentro no hay definiciones
  const abre = /\.py$/i.test(rel) ? /"""|'''/g : /\.(m?[jt]sx?|cjs|cts|vue|svelte|go)$/i.test(rel) ? /`/g : /"""/g;
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (!l.trim()) continue;
    const sang = l.match(/^\s*/)[0].replace(/\t/g, '    ').length;
    const t = l.trim();
    if (l.length > 2000) continue; // código generado
    if (!texto && !/^([})\]]|end\b)/.test(t)) while (pila.length > 1 && sang <= pila[pila.length - 1].sang) pila.pop();
    let actual = pila[pila.length - 1];
    const comentario = /^(\/\/|\/\*|\*|#(?!\[)|--|@\w|#\[)/.test(t);
    if (!texto && !comentario && actual.clase) {
      let m = l.match(DEFINE);
      let clase = false;
      let n = m && m[2];
      if (m) clase = DE_CLASE.test(m[1]);
      else if ((m = l.match(ASIGNA))) n = m[1];
      else if (actual !== todo && (m = l.match(METODO)) && !NO_ES_NOMBRE.test(m[1]) && !/^\s*(return|await|throw|new|yield)\b/.test(l) && /(\{|\(|,|:|\)|=>)\s*$/.test(t)) n = m[1];
      else if (/\.(java|cs|cc|cpp|c|h|hpp|dart)$/i.test(rel) && (m = l.match(/^[\w<>[\],.?&*:~\s]+?[\s*&](?:\w+::)?([A-Za-z_]\w*)\s*\([^;]*$/)) && !NO_ES_NOMBRE.test(m[1])) n = m[1];
      if (n && !NO_ES_NOMBRE.test(n)) {
        const padre = actual !== todo ? actual.n : '';
        const bases = clase ? lineas.slice(i, i + 15).join(' ').split(/\.py$/i.test(rel) ? /\)\s*:|:\s*(?:\s|$)/ : '{')[0].split(new RegExp(`\\b${n.replace(/\$/g, '\\$')}\\b`)).slice(1).join(' ').slice(0, 600) : '';
        actual = { bases, n: padre ? `${padre}.${n}` : n, l: i + 1, f: t.replace(/\s*[{:]\s*$/, '').slice(0, 110), sang, clase, texto: [...previas], llama: new Set() };
        out.push(actual);
        pila.push(actual);
        previas = [];
      }
    }
    if (comentario && actual.clase) previas.push(t);
    else if (previas.length) {
      if (!actual.texto.includes(previas[0])) actual.texto.push(...previas);
      previas = [];
    }
    if (!(comentario && actual.clase)) actual.texto.push(t);
    for (const c of t.matchAll(/([\p{L}_$][\p{L}\p{N}_$]*)\s*\(/gu)) if (c[1].length > 3) actual.llama.add(c[1]);
    for (const p of pila) p.fin = i + 1;
    if (texto || !comentario) for (const c of t.matchAll(abre)) texto = !texto ? c[0] : texto === c[0] ? '' : texto;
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
/** El mapa vive fuera del vault (no se sincroniza ni se sube) y solo se rehace lo que cambió. */
function mapaCodigo(raiz) {
  const dir = process.env.RAIZ_BOVEDA_DATOS ? AUX : path.join(require('os').homedir(), '.cache', 'raiz-boveda');
  const abs = path.join(dir, `.codigo-${require('crypto').createHash('sha1').update(raiz.toLowerCase()).digest('hex').slice(0, 12)}.json`);
  const guardado = leerJson(abs);
  const antes = guardado && guardado.v === VERSION_MAPA ? guardado.archivos : {};
  const archivos = {};
  let cambio = false;
  for (const f of archivosDeCodigo(raiz)) {
    let st;
    try {
      st = fs.lstatSync(path.join(raiz, f));
    } catch (e) {
      continue;
    }
    if (!st.isFile() || st.size > 600000) continue;
    const firma = `${st.size}-${Math.round(st.mtimeMs)}`;
    if (antes[f] && antes[f][0] === firma) archivos[f] = antes[f];
    else {
      cambio = true;
      archivos[f] = [firma, simbolosDe(fs.readFileSync(path.join(raiz, f), 'utf8'), f)];
    }
  }
  if (cambio || Object.keys(antes).length !== Object.keys(archivos).length) {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tmp = `${abs}.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify({ v: VERSION_MAPA, archivos }), { mode: 0o600 });
      fs.renameSync(tmp, abs);
    } catch (e) {
      /* sin caché: se rehace la próxima vez */
    }
  }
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
/** Puntúa recuerdos contra una tarea: BM25 por palabra, y su concepto cuenta algo menos que la palabra misma. */
function puntuarRecuerdos(items, consulta) {
  const q = [...conceptos(consulta, true).values()];
  const df = new Map();
  let largo = 0;
  for (const m of items) {
    if (!m.c) {
      const c = conceptos(`${m.texto} ${(m.etiquetas || []).join(' ')} ${(m.anclas || []).map(nombreAncla).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2')}`);
      m.c = new Set([...c.values()].flat());
      m.n = c.size;
    }
    largo += m.n;
    for (const t of m.c) df.set(t, (df.get(t) || 0) + 1);
  }
  const N = items.length || 1;
  const prom = largo / N || 1;
  const idf = (t) => Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
  return (m) => {
    let s = 0;
    let van = 0;
    for (const [r, ...cs] of q) {
      const x = m.c.has(r) ? idf(r) : 0.6 * Math.max(0, ...cs.filter((c) => m.c.has(c)).map(idf));
      if (x) van++;
      s += x;
    }
    m.van = van;
    return van ? (s * (1 + 0.25 * (van - 1))) / (0.6 + 0.4 * (m.n / prom)) : 0;
  };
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
  const xs = listaDe(id).slice(0, 10).map((x) => recuerdos().get(x.trim()) || x);
  if (!xs.length) return 'Di qué recuerdo: memoria ver <id>.';
  return xs.map((m) => (typeof m === 'string' ? `No tengo el recuerdo "${m}".` : lineaRecuerdo(m))).join('\n');
}
/** Las funciones que más se parecen a la tarea, con su línea, su firma y quién las usa. */
function buscarCodigo(raiz, consulta, limite = 8) {
  const q = [...new Set(tokensCodigo(consulta))];
  if (!q.length) return [];
  // Cada palabra vale por la que mejor calce: ella misma o su traducción
  const vistas = new Set(q);
  const grupos = q.map((t) => [t]);
  if (!PARECE_INGLES.test(consulta))
    for (const w of new Set(sinAcentos(consulta).split(/[^a-z0-9ñ]+/))) {
      const g = w.length > 2 && grupos.find((x) => x[0] === tokensCodigo(w)[0]);
      if (g) for (const e of enIngles(w)) if (!vistas.has(e)) vistas.add(e), g.push(e);
    }
  const docs = [];
  for (const [f, [, sims]] of Object.entries(mapaCodigo(raiz))) for (const s of sims) docs.push({ f, s, sc: 0, n: 0 });
  if (!docs.length) return [];
  const prom = docs.reduce((a, d) => a + d.s[5], 0) / docs.length || 1;
  for (const grupo of grupos) {
    const mejor = new Map();
    for (const t of grupo) {
      const aguja = ` ${t}:`;
      const con = [];
      for (const d of docs) {
        const i = d.s[3].indexOf(aguja);
        if (i > -1) con.push([d, parseInt(d.s[3].slice(i + aguja.length), 10)]);
      }
      const idf = Math.log(1 + (docs.length - con.length + 0.5) / (con.length + 0.5));
      for (const [d, tf] of con) mejor.set(d, Math.max(mejor.get(d) || 0, (idf * tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (d.s[5] / prom)))));
    }
    for (const [d, sc] of mejor) {
      d.sc += sc;
      d.n++;
    }
  }
  const depruebas = /(^|[/_.-])(tests?|spec|pruebas?|__tests__|examples?|docs)([/_.-]|$)/i;
  const pidePruebas = depruebas.test(consulta.replace(/\s+/g, '/'));
  const orden = docs
    .filter((d) => d.sc > 0)
    .map((d) => ({ ...d, sc: d.sc * (1 + 0.15 * (d.n - 1)) * (!pidePruebas && depruebas.test(d.f) ? 0.4 : 1) * (d.s[0] ? 1 : 0.6) }))
    .sort((a, b) => b.sc - a.sc);
  const elegidos = orden.filter((d) => d.sc >= orden[0].sc * 0.3).slice(0, limite);
  const cuantas = new Map();
  for (const d of docs) {
    const n = d.s[0].split('.').pop();
    if (n) cuantas.set(n, (cuantas.get(n) || 0) + 1);
  }
  const grafo2 = relacionesGraphify(raiz);
  return elegidos.map(({ f, s, sc, n: van }) => {
    const n = s[0].split('.').pop();
    let usan = grafo2 && grafo2.get(`${f}#${n}`) ? [...grafo2.get(`${f}#${n}`)] : [];
    // Un nombre repetido en varios archivos no dice a cuál llaman: mejor callar que inventar
    if (!usan.length && n.length > 3 && cuantas.get(n) === 1) usan = docs.filter((d) => d.s[4].includes(` ${n} `)).map((d) => (d.s[0] ? `${d.f}#${d.s[0]}` : d.f));
    return { archivo: f, linea: s[1], nombre: s[0], firma: s[2], usan, sc, van };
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
/** Las partes de una app: qué archivos trabajan juntos, por dónde se entra a cada parte y con cuáles habla. */
function partesCodigo(raiz, tope = 2400) {
  const deprueba = /(^|[/_.-])(tests?|specs?|pruebas?|__tests__|examples?|docs)([/_.-]|$)/i;
  const mapa = Object.entries(mapaCodigo(raiz)).filter(([f]) => !deprueba.test(f) && !/\.d\.[cm]?ts$/.test(f));
  if (mapa.length < 2) return '';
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
  // La carpeta desempata: es la intención de quien lo escribió
  const carpetas = new Map();
  for (const [f] of mapa) carpetas.set(path.posix.dirname(f), [...(carpetas.get(path.posix.dirname(f)) || []), f]);
  for (const xs of carpetas.values()) if (carpetas.size > 1) for (let i = 1; i < xs.length; i++) arista(ady, xs[i - 1], xs[i], 0.5);
  const grupos = agrupar(ady);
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
  const L = [`Partes de esta app (${mapa.length} archivos en ${datos.length - sueltos.length} grupos que se usan mucho entre sí; calculado de las llamadas):`];
  let usado = L[0].length;
  let quedan = 0;
  for (const d of datos.filter((x) => x.g.length > 1)) {
    const l = `- ${nombre(d)} (${d.g.length} archivos): ${d.centro.slice(1, 5).join(', ')}${d.g.length > 5 ? '…' : ''}${d.claves.length ? ` · se entra por ${d.claves.join(', ')}` : ''}${d.con.length ? ` · habla con ${d.con.map((j) => nombre(datos[j])).join(', ')}` : ''}`;
    if (usado + l.length > tope) quedan++;
    else L.push(l), (usado += l.length + 1);
  }
  if (quedan || sueltos.length) L.push(`(${[quedan && `${quedan} grupos más`, sueltos.length && `${sueltos.length} archivos sueltos`].filter(Boolean).join(' y ')})`);
  return L.join('\n');
}
/** Los temas del vault según sus enlaces, y notas del mismo grupo que se parecen. No escribe ni crea enlaces. */
function partesNotas(tope = 2400) {
  const idx = cargarIndice();
  const notas = idx.notas.filter((n) => !n.privada && !n.pdf && !DE_RAIZ_SUELTAS.test(n.rel));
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
const COMUNES = new Set('get set add pop put run open close read write join split update keys values items append extend insert remove delete copy clear index count find sort push map filter reduce format replace strip start stop send next call apply bind then test match search exec print log error info debug warn init main name size length has is equals tostring hashcode string'.split(' '));
/** Las clases de las que hereda cada clase del repo, según su primera línea. */
function herencias(mapa) {
  const h = new Map();
  for (const [f, [, sims]] of Object.entries(mapa)) for (const s of sims) {
    const m = s[2].match(/\b(?:class|interface|struct|trait|object|record|enum)\s+([\p{L}_$][\p{L}\p{N}_$]*)(.*)$/u) || (/\.go$/.test(f) && s[2].match(/^type\s+(\w+)()/));
    if (!m) continue;
    const bases = /\.py$/.test(f) ? (s[6].match(/\(([^]*)$/) || [, ''])[1].replace(/\w+\s*=\s*\S+/g, '') : (s[6].match(/(?:extends|implements|:|<(?=\s))(.*)$/) || [, ''])[1];
    const previas = h.get(m[1]) || new Set();
    for (const b of bases.replace(/\[[^\]]*\]?|<[^>]*>?/g, ' ').match(/[\p{L}_$][\p{L}\p{N}_$.]*/gu) || []) previas.add(b.split('.').pop());
    h.set(m[1], previas);
  }
  return h;
}
function ancestros(h, c) {
  const vistos = new Set([c]);
  const cola = [c];
  while (cola.length) for (const b of h.get(cola.pop()) || []) if (!vistos.has(b)) vistos.add(b), cola.push(b);
  return vistos;
}
/** "login", "Sesion.login" o "src/auth.js#Sesion.login" → sus definiciones. */
function definiciones(mapa, ref) {
  const [a, b] = String(ref).trim().replace(/\\/g, '/').replace(/\(.*$/, '').split('#');
  const archivo = b ? a : '';
  const partes = (b || a).split(/\.|::/).filter(Boolean);
  const n = partes[partes.length - 1];
  const out = [];
  for (const [f, [, sims]] of Object.entries(mapa)) {
    if (archivo && f !== archivo && !f.endsWith(`/${archivo}`)) continue;
    for (const s of sims) {
      const p = s[0].split('.');
      if (p[p.length - 1] === n && (partes.length < 2 || p[p.length - 2] === partes[partes.length - 2] || new RegExp(`\\(\\s*\\w*\\s*\\*?${partes[partes.length - 2]}\\b`).test(s[2]))) out.push({ f, n, l: s[1], completo: s[0], firma: s[2], clase: /\.go$/.test(f) ? (s[2].match(/^func\s*\(\s*\w*\s*\*?(\w+)/) || [])[1] || '' : p.length > 1 ? p[p.length - 2] : '', esClase: /\b(class|struct|interface|enum|trait|record)\s|^type\s/.test(s[2].split(n)[0]) });
    }
  }
  // Con el archivo delante, el nombre completo manda: envolver no es Progreso.envolver
  const exactas = archivo ? out.filter((d) => d.completo === (b || a)) : [];
  return exactas.length === 1 ? exactas : out;
}
/** Cada línea que usa la definición: `seguro` si el código lo deja claro, si no, posible. Lo que apunta claramente a otra se descarta. */
function usosDe(raiz, def, mapa = mapaCodigo(raiz), ctx = {}) {
  const todas = definiciones(mapa, def.n);
  const h = ctx.h || (ctx.h = herencias(mapa));
  const textos = ctx.textos || (ctx.textos = new Map());
  const familia = (c) => c && def.clase && (c === def.clase || ancestros(h, c).has(def.clase));
  /** ¿Un objeto de la clase c llega a ESTA definición, o a otra más cercana que la reemplaza? */
  const llega = (c) => {
    if (!c) return null;
    if (c === def.clase) return true;
    const orden = [];
    const cola = [c];
    while (cola.length) {
      const x = cola.shift();
      if (orden.includes(x)) continue;
      orden.push(x);
      cola.push(...(h.get(x) || []));
    }
    const primera = orden.find((x) => todas.some((d) => d.clase === x));
    if (primera) return primera === def.clase;
    return h.has(c) && ![...orden].some((x) => !h.has(x) && x !== 'object') ? false : null;
  };
  const n = def.n.replace(/\$/g, '\\$');
  const re = new RegExp(`(^|[^\\p{L}\\p{N}_$])((?:[\\p{L}\\p{N}_$\\])]+(?:\\([^()]*\\))?\\s*(?:\\?\\.|\\.|->|::)\\s*)?)(${n})\\)?\\s*(?:<[\\w<>, ?]*>)?\\(`, 'gu');
  const modulo = path.posix.basename(def.f).replace(/\.[^.]+$/, '');
  const paquete = /^(__init__|index|mod)$/.test(modulo) ? path.posix.basename(path.posix.dirname(def.f)) : modulo;
  const ext = path.posix.extname(def.f);
  const parientes = /\.(m?[jt]sx?|cjs|cts|vue|svelte)$/i.test(ext) ? /\.(m?[jt]sx?|cjs|cts|vue|svelte)$/i : new RegExp(`\\${ext}$`, 'i');
  const leer = (f) => {
    if (!textos.has(f)) {
      try {
        textos.set(f, fs.readFileSync(path.join(raiz, f), 'utf8'));
      } catch (e) {
        textos.set(f, '');
      }
    }
    return textos.get(f);
  };
  // Un paquete que reexporta la función también le da nombre: util.avisar(…) aunque viva en util/avisos.py
  const paquetes = new Set([paquete]);
  if (!def.clase)
    for (const f of Object.keys(mapa)) {
      if (!/(^|\/)(__init__|index|mod)\.\w+$/.test(f)) continue;
      const t = leer(f);
      if (new RegExp(`(?:import|export|from)\\b[^;]*?\\b${n}\\b`, 'u').test(t.replace(/\([^)]*\)/g, (x) => x.replace(/\s+/g, ' '))) || new RegExp(`from\\s+\\S*\\b${modulo}\\s+import\\s+\\*|export\\s+\\*\\s+from\\s+\\S*\\b${modulo}\\b`).test(t)) paquetes.add(path.posix.basename(path.posix.dirname(f)));
    }
  const usos = [];
  for (const [f, [, sims]] of Object.entries(mapa)) {
    if (!parientes.test(f)) continue;
    const txt = leer(f);
    if (!txt.includes(def.n)) continue;
    const lineas = txt.split(/\r?\n/);
    const orden = sims.filter((s) => s[0]).sort((a, b) => a[1] - b[1]);
    const mismoPaquete = f === def.f || (/\.(go|java|kt|cs)$/.test(f) && path.posix.dirname(f) === path.posix.dirname(def.f));
    const importa = new RegExp(`(?:import|require|use|from|export)[^;]*?\\b${n}\\b`, 'u').test(txt.replace(/\([^)]*\)/g, (x) => x.replace(/\s+/g, ' ')));
    const propia = todas.some((d) => d.f === f && !d.clase && !(d.f === def.f && d.l === def.l));
    let enTexto = false;
    let bloque = false;
    for (let i = 0; i < lineas.length; i++) {
      const l = lineas[i];
      const t = l.trim();
      const comillas = (l.match(/"""|'''/g) || []).length;
      const estaba = enTexto;
      if (/\.py$/.test(f) && comillas % 2) enTexto = !enTexto;
      if (!/\.py$/.test(f)) {
        if (bloque) {
          if (t.includes('*/')) bloque = false;
          continue;
        }
        if (t.startsWith('/*') && !t.includes('*/')) {
          bloque = true;
          continue;
        }
      }
      if (estaba || !l.includes(def.n) || /^(\/\/|\*|\/\*|#(?!\[)|""")/.test(t)) continue;
      const aqui = orden.filter((s) => s[1] <= i + 1 && s[7] >= i + 1).pop();
      const partes = aqui ? aqui[0].split('.') : [];
      const claseAqui = /\.go$/.test(f) ? ((aqui && aqui[2].match(/^func\s*\(\s*\w*\s*\*?(\w+)/)) || [])[1] : partes.length > 1 ? partes[partes.length - 2] : h.has(partes[0]) ? partes[0] : '';
      let mejor = null;
      const anotar = (x) => { if (mejor !== true) mejor = x; };
      if (def.esClase && new RegExp(`\\b(class|extends|implements|struct)\\b.*\\b${n}\\b`, 'u').test(l) && !(f === def.f && i + 1 === def.l)) anotar(true);
      const codigo = l.replace(/\s(\/\/|#)\s.*$/, '');
      for (const m of codigo.matchAll(re)) {
        const antes = codigo.slice(0, m.index + m[1].length);
        if (!m[2] && todas.some((d) => d.f === f && d.l === i + 1)) continue; // la definición misma
        if (!m[2] && /\b(def|function\*?|fn|func|fun|class|interface|struct)\s*$/.test(antes)) continue;
        if (!m[2] && /^\s*(?:(?:public|private|protected|static|final|abstract|async|override|synchronized|default)\s+)+[\w<>[\], ?]*\s*$/.test(antes)) continue;
        const rec = m[2].replace(/\s*(\?\.|\.|->|::)\s*$/, '');
        if (!rec && /(\.|->|::)\s*$/.test(antes)) {
          anotar(todas.length === 1 && def.clase && !COMUNES.has(def.n.toLowerCase()) ? true : def.clase ? false : null);
          continue;
        }
        if (def.esClase) {
          anotar(!rec ? (mismoPaquete || importa || /\bnew\s+$/.test(antes) ? !propia || null : false) : rec === paquete || importa ? true : false);
          continue;
        }
        if (!rec) {
          if (def.clase) {
            // Sin objeto delante solo es un método donde el lenguaje lo permite
            if (/\.(java|kt|cs|scala|swift|cc|cpp|h|hpp|rb|dart|php)$/.test(f)) anotar(claseAqui ? llega(claseAqui) || (familia(claseAqui) ? true : null) : null);
          } else if (f === def.f || importa || (/\.go$/.test(f) && mismoPaquete)) anotar(propia && f !== def.f ? null : true);
          else if (!propia && /\.(c|cc|cpp|h|hpp|php|rb|lua|sh|ps1|gd|sql)$/.test(f)) anotar(todas.length === 1);
          else if (!propia && new RegExp(`from\\s+\\S*${paquete}\\s+import\\s+\\*`).test(txt)) anotar(true);
          continue;
        }
        if (/^(self|this|cls)$/.test(rec)) {
          const r = def.clase ? llega(claseAqui) : null;
          // Una clase base también llama a lo que sus hijas reemplazan
          if (r === true) anotar(true);
          else if (r === null && def.clase && (!claseAqui || familia(claseAqui))) anotar(false);
          continue;
        }
        if (/^super(\(.*\))?$/.test(rec)) {
          const padres = [...(h.get(claseAqui) || [])];
          if (def.clase && padres.some((p) => llega(p))) anotar(true);
          continue;
        }
        const r = rec.replace(/\(.*$/, '').replace(/[^\p{L}\p{N}_$]/gu, '');
        if (!r) {
          if (def.clase) anotar(todas.length === 1 && !COMUNES.has(def.n.toLowerCase()) ? true : false);
          continue;
        }
        if (!def.clase) {
          // modulo.funcion(…), o el alias con que se importó
          if (/\.\s*$/.test(antes) && !antes.trim().split(/[^\w.$]/).pop().split('.').filter(Boolean).every((x) => def.f.includes(x))) continue;
          const alias = paquetes.has(r) || [...paquetes].some((p) => new RegExp(`\\b${p}\\s+as\\s+${r}\\b`).test(txt)) || new RegExp(`\\b${paquete}["']?\\)?\\s*(?:as|;|$)[^\\n]*\\b${r}\\b|\\b(?:import|const|let|var)\\s+(?:\\* as )?${r}\\b[^\\n]*\\b${paquete}\\b|\\b${paquete}\\s+as\\s+${r}\\b`, 'mu').test(txt);
          if (alias || (/\.go$/.test(f) && r === path.posix.basename(path.posix.dirname(def.f)))) anotar(true);
          else if (/exports$/.test(r) && f === def.f) anotar(true);
          continue;
        }
        if (h.has(r) || r === def.clase) {
          const x = llega(r);
          if (x !== false) anotar(x === true ? true : false);
          continue;
        }
        // ¿Dice el archivo de qué clase es ese objeto? x: Clase · x = Clase(…) · Clase x · x Clase (Go)
        const ambito = aqui ? lineas.slice(aqui[1] - 1, i + 1).join('\n') : txt;
        let tipo = '';
        for (const zona of [ambito, txt]) {
          const rx = r.replace(/\$/g, '\\$');
          const m2 =
            zona.match(new RegExp(`\\b${rx}\\s*:\\s*["']?(?:[\\w.]+\\[)?(?:[\\w]+\\.)*([A-Z_]\\w*)`, 'u')) ||
            zona.match(new RegExp(`\\b${rx}\\s*:?=\\s*(?:await\\s+|new\\s+|&)*(?:[\\w]+\\.)*([A-Z]\\w*)\\s*[({]`, 'u')) ||
            (/\.(java|cs|kt|cc|cpp|h|hpp|dart)$/.test(f) && zona.match(new RegExp(`\\b([A-Z]\\w*)(?:<[^;()]*>)?\\s*[*&]?\\s+${rx}\\b`, 'u'))) ||
            (/\.go$/.test(f) && zona.match(new RegExp(`\\b${rx}\\s+\\*?(?:\\w+\\.)?([A-Z]\\w*)`, 'u')));
          if (m2) {
            tipo = m2[1];
            break;
          }
        }
        if (tipo && h.has(tipo)) {
          const x = llega(tipo);
          if (x === true) anotar(true);
          else if (x === null || ancestros(h, def.clase).has(tipo)) anotar(false);
          continue;
        }
        const parecido = def.clase.toLowerCase().endsWith(r.replace(/_/g, '').toLowerCase()) && r.length > 2;
        anotar(parecido || (todas.length === 1 && !COMUNES.has(def.n.toLowerCase())) ? true : false);
      }
      if (mejor !== null) usos.push({ archivo: f, linea: i + 1, en: aqui ? aqui[0] : '', texto: t.slice(0, 90), seguro: mejor === true });
    }
  }
  return usos;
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
  const buscarlo = (dudosos) => {
    const id = (f, l) => `${f}:${l}`;
    const visto = new Set([id(B.f, B.l)]);
    let cola = [{ d: B, sig: null }];
    for (let salto = 0; salto < 12 && cola.length && visto.size < 1500; salto++) {
      const otra = [];
      for (const nodo of cola) {
        // A un constructor se le llama con el nombre de su clase
        const ctor = /^(__init__|__new__|constructor)$/.test(nodo.d.n) && definiciones(mapa, `${nodo.d.f}#${nodo.d.clase}`).find((d) => d.esClase);
        for (const u of usosDe(r.raiz, ctor || nodo.d, mapa, ctx)) {
          if (!u.seguro && !dudosos) continue;
          if (!u.en) continue;
          const s = mapa[u.archivo][1].filter((x) => x[0] === u.en && x[1] <= u.linea).pop();
          if (!s || visto.has(id(u.archivo, s[1]))) continue;
          if (s[1] === u.linea && s[6]) continue; // heredar no es llamar
          visto.add(id(u.archivo, s[1]));
          const d = definiciones(mapa, `${u.archivo}#${u.en}`).find((x) => x.l === s[1]);
          if (!d) continue;
          const paso = { d, sig: nodo, u };
          if (d.f === A.f && (d.l === A.l || (A.esClase && d.completo.startsWith(`${A.completo}.`)))) return paso;
          otra.push(paso);
        }
      }
      cola = otra;
    }
    return null;
  };
  const paso = buscarlo(false) || buscarlo(true);
  const de = (d) => `${d.f}:${d.l} ${nombreDe(d)}`;
  if (!paso) return `No encuentro llamadas que lleven de ${de(A)} a ${de(B)}. Puede haber otra relación que las llamadas no muestran.`;
  const L = [];
  let dudas = 0;
  for (let x = paso; x; x = x.sig) {
    L.push(`${L.length ? '→ ' : ''}${de(x.d)}${x.u ? ` (llama en la línea ${x.u.linea}${x.u.seguro ? '' : ', posible'})` : ''}`);
    if (x.u && !x.u.seguro) dudas++;
  }
  return `${L.length - 1} llamada(s)${dudas ? `, ${dudas} sin confirmar` : ''}:\n${L.join('\n')}`;
}
const nombreDe = (d) => (d.clase && /\.go$/.test(d.f) ? `${d.clase}.${d.n}` : d.completo);
function usos({ funcion, repo, presupuesto_tokens, proyecto } = {}) {
  if (!String(funcion || '').trim()) return 'Di qué función: usos login, usos Sesion.login o usos src/auth.js#login.';
  const r = repoActual({ repo, proyecto: proyecto || proyectoConectado(repo ? path.resolve(repo) : undefined) });
  if (!r) return 'No sé en qué repo buscar: ejecútalo desde la carpeta de la app o pasa --repo.';
  const mapa = mapaCodigo(r.raiz);
  const defs = definiciones(mapa, funcion);
  if (!defs.length) return `No encuentro ninguna función o clase "${funcion}". Prueba con contexto "qué hace" para hallar su nombre.`;
  if (defs.length > 1) return `Hay ${defs.length} con ese nombre. Repite con una de estas:\n${defs.slice(0, 15).map((d) => `- ${d.f}#${nombreDe(d)} (línea ${d.l})`).join('\n')}${defs.length > 15 ? `\n(y ${defs.length - 15} más)` : ''}`;
  const d = defs[0];
  const xs = usosDe(r.raiz, d, mapa);
  const linea = (u) => `- ${u.archivo}:${u.linea}${u.en ? ` ${u.en}` : ''} · ${u.texto}`;
  const seguros = xs.filter((u) => u.seguro);
  const posibles = xs.filter((u) => !u.seguro);
  const tope = Math.min(3000, Math.max(100, Number(presupuesto_tokens) || 800)) * 4;
  const L = [`${d.f}:${d.l} ${d.completo}: ${seguros.length ? `${seguros.length} uso(s)` : 'ningún uso claro'}`];
  let usado = L[0].length;
  const poner = (lista, titulo) => {
    let n = 0;
    for (const u of lista) {
      const t = linea(u);
      if (usado + t.length > tope) break;
      if (!n++ && titulo) L.push(titulo);
      L.push(t);
      usado += t.length + 1;
    }
    if (n < lista.length) L.push(`(${lista.length - n} más; pide más con --presupuesto)`);
  };
  poner(seguros);
  if (posibles.length) poner(posibles, 'Posibles (el código no deja claro de qué objeto se trata):');
  return L.join('\n');
}
const lineaCodigo = (c) => `- ${c.archivo}:${c.linea}${c.nombre ? ` ${c.firma}` : ''}${c.usan.length ? ` ← la usan ${c.usan.slice(0, 3).join(', ')}${c.usan.length > 3 ? ` y ${c.usan.length - 3} más` : ''}` : ''}`;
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
  const lineasCod = repoTarea && !PIDE_PANORAMA.test(consulta) ? buscarCodigo(repoTarea.raiz, consulta, al === 'codigo' ? 20 : 8).map(lineaCodigo) : [];
  const panorama = repoTarea && PIDE_PANORAMA.test(consulta) ? partesCodigo(repoTarea.raiz, tope * 0.5) : '';
  const lineasNotas = repoTarea && al === 'todo' ? notasDeLaTarea(q) : [];
  const TITULO_COD = 'Código que más se parece a la tarea (no es todo; ábrelo desde esa línea):';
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
    for (const l of bloqueProyecto(p, Math.round(tope * (q.length ? 0.5 : conectado ? 0.75 : 0.4)), q).split('\n')) if (!ancladas.some((t) => l.includes(t))) poner(l);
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
  let lineasMem = [];
  let lineasBreves = [];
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
    // Los primeros, enteros; el resto en una línea corta, para que quepan más por los mismos tokens
    const ordenados = nuevosAntes(elegidos);
    lineasMem = ordenados.slice(0, 8).map((m) => lineaRecuerdo(m, { pr, est: estadoRecuerdo(m, aqui) }));
    lineasBreves = ordenados.slice(8).map(lineaBreve);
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
  apartado('Memoria (lo que ya se sabe):', lineasMem, lineasRun.length ? Math.round(resto * 0.6) : resto);
  apartado('Ejecuciones parecidas:', lineasRun, techo - usado);
  apartado('Más recuerdos que rozan el tema (para leer uno entero: `memoria ver <id>`):', lineasBreves, techo - usado);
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
  const sec = (t) => n.secciones.find((s) => sinAcentos(s.titulo.split('>').pop().trim()) === sinAcentos(t)); // los títulos llegan con su ruta: "Proyecto > Estado actual"
  const L = [`Proyecto ${path.basename(n.rel, '.md')} (${f.estado || 'sin estado'})${f.repo ? ` · repo: ${f.repo}` : ''}${f.stack ? ` · ${f.stack}` : ''}`];
  if (f.resumen) L.push(corto(f.resumen, 300));
  const nombre = new Set(tokens(path.basename(n.rel, '.md')));
  const buscadas = [...new Set(q)].filter((t) => !nombre.has(t));
  const sobre = n.secciones
    .flatMap((s) => s.texto.split('\n').map((l) => ({ l: l.trim(), k: new Set(tokens(l)) })))
    .map((x) => ({ ...x, sc: buscadas.filter((t) => x.k.has(t)).length }))
    .filter((x) => x.sc)
    .sort((a, b) => b.sc - a.sc)
    .slice(0, 3)
    .map((x) => corto(x.l, 220));
  if (sobre.length) L.push('Sobre tu tarea:', ...sobre);
  for (const [t, parte] of [['Estado actual', 0.4], ['Pendientes', 0.3], ['Decisiones', 0.3]]) {
    const s = sec(t);
    if (!s || !s.texto.trim()) continue;
    const lineas = s.texto.split('\n').filter((l) => l.trim());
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
      const salida = bloqueProyecto(p, 4000);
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
  if (acc === 'guardar') return guardarMemoria(a);
  if (acc === 'olvidar') return olvidarMemoria(a);
  if (acc === 'ver') return verMemoria(a);
  if (acc === 'confirmar') return confirmarMemoria(a);
  if (acc === 'sirvio') return evidenciaMemoria(a, true);
  if (acc === 'fallo') return evidenciaMemoria(a, false);
  if (acc === 'revisar') return porRevisar(a);
  if (acc === 'compactar') return compactarMemoria();
  return 'accion: contexto, ver, guardar, sirvio, fallo, confirmar u olvidar.';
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
  { name: 'buscar', ann: LECTURA, description: 'Busca en todo el vault y devuelve las secciones más relevantes con ruta:línea y un fragmento. Úsala antes de abrir notas. Incluye en la consulta sinónimos y las palabras que habría escrito la persona.', inputSchema: { type: 'object', properties: { consulta: texto('Palabras clave o pregunta'), limite: { type: 'number', description: 'Secciones a devolver (1-20, por defecto 8)' } }, required: ['consulta'] }, run: (a) => buscar(a.consulta, a.limite) },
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
  { name: 'memoria', ann: ESCRITURA, description: 'Memoria entre sesiones. contexto: lo que se sabe de una tarea, y qué código tocar (al empezar). guardar: algo breve y reutilizable; con archivo queda unido a ese código. contexto con archivo: pídelo antes de editarlo. sirvio o fallo (con motivo): cómo te fue con un recuerdo. ver, confirmar u olvidar: por id.', inputSchema: { type: 'object', properties: { accion: { type: 'string', enum: ['contexto', 'ver', 'guardar', 'sirvio', 'fallo', 'confirmar', 'olvidar'] }, consulta: { type: 'string' }, archivo: { type: 'string', description: 'src/auth.js#login' }, proyecto: { type: 'string' }, alcance: { type: 'string', enum: ['todo', 'memoria', 'ejecuciones', 'codigo'] }, presupuesto_tokens: { type: 'number' }, texto: { type: 'string' }, tipo: { type: 'string', enum: TIPOS_MEMORIA }, agente: { type: 'string' }, etiquetas: { type: 'array', items: { type: 'string' } }, ejecucion: { type: 'string' }, id: { type: 'string' }, reemplaza: { type: 'string', description: 'id superado' } }, required: ['accion'] }, run: (a) => memoria(a) },
  { name: 'proyecto', ann: ESCRITURA, description: 'Proyectos de 14 Proyectos. lista; ver: estado actual, pendientes y últimas decisiones; crear. Para escribir en uno usa agregar_a_seccion o reemplazar_seccion.', inputSchema: { type: 'object', properties: { accion: { type: 'string', enum: ['lista', 'ver', 'crear'] }, proyecto: { type: 'string' }, nombre: { type: 'string' }, resumen: { type: 'string' }, repo: { type: 'string' }, stack: { type: 'array', items: { type: 'string' } }, estado: { type: 'string', enum: ['idea', 'activo', 'pausado', 'terminado'] } }, required: ['accion'] }, run: (a) => proyecto(a) },
  { name: 'ejecucion', ann: ESCRITURA, description: 'Registro de una ejecución de varios agentes. iniciar (meta, tope_usd, plazo HH:MM, proyecto): da el id y el contexto previo. evento: anota un paso en una línea; responde DETENER si se pasó el tope o el plazo. estado, cerrar (estado, resumen), lista.', inputSchema: { type: 'object', properties: { accion: { type: 'string', enum: ['iniciar', 'evento', 'estado', 'cerrar', 'lista'] }, ejecucion: { type: 'string' }, meta: { type: 'string' }, tope_usd: { type: 'number' }, plazo: { type: 'string' }, proyecto: { type: 'string' }, agentes: { type: 'array', items: { type: 'string' } }, agente: { type: 'string' }, tipo: { type: 'string', enum: TIPOS_EVENTO }, texto: { type: 'string' }, costo_usd: { type: 'number' }, tokens_entrada: { type: 'number' }, tokens_salida: { type: 'number' }, ms: { type: 'number' }, estado: { type: 'string', description: 'cerrar: hecha | fallida | cancelada | detenida · evento agente: running | idle | done' }, resumen: { type: 'string' }, resultado: { type: 'string' } }, required: ['accion'] }, run: (a) => ejecucion(a) },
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
              .then(() => h.run(m.params.arguments || {}))
              .then((text) => ok({ content: [{ type: 'text', text: String(text) }] }))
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
  const args = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !(i > 0 && all[i - 1].startsWith('--')));
  const [cmd, ...resto] = args;
  const out = (t) => process.stdout.write(String(t) + '\n');
  try {
    switch (cmd) {
      case 'buscar':
        return out(await buscar(resto.join(' '), opcion('limite'), opcion('modo')));
      case 'seccion':
        return out(seccion(resto[0], resto.slice(1).join(' ')));
      case 'esqueleto':
        return out(esqueleto(resto.join(' ')));
      case 'vecinos':
        return out(vecinos(resto.join(' '), opcion('limite')));
      case 'explorar':
        return out(explorar(resto.join(' '), opcion('profundidad')));
      case 'camino':
        return out(((proyectoConectado() || opcion('repo')) && caminoCodigo({ desde: resto[0], hasta: resto[1], repo: opcion('repo') })) || camino(resto[0], resto[1]));
      case 'datos':
        return out(datos({ desde: opcion('desde'), hasta: opcion('hasta'), columnas: opcion('columnas') }));
      case 'lecciones':
        return out(lecciones());
      case 'crear':
        return out(crearPagina({ clase: resto[0], titulo: resto[1], resumen: opcion('resumen'), fuentes: opcion('fuentes'), cuerpo: opcion('cuerpo') }));
      case 'agregar':
        return out(agregarASeccion(resto[0], resto[1], resto.slice(2).join(' ')));
      case 'reemplazar':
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
        return out(describir(resto[0], resto.slice(1).join(' ')));
      case 'transcribir':
        return out(transcribir({ audio: resto.join(' '), modelo: opcion('modelo'), idioma: opcion('idioma'), rehacer: process.argv.includes('--rehacer') }));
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
        if (sub === 'archivo') return out(memoriaArchivo({ archivo: resto.slice(1).join(' '), proyecto: opcion('proyecto'), repo: opcion('repo'), presupuesto_tokens: opcion('presupuesto') }));
        if (sub === 'confirmar') return out(confirmarMemoria({ id: resto[1], agente: opcion('agente'), repo: opcion('repo') }));
        if (sub === 'sirvio' || sub === 'fallo') return out(evidenciaMemoria({ id: resto[1], motivo: resto.slice(2).join(' '), agente: opcion('agente') }, sub === 'sirvio'));
        if (sub === 'revisar') return out(porRevisar({ proyecto: opcion('proyecto') }));
        if (sub === 'ver') return out(verMemoria({ id: resto.slice(1).join(',') }));
        if (sub === 'guardar') return out(guardarMemoria({ reemplaza: opcion('reemplaza'), tipo: resto[1], texto: resto.slice(2).join(' '), proyecto: opcion('proyecto'), agente: opcion('agente'), etiquetas: opcion('etiquetas'), ejecucion: opcion('ejecucion'), archivo: opcion('archivo'), repo: opcion('repo'), evidencia: opcion('evidencia') }));
        if (sub === 'olvidar') return out(olvidarMemoria({ id: resto[1], motivo: resto.slice(2).join(' ') }));
        if (sub === 'compactar') return out(compactarMemoria());
        return out('memoria contexto <consulta> · archivo <ruta> · guardar <tipo> <texto> [--archivo ruta#función --evidencia "…"] · sirvio <id> · fallo <id> <motivo> · confirmar <id> · olvidar <id> <motivo> · revisar · compactar');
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
            'Tu app: conectar <carpeta> [--proyecto --resumen] · desconectar <carpeta> · contexto <tarea> [--presupuesto 900 --alcance codigo] (dentro de la carpeta conectada)\n' +
            'Proyectos y agentes: proyecto lista|ver <nombre>|crear <nombre> [--resumen --repo --stack a,b] · memoria contexto <consulta> [--proyecto --presupuesto 600] · memoria guardar <tipo> <texto> [--proyecto --agente --archivo ruta#función] · memoria archivo <ruta> · memoria sirvio <id> · memoria fallo <id> <motivo> · memoria confirmar <id> · memoria olvidar <id> · memoria revisar · memoria compactar\n' +
            'Ejecuciones: ejecucion iniciar <meta> [--tope 10 --plazo 07:40 --proyecto] · evento <id> <agente> <tipo> <texto> [--costo --entrada --salida --ms] · estado <id> · cerrar <id> <hecha|fallida|cancelada|detenida> <resumen> · lista\n' +
            'Otros: medicion · costo [--dias 30 --carpeta <ruta>] · estado · mcp [--perfil vault|proyectos|agente|orquestador|todo] [--herramientas a,b]'
        );
    }
  } catch (e) {
    out(`error: ${e.message}`);
    process.exitCode = 1;
  }
}
if (require.main === module) principal();
module.exports = { principal, textoPdf, usos, usosDe, definiciones, mapaCodigo, conectar, desconectar, buscarCodigo, simbolosDe, bloqueCodigo, resumirMedicion, usoDe, equivalentes, costo, nivelUrl, buscar, seccion, esqueleto, vecinos, explorar, camino, datos, lecciones, crearPagina, agregarASeccion, reemplazarSeccion, registrar, marcarResultado, medicion, estado, cargarIndice, tokens, contexto, guardarMemoria, olvidarMemoria, compactarMemoria, iniciarEjecucion, eventoEjecucion, verEjecucion, cerrarEjecucion, listaEjecuciones, crearProyecto, listaProyectos, proyecto, memoria, ejecucion };
