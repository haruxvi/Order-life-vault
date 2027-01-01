---
tipo: wiki-sistema
---
# Reglas para agentes
El detalle de `AGENTS.md`. Lee solo la sección que necesitas: `node .obsidian/plugins/raiz/boveda.js seccion "Reglas" "Flujos de trabajo"`.

## Comandos
En la terminal, desde la carpeta del vault, `…` es `node .obsidian/plugins/raiz/`. Si tu carpeta de configuración no se llama `.obsidian`, cambia esa parte.

**Para leer:**

| Necesitas | Herramienta MCP `raiz-boveda` | Sin MCP (terminal, desde la carpeta del vault) |
|---|---|---|
| Lo aprendido en sesiones anteriores (**al empezar**) | `lecciones` | `node .obsidian/plugins/raiz/boveda.js lecciones` |
| Encontrar algo (por palabras, significado, otro idioma, alias, etiqueta o propiedad) o saber qué hay pendiente | `buscar` | `… boveda.js buscar "consulta"` |
| Ver de qué trata una nota, sus secciones y las páginas que tiene dentro | `esqueleto` | `… boveda.js esqueleto "Nota"` |
| Leer solo una parte de una nota | `seccion`; si el título se repite, con la línea que da `buscar` | `… boveda.js seccion "Nota.md:45" "Título"` |
| Enlaces de una nota y quién la enlaza | `vecinos` | `… boveda.js vecinos "Nota"` |
| El vecindario de un tema, hasta 3 saltos | `explorar` | `… boveda.js explorar "Nota" --profundidad 2` |
| Un dato dentro de un PDF, Word, PowerPoint, Excel o EPUB | `buscar`, y `seccion` con la página, el título, la diapositiva o la hoja | `… boveda.js seccion "apunte.pdf" "Página 3"` |
| El texto de un PDF escaneado, un audio o un video (una vez por archivo) | — | `… boveda.js transcribir "contrato.pdf"` |
| Cómo se conectan dos notas | `camino` | `… boveda.js camino "Nota A" "Nota B"` |
| Datos diarios (sueño, peso, metas, ánimo…) | `datos` | `… boveda.js datos --desde 2026-10-01 --columnas sueno,peso` |
| Cuánto ahorraste (estimado) | `medicion` | `… boveda.js medicion` |
| Cuánto gastó de verdad Claude Code | — | `… boveda.js costo` |

**Para escribir en la wiki** (nunca reescribas una página entera: cuesta muchos tokens de salida):

| Necesitas | Herramienta MCP | Terminal |
|---|---|---|
| Página nueva, con su encabezado correcto | `crear_pagina` | `… boveda.js crear concepto "Título" --resumen "…" --fuentes "A,B" --cuerpo "…"` |
| Sumar a una sección (Menciones, Contradicciones…) | `agregar_a_seccion` | `… boveda.js agregar "Página" "Sección" "texto"` |
| Cambiar solo una sección | `reemplazar_seccion` | `… boveda.js reemplazar "Página" "Sección" "texto"` |
| Anotar en el Registro | `registrar` | `… boveda.js registrar ingesta "Título" --paginas "A,B"` |
| Cómo resultó una respuesta guardada | `marcar_resultado` | `… boveda.js marcar "Respuesta" util` |

## Proyectos y memoria persistente
Para trabajar en un proyecto de desarrollo, o dentro de un sistema de varios agentes, el vault guarda lo que no conviene perder entre sesiones. Todo se consulta con presupuesto: nunca recibes más de lo que pediste.

