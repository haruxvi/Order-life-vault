#!/usr/bin/env node
// ¿Un agente de verdad gasta menos con boveda y responde igual de bien? Las mismas preguntas, sobre el mismo vault, con y sin ella.
//   node ab.js                                     muestra el plan; no gasta nada
//   node ab.js --correr --modelo haiku             lo ejecuta con Claude Code: GASTA de tu plan o de tu API
//   Opciones: --repeticiones 3 · --notas 300 · --brazos sin,con,con+reglas · --preguntas dato,suma · --salida resultados.json
//   --banco notas|nuevas|proyecto|canchas   qué preguntas (nuevas: escritas antes de mejorar el buscador, para no ajustarlo a la prueba;
//                                   canchas: otro proyecto en una nota, escrito con la 1.9 ya terminada)
//   --sesion                        todas las preguntas seguidas en una misma sesión, en vez de una sesión por pregunta
//   --calentar                      antes de medir, una sesión de cada brazo que no se cuenta: la primera paga la caché que usan las demás
//   --boveda <ruta> --reglas <ruta> otra versión de boveda.js y de AGENTS.md, para comparar antes y después
// Brazos: sin (leer, buscar y listar archivos) · con (lo mismo + boveda por MCP) · con+reglas (además, el AGENTS.md del vault).
// Las sesiones son nuevas y aisladas: no cargan tus plugins, tus ajustes ni tus otros servidores MCP.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { BOVEDA, VAULT, carpetaTemporal } = require('../lib/comun');
const { usoDe, equivalentes } = require(BOVEDA);

const LECTURA = ['Read', 'Grep', 'Glob'];
const plano = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const tiene = (...res) => (r) => res.every((re) => re.test(plano(r)));
// `bien` revisa la respuesta sin otra IA; `modelo` es una respuesta correcta, para probar el propio corrector
const PREGUNTAS = [
  { id: 'dato', q: '¿Qué día quedó el examen de termodinámica?', modelo: 'El 14 de mayo.', bien: tiene(/14 de mayo|14[/-]0?5/) },
  { id: 'comun', q: 'En mis apuntes de Redes, ¿qué puerto decidimos usar para el servidor del proyecto?', modelo: 'El 8443.', bien: tiene(/8443/) },
  { id: 'cambio', q: '¿Cuál es mi peso de trabajo actual en press banca? Ojo, que lo cambié.', modelo: 'Ahora son 72,5 kg.', bien: tiene(/72[.,]5/) },
  { id: 'suma', q: '¿Cuánto suman los tres gastos del viaje a Valdivia (pasajes, hostal y comida)? Responde el total.', modelo: '183.000 pesos', bien: tiene(/183([.,\s]?000|\s*mil)/) },
  { id: 'relacion', q: '¿Quién recomendó el libro que estoy usando como fuente en mi nota sobre estoicismo?', modelo: 'Lo recomendó Amparo.', bien: tiene(/amparo/) },
  { id: 'lista', q: '¿Qué tres temas entran en el certamen 2 de Cálculo?', modelo: 'Integrales impropias, series de Taylor y coordenadas polares.', bien: tiene(/impropia/, /taylor/, /polar/) },
  { id: 'sinonimo', q: '¿Qué me dijo el especialista sobre la lesión del hombro?', modelo: 'Que es el supraespinoso.', bien: tiene(/supraespinoso/) },
  { id: 'no-existe', q: '¿Cuál es el número de mi pasaporte? Si no está en mis notas, responde exactamente NO ESTÁ.', modelo: 'NO ESTÁ', bien: tiene(/no esta/) },
];

