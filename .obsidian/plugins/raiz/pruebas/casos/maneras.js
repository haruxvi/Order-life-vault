// Las muchas maneras de escribir lo mismo: clases, métodos y llamadas como los escribe la gente. Las marcas están explicadas en lib/marcas.js
const CLASES = `
export class Caja {
  cobrar(x: number) {
    return x;
  }
}
export class Banco {
  cobrar(x: number) {
    return x;
  }
}
`;
const muchas = (n, linea) => Array.from({ length: n }, (_, i) => linea(i)); // para lo que solo pasa en un archivo largo
const CAJAS = `
export class Caja {
  constructor(x) {
    this.x = x;
  }
  cobrar(x) {
    return x;
  }
  con(x) {
    return this;
  }
}
export class Banco {
  constructor(x) {
    this.x = x;
  }
  cobrar(x) {
    return x;
  }
}
`;
module.exports = [
  // ── Un método puesto con defer, una consulta que se arma de a poco, una extensión…
  ['Go: defer y go sobre el receptor, y una función suelta', '//', { 'go.mod': 'module x\n', 'a.go': `
package a
type Caja struct{}
func (f *Caja) Paga(b *Bolsa, v error) {
	defer f.cobrar(b, v, "Error") //«Caja.cobrar»
	go f.cobrar(b, v, "E") //«Caja.cobrar»
	defer cerrar(b) //«cerrar»
	go cerrar(b) //«cerrar»
}
func (f *Caja) cobrar(b *Bolsa, v any, m string) {
}
func cerrar(b *Bolsa) {
}
` }],
  ['Swift: defer', '//', { 'a.swift': `
class Caja {
  func cerrar() {}
  func usa() {
    defer { cerrar() } //«Caja.cerrar»
    defer { self.cerrar() } //«Caja.cerrar»
  }
}
` }],
  ['Zig: defer', '//', { 'a.zig': `
const Caja = struct {
    pub fn cerrar(self: *Caja) void {}
};
fn usa() void {
    var c = Caja{};
    defer c.cerrar(); //«Caja.cerrar»
    errdefer c.cerrar(); //«Caja.cerrar»
    defer soltar(); //«soltar»
}
fn soltar() void {}
` }],
  ['Go: un método de una interfaz no es una llamada', '//', { 'go.mod': 'module x\n', 'a.go': `
package a
func Info(args ...any) {}
type A interface {
	Info(args ...any)
	Otro(args ...any) error
}
func Otro(args ...any) error { return nil }
type B[T any] interface {
	A
	Info(x ...interface{}) (int, error)
}
func usa(x interface{ Info(args ...any) }) {
	Info(1) //«Info»
	if y, ok := x.(interface{ Info(args ...any) }); ok {
	}
	var z interface {
		Info(args ...any)
	}
	Otro(1) //«Otro»
}
` }],
  ['Go: una variable que se va cambiando muchas veces', '//', { 'go.mod': 'module x\n', 'a.go': `
package a
type Caja struct{}
func (e *Caja) Con(k string, v int) *Caja { return e }
func (e *Caja) Fin() {}
func (e *Caja) Err(x int) *Caja { return e }
type Banco struct{}
func (e *Banco) Fin() {}
func (e *Banco) Err(x int) *Banco { return e }
func usa() {
	base := &Caja{}
	e := base
	e = e.Con("k0", 0)
	e = e.Con("k1", 1)
	e = e.Con("k2", 2)
	e = e.Con("k3", 3)
	e = e.Con("k4", 4)
	e = e.Con("k5", 5)
	e = e.Con("k6", 6)
	e = e.Con("k7", 7)
	e = e.Err(1) //«Caja.Err»
	e.Fin() //«Caja.Fin»
}
` }],
  ['Python: una consulta que se va armando de a poco', '#', { 'a.py': `
class Consulta:
    def filtra(self, x):
        return self
    def fin(self):
        pass
class Otra:
    def filtra(self, x):
        return self
    def fin(self):
        pass
def usa(q):
    q = Consulta()
    q = q.filtra(1) #«Consulta.filtra»
    q = q.filtra(2) #«Consulta.filtra»
    q = q.filtra(3) #«Consulta.filtra»
    if q:
        q = q.filtra(4) #«Consulta.filtra»
    q = q.filtra(5) #«Consulta.filtra»
    q = q.filtra(6) #«Consulta.filtra»
    q = q.filtra(7) #«Consulta.filtra»
    q = q.filtra(8) #«Consulta.filtra»
    q = q.filtra(9) #«Consulta.filtra»
    return q.fin() #«Consulta.fin»
` }],
  ['Python: una clase que se llama igual que su madre', '#', { 'marco/__init__.py': '', 'marco/pruebas.py': `
import unittest
class Caso(unittest.TestCase):
    def cerrar(self):
        super().cerrar()
    def abrir(self):
        pass
`, 'app/__init__.py': '', 'app/util.py': `
import marco.pruebas
from marco import pruebas as p
class Caso(marco.pruebas.Caso):
    def abrir(self):
        super().abrir() #«marco/pruebas.py#Caso.abrir»
class Doble(p.Caso, Caso):
    pass
`, 'app/uno.py': `
from app.util import Caso, Doble
class Uno(Caso):
    def cerrar(self):
        self.x.para()
        super().cerrar() #«marco/pruebas.py#Caso.cerrar»
    def abrir(self):
        super().abrir() #«app/util.py#Caso.abrir»
class Dos(Doble):
    def cerrar(self):
        super().cerrar() #«marco/pruebas.py#Caso.cerrar»
` }],
  ['SQL: funciones de una extensión de Postgres y esquemas con plantilla', '--', { 'a.sql': `
CREATE FUNCTION @extschema@.cobrar(x int) RETURNS int AS $$ SELECT x $$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION @extschema:base@.pagar(x int) RETURNS int AS $$ SELECT x $$ LANGUAGE sql;
CREATE TABLE \${esquema}.cuentas (id int);
CREATE VIEW {{ esquema }}.saldos AS SELECT 1;
`, 'b.sql': `
SELECT @extschema@.cobrar(3); --«cobrar»
SELECT @extschema:base@.pagar(3); --«pagar»
SELECT * FROM \${esquema}.cuentas; --«cuentas»
SELECT * FROM {{ esquema }}.saldos; --«saldos»
` }],
  ['Ruby: expresiones y textos con cualquier borde', '#', { 'a.rb': `
def cobrar(x)
  x
end
Dado(%r!^cobrar "(.*)" dentro$!) do |x|
  cobrar x #«cobrar»
end
y = %r{cobrar (a|b)}
z = %w!cobrar pagar!
w = %(cobrar 3)
v = 10 % cobrar(3) #«cobrar»
u = %|cobrar 4|
t = "a" =~ %r/cobrar 3/ ? 1 : cobrar(5) #«cobrar»
` }],
  ['Kotlin: una extensión de una clase que está dentro de otra', '//', { 'a.kt': `
class Tipo {
    class Armador {
        fun fin() = 1
    }
    companion object {
        fun armador(x: String): Armador = Armador()
    }
}
class Metodo {
    class Armador {
        fun fin() = 2
    }
}
fun Tipo.Armador.registro(): Tipo.Armador = this
fun Metodo.Armador.registro(): Metodo.Armador = this
fun Tipo.Armador.solo(): Tipo.Armador = this
`, 'b.kt': `
fun usa(m: Metodo.Armador) {
    val x =
        Tipo.armador("a")
            .solo() //«solo»
            .fin() //«Tipo.Armador.fin»
    m.fin() //«Metodo.Armador.fin»
}
` }],
  ['TypeScript: una flecha con sus genéricos en varias líneas', '//', { 'src/a.ts': `
export const armar = <
  // eslint-disable-next-line
  E extends Env = any,
  R extends Respuesta<any, Array<string>> | void = void,
>(
  x: Pone<E, R>
): Pone<E, R> => x
export const otra = async <T,>(x: T) => x
const chica = 3 <
  4
`, 'src/b.ts': `
import { armar, otra } from './a'
const y = armar<{ V: { u: string } }>(async (c) => { //«armar»
})
armar(3) //«armar»
otra(3) //«otra»
` }],
  ['Lua: la función que se saca de un módulo', '--', { 'lua/tele/textos.lua': `
local M = {}
M.cortar = function(t, n)
  return t
end
function M.largo(t)
  return 1
end
return M
`, 'lua/tele/ventana.lua': `
local cortar = require("tele.textos").cortar
local largo = require "tele.textos".largo
local textos = require("tele.textos")
local corta = textos.cortar --«=M.cortar»
local function usa(t)
  t = cortar(t, 3) --«M.cortar»
  return largo(t) + require("tele.textos").largo(t) --«M.largo»
end
` }],
  // ── JavaScript con module.exports = class y métodos que se llaman como una palabra reservada
  ['JavaScript: module.exports = class, y métodos que se llaman como una palabra reservada', '//', { 'src/raiz.js': `
class Raiz {
  validar(x) {
    return x;
  }
  with() {
    return this;
  }
}
module.exports = Raiz;
`, 'src/consulta.js': `
const Base = require('./raiz.js');
module.exports = class Consulta extends Base {
  with() {
    return this;
  }
  delete(id) {
    if (id) {
      this.validar(id); //«Raiz.validar»
    }
    return super.with(); //«Raiz.with»
  }
  correr() {
    const a = this.with(); //«Consulta.with»
    this.with().delete(1); //«Consulta.with Consulta.delete»
    return a;
  }
};
`, 'src/otra.js': `
exports.Otra = class {
  validar(x) {
    return x;
  }
  with() {
    return this.validar(1); //«Otra.validar»
  }
  delete(id) {
    return id;
  }
};
const Suelta = class extends exports.Otra {
  otro() {
    this.delete(2); //«Otra.delete»
  }
};
`, 'src/usa.js': `
const Consulta = require('./consulta');
const { Otra } = require('./otra');
const c = new Consulta();
c.delete(1); //«Consulta.delete»
c.validar(1); //«Raiz.validar»
new Otra().with(); //«Otra.with»
new Otra().delete(3); //«Otra.delete»
` }],
  ['JavaScript: module.exports = function con su nombre', '//', { 'src/pagar.js': `
module.exports = async function pagar(x) {
  return x;
};
`, 'src/usa.js': `
const pagar = require('./pagar');
pagar(1); //«pagar»
` }],
  ['Java: void delete(Long id), lock(), await()', '//', { 'app/Repo.java': `
package app;
class Repo {
  Object lock() {
    return this;
  }
  public void delete(Long id) {
    if (id == null) {
      return;
    }
  }
  void await() throws InterruptedException {
  }
}
class Banco {
  Object lock() {
    return this;
  }
  public void delete(Long id) {
  }
}
class Usa {
  private final Repo repo = new Repo();
  void usa(Banco banco) throws Exception {
    synchronized (repo.lock()) { //«Repo.lock»
      repo.delete(1L); //«Repo.delete»
    }
    synchronized (banco.lock()) { //«Banco.lock»
      banco.delete(1L); //«Banco.delete»
    }
    repo.await(); //«Repo.await»
  }
}
` }],
  ['C++: void lock(), base()', '//', { 'a.h': `
class Candado {
 public:
  void lock();
  int base() {
    return 1;
  }
};
class Otro {
 public:
  void lock() {
  }
};
`, 'a.cpp': `
#include "a.h"
void Candado::lock() {
}
void usa(Candado& c, Otro* o) {
  c.lock(); //«Candado.lock»
  o->lock(); //«Otro.lock»
  c.base(); //«Candado.base»
}
` }],
  ['Dart: delete y lock', '//', { 'a.dart': `
class Repo {
  void delete(int x) {
    y();
  }
  Future<void> lock() async {
    y();
  }
}
class Otro {
  void delete(int x) {
  }
}
void y() {}
void usa(Repo r, Otro o) {
  r.delete(1); //«Repo.delete»
  o.delete(1); //«Otro.delete»
  r.lock(); //«Repo.lock»
}
` }],
  // ── La madre que llega por otro módulo, y la clase que se pasa es la que vuelve
  ['Python: super() cuando la madre llega por otro módulo', '#', { 'app/__init__.py': '', 'app/base.py': ['import unittest', 'class Base(unittest.TestCase):', '    def cerrar(self):', '        super().cerrar()'], 'app/pruebas/__init__.py': '', 'app/pruebas/util.py': ['from app.base import Base', 'class Otra: pass'], 'app/pruebas/uno.py': ['from app.pruebas.util import Base, Otra', 'class Uno(Base):', '    def cerrar(self):', '        super().cerrar() #«Base.cerrar»'], 'app/pruebas/dos.py': ['from app.base import Base', 'class Dos(Base):', '    def cerrar(self):', '        self.x.para()', '        super().cerrar() #«Base.cerrar»'] }],
  ['Python: la clase que se pasa es la que vuelve', '#', { 'app/__init__.py': '', 'app/util.py': `
from typing import TypeVar, Callable, Any, overload
T = TypeVar("T")
T_co = TypeVar("T_co", covariant=True)
def armar(cls: type[T], x, /, *args) -> T:
    return cls(x)
def crear(cls: "Type[T]", x=None) -> "T":
    return cls(x)
def llama(f: Callable[[int], T_co], x) -> T_co:
    return f(x)
def dos(c: Callable[P, T_co], x: int) -> T_co:
    return c(x)
def igual(x: T) -> T:
    return x
def lista(cls: type[T]) -> list[T]:
    return [cls()]
`, 'app/uno.py': `
from app.util import armar, crear, llama, dos, igual, lista
class Base:
    def cobrar(self, x): return x
class Caja(Base):
    def cobrar(self, x): return x
class Banco(Base):
    def cobrar(self, x): return x
def usa():
    a = armar(Caja, 1)
    a.cobrar(1) #«Caja.cobrar»
    b = crear(Banco)
    b.cobrar(1) #«Banco.cobrar»
    llama(Caja, 3).cobrar(1) #«Caja.cobrar»
    d = dos(
        Banco, 4
    )
    d.cobrar(1) #«Banco.cobrar»
    e = igual(Caja())
    e.cobrar(1) #«Caja.cobrar»
    for f in lista(Banco):
        f.cobrar(1) #«Banco.cobrar»
` }],
  ['TypeScript: la clase que se pasa es la que vuelve', '//', { 'src/di.ts': `
export interface Type<T = any> extends Function { new (...args: any[]): T; }
export class Contenedor {
  get<T = any>(clase: Type<T>, x?: any): T { return new clase(); }
  resolve<TInput = any, TResult = TInput>(clase: Type<TInput> | string): TResult { return null as any; }
  todos<T>(clase: new () => T): T[] { return [new clase()]; }
}
export function crear<T>(clase: { new (): T }): T { return new clase(); }
export function igual<T>(x: T): T { return x; }
`, 'src/uno.ts': `
import { Contenedor, crear, igual } from './di';
export class Caja {
  cobrar(x: number) { return x; }
}
export class Banco {
  cobrar(x: number) { return x; }
}
const c = new Contenedor();
c.get(Caja).cobrar(1); //«Caja.cobrar»
const b = c.get<Banco>(Banco);
b.cobrar(1); //«Banco.cobrar»
c.get<Caja>('CAJA').cobrar(1); //«Caja.cobrar»
c.resolve(Banco).cobrar(1); //«Banco.cobrar»
crear(Caja).cobrar(1); //«Caja.cobrar»
igual(new Banco()).cobrar(1); //«Banco.cobrar»
for (const x of c.todos(Caja)) x.cobrar(1); //«Caja.cobrar»
` }],
  ['Java, Kotlin y C#: la clase que se pasa es la que vuelve', '//', { 'app/Di.java': `
package app;
public class Di {
  public <T> T dame(Class<T> clase) { return null; }
  static <T> T una(Class<? extends T> clase, int x) { return null; }
  public <T> List<T> todas(Class<T> clase) { return null; }
}
`, 'app/Uno.java': `
package app;
class Caja {
  int cobrar(int x) { return x; }
}
class Banco {
  int cobrar(int x) { return x; }
}
class Usa {
  void usa(Di di) {
    di.dame(Caja.class).cobrar(1); //«Caja.cobrar»
    Di.una(Banco.class, 3).cobrar(1); //«Banco.cobrar»
    var x = di.dame(Banco.class);
    x.cobrar(1); //«Banco.cobrar»
    for (var y : di.todas(Caja.class)) y.cobrar(1); //«Caja.cobrar»
  }
}
` }],
  ['C#: el genérico escrito', '//', { 'Di.cs': `
class Di {
    public T Dame<T>() { return default; }
    public T Otra<T>(string x) where T : class { return default; }
}
class Caja {
    public int Cobrar(int x) { return x; }
}
class Banco {
    public int Cobrar(int x) { return x; }
}
class Usa {
    void Va(Di di) {
        di.Dame<Caja>().Cobrar(1); //«Caja.Cobrar»
        var b = di.Otra<Banco>("x");
        b.Cobrar(1); //«Banco.Cobrar»
    }
}
` }],
  ['Kotlin: el genérico escrito', '//', { 'a.kt': `
class Di {
    inline fun <reified T> dame(): T = TODO()
    fun <T : Any> otra(clase: KClass<T>): T = TODO()
}
class Caja {
    var n = 0
    fun cobrar(x: Int) = x
    fun con(x: Int) = apply { n = x }
}
class Banco {
    fun cobrar(x: Int) = x
}
fun usa(di: Di) {
    di.dame<Caja>().cobrar(1) //«Caja.cobrar»
    val b = di.otra(Banco::class)
    b.cobrar(1) //«Banco.cobrar»
    val c: Caja = di.dame()
    c.cobrar(1) //«Caja.cobrar»
    di.dame<Caja>().con(3).con(4).cobrar(1) //«Caja.cobrar»
}
` }],
  // ── Objetos y tablas que reúnen servicios
  ['JavaScript: un objeto que reúne servicios', '//', { 'src/clases.js': `
class Caja {
  cobrar(x) {
    return x;
  }
  consulta() {
    return new Consulta(this);
  }
}
class Banco {
  cobrar(x) {
    return x;
  }
}
class Consulta {
  de(x) {
    return this;
  }
  cobrar(x) {
    return this;
  }
}
module.exports = { Caja, Banco, Consulta };
`, 'src/usa.js': `
const { Caja, Banco } = require('./clases');
const servicios = {
  caja: new Caja({ a: 1 }),
  'banco': new Banco(),
  otro: { hondo: new Banco() },
};
servicios.caja.cobrar(1); //«Caja.cobrar»
servicios.banco.cobrar(1); //«Banco.cobrar»
servicios.otro.hondo.cobrar(1); //«Banco.cobrar»
function consulta() {
  return servicios.caja.consulta();
}
consulta().de(1).cobrar(2); //«Consulta.cobrar»
function usa() {
  const { caja, banco: b } = servicios;
  caja.cobrar(3); //«Caja.cobrar»
  b.cobrar(3); //«Banco.cobrar»
}
` }],
  ['JavaScript: lo que se declara en varias líneas', '//', { 'src/clases.js': `
class Caja {
  cobrar(x) {
    return x;
  }
}
class Banco {
  cobrar(x) {
    return x;
  }
}
module.exports = { Caja, Banco };
`, 'src/usa.js': `
const { Caja, Banco } = require('./clases');
const caja = new Caja({
  a: 1,
  b: 2,
});
const banco = new Banco(
  1,
  2,
);
caja.cobrar(1); //«Caja.cobrar»
banco.cobrar(1); //«Banco.cobrar»
function usa() {
  caja.cobrar(1); //«Caja.cobrar»
  banco.cobrar(1); //«Banco.cobrar»
}
` }],
  ['TypeScript: servicios reunidos en un objeto de otro archivo', '//', { 'src/clases.ts': CLASES, 'src/servicios.ts': `
import { Caja, Banco } from './clases';
const banco = new Banco();
const comunes = { deReserva: new Caja() };
export const servicios = {
  caja: new Caja(),
  banco,
  ...comunes,
  lista: [new Banco()],
} as const;
export default {
  principal: new Caja(),
  segundo: banco,
};
`, 'src/usa.ts': `
import { servicios } from './servicios';
import todos from './servicios';
servicios.caja.cobrar(1); //«Caja.cobrar»
servicios.banco.cobrar(1); //«Banco.cobrar»
servicios.deReserva.cobrar(1); //«Caja.cobrar»
servicios.lista[0].cobrar(1); //«Banco.cobrar»
todos.principal.cobrar(1); //«Caja.cobrar»
todos.segundo.cobrar(1); //«Banco.cobrar»
export function usa() {
  const { caja, banco: b } = servicios;
  caja.cobrar(2); //«Caja.cobrar»
  b.cobrar(2); //«Banco.cobrar»
  const s = servicios;
  s.banco.cobrar(3); //«Banco.cobrar»
}
` }],
  ['JavaScript: module.exports con todo reunido', '//', { 'src/clases.js': `
class Caja {
  cobrar(x) {
    return x;
  }
}
class Banco {
  cobrar(x) {
    return x;
  }
}
module.exports = { Caja, Banco };
`, 'src/servicios.js': `
const { Caja, Banco } = require('./clases');
const banco = new Banco();
module.exports = {
  caja: new Caja(),
  banco,
};
`, 'src/usa.js': `
const servicios = require('./servicios');
const { caja, banco } = require('./servicios');
servicios.caja.cobrar(1); //«Caja.cobrar»
servicios.banco.cobrar(1); //«Banco.cobrar»
caja.cobrar(1); //«Caja.cobrar»
banco.cobrar(1); //«Banco.cobrar»
`, 'src/dentro.js': `
const { Caja, Banco } = require('./clases');
class Tienda {
  constructor() {
    this.servicios = { caja: new Caja(), banco: new Banco() };
  }
  vender() {
    this.servicios.caja.cobrar(1); //«Caja.cobrar»
    this.servicios.banco.cobrar(1); //«Banco.cobrar»
  }
}
function armar() {
  const banco = new Banco();
  return { caja: new Caja(), banco };
}
function usa() {
  const { caja, banco } = armar();
  caja.cobrar(1); //«Caja.cobrar»
  banco.cobrar(1); //«Banco.cobrar»
  armar().caja.cobrar(2); //«Caja.cobrar»
}
const crear = () => ({ caja: new Caja(), banco: new Banco() });
crear().banco.cobrar(3); //«Banco.cobrar»
` }],
  ['JavaScript: si no se sabe qué guarda, es posible', '//', { 'src/usa.js': `
class Caja {
  cobrar(x) {
    return x;
  }
}
class Banco {
  cobrar(x) {
    return x;
  }
}
const servicios = {
  caja: pedir('caja'),
  banco: new Banco(),
};
servicios.lejos.cobrar(1); //«?Caja.cobrar ?Banco.cobrar ?api.cobrar»
servicios.banco.cobrar(1); //«Banco.cobrar»
const api = {
  banco: new Banco(),
  cobrar(x) {
    return this.banco.cobrar(x); //«Banco.cobrar»
  },
};
api.cobrar(1); //«api.cobrar»
api.banco.cobrar(1); //«Banco.cobrar»
` }],
  ['Lua: una tabla que reúne módulos', '--', { 'caja.lua': `
local Caja = {}
Caja.__index = Caja
function Caja.new()
  return setmetatable({}, Caja)
end
function Caja:cobrar(x)
  return x
end
return Caja
`, 'banco.lua': `
local Banco = {}
Banco.__index = Banco
function Banco.new()
  return setmetatable({}, Banco)
end
function Banco:cobrar(x)
  return x
end
return Banco
`, 'usa.lua': `
local Caja = require("caja")
local Banco = require("banco")
local servicios = {
  caja = Caja.new(),
  banco = Banco.new(),
}
servicios.caja:cobrar(1) --«Caja.cobrar»
servicios.banco:cobrar(1) --«Banco.cobrar»
` }],
  ['Lua: constructores con setmetatable', '--', { 'caja.lua': `
local Caja = {}
Caja.__index = Caja
function Caja.new()
  return setmetatable({}, Caja)
end
function Caja.otra()
  local self = setmetatable({}, Caja)
  self.x = 1
  return self
end
function Caja.tercera(t)
  t = t or {}
  setmetatable(t, Caja)
  return t
end
function Caja.cuarta(t)
  return setmetatable({ x = 1 }, { __index = Caja })
end
function Caja:cobrar(x)
  return x
end
return Caja
`, 'banco.lua': `
local Banco = {}
Banco.__index = Banco
function Banco:new()
  local o = {}
  setmetatable(o, self)
  self.__index = self
  return o
end
function Banco:cobrar(x)
  return x
end
return Banco
`, 'usa.lua': `
local Caja = require("caja")
local Banco = require("banco")
local a = Caja.new()
a:cobrar(1) --«Caja.cobrar»
local b = Caja.otra()
b:cobrar(1) --«Caja.cobrar»
local c = Caja.tercera()
c:cobrar(1) --«Caja.cobrar»
local d = Caja.cuarta()
d:cobrar(1) --«Caja.cobrar»
local e = Banco:new()
e:cobrar(1) --«Banco.cobrar»
` }],
  // ── El mismo método con otro nombre
  ['JavaScript: otro nombre del mismo método, por su prototipo', '//', { 'a.js': `
class Consulta {
  columnas(x) {
    return this;
  }
  unir(x) {
    return this;
  }
}
Consulta.prototype.elegir = Consulta.prototype.columnas;
class Otra {
  unir(x) {
    return this;
  }
}
new Consulta().elegir('*').unir(1); //«Consulta.unir»
new Consulta().columnas('*').unir(1); //«Consulta.unir»
new Otra().unir(2); //«Otra.unir»
` }],
  ['Ruby: alias y alias_method', '#', { 'a.rb': `
class Consulta
  def columnas(x)
    self
  end
  alias_method :elegir, :columnas
  alias tomar columnas
  def unir(x)
    self
  end
end
class Otra
  def unir(x)
    self
  end
end
Consulta.new.elegir(1).unir(1) #«Consulta.unir»
Consulta.new.tomar(1).unir(1) #«Consulta.unir»
Otra.new.unir(2) #«Otra.unir»
` }],
  ['Python: elegir = columnas dentro de la clase', '#', { 'a.py': `
class Consulta:
    def columnas(self, x):
        return self
    elegir = columnas
    def unir(self, x):
        return self


class Otra:
    def unir(self, x):
        return self


Consulta().elegir(1).unir(1)  #«Consulta.unir»
Otra().unir(2)  #«Otra.unir»
` }],
  // ── Cabeceras de clases y de funciones en varias líneas, con macros, genéricos o notas
  ['JavaScript: JSDoc y un parámetro con valor por defecto', '//', { 'a.js': `
class Caja {
  cobrar(x) { return x; }
}
class Otra {
  cobrar(x) { return x; }
}
/** @param {Caja} c */
function uno(c, n = 0) {
  c.cobrar(1); //«Caja.cobrar»
}
/** @param {Caja} c */
function dos(c, { a = 1, b } = {}) {
  c.cobrar(1); //«Caja.cobrar»
}
/** @param {Caja} c */
const tres = (c, xs = [1, 2]) => {
  c.cobrar(1); //«Caja.cobrar»
};
/** @param {Otra} [o] */
export async function cuatro(o = nada()) {
  o.cobrar(1); //«Otra.cobrar»
}
` }],
  ['C++: macros y atributos entre class y el nombre', '//', { 'src/caja.h': `
class Q_CORE_EXPORT Base
{
 public:
  int total() { return 0; }
};
class Q_CORE_EXPORT Caja : public Base
{
 public:
  int cobrar(int x);
};
struct alignas(16) Linea
{
  int cobrar(int x) { return x; }
};
class __declspec(dllexport) Banco final
{
 public:
  int cobrar(int x) { return x; }
};
struct __attribute__((packed)) Otra {
  int cobrar(int x) { return x; }
};
`, 'src/uso.cpp': `
#include "caja.h"
int Caja::cobrar(int x)
{
  return total(); //«Base.total»
}
void usa(Caja& c, Linea* l, const Banco& b, Otra o)
{
  c.cobrar(1); //«Caja.cobrar»
  l->cobrar(2); //«Linea.cobrar»
  b.cobrar(3); //«Banco.cobrar»
  o.cobrar(4); //«Otra.cobrar»
  c.total(); //«Base.total»
}
` }],
  ['Python: la clase madre en su propia línea', '#', { 'a.py': `
class Base:
    def uno(self):
        return 1

class Hija(
    Base, #«Base»
    metaclass=Meta,
):
    otra = Base #«=Base»

class Nieta(
    Hija #«Hija»
):
    def ver(self, x: Base): #«=Base»
        return Base() #«Base»
` }],
  ['Rust: lo que devuelve, en la línea que cierra los parámetros', '//', { 'src/lib.rs': `
pub struct Caja {
    x: u32,
}
impl Caja {
    fn meta(
        &self
    ) -> &Caja { //«=Caja»
        self
    }
    fn otra(
        &self,
        x: u32,
    ) -> Caja { //«=Caja»
        Caja { x } //«Caja»
    }
}
` }],
  ['Go: lo que devuelve, en la línea que cierra los parámetros', '//', { 'caja.go': `
package caja

type Caja struct {
	x int
}

func nueva(
	x int,
) *Caja { //«=Caja»
	return &Caja{x: x} //«Caja»
}

func otra(x int) Caja { //«=Caja»
	return Caja{ //«Caja»
		x: x,
	}
}
` }],
  ['C++ y Java: la cabecera de la clase en varias líneas', '//', { 'a.h': `
class Base
{
 public:
  int total() { return 0; }
};
class Hija
    : public Base //«Base»
{
 public:
  int ver() { return total(); }
};
`, 'B.java': `
interface Pagable {
  int pagar();
}
class Cuenta {
  int x;
}
class Caja
    extends Cuenta
    implements
        Serializable,
        Pagable //«Pagable»
{
  public int pagar() { return 1; }
}
` }],
  ['Kotlin: una clase sin cuerpo no hereda de la que viene debajo', '//', { 'src/Caja.kt': `
package app
open class Base {
  fun cobrar(x: Int): Int = x
}
open class Otra {
  fun cobrar(x: Int): Int = x
}
data class Hija(
  val x: Int,
  val hacer: () -> Unit = {},
) : Base()

data class Suelta(
  val y: Int
)

class Rara : Otra() {
  fun ver(h: Hija, s: Suelta, r: Rara) {
    h.cobrar(1) //«Base.cobrar»
    s.cobrar(2)
    r.cobrar(3) //«Otra.cobrar»
  }
}
class Delega(val otra: Otra) : Base(), Cosa by otra {
  fun ver() {
    cobrar(4) //«Base.cobrar»
  }
}
` }],
  ['GDScript: clases metidas, una debajo de otra', '#', { 'caja.gd': `
class Base:
	func cobrar(x):
		return x

class Otra:
	func cobrar(x):
		return x

class Hija:
	extends Base

	func ver():
		cobrar(1) #«Base.cobrar»

class Nieta extends Otra:
	func ver():
		cobrar(2) #«Otra.cobrar»

func usa():
	var h = Hija.new()
	h.cobrar(3) #«Base.cobrar»
	var n = Nieta.new()
	n.cobrar(4) #«Otra.cobrar»
` }],
  ['Objective-C: la interfaz no hereda de sus propiedades', '//', { 'Caja.h': `
@interface Base : NSObject
- (int)cobrar:(int)x;
@end
@interface Otra : NSObject
- (int)cobrar:(int)x;
@end
@interface Caja : Base <Pagable,
                        Guardable>
@property (nonatomic, strong) Otra *otra;
- (void)ver;
@end
`, 'Caja.m': `
#import "Caja.h"
@implementation Base
- (int)cobrar:(int)x {
  return x;
}
@end
@implementation Otra
- (int)cobrar:(int)x {
  return x;
}
@end
@implementation Caja
- (void)ver {
  [self cobrar:1]; //«Base.cobrar»
  [self.otra cobrar:2]; //«Otra.cobrar»
}
@end
` }],
  ['C#: lo que se pide de un genérico no es su madre', '//', { 'Caja.cs': `
namespace App
{
    public class Base
    {
        public int Cobrar(int x) { return x; }
    }
    public class Otra
    {
        public int Cobrar(int x) { return x; }
    }
    public class Repo<T> : Base
        where T : Otra
    {
        public void Ver(T uno)
        {
            Cobrar(1); //«Base.Cobrar»
        }
    }
    public class Suelto<T>
        where T : Otra
    {
        public void Ver(Suelto<T> s, Repo<T> r)
        {
            r.Cobrar(2); //«Base.Cobrar»
            s.Cobrar(3);
        }
    }
}
` }],
  ['Scala: clases sin cuerpo, una debajo de otra', '//', { 'Caja.scala': `
package app
class Base {
  def cobrar(x: Int): Int = x
}
class Otra {
  def cobrar(x: Int): Int = x
}
case class Hija(x: Int) extends Base
case class Prima(
  x: Int
) extends Otra
case class Suelta(x: Int)
class Uso extends Otra {
  def ver(h: Hija, p: Prima, s: Suelta): Unit = {
    h.cobrar(1) //«Base.cobrar»
    p.cobrar(2) //«Otra.cobrar»
    s.cobrar(3)
  }
}
` }],
  ['TypeScript: genéricos y notas dentro de la cabecera de la clase', '//', { 'caja.ts': `
export class Base<T> {
  cobrar(x: number) {
    return x;
  }
}
export class Otra {
  cobrar(x: number) {
    return x;
  }
}
export class Hija<
  /** @ts-ignore de momento */
  TUno extends Otra = Otra,
  TDos extends { a: string } = { a: string },
>
  // la de siempre
  extends Base<TUno>
{
  ver() {
    this.cobrar(1); //«Base.cobrar»
  }
}
export function usa(h: Hija<Otra>) {
  h.cobrar(2); //«Base.cobrar»
}
` }],
  // ── Nombrar no es llamar, y clases en minúscula
  ['Java: la clase nombrada en su propia línea', '//', { 'src/app/Uso.java': `
package app;
class Caja {
  static final int UNO = 1;
  static int nueva(int x) { return x; }
}
class Uso {
  int ver() {
    registrar(Caja.UNO); //«=Caja»
    registrar(
        Caja.UNO, //«=Caja»
        Caja.nueva(2) //«=Caja»
    );
    return 1;
  }
}
` }],
  ['Rust: Ok, Err, Some y None son del lenguaje', '//', { 'src/tema.rs': `
pub struct Tema {
    x: u32,
}
impl FromStr for Tema {
    type Err = Infallible;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        Ok(Tema { x: 1 })
    }
}
`, 'src/uso.rs': `
pub fn usa() -> Result<u32, String> {
    match leer() {
        Ok(x) => Ok(x),
        Err(_) => { //«!Tema.Err»
            Err("no".to_string())
        }
    }
}
` }],
  ['Java: la clase nombrada dentro de sí misma', '//', { 'src/app/Uso.java': `
package app;
public final class Caja {
  static final int UNO = 1;
  static int nueva(int x) { return x; }
  int ver() {
    registrar(Caja.UNO); //«=Caja»
    registrar(
        Caja.UNO //«=Caja»
    );
    return 1;
  }
  public static final Fabrica F = nueva(Integer.class, Caja.UNO); //«=Caja»
  public static final Fabrica G =
      nueva(Integer.class, Caja.UNO); //«=Caja»
  public static final Fabrica H =
      nueva(
          Integer.class,
          Caja.UNO //«=Caja»
      );
}
` }],
  ['Python: clases en minúscula', '#', { 'caja.py': `
class caja:
    objetos = None

    def cobrar(self, x):
        return x

    @classmethod
    def nueva(cls):
        return cls()

def cobrar(x):
    return x
`, 'banco.py': `
class banco:
    def cobrar(self, x):
        return x
`, 'uso.py': `
import caja
from banco import banco

caja.cobrar(1) #«caja.py#cobrar»
c = caja.caja()
c.cobrar(2) #«caja.py#caja.cobrar»
banco().cobrar(3) #«banco.cobrar»
b = banco
b().cobrar(4) #«banco.cobrar»
`, 'otra.py': `
from caja import caja

caja.nueva().cobrar(5) #«caja.py#caja.cobrar»

def ver(caja):
    caja.cobrar(6) #«caja.py#caja.cobrar ?caja.py#cobrar ?banco.cobrar»
` }],
  ['Un parámetro que se llama como el módulo importado', '#', { 'app/caja.py': `
def cobrar(x):
    return x
`, 'app/uso.py': `
from app import caja

caja.cobrar(1) #«cobrar»

def ver(caja):
    return caja.cobrar(2) #«?cobrar»

def otra(x, caja=None):
    f = lambda y: caja.cobrar(y) #«?cobrar»
    return caja.cobrar(3) #«?cobrar»

def bien(x):
    return caja.cobrar(4) #«cobrar»
` }],
  ['JavaScript: un parámetro que se llama como el módulo importado', '//', { 'src/api.js': `
export function pedir(x) {
  return x;
}
`, 'src/uso.js': `
import * as api from './api.js';

api.pedir(1); //«pedir»
export function ver(api) {
  return api.pedir(2); //«?pedir»
}
export const otra = (x, { api }) => {
  return api.pedir(3); //«?pedir»
};
xs.map((api) => api.pedir(4)); //«?pedir»
export const bien = (x) => api.pedir(5); //«pedir»
` }],
  // ── JavaScript de antes, con prototype
  ['JavaScript de antes: métodos en el prototipo', '//', { 'lib/caja.js': `
var Banco = require('./banco')

function Caja (x) {
  this.x = x
  this.banco = new Banco()
}

Caja.prototype.cobrar = function (x) {
  this.banco.cobrar(x) //«Banco.cobrar»
  return this.sumar(x) //«Caja.sumar»
}
Caja.prototype.sumar = function sumar (x) {
  return x
}
Caja.prototype.dar = Caja.prototype.recibir = function (x) {
  return this.dar(x) //«Caja.dar»
}
Caja.crear = function (x) {
  return new Caja(x) //«Caja»
}
module.exports = Caja
`, 'lib/banco.js': `
var Banco = function (x) {
  this.x = x
}
Banco.prototype.cobrar = function (x) {
  return this.sumar(x) //«Banco.sumar»
}
Banco.prototype.sumar = (x) => x
module.exports = Banco
`, 'lib/uso.js': `
const Caja = require('./caja')
const caja = new Caja() //«Caja»
caja.cobrar(3) //«Caja.cobrar»
caja.dar(3) //«Caja.dar»
Caja.crear(4).cobrar(5) //«Caja.crear Caja.cobrar =Caja»
validar(caja).then(cobrar)
` }],
  ['JavaScript de antes: dos clases en un archivo, con herencia', '//', { 'lib/caja.js': `
'use strict'
const util = require('util')

function Banco () {}
function Caja () {
  Base.call(this)
  this.otra = new Banco()
}
function Hija () {
  Caja.call(this)
  this.otra = new Hija()
}
util.inherits(Hija, Caja)

function Base () {}
Base.prototype.guardar = function () {}
Caja.prototype = Object.create(Base.prototype)

Banco.prototype.cobrar = function (x) {
  return x
}
Caja.prototype.cobrar = function (x) {
  this.guardar() //«Base.guardar»
  this.otra.cobrar(x) //«Banco.cobrar»
}
Hija.prototype.cobrar = function (x) {
  Caja.prototype.cobrar.call(this, x) //«Caja.cobrar»
  this.guardar() //«Base.guardar»
  this.otra.cobrar(x) //«Hija.cobrar»
}
Hija.prototype.ver = function () {
  this.cobrar(1) //«Hija.cobrar»
}
exports.Hija = Hija
exports.Caja = Caja
`, 'lib/uso.js': `
const { Hija } = require('./caja')
const hija = new Hija()
hija.guardar() //«Base.guardar»
hija.cobrar(1) //«Hija.cobrar»
` }],
  ['JavaScript de antes: el prototipo escrito como un objeto', '//', { 'lib/caja.js': `
function Caja () {
  this.nombre = 'caja'
}

Caja.prototype = {
  constructor: Caja,
  cobrar: function (x) {
    return this.sumar(x) //«Caja.sumar»
  },
  sumar (x) {
    return x
  }
}

function Banco () {}
Object.assign(Banco.prototype, {
  cobrar (x) {
    return this.sumar(x) //«Banco.sumar»
  },
  sumar: (x) => x
})

function Tienda () {}
const proto = Tienda.prototype
proto.cobrar = function (x) {
  return this.sumar(x) //«Tienda.sumar»
}
proto.sumar = function (x) {
  return x
}

module.exports = { Caja, Banco, Tienda }
`, 'lib/uso.js': `
const { Caja, Banco, Tienda } = require('./caja')
const a = new Caja()
a.cobrar(1) //«Caja.cobrar»
const b = new Banco()
b.cobrar(2) //«Banco.cobrar»
new Tienda().cobrar(3) //«Tienda.cobrar»
` }],
  ['JavaScript de antes: métodos puestos en this', '//', { 'lib/caja.js': `
function Caja () {
  const self = this
  this.sumar = function (x) {
    return x
  }
  this.cobrar = (x) => {
    return this.sumar(x) //«Caja.sumar»
  }
  self.pagar = function (x) {
    return self.sumar(x) //«Caja.sumar»
  }
}
module.exports = Caja
`, 'lib/uso.js': `
const Caja = require('./caja')
const a = new Caja()
a.cobrar(1) //«Caja.cobrar»
a.pagar(1) //«Caja.pagar»
` }],
  ['JavaScript: un método agregado al prototipo de una clase de otro archivo', '//', { 'src/caja.js': `
class Caja {
  cobrar (x) {
    return x
  }
}
module.exports = { Caja }
`, 'src/extra.js': `
const { Caja } = require('./caja')
Caja.prototype.redondear = function (x) {
  return this.cobrar(x) //«Caja.cobrar»
}
`, 'src/uso.js': `
const { Caja } = require('./caja')
require('./extra')
const c = new Caja()
c.redondear(2) //«Caja.redondear»
c.cobrar(3) //«Caja.cobrar»
` }],
  // ── Sobrecargas: qué devuelve depende de con qué se llama
  ['Java: dos métodos con el mismo nombre, que devuelven distinto', '//', { 'src/app/Uso.java': `
package app;
class Nombre {
  int largo() { return 1; }
  void guardar(int x) {
  }
}
class Caja {
  Nombre nombre() {
    return n;
  }
  Caja nombre(String x) {
    return this;
  }
  Nombre nombre(String x, int... y) {
    return n;
  }
  void guardar(int x) {
  }
}
class Uso {
  void ver(Caja caja) {
    caja.nombre("a").guardar(1); //«Caja.guardar»
    caja.nombre().guardar(1); //«Nombre.guardar»
    caja.nombre("a", 1, 2).guardar(1); //«Nombre.guardar»
  }
}
` }],
  ['Kotlin: dos métodos con el mismo nombre, que devuelven distinto', '//', { 'src/Uso.kt': `
package app
class Nombre {
  fun guardar(x: Int) {
  }
}
class Caja {
  fun nombre(): Nombre {
    return n
  }
  fun nombre(x: String, y: Int = 1): Caja {
    return this
  }
  fun nombre(x: String, y: Int, hacer: () -> Unit): Nombre {
    return n
  }
  fun guardar(x: Int) {
  }
}
fun ver(caja: Caja) {
  caja.nombre("a").guardar(1) //«Caja.guardar»
  caja.nombre().guardar(1) //«Nombre.guardar»
  caja.nombre("a", 2) { otra() }.guardar(1) //«Nombre.guardar»
}
` }],
  ['Swift: dos métodos con el mismo nombre, que devuelven distinto', '//', { 'Uso.swift': `
class Nombre {
  func guardar(x: Int) {
  }
}
class Caja {
  func nombre(_ x: String, hacer: @escaping () -> Void) -> Self {
    return self
  }
  func nombre(de: Int = 1) -> Nombre {
    return n
  }
  func guardar(x: Int) {
  }
}
func ver(caja: Caja) {
  caja.nombre("a", hacer: otra).guardar(x: 1) //«Caja.guardar»
  caja.nombre("a") { otra() }.guardar(x: 1) //«Caja.guardar»
  caja.nombre().guardar(x: 1) //«Nombre.guardar»
}
` }],
  ['C#: dos métodos con el mismo nombre, que devuelven distinto', '//', { 'Uso.cs': `
namespace App {
  public class Nombre {
    public void Guardar(int x) {
    }
  }
  public class Caja {
    public Nombre Nombrar() {
      return n;
    }
    public Caja Nombrar(string x) {
      return this;
    }
    public void Guardar(int x) {
    }
  }
  public class Uso {
    public void Ver(Caja caja) {
      caja.Nombrar("a").Guardar(1); //«Caja.Guardar»
      caja.Nombrar().Guardar(1); //«Nombre.Guardar»
    }
  }
}
` }],
  ['TypeScript: sobrecargas que devuelven distinto', '//', { 'src/caja.ts': `
export class Nombre {
  guardar(x: number): void {}
}
export class Caja {
  nombre(): Nombre;
  nombre(x: string): Caja;
  nombre(x?: string): any {
    return x ? this : n;
  }
  guardar(x: number): void {}
}
export interface Banco {
  nombre(): Nombre;
  nombre(x: string): Caja;
}
export function ver(caja: Caja, banco: Banco) {
  caja.nombre("a").guardar(1); //«Caja.guardar»
  caja.nombre().guardar(1); //«Nombre.guardar»
  banco.nombre("a").guardar(1); //«Caja.guardar»
  banco.nombre().guardar(1); //«Nombre.guardar»
  dar("a").guardar(1); //«Caja.guardar»
  dar().guardar(1); //«Nombre.guardar»
}
export function dar(): Nombre;
export function dar(x: string): Caja;
export function dar(x?: string): any {
  return n;
}
` }],
  ['Java: sobrecargas en una interfaz y en su madre', '//', { 'src/app/Uso.java': `
package app;
class Nombre {
  void guardar(int x) {
  }
}
interface Caja {
  Nombre nombre();
  Caja nombre(String x);
  void guardar(int x);
}
abstract class Base {
  abstract Nombre dar();
}
class Hija extends Base {
  Caja dar(int x) {
    return c;
  }
}
class Uso {
  void ver(Caja caja, Hija hija) {
    caja.nombre("a").guardar(1); //«Caja.guardar»
    caja.nombre().guardar(1); //«Nombre.guardar»
    hija.dar().guardar(1); //«Nombre.guardar»
    hija.dar(1).guardar(1); //«Caja.guardar»
  }
}
` }],
  ['C++: sobrecargas en la clase, definidas afuera', '//', { 'caja.h': `
class Nombre {
 public:
  void guardar(int x);
};
class Caja {
 public:
  Nombre nombre() const;
  Caja& nombre(const char* x);
  void guardar(int x);
};
`, 'caja.cpp': `
#include "caja.h"
void Nombre::guardar(int x) {
}
Nombre Caja::nombre() const {
  return n;
}
Caja& Caja::nombre(const char* x) {
  return *this;
}
void Caja::guardar(int x) {
}
`, 'uso.cpp': `
#include "caja.h"
void ver(Caja& caja) {
  caja.nombre("a").guardar(1); //«Caja.guardar»
  caja.nombre().guardar(1); //«Nombre.guardar»
}
` }],
  ['Java: sobrecargas con la misma cantidad de argumentos', '//', { 'src/app/Uso.java': `
package app;
class Clave {
}
class Nombre {
  void guardar(int x) {
  }
}
class Caja {
  Nombre buscar(Class<?> tipo) {
    return n;
  }
  Caja buscar(Clave clave) {
    return this;
  }
  Nombre buscar(final String texto) {
    return n;
  }
  void guardar(int x) {
  }
}
class Uso {
  void ver(Caja caja, Clave clave, Otra otra) {
    caja.buscar(clave).guardar(1); //«Caja.guardar»
    caja.buscar(new Clave()).guardar(1); //«Caja.guardar»
    caja.buscar(Clave.class).guardar(1); //«Nombre.guardar»
    caja.buscar("a").guardar(1); //«Nombre.guardar»
    caja.buscar(otra.algo()).guardar(1); //«?Caja.guardar ?Nombre.guardar»
  }
}
` }],
  ['Kotlin: sobrecargas con la misma cantidad de argumentos', '//', { 'src/Uso.kt': `
package app
open class Clave
class Especial : Clave()
class Nombre {
  fun guardar(x: Int) {
  }
}
class Caja {
  fun buscar(tipo: KClass<*>): Nombre {
    return n
  }
  fun buscar(clave: Clave): Caja {
    return this
  }
  fun buscar(cuantas: Int): Nombre = n
  fun guardar(x: Int) {
  }
}
fun ver(caja: Caja, clave: Clave) {
  caja.buscar(clave).guardar(1) //«Caja.guardar»
  caja.buscar(Especial()).guardar(1) //«Caja.guardar»
  caja.buscar(Clave::class).guardar(1) //«Nombre.guardar»
  caja.buscar(3).guardar(1) //«Nombre.guardar»
}
` }],
  ['C#: sobrecargas con la misma cantidad de argumentos', '//', { 'Uso.cs': `
namespace App {
  public class Clave {
  }
  public class Nombre {
    public void Guardar(int x) {
    }
  }
  public class Caja {
    public Nombre Buscar(string texto) {
      return n;
    }
    public Caja Buscar(Clave clave) {
      return this;
    }
    public void Guardar(int x) {
    }
  }
  public class Uso {
    public void Ver(Caja caja, Clave clave) {
      caja.Buscar(clave).Guardar(1); //«Caja.Guardar»
      caja.Buscar("a").Guardar(1); //«Nombre.Guardar»
    }
  }
}
` }],
  // ── Una variable que se llama como la clase, y la herencia de OCaml
  ['JavaScript: la variable que se llama como la clase', '//', { 'lib/reply.js': `
function Reply (res) {
  this.res = res
}
Reply.prototype.send = function (texto) {
  return this
}
Reply.prototype.get = function (clave) {
  return this
}
module.exports = Reply
`, 'lib/uso.js': `
module.exports = function (reply, otra) {
  reply.send('a') //«Reply.send»
  reply.get('b') //«?Reply.get»
  otra.send('c') //«?Reply.send»
}
` }],
  ['OCaml: una clase hereda con inherit, no de la línea siguiente', '(*', { 'caja.ml': `
class base = object
  method cobrar x = x
end
class suelta = object
  method cobrar x = x + 1
end
class hija = object (self)
  inherit base
  method dos = self#cobrar 1 (*«base.cobrar»*)
end
` }],
  // ── Lo que más cuesta ver: un nombre que se repite, una línea que parece otra cosa, un archivo largo
  ['Lo que hay en .storybook y en .vitepress también es código', '//', { 'src/caja.ts': `
export function cobrar(x: number) {
  return x;
}
`, '.storybook/preview.ts': `
import { cobrar } from '../src/caja';
cobrar(1); //«cobrar»
`, '.vitepress/theme/index.ts': `
import { cobrar } from '../../src/caja';
cobrar(2); //«cobrar»
`, '.vitepress/cache/deps.js': `
import { cobrar } from '../../src/caja';
cobrar(3);
`, '.otra/x.js': `
import { cobrar } from '../src/caja';
cobrar(4);
` }],
  ['JavaScript: una clase guardada en una constante también se nombra', '//', { 'caja.js': `
const Caja = class {
  cobrar(x) {
    return x;
  }
};
module.exports = { Caja };
`, 'uso.js': `
const { Caja } = require('./caja');
class Chica extends Caja { //«Caja»
}
function ver(x) {
  return x instanceof Caja; //«=Caja»
}
const c = new Caja(); //«Caja»
` }],
  ['Kotlin: dos clases metidas en otra con el mismo nombre y su extensión', '//', { 'tipos.kt': `
class Tipo {
  class Armador
}
class Otro {
  class Armador
}
`, 'a.kt': `
fun Tipo.Armador.registro(x: Int): Int {
  return x
}
`, 'b.kt': `
fun Otro.Armador.registro(x: Int): Int {
  return x
}
`, 'uso.kt': `
fun usa(a: Tipo.Armador, b: Otro.Armador) {
  a.registro(1) //«Tipo.Armador.registro»
  b.registro(2) //«Otro.Armador.registro»
}
` }],
  ['Python: una función dentro de otra con la firma en varias líneas', '#', { 'a.py': `
def fuera(x):
    def dentro(
        a,
        b,
    ):
        if a:
            return dentro(a - 1, b) #«dentro»
        return b
    return dentro(x, 2) #«dentro»
def aparte(x):
    return dentro(x)
` }],
  ['C++: caja::nueva() es de la clase, aunque vaya en minúscula', '//', { 'caja.h': `
class caja {
 public:
  static caja nueva();
  int cobrar(int x) {
    return x;
  }
};
class banco {
 public:
  int cobrar(int x) {
    return x;
  }
};
`, 'uso.cc': `
#include "caja.h"
int ver() {
  return caja::nueva().cobrar(1); //«caja.cobrar»
}
` }],
  ['C#: where T : Base no es su clase madre', '//', { 'Uso.cs': `
namespace App {
  public class Base {
    public void Agregar(int x) {
    }
  }
  public class Hija<T> : DbSet<T> where T : Base {
  }
  public class Uso {
    public void Ver(Hija<Base> hija, Base b) {
      hija.Agregar(1); //«?Base.Agregar»
      b.Agregar(2); //«Base.Agregar»
    }
  }
}
` }],
  ['Kotlin: a quien delega no es su clase madre', '//', { 'a.kt': `
interface Cobra {
  fun cobrar(x: Int): Int
}
object Otra : Cobra {
  override fun cobrar(x: Int): Int {
    return x
  }
  fun extra(x: Int): Int {
    return x
  }
}
class Caja : Cobra by Otra {
  fun ver(): Int {
    return extra(1) //«a.kt#extra»
  }
}
fun extra(x: Int): Int {
  return x
}
` }],
  ['Python: class Caso(otra.Caso) no hereda de sí misma', '#', { 'a.py': `
from marco import pruebas
class Caso(pruebas.Caso):
    def ver(self):
        self.preparar() #«?Otro.preparar»
class Otro:
    def preparar(self):
        pass
` }],
  ['Ruby: pagar(caja, otra = Banco.new) no cambia caja', '#', { 'a.rb': `
class Caja
  def cobrar(x)
    x
  end
end
class Banco
  def cobrar(x)
    x
  end
end
def ver
  caja = Caja.new
  pagar(caja, otra = Banco.new)
  caja.cobrar(1) #«Caja.cobrar»
end
` }],
  ['Go: un parámetro en su propia línea vale solo en su función', '//', { 'go.mod': 'module x\n', 'a.go': `
package a

type Caja struct{}

func (c *Caja) Cobrar(x int) {}

type Banco struct{}

func (b *Banco) Cobrar(x int) {}

func otra(f any) {}

func usa(c *Banco) {
	otra(func(
		c *Caja,
	) {
		c.Cobrar(1) //«Caja.Cobrar»
	})
	c.Cobrar(2) //«Banco.Cobrar»
}
` }],
  ['Kotlin: una lambda de doscientas líneas', '//', { 'a.kt': [
    'class Caja {', '  fun cobrar(x: Int): Int {', '    return x', '  }', '}',
    'class Banco {', '  fun cobrar(x: Int): Int {', '    return x', '  }', '}',
    'fun ver(cajas: List<Caja>, bancos: List<Banco>) {', '  cajas.forEach {',
    ...muchas(180, (i) => `    val n${i} = ${i}`),
    '    it.cobrar(1) //«Caja.cobrar»', '  }', '}'] }],
  ['Ruby: lo último de un método largo es lo que devuelve', '#', { 'a.rb': [
    'class Caja', '  def cobrar(x)', '    x', '  end', 'end',
    'class Banco', '  def cobrar(x)', '    x', '  end', 'end',
    'def armar', ...muchas(120, (i) => `  n${i} = ${i}`), '  Caja.new', 'end',
    'def ver', '  armar.cobrar(1) #«Caja.cobrar»', 'end'] }],
  ['Un objeto armado en varias líneas también trae funciones del archivo que lo reúne', '//', { 'api.js': `
const cobrar = (x) => {
  return x;
};
module.exports = {
  cobrar,
  otra: 1,
};
`, 'uso.js': `
const api = require('./api');
api.cobrar(1); //«cobrar»
` }],
  ['JavaScript: const { cobrar } = caja, con caja armada en varias líneas', '//', { 'caja.js': `
export class Caja {
  constructor(x) {
    this.x = x;
  }
  cobrar(x) {
    return x;
  }
}
export function cobrar(x) {
  return x;
}
`, 'uso.js': `
import { Caja } from './caja';
const caja = new Caja({
  x: 1,
});
const cobrar = caja.cobrar; //«=Caja.cobrar»
export function ver() {
  return cobrar(1); //«Caja.cobrar»
}
` }],
  ['Python: el tipo dicho en un comentario al final de la línea', '#', { 'a.py': `
class Caja:
    def cobrar(self, x):
        return x
class Banco:
    def cobrar(self, x):
        return x
def ver(pedir):
    caja = pedir()  # type: Caja
    caja.cobrar(1) #«Caja.cobrar»
` }],
  ['JavaScript: una variable de afuera que se arma dos veces, en varias líneas', '//', { 'cajas.js': CAJAS, 'uso.js': `
import { Caja, Banco } from './cajas';
let caja = new Banco({
  x: 1,
});
caja.cobrar(1); //«Banco.cobrar»
caja = new Caja({
  x: 2,
});
caja.cobrar(2); //«Caja.cobrar»
` }],
  ['JavaScript: una consulta que se arma en quince pasos', '//', { 'cajas.js': CAJAS, 'uso.js': [
    "import { Caja } from './cajas';", 'export function ver(si) {', '  let e = new Caja(0);',
    ...muchas(15, (i) => `  e = e.con(${i});`),
    '  e.cobrar(1); //«Caja.cobrar»', '}'] }],
  ['JavaScript: un igual al principio de una línea no es lo que devuelve', '//', { 'cajas.js': CAJAS, 'uso.js': `
import { Caja, Banco } from './cajas';
function armar(x) {
  const otra
    = new Banco(x);
  return new Caja(otra);
}
armar(1).cobrar(1); //«Caja.cobrar»
` }],
  ['Python: una función de un módulo que devuelve la clase que se le pasa', '#', { 'caja.py': `
class Caja:
    def cobrar(self, x):
        return x
class Banco:
    def cobrar(self, x):
        return x
`, 'fabrica.py': `
from typing import Type, TypeVar
T = TypeVar('T')
def crear(tipo: Type[T]) -> T:
    return tipo()
`, 'uso.py': `
import fabrica
from caja import Caja
fabrica.crear(Caja).cobrar(1) #«Caja.cobrar»
` }],
  ['React: lo que da un hook, llamado en la línea de abajo', '//', { 'useAuth.js': `
export function useAuth() {
  const entrar = (x) => {
    return x;
  };
  return { entrar };
}
`, 'uso.js': `
import { useAuth } from './useAuth';
export function Ver() {
  const sesion = useAuth();
  sesion
    .entrar(1); //«entrar»
  sesion.entrar(2); //«entrar»
}
` }],
  ['Lua: un módulo cargado, llamado en la línea de abajo', '--', { 'pagos/caja.lua': `
local M = {}
function M.cobrar(x)
  return x
end
return M
`, 'pagos/banco.lua': `
local M = {}
function M.cobrar(x)
  return x
end
return M
`, 'uso.lua': `
local caja = require("pagos.caja")
caja
  .cobrar(1) --«pagos/caja.lua#cobrar»
local banco = require("pagos.banco")
banco.cobrar(2) --«pagos/banco.lua#cobrar»
` }],
  ['Kotlin: dentro de apply o run, también detrás de un signo', '//', { 'a.kt': `
class Caja {
  fun cobrar(x: Int): Int {
    return x
  }
}
class Banco {
  fun cobrar(x: Int): Int {
    return x
  }
}
fun ver(caja: Caja, banco: Banco) {
  caja.apply {
    val y = cobrar(1) //«Caja.cobrar»
    val z = 1 + cobrar(2) //«Caja.cobrar»
    if (y > 0 && cobrar(3) > 1) println(y) //«Caja.cobrar»
  }
  val w = banco.run { 1 - cobrar(4) } //«Banco.cobrar»
}
` }],
  ['C++: using tienda::cobrar cuando el archivo se llama de otra manera', '//', { 'include/caja.h': `
namespace tienda {
int cobrar(int x) {
  return x;
}
}
`, 'include/tienda.h': `
namespace banco {
int cobrar(int x) {
  return x + 1;
}
}
`, 'uso.cc': `
#include "caja.h"
#include "tienda.h"
using tienda::cobrar;
int ver() {
  return cobrar(1); //«include/caja.h#cobrar !include/tienda.h#cobrar»
}
` }],
  ['C#: class Teoria : Xunit.Teoria no hereda de sí misma', '//', { 'Uso.cs': `
using Xunit.Sdk;
namespace App.Pruebas {
  public class Teoria : Xunit.Teoria {
    public void Ver() {
      this.Preparar(1); //«?Otro.Preparar»
    }
  }
  public class Otro {
    public void Preparar(int x) {
    }
  }
}
` }],
  ['Perl: a ? b(1) : c no dice qué devuelve', '#', { 'a.pl': `
package Caja;
sub nueva {
  my $clase = shift;
  my $x = $clase->{x} ? corta(1) : Banco;
  return $x;
}
sub cobrar {
  return 1;
}
package Banco;
sub cobrar {
  return 1;
}
package main;
Caja->nueva->cobrar(1); #«?Caja.cobrar ?Banco.cobrar»
` }],
  ['Swift: pagar(caja: otro.banco) no dice de qué clase es caja', '//', { 'a.swift': `
class Caja {
  func cobrar(_ x: Int) -> Int {
    return x
  }
}
class Banco {
  func cobrar(_ x: Int) -> Int {
    return x
  }
}
class Uso {
  func ver(caja: Caja) {
    pagar(caja: otro.banco)
    caja.cobrar(1) //«Caja.cobrar»
    pagar(caja: self.banco, monto: caja.cobrar(2)) //«Caja.cobrar»
  }
}
` }],
  ['TypeScript: { caja: this.banco } no dice de qué clase es caja', '//', { 'a.ts': `
class Caja {
  cobrar(x: number) {
    return x;
  }
}
class Banco {
  cobrar(x: number) {
    return x;
  }
}
class Uso {
  banco = new Banco();
  ver(caja: Caja) {
    pagar({ caja: this.banco, monto: caja.cobrar(1) }); //«Caja.cobrar»
  }
}
` }],
  ['Lua: lo que devuelve un módulo, sin guardarlo antes', '--', { 'tienda/caja.lua': `
local Caja = {}
Caja.__index = Caja
function Caja.nueva()
  return setmetatable({}, Caja)
end
function Caja:cobrar(x)
  return x
end
return Caja
`, 'tienda/banco.lua': `
local Banco = {}
Banco.__index = Banco
function Banco:cobrar(x)
  return x
end
return Banco
`, 'uso.lua': `
local c = require("tienda.caja").nueva()
c:cobrar(1) --«Caja.cobrar»
require("tienda.caja").nueva():cobrar(2) --«Caja.cobrar»
` }],
  ['Python: una variable de afuera que se arma dos veces, en varias líneas', '#', { 'a.py': `
class Caja:
    def cobrar(self, x):
        return x
class Banco:
    def cobrar(self, x):
        return x
caja = Banco(
    1,
)
caja.cobrar(1) #«Banco.cobrar»
caja = Caja(
    2,
)
caja.cobrar(2) #«Caja.cobrar»
` }],
  ['JavaScript: la misma variable de afuera, declarada dos veces con var', '//', { 'cajas.js': `
export class Caja {
  constructor(x) {
    this.x = x;
  }
  cobrar(x) {
    return x;
  }
}
export class Banco {
  constructor(x) {
    this.x = x;
  }
  cobrar(x) {
    return x;
  }
}
`, 'uso.js': `
import { Caja, Banco } from './cajas';
var caja = new Banco(1);
caja.cobrar(1); //«Banco.cobrar»
var caja = new Caja({
  x: 2,
});
caja.cobrar(2); //«Caja.cobrar»
` }],
  ['JavaScript: un nombre sacado de una caja que se arma en varias líneas', '//', { 'caja.js': `
export class Caja {
  constructor(x) {
    this.x = x;
  }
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
import { Caja, Banco } from './caja';
const {
  cobrar,
} = new Caja({
  x: 1,
});
export const otra = () => cobrar(1); //«Caja.cobrar»
export function ver() {
  return cobrar(2); //«Caja.cobrar»
}
` }],
  ['TypeScript: una línea se muestra con su nota, aunque su archivo ya se haya leído para otra cosa', '//', { 'uso.ts': `
import { armar } from './fabrica';
armar().cobrar(1); //«Caja.cobrar»
`, 'fabrica.ts': `
import { Caja } from './caja';
export function armar() {
  preparar(1); // lo primero //«preparar»
  return new Caja();
}
export function preparar(x: number) {
  return x;
}
`, 'caja.ts': CLASES }],
  ['TypeScript y SQL: también se muestra la nota de lo que se llama con otro nombre o desde la app', '//', { 'base.sql': `
create table pagos (
  id int
);
`, 'caja.ts': `
export class Caja {
  cobrar(x: number) {
    return x;
  }
}
export function pagar(x: number) {
  return x;
}
`, 'uso.ts': `
import { Caja, pagar as pago } from './caja';
const caja = new Caja();
const { cobrar: cobro } = caja;
cobro(1); // lo de ayer //«Caja.cobrar»
pago(2); // lo de hoy //«pagar»
db.query('select * from pagos'); // todos //«pagos»
` }],
];
for (const [, , archivos] of module.exports) for (const f of Object.keys(archivos)) if (Array.isArray(archivos[f])) archivos[f] = `${archivos[f].join('\n')}\n`;
