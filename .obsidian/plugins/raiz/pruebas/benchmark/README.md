# Benchmark: ¿`boveda` ahorra de verdad?

Aquí está todo lo que se midió, también lo que salió mal. Primero cómo está hoy; después, el detalle y las versiones anteriores. Los datos crudos están en [resultados](resultados/) y cada guion explica en sus primeras líneas cómo se usa.

## Versión 1.9, en resumen
Enero de 2027. "Claude solo" es Claude Code con sus herramientas de siempre. Las pruebas con Claude usan Haiku y su costo es el de lista. "Perfecta" es una respuesta con todas las llamadas que hay y ninguna de más.

### Lo que cambió desde la 1.8
La 1.9 se hizo para los casos en que la 1.8 no ganaba.

| Prueba | 1.8 | 1.9 | Guion |
|---|---|---|---|
| Preguntas sueltas sobre librerías famosas, con Claude (96 en cada versión, con otras librerías) | Acierta 82 y Claude solo 81; cuesta 4 % más | **Acierta 92 y Claude solo 90; cuesta 29 % menos** (margen: 22 a 35) | `claude_codigo.py` |
| Lo mismo, con mil recuerdos de otro tema en la memoria | Cuesta 20 % ± 17 más que Claude solo | **Acierta 93; cuesta 22 % menos** (margen: 14 a 29) | `claude_codigo.py --ajenos` |
| Un proyecto que cabe en una nota, 8 preguntas seguidas con Claude. Todas bien, con y sin `boveda` | Cuesta 12 % ± 24 más; con las reglas del vault, 33 % más | **Cuesta 17 % ± 29 menos; con las reglas, lo mismo** | `ab.js --sesion` |
| Preguntar con tus palabras qué función hace algo: llega con el mensaje, sin que Claude la busque. En español (300 mensajes) | 78 %, 121 tokens | **88 %**, 194 tokens | `mensajes.js` |
| … en inglés (300) | 91 %, 106 tokens | **97 %**, 180 tokens | |
| Buscarla con una frase de su documentación, en español (251) | 187 | **197** | `graphify.py --traduccion` |
| Conversaciones guardadas frase por frase: las frases que responden están entre las 5 primeras (470 preguntas) | 56 % (en la 1.7, 70 %) | **78 %** | `notas-publicas.js --lme … --frases` |
| PDF escaneados: llega la respuesta (397 preguntas sobre 48 documentos) | No los leía | **340**; con el texto original, 343 | `escaneados.py` |
| El dato que está dentro de un PDF digital (48) | 44, 600 tokens | 43, **536 tokens** | `documentos.js` |

Lo que no está en la tabla dio lo mismo que en la 1.8: quién llama a cada función, caminos, errores reales, memoria de un proyecto, preguntas sobre notas sueltas y búsquedas en vaults grandes.

### Frente a los demás

| Prueba | `boveda` | El rival | Guion |
|---|---|---|---|
| Preguntas sobre tus notas, con Claude (24, en 300 notas nuevas) | **24**, US$ 0,019 ¹ | Claude solo: 21, US$ 0,032 | `ab.js --banco nuevas` |
| Preguntas sueltas sobre librerías famosas, con Claude (96) | **92, US$ 0,170** | Claude solo: 90, US$ 0,240. Graphify: 84, US$ 0,248 | `claude_codigo.py` |
| Quién llama a una función, aunque otras se llamen igual (600 funciones; los jueces son los compiladores) | **559 perfectas**, 229 tokens | Graphify: 337, 709 tokens | `exactos.py` |
| Lo mismo en 36 lenguajes, con nombres que no se repiten (2.115 funciones) | **1.941 perfectas**, 141 tokens | Graphify: 853, **71 tokens** | `llamadas.py` |
| Quién usa una función desde una página o una plantilla: HTML, Django, Rails, Vue… (62 usos) | **54**, y 4 de más | Graphify: 12 | `boveda-paginas.test.js` |
| Hallar la función por lo que hace, en inglés (251 preguntas) | **209**, 397 tokens | Graphify: 144, 1.500 tokens | `graphify.py` |
| … preguntando en español | **197**, 396 tokens | Graphify: 85, 1.757 tokens | `graphify.py --traduccion` |
| Cómo se llega de una función a otra (60 caminos que existen) | **55**, con cada llamada confirmada | Graphify: 38 con `chain`; `path` une 54, pero solo 35 por llamadas | `caminos.py` |
| De un error real al archivo que hay que arreglar: está primero (88 errores) | **53**; entre los 10 primeros, 74 | Graphify: 18 y 58. semble: 34 y **75** | `errores.py` |
| Lo mismo con Claude: acierta el archivo y la función (70 errores) ¹ | 65 y 54, **US$ 0,138** | Claude solo: 64 y 52, US$ 0,150. Graphify: 64 y 53, US$ 0,155 | |
| Hacer lo que el equipo ya decidió, entre mil recuerdos, con Claude (72 tareas) ¹ | **58**, US$ 0,147. Con `--cuando`, **62** | Todo en un `DECISIONES.md`: 48, US$ 0,993. Sin memoria: 12, US$ 0,062 | `proyecto-largo-claude.js` |
| El dato exacto que está dentro de un PDF (48 preguntas) | **43**, 536 tokens | Graphify: 10, 2.363 tokens (medido en la 1.6) | `documentos.js` |

¹ Medido con la 1.8. No se repitió con Claude porque cuesta dinero; sin IA se comprobó que la 1.9 entrega lo mismo en esas tareas.

**En ocho librerías que no se habían usado para nada,** medidas una sola vez con la 1.9: celery, dask, luigi, marshmallow, nltk, paramiko, pygments y sphinx.

