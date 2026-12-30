// Recuerdos anclados al código: se entregan al tocar su archivo y avisan cuando ese código cambió.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
const { bloqueCodigo } = require(BOVEDA);
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 700).replace(/\n/g, ' | ')}` : ''}`); };

// ── Encontrar una función en varios lenguajes: trae su cuerpo y no el de la siguiente
const LENG = {
  'js function': ['login', 'import x from "x";\n\nexport async function login(req) {\n  if (a) {\n    return UNO;\n  }\n  return DOS;\n}\n\nfunction otra() {\n  return TRES;\n}\n'],
  'js flecha': ['login', 'const login = async (req) => {\n  UNO;\n  DOS;\n};\nconst otra = () => TRES;\n'],
  'js método, con una llamada antes': ['login', 'class A {\n  b() {\n    this.login(1);\n  }\n  async login(req) {\n    UNO;\n    DOS;\n  }\n  otra() {\n    TRES;\n  }\n}\n'],
  'js Clase.método': ['B.login', 'class A {\n  login() {\n    TRES;\n  }\n}\nclass B {\n  login() {\n    UNO;\n    DOS;\n  }\n}\n'],
  'ts firma en varias líneas': ['login', 'export function login(\n  req: Request,\n  res: Response,\n): Promise<void> {\n  UNO;\n  DOS;\n}\nexport type otra = TRES;\n'],
  'python': ['login', 'def login(req):\n    if a:\n        return UNO\n\n    return DOS\n\ndef otra():\n    return TRES\n'],
  'python firma en varias líneas': ['login', '@ruta\nasync def login(\n    req,\n) -> int:\n    UNO\n    return DOS\n\nX = TRES\n'],
  'go': ['login', 'func (s *Srv) login(w http.ResponseWriter) error {\n\tUNO\n\treturn DOS\n}\n\nfunc otra() {\n\tTRES\n}\n'],
  'rust': ['login', 'pub(crate) async fn login(a: u8) -> u8 {\n    UNO;\n    DOS\n}\n\nfn otra() { TRES }\n'],
  'java': ['login', 'class A {\n    public void login(String a) throws E {\n        UNO();\n        DOS();\n    }\n\n    private int otra() {\n        TRES();\n    }\n}\n'],
  'c# con la llave abajo': ['Login', 'class A\n{\n    public async Task<int> Login(string a)\n    {\n        UNO();\n        DOS();\n    }\n    void Otra()\n    {\n        TRES();\n    }\n}\n'],
  'ruby': ['login', 'def login(a)\n  UNO\n  DOS\nend\n\ndef otra\n  TRES\nend\n'],
  'php': ['login', '<?php\nclass A {\n    public function login($a) {\n        UNO();\n        DOS();\n    }\n    function otra() { TRES(); }\n}\n'],
  'constante': ['COOKIE', 'const COOKIE = {\n  a: UNO,\n  b: DOS,\n};\nconst otra = TRES;\n'],
  'if / else en la misma sangría': ['login', 'function login() {\n  if (a) {\n    UNO;\n  } else {\n    DOS;\n  }\n}\nTRES;\n'],
  'texto de varias líneas sin sangría': ['login', 'function login() {\n  const q = `\nSELECT 1\n`;\n  UNO;\n  DOS;\n}\nTRES;\n'],
  'una llave suelta en un texto': ['login', 'function login() {\n  UNO("{");\n  DOS;\n}\nfunction otra() {\n  TRES;\n}\n'],
  'CRLF': ['login', 'function login() {\r\n  UNO;\r\n  DOS;\r\n}\r\nTRES;\r\n'],
};
for (const [n, [s, txt]] of Object.entries(LENG)) {
  const b = bloqueCodigo(txt, s);
  caso(`función en ${n}`, b && /UNO/.test(b) && /DOS/.test(b) && !/TRES/.test(b), b);
}
caso('una función que no existe no se inventa', bloqueCodigo('login(1);\nreturn login(2);\n', 'login') === null);

