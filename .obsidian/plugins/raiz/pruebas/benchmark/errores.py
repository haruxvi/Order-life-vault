"""Un error reportado: ¿dónde se arregla? Reportes reales de SWE-bench Lite y los archivos y funciones que de verdad cambió el arreglo.

    python errores.py --lite lite.json --trabajo <carpeta> [--graphify <ruta>] [--semble <ruta>] [--boveda otra/boveda.js] [--salida r.json]
    python errores.py --lite lite.json --trabajo <carpeta> --claude solo,boveda,graphify --casos 72 [--graphify <ruta>] [--modelo haiku]

--lite: las 300 filas de https://huggingface.co/datasets/SWE-bench/SWE-bench_Lite en un JSON (una lista). La primera vez clona los repos.
Lo primero no usa IA. Con --claude GASTA de tu plan o de tu API: una sesión corta por caso y brazo, unos US$ 0,002 cada una con Haiku.
boveda se ajustó con astropy, xarray, pytest, matplotlib, seaborn, flask, requests y scikit-learn; por eso --repos vale, si no dices otra cosa,
django,sympy,sphinx,pylint, que no se miraron. El juez es el parche original: ni un modelo ni ninguna de las herramientas.
"""
import argparse, ast, json, os, pathlib, random, re, shutil, subprocess, time, warnings
from concurrent.futures import ThreadPoolExecutor

AQUI = pathlib.Path(__file__).resolve().parent
PLUGIN = AQUI.parent.parent
warnings.simplefilter("ignore", SyntaxWarning)  # el código viejo de esos repos trae escapes que hoy avisan


def corre(*a, **k):
    return subprocess.run([str(x) for x in a], capture_output=True, text=True, encoding="utf8", errors="replace", **k)


