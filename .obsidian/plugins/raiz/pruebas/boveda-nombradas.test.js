// Funciones que se usan sin llamarlas: un método que se pasa por su nombre, uno que un marco nombra en un texto,
// y las que nombran una escena o un archivo de despliegue. Borrarlas o cambiarles el nombre rompe eso igual.
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal } = require('./lib/comun');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('nombradas');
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
  // ───────── Un método que se pasa por su nombre ─────────
  ['Swift: #selector, un cierre y una propiedad', {
    'a.swift': ['class Vista {', '  func armar() {', '    boton.addTarget(self, action: #selector(tocar), for: .touch)', '    lista.forEach(tocar)', '    let f = Vista.tocar', '    boton.onTap = tocar', '    usar(.tocar)', '  }', '  func otro(tocar: Int) { usar(tocar) }', '  @objc func tocar(_ x: Int) {}', '}'],
  }, { 'Vista.tocar': ' / a.swift:3 a.swift:4 a.swift:5 a.swift:6' }],
  ['Dart: onPressed: guardar, y una variable o un parámetro con ese nombre', {
    'a.dart': ['class Pag {', '  Widget build(c) {', '    final guardar = 3;', '    return Boton(onPressed: guardar);', '  }', '  Widget otra(c, {guardar}) {', '    return Boton(onPressed: guardar);', '  }', '  Widget buena(c) {', '    return Boton(', '      onPressed: guardar,', '      child: Texto(),', '    );', '  }', '  void guardar() {}', '  void _oculto(x) {}', '  void iniciar() { evento.listen(_oculto); }', '}', 'class Pag2 {', '  void ver(Pag p, otro) {', '    usar(p.guardar);', '    usar(otro.guardar);', '  }', '}'],
  }, { 'Pag.guardar': ' / a.dart:11 a.dart:21', 'Pag._oculto': ' / a.dart:17' }],
  ['C#: eventos, nameof y delegados; dos clases con el mismo nombre', {
    'a.cs': ['class Caja {', '  void Abrir(int Cerrar) {', '    Usar(Cerrar);', '  }', '  void Otra() {', '    var Cerrar = 3;', '    Usar(Cerrar);', '  }', '  void Cerrar() {}', '  void Bien(Caja otra) {', '    Usar(otra.Cerrar);', '    boton.Click += Cerrar;', '    this.boton.Click -= this.Cerrar;', '    log(nameof(Cerrar));', '  }', '}', 'class Ajena {', '  void X() {', '    Usar(Cerrar);', '  }', '  void Cerrar() {}', '}'],
  }, { 'Caja.Cerrar': ' / a.cs:11 a.cs:12 a.cs:13 a.cs:14', 'Ajena.Cerrar': ' / a.cs:19' }],
  ['Java: this::tocar y Vista::otra', {
    'Vista.java': ['class Vista {', '  void armar(Vista v) {', '    boton.setOnClick(this::tocar);', '    lista.forEach(Vista::otra);', '    lista.forEach(v::tocar);', '  }', '  void tocar(int x) {}', '  static void otra(int x) {}', '}'],
  }, { 'Vista.tocar': ' / Vista.java:3 Vista.java:5', 'Vista.otra': ' / Vista.java:4' }],
  ['Kotlin: ::tocar, solo dentro de su clase', {
    'a.kt': ['class Vista {', '  fun armar() {', '    boton.setOnClick(::tocar)', '    lista.forEach(this::tocar)', '    Boton(onClick = ::tocar)', '  }', '  fun tocar(x: Int) {}', '}', 'class Otra {', '  fun armar() {', '    boton.setOnClick(::tocar)', '  }', '}', 'fun tocar(x: Int) {}'],
  }, { 'Vista.tocar': ' / a.kt:3 a.kt:4 a.kt:5' }],
  ['Scala: un método donde se espera una función', {
    'a.scala': ['class Vista {', '  def armar(): Unit = {', '    boton.onClick(tocar)', '    lista.foreach(tocar)', '  }', '  def tocar(x: Int): Unit = {}', '}'],
  }, { 'Vista.tocar': ' / a.scala:3 a.scala:4' }],
  ['Go: http.HandleFunc("/", s.Inicio), y un campo de otro tipo que se llama igual', {
    'a.go': ['package a', '', 'type Srv struct{ n int }', '', 'func (s *Srv) Inicio(w int) {}', 'func (s *Srv) Rutas(otro Otro) {', '\thttp.HandleFunc("/", s.Inicio)', '\thttp.HandleFunc("/", s.medir(s.Inicio))', '\thttp.HandleFunc("/x", otro.Inicio)', '\tm := map[string]any{"a": s.Inicio}', '}', '', 'type Otro struct{ Inicio func(int) }'],
  }, { 'Srv.Inicio': ' / a.go:10 a.go:7 a.go:8' }],
  ['Rust: Self::tocar', {
    'a.rs': ['struct Vista;', 'impl Vista {', '    fn armar(&self) {', '        boton.conectar(Self::tocar);', '        lista.iter().map(Vista::tocar);', '    }', '    fn tocar(x: i32) {}', '}'],
  }, { 'Vista.tocar': ' / a.rs:4 a.rs:5' }],
  ['C++: &Vista::tocar', {
    'a.cpp': ['class Vista {', '  void armar() {', '    connect(boton, &Boton::clic, this, &Vista::tocar);', '  }', '  void tocar(int x) {}', '};'],
  }, { 'Vista.tocar': ' / a.cpp:3' }],
  ['Python: de un objeto que se sabe de qué clase es; de otro, no', {
    'a.py': ['class Ped:', '    def total(self):', '        return 1', '', '', 'def f(p: Ped, q):', '    usar(p.total)', '    usar(q.total)', '    usar(key=p.total)', '    return {"t": p.total}'],
  }, { 'Ped.total': ' / a.py:10 a.py:7 a.py:9' }],
  ['JavaScript: const cobrar = caja.cobrar, y después cobrar()', {
    'caja.js': ['export class Caja {', '  cobrar(x) {', '    return x;', '  }', '}'],
    'uso.js': ["import { Caja } from './caja';", 'const caja = new Caja({', '  x: 1,', '});', 'const cobrar = caja.cobrar;', 'export function ver() {', '  return cobrar(1);', '}'],
  }, { 'Caja.cobrar': 'uso.js:7 / uso.js:5' }],
  ['JavaScript: const { cobrar } = caja, y después pasarla', {
    'caja.js': ['export class Caja {', '  cobrar(x) { return x; }', '}'],
    'usa.js': ["import { Caja } from './caja.js';", 'const caja = new Caja();', 'const { cobrar } = caja;', 'boton.onclick = cobrar;', 'lista.map(cobrar);'],
  }, { 'Caja.cobrar': ' / usa.js:4 usa.js:5' }],
  // ───────── Un campo que se llama igual que el método no es el método ─────────
  ['Rust: self.total es el campo', { 'a.rs': ['struct Pedido { total: f64 }', 'impl Pedido {', '    fn total(&self) -> f64 { self.total }', '    fn sumar(&self) -> f64 {', '        let x = self.total;', '        guardar(self.total, 2);', '        x', '    }', '}'] }, { 'Pedido.total': '' }],
  ['Java: this.monto es el campo', { 'Boleta.java': ['class Boleta {', '  private int monto;', '  int monto() { return monto; }', '  int doble() {', '    guardar(this.monto);', '    guardar(monto);', '    return this.monto;', '  }', '}'] }, { 'Boleta.monto': '' }],
  ['Kotlin: this.saldo es la propiedad', { 'a.kt': ['class Factura(val saldo: Int) {', '  fun saldo(): Int = saldo', '  fun ver() {', '    guardar(this.saldo)', '    guardar(saldo)', '  }', '}'] }, { 'Factura.saldo': '' }],
  ['C++: this->zeta es el campo', { 'a.cpp': ['class Punto {', '  int zeta() const { return 1; }', '  void ver() {', '    usar(this->zeta);', '    usar(zeta);', '  }', '};'] }, { 'Punto.zeta': '' }],
  ['PHP: $this->titulo es la propiedad', { 'a.php': ['<?php', 'class Doc {', '  private $titulo;', '  function titulo() { return $this->titulo; }', '  function ver() { usar($this->titulo); }', '}'] }, { 'Doc.titulo': '' }],
  // ───────── Los marcos las nombran en un texto ─────────
  ['WordPress: ganchos y array_map', {
    'functions.php': ['<?php', 'function mi_menu() {', '  return 1;', '}', 'add_action("init", "mi_menu");', "add_filter( 'the_content', 'mi_menu' );", '$x = array_map("doble", $xs);', 'function doble($n) { return $n * 2; }', '$texto = "mi_menu es un texto";', 'echo "mi_menu";', '// add_action("init", "mi_menu");'],
  }, { mi_menu: ' / functions.php:5 functions.php:6', doble: ' / functions.php:7' }],
  ['PHP: [$this, "tocar"], array(self::class, …) y otra clase con ese nombre', {
    'a.php': ['<?php', 'class Vista {', '  function armar() {', "    add_action('init', [$this, 'tocar']);", "    add_action('init', array($this, 'tocar'));", "    usort($xs, [self::class, 'tocar']);", '    $f = $this->tocar(...);', '  }', '  function tocar() {}', '}'],
  }, { 'Vista.tocar': 'a.php:7 / a.php:4 a.php:5 a.php:6' }],
  ['Laravel: rutas a un controlador, y otro con el mismo método', {
    'routes/web.php': ['<?php', 'Route::get("/pagar", [PedidoController::class, "pagar"]);', 'Route::post("/cobrar", "PedidoController@cobrar");', 'Route::get("/x", [OtroController::class, "pagar"]);'],
    'app/PedidoController.php': ['<?php', 'class PedidoController extends Controller {', '    public function pagar() {}', '    public function cobrar() {}', '}'],
    'app/OtroController.php': ['<?php', 'class OtroController extends Controller {', '    public function pagar() {}', '}'],
  }, { 'PedidoController.pagar': ' / routes/web.php:2', 'PedidoController.cobrar': ' / routes/web.php:3', 'OtroController.pagar': ' / routes/web.php:4' }],
  ['Rails: "pedidos#pagar", con un controlador dentro de un módulo', {
    'config/routes.rb': ['Rails.application.routes.draw do', '  get "/pagar", to: "pedidos#pagar"', '  post "cobrar" => "admin/pedidos#pagar"', '  # get "/x", to: "pedidos#pagar"', 'end'],
    'app/controllers/pedidos_controller.rb': ['class PedidosController < ApplicationController', '  def pagar', '  end', 'end'],
    'app/controllers/admin/pedidos_controller.rb': ['module Admin', '  class PedidosController < ApplicationController', '    def pagar', '    end', '  end', 'end'],
  }, { 'app/controllers/pedidos_controller.rb#pagar': ' / config/routes.rb:2', 'app/controllers/admin/pedidos_controller.rb#pagar': ' / config/routes.rb:3' }],
  ['Flask: url_for, en Python y en la plantilla', {
    'app.py': ['@app.route("/pagar")', 'def pagar():', '    return 1', '', '', 'def inicio():', '    return redirect(url_for("pagar"))', '', '', 'def otra():', '    return url_for("web.inicio", x="pagar")'],
    'templates/a.html': [`<a href="{{ url_for('inicio') }}">x</a>`, `<a href="{{ url_for('pagar', id=3) }}">x</a>`, `<p>url_for('pagar')</p>`],
  }, { pagar: 'templates/a.html:2 / app.py:7', inicio: 'templates/a.html:1 / app.py:11' }],
  ['Python: la ruta completa en un texto, y getattr', {
    'tienda/__init__.py': [''],
    'tienda/caja.py': ['class Caja:', '    def cobrar(self):', '        return 1', '', '', 'def anular(x):', '    return x'],
    'pruebas.py': ['@patch("tienda.caja.Caja.cobrar")', 'def test_a(m):', '    pass', '', '', 'TAREA = {"task": "tienda.caja.anular"}', 'x = getattr(caja, "cobrar")', 'NOTA = "otra.caja.anular"', '# "tienda.caja.anular"', 'LARGA = "vea tienda.caja.anular"'],
  }, { 'Caja.cobrar': ' / pruebas.py:1 pruebas.py:7', anular: ' / pruebas.py:6' }],
  ['Jest y Vitest: spyOn(caja, "cobrar")', {
    'src/caja.ts': ['export class Caja {', '  cobrar(x: number) { return x; }', '}'],
    'src/caja.test.ts': ['import { Caja } from "./caja";', 'jest.spyOn(new Caja(), "cobrar");', 'vi.spyOn(Caja.prototype, "cobrar").mockReturnValue(1);', 'const t = "cobrar";'],
  }, { 'Caja.cobrar': ' / src/caja.test.ts:2 src/caja.test.ts:3' }],
  ['ASP.NET: RedirectToAction y nameof', {
    'PedidosController.cs': ['public class PedidosController : Controller {', '  public IActionResult Pagar(int id) { return View(); }', '  public IActionResult Cobrar() {', '    return RedirectToAction("Pagar", new { id = 1 });', '  }', '  public IActionResult Ir() {', '    return RedirectToAction(nameof(Cobrar));', '  }', '}'],
  }, { 'PedidosController.Pagar': ' / PedidosController.cs:4', 'PedidosController.Cobrar': ' / PedidosController.cs:7' }],
  ['JUnit y reflexión: @MethodSource y getMethod', {
    'CajaTest.java': ['class CajaTest {', '  @MethodSource("montos")', '  void cobra(int x) {}', '  static Stream<Integer> montos() { return null; }', '  void b() throws Exception {', '    Caja.class.getMethod("cobrar", int.class);', '  }', '}'],
    'Caja.java': ['class Caja {', '  int cobrar(int x) { return x; }', '}'],
  }, { 'CajaTest.montos': ' / CajaTest.java:2', 'Caja.cobrar': ' / CajaTest.java:6' }],
  // ───────── Escenas y archivos de despliegue ─────────
  ['Godot: la señal de una escena', {
    'escenas/boton.gd': ['extends Button', '', 'func al_tocar():', '\tpass'],
    'escenas/otro.gd': ['extends Node', '', 'func al_tocar():', '\tpass'],
    'escenas/boton.tscn': ['[ext_resource path="res://escenas/boton.gd" type="Script" id=1]', '[connection signal="pressed" from="Boton" to="." method="al_tocar"]'],
  }, { 'escenas/boton.gd#al_tocar': ' / escenas/boton.tscn:2', 'escenas/otro.gd#al_tocar': '' }],
  ['Xcode y Unity: una pantalla y un menú', {
    'ios/Vista.swift': ['class Vista: UIViewController {', '  @IBAction func tocar(_ s: Any) {}', '}'],
    'ios/Main.storyboard': ['<viewController customClass="Vista">', '<action selector="tocar:" destination="a"/>'],
    'Assets/Boton.cs': ['public class Boton : MonoBehaviour {', '  public void Avisar() {}', '}'],
    'Assets/Menu.unity': ['        m_TargetAssemblyTypeName: Boton, Assembly-CSharp', '        m_MethodName: Avisar', '        m_MethodName: Avisarle'],
  }, { 'Vista.tocar': ' / ios/Main.storyboard:2', 'Boton.Avisar': ' / Assets/Menu.unity:2' }],
  ['pyproject, Procfile y serverless', {
    'tienda/__init__.py': [''],
    'tienda/cli.py': ['def main():', '    return 1', '', '', 'def otra():', '    return 2'],
    'tienda/web.py': ['def crear_app():', '    return 1'],
    'otra/cli.py': ['def main():', '    return 3'],
    'pyproject.toml': ['[project.scripts]', 'caja = "tienda.cli:main"', '# vieja = "tienda.cli:otra"'],
    'Procfile': ['web: gunicorn "tienda.web:crear_app()"'],
    'src/caja.js': ['export const cobrar = async (e) => e;'],
    'serverless.yml': ['functions:', '  cobrar:', '    handler: src/caja.cobrar'],
  }, { 'tienda/cli.py#main': ' / pyproject.toml:2', 'otra/cli.py#main': '', otra: '', crear_app: ' / Procfile:1', cobrar: ' / serverless.yml:3' }],
  ['AWS: una función por carpeta, todas app.manejar', {
    'crear/app.py': ['def manejar(e, c):', '    return 1'],
    'borrar/app.py': ['def manejar(e, c):', '    return 2'],
    'template.yaml': ['Resources:', '  Crear:', '    Properties:', '      CodeUri: crear/', '      Handler: app.manejar', '  Borrar:', '    Properties:', '      CodeUri: borrar/', '      Handler: app.manejar'],
  }, { 'crear/app.py#manejar': ' / template.yaml:5', 'borrar/app.py#manejar': ' / template.yaml:9' }],
  // ───────── Dos clases con el mismo método: cuál es lo dice el objeto, la clase en que está o la ruta ─────────
  ['WordPress: [$this, …] es de su clase, y $admin de la que se creó', {
    'a.php': ['<?php', 'class Admin {', '  function armar() {', "    add_action('init', [$this, 'estilos']);", "    add_action('x', array( $this, 'estilos' ));", '  }', '  function estilos() {}', '}'],
    'b.php': ['<?php', 'class Publico {', '  function estilos() {}', '}'],
    'c.php': ['<?php', 'class Plugin {', '  function ganchos() {', '    $admin = new Admin();', '    $pub = new Publico();', "    $this->cargador->add_action('admin_enqueue', $admin, 'estilos');", "    $this->cargador->add_action('wp_enqueue', $pub, 'estilos');", "    $this->cargador->add_action('wp_enqueue', $otro, 'estilos');", "    add_action('init', [$this, 'estilos']);", "    Registro::poner($admin, 'estilos');", "    $m = new \\ReflectionMethod($pub, 'estilos');", '  }', '}'],
  }, { 'Admin.estilos': ' / a.php:4 a.php:5 c.php:6', 'Publico.estilos': ' / c.php:11 c.php:7' }],
  ['Flask: url_for con el nombre de su Blueprint, o con un punto', {
    'blog.py': ['from flask import Blueprint, url_for, redirect', 'bp = Blueprint("blog", __name__)', '@bp.route("/")', 'def lista():', '    return 1', 'def crear():', '    return redirect(url_for(".lista"))'],
    'auth.py': ['from flask import Blueprint, url_for', 'bp = Blueprint("auth", __name__)', 'def lista():', '    return url_for("blog.lista")', 'def salir():', '    return url_for("auth.lista")'],
    'templates/a.html': ["<a href=\"{{ url_for('blog.lista') }}\">x</a>", "<a href=\"{{ url_for('auth.lista') }}\">x</a>"],
  }, { 'blog.py#lista': 'templates/a.html:1 / auth.py:4 blog.py:7', 'auth.py#lista': 'templates/a.html:2 / auth.py:6' }],
  ['Python: getattr(self, …), hasattr(c, …) y @patch.object(Caja, …)', {
    'caja.py': ['class Caja:', '    def cobrar(self):', '        return getattr(self, "cobrar")', '', 'class Cuenta:', '    def cobrar(self):', '        return 2'],
    'test_caja.py': ['from unittest.mock import patch', 'from caja import Caja, Cuenta', '@patch.object(Caja, "cobrar")', 'def test_a(m):', '    c = Cuenta()', '    assert hasattr(c, "cobrar")', '    assert hasattr(m, "cobrar")'],
  }, { 'Caja.cobrar': ' / caja.py:3 test_caja.py:3', 'Cuenta.cobrar': ' / test_caja.py:6' }],
  ['Jest: spyOn de un objeto o de un prototype, con dos clases', {
    'src/caja.ts': ['export class Caja {', '  cobrar() { return 1; }', '}', 'export class Cuenta {', '  cobrar() { return 2; }', '}'],
    'src/caja.test.ts': ["import { Caja, Cuenta } from './caja';", 'const caja = new Caja();', "jest.spyOn(caja, 'cobrar');", "jest.spyOn(Cuenta.prototype, 'cobrar');", "jest.spyOn(otra, 'cobrar');"],
  }, { 'Caja.cobrar': ' / src/caja.test.ts:3', 'Cuenta.cobrar': ' / src/caja.test.ts:4' }],
  ['ASP.NET: RedirectToAction("Index") es del mismo controlador, si no dice otro', {
    'PedidosController.cs': ['public class PedidosController : Controller {', '  public IActionResult Index() { return View(); }', '  public IActionResult Pagar() { return RedirectToAction("Index"); }', '}'],
    'CuentaController.cs': ['public class CuentaController : Controller {', '  public IActionResult Index() { return RedirectToAction("Index", "Pedidos"); }', '}'],
    'Views/Cuenta/Index.cshtml': ['<a asp-action="Index">x</a>', '<a asp-controller="Pedidos" asp-action="Index">x</a>'],
  }, { 'PedidosController.Index': 'Views/Cuenta/Index.cshtml:2 / CuentaController.cs:2 PedidosController.cs:3', 'CuentaController.Index': 'Views/Cuenta/Index.cshtml:1' }],
  ['JUnit: @MethodSource de su clase o de otra', {
    'ATest.java': ['class ATest {', '  @MethodSource("casos")', '  void a(int x) {}', '  static Stream<Integer> casos() { return null; }', '}'],
    'BTest.java': ['class BTest {', '  @MethodSource("casos")', '  void b(int x) {}', '  @MethodSource("ATest#casos")', '  void c(int x) {}', '  static Stream<Integer> casos() { return null; }', '}'],
  }, { 'ATest.casos': ' / ATest.java:2 BTest.java:4', 'BTest.casos': ' / BTest.java:2' }],
  ['Rails: resources, con only y except', {
    'config/routes.rb': ['Rails.application.routes.draw do', '  resources :pedidos, only: [:index, :show]', '  resources :clientes, except: [:destroy] do', '    resources :pagos', '  end', '  resources :pedidos_viejos', 'end'],
    'app/controllers/pedidos_controller.rb': ['class PedidosController < ApplicationController', '  def index', '  end', '  def create', '  end', 'end'],
    'app/controllers/clientes_controller.rb': ['class ClientesController < ApplicationController', '  def index', '  end', '  def destroy', '  end', 'end'],
    'app/controllers/pagos_controller.rb': ['class PagosController < ApplicationController', '  def show', '  end', 'end'],
  }, { 'PedidosController.index': ' / config/routes.rb:2', 'PedidosController.create': '', 'ClientesController.index': ' / config/routes.rb:3', 'ClientesController.destroy': '', 'PagosController.show': ' / config/routes.rb:4' }],
  ['Rails: post :pagar dentro de su resources, y get "pedidos/resumen"', {
    'config/routes.rb': ['Rails.application.routes.draw do', '  resources :pedidos do', '    member do', '      post :pagar', '    end', '    get :resumen, on: :collection', '    resources :cuotas do', '      post "pagar", on: :member', '    end', '    post :cerrar', '  end', '  get "pedidos/resumen"', '  get "pagar", to: "cuotas#ver"', 'end'],
    'app/controllers/pedidos_controller.rb': ['class PedidosController < ApplicationController', '  def pagar', '  end', '  def resumen', '  end', '  def cerrar', '  end', 'end'],
    'app/controllers/cuotas_controller.rb': ['class CuotasController < ApplicationController', '  def pagar', '  end', '  def ver', '  end', '  def cerrar', '  end', 'end'],
  }, { 'PedidosController.pagar': ' / config/routes.rb:4', 'PedidosController.resumen': ' / config/routes.rb:12 config/routes.rb:6', 'PedidosController.cerrar': ' / config/routes.rb:10', 'CuotasController.pagar': ' / config/routes.rb:8', 'CuotasController.cerrar': '', 'CuotasController.ver': ' / config/routes.rb:13' }],
  ['Laravel: Route::resource', {
    'routes/web.php': ['<?php', "Route::resource('pedidos', PedidosController::class);", "Route::get('/x', [PedidosController::class, 'otra']);"],
    'app/PedidosController.php': ['<?php', 'class PedidosController extends Controller {', '  public function index() {}', '  public function otra() {}', '}'],
  }, { 'PedidosController.index': ' / routes/web.php:2', 'PedidosController.otra': ' / routes/web.php:3' }],
];
let n = 0;
for (const [nombre, archivos, esperado] of CASOS) {
  const raiz = poner(path.join(base, `c${n++}`), archivos);
  for (const [f, e] of Object.entries(esperado)) {
    const x = quien(raiz, f);
    caso(`${nombre} · ${f}`, x === e, `${x} — se esperaba — ${e}`);
  }
}

