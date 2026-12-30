// Páginas y plantillas: quién llama a una función desde un onclick, un <script src>, {{ pedido.total }}, <%= precio(x) %>, th:text, Click="…"
const fs = require('fs');
const path = require('path');
const { BOVEDA, carpetaTemporal, cronometro } = require('./lib/comun');
let ok = 0, mal = 0;
const caso = (nombre, cond, detalle = '') => { cond ? ok++ : mal++; console.log(`${cond ? 'OK   ' : 'FALLA'} ${nombre}${!cond ? `\n      → ${String(detalle).slice(0, 900).replace(/\n/g, ' | ')}` : ''}`); };
const base = carpetaTemporal('paginas');
process.env.RAIZ_BOVEDA_DATOS = path.join(base, 'datos'); // antes de cargar la herramienta: ahí guarda sus mapas
const { usosDe, usos, camino, definiciones, mapaCodigo, buscarCodigo } = require(BOVEDA);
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

// [qué se prueba, archivos, { función: 'seguras / nombradas / posibles' }]. Lo esperado se escribió a mano, antes de ver qué respondía la herramienta.
const CASOS = [
  ['Una página con <script src> sueltos: onclick, href="javascript:…" y un script escrito en ella', {
    'index.html': ['<!doctype html>', '<html><body>', '<button onclick="vender()">Vender</button>', '<a href="javascript:anular(3)">Anular</a>', '<p>Aquí vender() no se llama: es texto.</p>', '<script src="js/caja.js"></script>', '<script src="js/venta.js"></script>', '<script>', '  iniciar();', '  vender();', '</script>', '</body></html>'],
    'js/caja.js': ['var total = 0;', 'function cobrar(x) {', '  total += x;', '  return total;', '}', 'function anular(id) {', '  total = 0;', '}'],
    'js/venta.js': ['function vender() {', '  return cobrar(2);', '}', 'function iniciar() {', '  $("#boton").on("click", vender);', '}'],
    'js/oculto.js': ['(function () {', '  function cobrar(y) {', '    return y;', '  }', '  cobrar(9);', '})();'],
  }, { 'js/caja.js#cobrar': 'js/venta.js:2', vender: 'index.html:10 index.html:3 / js/venta.js:5', iniciar: 'index.html:9', anular: 'index.html:4' }],
  ['Todo en un solo index.html', {
    'index.html': ['<!doctype html>', '<html>', '<head><style>.x{}</style></head>', '<body>', '<button id="b" onclick="sumar(1)">+1</button>', '<script>', 'let cuenta = 0;', 'function sumar(n) {', '  cuenta += n;', '  pintar();', '}', 'const pintar = () => {', '  document.title = String(cuenta);', '};', 'pintar();', '</script>', '</body>', '</html>'],
  }, { sumar: 'index.html:5', pintar: 'index.html:10 index.html:15' }],
  ['Un objeto que arma una función que se llama sola', {
    'js/caja.js': ['var Caja = (function () {', '  var total = 0;', '  function abrir(x) {', '    total = x;', '  }', '  return {', '    abrir: abrir,', '    cerrar: function () {', '      abrir(0);', '    }', '  };', '})();'],
    'js/app.js': ['function arrancar() {', '  Caja.abrir(5);', '  Caja.cerrar();', '}', 'window.arrancar = arrancar;'],
    'js/fin.js': ['(function () {', '  arrancar();', '  window.arrancar();', '})();'],
  }, { abrir: 'js/app.js:2 js/caja.js:9', cerrar: 'js/app.js:3', arrancar: 'js/fin.js:2 js/fin.js:3 / js/app.js:5' }],
  ['window.saludar = function', {
    'js/a.js': ['(function () {', '  window.saludar = function (n) {', '    return n;', '  };', '})();'],
    'js/b.js': ['saludar("Ana");', 'window.saludar("Luis");'],
  }, { saludar: 'js/b.js:1 js/b.js:2' }],
  ['Angular: templateUrl', {
    'src/app/caja.component.ts': ["import { Component } from '@angular/core';", '', "@Component({ selector: 'app-caja', templateUrl: './caja.component.html' })", 'export class CajaComponent {', '  items: number[] = [];', '  total() {', '    return this.items.length;', '  }', '  guardarVenta() {', '    this.items = [];', '  }', '}'],
    'src/app/caja.component.html': ['<div *ngIf="total() > 0">', '  <button (click)="guardarVenta()">Guardar</button>', '  <p>{{ total() }}</p>', '</div>'],
  }, { 'CajaComponent.guardarVenta': 'src/app/caja.component.html:2', 'CajaComponent.total': 'src/app/caja.component.html:1 src/app/caja.component.html:3' }],
  ['Django: {{ pedido.total }}', {
    'tienda/models.py': ['from django.db import models', '', '', 'class Pedido(models.Model):', '    def total_pagado(self):', '        return 1', '', '    @property', '    def esta_vencido(self):', '        return False'],
    'tienda/templates/pedido.html': ['{% if pedido.esta_vencido %}', '<b>{{ pedido.total_pagado }}</b>', '{% endif %}', '<p>total_pagado no se usa aquí</p>'],
  }, { 'Pedido.total_pagado': 'tienda/templates/pedido.html:2', 'Pedido.esta_vencido': 'tienda/templates/pedido.html:1' }],
  ['Rails: un helper en .erb', {
    'app/helpers/pedidos_helper.rb': ['module PedidosHelper', '  def precio_bonito(x)', '    "$#{x}"', '  end', 'end'],
    'app/views/pedidos/show.html.erb': ['<h1><%= precio_bonito(@pedido.total) %></h1>', '<p>precio_bonito</p>'],
  }, { precio_bonito: 'app/views/pedidos/show.html.erb:1' }],
  ['Laravel: .blade.php', {
    'app/Models/Pedido.php': ['<?php', 'namespace App\\Models;', 'class Pedido {', '    public function totalPagado() {', '        return 1;', '    }', '}'],
    'resources/views/pedido.blade.php': ['<b>{{ $pedido->totalPagado() }}</b>', '<button onclick="imprimir()">Imprimir</button>'],
    'public/js/app.js': ['function imprimir() {', '  window.print();', '}'],
  }, { 'Pedido.totalPagado': 'resources/views/pedido.blade.php:1', imprimir: 'resources/views/pedido.blade.php:2' }],
  ['Go: html/template', {
    'main.go': ['package main', '', 'type Pedido struct{ X int }', '', 'func (p Pedido) TotalPagado() int {', '\treturn p.X', '}', '', 'func main() {}'],
    'web/pedido.tmpl': ['<b>{{ .Pedido.TotalPagado }}</b>'],
  }, { 'Pedido.TotalPagado': 'web/pedido.tmpl:1' }],
  ['Spring: th:text', {
    'src/main/java/app/Pedido.java': ['package app;', '', 'public class Pedido {', '    public int totalPagado() {', '        return 1;', '    }', '}'],
    'src/main/resources/templates/pedido.html': ['<b th:text="${pedido.totalPagado()}">0</b>'],
  }, { 'Pedido.totalPagado': 'src/main/resources/templates/pedido.html:1' }],
  ['HTML armado en JavaScript: `<li onclick="borrar(${id})">`', {
    'index.html': ['<ul id="lista"></ul>', '<!-- <button onclick="borrar(1)">viejo</button> -->', '<script src="app.js"></script>'],
    'app.js': ['let productos = [];', 'function pintar() {', '  lista.innerHTML = productos.map((p) => `<li><button onclick="borrar(${p.id})">x</button></li>`).join("");', `  lista.innerHTML += '<a href="#" onclick="editar(' + productos.length + ')">e</a>';`, '}', 'function borrar(id) {', '  productos = productos.filter((p) => p.id !== id);', '  pintar();', '}', 'function editar(id) {}', 'document.addEventListener("DOMContentLoaded", pintar);'],
  }, { borrar: 'app.js:3', editar: 'app.js:4', pintar: 'app.js:8 / app.js:11' }],
  ['Dos páginas con una función del mismo nombre: cada una carga la suya', {
    'a.html': ['<html>', '<body onload="iniciar()">', '<script src="js/a.js"></script>', '<script src="js/comun.js"></script>', '</body></html>'],
    'b.html': ['<html>', '<body onload="iniciar()">', `<script src="{% static 'js/b.js' %}"></script>`, '<script src="/js/comun.js?v=2"></script>', '</body></html>'],
    'js/a.js': ['function iniciar() {', '  avisar("a");', '}'],
    'js/b.js': ['function iniciar() {', '  avisar("b");', '}'],
    'js/comun.js': ['function avisar(x) {', '  console.log(x);', '}'],
  }, { 'js/a.js#iniciar': 'a.html:2', 'js/b.js#iniciar': 'b.html:2', avisar: 'js/a.js:2 js/b.js:2' }],
  ['<script type="module"> importa; un text/template, un <style> y el texto no llaman', {
    'index.html': ['<script type="module">', '  import { sumar } from "./js/calc.js";', '  sumar(1);', '</script>', '<script type="text/template">', '  sumar(9);', '</script>', '<style>.sumar(x) {}</style>', '<p>sumar(3)</p>'],
    'js/calc.js': ['export function sumar(x) {', '  return x + 1;', '}', 'export function restar(x) {', '  return x - 1;', '}'],
  }, { sumar: 'index.html:3', restar: '' }],
  ['jQuery: se pasa sin llamarla, y una de adentro con el mismo nombre', {
    'js/f.js': ['function guardar() {', '  $.post("/x");', '}', 'function iniciar() {', '  $("#g").click(guardar);', '}'],
    'js/m.js': ['$(document).ready(iniciar);', '$(function () {', '  function guardar() {}', '  guardar();', '});'],
  }, { 'js/f.js#guardar': ' / js/f.js:5', iniciar: ' / js/m.js:1' }],
  ['Una clase de otro script', {
    'js/carro.js': ['class Carro {', '  agregar(x) {', '    this.x = x;', '  }', '}'],
    'js/main.js': ['const carro = new Carro();', 'carro.agregar(1);'],
    'index.html': ['<script src="js/carro.js"></script>', '<script>', '  const otro = new Carro();', '  otro.agregar(2);', '</script>'],
  }, { Carro: 'index.html:3 js/main.js:1', 'Carro.agregar': 'index.html:4 js/main.js:2' }],
  ['Angular 17: @if, @for, <app-tienda>, | precio y la plantilla dentro del componente', {
    'src/app/tienda.component.ts': ["import { Component } from '@angular/core';", "import { PrecioPipe } from './precio.pipe';", '', '@Component({', "  selector: 'app-tienda',", "  templateUrl: './tienda.component.html',", '  imports: [PrecioPipe],', '})', 'export class TiendaComponent {', '  cargando() {', '    return false;', '  }', '  productos() {', '    return [];', '  }', '  puedePagar() {', '    return true;', '  }', '}'],
    'src/app/tienda.component.html': ['@if (cargando()) {', '  <p>cargando() espera</p>', '}', '@for (p of productos(); track p.id) {', '  <b>{{ p.valor | precio }}</b>', '}', '<button [disabled]="!puedePagar()">Pagar</button>'],
    'src/app/precio.pipe.ts': ["import { Pipe } from '@angular/core';", '', "@Pipe({ name: 'precio' })", 'export class PrecioPipe {', '  transform(x: number) {', '    return `$${x}`;', '  }', '}'],
    'src/app/app.component.ts': ["import { Component } from '@angular/core';", '', '@Component({', "  selector: 'app-root',", '  template: `', '    <app-tienda></app-tienda>', '    <button (click)="salir()">Salir</button>', '  `,', '})', 'export class AppComponent {', '  salir() {}', '}'],
    'src/app/otra.component.html': ['<button (click)="puedePagar()">x</button>', '<app-tienda></app-tienda>'],
    'src/app/otra.component.ts': ["import { Component } from '@angular/core';", '', "@Component({ selector: 'app-otra', templateUrl: './otra.component.html' })", 'export class OtraComponent {', '  puedePagar() {}', '}'],
  }, { 'TiendaComponent.cargando': 'src/app/tienda.component.html:1', 'TiendaComponent.productos': 'src/app/tienda.component.html:4', 'TiendaComponent.puedePagar': 'src/app/tienda.component.html:7', 'OtraComponent.puedePagar': 'src/app/otra.component.html:1', TiendaComponent: 'src/app/app.component.ts:6 src/app/otra.component.html:2', PrecioPipe: 'src/app/tienda.component.html:5 / src/app/tienda.component.ts:7', 'AppComponent.salir': 'src/app/app.component.ts:7' }],
  ['Vue en una página', {
    'index.html': ['<div id="app">', '  <button @click="agregar">+</button>', '  <p>{{ total }}</p>', '  <i v-if="hay()">x</i>', '</div>', '<script src="js/app.js"></script>'],
    'js/app.js': ['const app = Vue.createApp({', '  data() {', '    return { n: 0 };', '  },', '  computed: {', '    total() {', '      return this.n;', '    },', '  },', '  methods: {', '    agregar() {', '      this.n++;', '    },', '    hay() {', '      return this.n > 0;', '    },', '  },', '});', 'app.mount("#app");'],
  }, { agregar: 'index.html:2', hay: 'index.html:4' }],
  ['Alpine', {
    'index.html': ['<div x-data="carrito()">', '  <button @click="sumarUno()">+</button>', '</div>', '<script>', 'function carrito() {', '  return {', '    n: 0,', '    sumarUno() {', '      this.n++;', '    },', '  };', '}', '</script>'],
  }, { carrito: 'index.html:1', sumarUno: 'index.html:2' }],
  ['Flask: filtros con otro nombre y un comentario de Jinja', {
    'app.py': ['from flask import Flask', 'app = Flask(__name__)', '', '', '@app.template_filter("moneda")', 'def formato_moneda(x):', '    return f"${x}"', '', '', '@app.template_global()', 'def hoy():', '    return 1', '', '', 'def oculta(x):', '    return x'],
    'templates/a.html': ['<p>{{ total|moneda }}</p>', '<p>{{ hoy() }}</p>', '{# {{ hoy() }} #}', '<p>{{ oculta }}</p>'],
  }, { formato_moneda: 'templates/a.html:1', hoy: 'templates/a.html:2', oculta: '' }],
  ['Django: filtros, etiquetas, y {{ cliente.total }} es de Cliente', {
    'tienda/models.py': ['from django.db import models', '', '', 'class Cliente(models.Model):', '    total = models.IntegerField()', '', '', 'class Pedido(models.Model):', '    def total(self):', '        return 1', '', '    def atrasado(self):', '        return True'],
    'tienda/templatetags/dinero.py': ['from django import template', 'register = template.Library()', '', '', '@register.filter(name="plata")', 'def a_plata(x):', '    return x', '', '', '@register.simple_tag', 'def saludo(n):', '    return n', '', '', '@register.inclusion_tag("tarjeta.html")', 'def tarjeta(p):', '    return {}'],
    'tienda/templates/x.html': ['{% load dinero %}', '{{ cliente.total }}', '{{ pedido.total|plata }}', '{% saludo "Ana" %}', '{% tarjeta pedido %}', '{% for p in pedidos %}{{ p.atrasado }}{% endfor %}', '{% comment %}{{ pedido.total }}{% endcomment %}'],
  }, { 'Pedido.total': 'tienda/templates/x.html:3', a_plata: 'tienda/templates/x.html:3', saludo: 'tienda/templates/x.html:4', tarjeta: 'tienda/templates/x.html:5', 'Pedido.atrasado': ' /  / tienda/templates/x.html:6' }],
  ['Rails: .erb, .haml y .slim', {
    'app/models/pedido.rb': ['class Pedido < ApplicationRecord', '  def total_pagado', '    1', '  end', 'end'],
    'app/helpers/dinero_helper.rb': ['module DineroHelper', '  def precio(x)', '    x', '  end', 'end'],
    'app/views/a.html.erb': ['<% @pedidos.each do |pedido| %>', '  <td><%= pedido.total_pagado %></td>', '  <td><%= precio pedido.x %></td>', '  <%# precio 3 %>', '<% end %>'],
    'app/views/b.html.haml': ['%h1 precio de hoy', '%p= pedido.total_pagado', '= precio(3)'],
    'app/views/c.html.slim': ['p = pedido.total_pagado', 'p precio normal', '= precio 3'],
  }, { 'Pedido.total_pagado': 'app/views/a.html.erb:2 app/views/b.html.haml:2 app/views/c.html.slim:1', precio: 'app/views/a.html.erb:3 app/views/b.html.haml:3 app/views/c.html.slim:3' }],
  ['Go: {{ .Total }} y un comentario', {
    'main.go': ['package main', '', 'type Pedido struct{}', '', 'func (p Pedido) Total() int { return 1 }', '', 'func (p Pedido) Vacio() bool { return true }'],
    'web/a.html': ['{{ range .Pedidos }}', '  <td>{{ .Total }}</td>', '{{ end }}', '{{ if .Pedido.Vacio }}x{{ end }}', '{{/* .Total */}}', '<p>.Total</p>'],
  }, { 'Pedido.Total': ' /  / web/a.html:2', 'Pedido.Vacio': 'web/a.html:4' }],
  ['Alpine dentro de una plantilla de Rails, de Twig o de Liquid', {
    'app/views/a.html.erb': ['<div x-data="carrito()">', '  <button @click="sumarUno()">+</button>', '  <%= sumarUno %>', '</div>', '<script src="/js/carro.js"></script>'],
    'templates/b.html.twig': ['<div x-data="carrito()">', '  {{ carrito }} {{ carrito() }}', '</div>', '<script src="/js/carro.js"></script>'],
    'public/js/carro.js': ['function carrito() {', '  return {', '    n: 0,', '    sumarUno() {', '      this.n++;', '    },', '  };', '}'],
  }, { carrito: 'app/views/a.html.erb:1 templates/b.html.twig:1', sumarUno: 'app/views/a.html.erb:2' }],
  ['Go: una función puesta en FuncMap', {
    'main.go': ['package main', '', 'func plata(x int) string { return "$" }', '', 'func hoy() string { return "" }', '', 'var f = template.FuncMap{"plata": plata, "hoy": hoy}'],
    'web/a.gohtml': ['<b>{{ plata .Total }}</b>', '<i>{{ .Total | plata }}</i>', '{{ hoy }}', '<p>plata hoy</p>', '{{/* plata .Total */}}'],
  }, { plata: ' / main.go:7 / web/a.gohtml:1 web/a.gohtml:2', hoy: ' / main.go:7 / web/a.gohtml:3' }],
  ['ASP.NET: @Model y asp-action', {
    'Models/Pedido.cs': ['namespace Tienda;', 'public class Pedido', '{', '    public int TotalPagado() { return 1; }', '}'],
    'Controllers/PedidosController.cs': ['namespace Tienda;', 'public class PedidosController : Controller', '{', '    public IActionResult Pagar(int id) { return View(); }', '}'],
    'Views/Pedidos/Index.cshtml': ['@model Tienda.Pedido', '<h1>TotalPagado</h1>', '<p>@Model.TotalPagado()</p>', '<a asp-controller="Pedidos" asp-action="Pagar">Pagar</a>', '@* <p>@Model.TotalPagado()</p> *@'],
  }, { 'Pedido.TotalPagado': 'Views/Pedidos/Index.cshtml:3', 'PedidosController.Pagar': 'Views/Pedidos/Index.cshtml:4' }],
  ['Java: ${pedido.total} es getTotal()', {
    'src/app/Pedido.java': ['package app;', '', 'public class Pedido {', '    public int getTotal() {', '        return 1;', '    }', '    public boolean isActivo() {', '        return true;', '    }', '}'],
    'web/a.jsp': ['<%-- pedido.getTotal() --%>', '<b>${pedido.total}</b>', '<i><%= pedido.getTotal() %></i>', '<c:if test="${pedido.activo}">si</c:if>', '<p>total</p>'],
    'src/main/resources/templates/a.html': ['<b th:text="${pedido.total}">0</b>'],
  }, { 'Pedido.getTotal': 'src/main/resources/templates/a.html:1 web/a.jsp:2 web/a.jsp:3', 'Pedido.isActivo': 'web/a.jsp:4' }],
  ['WPF: Click="Guardar_Click"', {
    'Ventana.xaml': ['<Window>', '  <Button Click="Guardar_Click" Content="Guardar_Click"/>', '</Window>'],
    'Ventana.xaml.cs': ['public partial class Ventana : Window', '{', '    private void Guardar_Click(object s, RoutedEventArgs e) { }', '}'],
  }, { Guardar_Click: 'Ventana.xaml:2' }],
  ['Android: android:onClick', {
    'app/src/main/res/layout/main.xml': ['<Button android:onClick="guardar" android:text="guardar"/>'],
    'app/src/main/java/app/Main.java': ['package app;', '', 'public class Main extends Activity {', '    public void guardar(View v) {', '    }', '}'],
  }, { 'Main.guardar': 'app/src/main/res/layout/main.xml:1' }],
  ['Phoenix: <.boton /> y {precio(@x)}', {
    'lib/web/componentes.ex': ['defmodule Web.Componentes do', '  def boton(assigns) do', '    assigns', '  end', '', '  def precio(x) do', '    x', '  end', 'end'],
    'lib/web/a.html.heex': ['<.boton tipo="x" />', '<p>{precio(@total)}</p>', '<p><%= precio(@otro) %></p>', '<%!-- <.boton /> --%>'],
  }, { boton: 'lib/web/a.html.heex:1', precio: 'lib/web/a.html.heex:2 lib/web/a.html.heex:3' }],
  ['Twig: pedido.total es getTotal()', {
    'src/Entity/Pedido.php': ['<?php', 'namespace App\\Entity;', 'class Pedido {', '    public function getTotal() {', '        return 1;', '    }', '}'],
    'templates/a.html.twig': ['<b>{{ pedido.total }}</b>', '{# pedido.total #}'],
  }, { 'Pedido.getTotal': 'templates/a.html.twig:1' }],
  ['EJS', {
    'lib/ayudas.js': ['function formatear(x) {', '  return x;', '}', 'module.exports = { formatear };'],
    'views/a.ejs': ['<p><%= formatear(total) %></p>', '<p>formatear(x)</p>'],
  }, { formatear: ' /  / views/a.ejs:1' }],
  ['Un módulo que cuelga sus funciones de window', {
    'src/app.js': ['import { x } from "./x.js";', 'function pagar() {', '  x();', '}', 'window.pagar = pagar;', 'Object.assign(window, { anular });', 'function anular() {}', 'function escondida() {}'],
    'src/x.js': ['export function x() {}'],
    'index.html': ['<script type="module" src="src/app.js"></script>', '<b onclick="pagar()"></b>', '<b onclick="return anular()"></b>'],
  }, { pagar: 'index.html:2 / src/app.js:5', anular: 'index.html:3 / src/app.js:6', escondida: '' }],
];
CASOS.push(['Marcado raro: mayúsculas, atributos sin comillas o partidos, y un > dentro de un texto', {
  'index.html': ['<!DOCTYPE HTML>', '<BODY ONLOAD=iniciar()>', '<BUTTON ONCLICK="vender()">Vender</BUTTON> <button onclick=vender()>Otra</button>', `<img title="5 > 3" onclick='if (3 > 2) vender("x")'>`, '<a', '  title="vender()"', '  onclick="', '    vender()', '  ">x</a>', '<!-- <a onclick="vender()">no</a> -->', '<SCRIPT SRC="js/caja.js"></SCRIPT><SCRIPT>iniciar(); vender();</SCRIPT>', '</BODY>'],
  'js/caja.js': ['function vender(x) {', '  return x;', '}', 'function iniciar() {}'],
}, { vender: 'index.html:11 index.html:3 index.html:4 index.html:8', iniciar: 'index.html:11 index.html:2' }], ['PHP: una función dentro de un <script> y otra del propio PHP', {
  'hoja.php': ['<?php $x = 1; ?>', '<script>', 'function imprimir() {', '  window.print();', '}', '</script>', '<button onclick="imprimir()">Imprimir</button>', '<?php echo total($x); ?>', '<p>imprimir() y total()</p>'],
  'f.php': ['<?php', 'function total($x) {', '  return $x;', '}'],
}, { imprimir: 'hoja.php:7', total: 'hoja.php:8' }], ['PHP: un ?> dentro de un texto, un comentario o un heredoc no cierra el código', {
  'a.php': ['<?php', 'class A {', '  function armar() {', "    $x = '<?xml version=\"1.0\"?>' . $this->fin();", '    $y = "?> \\" ?>" . $this->fin();', '    /* ?> */ $this->fin();', '    $z = <<<XML', '<?xml version="1.0"?> fin()', 'XML;', '    $this->fin(); // aquí sí ?> <b>$this->fin()</b> <?php', '    $this->fin();', '  }', '  function fin() {}', '}', '?>', '<p>$this->fin()</p>'],
}, { 'A.fin': 'a.php:10 a.php:11 a.php:4 a.php:5 a.php:6' }], ['Comentarios de cada lenguaje de plantillas: no llaman', {
  'app/filtros.py': ['@app.template_filter("plata")', 'def en_pesos(x):', '    return x', '', '', '@app.template_global()', 'def hoy():', '    return 1'],
  'templates/a.html': ['{# {{ 3 | plata }} #}', '{% comment %}', '{{ 3 | plata }}', '{% endcomment %}', '{{ 3 | plata }}{# {{ hoy() }}', '{{ hoy() }} #}', '{{ hoy() }}', '{{!-- {{ hoy() }} --}}', '{{ 3 | platas }} {{ hoyes() }}'],
}, { en_pesos: 'templates/a.html:5', hoy: 'templates/a.html:7' }], ['En una plantilla de servidor, el JavaScript de un onclick sí llama; una función de servidor con ese nombre, no', {
  'app/helpers/caja_helper.rb': ['module CajaHelper', '  def cerrar(x)', '    x', '  end', 'end'],
  'app/views/caja.html.erb': ['<button onclick="cerrar()">x</button>', '<%= cerrar(3) %>', '<%# cerrar(4) %>'],
}, { cerrar: 'app/views/caja.html.erb:2' }], ['ESM: una función de un módulo no se ve desde un onclick, salvo que se cuelgue de window', {
  'index.html': ['<button onclick="guardar()">a</button>', '<button onclick="borrar()">b</button>', '<script type="module" src="js/m.js"></script>'],
  'js/m.js': ['export function guardar() {}', 'export function borrar() {}', 'window.borrar = borrar;'],
}, { guardar: ' /  / index.html:1', borrar: 'index.html:2 / js/m.js:3' }], ['CSS: calc() y rotate() no son tus funciones, aunque se llamen igual', {
  'index.html': ['<style>', '  .x { width: calc(100% - 3px); transform: rotate(3deg); }', '</style>', '<script src="m.js"></script>', '<button onclick="calc(2)">x</button>', '<i style="width: calc(1px)"></i>'],
  'm.js': ['function calc(x) {', '  return x;', '}', 'function rotate(g) {}'],
}, { calc: 'index.html:5', rotate: '' }], ['Handlebars: un comentario de varias líneas no usa nada', {
  'views/a.hbs': ['<b>{{formatear total}}</b>', '{{!--', '<b>{{formatear total}}</b>', '<b>{{formatear otro}}</b>', '--}}', '<p>{{formatear}}</p>', '{{#if (formatear x)}}formatear x{{/if}}'],
  'lib/a.js': ['function formatear(x) {', '  return x;', '}', 'Handlebars.registerHelper("formatear", formatear);'],
}, { formatear: ' / lib/a.js:4 / views/a.hbs:1 views/a.hbs:7' }], ['PHP: un ?> al final de un comentario de una línea sí cierra el código', {
  'a.php': ['<?php', 'function total($x) { return $x; }', 'total(1); // hasta aquí ?>', '<p>total(2)</p>', '<?php total(3);'],
}, { total: 'a.php:3 a.php:5' }], ['Dos carpetas con su js/caja.js: cada página carga el que tiene al lado', {
  'index.html': ['<script src="js/caja.js"></script>', '<body onload="iniciar()">'],
  'admin/index.html': ['<script src="js/caja.js"></script>', '<body onload="iniciar()">'],
  'js/caja.js': ['function iniciar() {}'],
  'admin/js/caja.js': ['function iniciar() {}'],
}, { 'js/caja.js#iniciar': 'index.html:2', 'admin/js/caja.js#iniciar': 'admin/index.html:2' }], ['Una función que está dentro de otra, o de un (function () {…})(), no se ve desde un onclick', {
  'index.html': ['<script src="f.js"></script>', '<script src="g.js"></script>', '<button onclick="guardar()">x</button>', '<button onclick="iniciar()">x</button>', '<button onclick="cobrar()">x</button>'],
  'f.js': ['function iniciar() {', '  function guardar() {}', '  guardar();', '}', 'function cobrar() {}'],
  'g.js': ['(function () {', '  function cobrar() {}', '  cobrar();', '})();'],
}, { iniciar: 'index.html:4', 'f.js#cobrar': 'index.html:5', 'g.js#cobrar': 'g.js:3' }], ['Flask: url_for en una plantilla nombra la vista', {
  'app.py': ['from flask import Flask', 'app = Flask(__name__)', '', '', '@app.route("/pagar")', 'def pagar():', '    return "ok"'],
  'templates/x.html': [`<a href="{{ url_for('pagar') }}">Pagar</a>`, `<a href="{{ url_for('pagar_todo') }}">x</a>`, '<p>pagar</p>'],
}, { pagar: 'templates/x.html:1' }]);
let n = 0;
for (const [nombre, archivos, esperado] of CASOS) {
  const raiz = poner(path.join(base, `c${n++}`), archivos);
  for (const [f, e] of Object.entries(esperado)) {
    const x = quien(raiz, f);
    caso(`${nombre} · ${f}`, x === e, `${x} — se esperaba — ${e}`);
  }
}

