// Una nota corta, consultada varias veces en la misma sesión: seguir buscando en ella cuesta más que leerla, así que va entera una vez.
// La primera consulta, las notas largas, las privadas y las otras sesiones siguen igual.
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const base = carpetaTemporal('sesion');
const V = path.join(base, 'vault');
const DATOS = path.join(base, 'datos');
fs.mkdirSync(path.join(V, '.obsidian'), { recursive: true });
fs.mkdirSync(DATOS);
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS };
const en = (sesion, ...a) => spawnSync(process.execPath, [BOVEDA, ...a], { cwd: V, encoding: 'utf8', env: { ...env, CLAUDE_CODE_SESSION_ID: sesion } }).stdout;
const w = (rel, txt) => {
  fs.mkdirSync(path.dirname(path.join(V, rel)), { recursive: true });
  fs.writeFileSync(path.join(V, rel), txt);
};
let ok = 0;
let mal = 0;
const caso = (nombre, cond, detalle = '') => {
  cond ? ok++ : mal++;
  console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 500).replace(/\n/g, ' | ')}` : ''}`);
};
const ENTERA = /Va entera/;
const relleno = (n, de) => Array.from({ length: n }, (_, i) => `- Punto ${i}: ${de} se revisa con calma y se anota lo que cambió esa semana.`).join('\n');

w('10 Agenda/Viaje a Chiloé.md', `---\nprofesor: Hugo Lira\n---\n# Viaje a Chiloé\n## Pasajes\nEl bus sale a las 07:15 desde el terminal sur.\n%% secreto: la sorpresa es para Ana %%\n## Alojamiento\nHostal Las Tejuelas, dos noches.\n\`\`\`dataviewjs\nconst oculto = 'panel';\n\`\`\`\n## Comida\nCuranto el sábado.\n${relleno(20, 'el equipaje')}\n`);
w('10 Agenda/Otro viaje.md', '# Otro viaje\n## Pasajes\nEl bus a Valdivia sale a las 09:00.\n');
w('12 Conocimiento/Botánica.md', `# Botánica\n## Helechos\nLos helechos se reproducen por esporas.\n${relleno(130, 'el helecho')}\n`);
w('12 Conocimiento/Enciclopedia.md', `# Enciclopedia\n## Volcanes\nEl volcán Osorno mide 2.652 metros.\n${relleno(400, 'el volcán')}\n`);
w('10 Agenda/Clave.md', '---\nprivado: true\n---\n# Clave\n## Caja fuerte\nEl número de la caja fuerte es 4471.\n');
w('14 Proyectos/Corto.md', `---\ntipo: proyecto\nestado: activo\nresumen: "Un diario con fotos"\nrepo: "github.com/x/corto"\n---\n# Corto\n## Contexto\nSe publica con \`make subir\`.\n## Estado actual\nFunciona en Android.\n## Decisiones\n${Array.from({ length: 20 }, (_, i) => `- 2025-03-${i + 1}: cambio ${i}.`).join('\n')}\n`);
w('14 Proyectos/Largo.md', `---\ntipo: proyecto\nestado: activo\n---\n# Largo\n## Estado actual\nFunciona en iOS.\n## Decisiones\n${Array.from({ length: 90 }, (_, i) => `- 2025-03-${i + 1}: se cambia el módulo ${i} porque el anterior duplicaba los datos del informe.`).join('\n')}\n`);