| Prueba, sin IA | `boveda` | Graphify |
|---|---|---|
| Hallar la función por lo que hace, en inglés (200 preguntas) | **144**, 369 tokens | 94, 1.442 tokens |
| … preguntando en español (200) | **140**, 383 tokens | 56, 1.609 tokens |
| Quién la llama (186 funciones) | **175 perfectas**, 112 tokens | 139, **90 tokens** |
| Cómo se llega de una a otra (120 caminos que existen) | **116** | 92 con `chain`; con `path`, 80 por llamadas |

### Dónde no gana
- **Un proyecto que cabe en una nota.** Ya no cuesta más, pero el ahorro no es seguro: salió más barata en 19 de 35 conversaciones, y en 18 si además carga las reglas del vault. Lo que sí cambia es que el costo se vuelve parejo: sin `boveda`, la conversación más cara costó 3,1 veces la más barata en un proyecto y 1,9 en el otro; con ella, 1,7 y 1,1. El ahorro de verdad empieza cuando hay más de lo que conviene leer entero.
- **Quién llama a una función de nombre único, en una librería famosa.** A Claude le basta un `grep`: las dos formas aciertan casi siempre (31 y 32 de 32) y el ahorro es chico, 13 % (margen: 1 a 22). Con la memoria llena de otro tema, ninguno.
- **Mensajes algo más largos.** Cuando preguntas por código, tu mensaje llega con unos 200 tokens de funciones posibles; en la 1.8 eran unos 120. Se recuperan porque Claude busca menos.
- **Respuestas cortas.** Cuando el nombre no se repite, Graphify gasta la mitad de tokens en decir quién llama a una función, porque trae menos llamadas. Cuando se repite, gasta el triple.
- **Una palabra que está en una sola nota.** `grep` la trae con 25 tokens y `boveda` con 128, porque agrega dos notas relacionadas. Con palabras comunes es al revés: 23.137 contra 654.
- **Dos lenguajes.** En JavaScript perdió el primer examen (halló 33 % de las llamadas contra 46 %) por las clases escritas con `prototype`; se corrigió después. En C empataron en el segundo. SQL es el más flojo: 24 % y 71 %.
- **Lo que no hace:** mapas visuales y relaciones entre ideas que deduce un modelo. Tampoco se comparó el audio y video, ni los Word y Excel de Graphify.

### Cómo leer estos números
- **Las hizo quien hizo `boveda`.** Por eso los guiones, las preguntas y las respuestas están completos: para repetirlas o discutirlas.
- **En librerías famosas `boveda` ahorra; no acierta más.** 92 y 90 de 96 es un empate: gana a Claude solo en 4 preguntas y pierde en 2. El ahorro sí es claro.
- **Ese examen se hizo una sola vez, con cuatro librerías elegidas antes de mirarlas.** El ensayo anterior, con las dos que se usaron para ajustar la 1.9, había dado 87 contra 80 y 30 % menos.
- **Después de ese examen se corrigió una parte.** Mostró que la 1.9 entendía peor que la 1.8 algunos mensajes en inglés. Arreglado, el programa entrega lo mismo en 92 de las 96 preguntas y algo mejor en las otras 4, que Claude ya había acertado; por eso no se repitió. Los mensajes sí se midieron de nuevo, con otras cuatro librerías y otras formas de preguntar.
- **Cada pregunta sin IA es una conversación nueva.** Si se hacen todas en la misma, una nota por la que ya se preguntó llega entera y el resultado sale mejor de lo que es.
- **Los repos de los exámenes de código no se habían mirado.** Se ajustó con otros 38 y se midió una sola vez con 74 en dos exámenes, más 5 para los compiladores. Los números de esta página son los de esa primera vez, con la 1.8. Después se corrigió lo que falló, así que ya no queda ningún repo sin ver.
- **Hoy los mismos exámenes dan más** (1.983 de 2.115 y 577 de 600), pero eso ya no prueba nada: esos repos se usaron para corregir.
- **Los jueces no son ninguna de las dos herramientas:** los compiladores de TypeScript, Go y Java, `jedi` en Python y `tree-sitter` en los demás. `tree-sitter` no sabe de tipos: por eso ahí solo se pregunta por nombres que no se repiten.
- **Los jueces también se equivocan.** 45 de las llamadas "de más" de `boveda` en scrapy son un error de `jedi` con la herencia múltiple; se cuentan igual, en contra. Además, la primera vez que leía un proyecto `jedi` podía perder alguna llamada. Arreglado, cambió una nota de las 128 del examen con Claude, a favor de `boveda`, y ninguna de las 180 que se revisaron de exámenes anteriores. Groovy no tiene juez.
- **En las pruebas con Claude hay pocas tareas y un solo modelo (Haiku).** En las preguntas sobre notas, el ± es la desviación entre repeticiones; en las de código, el margen del 95 %.
- **Graphify publica sus propios números** (recall de 0,497 en LoCoMo, por ejemplo). Con el mismo conjunto, `boveda` da 0,64, pero cada una midió a su manera: no se pueden poner lado a lado.

## En detalle
Salvo que se diga otra cosa, son medidas de la 1.8 que la 1.9 repite igual.

### Preguntas sobre tus notas, con Claude de verdad
`ab.js`: el mismo vault inventado y las mismas preguntas, con y sin `boveda`. El cambio de costo es frente a Claude solo en la misma corrida; al lado, lo que dio la 1.3.

| | Claude solo | Con `boveda` | Con la 1.3 |
|---|---:|---:|---:|
| Notas nuevas, 300 | 21 de 24 | **24, −40 % ± 23** | 24, −42 % ± 6 |
| Notas, 300 | 22 de 24 | **24, −24 % ± 12** | 23, −25 % ± 7 |
| Notas, 3.000 | 23 de 24 | **24, −28 % ± 2** | 24, −40 % ± 11 |
| Notas nuevas, 8 preguntas seguidas (1.9) | 33 de 40 | **39, −14 % ± 11** | 39, −27 % ± 6 |
| Un proyecto que cabe en una nota, 8 preguntas seguidas (1.9) | 200 de 200 | **200, −19 % ± 31** | 40 de 40, +2 % ± 38 |
| … otro proyecto, escrito después (1.9) | 80 de 80 | **80, −13 % ± 22** | |

