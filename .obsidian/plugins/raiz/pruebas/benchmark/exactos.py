"""¿Quién llama a ESTA función, cuando hay varias con el mismo nombre? El juez es el compilador de cada lenguaje.

    npm install -g typescript       # TypeScript y JavaScript
    pip install jedi                # Python
    # Go y Java: basta con tener go (1.24 o más) y un JDK (17 o más)
    python exactos.py --repos <carpeta> [--graphify <ruta>] [--funciones 60] [--solo go,java] [--fallas 40] [--boveda otra/boveda.js] [--salida r.json]

<carpeta> tiene un repo por lenguaje: typescript, javascript, go, java y python (los baja repos.py). De cada uno se sortean funciones y métodos con al menos
una llamada, y el compilador (typescript, go/types, javac) o el analizador de los editores (jedi) dice a qué definición apunta cada una. Aquí sí importa el
tipo: caja.cobrar() y cuenta.cobrar() son dos. Lo que ni el compilador sabe (sin tipo, a través de una interfaz) no cuenta ni a favor ni en contra.
De cada herramienta se puntúa lo que da por seguro y, aparte, eso más lo que ofrece como posible. «Repetidas» son solo las que comparten nombre con otra.
Go baja las dependencias de cada repo para poder leerlo; lo demás no usa red. Sin IA.
"""
import argparse, collections, json, os, pathlib, random, re, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor

