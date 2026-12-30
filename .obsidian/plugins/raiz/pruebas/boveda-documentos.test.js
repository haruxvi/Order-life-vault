// Word, PowerPoint, Excel, LibreOffice, EPUB, CSV y texto: `buscar` los encuentra por dentro sin instalar nada. También dañados, hostiles y privados.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync, spawnSync } = require('child_process');
const { BOVEDA, carpetaTemporal, cronometro } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
const { textoDocumento } = require(BOVEDA);
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('documentos');

/** Un ZIP mínimo, como los que hay dentro de un .docx. */
function zip(archivos) {
  const partes = [], indice = [];
  let en = 0;
  for (const [nombre, texto] of Object.entries(archivos)) {
    const n = Buffer.from(nombre), original = Buffer.from(texto), datos = zlib.deflateRawSync(original);
    const local = Buffer.alloc(30), c = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50, 0), local.writeUInt16LE(8, 8), local.writeUInt32LE(datos.length, 18), local.writeUInt32LE(original.length, 22), local.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0), c.writeUInt16LE(8, 10), c.writeUInt32LE(datos.length, 20), c.writeUInt32LE(original.length, 24), c.writeUInt16LE(n.length, 28), c.writeUInt32LE(en, 42);
    partes.push(local, n, datos), indice.push(c, n);
    en += 30 + n.length + datos.length;
  }
  const i = Buffer.concat(indice), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0), fin.writeUInt16LE(Object.keys(archivos).length, 10), fin.writeUInt32LE(i.length, 12), fin.writeUInt32LE(en, 16);
  return Buffer.concat([...partes, i, fin]);
}
const rels = (xs) => `<Relationships>${xs.map(([id, tipo, a]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${tipo}" Target="${a}"/>`).join('')}</Relationships>`;
const leer = (ext, buf, nombre = 'Doc') => { try { return textoDocumento(ext, buf, nombre); } catch (e) { return [{ titulo: 'ERROR', texto: e.message }]; } };
const de = (xs, titulo) => (xs.find((x) => x.titulo === titulo) || {}).texto;
const ver = (xs) => xs.map((x) => `[${x.titulo}] ${x.texto}`).join('\n');

// ── Word
const p = (t, estilo = '', mas = '') => `<w:p><w:pPr>${estilo && `<w:pStyle w:val="${estilo}"/>`}<w:tabs><w:tab w:val="left"/></w:tabs>${mas}</w:pPr><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const celda = (t) => `<w:tc>${p(t)}</w:tc>`;
const docx = (cuerpo) => zip({
  '_rels/.rels': rels([['r1', 'officeDocument', 'word/document.xml']]),
  'word/document.xml': `<w:document><w:body>${cuerpo}</w:body></w:document>`,
  'word/_rels/document.xml.rels': rels([['r1', 'styles', 'styles.xml'], ['r2', 'footnotes', 'footnotes.xml']]),
  // En un Word en español el estilo se llama "Ttulo1"; por dentro sigue diciendo "heading 1". "Apartado" lo creó la persona a partir de Título 2
  'word/styles.xml': '<w:styles><w:style w:styleId="Ttulo1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="Apartado"><w:name w:val="Apartado"/><w:basedOn w:val="Ttulo2"/></w:style><w:style w:styleId="Ttulo2"><w:name w:val="heading 2"/></w:style></w:styles>',
  'word/footnotes.xml': `<w:footnotes><w:footnote>${p('Según la clase del 3 de marzo.')}</w:footnote></w:footnotes>`,
});
const apunte = docx([
  p('La célula', 'Ttulo1'), p('La mitocondria produce ATP &amp; calor por 5 &#8364;.'),
  '<w:p><w:r><w:t>Queda</w:t></w:r><w:r><w:tab/><w:t>esto.</w:t></w:r><w:del><w:r><w:delText>BORRADO</w:delText></w:r></w:del><w:moveFrom><w:r><w:t>MOVIDO</w:t></w:r></w:moveFrom></w:p>',
  `<w:p><w:r><mc:AlternateContent><mc:Choice><w:txbxContent>${p('Un cuadro de texto.')}</w:txbxContent></mc:Choice><mc:Fallback><w:txbxContent>${p('Un cuadro de texto.')}</w:txbxContent></mc:Fallback></mc:AlternateContent></w:r></w:p>`,
  p('Membrana plasmática', 'Apartado'), p('Bicapa de fosfolípidos', '', '<w:numPr><w:ilvl w:val="0"/></w:numPr>'),
  `<w:tbl><w:tr>${celda('Orgánulo')}${celda('Función')}</w:tr><w:tr>${celda('Ribosoma')}${celda('Fabrica proteínas')}</w:tr></w:tbl>`,
  p('Pendientes', 'Ttulo1'), p('Genética', 'Ttulo1'), p('El ADN se replica en la fase S.'), p('Un título al final', 'Ttulo1'),
].join(''));
let r = leer('docx', apunte);
caso('Word: los títulos son secciones, también con estilos en español o propios', r.map((x) => x.titulo).join(' / ') === 'La célula / La célula > Membrana plasmática / Genética / Notas al pie', ver(r));
caso('Word: signos, tabulaciones y saltos bien leídos', /ATP & calor por 5 €\.\nQueda esto\./.test(de(r, 'La célula')), ver(r));
caso('Word: lo borrado y lo movido con control de cambios no sale', !/BORRADO|MOVIDO/.test(ver(r)), ver(r));
caso('Word: un cuadro de texto sale una sola vez', ver(r).split('Un cuadro de texto.').length === 2, ver(r));
caso('Word: una fila de tabla es una línea, y una lista conserva sus puntos', /- Bicapa de fosfolípidos\n- Orgánulo \| Función\n- Ribosoma \| Fabrica proteínas/.test(ver(r)), ver(r));
caso('Word: un título sin nada debajo no se pierde', /Pendientes/.test(ver(r)) && /Un título al final/.test(ver(r)), ver(r));
caso('Word: trae las notas al pie', de(r, 'Notas al pie') === 'Según la clase del 3 de marzo.', ver(r));
const largo = leer('docx', docx(Array.from({ length: 90 }, (_, i) => p(`Párrafo ${i} con bastante texto para llenar la página de a poco, sin ningún título que lo separe.`)).join('')), 'Ensayo');
caso('Word sin títulos: se parte en trozos que cuesta poco leer', largo.length > 2 && largo.every((x) => x.texto.length <= 3000) && largo[1].titulo === 'Ensayo (parte 2)' && /Párrafo 89/.test(ver(largo)), ver(largo));
const dobles = docx(['A', 'B'].map((x) => `${p(`Tema ${x}`, 'Ttulo1')}${p('Notas', 'Ttulo2')}${p(`Del tema ${x}.`)}`).join('') + p('Final', 'Ttulo1') + p('Sala 12.') + p('Final', 'Ttulo1') + Array.from({ length: 60 }, (_, i) => p(`Sala 15, párrafo ${i} con bastante texto para llenar la página de a poco.`)).join(''));
const largoTitulo = `Un párrafo con formato de título ${'que sigue y sigue '.repeat(20)}hasta el tilo`;
r = leer('docx', docx(p(largoTitulo, 'Ttulo1') + p('Cuerpo.')));
caso('Word: un título enorme se nombra corto y se lee entero', r[0].titulo.length < 170 && r[0].texto === `${largoTitulo}\nCuerpo.`, ver(r));