Si además se carga el `AGENTS.md` del vault, acierta 24, 24, 24, 40, 200 y 79, y el costo cambia −30, −15, −20, −5, −1 y −3 %.

- **Las tres primeras filas no se repitieron con Claude:** la 1.9 responde exactamente lo mismo que la 1.8 en las 139 consultas de esas pruebas.
- **Las 8 preguntas seguidas** dieron −31 % ± 14 con la 1.8. Las dos versiones entregan casi lo mismo, unos 80 tokens más por conversación en la 1.9: lo que cambia es cuánto busca Claude cada vez. Sumando las 10 conversaciones, acierta 75 de 80 contra 61 y cuesta 23 % menos.
- **Los proyectos en una nota se repitieron 25 y 10 veces,** porque una conversación corta varía mucho de una vez a otra. Sumando las 35, el ahorro es de 17 % (margen del 95 %: 7 a 26); con las reglas del vault, de 2 % (−11 a +12). Lo que cambió: una nota corta llega entera cuando buscar en ella ya costó lo mismo que leerla, y Claude deja de pedirla por partes.

### Preguntas sueltas sobre código, con Claude
`claude_codigo.py`, con la 1.9: 96 preguntas sobre celery, paramiko, marshmallow y nltk, las mismas para todos. El cambio de costo es frente a Claude solo, con su margen del 95 %. En la última columna, la memoria del vault tiene mil recuerdos de una tienda que nada tiene que ver.

| | Claude solo | `boveda` | Graphify | `boveda`, memoria llena |
|---|---:|---:|---:|---:|
| Aciertos, de 96 | 90 | **92** | 84 | **93** |
| … qué función hace esto (32) | 31 | 31 | 26 | 31 |
| … quién la llama (32) | 32 | 31 | 31 | 31 |
| … cómo se llega de una a otra (32) | 27 | **30** | 27 | **31** |
| Costo | US$ 0,240 | **US$ 0,170** | US$ 0,248 | US$ 0,187 |
| Cambio de costo | | **−29 %** (−35 a −22) | +3 % (−5 a +12) | −22 % (−29 a −14) |
| Vueltas por pregunta | 4,3 | **1,9** | 4,0 | **1,9** |
| Tokens leídos por pregunta | 46.382 | **23.255** | 49.912 | 24.017 |

- **Dónde está el ahorro:** en cómo se llega de una función a otra (45 % menos), en hallar la función (17 %) y en quién la llama (13 %). Por librería, entre 21 y 37 %.
- **En la 1.8 la memoria llena costaba:** 20 % ± 17 más, con otras preguntas, porque esos recuerdos viajaban en cada mensaje.

### Preguntar con tus palabras
`mensajes.js`, con la 1.9: funciones de verdad y 120 formas de preguntar que escribió Haiku, con el ruido de un chat: contexto de sobra, faltas, abreviaturas. Nadie las leyó antes de la corrida. Se mira lo que Claude Code recibe al enviar el mensaje, sin buscar nada.

| | La función es la primera | Entre las 3 primeras | En la lista | Tokens |
|---|---:|---:|---:|---:|
| **Cuatro librerías sin usar** (300 mensajes). En español: 1.9 | **73 %** | **83 %** | **88 %** | 194 |
| … 1.8 | 62 % | 74 % | 78 % | **121** |
| En inglés: 1.9 | **82 %** | **93 %** | **97 %** | 180 |
| … 1.8 | 73 % | 85 % | 91 % | **106** |
| **Las once con que se ajustó** (753). En español: 1.9 | **68 %** | **84 %** | **89 %** | 211 |
| … 1.8 | 58 % | 74 % | 79 % | **128** |
| En inglés: 1.9 | **83 %** | **93 %** | **97 %** | 205 |
| … 1.8 | 75 % | 87 % | 91 % | **118** |

- **El primer examen mostró un error.** En otras cuatro librerías nuevas, la 1.9 iba peor que la 1.8 en inglés: 89 % contra 93 %. Si el mensaje traía una palabra que también es el nombre de una función ("the build broke after the last merge…"), contestaba sobre esa función en vez de buscar la que se describía. Se corrigió y se midió otra vez, con cuatro librerías más (sphinx, dask, pygments y luigi) y otras 120 formas de preguntar: eso es lo que muestra la tabla.
- Aquí el código conserva su documentación, como en un proyecto de verdad. En "Hallar una función por lo que hace" se le quita.

### Cuánto entrega una búsqueda
`escala.js`, sin IA. Tokens por búsqueda según el tamaño del vault, con palabras comunes:

| Notas | `boveda` | `grep` y leer lo que sale | Lista y 3 notas | Leerlo todo |
|---:|---:|---:|---:|---:|
| 100 | 583 | 23.137 | 2.056 | 38.624 |
| 1.000 | 626 | 23.137 | 3.663 | 386 mil |
| 20.000 | 654 | 23.137 | 3.663 | 7,7 millones |

### Quién llama a cada función
Se sortean funciones de cada repo y se pregunta a las dos herramientas. Se cuenta lo que dan por seguro; lo que ofrecen como posible va aparte.

