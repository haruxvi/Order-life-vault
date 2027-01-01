// Un proyecto o un vault enorme, y procesos cortados a medio camino: nadie espera de más, lo leído no se pierde y lo que falta se dice.
const fs = require('fs');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 700).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('cortes');
const escribir = (d, archivos) => { for (const [f, t] of Object.entries(archivos)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); } };
const crear = (n, archivos, git = true) => {
  const d = path.join(base, n);
  escribir(d, archivos);
  if (git) execFileSync('git', ['init', '-q'], { cwd: d });
  return d;
};
// Anota qué archivos se abren, corta el proceso al llegar a uno o simula que otro programa lo tiene tomado
const ESPIA = path.join(base, 'espia.js');
fs.writeFileSync(ESPIA, `const fs = require('fs'); const leer = fs.readFileSync;
fs.readFileSync = function (f, ...a) {
  const n = String(f).replace(/\\\\/g, '/');
  if (process.env.CORTA && n.endsWith(process.env.CORTA)) process.exit(9);
  if (process.env.TOMADO && n.endsWith(process.env.TOMADO)) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
  if (process.env.LEIDOS && /\\.(jsx?|md|txt)$|\\.codigo-/.test(n)) fs.appendFileSync(process.env.LEIDOS, n + '\\n');
  return leer.call(this, f, ...a);
};`);
let corrida = 0;
/** Corre boveda y dice qué respondió y qué archivos de esa carpeta abrió. */
function correr(d, cwd, a, { env = {}, input } = {}) {
  const LEIDOS = path.join(base, `leidos-${corrida++}.log`);
  fs.writeFileSync(LEIDOS, '');
  const r = spawnSync(process.execPath, ['-r', ESPIA, BOVEDA, ...a], { cwd, input, encoding: 'utf8', env: { ...process.env, RAIZ_VAULT: d.vault, RAIZ_BOVEDA_DATOS: d.datos, LEIDOS, ...env } });
  return { t: String(r.stdout).trim(), codigo: r.status, leidos: fs.readFileSync(LEIDOS, 'utf8').split('\n').filter(Boolean) };
}
const datos = (n, vault = path.join(base, 'nada')) => { const x = { vault, datos: path.join(base, `datos-${n}`) }; fs.mkdirSync(x.vault, { recursive: true }); fs.mkdirSync(x.datos, { recursive: true }); return x; };
const mensaje = (texto, cwd, sesion) => JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: texto, cwd, session_id: sesion });
const recibido = (t) => { try { return JSON.parse(t).hookSpecificOutput.additionalContext; } catch (e) { return t; } };
const deCodigo = (xs) => xs.filter((f) => /\/m\d+\.js$/.test(f)).length;

