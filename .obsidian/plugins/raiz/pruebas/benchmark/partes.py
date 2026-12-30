"""Las partes en que se divide una app, ¿coinciden con lo que de verdad cambia junto? Compara `partes` de boveda, las comunidades de
Graphify y las carpetas. El juez es la historia de git, que ninguna de las tres mira. No usa IA ni red.

    python partes.py --repo <repo con historia> --copia <los archivos de un commit> --commit <ese commit> [--grafo graphify-out/graph.json]

Dos archivos van juntos si cambiaron en el mismo commit (de 2 a 15 archivos, los últimos 4.000 antes de ese). La nota es la modularidad:
cuánto más caen en la misma parte de lo que caerían al azar. Castiga tanto las partes enormes como las diminutas. 0 es azar; 1, perfecto.
"""
import argparse, collections, json, pathlib, posixpath, re, subprocess

AQUI = pathlib.Path(__file__).resolve().parent
PRUEBA = re.compile(r"(^|[/_.-])(tests?|specs?|pruebas?|__tests__|examples?|docs)([/_.-]|$)", re.I)


def juntos(repo, commit, hay):
    t = subprocess.run(["git", "-C", repo, "log", "--no-merges", "-n", "4000", "--name-only", "--format=%x00", f"{commit}~1"], capture_output=True, text=True, check=True).stdout
    pares, usados = collections.Counter(), 0
    for c in t.split("\0")[1:]:
        fs = sorted({f for f in c.split("\n") if f in hay})
        if 2 <= len(fs) <= 15:
            usados += 1
            for i, a in enumerate(fs):
                for b in fs[i + 1 :]:
                    pares[a, b] += 1 / (len(fs) - 1)
    return pares, usados


def nota(pares, de):
    """Modularidad, y qué parte de lo que cambió junto quedó junto."""
    total = sum(pares.values())
    grado, dentro = collections.Counter(), 0
    for (a, b), w in pares.items():
        grado[de.get(a, a)] += w
        grado[de.get(b, b)] += w
        dentro += w * (de.get(a, a) == de.get(b, b))
    return dentro / total - sum((g / (2 * total)) ** 2 for g in grado.values()), dentro / total


def main():
    ap = argparse.ArgumentParser()
    for k in ("repo", "copia", "commit"):
        ap.add_argument(f"--{k}", required=True)
    ap.add_argument("--grafo")
    ap.add_argument("--boveda", default=str(AQUI / "../../boveda.js"))
    a = ap.parse_args()
    js = "const b=require(process.argv[1]);console.log(JSON.stringify(b.gruposCodigo(process.argv[2]).grupos))"
    grupos = json.loads(subprocess.run(["node", "-e", js, str(pathlib.Path(a.boveda).resolve()), a.copia], capture_output=True, text=True, check=True).stdout)
    modos = {"boveda": {f: i for i, g in enumerate(grupos) for f in g}}
    hay = {f for f in modos["boveda"] if not PRUEBA.search(f)}
    modos["carpetas"] = {f: posixpath.dirname(f) for f in hay}
    if a.grafo:
        voto = collections.defaultdict(collections.Counter)
        for n in json.load(open(a.grafo))["nodes"]:
            if n.get("source_file") and n.get("community") is not None:
                voto[n["source_file"]][n["community"]] += 1
        modos["graphify"] = {f: v.most_common(1)[0][0] for f, v in voto.items()}  # un archivo es de la comunidad donde está la mayoría de sus nodos
        hay &= set(modos["graphify"])
    pares, usados = juntos(a.repo, a.commit, hay)
    for m, de in modos.items():
        de = {f: de[f] for f in hay}
        q, j = nota(pares, de)
        print(json.dumps({"modo": m, "archivos": len(hay), "commits": usados, "partes": len(set(de.values())), "nota": round(q, 3), "quedan_juntos": round(j, 3)}))


if __name__ == "__main__":
    main()
