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


DECLARA = {
    ".go": r"^func\s*(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*[(\[]",
    ".java": r"^\s*(?:(?:public|protected|private|static|final|abstract|synchronized|default|native)\s+)*(?:<[^>]+>\s*)?[\w<>\[\],.? ]+\s+([a-z]\w*)\s*\(",
    ".js": r"^\s*(?:export\s+(?:default\s+)?)?(?:static\s+)?(?:async\s+)?(?:function\*?\s+([\w$]+)\s*\(|(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:function|\()|[\w$.]+\.([\w$]+)\s*=\s*(?:async\s+)?function|([\w$]+)\s*\([^;]*\)\s*\{)",
}


def casos_comentados(txt, rel, ext):
    """Go, Java y JavaScript: borra todos los comentarios de línea completa y saca un caso de cada función documentada."""
    lineas, casos, i = txt.split("\n"), [], 0
    while i < len(lineas):
        t = lineas[i].strip()
        if not (t.startswith("/*") or t.startswith("//")):
            i += 1
            continue
        j = i
        if t.startswith("/*"):
            while j < len(lineas) - 1 and "*/" not in lineas[j]:
                j += 1
        else:
            while j + 1 < len(lineas) and lineas[j + 1].strip().startswith("//"):
                j += 1
        doc = lineas[i : j + 1]
        if lineas[j].strip().endswith("*/") or t.startswith("//"):
            for k in range(i, j + 1):
                lineas[k] = ""
        d = j + 1
        while d < len(lineas) and lineas[d].strip().startswith("@"):
            d += 1
        m = re.match(DECLARA[ext], lineas[d]) if d < len(lineas) else None
        nombre = next((g for g in m.groups() if g), None) if m else None
        if nombre and nombre not in ("if", "for", "while", "switch", "return", "constructor") and (ext == ".go" or doc[0].strip().startswith("/**")):
            frase = " ".join(re.sub(r"^\s*(/\*+|\*+/?|//)\s?|\*/\s*$", "", x).strip() for x in doc)
            frase = re.sub(r"\{@\w+\s+([^}]*)\}", r"\1", frase.split(" @")[0])
            frase = re.sub(r"\s+", " ", re.sub(r"<[^>]+>|[`*]", " ", frase)).strip()
            frase = re.split(r"(?<=\.)\s", frase)[0]
            frase = re.sub(rf"^{re.escape(nombre)}\s+(is\s+)?", "", frase)  # en Go la frase empieza con el nombre: sería regalarlo
            if not frase.startswith("@") and 5 <= len(frase.split()) <= 30 and not re.search(rf"\b{re.escape(nombre)}\b", frase):
                casos.append({"pregunta": frase, "archivo": rel, "nombre": nombre, "desde": i + 1, "hasta": d + 2})
        i = j + 1
    return "\n".join(lineas), casos


def preparar(origen, destino, cuantas, azar):
    casos = []
    for f in sorted(x for x in origen.rglob("*") if x.suffix in DECLARA and x.is_file()):
        rel = f.relative_to(origen).as_posix()
        if re.search(r"(^|/)(tests?|testing|examples?|dist|bin|node_modules)(/|_|\.)|_test\.go$|\.min\.", rel):
            continue
        limpio, nuevos = casos_comentados(f.read_text(encoding="utf8", errors="replace"), rel, f.suffix)
        (destino / rel).parent.mkdir(parents=True, exist_ok=True)
        (destino / rel).write_text(limpio, encoding="utf8")
        casos += nuevos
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


def lugares_boveda(salida):
    """`- ruta:línea función`, o la ruta sola y debajo sus funciones: `  línea función`."""
    out, ruta = [], None
    for l in salida.split("\n"):
        if m := re.match(r"- (\S+?)(?::(\d+))?(?: |$)", l):
            ruta = m[1]
            out += [(ruta, int(m[2]))] if m[2] else []
        elif ruta and (m := re.match(r"  (\d+) ", l)):
            out.append((ruta, int(m[1])))
    return out


def lugares_graphify(salida):
    return [(m[0], int(m[1])) for m in re.findall(r"src=(\S+) loc=L(\d+)", salida)]