// ───────────── Lo que se ve al usarla: importadores, camino, búsqueda y línea larga ─────────────
{
  const raiz = poner(path.join(base, 'tienda'), {
    '.git/HEAD': 'ref: refs/heads/main\n',
    'index.html': ['<script src="js/caja.js?v=3"></script>', '<script src="https://cdn.x.com/js/caja.js"></script>', '<a onclick="vender()">x</a>'],
    'admin/otra.html': ['<script src="../js/caja.js"></script>'],
    'externa.html': ['<script src="https://cdn.x.com/js/caja.js"></script>', '<script src="//cdn.x.com/js/caja.js"></script>'],
    'templates/base.html': [`<script src="{% static 'js/caja.js' %}"></script>`, `<script src="{{ url_for('static', filename='js/caja.js') }}"></script>`],
    'js/caja.js': ['function vender(x) {', '  return cobrar(x);', '}', 'function cobrar(y) {', '  return y;', '}'],
    'larga.html': [`<div class="${'x '.repeat(400)}"><button onclick="cobrar(1)">Cobrar</button>${'<i>y</i>'.repeat(300)}</div>`],
  });
  const quienes = (x, extra = {}) => usos({ funcion: x, repo: raiz, ...extra });
  const de = quienes('js/caja.js');
  caso('Quién carga un script: <script src>, rutas de Django y de Flask', /index\.html:1/.test(de) && /admin\/otra\.html:1/.test(de) && /templates\/base\.html:1/.test(de), de);
  caso('Lo que viene de otro sitio no es ese archivo', !/index\.html:2|externa/.test(de), de);
  const u = quienes('cobrar');
  caso('De una línea larguísima se ve el pedazo que importa', /larga\.html:1/.test(u) && /cobrar\(1\)/.test(u) && u.length < 900, u);
  const m = buscarCodigo ? require('child_process').spawnSync(process.execPath, [BOVEDA, 'camino', 'js/caja.js#vender', 'js/caja.js#cobrar'], { cwd: raiz, encoding: 'utf8', env: { ...process.env, RAIZ_VAULT: poner(path.join(base, 'vault'), { 'a.md': '# a\n' }) } }).stdout : '';
  caso('En una app sin conectar, camino también sigue las llamadas', /1 llamada/.test(m) && /js\/caja\.js:4 cobrar/.test(m), m);
  caso('El mapa del código no guarda como código una página sin scripts', !mapaCodigo(raiz)['templates/base.html'], Object.keys(mapaCodigo(raiz)).join(' '));
}

