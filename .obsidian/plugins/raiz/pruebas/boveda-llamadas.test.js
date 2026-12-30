// Quién usa una función: lo que se llama sin paréntesis, lo que solo se nombra, el código que va dentro de un texto,
// lo que se agrega a una clase ajena, lo que se parece pero es otra cosa, y quién importa un archivo.
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal, cronometro } = require('./lib/comun');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('llamadas');
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos'); // antes de cargar la herramienta: ahí guarda sus mapas
const { usosDe, usos, definiciones, mapaCodigo } = require(BOVEDA);
const poner = (d, archivos) => { for (const [f, t] of Object.entries(archivos)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), Array.isArray(t) ? `${t.join('\n')}\n` : t); } return d; };
const lugares = (xs) => xs.map((u) => `${u.archivo}:${u.linea}`).sort().join(' ');
/** "las seguras / las que solo la nombran / las posibles", sin las partes vacías del final. */
const quien = (raiz, nombre) => {
  const mapa = mapaCodigo(raiz);
  const ds = definiciones(mapa, nombre);
  if (ds.length !== 1) return `hay ${ds.length}`;
  const xs = usosDe(raiz, ds[0], mapa);
  return [xs.filter((u) => u.seguro), xs.filter((u) => !u.seguro && u.valor), xs.filter((u) => !u.seguro && !u.valor)].map(lugares).join(' / ').replace(/( \/ )+$/, '');
};

