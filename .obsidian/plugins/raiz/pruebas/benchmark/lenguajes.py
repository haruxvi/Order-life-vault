"""¿Cuántas funciones y clases reconoce boveda en cada lenguaje? El juez es tree-sitter, el analizador que usan muchos editores (y Graphify).

    pip install "tree-sitter-language-pack<1" tree-sitter
    python lenguajes.py --repos <carpeta> [--fallas] [--boveda otra/boveda.js] [--salida r.json]

<carpeta> trae un repo por lenguaje, y cada subcarpeta se llama como el lenguaje: c, cpp, csharp, r, julia, solidity…
boveda reconoce las definiciones por su forma, sin analizador: esto dice cuánto se pierde (halla) y cuánto inventa (acierta).
Cuenta lo que se define arriba o dentro de una clase, no las funciones dentro de otra función. Sin IA ni red.
"""
import argparse, collections, json, os, pathlib, re, subprocess

from tree_sitter_language_pack import get_parser

AQUI = pathlib.Path(__file__).resolve().parent
# Lenguaje → extensiones, nodos que son funciones, nodos que son clases o tipos
L = {
    "c": ("c h", "function_definition", "struct_specifier enum_specifier union_specifier"),
    "cpp": ("cc cpp cxx h hpp", "function_definition", "class_specifier struct_specifier enum_specifier"),
    "arduino": ("ino cpp hpp h", "function_definition", "class_specifier struct_specifier enum_specifier"),
    "objc": ("m mm", "function_definition method_definition", "class_implementation"),
    "csharp": ("cs", "method_declaration constructor_declaration", "class_declaration interface_declaration struct_declaration enum_declaration record_declaration"),
    "java": ("java", "method_declaration constructor_declaration", "class_declaration interface_declaration enum_declaration record_declaration"),
    "kotlin": ("kt kts", "function_declaration", "class_declaration object_declaration"),
    "scala": ("scala", "function_definition function_declaration", "class_definition object_definition trait_definition"),
    "dart": ("dart", "function_signature constructor_signature constant_constructor_signature factory_constructor_signature", "class_definition class_declaration enum_declaration mixin_declaration"),
    "swift": ("swift", "function_declaration init_declaration", "class_declaration protocol_declaration"),
    "rust": ("rs", "function_item function_signature_item", "struct_item enum_item trait_item impl_item"),
    "go": ("go", "function_declaration method_declaration", "type_spec"),
    "zig": ("zig", "FnProto", ""),
    "javascript": ("js jsx mjs cjs", "function_declaration generator_function_declaration method_definition variable_declarator", "class_declaration"),
    "typescript": ("ts", "function_declaration method_definition variable_declarator", "class_declaration abstract_class_declaration interface_declaration type_alias_declaration enum_declaration"),
    "python": ("py", "function_definition", "class_definition"),
    "ruby": ("rb", "method singleton_method", "class module"),
    "php": ("php", "function_definition method_declaration", "class_declaration interface_declaration trait_declaration enum_declaration"),
    "perl": ("pl pm", "subroutine_declaration_statement", "package_statement"),
    "lua": ("lua", "function_declaration", ""),
    "bash": ("sh bash", "function_definition", ""),
    "powershell": ("ps1 psm1", "function_statement", "class_statement"),
    "elixir": ("ex exs", "call", ""),
    "erlang": ("erl", "function_clause", ""),
    "haskell": ("hs", "signature", "data_type newtype class"),
    "ocaml": ("ml", "let_binding", "type_binding module_binding"),
    "clojure": ("clj cljs cljc", "list_lit", ""),
    "r": ("r", "binary_operator", ""),
    "julia": ("jl", "function_definition assignment macro_definition", "struct_definition"),
    "matlab": ("m", "function_definition", "class_definition"),
    "fortran": ("f90 f95 f03 f08 f", "subroutine_statement function_statement", "module_statement program_statement"),
    "pascal": ("pas pp dpr", "defProc", ""),
    "verilog": ("v sv", "task_declaration function_declaration", "module_declaration"),
    "solidity": ("sol", "function_definition modifier_definition", "contract_declaration interface_declaration library_declaration struct_declaration enum_declaration"),
    "gdscript": ("gd", "function_definition", "class_definition"),
    "hcl": ("tf hcl", "block", ""),
    "sql": ("sql", "create_function", "create_table create_view"),
}
NOMBRE = re.compile(r"identifier|name|constant|word|^sym|^atom$|^variable$|^module$|^type_constructor$|^value_name$")


