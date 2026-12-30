// Funciones con el mismo nombre en módulos distintos. Cada caso: nombre, cómo se comenta en ese lenguaje y sus archivos. Las marcas están explicadas en lib/marcas.js
module.exports = [
  ['JavaScript: require, import() y desestructurar', '//', {
    'package.json': '{ "private": true }',
    'src/caja.js': `
function cobrar(x) {
  return x;
}
function anular(x) {
  return cobrar(x); //«src/caja.js#cobrar»
}
module.exports = { cobrar, anular };
`,
    'src/viejo.js': `
exports.cobrar = function cobrar(x) {
  return x;
};
`,
    'src/uso.js': `
const { cobrar } = require('./caja');
const caja = require('./caja');
const { anular: quitar } = require('./caja');
const viejo = require('./viejo');
cobrar(1); //«src/caja.js#cobrar»
caja.cobrar(2); //«src/caja.js#cobrar»
quitar(3); //«src/caja.js#anular»
viejo.cobrar(4); //«src/viejo.js#cobrar»
async function tarde() {
  const { cobrar: c2 } = await import('./caja.js');
  c2(5); //«src/caja.js#cobrar»
  const m = await import('./caja.js');
  m.anular(6); //«src/caja.js#anular»
}
`,
    'src/ajeno.js': `
const { cobrar } = require('pagos-de-otro');
cobrar(6);
`,
  }],
  ['Módulos: con otro nombre, todo, por defecto y del mismo repo', '//', {
    'package.json': '{ "name": "tienda", "workspaces": ["paquetes/*"] }',
    'paquetes/caja/package.json': '{ "name": "@tienda/caja", "main": "src/index.ts" }',
    'paquetes/caja/src/index.ts': `
export * from './cobro';
export { anular as quitar } from './anular';
export { default as redondear } from './redondear';
`,
    'paquetes/caja/src/cobro.ts': `
export const cobrar = (x: number) => x;
`,
    'paquetes/caja/src/anular.ts': `
export function anular(x: number) {
  return x;
}
`,
    'paquetes/caja/src/redondear.ts': `
export default function redondear(x: number) {
  return x;
}
`,
    'paquetes/viejo/src/cobro.ts': `
export const cobrar = (x: number) => x;
`,
    'paquetes/web/src/pagina.ts': `
import * as caja from '@tienda/caja';
import { cobrar as pagar, quitar, redondear } from '@tienda/caja';
import { cobrar } from '../../viejo/src/cobro';
caja.cobrar(1); //«paquetes/caja/src/cobro.ts#cobrar»
pagar(2); //«paquetes/caja/src/cobro.ts#cobrar»
quitar(3); //«paquetes/caja/src/anular.ts#anular»
caja.quitar(4); //«paquetes/caja/src/anular.ts#anular»
redondear(5); //«paquetes/caja/src/redondear.ts#redondear»
cobrar(6); //«paquetes/viejo/src/cobro.ts#cobrar»
`,
  }],
  ['JavaScript: funciones dentro de otra y de un objeto', '//', {
    'src/a.js': `
export function primera(xs) {
  function sumar(x) {
    return x;
  }
  return xs.map(sumar) + sumar(1); //«primera.sumar»
}
export function segunda() {
  const sumar = (x) => x + 1;
  return sumar(2); //«segunda.sumar»
}
export const api = {
  cobrar(x) {
    return x;
  },
  anular: (x) => api.cobrar(x), //«api.cobrar»
};
`,
    'src/b.js': `
import { api } from './a.js';
api.cobrar(3); //«api.cobrar»
api.anular(4); //«api.anular»
otra.cobrar(5); //«api.cobrar»
`,
  }],
  ['Python: import con otro nombre, relativo, todo y de fuera', '#', {
    'tienda/__init__.py': `
from .caja import cobrar as pagar
`,
    'tienda/caja.py': `
def cobrar(x):
    return x

def anular(x):
    return cobrar(x) #«tienda/caja.py#cobrar»
`,
    'tienda/viejo.py': `
def cobrar(x):
    return x
`,
    'tienda/uso.py': `
import tienda.caja as c
from tienda import caja, viejo
from .caja import anular as quitar
from . import pagar

c.cobrar(1) #«tienda/caja.py#cobrar»
caja.cobrar(2) #«tienda/caja.py#cobrar»
viejo.cobrar(3) #«tienda/viejo.py#cobrar»
quitar(4) #«tienda/caja.py#anular»
pagar(5) #«tienda/caja.py#cobrar»
`,
    'tienda/todo.py': `
from tienda.caja import *
cobrar(6) #«tienda/caja.py#cobrar»
`,
    'tienda/ajeno.py': `
from pagos_de_otro import cobrar
import otra_libreria as caja
cobrar(7)
caja.cobrar(8)
`,
    'tienda/dentro.py': `
def ver():
    from tienda.viejo import cobrar
    return cobrar(9) #«tienda/viejo.py#cobrar»

def otra(cobrar):
    return cobrar(10)
`,
  }],
  ['Go: el paquete, no la carpeta, y con otro nombre', '//', {
    'go.mod': 'module ejemplo.com/tienda\n\ngo 1.22\n',
    'tienda.go': `
package tienda

func Cobrar(x int) int {
	return x
}
`,
    'go-pagos/pagos.go': `
package pagos

func Cobrar(x int) int {
	return x
}
`,
    'web/web.go': `
package web

import (
	"ejemplo.com/tienda"
	p "ejemplo.com/tienda/go-pagos"
	"github.com/otro/caja"
)

func Ver() {
	tienda.Cobrar(1) //«tienda.go#Cobrar»
	p.Cobrar(2) //«go-pagos/pagos.go#Cobrar»
	caja.Cobrar(3)
}
`,
    'web/otra.go': `
package web

import "ejemplo.com/tienda/go-pagos"

func Otra() {
	pagos.Cobrar(4) //«go-pagos/pagos.go#Cobrar»
}
`,
  }],
  ['Rust, PHP, C#, Kotlin y Java: el mismo nombre en dos sitios', '//', {
    'src/caja.rs': `
pub fn cobrar(x: i32) -> i32 { x }
`,
    'src/viejo.rs': `
pub fn cobrar(x: i32) -> i32 { x }
`,
    'src/main.rs': `
mod caja;
mod viejo;
use crate::caja::cobrar as pagar;
fn main() {
    caja::cobrar(1); //«src/caja.rs#cobrar»
    viejo::cobrar(2); //«src/viejo.rs#cobrar»
    pagar(3); //«src/caja.rs#cobrar»
}
`,
    'app/pagos/Cobro.kt': `
package pagos

fun cobrar(x: Int): Int = x
`,
    'app/viejo/Cobro.kt': `
package viejo

fun cobrar(x: Int): Int = x
`,
    'app/web/Pagina.kt': `
package web

import pagos.cobrar
import viejo.cobrar as antes

fun ver() {
  cobrar(1) //«app/pagos/Cobro.kt#cobrar»
  antes(2) //«app/viejo/Cobro.kt#cobrar»
}
`,
  }],
  ['Haskell: dos módulos con la misma función', '--', {
    'src/Tienda/Caja.hs': `
module Tienda.Caja where

cobrar :: Int -> Int
cobrar x = x
`,
    'src/Tienda/Viejo.hs': `
module Tienda.Viejo (cobrar) where

cobrar :: Int -> Int
cobrar x = x
`,
    'src/Uno.hs': `
module Uno where

import Tienda.Caja (cobrar)
import qualified Tienda.Viejo as V

uno = cobrar 1 --«src/Tienda/Caja.hs#cobrar»
dos = V.cobrar 2 --«src/Tienda/Viejo.hs#cobrar»
`,
    'src/Dos.hs': `
module Dos where

import Tienda.Viejo

tres = cobrar 3 --«src/Tienda/Viejo.hs#cobrar»
`,
    'src/Tres.hs': `
module Tres where

import Data.Pagos (cobrar)

cuatro = cobrar 4
`,
  }],
  ['OCaml y F#: dos módulos con la misma función', '//', {
    'caja.ml': `
let cobrar x = x
`,
    'viejo.ml': `
let cobrar x = x
`,
    'uso.ml': `
let uno = Caja.cobrar 1 //«caja.ml#cobrar»
let dos = Viejo.cobrar 2 //«viejo.ml#cobrar»
`,
    'abre.ml': `
open Viejo
let tres = cobrar 3 //«viejo.ml#cobrar»
`,
  }],
  ['Clojure: con alias y con :refer', ';', {
    'src/tienda/caja.clj': `
(ns tienda.caja)

(defn cobrar [x] x)
`,
    'src/tienda/viejo.clj': `
(ns tienda.viejo)

(defn cobrar [x] x)
`,
    'src/tienda/uso.clj': `
(ns tienda.uso
  (:require [tienda.caja :as c]
            [tienda.viejo :refer [cobrar]]))

(defn uno [] (c/cobrar 1)) ;«src/tienda/caja.clj#cobrar»
(defn dos [] (cobrar 2)) ;«src/tienda/viejo.clj#cobrar»
`,
  }],
  ['Erlang: el módulo va delante o en -import', '%', {
    'src/caja.erl': `
-module(caja).
-export([cobrar/1]).

cobrar(X) -> X.
`,
    'src/viejo.erl': `
-module(viejo).
-export([cobrar/1]).

cobrar(X) -> X.
`,
    'src/uso.erl': `
-module(uso).
-import(viejo, [cobrar/1]).

uno() -> caja:cobrar(1). %«src/caja.erl#cobrar»
dos() -> cobrar(2). %«src/viejo.erl#cobrar»
`,
  }],
  ['Julia, Nim y Bash: de dónde se trae', '#', {
    'src/Caja.jl': `
module Caja
export cobrar_jl

function cobrar_jl(x)
    return x
end
end
`,
    'src/Viejo.jl': `
module Viejo

function cobrar_jl(x)
    return x
end
end
`,
    'src/uso.jl': `
using .Caja: cobrar_jl
import .Viejo

uno() = cobrar_jl(1) #«src/Caja.jl#cobrar_jl»
dos() = Viejo.cobrar_jl(2) #«src/Viejo.jl#cobrar_jl»
`,
    'caja.nim': `
proc cobrar_nim*(x: int): int = x
`,
    'viejo.nim': `
proc cobrar_nim*(x: int): int = x
`,
    'uso.nim': `
import caja
from viejo import nil

echo cobrar_nim(1) #«caja.nim#cobrar_nim»
echo viejo.cobrar_nim(2) #«viejo.nim#cobrar_nim»
`,
    'bin/caja.sh': `
cobrar_sh() {
  echo "$1"
}
`,
    'bin/viejo.sh': `
cobrar_sh() {
  echo "viejo $1"
}
`,
    'bin/uso.sh': `
source "$(dirname "$0")/caja.sh"

cobrar_sh 1 #«bin/caja.sh#cobrar_sh»
`,
  }],
  ['Dart, Zig y Scala: con alias, con la ruta y del mismo paquete', '//', {
    'lib/caja.dart': `
int cobrar(int x) {
  return x;
}
`,
    'lib/viejo.dart': `
int cobrar(int x) {
  return x;
}
`,
    'lib/uso.dart': `
import 'package:tienda/caja.dart';
import 'viejo.dart' as viejo;

void ver() {
  cobrar(1); //«lib/caja.dart#cobrar»
  viejo.cobrar(2); //«lib/viejo.dart#cobrar»
}
`,
    'src/caja.zig': `
pub fn cobrarZig(x: i32) i32 {
    return x;
}
`,
    'src/viejo.zig': `
pub fn cobrarZig(x: i32) i32 {
    return x;
}
`,
    'src/uso.zig': `
const caja = @import("caja.zig");
const viejo = @import("viejo.zig");

pub fn ver() void {
    _ = caja.cobrarZig(1); //«src/caja.zig#cobrarZig»
    _ = viejo.cobrarZig(2); //«src/viejo.zig#cobrarZig»
}
`,
    'app/caja/Cobro.scala': `
package app.caja

def cobrarScala(x: Int): Int = x
`,
    'app/viejo/Cobro.scala': `
package app.viejo

def cobrarScala(x: Int): Int = x
`,
    'app/web/Uso.scala': `
package app.web

import app.caja.cobrarScala
import app.viejo.{cobrarScala => antes}

def ver(): Unit = {
  cobrarScala(1) //«app/caja/Cobro.scala#cobrarScala»
  antes(2) //«app/viejo/Cobro.scala#cobrarScala»
}
`,
    'app/viejo/Vecino.scala': `
package app.viejo

def vecino(): Int = cobrarScala(3) //«app/viejo/Cobro.scala#cobrarScala»
`,
  }],
  ['C y C++: el .h que se incluye y el namespace', '//', {
    'src/caja.h': `
int cobrar(int x);
`,
    'src/caja.c': `
#include "caja.h"
int cobrar(int x) {
  return x;
}
`,
    'viejo/viejo.h': `
int cobrar(int x);
`,
    'viejo/viejo.c': `
#include "viejo.h"
int cobrar(int x) {
  return x + 1;
}
`,
    'src/uso.c': `
#include <stdio.h>
#include "caja.h"
int main(void) {
  return cobrar(1); //«src/caja.c#cobrar»
}
`,
    'viejo/uso.c': `
#include "viejo.h"
int ver(void) {
  return cobrar(2); //«viejo/viejo.c#cobrar»
}
`,
    'cpp/caja.cpp': `
namespace caja {
int sumar(int x) {
  return x;
}
}
`,
    'cpp/viejo.cpp': `
namespace viejo {
int sumar(int x) {
  return x;
}
}
`,
    'cpp/uso.cpp': `
using viejo::sumar;
int ver() {
  return caja::sumar(1) //«cpp/caja.cpp#sumar»
    + sumar(2); //«cpp/viejo.cpp#sumar»
}
`,
  }],
  ['Perl y PowerShell: qué archivo se carga', '#', {
    'lib/Caja.pm': `
package Caja;
sub cobrar_pl { return $_[0]; }
1;
`,
    'lib/Viejo.pm': `
package Viejo;
sub cobrar_pl { return $_[0]; }
1;
`,
    'uso.pl': `
use Caja qw(cobrar_pl);
use Viejo ();
cobrar_pl(1); #«lib/Caja.pm#cobrar_pl»
Viejo::cobrar_pl(2); #«lib/Viejo.pm#cobrar_pl»
`,
    'src/Caja.ps1': `
function Cobrar-Caja($x) {
  return $x
}
`,
    'src/Viejo.ps1': `
function Cobrar-Caja($x) {
  return $x
}
`,
    'src/Uso.ps1': `
. $PSScriptRoot\\Viejo.ps1
Cobrar-Caja 1 #«src/Viejo.ps1#Cobrar-Caja»
`,
  }],
  ['Lua: el módulo que se carga', '--', {
    'caja.lua': `
local M = {}
function M.cobrar(x)
  return x
end
return M
`,
    'viejo.lua': `
local M = {}
function M.cobrar(x)
  return x
end
return M
`,
    'uso.lua': `
local caja = require('caja')
local v = require 'viejo'
local cobrar = require('caja').cobrar
caja.cobrar(1) --«caja.lua#cobrar»
v.cobrar(2) --«viejo.lua#cobrar»
cobrar(3) --«caja.lua#cobrar»
`,
  }],
  ['Un parámetro o una variable con el mismo nombre no es la función', '//', {
    'src/caja.ts': `
export function cobrar(x: number) {
  return x;
}
`,
    'src/uso.ts': `
import { cobrar } from './caja';
export function uno(cobrar: (x: number) => number) {
  return cobrar(1);
}
export const dos = (cobrar) => cobrar(2);
export function tres(fs) {
  return fs.map((cobrar) => cobrar(3)).concat(cobrar(4)); //«src/caja.ts#cobrar»
}
export function cuatro({ cobrar, ver }: Props) {
  fs.forEach((x) => {
    cobrar(5);
  });
}
export function cinco({ cobrar: otro }, y = cobrar(6)) { //«src/caja.ts#cobrar»
  return cobrar(7); //«src/caja.ts#cobrar»
}
export const seis = {
  cobrar: (x) => cobrar(x), //«src/caja.ts#cobrar»
};
export function siete(fs) {
  fs.forEach((cobrar) => {
    ver(1);
    cobrar(8);
  });
  return cobrar(9); //«src/caja.ts#cobrar»
}
`,
    'src/caja.rs': `
pub fn cobrar_rs(x: i32) -> i32 {
    x
}
pub fn uno(cobrar_rs: fn(i32) -> i32) -> i32 {
    cobrar_rs(1)
}
pub fn dos() -> i32 {
    let f = |x| cobrar_rs(x); //«cobrar_rs»
    f(2)
}
`,
    'src/caja.go': `
package caja

func CobrarGo(x int) int {
	return x
}

func uno(CobrarGo func(int) int) int {
	return CobrarGo(1)
}

func dos(x int) int {
	return CobrarGo(x) //«CobrarGo»
}
`,
    'src/Caja.java': `
class CajaJava {
  int cobrarJava(int x) {
    return x;
  }
  int ver(int cobrarJava) {
    return cobrarJava(cobrarJava); //«CajaJava.cobrarJava»
  }
}
`,
  }],
  ['Textos de varias líneas: JavaScript y Python', '//', {
    'src/a.js': `
export function cobrar(x) {
  return x;
}
const texto = \`
  cobrar(1)
  \${cobrar(2)} //«src/a.js#cobrar»
  \${ver(\`cobrar(3) \${cobrar(4)}\`)} //«src/a.js#cobrar»
\`;
const otro = 'cobrar(5)' + "cobrar(6)"; /* cobrar(7) */ cobrar(8); //«src/a.js#cobrar»
/*
 cobrar(9)
*/ cobrar(10); //«src/a.js#cobrar»
const re = /cobrar(11)/;
`,
  }],
  ['Textos de varias líneas: Python', '#', {
    'a.py': `
def cobrar(x):
    """Ejemplo:

    cobrar(1)
    """
    return x

texto = """
cobrar(2)
{cobrar(3)}
"""
otro = f"""
{cobrar(4)} #«a.py#cobrar»
""" + str(cobrar(5)) #«a.py#cobrar»
crudo = r'''
cobrar(6) \\\\'''
cobrar(7) #«a.py#cobrar»
`,
  }],
  ['Textos de varias líneas: Ruby', '#', {
    'a.rb': `
def cobrar(x)
  x
end

texto = <<~TEXTO
  cobrar(1)
  #{cobrar(2)} #«a.rb#cobrar»
TEXTO
crudo = <<~'TEXTO'
  #{cobrar(3)}
TEXTO
otro = %q(cobrar(4))
cobrar(5) #«a.rb#cobrar»
=begin
cobrar(6)
=end
`,
  }],
  ['Textos de varias líneas: Java, Kotlin, C#, Swift, C++, Go, Rust y PHP', '//', {
    'Caja.java': `
class CajaJava {
  static int cobrarJava(int x) { return x; }
  String a = """
    cobrarJava(1)
    """;
  int b = cobrarJava(2); //«CajaJava.cobrarJava»
}
`,
    'Caja.kt': `
fun cobrarKotlin(x: Int): Int = x
val a = """
  cobrarKotlin(1)
  \${cobrarKotlin(2)} //«cobrarKotlin»
"""
val b = cobrarKotlin(3) //«cobrarKotlin»
`,
    'Caja.cs': `
class CajaCs {
  static int CobrarCs(int x) { return x; }
  string a = @"
    CobrarCs(1) ""CobrarCs(2)""
  ";
  string b = """
    CobrarCs(3) " CobrarCs(4)
    """;
  string c = $"{CobrarCs(5)} CobrarCs(6)"; //«CajaCs.CobrarCs»
}
`,
    'Caja.swift': `
func cobrarSwift(_ x: Int) -> Int { return x }
let a = """
  cobrarSwift(1)
  \\(cobrarSwift(2)) //«cobrarSwift»
"""
let b = cobrarSwift(3) //«cobrarSwift»
`,
    'caja.cpp': `
int cobrarCpp(int x) { return x; }
const char* a = R"sql(
  cobrarCpp(1) "
)sql";
int b = cobrarCpp(2); //«cobrarCpp»
`,
    'caja.go': `
package caja

func CobrarGo(x int) int { return x }

var a = \`
	CobrarGo(1) "
\`
var b = CobrarGo(2) //«CobrarGo»
`,
    'src/lib.rs': `
fn cobrar_rust(x: i32) -> i32 { x }
const A: &str = r#"
  cobrar_rust(1) "
"#;
fn b<'a>(s: &'a str) -> i32 { cobrar_rust(2) } //«cobrar_rust»
`,
    'caja.php': `
<?php
function cobrar_php($x) { return $x; }
$a = <<<'FIN'
  cobrar_php(1)
  FIN;
$b = "
  cobrar_php(2)
";
$c = cobrar_php(3); //«cobrar_php»
`,
  }],
  ['Textos de varias líneas: Lua, Bash, Elixir y Perl', '#', {
    'a.sh': `
cobrar() {
  echo "$1"
}
cat <<FIN
cobrar 1
$(cobrar 2) #«a.sh#cobrar»
FIN
cat <<'FIN'
$(cobrar 3)
FIN
cobrar 4 #«a.sh#cobrar»
echo "cobrar 5" && cobrar 6 #«a.sh#cobrar»
`,
    'a.ex': `
defmodule Tienda do
  @doc """
  cobrar_ex(1)
  """
  def cobrar_ex(x), do: x

  def ver do
    """
    cobrar_ex(2)
    #{cobrar_ex(3)} #«Tienda.cobrar_ex»
    """
    ~S"""
    #{cobrar_ex(4)}
    """
    cobrar_ex(5) #«Tienda.cobrar_ex»
  end
end
`,
    'a.pl': `
sub cobrar_pl { return $_[0]; }
my $a = <<"FIN";
cobrar_pl(1)
FIN
my $b = q{cobrar_pl(2)};
cobrar_pl(3); #«cobrar_pl»
`,
  }],
  ['Textos de varias líneas: Lua', '--', {
    'a.lua': `
local function cobrar(x)
  return x
end
local a = [[
  cobrar(1)
]]
--[[ cobrar(2)
  cobrar(3)
]] cobrar(4) --«a.lua#cobrar»
local b = [==[ cobrar(5) ]] cobrar(6) ]==]
`,
  }],
  ['SQL: migraciones que la vuelven a crear', '--', {
    'migrations/001_inicio.sql': `
create table pedidos (id int);
create or replace function total(p int) returns int language sql as $$ select p $$;
`,
    'migrations/002_total.sql': `
create or replace function total(p int) returns int language plpgsql as $$
begin
  return p;
end $$;
select total(1); --«total»
insert into pedidos values (1); --«pedidos»
create view abiertos as select * from pedidos p join otros o on true; --«pedidos»
`,
  }],
  ['SQL: lo que pide la app', '//', {
    'supabase/migrations/001.sql': `
create table public.pedidos (id int);
create function total_de(p int) returns int language sql as $$ select p $$;
create table facturas (id int);
`,
    'src/app.ts': `
import { supabase } from './cliente';
export async function ver(id: number) {
  const a = await supabase.from('pedidos').select('*'); //«pedidos»
  const b = await supabase.rpc('total_de', { p: id }); //«total_de»
  const c = await db.query(\`
    select * from pedidos //«pedidos»
    where id = \${id}\`);
  const d = await db.query('insert into facturas (id) values (1)'); //«facturas»
  const pedidos = [];
  pedidos.push(3);
  titulo('mis pedidos de hoy');
}
`,
    'src/Pedido.java': `
@Entity
@Table(name = "pedidos") //«pedidos»
class Pedido {}
`,
  }],
  ['Objective-C: a quién se le manda el mensaje', '//', {
    'Caja.h': `
@interface Caja : NSObject
- (int)cobrar:(int)x;
@end
`,
    'Caja.m': `
#import "Caja.h"
@implementation Caja
- (int)cobrar:(int)x {
  return x;
}
- (void)ver {
  [self cobrar:1]; //«Caja.cobrar»
}
@end
`,
    'Cuenta.h': `
@interface Cuenta : NSObject
- (int)cobrar:(int)x;
@end
`,
    'Cuenta.m': `
#import "Cuenta.h"
@implementation Cuenta
- (int)cobrar:(int)x {
  return x;
}
@end
`,
    'Uso.m': `
#import "Caja.h"
#import "Cuenta.h"
@interface Uso ()
@property (nonatomic, strong) Cuenta *cuenta;
@end
@implementation Uso
- (void)todo:(Caja *)caja algo:(id)algo {
  Cuenta *otra = [[Cuenta alloc] init];
  [caja cobrar:1]; //«Caja.cobrar»
  [otra cobrar:2]; //«Cuenta.cobrar»
  [self.cuenta cobrar:3]; //«Cuenta.cobrar»
  [[Caja new] cobrar:4]; //«Caja.cobrar»
  [algo cobrar:5]; //«?Caja.cobrar ?Cuenta.cobrar»
}
@end
`,
  }],
  ['La variable de un for, de una desestructuración o de un with que se llama igual no es la función', '//', {
    'src/caja.ts': `
export function cobrar(x: number) {
  return x;
}
`,
    'src/uso.ts': `
import { cobrar } from './caja';
export function uno() {
  const { cobrar } = useCaja();
  return cobrar(1);
}
export function dos(xs) {
  for (const cobrar of xs) cobrar(2);
  for (const [cobrar, y] of xs) {
    cobrar(3);
  }
  try {
    ver();
  } catch (cobrar) {
    cobrar(4);
  }
  return cobrar(5); //«src/caja.ts#cobrar»
}
export function tres() {
  const [cobrar, setCobrar] = useState();
  cobrar(6);
}
export function cuatro() {
  const { x: cobrar = 1 } = props;
  cobrar(7);
}
export const cinco = () => {
  let a = 1, cobrar = 2;
  cobrar(8);
};
export function seis() {
  const {
    a,
    cobrar,
  } = useCaja();
  cobrar(9);
}
export function siete() {
  if (listo) {
    const cobrar = crear();
    cobrar(10);
  }
  cobrar(11); //«src/caja.ts#cobrar»
}
export class Fila {
  constructor() {
    this.cobrar = cobrar; //«=src/caja.ts#cobrar»
    cobrar(12); //«src/caja.ts#cobrar»
  }
}
export function ocho() {
  let cobrar = null;
  return <Fila cobrar={cobrar} b={3} />;
}
export function nueve() {
  return <Fila cobrar={cobrar} onClick={() => cobrar(13)} />; //«src/caja.ts#cobrar»
}
`,
    'src/caja.rs': `
pub fn cobrar_rs(x: i32) -> i32 {
    x
}
pub fn uno(xs: Vec<fn(i32) -> i32>) {
    for cobrar_rs in xs {
        cobrar_rs(1);
    }
    if let Some(cobrar_rs) = xs.first() {
        cobrar_rs(2);
    }
    cobrar_rs(3); //«cobrar_rs»
}
pub fn dos() {
    let (a, cobrar_rs) = par();
    cobrar_rs(4);
}
`,
    'src/caja.go': `
package caja

func CobrarGo(x int) int { return x }

func uno(xs []func(int) int) {
	for _, CobrarGo := range xs {
		CobrarGo(1)
	}
	CobrarGo(2) //«CobrarGo»
}

func dos() {
	a, CobrarGo := par()
	CobrarGo(3)
}

func tres() {
	if CobrarGo := buscar(); CobrarGo != nil {
		CobrarGo(4)
	}
	CobrarGo(5) //«CobrarGo»
}
`,
    'src/Caja.kt': `
class CajaKt {
    fun cobrarKt(x: Int) = x
    fun uno() {
        val cobrarKt = crear()
        cobrarKt(1)
    }
    fun dos() {
        cobrarKt(2) //«CajaKt.cobrarKt»
        pagar(cobrarKt = 3)
        cobrarKt(4) //«CajaKt.cobrarKt»
    }
}
`,
    'src/Caja.swift': `
func sesion() -> Int { return 1 }
func uno() {
    let sesion = sesion() //«sesion»
    ver(sesion)
    sesion()
}
func dos() {
    guard let sesion = buscar() else { return }
    sesion()
}
func tres() {
    let (a, sesion) = par()
    sesion()
    ver { sesion() }
}
func cuatro() {
    ver { sesion() } //«sesion»
}
`,
    'src/Caja.cs': `
class CajaCs {
  int CobrarCs(int x) { return x; }
  void Uno(Func<int, int> CobrarCs) {
    CobrarCs(1);
  }
  void Dos() {
    CobrarCs(2); //«CajaCs.CobrarCs»
  }
}
`,
  }],
  ['La variable de un for o de un with que se llama igual no es la función: Python', '#', {
    'caja.py': `
def cobrar(x):
    return x
`,
    'uso.py': `
from caja import cobrar


def uno(xs):
    for cobrar in xs:
        cobrar(1)


def dos(xs):
    for a, cobrar in xs:
        cobrar(2)


def tres():
    with abrir() as cobrar:
        cobrar(3)


def cuatro(xs):
    [cobrar(4) for cobrar in xs]
    return cobrar(5)  #«caja.py#cobrar»


def cinco():
    a, cobrar = par()
    cobrar(6)


def seis():
    if (cobrar := buscar()):
        cobrar(7)


def siete():
    ver(a=1,
        cobrar=cobrar)  #«=caja.py#cobrar»
    cobrar(8)  #«caja.py#cobrar»


def ocho():
    x = 1
    def otra():
        cobrar = 3
        return cobrar
    return cobrar(9)  #«caja.py#cobrar»
`,
  }],
  ['Sacar la función de su módulo antes de llamarla: JavaScript', '//', {
    'src/caja.js': `
export function cobrar(x) {
  return x;
}
`,
    'src/uso.js': `
import * as caja from './caja';
export function a() {
  const cobrar = caja.cobrar; //«=src/caja.js#cobrar»
  cobrar(1); //«src/caja.js#cobrar»
}
export function b() {
  const { cobrar } = caja; //«=src/caja.js#cobrar»
  cobrar(2); //«src/caja.js#cobrar»
}
export function c() {
  const { cobrar } = require('./caja');
  cobrar(3); //«src/caja.js#cobrar»
}
export async function d() {
  const { cobrar } = await import('./caja');
  cobrar(4); //«src/caja.js#cobrar»
}
export function e() {
  const cobrar = require('./caja').cobrar;
  cobrar(5); //«src/caja.js#cobrar»
}
export function f() {
  const { cobrar } = otro;
  cobrar(6);
}
export async function g() {
  const [{ cobrar }, x] = await Promise.all([import('./caja'), y()]);
  return () => cobrar(7); //«src/caja.js#cobrar»
}
export function h() {
  const cobrar = caja.cobrar.bind(caja); //«=src/caja.js#cobrar»
  cobrar(8); //«src/caja.js#cobrar»
}
export function i() {
  const cobrar = debounce(caja.cobrar, 300); //«=src/caja.js#cobrar»
  cobrar(9); //«?src/caja.js#cobrar»
}
export function j() {
  const cobrar = caja.cobrar(10); //«src/caja.js#cobrar»
  cobrar(11);
}
export function k() {
  const { pagar: cobrar } = caja;
  cobrar(12);
}
export function l() {
  const { cobrar } = proxyquire('./caja', { fs });
  cobrar(13); //«src/caja.js#cobrar»
}
`,
  }],
  ['Sacar la función de su módulo antes de llamarla: Python', '#', {
    'caja.py': `
def cobrar(x):
    return x
`,
    'uso.py': `
import caja


def a():
    cobrar = caja.cobrar  #«=caja.py#cobrar»
    cobrar(1)  #«caja.py#cobrar»


def b():
    try:
        from caja import cobrar
    except ImportError:
        cobrar = None
    cobrar(2)  #«caja.py#cobrar»


def c():
    cobrar = otro.cobrar
    cobrar(3)
`,
  }],
  ['Un hook de React: lo que escribe dentro y devuelve se usa desde fuera', '//', {
    'package.json': '{ "private": true, "dependencies": { "react": "1" } }',
    'src/useCaja.js': `
import { useState, useCallback } from 'react';
export function useCaja(inicial) {
  const [total, setTotal] = useState(inicial);
  const cobrar = useCallback((x) => setTotal(total + x), [total]);
  const anular = () => {
    limpiar(); //«src/useCaja.js#limpiar»
    setTotal(0);
  };
  function pagar(x) {
    return cobrar(-x); //«useCaja.cobrar»
  }
  const limpiar = () => 1;
  const cerrar = (pagar) => pagar(1);
  useEffect(() => {
    window.addEventListener('beforeunload', anular); //«=useCaja.anular»
    pagar(0); //«useCaja.pagar»
  }, []);
  return { total, cobrar, anular: anular, pagar, cerrar };
}
`,
    'src/useBanco.js': `
export const useBanco = () => {
  const cobrar = async (x) => {
    return x;
  };
  return {
    // lo que se cobra
    cobrar,
    pagar(x) {
      return cobrar(x); //«useBanco.cobrar»
    },
  };
};
`,
    'src/Boton.jsx': `
import { useCaja } from './useCaja';
import { useBanco } from './useBanco';
export function Boton({ id }) {
  const { cobrar, anular, cerrar } = useCaja(3);
  cerrar(id); //«useCaja.cerrar»
  return <button onClick={() => cobrar(3)} onBlur={anular} />; //«useCaja.cobrar =useCaja.anular»
}
export function Otro() {
  const banco = useBanco();
  banco.cobrar(1); //«useBanco.cobrar»
  banco.pagar(1); //«useBanco.pagar»
  const { pagar: pagarYa, cobrar } = useCaja();
  const {
    pagar,
  } = useBanco();
  pagarYa(5); //«useCaja.pagar»
  pagar(6); //«useBanco.pagar»
  return cobrar; //«=useCaja.cobrar»
}
export function Suelto({ cobrar }) {
  cobrar(7);
  const { anular } = useNoSeSabe();
  anular(8);
}
`,
  }],
  ['Un hook que devuelve una lista: manda el lugar, no el nombre', '//', {
    'package.json': '{ "private": true }',
    'src/useModal.ts': `
export function useModal(inicial = false) {
  const [abierto, setAbierto] = useState(inicial);
  const mostrar = useCallback(() => setAbierto(true), []);
  const cerrar = () => {
    setAbierto(false);
  };
  return [abierto, mostrar, cerrar] as const;
}
`,
    'src/Pagina.tsx': `
import { useModal } from './useModal';
export function Pagina() {
  const [abierto, abrir, cerrar] = useModal();
  const [otro, mostrar] = useModal(true);
  abrir(); //«useModal.mostrar»
  mostrar(); //«useModal.mostrar»
  return <Modal abierto={abierto} alCerrar={cerrar} />; //«=useModal.cerrar»
}
export function Distinta() {
  const [mostrar, setMostrar] = useState(() => 1);
  mostrar();
}
`,
  }],
  ['Los almacenes: Redux Toolkit, Zustand y Pinia', '//', {
    'package.json': '{ "private": true }',
    'src/carro.js': `
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
export const traer = createAsyncThunk('carro/traer', async (id) => {
  return api.traer(id);
});
const carroSlice = createSlice({
  name: 'carro',
  initialState: { n: 0 },
  reducers: {
    sumar(state, action) {
      state.n += action.payload;
    },
    vaciar: (state) => {
      state.n = 0;
    },
  },
  extraReducers: (b) => {
    b.addCase(traer.fulfilled, listo); //«=traer»
  },
});
export const { sumar, vaciar } = carroSlice.actions;
export const reiniciar = () => (dispatch) => {
  dispatch(vaciar()); //«carroSlice.vaciar»
};
export default carroSlice.reducer;
`,
    'src/tienda.ts': `
import { create } from 'zustand';
import { defineStore } from 'pinia';
export const useTienda = create<Estado>((set, get) => ({
  total: 0,
  sumar: (x: number) => set({ total: get().total + x }),
  vaciar() {
    set({ total: 0 });
  },
}));
export const usePedidos = defineStore('pedidos', () => {
  const lista = ref([]);
  function agregar(x) {
    lista.value.push(x);
  }
  return { lista, agregar };
});
`,
    'src/Uso.jsx': `
import { sumar, vaciar, traer } from './carro';
import { useTienda, usePedidos } from './tienda';
export function Uso() {
  const dispatch = useDispatch();
  dispatch(sumar(3)); //«carroSlice.sumar»
  dispatch(traer(4)); //«traer»
  return <button onClick={() => dispatch(vaciar())} />; //«carroSlice.vaciar»
}
export function Dos() {
  const sumar = useTienda((s) => s.sumar);
  const { vaciar } = useTienda();
  const pedidos = usePedidos();
  sumar(1); //«useTienda.sumar»
  vaciar(); //«useTienda.vaciar»
  pedidos.agregar(2); //«usePedidos.agregar»
  useTienda.getState().sumar(5); //«useTienda.sumar»
}
`,
  }],
  ['Un contexto de React: lo que reparte es posible, no seguro', '//', {
    'package.json': '{ "private": true }',
    'src/Sesion.jsx': `
const SesionContext = createContext(null);
export function SesionProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const entrar = async (clave) => {
    setUsuario(await api.entrar(clave));
  };
  function salir() {
    setUsuario(null);
  }
  const limpiar = () => salir(); //«src/Sesion.jsx#salir»
  const valor = useMemo(() => ({ usuario, entrar, salir }), [usuario]); //«=src/Sesion.jsx#entrar =src/Sesion.jsx#salir»
  return <SesionContext.Provider value={valor} onClick={limpiar} />; //«=src/Sesion.jsx#limpiar»
}
export const useSesion = () => useContext(SesionContext);
`,
    'src/Cabecera.jsx': `
import { useSesion } from './Sesion';
import { otras } from './otras';
export function Cabecera({ salir }) {
  const { entrar } = useSesion();
  const sesion = useSesion();
  const puerta = crear();
  puerta.salir();
  salir();
  entrar('x'); //«?src/Sesion.jsx#entrar»
  sesion.salir(); //«?src/Sesion.jsx#salir»
}
export function Lejos() {
  const { limpiar } = useSesion();
  const { entrar } = otras;
  limpiar();
  entrar();
}
`,
  }],
  ['Vue: lo que devuelve setup() se ve en su plantilla', '//', {
    'src/Caja.vue': `
<template>
  <div>
    <button @click="cobrar(3)">Cobrar</button> //«src/Caja.vue#cobrar»
    <button @click="anular">Anular</button> //«=src/Caja.vue#anular»
    <button @click="oculta">No se ve</button>
  </div>
</template>
<script>
import { ref } from 'vue';
export default {
  setup() {
    const total = ref(0);
    const cobrar = (x) => {
      total.value += x;
    };
    function anular() {
      cobrar(0); //«src/Caja.vue#cobrar»
    }
    const oculta = () => 1;
    oculta(); //«src/Caja.vue#oculta»
    return { total, cobrar, anular };
  },
};
</script>
`,
  }],
  ['Una función de una clase que devuelve funciones: this sigue siendo la clase', '//', {
    'src/fabrica.js': `
export class Fabrica {
  otro(x) {
    return x;
  }
  crear(caja) {
    const cobrar = (x) => this.otro(x); //«Fabrica.otro»
    const { anular } = caja;
    this.otro(3); //«Fabrica.otro»
    anular();
    return { cobrar };
  }
}
export class Banco {
  otro(x) {
    return x;
  }
}
`,
    'src/uso.js': `
import { Fabrica, Banco } from './fabrica';
import { cobrar as deCaja } from './caja';
export function abrir(caja) {
  const { cobrar } = new Fabrica().crear(caja);
  cobrar(5); //«Fabrica.crear.cobrar»
  new Banco().otro(1); //«Banco.otro»
  deCaja(6); //«src/caja.js#cobrar»
}
`,
    'src/caja.js': `
export function cobrar(x) {
  return x;
}
export function armar() {
  function interno() {
    const pagar = () => cobrar(1); //«src/caja.js#cobrar»
    return { pagar };
  }
  return interno();
}
export function tapar() {
  function cobrar() {
    return 2;
  }
  const seguir = () => cobrar(3); //«tapar.cobrar»
  return { cobrar, seguir };
}
`,
  }],
  ['Se llama igual, pero es otra: con otro nombre, de Node, de un paquete o de un objeto', '//', {
    'package.json': '{ "private": true, "dependencies": { "left-pad": "1.0.0" } }',
    'src/caja.js': `
export function cobrar(x) { return x; }
`,
    'src/pago.js': `
export function pagar(x) { return x; }
`,
    'src/fs.js': `
export function leer(x) { return x; }
export function readFile(x) { return x; }
`,
    'src/uno.js': `
import { pagar as cobrar } from './pago.js';
import { readFile } from 'node:fs';
cobrar(1); //«pagar»
readFile(2);
`,
    'src/dos.js': `
import { cobrar } from './caja.js';
import { readFile } from './fs.js';
import { leer } from 'fs/promises';
cobrar(1); //«src/caja.js#cobrar»
readFile(2); //«src/fs.js#readFile»
leer(3);
`,
  }],
  ['Un paquete de fuera con una función que se llama igual: Rust, PHP y Java', '//', {
    'Cargo.toml': `
[package]
name = "tienda"

[dependencies]
serde_json = "1"
`,
    'src/util.rs': `
pub fn to_string(x: i32) -> i32 { x }
`,
    'src/fuera.rs': `
use serde_json::to_string;
pub fn uno() { to_string(1); }
`,
    'src/dentro.rs': `
use crate::util::to_string;
pub fn uno() { to_string(1); } //«src/util.rs#to_string»
`,
    'php/Util.php': `
<?php
namespace App\\Util;
function cortar($x) { return $x; }
`,
    'php/Uno.php': `
<?php
namespace App;
use function Otra\\Lib\\cortar;
cortar(1);
`,
    'php/Dos.php': `
<?php
namespace App;
use function App\\Util\\cortar;
cortar(1); //«php/Util.php#cortar»
`,
  }],
  ['Lo que se le pide a un objeto no es la función suelta de su módulo', '#', {
    'caja.py': `
class Caja:
    def cobrar(self, x):
        return x


def cobrar(x):
    return x


def caja():
    return Caja()
`,
    'uso.py': `
import caja as modulo
from caja import Caja, caja


def uno():
    caja().cobrar(1)  #«Caja.cobrar»
    Caja().cobrar(2)  #«Caja.cobrar»
    modulo.cobrar(3)  #«caja.py#cobrar»
    modulo.Caja().cobrar(4)  #«Caja.cobrar»
    modulo.caja().cobrar(5)  #«Caja.cobrar»
`,
  }],
  ['Una comilla suelta no abre un texto', '//', {
    'src/caja.jsx': `
export function cobrar(x) { return x; }
export function Aviso() {
  return <p>Don't panic {cobrar(1)}</p>; //«src/caja.jsx#cobrar»
}
export function Otro() {
  return <p>It's {cobrar(2)} o'clock {cobrar(3)}</p>; //«src/caja.jsx#cobrar»
}
export function Tercero() {
  return <p>Don't {String(\`
    cobrar(4)
  \`)} {cobrar(5)}</p>; //«src/caja.jsx#cobrar»
}
`,
    'src/caja.rs': `
pub fn ganar<'a>(x: &'a str) -> i32 { 1 }
pub fn uno<'a>(x: &'a str) -> i32 { ganar(x) } //«ganar»
pub fn dos(x: &'static str) -> i32 { ganar(x) + 'a' as i32 } //«ganar»
`,
  }],
  ['Los alias de tsconfig.json dicen de qué archivo viene', '//', {
    'package.json': '{ "name": "raiz", "private": true, "dependencies": { "express": "4" } }',
    'tsconfig.json': `{
  // comentarios y comas de más, como los admite TypeScript
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@app/*": ["src/app/*"], /* la app */
      "@comun": ["libs/comun/src/index.ts"],
      "@comun/*": ["libs/comun/src/*"],
    },
  },
}`,
    'src/app/caja.ts': `
export function cobrar(x: number) { return x; }
export class Caja {
  cobrar(x: number) { return x; }
}
`,
    'libs/comun/src/caja.ts': `
export function cobrar(x: number) { return x; }
export class Caja {
  cobrar(x: number) { return x; }
}
`,
    'libs/comun/src/index.ts': `
export * from './caja';
`,
    'src/uno.ts': `
import { cobrar, Caja } from '@app/caja';
cobrar(1); //«src/app/caja.ts#cobrar»
const c = new Caja();
c.cobrar(2); //«src/app/caja.ts#Caja.cobrar»
`,
    'src/dos.ts': `
import { cobrar } from '@comun';
cobrar(1); //«libs/comun/src/caja.ts#cobrar»
`,
    'src/tres.ts': `
import * as caja from '@comun/caja';
caja.cobrar(1); //«libs/comun/src/caja.ts#cobrar»
new caja.Caja().cobrar(2); //«libs/comun/src/caja.ts#Caja.cobrar»
`,
    'src/cuatro.ts': `
import { cobrar } from 'src/app/caja';
cobrar(1); //«src/app/caja.ts#cobrar»
`,
  }],
  ['Un tsconfig que extiende a otro, y cada app con el suyo', '//', {
    'package.json': '{ "name": "raiz", "private": true }',
    'tsconfig.base.json': `{ "compilerOptions": { "paths": { "@libs/*": ["./libs/*/src/index.ts"] } } }`,
    'libs/pagos/src/index.ts': `
export function cobrar(x: number) { return x; }
`,
    'libs/bonos/src/index.ts': `
export function cobrar(x: number) { return x; }
`,
    'apps/web/tsconfig.json': `{ "extends": "../../tsconfig.base.json", "compilerOptions": { "strict": true } }`,
    'apps/web/src/uso.ts': `
import { cobrar } from '@libs/pagos';
cobrar(1); //«libs/pagos/src/index.ts#cobrar»
`,
    'apps/api/tsconfig.json': `{ "extends": "../../tsconfig.base.json", "compilerOptions": { "baseUrl": "src", "paths": { "~/*": ["./*"], "@/*": ["./dominio/*"] } } }`,
    'apps/api/src/dominio/caja.ts': `
export function cobrar(x: number) { return x; }
`,
    'apps/api/src/caja.ts': `
export function cobrar(x: number) { return x; }
`,
    'apps/api/src/uso.ts': `
import { cobrar } from '@/caja';
import { cobrar as otra } from '~/caja';
cobrar(1); //«apps/api/src/dominio/caja.ts#cobrar»
otra(2); //«apps/api/src/caja.ts#cobrar»
`,
  }],
  ['Los imports de package.json y jsconfig.json', '//', {
    'package.json': `{ "name": "x", "imports": { "#caja": "./src/caja.js", "#util/*": "./src/util/*.js", "#db": { "node": "./src/db.js", "default": "./src/otra.js" } } }`,
    'jsconfig.json': `{ "compilerOptions": { "baseUrl": "src" } }`,
    'src/caja.js': `
export function cobrar(x) { return x; }
`,
    'src/util/caja.js': `
export function cobrar(x) { return x; }
`,
    'src/db.js': `
export function cobrar(x) { return x; }
`,
    'src/a.js': `
import { cobrar } from '#caja';
import { cobrar as b } from '#util/caja';
import { cobrar as c } from '#db';
import { cobrar as d } from 'util/caja';
cobrar(1); //«src/caja.js#cobrar»
b(2); //«src/util/caja.js#cobrar»
c(3); //«src/db.js#cobrar»
d(4); //«src/util/caja.js#cobrar»
`,
  }],
  ['Se importa, pero no se ve de cuál de las que se llaman así', '//', {
    'src/a.js': `
export function cobrar(x) { return x; }
`,
    'src/b.js': `
export function cobrar(x) { return x; }
`,
    'src/c.js': `
import { armar } from 'armador';
export const { cobrar } = armar();
`,
    'src/uso.js': `
import { cobrar } from './c';
cobrar(1); //«?src/a.js#cobrar ?src/b.js#cobrar»
`,
    'src/directo.js': `
import { cobrar } from './b';
cobrar(2); //«src/b.js#cobrar»
`,
  }],
  ['Un tsconfig que extiende uno con otro nombre, un baseUrl con dos candidatos y @/ en un monorepo', '//', {
    'package.json': '{ "name": "raiz", "private": true }',
    'config/comun.json': `{ "compilerOptions": { "baseUrl": "..", "paths": { "@dinero": ["libs/dinero/caja.ts"] } } }`,
    'libs/dinero/caja.ts': `
export function cobrar(x: number) { return x; }
`,
    'libs/viejo/caja.ts': `
export function cobrar(x: number) { return x; }
`,
    'apps/web/tsconfig.json': `{ "extends": "../../config/comun", "compilerOptions": { "strict": true } }`,
    'apps/web/src/uso.ts': `
import { cobrar } from '@dinero';
cobrar(1); //«libs/dinero/caja.ts#cobrar»
`,
    'apps/pos/tsconfig.json': `{ "compilerOptions": { "baseUrl": "./src" } }`,
    'apps/pos/src/util/caja.ts': `
export function cobrar(x: number) { return x; }
`,
    'apps/pos/viejo/util/caja.ts': `
export function cobrar(x: number) { return x; }
`,
    'apps/pos/test/uso.ts': `
import { cobrar } from 'util/caja';
cobrar(2); //«apps/pos/src/util/caja.ts#cobrar»
`,
    'apps/uno/src/pagos.js': `
export function pagar(x) { return x; }
`,
    'apps/uno/src/pantallas/uso.js': `
import { pagar } from '@/pagos';
pagar(1); //«apps/uno/src/pagos.js#pagar»
`,
    'apps/dos/src/pagos.js': `
export function pagar(x) { return x; }
`,
    'apps/dos/src/pantallas/uso.js': `
import { pagar } from '@/pagos';
pagar(2); //«apps/dos/src/pagos.js#pagar»
`,
  }],
];
