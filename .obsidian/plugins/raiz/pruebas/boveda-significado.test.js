// Buscar por lo que las palabras quieren decir: el diccionario, la memoria, las notas y dónde se arregla un error. Sin red ni modelos.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { BOVEDA, PLUGIN, carpetaTemporal } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('significado');
const V = path.join(base, 'vault');
const DATOS = path.join(base, 'datos');
fs.mkdirSync(DATOS, { recursive: true });
crearVault(V);
const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS };
const correr = (args, { cwd = base, input, extra = {}, bov = BOVEDA } = {}) => { const r = spawnSync(process.execPath, [bov, ...args], { cwd, env: { ...env, ...extra }, encoding: 'utf8', input }); return `${r.stdout}${r.stderr}`.trim(); };
const run = (...a) => correr(a);
const poner = (d, archivos) => { for (const [f, t] of Object.entries(archivos)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); } return d; };
const nota = (rel, t) => poner(V, { [rel]: t });
const orden = (s) => [...s.matchAll(/^■ (.+?)\.md/gm)].map((m) => path.basename(m[1]));

// ── El diccionario
const bin = fs.readFileSync(path.join(PLUGIN, 'significado.bin'));
const [palabras, dim, largo] = [4, 8, 12].map((i) => bin.readUInt32LE(i));
caso('el diccionario viene entero', bin.toString('latin1', 0, 4) === 'RSG1' && palabras === 40000 && bin.length === 16 + largo + (palabras * dim) / 2, `${palabras} ${dim} ${bin.length}`);

// ── Notas: otras palabras y otro idioma
nota('12 Conocimiento/Garden.md', '# Garden\n\n## Plants\nWater the tomatoes every two days and keep them away from frost.\n');
nota('12 Conocimiento/Bills.md', '# Bills\n\n## House\nThe electricity invoice arrives on the fifth of every month.\n');
nota('12 Conocimiento/Autos.md', '# Autos\n\n## Taller\nEl mecánico cambió las pastillas de freno en marzo.\n');
let s = run('buscar', '¿cada cuánto riego los tomates?');
caso('una pregunta en español encuentra la nota en inglés', orden(s)[0] === 'Garden', s);
caso('y dice con qué palabra calzó', /Calzó por significado: .*(riego|tomates) ≈ /.test(s), s);
s = run('buscar', 'reparación del vehículo');
caso('sin compartir palabras: vehículo y auto', orden(s)[0] === 'Autos', s);
const sin = correr(['buscar', 'reparación del vehículo'], { extra: { RAIZ_SIN_SIGNIFICADO: '1' } });
caso('sin el diccionario esa no aparece: es él quien la encuentra', orden(sin)[0] !== 'Autos', sin);
caso('la palabra exacta va antes que la parecida', orden(run('buscar', 'invoice'))[0] === 'Bills', run('buscar', 'invoice'));
s = run('buscar', 'zzqx tomates');
caso('lo que no existe se dice', /Ninguna nota usa: zzqx/.test(s), s);

// ── La respuesta repartida en dos notas
nota('12 Conocimiento/Faro Norte.md', '# Faro Norte\n\n## Historia\nEl faro lo diseñó Amalia Rojas, que después dirigió el puerto.\n');
nota('12 Conocimiento/Amalia Rojas.md', '# Amalia Rojas\n\n## Vida\nNació en Valdivia y estudió ingeniería.\n');
for (let i = 0; i < 12; i++) nota(`12 Conocimiento/Persona ${i}.md`, `# Persona ${i}\n\n## Vida\nNació en la ciudad ${i} y fue quien diseñó el puente número ${i}.\n`);
s = run('buscar', '¿en qué ciudad nació quien diseñó el Faro Norte?');
caso('si la mejor nota nombra a otra que también calza, esa sube', orden(s)[0] === 'Faro Norte' && orden(s).indexOf('Amalia Rojas') > 0 && orden(s).indexOf('Amalia Rojas') < 4, s);