def texto(n):
    return n.text.decode("utf8", "replace")


def hoja(n, por=NOMBRE):
    """El primer nodo que parece un nombre."""
    if n is None:
        return None
    if por.search(n.type) and not n.named_children:
        return n
    for h in n.named_children:
        x = hoja(h, por)
        if x:
            return x
    return n if por.search(n.type) else None


def nombre(leng, n):
    """El nombre que define este nodo, o None si no define nada."""
    t = n.type
    if leng in ("c", "cpp", "arduino", "objc") and t == "function_definition":
        d = n.child_by_field_name("declarator")
        while d and d.type not in ("identifier", "field_identifier", "qualified_identifier", "destructor_name", "operator_name", "template_function"):
            d = d.child_by_field_name("declarator") or next((h for h in d.named_children if "declarator" in h.type or "identifier" in h.type or h.type in ("destructor_name", "operator_name")), None)
        s = texto(d) if d else ""
        if any(h.type in ("default_method_clause", "delete_method_clause") for h in n.named_children):
            return None
        if re.match(r"(TYPED_)?TEST(_[FP])?$", s):  # googletest: el nombre va entre los paréntesis
            return re.split(r"[(,)]", texto(n))[2].strip()
        return re.sub(r"<.*", "", s.split("::")[-1]) if s and not s.startswith("operator") and "operator" not in s else None
    if t in ("struct_specifier", "enum_specifier", "union_specifier", "class_specifier"):
        return re.sub(r"<.*", "", texto(n.child_by_field_name("name")), flags=re.S).split("::")[-1] if n.child_by_field_name("body") and n.child_by_field_name("name") else None
    if t == "impl_item":
        return re.split(r"::", re.sub(r"<.*", "", texto(n.child_by_field_name("type")).lstrip("&"), flags=re.S))[-1].split()[-1]
    if leng in ("kotlin", "objc"):
        d = next((h for h in n.named_children if h.type in ("simple_identifier", "type_identifier", "identifier")), None)
        return texto(d) if d else None
    if leng == "pascal":
        return texto(n.child_by_field_name("header").child_by_field_name("name")).split(".")[-1]
    if leng == "verilog":
        d = next((h for h in n.named_children if h.type in ("module_header", "module_ansi_header", "task_body_declaration", "function_body_declaration")), n)
        d = next((h for h in d.named_children if h.type in ("simple_identifier", "task_identifier", "function_identifier")), None)
        return texto(d) if d else None
    if leng == "zig":
        d = n.child_by_field_name("function")
        return texto(d) if d else None
    if t == "init_declaration":
        return "init"
    if t in ("constructor_signature", "constant_constructor_signature", "factory_constructor_signature"):
        return [texto(h) for h in n.named_children if h.type == "identifier"][-1]  # Caja.vacia() se llama vacia
    if leng == "haskell" and t == "signature" and n.parent.type not in ("declarations", "class_declarations", "haskell"):
        return None
    if t == "variable_declarator":
        v = n.child_by_field_name("value")
        return texto(n.child_by_field_name("name")) if v and v.type in ("arrow_function", "function_expression", "function", "generator_function") else None
    if leng == "elixir":
        a = n.child_by_field_name("target")
        if not a or texto(a) not in ("def", "defp", "defmacro", "defmacrop", "defdelegate", "defguard", "defguardp", "defmodule", "defprotocol", "defimpl"):
            return None
        arg = next((h for h in n.named_children if h.type == "arguments"), None)
        s = re.match(r"[\w.]+[?!]?", texto(arg).strip("( ")) if arg else None
        return s[0].split(".")[-1] if s else None
    if leng == "clojure":
        h = [x for x in n.named_children if x.type != "comment"]
        if len(h) < 2 or not re.match(r"(ns|def(n|n-|macro|multi|protocol|record|type|test|method|once)?)$", texto(h[0])) or h[1].type != "sym_lit":
            return None
        return texto(h[1]).split(" ")[-1].split("\n")[-1]
    if leng == "r":
        d = n.child_by_field_name("rhs")
        i = n.child_by_field_name("lhs")
        return re.split(r"[.:]", texto(i).strip("`\"'"))[-1] if d and d.type == "function_definition" and i and i.type in ("identifier", "string") else None
    if leng == "julia" and t == "assignment":
        i = n.named_children[0]
        while i.type in ("where_expression", "typed_expression", "binary_expression") and i.named_children:
            i = i.named_children[0]
        s = re.match(r"([\w.!]+)(\{[^}]*\})?\(", texto(i))
        return s[1].split(".")[-1] if i.type == "call_expression" and s else None
    if leng == "julia":
        s = re.match(r"(?:mutable\s+)?(?:function|macro|struct)\s+(?:\([^)]*\)|[\w.]*\.)?:?([\w!]+)", texto(n))
        return s[1] if s else None
    if leng == "hcl":
        h = [texto(x).strip('"') for x in n.named_children if x.type in ("identifier", "string_lit")]
        return h[-1] if len(h) > 1 else None
    if leng == "ocaml" and t == "let_binding":
        p = n.child_by_field_name("pattern")
        return texto(p) if p and p.type == "value_name" and any(h.type == "parameter" for h in n.named_children) else None
    if leng == "sql":
        o = next((h for h in n.named_children if h.type == "object_reference"), None)
        return texto(o).split(".")[-1].strip('`"[]') if o else None
    d = n.child_by_field_name("name")
    if d is None:
        d = hoja(n)
    if d is None:
        return None
    s = texto(d)
    return re.split(r"::|[.:\\]", s)[-1].strip("`\"") if s else None