AQUI = pathlib.Path(__file__).resolve().parent
TS = ["node", str(AQUI / "jueces" / "ts.js")]
JUEZ = {"typescript": TS, "javascript": TS, "go": ["{tmp}/juez-go"], "java": ["java", str(AQUI / "jueces" / "Juez.java")], "python": [sys.executable, "-B", str(AQUI / "jueces" / "python.py")]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repos", required=True, type=pathlib.Path)
    ap.add_argument("--boveda", default=str(AQUI.parent.parent / "boveda.js"))
    ap.add_argument("--graphify")
    ap.add_argument("--funciones", type=int, default=60)
    ap.add_argument("--solo")
    ap.add_argument("--fallas", type=int, default=0)
    ap.add_argument("--salida")
    a = ap.parse_args()
    detalle = []
    lengs = [l for l in JUEZ if (a.repos / l).is_dir() and (not a.solo or l in a.solo.split(","))]
    with tempfile.TemporaryDirectory() as tmp:
        tmp = os.path.realpath(tmp)
        env = {k: v for k, v in os.environ.items() if k != "JAVA_TOOL_OPTIONS"}
        globales = subprocess.run([shutil.which("npm") or "npm", "root", "-g"], capture_output=True, text=True).stdout.strip()
        env.update({"RAIZ_BOVEDA_DATOS": tmp + "/datos", "RAIZ_VAULT": tmp + "/vault", "NODE_PATH": os.pathsep.join(filter(None, [globales, env.get("NODE_PATH")])), "PYTHONHASHSEED": "0"})  # jedi cambia de respuesta con otro orden
        for d in ("datos", "vault"):
            os.mkdir(f"{tmp}/{d}")
        if "go" in lengs:
            subprocess.run(["go", "build", "-o", f"{tmp}/juez-go", "."], cwd=AQUI / "jueces" / "go", env=env)

        def uno(leng):
            raiz = pathlib.Path(tmp) / leng
            shutil.copytree(a.repos / leng, raiz, ignore=shutil.ignore_patterns(".git", "node_modules", "graphify-out"), symlinks=True)
            juez = [x.replace("{tmp}", tmp) for x in JUEZ[leng]]
            if not shutil.which(juez[0]):
                return leng, None, f"falta {juez[0]}"
            r = subprocess.run([*juez, str(raiz)], env=env, capture_output=True, text=True, encoding="utf8")
            if r.returncode or not r.stdout.strip():
                return leng, None, r.stderr[-2000:]
            defs = json.loads(r.stdout)
            leidos, inciertas = None, {}
            if isinstance(defs, dict):
                leidos = set(defs["leidos"])
                for f, l, l0, n in defs["inciertas"]:
                    inciertas.setdefault((f, l), set()).add(n)
                defs = defs["defs"]
            veces = collections.Counter((d["archivo"], d["clase"], d["nombre"]) for d in defs)
            unir = lambda xs: {(f, l): l0 for f, l, l0 in xs}
            # Sobrecargas en la misma clase no tienen una sola respuesta; más de 60 llamadas alargan la prueba
            aptas = [d for d in defs if veces[(d["archivo"], d["clase"], d["nombre"])] == 1 and len(unir(d["llamadas"])) <= 60 and len(d["nombre"]) > 1]
            aptas.sort(key=lambda d: (d["archivo"], d["linea"]))
            elegidas = random.Random(11).sample(aptas, min(a.funciones, len(aptas)))
            subprocess.run(["git", "init", "-q", str(raiz)], check=True)
            with open(raiz / ".git" / "info" / "exclude", "a") as x:
                x.write("graphify-out/\n")
            ref = lambda d: (d["clase"] + "." if d["clase"] else "") + d["nombre"]
            guion = "const b=require(process.argv[1]);for(const f of JSON.parse(process.argv[3]))console.log(JSON.stringify(b.usos({funcion:f,repo:process.argv[2],presupuesto_tokens:3000})))"
            r = subprocess.run(["node", "-e", guion, os.path.abspath(a.boveda), str(raiz), json.dumps([f"{d['archivo']}#{ref(d)}" for d in elegidas])], env=env, capture_output=True, text=True, encoding="utf8")
            if r.returncode:
                raise SystemExit(r.stderr)
            mira = {"java": (".java",), "go": (".go",), "python": (".py", ".pyi")}.get(leng, (".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".mts", ".cts"))  # lo que ese compilador no lee no se juzga
            hallar = lambda t, re_: {(m[0], int(m[1])) for m in re.findall(re_, t, re.M) if (m[0] in leidos if leidos else m[0].endswith(mira))}
            res = {"boveda": []}
            for s in map(json.loads, r.stdout.splitlines()):
                a1, _, b1 = s.partition("Posibles (")
                res["boveda"].append((hallar(a1.split("La nombran sin")[0], r"^- (.+?):(\d+)"), hallar(b1, r"^- (.+?):(\d+)"), len(s) // 4))
            if a.graphify:
                correr = lambda *c: subprocess.run([a.graphify, *c], cwd=raiz, env=env, capture_output=True, text=True, encoding="utf8", timeout=900).stdout
                correr("update", ".")

                def graphify(d):
                    mejor = None
                    for como in dict.fromkeys([ref(d), d["nombre"], f"{d['archivo']}:{ref(d)}", f"{d['archivo']}:{d['nombre']}"]):
                        s = correr("callers", como)
                        if not s or re.match(r"ambiguous|not found|Usage", s):
                            continue
                        a1, _, b1 = s.partition("rg found")
                        linea = r"^\s*(\S.*?\.\w+):(\d+)"
                        x = (hallar(a1, linea), hallar(b1, linea), len(s) // 4)
                        if x[0]:
                            return x
                        mejor = mejor or x
                    return mejor or (set(), set(), len(s) // 4)

                res["graphify"] = list(ThreadPoolExecutor(4).map(graphify, elegidas))
            out = []
            for i, d in enumerate(elegidas):
                si, duda = unir(d["llamadas"]), unir(d["dudosas"])
                # express() cuando el compilador no sabe qué es express: no cuenta a favor ni en contra de decir que es createApplication
                duda.update({x: x[1] for v in res.values() for x in v[i][0] | v[i][1] if x not in si and inciertas.get(x, set()) - {d["nombre"]}})
                empieza = {(f, l0): (f, l) for x in (duda, si) for (f, l), l0 in x.items()}  # también vale la línea donde empieza la llamada
                fijar = lambda xs: {x if x in si or x in duda else empieza.get(x, x) for x in xs}
                out.append({"lenguaje": leng, **{k: d[k] for k in ("archivo", "linea", "nombre", "clase", "repetida")}, "llamadas": sorted(si), "dudosas": sorted(set(duda) - set(si)), **{k: {"seguro": sorted(fijar(v[i][0])), "todo": sorted(fijar(v[i][0] | v[i][1])), "tokens": v[i][2]} for k, v in res.items()}})
            return leng, out, raiz

        for leng, out, extra in ThreadPoolExecutor(2).map(uno, lengs):
            if out is None:
                print(leng, "el juez falló:", extra)
                continue
            detalle += out
            for nombre, ds in ((leng, out), ("  repetidas", [d for d in out if d["repetida"]])):
                print(f"{nombre:12} {len(ds):3} funciones, {sum(len(d['llamadas']) for d in ds):4} llamadas · " + " · ".join(f"{h} {m}: {linea_de(ds, h, m)}" for h in (("boveda", "graphify") if a.graphify else ("boveda",)) for m in ("seguro", "todo")))
            if a.fallas:
                leer = lambda f, l: (extra / f).read_text(encoding="utf8", errors="replace").split("\n")[l - 1].strip()[:120]
                for d in out:
                    si, duda, seg, todo = (set(map(tuple, x)) for x in (d["llamadas"], d["dudosas"], d["boveda"]["seguro"], d["boveda"]["todo"]))
                    for titulo, xs in (("falta", si - todo), ("solo posible", (si & todo) - seg), ("SOBRA", seg - si - duda)):
                        for f, l in sorted(xs)[: a.fallas]:
                            print(f"      {titulo:12} {len(xs)} {d['archivo']}:{d['linea']} {d['clase']}.{d['nombre']} · {f}:{l} · {leer(f, l)}")
    for nombre, ds in (("TOTAL", detalle), ("repetidas", [d for d in detalle if d["repetida"]])):
        for h in ("boveda", "graphify") if a.graphify else ("boveda",):
            for m in ("seguro", "todo"):
                print(f"{nombre:10} {h:9} {m:6} {len(ds)} funciones, {sum(len(d['llamadas']) for d in ds)} llamadas · {linea_de(ds, h, m)}")
    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps(detalle, ensure_ascii=False), encoding="utf8")


def linea_de(ds, h, modo):
    vp = fp = fn = perfectas = 0
    for d in ds:
        si, duda, dijo = (set(map(tuple, x)) for x in (d["llamadas"], d["dudosas"], d[h][modo]))
        dijo -= duda
        vp, fp, fn = vp + len(si & dijo), fp + len(dijo - si), fn + len(si - dijo)
        perfectas += si == dijo
    return f"halla {100 * vp / max(1, vp + fn):.0f} %, acierta {100 * vp / max(1, vp + fp):.0f} %, perfectas {perfectas}/{len(ds)}, {sum(d[h]['tokens'] for d in ds) / max(1, len(ds)):.0f} tokens"


main()
