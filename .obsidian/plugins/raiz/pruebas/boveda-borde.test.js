// Casos difíciles de boveda.js sobre un vault desechable: privacidad, índice, escritura fuera de la wiki, CRLF y un servidor MCP que no se cae.
const fs = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const BASE = carpetaTemporal('borde');
const V = path.join(BASE, 'vault');
const DATOS = path.join(BASE, 'datos');
const w = (rel, txt) => (fs.mkdirSync(path.dirname(path.join(V, rel)), { recursive: true }), fs.writeFileSync(path.join(V, rel), txt));
fs.mkdirSync(path.join(V, '.obsidian'), { recursive: true });
fs.writeFileSync(path.join(V, '.obsidian', 'app.json'), '{}');
w('Diario/Secreto.md', '---\nprivado: true\n---\n# Secreto\nMi contraseña del banco es hunter2 y la uso en todas partes.\n');
w('Diario/Etiquetada.md', '---\ntags:\n  - privado\n---\n# Etiquetada\nOtra cosa íntima sobre hunter2.\n');
w('Notas/Pública.md', '# Pública\nEsta nota enlaza a [[Secreto]] y a [[Árbol binario]].\n\n## Árboles\nUn árbol binario de búsqueda ordena los datos.\n');
w('Notas/Árbol binario.md', '---\nresumen: "Estructura de datos jerárquica"\n---\n# Árbol binario\nCada nodo tiene hasta dos hijos.\n\n```python\n# Esto NO es un título\ndef f(): pass\n```\n\n## Recorridos\nInorden, preorden y postorden.\n');
w('Ignorada/Oculta.md', '# Oculta\nsuperpalabraunica\n');
fs.writeFileSync(path.join(V, '.ignore'), 'Ignorada/\n');
w('Notas/Gigante.md', `# Gigante\nEl comienzo tiene un palabragigante.\n${'relleno '.repeat(400000)}palabrafinal\n`);
w('13 Wiki/Conceptos/Pila CRLF.md', '---\r\ntipo: wiki\r\nclase: concepto\r\nresumen: "x"\r\nactualizado: 2026-01-01\r\nrevisado: false\r\n---\r\n# Pila CRLF\r\n\r\n## Menciones\r\n- [[A]]: uno\r\n\r\n## Otra\r\nfin\r\n');
w('13 Wiki/Fuentes/Fuente.md', '# Fuente\ncontenido original\n');
w('13 Wiki/Registro.md', '# Registro\n');
w('13 Wiki/Datos/diario.csv', 'fecha,titulo,sueno\n2026-10-01,"Día, con coma",7\n2026-10-02,"Dijo ""hola""",\n2026-10-03,,8\n');
w('AGENTS.md', '# Reglas\n');
const run = (...a) => execFileSync(process.execPath, [BOVEDA, ...a, '--raiz', V], { encoding: 'utf8', env: { ...process.env, RAIZ_BOVEDA_DATOS: DATOS } });
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond && detalle ? `\n      → ${String(detalle).slice(0, 300).replace(/\n/g, ' | ')}` : ''}`); };
// Privacidad
for (const q of ['hunter2', 'contraseña banco', 'íntima']) { const r = run('buscar', q); caso(`privadas no salen en buscar "${q}"`, !/hunter2|Secreto\.md|Etiquetada\.md/.test(r.split('\n').slice(1).join('\n')), r); }
caso('privada no sale por seccion', /privada/.test(run('seccion', 'Secreto', 'Secreto')));
caso('privada no sale por esqueleto', /privada/.test(run('esqueleto', 'Secreto')));
caso('vecinos marca la privada sin mostrar contenido', !/hunter2/.test(run('vecinos', 'Pública')) && /privada/.test(run('vecinos', 'Pública')));
caso('explorar no expone la privada', !/hunter2|Secreto\.md/.test(run('explorar', 'Pública')), run('explorar', 'Pública'));
caso('camino hacia privada bloqueado', /privada/.test(run('camino', 'Pública', 'Secreto')));
// Índice
caso('.ignore respetado', /Sin resultados/.test(run('buscar', 'superpalabraunica')));
caso('de una nota gigante se lee el comienzo, y se dice que falta el resto', /Gigante\.md/.test(run('buscar', 'palabragigante')) && /Sin resultados.+Gigante\.md \(muy largo: solo leí el comienzo\)/.test(run('buscar', 'palabrafinal')), run('buscar', 'palabrafinal'));
caso('títulos dentro de código no cuentan', !/Esto NO es un título/.test(run('esqueleto', 'Árbol binario')), run('esqueleto', 'Árbol binario'));
caso('tildes: buscar "arbol" sin tilde encuentra "Árbol"', /Árbol binario/.test(run('buscar', 'arbol binario')));
caso('seccion por título parcial', /Inorden/.test(run('seccion', 'Árbol binario', 'recorr')));
// Datos con comas y comillas
const d = run('datos', '--columnas', 'titulo,sueno');
caso('datos: respeta comas y comillas del CSV', /"Día, con coma",7/.test(d) && /""hola""/.test(d), d);
caso('datos: filtro de fechas', !/2026-10-01/.test(run('datos', '--desde', '2026-10-02')));
// Escritura: intentos de salir de la wiki
const intentos = [
  ['crear', 'concepto', '../../../Hackeado', '--resumen', 'x'],
  ['crear', 'concepto', '..\\..\\Hackeado', '--resumen', 'x'],
  ['agregar', '../../AGENTS', 'Reglas', 'texto malicioso'],
  ['agregar', 'AGENTS', 'Reglas', 'texto malicioso'],
  ['agregar', 'Pública', 'Árboles', 'texto malicioso'],
  ['reemplazar', 'Fuente', 'Fuente', 'borrado'],
  ['agregar', 'Registro', 'Registro', 'falso'],
  ['agregar', 'pila crlf menciones', 'Menciones', 'aproximado'],
];
for (const a of intentos) { let r; try { r = run(...a); } catch (e) { r = String(e.stdout || e.message); } caso(`bloqueado: ${a.slice(0, 3).join(' ')}`, /error|Solo escribo|no se editan|genera Raíz|No encuentro|Clase/.test(r) && !/^Listo|^Creada/m.test(r), r); }
caso('AGENTS.md intacto', fs.readFileSync(path.join(V, 'AGENTS.md'), 'utf8') === '# Reglas\n');
caso('Pública intacta', !fs.readFileSync(path.join(V, 'Notas/Pública.md'), 'utf8').includes('malicioso'));
caso('Fuente intacta', fs.readFileSync(path.join(V, '13 Wiki/Fuentes/Fuente.md'), 'utf8') === '# Fuente\ncontenido original\n');
caso('nada creado fuera de 13 Wiki', !fs.existsSync(path.join(V, '..', 'Hackeado.md')) && !fs.existsSync(path.join(V, 'Hackeado.md')));
// CRLF: no debe cambiar los finales de línea de todo el archivo
run('agregar', 'Pila CRLF', 'Menciones', '- [[B]]: dos');
const crlf = fs.readFileSync(path.join(V, '13 Wiki/Conceptos/Pila CRLF.md'), 'utf8');
caso('CRLF: agrega en la sección correcta', /- \[\[A\]\]: uno\r?\n- \[\[B\]\]: dos/.test(crlf), crlf);
caso('CRLF: conserva los finales de línea', !/[^\r]\n/.test(crlf), JSON.stringify(crlf.slice(0, 120)));
caso('CRLF: actualiza la fecha', /actualizado: 20\d\d-\d\d-\d\d/.test(crlf) && !/2026-01-01/.test(crlf));
// Crear respuesta lleva resultado
run('crear', 'respuesta', 'Qué es un árbol', '--resumen', 'r', '--fuentes', 'Árbol binario', '--cuerpo', 'texto');
caso('respuesta nace con resultado vacío', /resultado: ""/.test(fs.readFileSync(path.join(V, '13 Wiki/Respuestas/Qué es un árbol.md'), 'utf8')));
caso('registrar rechaza tipos inventados', /Tipo:/.test(run('registrar', 'borrar', 'x')));
// MCP robusto
const p = spawn(process.execPath, [BOVEDA, 'mcp', '--raiz', V], { env: { ...process.env, RAIZ_BOVEDA_DATOS: DATOS } });
let buf = '';
const resp = [];
p.stdout.on('data', (x) => { buf += x; let i; while ((i = buf.indexOf('\n')) > -1) { resp.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
p.stdin.write('esto no es json\n');
p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'cosa/rara' }) + '\n');
for (let k = 2; k < 7; k++) p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: k, method: 'tools/call', params: { name: 'buscar', arguments: { consulta: 'árbol' } } }) + '\n');
p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'seccion', arguments: {} } }) + '\n');
setTimeout(() => {
  p.kill();
  caso('MCP: JSON inválido → error -32700', resp.some((r) => r.error?.code === -32700));
  caso('MCP: notificación sin respuesta', !resp.some((r) => r.id === undefined && !r.error));
  caso('MCP: método desconocido → -32601', resp.some((r) => r.id === 1 && r.error?.code === -32601));
  caso('MCP: 5 llamadas seguidas responden todas', [2, 3, 4, 5, 6].every((id) => resp.some((r) => r.id === id && r.result)));
  caso('MCP: argumentos faltantes no tumban el servidor', resp.some((r) => r.id === 9));
  console.log(`\n${ok} OK, ${mal} FALLA`);
  process.exit(mal ? 1 : 0);
}, 4000);
