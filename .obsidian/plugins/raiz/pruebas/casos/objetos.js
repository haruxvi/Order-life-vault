// De qué clase es cada objeto en los lenguajes que las demás herramientas casi no miran: Pascal, VB, F#, PowerShell, OCaml, Crystal, SystemVerilog, Lua y Perl. Las marcas están explicadas en lib/marcas.js
module.exports = [
  ['OCaml: una clase hereda con inherit, y no de la de más abajo', '(*', { 'caja.ml': `
class base = object
  method cobrar x = x
end
class suelta = object
  method cobrar x = x + 1
end
class hija = object (self)
  inherit base
  method dos = self#cobrar 1 (*«base.cobrar !suelta.cobrar»*)
end
class otra = object (self)
  inherit suelta
  method tres = self#cobrar 2 (*«suelta.cobrar»*)
end
let ver () =
  let c = new hija in
  c#cobrar 3 (*«base.cobrar»*)
` }],
  ['Lua: tres maneras de heredar', '--', { 'madre.lua': `
local Madre = {}
Madre.__index = Madre
function Madre:cobrar(x)
  return x
end
return Madre
`, 'banco.lua': `
local Banco = {}
Banco.__index = Banco
function Banco:cobrar(x)
  return x
end
return Banco
`, 'hija.lua': `
local Madre = require("madre")
local Hija = setmetatable({}, { __index = Madre })
Hija.__index = Hija
function Hija:ver()
  self:cobrar(1) --«Madre.cobrar !Banco.cobrar»
end
return Hija
`, 'nieta.lua': `
local Madre = require("madre")
local Nieta = {}
Nieta.__index = Nieta
setmetatable(Nieta, { __index = Madre })
function Nieta:ver()
  self:cobrar(2) --«Madre.cobrar»
end
return Nieta
`, 'otra.lua': `
local Banco = require("banco")
local Otra = Banco:extend()
function Otra:ver()
  self:cobrar(3) --«Banco.cobrar»
end
return Otra
` }],
  ['JavaScript: una firma en varias líneas, con valores por defecto y su comentario', '//', { 'cajas.js': `
export class Caja {
  cobrar(x) {
    return x;
  }
}
export class Banco {
  cobrar(x) {
    return x;
  }
}
`, 'uso.js': `
import { Caja } from './cajas';
/**
 * @param {number} x
 * @param {Caja} caja
 */
export function ver(
  x,
  caja = otra(),
) {
  if (x) {
    caja.cobrar(1); //«Caja.cobrar»
  }
}
` }],
  ['Pascal: dos clases con el mismo método', '//', { 'cajas.pas': `
unit cajas;
interface
type
  TCaja = class
    procedure Cobrar(x: Integer);
  end;
  TBanco = class
    procedure Cobrar(x: Integer);
  end;
implementation
procedure TCaja.Cobrar(x: Integer);
begin
end;
procedure TBanco.Cobrar(x: Integer);
begin
end;
end.
`, 'uso.pas': `
unit uso;
interface
uses cajas;
implementation
procedure Ver;
var
  caja: TCaja;
  banco: TBanco;
begin
  caja := TCaja.Create;
  caja.Cobrar(1); //«TCaja.Cobrar»
  banco.Cobrar(2); //«TBanco.Cobrar»
end;
end.
` }],
  ['F#: dos clases con el mismo método', '//', { 'cajas.fs': `
module Cajas
type Caja() =
    member this.Cobrar(x: int) = x
type Banco() =
    member this.Cobrar(x: int) = x
`, 'uso.fs': `
module Uso
open Cajas
let ver () =
    let caja = Caja()
    let banco = Banco()
    caja.Cobrar(1) |> ignore //«Caja.Cobrar»
    banco.Cobrar(2) //«Banco.Cobrar»
` }],
  ['VB: dos clases con el mismo método', "'", { 'cajas.vb': `
Public Class Caja
    Public Function Cobrar(x As Integer) As Integer
        Return x
    End Function
End Class
Public Class Banco
    Public Function Cobrar(x As Integer) As Integer
        Return x
    End Function
End Class
`, 'uso.vb': `
Module Uso
    Sub Ver()
        Dim caja As New Caja()
        Dim banco As Banco = New Banco()
        caja.Cobrar(1) '«Caja.Cobrar»
        banco.Cobrar(2) '«Banco.Cobrar»
    End Sub
End Module
` }],
  ['PowerShell: dos clases con el mismo método', '#', { 'cajas.ps1': `
class Caja {
    [int] Cobrar([int]$x) {
        return $x
    }
}
class Banco {
    [int] Cobrar([int]$x) {
        return $x
    }
}
function Ver {
    $caja = [Caja]::new()
    [Banco]$banco = [Banco]::new()
    $caja.Cobrar(1) #«Caja.Cobrar»
    $banco.Cobrar(2) #«Banco.Cobrar»
}
` }],
  ['Pascal: campos, herencia, inherited, parámetros y lo que devuelve una función', '//', { 'cajas.pas': `
unit cajas;
interface
type
  TBase = class
    procedure Cobrar(x: Integer); virtual;
  end;
  TCaja = class(TBase)
    procedure Cobrar(x: Integer); override;
    procedure Cerrar;
  end;
  TBanco = class
    procedure Cobrar(x: Integer);
  end;
implementation
procedure TBase.Cobrar(x: Integer);
begin
end;
procedure TCaja.Cobrar(x: Integer);
begin
  inherited Cobrar(x); //«TBase.Cobrar»
end;
procedure TCaja.Cerrar;
begin
  Cobrar(1); //«TCaja.Cobrar»
  Self.Cobrar(2); //«TCaja.Cobrar»
end;
procedure TBanco.Cobrar(x: Integer);
begin
end;
end.
`, 'tienda.pas': `
unit tienda;
interface
uses cajas;
type
  TTienda = class
  private
    FCaja: TCaja;
    FBanco: TBanco;
  public
    function Otra: TBanco;
    procedure Ver(caja: TCaja; const banco: TBanco);
  end;
implementation
function TTienda.Otra: TBanco;
begin
  Result := FBanco;
end;
procedure TTienda.Ver(caja: TCaja; const banco: TBanco);
begin
  FCaja.Cobrar(1); //«TCaja.Cobrar»
  FBanco.Cobrar(2); //«TBanco.Cobrar»
  Self.FCaja.Cobrar(3); //«TCaja.Cobrar»
  caja.Cobrar(4); //«TCaja.Cobrar»
  banco.Cobrar(5); //«TBanco.Cobrar»
end;
end.
` }],
  ['VB: Me, MyBase, campos, parámetros y herencia', "'", { 'Cajas.vb': `
Public Class Base
    Public Overridable Function Cobrar(x As Integer) As Integer
        Return x
    End Function
End Class
Public Class Caja
    Inherits Base
    Public Overrides Function Cobrar(x As Integer) As Integer
        Return MyBase.Cobrar(x) '«Base.Cobrar»
    End Function
    Public Sub Cerrar()
        Me.Cobrar(1) '«Caja.Cobrar»
        Cobrar(2) '«Caja.Cobrar»
    End Sub
End Class
Public Class Banco
    Public Function Cobrar(x As Integer) As Integer
        Return x
    End Function
End Class
`, 'Tienda.vb': `
Public Class Tienda
    Private _caja As Caja
    Private ReadOnly _banco As New Banco()
    Public Sub Ver(ByVal otra As Caja, banco As Banco)
        _caja.Cobrar(1) '«Caja.Cobrar»
        _banco.Cobrar(2) '«Banco.Cobrar»
        Me._caja.Cobrar(3) '«Caja.Cobrar»
        otra.Cobrar(4) '«Caja.Cobrar»
        banco.Cobrar(5) '«Banco.Cobrar»
    End Sub
End Class
` }],
  ['F#: herencia, parámetros y miembros propios', '//', { 'Cajas.fs': `
module Cajas
type Base() =
    member this.Cobrar(x: int) = x
type Caja() =
    inherit Base()
    member this.Cerrar() = this.Cobrar(1) //«Base.Cobrar ?Hija.Cobrar»
type Banco() =
    member _.Cobrar(x: int) = x
type Hija() =
    inherit Caja()
    member this.Cobrar(x: int) = base.Cobrar(x) //«Base.Cobrar !Hija.Cobrar»
`, 'Uso.fs': `
module Uso
open Cajas
let ver (caja: Caja) (banco: Banco) =
    caja.Cobrar(1) |> ignore //«Base.Cobrar ?Hija.Cobrar»
    banco.Cobrar(2) //«Banco.Cobrar»
let otra () =
    let b = new Banco()
    b.Cobrar 3 //«Banco.Cobrar»
` }],
  ['PowerShell: herencia, parámetros, $this y New-Object', '#', { 'Cajas.ps1': `
class Base {
    [int] Cobrar([int]$x) {
        return $x
    }
}
class Caja : Base {
    [void] Cerrar() {
        $this.Cobrar(1) #«Base.Cobrar»
    }
}
class Banco {
    [Caja]$caja
    [int] Cobrar([int]$x) {
        return $this.caja.Cobrar($x) #«Base.Cobrar»
    }
}
`, 'Uso.ps1': `
. ./Cajas.ps1
function Ver {
    param(
        [Caja]$caja,
        [Parameter(Mandatory)][Banco]$banco
    )
    $caja.Cobrar(1) #«Base.Cobrar»
    $banco.Cobrar(2) #«Banco.Cobrar»
    $otra = New-Object Banco
    $otra.Cobrar(3) #«Banco.Cobrar»
    $mas = New-Object -TypeName 'Caja'
    $mas.Cobrar(4) #«Base.Cobrar»
}
` }],
  ['OCaml: objetos con tipo, y una función que se llama igual', '(*', { 'caja.ml': `
class caja = object
  method cobrar x = x
end
class banco = object
  method cobrar x = x + 1
end
let cobrar x = x * 2
let ver (c : caja) (b : banco) =
  let a = c#cobrar 1 in (*«caja.cobrar»*)
  let d = b#cobrar 2 in (*«banco.cobrar»*)
  a + d + cobrar 3 (*«!caja.cobrar !banco.cobrar»*)
` }],
  ['PowerShell: el constructor, y su clase nombrada como tipo', '#', { 'Cajas.ps1': `
class Caja {
    [int]$total
    Caja([int]$x) {
        $this.total = $x
    }
    [Caja] Copia() {
        return [Caja]::new($this.total) #«Caja.Caja»
    }
}
class Banco {
    [int]$total
    [Caja]$caja
    Banco([int]$x) {
        $this.total = $x
        $this.caja = New-Object Caja $x #«Caja.Caja !Banco.Banco»
    }
}
function Copia {
    param([Caja]$caja)
    $caja.Copia() #«Caja.Copia»
}
` }],
  ['VB: el constructor de cada clase', "'", { 'Cajas.vb': `
Public Class Base
    Public Sub New(x As Integer)
    End Sub
End Class
Public Class Caja
    Inherits Base
    Public Sub New(x As Integer)
        MyBase.New(x) '«Base.New !Caja.New»
        Dim b As New Banco(2) '«Banco.New !Caja.New»
    End Sub
End Class
Public Class Banco
    Public Sub New(x As Integer)
    End Sub
    Public Function Otra() As Caja
        Return New Caja(3) '«Caja.New !Banco.New»
    End Function
End Class
` }],
  ['Pascal: Result, un atributo, la declaración de otra clase y un objeto de otra librería', '//', { 'cajas.pas': `
unit cajas;
interface
type
  TCaja = class
    [Cobrar]
    procedure Cobrar(x: Integer);
    function Otra(x: Integer): TBanco;
  end;
  TBanco = class
    procedure cobrar(x: Integer);
  end;
implementation
procedure TCaja.Cobrar(x: Integer);
begin
end;
function TCaja.Otra(x: Integer): TBanco;
var
  lista: TStringList;
begin
  Result := TBanco.Create;
  Result.Cobrar(1); //«TBanco.cobrar !TCaja.Cobrar»
  lista.Cobrar(2); //«!TCaja.Cobrar !TBanco.cobrar»
end;
procedure TBanco.cobrar(x: Integer);
begin
end;
end.
` }],
  ['Perl: una clase creada con ->new', '#', { 'uso.pl': [
    'package Caja;',
    'sub new { return bless {}, shift; }',
    'sub cobrar { my ($s, $x) = @_; return $x; }',
    'package Banco;',
    'sub cobrar { my ($s, $x) = @_; return $x; }',
    'package main;',
    'sub usar {',
    '    my $caja = Caja->new();',
    '    $caja->cobrar(1); #«Caja.cobrar»',
    '    my $b = Banco->new;',
    '    $b->cobrar(1); #«Banco.cobrar»',
    '    Caja->new->cobrar(2); #«Caja.cobrar»',
    '    my $c = new Caja(1);',
    '    $c->cobrar(3); #«Caja.cobrar»',
    '}',
  ] }],
  ['Perl: con el constructor heredado', '#', { 'lib/Caja.pm': [
    'package Caja;',
    'use Moose;',
    'sub cobrar { my ($s, $x) = @_; return $x; }',
    '1;',
  ], 'lib/Banco.pm': [
    'package Banco;',
    'use Moose;',
    'sub cobrar { my ($s, $x) = @_; return $x; }',
    '1;',
  ], 'uso.pl': [
    'use Caja;',
    'use Banco;',
    'my $caja = Caja->new(x => 1);',
    '$caja->cobrar(1); #«Caja.cobrar»',
    'my $banco = Banco->new({ x => 1 });',
    '$banco->cobrar(1); #«Banco.cobrar»',
  ] }],
  ['VB: DirectCast, TryCast y CType dicen el tipo', "'", { 'uso.vb': [
    'Public Class Caja',
    '    Public Sub Cobrar(x As Integer)',
    '    End Sub',
    'End Class',
    'Public Class Banco',
    '    Public Sub Cobrar(x As Integer)',
    '    End Sub',
    'End Class',
    'Public Class Uso',
    '    Public Sub Usar(o As Object)',
    '        Dim a = DirectCast(o, Caja)',
    "        a.Cobrar(1) '«Caja.Cobrar»",
    '        Dim b = TryCast(o, Banco)',
    "        b.Cobrar(1) '«Banco.Cobrar»",
    "        CType(o, Caja).Cobrar(2) '«Caja.Cobrar»",
    "        DirectCast(o, Banco).Cobrar(2) '«Banco.Cobrar»",
    '    End Sub',
    'End Class',
  ] }],
  ['VB: un parámetro que se llama como una propiedad no la usa', "'", { 'uso.vb': [
    'Public Class Etiqueta',
    '    Public Property Texto As String',
    '    Public Function Largo() As Integer',
    "        Return Me.Texto.Length '«Etiqueta.Texto»",
    '    End Function',
    'End Class',
    'Public Class Otra',
    '    Public Sub Poner(texto As String, x As Integer)',
    '        Dim e As New Etiqueta()',
    "        e.Texto = texto '«Etiqueta.Texto»",
    '    End Sub',
    '    Public Sub Nada(ByVal texto As String)',
    '        Console.WriteLine(texto)',
    '    End Sub',
    'End Class',
  ] }],
  ['F#: conversiones y pertenencia', '//', { 'uso.fs': [
    'module Uso',
    'type Caja() =',
    '    member this.Cobrar(x: int) = x',
    'type Banco() =',
    '    member this.Cobrar(x: int) = x',
    'let usar (o: obj) =',
    '    let a = o :?> Caja',
    '    a.Cobrar(1) |> ignore //«Caja.Cobrar»',
    '    (o :?> Banco).Cobrar(2) |> ignore //«Banco.Cobrar»',
    '    match o with',
    '    | :? Caja as c -> c.Cobrar(3) //«Caja.Cobrar»',
    '    | _ -> 0',
  ] }],
  ['Pascal: as e is', '//', { 'uso.pas': [
    'unit uso;',
    'interface',
    'type',
    '  TCaja = class',
    '    procedure Cobrar(x: Integer);',
    '  end;',
    '  TBanco = class',
    '    procedure Cobrar(x: Integer);',
    '  end;',
    'implementation',
    'procedure TCaja.Cobrar(x: Integer);',
    'begin',
    'end;',
    'procedure TBanco.Cobrar(x: Integer);',
    'begin',
    'end;',
    'procedure Usar(o: TObject);',
    'begin',
    '  (o as TCaja).Cobrar(1); //«TCaja.Cobrar»',
    '  TBanco(o).Cobrar(2); //«TBanco.Cobrar»',
    '  with TCaja(o) do Cobrar(3); //«TCaja.Cobrar»',
    'end;',
    'end.',
  ] }],
  ['SystemVerilog: clases, herencia y estáticos', '//', { 'uso.sv': [
    'package caja_pkg;',
    '  class Caja;',
    '    int total;',
    '    function new(int x);',
    '      total = x;',
    '    endfunction',
    '    virtual function int cobrar(int x);',
    '      return x;',
    '    endfunction',
    '    static function Caja crear();',
    '      Caja c = new(1);',
    '      return c;',
    '    endfunction',
    '  endclass',
    '  class Banco;',
    '    function int cobrar(int x);',
    '      return x;',
    '    endfunction',
    '  endclass',
    '  class CajaChica extends Caja;',
    '    function int doble(int x);',
    '      return cobrar(x) + this.cobrar(x); //«Caja.cobrar»',
    '    endfunction',
    '  endclass',
    'endpackage',
    'module uso;',
    '  import caja_pkg::*;',
    '  Caja caja;',
    '  Banco banco = new;',
    '  initial begin',
    '    caja = new(1);',
    '    caja.cobrar(1); //«Caja.cobrar»',
    '    banco.cobrar(1); //«Banco.cobrar»',
    '    Caja::crear().cobrar(2); //«Caja.cobrar»',
    '  end',
    'endmodule',
  ] }],
  ['Crystal: parámetros con tipo', '#', { 'uso.cr': [
    'class Caja',
    '  def cobrar(x)',
    '    x',
    '  end',
    'end',
    'class Banco',
    '  def cobrar(x)',
    '    x',
    '  end',
    'end',
    'def usar(caja : Caja, banco : Banco?, otra : Caja | Nil)',
    '  caja.cobrar(1) #«Caja.cobrar»',
    '  banco.try &.cobrar(1) #«?Caja.cobrar ?Banco.cobrar»',
    '  otra.cobrar(1) #«Caja.cobrar»',
    'end',
  ] }],
  ['VB: With … End With y New … With { }', "'", { 'uso.vb': [
    'Public Class Caja',
    '    Public Property Total As Integer',
    '    Public Property Fondo As Banco',
    '    Public Function Cobrar(x As Integer) As Integer',
    '        Return x',
    '    End Function',
    'End Class',
    'Public Class Banco',
    '    Public Property Total As Integer',
    '    Public Function Cobrar(x As Integer) As Integer',
    '        Return x',
    '    End Function',
    'End Class',
    'Public Class Uso',
    '    Public Property Chica As New Caja With {',
    "        .Total = 3 '«Caja.Total»",
    '    }',
    '    Public Sub Usar(c As Caja, b As Banco)',
    '        With c',
    "            .Cobrar(1) '«Caja.Cobrar»",
    "            .Total = .Cobrar(2) '«Caja.Cobrar Caja.Total»",
    '            If b.Total > 1 Then \'«Banco.Total»',
    "                .Cobrar(3) '«Caja.Cobrar»",
    '            End If',
    "            .Fondo.Cobrar(4) '«Banco.Cobrar Caja.Fondo»",
    '            With b',
    "                .Cobrar(5) '«Banco.Cobrar»",
    '            End With',
    "            Console.WriteLine(.Total) '«Caja.Total»",
    '        End With',
    "        Dim d = New Banco() With {.Total = 3} '«Banco.Total»",
    "        Dim e = New Caja() With {.Total = b.Cobrar(1), .Fondo = b} '«Caja.Total Banco.Cobrar Caja.Fondo»",
    "        b.Cobrar(6) '«Banco.Cobrar»",
    '    End Sub',
    'End Class',
  ] }],
  ['Pascal: with … do', '//', { 'uso.pas': [
    'unit uso;',
    'interface',
    'type',
    '  TBanco = class',
    '    procedure Cobrar(x: Integer);',
    '  end;',
    '  TCaja = class',
    '    Fondo: TBanco;',
    '    procedure Cobrar(x: Integer);',
    '    procedure Cerrar;',
    '  end;',
    '  TUso = class',
    '    FCaja: TCaja;',
    '    procedure Cobrar(x: Integer);',
    '    procedure Usar(b: TBanco; l: TStringList);',
    '  end;',
    'implementation',
    'procedure TBanco.Cobrar(x: Integer);',
    'begin',
    'end;',
    'procedure TCaja.Cobrar(x: Integer);',
    'begin',
    'end;',
    'procedure TCaja.Cerrar;',
    'begin',
    'end;',
    'procedure TUso.Cobrar(x: Integer);',
    'begin',
    'end;',
    'procedure TUso.Usar(b: TBanco; l: TStringList);',
    'begin',
    '  Cobrar(0); //«TUso.Cobrar»',
    '  with FCaja do',
    '  begin',
    '    Cobrar(1); //«TCaja.Cobrar»',
    '    if x > 1 then',
    '      Cobrar(2); //«TCaja.Cobrar»',
    '  end;',
    '  with b do Cobrar(3); //«TBanco.Cobrar»',
    '  with FCaja, b do Cobrar(4); //«TBanco.Cobrar»',
    '  with b do begin Cobrar(5); Cobrar(6); end; //«TBanco.Cobrar»',
    '  with b do Cobrar(7); Cobrar(8); //«TBanco.Cobrar TUso.Cobrar»',
    '  with b, FCaja do Cerrar; //«TCaja.Cerrar»',
    '  with l do',
    '    Cobrar(9); //«?TUso.Cobrar»',
    '  with FCaja do',
    '    begin',
    '      Fondo.Cobrar(10); //«TBanco.Cobrar»',
    '    end;',
    '  Cobrar(11); //«TUso.Cobrar»',
    'end;',
    'end.',
  ] }],
  ['VB: lo que devuelve una función o una propiedad', "'", { 'uso.vb': [
    'Public Class Caja',
    '    Public Property Fondo As Banco',
    '    Public Function Cobrar(x As Integer) As Integer',
    '        Return x',
    '    End Function',
    '    Public Shared Function Crear(n As Integer) As Caja',
    '        Return New Caja()',
    '    End Function',
    '    Public ReadOnly Property Mayor() As Banco',
    '        Get',
    '            Return Fondo',
    '        End Get',
    '    End Property',
    'End Class',
    'Public Class Banco',
    '    Public Function Cobrar(x As Integer) As Integer',
    '        Return x',
    '    End Function',
    'End Class',
    'Public Module Uso',
    '    Public Function Abrir() As Caja',
    '        Return New Caja()',
    '    End Function',
    '    Public Sub Usar(cajas As List(Of Caja), porNombre As Dictionary(Of String, Banco), arr() As Banco)',
    "        Abrir().Cobrar(1) '«Caja.Cobrar»",
    "        Caja.Crear(1).Cobrar(2) '«Caja.Cobrar»",
    "        Dim c = Caja.Crear(2)",
    "        c.Cobrar(3) '«Caja.Cobrar»",
    "        c.Fondo.Cobrar(4) '«Banco.Cobrar»",
    "        c.Mayor.Cobrar(5) '«Banco.Cobrar»",
    '        For Each y In cajas',
    "            y.Cobrar(6) '«Caja.Cobrar»",
    '        Next',
    '        For Each z As Banco In arr',
    "            z.Cobrar(7) '«Banco.Cobrar»",
    '        Next',
    "        cajas(0).Cobrar(8) '«Caja.Cobrar»",
    "        porNombre(\"a\").Cobrar(9) '«Banco.Cobrar»",
    "        cajas.First().Cobrar(10) '«Caja.Cobrar»",
    '    End Sub',
    'End Module',
  ] }],
  ['Pascal: lo que devuelve una función, sus campos y propiedades', '//', { 'uso.pas': [
    'unit uso;',
    'interface',
    'type',
    '  TBanco = class',
    '    procedure Cobrar(x: Integer);',
    '  end;',
    '  TCaja = class',
    '  private',
    '    FFondo: TBanco;',
    '  public',
    '    procedure Cobrar(x: Integer);',
    '    class function Crear: TCaja;',
    '    function Mayor(x: Integer): TBanco;',
    '    property Fondo: TBanco read FFondo write FFondo;',
    '  end;',
    '  TCajas = array of TCaja;',
    'function Abrir: TCaja;',
    'implementation',
    'procedure TBanco.Cobrar(x: Integer);',
    'begin',
    'end;',
    'procedure TCaja.Cobrar(x: Integer);',
    'begin',
    'end;',
    'class function TCaja.Crear: TCaja;',
    'begin',
    '  Result := TCaja.Create;',
    'end;',
    'function TCaja.Mayor(x: Integer): TBanco;',
    'begin',
    '  Result := FFondo;',
    'end;',
    'function Abrir: TCaja;',
    'begin',
    '  Result := TCaja.Create;',
    'end;',
    'procedure Usar(l: TList<TCaja>; a: array of TBanco);',
    'var',
    '  c: TCaja;',
    '  x: TBanco;',
    'begin',
    '  Abrir.Cobrar(1); //«TCaja.Cobrar»',
    '  Abrir().Cobrar(2); //«TCaja.Cobrar»',
    '  TCaja.Crear.Cobrar(3); //«TCaja.Cobrar»',
    '  c := TCaja.Crear;',
    '  c.Cobrar(4); //«TCaja.Cobrar»',
    '  c.Fondo.Cobrar(5); //«TBanco.Cobrar»',
    '  c.Mayor(1).Cobrar(6); //«TBanco.Cobrar»',
    '  l[0].Cobrar(7); //«TCaja.Cobrar»',
    '  a[0].Cobrar(8); //«TBanco.Cobrar»',
    '  for x in a do',
    '    x.Cobrar(9); //«TBanco.Cobrar»',
    'end;',
    'end.',
  ] }],
  ['F#: lo que devuelve una función', '//', { 'uso.fs': [
    'module Uso',
    'type Banco() =',
    '    member this.Cobrar(x: int) = x',
    'type Caja() =',
    '    member val Fondo = Banco() with get, set',
    '    member this.Cobrar(x: int) = x',
    '    member this.Mayor() : Banco = Banco()',
    '    static member Crear() = Caja()',
    'let abrir () = Caja()',
    'let abrirOtra () : Banco =',
    '    Banco()',
    'let usar (cajas: Caja list) (bancos: Banco[]) =',
    '    let c = abrir ()',
    '    c.Cobrar(1) |> ignore //«Caja.Cobrar»',
    '    let b = abrirOtra ()',
    '    b.Cobrar(2) |> ignore //«Banco.Cobrar»',
    '    Caja.Crear().Cobrar(3) |> ignore //«Caja.Cobrar»',
    '    c.Mayor().Cobrar(4) |> ignore //«Banco.Cobrar»',
    '    c.Fondo.Cobrar(5) |> ignore //«Banco.Cobrar»',
    '    for x in cajas do',
    '        x.Cobrar(6) |> ignore //«Caja.Cobrar»',
    '    bancos |> Array.iter (fun y -> y.Cobrar(7) |> ignore) //«Banco.Cobrar»',
    '    cajas |> List.map (fun z -> z.Cobrar(8)) |> ignore //«Caja.Cobrar»',
    '    bancos.[0].Cobrar(9) //«Banco.Cobrar»',
  ] }],
  ['PowerShell: lo que devuelve una función', '#', { 'uso.ps1': [
    'class Banco {',
    '    [int] Cobrar([int]$x) { return $x }',
    '}',
    'class Caja {',
    '    [Banco] $Fondo',
    '    [int] Cobrar([int]$x) { return $x }',
    '    [Banco] Mayor() { return $this.Fondo }',
    '    static [Caja] Crear() { return [Caja]::new() }',
    '}',
    'function New-Caja {',
    '    return [Caja]::new()',
    '}',
    'function Open-Banco {',
    '    [OutputType([Banco])]',
    '    param($x)',
    '    [Banco]::new()',
    '}',
    'function Use-Caja([Caja[]]$cajas) {',
    '    $c = New-Caja',
    '    $c.Cobrar(1) #«Caja.Cobrar»',
    '    (New-Caja).Cobrar(2) #«Caja.Cobrar»',
    '    $b = Open-Banco 3',
    '    $b.Cobrar(3) #«Banco.Cobrar»',
    '    [Caja]::Crear().Cobrar(4) #«Caja.Cobrar»',
    '    $c.Mayor().Cobrar(5) #«Banco.Cobrar»',
    '    $c.Fondo.Cobrar(6) #«Banco.Cobrar»',
    '    foreach ($y in $cajas) {',
    '        $y.Cobrar(7) #«Caja.Cobrar»',
    '    }',
    '    $cajas[0].Cobrar(8) #«Caja.Cobrar»',
    '    $cajas | ForEach-Object { $_.Cobrar(9) } #«Caja.Cobrar»',
    '}',
  ] }],
  ['OCaml: lo que devuelve una función', '(*', { 'uso.ml': [
    'class banco = object',
    '  method cobrar x = x',
    'end',
    'class caja = object',
    '  val fondo = new banco',
    '  method fondo = fondo',
    '  method cobrar x = x',
    '  method mayor : banco = new banco',
    'end',
    'let abrir () = new caja',
    'let abrir_otra () : banco = new banco',
    'let usar (cajas : caja list) =',
    '  let c = abrir () in',
    '  ignore (c#cobrar 1); (*«caja.cobrar»*)',
    '  let b = abrir_otra () in',
    '  ignore (b#cobrar 2); (*«banco.cobrar»*)',
    '  ignore ((abrir ())#cobrar 3); (*«caja.cobrar»*)',
    '  ignore (c#mayor#cobrar 4); (*«banco.cobrar»*)',
    '  List.iter (fun y -> ignore (y#cobrar 5)) cajas (*«?caja.cobrar ?banco.cobrar»*)',
  ] }],
  ['Crystal: lo que devuelve un método', '#', { 'uso.cr': [
    'class Banco',
    '  def cobrar(x)',
    '    x',
    '  end',
    'end',
    'class Caja',
    '  getter fondo : Banco',
    '  property otro = Banco.new',
    '  def initialize(@fondo : Banco)',
    '  end',
    '  def cobrar(x)',
    '    x',
    '  end',
    '  def self.crear : Caja',
    '    Caja.new(Banco.new)',
    '  end',
    '  def mayor : Banco',
    '    @fondo',
    '  end',
    'end',
    'def usar(cajas : Array(Caja))',
    '  c = Caja.crear',
    '  c.cobrar(1) #«Caja.cobrar»',
    '  c.mayor.cobrar(2) #«Banco.cobrar»',
    '  c.fondo.cobrar(3) #«Banco.cobrar»',
    '  cajas.each { |y| y.cobrar(4) } #«Caja.cobrar»',
    '  cajas.each do |z|',
    '    z.cobrar(5) #«Caja.cobrar»',
    '  end',
    '  cajas[0].cobrar(6) #«Caja.cobrar»',
    '  c.otro.cobrar(7) #«Banco.cobrar»',
    'end',
  ] }],
  ['SystemVerilog: arreglos y campos', '//', { 'uso.sv': [
    'package p;',
    '  class Banco;',
    '    function int cobrar(int x);',
    '      return x;',
    '    endfunction',
    '  endclass',
    '  class Caja;',
    '    Banco fondo;',
    '    rand Banco otro;',
    '    function int cobrar(int x);',
    '      return x;',
    '    endfunction',
    '    function Banco mayor();',
    '      return fondo;',
    '    endfunction',
    '  endclass',
    '  class Uso #(type T = Caja);',
    '    Caja cajas[$];',
    '    Banco porId[string];',
    '    task usar();',
    '      cajas[0].cobrar(1); //«Caja.cobrar»',
    '      porId["a"].cobrar(2); //«Banco.cobrar»',
    '      cajas[0].fondo.cobrar(3); //«Banco.cobrar»',
    '      cajas[0].mayor().cobrar(4); //«Banco.cobrar»',
    '      foreach (cajas[i]) cajas[i].cobrar(5); //«Caja.cobrar»',
    '    endtask',
    '  endclass',
    'endpackage',
  ] }],
  ['VB: dentro de la propia clase, y en otra que no la usa', "'", {
    'uso.vb': [
      'Public Class Etiqueta',
      '    Public Property Texto As String',
      '    Public Sub Vaciar()',
      `        Texto = "" '«Etiqueta.Texto»`,
      '    End Sub',
      '    Public Sub Poner(texto As String)',
      '        Dim x = texto',
      `        Me.Texto = x '«Etiqueta.Texto»`,
      '    End Sub',
      'End Class',
      'Public Class Otra',
      '    Public Sub Ver()',
      `        Dim texto = "a"`,
      '        Mostrar(texto)',
      '    End Sub',
      'End Class',
    ],
  }],
  ['VB: arreglos, varias en un Dim y una propiedad que da una lista', "'", {
    'uso.vb': [
      'Public Class Caja',
      '    Public Function Cobrar(x As Integer) As Integer',
      '        Return x',
      '    End Function',
      'End Class',
      'Public Class Banco',
      '    Public Function Cobrar(x As Integer) As Integer',
      '        Return x',
      '    End Function',
      'End Class',
      'Public Class Tienda',
      '    Public ReadOnly Property Cajas As List(Of Caja)',
      '    Public ReadOnly Property Bancos As List(Of Banco)',
      'End Class',
      'Public Class Uso',
      '    Public Sub Usar(tienda As Tienda)',
      '        Dim filas(3) As Caja',
      '        Dim uno, dos As Banco',
      `        filas(0).Cobrar(1) '«Caja.Cobrar»`,
      `        uno.Cobrar(2) '«Banco.Cobrar»`,
      `        dos.Cobrar(3) '«Banco.Cobrar»`,
      `        tienda.Cajas(0).Cobrar(4) '«Caja.Cobrar»`,
      `        tienda.Bancos(1).Cobrar(5) '«Banco.Cobrar»`,
      '    End Sub',
      'End Class',
    ],
  }],
  ['SystemVerilog: lo que recibe una tarea y los campos', '//', {
    'uso.sv': [
      'package tienda;',
      '  class Caja;',
      '    function int cobrar(int x);',
      '      return x;',
      '    endfunction',
      '  endclass',
      '  class Banco;',
      '    function int cobrar(int x);',
      '      return x;',
      '    endfunction',
      '  endclass',
      '  class Uso;',
      '    rand Caja azar;',
      '    local Banco propio;',
      '    task usar(input Caja a, ref Banco b, output Caja c);',
      '      a.cobrar(1); //«Caja.cobrar»',
      '      b.cobrar(2); //«Banco.cobrar»',
      '      c.cobrar(3); //«Caja.cobrar»',
      '      azar.cobrar(4); //«Caja.cobrar»',
      '      propio.cobrar(5); //«Banco.cobrar»',
      '    endtask',
      '  endclass',
      'endpackage',
    ],
  }],
  ['F#: el tipo anotado, la última línea y comparar', '//', {
    'uso.fs': [
      'module Uso',
      'type Caja() =',
      '    member val Total = 0 with get, set',
      '    member this.Cobrar(x: int) = x',
      'type Banco() =',
      '    member val Total = 0 with get, set',
      '    member this.Cobrar(x: int) = x',
      `let abrir () : Caja = traer "caja"`,
      'let armar () =',
      '    let b = Banco()',
      '    b',
      'let usar (c: Caja) (z: Banco) =',
      '    let a = abrir ()',
      '    a.Cobrar(1) |> ignore //«Caja.Cobrar»',
      '    let b = armar ()',
      '    b.Cobrar(2) |> ignore //«Banco.Cobrar»',
      '    if c.Total = 3 then c.Cobrar(3) |> ignore //«Caja.Total Caja.Cobrar»',
      '    z.Total <- 4 //«Banco.Total»',
    ],
  }],
  ['PowerShell: el tipo que dice un método o una función', '#', {
    'uso.ps1': [
      'class Caja {',
      '    [int] Cobrar([int]$x) { return $x }',
      '}',
      'class Banco {',
      '    [int] Cobrar([int]$x) { return $x }',
      '}',
      'class Fabrica {',
      '    [Caja] Abrir() { return (Get-Algo) }',
      '    [Banco] Otro() {',
      '        return (Get-Algo)',
      '    }',
      '}',
      'function Get-Caja {',
      '    [OutputType([Caja])]',
      '    param([string]$nombre)',
      '    Get-Algo $nombre',
      '}',
      'function Usar([Fabrica]$f) {',
      '    $f.Abrir().Cobrar(1) #«Caja.Cobrar»',
      '    $f.Otro().Cobrar(2) #«Banco.Cobrar»',
      `    $c = Get-Caja "a"`,
      '    $c.Cobrar(3) #«Caja.Cobrar»',
      '}',
    ],
  }],
  ['Pascal: una función sin paréntesis, y una propiedad de otra clase que se llama igual', '//', {
    'uso.pas': [
      'unit uso;',
      'interface',
      'type',
      '  TCaja = class',
      '    procedure Cobrar(x: Integer);',
      '  end;',
      '  TBanco = class',
      '    procedure Cobrar(x: Integer);',
      '  end;',
      '  TOtra = class',
      '  private',
      '    FCobrar: Integer;',
      '  public',
      '    property Cobrar: Integer read FCobrar;',
      '  end;',
      'function Abrir: TCaja;',
      'function Contar: Integer;',
      'implementation',
      'procedure TCaja.Cobrar(x: Integer);',
      'begin',
      'end;',
      'procedure TBanco.Cobrar(x: Integer);',
      'begin',
      'end;',
      'function Abrir: TCaja;',
      'begin',
      '  Result := TCaja.Create;',
      'end;',
      'function Contar: Integer;',
      'begin',
      '  Result := 3;',
      'end;',
      'procedure Usar(b: TBanco);',
      'begin',
      '  Abrir.Cobrar(1); //«TCaja.Cobrar»',
      '  b.Cobrar(2); //«TBanco.Cobrar»',
      '  if Contar = 3 then Exit; //«Contar»',
      'end;',
      'end.',
    ],
  }],
  ['Scala: lo último del cuerpo es lo que devuelve', '//', {
    'Uso.scala': [
      'package tienda',
      'class Caja {',
      '  def cobrar(x: Int): Int = x',
      '  def con(x: Int): Caja = this',
      '}',
      'class Banco {',
      '  def cobrar(x: Int): Int = x',
      '}',
      'object Uso {',
      '  def armar() = {',
      '    val b = new Banco()',
      '    b',
      '  }',
      '  def abrir() =',
      '    val c = new Caja()',
      '    c',
      '  def otra(',
      '      x: Int,',
      '      y: Int',
      '  ) = // con dos',
      '    val c = new Caja()',
      '    val b = new Banco()',
      '    b',
      '  def larga() =',
      '    val b = new Banco()',
      '    hacer(b)',
      '      .con(new Caja())',
      '  def usar() = {',
      '    val b = armar()',
      '    b.cobrar(1) //«Banco.cobrar»',
      '    val c = abrir()',
      '    c.cobrar(2) //«Caja.cobrar»',
      '    otra(1, 2).cobrar(3) //«Banco.cobrar»',
      '    larga().cobrar(4) //«?Caja.cobrar ?Banco.cobrar»',
      '  }',
      '}',
    ],
  }],
  ['F# y OCaml: el cuerpo empieza después de un comentario o de una firma larga', '//', {
    'uso.fs': [
      'module Uso',
      'type Caja() =',
      '    member this.Cobrar(x: int) = x',
      'type Banco() =',
      '    member this.Cobrar(x: int) = x',
      'let armar () = // el banco',
      '    let c = Caja()',
      '    let b = Banco()',
      '    b',
      'let larga',
      '    (x: int)',
      '    (y: int) =',
      '    let b = Banco()',
      '    let c = Caja()',
      '    c',
      'let usar () =',
      '    let b = armar ()',
      '    b.Cobrar(1) |> ignore //«Banco.Cobrar»',
      '    let c = larga 1 2',
      '    c.Cobrar(2) |> ignore //«Caja.Cobrar»',
    ],
  }],
  ['Pascal: una función de otra unidad, declarada en interface y en implementation', '//', {
    'uso.pas': [
      'unit uso;',
      'interface',
      'type',
      '  TCaja = class',
      '    procedure Cobrar(x: Integer);',
      '  end;',
      '  TBanco = class',
      '    procedure Cobrar(x: Integer);',
      '  end;',
      'function Abrir: TCaja;',
      'function Banco(x: Integer): TBanco;',
      'implementation',
      'procedure TCaja.Cobrar(x: Integer);',
      'begin',
      'end;',
      'procedure TBanco.Cobrar(x: Integer);',
      'begin',
      'end;',
      'function Abrir: TCaja;',
      'begin',
      '  Result := TCaja.Create;',
      'end;',
      'function Banco(x: Integer): TBanco;',
      'begin',
      '  Result := TBanco.Create;',
      'end;',
      'end.',
    ],
    'otra.pas': [
      'unit otra;',
      'interface',
      'uses uso;',
      'implementation',
      'procedure Usar;',
      'begin',
      '  Abrir.Cobrar(1); //«TCaja.Cobrar»',
      '  Banco(2).Cobrar(3); //«TBanco.Cobrar»',
      'end;',
      'end.',
    ],
  }],
  ['F#: una interfaz puesta en una sola línea define, no llama', '//', {
    'uso.fs': [
      'module Uso',
      'type IVer =',
      '    abstract member Cobrar : int -> int',
      'type Caja() =',
      '    member this.Cobrar(x: int) = x',
      'type Suelta() =',
      '    interface IVer with member this.Cobrar x = x + 1',
      'type Otra() = interface IVer with member _.Cobrar x = x + 2',
      'let usar (c: Caja) =',
      '    c.Cobrar(1) //«Caja.Cobrar»',
    ],
  }],
  ['Ruby: dos puntos seguidos son un rango, no un objeto', '#', {
    'caja.rb': [
      'class Caja',
      '  def cobrar(x)',
      '    x',
      '  end',
      '  def rango(b)',
      '    (b..cobrar(2)).to_a #«Caja.cobrar»',
      '    (b...cobrar(3)).to_a #«Caja.cobrar»',
      '    otro.cobrar(4) #«?Caja.cobrar ?Banco.cobrar»',
      '  end',
      'end',
      'class Banco',
      '  def cobrar(x)',
      '    x + 1',
      '  end',
      'end',
    ],
  }],
  ['Dart: tres puntos meten una lista en otra', '//', {
    'caja.dart': [
      'class Caja {',
      '  List<int> cobrar(int x) {',
      '    return [x];',
      '  }',
      '  List<int> todo() {',
      '    return [...cobrar(1), ...?cobrar(2)]; //«Caja.cobrar»',
      '  }',
      '}',
      'class Banco {',
      '  List<int> cobrar(int x) {',
      '    return [x + 1];',
      '  }',
      '}',
      'List<int> ver(Banco b) {',
      '  return [...b.cobrar(3)]; //«Banco.cobrar»',
      '}',
    ],
  }],
  ['Dart: dos puntos piden algo al mismo objeto', '//', {
    'caja.dart': [
      'class Caja {',
      '  int cobrar(int x) {',
      '    return x;',
      '  }',
      '  Banco banco() {',
      '    return Banco();',
      '  }',
      '}',
      'class Banco {',
      '  int cobrar(int x) {',
      '    return x + 1;',
      '  }',
      '}',
      'void armar(Banco b, Caja c) {',
      '  final d = Caja()',
      '    ..cobrar(1) //«Caja.cobrar»',
      '    ..cobrar(2); //«Caja.cobrar»',
      '  b..cobrar(3); //«Banco.cobrar»',
      '  c..banco()..cobrar(4); //«Caja.cobrar»',
      '  c.banco()..cobrar(5); //«Banco.cobrar»',
      '  final e = Banco()..cobrar(6)..cobrar(7); //«Banco.cobrar»',
      '}',
    ],
  }],
  ['F# y Scala: la última línea es solo el final de algo más largo', '//', {
    'uso.fs': [
      'module Uso',
      'type Caja() =',
      '    member this.Cobrar(x: int) = x',
      'type Banco() =',
      '    member this.Cobrar(x: int) = x',
      'let larga () =',
      '    hacer',
      '        (Banco())',
      'let usar () =',
      '    let b = larga ()',
      '    b.Cobrar(1) |> ignore //«?Caja.Cobrar ?Banco.Cobrar»',
    ],
  }],
  ['Scala: lo que recibe la última llamada no es lo que devuelve', '//', {
    'Uso.scala': [
      'class Caja {',
      '  def cobrar(x: Int): Int = x',
      '}',
      'class Banco {',
      '  def cobrar(x: Int): Int = x',
      '}',
      'object Uso {',
      '  def larga() =',
      '    hacer(',
      '      new Banco())',
      '  def usar() = {',
      '    larga().cobrar(1) //«?Caja.cobrar ?Banco.cobrar»',
      '  }',
      '}',
    ],
  }],
];