CAMPOS = ("function", "variable_type_function", "name", "declarator", "left", "lhs", "key", "pattern", "type")
SOLO_FIRMA = re.compile(r"signature|^FnProto$|_statement$|^function_statement$")  # estos nodos no traen el cuerpo: no dicen dónde termina
USA = re.compile(r"call|invocation|argument|access|member|subscript|import|using|^use|reference|type$|parameter")


def t_completo(n):
    return not SOLO_FIRMA.search(n.type) or n.type in ("function_statement", "class_statement") and n.end_point[0] > n.start_point[0]


def esperadas(leng, codigo):
    """Lo que hay que hallar, y todo lo que el analizador considera declarado (nombre, línea): decir algo de aquí no es inventar."""
    ext, fs, cs = L[leng]
    fs, cs = set(fs.split()), set(cs.split())
    out, declara = [], set()
    pila = [(get_parser(leng).parse(codigo).root_node, False)]
    while pila:
        n, dentro = pila.pop()
        if not USA.search(n.type) or n.type == "type_declaration":
            for c in CAMPOS:
                d = n.child_by_field_name(c)
                if d is not None and d.end_byte - d.start_byte < 200:
                    for p in re.findall(r"[\w$]+[?!=']?", texto(d))[-3:]:
                        declara.update((p, x) for x in range(n.start_point[0] + 1, d.end_point[0] + 2))
        es_f, es_c = n.type in fs, n.type in cs
        x = nombre(leng, n) if (es_f or es_c) and not dentro else None
        if x and re.search(r"\w", x):
            d = n.child_by_field_name("name") or n.child_by_field_name("declarator")
            out.append((x, n.start_point[0] + 1, (d or n).end_point[0] + 1, n.end_point[0] + (n.end_point[1] > 0) if t_completo(n) else 0))
            declara.update((x, y) for y in range(n.start_point[0], (d or n).end_point[0] + 3))
        corta = bool(es_f and x) and not (leng == "elixir" and texto(n).startswith("defmodule")) or n.type in ("arrow_function", "function_expression", "lambda_expression", "lambda_literal", "anonymous_function", "lambda_function")
        for h in reversed(n.named_children):
            pila.append((h, dentro or corta))
    if leng in ("erlang", "elixir", "haskell"):  # varias cláusulas seguidas son una sola función
        juntas = []
        for x in out:
            if juntas and juntas[-1][0] == x[0]:
                juntas[-1] = (*juntas[-1][:3], x[3])
            else:
                juntas.append(x)
        out = juntas
    return out, declara


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repos", required=True, type=pathlib.Path)
    ap.add_argument("--boveda", default=str(AQUI.parent.parent / "boveda.js"))
    ap.add_argument("--fallas", action="store_true")
    ap.add_argument("--solo")
    ap.add_argument("--salida")
    a = ap.parse_args()
    res = {}
    for leng in [d.name for d in sorted(a.repos.iterdir()) if d.name in L and (not a.solo or d.name in a.solo.split(","))]:
        exts = L[leng][0].split()
        fs = [f for f in sorted((a.repos / leng).rglob("*")) if f.is_file() and f.suffix[1:].lower() in exts and f.stat().st_size < 300000 and not re.search(r"/(vendor|third_party|dist|build|out|target|node_modules)/|\.min\.", str(f))][:400]
        guion = "const b=require(process.argv[1]),fs=require('fs');for(const f of fs.readFileSync(0,'utf8').split('\\n').filter(Boolean))console.log(JSON.stringify(b.simbolosDe(fs.readFileSync(f,'utf8'),f).map(s=>[s[0],s[1],s[7]])))"
        r = subprocess.run(["node", "-e", guion, os.path.abspath(a.boveda)], input="\n".join(map(str, fs)), capture_output=True, text=True, encoding="utf8")
        if r.returncode:
            raise SystemExit(r.stderr)
        hay = hallo = dice = cierto = termina = medidas = 0
        faltan, sobran, corren = collections.Counter(), [], []
        for f, linea in zip(fs, r.stdout.splitlines()):
            codigo = f.read_bytes()
            quiero, declara = esperadas(leng, codigo)
            simbolos = [s for s in json.loads(linea) if s[0]]
            tengo = [(n.split(".")[-1], l) for n, l, _ in simbolos]
            lineas = codigo.decode("utf8", "replace").split("\n")
            bien = set()
            for n, d, h, fin in quiero:
                m = min((i for i, (x, l) in enumerate(tengo) if x == n.split(".")[-1] and d - 1 <= l <= h + 1), key=lambda i: (tengo[i][1] != d, abs(tengo[i][1] - h)), default=None)
                hay += 1
                if m is None:
                    faltan[f"{f.relative_to(a.repos / leng)}:{d} {lineas[d - 1].strip()[:90]}"] += 1
                else:
                    hallo += 1
                    bien.add(m)
                    medidas += fin > 0
                    if simbolos[m][2] == fin:
                        termina += 1
                    elif fin:
                        corren.append(f"{f.relative_to(a.repos / leng)}:{d} {n} dice {simbolos[m][2]} y es {fin}")
            bien |= {i for i, (x, l) in enumerate(tengo) if (x, l) in declara}
            dice += len(tengo)
            cierto += len(bien)
            sobran += [f"{f.relative_to(a.repos / leng)}:{l} {lineas[l - 1].strip()[:90]}" for i, (x, l) in enumerate(tengo) if i not in bien]
        res[leng] = {"archivos": len(fs), "definiciones": hay, "halla": hallo, "dice": dice, "acierta": cierto, "con_final": medidas, "termina": termina}
        print(f"{leng:11} {len(fs):4} archivos · {hay:5} definiciones · halla {100 * hallo / max(1, hay):5.1f} % · acierta {100 * cierto / max(1, dice):5.1f} % de {dice:5} · última línea exacta {f'{100 * termina / medidas:5.1f} %' if medidas > hallo / 5 else 'no se mide'}", flush=True)
        if a.fallas:
            for x in list(faltan)[:: max(1, len(faltan) // 14)][:14]:
                print("      falta ", x)
            for x in sobran[:: max(1, len(sobran) // 8)][:8]:
                print("      sobra ", x)
            for x in corren[:: max(1, len(corren) // 8)][:8]:
                print("      termina", x)
    if a.salida:
        pathlib.Path(a.salida).write_text(json.dumps(res, indent=1), encoding="utf8")


if __name__ == "__main__":
    main()