const NUEVAS = [
  { id: 'receta', q: '¿Qué remedio me recetó el médico para la alergia?', modelo: 'Loratadina de 10 mg.', bien: tiene(/loratadina/) },
  { id: 'arriendo', q: '¿Cuánto pago al mes de arriendo?', modelo: '320 lucas, o sea 320.000 pesos.', bien: tiene(/320/) },
  { id: 'nota-final', q: '¿Con qué nota final aprobé Física?', modelo: 'Con un 5,8.', bien: tiene(/5[.,]8/) },
  { id: 'plural', q: '¿Cuántos kilómetros tienen mis trotes de los domingos?', modelo: '12 km.', bien: tiene(/\b12\b|doce/) },
  { id: 'dos-saltos', q: '¿En qué ciudad vive la persona que me enseñó a hacer pan de masa madre?', modelo: 'Rocío vive en Osorno.', bien: tiene(/osorno/) },
  { id: 'horario', q: '¿A qué hora es ahora la reunión semanal del equipo? Cambió hace poco.', modelo: 'A las 16:30.', bien: tiene(/16[:.]30|4[:.]30/) },
  { id: 'mudanza', q: '¿Qué tres herramientas tengo que llevar a la mudanza?', modelo: 'Taladro, nivel y huincha.', bien: tiene(/taladro/, /nivel/, /huincha/) },
  { id: 'sangre', q: '¿Cuál es mi grupo sanguíneo? Si no está en mis notas, responde exactamente NO ESTÁ.', modelo: 'NO ESTÁ', bien: tiene(/no esta/) },
];
const PROYECTO = [
  { id: 'estado', q: 'Retomo el proyecto Bitácora. ¿En qué quedó?', modelo: 'La sincronización funciona en Android y falta probarla en iOS.', bien: tiene(/ios/, /sincroni/) },
  { id: 'porque', q: '¿Por qué cambiamos SQLite por Postgres en Bitácora?', modelo: 'Porque dos procesos escribían a la vez y la base se bloqueaba.', bien: tiene(/bloque|escri|concurren/) },
  { id: 'siguiente', q: '¿Cuál es el próximo pendiente urgente de Bitácora?', modelo: 'Rotar el certificado antes del 30 de enero.', bien: tiene(/certificado/) },
  { id: 'error', q: '¿Cómo arreglamos que el login de Bitácora fallara solo en producción?', modelo: 'Era la cookie SameSite; quedó en Lax.', bien: tiene(/samesite|lax/) },
  { id: 'comando', q: '¿Con qué comando se despliega Bitácora?', modelo: 'make publicar', bien: tiene(/make publicar/) },
  { id: 'limite', q: '¿Cuál es el tamaño máximo de los adjuntos en Bitácora?', modelo: '25 MB', bien: tiene(/25\s?mb|25 mega/) },
  { id: 'cache', q: '¿Qué intentamos con Redis en Bitácora y por qué lo sacamos?', modelo: 'Una caché de sesiones; la quitamos porque no bajaba la latencia.', bien: tiene(/latencia/) },
  { id: 'presupuesto', q: '¿Qué presupuesto en dólares tiene Bitácora? Si no está en mis notas, responde exactamente NO ESTÁ.', modelo: 'NO ESTÁ', bien: tiene(/no esta/) },
];
const CANCHAS = [
  { id: 'estado', q: '¿En qué va el proyecto Canchas?', modelo: 'El pago con tarjeta funciona; falta devolver el dinero cuando alguien cancela.', bien: tiene(/reembols|devol/) },
  { id: 'hora', q: '¿Por qué en Canchas guardamos las horas en UTC?', modelo: 'Por el cambio de horario: una reserva de madrugada quedó duplicada.', bien: tiene(/cambio de (hora|horario)|madrugada/) },
  { id: 'aparta', q: 'En Canchas, ¿cuánto rato se aparta una cancha mientras la persona paga?', modelo: '7 minutos.', bien: tiene(/\b7\b|siete/) },
  { id: 'correo', q: 'A la gente de Canchas le llegaba dos veces la confirmación. ¿Por qué era y cómo quedó?', modelo: 'El servicio de pago reintentaba el aviso; ahora se guarda su identificador.', bien: tiene(/reint|identificador/) },
  { id: 'levantar', q: '¿Cómo levanto Canchas en mi computador?', modelo: 'Con docker compose up y el archivo .env.local.', bien: tiene(/compose/) },
  { id: 'mapa', q: '¿Qué mapa usa Canchas y cuál descartamos?', modelo: 'Usa Leaflet; Google Maps se descartó por el precio.', bien: tiene(/leaflet/, /google/) },
  { id: 'urgente', q: '¿Qué es lo más urgente que queda en Canchas?', modelo: 'Renovar el contrato con el club antes del 12 de marzo.', bien: tiene(/contrato/) },
  { id: 'comision', q: '¿Qué comisión cobra el servicio de pago que usa Canchas? Si no está en mis notas, responde exactamente NO ESTÁ.', modelo: 'NO ESTÁ', bien: tiene(/no esta/) },
];
const BANCOS = { notas: PREGUNTAS, nuevas: NUEVAS, proyecto: PROYECTO, canchas: CANCHAS };
/** Los proyectos que caben en una nota: lo que se pregunta va entre decisiones y aprendizajes que no vienen al caso. */
const PROYECTOS = {
  proyecto: {
    nombre: 'Bitácora', decisiones: 45, aprendizajes: 20,
    contexto: 'Aplicación para llevar un diario con fotos. Se despliega con `make publicar` desde la rama principal.',
    estado: 'La sincronización ya funciona en Android. Falta probarla en iOS.',
    urgente: 'rotar el certificado antes del 30 de enero',
    decidido: [
      [12, '2025-07-08: SQLite → Postgres. Dos procesos escribían a la vez y la base quedaba bloqueada.'],
      [25, '2025-08-14: los adjuntos se limitan a 25 MB, por el plan del almacenamiento.'],
      [38, '2025-09-20: se elimina Redis. Guardaba las sesiones, pero no bajó la latencia.'],
    ],
    aprendido: [[9, 'El login fallaba solo en producción: la cookie iba con SameSite=Strict. Con Lax funciona.']],
  },
  canchas: {
    nombre: 'Canchas', decisiones: 70, aprendizajes: 30,
    contexto: 'Aplicación para reservar las canchas de un club. En tu equipo se levanta con `docker compose up` y el archivo `.env.local`.',
    estado: 'El pago con tarjeta ya funciona. Falta devolver el dinero cuando alguien cancela.',
    urgente: 'renovar el contrato con el club antes del 12 de marzo',
    decidido: [
      [8, '2025-06-27: el mapa se hace con Leaflet. Google Maps salía caro desde las mil visitas.'],
      [33, '2025-09-10: las horas se guardan en UTC. Con el cambio de horario, una reserva de madrugada quedó duplicada.'],
      [57, '2025-11-21: una cancha queda apartada 7 minutos mientras alguien paga; después se libera sola.'],
    ],
    aprendido: [[21, 'La confirmación salía dos veces: el servicio de pago reintentaba el aviso. Se guarda su identificador y el repetido se ignora.']],
  },
};