// ── La primera consulta no cambia; la segunda en la misma nota la trae entera
let s = en('a', 'buscar', 'viaje Chiloé pasajes bus');
caso('la primera búsqueda trae fragmentos, como siempre', !ENTERA.test(s) && /■ 10 Agenda\/Viaje a Chiloé\.md:\d+ · /.test(s) && /07:15/.test(s), s);
s = en('a', 'buscar', 'viaje Chiloé alojamiento hostal');
caso('la segunda en la misma nota la trae entera', ENTERA.test(s) && /07:15/.test(s) && /Las Tejuelas/.test(s) && /Curanto/.test(s) && /Punto 19/.test(s), s);
caso('dice que se responda desde ahí', /respóndelo desde aquí sin volver a buscar/.test(s), s);
caso('con sus títulos, sus líneas y sus propiedades', /## Alojamiento \(línea 8\)/.test(s) && /profesor: Hugo Lira/.test(s), s);
caso('lo que la nota no muestra tampoco sale: comentarios y paneles', !/sorpresa|oculto/.test(s), s);
caso('las demás notas siguen apareciendo, y la entera no se repite', /En otras notas:/.test(s) && /■ 10 Agenda\/Otro viaje\.md/.test(s) && (s.match(/Viaje a Chiloé\.md/g) || []).length === 1, s);
caso('la tercera vuelve a los fragmentos: ya la tiene', !ENTERA.test(en('a', 'buscar', 'viaje Chiloé comida curanto')));

// ── Cada sesión lleva su cuenta
caso('en otra sesión se empieza de nuevo', !ENTERA.test(en('b', 'buscar', 'viaje Chiloé pasajes bus')));
const archivo = path.join(DATOS, '.boveda-sesion.json');
const cuenta = JSON.parse(fs.readFileSync(archivo, 'utf8'));
cuenta.b.t -= 31 * 60000;
fs.writeFileSync(archivo, JSON.stringify(cuenta));
caso('tras media hora sin consultas, también', !ENTERA.test(en('b', 'buscar', 'viaje Chiloé alojamiento hostal')));
fs.writeFileSync(archivo, '{"b":{"t":1');
caso('con el archivo de la cuenta dañado, se busca igual', /Las Tejuelas/.test(en('b', 'buscar', 'viaje Chiloé alojamiento hostal')));
fs.writeFileSync(archivo, JSON.stringify({ b: { t: Date.now() } }));
caso('y si le falta una parte, también', /Las Tejuelas/.test(en('b', 'buscar', 'viaje Chiloé alojamiento hostal')));
fs.writeFileSync(archivo, JSON.stringify({ b: { t: Date.now(), notas: null } }));
caso('o si está vacía', /Las Tejuelas/.test(en('b', 'buscar', 'viaje Chiloé alojamiento hostal')));
for (let i = 0; i < 34; i++) en(`muchas-${i}`, 'seccion', 'Otro viaje', 'Pasajes');
caso('se conservan solo las 30 sesiones más recientes', Object.keys(JSON.parse(fs.readFileSync(archivo, 'utf8'))).length === 30);

// ── Leer sección por sección también cuenta
s = en('c', 'seccion', 'Viaje a Chiloé', 'Pasajes');
caso('la primera sección va sola', !ENTERA.test(s) && !/Tejuelas/.test(s), s);
s = en('c', 'seccion', 'Viaje a Chiloé', 'Alojamiento');
caso('la segunda sección de la misma nota la trae entera', ENTERA.test(s) && /Tejuelas/.test(s) && /07:15/.test(s) && /Curanto/.test(s), s);

// ── Mientras más larga la nota, más tarde conviene; una muy larga, nunca
const cuales = (sesion, consulta, veces) => Array.from({ length: veces }, (_, i) => (ENTERA.test(en(sesion, 'buscar', `${consulta} ${i}`)) ? i + 1 : 0)).filter(Boolean).join();
s = cuales('d', 'botánica helechos esporas', 9);
caso('una nota de unos 11.000 caracteres va entera a la tercera; si se insiste, más tarde otra vez (la conversación pudo resumirse)', s === '3,8', `${s} · ${fs.statSync(path.join(V, '12 Conocimiento/Botánica.md')).size}`);
s = cuales('e', 'enciclopedia volcanes Osorno', 12);
caso('una de más de 24.000 no va entera nunca', s === '', `${s} · ${fs.statSync(path.join(V, '12 Conocimiento/Enciclopedia.md')).size}`);

// ── Lo privado no sale, tampoco si se marca a mitad de la sesión
s = en('f', 'buscar', 'número caja fuerte') + en('f', 'buscar', 'número caja fuerte') + en('f', 'seccion', 'Clave', 'Caja fuerte');
caso('una nota privada no va entera', !/4471/.test(s) && !ENTERA.test(s), s);
en('g', 'buscar', 'viaje Valdivia bus pasajes');
w('10 Agenda/Otro viaje.md', '---\nprivado: true\n---\n# Otro viaje\n## Pasajes\nEl bus a Valdivia sale a las 09:00.\n');
s = en('g', 'buscar', 'viaje Valdivia bus') + en('g', 'seccion', 'Otro viaje', 'Pasajes');
caso('ni una que se marcó privada después de la primera consulta', !/09:00/.test(s), s);

// ── Un proyecto: si cabe en una respuesta, entero desde la primera vez
s = en('h', 'proyecto', 'ver', 'Corto');
caso('un proyecto corto se entrega entero', ENTERA.test(s) && /make subir/.test(s) && /cambio 0\./.test(s) && /cambio 19\./.test(s), s);
caso('con su estado, su resumen y su repo', /estado: activo/.test(s) && /Un diario con fotos/.test(s) && /github\.com\/x\/corto/.test(s), s);
s = en('h', 'proyecto', 'ver', 'Largo');
caso('de uno largo va el resumen, y dice que lo es', !ENTERA.test(s) && /las 6 últimas de 90/.test(s) && /Esto es un resumen/.test(s) && s.length < 4200, `${s.length} ${s}`);
fs.writeFileSync(path.join(V, '12 Conocimiento/Medidor.txt'), `El medidor marcó 40 litros en marzo.\n${'\n'.repeat(3.1e6)}El medidor marcó 90 litros en abril.\n`);
s = [1, 2, 3].map(() => en('medidor', 'buscar', 'medidor litros marzo')).join('\n');
caso('una que solo se leyó hasta la mitad no se da por entera', /marcó 40 litros/.test(s) && !ENTERA.test(s), s);
s = require('child_process').execFileSync(process.execPath, ['-e', `const b=require(${JSON.stringify(BOVEDA)});(async()=>{for(const q of ['a','b','c'])console.log(await b.buscar('viaje Chiloé '+q))})()`], { encoding: 'utf8', env });
caso('usada como biblioteca no lleva cuenta', !ENTERA.test(s), s);

// ── En el servidor MCP la cuenta vive en memoria: un proceso es una conversación
const otros = path.join(base, 'datos-mcp');
fs.mkdirSync(otros);
const conversar = (pedidos) => new Promise((listo) => {
  const p = spawn(process.execPath, [BOVEDA, 'mcp', '--perfil', 'proyectos'], { env: { ...env, RAIZ_BOVEDA_DATOS: otros } });
  const salidas = [];
  let resto = '';
  const pedir = () => p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: salidas.length, method: 'tools/call', params: pedidos[salidas.length] })}\n`);
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', (d) => {
    resto += d;
    for (let i; (i = resto.indexOf('\n')) > -1; resto = resto.slice(i + 1)) {
      salidas.push(JSON.parse(resto.slice(0, i)).result.content[0].text);
      if (salidas.length < pedidos.length) pedir();
      else p.stdin.end();
    }
  });
  p.on('close', () => listo(salidas));
  pedir();
});
const pide = (consulta) => ({ name: 'buscar', arguments: { consulta } });
(async () => {
  s = await conversar([pide('viaje Chiloé pasajes bus'), pide('viaje Chiloé alojamiento hostal'), pide('viaje Chiloé comida')]);
  caso('por MCP: fragmentos, entera, fragmentos', s.map((x) => ENTERA.test(x)).join() === 'false,true,false', s.map((x) => ENTERA.test(x)).join());
  caso('y no deja ningún archivo de cuenta', !fs.existsSync(path.join(otros, '.boveda-sesion.json')));
  s = await conversar([pide('viaje Chiloé alojamiento hostal')]);
  caso('otra conversación empieza de nuevo', !ENTERA.test(s[0]), s[0]);
  console.log(`\n${ok} OK, ${mal} FALLA`);
  process.exit(mal ? 1 : 0);
})();
