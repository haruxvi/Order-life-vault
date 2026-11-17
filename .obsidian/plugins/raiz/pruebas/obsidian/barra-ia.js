// Fase 1 dentro de Obsidian: lo que ve la persona en la barra, los ajustes y el asistente, y una llamada real a la IA.
const w = (ms) => new Promise((r) => setTimeout(r, ms));
const R = [];
const caso = (n, ok, det = '') => R.push(`${ok ? 'OK   ' : 'FALLA'} ${n}${det ? ' · ' + String(det).slice(0, 200) : ''}`);
const P = app.plugins.plugins.raiz;
const barra = () => document.querySelector('.status-bar-item.raiz-status');
const CLAVE = 'raiz-ollama-url';
const previa = window.localStorage.getItem(CLAVE);
const errores = [];
const oe = console.error;
console.error = (...a) => (errores.push(a.map(String).join(' ').slice(0, 200)), oe.apply(console, a));
const leerAjustes = async () => {
  app.setting.open();
  app.setting.openTabById('raiz');
  await w(900);
  const c = document.querySelector('.vertical-tab-content');
  const d = c.querySelector('.raiz-destinos');
  return { d: d ? d.innerText : '', pills: d ? [...d.querySelectorAll('.raiz-pill')].map((x) => x.innerText) : [], todo: c.innerText };
};
try {
  // 1. Tal como está: en este equipo
  await P.checkAI(false);
  caso('En este equipo la barra se ve igual que antes', /^✦ IA lista · \S+$/.test(barra().innerText), barra().innerText);
  caso('…con el destino al pasar el mouse', /no sale a ninguna parte/.test(barra().getAttribute('aria-label')), barra().getAttribute('aria-label'));
  let a = await leerAjustes();
  caso('Ajustes: A dónde van tus notas, en este equipo', /A dónde van tus notas/.test(a.d) && a.pills.every((x) => x === 'En este equipo') && a.pills.length >= 1, a.pills.join(','));
  caso('Ajustes: sigue la promesa local cuando es verdad', !/Sale de este equipo/.test(a.d));
  app.setting.close();
  await w(300);

  // 2. Ollama en otra dirección, sin enviar notas: solo se pregunta qué modelos hay
  window.localStorage.setItem(CLAVE, 'http://192.168.250.250:11434');
  P.estadoIA('✦ IA lista · prueba');
  caso('Red local: la barra lo dice', barra().innerText.endsWith('· red local'), barra().innerText);
  caso('…y el detalle dice sin cifrar', /192\.168\.250\.250/.test(barra().getAttribute('aria-label')) && /sin cifrar/.test(barra().getAttribute('aria-label')), barra().getAttribute('aria-label'));
  a = await leerAjustes();
  caso('Ajustes: muestra Tu red local', a.pills.length && a.pills.every((x) => x === 'Tu red local'), a.pills.join(','));
  caso('Ajustes: el encabezado no dice local', /Ahora: Ollama en 192\.168\.250\.250/.test(a.todo) && !/Ollama \(local, en tu PC\)/.test(a.todo), a.todo.slice(0, 80));
  const prov = P.settings.ai?.provider;
  caso('Ajustes: ya no dice "sin enviar tus notas a nadie" con Ollama remoto', !/sin enviar tus notas a nadie/.test(a.todo) || P.aiId() !== 'ollama');
  // Cambiar el campo de URL actualiza el destino sin reabrir
  app.setting.close();
  await w(300);
  window.localStorage.setItem(CLAVE, 'http://100.64.0.5:11434');
  P.estadoIA('✦ IA lista · prueba');
  caso('VPN: la barra lo dice', barra().innerText.endsWith('· VPN'), barra().innerText);
  window.localStorage.setItem(CLAVE, 'https://ollama.midominio.com');
  P.estadoIA('✦ IA lista · prueba');
  caso('Internet: la barra lo dice', barra().innerText.endsWith('· nube'), barra().innerText);
} finally {
  if (previa === null) window.localStorage.removeItem(CLAVE);
  else window.localStorage.setItem(CLAVE, previa);
}
await P.checkAI(false);
caso('Al volver todo queda como estaba', /^✦ IA lista · \S+$/.test(barra().innerText), barra().innerText);

// 3. El asistente Buscar mis IAs
const halladas = await P.scanAI();
const ol = halladas.find((f) => f.id === 'ollama');
caso('El asistente pone a Ollama local en En tu equipo', ol && ol.type === 'local' && /local/.test(ol.label), ol && `${ol.type} · ${ol.label}`);

// 4. Una llamada real, con la IA local
const r = await P.chat({ prompt: 'Responde solo con la palabra: listo', maxTokens: 10, temperature: 0 });
caso('Chat real con la IA local', /listo/i.test(r), r);
const filas = await P.readJsonl(P.usageFile());
caso('El consumo la anota como local', filas[filas.length - 1]?.modo === 'local', filas[filas.length - 1]?.modo);
console.error = oe;
const rz = errores.filter((x) => /raiz|Raíz|destino/i.test(x));
caso('Sin errores de Raíz en la consola', !rz.length, rz.join(' | '));
return R;
