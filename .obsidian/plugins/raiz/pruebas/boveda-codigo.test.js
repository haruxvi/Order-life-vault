// Relaciones del código (usos y camino), preguntas en español sobre código en inglés, PDF e imágenes del vault.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal, cronometro } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
const { textoPdf, simbolosDe } = require(BOVEDA);
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 700).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('codigo');
const V = path.join(base, 'vault');
const DATOS = path.join(base, 'datos');
fs.mkdirSync(DATOS, { recursive: true });
crearVault(V);
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS };
const run = (...a) => { try { return execFileSync(process.execPath, [BOVEDA, ...a], { cwd: base, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return `${e.stdout || ''}${e.stderr || e.message}`.trim(); } };
const poner = (d, archivos) => { for (const [f, t] of Object.entries(archivos)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); } return d; };
const lineas = (s) => { const [a, b] = s.split('Posibles ('); const de = (t) => [...(t || '').matchAll(/^- (\S+:\d+)/gm)].map((m) => m[1]).sort().join(' '); return { si: de(a), quizas: de(b) }; };

// ── Quién llama a quién, en Python
const P = poner(path.join(base, 'py'), {
  'tienda/__init__.py': 'from .cobros import cobrar\n',
  'tienda/cobros.py': 'def cobrar(monto):\n    """Texto con una comilla ` suelta."""\n    return monto\n\n\ndef total(xs):\n    return cobrar(sum(xs))\n',
  'tienda/modelos.py': 'class Base(\n    object,\n):\n    def guardar(self):\n        self.validar()\n\n    def validar(self):\n        pass\n\n\nclass Pedido(\n    Base,\n):\n    def cerrar(self):\n        self.guardar()\n\n\nclass Archivo:\n    def guardar(self):\n        pass\n\n    def salir(self):\n        self.guardar()\n',
  'tienda/web.py': 'import tienda\nfrom tienda.cobros import total\nfrom .modelos import Pedido\n\n\ndef pagar(p: Pedido):\n    # cobrar(1) en un comentario no cuenta\n    p.guardar()\n    tienda.cobrar(3)\n    return total([1])\n\n\ndef raro(x):\n    x.guardar()\n',
});
let s = lineas(run('usos', 'cobrar', '--repo', P));
caso('usos: llamada directa y por el paquete que la reexporta', s.si === 'tienda/cobros.py:7 tienda/web.py:9' && !s.quizas, run('usos', 'cobrar', '--repo', P));
s = lineas(run('usos', 'Base.guardar', '--repo', P));
caso('usos: sigue la herencia aunque la clase ocupe varias líneas', s.si === 'tienda/modelos.py:15 tienda/web.py:8', run('usos', 'Base.guardar', '--repo', P));
caso('usos: lo que no se sabe queda como posible, no como cierto', s.quizas === 'tienda/web.py:14', JSON.stringify(s));
s = lineas(run('usos', 'tienda/modelos.py#Archivo.guardar', '--repo', P));
caso('usos: no mezcla métodos iguales de clases distintas', s.si === 'tienda/modelos.py:23', JSON.stringify(s));
caso('usos: un nombre repetido pide elegir', /Hay 2 con ese nombre/.test(run('usos', 'guardar', '--repo', P)), run('usos', 'guardar', '--repo', P));
caso('usos: lo que no existe se dice', /No encuentro ninguna/.test(run('usos', 'noexiste', '--repo', P)));
caso('una comilla suelta en un texto no esconde el resto del archivo', simbolosDe('def a():\n    """Un ` suelto."""\n\ndef b():\n    pass\n', 'x.py').some((x) => x[0] === 'b'));
caso('ni unas comillas simples dentro de uno de comillas dobles', simbolosDe('def a():\n    """Un \'\'\' suelto."""\n\ndef b():\n    pass\n', 'x.py').some((x) => x[0] === 'b'));
s = run('camino', 'pagar', 'cobrar', '--repo', P);
caso('camino: el más corto, con la línea de cada llamada', /^1 llamada\(s\):\ntienda\/web\.py:6 pagar \(llama en la línea 9\)\n→ tienda\/cobros\.py:1 cobrar$/.test(s), s);
s = run('camino', 'Pedido.cerrar', 'validar', '--repo', P);
caso('camino: pasa por la clase de la que hereda', /cerrar[^]*Base\.guardar[^]*Base\.validar/.test(s) && !/confirmar/.test(s), s);
caso('camino: si no hay, no lo inventa', /No encuentro llamadas/.test(run('camino', 'cobrar', 'pagar', '--repo', P)), run('camino', 'cobrar', 'pagar', '--repo', P));

const H = poner(path.join(base, 'her'), { 'e.py': 'class Falla(Exception):\n    def __init__(self):\n        pass\n\n\nclass FallaRed(Falla):\n    pass\n\n\ndef lanzar():\n    raise FallaRed()\n' });
caso('camino: heredar no es llamar', !/FallaRed/.test(run('camino', 'lanzar', 'Falla.__init__', '--repo', H)), run('camino', 'lanzar', 'Falla.__init__', '--repo', H));

// ── Otros lenguajes
const J = poner(path.join(base, 'js'), {
  'src/precio.js': 'export function applyDiscount(p) {\n  return p;\n}\n/* applyDiscount(0) */\nexport const totalPrice = (xs) => xs.map((x) => applyDiscount(x));\n',
  'src/carro.ts': "import { applyDiscount as _x, totalPrice } from './precio';\nexport class Cart {\n  checkout() {\n    return this.sum();\n  }\n  sum() {\n    return totalPrice([]);\n  }\n}\n",
  'src/ajeno.js': 'function applyDiscount(z) {\n  return z;\n}\napplyDiscount(2);\n',
});
s = lineas(run('usos', 'src/precio.js#applyDiscount', '--repo', J));
caso('usos en JavaScript: ni comentarios ni la función igual de otro archivo', s.si === 'src/precio.js:5', JSON.stringify(s));
s = run('camino', 'Cart.checkout', 'src/precio.js#applyDiscount', '--repo', J);
caso('camino entre archivos y métodos', /^3 llamada\(s\)/.test(s), s);
const G = poner(path.join(base, 'go'), { 'a/a.go': 'package a\n\ntype Srv struct{}\n\nfunc (s *Srv) Start() {\n\ts.listen()\n}\n\nfunc (s *Srv) listen() {\n}\n\nfunc Run() {\n\tx := &Srv{}\n\tx.Start()\n}\n' });
caso('usos en Go', lineas(run('usos', 'Srv.Start', '--repo', G)).si === 'a/a.go:14' && lineas(run('usos', 'listen', '--repo', G)).si === 'a/a.go:6', run('usos', 'Srv.Start', '--repo', G));
const Ja = poner(path.join(base, 'java'), { 'A.java': 'public class A {\n  private final B b = new B();\n  public void ir() {\n    b.correr();\n    parar();\n  }\n  void parar() {\n  }\n}\n', 'B.java': 'public class B {\n  public void correr() {\n  }\n}\n' });
caso('usos en Java', lineas(run('usos', 'B.correr', '--repo', Ja)).si === 'A.java:4' && lineas(run('usos', 'parar', '--repo', Ja)).si === 'A.java:5', run('usos', 'B.correr', '--repo', Ja));

// ── En español sobre código en inglés
const E = poner(path.join(base, 'en'), { 'src/billing.js': 'export function chargePayment(order) {\n  return gateway(order);\n}\n', 'src/red.js': 'export function paintRed(node) {\n  node.fill = 1;\n}\n', 'src/net.js': 'export function openNetwork(host) {\n  return host;\n}\n', 'src/otro.js': 'export function sortNames(a) {\n  return a.sort();\n}\n' });
const primero = (q) => (run('contexto', q, '--alcance', 'codigo', '--repo', E).match(/^- (\S+?):/m) || [])[1];
caso('"cobrar" encuentra payment', primero('cobrar un pedido') === 'src/billing.js', primero('cobrar un pedido'));
caso('otras formas de la palabra también', primero('dónde se cobra') === 'src/billing.js' && primero('ordenando nombres') === 'src/otro.js');
caso('en inglés no se traduce: "red" es un color', primero('paint the node with red') === 'src/red.js' && !/net\.js/.test(run('contexto', 'the red', '--alcance', 'codigo', '--repo', E)));

// ── PDF
/** Un PDF mínimo: `paginas` son flujos de dibujo; con `extra` se agregan objetos o entradas al final. */
const pdf = (paginas, { fuente = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /FirstChar 32 /Widths [278] >>', trailer = '', objetos = [] } = {}) => {
  const o = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${4 + objetos.length + i * 2} 0 R`).join(' ')}] /Resources << /Font << /F1 3 0 R >> >> >>`, fuente, ...objetos];
  for (const p of paginas) {
    const z = zlib.deflateSync(Buffer.from(p, 'latin1')).toString('latin1');
    o.push(`<< /Type /Page /Parent 2 0 R /Contents ${o.length + 2} 0 R >>`, `<< /Length ${z.length} /Filter /FlateDecode >>\nstream\n${z}\nendstream`);
  }
  return Buffer.from(`%PDF-1.4\n${o.map((x, i) => `${i + 1} 0 obj\n${x}\nendobj\n`).join('')}trailer << /Root 1 0 R ${trailer} >>\n%%EOF`, 'latin1');
};
const t1 = 'BT /F1 12 Tf 50 700 Td (La mitocondria produce ATP en la c\\351lula.) Tj 0 -14 Td [(Usa ox\\355)-20(geno)-400(y glucosa.)] TJ ET';
const t2 = 'BT /F1 12 Tf 50 700 Td (El ribosoma fabrica prote\\355nas.) Tj ET';
let r = textoPdf(pdf([t1, t2]));
caso('PDF: texto por página, con tildes, líneas y espacios', r.length === 2 && r[0] === 'La mitocondria produce ATP en la célula.\nUsa oxígeno y glucosa.' && r[1] === 'El ribosoma fabrica proteínas.', JSON.stringify(r));
const cmap = '/CIDInit /ProcSet findresource begin 1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfchar <0001> <00D1> endbfchar 1 beginbfrange <0002> <0004> <0061> endbfrange end';
r = textoPdf(pdf(['BT /F1 12 Tf <0001000200030004> Tj ET'], { fuente: '<< /Type /Font /Subtype /Type0 /DescendantFonts [<< /DW 500 >>] /ToUnicode 4 0 R >>', objetos: [`<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`] }));
caso('PDF: letras con su propio mapa (Word, Chrome)', r[0] === 'Ñabc', JSON.stringify(r));
let err = '';
try { textoPdf(pdf([t1], { trailer: '/Encrypt 3 0 R' })); } catch (e) { err = e.message; }
caso('PDF con contraseña: se dice, no se adivina', /contraseña/.test(err), err);
const sano = pdf([t1, t2]);
let colgado = 0;
for (let i = 0; i < 150; i++) {
  const b = Buffer.from(sano);
  for (let k = 0; k < 12; k++) b[(i * 7919 + k * 104729) % b.length] = (i * 31 + k * 17) & 255;
  const tardo = cronometro();
  try { textoPdf(b.subarray(0, b.length - (i % 5) * 60)); } catch (e) { /* dañado: basta con un error normal */ }
  if (tardo() > 1000) colgado++;
}
caso('150 PDF dañados: ninguno lo cuelga ni lo tumba', !colgado, colgado);
const PAP = path.join(V, '08 Académico', 'Papers');
poner(PAP, { 'Célula.pdf': sano, 'Secreto.pdf': pdf(['BT /F1 12 Tf 0 0 Td (El tornasol violeta es secreto.) Tj ET']), 'Roto.pdf': 'esto no es un pdf' });
poner(V, { '02 Diario/Reservada.md': '---\nprivado: true\n---\nMira [esto](../08%20Acad%C3%A9mico/Papers/Secreto.pdf) y ![[foto privada.png]]\n' });
s = run('buscar', 'mitocondria célula');
caso('buscar encuentra dentro de un PDF y dice la página', /Papers\/Célula\.pdf · Página 1/.test(s), s);
caso('y se lee solo esa página', /ribosoma/.test(run('seccion', 'Célula.pdf', 'Página 2')) && !/mitocondria/.test(run('seccion', 'Célula.pdf', 'Página 2')), run('seccion', 'Célula.pdf', 'Página 2'));
s = run('buscar', 'tornasol violeta secreto') + run('seccion', 'Secreto.pdf', 'Página 1') + run('esqueleto', 'Secreto.pdf');
caso('un PDF enlazado desde una nota privada tampoco sale', !/es secreto\./.test(s) && /es privada/.test(s), s);
caso('un PDF roto no rompe nada', /Roto\.pdf/.test(run('esqueleto', 'Roto.pdf')), run('esqueleto', 'Roto.pdf'));
const reg = fs.readFileSync(path.join(DATOS, fs.readdirSync(DATOS).find((f) => /medicion/i.test(f) && fs.statSync(path.join(DATOS, f)).isFile())), 'utf8').trim().split('\n').map((x) => JSON.parse(x)).filter((x) => x.herramienta === 'seccion' && /Célula/.test(x.consulta)).pop();
caso('el ahorro cuenta el texto del PDF, no lo que pesa el archivo', reg && reg.notas[0][1] < 120, JSON.stringify(reg));

// ── Imágenes
poner(V, { '07 Adjuntos/pizarra.png': 'PNG1', '07 Adjuntos/foto privada.png': 'PNG2', '11 Biblioteca/_portadas/libro.png': 'PNG3', '08 Académico/Clase.md': '# Clase\nVer ![[pizarra.png]]\n' });
fs.appendFileSync(path.join(V, '.ignore'), '\n*.png\n11 Biblioteca/_portadas/\n');
s = run('imagenes');
caso('imagenes: dice cuáles faltan y en qué nota están', /pizarra\.png · en Clase/.test(s), s);
caso('ni las de notas privadas ni las portadas', !/privada\.png|libro\.png/.test(s), s);
caso('describir una de una nota privada se niega', /privada/.test(run('describir', 'foto privada.png', 'Una descripción larga de la foto.')) && !/foto privada/.test(run('imagenes')));
run('describir', 'pizarra.png', 'Esquema del ciclo de Krebs con sus enzimas.\n## No es un título');
caso('descrita, se encuentra con buscar', /Imágenes\.md:\d+ · .*pizarra\.png/.test(run('buscar', 'ciclo de Krebs enzimas')), run('buscar', 'ciclo de Krebs enzimas'));
caso('y ya no falta', !/pizarra/.test(run('imagenes')), run('imagenes'));
fs.writeFileSync(path.join(V, '07 Adjuntos/pizarra.png'), 'PNG1 distinta');
caso('si la imagen cambia, avisa', /pizarra\.png \(cambió/.test(run('imagenes')), run('imagenes'));
run('describir', 'pizarra.png', 'Ahora muestra la fotosíntesis completa.');
s = fs.readFileSync(path.join(V, '13 Wiki/Imágenes.md'), 'utf8');
caso('describirla otra vez reemplaza la anterior', (s.match(/^## /gm) || []).length === 1 && /fotosíntesis/.test(s) && !/Krebs/.test(s), s);
fs.writeFileSync(path.join(V, '13 Wiki/Imágenes.md'), s.replace('---\n', '---\nrevisado: true\n'));
caso('si la persona revisó la página, no se reemplaza', /revisada/.test(run('describir', 'pizarra.png', 'Otra cosa muy distinta aquí.')));

fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
