"""¿Quién llama a esta función? boveda frente a Graphify, con un juez que no es ninguna de las dos.

    pip install graphifyy jedi
    python usos.py --src src --graphify <ruta de graphify> [--funciones 40] [--salida r.json]

El juez es jedi, el analizador de Python que usan los editores: para cada función elegida al azar, resuelve a qué definición
apunta cada llamada con ese nombre. Las que jedi no sabe resolver no cuentan ni a favor ni en contra.
De cada herramienta se puntúa lo que da por seguro y, aparte, eso más lo que ofrece como posible.
"""
import argparse, ast, json, os, pathlib, random, re, subprocess, tempfile
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

BOVEDA = pathlib.Path(__file__).resolve().parents[2] / "boveda.js"
OMITIR = re.compile(r"(^|/)(tests?|testing|examples?)(/|_|\.)|\.dist-info")


def juez(raiz):
    """jedi con una caché para cada proceso, al lado del repo: en una compartida, a veces lee un archivo que otro está escribiendo y pierde una llamada."""
    import jedi

    jedi.settings.cache_directory = os.path.join(os.path.dirname(raiz), f"jedi-{os.getpid()}")
    return jedi


def verdad(a):
    """(seguras, dudosas) de una función, según jedi."""
    raiz, archivos, arrobas, f = a
    jedi = juez(raiz)
    proyecto = jedi.Project(raiz, sys_path=[raiz], smart_sys_path=False)
    si, duda = set(), {tuple(x) for x in arrobas}  # @decorador llama a la función, pero no se escribe como una llamada: ni a favor ni en contra
    for rel, sitios in archivos.items():
        guion = jedi.Script(path=f"{raiz}/{rel}", project=proyecto)
        for l, c in sitios:
            try:
                ds = guion.goto(l, c, follow_imports=True)
            except Exception:
                ds = []
            donde = {(str(pathlib.Path(d.module_path).relative_to(raiz)) if d.module_path and str(d.module_path).startswith(raiz) else "", d.line) for d in ds}
            if (f["archivo"], f["linea"]) in donde:
                si.add((rel, l))
            elif not donde or all(not x for x, _ in donde):
                duda.add((rel, l))
    return si, duda


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--graphify", default="graphify")
    ap.add_argument("--funciones", type=int, default=40)
    ap.add_argument("--salida")
    a = ap.parse_args()
    azar = random.Random(11)
    detalle = []
    with tempfile.TemporaryDirectory() as tmp:
        tmp = os.path.realpath(tmp)
        env = {**os.environ, "RAIZ_BOVEDA_DATOS": tmp + "/datos", "RAIZ_VAULT": tmp + "/vault"}
        for d in ("datos", "vault"):
            os.mkdir(f"{tmp}/{d}")
        for origen in sorted(p for p in pathlib.Path(a.src).iterdir() if p.is_dir() and any(p.rglob("*.py"))):
            raiz = pathlib.Path(tmp) / origen.name
            defs, sitios, arrobas = [], {}, {}
            for f in sorted(origen.rglob("*.py")):
                rel = f.relative_to(origen).as_posix()
                if OMITIR.search(rel):
                    continue
                txt = f.read_text(encoding="utf8")
                (raiz / rel).parent.mkdir(parents=True, exist_ok=True)
                (raiz / rel).write_text(txt, encoding="utf8")
                arbol = ast.parse(txt)

                def ver(n, clase):
                    for h in ast.iter_child_nodes(n):
                        if isinstance(h, (ast.FunctionDef, ast.AsyncFunctionDef)) and isinstance(n, (ast.Module, ast.ClassDef)):
                            defs.append({"archivo": rel, "linea": h.lineno, "nombre": h.name, "clase": clase})
                        for x in getattr(h, "decorator_list", []):
                            if isinstance(x, (ast.Name, ast.Attribute)):
                                arrobas.setdefault(x.id if isinstance(x, ast.Name) else x.attr, []).append((rel, x.lineno))
                        if isinstance(h, ast.Call):
                            g = h.func
                            if isinstance(g, ast.Name):
                                sitios.setdefault(g.id, {}).setdefault(rel, []).append((g.lineno, g.col_offset))
                            elif isinstance(g, ast.Attribute):
                                sitios.setdefault(g.attr, {}).setdefault(rel, []).append((g.end_lineno, g.end_col_offset - 1))
                        ver(h, h.name if isinstance(h, ast.ClassDef) else clase if not isinstance(h, (ast.FunctionDef, ast.AsyncFunctionDef)) else "")

                ver(arbol, "")
            # Dos definiciones iguales en la misma clase (sobrecargas) no tienen una sola respuesta; más de 60 llamadas alargan la prueba
            veces = {}
            for d in defs:
                k = (d["archivo"], d["clase"], d["nombre"])
                veces[k] = veces.get(k, 0) + 1
            aptas = [d for d in defs if not d["nombre"].startswith("__") and veces[(d["archivo"], d["clase"], d["nombre"])] == 1 and 1 <= sum(map(len, sitios.get(d["nombre"], {}).values())) <= 60]
            elegidas = azar.sample(aptas, min(a.funciones, len(aptas)))
            with ProcessPoolExecutor(6) as ex:
                verdades = list(ex.map(verdad, [(str(raiz), sitios[d["nombre"]], arrobas.get(d["nombre"], []), d) for d in elegidas]))
            correr = lambda *c: subprocess.run(c, cwd=raiz, env=env, capture_output=True, text=True, encoding="utf8", timeout=300).stdout
            correr("node", str(BOVEDA), "usos", "x", "--repo", str(raiz))
            correr("git", "init", "-q")
            ref = lambda d: (d["clase"] + "." if d["clase"] else "") + d["nombre"]

            def boveda(d):
                s = correr("node", str(BOVEDA), "usos", f"{d['archivo']}#{ref(d)}", "--repo", str(raiz), "--presupuesto", "3000")
                a1, _, b1 = s.partition("Posibles (")
                hallar = lambda t: {(m[0], int(m[1])) for m in re.findall(r"^- (.+?):(\d+)", t, re.M)}
                a1 = a1.split("La nombran sin")[0]  # nombrarla no es llamarla
                return hallar(a1), hallar(a1) | hallar(b1), len(s) // 4

            def graphify(d):
                s = correr(a.graphify, "callers", ref(d))
                if s.startswith("ambiguous"):
                    s = correr(a.graphify, "callers", f"{d['archivo']}:{ref(d)}")
                if s.startswith("ambiguous"):
                    return set(), set(), len(s) // 4
                a1, _, b1 = s.partition("rg found")
                hallar = lambda t: {(m[0], int(m[1])) for m in re.findall(r"^\s*(\S+?\.py):(\d+)", t, re.M)}
                return hallar(a1), hallar(a1) | hallar(b1), len(s) // 4

            res = {"boveda": list(ThreadPoolExecutor(6).map(boveda, elegidas))}
            correr(a.graphify, "update", ".")
            res["graphify"] = list(ThreadPoolExecutor(6).map(graphify, elegidas))
            for i, d in enumerate(elegidas):
                si, duda = verdades[i]
                if not si:
                    continue
                detalle.append({**d, "repo": origen.name, "llamadas": sorted(si), "dudosas": sorted(duda), **{h: {"seguro": sorted(res[h][i][0]), "todo": sorted(res[h][i][1]), "tokens": res[h][i][2]} for h in res}})
            print(f"\n{origen.name}: {sum(d['repo'] == origen.name for d in detalle)} funciones con llamadas comprobadas")
            resumen([d for d in detalle if d["repo"] == origen.name])
    print(f"\nTOTAL: {len(detalle)} funciones, {sum(len(d['llamadas']) for d in detalle)} llamadas")
    resumen(detalle)
    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps(detalle, ensure_ascii=False), encoding="utf8")


def resumen(ds):
    for h in ("boveda", "graphify"):
        for modo in ("seguro", "todo"):
            vp = fp = fn = perfectas = 0
            for d in ds:
                si, duda, dijo = (set(map(tuple, x)) for x in (d["llamadas"], d["dudosas"], d[h][modo]))
                dijo -= duda
                vp += len(si & dijo)
                fp += len(dijo - si)
                fn += len(si - dijo)
                perfectas += si == dijo
            p, r = vp / (vp + fp or 1), vp / (vp + fn or 1)
            print(f"  {h:9} {modo:6} halla {100 * r:.0f} % de las llamadas · acierta {100 * p:.0f} % de lo que dice · F1 {100 * 2 * p * r / (p + r or 1):.0f} · respuesta perfecta {perfectas}/{len(ds)} · {sum(d[h]['tokens'] for d in ds) / (len(ds) or 1):.0f} tokens")


if __name__ == "__main__":
    main()
