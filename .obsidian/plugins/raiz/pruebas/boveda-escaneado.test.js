// PDF escaneados: qué páginas son una foto, leerlas una vez en este equipo, guardar su texto por página y encontrarlo después.
// Todo en carpetas temporales. En Linux y Mac, un Tesseract de mentira; en Windows, el lector que trae, con una hoja de verdad.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { textoDocumento } = require(BOVEDA);

let ok = 0;
let mal = 0;
const caso = (n, c, extra = '') => {
  c ? ok++ : mal++;
  console.log(`${c ? 'OK   ' : 'FALLA'} ${n}${c ? '' : `\n      → ${String(extra).slice(0, 1200).replace(/\n/g, ' ⏎ ')}`}`);
};
const base = carpetaTemporal('escaneado');
const DATOS = path.join(base, 'datos');
const V = path.join(base, 'vault');
fs.mkdirSync(DATOS);
const w = (rel, t) => {
  fs.mkdirSync(path.dirname(path.join(V, rel)), { recursive: true });
  fs.writeFileSync(path.join(V, rel), t);
};
const lee = (rel) => (fs.existsSync(path.join(V, rel)) ? fs.readFileSync(path.join(V, rel), 'utf8') : '');
w('.obsidian/app.json', '{}');
const TMP = path.join(base, 'tmp');
fs.mkdirSync(TMP);
const env = { ...process.env, TMPDIR: TMP, RAIZ_VAULT: V, RAIZ_BOVEDA_DATOS: DATOS, RAIZ_BOVEDA_OLLAMA: '0' };
const run = (...a) => {
  const r = spawnSync(process.execPath, [BOVEDA, ...a], { env, encoding: 'utf8' });
  return r.stdout + r.stderr;
};

