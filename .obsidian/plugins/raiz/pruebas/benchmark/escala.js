#!/usr/bin/env node
// ¿Cuánto entrega una búsqueda según el tamaño del vault? Compara boveda con tres agentes sin ella. No usa IA ni red.
//   node escala.js                      100, 1.000, 5.000 y 20.000 notas (~1 minuto)
//   node escala.js --notas 100,1000
// Mide SOLO los tokens que entran al contexto por una búsqueda. No mide si el agente responde bien ni el costo total: eso es ab.js.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('../lib/comun');

const arg = process.argv.indexOf('--notas');
const TAMANOS = (arg > -1 ? process.argv[arg + 1] : '100,1000,5000,20000').split(',').map(Number);
const tok = (s) => Math.round(s.length / 4); // la misma estimación que usa boveda
const PALABRAS = 'memoria proceso sistema análisis función clase estudio ejercicio rutina semana sueño progreso lectura capítulo teoría método resultado ejemplo problema solución matriz vector gráfico tiempo energía proteína fuerza carga descanso serie red servidor protocolo cliente puerto archivo código variable puntero arreglo lista árbol grafo nodo ruta costo valor meta hábito ánimo nota curso certamen proyecto equipo reunión idea plan tarea avance error prueba versión módulo datos tabla consulta índice clave usuario historia sociedad economía mercado empresa contrato ley derecho norma'.split(' ');
const COMUNES = ['memoria proceso', 'rutina semana progreso', 'puntero arreglo', 'certamen teoría'];
// Palabras que aparecen en una sola nota, con el dato que hay que encontrar
const RARAS = [
  ['dosis creatina', 'La dosis de creatina que uso es de 5 g al desayuno.', '5 g al'],
  ['examen termodinámica', 'El examen de termodinámica quedó para el 14 de mayo.', '14 de mayo'],
  ['kinesiólogo hombro', 'El kinesiólogo dijo que lo del hombro es el supraespinoso.', 'supraespinoso'],
  ['presupuesto Valdivia', 'El presupuesto para Valdivia es de 180 mil pesos.', '180 mil'],
];

function medirTamano(N) {
  let semilla = 7;
  const azar = (a) => a[Math.floor(((semilla = (semilla * 1103515245 + 12345) & 0x7fffffff) / 0x80000000) * a.length)];
  const frase = () => Array.from({ length: 12 }, () => azar(PALABRAS)).join(' ') + '.';
  const V = carpetaTemporal(`escala-${N}`);
  fs.mkdirSync(path.join(V, '.obsidian'));
  fs.writeFileSync(path.join(V, '.obsidian', 'app.json'), '{}');
  const notas = [];
  for (let i = 0; i < N; i++) {
    const rel = `12 Conocimiento/${i % 50}/${azar(PALABRAS)} ${azar(PALABRAS)} ${i}.md`;
    const secs = Array.from({ length: 4 }, () => `## ${azar(PALABRAS)} ${azar(PALABRAS)}\n${[0, 1, 2, 3].map(frase).join(' ')}`);
    const k = RARAS.findIndex((_, j) => Math.floor(((j + 0.5) * N) / RARAS.length) === i);
    if (k > -1) secs.splice(2, 0, `## Apunte\n${RARAS[k][1]}`);
    const texto = `---\ntipo: nota\nresumen: "${azar(PALABRAS)} y ${azar(PALABRAS)}"\n---\n# Nota ${i}\n${secs.join('\n\n')}\n`;
    if (i < 50) fs.mkdirSync(path.join(V, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(V, rel), texto);
    notas.push({ rel, texto, bajo: texto.toLowerCase() });
  }
  const env = { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: V };
  const una = (q, dato) => {
    const ws = q.toLowerCase().split(' ');
    const con = (w) => notas.filter((n) => n.bajo.includes(w));
    const boveda = spawnSync(process.execPath, [BOVEDA, 'buscar', q, '--modo', 'palabras'], { env, encoding: 'utf8', maxBuffer: 1e8 }).stdout;
    // grep con un tope de 250 líneas de 500 caracteres
    const lineas = [];
    for (const n of notas) {
      if (lineas.length >= 250) break;
      n.texto.split('\n').forEach((l, i) => ws.some((w) => l.toLowerCase().includes(w)) && lineas.length < 250 && lineas.push(`${n.rel}:${i + 1}:${l}`.slice(0, 500)));
    }
    // lista los archivos de la palabra menos común (hasta 250) y abre 3
    const menos = ws.map(con).filter((x) => x.length).sort((a, b) => a.length - b.length)[0] || [];
    const abre3 = menos.slice(0, 250).map((n) => n.rel).join('\n') + menos.slice(0, 3).map((n) => n.texto).join('\n');
    const todas = notas.filter((n) => ws.some((w) => n.bajo.includes(w)));
    if (dato && !boveda.includes(dato)) throw new Error(`boveda no encontró "${dato}"`);
    return [tok(boveda), tok(lineas.join('\n')), tok(abre3), todas.reduce((a, n) => a + tok(n.texto), 0)];
  };
  const promedio = (filas) => filas[0].map((_, i) => Math.round(filas.reduce((a, f) => a + f[i], 0) / filas.length));
  return { comunes: promedio(COMUNES.map((q) => una(q))), raras: promedio(RARAS.map(([q, , d]) => una(q, d))) };
}

const n = (x) => x.toLocaleString('es-CL', { useGrouping: 'always' });
const res = TAMANOS.map((N) => [N, medirTamano(N)]);
for (const [clave, titulo] of [['comunes', 'Palabras comunes (aparecen en muchas notas)'], ['raras', 'Palabras raras (aparecen en una sola nota)']]) {
  console.log(`\n${titulo}\n\n| Notas | boveda | grep, máximo 250 líneas | Listar y abrir 3 notas | Abrir todas |\n|---:|---:|---:|---:|---:|`);
  for (const [N, r] of res) console.log(`| ${n(N)} | ${r[clave].map(n).join(' | ')} |`);
}
console.log('\nTokens aproximados por búsqueda (4 caracteres por token), en notas sintéticas y con búsqueda por palabras. No incluye lo que cuestan las definiciones MCP ni AGENTS.md.');
