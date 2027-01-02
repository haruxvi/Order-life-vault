"""PDF escaneados: ¿se encuentra después lo que dice una hoja que solo es una foto? Sin IA ni red.

    python escaneados.py --xquad xquad.es.json [--cada 3] [--boveda otra/boveda.js] [--salida r.json]

Necesita Pillow y numpy, y en Linux o Mac los programas con que boveda lee las fotos (tesseract con español y pdftoppm). Tarda unos 3 minutos.

`xquad.es.json` es una lista con las filas de google/xquad (xquad.es) en Hugging Face: párrafos de Wikipedia traducidos a mano, y preguntas con su
respuesta. Cada 5 párrafos son un documento. El mismo texto se guarda de dos formas, en dos vaults: como PDF escaneado (hojas a 200 puntos por
pulgada, torcidas, borrosas, con ruido y en JPEG: ninguna letra es texto) y como .txt, que es lo mejor que se podría conseguir.
boveda lee una vez los escaneados con `transcribir` y después a los dos se les hacen las mismas preguntas con `buscar`.
Acierta si la respuesta exacta viene en lo que devuelve.
"""
import argparse, json, os, pathlib, random, re, subprocess, tempfile, textwrap, time, unicodedata
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BOVEDA = str(pathlib.Path(__file__).resolve().parents[2] / "boveda.js")
# (letra, tamaño): la primera que exista de cada fila
LETRAS = [
    [("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", 33), ("C:/Windows/Fonts/georgia.ttf", 33), ("/Library/Fonts/Georgia.ttf", 33)],
    [("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 33), ("C:/Windows/Fonts/verdana.ttf", 33), ("/Library/Fonts/Verdana.ttf", 33)],
    [("/usr/share/fonts/truetype/freefont/FreeSerif.ttf", 38), ("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", 33), ("C:/Windows/Fonts/times.ttf", 38), ("/Library/Fonts/Times New Roman.ttf", 38)],
]
llano = lambda t: re.sub(r"[\W_]+", " ", "".join(c for c in unicodedata.normalize("NFD", str(t)) if not unicodedata.combining(c)).lower()).strip()


def escanear(x):
    """El texto, como sale de un escáner corriente: un PDF en que cada hoja es una foto."""
    n, parrafos, destino = x
    azar, ruido = random.Random(n), np.random.default_rng(n)
    letra = ImageFont.truetype(*next(z for z in LETRAS[n % 3] if os.path.exists(z[0])))
    ancho, alto, por_hoja = 1654, 2339, 44
    caben = int((ancho - 300) / letra.getlength("abcdefghijklmnopqrstuvwxyz ") * 27)
    lineas = [z for p in parrafos for z in [*textwrap.wrap(p, caben), ""]]
    hojas = []
    for i in range(0, len(lineas), por_hoja):
        im = Image.new("L", (ancho, alto), azar.randint(236, 250))
        lapiz = ImageDraw.Draw(im)
        for k, z in enumerate(lineas[i:i + por_hoja]):
            lapiz.text((150, 160 + k * 46), z, font=letra, fill=azar.randint(20, 60))
        im = im.rotate(azar.uniform(-0.9, 0.9), resample=Image.BICUBIC, fillcolor=240).filter(ImageFilter.GaussianBlur(azar.uniform(0.5, 1.0)))
        foto = np.asarray(im, dtype=np.float32) + ruido.normal(0, azar.uniform(5, 12), (alto, ancho))
        hojas.append(Image.fromarray(np.clip(foto, 0, 255).astype("uint8")))
    hojas[0].save(destino, save_all=True, append_images=hojas[1:], resolution=200, quality=60)
    return len(hojas)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--xquad", required=True)
    ap.add_argument("--cada", type=int, default=3)
    ap.add_argument("--boveda", default=BOVEDA)
    ap.add_argument("--salida")
    a = ap.parse_args()
    filas = json.loads(pathlib.Path(a.xquad).read_text(encoding="utf8"))
    textos = list(dict.fromkeys(f["context"].replace("\ufeff", "") for f in filas))
    documentos = [textos[i:i + 5] for i in range(0, len(textos), 5)]
    de = {t: f"Documento {i // 5 + 1}" for i, t in enumerate(textos)}
    with tempfile.TemporaryDirectory() as tmp:
        vaults = {v: pathlib.Path(tmp) / v for v in ("escaneado", "texto")}
        for v in vaults.values():
            for d in (".obsidian", ".datos", "11 Biblioteca"):
                (v / d).mkdir(parents=True)
        for i, d in enumerate(documentos):
            (vaults["texto"] / f"11 Biblioteca/Documento {i + 1}.txt").write_text("\n".join(d), encoding="utf8")
        with ProcessPoolExecutor(4) as ex:
            hojas = sum(ex.map(escanear, [(i, d, str(vaults["escaneado"] / f"11 Biblioteca/Documento {i + 1}.pdf")) for i, d in enumerate(documentos)]))

        def boveda(v, *args, sesion="x"):
            env = {**os.environ, "RAIZ_VAULT": str(vaults[v]), "RAIZ_BOVEDA_DATOS": str(vaults[v] / ".datos"), "CLAUDE_CODE_SESSION_ID": sesion}
            return subprocess.run(["node", os.path.abspath(a.boveda), *args], cwd=vaults[v], env=env, capture_output=True, text=True, encoding="utf8").stdout

        t = time.time()
        with ThreadPoolExecutor(4) as ex:
            leidos = list(ex.map(lambda i: boveda("escaneado", "transcribir", f"Documento {i + 1}.pdf"), range(len(documentos))))
        tarda = time.time() - t
        preguntas = filas[::a.cada]
        res = {}
        for v in vaults:
            boveda(v, "buscar", "hola")  # arma el índice una vez

            def pregunta(f):
                o = boveda(v, "buscar", f["question"], sesion=f["id"])  # cada una, una conversación nueva: en la misma, una nota ya consultada llega entera
                bloques = re.split(r"^■ ", o, flags=re.M)[1:]
                r = f" {llano(f['answers']['text'][0])} "
                suyo = de[f["context"].replace("\ufeff", "")]
                return {"id": f["id"], "documento": any(re.search(rf"{suyo}\b", b.split("\n")[0]) for b in bloques), "primero": bool(bloques) and r in f" {llano(bloques[0])} ", "alguno": r in f" {llano(o)} ", "tokens": len(o) / 4}

            with ThreadPoolExecutor(4) as ex:
                res[v] = list(ex.map(pregunta, preguntas))
    print(f"{len(documentos)} documentos, {hojas} hojas leídas en {tarda:.0f} s ({sum('hoja' in x or 'página' in x for x in leidos)} bien)")
    for v, xs in res.items():
        por = lambda k: f"{100 * sum(x[k] for x in xs) / len(xs):.1f} %"
        print(f"{v:9} · {len(xs)} preguntas · la respuesta en el primer resultado {por('primero')} · en alguno {por('alguno')} · el documento correcto {por('documento')} · {sum(x['tokens'] for x in xs) / len(xs):.0f} tokens")
    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps({"hojas": hojas, "segundos": round(tarda), **res}, ensure_ascii=False), encoding="utf8")


if __name__ == "__main__":
    main()