// ── Lo privado sigue privado
nota('12 Conocimiento/Diagnóstico Reservado.md', '---\nprivado: true\n---\n# Diagnóstico Reservado\n\n## Detalle\nLa medicina secreta es xilofarmaco y se toma de noche.\n');
nota('12 Conocimiento/Salud.md', '# Salud\n\n## Controles\nVer [[Diagnóstico Reservado]] antes del control médico anual.\n');
s = run('buscar', 'diagnóstico del control médico') + run('buscar', 'medicamento nocturno') + run('buscar', 'xilofarmaco');
caso('ni por significado ni por una nota que la nombra sale una privada', !/La medicina secreta|■ [^\n]*Reservado|≈ [^\n]*xilofarmaco/.test(s) && /Salud/.test(s), s);

// ── Fragmentos: más de la primera, menos del resto
nota('12 Conocimiento/Extensa.md', `# Extensa\n\n## Todo\n${'La cuerda floja se tensa con calma y mucha paciencia cada mañana. '.repeat(20)}\n`);
for (let i = 0; i < 4; i++) nota(`12 Conocimiento/Otra ${i}.md`, `# Otra ${i}\n\n## Todo\n${`Una cuerda ${i} que nadie tensa porque se guarda en el depósito del barrio. `.repeat(12)}\n`);
const frags = run('buscar', 'tensar la cuerda floja').split('\n').filter((l) => l.startsWith('  ')).map((l) => l.length);
caso('de la primera se muestra más', frags[0] > 400 && frags[0] <= 560 && frags.slice(1).every((n) => n <= 310), frags.join());

// ── Un diccionario que falta o está dañado
const copia = path.join(base, 'copia');
fs.mkdirSync(copia);
fs.copyFileSync(BOVEDA, path.join(copia, 'boveda.js'));
const suelta = (q) => correr(['buscar', q], { bov: path.join(copia, 'boveda.js') });
caso('sin el archivo, sigue por palabras', orden(suelta('mecánico'))[0] === 'Autos' && !/Error|≈/.test(suelta('mecánico')), suelta('mecánico'));
for (const [n, b] of [['cortado', bin.subarray(0, 5000)], ['con las palabras y casi ningún significado', bin.subarray(0, 16 + largo + 640)], ['de otra cosa', Buffer.from('hola, no soy un diccionario')], ['vacío', Buffer.alloc(0)]]) {
  fs.writeFileSync(path.join(copia, 'significado.bin'), b);
  caso(`${n}, también`, orden(suelta('mecánico'))[0] === 'Autos' && !/Error/.test(suelta('mecánico')), suelta('mecánico'));
}