// [qué se prueba, archivos, { función: 'seguras / nombradas / posibles' }]
const CASOS = [
  ['TypeScript: sobrecargas, tablas de rutas, imports y nombres tapados', {
    'src/cobro.ts': ['export function cobrar(a: number): void;', 'export function cobrar(a: string): void;', 'export function cobrar(a: any) {', '  return a;', '}', 'export { cobrar as pagar };'],
    'src/rutas.ts': ['import {', '  cobrar,', '  otra,', '} from "./cobro";', 'app.post("/cobrar", cobrar);', 'const tabla = { cobrar, anular: cobrar };', 'const total = `$${cobrar(3)} y cobrar(4)`;', 'const falso = "cobrar(5)"; // cobrar(6)', 'const limpio = texto.replace(/"/g, "") + cobrar(7) + "x";'],
    'src/tapada.ts': ['import { cobrar } from "./cobro";', 'export function usa(cobrar: any) {', '  guardar(cobrar);', '}', 'export function otra() {', '  const cobrar = 3;', '  guardar(cobrar);', '}', 'export const tarde = () => setTimeout(cobrar, 10);'],
    'src/ajena.ts': ['function cobrarTodo() {}', 'const x = caja.cobrar;', 'cobrarTodo();'],
  }, { cobrar: 'src/rutas.ts:7 src/rutas.ts:9 / src/rutas.ts:5 src/rutas.ts:6 src/tapada.ts:9' }],
  ['JavaScript: componentes, get y decoradores', {
    'src/Caja.jsx': ['export function Caja({ monto }) {', '  return <b>{monto}</b>;', '}', 'export class Boleta {', '  get total() {', '    return 3;', '  }', '  emitir() {', '    return this.total;', '  }', '}', 'export function registrada(clase) {', '  return clase;', '}'],
    'src/App.jsx': ['import { Caja, Boleta, registrada } from "./Caja";', 'const b = new Boleta();', '@registrada', 'class Otra {}', 'export const App = () => (', '  <div>', '    <Caja monto={b.total} />', '    <CajaChica />', '    {b.totales}', '  </div>', ');'],
  }, { Caja: 'src/App.jsx:7', 'Boleta.total': 'src/App.jsx:7 src/Caja.jsx:9', registrada: 'src/App.jsx:3', Boleta: 'src/App.jsx:2' }],
  ['Vue: lo que llama la plantilla', {
    'src/Pago.vue': ['<template>', '  <button @click="cobrar">Pagar</button>', '  <p>{{ total(3) }}</p>', '</template>', '<script setup>', 'function cobrar() {', '  return total(1);', '}', 'function total(x) {', '  return x;', '}', '</script>'],
  }, { cobrar: ' / src/Pago.vue:2', total: 'src/Pago.vue:3 src/Pago.vue:7' }],
  ['Python: propiedades, decoradores, tipos y textos con código', {
    'app/texto.py': ['from app.caja import Caja', 'falso = "{Caja().cobrar(4)}"', 'x = f"{Caja().cobrar(5)}"'],
    'app/caja.py': ['class Caja:', '    """Se usa con Caja().cobrar(3)."""', '    @property', '    def total(self):', '        return self.cobrar(1)', '', '    def cobrar(self, monto):', '        return monto', '', 'def registrar(f):', '    return f'],
    'app/web.py': ['from app.caja import Caja, registrar', '', '@registrar', 'def pagar(pedido, caja: Caja):', '    caja.cobrar(caja.total)', '    return f"{caja.cobrar(2)}" + "{caja.cobrar(4)}"', '', 'class CajaChica(Caja):', '    def cobrar(self, monto):', '        return super().cobrar(monto)', '', 'def sin_tipo(x):', '    return x.cobrar(3)'],
    'app/urls.py': ['from app import web', 'urls = [path("pagar/", web.pagar)]'],
  }, { 'Caja.total': 'app/web.py:5', 'Caja.cobrar': 'app/caja.py:5 app/texto.py:3 app/web.py:10 app/web.py:13 app/web.py:5 app/web.py:6', 'CajaChica.cobrar': ' /  / app/caja.py:5 app/texto.py:3 app/web.py:13 app/web.py:5 app/web.py:6', registrar: 'app/web.py:3', Caja: 'app/texto.py:3 app/web.py:8 / app/web.py:4', pagar: ' / app/urls.py:2' }],
  ['Python: dos con el mismo nombre, manda el import', {
    'app/__init__.py': ['from app.util import *'],
    'app/util/__init__.py': ['from .http import *'],
    'app/util/http.py': ['def leer(x):', '    return x', 'def crear() -> Caja:', '    return Caja()'],
    'app/sans/http.py': ['def leer(x):', '    return x', 'class Caja:', '    def cobrar(self): pass', 'class Otra:', '    def cobrar(self): pass'],
    'app/a.py': ['from .sans import http as _http', 'from .util.http import leer, crear', 'leer(1)', '_http.leer(2)', 'def f():', '    c = crear()', '    c.cobrar()', 'def g(leer):', '    leer = otra', '    leer(3)', 'def h():', '    from .sans.http import leer', '    leer(4)', 'async def k():', '    async for x in leer(5):', '        pass'],
    'main.py': ['import app as nx', 'nx.leer(6)'],
  }, { 'app/util/http.py#leer': 'app/a.py:15 app/a.py:3 main.py:2', 'app/sans/http.py#leer': 'app/a.py:13 app/a.py:4', 'Caja.cobrar': 'app/a.py:7', 'Otra.cobrar': '' }],
  ['TypeScript: un índice que reexporta', {
    'src/pagos/index.ts': ['export { cobrar } from "./cobro";', 'export * from "./anular";'],
    'src/pagos/cobro.ts': ['export function cobrar(x) {', '  return x;', '}'],
    'src/pagos/anular.ts': ['export const anular = (x) => x;'],
    'src/viejo.ts': ['export function cobrar(x) {', '  return x;', '}', 'export const anular = 3;'],
    'src/web.ts': ['import { cobrar as c, anular } from "./pagos";', 'import * as viejo from "./viejo";', 'c(1);', 'viejo.cobrar(2);', 'anular(3);'],
    'src/otra.ts': ['const { cobrar } = require("./viejo");', 'cobrar(4);'],
  }, { 'src/pagos/cobro.ts#cobrar': 'src/web.ts:3', 'src/viejo.ts#cobrar': 'src/otra.ts:2 src/web.ts:4', 'src/pagos/anular.ts#anular': 'src/web.ts:5' }],
  ['C: declarar no es llamar, y static no sale de su archivo', {
    'include/caja.h': ['int cobrar(struct caja *c);', 'struct caja *crear(void);'],
    'src/caja.c': ['#include "caja.h"', 'static int validar(int x) {', '  return x;', '}', 'int cobrar(struct caja *c) {', '  return listo && validar(3);', '}', 'struct caja *crear(void) {', '  return 0;', '}'],
    'src/main.c': ['#include "caja.h"', 'int cobrar(struct caja *c);', 'int main(void) {', '  if (listo && cobrar(0)) return 1;', '  return listo && cobrar(crear());', '}', 'int dos(void) {', '  int ok = uno', '      && otro && cobrar(9);', '}'],
    'src/otro.c': ['int validar(int x);', 'int f(void) { return validar(3); }'],
  }, { cobrar: 'src/main.c:4 src/main.c:5 src/main.c:9', 'src/caja.c#validar': 'src/caja.c:6', crear: 'src/main.c:5' }],
  ['Objective-C: lo que el .h declara y el .m define es lo mismo', {
    'Caja.h': ['@interface Caja : NSObject', '- (int)cobrar:(int)monto;', '@end'],
    'Caja.m': ['#import "Caja.h"', '@implementation Caja', '- (int)cobrar:(int)monto {', '  return monto;', '}', '@end'],
    'main.m': ['#import "Caja.h"', 'int main() {', '  return [caja cobrar:3];', '}'],
  }, { cobrar: 'main.m:3' }],
  ['C++: punteros, espacios de nombres y el ámbito global', {
    'caja.hpp': ['namespace tienda {', '  class Caja {', '   public:', '    int cobrar(int m) { return m; }', '    bool vacia() const { return true; }', '  };', '  int redondear(int x) { return x; }', '}', 'int global(int x) { return x; }'],
    'main.cpp': ['#include "caja.hpp"', 'int f(std::unique_ptr<tienda::Caja> dato) {', '  auto otra = tienda::redondear(3);', '  return dato && dato->vacia() ? dato->cobrar(3) : ::global(2);', '}', 'int g(Archivo* dato) {', '  return dato->cobrar(1);', '}'],
  }, { cobrar: 'main.cpp:4 /  / main.cpp:7', vacia: 'main.cpp:4', redondear: 'main.cpp:3', global: 'main.cpp:4' }],
  ['C#: métodos agregados y textos con código', {
    'Extras.cs': ['static class Extras {', '  public static int Doble(this int x) {', '    return x * 2;', '  }', '}'],
    'Caja.cs': ['class Base {', '  protected int Cobrar(int m) { return m; }', '}', 'class Caja : Base {', '  string Ver(int n) {', '    var t = $"{Cobrar(3)}" + "{Cobrar(4)}";', '    return t + n.Doble() + base.Cobrar(5);', '  }', '}'],
  }, { Doble: 'Caja.cs:7', 'Base.Cobrar': 'Caja.cs:6 Caja.cs:7' }],
  ['Java: import static, heredar y una variable llamada parent', {
    'app/Caja.java': ['package app;', 'public class Caja {', '  public static int cobrar(int m) { return m; }', '  public int cobrar(int m, int n) { return cobrar(m); }', '  protected void cerrar() {}', '  Ruta ruta() { return null; }', '}'],
    'app/Web.java': ['package app;', 'import static app.Caja.cobrar;', 'public class Web extends Caja {', '  int pagar() { return cobrar(3); }', '  @Override', '  protected void cerrar() {', '    super.cerrar();', '  }', '}'],
    'app/Otra.java': ['package app;', 'public class Otra {', '  void ver(Caja parent) {', '    parent.ruta();', '  }', '}'],
  }, { cobrar: 'app/Caja.java:4 app/Web.java:4', 'Caja.cerrar': 'app/Web.java:7', ruta: 'app/Otra.java:4' }],
  ['Kotlin: extensiones, infix, lambda al final y "${…}"', {
    'Caja.kt': ['class Caja(val monto: Int)', 'fun Caja.total(): Int = monto', 'infix fun Int.mas(x: Int): Int = this + x', 'fun conCaja(f: (Caja) -> Unit) {', '  f(Caja(3))', '}'],
    'Main.kt': ['fun main() {', '  conCaja { c ->', '    println("${c.total()} total()")', '  }', '  val x = 3 mas 4', '  when (x) {', '    1 -> avisar(x)', '  }', '}', 'fun avisar(x: Int) {}'],
  }, { total: 'Main.kt:3', mas: 'Main.kt:5', avisar: 'Main.kt:7', conCaja: 'Main.kt:2', Caja: 'Caja.kt:5 / Caja.kt:2 Caja.kt:4' }],
  ['Dart: extensiones con y sin nombre', {
    'lib/caja.dart': ['class Caja {', '  int monto = 3;', '}', 'extension Extras on Caja {', '  int total() => monto;', '}', "const ayuda = '''", 'c.total()', "''';"],
    'test/caja_test.dart': ['extension on Probador {', '  Future<void> abrir(Caja c) => montar(c);', '}', 'void main() {', '  final c = Caja();', '  probador.abrir(c);', "  print('${c.total()}');", '}'],
  }, { total: 'test/caja_test.dart:7', abrir: 'test/caja_test.dart:6' }],
  ['Rust: macros, módulos y lo que devuelve una cadena', {
    'src/caja.rs': ['pub struct Caja { monto: i32 }', 'impl Caja {', '    pub fn nueva() -> Self { Caja { monto: 3 } }', '    pub fn cobrar(&self) -> i32 { self.monto }', '}', 'pub struct Armador;', 'impl Armador {', '    pub fn new() -> Self { Armador }', '    pub fn armar(self) -> Caja { Caja::nueva() }', '}', 'pub fn redondear(x: i32) -> i32 { x }', '#[macro_export]', 'macro_rules! avisar {', '    ($x:expr) => { println!("{}", $x) };', '}'],
    'src/main.rs': ['mod caja;', 'fn main() {', '    let c = Armador::new().armar();', '    avisar!(c.cobrar());', '    caja::redondear(3);', '}', 'fn con(otra: Box<Caja>, a: &Armador) {', '    otra.cobrar();', '}'],
  }, { cobrar: 'src/main.rs:4 src/main.rs:8', avisar: 'src/main.rs:4', redondear: 'src/main.rs:5', Caja: 'src/caja.rs:3 src/caja.rs:9 / src/main.rs:7' }],
  ['Go: otro paquete, el receptor y crear con llaves', {
    'pago/caja.go': ['package pago', 'type Caja struct{ monto int }', 'func (c *Caja) Cobrar(m int) int {', '\treturn m', '}', 'func Nueva() *Caja {', '\treturn &Caja{monto: 3}', '}'],
    'main.go': ['package main', 'import "ejemplo.com/tienda/pago"', 'func main() {', '\tc := pago.Nueva()', '\tc.Cobrar(3)', '\tregistrar(pago.Nueva)', '}'],
  }, { Cobrar: 'main.go:5', Nueva: 'main.go:4 / main.go:6', Caja: 'pago/caja.go:7 / pago/caja.go:6' }],
  ['Scala: un def sin paréntesis', {
    'Caja.scala': ['class Caja(monto: Int) {', '  def total = monto', '  def cobrar(x: Int): Int = x', '}'],
    'Main.scala': ['object Main {', '  val c = new Caja(3)', '  val t = c.total + c.cobrar(3)', '  val s = s"${c.total}"', '}'],
  }, { total: 'Main.scala:3 Main.scala:4', cobrar: 'Main.scala:3' }],
  ['Elixir: macros sin paréntesis y ayudas que no son código', {
    'lib/rutas.ex': ['defmodule Tienda.Rutas do', "  @moduledoc ~S'''", '  Usa `recurso/2`:', '', '      ~H"""', '      recurso "/no", Falsa', '      """', "  '''", '  defmacro recurso(ruta, modulo) do', '    {ruta, modulo}', '  end', 'end'],
    'lib/web.ex': ['defmodule Tienda.Web do', '  import Tienda.Rutas', '  recurso "/pagos", Tienda.Pagos', '  x = recurso "/otra", Tienda.Otra', '  recurso = 3', 'end'],
  }, { recurso: 'lib/web.ex:3 lib/web.ex:4' }],
  ['Clojure: la ayuda de varias líneas', {
    'src/caja.clj': ['(ns caja)', '(defn cobrar', '  "Cobra.', '  (cobrar 3) es un ejemplo."', '  [monto]', '  monto)', '(defn pagar [] (cobrar 3))'],
  }, { cobrar: 'src/caja.clj:7' }],
  ['Ruby: símbolos, listas de palabras y "#{…}"', {
    'app/caja.rb': ['class Caja', '  before_action :cobrar', '  LISTA = %w[cobrar anular]', '  def cobrar', '    3', '  end', '  def ver', '    puts "#{cobrar} y cobrar"', '    lista.map(&:cobrar)', '    { cobrar: 3 }', '  end', 'end'],
  }, { cobrar: 'app/caja.rb:2 app/caja.rb:8 /  / app/caja.rb:9' }],
  ['Perl: heredar y "@{[…]}"', {
    'lib/Caja.pm': ['package Caja;', 'use Exporter "import";', 'our @EXPORT_OK = qw(redondear);', 'sub cobrar { my $self = shift; return 3 }', 'sub redondear { return $_[0] }', '1;'],
    'lib/Chica.pm': ['package Chica;', "use parent 'Caja';", 'use Caja qw(redondear);', 'sub ver {', '  my $self = shift;', '  my $x = redondear 3.2;', '  return "total: @{[redondear $x]}" . $self->cobrar;', '}', '1;'],
  }, { cobrar: 'lib/Chica.pm:7', redondear: 'lib/Chica.pm:6 lib/Chica.pm:7' }],
  ['PHP: "{$this->…}" y parent::', {
    'src/Caja.php': ['<?php', 'class Caja {', '  public function cobrar($m) { return $m; }', '}', 'class Chica extends Caja {', '  public function cobrar($m) {', '    return parent::cobrar($m);', '  }', '  public function ver() {', '    return "{$this->cobrar(3)} y cobrar(4)";', '  }', '}'],
  }, { 'Caja.cobrar': 'src/Caja.php:7', 'Chica.cobrar': 'src/Caja.php:10' }],
  ['R: su propio paquete y los nombres con punto', {
    DESCRIPTION: ['Package: tienda', 'Version: 1.0'],
    'R/caja.R': ['cobrar <- function(x) x', 'es.valido <- function(x) TRUE'],
    'tests/caja.R': ['tienda::cobrar(3)', 'otro::cobrar(3)', 'if (es.valido(3)) valido(3)'],
  }, { cobrar: 'tests/caja.R:1', 'es.valido': 'tests/caja.R:3' }],
  ['OCaml: el archivo es un módulo', {
    'src/caja.ml': ['let cobrar monto =', '  monto', '', 'let ver () = cobrar 3'],
    'src/viejo.ml': ['let cobrar monto =', '  monto + 1'],
    'src/main.ml': ['let () = print_int (Caja.cobrar 3)', '(* Caja.cobrar 4 *)', 'let () = print_int (Viejo.cobrar 5)'],
  }, { 'src/caja.ml#cobrar': 'src/caja.ml:4 src/main.ml:1', 'src/viejo.ml#cobrar': 'src/main.ml:3' }],
  ['Erlang: después de una flecha', {
    'src/caja.erl': ['-module(caja).', 'cobrar(X) ->', '    X.', 'ver(X) ->', '    case X of', '        ok -> cobrar(X);', '        _ -> nada', '    end.'],
  }, { cobrar: 'src/caja.erl:6' }],
  ['GDScript: cada archivo es una clase', {
    'caja.gd': ['class_name Caja', 'func cobrar(m):', '\treturn m'],
    'main.gd': ['var caja = Caja.new()', 'func _ready():', '\tcaja.cobrar(3)', '\tboton.pressed.connect(cobrar_todo)', 'func cobrar_todo():', '\tpass'],
  }, { cobrar: 'main.gd:3', cobrar_todo: ' / main.gd:4' }],
  ['Groovy: una orden sin paréntesis', {
    'Caja.groovy': ['class Caja {', '  def cobrar(monto) { monto }', '  def ver() {', '    cobrar 3', '    println "${cobrar(4)}"', '    def cobrar = 5', '  }', '}'],
  }, { cobrar: 'Caja.groovy:4 Caja.groovy:5' }],
];
for (const [nombre, archivos, espera] of CASOS) {
  const raiz = poner(path.join(base, `r${CASOS.findIndex((c) => c[0] === nombre)}`), archivos);
  for (const [f, quiero] of Object.entries(espera)) {
    const sale = quien(raiz, f);
    caso(`${nombre} · ${f}`, sale === quiero, `sale:   ${sale}\nespero: ${quiero}`);
  }
}