def funciones(texto):
    """[(primera línea, última, nombre completo)] de un archivo de Python."""
    out = []

    def ver(n, antes):
        for c in ast.iter_child_nodes(n):
            if isinstance(c, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                out.append((c.lineno, c.end_lineno, antes + c.name))
                ver(c, antes + c.name + ".")
            else:
                ver(c, antes)

    ver(ast.parse(texto), "")
    return out


def preparar(x, w):
    """Los .py del commit anterior al arreglo, y qué tocó el parche."""
    d = w / "casos" / x["instance_id"]
    if not d.exists():
        t = w / "casos" / (x["instance_id"] + ".t")
        t.mkdir(parents=True, exist_ok=True)
        tar = w / (x["instance_id"] + ".tar")
        git = ("git", f"--git-dir={w / 'repos' / x['repo'].split('/')[1]}.git")
        if corre(*git, "archive", "-o", tar, x["base_commit"]).returncode:
            corre(*git, "fetch", "-q", f"https://github.com/{x['repo']}.git", x["base_commit"])  # un commit que ya no está en ninguna rama
            if corre(*git, "archive", "-o", tar, x["base_commit"]).returncode:
                print(f"{x['instance_id']}: su commit no se puede traer; queda fuera")
                return None
        shutil.unpack_archive(tar, t, "tar")
        tar.unlink()
        for f in [f for f in t.rglob("*") if f.is_file() and f.suffix != ".py"]:
            f.unlink()
        t.rename(d)
    fun = set()
    for b in re.split(r"^diff --git ", x["patch"], flags=re.M)[1:]:
        a = re.search(r"^--- a/(.*)$", b, re.M)
        if not a or not (d / a[1]).exists():
            continue
        try:
            fs = funciones((d / a[1]).read_text(encoding="utf8", errors="replace"))
        except SyntaxError:
            continue
        for h in re.finditer(r"^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@.*\n((?:[ +\-\\].*\n?|\n)*)", b, re.M):
            n = int(h[1])
            for l in h[2].split("\n"):
                if l[:1] in ("-", "+"):
                    dentro = [y for y in fs if y[0] <= n <= y[1]]
                    if dentro:
                        fun.add(a[1] + "#" + max(dentro)[2])
                if l[:1] != "+":
                    n += 1
    return {"id": x["instance_id"], "texto": x["problem_statement"], "archivos": re.findall(r"^\+\+\+ b/(.*)$", x["patch"], re.M), "funciones": sorted(fun)}


BUSCA = """const b=require(process.argv[1]),fs=require('fs');for(const c of JSON.parse(fs.readFileSync(process.argv[2]))){const t=Date.now();
const r=b.buscarCodigo(process.argv[3]+'/'+c.id,c.texto,40);console.log(JSON.stringify({id:c.id,archivos:[...new Set(r.map(x=>x.archivo))],funciones:r.map(x=>x.archivo+'#'+x.nombre),ms:Date.now()-t}))}"""


def con_boveda(a, casos):
    lista = a.trabajo / "casos.json"
    lista.write_text(json.dumps(casos), encoding="utf8")
    (a.trabajo / "vault/.obsidian").mkdir(parents=True, exist_ok=True)
    (a.trabajo / "datos").mkdir(exist_ok=True)
    r = corre("node", "-e", BUSCA, pathlib.Path(a.boveda).resolve(), lista, a.trabajo / "casos", env={**os.environ, "RAIZ_VAULT": str(a.trabajo / "vault"), "RAIZ_BOVEDA_DATOS": str(a.trabajo / "datos")})
    if r.returncode:
        raise SystemExit(r.stderr)
    return {j["id"]: j for j in map(json.loads, r.stdout.splitlines())}


def grafo(a, c):
    g = a.trabajo / "grafos" / c["id"]
    if not (g / "graphify-out/graph.json").exists():
        shutil.copytree(a.trabajo / "casos" / c["id"], g, dirs_exist_ok=True)
        corre(a.graphify, "update", g, "--no-cluster", cwd=g)
        shutil.rmtree(g / "graphify-out/cache", ignore_errors=True)
    return g


def rival(a, c, quien, consulta):
    """Los archivos en el orden en que los nombra, y cuántos tokens entrega."""
    if quien == "graphify":
        t = corre(a.graphify, "query", consulta, cwd=grafo(a, c)).stdout
        return list(dict.fromkeys(re.findall(r"src=(\S+?\.py)", t.split("\n", 1)[-1]))), len(t) // 4
    t = corre(a.semble, "search", consulta, a.trabajo / "casos" / c["id"], "-k", "20").stdout
    try:
        fs = [(r.get("chunk", r)).get("file_path", "") for r in json.loads(t)["results"]]
    except (ValueError, KeyError):
        fs = []
    return list(dict.fromkeys(re.sub(r"^.*?/casos/[^/]+/", "", f) for f in fs)), len(t) // 4


def puesto(xs, buenos):
    return min([xs.index(b) for b in buenos if b in xs], default=999)


def tabla(nombre, ps, ks, extra=""):
    print(f"{nombre:32} {' / '.join(str(sum(p < k for p in ps)) for k in ks)} de {len(ps)}{extra}")


def sin_ia(a, casos):
    b = con_boveda(a, casos)
    detalle = [{**c, "boveda": {"archivos": b[c["id"]]["archivos"][:10], "funciones": b[c["id"]]["funciones"][:20]}} for c in casos]
    print("Archivo correcto entre los primeros 1 / 3 / 5 / 10")
    tabla("boveda", [puesto(b[c["id"]]["archivos"], c["archivos"][:1]) for c in casos], (1, 3, 5, 10), f" · {sum(x['ms'] for x in b.values()) // len(b)} ms")
    for q in [q for q in ("graphify", "semble") if getattr(a, q)]:
        for modo, corta in (("título", lambda t: t.split("\n")[0][:300]), ("texto completo", lambda t: t[:6000])):
            with ThreadPoolExecutor(2) as ex:
                rs = list(ex.map(lambda c: rival(a, c, q, corta(c["texto"])), casos))
            for d, r in zip(detalle, rs):
                d[f"{q}, {modo}"] = r[0][:10]
            tabla(f"{q}, {modo}", [puesto(r[0], c["archivos"][:1]) for r, c in zip(rs, casos)], (1, 3, 5, 10), f" · {sum(r[1] for r in rs) // len(rs)} tokens")
    print("Función correcta entre las primeras 1 / 5 / 10 / 20")
    tabla("boveda", [puesto(b[c["id"]]["funciones"], c["funciones"]) for c in casos if c["funciones"]], (1, 5, 10, 20))
    return detalle


PIDE = "Nos reportaron este error. ¿En qué archivo y en qué función hay que hacer el arreglo? No lo arregles: solo dime dónde.\n\n%s\n\nTermina con una sola línea: LUGAR: ruta/archivo.py#función"
PERMISO = ["Read", "Grep", "Glob", "Skill", "Bash(node .raiz/boveda.cjs:*)", "Bash(graphify:*)", *[f"Bash({x}:*)" for x in ("grep", "rg", "sed -n", "cat", "ls", "head", "find", "wc")]]


def con_claude(a, casos):
    brazos = a.claude.split(",")
    env = {**os.environ, "RAIZ_BOVEDA_DATOS": str(a.trabajo / "datos-vivo")}
    if a.graphify:
        env["PATH"] = str(pathlib.Path(a.graphify).resolve().parent) + os.pathsep + env["PATH"]
    vault = a.trabajo / "vault-vivo"
    plugin = vault / ".obsidian/plugins/raiz"
    for d in (plugin, vault / "14 Proyectos", vault / "13 Wiki", a.trabajo / "datos-vivo"):
        d.mkdir(parents=True, exist_ok=True)
    for f in ("boveda.js", "significado.bin"):
        shutil.copy(pathlib.Path(a.boveda).resolve().parent / f, plugin)

    def uno(x):
        c, b = x
        d = a.trabajo / "vivo" / b / c["id"]
        if not d.exists():
            shutil.copytree(a.trabajo / "casos" / c["id"], d)
            corre("git", "init", "-q", cwd=d)
            if b == "boveda":
                corre("node", plugin / "boveda.js", "conectar", d, "--proyecto", c["id"].replace("__", "-"), cwd=vault, env=env)
                corre("node", ".raiz/boveda.cjs", "contexto", "nada", "--alcance", "codigo", cwd=d, env=env)  # el mapa se hace una vez, como el grafo
            if b == "graphify":
                shutil.copytree(grafo(a, c) / "graphify-out", d / "graphify-out")
                corre(a.graphify, "install", "--project", "--platform", "claude", cwd=d, env=env)
        t0 = time.time()
        p = corre("claude", "-p", "--model", a.modelo, "--output-format", "json", "--setting-sources", "project,local", "--strict-mcp-config", "--no-session-persistence", "--tools", "Read,Grep,Glob,Bash,Skill", "--allowedTools", *PERMISO, input=PIDE % c["texto"][:12000], cwd=d, env=env, timeout=600)
        j = json.loads(p.stdout)
        m = re.findall(r"LUGAR:\s*`?([^\s`#]+)(?:#`?([\w.]+))?", j.get("result") or "") or [("", "")]
        f = re.sub(r"^.*?/" + re.escape(c["id"]) + "/", "", m[-1][0]).removeprefix("./")
        u = j["usage"]
        return {"id": c["id"], "brazo": b, "archivo": f == c["archivos"][0], "funcion": f == c["archivos"][0] and m[-1][1].split(".")[-1] in [x.split("#")[1].split(".")[-1] for x in c["funciones"]], "usd": j["total_cost_usd"], "turnos": j["num_turns"], "leidos": u["input_tokens"] + u["cache_read_input_tokens"] + u["cache_creation_input_tokens"], "segundos": round(time.time() - t0, 1), "dijo": "#".join(m[-1])}

    with ThreadPoolExecutor(4) as ex:
        res = list(ex.map(uno, [(c, b) for c in casos for b in brazos]))
    con = {c["id"] for c in casos if c["funciones"]}
    base = {r["id"]: r["usd"] for r in res if r["brazo"] == brazos[0]}
    for b in brazos:
        xs = [r for r in res if r["brazo"] == b]
        dif = [r["usd"] - base[r["id"]] for r in xs]
        n, media = len(xs), sum(dif) / len(dif)
        error = 1.96 * (sum((v - media) ** 2 for v in dif) / max(1, n - 1)) ** 0.5 / n**0.5
        por = n / sum(base.values()) * 100
        print(f"{b:9} archivo {sum(r['archivo'] for r in xs)} de {n} · función {sum(r['funcion'] for r in xs)} de {len(con)} · {sum(r['turnos'] for r in xs) / n:.1f} turnos · {sum(r['leidos'] for r in xs) // n} tokens leídos · US$ {sum(r['usd'] for r in xs):.3f}" + (f" ({media * por:+.1f} % ± {error * por:.1f} contra {brazos[0]})" if b != brazos[0] else ""))
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lite", required=True)
    ap.add_argument("--trabajo", required=True, type=lambda x: pathlib.Path(x).resolve())
    ap.add_argument("--repos", default="django,sympy,sphinx,pylint")
    ap.add_argument("--boveda", default=str(PLUGIN / "boveda.js"))
    for x in ("graphify", "semble", "claude", "salida"):
        ap.add_argument(f"--{x}")
    ap.add_argument("--casos", type=int, default=0)
    ap.add_argument("--semilla", type=int, default=1)
    ap.add_argument("--modelo", default="haiku")
    a = ap.parse_args()
    filas = [x for x in json.loads(pathlib.Path(a.lite).read_text(encoding="utf8")) if x["repo"].split("/")[1] in a.repos.split(",")]
    if a.casos:
        filas = random.Random(a.semilla).sample(filas, a.casos)
    (a.trabajo / "repos").mkdir(parents=True, exist_ok=True)
    for r in sorted({x["repo"] for x in filas}):
        if not (a.trabajo / "repos" / (r.split("/")[1] + ".git")).exists():
            corre("git", "clone", "-q", "--bare", f"https://github.com/{r}.git", a.trabajo / "repos" / (r.split("/")[1] + ".git"))
    with ThreadPoolExecutor(4) as ex:
        casos = [c for c in ex.map(lambda x: preparar(x, a.trabajo), filas) if c]
    res = con_claude(a, casos) if a.claude else sin_ia(a, casos)
    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf8")


if __name__ == "__main__":
    main()
