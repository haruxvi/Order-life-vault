"""Claude Code de verdad, en el mismo repo: solo, con boveda conectada y con Graphify instalado. ¿Acierta? ¿Cuánto cuesta?

    python claude_codigo.py --repo src/py-werkzeug --graphify <ruta> --en en.json --es es.json --usos usos.json --caminos caminos.json [--salida r.json]

GASTA TOKENS: 72 sesiones cortas (unos US$ 0,20) con Haiku. Las preguntas y sus respuestas salen de las otras pruebas (graphify.py, usos.py, caminos.py),
elegidas al azar con semilla fija. Con --ajenos bancos/tienda.json se agrega "llena": boveda con unos 1.000 recuerdos de otro tema en la memoria del
proyecto y las mismas preguntas de código, para medir cuánto estorban. Las correcciones no las hace un modelo: la función pedida, la lista exacta de llamadas según jedi,
o un camino en el que jedi confirma cada llamada. Cada herramienta se instala como dicen sus instrucciones.
"""
import argparse, datetime, json, os, pathlib, random, re, shutil, subprocess, tempfile
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

from caminos import vale
from usos import BOVEDA, OMITIR

FORMATO = ' Termina tu respuesta con un bloque JSON en una sola línea: {"lugares":[["ruta/archivo.py",línea], …]}.'