// Con un archivo en vez de una función: quién lo importa
const IMPORTA = [
  ['JavaScript', {
    'src/util/index.js': 'export const a = 1;\n', 'src/caja.js': 'export const b = 1;\n', 'otra/caja.js': 'export const c = 1;\n',
    'src/a.js': ['import { b } from "./caja";', 'import { a } from "./util";', '// import x from "./caja"'],
    'src/b.vue': ['<script>', "import {", "  b,", "} from '@/src/caja.js'", '</script>'],
    'src/sub/c.ts': ['const caja = require("../caja");', 'const otra = require("caja-registradora");'],
    'otra/d.js': ['import { c } from "./caja";'],
  }, { 'src/caja.js': 'src/a.js:1 src/b.vue:4 src/sub/c.ts:1', 'src/util/index.js': 'src/a.js:2', 'otra/caja.js': 'otra/d.js:1' }],
  ['Python', {
    'app/__init__.py': '', 'app/cobro.py': 'x = 1\n', 'app/util/__init__.py': 'y = 1\n', 'app/util/fecha.py': 'z = 1\n',
    'app/a.py': ['from . import cobro', 'from .util import fecha', 'from .cobro import x'],
    'app/util/b.py': ['from ..cobro import x', 'from . import fecha'],
    'main.py': ['import app.cobro as c', 'from app import cobro', 'from app.util.fecha import (', '    z,', ')', 'from app import (', '    util,', '    cobro,', ')'],
  }, { 'app/cobro.py': 'app/a.py:1 app/a.py:3 app/util/b.py:1 main.py:1 main.py:2 main.py:6', 'app/util/fecha.py': 'app/a.py:2 app/util/b.py:2 main.py:3' }],
  ['Go, Java, Rust, C, PHP, Ruby, Dart, Lua, Elixir, Zig y Bash', {
    'pago/caja.go': 'package pago\n', 'main.go': ['package main', 'import (', '\t"fmt"', '\t"ejemplo.com/tienda/pago"', ')'],
    'java/app/Caja.java': 'package app;\nclass Caja {}\n', 'java/web/Web.java': ['package web;', 'import app.Caja;', 'import app.CajaChica;'],
    'src/tienda.rs': 'pub fn x() {}\n', 'src/main.rs': ['mod tienda;', 'use crate::tienda::x;'],
    'viejo/caja.h': 'int y;\n', 'c/caja.h': 'int x;\n', 'c/caja.c': ['#include <stdio.h>', '#include "caja.h"'],
    'php/cobro.php': '<?php\n', 'php/web.php': ['<?php', "require_once __DIR__ . '/cobro.php';"],
    'rb/boleta.rb': 'X = 1\n', 'rb/main.rb': ["require_relative 'boleta'", "require 'json'"],
    'lib/pedido.dart': 'var x = 1;\n', 'lib/main.dart': ["import 'package:app/pedido.dart';", "import 'dart:io';"],
    'lua/app/stock.lua': 'return {}\n', 'lua/main.lua': ['local s = require("app.stock")', 'local j = require "cjson"'],
    'ex/lib/tienda/envio.ex': 'defmodule Tienda.Envio do\nend\n', 'ex/lib/web.ex': ['defmodule Web do', '  alias Tienda.Envio', 'end'],
    'zig/ruta.zig': 'pub const x = 1;\n', 'zig/main.zig': ['const r = @import("ruta.zig");', 'const std = @import("std");'],
    'sh/red.sh': 'x=1\n', 'sh/main.sh': ['source ./red.sh', '. "$DIR/red.sh"'],
  }, { 'pago/caja.go': 'main.go:4', 'java/app/Caja.java': 'java/web/Web.java:2', 'src/tienda.rs': 'src/main.rs:1 src/main.rs:2', 'c/caja.h': 'c/caja.c:2', 'viejo/caja.h': '', 'php/cobro.php': 'php/web.php:2', 'rb/boleta.rb': 'rb/main.rb:1', 'lib/pedido.dart': 'lib/main.dart:1', 'lua/app/stock.lua': 'lua/main.lua:1', 'ex/lib/tienda/envio.ex': 'ex/lib/web.ex:2', 'zig/ruta.zig': 'zig/main.zig:1', 'sh/red.sh': 'sh/main.sh:1 sh/main.sh:2' }],
];
for (const [nombre, archivos, espera] of IMPORTA) {
  const raiz = poner(path.join(base, `i${IMPORTA.findIndex((c) => c[0] === nombre)}`), archivos);
  for (const [f, quiero] of Object.entries(espera)) {
    const sale = usos({ funcion: f, repo: raiz });
    const son = [...sale.matchAll(/^- (\S+:\d+)/gm)].map((m) => m[1]).sort().join(' ');
    caso(`Quién importa · ${nombre} · ${f}`, son === quiero, `sale:   ${sale}\nespero: ${quiero}`);
  }
}

