// Proyectos, memoria y ejecuciones de boveda sobre un vault desechable, y al final una simulación con un
// orquestador y 6 agentes (sin modelos: solo el flujo), cada uno con su propio servidor MCP.
const fs = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
const BASE = carpetaTemporal('agentes');
const V = path.join(BASE, 'vault');
const DATOS = path.join(BASE, 'datos');
const DATOS_SIM = path.join(BASE, 'datos-sim');
const ver = process.env.VER ? console.log : () => {}; // VER=1 muestra lo que recibe cada agente en la simulación
const R = [];
const caso = (n, ok, det = '') => { R.push({ n, ok: !!ok }); console.log(`${ok ? 'OK   ' : 'FALLA'} ${n}${ok ? '' : ' · ' + String(det).slice(0, 300)}`); };
const run = (...a) => { try { return execFileSync(process.execPath, [BOVEDA, ...a, '--raiz', V], { encoding: 'utf8', env: { ...process.env, RAIZ_BOVEDA_DATOS: DATOS } }).trim(); } catch (e) { return String(e.stdout || e.message).trim(); } };
crearVault(V);
const foto = () => { const m = new Map(); const v = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r2 = rel ? rel + '/' + e.name : e.name; if (/^(13 Wiki|14 Proyectos|15 Agentes)(\/|$)/.test(r2)) continue; if (e.isDirectory()) v(path.join(d, e.name), r2); else { const st = fs.statSync(path.join(d, e.name)); m.set(r2, st.size + ':' + st.mtimeMs); } } }; v(V, ''); return m; };
const antes = foto();
const tok = (s) => Math.ceil(String(s).length / 4);
const servidor = (perfil) => {
  const p = spawn(process.execPath, [BOVEDA, 'mcp', '--perfil', perfil], { env: { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS_SIM } });
  let buf = '', id = 0;
  const pend = new Map();
  p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) > -1) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); pend.get(m.id)?.(m); } });
  const rpc = (method, params) => new Promise((ok) => { const my = ++id; pend.set(my, ok); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: my, method, params }) + '\n'); });
  let recibido = 0;
  const usar = async (name, args) => { const r = await rpc('tools/call', { name, arguments: args }); const t = r.result?.content?.[0]?.text ?? JSON.stringify(r.error); recibido += tok(t); return t; };
  return { rpc, usar, recibidos: () => recibido, cerrar: () => p.kill() };
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function ejecutar(meta, n) {
  const orq = servidor('orquestador');
  await orq.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  const ini = await orq.usar('ejecucion', { accion: 'iniciar', meta, tope_usd: 10, plazo: '23:59', proyecto: 'Tienda online', agentes: ['grok-bot', 'obsidian', 'rea', 'opus', 'jev', 'dots'] });
  const id = ini.match(/Ejecución (\S+) iniciada/)[1];
  ver(`\n── Ejecución ${n}: ${id}\n${ini.split('\n').slice(2).join('\n')}`);
  const agentes = Object.fromEntries(['grok-bot', 'obsidian', 'rea', 'opus', 'jev', 'dots'].map((a) => [a, servidor('agente')]));
  for (const a of Object.values(agentes)) await a.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  const ev = (a, tipo, texto, costo) => agentes[a].usar('ejecucion', { accion: 'evento', ejecucion: id, agente: a, tipo, texto, costo_usd: costo, tokens_entrada: 1200, tokens_salida: 60, ms: 120 });
  // grok-bot y obsidian en paralelo, sin depender uno del otro
  await Promise.all([
    (async () => { await ev('grok-bot', 'agente', 'running', 0); for (let i = 0; i < 8; i++) await ev('grok-bot', 'tool_call', `x.stream_search("earnings apps") lote ${i} → 27 posts`, 0.002); await ev('grok-bot', 'agente', 'done', 0); })(),
    (async () => { const c = await agentes.obsidian.usar('memoria', { accion: 'contexto', consulta: meta, proyecto: 'Tienda online', presupuesto_tokens: 400 }); await ev('obsidian', 'tool_call', `vault.load_context(prior_runs) → ${tok(c)} tokens`, 0.0005); })(),
  ]);
  await ev('rea', 'tool_call', 'market_scan → 2 brechas de mercado', 0.01);
  await ev('opus', 'decision', n === 1 ? 'Construir un tracker de suscripciones con pagos por Webpay' : 'Reusar el spec anterior y arreglar el webhook antes de desplegar', 0.04);
  await ev('jev', 'tool_call', 'router: spec.json → dots', 0.0001);
  if (n === 1) {
    await ev('dots', 'error', 'deploy falló: el webhook de pagos devolvió 500 por falta de la variable WEBPAY_URL', 0.003);
    await agentes.dots.usar('memoria', { accion: 'guardar', tipo: 'error', texto: 'El deploy de la Tienda falla si falta la variable WEBPAY_URL: definirla antes de desplegar.', proyecto: 'Tienda online', agente: 'dots', ejecucion: id });
  } else await ev('dots', 'artefacto', 'deploy_url: https://tienda.example/app', 0.003);
  const est = await orq.usar('ejecucion', { accion: 'estado', ejecucion: id });
  const fin = await orq.usar('ejecucion', { accion: 'cerrar', ejecucion: id, estado: n === 1 ? 'fallida' : 'hecha', resumen: n === 1 ? 'Spec listo; el deploy falló por la variable WEBPAY_URL.' : 'Desplegado con la variable definida.', resultado: n === 1 ? 'spec.json' : 'https://tienda.example/app' });
  ver(est.split('\n').slice(0, 2).join('\n'));
  ver(fin.split('.')[0]);
  const porAgente = Object.entries(agentes).map(([a, s]) => `${a} ${s.recibidos()}`).join(' · ');
  ver(`Tokens que boveda devolvió: orquestador ${orq.recibidos()} · ${porAgente}`);
  for (const s of [orq, ...Object.values(agentes)]) s.cerrar();
  return { ini, id };
}
const leer = (rel) => fs.readFileSync(path.join(V, rel), 'utf8');