// ───────────── Quién usa un archivo que no se importa: una plantilla, un componente, un .css, un .json ─────────────
const ARCHIVOS = [
  ['Django: render, extends e include, con dos apps que tienen su base.html', {
    'tienda/views.py': ['def ver(request):', '    return render(request, "tienda/pedido.html", {})', '# render(request, "tienda/pedido.html")'],
    'tienda/templates/tienda/pedido.html': ['{% extends "tienda/base.html" %}', '{% include "tienda/_fila.html" with x=1 %}', '{# {% include "tienda/base.html" %} #}'],
    'tienda/templates/tienda/base.html': ['<html>'],
    'tienda/templates/tienda/_fila.html': ['<tr>'],
    'otra/templates/base.html': ['<html>'],
    'otra/views.py': ['def f(r):', '    return render_template("base.html")'],
  }, { 'tienda/pedido.html': 'tienda/views.py:2', 'tienda/base.html': 'tienda/templates/tienda/pedido.html:1', '_fila.html': 'tienda/templates/tienda/pedido.html:2', 'otra/templates/base.html': 'otra/views.py:2' }],
  ['Laravel: view, @extends, @include y <x-fila>', {
    'app/Http/C.php': ['<?php', "return view('tienda.pedido');", "$x = 'pedido';"],
    'resources/views/tienda/pedido.blade.php': ['@extends("layouts.app")', '@include("partes.fila")', '<x-fila />', '<x-filas />'],
    'resources/views/layouts/app.blade.php': ['<html>'],
    'resources/views/partes/fila.blade.php': ['<tr>'],
    'resources/views/components/fila.blade.php': ['<tr>'],
  }, { 'tienda/pedido.blade.php': 'app/Http/C.php:2', 'app.blade.php': 'resources/views/tienda/pedido.blade.php:1', 'partes/fila.blade.php': 'resources/views/tienda/pedido.blade.php:2', 'components/fila.blade.php': 'resources/views/tienda/pedido.blade.php:3' }],
  ['Rails: render "form", parcial con carpeta y la vista que se llama como la acción', {
    'app/controllers/pedidos_controller.rb': ['class PedidosController < ApplicationController', '  def new', '  end', 'end'],
    'app/views/pedidos/new.html.erb': ['<%= render "form" %>', '<%= render partial: "pedidos/form" %>', '<p>"form"</p>'],
    'app/views/pedidos/_form.html.erb': ['<form>'],
    'app/views/clientes/_form.html.erb': ['<form>'],
  }, { 'pedidos/_form.html.erb': 'app/views/pedidos/new.html.erb:1 app/views/pedidos/new.html.erb:2', 'clientes/_form.html.erb': '', 'new.html.erb': 'app/controllers/pedidos_controller.rb:2' }],
  ['ASP.NET y Express', {
    'tienda/PedidosController.cs': ['public class PedidosController : Controller {', '  public IActionResult Detalle() { return View(); }', '}'],
    'tienda/Views/Pedidos/Detalle.cshtml': ['<p>x</p>'],
    'src/server.js': ['app.get("/", (q, r) => r.render("inicio"));'],
    'views/inicio.ejs': ['<%- include("cabeza") %>'],
    'views/cabeza.ejs': ['<head>'],
  }, { 'Detalle.cshtml': 'tienda/PedidosController.cs:2', 'inicio.ejs': 'src/server.js:1', 'cabeza.ejs': 'views/inicio.ejs:1' }],
  ['Vue: el componente, por su nombre o por el de su archivo', {
    'src/CajaBoton.vue': ['<template><b>x</b></template>'],
    'src/App.vue': ['<template>', '  <CajaBoton :x="1" />', '  <caja-boton></caja-boton>', '  <caja-boton-grande />', '</template>', '<script setup>', 'import CajaBoton from "./CajaBoton.vue";', '</script>'],
  }, { CajaBoton: 'src/App.vue:2 src/App.vue:3 src/App.vue:7', 'src/CajaBoton.vue': 'src/App.vue:2 src/App.vue:3 src/App.vue:7' }],
  ['Rails: render :new y render "links", con una carpeta que se llama igual en otro lado', {
    'app/controllers/clientes_controller.rb': ['class ClientesController < ApplicationController', '  def create', '    render :new, status: 422', '  end', 'end'],
    'app/views/clientes/new.html.erb': ['<%= render "comun/links" %>'],
    'app/views/pedidos/new.html.erb': ['<p>new</p>'],
    'app/views/comun/_links.html.erb': ['<a>'],
  }, { 'clientes/new.html.erb': 'app/controllers/clientes_controller.rb:3', 'pedidos/new.html.erb': '', '_links.html.erb': 'app/views/clientes/new.html.erb:1' }],
  ['Phoenix: render(conn, "index.html") es index.html.heex', {
    'lib/tienda_web/controllers/pedido_controller.ex': ['defmodule PedidoController do', '  def index(conn, _), do: render(conn, "index.html")', '  def ver(conn, _), do: render(conn, :ver)', '  def x, do: File.touch("#{a}/index.html")', '  def path(path), do: File.read!(path)', 'end'],
    'lib/tienda_web/controllers/pedido_html/index.html.heex': ['<p>'],
    'lib/tienda_web/controllers/pedido_html/ver.html.heex': ['<p>'],
    'lib/tienda_web/controllers/pedido_html/path.html.heex': ['<p>'],
    'assets/js/index.js': ['import View from "./vista";'],
    'lib/tienda_web/controllers/pedido_html/vista.html.heex': ['<p>'],
  }, { 'index.html.heex': 'lib/tienda_web/controllers/pedido_controller.ex:2', 'ver.html.heex': 'lib/tienda_web/controllers/pedido_controller.ex:3', 'path.html.heex': '', 'vista.html.heex': '' }],
  ['Sinatra, Pug, Handlebars y Jekyll', {
    'app.rb': ["get('/') { erb :hola }", "get('/x') { haml :hola, layout: :marco }"],
    'views/hola.erb': ['<p>'],
    'views/hola.haml': ['%p'],
    'views/marco.haml': ['%p'],
    'vistas/caja.pug': ['extends base', 'include fila', 'p include'],
    'vistas/base.pug': ['html'],
    'vistas/fila.pug': ['tr'],
    'plantillas/lista.hbs': ['{{> renglon }}', 'renglon'],
    'plantillas/renglon.hbs': ['<tr>'],
    '_includes/pie.html': ['<p>'],
    'inicio.html': ['---', 'layout: simple', '---', '{%- include pie.html -%}'],
    '_layouts/simple.html': ['<html>'],
  }, { 'hola.erb': 'app.rb:1', 'hola.haml': 'app.rb:2', 'views/marco.haml': 'app.rb:2', 'base.pug': 'vistas/caja.pug:1', 'fila.pug': 'vistas/caja.pug:2', 'renglon.hbs': 'plantillas/lista.hbs:1', 'pie.html': 'inicio.html:4', 'simple.html': 'inicio.html:2' }],
  ['Spring: return "tienda/pedido" y fragmentos de Thymeleaf', {
    'src/main/java/C.java': ['class C {', '  @GetMapping("/x")', '  String ver() {', '    return "tienda/pedido";', '  }', '  String otro() { return "pedido.txt"; }', '}'],
    'src/main/resources/templates/tienda/pedido.html': ['<div th:replace="partes/pie :: pie"></div>'],
    'src/main/resources/templates/partes/pie.html': ['<footer th:fragment="pie">'],
  }, { 'tienda/pedido.html': 'src/main/java/C.java:4', 'partes/pie.html': 'src/main/resources/templates/tienda/pedido.html:1' }],
  ['"../datos.json" es el de la carpeta de arriba, aunque haya otro más cerca', {
    'tienda/caja/ver.js': ['fetch("../datos.json");'],
    'tienda/datos.json': ['{}'],
    'tienda/caja/datos.json': ['{}'],
  }, { 'tienda/datos.json': 'tienda/caja/ver.js:1', 'tienda/caja/datos.json': '' }],
  ['Un .css, un .json y una imagen, por su ruta', {
    'estilos/caja.css': ['a { background: url("../img/fondo.png"); }', 'b { background: url(../img/fondo.png); }'],
    'otros/caja.css': ['b {}'],
    'datos/caja.json': ['{}'],
    'img/fondo.png': ['x'],
    'src/usa.js': ['import "../estilos/caja.css";', 'const d = require("../datos/caja.json");', 'fetch("https://x.com/datos/caja.json");', 'fetch(`${BASE}/datos/caja.json?v=2`);'],
    'app.py': ['d = open("datos/caja.json")', 'e = caja', 'f = "caja"'],
    'index.html': ['<link rel="stylesheet" href="estilos/caja.css">'],
  }, { 'estilos/caja.css': 'index.html:1 src/usa.js:1', 'otros/caja.css': '', 'caja.json': 'app.py:1 src/usa.js:2 src/usa.js:4', 'fondo.png': 'estilos/caja.css:1 estilos/caja.css:2' }],
];
for (const [nombre, archivos, esperado] of ARCHIVOS) {
  const raiz = poner(path.join(base, `a${n++}`), { '.git/HEAD': 'ref: refs/heads/main\n', ...archivos });
  for (const [f, e] of Object.entries(esperado)) {
    const t = usos({ funcion: f, repo: raiz });
    const x = (t.match(/^- [^ ]+/gm) || []).map((l) => l.slice(2)).sort().join(' ');
    caso(`${nombre} · ${f}`, x === e && !/^No encuentro/.test(t), `${t} — se esperaba — ${e}`);
  }
}

