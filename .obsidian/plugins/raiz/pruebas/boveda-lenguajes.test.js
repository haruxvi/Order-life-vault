// Cada lenguaje define a su manera: qué funciones y clases tiene un archivo, dónde empiezan y terminan, y quién llama a cada una.
// En cada caso los archivos son mínimos pero escritos como se escribe ese lenguaje de verdad, con las trampas que tiene.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
const { crearVault } = require('./lib/vault-de-prueba');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('lenguajes');
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos'); // antes de cargar la herramienta: ahí guarda sus mapas
const { simbolosDe, usosDe, definiciones, mapaCodigo } = require(BOVEDA);
const poner = (d, archivos) => { for (const [f, t] of Object.entries(archivos)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), Array.isArray(t) ? `${t.join('\n')}\n` : t); } return d; };

/** nombre:primera línea-última, de todo lo que define el archivo. */
const define = (txt, f) => simbolosDe(Array.isArray(txt) ? txt.join('\n') : txt, f).filter((s) => s[0]).map((s) => `${s[0]}:${s[1]}-${s[7]}`).join(' ');
const llaman = (raiz, nombre) => {
  const mapa = mapaCodigo(raiz);
  const d = definiciones(mapa, nombre)[0];
  return d ? usosDe(raiz, d, mapa).filter((u) => u.seguro !== false).map((u) => `${u.archivo}:${u.linea}`).sort().join(' ') : 'no la encuentra';
};

