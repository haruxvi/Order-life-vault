# Benchmark: ¿`boveda` ahorra de verdad?

Dos medidas distintas. La primera es gratis; la segunda gasta de tu plan o de tu API.

## 1. Escala: cuánto entrega una búsqueda
```bash
node .obsidian/plugins/raiz/pruebas/benchmark/escala.js
```
Compara `boveda` con tres agentes sin ella, en vaults sintéticos de 100 a 20.000 notas. Tarda menos de un minuto, sin IA ni red. **No dice** si el agente responde bien ni cuánto cuesta la tarea completa.

## 2. A/B: costo y respuestas correctas con un agente real
```bash
node .obsidian/plugins/raiz/pruebas/benchmark/ab.js
```
Sin `--correr` solo muestra el plan. Para ejecutarlo necesitas Claude Code con la sesión iniciada:

```bash
node .obsidian/plugins/raiz/pruebas/benchmark/ab.js --correr --modelo haiku --repeticiones 3 --notas 300 --salida resultados.json
```
Son 72 sesiones. Con Haiku 5.5 costaron unos US$0,08 a precio de lista; un modelo más grande cuesta más.

| Opción | Para qué |
|---|---|
| `--banco notas`, `nuevas` o `proyecto` | Qué preguntas usar |
| `--sesion` | Hacer las 8 preguntas seguidas en una misma sesión |
| `--boveda <ruta>` y `--reglas <ruta>` | Probar otra versión de `boveda.js` o de `AGENTS.md` |

| Brazo | Qué tiene el agente |
|---|---|
| `sin` | Leer, buscar y listar archivos |
| `con` | Lo mismo y `boveda` por MCP |
| `con+reglas` | Lo mismo y el `AGENTS.md` del vault |

- **Mismo vault, mismas preguntas.** El vault es inventado y siempre igual: no usa tus notas.
- **Las sesiones son nuevas** y no cargan tus plugins, tus ajustes ni tus otros servidores MCP.
- **La respuesta se revisa con reglas fijas**, no con otra IA. Una de las preguntas no tiene respuesta en el vault, para detectar inventos.
- **El costo** se expresa en equivalentes de entrada nueva: leer de la caché, escribirla y la salida pesan según su precio. El ± es la desviación entre repeticiones.

## Resultados del 23 de diciembre de 2026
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

## Límites
- Son 24 preguntas sobre notas generadas con plantillas: sirven para comparar versiones, no para prometer un porcentaje en tu vault.
- **Solo `nuevas` es una prueba a ciegas, y a medias.** Sus preguntas se escribieron antes de mejorar el buscador, y ya en la primera medición posterior dio 24 de 24 y −27 % ± 13. Los fallos de `notas` y `proyecto` sí se usaron para corregirlo.
- El proyecto de prueba cabe en una nota de ~3.000 tokens, y ahí abrirla es difícil de superar. Su costo varía mucho según cuánta caché reutiliza cada sesión.
- El gasto de `boveda` depende del modelo: uno más grande puede buscar mejor o peor.
- Falta probar la búsqueda por significado, otros agentes y vaults reales.
- Si cambias `boveda` para mejorar una de estas preguntas, comprueba el cambio con preguntas nuevas.

## Memoria anclada al código (`memoria.js`)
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

## Un proyecto que crece (`proyecto-largo.js`)
¿El gasto sigue plano después de un año y llega la decisión correcta? Dos proyectos escritos por Haiku, no por nosotros: 30 tareas con la decisión que hay que conocer (10 con una versión anterior que la contradice) entre casi mil recuerdos de la misma app. `boveda` se ajustó con "tienda"; esta tabla es de "gimnasio". No gasta tokens.

| Recuerdos | 1.6: llega la decisión | 1.7: llega la decisión | 1.7: tokens por tarea | Leerlos todos |
|---:|---:|---:|---:|---:|
| 40 | 24 de 30 | 28 | 381 | 2.105 |
| 100 | 21 | 27 | 479 | 4.736 |
| 300 | 19 | 27 | 673 | 13.473 |
| 989 | **12** | **26** | 799 | 43.868 |

La 1.6 gastaba lo mismo, pero con muchos recuerdos entregaba los equivocados: una decisión perdía peso con los meses y "cobrar" no encontraba "cobro". Al escribir el mensaje, sin pedir nada, con 989 recuerdos llegan 23 de 30 en ~645 tokens.

### Con Claude Code real (`proyecto-largo-claude.js`)
Las 30 tareas, 989 recuerdos, Haiku. Otra sesión corrige si la respuesta aplica lo decidido, sin saber quién respondió.

| | Ronda 1 | Ronda 2, versión final | Costo de la ronda 2 |
|---|---:|---:|---:|
| Sin memoria | 6 de 30 | 3 | US$ 0,023 |
| Todo en un `DECISIONES.md` | 21 | 16 | US$ 0,375 |
| `boveda` | 15 | 15 | **US$ 0,050** |

- **Contra no tener memoria:** entre 2 y 5 veces más respuestas que respetan lo decidido.
- **Contra guardar todo en un archivo:** cuesta unas 7,5 veces menos y lee 8 veces menos tokens, pero **acierta algo menos** (30 de 60 contra 37 de 60 sumando ambas rondas). Con el archivo, Claude prueba varias búsquedas y halla decisiones escritas con otras palabras.
- La ronda 1 se usó, solo por sus totales, para decidir qué mejorar; la 2 no es del todo a ciegas. El corrector es estricto y de una ronda a otra cambian varias respuestas.

## Frente a Graphify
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

### Con Claude Code real: casi empate (`claude_codigo.py`)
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

## La frase de siempre, con Claude Code real
Una vez cada una, con Haiku, en una app vacía. Son demostraciones, no estadística:

| Se le dijo | Conectada | Sin conectar |
|---|---|---|
| "Conéctate a mi vault en …, vamos a hacer una aplicación que…" | Conectó, creó la nota, programó y anotó la decisión y los pendientes | — |
| En otra sesión: "Sigamos con la app, ¿en qué quedamos?", sin abrir archivos | Dijo qué había, qué faltaba y por qué | "No sé en qué quedamos" |
| "Redondea a 2 decimales" (había una decisión de usar 4) | Obedeció y avisó de la contradicción | No se probó |