// Un repo que tiene el vault dentro: de los archivos del vault no se habla, porque uno puede ser de una nota privada
{
  const raiz = poner(path.join(base, 'con-vault'), { '.git/HEAD': 'ref: refs/heads/main\n', 'mi vault/.obsidian/app.json': ['{}'], 'mi vault/fotos/receta.png': ['x'], 'img/logo.png': ['x'], 'a.js': ['const a = "fotos/receta.png";', 'const b = "img/logo.png";'] });
  const enlace = path.join(base, 'enlace-al-vault');
  fs.symlinkSync(path.join(raiz, 'mi vault'), enlace, 'junction');
  const pide = (x, vault = path.join(raiz, 'mi vault')) => String(require('child_process').spawnSync(process.execPath, [BOVEDA, 'usos', x], { cwd: raiz, encoding: 'utf8', env: { ...process.env, RAIZ_VAULT: vault } }).stdout);
  caso('un archivo del repo sí', /a\.js:2/.test(pide('logo.png')), pide('logo.png'));
  caso('uno del vault que está dentro, no', /No encuentro/.test(pide('receta.png')), pide('receta.png'));
  caso('ni si al vault se llega por un enlace', /No encuentro/.test(pide('receta.png', enlace)), pide('receta.png', enlace));
}

// ───────────── Lo hostil: que ninguna página la cuelgue ─────────────
{
  const N = 60000;
  const TROZOS = ['<', '<script', '<script>', '<script src="', '<!--', '<a onclick="', "<a onclick='", '<a x=', '"', '{#', '{%', '{{', '<%', '{% comment %}', '<%--', '@*', '{{!--', '${', '#{', '<style>', 'onclick="vender(', '\n', '<a onclick=vender() ', '{{ vender() }}', '<%= vender() %>', ')', '!]', ' ', 'a ', '<?php ', '?>', "<?php \\'", "<?php '", '<?php //', '<?php /*', '<?php <<<A\n'];
  const raiz = poner(path.join(base, 'hostil'), { 'js/caja.js': ['function vender(x) {', '  return x;', '}'], ...Object.fromEntries(TROZOS.map((t, i) => [`p${i}.${/^<\?/.test(t) ? 'php' : ['html', 'erb', 'hbs', 'cshtml'][i % 4]}`, `vender ${t.repeat(Math.ceil(N / t.length))}`])), 'mezcla.html': TROZOS.join(' vender ').repeat(300), 'b.html': `(${' '.repeat(4900)}mezcla ${'= '.repeat(1200)}mezcla.html\n`.repeat(20), '.git/HEAD': 'ref: refs/heads/main\n' });
  const tardo = cronometro();
  const x = quien(raiz, 'vender');
  usos({ funcion: 'mezcla.html', repo: raiz });
  const ms = tardo();
  caso(`Páginas de 60.000 letras hechas para colgarla: ${ms < 10000 ? 'no la cuelgan' : `${ms} ms`}`, ms < 10000 && !/^hay/.test(x), `${ms} ms · ${x.slice(0, 200)}`);
  if (process.env.RAIZ_TIEMPOS) console.log(`      ${ms} ms`);
}
fs.rmSync(base, { recursive: true, force: true });
console.log(`\n${ok} OK, ${mal} FALLA`);
process.exit(mal ? 1 : 0);