// [lenguaje, archivos, { archivo: lo que define }, { función: quién la llama }]
const CASOS = [
  ['Bash', {
    'lib/red.sh': ['#!/usr/bin/env bash', '# descarga un archivo', 'function bajar_archivo() {', '  cat <<EOF', 'no_soy_funcion() {', 'EOF', '  curl "$1"', '}', '', 'log::aviso () {', '  echo "$*" >&2', '}', 'reintentar()', '{', '  "$@" || "$@"', '}'],
    'instalar.sh': ['source lib/red.sh', '# bajar_archivo x', 'main() {', '  bajar_archivo "https://x"', '  log::aviso "listo"', '  local f=$(bajar_archivo y)', '  bajar_archivo_extra', '}', 'main "$@"'],
  }, { 'lib/red.sh': 'bajar_archivo:3-8 log.aviso:10-12 reintentar:13-16', 'instalar.sh': 'main:3-8' }, { bajar_archivo: 'instalar.sh:4 instalar.sh:6', main: 'instalar.sh:9' }],
  ['PowerShell', {
    'Red.psm1': ['function Get-Archivo {', '  param([string]$Url)', '  <# Save-Archivo no', '  #>', '  $t = @"', 'function Falsa {', '"@', '  Invoke-WebRequest $Url', '}', 'filter Select-Bueno { $_ }', 'class Cola {', '  [int]$Largo', '  [void] Agregar([string]$x) {', '    $this.Largo++', '  }', '}'],
    'run.ps1': ['Import-Module ./Red.psm1', 'get-archivo -Url "x" | Select-Bueno', '# Get-Archivo', 'Get-ArchivoViejo'],
  }, { 'Red.psm1': 'Get-Archivo:1-9 Select-Bueno:10-10 Cola:11-16 Cola.Agregar:13-15' }, { 'Get-Archivo': 'run.ps1:2', 'Select-Bueno': 'run.ps1:2' }],
  ['Perl', {
    'lib/Caja.pm': ['package Caja;', 'use strict;', '', 'sub new {', '    my ($clase) = @_;', '    return bless {}, $clase;', '}', '', '=head2 cobrar', '', 'sub falso { }', '', '=cut', '', 'sub cobrar {', '    my ($self, $monto) = @_;', '    return $self->_validar($monto);', '}', '', 'sub _validar { return $_[1] }', '1;'],
    'bin/paga.pl': ['use Caja;', 'my $c = Caja->new;', 'print $c->cobrar(3);', '# $c->cobrar(4)'],
  }, { 'lib/Caja.pm': 'Caja:1-21 Caja.new:4-7 Caja.cobrar:15-18 Caja._validar:20-20' }, { cobrar: 'bin/paga.pl:3', _validar: 'lib/Caja.pm:17' }],
  ['Ruby', {
    'app/pedido.rb': ['module Tienda', '  class Pedido < Base', '    Linea = Struct.new(:sku, :monto)', '    # suma las líneas', '    def total', '      lineas.sum(&:monto)', '    end', '', '    def pagado?', '      estado == :pagado', '    end', '', '    def self.buscar(id)', '      sql = <<~SQL', '        def no_soy', '      SQL', '      find_by_sql(sql)', '    end', '  end', 'end'],
    'app/cobro.rb': ['class Cobro', '  def hacer(pedido)', '    return if pedido.pagado?', '    cobrar pedido.total', '    # pedido.total', '  end', 'end'],
  }, { 'app/pedido.rb': 'Tienda:1-20 Tienda.Pedido:2-19 Tienda.Pedido.Linea:3-3 Tienda.Pedido.total:5-7 Tienda.Pedido.pagado?:9-11 Tienda.Pedido.buscar:13-18' }, { 'pagado?': 'app/cobro.rb:3', total: 'app/cobro.rb:4' }],
  ['Lua', {
    'caja.lua': ['local M = {}', '--[[', 'function M.falsa()', 'end', ']]', 'function M.cobrar(monto)', '  return monto', 'end', 'function M:anular()', '  self.x = nil', 'end', 'local function redondear(x)', '  return math.floor(x)', 'end', 'M.avisar = function(t)', '  print(redondear(t))', 'end', 'return M'],
    'main.lua': ['local caja = require("caja")', 'caja.cobrar(3)', '-- caja.cobrar(4)', 'caja:anular()'],
  }, { 'caja.lua': 'M.cobrar:6-8 M.anular:9-11 redondear:12-14 M.avisar:15-17' }, { cobrar: 'main.lua:2', anular: 'main.lua:4', redondear: 'caja.lua:16' }],
  ['R', {
    'R/caja.R': ["#' Cobra un monto", 'cobrar <- function(monto) {', '  redondear(monto)', '}', 'redondear = function(x) round(x)', '`%||%` <- function(a, b) if (is.null(a)) b else a', 'print.caja <- function(x, ...) {', '  cat("caja")', '}'],
    'R/main.R': ['total <- cobrar(3)', '# cobrar(4)', 'x <- lapply(1:3, function(i) cobrar(i))'],
  }, { 'R/caja.R': 'cobrar:2-4 redondear:5-5 %||%:6-6 print.caja:7-9' }, { cobrar: 'R/main.R:1 R/main.R:3', redondear: 'R/caja.R:3' }],
  ['Julia', {
    'src/Caja.jl': ['module Caja', '"""', '    cobrar(monto)', '', 'Cobra. function falsa(x)', '"""', 'function cobrar(monto::Int)', '    redondear(monto)', 'end', '', 'redondear(x) = round(x)', 'struct Boleta{T}', '    monto::T', 'end', '@inline function limpiar!(b::Boleta)', '    b', 'end', 'end'],
    'main.jl': ['using .Caja', 'Caja.cobrar(3)', 'b = limpiar!(Boleta(2))', '# cobrar(5)'],
  }, { 'src/Caja.jl': 'Caja:1-1 cobrar:7-9 redondear:11-11 Boleta:12-14 limpiar!:15-17' }, { cobrar: 'main.jl:2', 'limpiar!': 'main.jl:3', redondear: 'src/Caja.jl:8' }],
  ['Elixir', {
    'lib/caja.ex': ['defmodule Tienda.Caja do', '  @doc """', '  Cobra. def falsa(x)', '  """', '  def cobrar(0), do: :nada', '  def cobrar(monto) when monto > 0 do', '    monto |> redondear() |> avisar', '  end', '', '  defp redondear(x), do: round(x)', '  def avisar(x), do: x', '  def vacia?(c), do: c == []', 'end'],
    'lib/web.ex': ['defmodule Tienda.Web do', '  alias Tienda.Caja', '  def pagar(xs) do', '    if Caja.vacia?(xs), do: Caja.cobrar(1)', '    Enum.map(xs, &Caja.cobrar/1)', '  end', 'end'],
  }, { 'lib/caja.ex': 'Tienda.Caja:1-13 Tienda.Caja.cobrar:5-8 Tienda.Caja.redondear:10-10 Tienda.Caja.avisar:11-11 Tienda.Caja.vacia?:12-12' }, { cobrar: 'lib/web.ex:4 lib/web.ex:5', 'vacia?': 'lib/web.ex:4', avisar: 'lib/caja.ex:7' }],
  ['Erlang', {
    'src/caja.erl': ['-module(caja).', '-export([cobrar/1]).', '-record(boleta, {monto}).', '', 'cobrar(0) ->', '    nada;', 'cobrar(Monto) ->', '    redondear(Monto).', '', 'redondear(X) ->', '    round(X).'],
    'src/web.erl': ['-module(web).', 'pagar(X) ->', '    % caja:cobrar(1)', '    caja:cobrar(X).'],
  }, { 'src/caja.erl': 'boleta:3-3 cobrar:5-8 redondear:10-11' }, { cobrar: 'src/web.erl:4', redondear: 'src/caja.erl:8' }],
  ['Haskell', {
    'src/Caja.hs': ['module Caja where', '', '{- falsa :: Int -}', '-- | Cobra un monto', 'cobrar :: Int -> Int', 'cobrar 0 = 0', 'cobrar n = redondear n', '  where redondear = id', '', 'data Boleta = Boleta { monto :: Int }', '', 'class Pagable a where', '  pagar :: a -> Int'],
    'app/Main.hs': ['import Caja', 'main :: IO ()', 'main = print (cobrar 3)', "cobrar' :: Int", "cobrar' = map cobrar [1]"],
  }, { 'src/Caja.hs': 'cobrar:5-8 Boleta:10-10 Pagable:12-13 Pagable.pagar:13-13' }, { cobrar: 'app/Main.hs:3 app/Main.hs:5' }],
  ['OCaml', {
    'lib/caja.ml': ['(* let falsa x = x *)', 'let rec cobrar ?(iva = 19) monto =', '  redondear (monto * iva)', 'and redondear x = x', 'let[@inline] sumar', '    a b =', '  a + b', 'module Boleta = struct', '  let crear () = 1', 'end', 'type estado = Pagado | Nulo'],
    'bin/main.ml': ['let () = Caja.cobrar 3 |> print_int', 'let x = Caja.sumar 1 2'],
  }, { 'lib/caja.ml': 'cobrar:2-3 redondear:4-4 sumar:5-7 Boleta:8-10 Boleta.crear:9-9 estado:11-11' }, { cobrar: 'bin/main.ml:1', sumar: 'bin/main.ml:2', redondear: 'lib/caja.ml:3' }],
  ['F#', {
    'Caja.fs': ['module Caja', '', 'let cobrar monto =', '    monto * 2', '', 'type Boleta(n: int) =', '    member this.Total() = cobrar n'],
    'Main.fs': ['open Caja', 'let r = [1; 2] |> List.map cobrar'],
  }, { 'Caja.fs': 'Caja:1-1 cobrar:3-4 Boleta:6-7 Boleta.Total:7-7' }, { cobrar: 'Caja.fs:7 Main.fs:2' }],
  ['Clojure', {
    'src/caja.clj': ['(ns tienda.caja', '  (:require [clojure.string :as str]))', '', '(defn cobrar', '  "Cobra un monto"', '  [monto]', '  (redondear! monto))', '', '(defn- redondear! [x] x)', '(def ^:private iva 19)'],
    'src/web.clj': ['(ns tienda.web (:require [tienda.caja :as caja]))', '; (caja/cobrar 1)', '(defn pagar [x] (caja/cobrar x))', '(map caja/cobrar [1 2])'],
  }, { 'src/caja.clj': 'tienda.caja:1-2 cobrar:4-7 redondear!:9-9 iva:10-10' }, { cobrar: 'src/web.clj:3 src/web.clj:4', 'redondear!': 'src/caja.clj:7' }],
  ['Terraform', {
    'red/main.tf': ['resource "aws_vpc" "principal" {', '  cidr_block = var.rango', '}', '', 'variable "rango" {', '  type = string', '}', '', 'data "aws_ami" "base" {', '  owners = ["self"]', '}', '', 'resource "aws_subnet" "a" {', '  vpc_id = aws_vpc.principal.id # aws_vpc.principal', '  ami    = data.aws_ami.base.id', '}'],
    'otra/main.tf': ['resource "aws_vpc" "principal" {', '}', 'output "id" {', '  value = "${aws_vpc.principal.id}"', '}'],
  }, { 'red/main.tf': 'aws_vpc.principal:1-3 var.rango:5-7 data.aws_ami.base:9-11 aws_subnet.a:13-16' }, { 'var.rango': 'red/main.tf:2' }],
  ['Zig', {
    'src/caja.zig': ['const std = @import("std");', '', 'pub const Caja = struct {', '    total: u32 = 0,', '', '    pub fn cobrar(self: *Caja, monto: u32) void {', '        self.total += redondear(monto);', '    }', '};', '', 'fn redondear(x: u32) u32 {', '    return x;', '}'],
    'src/main.zig': ['const Caja = @import("caja.zig").Caja;', 'pub fn main() void {', '    var c = Caja{};', '    c.cobrar(3);', '}'],
  }, { 'src/caja.zig': 'Caja:3-9 Caja.cobrar:6-8 redondear:11-13' }, { redondear: 'src/caja.zig:7', cobrar: 'src/main.zig:4' }],
  ['Rust', {
    'src/caja.rs': ['use std::fmt;', '', '#[derive(', '    Debug,', '    Clone,', ')]', 'pub struct Caja {', '    total: u32,', '}', '', 'impl Caja {', '    pub fn new() -> Self {', '        Self { total: 0 }', '    }', '    pub(crate) async fn cobrar(&mut self, monto: u32) {', '        self.total += redondear(monto);', '    }', '}', '', 'impl fmt::Display for Caja {', '    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {', '        write!(f, "{}", self.total)', '    }', '}', '', 'fn redondear(x: u32) -> u32 { x }'],
    'src/main.rs': ['mod caja;', 'use caja::Caja;', 'fn main() {', '    let mut c = Caja::new();', '    c.cobrar(3);', '    // c.cobrar(4);', '}'],
  }, { 'src/caja.rs': 'Caja:7-9 Caja:11-18 Caja.new:12-14 Caja.cobrar:15-17 Caja:20-24 Caja.fmt:21-23 redondear:26-26' }, { cobrar: 'src/main.rs:5', redondear: 'src/caja.rs:16' }],
  ['Kotlin', {
    'Caja.kt': ['package tienda', '', '@Dao', 'interface CajaDao {', '    @Query("""', '        select * from caja', '        fun falsa()', '    """)', '    fun todas(): List<Caja>', '}', '', 'data class Caja(val total: Int) {', '    fun cobrar(monto: Int) = redondear(monto)', '}', '', 'fun String.limpio(): String = trim()', 'private fun redondear(x: Int): Int {', '    return x', '}', 'inline fun repetir(n: Int, bloque: () -> Unit) { bloque() }'],
    'Main.kt': ['fun main() {', '    Caja(1).cobrar(3)', '    repetir(3) { println(" a ".limpio()) }', '}'],
  }, { 'Caja.kt': 'CajaDao:4-10 CajaDao.todas:9-9 Caja:12-14 Caja.cobrar:13-13 limpio:16-16 redondear:17-19 repetir:20-20' }, { redondear: 'Caja.kt:13', repetir: 'Main.kt:3', limpio: 'Main.kt:3' }],
  ['Swift', {
    'Caja.swift': ['import Foundation', '', 'struct Caja: Codable {', '    var total = 0', '    init(total: Int) { self.total = total }', '    @discardableResult', '    mutating func cobrar(_ monto: Int) -> Int {', '        #expect(monto > 0, """', '        func falsa() {', '        """)', '        return redondear(monto)', '    }', '}', '', 'extension Caja {', '    func vaciar() {}', '}', 'private func redondear(_ x: Int) -> Int { x }'],
    'main.swift': ['var c = Caja(total: 1)', 'c.cobrar(3)', 'c.vaciar()'],
  }, { 'Caja.swift': 'Caja:3-13 Caja.init:5-5 Caja.cobrar:7-12 Caja:15-17 Caja.vaciar:16-16 redondear:18-18' }, { cobrar: 'main.swift:2', redondear: 'Caja.swift:11', vaciar: 'main.swift:3' }],
  ['Scala', {
    'Caja.scala': ['package tienda', '', 'case class Caja(total: Int) {', '  def cobrar(monto: Int): Int = redondear(monto)', '  private def redondear(x: Int) = x', '}', 'object Caja {', '  def vacia: Caja = Caja(0)', '}', 'trait Pagable {', '  def pagar(): Unit', '}'],
    'Main.scala': ['object Main extends App {', '  Caja(1).cobrar(3)', '}'],
  }, { 'Caja.scala': 'Caja:3-6 Caja.cobrar:4-4 Caja.redondear:5-5 Caja:7-9 Caja.vacia:8-8 Pagable:10-12 Pagable.pagar:11-11' }, { cobrar: 'Main.scala:2', redondear: 'Caja.scala:4' }],
  ['PHP', {
    'src/Caja.php': ['<?php', 'namespace Tienda;', '', 'final class Caja extends Base', '{', '    #[Route("/cobrar")]', '    public function cobrar(int $monto): int', '    {', '        $sql = <<<SQL', 'function falsa() {', 'SQL;', '        return $this->redondear($monto);', '    }', '', '    private static function redondear(int $x): int', '    {', '        return $x;', '    }', '}', '', 'function ayuda() { }'],
    'index.php': ['<?php', '$c = new Caja();', '$c->cobrar(3);', '# $c->cobrar(4);', 'ayuda();'],
  }, { 'src/Caja.php': 'Caja:4-19 Caja.cobrar:7-13 Caja.redondear:15-18 ayuda:21-21' }, { cobrar: 'index.php:3', redondear: 'src/Caja.php:12', ayuda: 'index.php:5' }],
  ['Solidity', {
    'contracts/Caja.sol': ['pragma solidity ^0.8.0;', '', 'contract Caja is Ownable {', '    event Cobrado(uint monto);', '    constructor() {}', '    modifier soloDueno() { _; }', '    function cobrar(uint monto)', '        external', '        soloDueno', '    {', '        redondear(monto);', '    }', '    function redondear(uint x) internal pure returns (uint) { return x; }', '    receive() external payable {}', '}'],
  }, { 'contracts/Caja.sol': 'Caja:3-15 Caja.Cobrado:4-4 Caja.constructor:5-5 Caja.soloDueno:6-6 Caja.cobrar:7-12 Caja.redondear:13-13 Caja.receive:14-14' }, { redondear: 'contracts/Caja.sol:11' }],
  ['SQL', {
    'db/esquema.sql': ['-- create table falsa (id int);', 'CREATE TABLE IF NOT EXISTS public.pedidos (', '  id serial primary key,', '  monto int', ');', '', 'create or replace function total_pedidos(p_id int) returns int as $$', 'begin', '  return (select sum(monto) from pedidos);', 'end;', '$$ language plpgsql;', '', 'create view resumen as select total_pedidos(1);'],
  }, { 'db/esquema.sql': 'public.pedidos:2-5 total_pedidos:7-11 resumen:13-13' }, { total_pedidos: 'db/esquema.sql:13' }],
  ['MATLAB', {
    'cobrar.m': ['function r = cobrar(monto)', '% COBRAR cobra', '%{', 'function falsa()', '%}', '  r = redondear(monto);', 'end', '', 'function y = redondear(x)', '  y = round(x);', 'end'],
    'principal.m': ['r = cobrar(3);', '% cobrar(4)'],
  }, { 'cobrar.m': 'cobrar:1-7 redondear:9-11' }, { cobrar: 'principal.m:1', redondear: 'cobrar.m:6' }],
  ['Fortran', {
    'caja.f90': ['module caja', '  implicit none', '  type :: boleta', '    integer :: monto', '  end type boleta', 'contains', '  subroutine cobrar(monto)', '    integer, intent(in) :: monto', '    print *, redondear(monto)', '  end subroutine cobrar', '  pure integer function redondear(x)', '    integer, intent(in) :: x', '    redondear = x', '  end function redondear', 'end module caja'],
    'main.f90': ['program principal', '  use caja', '  CALL COBRAR(3)', '  ! call cobrar(4)', 'end program principal'],
  }, { 'caja.f90': 'caja:1-15 caja.boleta:3-6 caja.cobrar:7-10 caja.redondear:11-15' }, { cobrar: 'main.f90:3', redondear: 'caja.f90:9' }],
  ['Pascal', {
    'Caja.pas': ['unit Caja;', 'interface', 'type', '  TCaja = class(TObject)', '    procedure Cobrar(Monto: Integer);', '  end;', 'implementation', '{ procedure Falsa; }', 'procedure TCaja.Cobrar(Monto: Integer);', 'begin', '  Redondear(Monto);', 'end;', 'function Redondear(X: Integer): Integer;', 'begin', '  Result := X;', 'end;', 'end.'],
    'Main.dpr': ['program Main;', 'uses Caja;', 'begin', '  C.Cobrar(3);', 'end.'],
    'Sonda.dpr': ['program Sonda;', 'type TSonda=class', '      public', '       procedure Ver;', '     end;', 'procedure TSonda.Ver;', 'begin', 'end;', 'procedure Suelta;', 'begin', 'end;', 'begin', 'end.'],
  }, { 'Sonda.dpr': 'TSonda:2-5 TSonda.Ver:4-5 TSonda.Ver:6-8 Suelta:9-13', 'Caja.pas': 'TCaja:4-6 TCaja.Cobrar:5-6 TCaja.Cobrar:9-12 Redondear:13-17' }, { Redondear: 'Caja.pas:11' }],
  ['Verilog', {
    'suma.v': ['// module falsa;', 'module sumador #(parameter N = 8) (', '  input [N-1:0] a,', '  output [N-1:0] y', ');', '  function [7:0] doble;', '    input [7:0] x;', '    doble = x * 2;', '  endfunction', '  assign y = doble(a);', 'endmodule'],
    'top.v': ['module top;', '  sumador #(.N(8)) u1 (.a(a), .y(y));', 'endmodule'],
  }, { 'suma.v': 'sumador:2-11 sumador.doble:6-11' }, { sumador: 'top.v:2', doble: 'suma.v:10' }],
  ['VHDL', {
    'suma.vhd': ['-- entity falsa is', 'entity sumador is', '  port (a : in bit);', 'end entity;', 'architecture rtl of sumador is', 'begin', '  reloj : process (a)', '  begin', '  end process;', 'end architecture;'],
    'top.vhd': ['  u1 : entity work.SUMADOR port map (a => a);'],
  }, { 'suma.vhd': 'sumador:2-10 sumador.rtl:5-6 sumador.reloj:7-10' }, { sumador: 'suma.vhd:5 top.vhd:1' }],
  ['Visual Basic', {
    'Caja.vb': ["' Sub Falsa()", 'Public Class Caja', '    Public Function Cobrar(monto As Integer) As Integer', '        Return Redondear(monto)', '    End Function', '    Private Function Redondear(x As Integer) As Integer', '        Return x', '    End Function', 'End Class'],
    'Main.vb': ['Module Main', '    Sub Main()', '        Dim r = c.Cobrar(3)', '    End Sub', 'End Module'],
  }, { 'Caja.vb': 'Caja:2-9 Caja.Cobrar:3-5 Caja.Redondear:6-9' }, { Cobrar: 'Main.vb:3', Redondear: 'Caja.vb:4' }],
  ['Nim', {
    'caja.nim': ['type Caja* = object', '  total: int', '', 'proc redondear(x: int): int = x', 'proc cobrar*(c: Caja, monto: int): int =', '  redondear(monto)'],
    'main.nim': ['import caja', 'echo c.cobrar(3)'],
  }, { 'caja.nim': 'Caja:1-2 redondear:4-4 cobrar:5-6' }, { cobrar: 'main.nim:2', redondear: 'caja.nim:6' }],
  ['Protocol Buffers', {
    'api/caja.proto': ['syntax = "proto3";', '', 'message Boleta {', '  int32 monto = 1;', '}', '', 'service Caja {', '  rpc Cobrar(Boleta) returns (Boleta);', '}'],
  }, { 'api/caja.proto': 'Boleta:3-5 Caja:7-9 Caja.Cobrar:8-8' }, { Boleta: 'api/caja.proto:8' }],
  ['GraphQL', {
    'api/esquema.graphql': ['# type Falsa {', 'type Boleta @key(fields: "id") {', '  id: ID!', '}', 'input NuevaBoleta {', '  monto: Int!', '}', 'type Query {', '  boleta(id: ID!): Boleta', '}'],
  }, { 'api/esquema.graphql': 'Boleta:2-4 NuevaBoleta:5-7 Query:8-10' }, { Boleta: 'api/esquema.graphql:9' }],
  ['Prisma', {
    'prisma/schema.prisma': ['// model Falso {', 'model Pedido {', '  id     Int    @id', '  estado Estado', '}', 'enum Estado {', '  PAGADO', '}'],
  }, { 'prisma/schema.prisma': 'Pedido:2-5 Estado:6-8' }, { Estado: 'prisma/schema.prisma:4' }],
  ['C', {
    'src/caja.h': ['#ifndef CAJA_H', '#define CAJA_H', 'typedef struct {', '  int total;', '} Caja;', 'int cobrar(Caja *c, int monto);', '#endif'],
    'src/caja.c': ['#include "caja.h"', '/* int falsa(int x) {', ' */', 'static int redondear(int x)', '{', '#ifdef EXACTO', '  return x;', '#else', '  return x + 1;', '#endif', '}', '', 'int', 'cobrar(Caja *c, int monto)', '{', '  return redondear(monto);', '}', '', 'enum estado { NULO, PAGADO };'],
    'src/main.c': ['#include "caja.h"', 'int main(int argc, char **argv) {', '  Caja c;', '  return cobrar(&c, 3); // cobrar(&c, 4)', '}'],
  }, { 'src/caja.h': 'Caja:3-5', 'src/caja.c': 'redondear:4-11 cobrar:14-17 estado:19-19' }, { cobrar: 'src/main.c:4', redondear: 'src/caja.c:16' }],
  ['C++', {
    'caja.hpp': ['namespace tienda {', 'int redondear(int x);', 'template <typename T>', 'class Caja : public Base<T> {', ' public:', '  explicit Caja(int total) : total_(total), abierta_(total != 0) {}', '  virtual ~Caja() = default;', '  int cobrar(int monto) const override {', '    return redondear(monto);', '  }', '  void vaciar();', ' private:', '  int total_;', '};', '}  // namespace tienda'],
    'caja.cpp': ['#include "caja.hpp"', 'int tienda::redondear(int x) { return x; }', 'template <typename T>', 'void Caja<T>::vaciar()', '{', '  const char* s = R"(', 'void falsa() {', ')";', '  total_ = 0;', '}', 'TEST(CajaTest, Cobra) {', '  c.vaciar();', '}'],
  }, { 'caja.hpp': 'tienda:1-1 Caja:4-14 Caja.Caja:6-6 Caja.cobrar:8-10', 'caja.cpp': 'tienda.redondear:2-2 Caja.vaciar:4-10 CajaTest.Cobra:11-13' }, { redondear: 'caja.hpp:9', vaciar: 'caja.cpp:12' }],
  ['Java', {
    'Caja.java': ['package tienda;', '', '@RestController', '@RequestMapping(', '    value = "/caja",', '    method = POST', ')', 'public class Caja extends Base implements Pagable {', '  private final Map<String, List<Integer>> xs = new HashMap<>();', '', '  public Caja() {', '    super();', '  }', '', '  @GetMapping("/total") public int total() { return 0; }', '', '  @Override', '  public <T extends Comparable<T>> List<T> cobrar(', '      final int monto,', '      String nota) throws IOException {', '    return redondear(monto);', '  }', '', '  private static int redondear(int x) {', '    return x;', '  }', '', '  interface Pagable {', '    void pagar(int x);', '  }', '}'],
    'Main.java': ['class Main {', '  void ir(Caja c) {', '    c.cobrar(3, "");', '  }', '}'],
  }, { 'Caja.java': 'Caja:8-31 Caja.Caja:11-13 Caja.total:15-15 Caja.cobrar:18-22 Caja.redondear:24-26 Caja.Pagable:28-30 Caja.Pagable.pagar:29-29' }, { cobrar: 'Main.java:3', redondear: 'Caja.java:21' }],
  ['C#', {
    'Caja.cs': ['namespace Tienda;', '', '[ApiController]', 'public sealed class Caja : Base, IPagable', '{', '    public int Total { get; set; }', '', '    [HttpPost("cobrar")]', '    public async Task<Dictionary<string, int>> CobrarAsync<T>(int monto)', '        where T : class', '    {', '        return await Redondear(monto);', '    }', '', '    private (int, string) Redondear(int x) => (x, "");', '', '    void IPagable.Pagar(int x) { }', '}', '', 'public record Boleta(int Monto);'],
    'Main.cs': ['class Main', '{', '    void Ir(Caja c)', '    {', '        c.CobrarAsync<int>(3);', '    }', '}'],
  }, { 'Caja.cs': 'Tienda:1-1 Caja:4-18 Caja.CobrarAsync:9-13 Caja.Redondear:15-15 Caja.Pagar:17-17 Boleta:20-20' }, { CobrarAsync: 'Main.cs:5', Redondear: 'Caja.cs:12' }],
  ['Dart', {
    'lib/caja.dart': ["import 'dart:io';", '', 'class Caja extends StatelessWidget {', '  const Caja({super.key, required this.total});', '  Caja.vacia() : this(total: 0);', '  factory Caja.fromJson(Map<String, dynamic> j) => Caja(total: 1);', '  final int total;', '', '  @override', '  Widget build(BuildContext context) {', '    return Text(formato(total));', '  }', '', '  int get doble => total * 2;', '}', '', 'String formato(int x) => "$x";'],
    'lib/main.dart': ['void main() {', '  runApp(Caja.vacia());', '}'],
  }, { 'lib/caja.dart': 'Caja:3-15 Caja.Caja:4-4 Caja.vacia:5-5 Caja.fromJson:6-6 Caja.build:10-12 formato:17-17' }, { formato: 'lib/caja.dart:11', vacia: 'lib/main.dart:2' }],
  ['Objective-C', {
    'Caja.h': ['#import <Foundation/Foundation.h>', '@interface Caja : NSObject', '- (void)cobrar:(int)monto con:(NSString *)nota;', '@end'],
    'Caja.m': ['#import "Caja.h"', '@implementation Caja', '- (void)cobrar:(int)monto con:(NSString *)nota {', '    [self redondear:monto];', '}', '', '+ (instancetype)vacia', '{', '    return [Caja new];', '}', '- (int)redondear:(int)x { return x; }', '@end', 'static int ayuda(int x) { return x; }'],
    'main.m': ['#import "Caja.h"', 'int main() {', '    [[Caja vacia] cobrar:3 con:@"x"];', '}'],
  }, { 'Caja.m': 'Caja:2-12 Caja.cobrar:3-5 Caja.vacia:7-10 Caja.redondear:11-11 ayuda:13-13' }, { redondear: 'Caja.m:4', vacia: 'main.m:3' }],
  ['Groovy', {
    'build.gradle': ['plugins {', "  id 'java'", '}', '', 'def version() {', '  return "1"', '}', '', 'task limpiar {', '  println version()', '}'],
  }, { 'build.gradle': 'version:5-7' }, { version: 'build.gradle:10' }],
  ['JavaScript', {
    'src/caja.js': ['#!/usr/bin/env node', "const x = require('x');", '', 'class Caja extends Base {', '  #total = 0;', '  constructor() {', '    super();', '  }', '  async #guardar() {', '    return `function falsa() {', '    `;', '  }', '  *recorrer() {', '    yield 1;', '  }', '  static crear = (a) => new Caja();', '  get total() {', '    return redondear(this.#total);', '  }', '}', '', 'export const redondear = (x) => x;', 'const enviar = async (', '  a,', '  b,', ') => {', '  await a;', '};', 'module.exports.pagar = function (x) {', '  return x;', '};', 'export default function principal() {}', 'const RUTAS = {', "  '/': principal,", '};'],
  }, { 'src/caja.js': 'Caja:4-20 Caja.constructor:6-8 Caja.guardar:9-12 Caja.recorrer:13-15 Caja.crear:16-16 Caja.total:17-19 redondear:22-22 enviar:23-28 pagar:29-31 principal:32-32 RUTAS:33-35' }, { redondear: 'src/caja.js:18' }],
  ['TypeScript y React', {
    'src/caja.tsx': ["import { memo } from 'react';", '', 'export interface Props {', '  total: number;', '}', 'type Estado = "a" | "b";', '', '@Injectable()', 'export class CajaService {', '  constructor(private readonly http: Http) {}', "  @HostListener('click', ['$event']) alPinchar(e: Event) {", '    this.cobrar(1);', '  }', '  private async cobrar<T>(monto: number): Promise<T> {', '    return this.http.post("/x");', '  }', '}', '', 'export const Boton = memo(function Boton({ total }: Props) {', '  return <b>{total}</b>;', '});', 'export const useCaja = <T,>(x: T) => {', '  return x;', '};', 'enum Color { Rojo }'],
  }, { 'src/caja.tsx': 'Props:3-5 Estado:6-6 CajaService:9-17 CajaService.constructor:10-10 CajaService.alPinchar:11-13 CajaService.cobrar:14-16 Boton:19-21 useCaja:22-24 Color:25-25' }, { cobrar: 'src/caja.tsx:12' }],
  ['Vue', {
    'Caja.vue': ['<template>', '  <p>Elige el type que prefieras</p>', '</template>', '', '<script setup lang="ts">', 'const total = ref(0);', 'function cobrar(x: number) {', '  total.value += x;', '}', '</script>', '', '<style>', '.a { color: red; }', '</style>'],
  }, { 'Caja.vue': 'cobrar:7-9' }, {}],
  ['Go', {
    'caja.go': ['package caja', '', 'type Caja struct {', '\ttotal int', '}', '', '// Cobrar cobra', 'func (c *Caja) Cobrar(monto int) (int, error) {', '\treturn redondear(monto), nil', '}', '', 'func redondear[T any](x T) T {', '\treturn x', '}', '', 'type Pagable interface {', '\tPagar() error', '}'],
  }, { 'caja.go': 'Caja:3-5 Cobrar:8-10 redondear:12-14 Pagable:16-18' }, { redondear: 'caja.go:9' }],
  ['Python', {
    'caja.py': ['from enum import Enum', '', '', '@dataclass(', '    frozen=True,', ')', 'class Caja(Base):', '    nombre = Campo(', '        largo(3),', '    )', '', '    @property', '    def total(self) -> int:', '        """def falsa():"""', '        return redondear(self._total)', '', '    async def cobrar(', '        self,', '        monto: int,', '    ) -> None:', '        def interna():', '            pass', '', '', 'def redondear(x): return x', 'LISTA = (', '    1,', ')'],
  }, { 'caja.py': 'Caja:7-22 Caja.total:13-15 Caja.cobrar:17-22 redondear:25-25' }, { redondear: 'caja.py:15' }],
  ['GDScript', {
    'jugador.gd': ['class_name Jugador', 'extends Node2D', '', '@export var vida := 3', '', 'func _ready() -> void:', '\t# herir(1)', '\therir(1)', '', '@rpc("any_peer") func herir(n: int) -> void:', '\tvida -= n', '', 'class Arma:', '\tfunc usar():', '\t\tpass'],
  }, { 'jugador.gd': 'Jugador:1-1 _ready:6-8 herir:10-11 Arma:13-15 Arma.usar:14-15' }, { herir: 'jugador.gd:8' }],
  ['Python con trampas', {
    'app/marca.js': ['\uFEFFfunction primera() {', '  return 1;', '}'],
    'app/tipos.py': ['from enum import Enum', 'class Estado(Enum):', '    PAGADO = 1', '', 'class Caja:', '    def cobrar(self):', '# un comentario al margen', '        return 3', '', '    def anular(self): pass', '', 'class CajaChica(Caja):', '    pass', '', 'async def tarde():', '    """', 'def falsa(): pass', '    """', '    return Caja()'],
    'app/rapido.pyx': ['cdef class Contador:', '    cdef int n', '    cpdef int sumar(self, int x):', '        return self.n + x', '', 'cdef inline int doble(int x) nogil:', '    return x * 2', '', 'def usar():', '    return doble(3)'],
  }, { 'app/marca.js': 'primera:1-3', 'app/tipos.py': 'Estado:2-3 Caja:5-10 Caja.cobrar:6-8 Caja.anular:10-10 CajaChica:12-13 tarde:15-19', 'app/rapido.pyx': 'Contador:1-4 Contador.sumar:3-4 doble:6-7 usar:9-10' }, { Caja: 'app/tipos.py:12 app/tipos.py:19', doble: 'app/rapido.pyx:10' }],
  ['Cuaderno de Jupyter', {
    'datos/limpieza.ipynb': JSON.stringify({ cells: [{ cell_type: 'markdown', source: ['def falsa():\n'] }, { cell_type: 'code', outputs: [{ text: ['def salida():\n'] }], source: ['def limpiar(xs):\n', '    return [x for x in xs if x]\n'] }, { cell_type: 'code', outputs: [], source: ['%matplotlib inline\n', 'limpiar([1, 2])'] }], nbformat: 4 }, null, 1),
  }, { 'datos/limpieza.ipynb': 'limpiar:19-20' }, { limpiar: 'datos/limpieza.ipynb:28' }],
  ['Svelte y Astro', {
    'src/Pago.svelte': ['<script>', '  export let monto;', '  function cobrar() {', '    return monto;', '  }', '</script>', '<pre>', 'function falsa() {', '}', '</pre>', '<button on:click={cobrar}>Pagar</button>', '<b>{cobrar()}</b>'],
    'src/Web.astro': ['---', 'const titulo = "x";', 'function saludar(n) {', '  return n;', '}', '---', '<h1>{saludar(titulo)}</h1>'],
  }, { 'src/Pago.svelte': 'cobrar:3-5', 'src/Web.astro': 'saludar:3-5' }, { cobrar: 'src/Pago.svelte:12', saludar: 'src/Web.astro:7' }],
];
for (const [leng, archivos, defs, usos] of CASOS) {
  const d = poner(path.join(base, leng.replace(/\W/g, '_')), archivos);
  for (const [f, quiero] of Object.entries(defs)) {
    const hay = define(archivos[f], f);
    caso(`${leng}: lo que define ${f}, con su principio y su fin`, hay === quiero, `quiero ${quiero}\n hay    ${hay}`);
  }
  for (const [n, quiero] of Object.entries(usos)) {
    const hay = llaman(d, n);
    caso(`${leng}: quién llama a ${n}`, hay === quiero, `quiero ${quiero}\n hay    ${hay}`);
  }
}

console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