// ── Más archivos que el tope: quedan fuera primero las pruebas, y se dice
{
  const app = crear('tope', {
    'admin.html': '<script>\nfunction deLaPagina() {\n  cobrarPedido(4);\n}\n</script>\n',
    'examples/uno.js': 'function ejemplo() {\n  return cobrarPedido(1);\n}\n',
    'src/caja.js': 'function cobrarPedido(x) {\n  return x;\n}\n',
    'src/venta.js': 'function vender() {\n  return cobrarPedido(2);\n}\n',
    'test/caja.js': 'function pruebaCaja() {\n  return cobrarPedido(3);\n}\n',
  });
  const poco = { env: { RAIZ_BOVEDA_ARCHIVOS: '2' } };
  let r = correr(datos('tope'), app, ['usos', 'cobrarPedido'], poco);
  caso('si no caben todos, primero va el código y después las pruebas', /src\/venta\.js:2/.test(r.t) && !/(test|examples)\//.test(r.t), r.t);
  caso('y usos avisa cuántos faltan', /el mapa lleva 2 de los 5 archivos de código/.test(r.t), r.t);
  r = correr(datos('tope'), app, ['usos', 'noExiste'], poco);
  caso('también cuando no encuentra la función', /No encuentro/.test(r.t) && /lleva 2 de los 5/.test(r.t), r.t);
  r = correr(datos('tope'), app, ['usos', 'src/caja.js'], poco);
  caso('y al preguntar quién importa un archivo', /lleva 2 de los 5/.test(r.t), r.t);
  r = correr(datos('tope'), app, ['camino', 'src/caja.js#cobrarPedido', 'src/venta.js#vender'], poco);
  caso('y si no halla un camino', /No encuentro llamadas/.test(r.t) && /lleva 2 de los 5/.test(r.t), r.t);
  r = correr(datos('tope'), app, ['contexto', 'cobrar un pedido', '--alcance', 'codigo', '--repo', app], poco);
  caso('y al buscar código', /cobrarPedido/.test(r.t) && /lleva 2 de los 5/.test(r.t), r.t);
  r = correr(datos('tope'), app, ['usos', 'deLaPagina'], poco);
  caso('las páginas ceden su lugar antes que las pruebas', /No encuentro/.test(r.t), r.t);
  r = correr(datos('tope-no'), app, ['usos', 'cobrarPedido']);
  caso('con todo leído no dice nada', /examples\/uno\.js:2/.test(r.t) && /test\/caja\.js:2/.test(r.t) && !/el mapa lleva/.test(r.t), r.t);
}

// ── Un aviso de Claude Code no hace esperar: lee lo que alcanza y sigue en el próximo
const muchos = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`src/m${i}.js`, `function calcularImpuesto${i}(monto) {\n  return monto * ${i};\n}\n`]));
{
  const vault = crear('vault-aviso', { '.obsidian/app.json': '{}', '12 Conocimiento/a.md': '# Nota\nAlgo escrito aquí.\n' }, false);
  const app = crear('aviso', muchos);
  const d = datos('aviso', vault);
  let r = correr(d, app, ['conectar', app, '--proyecto', 'Impuestos']);
  caso('conectar deja leído el código, y lo cuenta', /Leí 250 archivo\(s\) de código\./.test(r.t) && !/Ojo/.test(r.t), r.t);
  const mapa = fs.readdirSync(d.datos).find((f) => /^\.codigo-.*\.json$/.test(f));
  fs.unlinkSync(path.join(d.datos, mapa));
  const apurado = { env: { RAIZ_BOVEDA_PLAZO: '0' } };
  const avisos = [1, 2, 3, 4].map((i) => correr(d, app, ['gancho'], { ...apurado, input: mensaje('revisa cómo calcular impuesto del monto', app, `s${i}`) }));
  caso('sin tiempo, un aviso responde igual con lo que alcanzó a leer', /calcularImpuesto/.test(recibido(avisos[0].t)) && /lleva 100 de los 250/.test(recibido(avisos[0].t)), avisos[0].t);
  const nuevos = (i, n) => deCodigo(avisos[i].leidos) >= n && deCodigo(avisos[i].leidos) <= n + 5; // y las 5 que muestra, por su comentario
  const perdida = { '.obsidian/app.json': '{}' };
  const dp = datos('aviso-camino', crear('vault-camino', perdida, false));
  correr(dp, app, ['conectar', app, '--proyecto', 'Impuestos']);
  fs.unlinkSync(path.join(dp.datos, fs.readdirSync(dp.datos).find((f) => /^\.codigo-.*\.json$/.test(f))));
  r = correr(dp, app, ['gancho'], { ...apurado, input: mensaje('¿cómo se llega de calcularImpuesto1 a calcularImpuesto10?', app, 's1') });
  caso('con archivos sin leer, no dice que no hay camino', /Hasta donde alcancé a leer, no encontré llamadas que lleven de calcularImpuesto1 a calcularImpuesto10/.test(recibido(r.t)), r.t);
  const medio = datos('aviso-tope', dp.vault);
  correr(medio, app, ['conectar', app, '--proyecto', 'Impuestos'], { env: { RAIZ_BOVEDA_ARCHIVOS: '200' } });
  r = correr(medio, app, ['gancho'], { env: { RAIZ_BOVEDA_ARCHIVOS: '200' }, input: mensaje('¿cómo se llega de calcularImpuesto1 a calcularImpuesto10?', app, 's1') });
  caso('tampoco si le sobró tiempo pero no caben todos', /Hasta donde alcancé a leer, no encontré llamadas que lleven de calcularImpuesto1 a calcularImpuesto10/.test(recibido(r.t)), r.t);
  caso('el siguiente sigue desde ahí', /lleva 200 de los 250/.test(recibido(avisos[1].t)) && nuevos(1, 100), `${deCodigo(avisos[1].leidos)} ${avisos[1].t}`);
  caso('hasta que termina y no vuelve a leer nada más que lo que muestra', /calcularImpuesto/.test(recibido(avisos[2].t)) && !/lleva/.test(avisos[2].t) && nuevos(2, 50) && nuevos(3, 0), avisos.map((x) => deCodigo(x.leidos)).join(' '));
  r = correr(d, app, ['gancho'], { input: mensaje('¿quién llama a `calcularImpuesto7`?', app, 's9') });
  caso('en un aviso el proyecto se mira una sola vez', r.leidos.filter((f) => /\.codigo-/.test(f)).length === 1 && /calcularImpuesto7/.test(recibido(r.t)), r.t);

  // Documentos nuevos de golpe: el aviso no los espera, la próxima búsqueda sí los lee
  escribir(vault, { '12 Conocimiento/boletin.txt': 'El trimestre cierra con el pago de patentes comerciales.\n' });
  r = correr(d, app, ['gancho'], { input: mensaje('revisa cómo calcular impuesto del monto', app, 's10') });
  caso('un aviso no abre documentos nuevos', !r.leidos.some((f) => /boletin\.txt$/.test(f)) && /calcularImpuesto/.test(recibido(r.t)), r.leidos.join(' '));
  r = correr(d, vault, ['buscar', 'patentes comerciales']);
  caso('y la próxima búsqueda sí', /boletin\.txt/.test(r.t), r.t);

  // Un vault grande recién copiado: el proyecto va primero, así el aviso ya sirve en el primer mensaje
  correr(d, app, ['memoria', 'guardar', 'decision', 'El impuesto del monto se redondea hacia arriba.', '--proyecto', 'Impuestos']);
  escribir(vault, Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`01 Notas/n${i}.md`, `# Nota ${i}\nTexto de la nota número ${i}.\n`])));
  fs.unlinkSync(path.join(d.datos, '.boveda-cache.json'));
  r = correr(d, app, ['gancho'], { ...apurado, input: mensaje('revisa cómo calcular impuesto del monto', app, 's11') });
  caso('con el vault a medio leer, el proyecto y su memoria ya responden', /redondea hacia arriba/.test(recibido(r.t)), r.t);
  caso('y no leyó todas las notas', r.leidos.filter((f) => /\/n\d+\.md$/.test(f)).length < 110, r.leidos.length);
}