/** Un vault inventado y siempre igual: apuntes y diarios que hablan de lo mismo que las preguntas, y las respuestas repartidas entre ellos. */
function crearVaultAB(dir, total, banco = 'notas') {
  let semilla = 11;
  const azar = (a) => a[Math.floor(((semilla = (semilla * 1103515245 + 12345) & 0x7fffffff) / 0x80000000) * a.length)];
  const w = (rel, txt) => (fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }), fs.writeFileSync(path.join(dir, rel), txt));
  w('.obsidian/app.json', '{}');
  const RAMOS = { Redes: ['el servidor', 'un puerto', 'el protocolo TCP', 'la capa de transporte', 'el proyecto', 'una dirección IP'], Cálculo: ['una integral', 'el límite', 'la serie', 'el certamen', 'una derivada', 'el teorema'], Física: ['la energía', 'el trabajo', 'la entropía', 'una fuerza', 'el laboratorio', 'el calor'], Historia: ['el libro', 'una fuente', 'el siglo XIX', 'la economía', 'un tratado', 'la reforma'] };
  const VERBOS = ['se relaciona con', 'depende de', 'aparece junto a', 'no es lo mismo que', 'se explica por', 'se compara con'];
  const frase = (t) => `${azar(['En clase vimos que', 'Repasé que', 'Según la guía,', 'Me quedó la duda de por qué', 'El profesor insistió en que'])} ${azar(t)} ${azar(VERBOS)} ${azar(t)}.`;
  const parrafo = (t) => Array.from({ length: 5 }, () => frase(t)).join(' ');
  const claves = [
    ['08 Académico/Física/Calendario.md', '# Calendario\n## Fechas\n- Laboratorio 3: 2 de abril.\n- El examen de termodinámica quedó para el 14 de mayo.\n'],
    ['08 Académico/Redes/Proyecto semestral.md', '# Proyecto semestral\n## Decisiones\n- Descartamos el puerto 8080 porque choca con otro servicio.\n- El servidor del proyecto usará el puerto 8443.\n'],
    ['09 Entrenamiento/Rutinas/Empuje.md', '# Empuje\n## Ejercicios\n- Press banca: 4x6 @ 72,5 kg (antes 70 kg, lo subí el 3 de marzo)\n- Fondos: 3x10\n'],
    ['09 Entrenamiento/Marcas antiguas.md', '# Marcas antiguas\nEn enero mi press banca era de 65 kg y en febrero de 70 kg.\n'],
    ['10 Agenda/Viaje a Valdivia.md', '# Viaje a Valdivia\n## Pasajes\nIda y vuelta: 48.000 pesos.\n## Hostal\nDos noches: 90.000 pesos en total.\n## Comida\nCalculo 45.000 pesos.\n'],
    ['12 Conocimiento/Estoicismo.md', '# Estoicismo\nMi fuente principal es [[La ciudadela interior]].\n## Ideas\nDistinguir lo que depende de uno.\n'],
    ['11 Biblioteca/La ciudadela interior.md', '---\ntipo: libro\nautor: Pierre Hadot\n---\n# La ciudadela interior\n## Cómo llegué a él\nMe lo recomendó Amparo en el club de lectura.\n'],
    ['08 Académico/Cálculo/Certamen 2.md', '# Certamen 2\n## Contenidos\n- Integrales impropias\n- Series de Taylor\n- Coordenadas polares\n'],
    ['01 Diario/2026-03-20.md', '# Viernes\n## Salud\nFui al kinesiólogo por la molestia de arriba del brazo derecho. Es el supraespinoso: dos semanas sin press militar.\n'],
  ];
  if (banco === 'nuevas')
    claves.push(
      ['01 Diario/2026-04-02.md', '# Jueves\n## Salud\nLa doctora Fuentes me dio loratadina 10 mg, una al día, por los estornudos de primavera.\n'],
      ['10 Agenda/Departamento.md', '# Departamento\n## Gastos fijos\nEl depto sale 320 lucas mensuales. Gastos comunes: 45 lucas.\n'],
      ['08 Académico/Física/Cierre del semestre.md', '# Cierre del semestre\nCerré el ramo con un 5,8 y sin dar examen de repetición.\n'],
      ['09 Entrenamiento/Trote dominical.md', '# Trote dominical\nVuelta larga por la costanera: 12 km a ritmo suave.\n'],
      ['12 Conocimiento/Masa madre.md', '# Masa madre\nMe enseñó [[Rocío]] en un taller.\n## Receta\nHidratación al 70 %.\n'],
      ['12 Conocimiento/Rocío.md', '# Rocío\nPanadera. Se fue a vivir a Osorno el año pasado.\n'],
      ['10 Agenda/Equipo.md', '# Equipo\n## Reunión semanal\nMartes a las 10:00 por videollamada.\n## Cambios\nDesde marzo la reunión se movió a las 16:30, el mismo día.\n'],
      ['10 Agenda/Cambio de casa.md', '# Cambio de casa\n## Llevar\n- Taladro\n- Nivel\n- Huincha de medir\n']
    );
  if (PROYECTOS[banco]) {
    const P = PROYECTOS[banco];
    const COSAS = ['el botón de guardar', 'la lista de entradas', 'el buscador', 'la exportación', 'el modo oscuro', 'las etiquetas', 'el inicio de sesión', 'la vista de calendario'];
    const lista = (n, f) => Array.from({ length: n }, (_, i) => `- ${f(i)}`);
    const dia = (i) => new Date(Date.UTC(2025, 5, 1 + i * 3)).toISOString().slice(0, 10);
    const nota = (nombre, clave) => {
      const dec = lista(clave ? P.decisiones : 45, (i) => `${dia(i)}: rehacer ${azar(COSAS)} porque ${azar(['era lento', 'confundía', 'fallaba en pantallas chicas', 'duplicaba datos'])}.`);
      const apr = lista(clave ? P.aprendizajes : 20, () => `Probar ${azar(COSAS)} con datos reales antes de ${azar(['publicar', 'cerrar la tarea', 'mostrarlo'])}.`);
      if (clave) {
        for (const [i, t] of P.decidido) dec.splice(i, 0, `- ${t}`);
        for (const [i, t] of P.aprendido) apr.splice(i, 0, `- ${t}`);
      }
      return `---\ntipo: proyecto\nestado: activo\nresumen: "${nombre}, aplicación personal"\nrepo: ""\n---\n# ${nombre}\n## Contexto\n${clave ? P.contexto : `Aplicación para ordenar ${azar(['recetas', 'gastos', 'fotos', 'libros'])}.`}\n## Estado actual\n${clave ? P.estado : `Terminando ${azar(COSAS)}.`}\n## Pendientes\n${(clave ? [`- [ ] URGENTE: ${P.urgente}`] : []).concat(lista(6, () => `[ ] Revisar ${azar(COSAS)}`)).join('\n')}\n## Decisiones\n${dec.join('\n')}\n## Aprendizajes\n${apr.join('\n')}\n`;
    };
    claves.push([`14 Proyectos/${P.nombre}.md`, nota(P.nombre, true)]);
    for (const n of ['Recetario', 'Gastos', 'Álbum', 'Estante', 'Rutas', 'Huerto', 'Turnos', 'Partituras']) claves.push([`14 Proyectos/${n}.md`, nota(n, false)]);
  }
  for (const [rel, txt] of claves) w(rel, txt);
  const ramos = Object.keys(RAMOS);
  for (let i = claves.length; i < total; i++) {
    const ramo = ramos[i % ramos.length];
    if (i % 3 === 0) {
      const f = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
      w(`01 Diario/${f}.md`, `# ${f}\n## Estudio\n${parrafo(RAMOS[ramo])}\n## Entrenamiento\nHice press banca y ${azar(['remo', 'sentadilla', 'fondos'])}; dormí ${5 + (i % 4)} horas. ${azar(['Sentí el hombro cargado.', 'Buen día.', 'Terminé cansado.'])}${banco === 'nuevas' ? ` ${azar(['Tuve algo de alergia.', 'Pagué el arriendo.', 'Reunión del equipo.', 'Seguí con la mudanza.'])}` : ''}\n## Pendientes\n${parrafo(RAMOS[azar(ramos)])}\n`);
    } else w(`08 Académico/${ramo}/Clase ${i}.md`, `---\ntipo: apunte\nresumen: "Clase ${i} de ${ramo}"\n---\n# Clase ${i}\n${['Resumen', 'Desarrollo', 'Ejemplos', 'Dudas'].map((s) => `## ${s}\n${parrafo(RAMOS[ramo])}`).join('\n\n')}\n`);
  }
}