def main():
    ap = argparse.ArgumentParser()
    for x in ("repo", "graphify", "en", "es", "usos", "caminos"):
        ap.add_argument(f"--{x}", required=True)
    ap.add_argument("--cada", type=int, default=8)
    ap.add_argument("--modelo", default="haiku")
    ap.add_argument("--semilla", type=int, default=34)
    ap.add_argument("--salida")
    ap.add_argument("--brazos", default="solo,boveda,graphify")
    ap.add_argument("--ajenos")
    a = ap.parse_args()
    BRAZOS = a.brazos.split(",") + (["llena"] if a.ajenos else [])
    repo = pathlib.Path(a.repo).resolve()
    azar = random.Random(a.semilla)
    leer = lambda f: json.loads(pathlib.Path(f).read_text(encoding="utf8"))
    mio = lambda xs: [x for x in xs if x["repo"] == repo.name]
    casos = []
    es = mio(leer(a.es)["detalle"])
    for c in azar.sample(es, a.cada):
        casos.append({"tipo": "hallar", "pregunta": f"¿Qué función hace esto? «{c['pregunta']}» Da la línea donde se define." + FORMATO, "ok": [c["archivo"], c["desde"], c["hasta"]]})
    for u in azar.sample([u for u in mio(leer(a.usos)) if len(u["llamadas"]) > 1 and not u["dudosas"]], a.cada):
        n = (u["clase"] + "." if u["clase"] else "") + u["nombre"]
        casos.append({"tipo": "llamadas", "pregunta": f"¿Desde qué líneas se llama a {n}, definida en {u['archivo']}? Las quiero todas y solo las que llaman a esa." + FORMATO, "ok": u["llamadas"]})
    for c in azar.sample(mio(leer(a.caminos)), a.cada):
        x, y = c["desde"], c["hasta"]
        casos.append({"tipo": "camino", "pregunta": f"¿Por qué llamadas se llega de {x['ref']} ({x['archivo']}) a {y['ref']} ({y['archivo']})? En el JSON pon, en orden, la línea donde se DEFINE cada función de la cadena, con ambas incluidas." + FORMATO, "ok": [x, y]})
    with tempfile.TemporaryDirectory() as tmp:
        tmp = os.path.realpath(tmp)
        env = {**os.environ, "PATH": str(pathlib.Path(a.graphify).parent) + os.pathsep + os.environ["PATH"]}
        for b in BRAZOS:
            # Los mismos archivos con que se calcularon las respuestas (sin pruebas): si no, una llamada correcta contaría como error
            for f in repo.rglob("*.py"):
                rel = f.relative_to(repo).as_posix()
                if not OMITIR.search(rel):
                    d = pathlib.Path(tmp) / b / repo.name / rel
                    d.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy(f, d)
        dir_ = lambda b: f"{tmp}/{b}/{repo.name}"
        for b in BRAZOS:
            subprocess.run(["git", "init", "-q"], cwd=dir_(b))
        # Cada brazo con boveda tiene su propio vault
        env_ = lambda b: {**env, "RAIZ_BOVEDA_DATOS": f"{tmp}/datos-{b}"}
        for b in {"boveda", "llena"} & set(BRAZOS):
            vault = pathlib.Path(tmp) / f"vault-{b}"
            plugin = vault / ".obsidian/plugins/raiz"
            for d in (plugin, vault / "14 Proyectos", vault / "13 Wiki", pathlib.Path(tmp) / f"datos-{b}"):
                d.mkdir(parents=True)
            for f in (BOVEDA, os.path.join(os.path.dirname(BOVEDA), "significado.bin")):
                shutil.copy(f, plugin)
            subprocess.run(["node", str(plugin / "boveda.js"), "conectar", dir_(b), "--proyecto", "Repo"], cwd=vault, env=env_(b), capture_output=True)
        if a.ajenos:
            b = leer(a.ajenos)
            memoria = pathlib.Path(tmp) / "vault-llena/15 Agentes/Memoria/memoria.jsonl"
            memoria.parent.mkdir(parents=True, exist_ok=True)
            hoy = datetime.datetime.now(datetime.timezone.utc)
            memoria.write_text("".join(json.dumps({"id": f"m-{i:08x}", "ts": (hoy - datetime.timedelta(hours=8 * i)).isoformat(), "tipo": "decision", "proyecto": "Repo", "texto": t, "etiquetas": []}, ensure_ascii=False) + "\n"
                                       for i, t in enumerate([*(c["decision"] for c in b["casos"]), *(r[0] for r in b["ruido"])])), encoding="utf8")
        if "graphify" in BRAZOS:
          subprocess.run([a.graphify, "update", "."], cwd=dir_("graphify"), env=env, capture_output=True)
          subprocess.run([a.graphify, "install", "--project", "--platform", "claude"], cwd=dir_("graphify"), env=env, capture_output=True)
        permiso = ["Read", "Grep", "Glob", "Bash(node .raiz/boveda.cjs:*)", "Bash(graphify:*)", "Bash(grep:*)", "Bash(rg:*)", "Bash(sed -n:*)", "Bash(cat:*)", "Bash(ls:*)", "Bash(head:*)"]

        def sesion(x):
            b, c = x
            p = subprocess.run(["claude", "-p", "--model", a.modelo, "--output-format", "json", "--setting-sources", "project,local", "--strict-mcp-config", "--no-session-persistence", "--tools", "Read,Grep,Glob,Bash,Skill", "--allowedTools", *permiso, "Skill"], input=c["pregunta"], cwd=dir_(b), env=env_(b), capture_output=True, text=True, encoding="utf8", timeout=400)
            j = json.loads(p.stdout)
            m = re.findall(r'\{"lugares".*\}', j.get("result") or "")
            try:
                lug = [(re.sub(r"^.*/" + re.escape(repo.name) + "/", "", str(f)).removeprefix("./"), int(l)) for f, l in json.loads(m[-1])["lugares"]]
            except (IndexError, ValueError, TypeError, KeyError):
                lug = []
            if c["tipo"] == "hallar":
                f, d, h = c["ok"]
                ok = any(x == f and d <= l <= h for x, l in lug[:1])
            elif c["tipo"] == "llamadas":
                ok = set(lug) == set(map(tuple, c["ok"]))
            else:
                ok = None  # lo decide jedi al final, en procesos aparte: no admite hilos
            u = j["usage"]
            return {"brazo": b, **c, "bien": ok, "usd": j["total_cost_usd"], "turnos": j["num_turns"], "tokens": u["input_tokens"] + u["cache_read_input_tokens"] + u["cache_creation_input_tokens"] + u["output_tokens"], "lugares": lug}

        res = list(ThreadPoolExecutor(6).map(sesion, [(b, c) for c in casos for b in BRAZOS]))
        caminos = [r for r in res if r["tipo"] == "camino"]
        with ProcessPoolExecutor(6, max_tasks_per_child=1) as ex:
            for r, ok in zip(caminos, ex.map(vale, [(dir_(BRAZOS[0]), r["lugares"], *[(z["archivo"], z["linea"]) for z in r["ok"]]) for r in caminos])):
                r["bien"] = ok
    for b in BRAZOS:
        xs = [r for r in res if r["brazo"] == b]
        por = " · ".join(f"{t} {sum(r['bien'] for r in xs if r['tipo'] == t)}/{a.cada}" for t in ("hallar", "llamadas", "camino"))
        print(f"{b:9} acierta {sum(r['bien'] for r in xs)}/{len(xs)} ({por}) · {sum(r['turnos'] for r in xs) / len(xs):.1f} turnos · {sum(r['tokens'] for r in xs) / len(xs):.0f} tokens leídos · US$ {sum(r['usd'] for r in xs):.3f} en total")
    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf8")


if __name__ == "__main__":
    main()