| Examen | | Halla | Acierta | Perfectas | Tokens |
|---|---|---:|---:|---:|---:|
| Compiladores: 10 repos de TypeScript, JavaScript, Go, Java y Python (600 funciones, 2.514 llamadas) | `boveda` | **94 %** | 97 % | **559** | **229** |
| | Graphify | 62 % | 98 % | 337 | 709 |
| … solo las 238 que comparten nombre con otra | `boveda` | **87 %** | 94 % | **206** | **367** |
| | Graphify | 52 % | 97 % | 106 | 1.593 |
| Examen 1: 36 lenguajes (1.061 funciones, 4.450 llamadas) | `boveda` | **89 %** | 99 % | **965** | 149 |
| | Graphify | 42 % | 99 % | 404 | **76** |
| Examen 2: otros 36 repos (1.054 funciones, 4.012 llamadas) | `boveda` | **92 %** | 100 % | **976** | 133 |
| | Graphify | 42 % | 100 % | 449 | **65** |

- **Graphify no lee cinco de esos lenguajes** (Clojure, GDScript, Haskell, MATLAB y Perl). Contando solo los otros 31, halla el 46 % y el 52 %; `boveda`, el 88 % y el 91 %.
- **Con lo que ofrece como posible,** Graphify sube a 95 % en el de compiladores, pero solo el 18 % de esa lista es cierto. `boveda` sube a 96 %, con 80 % cierto.
- **Quién importa un archivo** (`importa.js`, juzgado por TypeScript): la lista sale perfecta en 2.024 de 2.038 archivos.
- **Desde una página o una plantilla:** se escribieron 63 usos esperados en 20 proyectos pequeños antes de ver qué respondía cada herramienta; uno estaba mal. La primera vez halló 54 de 62, con 4 de más; la versión anterior, 8; Graphify, 12. Con eso se corrigió, así que hoy da 62 y ya no prueba nada.

<details><summary>Por lenguaje: definiciones que halla y porcentaje de llamadas halladas</summary>

| Lenguaje | Definiciones que halla | Examen 1: `boveda` · Graphify | Examen 2: `boveda` · Graphify |
|---|---:|---:|---:|
| Arduino | 100 % de 897 | 100 % · 28 % | 81 % · 14 % |
| Bash | 99 % de 1.762 | 76 % · 51 % | 100 % · 74 % |
| C | 86 % de 4.613 | 96 % · 87 % | 100 % · 100 % |
| C# | 100 % de 4.827 | 99 % · 36 % | 100 % · 83 % |
| C++ | 97 % de 11.451 | 73 % · 46 % | 86 % · 70 % |
| Clojure | 99 % de 1.762 | 99 % · 0 % | 97 % · 0 % |
| Dart | 100 % de 2.358 | 86 % · 0 % | 99 % · 0 % |
| Elixir | 100 % de 2.605 | 93 % · 38 % | 90 % · 51 % |
| Erlang | 100 % de 5.813 | 100 % · 69 % | 100 % · 78 % |
| Fortran | 100 % de 2.061 | 97 % · 22 % | 100 % · 26 % |
| GDScript | 100 % de 3.034 | 100 % · 0 % | 100 % · 0 % |
| Go | 99 % de 2.368 | 74 % · 53 % | 100 % · 81 % |
| Haskell | 100 % de 1.960 | 100 % · 0 % | 100 % · 0 % |
| Java | 100 % de 6.810 | 88 % · 66 % | 100 % · 87 % |
| JavaScript | 97 % de 1.004 | 33 % · 46 % | 97 % · 70 % |
| Julia | 100 % de 3.563 | 100 % · 37 % | 99 % · 51 % |
| Kotlin | 94 % de 4.951 | 89 % · 58 % | 53 % · 30 % |
| Lua | 98 % de 1.061 | 100 % · 71 % | 89 % · 15 % |
| MATLAB | 100 % de 1.329 | 100 % · 0 % | 97 % · 0 % |
| Objective-C | 100 % de 2.701 | 100 % · 48 % | 66 % · 38 % |
| OCaml | 98 % de 2.548 | 100 % · 91 % | 98 % · 55 % |
| Pascal | 98 % de 7.316 | 90 % · 51 % | 100 % · 62 % |
| Perl | 99 % de 840 | 100 % · 0 % | 96 % · 0 % |
| PHP | 100 % de 2.813 | 100 % · 82 % | 100 % · 83 % |
| PowerShell | 97 % de 424 | 100 % · 68 % | 94 % · 90 % |
| Python | 100 % de 6.566 | 92 % · 44 % | 100 % · 88 % |
| R | 100 % de 854 | 100 % · 17 % | 100 % · 22 % |
| Ruby | 100 % de 2.432 | 100 % · 18 % | 91 % · 42 % |
| Rust | 100 % de 3.191 | 68 % · 41 % | 75 % · 25 % |
| Scala | 100 % de 4.298 | 96 % · 16 % | 83 % · 20 % |
| Solidity | 100 % de 1.308 | 100 % · 49 % | 96 % · 54 % |
| SQL | 75 % de 1.047 | 24 % · 0 % | 71 % · 0 % |
| Swift | 100 % de 5.352 | 97 % · 44 % | 91 % · 51 % |
| Terraform | 98 % de 2.173 | — | — |
| TypeScript | 91 % de 4.269 | 61 % · 42 % | 98 % · 76 % |
| Verilog | 100 % de 160 | 100 % · 0 % | 100 % · 0 % |
| Zig | 99 % de 678 | 100 % · 17 % | 99 % · 16 % |

</details>

### Qué define cada archivo
`lenguajes.py` compara con `tree-sitter` las funciones y clases de 74 repos: 113.199 definiciones en 12.056 archivos y 37 lenguajes. `boveda` halla el **97,9 %** y el 97,1 % de lo que dice es correcto. La 1.7, en los repos del primer examen, hallaba el 56 %. Lo más flojo: C (86 %, por funciones escritas con macros) y SQL (75 %).

