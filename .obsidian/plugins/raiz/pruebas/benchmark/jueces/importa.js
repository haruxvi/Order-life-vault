// ¿Quién importa cada archivo de un repo de JavaScript o TypeScript? El juez es lo que resuelve el propio compilador.
// Solo mira código: si boveda dice que lo nombra un package.json, un deno.json o una página, no cuenta a favor ni en contra.
//   NODE_PATH=$(npm root -g) node importa.js <repo> [otra/boveda.js]
const ts = require('typescript');
const fs = require('fs');
const os = require('os');
const path = require('path');

const repo = path.resolve(process.argv[2]);
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'importa-'));
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos');
process.env.RAIZ_VAULT = path.join(base, 'vault');
for (const d of ['datos', 'vault']) fs.mkdirSync(path.join(base, d));
const b = require(path.resolve(process.argv[3] || path.join(__dirname, '..', '..', '..', 'boveda.js')));

const andar = (d) =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    if (/^(node_modules|\.git|dist|build|coverage)$/.test(e.name)) return [];
    const p = path.join(d, e.name);
    return e.isDirectory() ? andar(p) : [path.relative(repo, p).split(path.sep).join('/')];
  });
const archivos = andar(repo);
const todos = archivos.filter((f) => /\.[cm]?[jt]sx?$/.test(f) && !/\.d\.ts$/.test(f));
const leer = (f) => fs.readFileSync(path.join(repo, f), 'utf8');

// Los paquetes de un monorepo sin instalar no los resuelve el compilador: quien los importa no cuenta a favor ni en contra
const paquetes = new Map();
for (const f of archivos.filter((x) => path.posix.basename(x) === 'package.json')) {
  try {
    const { name } = JSON.parse(leer(f));
    if (name) paquetes.set(name, path.posix.dirname(f));
  } catch (e) {
    continue;
  }
}
const opciones = { allowJs: true, moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, resolveJsonModule: true };
const quien = new Map(todos.map((f) => [f, new Set()]));
const dudosos = new Map(todos.map((f) => [f, new Set()]));
for (const f of todos) {
  const txt = leer(f);
  const rutas = ts.preProcessFile(txt, true, true).importedFiles.map((x) => x.fileName);
  for (const m of txt.matchAll(/^export \* as [\w$]+ from ['"]([^'"]+)['"]/gm)) rutas.push(m[1]);
  for (const ruta of rutas) {
    const r = ts.resolveModuleName(ruta, path.join(repo, f), opciones, ts.sys).resolvedModule;
    if (r) {
      const x = path.relative(repo, r.resolvedFileName).split(path.sep).join('/');
      if (quien.has(x) && x !== f) quien.get(x).add(f);
      continue;
    }
    const dir = paquetes.get(ruta.split('/').slice(0, ruta[0] === '@' ? 2 : 1).join('/'));
    if (dir !== undefined) for (const x of todos) if (dir === '.' || x.startsWith(`${dir}/`)) dudosos.get(x).add(f);
  }
}

const mapa = b.mapaCodigo(repo);
const [ejemplos, cuenta] = [[], { bien: 0, falta: 0, sobra: 0, perfectos: 0, n: 0 }];
for (const f of todos) {
  const si = [...quien.get(f)].filter((x) => mapa[x]);
  if (!mapa[f] || !si.length) continue;
  const sale = b.usos({ funcion: f, repo, presupuesto_tokens: 3000 });
  if (/más; pide más/.test(sale)) continue; // la importan tantos que no caben
  const dice = new Set([...sale.matchAll(/^- (.+?):\d+/gm)].map((m) => m[1]));
  const falta = si.filter((x) => !dice.has(x));
  const sobra = [...dice].filter((x) => quien.has(x) && !quien.get(f).has(x) && !dudosos.get(f).has(x));
  cuenta.n++;
  cuenta.bien += si.length - falta.length;
  cuenta.falta += falta.length;
  cuenta.sobra += sobra.length;
  if (!falta.length && !sobra.length) cuenta.perfectos++;
  ejemplos.push(...falta.slice(0, 2).map((x) => `falta ${f} ← ${x}`), ...sobra.slice(0, 2).map((x) => `SOBRA ${f} ← ${x}`));
}
const { bien, falta, sobra, perfectos, n } = cuenta;
const por = (x, y) => ((100 * x) / Math.max(1, x + y)).toFixed(1);
console.log(`${path.basename(repo)}: ${n} archivos importados, ${bien + falta} pares · halla ${por(bien, falta)} %, acierta ${por(bien, sobra)} %, perfectos ${perfectos}/${n}`);
for (const x of ejemplos.slice(0, 12)) console.log(`   ${x}`);
fs.rmSync(base, { recursive: true, force: true });
