// PDF e imágenes: ¿qué herramienta le entrega a la IA el dato que responde la pregunta?
//
//   node documentos.js <vault con los documentos> <carpeta con graphify-out> <ruta de graphify> <preguntas.json> [salida.json]
//
// preguntas.json: [{ archivo, pregunta, respuesta }], con la respuesta copiada tal cual del documento.
// No hay juez: acierta si la respuesta aparece literal en lo que devolvió la herramienta.
// boveda se usa como dicen sus instrucciones: buscar y, si el fragmento no basta, leer la primera sección encontrada.
// Graphify, con su tope de fábrica de 2000 tokens. Su extracción de PDF e imágenes necesita un modelo; la de boveda solo en las imágenes.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const BOVEDA = path.join(__dirname, '..', '..', 'boveda.js');
const [, , vault, grafo, graphify, preguntas, salida] = process.argv;
const norm = (t) => t.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}.,]+/gu, ' ').trim();
const correr = (cmd, args, op) => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], ...op });
  } catch (e) {
    return String(e.stdout || '');
  }
};
const res = JSON.parse(fs.readFileSync(preguntas, 'utf8')).map((q, i) => {
  const env = { ...process.env, RAIZ_VAULT: path.resolve(vault), CLAUDE_CODE_SESSION_ID: `pregunta-${i}` }; // cada una, una conversación nueva
  const boveda = (...a) => correr(process.execPath, [BOVEDA, ...a], { env });
  const tiene = (t) => ` ${norm(t)} `.includes(norm(q.respuesta));
  const b1 = boveda('buscar', q.pregunta);
  let b = b1;
  const m = b1.match(/^■ (.+?)(?::\d+)? · (.+?)(?: — .*)?$/m);
  if (!tiene(b1) && m) b += boveda('seccion', m[1], m[2]);
  const g = correr(graphify, ['query', q.pregunta], { cwd: grafo });
  const nombra = (t) => t.includes(q.archivo);
  return { ...q, boveda: { dato: tiene(b), fragmento: tiene(b1), documento: nombra(b), tokens: Math.round(b.length / 4) }, graphify: { dato: tiene(g), documento: nombra(g), tokens: Math.round(g.length / 4) } };
});
for (const [t, xs] of [['PDF', res.filter((x) => /pdf$/.test(x.archivo))], ['Imágenes', res.filter((x) => !/pdf$/.test(x.archivo))]]) {
  console.log(`${t}: ${xs.length} preguntas`);
  for (const h of ['boveda', 'graphify']) console.log(`  ${h.padEnd(9)} entregó el dato ${xs.filter((x) => x[h].dato).length} · nombró el documento correcto ${xs.filter((x) => x[h].documento).length} · ${Math.round(xs.reduce((a, x) => a + x[h].tokens, 0) / (xs.length || 1))} tokens`);
}
if (salida) fs.writeFileSync(salida, JSON.stringify(res, null, 1));