// ── Un vault y un repo de prueba
const base = carpetaTemporal('anclas');
const V = path.join(base, 'vault');
const R = path.join(base, 'tienda');
const DATOS = path.join(base, 'datos');
fs.mkdirSync(DATOS, { recursive: true });
crearVault(V);
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS };
const run = (cwd, ...a) => { try { return execFileSync(process.execPath, [BOVEDA, ...a], { cwd, env, encoding: 'utf8' }).trim(); } catch (e) { return String(e.stdout || e.message).trim(); } };
const git = (...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.com', '-c', 'core.autocrlf=false', ...a], { cwd: R, stdio: 'pipe', encoding: 'utf8' });
const w = (rel, txt) => (fs.mkdirSync(path.dirname(path.join(R, rel)), { recursive: true }), fs.writeFileSync(path.join(R, rel), txt));
const AUTH = "const TTL = 60;\n\nfunction login(res) {\n  res.cookie('sid', 1, { sameSite: 'lax' });\n}\n\nfunction logout(res) {\n  res.clear('sid');\n}\n";
w('src/auth.js', AUTH);
w('src/pagos.js', 'function cobrar() {\n  return 1;\n}\n');
git('init', '-q');
git('remote', 'add', 'origin', 'https://usuario:clave-secreta@example.com/yo/tienda.git');
git('add', '.');
git('commit', '-qm', 'a');
run(R, 'proyecto', 'crear', 'Tienda', '--resumen', 'una tienda');

let s = run(R, 'memoria', 'guardar', 'decision', 'La cookie de sesión va en lax: con strict fallaba el pago con Webpay.', '--proyecto', 'Tienda', '--archivo', 'src/auth.js#login');
const id = (s.match(/m-\w+/) || [])[0];
caso('guarda una decisión anclada a una función', /anclado a src\/auth\.js#login/.test(s), s);
const JSONL = path.join(V, '15 Agentes/Memoria/memoria.jsonl');
const crudo = fs.readFileSync(JSONL, 'utf8');
caso('no guarda el código, ni la ruta del equipo, ni la clave del remoto', !/res\.cookie|clave-secreta/.test(crudo) && !crudo.includes(path.basename(base)), crudo);
caso('la decisión también queda en la nota del proyecto', /Webpay\. \(`src\/auth\.js#login`\)/.test(fs.readFileSync(path.join(V, '14 Proyectos/Tienda.md'), 'utf8')));
const ver = (...x) => run(R, 'memoria', 'archivo', 'src/auth.js', ...x);
caso('se pide por archivo y sale vigente, sin marcas', ver().includes('Webpay') && !/REVISAR|cambió/.test(ver()), ver());
caso('otro archivo no la recibe', /No hay recuerdos/.test(run(R, 'memoria', 'archivo', 'src/pagos.js')));
caso('sirve la ruta completa desde cualquier carpeta', run(base, 'memoria', 'archivo', path.join(R, 'src', 'auth.js')).includes('Webpay'));
caso('desde la carpeta del vault encuentra el repo del proyecto', run(V, 'memoria', 'archivo', 'src/auth.js', '--proyecto', 'Tienda').includes('Webpay'));
s = run(R, 'memoria', 'contexto', 'cambiar la cookie', '--proyecto', 'Tienda');
caso('en el contexto sale una sola vez', s.split('Webpay').length === 2 && s.includes('src/auth.js#login'), s);
caso('y la lista de decisiones que por eso quedó vacía no sale', /^Proyecto Tienda/.test(s) && !/^(?:Sobre tu tarea|Decisiones):$/m.test(s), s);
run(R, 'agregar', 'Tienda', 'Decisiones', '- Los precios van con IVA.');
s = run(R, 'memoria', 'contexto', 'cambiar la cookie', '--proyecto', 'Tienda');
caso('con otra decisión sí sale', /\nDecisiones:\n- Los precios van con IVA\.\n/.test(s) && !/Sobre tu tarea/.test(s), s);

w('src/auth.js', AUTH.replace("'sid');", "'sid', 'todo');").replace('  res.cookie', '      res.cookie'));
caso('cambiar otra función o la sangría no marca nada', !/REVISAR|cambió/.test(ver()), ver());
w('src/auth.js', AUTH.replace('1, {', '2, {'));
caso('si cambia pero conserva "lax", solo lo comenta', /cambió, pero sigue mencionando/.test(ver()) && !/REVISAR/.test(ver()), ver());
w('src/auth.js', AUTH.replace('lax', 'strict'));
caso('si "lax" desaparece, queda POR REVISAR y dice por qué', /POR REVISAR: src\/auth\.js#login cambió y ya no menciona .*lax/.test(ver()), ver());
s = run(R, 'memoria', 'contexto', 'cookie de sesión', '--proyecto', 'Tienda');
caso('el contexto también lo marca y dice qué hacer', /POR REVISAR/.test(s) && /memoria confirmar/.test(s), s);
caso('revisar lo lista', /1 de 1 recuerdo/.test(run(R, 'memoria', 'revisar')), run(R, 'memoria', 'revisar'));
s = run(R, 'memoria', 'confirmar', id);
caso('confirmar renueva la huella', /Confirmado/.test(s) && !/REVISAR|cambió/.test(ver()), s + ver());
run(R, 'memoria', 'compactar');
caso('compactar conserva las anclas y la confirmación', ver().includes('Webpay') && !/REVISAR/.test(ver()), ver());
w('src/auth.js', AUTH.replace('function login', 'function entrar'));
caso('si la función desaparece, lo dice', /login ya no está en src\/auth\.js/.test(ver()), ver());
w('src/auth.js', AUTH.replace('lax', 'strict'));
fs.mkdirSync(path.join(R, 'lib'));
fs.renameSync(path.join(R, 'src/auth.js'), path.join(R, 'lib/auth.js'));
s = run(R, 'memoria', 'archivo', 'lib/auth.js');
caso('un archivo movido se reconoce', /se movió a lib\/auth\.js/.test(s) && !/REVISAR/.test(s), s);
run(R, 'memoria', 'confirmar', id);
s = run(R, 'memoria', 'archivo', 'lib/auth.js');
caso('confirmar tras moverlo actualiza el lugar', /lib\/auth\.js#login/.test(s) && !/movió/.test(s), s);
fs.unlinkSync(path.join(R, 'lib/auth.js'));
caso('un archivo borrado queda por revisar', /ya no existe/.test(run(R, 'memoria', 'revisar')), run(R, 'memoria', 'revisar'));
w('lib/auth.js', AUTH.replace('lax', 'strict'));

// Un worktree se compara con su propio código
git('add', '.');
git('commit', '-qm', 'b');
const WT = path.join(base, 'otra-rama');
git('worktree', 'add', '-q', WT);
fs.writeFileSync(path.join(WT, 'lib/auth.js'), AUTH.replace("sameSite: 'lax'", ''));
caso('en un worktree mira el código del worktree', /POR REVISAR/.test(run(WT, 'memoria', 'archivo', 'lib/auth.js')) && !/REVISAR/.test(run(R, 'memoria', 'archivo', 'lib/auth.js')), run(WT, 'memoria', 'archivo', 'lib/auth.js'));

// Otro repo con el mismo archivo no se mezcla
const R2 = path.join(base, 'blog');
fs.mkdirSync(path.join(R2, 'lib'), { recursive: true });
execFileSync('git', ['init', '-q'], { cwd: R2 });
fs.writeFileSync(path.join(R2, 'lib/auth.js'), AUTH);
caso('el mismo archivo en otro repo no recibe nada', /No hay recuerdos/.test(run(R2, 'memoria', 'archivo', 'lib/auth.js')));

// Lo que no debe pasar
fs.writeFileSync(path.join(base, 'fuera.js'), 'x');
for (const [n, a, re] of [
  ['salir del repo con ..', '../fuera.js', /fuera del repo/],
  ['un archivo que no existe', 'src/nada.js', /No encuentro/],
  ['una función que no existe', 'lib/auth.js#nada', /No encuentro "nada"/],
]) {
  const antes = fs.readFileSync(JSONL, 'utf8');
  s = run(R, 'memoria', 'guardar', 'hecho', `Prueba de ${n} en el repo`, '--archivo', a);
  caso(`rechaza ${n} y no guarda nada`, re.test(s) && fs.readFileSync(JSONL, 'utf8') === antes, s);
}
s = run(V, 'memoria', 'archivo', 'lib/auth.js', '--repo', path.join(base, 'no-existe'));
caso('un repo que no existe no rompe nada', /No hay recuerdos/.test(s), s);
fs.renameSync(path.join(DATOS, '.boveda-repos.json'), path.join(DATOS, 'x.json'));
s = run(V, 'memoria', 'contexto', 'cookie Webpay');
caso('en un equipo sin el repo lo dice, y no lo da por viejo', /no está en este equipo/.test(s) && !/REVISAR/.test(s), s);
fs.renameSync(path.join(DATOS, 'x.json'), path.join(DATOS, '.boveda-repos.json'));

w('src/envio.js', 'function envio() {}\n');
run(R, 'memoria', 'guardar', 'hecho', 'El envío se calcula por comuna y no por región.', '--archivo', 'src/envio.js');
fs.mkdirSync(path.join(R2, 'src'));
fs.writeFileSync(path.join(R2, 'src/envio.js'), 'function envio() {}\n');
caso('un recuerdo sin proyecto tampoco pasa a otro repo', /comuna/.test(run(R, 'memoria', 'archivo', 'src/envio.js')) && /No hay recuerdos/.test(run(R2, 'memoria', 'archivo', 'src/envio.js')));

// ── El gancho de Claude Code
const gancho = (x) => execFileSync(process.execPath, [BOVEDA, 'gancho'], { cwd: R, env, encoding: 'utf8', input: typeof x === 'string' ? x : JSON.stringify(x) });
const ev = (sesion, archivo, evento = 'PostToolUse') => ({ session_id: sesion, cwd: R, hook_event_name: evento, tool_name: 'Read', tool_input: { file_path: archivo } });
let g = gancho(ev('s1', path.join(R, 'lib/auth.js')));
let j = {};
try { j = JSON.parse(g).hookSpecificOutput; } catch (e) { /* se ve en el caso */ }
caso('el gancho entrega el recuerdo al leer el archivo', j.hookEventName === 'PostToolUse' && /Webpay/.test(j.additionalContext), g);
caso('una sola vez por sesión', gancho(ev('s1', path.join(R, 'lib/auth.js'), 'PreToolUse')) === '');
caso('y de nuevo en otra sesión', /Webpay/.test(gancho(ev('s2', 'lib/auth.js', 'PreToolUse'))));
caso('calla con otros archivos y con entradas rotas', gancho(ev('s3', 'src/pagos.js')) === '' && gancho('{roto') === '' && gancho('') === '' && gancho({ hook_event_name: 'Stop' }) === '');
run(R, 'memoria', 'olvidar', id, 'prueba');
caso('un recuerdo olvidado no vuelve', gancho(ev('s4', 'lib/auth.js')) === '');

// ── En los lenguajes donde la sangría no basta, el mapa dice dónde empieza y termina
{
  const L = {
    'src/caja.erl': [['cobrar(0) ->', '    nada;', 'cobrar(Monto) ->', '    redondear(Monto).'], ['otra(X) ->', '    X.'], 'redondear', 'truncar'],
    'src/Caja.hs': [['cobrar :: Int -> Int', 'cobrar 0 = 0', 'cobrar monto = redondear monto'], ['otra :: Int -> Int', 'otra x = x'], 'redondear', 'truncar'],
    'src/caja.clj': [['(defn cobrar [monto]', '  (redondear monto))'], ['(defn otra [x]', '  x)'], 'redondear', 'truncar'],
    'src/caja.ml': [['let cobrar monto =', '  redondear monto'], ['let otra x =', '  x'], 'redondear', 'truncar'],
    'src/Caja.pm': [['sub cobrar {', '    my ($monto) = @_;', '    return redondear($monto);', '}'], ['sub otra {', '    return 1;', '}'], 'redondear', 'truncar'],
    'src/caja.ps1': [['function Get-Cobro {', '    Redondear $Monto', '}'], ['function Get-Otra {', '    1', '}'], 'Redondear', 'Truncar', 'Get-Cobro'],
    'src/caja.R': [['cobrar <- function(monto) {', '  redondear(monto)', '}'], ['otra <- function(x) {', '  x', '}'], 'redondear', 'truncar'],
    'src/caja.sql': [['CREATE FUNCTION cobrar(monto int) RETURNS int AS $$', '  SELECT redondear(monto);', '$$ LANGUAGE sql;'], ['CREATE FUNCTION otra() RETURNS int AS $$', '  SELECT 1;', '$$ LANGUAGE sql;'], 'redondear', 'truncar'],
  };
  for (const [f, [suya, otra, palabra, nueva, nombre = 'cobrar']] of Object.entries(L)) {
    const pon = (a, b) => w(f, `${a.join('\n')}\n\n${b.join('\n')}\n`);
    pon(suya, otra);
    const guardo = run(R, 'memoria', 'guardar', 'decision', `En ${path.basename(f)} hay que ${palabra} el cobro antes de guardarlo.`, '--archivo', `${f}#${nombre}`);
    const ver = () => run(R, 'memoria', 'archivo', f);
    const hoy = ver();
    pon(suya, [...otra.slice(0, -1), '', ...otra.slice(-1)]);
    const igual = ver();
    pon(suya.map((l) => l.replace(palabra, nueva)), otra);
    const cambia = ver();
    pon(otra, ['']);
    const sin = ver();
    caso(`ancla en ${path.extname(f)}: la halla, no se queja si cambia otra, y avisa si cambia o desaparece`, !/No encuentro/.test(guardo) && /antes de guardarlo/.test(hoy) && !/REVISAR|cambió/.test(hoy + igual) && /REVISAR/.test(cambia) && /ya no está en/.test(sin), `${guardo}\n${hoy}\n${igual}\n${cambia}\n${sin}`);
  }
}

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
