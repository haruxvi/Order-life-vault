// Batería general dentro de Obsidian (sin IA): carga, comandos, cada panel del vault, notas periódicas, metas,
// estudio, biblioteca, entrenamiento, fondos y tipografía. Las notas de prueba van en 2031 y 2001 para no chocar con las tuyas.
const w = (ms) => new Promise((r) => setTimeout(r, ms));
const R = []; window.__t1 = null; window.__t1p = R;
const caso = async (nombre, fn) => {
  const t0 = Date.now();
  try {
    const det = await fn();
    R.push({ caso: nombre, ok: det !== false && !(det && det.falla), detalle: det && det.falla ? det.falla : typeof det === 'string' ? det : '', ms: Date.now() - t0 });
  } catch (e) {
    R.push({ caso: nombre, ok: false, detalle: String(e && e.stack || e).slice(0, 300), ms: Date.now() - t0 });
  }
};
const errores = [];
const origErr = console.error;
console.error = (...a) => (errores.push(a.map((x) => (x && x.stack) || String(x)).join(' ').slice(0, 300)), origErr.apply(console, a));
const avisos = [];
const N = window.Notice || require('obsidian').Notice;
const cerrarModales = async () => { for (let i = 0; i < 4; i++) { document.querySelectorAll('.modal-container').forEach((m) => m.querySelector('.modal-close-button, [class*="close"]')?.click()); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await w(120); } };
const abrirPreview = async (path) => {
  const f = app.vault.getAbstractFileByPath(path);
  const leaf = app.workspace.getLeaf(false);
  await leaf.openFile(f);
  await w(400);
  if (leaf.view.getMode && leaf.view.getMode() !== 'preview') await leaf.view.setState({ ...leaf.view.getState(), mode: 'preview' }, { history: false });
  await w(900);
  return leaf.view;
};
const recorrer = async (view) => {
  const sc = view.containerEl.querySelector('.markdown-preview-view');
  const errs = new Set();
  for (let y = 0; y <= sc.scrollHeight + 700; y += 700) {
    sc.scrollTop = y;
    await w(350);
    (view.containerEl.querySelector('.markdown-reading-view')||view.containerEl).querySelectorAll('.raiz-error, .dataview-error, .block-language-dataviewjs .dataview-error-box, .mb-error, .bases-error').forEach((e) => errs.add(e.innerText.slice(0, 160)));
  }
  return [...errs];
};