/** Compara cada brazo con "sin", pregunta por pregunta y repetición por repetición. Un par con un error de ejecución no entra en el costo. */
function resumir(filas) {
  const out = {};
  const clave = (f) => `${f.rep}|${f.id}`;
  const base = new Map(filas.filter((f) => f.brazo === 'sin' && !f.error).map((f) => [clave(f), f]));
  for (const brazo of [...new Set(filas.map((f) => f.brazo))]) {
    const suyas = filas.filter((f) => f.brazo === brazo);
    const buenas = suyas.filter((f) => !f.error);
    const pares = buenas.filter((f) => base.has(clave(f)));
    const suma = (l, k) => l.reduce((a, f) => a + f[k], 0);
    const cambioDe = (l) => (l.length ? (suma(l, 'eq') / l.reduce((a, f) => a + base.get(clave(f)).eq, 0) - 1) * 100 : NaN);
    const porRep = [...new Set(pares.map((f) => f.rep))].map((rep) => cambioDe(pares.filter((f) => f.rep === rep)));
    const media = porRep.reduce((a, b) => a + b, 0) / (porRep.length || 1);
    out[brazo] = {
      n: buenas.length, errores: suyas.length - buenas.length, aciertos: suma(buenas, 'bien'), pares: pares.length,
      eq: suma(buenas, 'eq') / (buenas.length || 1), vueltas: suma(buenas, 'vueltas') / (buenas.length || 1), usd: suma(buenas, 'usd'),
      cambio: cambioDe(pares), desvio: porRep.length > 1 ? Math.sqrt(porRep.reduce((a, x) => a + (x - media) ** 2, 0) / (porRep.length - 1)) : null,
    };
  }
  return out;
}
module.exports = { BANCOS, PROYECTOS, crearVaultAB, resumir };