// ── PowerPoint
const forma = (t, tipo = '') => `<p:sp><p:nvSpPr><p:nvPr>${tipo && `<p:ph type="${tipo}"/>`}</p:nvPr></p:nvSpPr><p:txBody>${t.split('\n').map((x) => `<a:p><a:r><a:t>${x}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`;
r = leer('pptx', zip({
  '_rels/.rels': rels([['r1', 'officeDocument', '/ppt/presentation.xml']]),
  'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId9"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>',
  'ppt/_rels/presentation.xml.rels': rels([['rId2', 'slide', 'slides/slide1.xml'], ['rId9', 'slide', 'slides/slide2.xml']]),
  'ppt/slides/slide1.xml': `<p:sld>${forma('Cierre', 'title')}${forma('Gracias por venir a la charla.')}</p:sld>`,
  'ppt/slides/slide2.xml': `<p:sld>${forma('Ventas 2026', 'ctrTitle')}${forma('Subieron 12 %\nBajó el costo')}${forma('7', 'sldNum')}${forma('Empresa Ltda.', 'ftr')}</p:sld>`,
  'ppt/slides/_rels/slide2.xml.rels': rels([['r1', 'notesSlide', '../notesSlides/notesSlide1.xml']]),
  'ppt/notesSlides/notesSlide1.xml': `<p:notes>${forma('Contar el caso del cliente grande.', 'body')}${forma('1', 'sldNum')}</p:notes>`,
}));
caso('PowerPoint: una sección por diapositiva, en el orden en que se muestran', r.map((x) => x.titulo).join(' / ') === 'Diapositiva 1 · Ventas 2026 / Diapositiva 2 · Cierre', ver(r));
caso('PowerPoint: trae las notas del orador y deja fuera pie y número', r[0].texto === 'Subieron 12 %\nBajó el costo\nNotas del orador: Contar el caso del cliente grande.', ver(r));

// ── Excel
const celdaX = (ref, v, mas = '') => `<c r="${ref}" ${mas}><v>${v}</v></c>`;
const xlsx = (filas, textos = [], hoja = 'Notas') => zip({
  '_rels/.rels': rels([['r1', 'officeDocument', 'xl/workbook.xml']]),
  'xl/workbook.xml': `<workbook><sheets><sheet name="${hoja}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': rels([['rId1', 'worksheet', 'worksheets/sheet1.xml'], ['rId2', 'sharedStrings', 'sharedStrings.xml'], ['rId3', 'styles', 'styles.xml']]),
  'xl/sharedStrings.xml': `<sst>${textos.map((t) => `<si>${t.startsWith('<') ? t : `<t>${t}</t>`}</si>`).join('')}</sst>`,
  'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy;@"/><numFmt numFmtId="165" formatCode="0.0&quot; días&quot;"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="10"/><xf numFmtId="165"/><xf numFmtId="20"/></cellXfs></styleSheet>',
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${filas}</sheetData></worksheet>`,
});
r = leer('xlsx', xlsx([
  `<row r="1">${celdaX('A1', 0, 't="s"')}${celdaX('B1', 1, 't="s"')}${celdaX('C1', 2, 't="s"')}${celdaX('D1', 3, 't="s"')}${celdaX('F1', 4, 't="s"')}</row>`,
  `<row r="2">${celdaX('A2', 5, 't="s"')}${celdaX('B2', '0.30000000000000004')}${celdaX('C2', 46083, 's="1"')}${celdaX('D2', '0.125', 's="2"')}</row>`,
  `<row r="3">${celdaX('A3', 6, 't="s"')}${celdaX('B3', 6, 's="3"')}${celdaX('C3', '46090.75', 's="1"')}</row>`,
].join(''), ['Alumno', 'Nota', 'Fecha', 'Avance', 'Correo', '<r><t>Ana </t></r><r><t>Pérez</t></r><rPh><t>PRONUNCIACIÓN</t></rPh>', 'Juan Soto']));
caso('Excel: cada fila lleva el nombre de sus columnas', /- Alumno: Ana Pérez · Nota: 0\.3 · /.test(r[0].texto), ver(r));
caso('Excel: una fecha es una fecha y un porcentaje, un porcentaje', /Fecha: 2026-03-02 · Avance: 12\.5 %/.test(r[0].texto) && /Fecha: 2026-03-09 18:00/.test(r[0].texto) && /Nota: 6 ·/.test(r[0].texto), ver(r));
caso('Excel: nombra también las columnas vacías, y no la pronunciación oculta', /^Columnas: Alumno \| Nota \| Fecha \| Avance \| Correo$/m.test(r[0].texto) && !/PRONUNCIACIÓN/.test(r[0].texto) && r[0].titulo === 'Notas', ver(r));
r = leer('xlsx', xlsx(`<row>${celdaX('A1', 0, 't="s"')}${celdaX('B1', 1, 't="s"')}</row><row>${celdaX('A2', 2, 't="s"')}${celdaX('B2', 3, 't="s"')}</row>`, ['Ana', 'Lima', 'Juan', 'Quito']));
caso('Excel sin fila de títulos: no inventa columnas', r[0].texto === '- Ana | Lima\n- Juan | Quito', ver(r));
r = leer('xlsx', xlsx(Array.from({ length: 300 }, (_, i) => `<row>${celdaX(`A${i + 1}`, i ? 1 : 0, 't="s"')}${i ? celdaX(`B${i + 1}`, i) : celdaX('B1', 2, 't="s"')}</row>`).join(''), ['Producto', 'Tornillo galvanizado', 'Precio']));
caso('Excel largo: se parte, y cada parte dice qué filas trae', r.length > 3 && /^Notas \(filas 2 a \d+\)$/.test(r[0].titulo) && r.at(-1).titulo.endsWith('a 300)') && r.every((x) => x.texto.length < 3200) && /Producto: Tornillo galvanizado · Precio: 299/.test(r.at(-1).texto), ver(r));

// ── LibreOffice, EPUB, CSV y texto
r = leer('ods', zip({ 'content.xml': '<office:spreadsheet><table:table table:name="Gastos"><table:table-row><table:table-cell><text:p>Mes</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2"/><table:table-cell><text:p>Monto</text:p></table:table-cell></table:table-row><table:table-row><table:table-cell><text:p>Enero</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2"/><table:table-cell><text:p>1200</text:p></table:table-cell></table:table-row></table:table></office:spreadsheet>' }));
caso('Calc de LibreOffice: respeta las columnas vacías', r[0].titulo === 'Gastos' && /- Mes: Enero · Monto: 1200/.test(r[0].texto), ver(r));
r = leer('odt', zip({ 'content.xml': '<office:text><text:tracked-changes><text:p>BORRADO</text:p></text:tracked-changes><text:h text:outline-level="1">Informe</text:h><text:p>Hola<text:s/>a <text:span>todos</text:span>.</text:p><text:h text:outline-level="2">Anexo</text:h><text:p>Los detalles.</text:p></office:text>' }));
caso('Writer de LibreOffice: títulos, espacios y nada de lo borrado', ver(r) === '[Informe] Hola a todos.\n[Informe > Anexo] Los detalles.', ver(r));
r = leer('odp', zip({ 'content.xml': '<office:presentation><draw:page draw:name="a"><draw:frame presentation:class="title"><draw:text-box><text:p>Plan</text:p></draw:text-box></draw:frame><draw:frame><draw:text-box><text:p>Primero medir.</text:p></draw:text-box></draw:frame></draw:page></office:presentation>' }));
caso('Impress de LibreOffice: una sección por diapositiva', ver(r) === '[Diapositiva 1 · Plan] Primero medir.', ver(r));
r = leer('epub', zip({
  'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OEBPS/libro.opf"/></rootfiles></container>',
  'OEBPS/libro.opf': '<package><manifest><item id="b" href="cap%C3%ADtulo2.xhtml"/><item id="a" href="uno.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
  'OEBPS/uno.xhtml': '<html><head><title>FUERA</title><style>p > a { color: red }</style></head><body><h1>El comienzo</h1><p>Hab&iacute;a una\n   vez.</p></body></html>',
  'OEBPS/capítulo2.xhtml': '<html><body><h1>El final</h1><div>Y fueron <b>felices</b>.<br/>Fin.</div></body></html>',
}));
caso('EPUB: los capítulos en orden de lectura', ver(r) === '[El comienzo] Había una vez.\n[El final] Y fueron felices.\nFin.', ver(r));
r = leer('csv', Buffer.from('Nombre;Ciudad\n"Soto; Juan";"Puerto\nMontt"\n'), 'contactos');
caso('CSV: punto y coma, comillas y saltos dentro de una celda', /- Nombre: Soto; Juan · Ciudad: Puerto Montt/.test(r[0].texto), ver(r));
caso('Texto antiguo de Windows y texto UTF-16: con sus tildes', leer('txt', Buffer.from('Año nuevo en Ñuñoa', 'latin1'))[0].texto === 'Año nuevo en Ñuñoa' && leer('txt', Buffer.from('\ufeffAño nuevo', 'utf16le'))[0].texto === 'Año nuevo');

// ── Dañados y hostiles
caso('Con contraseña o de Office antiguo: se dice', /contraseña/.test(ver(leer('docx', Buffer.from('d0cf11e0a1b11ae1'.padEnd(200, '0'), 'hex')))));
let raro = '';
const tardo = cronometro();
for (const [ext, sano] of [['docx', apunte], ['xlsx', xlsx(`<row>${celdaX('A1', 0, 't="s"')}</row>`, ['Hola'])]]) {
  for (let i = 0; i < 150; i++) {
    const b = Buffer.from(sano);
    for (let k = 0; k < 4; k++) b[(i * 7919 + k * 104729) % b.length] = (i * 31 + k * 17) % 256;
    try { textoDocumento(ext, b.subarray(0, b.length - (i % 4) * 25)); } catch (e) { if (!(e instanceof Error)) raro = String(e); }
  }
}
caso('300 archivos dañados: ninguno lo cuelga', !raro && tardo() < 20000, `${raro} ${tardo()} ms`);
const hostiles = path.join(base, 'hostiles');
fs.mkdirSync(hostiles);
fs.writeFileSync(path.join(hostiles, 'a.xlsx'), xlsx(`<row>${celdaX('A1', 0, 't="s"').repeat(9)}</row>`.repeat(3000), [`<t>${'texto '.repeat(200000)}</t>`]));
fs.writeFileSync(path.join(hostiles, 'b.docx'), docx(`<w:p><w:r><w:t>${' '.repeat(9e7)}</w:t></w:r></w:p>`));
fs.writeFileSync(path.join(hostiles, 'c.xlsx'), xlsx('<row/>'.repeat(5e6)));
const h = spawnSync(process.execPath, ['--max-old-space-size=250', '-e', `const {textoDocumento}=require(${JSON.stringify(BOVEDA)}),fs=require('fs');for(const f of ['a.xlsx','b.docx','c.xlsx']){try{console.log(f,textoDocumento(f.slice(2),fs.readFileSync(${JSON.stringify(hostiles)}+'/'+f)).length)}catch(e){console.log(f,e.code||e.message)}}`], { encoding: 'utf8', timeout: 60000 });
caso('Archivos minúsculos que se inflan al abrirse: no llenan la memoria', h.status === 0 && /^a\.xlsx \d{1,8}\nb\.docx ERR_BUFFER_TOO_LARGE\nc\.xlsx \d{1,8}\n$/.test(h.stdout), h.stdout + h.stderr.slice(0, 400));

// ── En el vault
const V = path.join(base, 'vault'), DATOS = path.join(base, 'datos');
fs.mkdirSync(DATOS);
crearVault(V);
let sesion = 0; // cada consulta, una sesión distinta: en la misma, la segunda vez la nota puede venir entera (boveda-sesion.test.js)
const run = (...a) => { try { return execFileSync(process.execPath, [BOVEDA, ...a], { cwd: base, env: { ...process.env, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS, CLAUDE_CODE_SESSION_ID: `s${sesion++}` }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return `${e.stdout || ''}${e.stderr || e.message}`.trim(); } };
const D = path.join(V, '08 Académico/Papers');
for (const [f, t] of Object.entries({ 'Repetido.docx': dobles, 'Biología.docx': apunte, 'Reservado.docx': docx(p('El tornasol violeta es secreto.')), '~$Biología.docx': 'x'.repeat(162), 'requirements.txt': 'tornasolpaquete==1.0 para el proyecto\n', 'Bloqueado.docx': Buffer.from('d0cf11e0a1b11ae1'.padEnd(200, '0'), 'hex') })) fs.mkdirSync(D, { recursive: true }), fs.writeFileSync(path.join(D, f), t);
fs.mkdirSync(path.join(V, '02 Diario'), { recursive: true });
fs.writeFileSync(path.join(V, '02 Diario/Reservada.md'), '---\nprivado: true\n---\nMira [esto](../08%20Acad%C3%A9mico/Papers/Reservado.docx)\n');
let s = run('buscar', 'ribosoma fabrica proteínas');
caso('buscar encuentra dentro de un Word y dice el apartado, sin inventar una línea', /■ 08 Académico\/Papers\/Biología\.docx · La célula > Membrana plasmática/.test(s), s);
s = run('seccion', 'Biología', 'Genética');
caso('y se lee solo ese apartado, con el nombre a medias', /fase S/.test(s) && !/mitocondria/.test(s), s);
s = run('esqueleto', 'Repetido.docx');
caso('dos apartados con el mismo título se distinguen', /- Tema A > Notas \(.+\n- Tema B > Notas \(.+\n- Final \(8 .+\n- Final \(2\) \(\d{4} caracteres en 2 partes/.test(s), s);
s = run('seccion', 'Repetido.docx', 'Final (2)') + run('seccion', 'Repetido.docx', 'Final (2) (parte 2)');
caso('y se leen los dos', /párrafo 0 /.test(s) && /párrafo 59 /.test(s) && !/Sala 12/.test(s) && /Sala 12/.test(run('seccion', 'Repetido.docx', 'Final')), s);
s = run('buscar', 'tornasol violeta secreto') + run('esqueleto', 'Reservado.docx');
caso('un documento enlazado desde una nota privada no sale', !/es secreto/.test(s) && /es privada/.test(s), s);
caso('ni la marca que deja Word al abrirlo, ni un requirements.txt', !/~\$/.test(run('buscar', 'Biología apuntes')) && !/requirements/.test(run('buscar', 'tornasolpaquete')), run('buscar', 'tornasolpaquete'));
caso('uno con contraseña dice por qué no se pudo leer', /contraseña/.test(run('esqueleto', 'Bloqueado.docx')), run('esqueleto', 'Bloqueado.docx'));

fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
