// Errores puestos a propósito: se rompe una línea de main.js o de boveda.js a la vez y las pruebas tienen que notarlo.
// Si una mutación pasa sin que nada falle, a las pruebas les falta comprobar eso.
// Cada entrada: [qué se rompe, el texto exacto de main.js, por qué se reemplaza].
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { MAIN, BOVEDA, carpetaTemporal } = require('./lib/comun');
const orig = fs.readFileSync(MAIN, 'utf8').replace(/\r\n/g, '\n');
const muts = [
  ['la VPN acepta 100.128', 'b >= 64 && b <= 127', 'b >= 64 && b <= 128'],
  ['evil.com con localhost pasa', "host.endsWith('.localhost')", "host.includes('localhost')"],
  ['172.32 cuenta como red local', 'b >= 16 && b <= 31', 'b >= 16 && b <= 32'],
  ['modelo cloud cuenta como local', "if (esModeloNube(model)) return { nivel: 'fuera'", "if (false) return { nivel: 'fuera'"],
  ['Ollama remoto se anuncia local', "return this.destinoUrl(this.ollamaUrl(), 'Ollama', true);\n    }", "return { nivel: 'equipo', host: '127.0.0.1', quien: 'Ollama' };\n    }"],
  ['chat llama a otro host', '`${c.baseUrl}/chat/completions`', '`https://otro.example.com/chat/completions`'],
  ['programa local cuenta como equipo', "if (d.nivel === 'equipo' && !motorLocal) d.nivel = 'puente';", ''],
  ['barra sin marca', 'this.statusEl.setText(marca ? `${texto} · ${marca}` : texto);', 'this.statusEl.setText(texto);'],
  ['encabezado promete local', "return d.nivel === 'equipo' ? c.label : `Ollama en ${d.host || 'otra dirección'}`;", 'return c.label;'],
  ['chat sin revisar el límite', 'this.exigirDestino(destino);', ''],
  ['índice sin revisar el límite', 'this.exigirDestino(this.destinoIndice());', ''],
  ['solo este equipo admite excepciones', "if (limite === 'equipo') return d.nivel === 'equipo';", "if (limite === 'equipo') return d.nivel === 'equipo' || this.confiaEn(d);"],
  ['ajuste dañado abre todo', "return { limite: 'equipo', confiables: [], indiceEn: [] }; // si no", "return { limite: 'todo', confiables: [], indiceEn: [] }; // si no"],
  ['la nube recibe privadas', "return d.nivel === 'equipo' || this.confiaEn(d);", 'return true;'],
  ['índice remoto sin permiso', "return d.nivel === 'equipo' || this.privacidad().indiceEn.includes(d.host);", 'return true;'],
  ['indexar sin revisar permiso', '      this.exigirIndice(); // en cada tanda', ''],
  ['revisar solo al empezar', '    for (let i = 0; i < files.length; i += batch) {\n      this.exigirIndice(); // en cada tanda', '    this.exigirIndice();\n    for (let i = 0; i < files.length; i += batch) {'],
  ['preguntar sin revisar permiso', '  async askVault(question) {\n    this.exigirIndice();\n', '  async askVault(question) {\n'],
  ['la RAM local elige en remoto', "if (s.modelMode === 'manual' || this.ollamaEnOtroEquipo()) return s.deepModel;", "if (s.modelMode === 'manual') return s.deepModel;"],
  ['la IP remota va a data.json', "if (f.baseUrl && f.type !== 'red') own.baseUrl = f.baseUrl;", 'if (f.baseUrl) own.baseUrl = f.baseUrl;'],
  ['la dirección del dispositivo no manda', "(id !== 'ollama' && this.urlEquipo(id)) || set.baseUrl", 'set.baseUrl'],
  ['403 no se distingue', "if (v.status === 403) return res('host');", ''],
  ['boveda sin limpiar el archivo', "if (!url && limite === 'todo') return a.exists(ruta).then((hay) => hay && a.remove(ruta)).catch(() => {});", ''],
  ['chat ignora la IA de las privadas', "const privada = nota && this.isPrivate(nota) && this.rutaPrivadas();", 'const privada = null;'],
  ['chat no revisa la nota privada', "if (nota && this.isPrivate(nota) && !this.recibePrivadas(destino)) throw", 'if (false) throw'],
  ['los resúmenes usan la ruta de privadas', "const pr = ruta && para === 'chat' && this.rutaPrivadas();\n    if (pr) return this.recibePrivadas", "const pr = para === 'chat' && this.rutaPrivadas();\n    if (pr) return this.recibePrivadas"],
  ['la ruta de privadas no revisa confianza', "if (pr) return this.recibePrivadas(this.destinoChat(pr.modelo || this.modeloDe(pr.id, 'fast'), pr.id));", 'if (pr) return true;'],
  ['profundo ignora su ruta', "const r = privada || this.rutaDe(tier === 'deep' ? 'deep' : 'fast');", "const r = privada || this.rutaDe('fast');"],
  ['Ollama pide todos los modelos', "if (r.id === 'ollama') m.push(r.modelo || this.modeloDe('ollama', tier));", "m.push(r.modelo || this.modeloDe('ollama', tier));"],
  ['índice ignora su ruta', "if (r?.ia && AI_PROVIDERS[r.ia]) return r.ia;\n    const c = this.aiConf();", "const c = this.aiConf();"],
  ['consumo anota la principal', "      proveedor: id,\n", "      proveedor: this.aiId(),\n"],
  ['el bloque junta IAs distintas', 'textoDestino(a) === textoDestino(b) && a.quien === b.quien;', 'textoDestino(a) === textoDestino(b);'],
  ['auto elige cloud', 'const propios = chat.filter((m) => !esModeloNube(m.name));', 'const propios = chat;'],
];
// Las de boveda: recuerdos anclados al código
const deBoveda = [
  ['la huella no cambia nunca', "createHash('sha1').update(codigo.replace(/\\s+/g, ''))", "createHash('sha1').update('')"],
  ['la sangría cuenta como cambio', "createHash('sha1').update(codigo.replace(/\\s+/g, ''))", "createHash('sha1').update(codigo)"],
  ['no mira si faltan las palabras', "if (faltan.length) return { e: 'revisar'", "if (false) return { e: 'revisar'"],
  ['todo cambio es por revisar', "return { e: 'cambio', por:", "return { e: 'revisar', por:"],
  ['confirmar no renueva la huella', '      m.anclas = e.anclas;\n      m.fallos = 0;', '      m.fallos = 0;'],
  ['se puede salir del repo', "if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return", 'if (false) return'],
  ['mezcla repos', 'if (!rep.nombres.includes(a.r) ||', 'if ('],
  ['sin el repo lo da por viejo', "if (!raiz) return { e: 'sin'", "if (!raiz) return { e: 'revisar'"],
  ['el gancho repite', 'filter(({ m }) => !ya.has(m.id))', 'filter(() => true)'],
  ['el worktree mira el repo principal', 'return aqui.raiz;', 'return aqui.principal;'],
  ['guarda la dirección completa del remoto', "const nombre = remoto.replace(/\\/+$/, '').replace(/\\.git$/, '').split(/[/:\\\\]/).pop();", 'const nombre = remoto;'],
].map((m) => [...m, 'boveda-anclas']);
// Las de boveda: la app conectada, la evidencia y el mapa del código
deBoveda.push(...[
  ['conectar duplica la sección', 'const limpio = quitarBloque(antes);', 'const limpio = antes;'],
  ['conectar borra ganchos ajenos', "!String(h.command || '').includes(PUENTE)", 'false'],
  ['toca ajustes subidos a git', '    seguido = true;', ''],
  ['conecta el vault mismo', 'if (dentro(real, r.raiz) || dentro(r.raiz, real)) return', 'if (false) return'],
  ['git ve el puente', "const suyas = ['/.raiz/',", "const suyas = ["],
  ['un recuerdo que falla no se retira', '(m.fallos || 0) - (m.utiles || 0) >= 2', 'false'],
  ['el código no tiene sitio reservado', "Math.min(al === 'codigo' ? 0 : tope * 0.4,", 'Math.min(0,'],
  ['las pruebas pesan igual que el código', '!pidePruebas && depruebas.test(d.f) ? 0.4 : 1', 'false ? 0.4 : 1'],
  ['el mapa no ve los cambios', 'if (antes[f] && antes[f][0] === firma)', 'if (antes[f])'],
  ['tras compactar no se vuelve a entregar', "    delete visto[e.session_id]; //", '    //'],
].map((m) => [...m, 'boveda-app']));
muts.push(...[
  ['una comilla suelta esconde funciones', "texto = !texto ? c[0] : texto === c[0] ? '' : texto;", "texto = texto ? '' : c[0];"],
  ['mezcla métodos iguales de otras clases', 'if (primera) return primera === def.clase;', 'if (primera) return true;'],
  ['lo dudoso se da por cierto', 'seguro: mejor === true', 'seguro: true'],
  ['no ve los paquetes que reexportan', 'const alias = paquetes.has(r) ||', 'const alias = r === paquete ||'],
  ['heredar cuenta como llamar', 'if (s[1] === u.linea && s[6]) continue;', ''],
  ['no traduce del español', 'if (!PARECE_INGLES.test(consulta))', 'if (false)'],
  ['traduce también lo que está en inglés', 'if (!PARECE_INGLES.test(consulta))', 'if (true)'],
  ['un PDF de una nota privada sale', 'n.pdf && deNotaPrivada.has(', 'false && deNotaPrivada.has('],
  ['no reconoce enlaces a PDF con paréntesis', '...pdfEnlazados(txt)', ''],
  ['un PDF cifrado se lee como basura', 'if (trailer.Encrypt) throw', 'if (false) throw'],
  ['el ahorro cuenta lo que pesa el PDF', '[n.rel, n.largo || n.bytes]', '[n.rel, n.bytes]'],
  ['nombra imágenes de notas privadas', 'rutas.filter((x) => !privadas.has(sinAcentos(path.basename(x))))', 'rutas'],
  ['reemplaza una página revisada', "if (/^revisado:\\s*(true|sí|si)\\s*$/im.test(partes[0])) throw", 'if (false) throw'],
].map((m) => [...m, 'boveda-codigo']));
muts.push(...[
  ['una decisión vieja pierde peso', ": m.tipo === 'hecho' ? 0.6 + 0.4 * Math.pow(0.5, dias / 120) : 1;", ': Math.pow(0.5, dias / 20);'],
  ['no relaciona sinónimos', ': 0.6 * Math.max(0, ...cs.filter', ': 0 * Math.max(0, ...cs.filter'],
  ['la decisión vieja va antes', 'const ordenados = nuevosAntes(elegidos);', 'const ordenados = elegidos;'],
  ['lo nuevo pasa aunque haya fallado', 'if ((L[i].fallos || 0) > (L[i].utiles || 0)) continue;', ''],
  ['reemplazar no retira la vieja', 'for (const v of viejos) anexar(', 'for (const v of []) anexar('],
  ['entrega recuerdos de otro proyecto', '!retirado(m) && (!m.proyecto || m.proyecto === pr))', '!retirado(m))'],
  ['repite lo ya entregado', '.map((x) => x.m)).filter((m) => !ya.has(m.id));', '.map((x) => x.m));'],
  ['habla aunque no haya nada que decir', "if (n < 2) return '';", "if (n < 2) return JSON.stringify({ hookSpecificOutput: { hookEventName: 'x', additionalContext: '' } });"],
  ['un índice junta todos los temas', 'grado(n.rel) <= max && grado(v) <= max', 'true'],
  ['nombra notas privadas en los temas', '!n.privada && !n.pdf && !DE_RAIZ_SUELTAS', '!DE_RAIZ_SUELTAS'],
  ['lo que sirvió no sube', 'm.refuerzos + (m.utiles || 0)', 'm.refuerzos'],
  ['las partes salen en cualquier tarea', 'repoTarea && PIDE_PANORAMA.test(consulta) ?', 'repoTarea ?'],
  ['nombra audios de notas privadas', 'rutas.filter((x) => !privadas.has(sinAcentos(path.basename(x))));\n}\n/** Subtítulos', 'rutas;\n}\n/** Subtítulos'],
  ['pisa una transcripción revisada', "si)\\s*$/im.test(previa)) throw", "si)\\s*$/im.test('')) throw"],
].map((m) => [...m, 'boveda-largo']));
const origBoveda = fs.readFileSync(BOVEDA, 'utf8').replace(/\r\n/g, '\n');
const dir = carpetaTemporal('mutaciones');
muts.push(...deBoveda);
let vivos = 0;
for (const [n, a, b, de] of muts) {
  const base = de ? origBoveda : orig;
  const copia = path.join(dir, de ? 'boveda.js' : 'main.js');
  if (!base.includes(a)) {
    console.log(`NO APLICA    ${n} (esa línea ya no está en ${de ? 'boveda.js' : 'main.js'}: actualiza esta lista)`);
    vivos++;
    continue;
  }
  fs.writeFileSync(copia, base.replace(a, () => b));
  const r = spawnSync(process.execPath, [path.join(__dirname, de ? `${de}.test.js` : 'raiz.test.js')], { encoding: 'utf8', env: { ...process.env, [de ? 'RAIZ_BOVEDA' : 'RAIZ_MAIN']: copia } });
  const f = (String(r.stdout).match(/^FALLA/gm) || []).length;
  console.log(`${r.status === 0 ? 'NO DETECTADO' : 'detectado   '} ${n} (${f} fallas)`);
  if (r.status === 0) vivos++;
}
console.log(vivos ? `\n${vivos} de ${muts.length} sin detectar` : `\nlos ${muts.length} errores puestos a propósito se detectaron`);
console.log(`${muts.length - vivos} OK, ${vivos} FALLA`);
process.exit(vivos ? 1 : 0);