// ── PDF a medida: cada página dice si lleva una imagen (y qué parte de la hoja cubre) y qué texto
const texto = (...ls) => ls.map((l, i) => `BT /F1 12 Tf 50 ${700 - i * 14} Td (${l.replace(/([\\()])/g, '\\$1')}) Tj ET`).join('\n');
const foto = (parte = 1, ancho = 612, alto = 792) => `q ${ancho} 0 0 ${alto * parte} 0 0 cm /Im1 Do Q`;
const pdf = (paginas, { medida = [612, 792], imagen = { w: 8, h: 1, datos: Buffer.from([255]) } } = {}) => {
  const z = zlib.deflateSync(imagen.datos).toString('latin1');
  const o = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${paginas.length} /MediaBox [0 0 ${medida.join(' ')}] /Kids [${paginas.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] /Resources << /Font << /F1 3 0 R >> /XObject << /Im1 4 0 R /Fm1 5 0 R >> >> >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Type /XObject /Subtype /Image /Width ${imagen.w} /Height ${imagen.h} /BitsPerComponent 1 /ColorSpace /DeviceGray /Filter /FlateDecode /Length ${z.length} >>\nstream\n${z}\nendstream`,
    `<< /Type /XObject /Subtype /Form /BBox [0 0 612 792] /Matrix [1 0 0 1 0 0] /Resources << /XObject << /Im1 4 0 R >> >> /Length ${foto().length} >>\nstream\n${foto()}\nendstream`,
  ];
  for (const p of paginas) {
    const c = zlib.deflateSync(Buffer.from(p, 'latin1')).toString('latin1');
    o.push(`<< /Type /Page /Parent 2 0 R /Contents ${o.length + 2} 0 R >>`, `<< /Length ${c.length} /Filter /FlateDecode >>\nstream\n${c}\nendstream`);
  }
  let b = '%PDF-1.4\n';
  const indice = o.map((x, i) => {
    const d = b.length;
    b += `${i + 1} 0 obj\n${x}\nendobj\n`;
    return `${String(d).padStart(10, '0')} 00000 n \n`;
  });
  return Buffer.from(`${b}xref\n0 ${o.length + 1}\n0000000000 65535 f \n${indice.join('')}trailer << /Size ${o.length + 1} /Root 1 0 R >>\nstartxref\n${b.length}\n%%EOF`, 'latin1');
};
const fotos = (paginas, op) => textoDocumento('pdf', pdf(paginas, op)).flatMap((x, i) => (x.foto ? [i + 1] : [])).join(' ');
const prosa = (n) => texto(`La clausula ${n} dice que el arrendatario debe pagar la renta`, `dentro de los primeros cinco dias de cada mes, sin aviso ${n}.`);

// ── Qué páginas hay que leer con los ojos
caso('sin nada de texto, todas', fotos([foto(), foto(), foto()]) === '1 2 3', fotos([foto(), foto(), foto()]));
caso('también si las letras son dibujos, sin ninguna foto', fotos(['50 700 m 60 710 l 70 700 l S', '50 600 m 60 610 l S']) === '1 2');
caso('un anexo escaneado dentro de un documento con texto', fotos([1, 2, 3, 4, 5, 6, 7, 8].map(prosa).concat([foto(), foto(), foto(), prosa(12)])) === '9 10 11');
caso('las primeras escaneadas, si son un tercio', fotos([foto(), prosa(1), prosa(2)]) === '1');
caso('la foto suelta de una presentación, no', fotos([1, 2, 3, 4, 5].map(prosa).concat([foto(), prosa(7), foto(), prosa(9)])) === '');
caso('ni las diapositivas con una imagen de fondo', fotos(['La fotosintesis', 'El nucleo', 'Preguntas'].map((t) => `${foto()}\n${texto(t, 'Biologia, Liceo 7')}`)) === '');
caso('el sello del programa que escanea no es texto', fotos([1, 2, 3].map(() => `${foto()}\n${texto('Escaneado con CamScanner')}`)) === '1 2 3' && fotos([`${foto()}\n${texto('Scanned by TapScanner')}`]) === '1');
caso('ni el pie que se repite en todas, aunque lleve el número', fotos([1, 2, 3, 4].map((n) => `${foto()}\n${texto(`Archivo Nacional, legajo 12, hoja ${n} de 4`)}`)) === '1 2 3 4');
caso('ni un número de página', fotos([foto(), `${foto()}\n${texto('- 2 -')}`, `${foto()}\n${texto('3')}`, prosa(1)]) === '1 2 3');
caso('un logo no es un escaneo', fotos([foto(0.2), prosa(1)]) === '');
caso('la medida de la hoja se hereda: esa imagen no cubre ni la mitad de un afiche', fotos([foto(), prosa(1)], { medida: [1224, 1584] }) === '' && fotos([foto(1, 1224, 1584), prosa(1)], { medida: [1224, 1584] }) === '1');
caso('también si la imagen va dentro de una figura, girada o en tiras', fotos(['/Fm1 Do', prosa(1)]) === '1' && fotos(['q 0 792 -612 0 612 0 cm /Im1 Do Q', prosa(1)]) === '1' && fotos([[0, 1, 2, 3].map((i) => `q 612 0 0 198 0 ${i * 198} cm /Im1 Do Q`).join('\n'), prosa(1)]) === '1');
caso('o escrita en la misma página', fotos([`q 612 0 0 792 0 0 cm\nBI /W 8 /H 1 /BPC 1 /CS /G ID \xff EI Q`, prosa(1)]) === '1');
const roto = textoDocumento('pdf', Buffer.from(pdf([foto(), foto()]).toString('latin1').replace(/\/MediaBox \[[^\]]*\]/, '/MediaBox [0 0 null 7]'), 'latin1'));
caso('una medida dañada no lo tumba', roto.length === 2 && roto.every((x) => x.foto), JSON.stringify(roto));

// ── Las líneas de una hoja se juntan en párrafos
const parrafos = (...ls) => textoDocumento('pdf', pdf([texto(...ls)]))[0].texto;
let r = parrafos('El arrendatario entrega en este acto una garantia equivalente a', 'un mes de renta, que el arrendador devolvera al termino del', 'contrato. Los gastos comunes los paga siempre el arrendatario.', 'Los pagos se hacen por transferencia a la cuenta del arrendador.');
caso('una frase cortada por el ancho de la hoja queda entera', /garantia equivalente a un mes de renta, que el arrendador devolvera al termino del contrato\./.test(r) && r.split('\n').length === 2, r);
r = parrafos('These results about the infor-', 'mation-theoretic view improve English-', 'to-German translation and reach state-', 'of-the-art scores with autono-', 'mous agents.');
caso('una palabra partida se une, y un guion que era suyo se queda', /information-theoretic/.test(r) && /English-to-German/.test(r) && /state-of-the-art/.test(r) && /autonomous agents/.test(r), r);
r = parrafos('El contrato se firma ante la corredora de propiedades senora', 'Marta Soto, que guarda una copia para las partes que la pidan.');
caso('también si sigue con un nombre propio', r.split('\n').length === 1, r);
r = parrafos('Condiciones generales', 'El arrendatario se compromete a cumplir con lo que sigue ahora', '- pagar la renta dentro de los primeros cinco dias del mes', '- cuidar el inmueble y avisar de cualquier dano en el techo', '1. entregar las llaves el ultimo dia del contrato firmado', 'a) no subarrendar el inmueble sin permiso del dueno actual');
caso('una lista y un título siguen siendo líneas', r.split('\n').length === 6, r);
r = parrafos('Detalle de pagos del ano pasado, segun la cartola del banco', 'Enero 450000 pagado 03/01', 'Febrero 450000 pagado 05/02', 'Marzo 450000 atrasado 19/03', 'Abril 450000 pagado 02/04');
caso('las filas de una tabla no se mezclan', /\nEnero 450000 pagado 03\/01\nFebrero/.test(r) && r.split('\n').length === 5, r);
r = parrafos('Mes Monto Estado Fecha', 'enero 450000 pagado 03/01', 'febrero 450000 pagado 05/02', 'marzo 450000 atrasado 19/03');
caso('tampoco si empiezan con minúscula', r.split('\n').length === 4, r);
r = parrafos('Anexo de la garantia', 'corresponde a un mes de renta y se paga junto con la primera cuota');
caso('una línea que terminó antes del borde no sigue en la de abajo', r.split('\n').length === 2, r);
r = parrafos('function cobrar(pedido) { const total = suma(pedido) + iva;', 'return total; } // devuelve el total con el iva incluido {', 'const otra = cobrar(pedido); // la misma cuenta de antes, y', 'Los nombres propios como Juan Perez tambien siguen la frase');
caso('el código se queda en sus líneas', /iva;\nreturn/.test(r) && /incluido \{\nconst/.test(r), r);

// ── El vault: un contrato escaneado, un certificado reservado y un PDF normal
const DOS = pdf([foto(), foto()]);
w('11 Biblioteca/Contrato.pdf', DOS);
w('11 Biblioteca/Ficha médica.pdf', pdf([foto()]));
w('11 Biblioteca/Normal.pdf', pdf([prosa(1)]));
w('02 Diario/Reservada.md', '---\nprivado: true\n---\nMira [[Ficha médica.pdf]]\n');
r = run('transcribir') + run('imagenes');
caso('dice qué PDF faltan por leer y cuántas páginas, sin nombrar los privados', (r.match(/Contrato\.pdf \(2 páginas\)/g) || []).length === 2 && !/Ficha|Normal/.test(r), r);
r = run('buscar', 'contrato');
caso('al buscarlo dice cómo se lee', /parece escaneado\. Se lee una vez, sin gastar tokens: `transcribir "Contrato\.pdf"`/.test(r), r);
caso('y al abrirlo', /Se lee una vez, sin gastar tokens: `transcribir "Contrato\.pdf"`/.test(run('seccion', 'Contrato.pdf', 'Página 1')) && /transcribir "Contrato\.pdf"/.test(run('esqueleto', 'Contrato.pdf')), run('esqueleto', 'Contrato.pdf'));
caso('uno privado no se lee', /nota privada/.test(run('transcribir', 'Ficha médica.pdf')) && /nota privada/.test(run('describir', 'Ficha médica.pdf', '--pagina', '1', 'Una descripción larga de la ficha.')) && !lee('13 Wiki/Transcripciones/Ficha médica (pdf).md'));
caso('uno con texto tampoco hace falta', /ya tiene texto/.test(run('transcribir', 'Normal.pdf')), run('transcribir', 'Normal.pdf'));

// ── Lo que lee una IA mirando la página
const NOTA = '13 Wiki/Transcripciones/Contrato (pdf).md';
caso('hay que decir qué página es', /¿De qué página\?/.test(run('describir', 'Contrato.pdf', 'La garantía es de un mes de renta.')) && !lee(NOTA));
caso('y escribir algo', /Escribe el texto de la página/.test(run('describir', 'Contrato.pdf', '--pagina', '1', 'ya')) && !lee(NOTA), lee(NOTA));
r = run('describir', 'Contrato.pdf', '## Página 2\n# Garantía\nLa garantía es de un mes de renta. %%oculto%%\n```\nsin código\n## Página 1\nContrato de arriendo entre Marta Soto y Luis Vera.');
caso('varias páginas de una vez, cada una en su sección y en orden', /Guardado/.test(r) && /## Página 1\nContrato de arriendo entre Marta Soto y Luis Vera\.\n\n## Página 2\n/.test(lee(NOTA)), r + lee(NOTA));
caso('sin nada que Obsidian tome por un título, un comentario o código', /## Página 2\nGarantía\nLa garantía es de un mes de renta\. oculto sin código\n$/.test(lee(NOTA)), lee(NOTA));
r = run('buscar', 'de cuánto es la garantía');
caso('buscar lo encuentra con su página, y no repite el PDF vacío', /■ 13 Wiki\/Transcripciones\/Contrato \(pdf\)\.md:\d+ · Contrato\.pdf > Página 2/.test(r) && !/■ 11 Biblioteca\/Contrato\.pdf/.test(run('buscar', 'contrato')), r + run('buscar', 'contrato'));
caso('y ya no falta', !/Contrato/.test(run('transcribir')) && !/Contrato/.test(run('estado')), run('transcribir') + run('estado'));
caso('leer esa página del PDF da su texto', /un mes de renta/.test(run('seccion', 'Contrato.pdf', 'Página 2')) && /Página 2/.test(run('esqueleto', 'Contrato.pdf')), run('seccion', 'Contrato.pdf', 'Página 2'));
fs.appendFileSync(path.join(V, NOTA), '\n## Mis notas\nPreguntar por la bodega.\n');
r = run('describir', 'Contrato.pdf', '--pagina', '2', 'La garantía es de dos meses de renta.');
caso('corregir una página deja igual las demás y lo que escribió la persona', /dos meses/.test(lee(NOTA)) && !/un mes/.test(lee(NOTA)) && /Marta Soto/.test(lee(NOTA)) && /## Mis notas\nPreguntar por la bodega\./.test(lee(NOTA)), lee(NOTA));

// ── Si el archivo cambia, se mueve o hay otro con el mismo nombre
fs.mkdirSync(path.join(V, '12 Conocimiento'));
fs.renameSync(path.join(V, '11 Biblioteca/Contrato.pdf'), path.join(V, '12 Conocimiento/Contrato.pdf'));
caso('si lo mueves de carpeta, sigue leído', !/Contrato/.test(run('transcribir')), run('transcribir'));
w('11 Biblioteca/Contrato.pdf', pdf([foto(), foto(), foto()]));
r = run('transcribir');
caso('otro con el mismo nombre no se confunde con él', /11 Biblioteca\/Contrato\.pdf \(3 páginas\)/.test(r) && !/12 Conocimiento/.test(r), r);
caso('y hay que decir cuál es', /Hay varios con ese nombre/.test(run('describir', 'Contrato.pdf', '--pagina', '1', 'Otro contrato, de la bodega.')));
run('describir', '11 Biblioteca/Contrato.pdf', '--pagina', '3', 'Otro contrato, el de la bodega del subterráneo.');
caso('cada uno tiene su nota', /subterráneo/.test(lee('13 Wiki/Transcripciones/Contrato (pdf, 11 Biblioteca).md')) && !/subterráneo/.test(lee(NOTA)), fs.readdirSync(path.join(V, '13 Wiki/Transcripciones')).join(' '));
caso('y faltan solo las páginas que faltan', /11 Biblioteca\/Contrato\.pdf \(2 páginas\)/.test(run('transcribir')), run('transcribir'));
w('12 Conocimiento/Contrato.pdf', Buffer.concat([DOS, Buffer.from('\n% otra versión\n')]));
caso('si el archivo cambia, hay que leerlo otra vez', /12 Conocimiento\/Contrato\.pdf \(2 páginas\)/.test(run('transcribir')), run('transcribir'));
run('describir', '12 Conocimiento/Contrato.pdf', '--pagina', '1', 'Contrato nuevo entre Marta Soto y Pedro Rojas.');
caso('lo que decía la versión anterior se va, y lo tuyo queda', /Pedro Rojas/.test(lee(NOTA)) && !/dos meses|Luis Vera/.test(lee(NOTA)) && /bodega\./.test(lee(NOTA)), lee(NOTA));
caso('lo anterior queda en la papelera, por si era de un archivo que ya no tienes', /Luis Vera/.test(lee('.trash/Contrato (pdf).md')) && !/Soto y Luis/.test(run('buscar', 'Luis Vera')), run('buscar', 'Luis Vera'));
w(NOTA, lee(NOTA).replace('tipo: transcripcion', 'tipo: transcripcion\nrevisado: true'));
caso('la que revisaste no se toca', /revisada por la persona/.test(run('describir', '12 Conocimiento/Contrato.pdf', '--pagina', '2', 'Un texto cualquiera, bastante largo.')) && !/cualquiera/.test(lee(NOTA)));

w('13 Wiki/Transcripciones/Acta (pdf).md', '# Acta\nLo que anoté en la asamblea.\n');
w('11 Biblioteca/Acta.pdf', pdf([foto()]));
run('describir', 'Acta.pdf', '--pagina', '1', 'Acta de la asamblea de vecinos de abril.');
caso('una nota tuya con ese nombre no se toca', lee('13 Wiki/Transcripciones/Acta (pdf).md') === '# Acta\nLo que anoté en la asamblea.\n' && /vecinos de abril/.test(lee('13 Wiki/Transcripciones/Acta (pdf, 11 Biblioteca).md')), fs.readdirSync(path.join(V, '13 Wiki/Transcripciones')).join(' · '));

// ── Un PDF con texto y algunas páginas escaneadas
w('11 Biblioteca/Con anexo.pdf', pdf([1, 2, 3, 4, 5].map(prosa).concat([foto(), foto(), foto(), prosa(9)])));
r = run('seccion', 'Con anexo.pdf', 'Página 7');
caso('la página que falta se dice, no se inventa que no existe', /Tiene páginas escaneadas: 6 a 8\. Se leen una vez, sin gastar tokens: `transcribir "Con anexo\.pdf"`/.test(r) && /páginas escaneadas: 6 a 8/.test(run('esqueleto', 'Con anexo.pdf')), r);
caso('y al buscar algo que quizá está ahí', /Con anexo\.pdf \(páginas escaneadas: 6 a 8\)/.test(run('buscar', 'medidor subterráneo zarigüeya')), run('buscar', 'medidor subterráneo zarigüeya'));
r = run('describir', 'Con anexo.pdf', '## Página 6\nEl medidor de agua marca 120 metros cúbicos.\n## Página 8\nFirma del inspector municipal, don Ernesto.');
caso('dice cuáles faltan', /Faltan: 7\.$/m.test(r) && /páginas escaneadas: 7\)/.test(run('estado')), r);
run('describir', 'Con anexo.pdf', '--pagina', '7', 'El medidor de luz marca 340 kilowatts.');
caso('la página que llega después queda en su sitio', /## Página 6\n[^#]*## Página 7\n[^#]*## Página 8\n/.test(lee('13 Wiki/Transcripciones/Con anexo (pdf).md')), lee('13 Wiki/Transcripciones/Con anexo (pdf).md'));
caso('ya leída, esa página da su texto, y las otras el suyo', /340 kilowatts/.test(run('seccion', 'Con anexo.pdf', 'Página 7')) && /clausula 2 dice/.test(run('seccion', 'Con anexo.pdf', 'Página 2')) && /Las páginas 6 a 8 están escaneadas: su texto está en 13 Wiki\/Transcripciones\/Con anexo \(pdf\)\.md/.test(run('esqueleto', 'Con anexo.pdf')), run('seccion', 'Con anexo.pdf', 'Página 7') + run('esqueleto', 'Con anexo.pdf'));
run('describir', 'Con anexo.pdf', '--pagina', '2', 'Un gráfico de barras con los arriendos.');
caso('lo que alguien describa de una página con texto no la tapa', /clausula 2 dice/.test(run('seccion', 'Con anexo.pdf', 'Página 2')) && /gráfico de barras/.test(run('buscar', 'gráfico de barras')), run('seccion', 'Con anexo.pdf', 'Página 2'));

// ── Lo que pasa a ser privado deja de salir, aunque ya se haya leído
w('07 Adjuntos/receta.png', 'x');
w('07 Adjuntos/patio.png', 'y');
w('07 Adjuntos/Sesión.mp3', 'x');
w('07 Adjuntos/Sesión.srt', '1\n00:00:01,000 --> 00:00:04,000\nHablamos del zorzal.\n');
run('describir', 'receta.png', 'Una receta con losartán para la presión.');
run('describir', 'patio.png', 'El patio con un ciruelo y una banca.');
run('transcribir', 'Sesión.mp3');
const sale = () => ['losartán', 'ciruelo', 'zorzal', 'subterráneo'].map((x) => (run('buscar', x, '--modo', 'palabras').includes('13 Wiki/') ? 'sí' : 'no')).join(' ');
r = sale();
w('02 Diario/Otra.md', '---\nprivado: true\n---\n![[receta.png]] ![[Sesión.mp3]]\n');
caso('una imagen o un audio que ahora cuelga de una nota privada', r === 'sí sí sí sí' && sale() === 'no sí no sí', `${r} → ${sale()}`);
// Al cambiar un nombre, Obsidian corrige los enlaces, pero no la marca de la transcripción
const renombrar = (a, b, ...notas) => {
  fs.renameSync(path.join(V, a), path.join(V, b));
  for (const x of notas) w(x, lee(x).replaceAll(`[[${path.basename(a)}]]`, `[[${path.basename(b)}]]`).replaceAll(`[[${a}]]`, `[[${b}]]`));
};
renombrar('07 Adjuntos/receta.png', '07 Adjuntos/remedios.png', '02 Diario/Otra.md', '13 Wiki/Imágenes.md');
renombrar('07 Adjuntos/Sesión.mp3', '07 Adjuntos/Terapia.mp3', '02 Diario/Otra.md', '13 Wiki/Transcripciones/Sesión (mp3).md');
caso('y sigue sin salir si le cambias el nombre', /remedios\.png\]\]/.test(lee('13 Wiki/Imágenes.md')) && /Terapia\.mp3\]\]/.test(lee('13 Wiki/Transcripciones/Sesión (mp3).md')) && sale() === 'no sí no sí', sale());
fs.renameSync(path.join(V, '13 Wiki/Imágenes.md'), path.join(V, '13 Wiki/Mis imágenes.md'));
fs.renameSync(path.join(V, '13 Wiki/Transcripciones/Sesión (mp3).md'), path.join(V, '13 Wiki/Sesión.md'));
caso('o si mueves la página con su texto', sale() === 'no sí no sí', sale());
w('02 Diario/Otra.md', '---\nprivado: true\n---\nMira [[11 Biblioteca/Contrato.pdf]]\n');
caso('y un PDF: ni su texto ni su nombre', sale() === 'sí sí sí no' && !/Contrato/.test(run('transcribir')) && /es privada/.test(run('seccion', 'Contrato (pdf, 11 Biblioteca)', 'Página 3')), `${sale()} ${run('transcribir')}`);
fs.unlinkSync(path.join(V, '02 Diario/Otra.md'));
const OTRA = '13 Wiki/Transcripciones/Contrato (pdf, 11 Biblioteca).md';
renombrar('11 Biblioteca/Contrato.pdf', '11 Biblioteca/Bodega.pdf', OTRA);
fs.renameSync(path.join(V, OTRA), path.join(V, '13 Wiki/Bodega.md'));
r = run('describir', 'Bodega.pdf', '--pagina', '1', 'Bodega número 14, con llave propia.');
caso('un PDF con otro nombre, y su texto en otra carpeta, siguen siendo los mismos', /Guardado en 13 Wiki\/Bodega\.md\..* Faltan: 2\./.test(r) && /subterráneo/.test(lee('13 Wiki/Bodega.md')) && /Bodega\.pdf \(1 página\)/.test(run('transcribir')), r + run('transcribir'));

// ── El equipo lo lee
if (process.platform === 'win32') {
  const HOJA_REAL = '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';
  w('11 Biblioteca/Hoja real.pdf', pdf([foto(1, 612, 163)], { medida: [612, 792], imagen: { w: 900, h: 240, datos: zlib.inflateSync(Buffer.from(HOJA_REAL, 'base64')) } }));
  r = run('transcribir', 'Hoja real.pdf');
  if (/le falta el idioma/.test(r)) console.log(`      (este Windows no trae un idioma para leer imágenes: ${r.split('\n')[0]})`);
  const t = lee('13 Wiki/Transcripciones/Hoja real (pdf).md');
  caso('el lector de Windows lee la hoja, o dice qué idioma falta y cómo seguir sin él', /450000/.test(t.replace(/[\s.,]/g, '')) && /arriendo/i.test(t) ? /el lector de Windows/.test(r) : /le falta el idioma/.test(r) && /míralo tú/.test(r), r + t);
} else {
  const bin = path.join(base, 'bin');
  fs.mkdirSync(bin);
  const programa = (n, js) => {
    fs.writeFileSync(path.join(bin, n), `#!${process.execPath}\nconst fs = require('fs');\nconst a = process.argv.slice(2);\n${js}`);
    fs.chmodSync(path.join(bin, n), 0o755);
    return path.join(bin, n);
  };
  // La "foto" lleva el nombre del archivo y la página; el "lector" devuelve lo que dice esa página
  const HOJAS = { 1: 'CONTRATO DE TALLER entre Ana Riquelme y la imprenta,\\nque se firma en tres copias iguales para las par-\\ntes que aparecen mas abajo.\\n', 2: '# Plazo\\nEl taller se entrega el 30 de marzo con las llaves y los medidores al dia.\\n%% x %%\\n', 3: '~ | ,, ;\\n1 1 1 8\\n', 4: 'La multa por atraso es de 12000 pesos por cada dia que pase del plazo.\\n' };
  env.RAIZ_PDFTOPPM = programa('pdftoppm', `const p = a[a.indexOf('-f') + 1];\nif (a.at(-2).includes('Dañado')) { console.error('Syntax Error: no se entiende'); process.exit(1); }\nfs.writeFileSync(a.at(-1) + '.png', p);`);
  env.RAIZ_TESSERACT = programa('tesseract', `if (a[0] === '--list-langs') { console.log('List of available languages (2):\\nspa\\nosd'); process.exit(); }\nfs.appendFileSync(${JSON.stringify(path.join(base, 'pedido.txt'))}, a.slice(1).join(' ') + ' ' + process.env.OMP_THREAD_LIMIT + '\\n');\nprocess.stdout.write(${JSON.stringify(HOJAS).replace(/\\\\n/g, '\\n')}[fs.readFileSync(a[0], 'utf8')] || '');`);
  const pedido = () => fs.readFileSync(path.join(base, 'pedido.txt'), 'utf8').trim().split('\n');
  w('11 Biblioteca/Taller.pdf', pdf([foto(), foto(), foto(), foto()]));
  r = run('transcribir', 'Taller.pdf');
  const T = '13 Wiki/Transcripciones/Taller (pdf).md';
  caso('lee todas las páginas y muestra cómo empieza', /Guardado en .*Taller \(pdf\)\.md: 4 página\(s\), con Tesseract/.test(r) && /Empieza: "CONTRATO DE TALLER entre Ana/.test(r), r);
  caso('en español, con un hilo por página', pedido().length === 4 && pedido().every((x) => x === '- -l spa 1'), pedido().join(' | '));
  caso('cada página en su sección, en orden y con sus palabras enteras', /## Página 1\nCONTRATO DE TALLER .*para las partes que aparecen mas abajo\.\n\n## Página 2\nPlazo\nEl taller .*\nx\n\n## Página 3\n1 1 1 8\n\n## Página 4\nLa multa/.test(lee(T)), lee(T));
  caso('de la que no se entiende, avisa y dice qué hacer', /Casi sin texto que se entienda: página 3\. Si importa, mírala tú .*describir "Taller\.pdf" --pagina 3/.test(r), r);
  caso('buscar da la página', /Taller\.pdf > Página 4/.test(run('buscar', 'multa por atraso')), run('buscar', 'multa por atraso'));
  caso('no lo lee dos veces sin que se lo pidas', /Ya está leído/.test(run('transcribir', 'Taller.pdf')) && pedido().length === 4);
  run('describir', 'Taller.pdf', '--pagina', '3', 'Un plano del taller con dos puertas.');
  caso('salvo con --rehacer', /Guardado/.test(run('transcribir', 'Taller.pdf', '--rehacer')) && pedido().length === 8 && !/dos puertas/.test(lee(T)), lee(T));
  // Uno largo no se lee de una vez: lo leído queda guardado y la próxima vez sigue
  w('11 Biblioteca/Libro.pdf', pdf(Array.from({ length: 40 }, () => foto())));
  env.RAIZ_BOVEDA_LEER = '0';
  const cuantas = () => (lee('13 Wiki/Transcripciones/Libro (pdf).md').match(/^## Página/gm) || []).length;
  r = run('transcribir', 'Libro.pdf');
  const una = cuantas();
  caso('si no alcanza el tiempo, guarda lo leído y dice cómo seguir', una > 0 && una < 40 && r.includes(`Faltan ${40 - una} de 40: repite el comando para seguir.`), r);
  r = run('transcribir', 'Libro.pdf');
  caso('la siguiente vez sigue donde quedó', cuantas() === una * 2 && r.includes(`Faltan ${40 - una * 2} de 40`), `${una} ${cuantas()} ${r}`);
  r = run('transcribir', 'Libro.pdf', '--rehacer');
  caso('y al rehacerlo no se queda dando vueltas en el comienzo', cuantas() === una && /repite el comando, sin --rehacer, para seguir/.test(r), `${cuantas()} ${r}`);
  delete env.RAIZ_BOVEDA_LEER;
  // Cuando no se puede, se dice cómo y queda la otra manera
  w('11 Biblioteca/Dañado.pdf', pdf([foto()]));
  r = run('transcribir', 'Dañado.pdf');
  caso('si el archivo no se puede dibujar, dice por qué', /No se pudo leer la página 1: Syntax Error/.test(r) && /míralo tú/.test(r) && !lee('13 Wiki/Transcripciones/Dañado (pdf).md'), r);
  r = run('transcribir', 'Dañado.pdf', '--idioma', 'fr');
  caso('si falta el idioma, dice cuál instalar', /Tesseract no tiene el idioma "fra"/.test(r) && /tesseract-ocr-fra/.test(r), r);
  caso('un idioma raro no llega al programa', /Idioma no válido/.test(run('transcribir', 'Dañado.pdf', '--idioma', 'es;ls')));
  env.RAIZ_TESSERACT = path.join(base, 'no-existe');
  r = run('transcribir', 'Dañado.pdf');
  caso('sin el programa, dice cómo instalarlo y cómo seguir sin él', /sudo apt install tesseract-ocr/.test(r) && /describir "Dañado\.pdf" --pagina 1/.test(r), r);
  caso('y no queda nada en la carpeta temporal', !fs.readdirSync(TMP).length, fs.readdirSync(TMP).join(' '));
}

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exitCode = mal ? 1 : 0;
