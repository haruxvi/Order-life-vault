"""¿Quién llama a esta función?, en 35 lenguajes. boveda frente a Graphify, con tree-sitter de juez.

    pip install "tree-sitter-language-pack<1" tree-sitter
    pip install "graphifyy[sql,pascal,terraform,ocaml,r,erlang,solidity]"   # en otro entorno; sin los extras le faltan 7 lenguajes
    python llamadas.py --repos <carpeta> [--graphify <ruta>] [--funciones 30] [--solo c,rust] [--fallas] [--salida r.json]

<carpeta> es la misma de lenguajes.py: un repo por lenguaje. De cada uno se sortean funciones cuyo nombre no se repite en el repo,
así la respuesta no depende de adivinar tipos (eso lo mide usos.py, en Python y con un juez que sí los resuelve).
Una línea cuenta como llamada si el analizador ve ahí una llamada con ese nombre. Mencionarla sin llamarla (pasarla como valor, por
ejemplo) no cuenta ni a favor ni en contra. Decir una línea donde el nombre no aparece como código (un comentario, un texto, su propia
definición, un prototipo) es un error. De cada herramienta se puntúa lo que da por seguro y, aparte, eso más lo que ofrece como posible.
A Graphify se le pregunta por el nombre; si no lo conoce o hay varios, por archivo y nombre, y si no, como lo llama su propio grafo.
Sin IA ni red.
"""
import argparse, collections, json, os, pathlib, random, re, shutil, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor

from tree_sitter_language_pack import get_parser

from lenguajes import AQUI, L, esperadas, texto

# Los nodos que son una llamada, y dónde está el nombre de lo que se llama (sin campo: el primer hijo)
NODOS = {
    "bash": {"command": "name"},
    "powershell": {"command": "command_name", "invokation_expression": None},
    "java": {"method_invocation": "name"},
    "csharp": {"invocation_expression": "function"},
    "php": {"function_call_expression": "function", "member_call_expression": "name", "scoped_call_expression": "name", "nullsafe_member_call_expression": "name"},
    "perl": {"function_call_expression": "function", "ambiguous_function_call_expression": "function", "method_call_expression": "method"},
    "lua": {"function_call": "name"},
    "matlab": {"function_call": "name"},
    "fortran": {"call_expression": None, "subroutine_call": "subroutine"},
    "pascal": {"exprCall": "entity"},
    "python": {"call": "function"},
    "r": {"call": "function"},
    "ruby": {"call": "method"},
    "elixir": {"call": "target"},
    "erlang": {"call": "expr"},
    "haskell": {"apply": "function"},
    "ocaml": {"application_expression": "function"},
    "clojure": {"list_lit": None},
    "gdscript": {"call": None, "attribute_call": None},
    "objc": {"call_expression": "function", "message_expression": "method"},
    "rust": {"call_expression": "function", "macro_invocation": "macro"},
    "sql": {"invocation": None},
    "julia": {"call_expression": None, "broadcast_call_expression": None},
    "kotlin": {"call_expression": None},
    "swift": {"call_expression": None},
    "verilog": {"module_instantiation": None, "tf_call": None, "function_subroutine_call": None},
}
OTROS = {"call_expression": "function"}
AJENOS = re.compile(r"argument|type_arg|^type$|template_arg|comment|value_arguments|call_suffix|lambda|function_expression|arrow_function|parenthesized|^block$|do_block|_literal$")
NO_ES_CODIGO = re.compile(r"comment|string|heredoc|char|^text$|raw_text|doc")
# Los nombres de todos los días y los de las bibliotecas estándar: JSON.stringify(x) no llama al stringify del repo
COMUNES = set("stringify parse fromentries assign newinstance setvalue getvalue rewind popfirst! empty astask dirname basename which_children isarray keyset entryset hasnext tolist toarray foreach contains getname getclass concat reverse rename complete parse! getkey sleep flatten setitem getitem data text label title value count result response request get set add pop put run open close read write join split update keys values items append extend insert remove delete copy clear index count find sort push map filter reduce format replace strip start stop send next call apply bind then test match search exec print log error info debug warn init main name size length has is equals tostring hashcode string create build parse value check setup render handle process execute load save".split())


