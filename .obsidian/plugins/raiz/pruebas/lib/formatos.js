// El mismo código escrito con otro estilo. La respuesta de la herramienta tiene que ser la misma.
// Cada cambio recibe el texto, cómo se comenta en ese lenguaje y la extensión, y devuelve el texto cambiado o null si ahí no aplica.
// Las líneas con marcas («…», ver marcas.js) las conservan: la marca viaja con la llamada.
const LLAVES = /^(?:[cm]?[jt]sx?|java|cs|c|h|cc|cpp|hpp|dart|php|rs|kts?|swift|scala|vue|svelte|groovy)$/;
const JS = /^(?:[cm]?[jt]sx?)$/;
const CON_LLAMADAS = /^(?:[cm]?[jt]sx?|java|cs|cc|cpp|dart|php|kts?|swift|scala|py|rb|rs|lua|go|c)$/;
const marcada = (l) => /«.*»/.test(l);
const sangria = (l) => l.match(/^\s*/)[0];
const porLinea = (t, f) => {
  const ls = t.split('\n');
  return ls.map((l, i) => f(l, ls[i - 1] || '')).join('\n');
};
/** caja.cobrar(1); con su marca, sola en su línea: [sangría, llamada, punto y coma, marca]. */
const PALABRA_ANTES = 'return|if|for|else|while|do|throw|const|let|var|val|def|fn|func|fun|function|new|await|yield|go|defer|local|end|try|using|public|private|protected|static|override|foreach|unless|case|when|final|match|echo|super|base|parent|raise|assert';
const LLAMADA_SOLA = new RegExp(`^(\\s+)((?!(?:${PALABRA_ANTES})\\b|\\w+,)[\\w$@][^=;{}]*\\))(;?)(\\s*\\S+«[^»]*»)$`);
const DECLARA = /^(\s*)(?:(?:pub(?:\([^)]*\))?|public|private|protected|internal|static|final|abstract|override|async|export|default|open|data|sealed|partial|case|unsafe|virtual)\s+)*(?:class|interface|struct|trait|record|def|fn|func|fun|function)\s+[\w`$]/;

const CAMBIOS = {
  /** const caja = new Caja(1, 2), un argumento por línea */
  argumentos: (t, c, e) => !CON_LLAMADAS.test(e) || /^(?:go|c)$/.test(e) ? null : porLinea(t, (l) => {
    const m = !marcada(l) && l.match(/^(\s*)([^"'`#]*[\w\])]\s*(?::=|=)\s*(?:new\s+|await\s+)?(?:\w+(?:\.|::))*\p{Lu}[\w.:]*(?:<[^()]*>)?)\((\d*)\)(;?)$/u);
    return m ? `${m[1]}${m[2]}(\n${m[1]}  ${m[3] || 1},\n${m[1]}  2\n${m[1]})${m[4]}` : l;
  }),
  /** a.b(1).c(2), un paso por línea */
  cadenas: (t, c, e) => !CON_LLAMADAS.test(e) || /^(?:py|lua|go|c)$/.test(e) ? null : porLinea(t, (l) => {
    const m = l.match(/^(\s*)((?:new\s+)?[\w$.:]+(?:\([^()]*\))?)((?:(?:\.|->)\w+\([^()]*\))+)(;?)(\s*\S+«([^»]*)»)$/);
    if (!m || m[6].includes(' ')) return l;
    const n = m[6].replace(/^[?=!]/, '').split(/[.#]/).pop();
    const pasos = m[3].match(/(?:\.|->)\w+\([^()]*\)/g);
    const suyos = pasos.filter((p) => new RegExp(`^(?:\\.|->)${n}\\(`).test(p));
    if (suyos.length !== 1) return l;
    return [`${m[1]}${m[2]}`, ...pasos.map((p, i) => `${m[1]}  ${p}${i === pasos.length - 1 ? m[4] : ''}${p === suyos[0] ? m[5] : ''}`)].join('\n');
  }),
  /** Los parámetros de una función, uno por línea */
  parametros: (t, c, e) => !CON_LLAMADAS.test(e) || /^(?:rb|lua|go|c)$/.test(e) ? null : porLinea(t, (l) => {
    const m = !marcada(l) && !/=>|["'`]|\b(?:if|for|while|switch|catch|return|foreach|match|case|lambda)\b/.test(l) && l.match(/^(\s*)(.*\b\w+(?:<[^()]*>)?)\(([^()]*\w[^()]*)\)([^()]*[{:])$/);
    if (!m || /<[^>]*,|\[[^\]]*,|\{[^}]*,/.test(m[3])) return l;
    return `${m[1]}${m[2]}(\n${m[3].split(',').map((p) => `${m[1]}    ${p.trim()}`).join(',\n')}\n${m[1]})${m[4]}`;
  }),
  /** import { a, b } from './x', un nombre por línea */
  imports: (t, c, e) => {
    const varios = (re, junta) => porLinea(t, (l) => ((m) => (m && !marcada(l) ? junta(m) : l))(l.match(re)));
    const uno = (xs, s) => xs.split(',').filter((x) => x.trim()).map((x) => `${s}${x.trim()},`).join('\n');
    if (JS.test(e)) return varios(/^((?:import|export)\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?|(?:const|let|var)\s+)\{([^{}]+)\}(\s*(?:from\s|=\s*(?:await\s+)?(?:require|import)\().*)$/, (m) => `${m[1]}{\n${uno(m[2], '  ')}\n}${m[3]}`);
    if (e === 'py') return varios(/^(\s*from\s+\S+\s+import)\s+([\w\s,]+)$/, (m) => `${m[1]} (\n${uno(m[2], '    ')}\n)`);
    if (e === 'go') return varios(/^import\s+((?:[\w.]+\s+)?"[^"]+")$/, (m) => `import (\n\t${m[1]}\n)`);
    if (e === 'rs') return varios(/^((?:pub\s+)?use\s+[\w:]+::)\{([^{}]+)\};$/, (m) => `${m[1]}{\n${uno(m[2], '    ')}\n};`);
    return null;
  },
  tabuladores: (t, c, e) => porLinea(t, (l) => l.replace(/^ +/, (x) => (/^pyx?$/.test(e) && x.length % 4 ? x : '\t'.repeat(Math.ceil(x.length / (/^pyx?$/.test(e) ? 4 : 2)))))),
  /** Una nota con código al final de cada línea */
  alfinal: (t, c, e) => {
    if (!/^(?:\/\/|#|--)$/.test(c) || /^(?:vue|svelte|astro|erb|html|json|toml|mod)$/.test(e)) return null;
    let dentro = false; // de una plantilla de varias líneas
    return porLinea(t, (l) => {
      const raro = /[`\\]|<<|=begin|=end|"""|'''/.test(l) || /["']/.test(l.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, ''));
      if ((l.match(/`/g) || []).length % 2) dentro = !dentro;
      return dentro || raro || !l.trim() || marcada(l) || /^\s*(?:#(?!include)|\*|\/\*|\/\/|--)/.test(l) ? l : `${l} ${c} nota: caja.cobrar(9)`;
    });
  },
  /** Una nota con código entre dos líneas */
  comentarios: (t, c, e) => !LLAVES.test(e) ? null : porLinea(t, (l, previa) => (/[;{}]\s*(?:\/\/.*)?$/.test(previa) && !/^\s*[.})\]]/.test(l) && l.trim() ? `${sangria(l)}${c} nota: caja.cobrar(9) y cobrar(8)\n${l}` : l)),
  /** Una ficha de varias líneas con código encima de cada definición, o su docstring */
  documenta: (t, c, e) => {
    if (e === 'py') return porLinea(t, (l) => (/^\s*(?:async\s+)?def\s.*:$/.test(l) && !marcada(l) ? `${l}\n${sangria(l)}    """Cobra.\n\n${sangria(l)}    >>> caja.cobrar(9)\n${sangria(l)}    """` : l));
    if (!LLAVES.test(e) || /^(?:vue|svelte)$/.test(e)) return null;
    return porLinea(t, (l, previa) => ((m) => (m && !marcada(l) && !/\*\/\s*$|^\s*\*/.test(previa) ? `${m[1]}/**\n${m[1]} * Cobra: caja.cobrar(9);\n${m[1]} * const caja = new Zeta();\n${m[1]} * @example cobrar(9) {\n${m[1]} */\n${l}` : l))(l.match(DECLARA)));
  },
  /** @Anotada("x") encima de cada clase y de cada función */
  adornos: (t, c, e) => {
    const de = { java: '@Zeta("caja.cobrar(9)")', kt: '@Zeta("caja.cobrar(9)")', scala: '@zeta("x")', cs: '[Zeta("caja.cobrar(9)")]', php: '#[Zeta(9)]', rs: '#[zeta(cobrar = 9)]', py: '@zeta(9)', dart: '@Zeta(9)', swift: '@zeta' }[e];
    return !de ? null : porLinea(t, (l) => ((m) => (m && !marcada(l) ? `${m[1]}${de}\n${l}` : l))(l.match(DECLARA)));
  },
  /** La llave en su propia línea */
  llavesabajo: (t, c, e) => !/^(?:java|cs|cc|cpp|h|hpp|c|dart|php)$/.test(e) ? null : porLinea(t, (l) => {
    const m = !marcada(l) && l.match(/^(\s*)(\S.*\S)\s*\{$/);
    return m && !/=\s*$|\breturn$/.test(m[2]) ? `${m[1]}${m[2]}\n${m[1]}{` : l;
  }),
  sinpunto: (t, c, e) => !JS.test(e) ? null : porLinea(t, (l) => l.replace(/;(\s*(?:\/\/«.*»)?)$/, '$1')),
  /** cobrar (1) */
  gnu: (t, c, e) => !/^(?:c|cc|cpp|h|hpp|java|cs|m|mm|lua|js|ts)$/.test(e) ? null : porLinea(t, (l) => {
    const [codigo, ...marca] = l.split('«');
    return /["'`@[]/.test(codigo) ? l : [codigo.replace(/(?<=[A-Za-z_]\w*)\((?=[^)])/g, ' ('), ...marca].join('«');
  }),
  /** cobrar( 1 ) */
  wordpress: (t, c, e) => !/^(?:[cm]?[jt]sx?|java|cs|c|h|cc|cpp|hpp|dart|php|rs|groovy|py|rb|lua|go)$/.test(e) ? null : porLinea(t, (l) => {
    const [codigo, ...marca] = l.split('«');
    return /["'`]/.test(codigo) ? l : [codigo.replace(/\((?=[^)\s])/g, '( ').replace(/(?<=[^(\s])\)/g, ' )'), ...marca].join('«');
  }),
  /** registrar(7, caja.cobrar(1)) */
  envuelta: (t, c, e) => !CON_LLAMADAS.test(e) || /^kts?$/.test(e) ? null : porLinea(t, (l) => ((m) => (m ? `${m[1]}zregistrar(7, ${m[2]})${m[3]}${m[4]}` : l))(l.match(LLAMADA_SOLA))),
  /** const r = caja.cobrar(1) */
  asigna: (t, c, e) => {
    const con = { php: '$zr = ', py: 'zr = ', rb: 'zr = ', lua: 'local zr = ', go: 'zr := ', rs: 'let zr = ', scala: 'val zr = ', swift: 'let zr = ', dart: 'final zr = ', cs: 'var zr = ', java: 'var zr = ', cpp: 'auto zr = ', cc: 'auto zr = ' }[e] || (JS.test(e) && 'const zr = ');
    return !con ? null : porLinea(t, (l) => ((m) => (m ? `${m[1]}${con}${m[2]}${m[3]}${m[4]}` : l))(l.match(LLAMADA_SOLA)));
  },
  /** if (ok) { caja.cobrar(1); } en tres líneas */
  anidada: (t, c, e) => !CON_LLAMADAS.test(e) ? null : porLinea(t, (l) => {
    const m = l.match(LLAMADA_SOLA);
    if (!m) return l;
    const [abre, cierra] = { py: ['if zok:'], rb: ['if zok', 'end'], lua: ['if zok then', 'end'], go: ['if zok {', '}'], rs: ['if zok {', '}'], swift: ['if zok {', '}'], php: ['if ($zok) {', '}'] }[e] || ['if (zok) {', '}'];
    return [`${m[1]}${abre}`, `${m[1]}${e === 'py' ? '    ' : '  '}${m[2]}${m[3]}${m[4]}`, ...(cierra ? [`${m[1]}${cierra}`] : [])].join('\n');
  }),
  /** Un parámetro más al final */
  demas: (t, c, e) => {
    const uno = { py: 'zq=0', php: '$zq = 0', kt: 'zq: Int = 0', cpp: 'int zq = 0', cc: 'int zq = 0', rb: 'zq = 0', scala: 'zq: Int = 0', dart: '[int zq = 0]' }[e] || (JS.test(e) && 'zq = 0');
    const FIRMA = /^(\s*(?:(?:export|public|private|protected|static|async|override|final|open|inline|virtual|abstract)\s+)*(?:def|fun|function)\s+[\w$.?!]+\s*(?:\[[^\]]*\]|<[^>]*>)?\()([^()]*)(\).*)$/;
    return !uno ? null : porLinea(t, (l) => ((m) => (m && !marcada(l) ? `${m[1]}${m[2]}${m[2].trim() ? ', ' : ''}${uno}${m[3]}` : l))(l.match(FIRMA)));
  },
};

/** Los casos escritos con esos cambios, uno detrás de otro. Los que quedan igual no se repiten. */
function reescribir(casos, cambios) {
  const out = [];
  for (const [nombre, c, dados] of casos) {
    const archivos = Object.fromEntries(Object.entries(dados).map(([f, t]) => [f, Array.isArray(t) ? t.join('\n') : t]));
    const nuevos = {};
    for (const [f, t] of Object.entries(archivos)) nuevos[f] = cambios.reduce((x, k) => CAMBIOS[k](x, c, f.split('.').pop()) || x, t);
    if (Object.keys(archivos).some((f) => nuevos[f] !== archivos[f])) out.push([nombre, c, nuevos]);
  }
  return out;
}

module.exports = { CAMBIOS, reescribir };