// ── Memoria
const A = path.join(base, 'app');
poner(A, { 'src/cobro.js': 'export function cobrar(monto) {\n  return pasarela(monto);\n}\n' });
spawnSync('git', ['init', '-q'], { cwd: A });
correr(['conectar', A, '--proyecto', 'Tienda', '--resumen', 'Vende cosas'], { cwd: V });
const MEM = path.join(V, '15 Agentes/Memoria/memoria.jsonl');
fs.mkdirSync(path.dirname(MEM), { recursive: true });
const recordar = (xs) => fs.writeFileSync(MEM, xs.map((x, i) => JSON.stringify({ id: `m-z${i}`, ts: new Date(Date.now() - (i + 1) * 86400000).toISOString(), tipo: 'decision', proyecto: 'Tienda', ...x })).join('\n') + '\n');
const enApp = (...a) => correr(a, { cwd: A });
const relleno = Array.from({ length: 80 }, (_, i) => ({ texto: `El informe ${i} del panel se genera de noche y pesa ${i * 3} KB.` }));
recordar([...relleno, { id: 'm-envio', texto: 'Los despachos salen solo de lunes a jueves, porque el courier no retira los viernes.' }, { id: 'm-pass', texto: 'Las contraseñas vencen cada 90 días por exigencia del seguro.' }]);
s = enApp('contexto', 'agenda la entrega del paquete para el cliente');
caso('un recuerdo dicho con otras palabras llega primero', (s.match(/^- .*\(m-\w+/m) || [''])[0].includes('m-envio'), s);
s = enApp('contexto', 'password expiration policy');
caso('y también desde otro idioma', (s.match(/^- .*\(m-\w+/m) || [''])[0].includes('m-pass'), s);
recordar([0, 1, 2].map((i) => ({ id: `m-igual${i}`, texto: `Cobrar con cobro de cobros, caso ${i}.` })));
s = enApp('contexto', 'cobrar');
caso('una palabra que está en todos no los esconde', /m-igual0/.test(s) && /m-igual2/.test(s), s);

// ── Ids cortos
recordar([{ id: 'm-aaaaaaaaabcd', texto: 'El logo va en la esquina izquierda.' }, { id: 'm-bbbbbbbbb9zz', texto: 'El pie de página lleva la dirección.' }, { id: 'm-cccccccc19zz', texto: 'El menú se cierra al tocar fuera.' }]);
s = enApp('contexto', 'logo, pie y menú de la página');
caso('un id se muestra corto si no se confunde con otro', /\(abcd · /.test(s) && /\(b9zz · /.test(s) && /\(19zz · /.test(s) && !/m-aaaa|m-bbbb|m-cccc/.test(s), s);
caso('y con el corto se puede pedir, confirmar que sirvió y olvidar', /logo va en la esquina/.test(enApp('memoria', 'ver', 'abcd')) && /sirvió/.test(enApp('memoria', 'sirvio', 'abcd')) && /Olvidado m-aaaaaaaaabcd/.test(enApp('memoria', 'olvidar', 'abcd')) && !/logo/.test(enApp('contexto', 'logo')), enApp('memoria', 'ver', 'abcd'));
caso('un final que comparten dos no elige por ti', /No tengo/.test(enApp('memoria', 'olvidar', '9zz')) && /pie de página/.test(enApp('contexto', 'pie')) && /menú/.test(enApp('contexto', 'menú')), enApp('memoria', 'olvidar', '9zz'));
recordar([{ id: 'm-dddddddd1234', texto: 'La caché dura diez minutos en el servidor.' }, { id: 'm-eeeeeeee1234', texto: 'La sesión dura una hora en el servidor.' }]);
s = enApp('contexto', 'cuánto dura en el servidor');
caso('dos con el mismo final se muestran más largos', /\(dd1234 · /.test(s) && /\(ee1234 · /.test(s) && /No tengo el recuerdo "1234"/.test(enApp('memoria', 'olvidar', '1234')), s);
caso('reemplazar también acepta el corto', /en lugar de m-dddddddd1234/.test(enApp('memoria', 'guardar', 'decision', 'La caché dura una hora en el servidor.', '--reemplaza', 'dd1234')), enApp('memoria', 'ver', 'dd1234'));

// ── El presupuesto se reparte: enteros hasta llenarlo y, en lo que sobra, líneas cortas
recordar(Array.from({ length: 40 }, (_, i) => ({ id: `m-f${i}`, texto: `La factura ${i} se emite al confirmar el pago, nunca antes, porque el contador exige que ambas fechas coincidan en el libro ${i}.` })));
s = enApp('contexto', 'emitir la factura', '--presupuesto', '500');
const enteros = (s.match(/^- .*en el libro \d+\. \(m-f\d+ · /gm) || []).length, cortos = (s.match(/^- .*… \(m-f\d+\)$/gm) || []).length;
caso('enteros los que más calzan, cortos los siguientes, sin pasarse', enteros >= 6 && cortos >= 4 && s.length / 4 < 560, `${enteros} ${cortos} ${s.length / 4}`);
s = enApp('contexto', 'emitir la factura', '--presupuesto', '3000');
caso('si caben todos, van todos enteros', (s.match(/^- .*en el libro \d+\. \(m-f\d+ · /gm) || []).length === 40, (s.match(/en el libro/g) || []).length);

// ── Segunda mirada: otras palabras, pocos recuerdos y sin repetir
const avisos = (prompt, id, cwd = A) => { const o = correr(['gancho'], { cwd, input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt, cwd, session_id: id }) }); return o ? JSON.parse(o).hookSpecificOutput.additionalContext : ''; };
recordar([...relleno, ...Array.from({ length: 30 }, (_, i) => ({ id: `m-hora${i}`, texto: `La hora de la sala ${i} se pide por la página con ${i + 2} días de aviso.` })), { id: 'm-tutor', texto: 'El consentimiento de un menor lo firma su representante legal registrado.' }]);
s = avisos('una niña vino con su tía a pedir hora por la página, ¿quién autoriza?', 'sesion-abc');
const llegaron = (s.match(/\(m-\w+/g) || []).map((x) => x.slice(1));
caso('con muchos recuerdos, el mensaje trae los parecidos y pide una segunda mirada', llegaron.length === 5 && /memoria mas "[^"]+" --de sesion/.test(s), s);
s = enApp('memoria', 'mas', 'consentimiento firma representante legal menor de edad tutor apoderado', '--de', 'sesion');
caso('la segunda mirada trae la regla escrita con otras palabras', (s.match(/^- .*/m) || [''])[0].includes('m-tutor'), s);
caso('pocos y ninguno repetido', (s.match(/^- /gm) || []).length <= 12 && !llegaron.some((id) => s.includes(`(${id} ·`)), s);
const otra = enApp('memoria', 'mas', 'consentimiento firma representante legal menor de edad tutor apoderado', '--de', 'sesion');
caso('ni la segunda vez', !otra.includes('m-tutor'), otra);
caso('en otro mensaje del mismo tema ya no se pide', !/memoria mas/.test(avisos('¿y si la niña vino con su tía a pedir hora por la página otro día?', 'sesion-abc')), '');
caso('en un tema nuevo, sí', /memoria mas/.test(avisos('el informe del panel de noche pesa demasiados KB', 'sesion-abc')), '');
s = enApp('contexto', 'pedir hora en la página');
caso('contexto también la ofrece, y recuerda lo que entregó', /memoria mas "/.test(s) && !(s.match(/^- .*\((m-\w+) · /gm) || []).some((l) => enApp('memoria', 'mas', 'hora sala página aviso').includes(l)), s);
recordar(relleno);
s = avisos('¿qué hace res.format() con el informe del panel y el objeto Accept del navegador?', 'sesion-ajena');
caso('si casi ninguna palabra del mensaje sale en los recuerdos, solo unos pocos', (s.match(/^- /gm) || []).length === 5, s);
caso('si las conocen, más, y los siguientes en corto', (avisos('el informe del panel de noche pesa demasiados KB', 'sesion-propia').match(/^- /gm) || []).length > 8, '');
recordar([{ id: 'm-solo', texto: 'La hora se pide por la página con dos días de aviso.' }]);
caso('con pocos recuerdos no se pide nada', !/memoria mas/.test(avisos('quiero pedir hora por la página', 'sesion-pocos') + enApp('contexto', 'pedir hora por la página')), '');
recordar([...relleno, { id: 'm-vino', texto: 'El traslado se cobra aparte.' }, { id: 'm-sala', texto: 'El traslado de sala se avisa al paciente.' }]);
avisos('cambia de sala al paciente de las diez', 'sesion-mix');
s = enApp('memoria', 'mas', 'traslado', '--de', 'sesion');
caso('la segunda mirada también tiene en cuenta el mensaje', (s.match(/^- .*/m) || [''])[0].includes('m-sala') || !/m-sala/.test(s), s);
caso('sin palabras, explica cómo', /sinónimos/.test(enApp('memoria', 'mas')), enApp('memoria', 'mas'));

// ── Cuándo hará falta: se anota al guardar y sirve para encontrarlo
recordar(relleno);
s = enApp('memoria', 'guardar', 'decision', 'La anulación de un cobro exige el perfil de gerencia.', '--cuando', 'me equivoqué de importe y quiero borrar el pago');
const idAnula = (s.match(/m-[a-z0-9]+/) || [''])[0];
caso('se guarda con el recuerdo y se ve al pedirlo', /Hace falta cuando: me equivoqué de importe/.test(enApp('memoria', 'ver', idAnula)), enApp('memoria', 'ver', idAnula));
s = enApp('contexto', 'puse mal el importe, ¿lo borro?');
caso('aparece aunque se pida con otras palabras, y sin gastar en mostrarlo', (s.match(/^- .*\(/m) || [''])[0].includes('anulación de un cobro') && !/me equivoqué/.test(s), s);
enApp('memoria', 'guardar', 'decision', 'La anulación de un cobro exige el perfil de gerencia.', '--cuando', 'devolver la plata de una venta');
caso('si ya estaba, se queda con lo último que se anotó', /Hace falta cuando: devolver la plata/.test(enApp('memoria', 'ver', idAnula)), enApp('memoria', 'ver', idAnula));
caso('tampoco acepta claves ahí', /No guardo eso/.test(enApp('memoria', 'guardar', 'hecho', 'El servidor de correo pide usuario.', '--cuando', 'password: hunter2hunter2')), '');

// ── Un error reportado: ¿dónde se arregla?
const relatos = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`tienda/vistas/pantalla${i}.py`, `def mostrar_${i}(request):\n    datos = leer(request)\n    return dibujar(datos, 'pantalla ${i}')\n\n\ndef guardar_${i}(request):\n    return escribir(request)\n`]));
const T = poner(path.join(base, 'tienda'), {
  ...relatos,
  'tienda/precios/calculo.py': 'class Calculadora:\n    def sumar_lineas(self, lineas):\n        return sum(l.monto for l in lineas)\n\n    def redondear_total(self, total):\n        return int(total)\n',
  'tienda/precios/impuestos.py': 'def aplicar_iva(total):\n    return total * 1.19\n\n\ndef quitar_iva(total):\n    return total / 1.19\n',
  'tienda/correo/envio.py': 'def despachar(mensaje):\n    conexion = abrir()\n    return conexion.send(mensaje)\n',
  'tests/test_calculo.py': 'def test_redondear_total():\n    assert Calculadora().redondear_total(10.6) == 11\n\n\ndef test_total_redondeado_al_pagar():\n    assert redondear_total(1.5) == 2\n',
});
spawnSync('git', ['init', '-q'], { cwd: T });
const donde = (q, n = 1) => { const o = correr(['contexto', q, '--alcance', 'codigo', '--repo', T]); const xs = []; let f = ''; for (const l of o.split('\n')) { const a = l.match(/^- (\S+?)(?::(\d+))?(?: (.*))?$/); if (a) { f = a[1]; if (a[2]) xs.push(`${f}#${(a[3] || '').split('(')[0]}`); } else if (f && /^ {2}\d+ /.test(l)) xs.push(`${f}#${l.trim().replace(/^\d+ /, '').split('(')[0]}`); } return n === 1 ? xs[0] || o : xs.slice(0, n).join(' '); };
const TRAZA = 'Falla al pagar\n\nAl confirmar la compra sale esto y se pierde el carrito:\n\n```\nTraceback (most recent call last):\n  File "/srv/app/tienda/vistas/pantalla3.py", line 6, in guardar_3\n    return escribir(request)\n  File "/srv/app/tienda/correo/envio.py", line 3, in despachar\n    return conexion.send(mensaje)\nOSError: conexión cerrada\n```\n';
caso('una traza lleva a la última función, no a la primera', donde(TRAZA) === 'tienda/correo/envio.py#despachar', donde(TRAZA, 5));
caso('una de JavaScript también', /src\/caja\.ts#cerrarCaja/.test((() => { const J = poner(path.join(base, 'js'), { 'src/caja.ts': 'export function abrirCaja() {\n  return 1;\n}\n\nexport function cerrarCaja(total: number) {\n  return total.toFixed(2);\n}\n', 'src/menu.ts': 'export function pintarMenu() {\n  return 2;\n}\n' }); spawnSync('git', ['init', '-q'], { cwd: J }); const o = correr(['contexto', 'No abre\n\nTypeError: x\n    at cerrarCaja (/home/u/app/src/caja.ts:6:16)\n    at processTicks (node:internal:1:1)', '--alcance', 'codigo', '--repo', J]); return o.replace(/- (\S+)\n {2}\d+ (\w+)/, '$1#$2').replace(/- (\S+?):\d+ (\w+)/, '$1#$2'); })()));
caso('un módulo escrito con puntos', donde('`tienda.precios.impuestos.quitar_iva` da mal') === 'tienda/precios/impuestos.py#quitar_iva', donde('`tienda.precios.impuestos.quitar_iva` da mal', 5));
const RUTA = 'Al guardar la pantalla 7 sale vacío; revisa tienda/correo/envio.py';
caso('una ruta nombrada pesa más que las palabras sueltas', donde(RUTA).startsWith('tienda/correo/envio.py'), donde(RUTA, 5));
caso('las pruebas no van antes que el código', donde('redondear_total deja mal el total') === 'tienda/precios/calculo.py#Calculadora.redondear_total', donde('redondear_total deja mal el total', 5));
caso('salvo que se pregunte por ellas', donde('las pruebas (tests) de redondear total').startsWith('tests/'), donde('las pruebas (tests) de redondear total', 5));
s = correr(['contexto', 'el iva del total', '--alcance', 'codigo', '--repo', T]);
caso('la ruta se escribe una vez y la firma va corta', /^- tienda\/precios\/impuestos\.py\n {2}\d+ (aplicar|quitar)_iva\(total\)/m.test(s) && !/\bdef \w/.test(s) && !/\(self/.test(s), s);
const gordo = poner(path.join(base, 'gordo'), {
  ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`src/otro${i}.py`, `def dibujar_${i}(x):\n    return x + ${i}\n`])),
  'src/todo.py': Array.from({ length: 12 }, (_, i) => `def cobrar_cuota_${i}(cuota):\n    return cobrar(cuota, ${i})\n`).join('\n'),
  'src/banco.py': 'def transferir(cuota):\n    # Mueve el dinero después de cobrar\n    return cobrar(cuota)\n',
});
spawnSync('git', ['init', '-q'], { cwd: gordo });
s = correr(['contexto', 'cobrar la cuota', '--alcance', 'todo', '--repo', gordo]);
caso('un archivo con muchas funciones parecidas no tapa a los demás', /src\/banco\.py/.test(s) && (s.match(/cobrar_cuota_/g) || []).length >= 4, s);

// ── Lo que llega solo al pegar un error
const gancho = (prompt, cwd = A, id = 's1') => { const o = correr(['gancho'], { cwd, input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt, cwd, session_id: id }) }); return o ? JSON.parse(o).hookSpecificOutput.additionalContext : ''; };
correr(['conectar', T, '--proyecto', 'Precios', '--resumen', 'x'], { cwd: V });
s = gancho(`${TRAZA}\n${'Pasa siempre en producción y nunca en mi equipo, no sé por qué. '.repeat(5)}¿Será escribir() o leer()?`, T);
caso('al pegar un error largo llega dónde mirar, no quién usa lo que nombra', /tienda\/correo\/envio\.py:1 despachar|tienda\/correo\/envio\.py\n {2}1 despachar/.test(s) && !/uso\(s\)/.test(s), s);
s = gancho('cambia aplicar_iva() para que reciba la tasa', T, 's2');
caso('al nombrar una función en un mensaje corto, quién la usa', /aplicar_iva/.test(s) && /uso/.test(s), s);
caso('todo eso cabe en unos cientos de tokens', gancho(TRAZA.repeat(6), T, 's3').length < 3700, gancho(TRAZA.repeat(6), T, 's4').length);

// ── Un error pegado nombra de todo: pocos recuerdos, y no se pide buscar más
recordar([...relleno, ...'abcdefghij'.split('').map((x) => ({ id: `m-e${x}`, texto: `Al confirmar la compra en la sucursal ${x} se perdía el carrito.` }))].map((m) => ({ ...m, proyecto: 'Precios' })));
s = gancho('Al confirmar la compra en la sucursal se perdía el carrito. '.repeat(30) + TRAZA, T, 's5');
caso('con muchos recuerdos parecidos, trae solo unos pocos y va a lo suyo', (s.match(/^- Al confirmar/gm) || []).length === 5 && !/memoria mas/.test(s) && /tienda\/correo\/envio\.py/.test(s), s);

// ── En el servidor MCP, que sigue vivo entre consultas, lo calculado para buscar no se guarda con los recuerdos
const pedir = (id, name, args) => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
recordar([{ id: 'm-logo', texto: 'El logo va en la esquina izquierda.' }]);
const mcp = spawnSync(process.execPath, [BOVEDA, 'mcp', '--perfil', 'agente'], { cwd: A, env, encoding: 'utf8', input: [JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }), pedir(2, 'memoria', { accion: 'contexto', consulta: 'logo' }), pedir(3, 'memoria', { accion: 'compactar' }), pedir(4, 'memoria', { accion: 'contexto', consulta: 'logo' })].join('\n') + '\n' });
const guardado = fs.readFileSync(MEM, 'utf8');
caso('compactar después de buscar no ensucia la memoria', !/"(pal|van|k)":/.test(guardado) && /m-logo/.test(guardado) && (mcp.stdout.match(/El logo va en la esquina/g) || []).length === 2 && /1 líneas → 1 recuerdos/.test(mcp.stdout), `${guardado} ${mcp.stdout.slice(-600)} ${mcp.stderr}`);

console.log(`${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