def ultimo(n):
    """El nombre que se llama en a.b.c(…): el último, sin entrar en argumentos ni en tipos."""
    while n is not None and n.named_children:
        hs = [h for h in n.named_children if not AJENOS.search(h.type)]
        if not hs:
            return None
        n = hs[-1]
    return n


def llamadas(leng, codigo):
    """(nombre, línea) de cada llamada, y de cada mención en el código que no es una llamada."""
    nodos = NODOS.get(leng, OTROS)
    llama, menciona = set(), set()
    pila = [get_parser(leng).parse(codigo).root_node]
    while pila:
        n = pila.pop()
        x = None
        if leng == "dart":
            for a, b in zip(n.named_children, n.named_children[1:]):
                if b.type == "selector" and b.named_children and b.named_children[0].type == "argument_part":
                    x = ultimo(a) if a.type in ("identifier", "selector") else None
                    if x is not None:
                        llama.add((texto(x), x.start_point[0] + 1))
            x = None
        elif leng == "zig":
            for a, b in zip(n.named_children, n.named_children[1:]):
                if b.type == "FnCallArguments" and a.type == "IDENTIFIER":
                    llama.add((texto(a), a.start_point[0] + 1))
        elif n.type in nodos:
            campo = nodos[n.type]
            x = n.child_by_field_name(campo) if campo else next(iter(n.named_children), None)
            x = ultimo(x) if x is not None and not AJENOS.search(x.type) else None
        if x is not None:
            llama.add((texto(x), x.start_point[0] + 1))
        if not n.named_children and not NO_ES_CODIGO.search(n.type) and n.end_byte - n.start_byte < 200:
            for x in re.findall(r"[\w?!'-]+", texto(n)):  # :cobrar en Ruby, ${function:Cobrar} en PowerShell
                menciona.add((x, n.start_point[0] + 1))
        if not NO_ES_CODIGO.search(n.type) or n.named_children:
            pila.extend(n.named_children)
    return llama, menciona


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repos", required=True, type=pathlib.Path)
    ap.add_argument("--boveda", default=str(AQUI.parent.parent / "boveda.js"))
    ap.add_argument("--graphify")
    ap.add_argument("--funciones", type=int, default=30)
    ap.add_argument("--solo")
    ap.add_argument("--fallas", action="store_true")
    ap.add_argument("--salida")
    a = ap.parse_args()
    detalle, defs = [], []
    with tempfile.TemporaryDirectory() as tmp:
        tmp = os.path.realpath(tmp)
        env = {**os.environ, "RAIZ_BOVEDA_DATOS": tmp + "/datos", "RAIZ_VAULT": tmp + "/vault"}
        for d in ("datos", "vault"):
            os.mkdir(f"{tmp}/{d}")
        for leng in [d.name for d in sorted(a.repos.iterdir()) if d.name in L and d.name != "hcl" and (not a.solo or d.name in a.solo.split(","))]:
            exts, clases = L[leng][0].split(), set(L[leng][2].split())
            fs = [f for f in sorted((a.repos / leng).rglob("*")) if f.is_file() and f.suffix[1:].lower() in exts and f.stat().st_size < 300000 and not re.search(r"/(vendor|third_party|dist|build|out|target|node_modules)/|\.min\.", str(f))][:400]
            raiz = pathlib.Path(tmp) / leng
            igual = (lambda x: x.lower()) if leng in ("fortran", "pascal", "powershell", "sql") else (lambda x: x)
            quiero, donde, dudas = [], collections.defaultdict(set), collections.defaultdict(set)
            for f in fs:
                rel = f.relative_to(a.repos / leng).as_posix()
                (raiz / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(f, raiz / rel)
                codigo = f.read_bytes()
                suyas = esperadas(leng, codigo)[0]
                quiero += [(n, rel, d, h) for n, d, h, _ in suyas]
                llama, menciona = llamadas(leng, codigo)
                lineas = codigo.decode("utf8", "replace").split("\n")
                # La línea donde se define no es una llamada, pero la función sí puede llamarse a sí misma más abajo
                propias = {(igual(n), next((y for y in range(d, h + 1) if igual(n) in igual(lineas[y - 1])), d)) for n, d, h, _ in suyas}
                if leng == "bash":  # trap 'limpiar "$x"' EXIT: el analizador lo ve como un texto
                    menciona |= {(x, i + 1) for i, l in enumerate(lineas) if re.match(r"\s*(trap|eval)\b", l) for x in re.findall(r"[\w:-]+", l)}
                for n, l in llama:
                    if (igual(n), l) in propias:
                        continue
                    # Otra cláusula de la misma función, o x.campo en Elixir, que se escribe igual que una llamada
                    raro = re.match(r"\s*(@(spec|callback|type)|-spec|def\w*)\b", lineas[l - 1]) or (leng == "elixir" and re.search(rf"\.{re.escape(n)}(?![\w(!?])", lineas[l - 1])) or (leng == "erlang" and re.match(rf"\s*{re.escape(n)}\(.*->", lineas[l - 1]))
                    (dudas if raro else donde)[igual(n)].add((rel, l))
                for n, l in menciona:
                    if (igual(n), l) not in propias:
                        dudas[igual(n)].add((rel, l))
            veces = collections.Counter(igual(n) for n, *_ in quiero)
            aptas = sorted((n, rel, d) for n, rel, d, h in quiero if veces[igual(n)] == 1 and len(n) > 4 and n.lower() not in COMUNES and re.fullmatch(r"[\w?!'-]+", n) and 1 <= len(donde[igual(n)]) <= 60)
            elegidas = random.Random(11).sample(aptas, min(a.funciones, len(aptas)))
            if not elegidas:
                print(f"{leng:11} sin funciones que sirvan")
                continue
            subprocess.run(["git", "init", "-q", str(raiz)], check=True)
            with open(raiz / ".git" / "info" / "exclude", "a") as x:
                x.write("graphify-out/\n")  # si no, el rg de Graphify encuentra su propio grafo y cada respuesta pesa miles de tokens
            refs = [f"{rel}#{n}" for n, rel, _ in elegidas]
            guion = "const b=require(process.argv[1]);for(const f of JSON.parse(process.argv[3]))console.log(JSON.stringify(b.usos({funcion:f,repo:process.argv[2],presupuesto_tokens:3000})))"
            r = subprocess.run(["node", "-e", guion, os.path.abspath(a.boveda), str(raiz), json.dumps(refs)], env=env, capture_output=True, text=True, encoding="utf8")
            if r.returncode:
                raise SystemExit(r.stderr)
            hallar = lambda t, re_: {(m[0], int(m[1])) for m in re.findall(re_, t, re.M)}
            res = {"boveda": []}
            for s in map(json.loads, r.stdout.splitlines()):
                a1, _, b1 = s.partition("Posibles (")
                res["boveda"].append((hallar(a1.split("La nombran sin")[0], r"^- (.+?):(\d+)"), hallar(b1, r"^- (.+?):(\d+)"), len(s) // 4))
            if a.graphify:
                correr = lambda *c: subprocess.run([a.graphify, *c], cwd=raiz, env=env, capture_output=True, text=True, encoding="utf8", timeout=900).stdout
                correr("update", ".")
                try:
                    nodos = json.loads((raiz / "graphify-out" / "graph.json").read_text(encoding="utf8"))["nodes"]
                except OSError:
                    nodos = []
                suyos = collections.defaultdict(list)
                for x in nodos:
                    m = re.match(r"L(\d+)", str(x.get("source_location") or ""))
                    if m:
                        suyos[x.get("source_file")].append((int(m[1]), str(x.get("label") or "")))
                corto = lambda n: igual(re.split(r"[.:]", n)[-1])
                suyo = lambda n, rel, d, h: next((et for l, et in suyos[rel] if d - 1 <= l <= h + 1 and corto(n) in igual(et)), None)

                def graphify(d):
                    n, rel, linea = d
                    et = suyo(n, rel, linea, linea + 1)
                    for como in [n, f"{rel}:{n}"] + ([f"{rel}:{re.sub(r'[(][)]$', '', et)}"] if et else []):
                        s = correr("callers", como)
                        if s and not re.match(r"ambiguous|not found|Usage", s):
                            break
                    else:
                        return set(), set(), len(s) // 4
                    a1, _, b1 = s.partition("rg found")
                    linea = r"^\s*(\S.*?\.\w+):(\d+)"
                    return hallar(a1, linea), hallar(b1, linea), len(s) // 4

                res["graphify"] = list(ThreadPoolExecutor(4).map(graphify, elegidas))
                # Y de paso, cuántas de las definiciones están en su grafo
                tiene = sum(suyo(n, rel, d, h) is not None for n, rel, d, h in quiero)
                defs.append({"lenguaje": leng, "definiciones": len(quiero), "graphify": tiene})
            de_aqui = []
            for i, (n, rel, d) in enumerate(elegidas):
                de_aqui.append({"lenguaje": leng, "funcion": n, "archivo": rel, "linea": d, "llamadas": sorted(donde[igual(n)]), "dudosas": sorted(dudas[igual(n)] - donde[igual(n)]), **{k: {"seguro": sorted(v[i][0]), "todo": sorted(v[i][0] | v[i][1]), "tokens": v[i][2]} for k, v in res.items()}})
            detalle += de_aqui
            print(f"{leng:11} {len(elegidas):3} funciones, {sum(len(x['llamadas']) for x in de_aqui):4} llamadas · " + " · ".join(f"{k}: {linea_de(de_aqui, k)}" for k in res) + (f" · Graphify tiene {100 * tiene / max(1, len(quiero)):.0f} % de {len(quiero)} definiciones" if a.graphify else ""), flush=True)
            if a.fallas:
                mostrar(de_aqui, raiz)
    print(f"\nTOTAL: {len(detalle)} funciones, {sum(len(d['llamadas']) for d in detalle)} llamadas, {len({d['lenguaje'] for d in detalle})} lenguajes")
    for k in ("boveda", "graphify") if a.graphify else ("boveda",):
        for modo in ("seguro", "todo"):
            print(f"  {k:9} {modo:6} {linea_de(detalle, k, modo)} · respuesta perfecta {sum(perfecta(d, k, modo) for d in detalle)}/{len(detalle)}")
    if defs:
        con = {d["lenguaje"] for d in defs if d["graphify"] > 0.05 * d["definiciones"]}
        print(f"  Solo en los {len(con)} lenguajes que Graphify lee:")
        for k in ("boveda", "graphify"):
            for modo in ("seguro", "todo"):
                ds = [d for d in detalle if d["lenguaje"] in con]
                print(f"  {k:9} {modo:6} {linea_de(ds, k, modo)} · respuesta perfecta {sum(perfecta(d, k, modo) for d in ds)}/{len(ds)}")
        print(f"  Graphify tiene en su grafo {100 * sum(d['graphify'] for d in defs) / sum(d['definiciones'] for d in defs):.1f} % de {sum(d['definiciones'] for d in defs)} definiciones")
    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps({"funciones": detalle, "definiciones": defs}, ensure_ascii=False), encoding="utf8")


def puntos(d, k, modo):
    si, duda, dijo = (set(map(tuple, x)) for x in (d["llamadas"], d["dudosas"], d[k][modo]))
    return len(si & dijo), len(dijo - si - duda), len(si - dijo)


def perfecta(d, k, modo):
    _, fp, fn = puntos(d, k, modo)
    return not fp and not fn


def linea_de(ds, k, modo="seguro"):
    vp, fp, fn = (sum(x) for x in zip(*(puntos(d, k, modo) for d in ds)))
    return f"halla {100 * vp / max(1, vp + fn):3.0f} %, acierta {100 * vp / max(1, vp + fp):3.0f} %, {sum(d[k]['tokens'] for d in ds) / len(ds):.0f} tokens"


def mostrar(ds, raiz):
    leer = lambda f, l: (raiz / f).read_text(encoding="utf8", errors="replace").split("\n")[l - 1].strip()[:100]
    for d in ds:
        si, duda, todo = (set(map(tuple, x)) for x in (d["llamadas"], d["dudosas"], d["boveda"]["todo"]))
        seguro = set(map(tuple, d["boveda"]["seguro"]))
        for titulo, xs in (("falta", si - todo), ("solo posible", (si & todo) - seguro), ("sobra", todo - si - duda)):
            for f, l in sorted(xs)[:3]:
                print(f"      {titulo:12} {d['funcion']} · {f}:{l} · {leer(f, l)}")


if __name__ == "__main__":
    main()