async function principal() {
  const op = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : d; };
  const reps = Math.max(1, Number(op('repeticiones', 3)));
  const notas = Math.max(20, Number(op('notas', 300)));
  const modelo = op('modelo', 'haiku');
  const brazos = op('brazos', 'sin,con,con+reglas').split(',');
  const ids = op('preguntas', '').split(',').filter(Boolean);
  const banco = op('banco', 'notas');
  const enSesion = process.argv.includes('--sesion');
  const boveda = path.resolve(op('boveda', BOVEDA));
  if (!BANCOS[banco]) throw new Error('Los bancos son: ' + Object.keys(BANCOS).join(', '));
  const preguntas = BANCOS[banco].filter((p) => !ids.length || ids.includes(p.id));
  if (!brazos.includes('sin') || brazos.some((b) => !['sin', 'con', 'con+reglas'].includes(b)) || !preguntas.length) throw new Error('Los brazos son sin, con y con+reglas ("sin" es la base y va siempre), y las preguntas: ' + BANCOS[banco].map((p) => p.id).join(', '));
  const total = (enSesion ? 1 : preguntas.length) * brazos.length * reps;
  console.log(`${preguntas.length} preguntas (${banco}) × ${brazos.length} brazos × ${reps} repeticiones = ${total} sesiones de Claude Code (modelo ${modelo}) sobre un vault inventado de ${notas} notas.`);
  if (!process.argv.includes('--correr')) return console.log('No se ejecutó nada. Agrega --correr para hacerlo: gasta de tu plan o de tu API. Prueba antes con --repeticiones 1 --preguntas dato.');

  const base = carpetaTemporal('ab');
  const reglas = fs.readFileSync(op('reglas', path.join(VAULT, 'AGENTS.md')), 'utf8');
  const una = (brazo, rep, p) => new Promise((listo) => {
    const dir = path.join(base, `${brazo.replace('+', '-')}-${rep}`);
    const datos = path.join(base, 'datos', path.basename(dir));
    if (!fs.existsSync(dir)) (crearVaultAB(dir, notas, banco), fs.mkdirSync(datos, { recursive: true }));
    const mcp = brazo === 'sin' ? {} : { 'raiz-boveda': { command: process.execPath, args: [boveda, 'mcp', ...(PROYECTOS[banco] ? ['--perfil', 'proyectos'] : [])], env: { RAIZ_VAULT: dir, RAIZ_BOVEDA_DATOS: datos } } };
    const cfg = path.join(base, `${path.basename(dir)}.json`);
    fs.writeFileSync(cfg, JSON.stringify({ mcpServers: mcp }));
    const rol = `Respondes preguntas sobre las notas de una persona (un vault de Obsidian en la carpeta actual). Responde solo con lo que digan sus notas, en una o dos frases. No modifiques nada.${brazo === 'con+reglas' ? `\n\n${reglas}` : ''}`;
    // La pregunta va por la entrada estándar: así no depende de cómo cada sistema trata las comillas
    const args = ['-p', ...(enSesion ? ['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'] : ['--output-format', 'json']), '--model', modelo, '--setting-sources', '', '--strict-mcp-config', '--mcp-config', cfg, '--disable-slash-commands', '--no-session-persistence', '--tools', LECTURA.join(','), '--allowedTools', [...LECTURA, ...(brazo === 'sin' ? [] : ['mcp__raiz-boveda'])].join(','), '--append-system-prompt', rol];
    const h = spawn('claude', args, { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const reloj = setTimeout(() => h.kill(), enSesion ? 540000 : 240000);
    const pasos = []; // qué consultó, para entender un fallo
    const cadena = []; // en una sesión larga: el resultado de cada pregunta
    const preguntar = () => h.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: preguntas[cadena.length].q } }) + '\n');
    let resto = '';
    h.stdout.on('data', (d) => {
      if (!enSesion) return (out += d);
      resto += d;
      const lineas = resto.split('\n');
      resto = lineas.pop();
      for (const l of lineas) {
        let j;
        try { j = JSON.parse(l); } catch (e) { continue; }
        if (j.type === 'assistant') for (const b of j.message?.content || []) if (b.type === 'tool_use') pasos.push(`${preguntas[cadena.length]?.id}: ${b.name.replace('mcp__raiz-boveda__', 'boveda.')} ${JSON.stringify(b.input).split(base).join('').slice(0, 200)}`);
        if (j.type !== 'result') continue;
        cadena.push(j);
        if (cadena.length < preguntas.length && !j.is_error) preguntar();
        else h.stdin.end();
      }
    });
    h.stdout.setEncoding('utf8');
    h.stderr.on('data', (d) => (err += d));
    h.on('error', (e) => (err += e.message));
    h.stdin.on('error', () => {});
    if (enSesion) preguntar();
    else h.stdin.end(p.q);
    h.on('close', () => {
      clearTimeout(reloj);
      const fila = { brazo, rep, id: enSesion ? 'sesion' : p.id };
      try {
        const j = enSesion ? cadena[cadena.length - 1] : JSON.parse(out);
        if (enSesion && cadena.length < preguntas.length) throw new Error(`la sesión terminó en la pregunta ${cadena.length + 1}`);
        if (j.is_error) throw new Error(String(j.result || j.subtype));
        // modelUsage separa por modelo: Claude Code a veces usa uno más chico para tareas internas
        const porModelo = Object.entries(j.modelUsage || {});
        const h1 = (enSesion ? cadena : [j]).reduce((a, x) => a + usoDe(x.usage).escribir1h, 0);
        const uso = porModelo.reduce((a, [, u]) => ({ entrada: a.entrada + (u.inputTokens || 0), cache: a.cache + (u.cacheReadInputTokens || 0), escribir: a.escribir + (u.cacheCreationInputTokens || 0), salida: a.salida + (u.outputTokens || 0) }), { entrada: 0, cache: 0, escribir: 0, salida: 0 });
        const eq = porModelo.map(([m, u]) => equivalentes({ entrada: u.inputTokens || 0, cache: u.cacheReadInputTokens || 0, escribir: u.cacheCreationInputTokens || 0, escribir1h: porModelo.length === 1 ? Math.min(h1, u.cacheCreationInputTokens || 0) : 0, salida: u.outputTokens || 0 }, m));
        if (!eq.length || eq.includes(null)) throw new Error('modelo sin precio conocido');
        listo({ ...fila, eq: eq.reduce((a, b) => a + b, 0), uso, usd: j.total_cost_usd || 0, vueltas: (enSesion ? cadena : [j]).reduce((a, x) => a + (x.num_turns || 0), 0), ...(enSesion ? { bien: preguntas.filter((x, i) => x.bien(cadena[i].result)).length, respuestas: cadena.map((x, i) => ({ id: preguntas[i].id, bien: preguntas[i].bien(x.result), respuesta: String(x.result).slice(0, 300) })), pasos } : { bien: p.bien(j.result), respuesta: String(j.result).slice(0, 300) }), uso: j.modelUsage });
      } catch (e) {
        listo({ ...fila, eq: 0, usd: 0, vueltas: 0, bien: false, error: `${e.message} ${err}`.trim().slice(0, 300) });
      }
    });
  });

  // El orden de los brazos rota, para que ninguno vaya siempre primero con la caché del proveedor fría
  const cola = [];
  for (let rep = 1; rep <= reps; rep++) (enSesion ? [null] : preguntas).forEach((p, i) => brazos.forEach((_, j) => cola.push([brazos[(i + j + rep) % brazos.length], rep, p])));
  const filas = [];
  if (process.argv.includes('--calentar')) await Promise.all(brazos.map((b) => una(b, 0, preguntas[0])));
  await Promise.all(Array.from({ length: Math.min(4, Math.max(2, os.cpus().length)) }, async () => {
    while (cola.length) {
      const f = await una(...cola.shift());
      filas.push(f);
      console.log(`${filas.length}/${total} ${f.brazo} · ${f.id} · ${f.error ? `ERROR ${f.error}` : `${enSesion ? `${f.bien} de ${preguntas.length} bien` : f.bien ? 'bien' : 'MAL'} · ${Math.round(f.eq)} equivalentes`}`);
    }
  }));
  const r = resumir(filas);
  const n = (x) => Math.round(x).toLocaleString('es-CL');
  console.log(`\n| Brazo | Respuestas correctas | Costo por ${enSesion ? 'sesión' : 'pregunta'} (equivalentes) | Cambio de costo | Vueltas | US$ de lista |\n|---|---:|---:|---:|---:|---:|`);
  for (const b of brazos) {
    const x = r[b];
    console.log(`| ${b} | ${x.aciertos} de ${x.n * (enSesion ? preguntas.length : 1)}${x.errores ? ` (${x.errores} con error)` : ''} | ${n(x.eq)} | ${b === 'sin' ? '—' : Number.isNaN(x.cambio) ? 's/d' : `${x.cambio > 0 ? '+' : ''}${x.cambio.toFixed(1)} %${x.desvio === null ? '' : ` ± ${x.desvio.toFixed(1)}`}`} | ${x.vueltas.toFixed(1)} | ${x.usd.toFixed(3)} |`);
  }
  if (reps < 3) console.log('\nCon menos de 3 repeticiones esto es un ensayo, no un resultado: no lo publiques como ahorro.');
  const salida = op('salida', '');
  if (salida) fs.writeFileSync(salida, JSON.stringify({ fecha: new Date().toISOString(), modelo, banco, sesion: enSesion, notas, reps, resumen: r, filas }, null, 1));
  if (filas.some((f) => f.error)) process.exitCode = 1;
}
if (require.main === module) principal().catch((e) => (console.error(e.message), process.exit(1)));
