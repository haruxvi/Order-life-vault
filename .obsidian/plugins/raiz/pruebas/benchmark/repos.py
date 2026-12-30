"""Baja los repos públicos con que se mide el código, en el mismo commit, uno por lenguaje.

    python repos.py desarrollo <carpeta>            # con estos se escribió el motor
    python repos.py examen-1 <carpeta>              # se midieron una sola vez, sin haberlos mirado
    python repos.py examen-2 <carpeta> [--solo go,java]

La lista está en bancos/repos.json. Los de desarrollo no llevan commit: se bajaron en su última versión de diciembre de 2026.
"""
import argparse, json, pathlib, shutil, subprocess
from concurrent.futures import ThreadPoolExecutor

JUEGOS = json.loads((pathlib.Path(__file__).resolve().parent / "bancos" / "repos.json").read_text(encoding="utf8"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("juego", choices=JUEGOS)
    ap.add_argument("carpeta", type=pathlib.Path)
    ap.add_argument("--solo")
    a = ap.parse_args()

    def bajar(x):
        leng, (repo, *commit) = x
        d = a.carpeta / leng
        if d.exists():
            return f"{leng}: ya estaba"
        d.mkdir(parents=True)
        git = lambda *c: subprocess.run(["git", "-C", str(d), *c], check=True, capture_output=True, text=True)
        try:
            git("init", "-q")
            git("fetch", "-q", "--depth", "1", f"https://github.com/{repo}.git", *(commit or ["HEAD"]))
            git("checkout", "-q", "FETCH_HEAD")
        except subprocess.CalledProcessError as e:
            shutil.rmtree(d, ignore_errors=True)
            return f"{leng}: {repo} no se pudo bajar: {e.stderr.strip()[-200:]}"
        return f"{leng}: {repo} {git('rev-parse', 'HEAD').stdout[:12]}"

    lista = [(k, v) for k, v in JUEGOS[a.juego].items() if not a.solo or k in a.solo.split(",")]
    for linea in ThreadPoolExecutor(6).map(bajar, lista):
        print(linea)


main()
