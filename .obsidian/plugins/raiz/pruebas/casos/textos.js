// Textos, comentarios y expresiones que parecen llamadas. Cada caso: nombre, cómo se comenta en ese lenguaje y sus archivos. Las marcas están explicadas en lib/marcas.js
// ¤ es una comilla invertida y § un signo $: así el código de cada lenguaje se escribe tal cual, con sus barras
const tal = (archivos) => Object.fromEntries(Object.entries(archivos).map(([f, t]) => [f, t.replace(/¤/g, '`').replace(/§/g, '$')]));
module.exports = [
  ['Un texto o un comentario no llaman a nadie, salvo el código que llevan dentro: con llaves', '//', tal({
    'a.js': String.raw`
export function cobrar_js(x) { return x; }
const a = "cobrar_js(1)";
const b = 'it\'s cobrar_js(2)';
const c = ¤cobrar_js(3) §{cobrar_js(4)}¤; //«cobrar_js»
const d = /"/.test(a) || cobrar_js(5); //«cobrar_js»
const e = a.replace(/[¤'"]/g, '') + cobrar_js(6); // cobrar_js(7) //«cobrar_js»
/* cobrar_js(8) */ cobrar_js(9); //«cobrar_js»
const f = "§{cobrar_js(10)}";
const g = 1; // cobrar_js(11)
const h = 1; /* cobrar_js(12) */
const i = x ? /cobrar_js(13)/ : /[/"]/.test(cobrar_js(14)); //«cobrar_js»
const j = 6 / 2; const k = "/"; cobrar_js(15); //«cobrar_js»
const m = '\\'; cobrar_js(16); //«cobrar_js»
const n = ¤§{ { a: "}" }.a } cobrar_js(17)¤;
const o = ¤\¤ cobrar_js(18) \§{cobrar_js(19)}¤;
`,
    'a.go': String.raw`
package a

func CobrarGo(x int) int { return x }

var a = "CobrarGo(1)"
var b = ¤CobrarGo(2) \¤
var c = CobrarGo(3) // CobrarGo(4) //«CobrarGo»
var d = '"'
var e = CobrarGo(5) + int('\'') + CobrarGo(6) //«CobrarGo»
var f = ¤\¤ + CobrarGo(7) + ¤CobrarGo(8)¤ //«CobrarGo»
var g = 1 // CobrarGo(9)
var h = 1 /* CobrarGo(10) */
`,
    'a.rs': String.raw`
pub fn cobrar_rs(x: i32) -> i32 { x }
fn uno() {
    let a = "cobrar_rs(1)";
    let b = r"\"; cobrar_rs(2); //«cobrar_rs»
    let c = r#"cobrar_rs(3) " cobrar_rs(4)"#;
    let d = r##"cobrar_rs(5) "# cobrar_rs(6)"##; cobrar_rs(7); //«cobrar_rs»
    let e = '"'; cobrar_rs(8); // cobrar_rs(9) //«cobrar_rs»
    let f = "\" cobrar_rs(10)";
    /* cobrar_rs(11) */ cobrar_rs(12); //«cobrar_rs»
    let g = 1; // cobrar_rs(13)
    let h: &'static str = "a"; let i = 'a'; cobrar_rs(14); //«cobrar_rs»
    let j = '\''; cobrar_rs(15); let k = '\\'; //«cobrar_rs»
}
`,
    'a.c': String.raw`
int cobrar_c(int x) { return x; }
void uno(void) {
  char *a = "cobrar_c(1)";
  char b = '"'; cobrar_c(2); // cobrar_c(3) //«cobrar_c»
  char *c = "\" cobrar_c(4)"; /* cobrar_c(5) */ cobrar_c(6); //«cobrar_c»
  int d = 1; // cobrar_c(7)
  int e = 1; /* cobrar_c(8) */
  char f = '\''; cobrar_c(9); char g = '\\'; //«cobrar_c»
}
`,
    'b.cpp': String.raw`
int cobrar_cpp(int x) { return x; }
void dos() {
  auto a = R"(cobrar_cpp(1) " cobrar_cpp(2))"; cobrar_cpp(3); //«cobrar_cpp»
  auto b = R"x(cobrar_cpp(4))x";
}
`,
    'a.cs': String.raw`
class A {
  public static int CobrarCs(int x) { return x; }
  void Uno() {
    var a = "CobrarCs(1)";
    var b = @"\"; CobrarCs(2); //«A.CobrarCs»
    var c = @"di ""CobrarCs(3)"" ya";
    var d = $"{CobrarCs(4)} CobrarCs(5)"; //«A.CobrarCs»
    var e = "{CobrarCs(6)}";
    var f = '"'; CobrarCs(7); // CobrarCs(8) //«A.CobrarCs»
    var g = 1; // CobrarCs(9)
    var h = $@"{CobrarCs(10)}"; //«A.CobrarCs»
    var i = '\''; CobrarCs(11); //«A.CobrarCs»
  }
}
`,
    'B.java': String.raw`
class B {
  static int cobrarJava(int x) { return x; }
  void uno() {
    String a = "cobrarJava(1)";
    char b = '"'; cobrarJava(2); // cobrarJava(3) //«B.cobrarJava»
    String c = "\" cobrarJava(4)"; /* cobrarJava(5) */ cobrarJava(6); //«B.cobrarJava»
    String d = "§{cobrarJava(7)}";
    int e = 1; // cobrarJava(8)
    char f = '\''; cobrarJava(9); //«B.cobrarJava»
  }
}
`,
    'a.kt': String.raw`
fun cobrarKt(x: Int): Int = x
fun uno() {
  val a = "cobrarKt(1) §{cobrarKt(2)}" //«cobrarKt»
  val b = '"'; cobrarKt(3) // cobrarKt(4) //«cobrarKt»
  val c = 1 // cobrarKt(5)
}
`,
    'a.swift': String.raw`
func cobrarSwift(_ x: Int) -> Int { return x }
func uno() {
  let a = "cobrarSwift(1) \(cobrarSwift(2))" //«cobrarSwift»
  let b = #"cobrarSwift(3) " \(cobrarSwift(4))"#
  cobrarSwift(5) // cobrarSwift(6) //«cobrarSwift»
  let c = 1 // cobrarSwift(7)
}
`,
    'a.scala': String.raw`
object S {
  def cobrarScala(x: Int): Int = x
  val a = "cobrarScala(1) §{cobrarScala(2)}"
  val b = s"cobrarScala(3) §{cobrarScala(4)}" //«S.cobrarScala»
  val c = '"'; val d = cobrarScala(5) // cobrarScala(6) //«S.cobrarScala»
  val e = 1 // cobrarScala(7)
}
`,
    'a.dart': String.raw`
int cobrarDart(int x) => x;
void uno() {
  var a = 'cobrarDart(1) §{cobrarDart(2)}'; //«cobrarDart»
  var b = r'cobrarDart(3) §{cobrarDart(4)}';
  var c = "it's"; cobrarDart(5); // cobrarDart(6) //«cobrarDart»
  var d = 1; // cobrarDart(7)
}
`,
    'a.php': String.raw`
<?php
function cobrar_php($x) { return $x; }
$a = 'cobrar_php(1)';
$b = "cobrar_php(3)"; # cobrar_php(4)
$d = 1; // cobrar_php(9)
$e = "{$o->ver(cobrar_php(10))}"; //«cobrar_php»
$f = '{$o->ver(cobrar_php(11))}';
$c = 'it\'s'; cobrar_php(5); // cobrar_php(6) //«cobrar_php»
/* cobrar_php(7) */ cobrar_php(8); //«cobrar_php»
`,
    'a.groovy': String.raw`
def cobrarGroovy(x) { x }
def a = 'cobrarGroovy(1) §{cobrarGroovy(2)}'
def b = "cobrarGroovy(3) §{cobrarGroovy(4)}" //«cobrarGroovy»
def c = 1 // cobrarGroovy(5)
`,
    'U.pas': String.raw`
unit U;
interface
function CobrarPas(X: Integer): Integer;
implementation
function CobrarPas(X: Integer): Integer;
begin
  Result := X;
end;
procedure Uno;
begin
  WriteLn('CobrarPas(1)', 'it''s');
  CobrarPas(2); // CobrarPas(3) //«CobrarPas»
  { CobrarPas(4) } CobrarPas(5); //«CobrarPas»
  X := 1; // CobrarPas(6)
  X := 1; { CobrarPas(7) }
end;
end.
`,
  })],
  ['Un texto o un comentario no llaman a nadie, salvo el código que llevan dentro: con #', '#', tal({
    'a.py': String.raw`
def cobrar_py(x): return x
a = "cobrar_py(1) {cobrar_py(2)}"
b = f"cobrar_py(3) {cobrar_py(4)}"  #«cobrar_py»
c = 'it\'s'; cobrar_py(5)  # cobrar_py(6) #«cobrar_py»
d = rf'{cobrar_py(7)}'  #«cobrar_py»
e = 1  # cobrar_py(8)
f = "{cobrar_py(9)}"
g = r"\d"; cobrar_py(10)  #«cobrar_py»
`,
    'a.rb': String.raw`
def cobrar_rb(x)
  x
end
a = "cobrar_rb(1) #{cobrar_rb(2)}" #«cobrar_rb»
a2 = "cobrar_rb(1) \#{cobrar_rb(2)}"
b = 'cobrar_rb(3) #{cobrar_rb(4)}'
c = %q{cobrar_rb(5) #{cobrar_rb(6)}}
d = %Q(cobrar_rb(7) #{cobrar_rb(8)}) #«cobrar_rb»
e = %w[cobrar_rb cobrar_rb]
f = x =~ /"/ ? cobrar_rb(9) : 1 # cobrar_rb(10) #«cobrar_rb»
g = 1 # cobrar_rb(11)
h = x.split(/'/).map { cobrar_rb(12) } #«cobrar_rb»
`,
    'a.sh': String.raw`
cobrar_sh() { echo "$1"; }
a="cobrar_sh 1"
b="$(cobrar_sh 2)" #«cobrar_sh»
c='$(cobrar_sh 3)'
d=$'it\'s'; cobrar_sh 4 # cobrar_sh 5 #«cobrar_sh»
e="\"$(cobrar_sh 6)\"" #«cobrar_sh»
f="a" # it's
cobrar_sh 7 #«cobrar_sh»
g=\"; cobrar_sh 8 #«cobrar_sh»
h="$( (cobrar_sh 9) ) cobrar_sh 10"; cobrar_sh 11 #«cobrar_sh»
i=§{a#"cobrar_sh 12"}
j=1 # cobrar_sh 13
k=a#b; cobrar_sh 20 #«cobrar_sh»
q="\$(cobrar_sh 21)"
l='a'"$(cobrar_sh 14)"'b' #«cobrar_sh»
m="a
 cobrar_sh 15
 $(cobrar_sh 16)" #«cobrar_sh»
n="$(echo "a" 'cobrar_sh 17')"
o=$(echo a # cobrar_sh 18
)
p='\'; cobrar_sh 19 #«cobrar_sh»
`,
    'a.pl': String.raw`
sub cobrar_pl { return $_[0]; }
my $a = "cobrar_pl(1) @{[ cobrar_pl(2) ]}"; #«cobrar_pl»
my $b = 'cobrar_pl(3) @{[ cobrar_pl(4) ]}';
my $c = qq(cobrar_pl(5)); cobrar_pl(6); # cobrar_pl(7) #«cobrar_pl»
my $d = $x =~ m/"/ ? cobrar_pl(8) : 1; #«cobrar_pl»
my $e = 1; # cobrar_pl(9)
my %f = (q => cobrar_pl(10)); #«cobrar_pl»
`,
    'a.r': String.raw`
cobrar_r <- function(x) x
a <- "cobrar_r(1)"
b <- 'cobrar_r(2)'; cobrar_r(3) # cobrar_r(4) #«cobrar_r»
d <- 1 # cobrar_r(5)
`,
    'a.jl': String.raw`
cobrar_jl(x) = x
a = "cobrar_jl(1) $(cobrar_jl(2))" #«cobrar_jl»
b = '"'; cobrar_jl(3) # cobrar_jl(4) #«cobrar_jl»
c = 1 # cobrar_jl(5)
`,
    'a.ex': String.raw`
defmodule M do
  def cobrar_ex(x), do: x
  def a, do: "cobrar_ex(1) #{cobrar_ex(2)}" #«M.cobrar_ex»
  def b, do: ~S"cobrar_ex(3) #{cobrar_ex(4)}"
  def c, do: cobrar_ex(5) # cobrar_ex(6) #«M.cobrar_ex»
  def d, do: 1 # cobrar_ex(7)
end
`,
    'a.ps1': String.raw`
function Cobrar-Ps { param($x) $x }
$a = 'Cobrar-Ps 1 $(Cobrar-Ps 2)'
$b = "Cobrar-Ps 3 $(Cobrar-Ps 4)" #«Cobrar-Ps»
Cobrar-Ps 5 # Cobrar-Ps 6 #«Cobrar-Ps»
$c = 1 # Cobrar-Ps 9
<# Cobrar-Ps 7 #> Cobrar-Ps 8 #«Cobrar-Ps»
`,
    'a.gd': String.raw`
func cobrar_gd(x): return x
func uno():
	var a = "cobrar_gd(1)"
	var b = 'cobrar_gd(2)'
	cobrar_gd(3) # cobrar_gd(4) #«cobrar_gd»
	var c = 1 # cobrar_gd(5)
`,
    'a.nim': String.raw`
proc cobrarNim(x: int): int = x
echo "cobrarNim(1)"
echo '"', cobrarNim(2) # cobrarNim(3) #«cobrarNim»
echo 1 # cobrarNim(4)
`,
  })],
  ['Un texto o un comentario no llaman a nadie, salvo el código que llevan dentro: con --', '--', tal({
    'a.lua': String.raw`
local function cobrar_lua(x) return x end
local a = "cobrar_lua(1)"
local b = 'it\'s' ; cobrar_lua(2) -- cobrar_lua(3) --«cobrar_lua»
local d = 1 -- cobrar_lua(6)
local e = 1 --[[ cobrar_lua(7) ]]
local c = [[cobrar_lua(4) "]] .. cobrar_lua(5) --«cobrar_lua»
`,
    'M.hs': String.raw`
module M where
cobrarHs :: Int -> Int
cobrarHs x = x
a = "cobrarHs 1"
b = cobrarHs 2 -- cobrarHs 3 --«cobrarHs»
c' = '"'
d = {- cobrarHs 4 -} cobrarHs 5 --«cobrarHs»
e = 1 -- cobrarHs 6
f = 1 {- cobrarHs 7 -}
`,
    'a.sql': String.raw`
create function cobrar_sql(x int) returns int as $$ select x $$ language sql;
select 'cobrar_sql(1)', 'it''s', cobrar_sql(2); -- cobrar_sql(3) --«cobrar_sql»
select 1; -- cobrar_sql(4)
select 1 /* cobrar_sql(5) */;
`,
  })],
  ['Un texto o un comentario no llaman a nadie: con %', '%', tal({
    'a.erl': String.raw`
-module(a).
-export([cobrar_erl/1]).
cobrar_erl(X) -> X.
a() -> "cobrar_erl(1)".
b() -> cobrar_erl(2). % cobrar_erl(3) %«cobrar_erl»
c() -> 1. % cobrar_erl(4)
d() -> "\"cobrar_erl(5)", $", cobrar_erl(6). %«cobrar_erl»
`,
    'cobrar_m.m': String.raw`
function y = cobrar_m(x)
y = x;
end
`,
    'uso.m': String.raw`
a = 'cobrar_m(1)';
b = a'; c = cobrar_m(2); % cobrar_m(3) %«cobrar_m»
d = "it's"; e = cobrar_m(4); %«cobrar_m»
f = 1; % cobrar_m(5)
g = 'it''s cobrar_m(6)';
h = x(1)'; i = cobrar_m(7)'; %«cobrar_m»
`,
  })],
  ['Un texto o un comentario no llaman a nadie: con ;', ';', tal({
    'a.clj': String.raw`
(ns a)
(defn cobrar-clj [x] x)
(def a "(cobrar-clj 1)")
(def b "\"") (cobrar-clj 2) ; (cobrar-clj 3) ;«cobrar-clj»
(def c 1) ; (cobrar-clj 4)
(def d \;) (cobrar-clj 5) ;«cobrar-clj»
(def e \") (cobrar-clj 6) ;«cobrar-clj»
`,
  })],
  ['Un texto o un comentario no llaman a nadie: con !', '!', tal({
    'a.f90': String.raw`
module m
contains
integer function cobrar_f(x)
  integer :: x
  cobrar_f = x
end function
subroutine uno()
  print *, 'cobrar_f(1)', "cobrar_f(2)"
  print *, cobrar_f(3) ! cobrar_f(4) !«m.cobrar_f»
  x = 1 ! cobrar_f(5)
end subroutine
end module
`,
  })],
  ['Un texto o un comentario no llaman a nadie: Visual Basic', "'", tal({
    'M.vb': String.raw`
Module M
  Function CobrarVb(x As Integer) As Integer
    Return x
  End Function
  Sub Uno()
    Dim a = "CobrarVb(1)"
    CobrarVb(2) ' CobrarVb(3) '«M.CobrarVb»
    a = 1 ' CobrarVb(4)
    a = $"{CobrarVb(5)}" '«M.CobrarVb»
    a = "{CobrarVb(6)}"
  End Sub
End Module
`,
  })],
  ['Un texto o un comentario no llaman a nadie: Lisp', ';', tal({
    'a.lisp': String.raw`
(defun cobrar-lisp (x) x)
(defvar a "(cobrar-lisp 1)")
(defvar b #\") (cobrar-lisp 2) ;«cobrar-lisp»
(defvar c 1) ; (cobrar-lisp 3)
`,
  })],
  // ── Cómo se escribe una comilla, una barra o una llave en cada lenguaje, y los textos con su propia marca de cierre
  ['Pascal: un comentario que lleva llaves dentro, y otro que empieza a mitad de la línea', '//', { 'caja.pas': `
unit caja;
interface
(*
  Cobrar(1) → {"id":"42"}
  Cobrar(2) → otra vez
*)
{ Cobrar(3) (* nada *)
  Cobrar(4) }
procedure Cobrar(x: Integer);
procedure Ver;
implementation
procedure Cobrar(x: Integer);
begin
end;
procedure Ver;
var x: Integer;
begin
  x := 1; (* aquí {empieza}
  Cobrar(5) }
  Cobrar(6) *)
  Cobrar(7); //«Cobrar»
end;
end.
` }],
  ['VB: comillas dobladas y rutas que terminan en barra', "'", { 'Caja.vb': [
    'Public Class Rutas',
    '    Public Function Partes() As String()',
    '        Dim uno = """%app%"" -cq 2 -max 250"',
    '        Dim dos = "C:\\" & Cobrar("D:\\") \'«Rutas.Cobrar»',
    '        Dim tres = """" & Cobrar("x") & """" \'«Rutas.Cobrar»',
    '        Dim cuatro = "{" & Cobrar("x") & "}" \'«Rutas.Cobrar»',
    '        Dim cinco = $"total {Cobrar("x")} \\" \'«Rutas.Cobrar»',
    '        Return {uno, dos, tres, cuatro, cinco}',
    '    End Function',
    '',
    '    Public Function Cobrar(x As String) As String',
    '        Return "no llama a Cobrar(1)" \'',
    '    End Function',
    'End Class',
  ] }],
  ['PowerShell: la barra no escapa y el acento grave sí', '#', { 'rutas.ps1': [
    'function Unir-Ruta($a) {',
    '    return $a',
    '}',
    'function Usar {',
    '    $x = "$HOME\\" + (Unir-Ruta "a") #«Unir-Ruta»',
    "    $y = 'C:\\' + (Unir-Ruta 'b') #«Unir-Ruta»",
    '    $z = """$x"" " + (Unir-Ruta "c") #«Unir-Ruta»',
    '    $w = "`"" + (Unir-Ruta "d") + "`"" #«Unir-Ruta»',
    '    $v = "no llama a Unir-Ruta x"',
    "    $u = 'it''s Unir-Ruta x'",
    '    return "$(Unir-Ruta "e")\\" #«Unir-Ruta»',
    '}',
  ] }],
  ['Fortran: la barra no escapa', '!', { 'rutas.f90': [
    'module rutas',
    'contains',
    '  function unir(a) result(r)',
    '    character(*), intent(in) :: a',
    '    character(80) :: r',
    '    r = a',
    '  end function unir',
    '  subroutine usar()',
    '    character(80) :: x',
    "    x = 'C:\\' // unir('a') !«unir»",
    '    x = "C:\\" // unir("b") !«unir»',
    '    x = """" // unir("c") // """" !«unir»',
    "    x = 'no llama a unir(1)'",
    '  end subroutine usar',
    'end module rutas',
  ] }],
  ['MATLAB: la barra no escapa', '%', { 'usar.m': [
    'function x = usar(a)',
    '  x = ["C:\\", unir("a")]; %«unir»',
    "  x = ['C:\\', unir('b')]; %«unir»",
    '  x = ["""", unir("c"), """"]; %«unir»',
    "  y = a'; x = unir(y'); %«unir»",
    '  x = "no llama a unir(1)";',
    'end',
    'function r = unir(a)',
    '  r = a;',
    'end',
  ] }],
  ['Ada: la barra no escapa', '--', { 'rutas.adb': [
    'procedure Rutas is',
    '   function Unir (A : String) return String is',
    '   begin',
    '      return A;',
    '   end Unir;',
    '   procedure Usar is',
    '      X : constant String := "C:\\" & Unir ("a"); --«Unir»',
    '      Y : constant String := """" & Unir ("b") & """"; --«Unir»',
    '   begin',
    '      Put ("no llama a Unir (1)");',
    '   end Usar;',
    'begin',
    '   Usar;',
    'end Rutas;',
  ] }],
  ['F#: textos literales con @ y con tres comillas', '//', { 'rutas.fs': [
    'module Rutas',
    'let unir (a: string) = a',
    'let usar () =',
    '    let a = @"C:\\" + unir "a" //«unir»',
    '    let b = @"dice ""hola"" " + unir "b" //«unir»',
    '    let c = """{"x": 1}""" + unir "c" //«unir»',
    '    let d = "{" + unir "d" + "}" //«unir»',
    '    let e = "no llama a unir x"',
    '    a + b + c + d + e',
  ] }],
  ['Haskell: una letra que es una comilla', '--', { 'Rutas.hs': [
    'module Rutas where',
    'unir :: String -> String',
    'unir a = a',
    'usar :: String -> String',
    "usar x = ['\"'] ++ unir x ++ ['\"'] --«unir»",
    "otro x' = '\"' : unir x' ++ \"\\\"\" --«unir»",
    'nada = "no llama a unir x"',
  ] }],
  ['Python y C#: llaves sueltas en textos que no son plantillas', '//', { 'json.py': [
    'def cobrar(x):',
    '    return x',
    'def usar():',
    '    a = "{" + cobrar(1) + "}"  # //«json.py#cobrar»',
    "    b = '{' + cobrar(2) + '}'  # //«json.py#cobrar»",
    '    c = f"{{" + cobrar(3) + f"}}"  # //«json.py#cobrar»',
    '    d = f"{{{cobrar(4)}}}"  # //«json.py#cobrar»',
    '    return a + b + c + d + "{cobrar(5)}"  #',
  ], 'Json.cs': [
    'class Json {',
    '    static string Emitir(int x) { return "" + x; }',
    '    static string Usar() {',
    '        var a = "{" + Emitir(1) + "}"; //«Json.Emitir»',
    '        var b = $"{{" + Emitir(2) + $"}}"; //«Json.Emitir»',
    '        var c = $"{{{Emitir(3)}}}"; //«Json.Emitir»',
    '        var d = @"C:\\" + Emitir(4); //«Json.Emitir»',
    '        return a + b + c + d + "{Emitir(5)}";',
    '    }',
    '}',
  ] }],
  ['Kotlin, Dart, Ruby y PHP: llaves sueltas', '//', { 'json.kt': [
    'fun cobrar(x: Int): String = "$x"',
    'fun usar(): String {',
    '    val a = "{" + cobrar(1) + "}" //«json.kt#cobrar»',
    '    val b = "\\${" + cobrar(2) + "}" //«json.kt#cobrar»',
    '    return a + b + "${cobrar(3)}" //«json.kt#cobrar»',
    '}',
  ], 'json.php': [
    '<?php',
    'function emitir($x) { return $x; }',
    'function usar($x) {',
    '    $a = "{" . emitir(1) . "}"; //«json.php#emitir»',
    '    $b = \'{\' . emitir($x) . \'}\'; //«json.php#emitir»',
    '    return $a . $b;',
    '}',
  ], 'json.rb': [
    'def pagar(x)',
    '  x',
    'end',
    'def usar',
    '  a = "{" + pagar(1) + "}" # //«json.rb#pagar»',
    '  a + "#{pagar(2)}" # //«json.rb#pagar»',
    'end',
  ] }],
  ['PHP: concatenar con un punto', '//', { 'json.php': [
    '<?php',
    'function emitir($x) { return $x; }',
    'function usar($x) {',
    '    $a = "a" . emitir(1) . "b"; //«emitir»',
    '    $b = $x . emitir($x) . $x; //«emitir»',
    '    $c = $x.emitir($x).$x; //«emitir»',
    '    return $a . $b;',
    '}',
  ] }],
  ['Ruby: un texto que sigue con un método (<<~SQL.squish) también es un texto', '#', {
    'lib/cobros.rb': [
      'module Cobros',
      '  def self.cobrar(x)',
      '    x + 1',
      '  end',
      'end',
    ],
    'lib/uso.rb': [
      "require_relative 'cobros'",
      'def usar(db)',
      '  db.execute(<<~SQL.squish)',
      '    SELECT cobrar(1) FROM cobros WHERE x = cobrar(2)',
      '    AND y = #{Cobros.cobrar(3)} #«Cobros.cobrar»',
      '  SQL',
      "  lineas = <<-END.chomp.split(\"\\n\")",
      'a=; cobrar=1',
      'b=; cobrar(2)',
      '  END',
      '  Cobros.cobrar(4) #«Cobros.cobrar»',
      '  raise ArgumentError, <<~MENSAJE.strip',
      '    No se pudo cobrar (cobrar(1))',
      '  MENSAJE',
      'end',
    ],
  }],
  ['Ruby: dos textos que empiezan en la misma línea', '#', {
    'lib/uso.rb': [
      'def cobrar(x)',
      '  x + 1',
      'end',
      'def usar',
      '  comparar(<<~UNO, <<~DOS, cobrar(1)) #«cobrar»',
      '    cobrar(2)',
      '  UNO',
      '    cobrar(3)',
      '  DOS',
      '  cobrar(4) #«cobrar»',
      'end',
    ],
  }],
  ['Perl: un texto unido con un punto a otra cosa', '#', {
    'uso.pl': [
      'sub cobrar {',
      '    return $_[0] + 1;',
      '}',
      'my $a = <<"FIN" . cobrar(1); #«cobrar»',
      'cobrar(2)',
      'FIN',
      'print <<~\'FIN\';',
      '    cobrar(3)',
      '    FIN',
      'cobrar(4); #«cobrar»',
    ],
  }],
  ['Bash: un texto que sigue con otra orden', '#', {
    'uso.sh': [
      'cobrar() {',
      '  echo "$1"',
      '}',
      "cat <<'FIN' | grep x > salida.txt",
      'cobrar 1',
      'FIN',
      'cat <<-FIN.txt',
      '  cobrar 2',
      '  FIN.txt',
      'cobrar 3 #«cobrar»',
      'cat <<A; cat <<B',
      'cobrar 4',
      'A',
      'cobrar 5',
      'B',
      'cobrar 6 #«cobrar»',
    ],
  }],
  ['Un << pegado a un nombre que nunca se cierra no esconde lo que sigue', '#', {
    'uso.rb': [
      'BITS = 3',
      'def cobrar(x)',
      '  x + 1',
      'end',
      'def usar(xs)',
      '  y = 1 <<BITS',
      '  xs <<BITS',
      '  cobrar(1) #«uso.rb#cobrar»',
      'end',
    ],
    'uso.sh': [
      'cobrar() {',
      '  echo "$1"',
      '}',
      'x=$((1 <<BITS))',
      'cobrar 2 #«uso.sh#cobrar»',
    ],
    'uso.pl': [
      'use constant BITS => 3;',
      'sub cobrar { return $_[0] + 1; }',
      'my $x = 1 <<BITS;',
      'cobrar(3); #«uso.pl#cobrar»',
    ],
  }],
  ['VB: tres comillas seguidas son una comilla dentro del texto', "'", {
    'uso.vb': [
      'Public Module Uso',
      '    Public Function Cobrar(x As Integer) As Integer',
      '        Return x',
      '    End Function',
      '    Public Sub Usar()',
      `        Dim a = """hola"`,
      `        Cobrar(1) '«Cobrar»`,
      `        Dim b = "hola"""`,
      `        Cobrar(2) '«Cobrar»`,
      `        Dim c = """"`,
      `        Cobrar(3) '«Cobrar»`,
      `        Dim d = "di ""Cobrar(4)"" y ya"`,
      `        Dim e = """" & Cobrar(5) '«Cobrar»`,
      '    End Sub',
      'End Module',
    ],
  }],
  ['PHP: lo que va detrás del cierre de un heredoc es código', '//', {
    'uso.php': [
      '<?php',
      'function cobrar($x)',
      '{',
      '    return $x;',
      '}',
      'function usar()',
      '{',
      '    otra(<<<SQL',
      '        select cobrar(1)',
      '        SQL, cobrar(2)); //«cobrar»',
      `    $x = [<<<'HTML'`,
      '    <b>cobrar(3)</b>',
      '    HTML, cobrar(4)]; //«cobrar»',
      '    cobrar(5); //«cobrar»',
      '}',
    ],
  }],
];
