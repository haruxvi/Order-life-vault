// Contenido hostil: archivos, notas y mensajes hechos (o rotos) de tal forma que podrían colgar una expresión regular.
// Un repo ajeno, una página recortada o un log pegado no pueden congelar la herramienta. Cada grupo corre aparte, con un límite de tiempo.
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal, cronometro } = require('./lib/comun');

const LIMITE = Number(process.env.RAIZ_LIMITE) || 90000; // las mutaciones esperan menos: según lo que tardó sin ningún error puesto
// Una función "cobrar", otra "ver" y, donde se puede, una clase "Caja"
const DEF = {
  py: 'def cobrar(x):\n  return x\nclass Caja:\n  def ver(self): pass',
  js: 'export function cobrar(x) {\n  return x;\n}\nexport class Caja {\n  ver() {}\n}',
  ts: 'export function cobrar(x: number): Caja {\n  return x;\n}\nexport class Caja {\n  ver() {}\n}',
  vue: '<script>\nfunction cobrar(x) {\n}\nclass Caja {\n  ver() {}\n}\n</script>',
  go: 'package a\nfunc cobrar(x int) Caja {\n}\ntype Caja struct {\n}\nfunc (c Caja) ver() {\n}',
  java: 'class Caja {\n  Caja cobrar(int x) {\n  }\n  void ver() {\n  }\n}',
  kt: 'fun cobrar(x: Int): Caja {\n}\nclass Caja {\n  fun ver() {\n  }\n}',
  scala: 'object A {\n  def cobrar(x: Int): Caja = {\n  }\n}\nclass Caja {\n  def ver() = 1\n}',
  cs: 'class Caja {\n  Caja cobrar(int x) {\n  }\n  void ver() {\n  }\n}',
  rs: 'pub fn cobrar(x: i32) -> Caja {\n}\nstruct Caja {\n}\nimpl Caja {\n  fn ver() {\n  }\n}',
  c: 'int cobrar(int x) {\n  return x;\n}',
  cpp: 'int cobrar(int x) {\n  return x;\n}\nclass Caja {\n  void ver() {\n  }\n};',
  m: '@implementation Caja\n- (int)cobrar:(int)x {\n}\n- (void)ver {\n}\n@end',
  php: '<?php\nfunction cobrar($x) {\n}\nclass Caja {\n  function ver() {\n  }\n}',
  rb: 'class Caja\n  def cobrar(x)\n  end\n  def ver\n  end\nend',
  pl: 'package Caja;\nsub cobrar {\n}\nsub ver {\n}',
  lua: 'function cobrar(x)\nend\nfunction Caja.ver()\nend',
  sh: 'cobrar() {\n  echo 1\n}\nver() {\n  echo\n}',
  ps1: 'function cobrar {\n}\nfunction ver {\n}',
  dart: 'int cobrar(int x) {\n}\nclass Caja {\n  void ver() {\n  }\n}',
  swift: 'func cobrar(x: Int) -> Caja {\n}\nclass Caja {\n  func ver() {\n  }\n}',
  ex: 'defmodule Caja do\n  def cobrar(x) do\n  end\n  def ver do\n  end\nend',
  erl: '-module(caja).\ncobrar(X) ->\n  X.\nver() ->\n  1.',
  hs: 'module Caja where\ncobrar :: Int -> Int\ncobrar x = x\nver = 1',
  clj: '(ns caja)\n(defn cobrar [x]\n  x)\n(defn ver [] 1)',
  ml: 'let cobrar x =\n  x\nlet ver () = 1',
  jl: 'function cobrar(x)\nend\nstruct Caja\nend\nver(x) = 1',
  r: 'cobrar <- function(x) {\n}\nver <- function() 1',
  f90: 'module caja\ncontains\nsubroutine cobrar(x)\nend subroutine\nfunction ver()\nend function\nend module',
  pas: 'procedure cobrar(x: Integer);\nbegin\nend;\nprocedure ver;\nbegin\nend;',
  sv: 'module cobrar(input a);\nendmodule\nfunction ver;\nendfunction',
  sol: 'contract Caja {\n  function cobrar(uint x) public {\n  }\n  function ver() public {\n  }\n}',
  sql: 'CREATE FUNCTION cobrar(x int) RETURNS int AS $$\n$$;\nCREATE TABLE ver (a int);',
  tf: 'resource "a" "cobrar" {\n}\nvariable "ver" {\n}',
  zig: 'fn cobrar(x: i32) i32 {\n}\nconst Caja = struct {\n  fn ver() void {\n  }\n};',
  gd: 'func cobrar(x):\n\tpass\nfunc ver():\n\tpass',
  nim: 'proc cobrar(x: int) =\n  discard\nproc ver() =\n  discard',
  groovy: 'def cobrar(x) {\n}\nclass Caja {\n  def ver() {\n  }\n}',
};
// Lo que se repite hasta llenar la línea
const UNO = ['a ', 'a.', 'a::', '(', '(a', '(a)', '()', '<', '<a', '<a>', '<a,', '[', '[a]', '{', '{}', '"', "'", '`', '"a"', '/', '//', '\\"', ' ', '@a(', '#{', '${', '= ', ', ', ';', ': ', '->', '=>', '| ', '* ', '- ', 'def ', 'public ', 'a=>', 'cobrar ', 'cobrar(', 'cobrar.', '.cobrar', 'cobrar, ', 'new ', 'a<b>', 'a, b ', '%w[', "f'", '~r/', '?.', 'import a, ', 'require("a")', 'self.', 'x().', '&& ', 'Caja '];
// Un texto que se abre y no se cierra, con mucho código o muchos escapes dentro: "{a}{a}{a}…
const ABIERTOS = ['"', "'", '`', '"""', 'f"', '$"', '@"', '%(', '~s('];
const DENTRO = ['{a}', '${a}', '#{a}', '\\(a)', '$(a)', '[a]', '{{', '\\\\', '\\"', '""', "''", '{"a"}'];
const EN_NOTAS = ['[', '[[', '[[a', '[[a|', '[[a#', '![[', '](', '](a.', '<', '<a href="', '<!--', '`INPUT[', '%%', '```a\n', '| a | b |\n', '- [ ] ', '# ', '---\n', '**', '"', ',', '\r', 'a', '&amp;'];
const EN_MENSAJES = ['<!--', 'x.y.z ', 'a.', 'a/', 'File "a.py", line 1\n', '  at a (a.js:1:1)\n', '(', '[', '`', 'a_b ', 'cobrar(', 'http://a/', 'pago.py:', ' ', '\n', 'ñ'];