// Lo que ve el agente
{
  const raiz = path.join(base, 'r0');
  const t = usos({ funcion: 'cobrar', repo: raiz });
  caso('usos: dice cuántas versiones tiene una sobrecarga y separa lo que solo la nombra', /cobrar \(3 versiones\): 2 uso\(s\)/.test(t) && /La nombran sin llamarla:\n- src\/rutas\.ts:5/.test(t), t);
  const muchos = poner(path.join(base, 'muchos'), { 'a.py': ['class Caja:', '    pass'], ...Object.fromEntries([...Array(9)].map((_, i) => [`m${i}.py`, ['from a import Caja', 'def f(x: Caja): pass', 'def g(x: Caja): pass']])) });
  const u = usos({ funcion: 'Caja', repo: muchos });
  caso('usos: si la nombran en muchas partes, da solo los lugares', /sin llamadas directas\nLa nombran sin llamarla \(18\): m0\.py:2,3 · m1\.py:2,3/.test(u) && u.length < 300, u);
  caso('usos: con el nombre a medias de un archivo que está en dos carpetas, pregunta cuál', /Hay 2 archivos con ese nombre/.test(usos({ funcion: 'caja.js', repo: path.join(base, 'i0') })), usos({ funcion: 'caja.js', repo: path.join(base, 'i0') }));
  caso('usos: un archivo que nadie importa lo dice', /ningún archivo del repo lo importa/.test(usos({ funcion: 'src/a.js', repo: path.join(base, 'i0') })));
  caso('usos: lo que no existe lo dice', /No encuentro ninguna función o clase "nada"/.test(usos({ funcion: 'nada', repo: raiz })));
}