| Necesitas | Herramienta MCP | Terminal |
|---|---|---|
| Retomar un proyecto (estado, pendientes, decisiones y lo aprendido) | `memoria` contexto | `… boveda.js memoria contexto "tarea" --proyecto "Nombre" --presupuesto 600` |
| Ver o crear proyectos | `proyecto` lista / ver / crear | `… boveda.js proyecto crear "Nombre" --resumen "…" --repo "…" --stack a,b` |
| Dejar el estado al día | `reemplazar_seccion` | `… boveda.js reemplazar "Nombre" "Estado actual" "…"` |
| Anotar una decisión o un pendiente | `agregar_a_seccion` | `… boveda.js agregar "Nombre" "Decisiones" "- AAAA-MM-DD: qué y por qué"` |
| La regla que buscas no apareció | `memoria` mas | `… boveda.js memoria mas "sinónimos y términos formales"` |
| Guardar algo para la próxima vez | `memoria` guardar, con `cuando` | `… boveda.js memoria guardar procedimiento "…" --cuando "cómo lo pediría alguien" --proyecto "Nombre"` |
| Guardar una decisión o un error sobre un código concreto | `memoria` guardar con `archivo` | `… boveda.js memoria guardar decision "qué y por qué" --proyecto "Nombre" --archivo src/auth.js#login` |
| Saber qué se decidió sobre un archivo, antes de editarlo | `memoria` contexto con `archivo` | `… boveda.js memoria archivo src/auth.js` |
| Decir que un recuerdo POR REVISAR sigue siendo cierto | `memoria` confirmar | `… boveda.js memoria confirmar m-xxxx` |
| Ver todo lo que quedó por revisar | — | `… boveda.js memoria revisar --proyecto "Nombre"` |
| Descartar un recuerdo equivocado | `memoria` olvidar | `… boveda.js memoria olvidar m-xxxx "motivo"` |
| Una ejecución de varios agentes | `ejecucion` iniciar / evento / estado / cerrar | `… boveda.js ejecucion iniciar "meta" --tope 10 --plazo 07:40` |

Reglas:
1. **Al empezar, una sola llamada a `memoria` contexto** (con `--proyecto` si es de uno). No abras la nota del proyecto entera ni leas los registros.
2. **Al terminar, deja el proyecto al día:** reemplaza `Estado actual`, agrega a `Decisiones` y `Pendientes`.
3. **Un recuerdo es una o dos frases que sirvan otra vez** (un procedimiento, un error y su arreglo, una preferencia de la persona), no un log de lo que hiciste. Si ya existía, la herramienta lo refuerza en vez de duplicarlo. Nunca guardes claves ni contraseñas: se rechazan.
4. **En una ejecución de varios agentes:** el orquestador la inicia (recibe el id y el contexto previo), cada agente anota sus pasos con `ejecucion` evento y pide `memoria` contexto una vez por tarea, no en cada paso. Si una respuesta dice **DETENER** (se pasó el tope de gasto o el plazo), no sigas: cierra la ejecución.
5. **Perfiles MCP:** cada herramienta que expones cuesta tokens en cada vuelta. Inicia el servidor con `--perfil proyectos` para trabajar en un proyecto, `--perfil agente` para un trabajador de un sistema de varios agentes y `--perfil orquestador` para quien coordina. Sin perfil quedan las herramientas de siempre.

### Recuerdos anclados al código
Un recuerdo con `--archivo ruta#función` queda unido a ese código. Se guarda una huella y hasta 8 palabras que comparten el recuerdo y el código, nunca el código. Al consultarlo se compara con el código de hoy:

| Sale | Qué significa |
|---|---|
| Sin marca | El código es el mismo. |
| `cambió, pero sigue mencionando …` | Cambió algo, y las palabras del recuerdo siguen ahí. |
| **⚠ POR REVISAR** | Ya no están esas palabras, la función o el archivo. Comprueba el código y usa `confirmar` u `olvidar`. |
| `no está en este equipo` | No se puede comprobar aquí. |

- Es una señal, no una prueba: compara texto, no entiende el código. No nota un cambio en otro archivo, ni uno que conserva las mismas palabras.
- Escribe en el recuerdo el valor o el nombre que importa ("va en `lax`", no "va como está"): así se nota si desaparece.
- Una decisión anclada se copia sola a `Decisiones` de la nota del proyecto: no la anotes dos veces.

### Conectar una app
Desde Obsidian: abre la nota del proyecto y pulsa **🔌 Conectar la carpeta de tu app**. O dile a tu IA, en la carpeta de la app: "Conéctate a mi vault en `<ruta>`: lee su `AGENTS.md`. Vamos a hacer…". O en la terminal, desde el vault:

```bash
node .obsidian/plugins/raiz/boveda.js conectar "<carpeta de la app>" --proyecto "Nombre" --resumen "qué hace"
```

Se hace **una vez por app**. Deja allí:

| Qué | Para qué | ¿Se sube a git? |
|---|---|---|
| `.raiz/boveda.cjs` | Un puente al vault, con su ruta | No |
| Una sección en `AGENTS.md` (y en `CLAUDE.md` o `GEMINI.md` si existen). Si no tenías ninguno, también un `CLAUDE.md` de una línea que lo incluye | Le dice a la IA cómo usar la memoria, una sola vez | Como tú quieras: no lleva rutas |
| Avisos en `.claude/settings.local.json` | Claude Code recibe el estado al abrir y lo que se sabe de cada archivo al tocarlo. Además puede usar `contexto` y `memoria` sin pedir permiso | No |