async function hijo(grupo, base) {
  const vault = path.join(base, `vault-${grupo}`);
  const repos = path.join(base, `repos-${grupo}`);
  for (const d of [vault, repos, path.join(base, `datos-${grupo}`)]) fs.mkdirSync(d);
  process.env.RAIZ_VAULT = vault;
  process.env.RAIZ_BOVEDA_DATOS = path.join(base, `datos-${grupo}`);
  const b = require(BOVEDA);
  let peor = [0, ''];
  let n = 0;
  const caidas = [];
  const medir = async (que, f) => {
    const tardo = cronometro();
    try {
      await f();
    } catch (e) {
      caidas.push(`${que}: ${e.message}`.slice(0, 200));
    }
    const ms = tardo();
    n++;
    if (ms > peor[0]) peor = [ms, que];
  };
  const repetir = (u, largo) => u.repeat(Math.ceil(largo / u.length));
  const repo = (nombre) => {
    const r = path.join(repos, nombre);
    fs.mkdirSync(r);
    execFileSync('git', ['init', '-q', r]);
    return r;
  };
  if (grupo.startsWith('codigo')) {
    for (const [ext, def] of Object.entries(DEF).filter((_, i) => i % 2 === Number(grupo.slice(-1)))) {
      const r = repo(ext);
      fs.writeFileSync(path.join(r, `a.${ext}`), `${def}\n`);
      const lineas = UNO.flatMap((u) => [['', ' cobrar(1)'], ['cobrar(', ')'], ['x = ', '.ver()'], ['import ', ' cobrar'], ['  var c: ', ' = cobrar(2)']].map(([c, k]) => c + repetir(u, 1900).slice(0, 1900) + k));
      for (const u of DENTRO) for (const a of ABIERTOS) lineas.push(`x = ${a}${repetir(u, 1900).slice(0, 1900)} cobrar(1)`);
      for (let i = 0; i < lineas.length; i += 40) fs.writeFileSync(path.join(r, `b${i}.${ext}`), lineas.slice(i, i + 40).join('\n'));
      fs.writeFileSync(path.join(r, `minificado.${ext}`), 'cobrar(1);ver();Caja.ver();x=a.b(c,{d:1});'.repeat(5000));
      fs.writeFileSync(path.join(r, `espacios.${ext}`), `cobrar(1);${' '.repeat(200000)}ver();\n${'\t'.repeat(200000)}cobrar(2)`);
      for (const f of ['cobrar', 'ver', 'Caja', `a.${ext}`]) await medir(`usos ${f} en .${ext}`, () => b.usos({ funcion: f, repo: r }));
    }
  } else if (grupo === 'notas') {
    for (const u of EN_NOTAS)
      for (const antes of ['', '---\ntipo: "', '# ']) {
        fs.writeFileSync(path.join(vault, 'Rara.md'), `${antes}${repetir(u, 300000)} cobrar\n`);
        await medir(`una nota con ${JSON.stringify(antes + u)} repetido`, () => b.cargarIndice());
      }
  } else {
    const r = repo('app');
    fs.writeFileSync(path.join(r, 'pago.py'), `${DEF.py}\n`);
    for (const u of EN_MENSAJES) await medir(`un mensaje de 2 MB con ${JSON.stringify(u)} repetido`, () => b.contexto({ consulta: `${repetir(u, 2e6)} cobrar el pago`, repo: r }));
  }
  console.log(JSON.stringify({ n, peor, caidas }));
}