// Cómo se puede escribir el nombre: como lo da una búsqueda, como se importa o como lo diría cualquiera
{
  const raiz = poner(path.join(base, 'nombra'), {
    'app/servicios/__init__.py': '',
    'app/servicios/cobros.py': ['def calcular(x):', '    y = x', '    return y', 'class Pago:', '    def cobrar(self, x):', '        return x'],
    'app/viejo.py': ['def calcular(x):', '    return x', 'class Pago:', '    def cobrar(self, x):', '        return x'],
    'app/uso.py': ['from app.servicios import cobros', 'cobros.calcular(1)'],
    'go.mod': 'module ejemplo.com/tienda\n',
    'caja/caja.go': ['package caja', 'type Caja struct{}', 'func (c *Caja) Cobrar(x int) {}', 'func Nueva() *Caja { return nil }'],
    'banco/banco.go': ['package banco', 'type Banco struct{}', 'type nada struct{}', 'func (b *Banco) Cobrar(c *Caja) {}', 'func (nada) Cobrar(x int) {}', 'func Nueva() *Banco { return nil }'],
    'src/Servicios/Boleta.php': ['<?php', 'namespace App\\Servicios;', 'class Boleta {', '  public function emitir($x) { return $x; }', '}'],
    'src/Viejo/Boleta.php': ['<?php', 'namespace App\\Viejo;', 'class Boleta {', '  public function emitir($x) { return $x; }', '}'],
    'src/envios.rs': ['pub fn enviar(x: i32) -> i32 { x }'],
    'src/bodega/mod.rs': ['pub fn enviar(x: i32) -> i32 { x }'],
    'cpp/a.h': ['namespace tienda {', 'class Fila {', ' public:', '  int poner(int x) { return x; }', '};', '}'],
    'cpp/b.h': ['namespace vieja {', 'class Fila {', ' public:', '  int poner(int x) { return x; }', '};', '}'],
    'kt/Textos.kt': ['fun String.breve(): String = this', 'fun Int.breve(): Int = this'],
    'web/carro.ts': ['export class Fuera {', '  static Dentro = 1;', '}', 'export function vaciar() {}'],
    'web/index.ts': ['export function vaciar() {}'],
  });
  const mapa = mapaCodigo(raiz);
  for (const [escrito, quiero] of [
    ['cobros.calcular', 'app/servicios/cobros.py:1'], ['app.servicios.cobros.calcular', 'app/servicios/cobros.py:1'], ['viejo.calcular', 'app/viejo.py:1'], ['Cobros.Calcular', 'app/servicios/cobros.py:1'],
    ['app/servicios/cobros.py#calcular', 'app/servicios/cobros.py:1'], ['app/servicios/cobros.py::calcular', 'app/servicios/cobros.py:1'], ['cobros.py:calcular', 'app/servicios/cobros.py:1'],
    ['app/servicios/cobros.py:2', 'app/servicios/cobros.py:1'], ['cobros.py:6', 'app/servicios/cobros.py:5'], ['cobros.py:4:7', 'app/servicios/cobros.py:4'],
    ['cobros.Pago.cobrar', 'app/servicios/cobros.py:5'], ['app/viejo.py::Pago::cobrar', 'app/viejo.py:4'], ['Pago.cobrar', 'app/servicios/cobros.py:5 app/viejo.py:4'],
    ['caja.Nueva', 'caja/caja.go:4'], ['caja.Caja.Cobrar', 'caja/caja.go:3'], ['Caja.Cobrar', 'caja/caja.go:3'], ['Banco.Cobrar', 'banco/banco.go:4'], ['nada.Cobrar', 'banco/banco.go:5'],
    ['App\\Servicios\\Boleta::emitir', 'src/Servicios/Boleta.php:4'], ['Viejo.Boleta.emitir', 'src/Viejo/Boleta.php:4'],
    ['crate::envios::enviar', 'src/envios.rs:1'], ['bodega::enviar', 'src/bodega/mod.rs:1'],
    ['tienda::Fila::poner', 'cpp/a.h:4'], ['vieja::Fila', 'cpp/b.h:2'], ['String.breve', 'kt/Textos.kt:1'], ['Int.breve', 'kt/Textos.kt:2'],
    ['web.vaciar', 'web/carro.ts:4 web/index.ts:1'], ['carro.vaciar', 'web/carro.ts:4'], ['sesion.calcular', ''], ['calcular(3)', 'app/servicios/cobros.py:1 app/viejo.py:1'],
  ]) {
    const sale = definiciones(mapa, escrito).map((d) => `${d.f}:${d.l}`).sort().join(' ');
    caso(`Se puede escribir ${escrito}`, sale === quiero, `sale:   ${sale}\nespero: ${quiero}`);
  }
  const di = (funcion) => usos({ funcion, repo: raiz });
  caso('usos: un módulo escrito como se importa dice quién lo importa', /^app\/servicios\/cobros\.py: lo importan 1 archivo/.test(di('app.servicios.cobros')), di('app.servicios.cobros'));
  caso('usos: con el nombre de una variable dice cuáles hay', /^No hay "sesion\.calcular"\. Hay 2 con ese nombre/.test(di('sesion.calcular')), di('sesion.calcular'));
  caso('usos: si hay una sola, la da y lo dice', /^No hay "x\.calcular_nada"|^No encuentro/.test(di('x.calcular_nada')) && /^No hay "banquito\.Nueva"\. Hay 2/.test(di('banquito.Nueva')) && /^No hay "t\.breve"/.test(di('t.breve')), di('t.breve'));
}

