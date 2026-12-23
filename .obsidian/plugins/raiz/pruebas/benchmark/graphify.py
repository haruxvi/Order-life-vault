"""boveda frente a Graphify: ¿quién encuentra la función correcta, y con cuántos tokens?

    pip install graphifyy
    pip download --no-deps -d whl flask click rich sqlalchemy   # y descomprime cada .whl en src/<nombre>
    python graphify.py --src src --graphify <ruta de graphify> [--preguntas 40] [--presupuesto 600] [--salida r.json]

No usa ningún modelo ni gasta tokens. La respuesta correcta no la elige nadie: se toman funciones reales con documentación,
se borra TODA la documentación del código y se pregunta con la primera frase de la de cada una. Acierta quien devuelva esa función.
Mide una sola cosa: encontrar una función a partir de una descripción en inglés. Graphify hace más: comunidades, caminos,
PDF, imágenes y extracción con modelos, que aquí no se usan.
"""
import argparse, ast, json, os, pathlib, random, re, shutil, subprocess, tempfile, time
from concurrent.futures import ThreadPoolExecutor

AQUI = pathlib.Path(__file__).resolve()
BOVEDA = AQUI.parents[2] / "boveda.js"


def funciones(arbol, dentro=()):
    for n in ast.iter_child_nodes(arbol):
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            if not isinstance(n, ast.ClassDef):
                yield n, dentro + (n.name,)
            if isinstance(n, ast.ClassDef):
                yield from funciones(n, dentro + (n.name,))


def sin_documentacion(txt):
    """Vacía los textos de documentación sin mover ninguna línea."""
    lineas = txt.split("\n")
    for n in ast.walk(ast.parse(txt)):
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Module)) and ast.get_docstring(n):
            e = n.body[0]
            sang = " " * e.col_offset
            for i in range(e.lineno - 1, e.end_lineno):
                lineas[i] = ""
            lineas[e.lineno - 1] = sang + "pass"
    return "\n".join(lineas)


def preparar(origen, destino, cuantas, azar):
    casos = []
    for f in sorted(origen.rglob("*.py")):
        rel = f.relative_to(origen).as_posix()
        if re.search(r"(^|/)(tests?|testing|examples?)(/|_|\.)", rel) or ".dist-info" in rel:
            continue
        txt = f.read_text(encoding="utf8")
        try:
            arbol = ast.parse(txt)
            limpio = sin_documentacion(txt)
            ast.parse(limpio)
        except SyntaxError:
            continue
        (destino / rel).parent.mkdir(parents=True, exist_ok=True)
        (destino / rel).write_text(limpio, encoding="utf8")
        for n, ruta in funciones(arbol):
            frase = re.sub(r"[`*:]+|\s+", " ", (ast.get_docstring(n) or "").split("\n\n")[0]).strip()
            frase = re.split(r"(?<=\.)\s", frase)[0]
            if n.name.startswith("_") or not 5 <= len(frase.split()) <= 30:
                continue
            casos.append({"pregunta": frase, "archivo": rel, "nombre": ruta[-1], "desde": min([n.lineno] + [d.lineno for d in n.decorator_list]), "hasta": n.body[0].lineno})
    # Una frase repetida en varias funciones no tiene una sola respuesta
    veces = {}
    for c in casos:
        veces[c["pregunta"]] = veces.get(c["pregunta"], 0) + 1
    casos = [c for c in casos if veces[c["pregunta"]] == 1]
    return azar.sample(casos, min(cuantas, len(casos)))


def juzgar(salida, caso, patron):
    lugares = [(m.group(1), int(m.group(2))) for m in re.finditer(patron, salida, re.M)]
    puesto = next((i + 1 for i, (a, l) in enumerate(lugares) if a == caso["archivo"] and caso["desde"] <= l <= caso["hasta"]), None)
    return {"funcion": puesto is not None, "puesto": puesto, "archivo": any(a == caso["archivo"] for a, _ in lugares), "tokens": len(salida) // 4}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--graphify", default="graphify")
    ap.add_argument("--preguntas", type=int, default=40)
    ap.add_argument("--presupuesto", type=int, default=600)
    ap.add_argument("--salida")
    a = ap.parse_args()
    azar = random.Random(7)
    total = {"boveda": [], "graphify": []}
    detalle = []
    with tempfile.TemporaryDirectory() as tmp:
        env = {**os.environ, "RAIZ_BOVEDA_DATOS": tmp + "/datos", "RAIZ_VAULT": tmp + "/vault"}
        for d in ("datos", "vault"):
            os.mkdir(f"{tmp}/{d}")
        for origen in sorted(p for p in pathlib.Path(a.src).iterdir() if p.is_dir()):
            repo = pathlib.Path(tmp) / origen.name
            casos = preparar(origen, repo, a.preguntas, azar)
            correr = lambda *c: subprocess.run(c, cwd=repo, env=env, capture_output=True, text=True, encoding="utf8", timeout=300).stdout
            herramientas = {
                "boveda": (lambda q: correr("node", str(BOVEDA), "contexto", q, "--alcance", "codigo", "--repo", str(repo), "--presupuesto", str(a.presupuesto)), r"^- (.+?):(\d+)"),
                "graphify": (lambda q: correr(a.graphify, "query", q, "--budget", str(a.presupuesto)), r"src=(\S+) loc=L(\d+)"),
            }
            t0 = time.time()
            herramientas["boveda"][0]("warm up")
            t1 = time.time()
            # Sin el grafo de Graphify a la vista cuando responde boveda: cada una con lo suyo
            res = {"boveda": list(ThreadPoolExecutor(6).map(lambda c: juzgar(herramientas["boveda"][0](c["pregunta"]), c, herramientas["boveda"][1]), casos))}
            t2 = time.time()
            correr(a.graphify, "update", ".")
            t3 = time.time()
            res["graphify"] = list(ThreadPoolExecutor(6).map(lambda c: juzgar(herramientas["graphify"][0](c["pregunta"]), c, herramientas["graphify"][1]), casos))
            print(f"\n{origen.name}: {len(casos)} preguntas · primer mapa: boveda {t1 - t0:.1f} s, graphify {t3 - t2:.1f} s")
            for h, xs in res.items():
                total[h] += xs
                resumen(h, xs)
            detalle += [{**c, "repo": origen.name, "boveda": x, "graphify": y} for c, x, y in zip(casos, res["boveda"], res["graphify"])]
    print(f"\nTOTAL: {len(detalle)} preguntas, hasta {a.presupuesto} tokens por respuesta")
    for h, xs in total.items():
        resumen(h, xs)
    solo = lambda x, y: sum(d[x]["funcion"] and not d[y]["funcion"] for d in detalle)
    print(f"  solo la encontró boveda: {solo('boveda', 'graphify')} · solo graphify: {solo('graphify', 'boveda')}")
    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps({"presupuesto": a.presupuesto, "detalle": detalle}, ensure_ascii=False, indent=1), encoding="utf8")


def resumen(h, xs):
    n = len(xs) or 1
    print(f"  {h:9} función correcta {sum(x['funcion'] for x in xs)}/{len(xs)} ({100 * sum(x['funcion'] for x in xs) / n:.0f} %) · en los 3 primeros {sum((x['puesto'] or 99) <= 3 for x in xs)} · archivo correcto {sum(x['archivo'] for x in xs)} · {sum(x['tokens'] for x in xs) / n:.0f} tokens")


if __name__ == "__main__":
    main()