// ───────────── Quién usa un archivo: lo que se ejecuta desde un archivo de configuración ─────────────
{
  const raiz = poner(path.join(base, 'archivos'), {
    '.git/HEAD': 'ref: refs/heads/main\n',
    'package.json': ['{', '  "scripts": {', '    "build": "node scripts/build.js && echo listo",', '    "test": "node ./scripts/prueba.js",', '    "x": "node scripts/build.json"', '  }', '}'],
    '.github/workflows/ci.yml': ['jobs:', '  a:', '    steps:', '      - run: node scripts/prueba.js', '      # - run: node scripts/build.js'],
    'scripts/build.js': ['console.log(1);'],
    'scripts/prueba.js': ['console.log(2);'],
    'otra/scripts/build.js': ['console.log(3);'],
    'Procfile': ['web: gunicorn tienda.web:app', 'worker: python -m tienda.cli'],
    'tienda/__init__.py': [''],
    'tienda/web.py': ['app = 1'],
    'tienda/cli.py': ['print(1)'],
    'tienda/client.py': ['print(2)'],
  });
  const de = (x) => (usos({ funcion: x, repo: raiz }).match(/^- [^ ]+/gm) || []).map((l) => l.slice(2)).sort().join(' ');
  for (const [f, e] of [['scripts/build.js', 'package.json:3'], ['scripts/prueba.js', '.github/workflows/ci.yml:4 package.json:4'], ['otra/scripts/build.js', ''], ['tienda/web.py', 'Procfile:1'], ['tienda/cli.py', 'Procfile:2'], ['tienda/client.py', '']]) caso(`Quién ejecuta ${f}`, de(f) === e, `${de(f)} — se esperaba — ${e}`);
}
// ───────────── A un método que nadie llama lo llama un marco: se dice dónde se usa su clase ─────────────
{
  const raiz = poner(path.join(base, 'marco'), {
    '.git/HEAD': 'ref: refs/heads/main\n',
    'vistas.py': ['class PedidoView(View):', '    def get(self, request):', '        return 1', '', 'class Sola:', '    def nadie(self):', '        return Sola.x'],
    'urls.py': ['from vistas import PedidoView', 'urlpatterns = [path("p/", PedidoView.as_view())]'],
  });
  let t = usos({ funcion: 'PedidoView.get', repo: raiz });
  caso('el get de una vista de Django: dónde se usa la vista', /ningún uso claro/.test(t) && /A PedidoView la usan en/.test(t) && /urls\.py:2/.test(t), t);
  t = usos({ funcion: 'Sola.nadie', repo: raiz });
  caso('si a la clase tampoco la usa nadie, no agrega nada', /ningún uso claro/.test(t) && !/marco/.test(t), t);
}
fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
