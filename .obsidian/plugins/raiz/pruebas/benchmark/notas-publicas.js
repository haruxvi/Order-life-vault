// `buscar` con preguntas públicas que no escribimos nosotros: ¿llega a la nota correcta y trae la respuesta? Sin IA ni red.
//   node notas-publicas.js --hotpot hotpot.json                                 HotpotQA: la respuesta está repartida en dos notas
//   node notas-publicas.js --xquad xquad.es.json [--preguntas xquad.en.json]    XQuAD: una nota por párrafo; con --preguntas, se pregunta en un idioma y las notas están en otro
//   node notas-publicas.js --lme longmemeval_s.json                             LongMemEval-S: una nota por conversación, unas 50 por pregunta
//   node notas-publicas.js --lme longmemeval_s.json --frases                    … o un recuerdo por cada frase, unas 500 por pregunta
// Opciones: --mitad par|impar (boveda se ajustó con las pares de HotpotQA y XQuAD), --cada 3 (una de cada tres), --boveda otra/boveda.js
// Cada archivo es una lista JSON con las filas originales: hotpotqa/hotpot_qa (distractor, validation), google/xquad y xiaowu0162/longmemeval, en Hugging Face.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('../lib/comun');
const op = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : d; };
const leer = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const HERRAMIENTA = path.resolve(op('boveda', BOVEDA));
const base = carpetaTemporal('publicas');
const llano = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const seguro = (t) => t.replace(/[\\/:*?"<>|#^[\]]+/g, ' ').trim().slice(0, 90) || 'x';
const elegir = (xs) => xs.filter((_, i) => !op('mitad') || i % 2 === (op('mitad') === 'impar' ? 1 : 0)).filter((_, i) => i % Number(op('cada', 1)) === 0);
let n = 0;
function vault(notas) {
  const v = path.join(base, `v${n++}`);
  for (const d of ['.obsidian', '.datos', '12 Conocimiento']) fs.mkdirSync(path.join(v, d), { recursive: true });
  for (const [t, c] of notas) fs.writeFileSync(path.join(v, '12 Conocimiento', `${t}.md`), c);
  return v;
}
let pregunta = 0;
/** Cada pregunta por la terminal, como lo haría un agente, y en una conversación nueva: en la misma, una nota por la que ya se preguntó llega entera. */
function preguntar(v, q, limite) {
  const t0 = Date.now();
  const o = spawnSync(process.execPath, [HERRAMIENTA, 'buscar', q, '--limite', String(limite)], { cwd: v, encoding: 'utf8', maxBuffer: 1e8, env: { ...process.env, RAIZ_VAULT: v, RAIZ_BOVEDA_DATOS: path.join(v, '.datos'), CLAUDE_CODE_SESSION_ID: `pregunta-${pregunta++}` } }).stdout;
  return { o, ms: Date.now() - t0, notas: [...new Set([...o.matchAll(/^■ (.+?)\.md:/gm)].map((m) => m[1].split('/').pop()))] };
}
const casos = [];
if (op('lme') && process.argv.includes('--frases')) {
  const { puntuarRecuerdos } = require(HERRAMIENTA);
  const suma = { frase: [0, 0, 0], charla: [0, 0, 0] };
  let total = 0;
  for (const x of elegir(leer(op('lme')).filter((q) => !/_abs$/.test(q.question_id)))) {
    const frases = x.haystack_sessions.flatMap((s, charla) => s.map((t) => ({ charla, responde: !!t.has_answer, texto: `${x.haystack_dates[charla].slice(0, 10)} ${t.role}: ${t.content}` })));
    const oro = frases.filter((f) => f.responde);
    if (!oro.length) continue;
    total++;
    const puntos = puntuarRecuerdos(frases, x.question);
    const orden = frases.map((f) => [puntos(f), f]).sort((a, b) => b[0] - a[0]).map(([, f]) => f);
    const charlas = [...new Set(x.answer_session_ids.map((id) => x.haystack_session_ids.indexOf(id)))];
    [5, 10, 20].forEach((k, j) => {
      const van = new Set(orden.slice(0, k));
      suma.frase[j] += oro.filter((f) => van.has(f)).length / oro.length;
      suma.charla[j] += charlas.filter((c) => [...van].some((f) => f.charla === c)).length / charlas.length;
    });
  }
  const parte = (xs) => xs.map((x) => (x / total).toFixed(3)).join(' / ');
  console.log(`${total} preguntas\nFrases que responden, entre las primeras 5 / 10 / 20: ${parte(suma.frase)}\nSus conversaciones: ${parte(suma.charla)}`);
  process.exit(0);
} else if (op('hotpot')) {
  const H = leer(op('hotpot'));
  const nombre = new Map();
  const usados = new Set();
  const notas = [];
  for (const x of H) x.context.title.forEach((t, i) => {
    if (nombre.has(t)) return;
    const s = usados.has(seguro(t)) ? `${seguro(t)} ${nombre.size}` : seguro(t);
    usados.add(s);
    nombre.set(t, s);
    notas.push([s, x.context.sentences[i].join('')]);
  });
  const v = vault(notas);
  for (const x of elegir(H)) casos.push({ v, q: x.question, r: x.answer, oro: [...new Set(x.supporting_facts.title)].map((t) => nombre.get(t)) });
} else if (op('xquad')) {
  const X = leer(op('xquad'));
  const num = new Map();
  for (const x of X) if (!num.has(x.context)) num.set(x.context, num.size);
  const v = vault([...num].map(([c, i]) => [`Apunte ${i}`, c]));
  const otras = op('preguntas') && new Map(leer(op('preguntas')).map((x) => [x.id, x.question]));
  for (const x of elegir(X)) casos.push({ v, q: otras ? otras.get(x.id) : x.question, r: x.answers.text[0], oro: [`Apunte ${num.get(x.context)}`] });
} else if (op('lme')) {
  for (const x of elegir(leer(op('lme')).filter((q) => !/_abs$/.test(q.question_id)))) {
    casos.push({ notas: x.haystack_sessions.map((s, a) => [`Charla ${a}`, `Fecha: ${x.haystack_dates[a]}\n\n${s.map((t) => `**${t.role === 'user' ? 'Persona' : 'Asistente'}:** ${t.content}`).join('\n\n')}\n`]), q: x.question, r: x.answer, oro: x.answer_session_ids.map((s) => `Charla ${x.haystack_session_ids.indexOf(s)}`) });
  }
} else {
  console.log('Elige --hotpot, --xquad o --lme con la ruta del archivo.');
  process.exit(0);
}
const KS = op('lme') ? [1, 3, 5, 10] : [1, 3, 5, 8];
const s = { alguna: KS.map(() => 0), parte: KS.map(() => 0), todas: 0, texto: 0, tokens: 0, ms: 0 };
for (const c of casos) {
  const v = c.v || vault(c.notas);
  const { o, ms, notas } = preguntar(v, c.q, KS[KS.length - 1]);
  if (!c.v) fs.rmSync(v, { recursive: true, force: true });
  KS.forEach((k, j) => {
    const hay = c.oro.filter((x) => notas.slice(0, k).includes(x)).length;
    s.alguna[j] += hay > 0;
    s.parte[j] += hay / c.oro.length;
  });
  s.todas += c.oro.every((x) => notas.includes(x));
  s.texto += ` ${llano(o)} `.includes(` ${llano(c.r)} `);
  s.tokens += o.length / 4;
  s.ms += ms;
}
const N = casos.length;
console.log(`${N} preguntas`);
console.log(`Llega a alguna nota correcta, entre las primeras ${KS.join(' / ')}: ${s.alguna.join(' / ')}`);
console.log(`Parte de las notas correctas que llega (recall): ${s.parte.map((x) => (x / N).toFixed(3)).join(' / ')}`);
console.log(`Llegan todas: ${s.todas} · la respuesta está en el texto entregado: ${s.texto} · ${Math.round(s.tokens / N)} tokens · ${Math.round(s.ms / N)} ms`);
