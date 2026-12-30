// Juez de Go: go/types dice a qué definición apunta cada llamada.
//
//	go run . <carpeta>
package main

import (
	"encoding/json"
	"go/ast"
	"go/token"
	"go/types"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/tools/go/packages"
)

type sitio [3]any

type def struct {
	Archivo  string  `json:"archivo"`
	Linea    int     `json:"linea"`
	Nombre   string  `json:"nombre"`
	Clase    string  `json:"clase"`
	Llamadas []sitio `json:"llamadas"`
	Dudosas  []sitio `json:"dudosas"`
	Repetida bool    `json:"repetida"`
	fn       *types.Func
}

// receptor es el nombre del tipo de un método.
func receptor(fn *types.Func) string {
	r := fn.Origin().Type().(*types.Signature).Recv()
	if r == nil {
		return ""
	}
	t := r.Type()
	if p, ok := t.(*types.Pointer); ok {
		t = p.Elem()
	}
	if n, ok := t.(*types.Named); ok {
		return n.Obj().Name()
	}
	return ""
}

func main() {
	raiz, _ := filepath.Abs(os.Args[1])
	raiz, _ = filepath.EvalSymlinks(raiz)
	var modulos []string
	filepath.Walk(raiz, func(p string, i os.FileInfo, e error) error {
		if e == nil && i.Name() == "go.mod" && !strings.Contains(p, "/vendor/") {
			modulos = append(modulos, filepath.Dir(p))
		}
		return nil
	})
	defs := map[string]*def{} // archivo:línea → definición
	porNombre := map[string][]*def{}
	type uso struct {
		nombre string
		donde  sitio
		obj    types.Object
		clave  string
	}
	var usos []uso
	vistos := map[string]bool{}
	leidos := map[string]bool{}
	porPaquete := map[string]*def{} // un módulo de ejemplos usa la copia publicada de este mismo paquete
	for _, m := range modulos {
		patrones := []string{"./..."}
		// go ignora las carpetas que empiezan con _, y ahí suelen estar los ejemplos
		if xs, err := os.ReadDir(m); err == nil {
			for _, x := range xs {
				if x.IsDir() && strings.HasPrefix(x.Name(), "_") {
					patrones = append(patrones, "./"+x.Name()+"/...")
				}
			}
		}
		fset := token.NewFileSet()
		ps, err := packages.Load(&packages.Config{Dir: m, Fset: fset, Tests: true, Env: append(os.Environ(), "GOFLAGS=-mod=mod"), Mode: packages.NeedName | packages.NeedFiles | packages.NeedSyntax | packages.NeedTypes | packages.NeedTypesInfo | packages.NeedImports | packages.NeedDeps}, patrones...)
		if err != nil {
			continue
		}
		rel := func(p token.Pos) (string, int) {
			x := fset.Position(p)
			r, err := filepath.Rel(raiz, x.Filename)
			if err != nil || strings.HasPrefix(r, "..") {
				return "", x.Line
			}
			return filepath.ToSlash(r), x.Line
		}
		for _, p := range ps {
			if p.TypesInfo == nil {
				continue
			}
			for _, f := range p.Syntax {
				if a, _ := rel(f.Pos()); a != "" {
					leidos[a] = true
				}
				ast.Inspect(f, func(n ast.Node) bool {
					if d, ok := n.(*ast.FuncDecl); ok && d.Name.Name != "_" {
						a, l := rel(d.Name.Pos())
						k := a + ":" + string(rune(l))
						if a != "" && defs[k] == nil {
							x := &def{Archivo: a, Linea: l, Nombre: d.Name.Name}
							if d.Recv != nil && len(d.Recv.List) > 0 {
								t := d.Recv.List[0].Type
								for {
									if s, ok := t.(*ast.StarExpr); ok {
										t = s.X
									} else if i, ok := t.(*ast.IndexExpr); ok {
										t = i.X
									} else if i, ok := t.(*ast.IndexListExpr); ok {
										t = i.X
									} else {
										break
									}
								}
								if i, ok := t.(*ast.Ident); ok {
									x.Clase = i.Name
								}
							}
							x.fn, _ = p.TypesInfo.Defs[d.Name].(*types.Func)
							if x.fn != nil && x.fn.Pkg() != nil {
								porPaquete[x.fn.Pkg().Path()+"|"+x.Clase+"|"+x.Nombre] = x
							}
							defs[k] = x
							porNombre[x.Nombre] = append(porNombre[x.Nombre], x)
						}
					}
					c, ok := n.(*ast.CallExpr)
					if !ok {
						return true
					}
					fun := ast.Unparen(c.Fun)
					if i, ok := fun.(*ast.IndexExpr); ok {
						fun = i.X
					} else if i, ok := fun.(*ast.IndexListExpr); ok {
						fun = i.X
					}
					var id *ast.Ident
					switch x := fun.(type) {
					case *ast.Ident:
						id = x
					case *ast.SelectorExpr:
						id = x.Sel
					}
					if id == nil {
						return true
					}
					a, l := rel(id.Pos())
					_, l0 := rel(c.Pos())
					if a == "" {
						return true
					}
					marca := a + "|" + id.Name + "|" + string(rune(l)) + "|" + string(rune(fset.Position(id.Pos()).Column))
					if vistos[marca] {
						return true
					}
					vistos[marca] = true
					u := uso{nombre: id.Name, donde: sitio{a, l, l0}, obj: p.TypesInfo.Uses[id]}
					if fn, ok := u.obj.(*types.Func); ok {
						b, m := rel(fn.Origin().Pos())
						if b != "" {
							u.clave = b + ":" + string(rune(m))
						} else {
							u.clave = "fuera"
							if fn.Pkg() != nil {
								u.clave = fn.Pkg().Path() + "|" + receptor(fn) + "|" + fn.Name()
							}
						}
					}
					usos = append(usos, u)
					return true
				})
			}
		}
	}
	for _, u := range usos {
		suya := defs[u.clave]
		if suya == nil {
			suya = porPaquete[u.clave]
		}
		if suya != nil {
			suya.Llamadas = append(suya.Llamadas, u.donde)
		}
		for _, d := range porNombre[u.nombre] {
			if d == suya {
				continue
			}
			duda := u.obj == nil
			if fn, ok := u.obj.(*types.Func); ok && !duda {
				// A través de una interfaz puede acabar en cualquiera que la cumpla
				if r := fn.Type().(*types.Signature).Recv(); r != nil && types.IsInterface(r.Type()) && d.Clase != "" {
					duda = true
				}
			} else if !ok {
				duda = true // un campo o una variable con ese nombre: puede llevarla dentro
			}
			if duda {
				d.Dudosas = append(d.Dudosas, u.donde)
			}
		}
	}
	out := []*def{}
	for _, d := range defs {
		d.Repetida = len(porNombre[d.Nombre]) > 1
		if len(d.Llamadas) > 0 {
			if d.Dudosas == nil {
				d.Dudosas = []sitio{}
			}
			out = append(out, d)
		}
	}
	ls := []string{}
	for a := range leidos {
		ls = append(ls, a)
	}
	json.NewEncoder(os.Stdout).Encode(map[string]any{"defs": out, "leidos": ls, "inciertas": []sitio{}})
}