// CajaChica.cobrar, si CajaChica no lo define: el de la clase de la que hereda
{
  const HEREDA = {
    'a.py': ['class Base:', '    def cobrar(self, x):', '        return x', 'class Media(Base):', '    pass', 'class CajaChica(Media, metaclass=Meta):', '    def otra(self):', '        pass'],
    'a.ts': ['export class Base<T> {', '  cobrar(x: T) { return x; }', '}', 'export class Media extends Base<number> {', '}', 'export class CajaChica extends Media implements Cobra {', '  otra() {}', '}'],
    'A.java': ['class Base {', '  int cobrar(int x) { return x; }', '}', 'class Media extends Base {', '}', 'class CajaChica extends Media {', '  void otra() {}', '}'],
    'a.cs': ['class Base', '{', '    public int Cobrar(int x) { return x; }', '}', 'class Media : Base', '{', '}', 'class CajaChica : Media, ICobra', '{', '    void Otra() {}', '}'],
    'a.kt': ['open class Base(val y: Int) {', '  fun cobrar(x: Int) = x', '}', 'open class Media(y: Int) : Base(y)', 'class CajaChica(y: Int) : Media(y) {', '  fun otra() {}', '}'],
    'a.php': ['<?php', 'class Base {', '  function cobrar($x) { return $x; }', '}', 'class Media extends Base {', '}', 'class CajaChica extends Media {', '  function otra() {}', '}'],
    'a.rb': ['module Cobra', '  def cobrar(x)', '    x', '  end', 'end', 'class Media', '  include Cobra', 'end', 'class CajaChica < Media', '  def otra', '  end', 'end'],
    'a.swift': ['class Base {', '  func cobrar(_ x: Int) -> Int { return x }', '}', 'class Media: Base {', '}', 'class CajaChica: Media {', '  func otra() {}', '}'],
    'a.scala': ['trait Base {', '  def cobrar(x: Int) = x', '}', 'class Media extends Base {', '}', 'class CajaChica(y: Int) extends Media with Otra {', '  def otra() = 1', '}'],
    'a.dart': ['class Base {', '  int cobrar(int x) => x;', '}', 'class Media extends Base {', '}', 'class CajaChica extends Media implements Otra {', '  void otra() {}', '}'],
    'a.cpp': ['class Base {', ' public:', '  int cobrar(int x) { return x; }', '};', 'class Media : public Base {', '};', 'class CajaChica : public Media {', '  void otra() {}', '};'],
    'a.sol': ['contract Base {', '  function cobrar(uint x) public returns (uint) { return x; }', '}', 'contract Media is Base {', '}', 'contract CajaChica is Media {', '  function otra() public {}', '}'],
  };
  for (const [f, t] of Object.entries(HEREDA)) {
    const mapa = mapaCodigo(poner(path.join(base, `h-${f.replace('.', '-')}`), { [f]: t }));
    const linea = t.findIndex((x) => /cobrar/i.test(x)) + 1;
    const [ds, con, nada] = ['CajaChica.cobrar', `${f}#CajaChica.cobrar`, 'CajaChica.inventada'].map((x) => definiciones(mapa, x));
    caso(`Un método heredado en ${f.split('.')[1]} se encuentra por la clase hija`, ds.length === 1 && ds[0].l === linea && con.length === 1 && con[0].l === linea && !nada.length, JSON.stringify([ds, con, nada]));
  }
  const raiz = poner(path.join(base, 'h-varios'), {
    'app/base.py': HEREDA['a.py'].slice(0, 3), 'app/caja.py': ['from app.base import Base', 'class Caja(Base):', '    pass'],
    'pruebas/uno.py': ['class Caja:', '    def cobrar(self, x):', '        return x'], 'pruebas/dos.py': ['class Caja:', '    def cobrar(self, x):', '        return x'],
    'vuelta.py': ['class Una(Otra):', '    pass', 'class Otra(Una):', '    pass'],
  });
  const mapa = mapaCodigo(raiz);
  const van = (x) => definiciones(mapa, x).map((d) => `${d.f}:${d.l}`).sort().join(' ');
  caso('Con el módulo delante, el heredado gana a los de otras clases que se llaman igual', van('app.caja.Caja.cobrar') === 'app/base.py:2', van('app.caja.Caja.cobrar'));
  caso('Sin el módulo, el heredado sale entre los que hay para elegir', van('Caja.cobrar') === 'app/base.py:2 pruebas/dos.py:2 pruebas/uno.py:2', van('Caja.cobrar'));
  caso('Dos clases que heredan una de otra no la cuelgan', van('Una.cobrar') === '');
  const tardo = cronometro();
  for (const x of ['a.py', 'Caja.', 'Caja::', 'Una.Otra.', '.', ':1:1', 'a.b:', '/', 'def ', '#', '(', '__proto__.', 'constructor.']) for (const k of [30, 5000]) van(x.repeat(k));
  caso('Un nombre con miles de puntos no la cuelga', tardo() < 4000, `${tardo()} ms`);
  for (const x of ['def cobrar', 'def cobrar(self, x)', 'async function cobrar(', 'public static class Caja']) caso(`Se puede escribir "${x}"`, van(x) === van(x.includes('Caja') ? 'Caja' : 'cobrar') && van(x) !== '', van(x));
}
fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