### Hallar una función por lo que hace
251 funciones de quince librerías, sin su documentación: se pregunta con la primera frase de la de cada una (`graphify.py`).

| | La función está | Entre las 3 primeras | El archivo está | Tokens |
|---|---:|---:|---:|---:|
| En inglés: `boveda` | **209** | **118** | **238** | **397** |
| Graphify, con su tope de fábrica (2.000) | 144 | 68 | 210 | 1.500 |
| … con un tope de 600 | 122 | | | 497 |
| En español: `boveda` | **197** | **119** | **231** | **396** |
| Graphify, con su tope de fábrica | 85 | 24 | 140 | 1.757 |
| … con un tope de 600 | 61 | | | 453 |

La 1.8 hallaba 187 en español; en inglés da lo mismo.

### De un error real al código
Se le da a cada herramienta el texto de un error de [SWE-bench Lite](https://www.swebench.com/) y se mira en qué puesto deja el archivo que de verdad se arregló.

| 88 errores (los que Graphify alcanzó a preparar) | 1.º | 3 primeros | 5 primeros | 10 primeros | Tokens |
|---|---:|---:|---:|---:|---:|
| `boveda` 1.8 y 1.9 | **53** | **70** | **73** | 74 | dentro del mensaje |
| `boveda` 1.7 | 28 | 46 | 52 | 61 | dentro del mensaje |
| Graphify, con el título | 18 | 32 | 42 | 50 | 1.456 |
| Graphify, con todo el texto | 16 | 34 | 49 | 58 | 2.102 |
| [semble](https://github.com/MinishLab/semble), con el título | 32 | 62 | 68 | **75** | 4.165 |
| semble, con todo el texto | 34 | 51 | 61 | 69 | 6.416 |

Con Claude de verdad, en 70 errores que no se habían usado, `boveda` 1.8 cuesta **7,7 % ± 6,6 menos** que Claude solo y 10,7 % ± 6,5 menos que con Graphify, con 2,6 vueltas en vez de 3,2 y 3,5. Gana en el total, no en cada caso: salió más barata en 38 de los 70 contra Claude solo, y en 44 contra Graphify.

### Memoria: hacer lo que ya se decidió
Dos proyectos escritos por Haiku, con 36 tareas y unos mil recuerdos cada uno, guardados sin mirar hasta el final. Otra sesión corrige sin saber quién respondió.

| | Aplica lo decidido | Costo | Tokens por tarea | Vueltas |
|---|---:|---:|---:|---:|
| Sin memoria | 12 de 72 | US$ 0,062 | 11.928 | 1,4 |
| Todo en un `DECISIONES.md` | 48 | US$ 0,993 | 167.327 | 5,3 |
| `boveda` 1.7 | 43 | US$ 0,125 | 16.550 | 1,4 |
| `boveda` 1.8 | **58** | US$ 0,147 | 24.446 | 2,1 |
| `boveda` 1.8 con `--cuando` | **62** | US$ 0,146 | 25.036 | 2,1 |

- **Contra el archivo:** gana en 15 tareas y pierde en 5 (p = 0,04), y cuesta 6,7 veces menos. La 1.7 quedaba algo por debajo del archivo (43 contra 48).
- **`--cuando`** guarda en qué situación hace falta cada recuerdo. La diferencia con no usarlo (62 contra 58) no es concluyente.
- **Sin IA** se repite con `proyecto-largo.js --banco colegio --recuerdos 0 --segunda`: la decisión llega entera en 39 de 72 tareas al escribir el mensaje, y en **67** cuando Claude pide `memoria mas`. La 1.7 llegaba a 31. La 1.9 entrega lo mismo que la 1.8 en las 72 tareas, así que no se repitió con Claude.

### Un proyecto que crece
`proyecto-largo.js`, sin IA: 30 tareas y la decisión que hay que conocer, entre cada vez más recuerdos de la misma app.

| Recuerdos | Llega la decisión: tienda · gimnasio | Tokens por tarea | Leerlos todos |
|---:|---:|---:|---:|
| 40 | 30 · 28 de 30 | 674 · 609 | ~2.100 |
| 100 | 30 · 28 | 834 · 806 | ~4.700 |
| 300 | 28 · 27 | 916 · 928 | ~13.500 |
| ~1.000 | 27 · 27 | 931 · 930 | ~44.000 |

### Notas y documentos
Preguntas públicas, solo la mitad que no se usó para ajustar (`notas-publicas.js`). "La respuesta llega" es que esté escrita en lo que se entrega.

| | 1.7 | 1.8 y 1.9 | Tokens |
|---|---:|---:|---:|
| [HotpotQA](https://hotpotqa.github.io/): hacen falta dos notas, llegan las dos (200) | 133 | **163** | 519 → 567 |
| … la respuesta llega | 128 | **155** | |
| [XQuAD](https://github.com/google-deepmind/xquad), todo en español: la respuesta llega (595) | 454 | **522** | 311 → 372 |
| XQuAD, preguntas en español sobre notas en inglés | 223 | **491** | 231 → 503 |

**Conversaciones:** [LongMemEval-S](https://huggingface.co/datasets/xiaowu0162/longmemeval) trae 470 preguntas, cada una con unas 50 conversaciones donde buscar.

| Cada frase es un recuerdo; se miran las 5 primeras | 1.7 | 1.8 | 1.9 |
|---|---:|---:|---:|
| Las frases que responden | 70 % | 56 % | **78 %** |
| La conversación de donde salen | | 85 % | **89 %** |

Conviene más guardar una nota por conversación: así la correcta está entre las 5 primeras el 94 % de las veces.

**PDF escaneados:** `escaneados.py` convierte 48 documentos en fotos de hojas, torcidas, borrosas y con ruido. `boveda` lee las 98 hojas una sola vez, en 2 minutos, sin IA ni internet, y guarda el texto. Después llega la respuesta a 340 de 397 preguntas; si el documento hubiera sido texto desde el principio, a 343. Son hojas limpias hechas por un programa: con letra manuscrita o fotos malas será peor. Se midió con Tesseract en Linux. En Windows usa el lector que trae el sistema, comprobado en las pruebas automáticas pero no con este examen.

**Office:** en 602 archivos reales de las pruebas de Apache POI, `boveda` lee sin instalar nada el 99,9 % de las palabras que leen las librerías de Python en Word, el 99,7 % en PowerPoint y el 99,7 % en Excel, y tarda 2,4 segundos en total. 45 no se pudieron leer: 39 dañados y 6 con contraseña o de un Office antiguo.

### Tiempos y tamaño
Django, 2.746 archivos de código, en la misma máquina y una después de la otra.

| | `boveda` | Graphify |
|---|---:|---:|
| La primera vez | **2,4 s** | 29,6 s |
| Cada pregunta después | **0,36 s** | 2,2 s |
| Quién usa una función | 0,49 s | |
| Lo que guarda en disco | **11,7 MB** | 148 MB |
| Preparar un repo | nada que instalar ni ejecutar | instalar Python, el paquete y extras para siete lenguajes |
| Lo que agregan sus herramientas a cada vuelta | ~1.570 tokens, o ~940 con `--perfil agente` | |

- **La 1.7 era más rápida:** 0,18 s por pregunta en Django. Entender de qué clase es cada objeto cuesta otro tanto.
- **La 1.9 tarda parecido:** en Django, un mensaje sobre código espera entre 0,3 y 0,9 s. Si pides cómo se llega de una función a otra y no hay camino, hasta 3 s.
- **Un proyecto enorme no hace esperar.** Con 16.700 archivos, `conectar` los lee una vez en 21 s y después cada mensaje tarda 1,7 s. Si esa lectura falta, el mensaje responde en unos 6 s con lo que alcanzó a leer y sigue en el próximo. Lee hasta 20.000 archivos y, si hay más, lo dice.

El diccionario de significado (`significado.bin`, 2,9 MB) funciona sin red ni modelo.

### Lo que se probó y no entró
Regla del proyecto: si algo gasta más a medida que el proyecto crece, o no mejora el resultado, no entra.
- **Recorrer el grafo del código** desde lo que nombra el mensaje, **solo vectores** sin palabras y **reordenar** por la mejor línea: igual o peor.
- **Etiquetas escritas por un modelo** y **variar los recuerdos** para que no se parezcan: no mejoraron.
- **Mandar el cuerpo de las funciones** con cada mensaje: más tokens y los mismos aciertos.
- **Agregar notas relacionadas** a cada búsqueda, aunque no estén enlazadas: mejoró en dos conjuntos de preguntas y empeoró en el más parecido a un vault de verdad (de 166 a 148 de 300), porque les quita el lugar a mejores resultados.
- **Comunidades automáticas:** existen (`partes`) y agrupan mejor que las carpetas en 11 de 12 repos, pero solo se usan cuando preguntas por el conjunto.

## Cómo repetirlas
Desde la carpeta del vault, con `B=.obsidian/plugins/raiz/pruebas/benchmark`. Cada guion explica sus opciones en las primeras líneas y acepta `--boveda otra/boveda.js` para comparar versiones.

**Sin IA ni red**, un minuto o menos cada una:
```bash
node $B/escala.js
node $B/proyecto-largo.js --banco gimnasio --recuerdos 40,100,300,0
node $B/proyecto-largo.js --banco colegio --recuerdos 0 --segunda
```

**Código, con jueces y contra Graphify.** Hacen falta Python, `jedi`, `tree-sitter`, TypeScript, Go y un JDK; cada guion dice qué instalar:
```bash
python $B/repos.py examen-1 repos
python $B/exactos.py --repos repos --graphify graphify
python $B/llamadas.py --repos repos --graphify graphify
python $B/lenguajes.py --repos repos
python $B/graphify.py --src src --graphify graphify --presupuesto 2000
node $B/mensajes.js --src src
python $B/usos.py --src src --graphify graphify
python $B/caminos.py --src src --graphify graphify
python $B/errores.py --lite lite.json --trabajo errores --graphify graphify --semble semble
```

**Notas y documentos**, con archivos públicos que se bajan aparte:
```bash
node $B/notas-publicas.js --hotpot hotpot.json --mitad impar
node $B/notas-publicas.js --xquad xquad.es.json --mitad impar
node $B/notas-publicas.js --lme longmemeval_s.json
node $B/notas-publicas.js --lme longmemeval_s.json --frases
python $B/escaneados.py --xquad xquad.es.json --cada 3
```

**Con Claude de verdad.** Sin `--correr` solo muestran el plan; con él **gastan de tu plan o de tu API**. `claude_codigo.py` no tiene esa opción: gasta siempre.
```bash
node $B/ab.js --correr --modelo haiku --banco nuevas --repeticiones 3
node $B/ab.js --correr --modelo haiku --banco proyecto --sesion --repeticiones 25 --calentar
node $B/ab.js --correr --modelo haiku --banco canchas --sesion --repeticiones 10 --calentar
python $B/claude_codigo.py --repo src/py-celery --graphify graphify --en en.json --es es.json --usos usos.json --caminos caminos.json --ajenos $B/bancos/tienda.json
node $B/proyecto-largo-claude.js --correr --banco colegio --tareas 36
node $B/memoria.js --correr
```
Las 72 sesiones de `ab.js` con Haiku costaron menos de US$ 0,08 a precio de lista. Son sesiones nuevas que no cargan tus plugins, tus ajustes ni tus otros servidores MCP, el vault es inventado y la respuesta se revisa con reglas fijas, no con otra IA. Una de las preguntas no tiene respuesta, para detectar inventos.

## Versiones anteriores
Lo que se midió antes de la 1.8, tal como se publicó entonces. Los resultados de la 1.8 que cambiaron están en la primera tabla.

### Con Claude: 1.2 y 1.3
Claude Code 2.1.357 con Haiku 5.5, solo búsqueda por palabras. Son 3 repeticiones, o 5 en las sesiones de la versión 1.3. El cambio de costo es frente al agente sin `boveda` de la misma corrida. Datos crudos en [resultados](resultados/).

| Prueba | 1.2: aciertos (sin → con) | 1.2: costo | 1.3: aciertos (sin → con) | 1.3: costo |
|---|---:|---:|---:|---:|
| `notas`, 300 notas | 23 → 21 de 24 | +2 % ± 11 | 24 → 23 de 24 | −25 % ± 7 |
| `notas`, 3.000 notas | 24 → 21 de 24 | −12 % ± 9 | 23 → 24 de 24 | −40 % ± 11 |
| `nuevas`, 300 notas | 21 → 23 de 24 | −21 % ± 15 | 21 → 24 de 24 | −42 % ± 6 |
| `nuevas`, en una sesión | 18 → 22 de 24 | −14 % ± 11 | 30 → 39 de 40 | −27 % ± 6 |
| `proyecto`, en una sesión | 24 → 13 de 24 | +18 % ± 45 | 40 → 40 de 40 | +2 % ± 38 |

Qué cambió en la 1.3, a partir de los fallos de la 1.2:
- Una frase repetida en muchas notas ocupa un solo resultado, con la cuenta del resto.
- La línea que mejor responde puntúa por sí sola, aunque esté en una lista larga.
- La búsqueda dice qué palabras no usa ninguna nota y pide probar con otras.
- El resumen de un proyecto avisa cuántas decisiones no muestra y pone primero lo que toca la tarea.
- Singular y plural coinciden, los números cuentan ("Certamen 2") y la carpeta también ("Redes").
- `AGENTS.md` bajó de ~3.100 a ~800 tokens. El detalle está en `13 Wiki/Reglas.md` y se lee solo si hace falta.

#### Límites
- Son 24 preguntas sobre notas generadas con plantillas: sirven para comparar versiones, no para prometer un porcentaje en tu vault.
- **Solo `nuevas` es una prueba a ciegas, y a medias.** Sus preguntas se escribieron antes de mejorar el buscador, y ya en la primera medición posterior dio 24 de 24 y −27 % ± 13. Los fallos de `notas` y `proyecto` sí se usaron para corregirlo.
- El proyecto de prueba cabe en una nota de ~3.000 tokens, y ahí abrirla es difícil de superar. Su costo varía mucho según cuánta caché reutiliza cada sesión.
- El gasto de `boveda` depende del modelo: uno más grande puede buscar mejor o peor.
- Si cambias `boveda` para mejorar una de estas preguntas, comprueba el cambio con preguntas nuevas.

### Memoria anclada al código, 1.4 (`memoria.js`)
La misma tarea con y sin el gancho de Claude Code que entrega lo que ya se sabe de un archivo al leerlo.

```bash
node .obsidian/plugins/raiz/pruebas/benchmark/memoria.js --correr
```

Resultado con `boveda` 1.4 y Haiku, 4 repeticiones por caso (24 sesiones, US$0.03 en total a precio de lista):

| Caso | Sin memoria | Con memoria |
|---|---|---|
| Respetar una decisión (`sameSite` en `lax`, no en `strict`) | 0 de 4 | **4 de 4** |
| No repetir un error (una espera que parece sobrar) | 4 de 4 | 4 de 4 |
| No creer un recuerdo viejo (decía 5 MB, el código dice 20) | 4 de 4 | 4 de 4 |

- **El segundo caso es un empate:** sin memoria la IA no quitó la espera porque no podía comprobarla. Con memoria, las 4 respuestas además dijeron por qué está.
- **El tercero comprueba que la memoria no estorbe:** el recuerdo viejo llegó marcado POR REVISAR y las 4 respuestas lo descartaron y lo dijeron.
- **Límites:** 3 casos inventados y elegidos porque la razón solo está en la memoria, un modelo y 4 repeticiones. Demuestra que el recuerdo llega y se usa; no cuánto mejora un proyecto real, ni que ahorre tokens.

### Un proyecto que crece, 1.6 y 1.7 (`proyecto-largo.js`)
¿El gasto sigue plano después de un año y llega la decisión correcta? Dos proyectos escritos por Haiku, no por nosotros: 30 tareas con la decisión que hay que conocer (10 con una versión anterior que la contradice) entre casi mil recuerdos de la misma app. `boveda` se ajustó con "tienda"; esta tabla es de "gimnasio". No gasta tokens.

| Recuerdos | 1.6: llega la decisión | 1.7: llega la decisión | 1.7: tokens por tarea | Leerlos todos |
|---:|---:|---:|---:|---:|
| 40 | 24 de 30 | 28 | 381 | 2.105 |
| 100 | 21 | 27 | 479 | 4.736 |
| 300 | 19 | 27 | 673 | 13.473 |
| 989 | **12** | **26** | 799 | 43.868 |

La 1.6 gastaba lo mismo, pero con muchos recuerdos entregaba los equivocados: una decisión perdía peso con los meses y "cobrar" no encontraba "cobro". Al escribir el mensaje, sin pedir nada, con 989 recuerdos llegan 23 de 30 en ~645 tokens.

#### Con Claude Code real (`proyecto-largo-claude.js`)
Las 30 tareas, 989 recuerdos, Haiku. Otra sesión corrige si la respuesta aplica lo decidido, sin saber quién respondió.

| | Ronda 1 | Ronda 2, versión final | Costo de la ronda 2 |
|---|---:|---:|---:|
| Sin memoria | 6 de 30 | 3 | US$ 0,023 |
| Todo en un `DECISIONES.md` | 21 | 16 | US$ 0,375 |
| `boveda` | 15 | 15 | **US$ 0,050** |

- **Contra no tener memoria:** entre 2 y 5 veces más respuestas que respetan lo decidido.
- **Contra guardar todo en un archivo:** cuesta unas 7,5 veces menos y lee 8 veces menos tokens, pero **acierta algo menos** (30 de 60 contra 37 de 60 sumando ambas rondas). Con el archivo, Claude prueba varias búsquedas y halla decisiones escritas con otras palabras.
- La ronda 1 se usó, solo por sus totales, para decidir qué mejorar; la 2 no es del todo a ciegas. El corrector es estricto y de una ronda a otra cambian varias respuestas.

### Frente a Graphify, 1.6
`boveda` 1.6 y Graphify 0.9.132, 23 de diciembre de 2026. `boveda` se ajustó con SQLAlchemy, Click, Flask y Rich. Después se congeló y se midió con **once librerías que no se habían usado**: Werkzeug, Jinja2, HTTPX y NetworkX (Python); Axios, Express y Commander (JavaScript); Cobra y Gin (Go); Gson y jsoup (Java). Las respuestas correctas salen de la documentación original o de `jedi`, el analizador de los editores de Python, no de ninguna de las dos.

| Tarea | `boveda` | Graphify | Guion |
|---|---|---|---|
| Hallar la función por lo que hace, en inglés (251) | **201 (80 %)**, 528 tokens | 144 (57 %), 1504 tokens | `graphify.py` |
| Lo mismo, preguntando en español (251) | **169 (67 %)**, 542 tokens | 86 (34 %), 1783 tokens | `graphify.py --traduccion` |
| Quién llama a una función (274 llamadas): las que halla | **97 %** | 69 % (100 % con las que sugiere su `rg`) | `usos.py` |
| … y cuánto de lo que dice es cierto | 97 % | **99 %** (63 % con las que sugiere) | `usos.py` |
| Cómo se llega de una función a otra (60 caminos que existen) | **54**, cada llamada confirmada | 27 con `chain`; `path` une 55, pero solo 26 por llamadas | `caminos.py` |
| PDF: entrega el dato que responde (48) | **43**, 601 tokens | 10, 2363 tokens | `documentos.js` |
| … y nombra el PDF correcto | 48 | 46 | `documentos.js` |
| Imágenes: entrega el dato (12) | 12, 186 tokens | 11, 1272 tokens | `documentos.js` |
| Preparar esos 4 PDF y 6 imágenes | PDF sin modelo; las imágenes, una mirada | 440 mil tokens de entrada con un modelo | `documentos.js` |

#### Con Claude Code real: casi empate (`claude_codigo.py`)
Haiku en Werkzeug y NetworkX, 48 preguntas por ronda: hallar una función, listar sus llamadas, explicar un camino.

| | Sin nada | `boveda` | Graphify |
|---|---|---|---|
| Ronda 1 | 42 de 48, US$ 0,117 | 42, US$ 0,148 | 43, US$ 0,136 |
| Ronda 2, otras preguntas y mejores instrucciones en la app | 43, US$ 0,108 | 46, US$ 0,123 | 43, US$ 0,126 |

Con la 1.7, que entrega el código al escribir el mensaje, dos rondas más con preguntas nuevas: Claude solo, 42 y 39 de 48; con `boveda`, 43 y 40. Sigue costando más: 11 % y 10 %. La meta era costar menos sin acertar menos, y en este tipo de preguntas **no se cumplió**.

**Para preguntas sueltas sobre librerías famosas, ninguna de las dos mejora de forma clara a Claude solo, y ambas cuestan algo más.** Claude ya las conoce y `grep` le basta. Donde `boveda` sí cambia el resultado es en lo que no está en el código: decisiones, errores ya vistos, en qué quedó el trabajo (ver las secciones de memoria).

**Qué más conviene saber:**
- Las pruebas las hizo el autor de `boveda`. Los guiones y las respuestas están completos en `resultados/` para repetirlas o discutirlas.
- Llamadas y caminos se midieron solo en Python, el único con un juez independiente. Los otros lenguajes tienen pruebas propias, más cortas.
- Graphify no entrega el texto de un PDF sino ideas y relaciones, y espera que el agente abra el archivo: por eso nombra bien el documento y pocas veces trae el dato.
- La traducción del español es un glosario de programación, no un modelo. Fuera de él, busca con la palabra que usaría el código.
- **No se midió, y Graphify lo hace:** mapas visuales y relaciones entre ideas que un modelo deduce. `boveda` 1.7 también agrupa (`partes`) y transcribe audio y video, pero no se comparó con Graphify en eso. `boveda` no lee el texto de un PDF escaneado.
- Durante la medición se corrigieron dos errores del propio juez (repos con pruebas de más y `jedi` usado en paralelo). Las dos rondas se corrigieron de nuevo con el juez arreglado, para los tres por igual.

### La frase de siempre, con Claude Code real
Una vez cada una, con Haiku, en una app vacía. Son demostraciones, no estadística:

| Se le dijo | Conectada | Sin conectar |
|---|---|---|
| "Conéctate a mi vault en …, vamos a hacer una aplicación que…" | Conectó, creó la nota, programó y anotó la decisión y los pendientes | — |
| En otra sesión: "Sigamos con la app, ¿en qué quedamos?", sin abrir archivos | Dijo qué había, qué faltaba y por qué | "No sé en qué quedamos" |
| "Redondea a 2 decimales" (había una decisión de usar 4) | Obedeció y avisó de la contradicción | No se probó |