(async () => {
  // ── Proyectos
  let r = run('proyecto', 'crear', 'Tienda online', '--resumen', 'Una tienda de ropa con pagos', '--repo', 'C:/dev/tienda', '--stack', 'Next.js,Postgres');
  caso('proyecto crear', /Creado 14 Proyectos\/Tienda online.md/.test(r) && /tipo: proyecto/.test(leer('14 Proyectos/Tienda online.md')), r);
  caso('proyecto crear repetido se rechaza', /Ya existe/.test(run('proyecto', 'crear', 'Tienda online')));
  r = run('proyecto', 'crear', '../../x');
  caso('proyecto crear con ../ queda dentro de la carpeta y sin punto inicial', /Creado 14 Proyectos\/x\.md/.test(r) && !fs.existsSync(path.join(V, '..', 'x.md')), r);
  run('proyecto', 'crear', 'Bot de Telegram', '--resumen', 'Un bot que resume noticias');
  r = run('reemplazar', 'Tienda online', 'Estado actual', 'Funciona el carrito y el login. Falta el pago con Webpay.');
  caso('reemplazar_seccion en un proyecto', /Listo/.test(r) && /Falta el pago con Webpay/.test(leer('14 Proyectos/Tienda online.md')), r);
  r = run('agregar', 'Tienda online', 'Decisiones', '- 2026-10-27: Postgres en vez de Mongo porque los pedidos son relacionales.');
  caso('agregar_a_seccion en un proyecto', /Listo/.test(r), r);
  fs.writeFileSync(path.join(V, '14 Proyectos/Proyectos.md'), '---\ntipo: panel\n---\n# Proyectos\n');
  caso('el panel Proyectos.md no se edita', /panel/.test(run('agregar', 'Proyectos', 'X', 'y')));
  r = run('proyecto', 'ver', 'Tienda online');
  caso('proyecto ver trae estado, decisiones y repo', /Webpay/.test(r) && /Postgres en vez de Mongo/.test(r) && /repo: C:\/dev\/tienda/.test(r) && !/%%/.test(r), r);
  caso('proyecto ver por nombre parcial sin dudas', /Webpay/.test(run('proyecto', 'ver', 'tienda')));
  r = run('proyecto', 'lista');
  caso('proyecto lista', /Tienda online · activo/.test(r) && /Bot de Telegram/.test(r), r);
  caso('escribir fuera de wiki y proyectos sigue bloqueado', /Solo escribo/.test(run('agregar', '09 Entrenamiento/Rutinas/Empuje.md', 'Notas', 'x')));

  // ── Memoria
  r = run('memoria', 'guardar', 'procedimiento', 'Para probar los pagos usa el modo de integración de Webpay con la tarjeta de prueba.', '--proyecto', 'Tienda online', '--agente', 'codex');
  caso('memoria guardar con proyecto', /Guardado m-.* en Tienda online/.test(r), r);
  r = run('memoria', 'guardar', 'procedimiento', 'Para probar los pagos usa el modo de integración de Webpay con la tarjeta de prueba', '--proyecto', 'Tienda online');
  caso('un recuerdo repetido se refuerza, no se duplica', /reforc/.test(r), r);
  run('memoria', 'guardar', 'preferencia', 'La persona prefiere respuestas en español y commits sin coautores.');
  run('memoria', 'guardar', 'error', 'El bot se cae si la API de noticias tarda más de 10 segundos: usar timeout y reintento.', '--proyecto', 'Bot de Telegram');
  caso('memoria rechaza claves', /No guardo eso/.test(run('memoria', 'guardar', 'hecho', 'la api key es sk-abcdefghijklmnopqrstuvwxyz123456')));
  caso('memoria rechaza tipos inventados', /Tipo de recuerdo/.test(run('memoria', 'guardar', 'chisme', 'algo que no es un tipo válido')));
  caso('memoria rechaza un proyecto que no existe', /No existe el proyecto/.test(run('memoria', 'guardar', 'hecho', 'algo de un proyecto fantasma', '--proyecto', 'Fantasma')));
  r = run('memoria', 'contexto', 'pagos webpay', '--proyecto', 'Tienda online');
  caso('contexto de un proyecto: estado + recuerdos del proyecto', /Proyecto Tienda online/.test(r) && /Webpay/.test(r) && /×2/.test(r) && !/API de noticias/.test(r), r);
  r = run('memoria', 'contexto', '', '--proyecto', 'Tienda online');
  caso('contexto sin consulta: lo del proyecto y lo general, nada de otro proyecto', /tarjeta de prueba/.test(r) && /español/.test(r) && !/noticias/.test(r), r);
  caso('contexto sin memoria previa lo dice', /Sin memoria previa|primera vez/.test(run('memoria', 'contexto', 'cohetes espaciales marcianos')));
  const id = (run('memoria', 'contexto', 'API noticias timeout').match(/\(([a-z0-9]{4,}) · /) || [])[1];
  caso('olvidar un recuerdo lo saca del contexto', id && /Olvidado/.test(run('memoria', 'olvidar', id, 'ya se arregló')) && !/API de noticias/.test(run('memoria', 'contexto', 'API noticias timeout')));
  const lineas = leer('15 Agentes/Memoria/memoria.jsonl').trim().split('\n').length;
  r = run('memoria', 'compactar');
  const despues = leer('15 Agentes/Memoria/memoria.jsonl').trim().split('\n').length;
  caso('compactar aplica refuerzos y olvidos sin perder nada', despues < lineas && /×2/.test(run('memoria', 'contexto', 'pagos webpay', '--proyecto', 'Tienda online')), `${lineas} → ${despues} · ${r}`);

  // ── Ejecuciones
  r = run('ejecucion', 'iniciar', 'Producto por el que la gente paga: build y ship', '--tope', '0.05', '--plazo', '23:59', '--agentes', 'grok-bot,rea,opus', '--proyecto', 'Tienda online');
  const eid = (r.match(/Ejecución (\d{8}-\d{6}-[a-z0-9-]+) iniciada/) || [])[1];
  caso('ejecucion iniciar: id, archivos y contexto previo', eid && fs.existsSync(path.join(V, `15 Agentes/Registros/${eid}.jsonl`)) && /estado: en curso/.test(leer(`15 Agentes/Ejecuciones/${eid}.md`)) && /Proyecto Tienda online/.test(r), r);
  r = run('ejecucion', 'evento', eid, 'grok-bot', 'tool_call', 'x.stream_search earnings apps → 214 posts', '--costo', '0.01', '--entrada', '1200', '--salida', '40', '--ms', '120');
  caso('evento responde corto con el gasto', /^ok · 1 evento\(s\) · \$0\.01 de \$0\.05$/.test(r), r);
  run('ejecucion', 'evento', eid, 'opus', 'decision', 'Construir un tracker de suscripciones', '--costo', '0.02');
  r = run('ejecucion', 'evento', eid, 'jev', 'tool_call', 'routing', '--costo', '0.011');
  caso('avisa al pasar el 80 % del tope', /ojo: 82 %/.test(r), r);
  r = run('ejecucion', 'evento', eid, 'dots', 'error', 'deploy falló: webhook 500', '--costo', '0.02');
  caso('DETENER al alcanzar el tope', /^DETENER: se alcanzó el tope/.test(r), r);
  caso('tipo de evento inventado se rechaza', /Tipo de evento/.test(run('ejecucion', 'evento', eid, 'x', 'magia', 'y')));
  caso('id con ../ se rechaza', /no es un id/.test(run('ejecucion', 'evento', '../../../x', 'a', 'nota', 'b')));
  r = run('ejecucion', 'estado', eid);
  caso('estado: agentes, gasto y últimos eventos', /grok-bot: 1 evento/.test(r) && /DETENER/.test(r) && /webhook 500/.test(r), r);
  r = run('ejecucion', 'cerrar', eid, 'detenida', 'Se detuvo por el tope: quedó el spec y falló el deploy.', '--resultado', 'spec.json');
  const nota = leer(`15 Agentes/Ejecuciones/${eid}.md`);
  caso('cerrar escribe el resumen con decisiones, errores y costo por agente', /cerrada \(detenida\)/.test(r) && /estado: detenida/.test(nota) && /## Decisiones/.test(nota) && /## Errores/.test(nota) && /\| grok-bot \| 1 \| \$0\.01 \|/.test(nota) && /proyecto: "\[\[Tienda online\]\]"/.test(nota), r + '\n' + nota);
  caso('no se anota en una ejecución cerrada', /ya terminó/.test(run('ejecucion', 'evento', eid, 'a', 'nota', 'tarde')));
  caso('lista de ejecuciones', new RegExp(eid).test(run('ejecucion', 'lista')));
  r = run('memoria', 'contexto', 'producto que la gente paga deploy');
  caso('la ejecución cerrada aparece en el contexto de la siguiente', /Ejecuciones parecidas/.test(r) && /detenida/.test(r), r);
  const pasado = new Date(Date.now() - 60000).toISOString();
  const eid2 = (run('ejecucion', 'iniciar', 'Prueba de plazo', '--plazo', pasado).match(/Ejecución (\S+) iniciada/) || [])[1];
  caso('DETENER al pasar el plazo', /^DETENER: pasó el plazo/.test(run('ejecucion', 'evento', eid2, 'a', 'nota', 'b')));
  run('ejecucion', 'cerrar', eid2, 'cancelada', 'prueba');

  // ── Varios agentes a la vez (6 procesos × 40 eventos)
  const eid3 = (run('ejecucion', 'iniciar', 'Prueba en paralelo', '--tope', '100').match(/Ejecución (\S+) iniciada/) || [])[1];
  const t0 = Date.now();
  await Promise.all([...Array(6)].map((_, k) => new Promise((res) => {
    const p = spawn(process.execPath, ['-e', `
      const b = require(${JSON.stringify(BOVEDA)});
      for (let i = 0; i < 40; i++) b.eventoEjecucion({ ejecucion: ${JSON.stringify(eid3)}, agente: 'agente-${k}', tipo: 'tool_call', texto: 'paso ' + i + ' con acentos: ñandú, señal', costo_usd: 0.001 });
    `], { env: { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS } });
    p.stderr.on('data', (d) => process.stderr.write(d));
    p.on('exit', res);
  })));
  const lin = leer(`15 Agentes/Registros/${eid3}.jsonl`).trim().split('\n');
  let validas = 0; for (const l of lin) { try { JSON.parse(l); validas++; } catch (e) {} }
  r = run('ejecucion', 'estado', eid3);
  caso('6 agentes anotando a la vez: ninguna línea rota ni perdida', lin.length === 241 && validas === 241 && /240 evento\(s\)/.test(r) && /\$0\.24 de \$100/.test(r), `${lin.length} líneas, ${validas} válidas · ${Date.now() - t0} ms · ${r.split('\n')[1]}`);
  run('ejecucion', 'cerrar', eid3, 'hecha', 'ok');

  // ── Escala: 10.000 recuerdos
  const mem = path.join(V, '15 Agentes/Memoria/memoria.jsonl');
  const palabras = 'api cache login pagos deploy webhook docker postgres redis cola correo pdf grafico tests ci lint vercel stripe oauth jwt'.split(' ');
  let extra = '';
  for (let i = 0; i < 10000; i++) extra += JSON.stringify({ id: `m-x${i}`, ts: new Date(Date.now() - i * 60000).toISOString(), tipo: ['hecho', 'error', 'procedimiento'][i % 3], proyecto: i % 2 ? 'Tienda online' : undefined, texto: `Recuerdo ${i} sobre ${palabras[i % 20]} y ${palabras[(i * 7) % 20]} en el módulo ${i % 97}` }) + '\n';
  fs.appendFileSync(mem, extra);
  let t = Date.now();
  r = run('memoria', 'contexto', 'webhook de pagos falla en deploy', '--proyecto', 'Tienda online');
  const ms1 = Date.now() - t;
  const cuerpo = r.replace(/\n\(~\d+ tokens; presupuesto \d+\)$/, '');
  caso('10.000 recuerdos: el contexto respeta el presupuesto (600 tokens)', cuerpo.length <= 2400 && (cuerpo.match(/^- Recuerdo \d+ sobre .*(webhook|pagos|deploy)/gm) || []).length > 10, `${cuerpo.length} caracteres · ${ms1} ms`);
  t = Date.now();
  r = run('memoria', 'guardar', 'hecho', 'Un recuerdo nuevo entre otros diez mil para medir el tiempo de guardar.');
  caso('10.000 recuerdos: guardar sigue rápido (incluye arrancar node)', /Guardado/.test(r) && Date.now() - t < 3000, `${Date.now() - t} ms`);
  console.log(`   tiempos con 10.000 recuerdos: contexto ${ms1} ms, guardar ${Date.now() - t} ms (cada uno incluye arrancar node)`);

  // ── MCP: perfiles y llamadas
  const mcp = (perfil) => new Promise((res) => {
    const p = spawn(process.execPath, [BOVEDA, 'mcp', '--raiz', V, ...(perfil ? ['--perfil', perfil] : [])], { env: { ...process.env, RAIZ_BOVEDA_DATOS: DATOS } });
    let buf = ''; const pend = new Map(); let id = 0;
    p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) > -1) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); pend.get(m.id)?.(m); } });
    const call = (method, params) => new Promise((ok) => { const my = ++id; pend.set(my, ok); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: my, method, params }) + '\n'); });
    res({ call, cerrar: () => p.kill() });
  });
  const tam = {};
  for (const perfil of ['', 'vault', 'proyectos', 'agente', 'orquestador', 'todo']) {
    const c = await mcp(perfil);
    await c.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    const l = (await c.call('tools/list', {})).result.tools;
    tam[perfil || '(sin perfil)'] = { herramientas: l.length, tokens: Math.ceil(JSON.stringify(l).length / 4) };
    if (perfil === 'agente') {
      const x = await c.call('tools/call', { name: 'crear_pagina', arguments: { clase: 'concepto', titulo: 'x', resumen: 'y' } });
      caso('perfil agente no expone crear_pagina', x.error && /desconocida/.test(x.error.message), JSON.stringify(x));
      const y = await c.call('tools/call', { name: 'memoria', arguments: { accion: 'contexto', consulta: 'pagos', proyecto: 'Tienda online', presupuesto_tokens: 200 } });
      caso('MCP memoria contexto con presupuesto 200', /Proyecto Tienda online/.test(y.result.content[0].text) && y.result.content[0].text.length < 1000, y.result.content[0].text.length);
      const z = await c.call('tools/call', { name: 'ejecucion', arguments: { accion: 'iniciar', meta: 'Desde MCP', tope_usd: 1 } });
      const zid = (z.result.content[0].text.match(/Ejecución (\S+) iniciada/) || [])[1];
      const e1 = await c.call('tools/call', { name: 'ejecucion', arguments: { accion: 'evento', ejecucion: zid, agente: 'a', tipo: 'nota', texto: 'hola', costo_usd: 0.5 } });
      const e2 = await c.call('tools/call', { name: 'ejecucion', arguments: { accion: 'evento', ejecucion: zid, agente: 'b', tipo: 'nota', texto: 'chao', costo_usd: 0.5 } });
      caso('MCP ejecucion: eventos incrementales y DETENER', /^ok · 1 evento/.test(e1.result.content[0].text) && /^DETENER/.test(e2.result.content[0].text), e1.result.content[0].text + ' | ' + e2.result.content[0].text);
    }
    c.cerrar();
  }
  console.log('   definiciones de herramientas por perfil:', JSON.stringify(tam));
  caso('sin perfil, el servidor expone las mismas 14 herramientas de antes', tam['(sin perfil)'].herramientas === 14 && tam.vault.herramientas === 14, JSON.stringify(tam));
  caso('el perfil agente cuesta casi la mitad que vault en cada vuelta', tam.agente.tokens < tam.vault.tokens * 0.6, JSON.stringify(tam));

  // ── Simulación: la segunda ejecución tiene que empezar sabiendo por qué falló la primera
  await ejecutar('Producto por el que la gente paga: build + ship', 1);
  await espera(200);
  const segunda = await ejecutar('Producto por el que la gente paga: segundo intento de deploy', 2);
  caso('simulación: la segunda ejecución empieza sabiendo por qué falló la primera', /WEBPAY_URL/.test(segunda.ini) && /fallida/.test(segunda.ini), segunda.ini);
  const registro = fs.readFileSync(path.join(V, '15 Agentes/Registros', `${segunda.id}.jsonl`), 'utf8').trim().split('\n');
  caso('simulación: el registro de 6 agentes queda sano', registro.length === 17 && registro.every((l) => { try { return JSON.parse(l); } catch (e) { return false; } }), `${registro.length} líneas`);

  const ahora = foto();
  const cambiados = [...ahora.keys()].filter((k) => antes.get(k) !== ahora.get(k)).concat([...antes.keys()].filter((k) => !ahora.has(k)));
  caso('nada cambió fuera de 13 Wiki, 14 Proyectos y 15 Agentes', !cambiados.length, cambiados.slice(0, 5).join(', '));
  console.log(`\n${R.filter((x) => x.ok).length} OK, ${R.filter((x) => !x.ok).length} FALLA`);
  process.exit(R.some((x) => !x.ok) ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