def juzgar(salida, caso, sacar):
    lugares = sacar(salida)
    puesto = next((i + 1 for i, (a, l) in enumerate(lugares) if a == caso["archivo"] and caso["desde"] <= l <= caso["hasta"]), None)
    return {"funcion": puesto is not None, "puesto": puesto, "archivo": any(a == caso["archivo"] for a, _ in lugares), "tokens": len(salida) // 4}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--graphify", default="graphify")
    ap.add_argument("--preguntas", type=int, default=40)
    ap.add_argument("--presupuesto", type=int, default=600)
    ap.add_argument("--traduccion", help="JSON {pregunta: traducción}: se pregunta con la traducción")
    ap.add_argument("--solo-preguntas", help="escribe las preguntas en este archivo y termina")
    ap.add_argument("--boveda", default=BOVEDA, type=os.path.abspath, help="otra versión de boveda.js")
    ap.add_argument("--sin-graphify", action="store_true")
    ap.add_argument("--salida")
    a = ap.parse_args()
    azar = random.Random(7)
    total = {"boveda": []} if a.sin_graphify else {"boveda": [], "graphify": []}
    detalle = []
    otra = json.loads(pathlib.Path(a.traduccion).read_text(encoding="utf8")) if a.traduccion else {}
    listado = []
    with tempfile.TemporaryDirectory() as tmp:
        env = {**os.environ, "RAIZ_BOVEDA_DATOS": tmp + "/datos", "RAIZ_VAULT": tmp + "/vault"}
        for d in ("datos", "vault"):
            os.mkdir(f"{tmp}/{d}")
        for origen in sorted(p for p in pathlib.Path(a.src).iterdir() if p.is_dir()):
            repo = pathlib.Path(tmp) / origen.name
            casos = preparar(origen, repo, a.preguntas, azar)
            listado += [c["pregunta"] for c in casos]
            if a.solo_preguntas:
                continue
            for c in casos:
                c["pregunta"] = otra.get(c["pregunta"], c["pregunta"])
            subprocess.run(["git", "init", "-q"], cwd=repo)
            correr = lambda *c: subprocess.run(c, cwd=repo, env=env, capture_output=True, text=True, encoding="utf8", timeout=300).stdout
            herramientas = {
                "boveda": (lambda q: correr("node", a.boveda, "contexto", q, "--alcance", "codigo", "--repo", str(repo), "--presupuesto", str(a.presupuesto)), lugares_boveda),
                "graphify": (lambda q: correr(a.graphify, "query", q, "--budget", str(a.presupuesto)), lugares_graphify),
            }
            t0 = time.time()
            herramientas["boveda"][0]("warm up")
            t1 = time.time()
            # Sin el grafo de Graphify a la vista cuando responde boveda: cada una con lo suyo
            res = {"boveda": list(ThreadPoolExecutor(6).map(lambda c: juzgar(herramientas["boveda"][0](c["pregunta"]), c, herramientas["boveda"][1]), casos))}
            t2 = t3 = time.time()
            if not a.sin_graphify:
              correr(a.graphify, "update", ".")
              t3 = time.time()
              res["graphify"] = list(ThreadPoolExecutor(6).map(lambda c: juzgar(herramientas["graphify"][0](c["pregunta"]), c, herramientas["graphify"][1]), casos))
            print(f"\n{origen.name}: {len(casos)} preguntas · primer mapa: boveda {t1 - t0:.1f} s, graphify {t3 - t2:.1f} s")
            for h, xs in res.items():
                total[h] += xs
                resumen(h, xs)
            detalle += [{**c, "repo": origen.name, **{h: xs[i] for h, xs in res.items()}} for i, c in enumerate(casos)]
    if a.solo_preguntas:
        return pathlib.Path(a.solo_preguntas).write_text(json.dumps(listado, ensure_ascii=False, indent=0), encoding="utf8")
    print(f"\nTOTAL: {len(detalle)} preguntas, hasta {a.presupuesto} tokens por respuesta")
    for h, xs in total.items():
        resumen(h, xs)
    if not a.sin_graphify:
        solo = lambda x, y: sum(d[x]["funcion"] and not d[y]["funcion"] for d in detalle)
        print(f"  solo la encontró boveda: {solo('boveda', 'graphify')} · solo graphify: {solo('graphify', 'boveda')}")
    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps({"presupuesto": a.presupuesto, "detalle": detalle}, ensure_ascii=False, indent=1), encoding="utf8")


def resumen(h, xs):
    n = len(xs) or 1
    print(f"  {h:9} función correcta {sum(x['funcion'] for x in xs)}/{len(xs)} ({100 * sum(x['funcion'] for x in xs) / n:.0f} %) · en los 3 primeros {sum((x['puesto'] or 99) <= 3 for x in xs)} · archivo correcto {sum(x['archivo'] for x in xs)} · {sum(x['tokens'] for x in xs) / n:.0f} tokens")


if __name__ == "__main__":
    main()
