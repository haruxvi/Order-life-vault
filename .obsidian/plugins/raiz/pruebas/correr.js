#!/usr/bin/env node
// Corre todas las pruebas que no necesitan Obsidian y dice cuántas pasaron.
//   node correr.js                 las pruebas del plugin y de boveda
//   node correr.js --mutaciones    además rompe el plugin a propósito para comprobar que las pruebas lo notan
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const suites = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort();
if (process.argv.includes('--mutaciones')) suites.push('mutaciones.js');

let ok = 0;
let mal = 0;
const rotas = [];
for (const f of suites) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8', timeout: 900000 });
  const salida = String(r.stdout || '');
  const totales = [...salida.matchAll(/^(\d+) OK, (\d+) FALLA\s*$/gm)].pop();
  const seg = ((Date.now() - t0) / 1000).toFixed(1);
  if (!totales) {
    // la suite se cayó antes de terminar: se muestra lo que alcanzó a decir
    rotas.push(f);
    console.log(`ROTA   ${f} (${seg} s): no terminó`);
    console.log((salida + String(r.stderr || '')).trim().split('\n').slice(-12).join('\n'));
    continue;
  }
  ok += Number(totales[1]);
  mal += Number(totales[2]);
  console.log(`${Number(totales[2]) || r.status ? 'FALLA ' : 'OK    '} ${f}: ${totales[1]} bien, ${totales[2]} mal (${seg} s)`);
  if (Number(totales[2]) || r.status) console.log(salida.split('\n').filter((l) => /^(FALLA|NO DETECTADO|NO APLICA| +→)/.test(l)).map((l) => l.slice(0, 1200)).join('\n'));
}
console.log(`\n${ok} OK, ${mal} FALLA${rotas.length ? ` · ${rotas.length} suite(s) sin terminar` : ''}`);
process.exit(mal || rotas.length ? 1 : 0);
