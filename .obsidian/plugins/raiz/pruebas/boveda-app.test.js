// Una app conectada al vault: conectar y desconectar sin romper lo que ya había, memoria con evidencia y un solo contexto con el código.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
const { simbolosDe } = require(BOVEDA);
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 700).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('app');
const V = path.join(base, 'vault');
const DATOS = path.join(base, 'datos');
fs.mkdirSync(DATOS, { recursive: true });
crearVault(V);
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS };
const correr = (guion, cwd, a, input) => { try { return execFileSync(process.execPath, [guion, ...a], { cwd, env, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim(); } catch (e) { return String(e.stdout || e.message).trim(); } };
const run = (cwd, ...a) => correr(BOVEDA, cwd, a);
const leer = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
const hay = (d, f) => fs.existsSync(path.join(d, f));
const carpeta = (n, archivos = {}, git = true) => {
  const d = path.join(base, n);
  fs.mkdirSync(d, { recursive: true });
  for (const [f, t] of Object.entries(archivos)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }
  if (git) execFileSync('git', ['init', '-q'], { cwd: d });
  return d;
};
const PUENTE = '.raiz/boveda.cjs';
const LOCAL = '.claude/settings.local.json';

// ── Conectar: con lo que la app ya tenía
const AG = '# Mi app\r\n\r\nReglas del equipo.\r\n';
const AJ = { model: 'x', permissions: { allow: ['Bash(npm test)'], deny: ['Read(.env)'] }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'mio.sh' }] }] } };
const A = carpeta('Mi tienda', {
  'AGENTS.md': AG,
  'package.json': '{"type":"module"}',
  [LOCAL]: JSON.stringify(AJ),
  'src/pagos.js': "// Cobra con tarjeta\nexport async function cobrarTarjeta(monto) {\n  return pasarela.enviar(monto);\n}\n\nexport function devolver(id) {\n  return pasarela.anular(id);\n}\n",
  'src/carrito.js': "import { cobrarTarjeta } from './pagos.js';\nexport class Carrito {\n  agregar(producto) {\n    this.items.push(producto);\n  }\n  async pagar() {\n    await cobrarTarjeta(this.total);\n  }\n}\n",
  'tests/pagos.test.js': "test('cobrar tarjeta', () => {\n  cobrarTarjeta(1);\n});\nfunction cobrarTarjetaFalsa() {\n  return 1;\n}\n",
  'node_modules/x/index.js': 'function cobrarTarjetaAjena() {}\n',
});
let s = run(V, 'conectar', A, '--resumen', 'Vende cosas');
caso('conectar crea la nota y lo cuenta', /^Conectado/.test(s) && hay(V, '14 Proyectos/Mi tienda.md') && /Vende cosas/.test(leer(V, '14 Proyectos/Mi tienda.md')), s);
caso('respeta el AGENTS.md que había, con sus finales de línea', leer(A, 'AGENTS.md').startsWith(AG.trimEnd()) && !/[^\r]\n/.test(leer(A, 'AGENTS.md')));
caso('lo que se puede subir no lleva rutas del equipo', !leer(A, 'AGENTS.md').includes(path.basename(base)) && !leer(V, '14 Proyectos/Mi tienda.md').includes(path.basename(base)));
let aj = JSON.parse(leer(A, LOCAL));
caso('respeta los ajustes de Claude Code que había', aj.model === 'x' && aj.permissions.allow.includes('Bash(npm test)') && aj.permissions.deny[0] === 'Read(.env)' && aj.hooks.PreToolUse[0].hooks[0].command === 'mio.sh');
caso('y suma los cuatro avisos', aj.hooks.SessionStart.length === 1 && aj.hooks.UserPromptSubmit.length === 1 && !('matcher' in aj.hooks.UserPromptSubmit[0]) && aj.hooks.PostToolUse.length === 1 && aj.hooks.PreToolUse.length === 2);
caso('solo permite sin preguntar lo que lee y la memoria', aj.permissions.allow.length === 5 && aj.permissions.allow.slice(1).every((p) => /^Bash\(node \.raiz\/boveda\.cjs (contexto|memoria|usos|camino):\*\)$/.test(p)), JSON.stringify(aj.permissions));
const suben = execFileSync('git', ['status', '--porcelain', '-uall'], { cwd: A, encoding: 'utf8' });
caso('git no ve el puente ni los ajustes locales', !/\.raiz|settings\.local/.test(suben), suben);
const foto = () => [leer(A, 'AGENTS.md'), leer(A, LOCAL), leer(A, PUENTE), leer(A, '.git/info/exclude')].join('\0');
const f1 = foto();
s = run(V, 'conectar', A);
caso('repetirlo no duplica nada', foto() === f1 && /ya existía/.test(s), s);
const puente = (d, ...a) => correr(path.join(d, PUENTE), d, a);
caso('el puente funciona en una app de módulos ES', /Proyecto Mi tienda/.test(puente(A, 'contexto', 'cobrar')), puente(A, 'contexto', 'cobrar'));