Respeta lo que ya hubiera en esos archivos. `desconectar "<carpeta>"` lo quita todo y conserva la nota y los recuerdos. Funciona con IA que trabajan en tu equipo; una IA en la web no puede llegar a tu vault. Los avisos automáticos son solo de Claude Code: las demás dependen de seguir el `AGENTS.md`.

### Un solo contexto
Dentro de una app conectada, `node .raiz/boveda.cjs contexto "lo que vas a hacer"` reúne en unos 900 tokens: el estado del proyecto, los recuerdos que tocan la tarea, **las funciones que más se le parecen** (con su línea y quién las usa) y, si las hay, notas de estudio, wiki o biblioteca. El diario y lo personal no se ofrecen por esta vía.

- Puedes preguntar con otras palabras o en otro idioma: "cobrar" también busca `payment` y `charge`. Si no lo encuentra, prueba con la palabra que usaría el código.
- **Un error, pégalo completo.** La traza, las rutas, los módulos y los nombres que trae dicen dónde mirar mejor que un resumen.
- `partes` dice qué grupos de archivos trabajan juntos y por dónde se entra a cada uno; en el vault, qué temas forman tus enlaces. Se calcula solo cuando preguntas por el conjunto ("¿cómo está organizada la app?"): no gasta nada en las demás tareas ni crea enlaces.
- `usos archivo#función` lista cada línea que la llama. Sigue los imports y el tipo de cada objeto, así que `caja.cobrar()` y `cuenta.cobrar()` no se mezclan. El nombre va como te salga: `Caja.cobrar`, `caja.py:12`, `App\Caja::cobrar` o la línea donde se define. También mira las páginas y plantillas (`onclick`, `{{ pedido.total }}`) y los textos que la nombran (`add_action('init', 'menu')`). Con solo un archivo dice quién lo usa, sea código, una plantilla o un `.css`; con una tabla o función de SQL, quién la usa desde la app. Lo que no es seguro sale como "posible".
- `camino A B` dice cómo se llega de una función a otra.
- `--alcance codigo` trae solo código. Si la app tiene un grafo de Graphify (`graphify-out/graph.json`), usa sus relaciones.

### Documentos, imágenes y audio
- **PDF, Word, PowerPoint, Excel, LibreOffice, EPUB, CSV y texto:** no hay que hacer nada ni instalar nada. `buscar` lee lo que dicen y te da la página, el título, la diapositiva o la hoja; de una planilla, cada fila sale con el nombre de sus columnas. Un `.doc`, `.xls` o `.ppt` antiguo hay que guardarlo como `.docx`, `.xlsx` o `.pptx`.
- **PDF escaneados (páginas que son fotos):** `transcribir "contrato.pdf"` los lee una vez en tu equipo, sin subir nada ni gastar tokens, y deja el texto en `13 Wiki/Transcripciones`; desde entonces `buscar` los encuentra, con la página. `transcribir` solo, dice cuáles faltan. En Windows no hay que instalar nada; en Mac, `brew install tesseract tesseract-lang poppler`; en Linux, `sudo apt install tesseract-ocr tesseract-ocr-spa poppler-utils`. Puede fallar en nombres y cifras: para un dato delicado, abre la página. La letra a mano casi no la entiende: ahí la IA mira la página y la guarda con `describir "contrato.pdf" --pagina 3 "el texto, tal cual"`.
- **Imágenes:** la IA mira cada una una sola vez. `imagenes` dice cuáles faltan y `describir "imagen.png" "qué muestra y qué dice"` lo guarda en `13 Wiki/Imágenes.md`; desde entonces `buscar` las encuentra. Si la imagen cambia, `imagenes` avisa.
- **Audio y video:** `transcribir "clase.mp3"` escribe el texto en `13 Wiki/Transcripciones`, y `buscar` da la frase con su minuto. Usa Whisper en tu equipo, sin subir nada (`pip install openai-whisper` y ffmpeg; agrega `--idioma es`; `--modelo base` tarda la mitad y se equivoca más), o un `.srt` o `.vtt` con el mismo nombre. De un video solo transcribe lo que se dice.
- Lo enlazado desde una nota privada es privado: ni se busca ni se nombra.

