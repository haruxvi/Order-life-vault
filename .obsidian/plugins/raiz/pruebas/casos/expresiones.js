// Todos los lugares donde cabe una llamada, lenguaje por lenguaje. @ es la llamada (~~ en Perl, donde @ ya es otra cosa), y cada línea que la lleva tiene que salir como segura.
//   archivo · antes: lo que va al principio · define: la función · abre, cierra y sangria: desde dónde se la llama · llama: cómo se escribe · lineas · despues: lo que va al final
//   objeto: los mismos lugares con el método de un objeto: [su clase y otra con un método que se llama igual, la función que recibe el objeto, cómo se llama]
const JS = `const a1 = @;
const a2 = 'x' + @ + 'y';
const a3 = \`x \${@} y\`;
const a4 = \`x \${a ? @ : '}'} y\`;
const a5 = [@, 2];
const a6 = { k: @ };
const a7 = { [@]: 1 };
const a8 = (x) => @;
const a9 = a ? @ : null;
const b1 = a ? null : @;
const b2 = a || @;
const b3 = a ?? @;
const b4 = !@;
const b5 = -@;
const b6 = [...@];
const b7 = { ...@ };
const b8 = typeof @;
const b9 = "it's" + @;
const c1 = '"' + @;
const c2 = /['"]/.test(@);
const c3 = a / 2 + @ / 2;
const c4 = "{" + @ + "}";
const c5 = a<@;
const c6 = a>@;
const c7 = a.b[@].c;
const c8 = a && @;
const c9 = a === @;
if (@) {}
while (@) break;
for (const x of @) {}
for (let i = @; i < 2; i++) {}
switch (@) { default: }
otra(a, @);
otra(a,@);
@.toString();
(@);
void @;
throw @;
return @;
a = b, @;
a['k'] = @;
a[@] = 1;
a?.[@];
new Otra(@);
await @;
yield @;
yield* @;
@;
@ // nota
/* nota */ @;
a = 1; @; b = 2;
if (a) @; else b();
if (a) b(); else @;
do @; while (a);
a += @;
a = b => @;
a = function () { return @; };
delete a[@];
(async () => { await @; })();
[1, 2].map(() => @);
a = \`\${a}\` + @;
a = '\\\\' + @;
a = "\\"" + @;
a = "// no es nota" + @;
a = 'http://x.cl' + @;`;
const C = `a = @;
a = b + @ + 1;
a = (int) @;
a = -@;
if (!@) return;
if (@) {
}
while (@) break;
for (i = @; i < 2; i++) {}
switch (@) { default: break; }
otra(a, @);
otra(a,@);
(@);
(void)@;
return @;
a = b ? @ : 0;
a = b ? 0 : @;
a[@] = 1;
a = a[@];
a = b && @;
a = b||@;
a = ~@;
a = b<@;
a = b>@;
a = b == @;
@;
@; // nota
/* nota */ @;
a = 1; @; b = 2;
if (a) @; else b = 1;
if (a) b = 1; else @;
do @; while (a);
a += @;
printf("%d", @);
printf("a \\"b\\" %d", @);
puts("// no es nota"); @;
c = '"'; @;
c = '\\''; @;
c = '\\\\'; @;
puts("\\\\"); @;
case 1: @; break;`;
module.exports = {
  js: { archivo: 'uso.js', define: 'function cobrar(x) { return x; }', abre: 'async function* usar(a, b) {', cierra: '}', llama: 'cobrar(1)', objeto: ['class Caja {\n  cobrar(x) { return x; }\n}\nclass Banco {\n  cobrar(x) { return x; }\n}', 'async function* usar(a, b) {\n  const caja = new Caja();', 'caja.cobrar(1)'], lineas: JS },
  ts: { archivo: 'uso.ts', define: 'export function cobrar(x: number): number { return x; }', abre: 'async function* usar(a: any, b: any) {', cierra: '}', llama: 'cobrar(1)', objeto: ['export class Caja {\n  cobrar(x: number): number { return x; }\n}\nexport class Banco {\n  cobrar(x: number): number { return x; }\n}', 'async function* usar(a: any, b: any, caja: Caja) {', 'caja.cobrar(1)'], lineas: JS + `
const d1 = @ as number;
const d2: number = @;
const d3 = @!;
const d4 = <number>@;
const d5 = @ satisfies number;
let d6: Map<string, number> = @;
let d7: () => void = () => @;` },
  tsx: { archivo: 'uso.tsx', define: 'export function cobrar(x: number): number { return x; }', abre: 'function Usar({ a }: { a: number }) {', cierra: '}', llama: 'cobrar(1)', objeto: ['class Caja {\n  cobrar(x: number): number { return x; }\n}\nclass Banco {\n  cobrar(x: number): number { return x; }\n}', 'function Usar({ a, caja }: { a: number; caja: Caja }) {', 'caja.cobrar(1)'], lineas: `const a = <div>{@}</div>;
const b = <Caja valor={@} />;
const c = <Caja {...@} />;
const d = <p>don't {@}</p>;
const e = <p>"a" {@}</p>;
const f = a ? <b>{@}</b> : null;
return <ul>{[1].map(() => <li>{@}</li>)}</ul>;
<button onClick={() => @}>x</button>
{@}
{a && @}` },
  py: { archivo: 'uso.py', define: 'def cobrar(x):\n    return x', abre: 'async def usar(a, b):', cierra: '', sangria: '    ', llama: 'cobrar(1)', objeto: ['class Caja:\n    def cobrar(self, x):\n        return x\nclass Banco:\n    def cobrar(self, x):\n        return x', 'async def usar(a, b, caja: Caja):', 'caja.cobrar(1)'], lineas: `a = @
a = 'x' + @ + 'y'
a = f'x {@} y'
a = f"x {@:>10} y"
a = f"x {@!r} y"
a = f"{{{@}}}"
a = f"{{" + @ + f"}}"
a = "{" + @ + "}"
a = '%s' % @
a = "it's" + @
a = '"' + @
a = [@, 2]
a = {'k': @}
a = {@: 1}
a = {@}
a = (@,)
a = lambda x: @
a = @ if b else 0
a = 0 if b else @
a = b or @
a = not @
a = -@
a = [*@]
a = {**@}
a = [x for x in @]
a = [@ for x in b]
a = [x for x in b if @]
a = b[@]
a = b[1:@]
a = b == @
a = b<@
a = b<<@
a = b//@
a = b@@
a = b in @
if @:
    pass
elif @:
    pass
while @:
    break
for x in @:
    pass
with @ as c:
    pass
with open('x') as d, @ as c:
    pass
otra(a, @)
otra(a,@)
otra(k=@)
otra(*@)
otra(**@)
@.strip()
(@)
return @
yield @
yield from @
await @
raise @
raise a from @
assert @
assert a, @
del a[@]
a += @
if (c := @):
    pass
@
@  # nota
a = 1; @; b = 2
if a: @
else: @
a = r'\\d' + @
a = b'x' + @
a = '\\\\' + @
a = "# no es nota" + @
print(@, file=b)
match @:
    case _: pass
return a, @
x: int = @
lambda: @
a = '''x''' + @
a = f'''x {@}'''
a = f"{b['k']} {@}"
a = rf"\\d{@}"
a = "a" "b" + @` },
  rb: { archivo: 'uso.rb', define: 'def cobrar(x)\n  x\nend', abre: 'def usar(a, b)', cierra: 'end', sangria: '  ', llama: 'cobrar(1)', objeto: ['class Caja\n  def cobrar(x)\n    x\n  end\nend\nclass Banco\n  def cobrar(x)\n    x\n  end\nend', 'def usar(a, b)\n  caja = Caja.new', 'caja.cobrar(1)'], lineas: `a = @
a = 'x' + @
a = "x #{@} y"
a = "x #{b ? @ : "}"} y"
a = '"' + @
a = "it's" + @
a = [@, 2]
a = { k: @ }
a = { 'k' => @ }
a = b ? @ : 0
a = b ? 0 : @
a = b || @
a = b or @
a = !@
a = not @
a = -@
a = [*@]
a = { **@ }
a = b[@]
a << @
a <<= @
a = b <=> @
a = b..@
a = b...@
a ||= @
a = ->(x) { @ }
a = lambda { |x| @ }
a = b / 2 + @ / 2
if @
end
unless @
end
a = 1 if @
@ if a
@ unless a
while @
end
b.each { |x| @ }
b.each do |x| @ end
otra a, @
otra(a, @)
otra(a,@)
otra(k: @)
otra(*@)
otra(&@)
@.to_s
(@)
return @
return a, @
yield @
raise @
puts @
puts(@)
puts "x", @
a += @
@
@ # nota
a = 1; @; b = 2
case @
end
when @
a = %w[a b] + @
a = /['"]/ =~ @
a = :k, @
a = "#{a}" "#{@}"
a = \`ls\` + @
begin; @; end
@ rescue nil
@ and return
a = "# no es nota" + @
defined?(@)` },
  php: { archivo: 'uso.php', antes: '<?php', define: 'function cobrar($x) { return $x; }', abre: 'function usar($a, $b) {', cierra: '}', sangria: '    ', llama: 'cobrar(1)', objeto: ['class Caja {\n    function cobrar($x) { return $x; }\n}\nclass Banco {\n    function cobrar($x) { return $x; }\n}', 'function usar($a, $b, Caja $caja) {', '$caja->cobrar(1)'], lineas: `$a = @;
$a = 'x' . @ . 'y';
$a = "x".@."y";
$a = $b . @;
$a = $b.@;
$a .= @;
$a = "{$b}" . @;
$a = "{" . @ . "}";
$a = "it's" . @;
$a = '"' . @;
$a = [@, 2];
$a = ['k' => @];
$a = array('k' => @);
$a = $b ? @ : 0;
$a = $b ? 0 : @;
$a = $b ?: @;
$a = $b ?? @;
$a = $b || @;
$a = !@;
$a = -@;
$a = @@;
$a = (int) @;
$a = (string)@;
$a = fn($x) => @;
$a = function () { return @; };
$a = [...@];
$a = $b[@];
$a[@] = 1;
$a->k = @;
$a->otra(@);
$a = $b instanceof X && @;
if (@) {}
if (!@) return;
elseif (@) {}
while (@) break;
foreach (@ as $x) {}
for ($i = @; $i < 2; $i++) {}
switch (@) { default: }
otra($a, @);
otra($a,@);
otra(k: @);
otra(...@);
@;
@; // nota
@; # nota
/* nota */ @;
(@);
return @;
echo @;
echo 'x', @;
echo 'x' . @ . PHP_EOL;
print @;
throw @;
yield @;
yield $a => @;
$a = 1; @; $b = 2;
if ($a) @; else $b = 1;
if ($a): @; endif;
$a = $b and @;
$a = \\@;
$a = match(true) { default => @ };
$a = "\\\\" . @;
$a = '// no es nota' . @;
$a = "http://x.cl" . @;
?>
<p><?= @ ?></p>
<p><?php echo @; ?></p>
<?php
$a = <<<'X'
X . @;` },
  java: { archivo: 'Uso.java', define: 'class Uso {\n    static int cobrar(int x) { return x; }', abre: '    static int usar(int a, int b) {', cierra: '    }\n}', sangria: '        ', llama: 'cobrar(1)', objeto: ['class Caja {\n    int cobrar(int x) { return x; }\n}\nclass Banco {\n    int cobrar(int x) { return x; }\n}\nclass Uso {', '    static int usar(int a, int b, Caja caja) {', 'caja.cobrar(1)'], lineas: `int c = @;
String s = "x" + @ + "y";
String t = "{" + @ + "}";
String u = "it's" + @;
char v = '"'; @;
char w = '\\''; @;
char y = '\\\\'; @;
String z = "\\\\" + @;
int[] d = { @, 2 };
int[] e = new int[@];
int f = a > 0 ? @ : 0;
int g = a > 0 ? 0 : @;
boolean h = b > 0 || @ > 0;
int i = -@;
boolean j = !(@ > 0);
int k = (int) @;
Runnable l = () -> @;
Supplier<Integer> m = () -> { return @; };
if (@ > 0) {}
while (@ > 0) break;
for (int n : @) {}
for (int n = @; n < 2; n++) {}
switch (@) { default: }
otra(a, @);
otra(a,@);
@;
@; // nota
/* nota */ @;
(@);
return @;
throw @;
assert @ > 0;
d[@] = 1;
a += @;
a = 1; @; b = 2;
if (a > 0) @; else b = 1;
if (a > 0) b = 1; else @;
do @; while (a > 0);
new Otra(@);
var o = new Otra(@) {};
case 1: @; break;
case 1 -> @;
try (var p = @) {}
yield @;
synchronized (@) {}
List<Integer> q = List.of(@);
Map<String, List<Integer>> r = @;
a = b<@?1:2;
int x1 = "// no".length() + @;` },
  kt: { archivo: 'uso.kt', define: 'fun cobrar(x: Int): Int = x', abre: 'fun usar(a: Int, b: Int?): Int {', cierra: '}', sangria: '    ', llama: 'cobrar(1)', objeto: ['class Caja {\n    fun cobrar(x: Int): Int = x\n}\nclass Banco {\n    fun cobrar(x: Int): Int = x\n}', 'fun usar(a: Int, b: Int?, caja: Caja): Int {', 'caja.cobrar(1)'], lineas: `val c = @
val d = "x \${@} y"
val e = "x " + @ + " y"
val f = '"' + "" + @
val g = if (a > 0) @ else 0
val h = if (a > 0) 0 else @
val i = b ?: @
val j = listOf(@, 2)
val k = mapOf("k" to @)
val l = { @ }
val m = { x: Int -> @ }
val n = -@
val o = !(@ > 0)
val p = 1..@
val q = a until @
val r = @ as Int
val s = a in @
val t: Int by lazy { @ }
if (@ > 0) {}
while (@ > 0) break
for (x in 0..@) {}
for (x in @) {}
when (@) { else -> {} }
when (a) { 1 -> @ }
when { a > 0 -> @ }
1 -> @
else -> @
otra(a, @)
otra(a,@)
otra(k = @)
otra(*@)
@
@ // nota
/* nota */ @
(@)
return @
return@usar @
throw @
a += @
@.let { it }
val u = """x \${@}"""
val v = "\\$" + @
val w = "\\\\" + @
val x1 = a; @
fun x2() = @
listOf(1).map { @ }
val y = object : X { val z = @ }
try { @ } finally {}
val z1 = a.also { @ }
val z2 = "// no" + @` },
  cs: { archivo: 'Uso.cs', define: 'class Uso {\n    static int cobrar(int x) { return x; }', abre: '    static int usar(int a, int? b) {', cierra: '    }\n}', sangria: '        ', llama: 'cobrar(1)', objeto: ['class Caja {\n    int cobrar(int x) { return x; }\n}\nclass Banco {\n    int cobrar(int x) { return x; }\n}\nclass Uso {', '    static int usar(int a, int? b, Caja caja) {', 'caja.cobrar(1)'], lineas: `var c = @;
var d = $"x {@} y";
var e = $"x {@:N2} y";
var f = $"x {(a > 0 ? @ : 0)} y";
var g = $@"C:\\{@}";
var h = @"C:\\" + @;
var i = "x" + @ + "y";
var j = "{" + @ + "}";
var k = '"' + "" + @;
var l = '\\'' + "" + @;
var m = new[] { @, 2 };
var n = new int[@];
var o = new Otra { K = @ };
var p = new { K = @ };
var q = a > 0 ? @ : 0;
var r = a > 0 ? 0 : @;
var s = b ?? @;
b ??= @;
var t = -@;
var u = !(@ > 0);
var v = (int)@;
var w = (int) @;
Func<int> x1 = () => @;
Action y = delegate { @; };
Func<int, int> z = x => @;
if (@ > 0) {}
while (@ > 0) break;
foreach (var x2 in @) {}
for (var i2 = @; i2 < 2; i2++) {}
switch (@) { default: break; }
var z1 = a switch { 1 => @, _ => 0 };
using (var z2 = @) {}
using var z3 = @;
lock (@) {}
otra(a, @);
otra(a,@);
otra(k: @);
otra(ref a, out var o1, @);
@;
@; // nota
/* nota */ @;
(@);
return @;
yield return @;
throw @;
await @;
a += @;
a = 1; @; b = 2;
if (a > 0) @; else a = 1;
case 1: @; break;
var z4 = m[@];
var z5 = m[^@];
var z6 = m[1..@];
var z7 = from x3 in @ select x3;
var z8 = nameof(a) + @;
var z9 = [@, 2];
var w1 = @ is int;
var w2 = @ as object;
var w3 = @!;
checked { @; }
#region x
_ = @;
var w4 = "// no" + @;` },
  go: { archivo: 'uso.go', antes: 'package uso', define: 'func cobrar(x int) int { return x }', abre: 'func usar(a int, b []int) int {', cierra: '}', sangria: '\t', llama: 'cobrar(1)', objeto: ['type Caja struct{}\n\nfunc (c *Caja) cobrar(x int) int { return x }\n\ntype Banco struct{}\n\nfunc (c *Banco) cobrar(x int) int { return x }', 'func usar(a int, b []int, caja *Caja) int {', 'caja.cobrar(1)'], lineas: `c := @
var d = @
var e int = @
a = @
a, f := 1, @
s := "x" + @ + "y"
s := \`x\` + @
s := "{" + @ + "}"
r := '"'; @
r := '\\''; @
r := '\\\\'; @
g := []int{@, 2}
h := map[string]int{"k": @}
i := Caja{K: @}
i := &Caja{@}
j := b[@]
j := b[1:@]
b[@] = 1
k := -@
l := !@
m := &@
n := *@
o := func() int { return @ }
p := int(@)
q := a + @*2
q := a<@
q := a<<@
q := a &^ @
ch <- @
v := <-@
if @ > 0 {
}
if x := @; x > 0 {
}
for i := range @ {
}
for i := @; i < 2; i++ {
}
for @ > 0 {
}
switch @ {
}
switch x := @; x {
}
case @:
case 1: @
select { case <-@: }
otra(a, @)
otra(a,@)
otra(@...)
@
@ // nota
/* nota */ @
(@)
return @
return a, @
defer @
go @
a += @
a = 1; @; a = 2
v, ok := @.(int)
fmt.Println(@)
if a > 0 || @ > 0 {
}
s := "// no" + @` },
  rs: { archivo: 'uso.rs', define: 'fn cobrar(x: i32) -> i32 { x }', abre: 'fn usar(a: i32, b: Option<i32>) -> i32 {', cierra: '}', sangria: '    ', llama: 'cobrar(1)', objeto: ['struct Caja;\nimpl Caja {\n    fn cobrar(&self, x: i32) -> i32 { x }\n}\nstruct Banco;\nimpl Banco {\n    fn cobrar(&self, x: i32) -> i32 { x }\n}', 'fn usar(a: i32, b: Option<i32>, caja: &Caja) -> i32 {', 'caja.cobrar(1)'], lineas: `let c = @;
let d: i32 = @;
let e = @?;
let f = &@;
let g = &mut @;
let h = *@;
let i = -@;
let j = !@;
let k = [@, 2];
let k2 = [@; 3];
let l = vec![@, 2];
let m = (@, 2);
let n = Caja { k: @ };
let n2 = Caja { k: 1, ..@ };
let o = if a > 0 { @ } else { 0 };
let p = if a > 0 { 0 } else { @ };
let q = match a { 1 => @, _ => 0 };
let r = || @;
let s = |x| @;
let t = move || { @ };
let u = @ as i64;
let v = 0..@;
let v2 = 0..=@;
let w = b.unwrap_or(@);
let x1 = Some(@);
let y = a<@;
let z = "x".to_string() + &@;
let z1 = '"'; @;
let z2 = '\\''; @;
let z3 = r#"a "b" "# ; @;
let z4 = b'x'; @;
let z5: &'static str = @;
println!("{}", @);
println!("{{}} {}", @);
format!("a {}", @)
assert_eq!(@, 1);
assert!(@ > 0);
if @ > 0 {}
if let Some(x) = @ {}
let Some(x) = @ else { return 0 };
while let Some(x) = @ {}
while @ > 0 {}
for x in @ {}
for x in 0..@ {}
match @ { _ => {} }
1 => @,
_ if @ > 0 => {}
otra(a, @);
otra(a,@);
@;
@; // nota
/* nota */ @;
(@);
return @;
break @;
a += @;
let a = 1; @; let b = 2;
unsafe { @ }
async { @.await }
let x2 = @.max(2);
@
loop { @; }
let z6 = "// no"; @;` },
  c: { archivo: 'uso.c', define: 'int cobrar(int x) { return x; }', abre: 'int usar(int a, int b) {', cierra: '}', sangria: '    ', llama: 'cobrar(1)', lineas: C + `
int v[] = { @, 2 };
struct caja k = { .k = @ };
int *p = &(int){ @ };
a = sizeof(@);
a = *@;
a = b->k + @;
a = b.k - @;
a = b, @;
assert(@);
#if 1
MACRO(@);` },
  cpp: { archivo: 'uso.cpp', define: 'int cobrar(int x) { return x; }', abre: 'int usar(int a, int b) {', cierra: '}', sangria: '    ', llama: 'cobrar(1)', objeto: ['class Caja {\npublic:\n    int cobrar(int x) { return x; }\n};\nclass Banco {\npublic:\n    int cobrar(int x) { return x; }\n};', 'int usar(int a, int b, Caja* caja) {', 'caja->cobrar(1)'], lineas: C + `
auto k = @;
auto k2 = ::@;
auto m = [&]() { return @; };
auto m2 = [x = @]() { return x; };
std::vector<int> v = { @, 2 };
std::vector<int> v2{@};
int n{@};
int n2(@);
Caja c(@);
Caja c2{a, @};
new Caja(@);
std::cout << @ << "x";
std::cout << "x" << @;
for (auto x : @) {}
if (auto x = @; x > 0) {}
throw @;
static_cast<int>(@);
auto [q, r] = @;
co_return @;
co_await @;
decltype(@) z;
if constexpr (@) {}
return {@};
const auto& w = @;
auto s = R"(a "b")" + std::to_string(@);
auto t = std::move(@);
a = b<@;
noexcept(@);` },
  m: { archivo: 'Uso.m', antes: '#import <Foundation/Foundation.h>', define: 'int cobrar(int x) { return x; }', abre: 'int usar(int a, NSString *b) {', cierra: '}', sangria: '    ', llama: 'cobrar(1)', objeto: ['@interface Caja : NSObject\n- (int)cobrar:(int)x;\n@end\n@implementation Caja\n- (int)cobrar:(int)x { return x; }\n@end\n@interface Banco : NSObject\n- (int)cobrar:(int)x;\n@end\n@implementation Banco\n- (int)cobrar:(int)x { return x; }\n@end', 'int usar(int a, NSString *b, Caja *caja) {', '[caja cobrar:1]'], lineas: `int c = @;
NSNumber *d = @(@);
NSArray *e = @[ @(@), @2 ];
NSDictionary *f = @{ @"k": @(@) };
NSString *g = [NSString stringWithFormat:@"%d", @];
[self hacer:@];
[self hacer:@ con:2];
if (@) {}
return @;
@;
@; // nota
void (^h)(void) = ^{ @; };
[b hacer:^{ @; }];
a = b ? @ : 0;
otra(a, @);
for (id x in @) {}
@synchronized (self) { @; }
@try { @; } @finally {}
NSLog(@"\\"%d\\"", @);
NSLog(@"// no"); @;` },
  swift: { archivo: 'uso.swift', define: 'func cobrar(_ x: Int) -> Int { return x }', abre: 'func usar(a: Int, b: Int?) throws -> Int {', cierra: '}', sangria: '    ', llama: 'cobrar(1)', objeto: ['class Caja {\n    func cobrar(_ x: Int) -> Int { return x }\n}\nclass Banco {\n    func cobrar(_ x: Int) -> Int { return x }\n}', 'func usar(a: Int, b: Int?, caja: Caja) throws -> Int {', 'caja.cobrar(1)'], lineas: `let c = @
let d = "x \\(@) y"
let e = "x " + "\\(@)" + " y"
let f = a > 0 ? @ : 0
let g = a > 0 ? 0 : @
let h = b ?? @
let i = [@, 2]
let j = ["k": @]
let k = (@, 2)
let l = { @ }
let m = { (x: Int) in @ }
let n = -@
let o = !@
let p = 0..<@
let p2 = 0...@
let q = try @
let q2 = try? @
let q3 = try! @
let r = await @
let r2 = try await @
let s = @ as Int
let s2 = @ as? Int
let t = &@
if @ > 0 {}
if let x = @ {}
if case let x? = @ {}
guard let x = @ else { return 0 }
guard @ > 0 else { return 0 }
while @ > 0 {}
for x in @ {}
for x in 0..<@ {}
switch @ { default: break }
case 1: @
default: @
otra(a, @)
otra(a,@)
otra(k: @)
@
@ // nota
/* nota */ @
(@)
return @
throw @
defer { @ }
a += @
[1].map { _ in @ }
_ = @
let u = #"a "b" "# + "\\(@)"
let v = @!
let w = @?.x
do { try @ } catch {}
let a = 1; @
var x: Int { @ }
var y: Int { get { @ } }
let z = "// no" + String(@)
let z1 = b == nil ? "" : "\\(@)"` },
  scala: { archivo: 'uso.scala', define: 'object Uso {\n  def cobrar(x: Int): Int = x', abre: '  def usar(a: Int, b: Option[Int]): Int = {', cierra: '  }\n}', sangria: '    ', llama: 'cobrar(1)', objeto: ['class Caja {\n  def cobrar(x: Int): Int = x\n}\nclass Banco {\n  def cobrar(x: Int): Int = x\n}\nobject Uso {', '  def usar(a: Int, b: Option[Int], caja: Caja): Int = {', 'caja.cobrar(1)'], lineas: `val c = @
val d = s"x \${@} y"
val e = "x " + @ + " y"
val f = if (a > 0) @ else 0
val g = if (a > 0) 0 else @
val h = b.getOrElse(@)
val i = List(@, 2)
val j = Map("k" -> @)
val k = () => @
val l = (x: Int) => @
val m = -@
val n = !(@ > 0)
val o = 0 until @
val p = (@, 2)
lazy val q = @
if (@ > 0) {}
while (@ > 0) {}
for (x <- @) {}
for { x <- @; y = 1 } yield x
for { y = @ } yield y
a match { case 1 => @ }
case 1 => @
case _ if @ > 0 => 0
@ match { case _ => 0 }
otra(a, @)
otra(a,@)
otra(k = @)
@
@ // nota
/* nota */ @
(@)
return @
throw @
new Otra(@)
a + @
val r = '"'; @
val s = """a "b" """ + @
List(1).map(_ => @)
List(1).foreach { _ => @ }
val t = 1 :: @ :: Nil
def u = @
def u2(x: Int): Int = @
val v: Int = @
val w = f"x \${@}%d"
val x1 = "// no" + @` },
  dart: { archivo: 'uso.dart', define: 'int cobrar(int x) => x;', abre: 'Future<int> usar(int a, int? b) async {', cierra: '}', sangria: '  ', llama: 'cobrar(1)', objeto: ['class Caja {\n  int cobrar(int x) => x;\n}\nclass Banco {\n  int cobrar(int x) => x;\n}', 'Future<int> usar(int a, int? b, Caja caja) async {', 'caja.cobrar(1)'], lineas: `var c = @;
final d = 'x \${@} y';
var e = 'x ' + '\${@}';
var f = a > 0 ? @ : 0;
var g = a > 0 ? 0 : @;
var h = b ?? @;
b ??= @;
var i = [@, 2];
var j = {'k': @};
var k = () => @;
var l = (x) { return @; };
var m = -@;
var n = !@;
var o = [...@];
var p = [if (a > 0) @];
var q = [for (var x in @) x];
var r = @ as int;
var r2 = @!;
if (@ > 0) {}
while (@ > 0) break;
for (var x in @) {}
for (var i = @; i < 2; i++) {}
switch (@) { default: }
otra(a, @);
otra(a,@);
otra(k: @);
@;
@; // nota
/* nota */ @;
(@);
return @;
throw @;
await @;
yield @;
a += @;
a = 1; @;
c..x = @;
c..add(@);
assert(@ > 0);
int get z => @;
var s = r'a\\' + '\${@}';
var t = '''x \${@}''';
var u = "it's \${@}";
var v = '// no' + '\${@}';
final w = Caja(k: @, j: 2);
child: Text('\${@}'),
onTap: () => @,
const x = 1, y = 2; @;` },
  groovy: { archivo: 'uso.groovy', define: 'def cobrar(x) { return x }', abre: 'def usar(a, b) {', cierra: '}', sangria: '    ', llama: 'cobrar(1)', objeto: ['class Caja {\n    def cobrar(x) { return x }\n}\nclass Banco {\n    def cobrar(x) { return x }\n}', 'def usar(a, b, Caja caja) {', 'caja.cobrar(1)'], lineas: `def c = @
def d = "x \${@} y"
def e = 'x' + @
def f = a ? @ : 0
def g = a ?: @
def h = [@, 2]
def i = [k: @]
def j = { @ }
def k = { x -> @ }
def l = !@
if (@) {}
while (@) break
for (x in @) {}
otra a, @
otra(a, @)
otra(k: @)
@
@ // nota
return @
println @
println "x" + @
assert @ == 1
a << @
a += @
def m = 0..@
def n = @ as int
def o = """x \${@}"""
def p = 'a'; @
b.each { @ }
throw @
(@)
def q = "// no" + @
def r = ~/['"]/; @` },
  lua: { archivo: 'uso.lua', define: 'local function cobrar(x) return x end', abre: 'local function usar(a, b)', cierra: 'end', sangria: '  ', llama: 'cobrar(1)', objeto: ['local Caja = {}\nCaja.__index = Caja\nfunction Caja.new() return setmetatable({}, Caja) end\nfunction Caja:cobrar(x) return x end\nlocal Banco = {}\nBanco.__index = Banco\nfunction Banco:cobrar(x) return x end', 'local function usar(a, b)\n  local caja = Caja.new()', 'caja:cobrar(1)'], lineas: `local c = @
local d = "x" .. @ .. "y"
local e = "x"..@.."y"
local f = a..@
local g = a and @ or 0
local h = a or @
local i = { @, 2 }
local j = { k = @ }
local k = { ["k"] = @ }
local l = { [@] = 1 }
local m = -@
local n = not @
local o = #@
local p = function() return @ end
local q = a[@]
a[@] = 1
a.k = @
a, b = 1, @
if @ then end
if not @ then end
elseif @ then
while @ do break end
for i = 1, @ do end
for i = @, 2 do end
for k, v in pairs(@) do end
for k, v in @ do end
repeat until @
otra(a, @)
otra(a,@)
otra{ k = @ }
@
@ -- nota
(@)
return @
return a, @
local r = a; @
a = 1 @
local s = 'it"s' .. @
local t = "it's" .. @
local u = [[a "b]] .. @
local v = "\\\\" .. @
local w = "-- no" .. @
local x = a == @
local y = a ~= @
local z = a // @
do @ end` },
  pl: { archivo: 'uso.pl', define: 'sub cobrar { my ($x) = @_; return $x; }', abre: 'sub usar {', cierra: '}', sangria: '    ', marca: '~~', llama: 'cobrar(1)', objeto: ['package Caja;\nsub new { return bless {}, shift; }\nsub cobrar { my ($s, $x) = @_; return $x; }\npackage Banco;\nsub cobrar { my ($s, $x) = @_; return $x; }\npackage main;', 'sub usar {\n    my $caja = Caja->new();', '$caja->cobrar(1)'], lineas: `my $c = ~~;
my $d = 'x' . ~~ . 'y';
my $e = "x".~~."y";
my $f = $a . ~~;
$a .= ~~;
my $g = "x @{[ ~~ ]} y";
my $h = $a ? ~~ : 0;
my $i = $a ? 0 : ~~;
my $j = $a || ~~;
my $k = $a // ~~;
my $l = !~~;
my $m = -~~;
my @n = (~~, 2);
my $o = [~~, 2];
my $p = { k => ~~ };
my %q = (k => ~~);
my $r = sub { ~~ };
my $s = $a->[~~];
my $t = $a->{~~()};
my ($u) = ~~;
my @v = map { ~~ } @b;
my @w = grep { ~~ } @b;
if (~~) {}
unless (~~) {}
while (~~) { last }
foreach my $x (~~) {}
$a = 1 if ~~;
~~ if $a;
~~ unless $a;
~~ or die;
~~;
~~; # nota
(~~);
return ~~;
return $a, ~~;
print ~~;
print "x", ~~;
die ~~;
otra($a, ~~);
otra($a,~~);
otra $a, ~~;
$a += ~~;
$a = 1; ~~; $b = 2;
&~~;
my $y = not ~~;
my $z = $a =~ /['"]/ && ~~;
my $a1 = qw(a b), ~~;
my $a2 = q{a "b} . ~~;
my $a3 = "it's" . ~~;
my $a4 = '"' . ~~;
my $a5 = $a x ~~;
my $a6 = $a <=> ~~;
my $a7 = $a eq ~~;
my $a8 = scalar ~~;
push @b, ~~;
eval { ~~ };
do { ~~ } while $a;
my $a9 = "# no" . ~~;
my $b1 = "\\\\" . ~~;
my $b2 = $#{~~};` },
  r: { archivo: 'uso.R', define: 'cobrar <- function(x) x', abre: 'usar <- function(a, b) {', cierra: '}', sangria: '  ', llama: 'cobrar(1)', lineas: `c <- @
c = @
c <<- @
@ -> d
e <- paste("x", @)
f <- if (a) @ else 0
g <- if (a) 0 else @
h <- c(@, 2)
i <- list(k = @)
j <- function(x) @
k <- \\(x) @
l <- -@
m <- !@
n <- 1:@
o <- a[@]
p <- a[[@]]
q <- a[@, ]
r <- a$b + @
s <- a %in% @
s2 <- a %>% b(@)
t <- a |> b(@)
u <- @ |> b()
if (@) 1
while (@) break
for (x in @) 1
for (x in 1:@) 1
otra(a, @)
otra(a,@)
otra(k = @)
@
@ # nota
(@)
return(@)
invisible(@)
{ @ }
a <- 1; @
~ @
a ~ @
switch(a, x = @)
sapply(b, function(x) @)
v <- 'it"s'; @
w <- "it's"; @
x <- "# no"; @
y <- a <- @
z <- a && @
base::print(@)
tryCatch(@, error = function(e) 1)
stopifnot(@ > 0)` },
  jl: { archivo: 'uso.jl', define: 'cobrar(x) = x', abre: 'function usar(a, b)', cierra: 'end', sangria: '    ', llama: 'cobrar(1)', lineas: `c = @
d = "x $(@) y"
e = "x" * string(@)
f = a ? @ : 0
g = a ? 0 : @
h = [@, 2]
i = [@ for x in b]
j = [x for x in @]
k = Dict("k" => @)
l = x -> @
m = -@
n = !@
o = 1:@
p = a[@]
a[@] = 1
q = (@, 2)
r = (k = @,)
s = a && @
t = a || @
u = b...; @
v = a .+ @
w = @ |> b
x1 = @::Int
x2 = a'; @
if @ > 0 end
while @ > 0 break end
for x in @ end
for x in 1:@ end
otra(a, @)
otra(a,@)
otra(a; k=@)
otra(@...)
@
@ # nota
(@)
return @
return a, @
throw(@)
a += @
a = 1; @
map(b) do x; @ end
@assert @ > 0
println(@)
begin @ end
let y = @ end
y = 'a'; @
z = '"'; @
z2 = "# no" * string(@)
z3 = r"['\\"]"; @
z4 = :(a + $(@))` },
  mat: { archivo: 'uso.m', define: 'function r = usar(a, b)', despues: 'end\nfunction r = cobrar(x)\n  r = x;\nend', abre: '', cierra: '', sangria: '  ', llama: 'cobrar(1)', lineas: `c = @;
d = ['x', num2str(@), 'y'];
e = [@, 2];
e2 = [@ 2];
e3 = [2 @];
f = {@, 2};
g = a(@);
h = a{@};
i = -@;
j = ~@;
k = a' * @;
k2 = a.' * @;
l = a .* @;
m = 1:@;
n = @(x) @;
o = a == @;
p = a && @;
q = a.k + @;
q2 = a.(@);
if @ > 0
end
if ~@
end
elseif @
while @
end
for x = @
end
for x = 1:@
end
switch @
end
case @
otra(a, @);
otra(a,@);
@;
@
@; % nota
(@);
a = 1; @;
disp(@)
fprintf('%d\\n', @);
fprintf('100%% %d\\n', @);
[x, y] = @;
[~, y] = @;
r = "x" + @;
s = 'it''s'; @;
t = '% no'; @;
try, @; catch, end
if a, @; end
return; @` },
  sh: { archivo: 'uso.sh', define: 'cobrar() {\n  echo "$1"\n}', abre: 'usar() {', cierra: '}', sangria: '  ', llama: 'cobrar 1', lineas: `@
@ # nota
c=$(@)
c="$(@)"
c="x $(@) y"
c=\`@\`
c="\`@\`"
local d=$(@)
export e=$(@)
echo "$(@)"
echo "a 'b' $(@)"
echo 'a "b"' "$(@)"
echo a | @
@ | cat
@ > /dev/null
@ 2>&1
@ &
a && @
a || @
! @
if @; then
if ! @; then
elif @; then
while @; do
until @; do
for x in $(@); do
a; @
{ @; }
( @ )
(@)
[ "$(@)" = 1 ]
[[ $(@) == 1 ]]
[[ "$a" ]] && @
case "$(@)" in
  a) @ ;;
  *) @ ;;
then @
do @
else @
A=1 @
A="x y" @
exec 3< <(@)
diff <(@) <(b)
time @
return $(@)
trap '' EXIT; @
c=\${a:-$(@)}
x=$((1 + $(@)))
@ <<< "x"
echo "it's $(@)"
a=1; @; b=2
@ "$a" || return 1
@ && echo x
@;
\\
echo "# no" "$(@)"
arr=($(@))
arr+=("$(@)")
readarray -t z < <(@)
echo $'a\\'b' $(@)` },
  ps1: { archivo: 'uso.ps1', define: 'function Cobrar-Caja($x) {\n    return $x\n}', abre: 'function Usar-Caja($a, $b) {', cierra: '}', sangria: '    ', llama: 'Cobrar-Caja 1', objeto: ['class Caja {\n    [int] Cobrar([int]$x) { return $x }\n}\nclass Banco {\n    [int] Cobrar([int]$x) { return $x }\n}', 'function Usar-Caja($a, $b, [Caja]$caja) {', '$caja.Cobrar(1)'], lineas: `@
@ # nota
$c = @
$c = (@)
$c = "x $(@) y"
$c = 'x' + (@)
$c = @(@)
$c = @((@), 2)
$c = @{ K = @ }
$c = if ($a) { @ } else { 0 }
$c = $a + (@)
$c = [int](@)
$c = -not (@)
$c = !(@)
$c = "$a\\" + (@)
$c = 'a\\' + (@)
$c = "\`"" + (@)
$c = """$a""" + (@)
[int]$c = @
$c.K = @
$c[(@)] = 1
$null = @
[void](@)
if (@) { }
if (-not (@)) { }
elseif (@) { }
while (@) { break }
foreach ($x in @) { }
foreach ($x in (@)) { }
switch (@) { }
@ | Out-Null
$a | @
$a | ForEach-Object { @ }
$a | Where-Object { @ }
return @
return (@)
throw (@)
Otra-Cosa (@)
Otra-Cosa -K (@)
Otra-Cosa $a (@) 2
& { @ }
& Cobrar-Caja 1
. Cobrar-Caja 1
try { @ } catch { }
$a; @
@; $a
$a -eq (@)
$a -and (@)
{ @ }
(@).K
"$((@).K)"
Write-Host "it's $(@)"
Write-Host 'a "b"' $(@)
$c = "# no" + (@)
$c = $a ? (@) : 0
$c = $a ?? (@)
$c = @ -K 2
@ -K 2 -ErrorAction Stop
Start-Job { @ }` },
  ex: { archivo: 'uso.ex', define: 'defmodule Uso do\n  def cobrar(x), do: x', abre: '  def usar(a, b) do', cierra: '  end\nend', sangria: '    ', llama: 'cobrar(1)', lineas: `c = @
d = "x #{@} y"
e = "x" <> @
f = if a, do: @, else: 0
g = if(a, do: 0, else: @)
h = [@, 2]
h2 = [@ | b]
h3 = [1 | @]
i = %{k: @}
i2 = %{"k" => @}
i3 = %{b | k: @}
i4 = %Caja{k: @}
j = fn -> @ end
j2 = fn x -> @ end
j3 = &(&1 + @)
k = -@
l = not @
l2 = !@
m = {:ok, @}
{:ok, n} = @
o = a |> b(@)
p = @ |> b()
q = a ++ @
r = 1..@
s = a && @
t = a || @
u = a in @
if @ do
case @ do
with {:ok, x} <- @ do
with {:ok, x} <- a, y = @ do
for x <- @, do: x
for x <- b, do: @
cond do @ -> 1 end
true -> @
{:ok, x} -> @
x when x > 0 -> @
otra(a, @)
otra(a,@)
otra a, @
otra(a, k: @)
@
@ # nota
(@)
raise @
send(a, @)
c = 1; @
a = ~s(x "y) <> @
a = 'it"s'; @
a = "it's" <> @
a = "# no" <> @
a = ?"; @
^x = @
@.k
@ && a
unless @, do: 1
def x, do: @
defp y(z), do: @
k: @,` },
  erl: { archivo: 'uso.erl', define: '-module(uso).\ncobrar(X) -> X.', abre: 'usar(A, B) ->', cierra: '    ok.', sangria: '    ', llama: 'cobrar(1)', lineas: `C = @,
D = [@, 2],
D2 = [@ | B],
D3 = [X || X <- @],
D4 = [@ || X <- B],
E = {ok, @},
F = #{k => @},
F2 = A#{k := @},
F3 = #caja{k = @},
G = fun() -> @ end,
G2 = fun(X) -> @ end,
H = -@,
I = not @,
J = A ++ @,
K = A andalso @,
L = A + @,
{ok, M} = @,
case @ of
case A of 1 -> @ end,
1 -> @;
_ when A > 0 -> @;
if A -> @; true -> 0 end,
otra(A, @),
otra(A,@),
lists:map(fun(X) -> @ end, B),
@,
@, % nota
(@),
A ! @,
try @ catch _:_ -> 0 end,
begin @ end,
throw(@),
N = "a\\"b", @,
O = $", @,
P = <<"x">>, @,
Q = "% no", @,
R = 'a b', @,
catch @,
S = <<(@)/binary>>,
?MODULE:cobrar(1),
uso:cobrar(1),
A == @,
receive X -> @ after 0 -> ok end,` },
  hs: { archivo: 'Uso.hs', define: 'module Uso where\ncobrar :: Int -> Int\ncobrar x = x', abre: 'usar a b = do', cierra: '', sangria: '  ', llama: 'cobrar 1', lineas: `@
@ -- nota
let c = @
c <- @
let d = "x" ++ show (@)
let e = [@, 2]
let f = (@, 2)
let g = if a then @ else 0
let h = if a then 0 else @
let i = \\x -> @
let j = b $ @
let k = b . cobrar $ 1
let l = map cobrar b
let l2 = cobrar <$> b
let m = [@ | x <- b]
let n = [x | x <- [1..@]]
let o = - (@)
let p = case @ of
let q = case a of { 1 -> @ }
let r = (@)
let s = a + @
let t = b (@)
let u = a \`mod\` @
let v = '"' : show (@)
let w = "it's" ++ show (@)
let x' = @
let y = a' + @
let z = Caja { k = @ }
let z2 = b { k = @ }
return $ @
return (@)
when (@ > 0) $ b
if @ > 0
  then @
  else @
| @ > 0 = 1
| otherwise = @
1 -> @
where z3 = @
print (@)
print $ @
b >>= cobrar
b <$> @
b $! @
(cobrar . b) 1
flip cobrar 1
b "-- no" (@)` },
  clj: { archivo: 'uso.clj', define: '(ns uso)\n(defn cobrar [x] x)', abre: '(defn usar [a b]', cierra: '  )', sangria: '  ', llama: '(cobrar 1)', lineas: `@
@ ; nota
(let [c @] c)
(str "x" @ "y")
[@ 2]
{:k @}
#{@}
'(a) @
(if a @ 0)
(if a 0 @)
(when @ 1)
(or a @)
(not @)
(fn [x] @)
#(cobrar %)
(map cobrar b)
(-> a cobrar)
(->> b (map cobrar))
(-> a (cobrar))
(def d @)
(cond @ 1)
(do @ @)
(b @)
(b a @)
@(future @)
(try @ (catch Exception e 1))
(swap! a cobrar)
(apply cobrar b)
(partial cobrar 1)
(comp b cobrar)
(uso/cobrar 1)
(for [x @] x)
(loop [x @] x)
(assoc a :k @)
(str \\" @)
(str "it's" @)
(str "; no" @)
(.foo @)
(. @ foo)
(Foo. @)
(throw @)
(#'uso/cobrar 1)
(some-> a cobrar)` },
  ml: { archivo: 'uso.ml', define: 'let cobrar x = x', abre: 'let usar a b =', cierra: '  0', sangria: '  ', llama: 'cobrar 1', objeto: ['class caja = object\n  method cobrar x = x\nend\nclass banco = object\n  method cobrar x = x\nend', 'let usar a b (caja : caja) =', 'caja#cobrar 1'], lineas: `let c = @ in
let c = @
@;
@ (* nota *);
ignore (@);
let d = "x" ^ string_of_int (@) in
let e = [@; 2] in
let e2 = [| @ |] in
let f = (@, 2) in
let g = if a then @ else 0 in
let h = if a then 0 else @ in
let i = fun x -> @ in
let i2 = function _ -> @ in
let j = List.map cobrar b in
let j2 = b |> cobrar in
let j3 = cobrar @@ 1 in
let j4 = b |> List.map cobrar in
let k = - (@) in
let l = not (@) in
let m = { k = @ } in
let m2 = { b with k = @ } in
let n = !(@) in
let o = ref (@) in
r := @;
b.(@) <- 1;
b.k <- @;
match @ with
| 1 -> @
| _ when @ > 0 -> 0
if @ > 0 then 1 else 0
while @ > 0 do () done;
for i = 0 to @ do () done;
for i = @ to 2 do () done;
try @ with _ -> 0
begin @ end
raise (E (@))
assert (@ > 0);
b (@)
b ~k:(@)
Some (@)
Printf.printf "%d" (@);
Printf.printf "it's %d" (@);
let p = '"' in ignore (@);
a && @ > 0
a :: @ :: []
b (fun () -> @)
let* q = @ in
let q = lazy (@) in
let r = "(* no" in ignore (@);` },
  fs: { archivo: 'uso.fs', define: 'module Uso\nlet cobrar x = x', abre: 'let usar a b =', cierra: '    0', sangria: '    ', llama: 'cobrar 1', objeto: ['module Uso\ntype Caja() =\n    member this.Cobrar(x: int) = x\ntype Banco() =\n    member this.Cobrar(x: int) = x', 'let usar a b (caja: Caja) =', 'caja.Cobrar(1)'], lineas: `let c = @
@ |> ignore
@ // nota
let d = $"x {@} y"
let d2 = sprintf "x %d" (@)
let d3 = "{" + string (@) + "}"
let e = [ @; 2 ]
let e2 = [| @ |]
let e3 = seq { yield @ }
let f = (@, 2)
let g = if a then @ else 0
let h = if a then 0 else @
let i = fun x -> @
let j = List.map cobrar b
let j2 = b |> cobrar
let j3 = cobrar <| 1
let j4 = b >> cobrar
let k = -(@)
let l = not (@)
let m = { K = @ }
let n = async { return @ }
let n2 = async { return! @ }
let! o = @
let mutable p = @
p <- @
do! @
do @
use q = @
match @ with
| 1 -> @
| _ when @ > 0 -> 0
if @ > 0 then 1 else 0
while @ > 0 do ()
for i in 0 .. @ do ()
for i in @ do ()
try @ with _ -> 0
raise (E (@))
b (@)
b.Hacer(@)
Some (@)
printfn "%d" (@)
printfn "it's %d" (@)
let r = '"' in @
let s = '\\'' in @
a :: @ :: []
lazy (@)
let t = "// no" + string (@)
let u = @"C:\\" + string (@)
elif @ > 0 then` },
  lisp: { archivo: 'uso.lisp', define: '(defun cobrar (x) x)', abre: '(defun usar (a b)', cierra: '  )', sangria: '  ', llama: '(cobrar 1)', lineas: `@
@ ; nota
(let ((c @)) c)
(let* ((c @) (d 1)) c)
(setf c @)
(list @ 2)
(if a @ 0)
(if a 0 @)
(when @ 1)
(or a @)
(not @)
(lambda (x) @)
(mapcar #'cobrar b)
(funcall #'cobrar 1)
(funcall 'cobrar 1)
(apply #'cobrar b)
(cond (@ 1))
(cond (a @))
(progn @ @)
(b a @)
(loop for x in @ collect x)
(dolist (x @) x)
(format t "~a" @)
(format t "it's ~a" @)
(char= #\\" (char @ 0))
\`(a ,@ b)
(values @ 2)
(return-from usar @)
(b "; no" @)` },
  nim: { archivo: 'uso.nim', define: 'proc cobrar(x: int): int = x', abre: 'proc usar(a: int, b: seq[int]) =', cierra: '', sangria: '  ', llama: 'cobrar(1)', lineas: `let c = @
var d: int = @
let e = "x" & $@
let e2 = "{" & $@ & "}"
let e3 = &"x {@} y"
let e4 = fmt"x {@} y"
let f = if a > 0: @ else: 0
let f2 = if a > 0: 0 else: @
let g = @[@, 2]
let g2 = [@, 2]
let h = (@, 2)
let h2 = {"k": @}.toTable
let i = -@
let j = not (@ > 0)
if @ > 0: discard
while @ > 0: break
for x in 0..@: discard
for x in 0 ..< @: discard
case @
of 1: discard @
else: discard @
otra(a, @)
otra(a,@)
otra a, @
otra(k = @)
discard @
@
@ # nota
echo @
echo "x", @
return @
result = @
result.add @
raise @
a += @
a.k = @
defer: @
let k = b[@]
let l = proc (): int = @
let m = '"'; echo @
let n = "# no" & $@
a.otra(@)
1.cobrar()
yield @` },
  zig: { archivo: 'uso.zig', define: 'fn cobrar(x: i32) i32 { return x; }', abre: 'fn usar(a: i32, b: ?i32) !i32 {', cierra: '}', sangria: '    ', llama: 'cobrar(1)', objeto: ['const Caja = struct {\n    fn cobrar(self: *Caja, x: i32) i32 { return x; }\n};\nconst Banco = struct {\n    fn cobrar(self: *Banco, x: i32) i32 { return x; }\n};', 'fn usar(a: i32, b: ?i32, caja: *Caja) !i32 {', 'caja.cobrar(1)'], lineas: `const c = @;
var d: i32 = @;
const e = try @;
const f = @ catch 0;
const f2 = b orelse @;
const g = if (a > 0) @ else 0;
const g2 = if (a > 0) 0 else @;
const h = [_]i32{ @, 2 };
const i = .{ .k = @ };
const i2 = .{@};
const j = -@;
const k = !@;
const l = &@;
const l2 = @.*;
const m = a + @;
if (@ > 0) {}
if (@) |x| {}
while (@ > 0) {}
while (@) |x| {}
for (@) |x| {}
for (0..@) |x| {}
switch (@) { else => {} }
1 => @,
else => @,
otra(a, @);
otra(a,@);
_ = @;
@;
@; // nota
return @;
return try @;
break :blk @;
defer @;
errdefer @;
a += @;
a = 1; @;
std.debug.print("{d}", .{@});
std.debug.print("{{}} {d}", .{@});
const n = '"'; _ = @;
const o = '\\''; _ = @;
const p = "// no"; _ = @;
const q = b[@];
const r = b[0..@];
const s = comptime @;
await @;` },
  sol: { archivo: 'Uso.sol', define: 'contract Uso {\n    function cobrar(uint x) internal returns (uint) { return x; }', abre: '    function usar(uint a, uint b) public returns (uint) {', cierra: '    }\n}', sangria: '        ', llama: 'cobrar(1)', objeto: ['contract Caja {\n    function cobrar(uint x) public returns (uint) { return x; }\n}\ncontract Banco {\n    function cobrar(uint x) public returns (uint) { return x; }\n}\ncontract Uso {', '    function usar(uint a, uint b, Caja caja) public returns (uint) {', 'caja.cobrar(1)'], lineas: `uint c = @;
c = a > 0 ? @ : 0;
c = a > 0 ? 0 : @;
c += @;
c = -int(@);
if (@ > 0) {}
while (@ > 0) break;
for (uint i = @; i < 2; i++) {}
require(@ > 0, "x");
require(!(@ > 0));
emit Pago(@);
revert Fallo(@);
otra(a, @);
otra(a,@);
@;
@; // nota
/* nota */ @;
(uint d, uint e) = @;
(, uint f) = @;
m[@] = 1;
delete m[@];
return @;
return (a, @);
new Otra(@);
Otra(a).hacer(@);
Otra(a).hacer{value: @}(1);
unchecked { @; }
c = a == @;
c = a && @;
string memory s = "// no"; @;
string memory t = 'it"s'; @;
assembly {} @;` },
  sql: { archivo: 'uso.sql', define: 'CREATE FUNCTION cobrar(x int) RETURNS int AS $$ SELECT x $$ LANGUAGE sql;', abre: 'CREATE FUNCTION usar(a int, b int) RETURNS int AS $$\nBEGIN', cierra: 'END;\n$$ LANGUAGE plpgsql;', sangria: '  ', llama: 'cobrar(1)', lineas: `SELECT @;
SELECT a, @ FROM t;
SELECT a,@ FROM t;
SELECT @ AS c FROM t;
SELECT * FROM @;
SELECT * FROM t WHERE k = @;
SELECT * FROM t JOIN @ ON true;
SELECT * FROM t ORDER BY @;
PERFORM @;
c := @;
c = @;
IF @ > 0 THEN
ELSIF @ > 0 THEN
IF NOT @ THEN
RETURN @;
RETURN QUERY SELECT @;
WHILE @ > 0 LOOP
FOR x IN SELECT @ LOOP
INSERT INTO t VALUES (@);
UPDATE t SET k = @;
DELETE FROM t WHERE k = @;
CASE WHEN a > 0 THEN @ ELSE 0 END;
CASE WHEN a > 0 THEN 0 ELSE @ END;
SELECT 'it''s' || @;
SELECT 'x' || @ || 'y';
SELECT '-- no', @;
SELECT coalesce(@, 0);
SELECT -@;
SELECT @::text;
SELECT (@).k;
SELECT @ INTO c;
EXECUTE format('x', @);
SELECT @; -- nota
/* nota */ SELECT @;
SELECT public.cobrar(1);
RAISE NOTICE '%', @;` },
  f90: { archivo: 'uso.f90', define: 'module uso\ncontains\n  function cobrar(x) result(r)\n    integer :: x, r\n    r = x\n  end function cobrar', abre: '  subroutine usar(a, b)', cierra: '  end subroutine usar\nend module uso', sangria: '    ', llama: 'cobrar(1)', lineas: `c = @
c = a + @
c = -@
c = a*@
c = a/@
c = a**@
c = (/ @, 2 /)
c = [@, 2]
c = a%k + @
a%k = @
b(@) = 1
c = b(@)
c = b(1:@)
if (@ > 0) then
if (.not. @ > 0) c = 1
if (a > 0) c = @
else if (@ > 0) then
do while (@ > 0)
do i = 1, @
do i = @, 2
select case (@)
print *, @
write(*,*) 'x', @
write(*,'(a)') @
call otra(a, @)
call otra(a,@)
call otra(k=@)
c = @ ! nota
c = 1; c = @
c = 'it''s' // char(@)
c = "it's" // char(@)
c = '! no' // char(@)
if (a > 0 .and. @ > 0) then
c = a == @
c = a .eq. @
allocate(b(@))
integer :: d = @
return; c = @
associate (e => @)
c = merge(@, 0, .true.)` },
  pas: { archivo: 'uso.pas', define: 'unit uso;\ninterface\nimplementation\nfunction Cobrar(x: Integer): Integer;\nbegin\n  Result := x;\nend;', abre: 'procedure Usar(a, b: Integer);\nbegin', cierra: 'end;\nend.', sangria: '  ', llama: 'Cobrar(1)', objeto: ['unit uso;\ninterface\ntype\n  TCaja = class\n    function Cobrar(x: Integer): Integer;\n  end;\n  TBanco = class\n    function Cobrar(x: Integer): Integer;\n  end;\nimplementation\nfunction TCaja.Cobrar(x: Integer): Integer;\nbegin\n  Result := x;\nend;\nfunction TBanco.Cobrar(x: Integer): Integer;\nbegin\n  Result := x;\nend;', 'procedure Usar(a, b: Integer; caja: TCaja);\nbegin', 'caja.Cobrar(1)'], lineas: `c := @;
c := a + @;
c := -@;
c := 'x' + IntToStr(@) + 'y';
c := 'it''s' + IntToStr(@);
c := '"' + IntToStr(@);
c := [@, 2];
b[@] := 1;
c := b[@];
c.K := @;
if @ > 0 then
if not (@ > 0) then
if a > 0 then @ else c := 1;
if a > 0 then c := 1 else @;
while @ > 0 do
repeat until @ > 0;
for i := 0 to @ do
for i := @ downto 0 do
for x in @ do
case @ of
1: @;
with @ do
Otra(a, @);
Otra(a,@);
@;
@; // nota
@; { nota }
{ nota } @;
(* nota *) @;
Exit(@);
Result := @;
raise E.Create(@);
c := a; @;
begin @; end;
try @; finally end;
c := a and (@ > 0);
c := a div @;
c := TCaja(@);
c := @ as TCaja;
c := @cobrar;
c := a = @;
c := '// no' + IntToStr(@);
c := '{ no' + IntToStr(@);
c := 'a\\' + IntToStr(@);
c := #13#10 + IntToStr(@);
c := COBRAR(1);
else @;` },
  v: { archivo: 'uso.sv', define: 'module uso;\n  function automatic int cobrar(input int x);\n    return x;\n  endfunction', abre: '  task usar(input int a, input int b);', cierra: '  endtask\nendmodule', sangria: '    ', llama: 'cobrar(1)', objeto: ['module uso;\n  class Caja;\n    function int cobrar(input int x);\n      return x;\n    endfunction\n  endclass\n  class Banco;\n    function int cobrar(input int x);\n      return x;\n    endfunction\n  endclass', '  task usar(input int a, input int b, Caja caja);', 'caja.cobrar(1)'], lineas: `c = @;
c <= @;
c = a + @;
c = a ? @ : 0;
c = a ? 0 : @;
c = !@;
c = ~@;
c = {@, 2'b01};
c = '{@, 2};
c = b[@];
b[@] = 1;
c = 8'hFF & @;
if (@ > 0) c = 1;
if (a) c = @;
while (@ > 0) c = 1;
for (int i = @; i < 2; i++) c = 1;
case (@)
1: c = @;
$display("%d", @);
$display("a \\"b\\" %d", @);
otra(a, @);
otra(a,@);
void'(@);
c = @; // nota
/* nota */ c = @;
return @;
c = int'(@);
assert (@ > 0);
assign c = @;
#1 c = @;
begin c = @; end
c = a == @;
$display("// no"); c = @;` },
  vhd: { archivo: 'uso.vhd', define: 'package body uso is\n  function cobrar(x : integer) return integer is\n  begin\n    return x;\n  end function;', abre: '  procedure usar(a : integer; signal b : out integer) is\n  begin', cierra: '  end procedure;\nend package body;', sangria: '    ', llama: 'cobrar(1)', lineas: `c := @;
c <= @;
c := a + @;
c := -@;
c := "00" & to_slv(@);
c := '1' & to_slv(@);
c := '"' & to_str(@);
c <= @ when a > 0 else 0;
c <= 0 when a > 0 else @;
if @ > 0 then
elsif @ > 0 then
while @ > 0 loop
for i in 0 to @ loop
for i in @ downto 0 loop
case @ is
when 1 => c := @;
otra(a, @);
otra(a,@);
otra(k => @);
return @;
c := b(@);
b(@) := 1;
c := (others => @);
c := @; -- nota
report "x" & integer'image(@);
assert @ > 0 report "x";
c := a and @;
wait for @;
c := a = @;
c := "-- no" & to_str(@);
variable d : integer := @;` },
  vb: { archivo: 'Uso.vb', define: 'Public Class Uso\n    Public Shared Function Cobrar(x As Integer) As Integer\n        Return x\n    End Function', abre: '    Public Shared Function Usar(a As Integer, b As Integer?) As Integer', cierra: '    End Function\nEnd Class', sangria: '        ', llama: 'Cobrar(1)', objeto: ['Public Class Caja\n    Public Function Cobrar(x As Integer) As Integer\n        Return x\n    End Function\nEnd Class\nPublic Class Banco\n    Public Function Cobrar(x As Integer) As Integer\n        Return x\n    End Function\nEnd Class\nPublic Class Uso', '    Public Shared Function Usar(a As Integer, b As Integer?, caja As Caja) As Integer', 'caja.Cobrar(1)'], lineas: `Dim c = @
Dim d As Integer = @
Dim e = "x" & @ & "y"
Dim e2 = "{" & @ & "}"
Dim e3 = $"x {@} y"
Dim e4 = """" & @ & """"
Dim e5 = "C:\\" & @
Dim e6 = "it's " & @
Dim e7 = """a"" b" & @
Dim f = If(a > 0, @, 0)
Dim g = If(b, @)
Dim h = {@, 2}
Dim i = New Otra With {.K = @}
Dim j = New List(Of Integer) From {@}
Dim k = Function(x) @
Dim k2 = Sub() @
Dim l = -@
Dim m = Not (@ > 0)
Dim n = CInt(@)
Dim o = DirectCast(@, Object)
Dim p = TryCast(@, Object)?.ToString
If @ > 0 Then
If @ > 0 Then c = 1
If a > 0 Then @
If a > 0 Then c = 1 Else @
ElseIf @ > 0 Then
If a > 0 AndAlso @ > 0 Then
While @ > 0
Do While @ > 0
Loop Until @ > 0
For i = 0 To @
For Each x In @
Select Case @
Case @
Case 1 : @
Using q = @
SyncLock @
Otra(a, @)
Otra(a,@)
Otra(k:=@)
Call @
@
@ ' nota
(@).ToString()
Return @
Throw @
Await @
Yield @
c += @
c &= @
c = @
c.K = @
c(@) = 1
c = 1 : @
RaiseEvent X(@)
AddHandler c.X, Sub() @
c = a Mod @
c = a = @
Dim r = From x In @ Select x
Dim s = "' no" & @
Dim t = "a"c & @
Dim u = @ Is Nothing
With @
.K = @
Case Else : @` },
  adb: { archivo: 'uso.adb', define: 'package body Uso is\n   function Cobrar (X : Integer) return Integer is\n   begin\n      return X;\n   end Cobrar;', abre: '   procedure Usar (A, B : Integer) is\n   begin', cierra: '   end Usar;\nend Uso;', sangria: '      ', llama: 'Cobrar (1)', lineas: `C := @;
C := A + @;
C := -@;
C := "x" & Img (@);
C := """" & Img (@);
C := '"' & Img (@);
C := (@, 2);
C := (K => @);
C := B (@);
B (@) := 1;
C.K := @;
if @ > 0 then
elsif @ > 0 then
while @ > 0 loop
for I in 0 .. @ loop
case @ is
when 1 => C := @;
Otra (A, @);
Otra (A,@);
Otra (K => @);
return @;
C := @; -- nota
exit when @ > 0;
raise E with Img (@);
C := A and then @ > 0;
C := Integer (@);
C := Integer'(@);
C := (if A > 0 then @ else 0);
C := A = @;
C := "-- no" & Img (@);
C := Uso.Cobrar (1);
D : Integer := @;
null; C := @;` },
  tcl: { archivo: 'uso.tcl', define: 'proc cobrar {x} {\n    return $x\n}', abre: 'proc usar {a b} {', cierra: '}', sangria: '    ', llama: 'cobrar 1', lineas: `@
set c [@]
set c "x [@] y"
set c [expr {[@] + 1}]
puts [@]
puts "x [@]"
puts "it's [@]"
if {[@] > 0} {
if {$a} { @ }
while {[@] > 0} {
foreach x [@] {
return [@]
otra $a [@]
otra [@] $a
list [@] 2
@ ;# nota
set c 1; @
catch { @ } err
switch [@] {
dict set d k [@]
set b([@]) 1
eval { @ }
after 100 { @ }
[@] hacer
set c [otra [@]]
set c "\\"[@]\\""` },
  gd: { archivo: 'uso.gd', define: 'extends Node\nfunc cobrar(x):\n\treturn x', abre: 'func usar(a, b):', cierra: '', sangria: '\t', llama: 'cobrar(1)', objeto: ['extends Node\nclass Caja:\n\tfunc cobrar(x):\n\t\treturn x\nclass Banco:\n\tfunc cobrar(x):\n\t\treturn x', 'func usar(a, b, caja: Caja):', 'caja.cobrar(1)'], lineas: `var c = @
var d: int = @
var e := @
var f = "x" + str(@)
var f2 = "x %d" % @
var g = @ if a else 0
var g2 = 0 if a else @
var h = [@, 2]
var i = {"k": @}
var i2 = {k = @}
var j = -@
var k = not @
var k2 = !@
var l = b[@]
b[@] = 1
if @:
if not @:
elif @:
while @:
for x in @:
match @:
1: @
otra(a, @)
otra(a,@)
@
@ # nota
(@)
return @
await @
a += @
a.k = @
a = 1; @
var m = func(): return @
var n = @ as int
var o = self.cobrar(1)
print(@)
var p = "it's" + str(@)
var q = '"' + str(@)
var r = "# no" + str(@)
var s = a and @
assert(@)
emit_signal("x", @)
if a: @
else: @` },
  cr: { archivo: 'uso.cr', define: 'def cobrar(x)\n  x\nend', abre: 'def usar(a, b)', cierra: 'end', sangria: '  ', llama: 'cobrar(1)', objeto: ['class Caja\n  def cobrar(x)\n    x\n  end\nend\nclass Banco\n  def cobrar(x)\n    x\n  end\nend', 'def usar(a, b, caja : Caja)', 'caja.cobrar(1)'], lineas: `a = @
a = "x #{@} y"
a = [@, 2]
a = {k: @}
a = {"k" => @}
a = b ? @ : 0
a = b || @
a = !@
a = ->{ @ }
if @
return @
puts @
otra(a, @)
otra a, @
@
@ if a
b.each { |x| @ }
a = @.as(Int32)
a = '"'; @
a = "it's" + @.to_s
case @
when @
spawn { @ }
raise @
yield @` },
  tf: { archivo: 'uso.tf', define: 'variable "cobrar" {\n  default = 1\n}', abre: 'resource "x" "y" {', cierra: '}', sangria: '  ', llama: 'var.cobrar', lineas: `a = @
a = "x \${@} y"
a = [@, 2]
a = { k = @ }
a = b ? @ : 0
a = max(@, 2)
a = !@
a = [for x in @ : x]
a = @[0]
a = @ == 1
count = @ > 0 ? 1 : 0` },
};
