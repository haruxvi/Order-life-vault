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

## Encontrar código, frente a Graphify (`graphify.py`)
160 funciones reales de SQLAlchemy, Click, Flask y Rich. Se borra toda la documentación del código y se pregunta con la primera frase de la documentación de cada función: acierta quien devuelva esa función. No usa modelos ni gasta tokens; las instrucciones están en el propio archivo.

Resultado con `boveda` 1.5 y Graphify 0.9.132 (solo código, sin modelos):

| | Tope 600 tokens | Tope 2000 (el de fábrica de Graphify) |
|---|---|---|
| `boveda`: función correcta | **131 de 160 (82 %)**, 428 tokens | **131 de 160 (82 %)**, 434 tokens |
| Graphify: función correcta | 93 de 160 (58 %), 521 tokens | 99 de 160 (62 %), 1613 tokens |
| `boveda`: entre las 3 primeras | 87 | 87 |
| Graphify: entre las 3 primeras | 45 | 45 |

Con el tope de 2000, 44 las encontró solo `boveda` y 12 solo Graphify.

**Qué no demuestra:**
- Mide **una sola tarea**: hallar una función a partir de una descripción en inglés. No mide lo que mejor hace Graphify: relaciones entre partes lejanas, caminos, comunidades, PDF e imágenes, ni su extracción con modelos.
- Solo Python. Una descripción se parece a su función más que una petición real.
- La prueba la hizo el autor de una de las dos herramientas. El guion está completo para que cualquiera la repita o la discuta.
- `boveda` busca palabras: si preguntas "cobro" y el código dice `payment`, no lo encuentra.

## La frase de siempre, con Claude Code real
Una vez cada una, con Haiku, en una app vacía. Son demostraciones, no estadística:

| Se le dijo | Conectada | Sin conectar |
|---|---|---|
| "Conéctate a mi vault en …, vamos a hacer una aplicación que…" | Conectó, creó la nota, programó y anotó la decisión y los pendientes | — |
| En otra sesión: "Sigamos con la app, ¿en qué quedamos?", sin abrir archivos | Dijo qué había, qué faltaba y por qué | "No sé en qué quedamos" |
| "Redondea a 2 decimales" (había una decisión de usar 4) | Obedeció y avisó de la contradicción | No se probó |
