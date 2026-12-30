// De qué clase es cada cosa. Cada caso: nombre, cómo se comenta en ese lenguaje y sus archivos. Las marcas están explicadas en lib/marcas.js
module.exports = [
  ['TypeScript', '//', {
    'src/caja.ts': `
export class Caja {
  otra: Caja;
  cobrar(x: number) { return x; }
  siguiente(): Caja { return this.otra; }
  static abrir() { return new Caja(); }
  dos() { this.cobrar(1); } //«Caja.cobrar»
  tres() { this.otra.cobrar(2); } //«Caja.cobrar»
}
export class Cuenta {
  caja: Caja;
  constructor(private readonly socia: Cuenta) {}
  cobrar(x: number) { return x; }
  dos() { this.caja.cobrar(1); } //«Caja.cobrar»
  tres() { this.socia.cobrar(1); } //«Cuenta.cobrar»
}
export const abrir = () => new Caja();
export interface Tienda { cajas: Caja[]; cuenta: Cuenta; porId: Map<string, Cuenta> }
export type Par = { izquierda: Caja; derecha: Cuenta };
`,
    'src/uso.ts': `
import { Caja as C, Cuenta, abrir, type Tienda, Par } from './caja';
const a = new C();
a.cobrar(1); //«Caja.cobrar»
a.siguiente().cobrar(2); //«Caja.cobrar»
C.abrir().cobrar(3); //«Caja.cobrar»
const b = abrir();
b.cobrar(4); //«Caja.cobrar»
function f(t: Tienda, { cuenta }: Tienda, par: Par) {
  t.cajas.forEach((x) => x.cobrar(5)); //«Caja.cobrar»
  for (const y of t.cajas) y.cobrar(6); //«Caja.cobrar»
  t.cajas[0].cobrar(7); //«Caja.cobrar»
  cuenta.cobrar(8); //«Cuenta.cobrar»
  t.cuenta.caja.cobrar(9); //«Caja.cobrar»
  t.porId.get('a')!.cobrar(10); //«Cuenta.cobrar»
  par.derecha.cobrar(11); //«Cuenta.cobrar»
  const { izquierda: iz } = par;
  iz.cobrar(12); //«Caja.cobrar»
}
async function g(p: Promise<Cuenta>, q?: Caja | null) {
  const r = await p;
  r.cobrar(13); //«Cuenta.cobrar»
  q?.cobrar(14); //«Caja.cobrar»
  (r as unknown as Caja).cobrar(15); //«Caja.cobrar»
}
function h(x: any, y: Date) {
  x.cobrar(16); //«?Caja.cobrar ?Cuenta.cobrar»
  y.cobrar(17);
}
`,
  }],
  ['JavaScript: módulos, exportar por defecto y un índice', '//', {
    'src/caja.js': `
class Caja {
  constructor() { this.cuenta = new Cuenta(); }
  cobrar(x) { return x; }
  dos() { return this.cuenta.cobrar(1); } //«Cuenta.cobrar»
}
class Cuenta {
  cobrar(x) { return x; }
}
const suelta = {
  cobrar(x) {
    return x;
  },
};
module.exports = {
  Caja,
  Cuenta,
  crear: () => new Caja(),
  suelta,
};
`,
    'src/web.js': `
const { Caja: Registradora, crear } = require('./caja');
const todo = require('./caja');
const r = new Registradora();
r.cobrar(1); //«Caja.cobrar»
const c = new todo.Cuenta();
c.cobrar(2); //«Cuenta.cobrar»
todo.suelta.cobrar(3); //«suelta.cobrar»
crear().cobrar(4); //«Caja.cobrar»
let d;
d = new todo.Caja();
d.cobrar(5); //«Caja.cobrar»
`,
  }],
  ['Python', '#', {
    'tienda/caja.py': `
from __future__ import annotations
from dataclasses import dataclass

class Caja:
    otra: "Caja"

    def cobrar(self, x):
        return x

    def siguiente(self) -> Caja:
        return self.otra

    @classmethod
    def abrir(cls):
        return cls()

    @property
    def cuenta(self) -> Cuenta:
        return Cuenta(self)

class Cuenta:
    def __init__(self, caja: Caja):
        self.caja = caja
        self.nueva = Caja()

    def cobrar(self, x):
        return self.caja.cobrar(x) #«Caja.cobrar»

    def dos(self):
        self.nueva.cobrar(1) #«Caja.cobrar»
        self.cobrar(1) #«Cuenta.cobrar»

@dataclass
class Tienda:
    cajas: list[Caja]
    por_id: dict[str, Cuenta]

def crear() -> Caja:
    return Caja()
`,
    'tienda/uso.py': `
from typing import Optional
from .caja import Caja as C, Cuenta, Tienda, crear

def f(t: Tienda, q: Optional[Cuenta] = None):
    c = C()
    c.cobrar(1) #«Caja.cobrar»
    C.abrir().cobrar(2) #«Caja.cobrar»
    crear().siguiente().cobrar(3) #«Caja.cobrar»
    c.cuenta.cobrar(4) #«Cuenta.cobrar»
    q.cobrar(5) #«Cuenta.cobrar»
    for x in t.cajas:
        x.cobrar(6) #«Caja.cobrar»
    t.por_id["a"].cobrar(7) #«Cuenta.cobrar»
    [y.cobrar(8) for y in t.cajas] #«Caja.cobrar»
    with crear() as z:
        z.cobrar(9) #«Caja.cobrar»

def g(nada):
    nada.cobrar(10) #«?Caja.cobrar ?Cuenta.cobrar»
`,
  }],
  ['Go', '//', {
    'go.mod': 'module ejemplo.com/tienda\n',
    'caja/caja.go': `
package caja

type Caja struct {
	Otra  *Caja
	Lista []*Cuenta
}

func (c *Caja) Cobrar(x int) int { return x }

type Cuenta struct{ Caja Caja }

func (c *Cuenta) Cobrar(x int) int { return c.Caja.Cobrar(x) } //«Caja.Cobrar»

func Nueva() (*Caja, error) { return &Caja{}, nil }

type Tienda struct {
	*Caja
	PorID map[string]*Cuenta
}
`,
    'main.go': `
package main

import (
	"ejemplo.com/tienda/caja"
	otra "ejemplo.com/tienda/otra"
)

func main() {
	c, err := caja.Nueva()
	c.Cobrar(1) //«Caja.Cobrar»
	c.Otra.Cobrar(2) //«Caja.Cobrar»
	for _, x := range c.Lista {
		x.Cobrar(3) //«Cuenta.Cobrar»
	}
	var k caja.Cuenta
	k.Cobrar(4) //«Cuenta.Cobrar»
	t := &caja.Tienda{}
	t.Cobrar(5) //«Caja.Cobrar»
	t.PorID["a"].Cobrar(6) //«Cuenta.Cobrar»
	otra.Cobrar(7) //«otra/otra.go#Cobrar»
}

func dos(c caja.Caja, xs ...*caja.Cuenta) {
	c.Cobrar(8) //«Caja.Cobrar»
	xs[0].Cobrar(9) //«Cuenta.Cobrar»
}
`,
    'otra/otra.go': `
package otra

func Cobrar(x int) int { return x }
`,
  }],
  ['Java', '//', {
    'src/tienda/Caja.java': `
package tienda;

import java.util.List;
import java.util.Map;

public class Caja {
  private Cuenta cuenta;
  public int cobrar(int x) { return x; }
  public Caja siguiente() { return this; }
  public static Caja abrir() { return new Caja(); }
  int dos() { return cuenta.cobrar(1); } //«Cuenta.cobrar»
  int tres() { return cobrar(1); } //«Caja.cobrar»
}
`,
    'src/tienda/Cuenta.java': `
package tienda;

public class Cuenta {
  public int cobrar(int x) { return x; }
}
`,
    'src/web/Web.java': `
package web;

import java.util.*;
import tienda.Caja;
import tienda.Cuenta;

class Web {
  void f(Caja c, List<Cuenta> cuentas, Map<String, Caja> porId) {
    c.cobrar(1); //«Caja.cobrar»
    c.siguiente().siguiente().cobrar(2); //«Caja.cobrar»
    Caja.abrir().cobrar(3); //«Caja.cobrar»
    for (Cuenta x : cuentas) x.cobrar(4); //«Cuenta.cobrar»
    cuentas.forEach(y -> y.cobrar(5)); //«Cuenta.cobrar»
    porId.get("a").cobrar(6); //«Caja.cobrar»
    var v = new Cuenta();
    v.cobrar(7); //«Cuenta.cobrar»
    cuentas.stream().findFirst().get().cobrar(8); //«Cuenta.cobrar»
    ((Caja) otro).cobrar(9); //«Caja.cobrar»
  }
}
`,
  }],
  ['Kotlin', '//', {
    'src/Caja.kt': `
package tienda

class Caja(val cuenta: Cuenta) {
  fun cobrar(x: Int): Int = x
  fun dos() = cuenta.cobrar(1) //«Cuenta.cobrar»
  companion object {
    fun abrir(): Caja = Caja(Cuenta())
  }
}

class Cuenta {
  fun cobrar(x: Int): Int = x
}
`,
    'src/Web.kt': `
package web

import tienda.Caja
import tienda.Cuenta

fun f(c: Caja, cuentas: List<Cuenta>, q: Cuenta?) {
  c.cobrar(1) //«Caja.cobrar»
  c.cuenta.cobrar(2) //«Cuenta.cobrar»
  Caja.abrir().cobrar(3) //«Caja.cobrar»
  cuentas.forEach { it.cobrar(4) } //«Cuenta.cobrar»
  for (x in cuentas) x.cobrar(5) //«Cuenta.cobrar»
  q?.cobrar(6) //«Cuenta.cobrar»
  val v = Caja(Cuenta())
  v.cobrar(7) //«Caja.cobrar»
  c.apply { cobrar(8) } //«Caja.cobrar»
}
`,
  }],
  ['C#', '//', {
    'Caja.cs': `
namespace Tienda;

public class Caja {
  private readonly Cuenta _cuenta;
  public Cuenta Socia { get; set; }
  public int Cobrar(int x) { return x; }
  public int Dos() { return _cuenta.Cobrar(1); } //«Cuenta.Cobrar»
  public static Caja Abrir() => new Caja();
}

public class Cuenta {
  public int Cobrar(int x) { return x; }
}
`,
    'Web.cs': `
using System.Collections.Generic;
using Tienda;

class Web {
  void F(Caja c, List<Cuenta> cuentas, Dictionary<string, Caja> porId) {
    c.Cobrar(1); //«Caja.Cobrar»
    c.Socia.Cobrar(2); //«Cuenta.Cobrar»
    Caja.Abrir().Cobrar(3); //«Caja.Cobrar»
    foreach (var x in cuentas) x.Cobrar(4); //«Cuenta.Cobrar»
    porId["a"].Cobrar(5); //«Caja.Cobrar»
    var v = new Cuenta();
    v.Cobrar(6); //«Cuenta.Cobrar»
    Caja w = new();
    w?.Cobrar(7); //«Caja.Cobrar»
  }
}
`,
  }],
  ['Rust', '//', {
    'src/caja.rs': `
pub struct Caja<'a> {
    pub cuenta: Cuenta,
    pub nombre: &'a str,
}

impl<'a> Caja<'a> {
    pub fn nueva() -> Self {
        Caja { cuenta: Cuenta {}, nombre: "" }
    }
    pub fn cobrar(&self, x: i32) -> i32 {
        self.cuenta.cobrar(x) //«Cuenta.cobrar»
    }
}

pub struct Cuenta {}

impl Cuenta {
    pub fn cobrar(&self, x: i32) -> i32 {
        x
    }
}

pub struct Cuentas;

impl Iterator for Cuentas {
    type Item = Cuenta;
    fn next(&mut self) -> Option<Self::Item> {
        None
    }
}

pub fn buscar(id: i32) -> Option<Cuenta> {
    None
}
`,
    'src/main.rs': `
mod caja;
use caja::{buscar, Caja, Cuenta, Cuentas};

fn main() {
    let c = Caja::nueva();
    c.cobrar(1); //«Caja.cobrar»
    c.cuenta.cobrar(2); //«Cuenta.cobrar»
    for x in Cuentas {
        x.cobrar(3); //«Cuenta.cobrar»
    }
    buscar(1).unwrap().cobrar(4); //«Cuenta.cobrar»
    if let Some(y) = buscar(2) {
        y.cobrar(5); //«Cuenta.cobrar»
    }
}

fn dos(c: &Caja<'_>, xs: &[Cuenta]) {
    c.cobrar(6); //«Caja.cobrar»
    xs[0].cobrar(7); //«Cuenta.cobrar»
    for y in xs.iter() {
        y.cobrar(8); //«Cuenta.cobrar»
    }
}
`,
  }],
  ['Swift', '//', {
    'Caja.swift': `
class Caja {
  let cuenta: Cuenta
  static let unica = Caja()
  func cobrar(_ x: Int) -> Int { return x }
  func dos() { cuenta.cobrar(1) } //«Cuenta.cobrar»
}

struct Cuenta {
  func cobrar(_ x: Int) -> Int { return x }
}
`,
    'Web.swift': `
func f(c: Caja, cuentas: [Cuenta], q: Cuenta?) {
  c.cobrar(1) //«Caja.cobrar»
  c.cuenta.cobrar(2) //«Cuenta.cobrar»
  Caja.unica.cobrar(3) //«Caja.cobrar»
  for x in cuentas { x.cobrar(4) } //«Cuenta.cobrar»
  q?.cobrar(5) //«Cuenta.cobrar»
  let v = Caja()
  v.cobrar(6) //«Caja.cobrar»
  guard let k = q else { return }
  k.cobrar(7) //«Cuenta.cobrar»
}
`,
  }],
  ['PHP', '//', {
    'src/Caja.php': `
<?php
namespace Tienda;

class Caja {
    private Cuenta $cuenta;
    public function __construct(private Cuenta $otra) {}
    public function cobrar(int $x): int { return $this->cuenta->cobrar($x); } //«Cuenta.cobrar»
    public function dos(): int { return $this->otra->cobrar(1); } //«Cuenta.cobrar»
    public static function abrir(): self { return new self(new Cuenta()); }
}

class Cuenta {
    public function cobrar(int $x): int { return $x; }
}
`,
    'web.php': `
<?php
use Tienda\\Caja;
use Tienda\\Cuenta as K;

function f(Caja $c, ?K $q) {
    $c->cobrar(1); //«Caja.cobrar»
    $q?->cobrar(2); //«Cuenta.cobrar»
    Caja::abrir()->cobrar(3); //«Caja.cobrar»
    $v = new K();
    $v->cobrar(4); //«Cuenta.cobrar»
    (new K())->cobrar(5); //«Cuenta.cobrar»
}
`,
  }],
  ['C++', '//', {
    'caja.hpp': `
#pragma once
#include <vector>
#include <memory>
namespace tienda {
class Cuenta {
 public:
  int cobrar(int x) { return x; }
};
class Caja {
 public:
  int cobrar(int x) { return cuenta_.cobrar(x); } //«Cuenta.cobrar»
  Cuenta* cuenta();
 private:
  Cuenta cuenta_;
};
}
`,
    'main.cpp': `
#include "caja.hpp"
using namespace tienda;
int f(Caja& c, const std::vector<Cuenta>& cuentas, std::shared_ptr<Caja> p) {
  c.cobrar(1); //«Caja.cobrar»
  c.cuenta()->cobrar(2); //«Cuenta.cobrar»
  for (const auto& x : cuentas) x.cobrar(3); //«Cuenta.cobrar»
  p->cobrar(4); //«Caja.cobrar»
  auto* v = new Cuenta();
  v->cobrar(5); //«Cuenta.cobrar»
  auto w = std::make_unique<Caja>();
  w->cobrar(6); //«Caja.cobrar»
  cuentas[0].cobrar(7); //«Cuenta.cobrar»
  tienda::Caja z;
  return z.cobrar(8); //«Caja.cobrar»
}
`,
  }],
  ['Dart', '//', {
    'lib/caja.dart': `
class Caja {
  final Cuenta cuenta;
  Caja(this.cuenta);
  factory Caja.vacia() => Caja(Cuenta());
  int cobrar(int x) => cuenta.cobrar(x); //«Cuenta.cobrar»
}

class Cuenta {
  int cobrar(int x) {
    return x;
  }
}
`,
    'lib/web.dart': `
import 'caja.dart';

void f(Caja c, List<Cuenta> cuentas, {required Cuenta q}) {
  c.cobrar(1); //«Caja.cobrar»
  c.cuenta.cobrar(2); //«Cuenta.cobrar»
  for (final x in cuentas) {
    x.cobrar(3); //«Cuenta.cobrar»
  }
  q.cobrar(4); //«Cuenta.cobrar»
  final v = Caja.vacia();
  v.cobrar(5); //«Caja.cobrar»
  cuentas.first.cobrar(6); //«Cuenta.cobrar»
}
`,
  }],
  ['Scala', '//', {
    'src/Caja.scala': `
package tienda

class Caja(val cuenta: Cuenta) {
  def cobrar(x: Int): Int = cuenta.cobrar(x) //«Cuenta.cobrar»
}

object Caja {
  def abrir(): Caja = new Caja(new Cuenta)
}

class Cuenta {
  def cobrar(x: Int): Int = x
}
`,
    'src/Web.scala': `
package web

import tienda.{Caja, Cuenta}

object Web {
  def f(c: Caja, cuentas: Seq[Cuenta], q: Option[Cuenta]): Unit = {
    c.cobrar(1) //«Caja.cobrar»
    c.cuenta.cobrar(2) //«Cuenta.cobrar»
    Caja.abrir().cobrar(3) //«Caja.cobrar»
    for (x <- cuentas) x.cobrar(4) //«Cuenta.cobrar»
    cuentas.foreach(y => y.cobrar(5)) //«Cuenta.cobrar»
    q.get.cobrar(6) //«Cuenta.cobrar»
    val v = new Cuenta
    v.cobrar(7) //«Cuenta.cobrar»
  }
}
`,
  }],
  ['Ruby', '#', {
    'lib/caja.rb': `
class Caja
  def initialize
    @cuenta = Cuenta.new
  end

  def cobrar(x)
    @cuenta.cobrar(x) #«Cuenta.cobrar»
  end

  def dos
    cobrar(1) #«Caja.cobrar»
  end
end

class Cuenta
  def cobrar(x)
    x
  end
end
`,
    'web.rb': `
require_relative 'lib/caja'
c = Caja.new
c.cobrar(1) #«Caja.cobrar»
Cuenta.new.cobrar(2) #«Cuenta.cobrar»
def f(nada)
  nada.cobrar(3) #«?Caja.cobrar ?Cuenta.cobrar»
end
`,
  }],
  ['React: props, hooks y desestructurar en varias líneas', '//', {
    'src/modelos.ts': `
export class Caja {
  cobrar(x: number) {
    return x;
  }
}
export class Cuenta {
  cobrar(x: number) {
    return x;
  }
}
export type Accion = { tipo: 'cobrar'; caja: Caja } | { tipo: 'nada' };
export function crear(): Promise<Caja> {
  return Promise.resolve(new Caja());
}
`,
    'src/Panel.tsx': `
import React, { useEffect, useRef, useState } from 'react';
import { Accion, Caja, crear, Cuenta } from './modelos';

type Props = {
  caja: Caja;
  cuentas: Cuenta[];
  alCobrar?: (caja: Caja) => void;
};

export function Panel({
  caja,
  cuentas,
}: Props) {
  const [actual, setActual] = useState<Cuenta | null>(null);
  const [otra] = useState(() => new Caja());
  const guardada = useRef<Caja>(null);
  useEffect(() => {
    crear().then((nueva) => nueva.cobrar(1)); //«Caja.cobrar»
    guardada.current?.cobrar(2); //«Caja.cobrar»
  }, []);
  const total = cuentas
    .filter((c) => c.activa)
    .map((c) => c.cobrar(3)); //«Cuenta.cobrar»
  otra.cobrar(4); //«Caja.cobrar»
  return (
    <button onClick={() => caja.cobrar(5)}> //«Caja.cobrar»
      {cuentas.map((cuenta) => (
        <li key={cuenta.id}>{cuenta.cobrar(6)}</li> //«Cuenta.cobrar»
      ))}
      {actual?.cobrar(7)} //«Cuenta.cobrar»
    </button>
  );
}

export const Fila: React.FC<Props> = ({ caja }) => <p>{caja.cobrar(8)}</p>; //«Caja.cobrar»

export const Suelta = ({ caja: c }: { caja: Caja; n: number }) => <p>{c.cobrar(9)}</p>; //«Caja.cobrar»

function reductor(x: unknown, accion: Accion) {
  const { alCobrar } = x as Props;
  for (const [, v] of Object.entries(todas as Record<string, Cuenta>)) v.cobrar(10); //«Cuenta.cobrar»
  if (x instanceof Caja) {
    x.cobrar(11); //«Caja.cobrar»
  }
}
`,
  }],
  ['JavaScript con JSDoc', '//', {
    'src/caja.js': `
export class Caja {
  /** @type {Cuenta[]} */
  cuentas = [];

  cobrar(x) {
    return x;
  }

  todas() {
    this.cuentas.forEach((c) => c.cobrar(1)); //«Cuenta.cobrar»
  }
}
export class Cuenta {
  cobrar(x) {
    return x;
  }
}
/**
 * @param {string} id
 * @returns {Promise<Caja>}
 */
export async function buscar(id) {
  return db.uno(id);
}
`,
    'src/uso.js': `
import { buscar } from './caja.js';

/**
 * Cobra todo.
 * @param {import('./caja.js').Caja} nada
 * @param {Caja} caja la que sea
 * @param {Array<Cuenta>} cuentas
 */
export async function todo(nada, caja, cuentas) {
  caja.cobrar(1); //«Caja.cobrar»
  cuentas[0].cobrar(2); //«Cuenta.cobrar»
  const c = await buscar('a');
  c.cobrar(3); //«Caja.cobrar»
}
`,
  }],
  ['Django y SQLAlchemy', '#', {
    'tienda/models.py': `
from django.db import models

class Pedido(models.Model):
    cliente = models.ForeignKey(Cliente, on_delete=models.CASCADE)

    def total(self):
        return 1

class Factura(models.Model):
    pedido = models.ForeignKey(Pedido, on_delete=models.CASCADE)

    def total(self):
        return self.pedido.total() #«Pedido.total»
`,
    'tienda/views.py': `
from django.shortcuts import get_object_or_404
from .models import Factura, Pedido

def ver(request, id):
    p = Pedido.objects.get(id=id)
    p.total() #«Pedido.total»
    f = get_object_or_404(Factura, id=id)
    f.total() #«Factura.total»
    for x in Pedido.objects.filter(activo=True).order_by("fecha"):
        x.total() #«Pedido.total»
    Factura.objects.first().total() #«Factura.total»
    suma = sum(y.total() for y in Factura.objects.all()) #«Factura.total»
    f.pedido.total() #«Pedido.total»

def sql(session):
    session.query(Pedido).filter_by(id=1).first().total() #«Pedido.total»
    session.get(Factura, 3).total() #«Factura.total»
    if isinstance(session.algo, Pedido):
        pass
`,
  }],
  ['Rails', '#', {
    'app/models/pedido.rb': `
class Pedido < ApplicationRecord
  def total
    1
  end
end
`,
    'app/models/factura.rb': `
class Factura < ApplicationRecord
  def total
    2
  end
end
`,
    'app/controllers/pedidos_controller.rb': `
class PedidosController < ApplicationController
  def ver
    @pedido = Pedido.find(params[:id])
    @pedido.total #«Pedido.total»
    Factura.where(activa: true).each { |f| f.total } #«Factura.total»
    Factura.find_by(id: 1).total #«Factura.total»
    Pedido.all.each do |p|
      p.total #«Pedido.total»
    end
  end
end
`,
  }],
  ['Laravel', '//', {
    'app/Models/Pedido.php': `
<?php
namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Model;

class Pedido extends Model
{
    public function total(): int
    {
        return 1;
    }
}
`,
    'app/Models/Factura.php': `
<?php
namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Model;

class Factura extends Model
{
    public function total(): int
    {
        return 2;
    }
}
`,
    'app/Http/PedidoController.php': `
<?php
namespace App\\Http;

use App\\Models\\Factura;
use App\\Models\\Pedido;

class PedidoController
{
    /** @var Factura */
    private $factura;

    /**
     * @param Pedido $viejo
     */
    public function ver($viejo, Request $request)
    {
        $p = Pedido::findOrFail(1);
        $p->total(); //«Pedido.total»
        foreach (Factura::where('a', 1)->get() as $f) {
            $f->total(); //«Factura.total»
        }
        Pedido::where('a', 2)->first()->total(); //«Pedido.total»
        $this->factura->total(); //«Factura.total»
        $viejo->total(); //«Pedido.total»
        Pedido::all()->map(fn ($x) => $x->total()); //«Pedido.total»
    }
}
`,
  }],
  ['Spring', '//', {
    'src/app/Pedido.java': `
package app;

@Entity
public class Pedido {
  public int total() { return 1; }
}
`,
    'src/app/Factura.java': `
package app;

@Entity
public class Factura {
  public int total() { return 2; }
}
`,
    'src/app/PedidoRepository.java': `
package app;

public interface PedidoRepository extends JpaRepository<Pedido, Long> {
  List<Factura> facturas();
}
`,
    'src/app/Servicio.java': `
package app;

@Service
public class Servicio {
  private final PedidoRepository repo;

  int uno(Long id) {
    Pedido p = repo.findById(id).orElseThrow();
    p.total(); //«Pedido.total»
    repo.findById(id).ifPresent(x -> x.total()); //«Pedido.total»
    repo.findAll().forEach(y -> y.total()); //«Pedido.total»
    return repo.facturas().stream().mapToInt(f -> f.total()).sum(); //«Factura.total»
  }

  int dos(Object o) {
    if (o instanceof Factura f) {
      return f.total(); //«Factura.total»
    }
    return 0;
  }
}
`,
  }],
  ['Kotlin y Swift: lo que recibe una lambda sin nombre', '//', {
    'src/Caja.kt': `
package tienda

class Caja {
  fun cobrar(x: Int): Int = x
}

class Cuenta {
  fun cobrar(x: Int): Int = x
}

fun buscar(id: Int): Caja? = null

fun f(cuentas: List<Cuenta>, x: Any) {
  buscar(1)?.let { it.cobrar(1) } //«Caja.cobrar»
  cuentas.filter { it.activa }.forEach { it.cobrar(2) } //«Cuenta.cobrar»
  cuentas.map { c -> c.cobrar(3) } //«Cuenta.cobrar»
  with(Caja()) {
    cobrar(4) //«Caja.cobrar»
  }
  if (x is Cuenta) {
    x.cobrar(5) //«Cuenta.cobrar»
  }
  val c = Caja().apply {
    cobrar(6) //«Caja.cobrar»
  }
}
`,
  }],
  ['Swift: $0 y cierres', '//', {
    'Caja.swift': `
class Caja {
  func cobrar(_ x: Int) -> Int { return x }
}
class Cuenta {
  func cobrar(_ x: Int) -> Int { return x }
}
func f(cuentas: [Cuenta], porId: [String: Caja]) {
  cuentas.forEach { $0.cobrar(1) } //«Cuenta.cobrar»
  cuentas.map { c in c.cobrar(2) } //«Cuenta.cobrar»
  porId["a"]?.cobrar(3) //«Caja.cobrar»
  if let x = porId["b"] {
    x.cobrar(4) //«Caja.cobrar»
  }
}
`,
  }],
  ['Rust: match, let else y alias', '//', {
    'src/lib.rs': `
pub struct Caja;
impl Caja {
    pub fn cobrar(&self, x: i32) -> i32 { x }
}
pub struct Cuenta;
impl Cuenta {
    pub fn cobrar(&self, x: i32) -> i32 { x }
}
type Cuentas = Vec<Cuenta>;
fn buscar(id: i32) -> Result<Caja, String> { Err(String::new()) }
fn f(todas: &Cuentas, q: Option<&Cuenta>) {
    match buscar(1) {
        Ok(c) => c.cobrar(1), //«Caja.cobrar»
        Err(_) => 0,
    };
    let Some(k) = q else { return };
    k.cobrar(2); //«Cuenta.cobrar»
    todas.iter().map(|x| x.cobrar(3)).sum::<i32>(); //«Cuenta.cobrar»
    todas.first().unwrap().cobrar(4); //«Cuenta.cobrar»
    buscar(2).map(|c| c.cobrar(5)); //«Caja.cobrar»
}
`,
  }],
  ['Python: clases escritas dentro de una prueba', '#', {
    'tienda/caja.py': `
class Caja:
    def cobrar(self, x):
        return x

class Cuenta:
    def cobrar(self, x):
        return x
`,
    'tests/test_caja.py': `
from tienda.caja import Caja, Cuenta

def test_hija():
    class Chica(Caja):
        def cobrar(self, x):
            return super().cobrar(x) + 1 #«Caja.cobrar»

    class Simple(Cuenta):
        pass

    assert Simple().cobrar(2) == 2 #«Cuenta.cobrar»
    simple = Simple()
    simple.cobrar(3) #«Cuenta.cobrar»
    Chica().cobrar(4)

def test_otra():
    class Simple(Caja):
        def ver(self):
            return self.cobrar(5) #«Caja.cobrar»

    Simple().cobrar(6) #«Caja.cobrar»
`,
  }],
  ['Java: clases dentro de un método', '//', {
    'src/app/Caja.java': `
package app;

public class Caja {
  public int cobrar(int x) { return x; }
}
`,
    'src/app/Cuenta.java': `
package app;

public class Cuenta {
  public int cobrar(int x) { return x; }
}
`,
    'src/app/CajaTest.java': `
package app;

public class CajaTest {
  @Test
  public void hija() {
    class Chica extends Caja {
      int doble(int x) {
        return super.cobrar(x) + cobrar(x); //«Caja.cobrar»
      }
    }
    Chica chica = new Chica();
    chica.cobrar(1); //«Caja.cobrar»
  }

  @Test
  public void otra() {
    class Chica extends Cuenta {
    }
    new Chica().cobrar(2); //«Cuenta.cobrar»
  }
}
`,
  }],
  ['Lo que se declara dentro de otra función no se ve fuera: Python', '#', {
    'a.py': `
class Caja:
    def total(self):
        return 1


class Cuenta:
    def total(self):
        return 2


caja = Caja()


def uno():
    def otra():
        caja = Cuenta()
        return caja.total()  #«Cuenta.total»
    return caja.total()  #«Caja.total»


def dos(caja: Cuenta):
    def otra():
        return caja.total()  #«Cuenta.total»
    caja.total()  #«Cuenta.total»


def tres():
    caja = Cuenta()
    def otra(x):
        caja = Caja()
        caja.total()  #«Caja.total»
        return x
    otra(1)
    caja.total()  #«Cuenta.total»
`,
  }],
  ['Java: la misma clase en dos paquetes, herencia, listas y orden', '//', {
    'src/main/java/app/ventas/Caja.java': `
package app.ventas;
public class Caja extends Base implements Cobrable {
  private Caja otra;
  public int cobrar(int x) { return x; }
  public int total() { return super.total(); } //«Base.total»
  public Caja abrir() { return this; }
  public static Caja nueva() { return new Caja(); }
}
`,
    'src/main/java/app/ventas/Base.java': `
package app.ventas;
public abstract class Base {
  public int total() { return 0; }
  public int peso() { return total(); } //«Base.total ?src/main/java/app/ventas/Caja.java#Caja.total»
}
`,
    'src/main/java/app/ventas/Cobrable.java': `
package app.ventas;
public interface Cobrable {
  int cobrar(int x);
}
`,
    'src/main/java/app/compras/Caja.java': `
package app.compras;
public class Caja {
  public int cobrar(int x) { return x; }
  public int total() { return 1; }
}
`,
    'src/main/java/app/compras/Vecina.java': `
package app.compras;
import java.util.*;
class Vecina {
  int ver(Caja c, List<Caja> cs) {
    c.cobrar(1); //«src/main/java/app/compras/Caja.java#Caja.cobrar»
    for (Caja x : cs) x.total(); //«src/main/java/app/compras/Caja.java#Caja.total»
    return 0;
  }
}
`,
    'src/main/java/app/uso/Uso.java': `
package app.uso;
import app.ventas.Caja;
import java.util.*;
import java.util.stream.*;
public class Uso {
  private final Map<String, Caja> porId = new HashMap<>();
  private Caja[] fijas = new Caja[3];
  private Optional<Caja> quizas;
  void uno(List<Caja> cajas, Object o, Caja... mas) {
    cajas.get(0).cobrar(1); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    fijas[0].cobrar(2); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    porId.get("a").cobrar(3); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    porId.values().forEach(c -> c.cobrar(4)); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    porId.forEach((k, v) -> v.cobrar(5)); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    ((Caja) o).cobrar(6); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    quizas.get().abrir().cobrar(7); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    cajas.sort((a, b) -> a.cobrar(1) - b.cobrar(2)); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    Caja.nueva().total(); //«src/main/java/app/ventas/Caja.java#Caja.total»
    List.of(new Caja()).get(0).cobrar(8); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    Arrays.asList(new Caja()).get(0).cobrar(9); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    Optional.of(new Caja()).get().cobrar(10); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    new app.compras.Caja().cobrar(11); //«src/main/java/app/compras/Caja.java#Caja.cobrar»
    Caja una = cajas.stream().filter(c -> c.total() > 1).findFirst().orElse(null); //«src/main/java/app/ventas/Caja.java#Caja.total»
    una.cobrar(12); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    if (o instanceof Caja otra && otra.total() > 0) { //«src/main/java/app/ventas/Caja.java#Caja.total»
      otra.cobrar(13); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    }
    for (Map.Entry<String, Caja> e : porId.entrySet()) e.getValue().peso(); //«Base.peso»
    try (Caja c = Caja.nueva()) {
      c.cobrar(14); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
    }
    mas[0].cobrar(15); //«src/main/java/app/ventas/Caja.java#Caja.cobrar»
  }
}
`,
  }],
  ['C#: dos namespace, alias, base, propiedades y listas', '//', {
    'Ventas/Caja.cs': `
namespace App.Ventas;
public class Caja : Base {
  public Caja Otra { get; set; }
  public List<Linea> Lineas { get; } = new();
  public int Cobrar(int x) => x;
  public override int Total() => base.Total(); //«Base.Total»
}
public class Base {
  public virtual int Total() => 0;
}
public class Linea {
  public int Cobrar(int x) => x;
}
`,
    'Compras/Caja.cs': `
namespace App.Compras
{
  public class Caja
  {
    public int Cobrar(int x) { return x; }
    public int Total() { return 1; }
  }
}
`,
    'Uso.cs': `
using App.Ventas;
using Compra = App.Compras.Caja;
namespace App.Uso;
public class Uso {
  private readonly Caja _caja;
  private readonly Dictionary<string, Caja> _porId = new();
  public Uso(Caja caja) { _caja = caja; }
  public async Task Uno(IEnumerable<Caja> cajas, object o) {
    _caja.Cobrar(1); //«Ventas/Caja.cs#Caja.Cobrar»
    _caja.Otra.Cobrar(2); //«Ventas/Caja.cs#Caja.Cobrar»
    _caja.Lineas[0].Cobrar(3); //«Linea.Cobrar»
    foreach (var c in cajas) c.Cobrar(4); //«Ventas/Caja.cs#Caja.Cobrar»
    var x = new Compra();
    x.Cobrar(5); //«Compras/Caja.cs#Caja.Cobrar»
    _porId["a"].Total(); //«Ventas/Caja.cs#Caja.Total»
    foreach (var (k, v) in _porId) v.Cobrar(6); //«Ventas/Caja.cs#Caja.Cobrar»
    cajas.First(c => c.Total() > 1).Cobrar(7); //«Ventas/Caja.cs#Caja.Total Ventas/Caja.cs#Caja.Cobrar»
    (o as Caja)?.Cobrar(8); //«Ventas/Caja.cs#Caja.Cobrar»
    if (o is Caja otra) otra.Cobrar(9); //«Ventas/Caja.cs#Caja.Cobrar»
    Caja nueva = new();
    nueva.Cobrar(10); //«Ventas/Caja.cs#Caja.Cobrar»
    using var z = new Caja();
    z.Cobrar(11); //«Ventas/Caja.cs#Caja.Cobrar»
  }
}
`,
  }],
  ['PHP: dos namespace, traits, parent, self y listas', '//', {
    'src/Ventas/Caja.php': `
<?php
namespace App\\Ventas;
class Caja extends Base {
    use Cobra;
    private Caja $otra;
    public function abrir(): self { return $this; }
    public static function nueva() { return new static(); }
    public function total() { return parent::total() + self::fija(); } //«Base.total Base.fija»
    public function ver() { $this->cobrar(1); $this->otra->cobrar(2); } //«Cobra.cobrar»
}
abstract class Base {
    public function total() { return 0; }
    public static function fija() { return 1; }
}
trait Cobra {
    public function cobrar($x) { return $x; }
}
`,
    'src/Compras/Caja.php': `
<?php
namespace App\\Compras;
class Caja {
    public function cobrar($x) { return $x; }
    public function total() { return 1; }
}
`,
    'src/Uso.php': `
<?php
namespace App;
use App\\Ventas\\Caja;
use App\\Compras\\Caja as Compra;
class Uso {
    public function __construct(private Caja $caja, private Compra $compra) {}
    public function uno(array $xs, ?Caja $c = null) {
        $this->caja->cobrar(1); //«Cobra.cobrar»
        $this->compra->cobrar(2); //«src/Compras/Caja.php#Caja.cobrar»
        $c?->total(); //«src/Ventas/Caja.php#Caja.total»
        $c->abrir()->cobrar(3); //«Cobra.cobrar»
        Caja::nueva()->total(); //«src/Ventas/Caja.php#Caja.total»
        (new Compra())->total(); //«src/Compras/Caja.php#Caja.total»
        \\App\\Compras\\Caja::hacer();
        $y = new \\App\\Compras\\Caja();
        $y->cobrar(4); //«src/Compras/Caja.php#Caja.cobrar»
    }
}
`,
  }],
  ['Python: super, cast, listas, orden, decoradores y lo que se devuelve', '#', {
    'app/caja.py': `
from __future__ import annotations
from dataclasses import dataclass, field


class Base:
    def total(self):
        return 0

    def peso(self) -> int:
        return self.total()  #«Base.total ?Caja.total»


class Caja(Base):
    otra: Caja

    def __init__(self, socia: "Caja" = None):
        self.socia = socia or Caja()
        self.hijas: list[Caja] = []
        self.por_id: dict[str, "Cuenta"] = {}

    def cobrar(self, x):
        return x

    def total(self):
        return super().total()  #«Base.total»

    def abrir(self):
        return self

    @classmethod
    def nueva(cls) -> "Caja":
        return cls()

    @property
    def primera(self) -> "Cuenta":
        return self.por_id["a"]

    def ver(self):
        self.socia.cobrar(1)  #«Caja.cobrar»
        self.hijas[0].cobrar(2)  #«Caja.cobrar»
        self.por_id["a"].cobrar(3)  #«Cuenta.cobrar»
        self.primera.cobrar(4)  #«Cuenta.cobrar»
        self.otra.cobrar(5)  #«Caja.cobrar»


@dataclass
class Cuenta:
    caja: Caja = field(default_factory=Caja)

    def cobrar(self, x):
        return self.caja.cobrar(x)  #«Caja.cobrar»

    def total(self):
        return 1


def elegir(si):
    if si:
        return Caja()
    return Caja()


def cualquiera(si):
    if si:
        return Caja()
    return Cuenta()


def quizas(si):
    if si:
        return None
    return Cuenta()
`,
    'app/uso.py': `
import typing as t
from functools import reduce
from typing import Optional, Union, cast
from app import caja as modulo
from app.caja import Caja, Cuenta, cualquiera, elegir, quizas


def uno(cajas: list[Caja], par: tuple[Caja, Cuenta], o, q: Optional[Caja] = None, u: "Caja | None" = None):
    cajas[0].cobrar(1)  #«Caja.cobrar»
    cast(Cuenta, o).cobrar(2)  #«Cuenta.cobrar»
    t.cast("Caja", o).cobrar(3)  #«Caja.cobrar»
    q.cobrar(4)  #«Caja.cobrar»
    u.cobrar(5)  #«Caja.cobrar»
    elegir(1).cobrar(6)  #«Caja.cobrar»
    cualquiera(1).cobrar(7)  #«?Caja.cobrar ?Cuenta.cobrar»
    quizas(1).cobrar(8)  #«Cuenta.cobrar»
    modulo.Cuenta().cobrar(9)  #«Cuenta.cobrar»
    Caja.nueva().abrir().cobrar(10)  #«Caja.cobrar»
    sorted(cajas, key=lambda c: c.cobrar(11))  #«Caja.cobrar»
    max(cajas, key=lambda c: c.total()).cobrar(12)  #«Caja.total Caja.cobrar»
    [c.cobrar(13) for c in cajas if c.total()]  #«Caja.cobrar Caja.total»
    for i, c in enumerate(cajas):
        c.cobrar(14)  #«Caja.cobrar»
    for a, b in zip(cajas, cajas):
        b.cobrar(15)  #«Caja.cobrar»
    (Cuenta() if q else Cuenta()).cobrar(16)  #«Cuenta.cobrar»
    x = q or Caja()
    x.peso()  #«Base.peso»
    with abierta() as z:
        z.cobrar(17)  #«?Caja.cobrar ?Cuenta.cobrar»
    if isinstance(o, Cuenta):
        o.cobrar(18)  #«Cuenta.cobrar»
    y: Cuenta = o
    y.cobrar(19)  #«Cuenta.cobrar»
    if (w := Caja()) and w.total():  #«Caja.total»
        pass
`,
  }],
  ['Ruby: lo último es lo que devuelve, módulos y atributos', '#', {
    'lib/caja.rb': `
module Cobra
  def cobrar(x)
    x
  end
end

class Base
  def total
    0
  end
end

class Caja < Base
  include Cobra
  attr_reader :cuenta

  def initialize
    @cuenta = Cuenta.new
  end

  def total
    super
  end

  def abrir
    @abierta = true
    self
  end

  def nueva
    Cuenta.new
  end

  def ver
    cobrar(1) #«Cobra.cobrar»
    @cuenta.cobrar(2) #«Cuenta.cobrar»
    cuenta.cobrar(3) #«Cuenta.cobrar»
    abrir.cobrar(4) #«Cobra.cobrar»
    nueva.cobrar(5) #«Cuenta.cobrar»
  end
end

class Cuenta
  def cobrar(x)
    x
  end
end
`,
    'lib/uso.rb': `
require_relative 'caja'

def uno
  c = Caja.new
  c.cobrar(1) #«Cobra.cobrar»
  c.cuenta.cobrar(2) #«Cuenta.cobrar»
  c.nueva.cobrar(3) #«Cuenta.cobrar»
  Caja.new.abrir.total #«Caja.total»
  otra = Cuenta.new
  otra&.cobrar(4) #«Cuenta.cobrar»
end
`,
  }],
  ['TypeScript: por defecto, instancias exportadas, listas, orden y tipos compuestos', '//', {
    'package.json': '{ "private": true }',
    'src/caja.ts': `
export default class Caja {
  otra?: Caja;
  lineas: Linea[] = [];
  private porId = new Map<string, Linea>();
  cobrar = (x: number) => x;
  total(): number { return this.lineas.reduce((s, l) => s + l.total(), 0); } //«Linea.total»
  primera(): Linea | undefined { return this.lineas[0]; }
  ver() {
    this.otra?.cobrar(1); //«src/caja.ts#Caja.cobrar»
    this.porId.get('a')?.cobrar(2); //«Linea.cobrar»
    for (const [k, l] of this.porId) l.cobrar(3); //«Linea.cobrar»
    this.primera()!.cobrar(4); //«Linea.cobrar»
    this.lineas.sort((a, b) => a.total() - b.total()); //«Linea.total»
    const [una, ...mas] = this.lineas;
    una.cobrar(5); //«Linea.cobrar»
    Object.values({ a: new Linea() }).length;
  }
}
export class Linea {
  cobrar(x: number) { return x; }
  total() { return 1; }
}
export const principal = new Caja();
`,
    'src/viejo/caja.ts': `
export class Caja {
  cobrar(x: number) { return x; }
  total() { return 2; }
}
`,
    'src/indice.ts': `
export { default as Caja, Linea } from './caja';
export { default } from './caja';
export * as viejo from './viejo/caja';
`,
    'src/uso.ts': `
import Principal, { Caja, Linea, viejo } from './indice';
import { principal } from './caja';
import { Caja as Vieja } from './viejo/caja.js';
type Con = Pick<Caja, 'total'> & { linea: Linea };
interface Repo<T> { buscar(id: string): Promise<T>; todas(): T[] }
export async function uno(c: Con, r: Repo<Caja>, xs: ReadonlyArray<Vieja>, m: Record<string, Linea>) {
  new Principal().cobrar(1); //«src/caja.ts#Caja.cobrar»
  new Caja().cobrar(2); //«src/caja.ts#Caja.cobrar»
  new Vieja().cobrar(3); //«src/viejo/caja.ts#Caja.cobrar»
  new viejo.Caja().cobrar(4); //«src/viejo/caja.ts#Caja.cobrar»
  principal.cobrar(5); //«src/caja.ts#Caja.cobrar»
  c.linea.cobrar(6); //«Linea.cobrar»
  c.total(); //«src/caja.ts#Caja.total»
  xs[0].cobrar(7); //«src/viejo/caja.ts#Caja.cobrar»
  m.a.cobrar(8); //«Linea.cobrar»
  m['a'].cobrar(9); //«Linea.cobrar»
  Object.values(m).forEach((l) => l.cobrar(10)); //«Linea.cobrar»
  const todas = xs.map((x) => x).filter(Boolean);
  todas[0].cobrar(11); //«src/viejo/caja.ts#Caja.cobrar»
  const hechas = await Promise.all([new Linea()]);
  hechas[0].cobrar(12); //«Linea.cobrar»
  const copia = { ...c };
  const l = <Linea>JSON.parse('{}');
  l.cobrar(13); //«Linea.cobrar»
  let z: Linea | Vieja;
  z.cobrar(14); //«?Linea.cobrar ?src/viejo/caja.ts#Caja.cobrar ?src/caja.ts#Caja.cobrar»
  if (z instanceof Linea) z.cobrar(15); //«Linea.cobrar»
}
`,
  }],
  ['Go: módulos, tipos incrustados, mapas, canales y lo que devuelve otra función', '//', {
    'go.mod': 'module ejemplo.com/tienda\n\ngo 1.22\n',
    'caja/caja.go': `
package caja

type Base struct{}

func (b *Base) Total() int { return 0 }

type Caja struct {
	*Base
	Otra   *Caja
	lineas []Linea
}

type Linea struct{}

func (l Linea) Cobrar(x int) int { return x }

func New() *Caja { return &Caja{} }

func Dos() (*Caja, error) { return New(), nil } //«caja/caja.go#New»

func (c *Caja) Cobrar(x int) int { return x }

func (c *Caja) Ver() {
	c.Total() //«Base.Total»
	c.Otra.Cobrar(1) //«caja/caja.go#Caja.Cobrar»
	for _, l := range c.lineas {
		l.Cobrar(2) //«Linea.Cobrar»
	}
	c.lineas[0].Cobrar(3) //«Linea.Cobrar»
}
`,
    'compras/caja.go': `
package compras

type Caja struct{}

func (c *Caja) Cobrar(x int) int { return x }

func New() *Caja { return &Caja{} }
`,
    'cmd/main.go': `
package main

import (
	"ejemplo.com/tienda/caja"
	otra "ejemplo.com/tienda/compras"
)

type Uso struct {
	caja.Caja
	porID map[string]*otra.Caja
}

func (u *Uso) Uno(xs []*caja.Caja, ch chan *caja.Caja, f func() *otra.Caja) {
	c := caja.New() //«caja/caja.go#New»
	c.Cobrar(1) //«caja/caja.go#Caja.Cobrar»
	d, err := caja.Dos() //«caja/caja.go#Dos»
	d.Cobrar(2) //«caja/caja.go#Caja.Cobrar»
	o := otra.New() //«compras/caja.go#New»
	o.Cobrar(3) //«compras/caja.go#Caja.Cobrar»
	u.porID["a"].Cobrar(4) //«compras/caja.go#Caja.Cobrar»
	if x, ok := u.porID["b"]; ok {
		x.Cobrar(5) //«compras/caja.go#Caja.Cobrar»
	}
	for i := range xs {
		xs[i].Cobrar(6) //«caja/caja.go#Caja.Cobrar»
	}
	var v interface{} = c
	v.(*caja.Caja).Cobrar(7) //«caja/caja.go#Caja.Cobrar»
	(&otra.Caja{}).Cobrar(8) //«compras/caja.go#Caja.Cobrar»
	u.Total() //«Base.Total»
	n := new(otra.Caja)
	n.Cobrar(9) //«compras/caja.go#Caja.Cobrar»
	switch t := v.(type) {
	case *caja.Caja:
		t.Cobrar(10) //«caja/caja.go#Caja.Cobrar»
	}
	y := <-ch
	y.Cobrar(11) //«caja/caja.go#Caja.Cobrar»
	f().Cobrar(12) //«compras/caja.go#Caja.Cobrar»
	var w otra.Caja
	w.Cobrar(13) //«compras/caja.go#Caja.Cobrar»
	_ = err
}
`,
  }],
  ['Rust: mod.rs, crate, otro crate del repo, traits y envoltorios', '//', {
    'Cargo.toml': '[workspace]\nmembers = ["nucleo", "app"]\n',
    'nucleo/Cargo.toml': '[package]\nname = "mi-nucleo"\n',
    'nucleo/src/lib.rs': `
pub mod caja;
pub mod banco;
`,
    'nucleo/src/caja/mod.rs': `
pub struct Caja {
    pub linea: Linea,
    pub otra: Option<Box<Caja>>,
}
pub struct Linea;
pub trait Cobra {
    fn cobrar(&self, x: i32) -> i32;
    fn doble(&self) -> i32 {
        self.cobrar(2) //«Cobra.cobrar»
    }
}
impl Caja {
    pub fn new() -> Self {
        Self { linea: Linea, otra: None }
    }
    pub fn abrir(self) -> Self {
        self.linea.sumar(1); //«Linea.sumar»
        self
    }
    pub fn sumar(&self, x: i32) -> i32 {
        x
    }
}
impl Linea {
    pub fn sumar(&self, x: i32) -> i32 {
        x
    }
}
pub fn libre(x: i32) -> i32 {
    x
}
`,
    'nucleo/src/banco.rs': `
use crate::caja::{self, Caja, Linea};
pub fn libre(x: i32) -> i32 {
    caja::libre(x) //«nucleo/src/caja/mod.rs#libre»
}
pub fn uno(c: &mut Caja, xs: &[Linea], q: Option<Caja>) {
    libre(1); //«nucleo/src/banco.rs#libre»
    c.sumar(1); //«Caja.sumar»
    c.otra.as_ref().unwrap().sumar(2); //«Caja.sumar»
    xs[0].sumar(3); //«Linea.sumar»
    for x in xs.iter() {
        x.sumar(4); //«Linea.sumar»
    }
    if let Some(d) = q {
        d.sumar(5); //«Caja.sumar»
    }
    let r: std::rc::Rc<Linea> = std::rc::Rc::new(Linea);
    r.sumar(6); //«Linea.sumar»
    xs.iter().map(|l| l.sumar(7)).sum::<i32>(); //«Linea.sumar»
}
`,
    'app/Cargo.toml': '[package]\nname = "app"\n[dependencies]\nmi-nucleo = { path = "../nucleo" }\n',
    'app/src/main.rs': `
use mi_nucleo::caja::{libre as suelta, Caja};
fn main() {
    let c = Caja::new().abrir(); //«Caja.abrir»
    c.sumar(1); //«Caja.sumar»
    suelta(2); //«nucleo/src/caja/mod.rs#libre»
    mi_nucleo::banco::libre(3); //«nucleo/src/banco.rs#libre»
    c.linea.sumar(4); //«Linea.sumar»
}
`,
  }],
  ['Kotlin: extensiones, super, object, companion y colecciones', '//', {
    'src/Caja.kt': `
package app
open class Base {
    open fun total(): Int = 0
}
class Caja(val linea: Linea, private val hijas: List<Caja>) : Base() {
    fun cobrar(x: Int): Int = x
    override fun total(): Int = super.total() //«Base.total»
    fun ver() {
        linea.cobrar(1) //«Linea.cobrar»
        hijas.forEach { it.cobrar(2) } //«Caja.cobrar»
        hijas.first().cobrar(3) //«Caja.cobrar»
        hijas.map { c -> c.linea }.first().cobrar(4) //«Linea.cobrar»
    }
    companion object {
        fun nueva(): Caja = Caja(Linea(), emptyList())
    }
}
class Linea {
    fun cobrar(x: Int): Int = x
}
object Registro {
    fun cobrar(x: Int): Int = x
}
fun Caja.doble(): Int = cobrar(2) //«Caja.cobrar»
`,
    'src/Uso.kt': `
package app.uso
import app.Caja
import app.Linea
import app.Registro
import app.doble
class Uso(private val caja: Caja) {
    lateinit var linea: Linea
    private val otra by lazy { Caja.nueva() } //«Caja.nueva»
    fun uno(x: Any, q: Caja?, m: Map<String, Linea>) {
        caja.doble() //«doble»
        linea.cobrar(1) //«Linea.cobrar»
        otra.cobrar(2) //«Caja.cobrar»
        Registro.cobrar(3) //«Registro.cobrar»
        q?.let { it.cobrar(4) } //«Caja.cobrar»
        with(caja) { cobrar(5) } //«Caja.cobrar»
        m["a"]?.cobrar(6) //«Linea.cobrar»
        (x as Linea).cobrar(7) //«Linea.cobrar»
        if (x is Caja) x.cobrar(8) //«Caja.cobrar»
        when (x) {
            is Linea -> x.cobrar(9) //«Linea.cobrar»
        }
        for ((k, v) in m) v.cobrar(10) //«Linea.cobrar»
        val nueva = Caja.nueva().also { it.cobrar(11) } //«Caja.nueva Caja.cobrar»
        nueva.cobrar(12) //«Caja.cobrar»
    }
}
`,
  }],
  ['C++: .h y .cpp, plantillas, punteros y namespaces', '//', {
    'src/caja.h': `
#pragma once
#include <memory>
#include <vector>
namespace tienda {
class Linea {
 public:
  int cobrar(int x);
};
class Base {
 public:
  virtual int total() { return 0; }
};
class Caja : public Base {
 public:
  int cobrar(int x);
  Linea* linea();
  std::vector<Linea> lineas_;
  std::unique_ptr<Caja> otra_;
  static Caja nueva();
};
}
`,
    'src/caja.cpp': `
#include "caja.h"
namespace tienda {
int Linea::cobrar(int x) { return x; }
int Caja::cobrar(int x) {
  for (auto& l : lineas_) l.cobrar(1); //«Linea.cobrar»
  otra_->cobrar(2); //«Caja.cobrar»
  linea()->cobrar(3); //«Linea.cobrar»
  this->cobrar(4); //«Caja.cobrar»
  return total(); //«Base.total»
}
Linea* Caja::linea() { return &lineas_[0]; }
Caja Caja::nueva() { return Caja(); }
}
`,
    'src/uso.cpp': `
#include "caja.h"
using tienda::Caja;
int uno(Caja& c, tienda::Linea* l, std::vector<std::shared_ptr<Caja>> xs, Caja ys[]) {
  c.cobrar(1); //«Caja.cobrar»
  l->cobrar(2); //«Linea.cobrar»
  xs[0]->cobrar(3); //«Caja.cobrar»
  auto d = Caja::nueva(); //«Caja.nueva»
  d.cobrar(4); //«Caja.cobrar»
  auto p = std::make_unique<tienda::Linea>();
  p->cobrar(5); //«Linea.cobrar»
  c.linea()->cobrar(6); //«Linea.cobrar»
  Caja* e = new Caja();
  e->cobrar(7); //«Caja.cobrar»
  Caja muchas[10];
  muchas[0].cobrar(8); //«Caja.cobrar»
  ys[1].cobrar(9); //«Caja.cobrar»
  static_cast<tienda::Linea*>(l)->cobrar(10); //«Linea.cobrar»
  return c.total(); //«Base.total»
}
`,
  }],
  ['Instancias que se exportan: CommonJS, por defecto y con nombre', '//', {
    'package.json': '{ "private": true }',
    'src/caja.js': `
class Caja {
  cobrar(x) { return x; }
  total() { return 0; }
}
class Cuenta {
  cobrar(x) { return x; }
  total() { return 1; }
}
exports.Caja = Caja;
exports.Cuenta = Cuenta;
exports.principal = new Caja();
`,
    'src/unica.js': `
const { Cuenta } = require('./caja');
module.exports = new Cuenta();
`,
    'src/otra.js': `
const { Caja } = require('./caja');
const caja = new Caja();
module.exports = caja;
`,
    'src/api.mjs': `
import { Cuenta } from './caja.js';
export default new Cuenta();
export let abierta = new Cuenta();
`,
    'src/uso.js': `
const { principal } = require('./caja');
const unica = require('./unica');
const otra = require('./otra');
const todo = require('./caja');
principal.cobrar(1); //«Caja.cobrar»
unica.cobrar(2); //«Cuenta.cobrar»
otra.cobrar(3); //«Caja.cobrar»
todo.principal.cobrar(4); //«Caja.cobrar»
new todo.Cuenta().cobrar(5); //«Cuenta.cobrar»
module.exports = { cobrarTodo() { return unica.total(); } }; //«Cuenta.total»
`,
    'src/uso.mjs': `
import api, { abierta } from './api.mjs';
import * as todo from './api.mjs';
api.cobrar(1); //«Cuenta.cobrar»
abierta.cobrar(2); //«Cuenta.cobrar»
todo.abierta.cobrar(3); //«Cuenta.cobrar»
export function local(api) {
  api.cobrar(4); //«?Caja.cobrar ?Cuenta.cobrar»
}
`,
  }],
  ['Python: instancias de otro módulo, paquetes y nombres repetidos', '#', {
    'app/__init__.py': `
from .caja import Caja
from .servicios import cobros
`,
    'app/caja.py': `
class Caja:
    def cobrar(self, x):
        return x


class Cuenta:
    def cobrar(self, x):
        return x


principal: Caja = Caja()
cuenta = Cuenta()
`,
    'app/servicios/__init__.py': '',
    'app/servicios/cobros.py': `
from ..caja import Cuenta, principal as caja

servicio = Cuenta()


def cobrar(x):
    return caja.cobrar(x)  #«Caja.cobrar»


def total(x):
    return cobrar(x)  #«app/servicios/cobros.py#cobrar»
`,
    'app/viejo/cobros.py': `
def cobrar(x):
    return x


def total(x):
    return 0
`,
    'uso.py': `
import app.caja
import app.servicios.cobros as cobros
from app import Caja, cobros as otros
from app.caja import cuenta, principal
from app.servicios.cobros import servicio
from app.viejo import cobros as viejos


def uno():
    principal.cobrar(1)  #«Caja.cobrar»
    cuenta.cobrar(2)  #«Cuenta.cobrar»
    app.caja.principal.cobrar(3)  #«Caja.cobrar»
    servicio.cobrar(4)  #«Cuenta.cobrar»
    cobros.cobrar(5)  #«app/servicios/cobros.py#cobrar»
    otros.total(6)  #«app/servicios/cobros.py#total»
    viejos.cobrar(7)  #«app/viejo/cobros.py#cobrar»
    viejos.total(8)  #«app/viejo/cobros.py#total»
    Caja().cobrar(9)  #«Caja.cobrar»
    cobros.servicio.cobrar(10)  #«Cuenta.cobrar»


def dos(principal):
    principal.cobrar(11)  #«?Caja.cobrar ?Cuenta.cobrar»
`,
  }],
  ['Go: variables de un paquete y campos que son funciones', '//', {
    'go.mod': 'module ejemplo.com/tienda\n',
    'caja/caja.go': `
package caja

type Caja struct{}

func (c *Caja) Cobrar(x int) int { return x }

type Cuenta struct {
	crear func() *Caja
}

func (c *Cuenta) Cobrar(x int) int { return x }

func (c *Cuenta) Ver() {
	c.crear().Cobrar(1) //«Caja.Cobrar»
	comun.Cobrar(2) //«Cuenta.Cobrar»
}
`,
    'caja/vars.go': `
package caja

var Principal = &Caja{}

var (
	comun = &Cuenta{}
	Otra  *Cuenta
)
`,
    'main.go': `
package main

import "ejemplo.com/tienda/caja"

func main() {
	caja.Principal.Cobrar(1) //«Caja.Cobrar»
	caja.Otra.Cobrar(2) //«Cuenta.Cobrar»
	xs := map[string][]*caja.Caja{}
	for _, c := range xs["a"] {
		c.Cobrar(3) //«Caja.Cobrar»
	}
	xs["b"][0].Cobrar(4) //«Caja.Cobrar»
	func(c *caja.Cuenta) {
		c.Cobrar(5) //«Cuenta.Cobrar»
	}(nil)
	go caja.Principal.Cobrar(6) //«Caja.Cobrar»
	defer caja.Otra.Cobrar(7) //«Cuenta.Cobrar»
}
`,
  }],
  ['Rust: variantes de un enum, Self y lo que se recorre', '//', {
    'src/forma.rs': `
pub enum Forma {
    Circulo(Circulo),
    Par(Circulo, Cuadrado),
    Otra { lado: Cuadrado },
    Nada,
}
pub struct Circulo;
pub struct Cuadrado;
impl Circulo {
    pub fn area(&self) -> i32 { 1 }
}
impl Cuadrado {
    pub fn area(&self) -> i32 { 2 }
}
impl Forma {
    pub fn area(&self) -> i32 {
        match self {
            Forma::Circulo(c) => c.area(), //«Circulo.area»
            Self::Par(a, b) => a.area() + b.area(), //«Circulo.area Cuadrado.area»
            Forma::Otra { lado } => lado.area(), //«?Circulo.area ?Cuadrado.area ?Forma.area»
            Forma::Nada => 0,
        }
    }
}
`,
    'src/lib.rs': `
pub mod forma;
use forma::{Circulo, Cuadrado, Forma};
pub fn uno(f: Forma, xs: Vec<Circulo>, m: std::collections::HashMap<String, Cuadrado>) {
    if let Forma::Circulo(c) = &f {
        c.area(); //«Circulo.area»
    }
    f.area(); //«Forma.area»
    for (i, x) in xs.iter().enumerate() {
        x.area(); //«Circulo.area»
    }
    for (k, v) in &m {
        v.area(); //«Cuadrado.area»
    }
    m.values().for_each(|q| { q.area(); }); //«Cuadrado.area»
    let ys: Vec<&Cuadrado> = m.values().collect();
    ys[0].area(); //«Cuadrado.area»
    let z = xs.first().unwrap();
    z.area(); //«Circulo.area»
}
`,
  }],
  ['Swift: enums, guard, opcionales y extensiones', '//', {
    'Sources/Caja.swift': `
class Caja {
  let linea: Linea
  weak var otra: Caja?
  static let comun = Caja(linea: Linea())
  init(linea: Linea) { self.linea = linea }
  func cobrar(_ x: Int) -> Int { return x }
  func ver() {
    linea.cobrar(1) //«Linea.cobrar»
    otra?.cobrar(2) //«Caja.cobrar»
    guard let o = otra else { return }
    o.cobrar(3) //«Caja.cobrar»
    self.linea.cobrar(4) //«Linea.cobrar»
  }
}
struct Linea {
  func cobrar(_ x: Int) -> Int { x }
}
extension Caja {
  func doble() -> Int { cobrar(2) } //«Caja.cobrar»
}
`,
    'Sources/Uso.swift': `
func uno(xs: [Caja], m: [String: Linea], f: () -> Linea, a: Any) {
  xs.forEach { $0.cobrar(1) } //«Caja.cobrar»
  for (_, v) in m { v.cobrar(2) } //«Linea.cobrar»
  for (i, x) in xs.enumerated() { x.cobrar(3) } //«Caja.cobrar»
  f().cobrar(4) //«Linea.cobrar»
  Caja.comun.cobrar(5) //«Caja.cobrar»
  xs.map { $0.linea }.first?.cobrar(6) //«Linea.cobrar»
  if let c = a as? Caja { c.cobrar(7) } //«Caja.cobrar»
  switch a {
  case let l as Linea: l.cobrar(8) //«Linea.cobrar»
  default: break
  }
  let ys = xs.compactMap { x in x.otra }
  ys[0].cobrar(9) //«Caja.cobrar»
}
`,
  }],
  ['Scala: patrones, comodines y listas', '//', {
    'src/Caja.scala': `
package app
class Linea {
  def cobrar(x: Int): Int = x
}
class Caja(val linea: Linea) {
  def cobrar(x: Int): Int = x
  def ver(o: Any, xs: List[Caja], m: Map[String, Linea]): Unit = {
    linea.cobrar(1) //«Linea.cobrar»
    xs.foreach(c => c.cobrar(2)) //«Caja.cobrar»
    for (c <- xs) c.cobrar(3) //«Caja.cobrar»
    for ((k, v) <- m) v.cobrar(4) //«Linea.cobrar»
    o match {
      case l: Linea => l.cobrar(5) //«Linea.cobrar»
      case _ => ()
    }
    xs.map(_.linea).head.cobrar(6) //«Linea.cobrar»
    xs.map(c => c.linea).head.cobrar(7) //«Linea.cobrar»
  }
}
`,
  }],
  ['Dart: cascadas, conversiones y listas', '//', {
    'lib/caja.dart': `
class Linea {
  int cobrar(int x) => x;
}
class Caja {
  final Linea linea;
  late Caja otra;
  Caja(this.linea);
  int cobrar(int x) => x;
  void ver(Object o, List<Caja> xs, Map<String, Linea> m) {
    linea.cobrar(1); //«Linea.cobrar»
    otra.cobrar(2); //«Caja.cobrar»
    xs.forEach((c) => c.cobrar(3)); //«Caja.cobrar»
    m['a']!.cobrar(4); //«Linea.cobrar»
    if (o is Linea) o.cobrar(5); //«Linea.cobrar»
    (o as Caja).cobrar(6); //«Caja.cobrar»
    xs.map((c) => c.linea).first.cobrar(7); //«Linea.cobrar»
    final n = Caja(Linea())..cobrar(8); //«Caja.cobrar»
    n.cobrar(9); //«Caja.cobrar»
    for (final v in m.values) v.cobrar(10); //«Linea.cobrar»
  }
}
`,
  }],
  ['Java: lo que junta un stream', '//', {
    'src/Uso.java': `
import java.util.*;
import java.util.stream.*;
class Linea {
  int cobrar(int x) { return x; }
}
class Caja {
  Linea linea;
  int cobrar(int x) { return x; }
  Linea getLinea() { return linea; }
}
class Uso {
  void uno(List<Caja> xs) {
    xs.stream().filter(c -> c != null).collect(Collectors.toList()).get(0).cobrar(1); //«Caja.cobrar»
    List<Linea> ys = xs.stream().map(c -> c.getLinea()).collect(Collectors.toList());
    ys.get(0).cobrar(2); //«Linea.cobrar»
    xs.stream().map(Caja::getLinea).toList().get(0).cobrar(3); //«Linea.cobrar»
    var zs = xs.stream().map(c -> c.linea).collect(Collectors.toUnmodifiableList());
    zs.get(0).cobrar(4); //«Linea.cobrar»
  }
}
`,
  }],
  ['Lo que hereda, lo que se declara arriba y lo que se declara con un tipo de fuera', '//', {
    'src/Base.java': `
package app;
import org.fuera.Cobrador;
abstract class Base {
  protected Linea linea;
  int correr() { return this.cobrar(1); } //«?src/Base.java#Caja.cobrar ?Cuenta.cobrar»
}
class Linea {
  int cobrar(int x) { return x; }
}
class Caja extends Base {
  int cobrar(int x) { return x; }
  int dos() { return linea.cobrar(1); } //«src/Base.java#Linea.cobrar»
  int tres() { return this.linea.cobrar(2); } //«src/Base.java#Linea.cobrar»
}
class Cuenta extends Base {
  int cobrar(int x) { return x; }
}
class Uso {
  Cobrador guardado = new Cuenta();
  void uno(Base b, Cobrador ajeno) {
    Cobrador c = new Caja();
    c.cobrar(3); //«src/Base.java#Caja.cobrar»
    guardado.cobrar(4); //«Cuenta.cobrar»
    b.cobrar(5); //«?src/Base.java#Caja.cobrar ?Cuenta.cobrar»
    ajeno.cobrar(6);
  }
}
`,
    'src/base.ts': `
export class Linea {
  cobrar(x: number) { return x; }
}
export abstract class Base {
  protected linea: Linea = new Linea();
  correr() { return (this as any).total(); }
}
export class Caja extends Base {
  cobrar(x: number) { return this.linea.cobrar(x); } //«src/base.ts#Linea.cobrar»
}
`,
  }],
  ['Go: un tipo que es una lista', '//', {
    'go.mod': 'module ejemplo.com/tienda\n',
    'caja.go': `
package tienda

type Caja struct{}

func (c *Caja) Cobrar(x int) int { return x }

type Cuenta struct{}

func (c *Cuenta) Cobrar(x int) int { return x }

type Cajas []*Caja

type PorId map[string]Cuenta

func (cs Cajas) Todas() {
	for _, c := range cs {
		c.Cobrar(1) //«Caja.Cobrar»
	}
}

func Uno(cs Cajas, p PorId) {
	cs[0].Cobrar(2) //«Caja.Cobrar»
	for _, c := range p {
		c.Cobrar(3) //«Cuenta.Cobrar»
	}
}
`,
  }],
  ['pytest: lo que prepara cada prueba', '#', {
    'tienda.py': `
class Caja:
    def cobrar(self, x):
        return x


class Cuenta:
    def cobrar(self, x):
        return x
`,
    'tests/conftest.py': `
import pytest

from tienda import Caja, Cuenta


@pytest.fixture
def caja():
    return Caja()


@pytest.fixture(scope="session")
def cuenta():
    return Cuenta()
`,
    'tests/test_caja.py': `
import pytest

from tienda import Caja, Cuenta


@pytest.fixture
def propia():
    c = Cuenta()
    return c


def test_uno(caja, cuenta, propia):
    caja.cobrar(1)  #«Caja.cobrar»
    cuenta.cobrar(2)  #«Cuenta.cobrar»
    propia.cobrar(3)  #«Cuenta.cobrar»


def test_dos(otra):
    otra.cobrar(4)  #«?Caja.cobrar ?Cuenta.cobrar»


def test_tres():
    for a, b in zip([Caja()], [Cuenta()]):
        a.cobrar(5)  #«Caja.cobrar»
        b.cobrar(6)  #«Cuenta.cobrar»
    a_, b_ = Caja(), Cuenta()
`,
  }],
  ['Rust: la ruta dice de qué módulo, y lo que un trait ya trae hecho', '//', {
    'src/compras/caja.rs': `
pub struct Caja;
impl Caja {
    pub fn cobrar(&self, x: i32) -> i32 { x }
}
`,
    'src/ventas/caja.rs': `
pub struct Caja;
impl Caja {
    pub fn cobrar(&self, x: i32) -> i32 { x }
}
pub trait Suma {
    fn total(&self) -> i32;
    fn doble(&self) -> i32 { self.total() * 2 } //«Suma.total ?src/ventas/caja.rs#Caja.total»
}
impl Suma for Caja {
    fn total(&self) -> i32 { 1 }
}
pub struct Cuenta;
impl Cuenta {
    pub fn doble(&self) -> i32 { 2 }
}
`,
    'src/ventas/uso.rs': `
use super::caja::{Cuenta, Suma};
pub fn uno(c: crate::compras::caja::Caja, d: &super::caja::Caja) {
    c.cobrar(1); //«src/compras/caja.rs#Caja.cobrar»
    d.cobrar(2); //«src/ventas/caja.rs#Caja.cobrar»
    d.doble(); //«Suma.doble»
    Cuenta.doble(); //«Cuenta.doble»
}
`,
  }],
  ['Métodos que se le agregan a un tipo de fuera', '//', {
    'src/Textos.cs': `
namespace App;
public static class Textos {
  public static string Corto(this string s) { return s; }
  public static int Uno(string s, List<string> xs) { return s.Corto().Length + xs[0].Corto().Length; } //«Textos.Corto»
}
class Titulo {
  public string Corto() { return ""; }
}
class Uso {
  void Dos(string s, Titulo t) {
    s.Corto(); //«Textos.Corto»
    t.Corto(); //«Titulo.Corto»
  }
}
`,
    'src/Textos.kt': `
package app
fun String.breve(): String = this
class Titulo {
  fun breve(): String = ""
}
fun uno(s: String, t: Titulo) {
  s.breve() //«src/Textos.kt#breve»
  t.breve() //«Titulo.breve»
}
`,
    'src/Textos.swift': `
extension String {
  func recorta() -> String { self }
}
struct Titulo {
  func recorta() -> String { "" }
}
func uno(s: String, t: Titulo) {
  _ = s.recorta() //«String.recorta»
  _ = t.recorta() //«Titulo.recorta»
}
`,
  }],
  ['Rust: use con grupos dentro de grupos, y el nombre del propio paquete', '//', {
    'Cargo.toml': '[package]\nname = "tienda-web"\n',
    'src/lib.rs': `
pub mod banco;
pub mod caja;
pub mod viejo;
`,
    'src/banco.rs': `
pub struct Cuenta { pub n: i32 }
impl Cuenta {
    pub fn nueva() -> Self { Cuenta { n: 1 } }
    pub fn saldo(&self) -> i32 { self.n }
}
pub fn abrir() -> i32 { 1 }
pub fn cerrar() -> i32 { 1 }
`,
    'src/caja.rs': `
pub mod vuelto;
pub fn cobrar(x: i32) -> i32 { x }
`,
    'src/caja/vuelto.rs': `
pub fn dar(x: i32) -> i32 { x }
pub fn contar(x: i32) -> i32 { x }
`,
    'src/viejo.rs': `
pub struct Cuenta { pub n: i32 }
impl Cuenta {
    pub fn nueva() -> Self { Cuenta { n: 2 } }
    pub fn saldo(&self) -> i32 { self.n }
}
pub fn abrir() -> i32 { 2 }
pub fn cerrar() -> i32 { 2 }
pub fn cobrar(x: i32) -> i32 { x }
pub fn dar(x: i32) -> i32 { x }
pub fn contar(x: i32) -> i32 { x }
`,
    'src/main.rs': `
use tienda_web::{
    banco::{Cuenta, abrir},
    caja::{self, cobrar as pagar, vuelto::{dar, contar}},
};
// use tienda_web::viejo::cerrar;
use std::{cmp::max, io::{self, Read}};
fn main() {
    abrir(); //«src/banco.rs#abrir»
    pagar(1); //«src/caja.rs#cobrar»
    caja::cobrar(2); //«src/caja.rs#cobrar»
    dar(contar(3)); //«src/caja/vuelto.rs#dar src/caja/vuelto.rs#contar»
    let c = Cuenta::nueva(); //«src/banco.rs#Cuenta.nueva»
    c.saldo(); //«src/banco.rs#Cuenta.saldo»
    tienda_web::viejo::cerrar(); //«src/viejo.rs#cerrar»
}
`,
  }],
  ['Rust: del otro paquete del mismo workspace, y de uno de fuera', '//', {
    'Cargo.toml': '[workspace]\nmembers = ["app", "nucleo"]\n',
    'nucleo/Cargo.toml': '[package]\nname = "nucleo"\n',
    'nucleo/src/lib.rs': `
pub fn parse(x: i32) -> i32 { x }
pub fn medir(x: i32) -> i32 { x }
`,
    'app/Cargo.toml': '[package]\nname = "app"\n[dependencies]\nserde_json = "1"\n',
    'app/src/main.rs': `
use nucleo::parse;
use serde_json::medir;
fn main() {
    parse(1); //«nucleo/src/lib.rs#parse»
    medir(2);
}
`,
    'app/src/otro.rs': `
pub fn parse(x: i32) -> i32 { x }
`,
  }],
  ['C++: espacios de nombres, campos del .h usados en el .cpp y punteros', '//', {
    'src/caja.h': `
#pragma once
namespace tienda {
class Caja {
 public:
  int cobrar(int x);
};
}
`,
    'src/caja.cpp': `
#include "caja.h"
int tienda::Caja::cobrar(int x) { return x; }
`,
    'src/viejo.h': `
#pragma once
namespace viejo {
class Caja {
 public:
  int cobrar(int x) { return x; }
};
}
`,
    'src/local.h': `
#pragma once
#include <memory>
#include <vector>
#include "caja.h"
#include "viejo.h"
class Local {
  tienda::Caja caja_;
  std::unique_ptr<viejo::Caja> vieja_;
  std::vector<tienda::Caja> todas_;
 public:
  void abrir();
};
`,
    'src/local.cpp': `
#include "local.h"
void Local::abrir() {
  caja_.cobrar(1); //«src/caja.cpp#Caja.cobrar»
  vieja_->cobrar(2); //«src/viejo.h#Caja.cobrar»
  for (auto& c : todas_) c.cobrar(3); //«src/caja.cpp#Caja.cobrar»
  tienda::Caja otra;
  otra.cobrar(4); //«src/caja.cpp#Caja.cobrar»
  auto p = std::make_unique<viejo::Caja>();
  p->cobrar(5); //«src/viejo.h#Caja.cobrar»
}
`,
  }],
  ['C#: una clase en varias partes, con su padre en otra', '//', {
    'Base.cs': `
namespace Tienda;
public class Base {
  public int Anotar(int x) { return x; }
}
`,
    'Caja.cs': `
namespace Tienda;
public partial class Caja : Base {
  public int Cobrar(int x) { return x; }
}
`,
    'Caja.Extra.cs': `
namespace Tienda;
public partial class Caja {
  private readonly List<Caja> hijas = new();
  public int Todo(int x) {
    Anotar(1); //«Base.Anotar»
    base.Anotar(2); //«Base.Anotar»
    foreach (var h in hijas) h.Cobrar(3); //«Caja.cs#Caja.Cobrar»
    return Cobrar(x); //«Caja.cs#Caja.Cobrar»
  }
}
`,
    'Otra.cs': `
namespace Otra;
public class Caja {
  public int Cobrar(int x) { return x; }
  public int Anotar(int x) { return x; }
}
`,
    'Uso.cs': `
using Tienda;
class Uso {
  void Ver(object o) {
    var c = new Caja();
    c.Todo(1); //«Caja.Todo»
    c.Anotar(2); //«Base.Anotar»
    if (o is Caja k) k.Cobrar(3); //«Caja.cs#Caja.Cobrar»
    if (o is Otra.Caja z) z.Cobrar(4); //«Otra.cs#Caja.Cobrar»
  }
}
`,
  }],
  ['Swift y Ruby: una clase que se abre en otro archivo', '//', {
    'Caja.swift': `
class Caja {
  func cobrar(_ x: Int) -> Int { return x }
}
class Otra {
  func anotar(_ x: Int) -> Int { return x }
}
`,
    'Cobrable.swift': `
protocol Cobrable {
  func cerrar()
}
extension Cobrable {
  func anotar(_ x: Int) -> Int { return x }
}
extension Caja: Cobrable {
  func cerrar() { anotar(1) } //«Cobrable.anotar»
}
`,
    'Uso.swift': `
let c = Caja()
c.anotar(2) //«Cobrable.anotar»
let xs: [Caja] = [c]
xs.forEach { $0.cobrar(3) } //«Caja.cobrar»
xs.reduce(0) { a, x in a + x.cobrar(4) } //«Caja.cobrar»
xs.enumerated().forEach { i, x in
  x.cobrar(i) //«Caja.cobrar»
}
let o = Otra()
o.anotar(5) //«Otra.anotar»
`,
  }],
  ['Ruby: módulos en otro archivo, y la clase que se vuelve a abrir', '#', {
    'caja.rb': `
class Caja
  def cobrar(x)
    x
  end
end
class Otra
  def anotar(x)
    x
  end
end
`,
    'anotable.rb': `
module Anotable
  def anotar(x)
    x
  end
end
`,
    'extra.rb': `
class Caja
  include Anotable
  def cerrar
    anotar(1) #«Anotable.anotar»
  end
end
`,
    'uso.rb': `
c = Caja.new
c.anotar(2) #«Anotable.anotar»
cajas = [Caja.new, Caja.new]
cajas.each { |x| x.cobrar(3) } #«Caja.cobrar»
cajas.each_with_index do |x, i|
  x.cobrar(i) #«Caja.cobrar»
end
Otra.new.anotar(4) #«Otra.anotar»
`,
  }],
  ['Kotlin: lambdas con varios parámetros, it anidados y with', '//', {
    'Caja.kt': `
class Caja {
  fun cobrar(x: Int): Int = x
  fun hijas(): List<Hija> = listOf()
}
class Hija {
  fun cobrar(x: Int): Int = x
  fun sumar(x: Int): Int = x
}
`,
    'Uso.kt': `
fun uno(cajas: List<Caja>, porNombre: Map<String, Caja>, quizas: Caja?) {
  val t = cajas.fold(0) { a, c -> a + c.cobrar(1) } //«Caja.cobrar»
  cajas.forEachIndexed { i, c -> c.cobrar(i) } //«Caja.cobrar»
  porNombre.forEach { (k, c) -> c.cobrar(2) } //«Caja.cobrar»
  quizas?.let { it.cobrar(3) } //«Caja.cobrar»
  cajas.forEach { it.hijas().forEach { it.cobrar(4) } } //«Hija.cobrar»
  cajas.first().hijas().map { h ->
    h.cobrar(5) //«Hija.cobrar»
  }
  with(cajas.first()) {
    cobrar(6) //«Caja.cobrar»
  }
  val n = cajas.sumOf {
    it.cobrar(7) //«Caja.cobrar»
  }
}
class Local(private val caja: Caja) {
  private val otra by lazy { Hija() }
  fun abrir() = otra.cobrar(8) //«Hija.cobrar»
  fun cerrar() { caja.cobrar(9) } //«Caja.cobrar»
}
`,
  }],
  ['Scala: for, y lo que recorre', '//', {
    'Caja.scala': `
class Caja {
  def cobrar(x: Int): Int = x
}
`,
    'Otra.scala': `
class Otra {
  def cobrar(x: Int): Int = x
}
`,
    'Uso.scala': `
object Uso {
  def ver(cajas: List[Caja], otras: Map[String, Otra]): Unit = {
    for (c <- cajas) c.cobrar(1) //«Caja.cobrar»
    for {
      c <- cajas
      (k, o) <- otras
    } yield c.cobrar(2) + o.cobrar(3) //«Caja.cobrar Otra.cobrar»
    cajas.foreach(_.cobrar(4)) //«Caja.cobrar»
    cajas.map { c => c.cobrar(5) } //«Caja.cobrar»
    otras.foreach { case (k, o) => o.cobrar(6) } //«Otra.cobrar»
  }
}
`,
  }],
  ['Dart y PHP: la función que se pasa a otra', '//', {
    'caja.dart': `
class Caja {
  int cobrar(int x) => x;
}
class Otra {
  int cobrar(int x) => x;
}
void uno(List<Caja> cajas, Map<String, Otra> otras) {
  cajas.forEach((c) { c.cobrar(1); }); //«Caja.cobrar»
  cajas.map((c) => c.cobrar(2)); //«Caja.cobrar»
  otras.forEach((k, o) {
    o.cobrar(3); //«Otra.cobrar»
  });
  final x = cajas.first;
  x.cobrar(4); //«Caja.cobrar»
  if (x is Otra) x.cobrar(5); //«Otra.cobrar»
}
`,
  }],
  ['PHP: grupos de use, funciones anónimas y listas', '//', {
    'src/Servicios/Caja.php': `
<?php
namespace App\\Servicios;
class Caja {
  public function cobrar($x) { return $x; }
}
`,
    'src/Servicios/Banco.php': `
<?php
namespace App\\Servicios;
class Banco {
  public function cobrar($x) { return $x; }
}
`,
    'src/Viejo/Caja.php': `
<?php
namespace App\\Viejo;
class Caja {
  public function cobrar($x) { return $x; }
}
`,
    'src/util.php': `
<?php
namespace App\\Util;
function redondear($x) { return $x; }
function anular($x) { return $x; }
`,
    'src/viejo.php': `
<?php
namespace App\\Viejo;
function redondear($x) { return $x; }
function anular($x) { return $x; }
`,
    'src/uso.php': `
<?php
namespace App;
use App\\Servicios\\{Caja, Banco as B};
use function App\\Util\\{redondear, anular as quitar};
$c = new Caja();
$c->cobrar(1); //«src/Servicios/Caja.php#Caja.cobrar»
$b = new B();
$b->cobrar(2); //«src/Servicios/Banco.php#Banco.cobrar»
redondear(3); //«src/util.php#redondear»
quitar(4); //«src/util.php#anular»
/** @param Caja[] $cajas */
function ver(array $cajas, $o) {
  array_map(function (Caja $c) { return $c->cobrar(5); }, $cajas); //«src/Servicios/Caja.php#Caja.cobrar»
  array_map(fn(Caja $c) => $c->cobrar(6), $cajas); //«src/Servicios/Caja.php#Caja.cobrar»
  foreach ($cajas as $i => $c) {
    $c->cobrar(7); //«src/Servicios/Caja.php#Caja.cobrar»
  }
  if ($o instanceof Caja) {
    $o->cobrar(8); //«src/Servicios/Caja.php#Caja.cobrar»
  }
}
`,
  }],
  ['Python: lo que devuelve sin decirlo, isinstance, pytest y zip', '#', {
    'caja.py': `
class Caja:
    def cobrar(self, x):
        return x
class Otra:
    def cobrar(self, x):
        return x
def crear():
    c = Caja()
    return c
def quizas(x):
    if x:
        return None
    return Caja()
`,
    'conftest.py': `
import pytest
from caja import Caja, crear
@pytest.fixture
def caja():
    return crear()
@pytest.fixture
def abierta():
    c = Caja()
    yield c
`,
    'test_caja.py': `
from caja import Otra, crear, quizas
def test_uno(caja, abierta):
    caja.cobrar(1)  #«Caja.cobrar»
    abierta.cobrar(2)  #«Caja.cobrar»
def test_dos():
    crear().cobrar(3)  #«Caja.cobrar»
    q = quizas(1)
    q.cobrar(4)  #«Caja.cobrar»
def ver(x, cajas):
    if isinstance(x, Otra):
        x.cobrar(5)  #«Otra.cobrar»
    for a, b in zip(cajas, [Otra(), Otra()]):
        b.cobrar(6)  #«Otra.cobrar»
    with abrir() as f, crear() as c:
        c.cobrar(7)  #«Caja.cobrar»
    todas = [crear() for _ in range(3)]
    todas[0].cobrar(8)  #«Caja.cobrar»
    x = [c.cobrar(9) for c in todas]  #«Caja.cobrar»
    f = lambda c: c.cobrar(10)  #«?Caja.cobrar ?Otra.cobrar»
`,
  }],
  ['JavaScript: JSDoc, instanceof y lo que recibe cada función', '//', {
    'caja.js': `
export class Caja {
  cobrar(x) { return x; }
}
export class Otra {
  cobrar(x) { return x; }
}
/**
 * Abre una caja.
 * @param {string} n
 * @returns {Caja}
 */
export function abrir(n) {
  return leer(n);
}
`,
    'uso.js': `
import { Caja, Otra, abrir } from './caja.js';
/**
 * @param {Caja} c
 * @param {Otra[]} otras
 */
function ver(c, otras) {
  c.cobrar(1); //«Caja.cobrar»
  otras.forEach((o) => o.cobrar(2)); //«Otra.cobrar»
  otras.map(function (o) { return o.cobrar(3); }); //«Otra.cobrar»
  otras.reduce((a, o) => a + o.cobrar(4), 0); //«Otra.cobrar»
}
abrir('a').cobrar(5); //«Caja.cobrar»
/** @type {Otra} */
let z = pedir();
z.cobrar(6); //«Otra.cobrar»
function mirar(x) {
  if (x instanceof Caja) {
    x.cobrar(7); //«Caja.cobrar»
  }
  const cajas = { a: new Caja() };
  for (const [k, c] of Object.entries(cajas)) c.cobrar(8); //«?Caja.cobrar ?Otra.cobrar»
}
`,
  }],
  ['TypeScript: una firma de interfaz no la llama, ni otra versión de la misma', '//', {
    'caja.ts': `
export function cobrar(x: string): string;
export function cobrar(x: number): number;
export function cobrar(x: any): any {
  return x;
}
export interface Cobrador {
  cobrar(x: number): void;
  cobrar?(x: string): void;
}
export type Fn = { cobrar(x: number): number };
export abstract class Base {
  abstract cobrar(x: number): number;
  protected async cobrar2(x: number): Promise<number> {
    return cobrar(x); //«cobrar»
  }
}
`,
  }],
  ['Java: import static y anotaciones', '//', {
    'src/app/util/Cuentas.java': `
package app.util;
public class Cuentas {
  public static int sumar(int x) { return x; }
  public static int restar(int x) { return x; }
}
`,
    'src/app/viejo/Cuentas.java': `
package app.viejo;
public class Cuentas {
  public static int sumar(int x) { return x; }
  public static int restar(int x) { return x; }
}
`,
    'src/app/Uso.java': `
package app;
import static app.util.Cuentas.sumar;
import static app.viejo.Cuentas.*;
import app.util.Cuentas;
public class Uso {
  void ver() {
    sumar(1); //«src/app/util/Cuentas.java#Cuentas.sumar»
    Cuentas.restar(2); //«src/app/util/Cuentas.java#Cuentas.restar»
    app.viejo.Cuentas.restar(3); //«src/app/viejo/Cuentas.java#Cuentas.restar»
  }
}
`,
  }],
  ['Go: varias variables juntas, métodos de lo que contiene y el paquete raíz', '//', {
    'go.mod': 'module ejemplo.com/ruteo\n',
    'ruteo.go': `
package ruteo

type Ruteador struct{ hijos []*Ruteador }

func Nuevo() *Ruteador { return &Ruteador{} }

func (r *Ruteador) Agregar(x int) int { return x }
`,
    'otro/otro.go': `
package otro

type Ruteador struct{}

func Nuevo() *Ruteador { return &Ruteador{} }

func (r *Ruteador) Agregar(x int) int { return x }
`,
    'ejemplos/main.go': `
package main

import (
	"ejemplo.com/ruteo"
	viejo "ejemplo.com/ruteo/otro"
)

type servidor struct {
	*ruteo.Ruteador
	extra *viejo.Ruteador
}

func ver(a, b *ruteo.Ruteador, xs map[string]*viejo.Ruteador) {
	a.Agregar(1) //«ruteo.go#Ruteador.Agregar»
	b.Agregar(2) //«ruteo.go#Ruteador.Agregar»
	for _, x := range xs {
		x.Agregar(3) //«otro/otro.go#Ruteador.Agregar»
	}
	r := ruteo.Nuevo() //«ruteo.go#Nuevo»
	r.Agregar(4) //«ruteo.go#Ruteador.Agregar»
	s := servidor{r, viejo.Nuevo()} //«otro/otro.go#Nuevo»
	s.Agregar(5) //«ruteo.go#Ruteador.Agregar»
	s.extra.Agregar(6) //«otro/otro.go#Ruteador.Agregar»
}
`,
  }],
  ['Objective-C: categorías y clases sin su .h', '//', {
    'Caja.m': `
@implementation Caja
- (int)cobrar:(int)x { return x; }
- (void)ver {
  [self cobrar:1]; //«Caja.cobrar»
}
@end
`,
    'Otra.m': `
@implementation Otra
- (int)cobrar:(int)x { return x; }
@end
`,
    'uso.m': `
void uno(void) {
  Caja *c = [[Caja alloc] init];
  [c cobrar:2]; //«Caja.cobrar ?Otra.cobrar»
  [[Otra new] cobrar:3]; //«?Caja.cobrar Otra.cobrar»
  Otra *o = [Otra new];
  [o cobrar:4]; //«?Caja.cobrar Otra.cobrar»
}
`,
  }],
  ['JavaScript: paquetes instalados, del mismo monorepo y de una dirección', '//', {
    'package.json': '{ "name": "raiz", "private": true, "dependencies": { "lodash": "4", "pagos": "workspace:*" } }',
    'src/util.js': `
export function agrupar(x) { return x; }
export function cobrar(x) { return x; }
`,
    'src/otro.js': `
export function agrupar(x) { return x; }
export function cobrar(x) { return x; }
`,
    'paquetes/pagos/package.json': '{ "name": "pagos", "main": "src/entrada.js" }',
    'paquetes/pagos/src/entrada.js': `
export { cobrar } from './cobro.js';
`,
    'paquetes/pagos/src/cobro.js': `
export function cobrar(x) { return x; }
`,
    'src/a.js': `
import { agrupar } from 'lodash';
import { cobrar } from 'pagos';
agrupar(1);
cobrar(2); //«paquetes/pagos/src/cobro.js#cobrar»
`,
    'src/b.js': `
import { agrupar } from 'npm:lodash@4';
import { cobrar } from 'https://esm.sh/pagos';
agrupar(1);
cobrar(2);
`,
    'src/c.js': `
import { agrupar } from './util.js';
import { cobrar } from './otro';
agrupar(1); //«src/util.js#agrupar»
cobrar(2); //«src/otro.js#cobrar»
`,
  }],
  ['Perl: lo que un módulo exporta', '#', {
    'lib/Caja.pm': `
package Caja;
use Exporter 'import';
our @EXPORT_OK = qw(cobrar);
sub cobrar { return $_[0]; }
1;
`,
    'uso.pl': `
use lib 'lib';
use Caja qw(cobrar);
my $x = cobrar 3; #«Caja.cobrar»
cobrar(4); #«Caja.cobrar»
Caja::cobrar(5); #«Caja.cobrar»
my %h = (cobrar => 1);
`,
  }],
  ['C++: el mismo nombre en dos espacios, como lo busca el compilador', '//', {
    'src/nueva.h': `
#pragma once
namespace tienda {
namespace nueva {

class Caja {
 public:
  Caja();
  int cobrar(int x);
  int ver() const { return cobrar2(1); } //«src/nueva.cc#cobrar2»
};

int cobrar2(int x);

}  // namespace nueva
}  // namespace tienda
`,
    'src/nueva.cc': `
#include "nueva.h"

namespace tienda {
namespace nueva {

Caja::Caja() {}

int Caja::cobrar(int x) { return x; }

int cobrar2(int x) {
  Caja c;
  return c.cobrar(x); //«src/nueva.cc#Caja.cobrar»
}

}  // namespace nueva
}  // namespace tienda
`,
    'src/vieja.h': `
#pragma once
namespace tienda::vieja {
class Caja {
 public:
  int cobrar(int x);
};
}
`,
    'src/vieja.cc': `
#include "vieja.h"
using namespace tienda::vieja;
int Caja::cobrar(int x) { return x; }
`,
    'src/uso.cc': `
#include "nueva.h"
#include "vieja.h"
namespace tv = tienda::vieja;
int uno() {
  tienda::nueva::Caja a;
  a.cobrar(1); //«src/nueva.cc#Caja.cobrar»
  tv::Caja b;
  b.cobrar(2); //«src/vieja.cc#Caja.cobrar»
  auto* c = new tienda::vieja::Caja();
  c->cobrar(3); //«src/vieja.cc#Caja.cobrar»
}
namespace tienda {
int dos(const nueva::Caja& x, vieja::Caja* y) {
  x.cobrar(4); //«src/nueva.cc#Caja.cobrar»
  y->cobrar(5); //«src/vieja.cc#Caja.cobrar»
}
namespace vieja {
int tres(Caja z) { return z.cobrar(6); } //«src/vieja.cc#Caja.cobrar»
}
}
`,
    'src/abre.cc': `
#include "nueva.h"
#include "vieja.h"
using namespace tienda::nueva;
int cuatro(Caja& x) { return x.cobrar(7); } //«src/nueva.cc#Caja.cobrar»
`,
    'src/trae.cc': `
#include "nueva.h"
#include "vieja.h"
using tienda::vieja::Caja;
int cinco(Caja& x) { return x.cobrar(8); } //«src/vieja.cc#Caja.cobrar»
`,
    'src/local.cc': `
#include "vieja.h"
#include "nueva.h"
namespace tienda {
class Local {
  vieja::Caja caja_;
  int abrir();
};
}
int tienda::Local::abrir() {
  return caja_.cobrar(9); //«src/vieja.cc#Caja.cobrar»
}
`,
  }],
  ['C++: herencia entre espacios, clases dentro de clases y un espacio con el nombre de la clase', '//', {
    'base.hpp': `
#pragma once
namespace base {
class Caja {
 public:
  virtual int cobrar(int x) { return x; }
  int anotar(int x) { return x; }
  class Fila {
   public:
    int poner(int x) { return x; }
  };
};
}
`,
    'otra.hpp': `
#pragma once
namespace otra {
class Caja {
 public:
  int cobrar(int x) { return x; }
  int anotar(int x) { return x; }
};
}
`,
    'app.hpp': `
#pragma once
#include "base.hpp"
#include "otra.hpp"
namespace app {
class Caja : public base::Caja {
 public:
  int cobrar(int x) override {
    anotar(1); //«base.hpp#Caja.anotar»
    return base::Caja::cobrar(x); //«base.hpp#Caja.cobrar»
  }
};
inline int ver(Caja& c, base::Caja::Fila& f) {
  c.anotar(2); //«base.hpp#Caja.anotar»
  f.poner(3); //«base.hpp#base.Caja.Fila.poner»
  return c.cobrar(4); //«app.hpp#Caja.cobrar»
}
}
`,
  }],
  ['C++: el espacio que abre una macro', '//', {
    'src/macro.h': `
#pragma once
TIENDA_BEGIN_NAMESPACE
class Caja {
 public:
  int cobrar(int x) { return x; }
};
namespace detalle {
class Fila {
 public:
  int poner(int x) { return x; }
};
}
TIENDA_END_NAMESPACE
`,
    'src/otra.h': `
#pragma once
namespace otra {
class Caja {
 public:
  int cobrar(int x) { return x; }
};
class Fila {
 public:
  int poner(int x) { return x; }
};
}
`,
    'src/uso.cpp': `
#include "macro.h"
#include "otra.h"
int uno() {
  tienda::Caja a;
  a.cobrar(1); //«src/macro.h#Caja.cobrar»
  otra::Caja b;
  b.cobrar(2); //«src/otra.h#Caja.cobrar»
  tienda::detalle::Fila f;
  f.poner(3); //«src/macro.h#Fila.poner»
  std::Caja c;
  c.cobrar(4);
}
`,
  }],
  ['C++: sin su .h, cada método sigue siendo de su espacio', '//', {
    'src/a.cc': `
#include "a.h"
namespace a {
int Caja::cobrar(int x) { return x; }
int Caja::dos(int x) { return cobrar(x); } //«src/a.cc#Caja.cobrar»
}
`,
    'src/b.cc': `
#include "b.h"
namespace b {
int Caja::cobrar(int x) { return x; }
int Caja::dos(int x) { return cobrar(x) + this->cobrar(1); } //«src/b.cc#Caja.cobrar»
}
`,
    'src/uso.cc': `
#include "a.h"
#include "b.h"
int uno(b::Caja& c) { return c.cobrar(3); } //«src/b.cc#Caja.cobrar»
`,
  }],
];