if (process.argv[2]) hijo(process.argv[2], process.argv[3]);
else {
  const base = carpetaTemporal('hostil');
  let ok = 0;
  let mal = 0;
  const caso = (nombre, cond, detalle = '') => {
    cond ? ok++ : mal++;
    console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond && detalle ? `\n      → ${String(detalle).slice(0, 400)}` : ''}`);
  };
  const GRUPOS = { codigo0: 'código raro en la mitad de los lenguajes', codigo1: 'código raro en la otra mitad', notas: 'notas con marcas sin cerrar', mensajes: 'mensajes enormes pegados' };
  Promise.all(
    Object.entries(GRUPOS).map(
      ([g, que]) =>
        new Promise((listo) => {
          const p = spawn(process.execPath, [__filename, g, base], { env: process.env });
          let salida = '';
          const reloj = setTimeout(() => p.kill(), LIMITE);
          p.stdout.on('data', (x) => (salida += x));
          p.stderr.on('data', (x) => (salida += x));
          p.on('close', () => {
            clearTimeout(reloj);
            let r = null;
            try {
              r = JSON.parse(salida.trim().split('\n').pop());
            } catch (e) {
              /* se colgó o se cayó */
            }
            caso(`${que}: termina`, r, salida || `no terminó en ${LIMITE / 1000} segundos`);
            if (r) {
              caso(`${que}: nada se cae (${r.n} casos)`, !r.caidas.length, r.caidas.join(' · '));
              caso(`${que}: ninguna respuesta pasa de 8 segundos`, r.peor[0] < 8000, r.peor.join(' ms: '));
            }
            listo();
          });
        })
    )
  ).then(() => {
    console.log(`\n${ok} OK, ${mal} FALLA`);
    process.exitCode = mal ? 1 : 0;
  });
}
