"""Cómo se hizo significado.bin, el diccionario de significado de boveda (no hace falta correrlo para usarla).

    pip install numpy safetensors tokenizers pyarrow
    python significado.py <carpeta del modelo> <carpeta de textos> ../../significado.bin

En la carpeta del modelo: model.safetensors y tokenizer.json de https://huggingface.co/minishlab/potion-multilingual-128M (licencia MIT).
En la de textos, de dónde sale qué palabras se usan más en español y en inglés:
    sub-es.txt, sub-en.txt         github.com/hermitdave/FrequencyWords, content/2018/<idioma>/<idioma>_full.txt (CC BY-SA 4.0; subtítulos)
    wiki-es.parquet                huggingface.co/datasets/wikimedia/wikipedia, 20231101.es/train-00003-of-00013 (CC BY-SA; Wikipedia)
    wiki-en.parquet                el mismo, 20231101.en/train-00002-of-00041
    oasst.parquet                  huggingface.co/datasets/OpenAssistant/oasst1, data/train-… (Apache 2.0; preguntas y respuestas de personas)

Toma las 40.000 palabras más usadas, les pone el vector que ya trae ese modelo (Model2Vec) y lo achica: de 256 a 128 números por
palabra (componentes principales) y de 32 a 4 bits cada uno. Queda en unos 3 MB. No entrena nada ni usa ningún dato tuyo.
Formato: "RSG1", cuántas palabras, cuántos números, largo de la lista (uint32), la lista separada por saltos de línea y los números.
"""
import collections, re, sys, unicodedata
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pyarrow.parquet as pq
from safetensors.numpy import load_file
from tokenizers import Tokenizer

PALABRAS, DIM = 40000, 128
CANDIDATAS = {"es": 80000, "en": 60000}


def contar(trabajo):
    archivo, grupo, idioma = trabajo
    t = pq.ParquetFile(archivo).read_row_group(grupo, columns=["text"] + (["lang"] if idioma else [])).to_pydict()
    c = collections.Counter()
    for i, x in enumerate(t["text"]):
        if not idioma or t["lang"][i] == idioma:
            c.update(re.findall(r"[^\W\d_]+", x.lower()))
    return c


def frecuencias(textos, idioma, ex):
    """Qué parte de cada fuente es cada palabra, en promedio: así ninguna fuente manda por ser más grande."""
    subtitulos = collections.Counter()
    for l in open(f"{textos}/sub-{idioma}.txt", encoding="utf8"):
        w, n = l.rsplit(" ", 1)
        subtitulos[w.lower()] += int(n)
    de = lambda archivo, x=None: sum(ex.map(contar, [(archivo, g, x) for g in range(pq.ParquetFile(archivo).num_row_groups)]), collections.Counter())
    fuentes = [subtitulos, de(f"{textos}/wiki-{idioma}.parquet"), de(f"{textos}/oasst.parquet", idioma)]
    f = collections.defaultdict(float)
    for c in fuentes:
        total = c.total()
        for w, n in c.items():
            f[w] += n / total / len(fuentes)
        print(idioma, f"{total:,} palabras, {len(c):,} distintas", flush=True)
    return sorted(f.items(), key=lambda x: (-x[1], x[0]))


def main():
    modelo, textos, salida = sys.argv[1:4]
    trozos = Tokenizer.from_file(f"{modelo}/tokenizer.json")
    E = load_file(f"{modelo}/model.safetensors")["embeddings"]
    sin_tilde = lambda w: "".join(c for c in unicodedata.normalize("NFD", w) if unicodedata.category(c) != "Mn").lower()
    vec, peso = {}, {}
    with ProcessPoolExecutor(3) as ex:
        for idioma, cuantas in CANDIDATAS.items():
            for w, f in frecuencias(textos, idioma, ex)[:cuantas]:
                k = sin_tilde(w)
                ids = trozos.encode(w, add_special_tokens=False).ids if re.fullmatch("[a-z]{2,}", k) else []
                v = E[ids].sum(0).astype(np.float64) if ids else np.zeros(1)
                n = np.linalg.norm(v)
                if n < 1e-6:
                    continue
                vec[k] = vec.get(k, 0) + f * v / n
                peso[k] = peso.get(k, 0) + f
    claves = sorted(vec, key=lambda k: (-peso[k], k))
    X = np.stack([vec[k] / np.linalg.norm(vec[k]) for k in claves])
    _, U = np.linalg.eigh(X.T @ X)
    X = (X @ U[:, ::-1][:, :DIM])[:PALABRAS]
    claves = claves[:PALABRAS]
    q = np.clip(np.round(X * 7 / np.quantile(np.abs(X), 0.995, axis=1, keepdims=True)), -7, 7).astype(np.int8) + 8
    lista = "\n".join(claves).encode()
    with open(salida, "wb") as f:
        f.write(b"RSG1" + np.array([len(claves), DIM, len(lista)], "<u4").tobytes() + lista + ((q[:, 0::2] << 4) | q[:, 1::2]).astype(np.uint8).tobytes())
    print(len(claves), "palabras,", round((16 + len(lista) + len(claves) * DIM / 2) / 1e6, 2), "MB")


if __name__ == "__main__":
    main()
