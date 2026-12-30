// Juez de TypeScript y JavaScript: el propio compilador dice a qué definición apunta cada llamada.
//   NODE_PATH=$(npm root -g) node ts.js <carpeta>
const ts = require('typescript');
const fs = require('fs');
const path = require('path');

const raiz = fs.realpathSync(process.argv[2]);
const FUERA = /^(?:node_modules|dist|build|out|coverage|vendor|\.git|graphify-out)$|\.min\./;
const andar = (d) =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => {
    const p = path.join(d, x.name);
    if (FUERA.test(x.name) || x.isSymbolicLink()) return [];
    return x.isDirectory() ? andar(p) : /\.[cm]?[jt]sx?$/.test(x.name) && fs.statSync(p).size < 300000 ? [p] : [];
  });
const archivos = andar(raiz);
const programa = ts.createProgram(archivos, {
  allowJs: true,
  noEmit: true,
  skipLibCheck: true,
  strict: true,
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  jsx: ts.JsxEmit.Preserve,
  types: [],
});
const dice = programa.getTypeChecker();
const rel = (f) => path.relative(raiz, f).split(path.sep).join('/');
const nuestro = (sf) => sf.fileName.startsWith(raiz + '/') && !sf.fileName.includes('/node_modules/');
const linea = (n) => n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line + 1;

/** La definición de una función o un método, o null: function f, const f = () =>, clase.f, { f() {} }. */
function definicion(d) {
  if (ts.isVariableDeclaration(d) || ts.isPropertyDeclaration(d) || ts.isPropertyAssignment(d)) return d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)) && ts.isIdentifier(d.name) ? d : null;
  return (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d)) && d.name && ts.isIdentifier(d.name) ? d : null;
}
const claseDe = (d) => (ts.isClassLike(d.parent) ? d.parent : null);
/** Las clases e interfaces de las que hereda: una llamada a través de ellas puede acabar en esta. */
function ancestros(c, vistos = new Set()) {
  for (const h of c.heritageClauses || [])
    for (const t of h.types) {
      let s = dice.getSymbolAtLocation(t.expression);
      if (s && s.flags & ts.SymbolFlags.Alias) s = dice.getAliasedSymbol(s);
      for (const d of (s && s.declarations) || []) if (!vistos.has(d)) vistos.add(d), (ts.isClassLike(d) || ts.isInterfaceDeclaration(d)) && ancestros(d, vistos);
    }
  return vistos;
}
const defs = new Map(); // declaración → { archivo, linea, nombre, clase, llamadas }
const porNombre = new Map();
const poner = (d) => {
  if (defs.has(d)) return defs.get(d);
  const c = claseDe(d);
  const x = { archivo: rel(d.getSourceFile().fileName), linea: linea(d.name), nombre: d.name.text, clase: (c && c.name && c.name.text) || '', suelta: !c && !(ts.isSourceFile(d.parent) || ts.isVariableDeclarationList(d.parent) && ts.isVariableStatement(d.parent.parent) && ts.isSourceFile(d.parent.parent.parent)), llamadas: [], dudosas: [], de: d };
  defs.set(d, x);
  if (!porNombre.has(x.nombre)) porNombre.set(x.nombre, []);
  porNombre.get(x.nombre).push(x);
  return x;
};
const sitios = [];
for (const sf of programa.getSourceFiles()) {
  if (!nuestro(sf)) continue;
  const ver = (n) => {
    if (n.name && definicion(n) && (n.body || n.initializer)) poner(n);
    let c = null;
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) c = n.expression;
    else if (ts.isTaggedTemplateExpression(n)) c = n.tag;
    else if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) c = n.tagName;
    while (c && (ts.isParenthesizedExpression(c) || ts.isNonNullExpression(c) || ts.isAsExpression(c))) c = c.expression;
    const nombre = c && (ts.isPropertyAccessExpression(c) ? c.name : ts.isIdentifier(c) ? c : null);
    if (nombre) sitios.push([nombre, linea(n)]);
    ts.forEachChild(n, ver);
  };
  ver(sf);
}
const arriba = new Map();
const inciertas = []; // llamadas que el compilador no sabe a dónde van, con cualquier nombre
for (const [nombre, empieza] of sitios) {
  const suyas = porNombre.get(nombre.text);
  let s = dice.getSymbolAtLocation(nombre);
  if (s && s.flags & ts.SymbolFlags.Alias) s = dice.getAliasedSymbol(s);
  const ds = (s && s.declarations) || [];
  const aqui = [rel(nombre.getSourceFile().fileName), linea(nombre), empieza];
  const buena = ds.map((d) => (ts.isShorthandPropertyAssignment(d) || ts.isBindingElement(d) || ts.isPropertyAssignment(d) && !definicion(d) ? null : d));
  const seguras = new Set(buena.filter((d) => d && defs.has(d)));
  if (seguras.size) for (const d of seguras) defs.get(d).llamadas.push(aqui);
  // Con otro nombre (const { cobrar: c } = …), a través de una interfaz o sin tipo: puede ser cualquiera de las que se llaman así
  const incierta = !seguras.size && (!ds.length || buena.some((d) => !d) || ds.some((d) => ts.isParameter(d) || ts.isVariableDeclaration(d) || ts.isPropertyDeclaration(d)));
  if (!seguras.size && !ds.some((d) => ts.isFunctionLike(d) || ts.isClassLike(d))) inciertas.push([...aqui, nombre.text]); // var express = require('../') cuando ese archivo exporta lo de otro
  for (const x of suyas || []) {
    if (seguras.has(x.de)) continue;
    let duda = incierta;
    const c = claseDe(x.de);
    if (!duda && c) {
      if (!arriba.has(c)) arriba.set(c, ancestros(c));
      duda = ds.some((d) => arriba.get(c).has(d.parent));
    }
    // El método de un objeto suelto se usa a través del tipo de ese objeto
    if (!duda && x.suelta) duda = ds.some((d) => ts.isMethodSignature(d) || ts.isPropertySignature(d));
    if (duda) x.dudosas.push(aqui);
  }
}
console.log(JSON.stringify({ defs: [...defs.values()].filter((x) => x.llamadas.length).map(({ de, ...x }) => ({ ...x, repetida: porNombre.get(x.nombre).length > 1 })), inciertas, leidos: programa.getSourceFiles().filter(nuestro).map((sf) => rel(sf.fileName)) }));