(async () => {
  await cerrarModales();
  const P0 = app.plugins.plugins.raiz;
  errores.length = 0;
  await app.plugins.disablePlugin('raiz');
  await app.plugins.enablePlugin('raiz');
  await w(1500);
  const P = app.plugins.plugins.raiz;

  await caso('1. El plugin carga sin errores', async () => (P && window.raiz && !errores.length ? `versión ${window.raiz.version}` : { falla: errores.join(' | ') || 'no cargó' }));
  await caso('1b. Recargar el plugin no deja restos ni errores', async () => { const l=(app.vault._.create||[]).map(e=>String(e.fn||e)); const st=document.querySelectorAll('.status-bar-item.raiz-status').length; const fallo=errores.find(x=>/Plugin failure/.test(x)); return !fallo && st===1 && l.filter(x=>/onLinkedNoteCreated/.test(x)).length===1 && l.filter(x=>/watchCursorTag/.test(x)).length===1 ? 'limpio' : { falla: JSON.stringify({fallo, st, enlaces:l.filter(x=>/onLinkedNoteCreated/.test(x)).length}) }; });
  await caso('2. Comandos registrados', async () => { const c = Object.keys(app.commands.commands).filter((k) => k.startsWith('raiz:')); return c.length >= 60 ? `${c.length} comandos` : { falla: `solo ${c.length}` }; });
  await caso('3. Ajustes se abren sin errores', async () => { errores.length = 0; app.setting.open(); app.setting.openTabById('raiz'); await w(1200); const n = document.querySelectorAll('.vertical-tab-content .setting-item').length; app.setting.close(); return n > 20 && !errores.length ? `${n} ajustes` : { falla: `${n} ajustes; ${errores.join(' | ')}` }; });
  // Comandos que abren ventanas: se abren y se cierran
  for (const id of ['edit-goals', 'ai-scan', 'change-cover', 'capture', 'add-media', 'new-study-page', 'new-event', 'new-course', 'new-routine', 'wiki-ask', 'ai-usage', 'ask-vault', 'new-knowledge-note', 'new-moc', 'wiki-ingest-pick', 'insert-module', 'change-icon']) {
    await caso(`4. Comando ${id}`, async () => {
      errores.length = 0;
      await app.workspace.openLinkText('00 Dashboard/Inicio.md', '', false);
      await w(300);
      const ok = app.commands.executeCommandById(`raiz:${id}`);
      await w(1200);
      const modal = document.querySelector('.modal-container .modal, .suggestion-container, .prompt');
      const txt = modal ? modal.innerText.slice(0, 50).replace(/\n/g, ' ') : '';
      await cerrarModales();
      return ok !== false && !errores.length ? `abre: ${txt || '(acción directa)'}` : { falla: errores.join(' | ') || 'no se ejecutó' };
    });
  }
  // Paneles y notas con bloques de Raíz: TODAS las notas del vault que los usan
  const conBloques = [];
  for (const f of app.vault.getMarkdownFiles()) {
    if (f.path.startsWith('06 Plantillas/')) continue;
    const t = await app.vault.cachedRead(f);
    if (/charts\.|```base|meta-bind|```raiz-/.test(t)) conBloques.push(f.path);
  }
  for (const p of conBloques) {
    await caso(`5. Panel ${p}`, async () => { errores.length = 0; const v = await abrirPreview(p); const e = await recorrer(v); const rz = errores.filter((x) => /raiz|Raíz/i.test(x)); return e.length || rz.length ? { falla: [...e, ...rz].join(' | ') } : 'sin errores'; });
  }
  // Notas periódicas: construir cada nivel
  await caso('6. buildNote de los 5 niveles', async () => {
    const t = { daily: '2031-03-12-miércoles', weekly: '2031-W11', monthly: '2031-03-marzo', quarterly: '2031-Q1', yearly: '2031' };
    const out = [];
    for (const [lv, title] of Object.entries(t)) { const s = P.buildNote(lv, title, { cursor: false }); if (!s || s.length < 400 || /undefined|NaN|\[object/.test(s)) return { falla: `${lv}: ${String(s).slice(0, 80)}` }; out.push(`${lv} ${s.length}`); }
    return out.join(' · ');
  });
  // Nota diaria nueva creada como lo haría Obsidian (plantilla de carpeta de Templater)
  const prueba = '01 Diario/2031/03-marzo/2031-03-12-miércoles.md';
  await caso('7. Nota diaria nueva toma la plantilla sola', async () => {
    await P.ensureFolder('01 Diario/2031/03-marzo');
    if (app.vault.getAbstractFileByPath(prueba)) return { falla: `ya existe ${prueba}: bórrala si es de una prueba anterior` };
    const f = await app.vault.create(prueba, '');
    await w(4500);
    const t = await app.vault.read(f);
    return /charts\.goals/.test(t) && /banner:/.test(t) && /Mañana/.test(t) ? `${t.length} caracteres` : { falla: `contenido: ${t.slice(0, 120)}` };
  });
  await caso('8. La nota diaria nueva se ve sin errores', async () => { errores.length = 0; const v = await abrirPreview(prueba); const e = await recorrer(v); return e.length ? { falla: e.join(' | ') } : 'sin errores'; });
  await caso('9. Metas: + / − / valor exacto / medida', async () => {
    const v = await abrirPreview(prueba);
    let box = null;
    await w(7000); // tras la limpieza automática de la marca del cursor
    const sc = v.containerEl.querySelector('.markdown-preview-view');
    for (let y = 0; y < sc.scrollHeight && !box; y += 400) { sc.scrollTop = y; await w(300); box = (v.containerEl.querySelector('.markdown-reading-view')||v.containerEl).querySelector('.raiz-goals'); }
    if (!box) return { falla: 'no aparece el widget' };
    const mas = (k) => box.querySelector(`[data-goal="${k}"] .raiz-goal-btn:last-child`).click();
    const menos = (k) => box.querySelector(`[data-goal="${k}"] .raiz-goal-btn:first-child`).click();
    mas('agua'); await w(600); mas('agua'); await w(600); menos('agua'); await w(800);
    box.querySelector('[data-goal="pasos"] .raiz-goal-edit').click(); await w(200);
    const inp = box.querySelector('.raiz-goal-input'); inp.value = '8000'; inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); await w(900);
    const fm = P.fm(app.vault.getAbstractFileByPath(prueba));
    return fm.agua === 0.25 && fm.pasos === 8000 ? `agua ${fm.agua} · pasos ${fm.pasos}` : { falla: JSON.stringify({ agua: fm.agua, pasos: fm.pasos }) };
  });
  // Con una diaria de prueba en el pasado (2001), para no tocar tu nota de hoy
  await caso('10. Datos de una diaria llegan al CSV de la wiki', async () => {
    const p = '01 Diario/2001/01-enero/2001-01-01-lunes.md';
    if (app.vault.getAbstractFileByPath(p)) return { falla: `ya existe ${p}` };
    await P.ensureFolder('01 Diario/2001/01-enero');
    const f = await app.vault.create(p, '');
    await w(4500);
    await app.fileManager.processFrontMatter(f, (fm) => { fm.agua = 1.75; }); await w(900);
    await P.exportWikiData();
    const fila = (await app.vault.adapter.read('13 Wiki/Datos/diario.csv')).split('\n').find((l) => l.startsWith('2001-01-01'));
    await app.vault.delete(app.vault.getAbstractFileByPath('01 Diario/2001'), true); await w(500);
    await P.exportWikiData();
    return fila && fila.includes('1.75') ? fila.slice(0, 80) : { falla: fila || 'sin fila' };
  });
  await caso('11. Entrenamiento: lee los ejercicios de la nota', async () => {
    const r = window.raiz.util.parseTraining('### 🏋️ Entrenamiento\n- Press banca: 4x8 @ 60kg\n- Dominadas lastradas: 4x6 @ +10kg\n- Plancha: 3x45s\n- Trote: 5km 28min');
    return r.length === 4 && r[0].topKg === 60 && r[1].lastre && r[2].maxSec === 45 && r[3].km === 5 ? r.map((e) => e.name).join(', ') : { falla: JSON.stringify(r).slice(0, 200) };
  });
  // Estudio: subpágina con herencia, enlace nuevo → subpágina
  await caso('12. Estudio: subpágina hereda propiedades de sus hermanas', async () => {
    const f = await P.createStudyPage({ titulo: 'Prueba subpágina', clase: 'Apunte', padre: 'Programación web', categoria: '' }, { open: false });
    await w(1200);
    const fm = P.fm(f);
    await app.vault.delete(f);
    return fm.padre === '[[Programación web]]' && fm.revisado === false ? `padre ok, revisado heredado, número ${fm.numero}` : { falla: JSON.stringify(fm) };
  });
  await caso('13. Estudio: clic en un enlace nuevo crea la subpágina junto a su madre', async () => {
    const pw = app.vault.getAbstractFileByPath('08 Académico/Estudio/Programación web.md');
    const original = await app.vault.read(pw);
    await app.vault.modify(pw, original.replace(/\s*$/, '\n\n[[Clase prueba batería]]\n')); await w(1500);
    await app.workspace.getLeaf(false).openFile(pw); await w(800);
    P.layoutReadyAt = Date.now() - 10000;
    await app.workspace.openLinkText('Clase prueba batería', pw.path, false); await w(3500);
    const nf = app.vault.getMarkdownFiles().find((x) => x.basename === 'Clase prueba batería');
    const fm = nf ? P.fm(nf) : {};
    await app.vault.modify(pw, original);
    if (nf) await app.vault.delete(nf);
    return nf && nf.path.startsWith('08 Académico/Estudio/') && fm.padre === '[[Programación web]]' ? nf.path : { falla: nf ? `${nf.path} ${JSON.stringify(fm)}` : 'no se creó' };
  });
  // Biblioteca: proveedores públicos (red)
  for (const [cat, q] of [['libro', 'Cien años de soledad'], ['anime', 'Frieren'], ['manga', 'Berserk'], ['serie', 'Breaking Bad'], ['pelicula', 'Interstellar'], ['juego', 'Hollow Knight'], ['video', 'https://www.youtube.com/watch?v=Af6RpDWxyYc']]) {
    await caso(`14. Biblioteca: ${cat} "${q}"`, async () => {
      const c = P.mediaCat(cat);
      // Los proveedores son servicios de afuera: un corte de red pasajero se reintenta una vez
      const buscar = () => Promise.race([P.mediaSearch(c, q), w(20000).then(() => 'tiempo')]);
      const r = await buscar().catch(async () => { await w(2000); return buscar(); });
      if (r === 'tiempo') return { falla: 'más de 20 s' };
      return Array.isArray(r) && r.length ? `${r.length} resultados · ${r[0].titulo || r[0].title} · portada ${r[0].portada || r[0].cover ? 'sí' : 'no'}` : { falla: JSON.stringify(r).slice(0, 160) };
    });
  }
  // Fondos y tipografía
  await caso('15. Fondo por apartado: aplicar y restaurar', async () => {
    const sec = P.sections().find((s) => s.key === 'training');
    const files = app.vault.getMarkdownFiles().filter((f) => f.path.startsWith('09 Entrenamiento/'));
    const antes = Object.fromEntries(files.map((f) => [f.path, P.fm(f).banner ?? null]));
    await P.applySectionBanner(sec, '[[06 Plantillas/Banners/banner-inicio.svg]]'); await w(900);
    await P.applySectionBanner(sec, null); await w(900);
    const dif = files.filter((f) => (P.fm(f).banner ?? null) !== antes[f.path] || 'banner-original' in P.fm(f));
    return dif.length ? { falla: dif.map((f) => f.path).join(', ') } : `${files.length} notas restauradas igual`;
  });
  await caso('16. Tipografía: aplicar y quitar', async () => { const prev = { ...P.settings.fonts }; P.settings.fonts = { text: 'lora', headings: 'playfair', ui: '' }; P.applyFonts(); await w(300); const v = getComputedStyle(document.body).getPropertyValue('--font-text-theme'); P.settings.fonts = prev; P.applyFonts(); return /Lora/.test(v) ? v.trim() : { falla: v }; });
  await caso('17. Wiki: índice y revisión sin IA', async () => { await P.writeWikiIndex(); await P.lintWiki(); await w(500); const rev = await app.vault.adapter.read('13 Wiki/Revisión.md'); return /Revisión de la wiki/.test(rev) ? 'índice y revisión generados' : { falla: rev.slice(0, 120) }; });
  await caso('18. Sin errores de Raíz en la consola durante todo', async () => { const rz = errores.filter((x) => /raiz|Raíz/i.test(x)); return rz.length ? { falla: rz.slice(0, 4).join(' | ') } : 'consola limpia'; });
  await cerrarModales();
  window.__t1 = R;
  console.error = origErr;
})();
return 'iniciado';