### Recuerdos con evidencia
- **Lo nuevo manda:** si una decisión cambia, guárdala con `--reemplaza <id>` y la vieja deja de entregarse.
- Con muchos recuerdos, los primeros salen enteros y el resto en una línea corta: `memoria ver <id>` da uno completo. El id puede ir corto, como sale.
- **Una regla rara vez está escrita como la pide alguien.** Con más de 60 recuerdos, `memoria mas "otras palabras"` trae unos pocos más, sin repetir los que ya viste. Usa sinónimos y los términos con que la escribiría el equipo.
- `memoria guardar … --cuando "me equivoqué de importe y quiero borrar el pago"`: en qué situación hará falta, con palabras corrientes. No se muestra ni gasta después: solo ayuda a encontrarlo.
- `memoria guardar … --evidencia "pasa la prueba X"`: deja dicho cómo se comprobó.
- `memoria sirvio <id>`: la próxima vez sale antes.
- `memoria fallo <id> "motivo"`: sale con el aviso y más abajo. Cuando falla dos veces más de las que sirvió, **se retira**: deja de entregarse, pero sigue en `memoria revisar`.

## Páginas de la wiki
Cada página es un `.md` con este encabezado:

```yaml
---
tipo: wiki
clase: resumen      # resumen | entidad | concepto | tema | respuesta
resumen: "Una línea que diga de qué trata la página."
fuentes:
  - "[[Nombre de la fuente]]"
actualizado: 2026-10-26
revisado: false     # la persona lo cambia a true cuando lo revisa
tags:
  - wiki
---
```

Lo que escribes nace con `revisado: false`: es una **afirmación**, no un hecho. Las páginas con `revisado: true` las revisó la persona. Si dos páginas se contradicen, gana la revisada.

| Carpeta | `clase` | Contenido |
|---|---|---|
| `Resúmenes/` | `resumen` | Una página por fuente: ideas clave, datos y a qué se conecta. |
| `Entidades/` | `entidad` | Personas, lugares, herramientas, lenguajes, obras, empresas. |
| `Conceptos/` | `concepto` | Ideas, técnicas, teorías. |
| `Temas/` | `tema` | Síntesis de un tema completo: qué se sabe, qué se contradice, qué falta. Incluye temas personales ("Mi entrenamiento", "Mi sueño"). |
| `Respuestas/` | `respuesta` | Análisis o comparaciones que valió la pena guardar. |

Reglas:
- Enlaza con `[[Página]]` y reutiliza los nombres que ya están en el Índice antes de crear uno nuevo.
- Cada afirmación importante lleva su fuente: `([[Fuente]])`.
- Si una fuente nueva contradice algo, **no borres lo anterior**: agrégalo bajo `## Contradicciones`, con ambas fuentes.
- Las páginas de entidad y concepto tienen una sección `## Menciones` con una viñeta por fuente: `- [[Resumen de la fuente]]: el dato.`
- Actualiza `actualizado:` cada vez que cambies una página.

## Flujos de trabajo
**Ingerir una fuente.**
1. Lee la fuente.
2. Comenta con la persona las ideas principales, si está conversando contigo.
3. Escribe su página en `Resúmenes/`.
4. Crea o actualiza las entidades, conceptos y temas que toca. Una sola fuente puede tocar de 5 a 15 páginas.
5. Agrega una entrada al Registro.

**Responder una pregunta.**
1. Lee el Índice y abre las páginas relevantes.
2. Responde citando las páginas.
3. Si la respuesta vale la pena, guárdala en `Respuestas/` y anótala en el Registro.

**Revisar la salud.** Raíz genera `13 Wiki/Revisión.md`: huérfanas, enlaces rotos, páginas sin resumen, conceptos que se mencionan y no tienen página, y fuentes sin ingerir. Arregla lo que aparezca ahí. Busca también contradicciones y afirmaciones que las fuentes nuevas dejaron viejas.

## Registro
Va en `13 Wiki/Registro.md` y **solo se agrega al final**: nunca se reescribe. Una entrada por acción:

```
## [2026-10-26] ingesta | Título de la fuente
Páginas: [[Resumen]], [[Concepto A]], [[Entidad B]]
```

Tipos: `ingesta`, `consulta`, `revisión`, `edición`.

## Lo que hace Raíz por ti
Con Obsidian abierto, el plugin Raíz mantiene el trabajo mecánico para que no gastes tokens en él:
- **`Índice.md`** se regenera solo con el `resumen` de cada página. No lo edites a mano. Si trabajas sin Obsidian abierto, agrega tú la línea de cada página nueva: `- [[Página]] — resumen`.
- **`Datos/diario.csv`** se exporta con los datos de las notas diarias.
- **`Revisión.md`** se genera con el comando *Wiki: revisar la salud*.
