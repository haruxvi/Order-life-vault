"""¿Cómo llega esta función a aquella? boveda camino frente a graphify chain y graphify path.

    pip install graphifyy jedi
    python caminos.py --src src --graphify <ruta de graphify> [--pares 15] [--salida r.json]

Los pares se arman con jedi, sin ninguna de las dos herramientas: se parte de una función al azar y se sube por quien la llama
entre 2 y 4 veces. Así se sabe que el camino existe. Una respuesta vale si jedi confirma TODAS sus llamadas.
"""
import argparse, ast, json, os, pathlib, random, re, subprocess, tempfile
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

from usos import BOVEDA, OMITIR


class Repo:
    def __init__(self, raiz):
        import jedi

        self.raiz, self.defs, self.sitios = raiz, {}, {}
        self.jedi = jedi
        self.proyecto = jedi.Project(raiz, sys_path=[raiz], smart_sys_path=False)
        for f in sorted(pathlib.Path(raiz).rglob("*.py")):
            rel = f.relative_to(raiz).as_posix()

            def ver(n, dentro, dueno):
                for h in ast.iter_child_nodes(n):
                    d, q = dueno, dentro
                    if isinstance(h, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                        q = dentro + (h.name,)
                        if not isinstance(h, ast.ClassDef) and dueno is None:
                            d = (rel, h.lineno)
                            self.defs[d] = {"archivo": rel, "linea": h.lineno, "ref": ".".join(q), "nombre": h.name, "fin": h.end_lineno}
                    if isinstance(h, ast.Call):
                        g = h.func
                        c = (g.id, g.lineno, g.col_offset) if isinstance(g, ast.Name) else (g.attr, g.end_lineno, g.end_col_offset - 1) if isinstance(g, ast.Attribute) else None
                        if c and dueno:
                            self.sitios.setdefault(c[0], []).append((rel, c[1], c[2], dueno))
                    ver(h, q, d)

            ver(ast.parse(f.read_text(encoding="utf8")), (), None)

    def llaman(self, destino):
        """Funciones que llaman a `destino`, confirmadas por jedi. A un constructor se le llama con el nombre de su clase."""
        d = self.defs[destino]
        nombre = d["ref"].split(".")[-2] if d["nombre"] == "__init__" and "." in d["ref"] else d["nombre"]
        out = set()
        for rel, l, c, dueno in self.sitios.get(nombre, [])[:40]:
            try:
                for x in self.jedi.Script(path=f"{self.raiz}/{rel}", project=self.proyecto).goto(l, c, follow_imports=True):
                    if not x.module_path or not str(x.module_path).startswith(self.raiz):
                        continue
                    r = str(pathlib.Path(x.module_path).relative_to(self.raiz))
                    if (r, x.line) == destino or (x.type == "class" and d["nombre"] == "__init__" and r == d["archivo"] and x.line <= d["linea"] and x.name == nombre):
                        out.add(dueno)
            except Exception:
                pass
        return out


def elegir(a):
    raiz, n, semilla = a
    azar = random.Random(semilla)
    R = Repo(raiz)
    # Solo funciones cuyo nombre completo es único: si no, ninguna de las dos sabría de cuál se habla
    veces = {}
    for d in R.defs.values():
        veces[d["ref"]] = veces.get(d["ref"], 0) + 1
    unica = lambda k: veces[R.defs[k]["ref"]] == 1
    pares, todos = [], sorted(R.defs)
    azar.shuffle(todos)
    for b in todos:
        if len(pares) >= n:
            break
        if not unica(b):
            continue
        x, visto, saltos = b, {b}, 0
        for _ in range(azar.randint(2, 4)):
            sig = sorted(R.llaman(x) - visto)
            if not sig:
                break
            x = azar.choice(sig)
            visto.add(x)
            saltos += 1
        if saltos >= 2 and unica(x):
            pares.append({"desde": R.defs[x], "hasta": R.defs[b], "saltos": saltos})
    return pares


def vale(a):
    """¿Confirma jedi cada llamada de la cadena [(archivo, línea de la definición), …]?"""
    raiz, cadena, ini, fin = a
    if len(cadena) < 2:
        return False
    R = Repo(raiz)
    k = [R_def(R, *x) for x in cadena]
    if None in k or k[0] != ini or k[-1] != fin:
        return False
    return all(x in R.llaman(y) for x, y in zip(k, k[1:]))


def R_def(R, archivo, linea):
    return next(((a, l) for (a, l), d in R.defs.items() if a == archivo and (l == linea or l - 6 <= linea <= l)), None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--graphify", default="graphify")
    ap.add_argument("--pares", type=int, default=15)
    ap.add_argument("--salida")
    a = ap.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        tmp = os.path.realpath(tmp)
        env = {**os.environ, "RAIZ_BOVEDA_DATOS": tmp + "/datos", "RAIZ_VAULT": tmp + "/vault"}
        for d in ("datos", "vault"):
            os.mkdir(f"{tmp}/{d}")
        raices = []
        for origen in sorted(p for p in pathlib.Path(a.src).iterdir() if p.is_dir() and any(p.rglob("*.py"))):
            raiz = pathlib.Path(tmp) / origen.name
            for f in origen.rglob("*.py"):
                rel = f.relative_to(origen).as_posix()
                if not OMITIR.search(rel):
                    (raiz / rel).parent.mkdir(parents=True, exist_ok=True)
                    (raiz / rel).write_text(f.read_text(encoding="utf8"), encoding="utf8")
            raices.append(str(raiz))
        correr = lambda raiz, *c: subprocess.run(c, cwd=raiz, env=env, capture_output=True, text=True, encoding="utf8", timeout=300).stdout
        with ProcessPoolExecutor(6, max_tasks_per_child=1) as ex:
            grupos = list(ex.map(elegir, [(r, a.pares, 5) for r in raices]))
            list(ThreadPoolExecutor(4).map(lambda r: (correr(r, "node", str(BOVEDA), "usos", "x", "--repo", r), correr(r, a.graphify, "update", ".")), raices))
            casos = [(r, p) for r, ps in zip(raices, grupos) for p in ps]

            def preguntar(c):
                r, p = c
                x, y = p["desde"], p["hasta"]
                clave = lambda d: (d["archivo"], d["linea"])
                out = {}
                s = correr(r, "node", str(BOVEDA), "camino", f"{x['archivo']}#{x['ref']}", f"{y['archivo']}#{y['ref']}", "--repo", r)
                out["boveda"] = (s, [(m[0], int(m[1])) for m in re.findall(r"^(?:→ )?(\S+\.py):(\d+) ", s, re.M)])
                s = correr(r, a.graphify, "chain", x["ref"], y["ref"])
                if s.startswith("ambiguous"):
                    s = correr(r, a.graphify, "chain", f"{x['archivo']}:{x['ref']}", f"{y['archivo']}:{y['ref']}")
                out["graphify chain"] = (s, None)
                out["graphify path"] = (correr(r, a.graphify, "path", x["ref"], y["ref"]), None)
                return out

            res = list(ThreadPoolExecutor(6).map(preguntar, casos))
            veredicto = list(ex.map(vale, [(c[0], x["boveda"][1], (c[1]["desde"]["archivo"], c[1]["desde"]["linea"]), (c[1]["hasta"]["archivo"], c[1]["hasta"]["linea"])) for c, x in zip(casos, res)]))
        detalle = [{"repo": pathlib.Path(c[0]).name, **c[1], "boveda": {"texto": x["boveda"][0].replace(tmp, ""), "vale": v}, **{k: {"texto": x[k][0].replace(tmp, "")} for k in ("graphify chain", "graphify path")}} for c, x, v in zip(casos, res, veredicto)]
    n = len(detalle) or 1
    print(f"{len(detalle)} pares con un camino de llamadas confirmado")
    print(f"  boveda camino    camino confirmado entero {sum(d['boveda']['vale'] for d in detalle)} · {sum(len(d['boveda']['texto']) for d in detalle) / 4 / n:.0f} tokens")
    for k in ("graphify chain", "graphify path"):
        hay = [d for d in detalle if not re.match(r"no |ambiguous|not found|No ", d[k]["texto"]) and d[k]["texto"].strip()]
        solo = [d for d in hay if k.endswith("chain") or not re.search(r"--(?!calls)\w+ \[|<--", d[k]["texto"])]
        print(f"  {k:16} dio un camino {len(hay)}, hecho solo de llamadas {len(solo)} · {sum(len(d[k]['texto']) for d in detalle) / 4 / n:.0f} tokens")
    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps(detalle, ensure_ascii=False, indent=1), encoding="utf8")


if __name__ == "__main__":
    main()