// ── Un solo contexto: proyecto, memoria y código, con tope
s = puente(A, 'memoria', 'guardar', 'error', 'La pasarela rechaza montos con decimales: redondear antes de cobrar.', '--archivo', 'src/pagos.js#cobrarTarjeta', '--evidencia', 'falló en producción');
const id = (s.match(/m-\w+/) || [])[0];
caso('guarda en su proyecto sin decir cuál', /en Mi tienda/.test(s), s);
s = puente(A, 'contexto', 'arreglar el cobro: cobrar con tarjeta falla');
caso('trae la memoria con su evidencia', /decimales/.test(s) && /comprobado: falló en producción/.test(s), s);
caso('y la función, con su línea y quién la usa', /src\/pagos\.js(:|\n +)2 cobrarTarjeta\(monto\) ← src\/carrito\.js#Carrito\.pagar/.test(s), s);
const cod = s.split('Código que')[1] || '';
caso('la función real va antes que la de las pruebas', cod.indexOf('src/pagos.js') > -1 && (cod.indexOf('tests/') < 0 || cod.indexOf('src/pagos.js') < cod.indexOf('tests/')), cod);
caso('no mira node_modules', !/Ajena/.test(s));
for (let i = 0; i < 60; i++) fs.appendFileSync(path.join(A, 'src/pagos.js'), `\nexport function cobrarTarjeta${i}(monto) {\n  return tarjeta.cobrar(monto, ${i});\n}\n`);
for (const p of [150, 300, 900]) {
  s = puente(A, 'contexto', 'cobrar con tarjeta', '--presupuesto', String(p));
  caso(`respeta el tope de ${p} tokens y deja sitio al código`, s.length / 4 < p + 60 && (p < 300 || /^- src\/pagos\.js(:|$)/m.test(s)), `${s.length / 4} ${s}`);
}
fs.writeFileSync(path.join(A, 'src/envios.js'), 'export function calcularDespacho(comuna) {\n  return tabla[comuna];\n}\n');
caso('ve al instante el código nuevo', /src\/envios\.js:1/.test(puente(A, 'contexto', 'calcular despacho por comuna')));
fs.writeFileSync(path.join(A, 'src/envios.js'), '\n\nexport function calcularDespacho(region) {\n  return otraTabla[region];\n}\n');
caso('y el que cambió, con su línea nueva', /src\/envios\.js:3 .*\(region\)/.test(puente(A, 'contexto', 'calcular despacho por comuna')));
fs.unlinkSync(path.join(A, 'src/envios.js'));
caso('y deja de ver el borrado', !/envios\.js/.test(puente(A, 'contexto', 'calcular despacho por comuna')));
for (let i = 0; i < 25; i++) puente(A, 'memoria', 'guardar', 'hecho', `Cobrar con tarjeta, nota ${i} ${'abcdefghijklmnopqrstuvwxy'[i].repeat(9)}: ${'detalle largo del cobro '.repeat(5)}${i * 37}`);
s = puente(A, 'contexto', 'cobrar con tarjeta');
caso('con mucha memoria, el código conserva su sitio', (s.match(/^  \d+ cobrarTarjeta\d*\(monto\)/gm) || []).length >= 5 && (s.match(/src\/pagos\.js/g) || []).length === 1 && /Memoria \(/.test(s), s);
fs.mkdirSync(path.join(A, 'graphify-out'));
fs.writeFileSync(path.join(A, 'src/soporte.js'), "const acciones = require('./pagos');\nfunction reembolso(id) {\n  return acciones['dev' + 'olver'](id);\n}\n");
fs.writeFileSync(path.join(A, 'graphify-out/graph.json'), JSON.stringify({ nodes: [{ id: 'a', label: 'devolver()', source_file: 'src/pagos.js' }, { id: 'b', label: '.reembolso()', source_file: 'src/soporte.js' }, { id: 'c', label: 'oculta()', source_file: 'privado/oculta.js' }], links: [{ source: 'b', target: 'a', relation: 'calls' }, { source: 'c', target: 'a', relation: 'calls' }] }));
s = puente(A, 'contexto', 'devolver');
caso('si hay grafo de Graphify, usa sus relaciones', /devolver\(id\) ← src\/soporte\.js#reembolso/.test(s), s);
caso('pero no nombra un archivo que boveda no lee', !/oculta/.test(s), s);
fs.writeFileSync(path.join(A, 'graphify-out/graph.json'), '{roto');
caso('un grafo roto no molesta', /devolver\(id\)/.test(puente(A, 'contexto', 'devolver')));
s = run(V, 'memoria', 'contexto', 'cobrar tarjeta', '--proyecto', 'Mi tienda');
caso('fuera de la app, el contexto de siempre no trae código', !/Código que/.test(s), s);

// ── Símbolos en varios lenguajes
const nombres = (rel, txt) => simbolosDe(txt, rel).map((x) => `${x[0]}:${x[1]}`).filter((x) => !x.startsWith(':')).join(' ');
for (const [rel, txt, espera] of [
  ['a.py', '@ruta\ndef uno(a,\n        b):\n    """x\n    def falso(): pass\n    """\n    def dentro(): pass\n\nclass B(C):\n    async def dos(self): return 1\n', 'uno:2 B:9 B.dos:10'],
  ['a.ts', 'export const uno = async (a: string): Promise<void> => {\n  if (a) { tres(a); }\n};\nclass B {\n  private dos<T>(a: T): void {\n    this.uno(a);\n  }\n}\n', 'uno:1 B:4 B.dos:5'],
  ['a.go', 'func (s *Srv) Uno(w int) error {\n\tdos()\n\treturn nil\n}\ntype Dos struct {\n\tA int\n}\n', 'Uno:1 Dos:5'],
  ['a.java', 'public class A {\n    public static List<String> uno(String a) throws E {\n        dos();\n    }\n}\n', 'A:1 A.uno:2'],
  ['a.rs', 'pub(crate) async fn uno(a: u8) -> u8 {\n    dos()\n}\nimpl B {\n    fn dos(&self) {}\n}\n', 'uno:1 B:4 B.dos:5'],
  ['a.rb', 'class A\n  def uno(a)\n    dos(a)\n  end\n  def dos\n  end\nend\n', 'A:1 A.uno:2 A.dos:5'],
]) caso(`símbolos en ${rel.slice(2)}`, nombres(rel, txt) === espera, nombres(rel, txt));

// ── Evidencia: lo que sirve sube, lo que falla se retira
puente(A, 'memoria', 'guardar', 'procedimiento', 'Para publicar la tienda, usar make publicar.');
s = puente(A, 'memoria', 'guardar', 'procedimiento', 'Publicar la tienda requiere apagar primero el servidor viejo.');
const id2 = (s.match(/m-\w+/) || [])[0];
const orden = () => { const t = puente(A, 'contexto', 'publicar la tienda'); return [t.indexOf('make publicar'), t.indexOf('servidor viejo'), t]; };
puente(A, 'memoria', 'sirvio', id2);
puente(A, 'memoria', 'sirvio', id2);
let o = orden();
caso('lo que sirvió sale antes y lo dice', o[1] > -1 && o[1] < o[0] && /sirvió 2/.test(o[2]), o[2]);
caso('un fallo sin motivo no se acepta', /Di en pocas palabras/.test(puente(A, 'memoria', 'fallo', id2)));
for (let i = 0; i < 3; i++) s = puente(A, 'memoria', 'fallo', id2, 'el servidor viejo ya no existe');
o = orden();
caso('si falla, avisa con el motivo y baja', /FALLÓ 3 veces: el servidor viejo ya no existe/.test(o[2]) && o[0] < o[1], o[2]);
s = puente(A, 'memoria', 'fallo', id2, 'el servidor viejo ya no existe');
caso('cuando falla más de lo que sirve, se retira', /retiro/.test(s) && orden()[1] < 0, s + orden()[2]);
caso('retirado no es borrado: sale al revisar', /Retirados[\s\S]*servidor viejo/.test(puente(A, 'memoria', 'revisar')), puente(A, 'memoria', 'revisar'));
puente(A, 'memoria', 'compactar');
caso('compactar conserva la evidencia', orden()[1] < 0 && /Retirados[\s\S]*FALLÓ 4/.test(puente(A, 'memoria', 'revisar')), puente(A, 'memoria', 'revisar'));
caso('no guarda claves en el motivo', /parece una clave/.test(puente(A, 'memoria', 'fallo', id, 'la api_key=abcdef123456 no servía')));

// ── Ganchos
const gancho = (d, x) => correr(path.join(d, PUENTE), d, ['gancho'], JSON.stringify({ cwd: d, session_id: 's', ...x }));
const lee = { hook_event_name: 'PostToolUse', tool_name: 'Read', tool_input: { file_path: path.join(A, 'src/pagos.js') } };
s = gancho(A, { hook_event_name: 'SessionStart', source: 'startup' });
caso('al abrir la sesión llega el estado del proyecto', /Proyecto Mi tienda/.test(s) && JSON.parse(s).hookSpecificOutput.hookEventName === 'SessionStart' && s.length < 4000, s);
caso('y las instrucciones, porque no hay CLAUDE.md', /memoria guardar/.test(s));
caso('al retomarla no se repite', gancho(A, { hook_event_name: 'SessionStart', source: 'resume' }) === '');
caso('al leer un archivo llega lo suyo, una vez', /decimales/.test(gancho(A, lee)) && gancho(A, lee) === '');
gancho(A, { hook_event_name: 'SessionStart', source: 'compact' });
caso('tras compactar vuelve a llegar', /decimales/.test(gancho(A, lee)));

// ── Casos difíciles
const sinGit = carpeta('Nueva', {}, false);
s = run(V, 'conectar', sinGit, '--proyecto', 'App nueva');
caso('una carpeta vacía y sin git también se conecta', /^Conectado/.test(s) && /no usa git/.test(s) && /App nueva/.test(puente(sinGit, 'contexto', 'empezar')), s);
const INCLUYE = '<!-- raiz:inicio -->\n@AGENTS.md\n<!-- raiz:fin -->\n';
const abre = (d) => gancho(d, { hook_event_name: 'SessionStart', source: 'startup' });
caso('sin instrucciones propias, Claude Code las lee por un CLAUDE.md de una línea', leer(sinGit, 'CLAUDE.md') === INCLUYE && /Creé un CLAUDE\.md/.test(s), s);
caso('y el aviso no se las repite', !/memoria guardar/.test(abre(sinGit)) && /Proyecto App nueva/.test(abre(sinGit)), abre(sinGit));
run(V, 'conectar', sinGit, '--proyecto', 'App nueva');
caso('volver a conectar deja ese archivo igual', leer(sinGit, 'CLAUDE.md') === INCLUYE);
caso('con un AGENTS.md que ya era de la persona, no crea otro archivo', !hay(A, 'CLAUDE.md'));
const enPunto = carpeta('En punto claude', { '.claude/CLAUDE.md': '# Mío\n' });
run(V, 'conectar', enPunto);
caso('ni cuando ya tiene el suyo en .claude', !hay(enPunto, 'CLAUDE.md') && /memoria guardar/.test(abre(enPunto)));
const conAlgo = carpeta('Con algo');
run(V, 'conectar', conAlgo);
fs.appendFileSync(path.join(conAlgo, 'CLAUDE.md'), '\nUsa tabuladores.\n');
run(V, 'desconectar', conAlgo);
caso('lo que la persona agregó a ese archivo se queda', leer(conAlgo, 'CLAUDE.md') === 'Usa tabuladores.\n', JSON.stringify(hay(conAlgo, 'CLAUDE.md') && leer(conAlgo, 'CLAUDE.md')));
caso('dentro de una subcarpeta sigue siendo la misma app', (fs.mkdirSync(path.join(sinGit, 'a/b'), { recursive: true }), /App nueva/.test(run(path.join(sinGit, 'a/b'), 'contexto', 'empezar'))));
s = run(V, 'conectar', carpeta('Otra'), '--proyecto', 'App nueva');
caso('dos carpetas no comparten proyecto sin querer', /ya está conectado/.test(s) && !hay(path.join(base, 'Otra'), PUENTE), s);
const rota = carpeta('Rota', { [LOCAL]: '{ // comentario\n' });
s = run(V, 'conectar', rota);
caso('unos ajustes ilegibles no se tocan', leer(rota, LOCAL) === '{ // comentario\n' && /no es un JSON válido/.test(s) && /^Conectado/.test(s), s);
const dePowershell = carpeta('De PowerShell', { [LOCAL]: '\ufeff{ "model": "x" }\r\n', 'src/a.js': 'export const a = 1;\n' }); // PowerShell 5.1 guarda con marca BOM
s = run(V, 'conectar', dePowershell);
caso('unos ajustes guardados por PowerShell sí se leen, y no pierden nada', ((x) => x.model === 'x' && x.hooks.SessionStart.length === 1)(JSON.parse(leer(dePowershell, LOCAL).replace(/^\ufeff/, ''))) && !/no es un JSON/.test(s), s);
const subida = carpeta('Subida', { [LOCAL]: '{}' });
execFileSync('git', ['add', '-f', LOCAL], { cwd: subida });
s = run(V, 'conectar', subida);
caso('si los ajustes están en git, no mete rutas en ellos', leer(subida, LOCAL) === '{}' && /está subido a git/.test(s), s);
for (const [n, d] of [['el vault', V], ['una carpeta del vault', path.join(V, '14 Proyectos')], ['una que contiene al vault', base], ['una que no existe', path.join(base, 'nada')]]) {
  s = run(V, 'conectar', d);
  caso(`no conecta ${n}`, !/^Conectado/.test(s) && !hay(d, PUENTE), s);
}
const imp = carpeta('Importa', { 'CLAUDE.md': '@AGENTS.md\n', 'GEMINI.md': '# Gemini\n' });
run(V, 'conectar', imp);
caso('CLAUDE.md que ya importa AGENTS.md no se toca; GEMINI.md sí', leer(imp, 'CLAUDE.md') === '@AGENTS.md\n' && /raiz:inicio/.test(leer(imp, 'GEMINI.md')));

caso('si CLAUDE.md ya trae las instrucciones, no se repiten', !/memoria guardar/.test(gancho(imp, { hook_event_name: 'SessionStart', source: 'startup' })) && /Proyecto Importa/.test(gancho(imp, { hook_event_name: 'SessionStart', source: 'startup' })));

// ── Desconectar deja todo como estaba
s = run(V, 'desconectar', A);
caso('desconectar deja el AGENTS.md como estaba', leer(A, 'AGENTS.md') === AG, JSON.stringify(leer(A, 'AGENTS.md')));
caso('y los ajustes también', JSON.stringify(JSON.parse(leer(A, LOCAL))) === JSON.stringify({ model: AJ.model, permissions: AJ.permissions, hooks: AJ.hooks }), leer(A, LOCAL));
caso('quita el puente y conserva la nota y la memoria', !hay(A, '.raiz') && hay(V, '14 Proyectos/Mi tienda.md') && /decimales/.test(run(V, 'memoria', 'contexto', 'decimales', '--proyecto', 'Mi tienda')), s);
run(V, 'desconectar', sinGit);
caso('lo que creó desde cero desaparece', !hay(sinGit, 'AGENTS.md') && !hay(sinGit, 'CLAUDE.md') && !hay(sinGit, '.claude') && !hay(sinGit, '.raiz'));
const roto = carpeta('SinVault', {});
run(V, 'conectar', roto);
fs.writeFileSync(path.join(roto, PUENTE), leer(roto, PUENTE).replace(/const guion = .*;/, 'const guion = "/no/existe.js";'));
caso('si el vault se movió, los avisos callan y el resto lo explica', gancho(roto, lee) === '' && /vuelve a conectar/.test(puente(roto, 'contexto', 'x')));

// ── La ayuda de la terminal nombra todo lo que se puede pedir ("gancho" es interno)
const guion = fs.readFileSync(BOVEDA, 'utf8');
for (const orden of ['seccion', 'camino Uno', 'agregar', 'agregar_a_seccion Uno', 'reemplazar Uno Dos', 'memoria olvidar']) {
  s = run(V, ...orden.split(' '));
  caso(`"${orden}" dice cómo se escribe`, /Se escribe así: \S/.test(s) && !/undefined/.test(s), s);
}
const cli = guion.slice(guion.indexOf('async function principal()'), guion.indexOf('if (require.main === module)'));
const comandos = [...new Set([...cli.matchAll(/case '(\w+)':/g)].map((m) => m[1]))].filter((x) => x !== 'gancho');
const deMemoria = [...new Set([...cli.slice(cli.indexOf("case 'memoria'"), cli.indexOf("case 'proyecto'")).matchAll(/sub === '(\w+)'/g)].map((m) => m[1]))];
s = run(V, 'ayuda');
const nombra = (x) => new RegExp(`(?:^|[:·] )${x}(?![\\wáéíóúñ])`, 'm').test(s);
caso('la ayuda nombra todos los comandos', comandos.length > 25 && comandos.filter((x) => !nombra(x)).length === 0, `${comandos.length}: ${comandos.filter((x) => !nombra(x))}`);
caso('y todo lo que hace la memoria', deMemoria.length > 10 && deMemoria.filter((x) => !nombra(`memoria ${x}`)).length === 0, `${deMemoria.length}: ${deMemoria.filter((x) => !nombra(`memoria ${x}`))}`);

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
