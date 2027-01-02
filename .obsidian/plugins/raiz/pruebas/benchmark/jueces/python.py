"""Juez de Python: jedi, el analizador que usan los editores, dice a qué definición apunta cada llamada.

    python python.py <carpeta>
"""
import ast, json, os, pathlib, re, sys, tempfile
from concurrent.futures import ProcessPoolExecutor


def resolver(a):
    import jedi

    aparte, raiz, rel, sitios = a
    jedi.settings.cache_directory = f"{aparte}/{os.getpid()}"  # una caché para cada proceso: en una compartida, a veces lee un archivo que otro está escribiendo
    guion = jedi.Script(path=f"{raiz}/{rel}", project=jedi.Project(raiz, sys_path=[raiz, raiz + "/src"], smart_sys_path=False))
    out = []
    for nombre, l, c, l0, llama in sitios:
        try:
            ds = guion.goto(l, c, follow_imports=True)
        except Exception:
            ds = []
        out.append((nombre, [rel, l, l0], llama, [(str(d.module_path)[len(raiz) + 1:] if d.module_path and str(d.module_path).startswith(raiz + "/") else "", d.line or 0) for d in ds]))
    return out


def main():
    raiz = os.path.realpath(sys.argv[1])
    defs, trabajo, arrobas, propiedades = {}, [], {}, set()
    for f in sorted(pathlib.Path(raiz).rglob("*.py")):
        rel = f.relative_to(raiz).as_posix()
        if re.search(r"(^|/)(vendor|build|dist|\.git)/", rel) or f.stat().st_size > 300000:
            continue
        try:
            arbol = ast.parse(f.read_text(encoding="utf8"))
        except (SyntaxError, UnicodeDecodeError):
            continue
        sitios = []

        def ver(n, clase, ancestros):
            for h in ast.iter_child_nodes(n):
                if isinstance(h, (ast.FunctionDef, ast.AsyncFunctionDef)) and isinstance(n, (ast.Module, ast.ClassDef)):
                    defs[(rel, h.lineno)] = {"archivo": rel, "linea": h.lineno, "nombre": h.name, "clase": clase, "llamadas": [], "dudosas": []}
                    if any("property" in ast.unparse(x) for x in h.decorator_list):
                        propiedades.add(h.name)
                for x in getattr(h, "decorator_list", []):
                    if isinstance(x, (ast.Name, ast.Attribute)):
                        arrobas.setdefault(x.id if isinstance(x, ast.Name) else x.attr, []).append([rel, x.lineno, x.lineno])
                if isinstance(h, ast.Call):
                    g = h.func
                    if isinstance(g, ast.Name):
                        sitios.append((g.id, g.lineno, g.col_offset, h.lineno, True))
                    elif isinstance(g, ast.Attribute):
                        sitios.append((g.attr, g.end_lineno, g.end_col_offset - 1, h.lineno, True))
                if isinstance(h, ast.Attribute) and not (isinstance(n, ast.Call) and n.func is h):
                    sitios.append((h.attr, h.end_lineno, h.end_col_offset - 1, h.lineno, False))
                ver(h, h.name if isinstance(h, ast.ClassDef) else clase if not isinstance(h, (ast.FunctionDef, ast.AsyncFunctionDef)) else "", None)

        ver(arbol, "", None)
        trabajo.append([raiz, rel, sitios])
    nombres = {d["nombre"] for d in defs.values()}
    trabajo = [(r, f, [s for s in ss if s[0] in (nombres if s[4] else propiedades)]) for r, f, ss in trabajo]
    por = {}
    for d in defs.values():
        por.setdefault(d["nombre"], []).append(d)
        d["dudosas"] += arrobas.get(d["nombre"], [])  # @decorador llama a la función, pero no se escribe como una llamada
    with tempfile.TemporaryDirectory() as aparte, ProcessPoolExecutor(4) as ex:
        for lote in ex.map(resolver, [(aparte, *t) for t in trabajo if t[2]]):
            for nombre, aqui, llama, ds in lote:
                suyas = [defs[d] for d in ds if d in defs and defs[d]["nombre"] == nombre]  # un parámetro está en la misma línea que su función
                for d in suyas:
                    d["llamadas" if llama else "dudosas"].append(aqui)  # leer una propiedad la ejecuta, pero no se escribe como una llamada
                if not suyas and (not ds or all(not f for f, _ in ds)):
                    for d in por[nombre]:
                        d["dudosas"].append(aqui)
    print(json.dumps([{**d, "repetida": len(por[d["nombre"]]) > 1} for d in defs.values() if d["llamadas"] and not d["nombre"].startswith("__")]))


main()