// ── Un proceso cortado a medio camino no obliga a empezar de cero
{
  const app = crear('corte', muchos);
  const d = datos('corte');
  const rapido = { RAIZ_BOVEDA_PLAZO: '0' }; // guarda a cada rato
  const orden = Object.keys(muchos).map((f) => path.basename(f)).sort();
  let r = correr(d, app, ['usos', 'calcularImpuesto7'], { env: { ...rapido, CORTA: `/${orden[200]}` } });
  caso('el corte ocurre de verdad', r.codigo === 9 && deCodigo(r.leidos) === 200, `${r.codigo} ${deCodigo(r.leidos)}`);
  r = correr(d, app, ['contexto', 'calcular impuesto del monto', '--alcance', 'codigo']);
  const leyo = deCodigo(r.leidos); // los 50 que faltaban, más los pocos que muestra
  caso('el código ya leído no se vuelve a leer', /calcularImpuesto/.test(r.t) && !/Ojo/.test(r.t) && leyo >= 49 && leyo < 100, `${leyo} ${r.t}`);
  caso('y no queda ningún archivo a medias', !fs.readdirSync(d.datos).some((f) => /\.json\.\d+$/.test(f)), fs.readdirSync(d.datos).join(' '));

  const vault = crear('vault-corte', { '.obsidian/app.json': '{}', ...Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`01 Notas/n${String(i).padStart(3, '0')}.md`, `# Nota ${i}\nHoy pagué la patente número ${i}.\n`])) }, false);
  const v = datos('vault-corte', vault);
  r = correr(v, vault, ['buscar', 'patente'], { env: { ...rapido, CORTA: '/n200.md' } });
  caso('en el vault también ocurre', r.codigo === 9, r.codigo);
  r = correr(v, vault, ['buscar', 'patente']);
  const notas = r.leidos.filter((f) => /\/n\d+\.md$/.test(f)).length;
  caso('y las notas ya leídas no se vuelven a leer', /de 250 notas/.test(r.t) && notas >= 50 && notas < 200, `${notas} ${r.t.slice(0, 200)}`);
}

// ── Un archivo que otro programa tiene tomado no deja sin mapa a los demás
{
  const app = crear('tomado', { 'a.js': 'function abrirCaja() {\n  return 1;\n}\n', 'b.js': 'function usarCaja() {\n  return abrirCaja();\n}\n', 'c.js': 'function otraCaja() {\n  return abrirCaja();\n}\n' });
  const d = datos('tomado');
  let r = correr(d, app, ['usos', 'abrirCaja'], { env: { TOMADO: '/c.js' } });
  caso('responde con los demás y dice que falta uno', /b\.js:2/.test(r.t) && /lleva 2 de los 3/.test(r.t), r.t);
  r = correr(d, app, ['usos', 'abrirCaja']);
  caso('y cuando se libera, lo lee', /c\.js:2/.test(r.t) && !/Ojo/.test(r.t), r.t);
}

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exitCode = mal ? 1 : 0;
