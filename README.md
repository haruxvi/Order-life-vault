# Order Life Vault

*[Español](#español) · [English](#english)*

Un vault de Obsidian para ordenar la vida personal, académica y de entrenamiento, con la IA que tú elijas: local y gratis, tu suscripción o tu API key.

---

## Español

### Qué incluye
| Apartado | Qué hace |
|---|---|
| **Inicio** | Reloj, tarjetas por área, frase del día, metas, rituales y reflexión, y un mapa de actividad del año. |
| **Notas periódicas** | Día, semana, mes, trimestre y año. Traen resúmenes y valoraciones con IA, la Rueda de la Vida, un calendario y una revisión del año. |
| **Mis metas** | Agua, comida, pasos, sueño, peso, lectura, estudio… con anillos y botones **+ / −**. Cada quien define sus propios objetivos y unidades, sin fórmulas impuestas. |
| **Entrenamiento** | Registro interactivo de series, descanso con aviso, marcas personales, progresión, constancia y un coach con IA. |
| **Académico** | Horario, promedios, la nota que te falta para aprobar (escala 1–7, configurable) y próximas evaluaciones. |
| **Estudio estilo Notion** | Páginas con portada, ícono, propiedades y subpáginas, y bases con vistas (tabla, tarjetas, lista). Dentro de cualquier nota puedes insertar páginas enlazadas, bases, tarjetas o cualquier módulo. Puedes escribir a mano o con IA. |
| **Biblioteca** | Juegos, libros, anime, manga, películas, series, videos y cursos, con portadas automáticas, filtros y un tablero por estado. |
| **Conocimiento** | Mapas de contenido, menciones sin enlazar, notas relacionadas con IA, preguntas a todo el vault y repaso espaciado. |
| **Wiki para IA y agentes** | Una base de conocimiento que mantiene la IA (patrón *LLM Wiki*): resúmenes, entidades, conceptos y temas enlazados. Trae reglas listas para agentes en `AGENTS.md`, y Raíz mantiene solo el índice, el registro y los datos. |
| **Ahorro de tokens que escala** | `boveda`, una herramienta para agentes (CLI y servidor MCP). Busca por palabras y por significado en tus notas, PDF, Word, PowerPoint, Excel y libros, aunque preguntes en español y estén en inglés. Lee y escribe por secciones, recorre el grafo y recuerda lecciones entre sesiones. Una búsqueda cuesta casi lo mismo con 100 notas que con 20.000. Mide lo que gasta, incluso cuando no conviene, y nunca deja salir las notas privadas. |
| **Proyectos y memoria para agentes** | Una nota por proyecto de desarrollo (contexto, estado actual, pendientes y decisiones) y una memoria que comparten tus agentes entre sesiones. Un agente retoma un proyecto con una sola llamada de ~600 tokens, y los sistemas de varios agentes anotan cada paso con un tope de gasto y de plazo. |
| **Privacidad que se comprueba** | Raíz muestra a dónde va el texto con cada IA. Las notas con `privado: true` o la etiqueta `privado` no salen de tu equipo salvo que tú lo permitas, y puedes limitar todo a tu red o a tu equipo. |
| **Homelab (opcional)** | Usa una IA de tu servidor, combina IAs por uso y sigue guías para llegar por VPN y sincronizar sin nube. Si no tienes servidor, nada cambia. |
| **Bandeja, agenda y etiquetas** | Captura rápida, eventos y reuniones, tareas con fecha y etiquetas organizadas. |
| **Personalización** | Imagen de fondo por nota o por apartado (también desde tu PC), tipografía para el texto, los títulos y la interfaz, y un tema sobrio de colores apagados. |

Todo lo hace el plugin propio **Raíz** (`.obsidian/plugins/raiz`), escrito en JavaScript plano y sin compilar.

### La IA, a tu elección
Haz clic en **✦ IA**, abajo a la derecha. Raíz busca lo que tienes, elige el modelo rápido y el profundo, y lo deja configurado.

| Tipo | Opciones | Costo |
|---|---|---|
| **En tu equipo** | Ollama, LM Studio | Gratis, sin límites y privado |
| **Programas en tu equipo** | OpenClaw, Jan, llama.cpp, vLLM | Corren en tu PC; si reenvían el texto a otro servicio, depende de cómo los configures |
| **Tu suscripción** | Claude Pro/Max (Claude Code), ChatGPT Plus/Pro (Codex CLI), Google (Gemini CLI), Kimi (Kimi Code CLI), OpenCode | Lo que ya pagas: cuenta en el límite de tu plan |
| **Con API key** | OpenRouter, Vercel AI Gateway, OpenAI, Anthropic, xAI (Grok), DeepSeek, Kimi (Moonshot), Qwen, Gemini, Mistral, Groq, Together, Fireworks, Perplexity, Cerebras, SambaNova, Hugging Face, NVIDIA NIM, Z.ai (GLM), MiniMax, Cohere, Azure OpenAI, OpenCode Zen | Pago por uso en tu cuenta |
| **Otro** | Cualquier API compatible con OpenAI, o cualquier programa o agente de terminal | Depende del servicio |

- **Con Ollama** los modelos se eligen según la RAM de cada equipo: uno chico con 8 GB y uno más grande con 16 GB.
- **Las suscripciones** no traen API key, así que se usan con el programa oficial de cada empresa: lo instalas e inicias sesión una vez. Solo funcionan en el computador.
- **Las API keys** quedan cifradas en el **Llavero** de Obsidian, solo en tu equipo: nunca en el vault ni en este repositorio.
- **Privacidad:** con Ollama o LM Studio en tu PC, tus notas no salen de tu equipo. Con un servicio en la nube o una suscripción, el texto que la IA analiza se envía a ese servicio.

### A dónde van tus notas
Cada IA tiene un destino y Raíz te lo muestra en **Ajustes → Raíz**. Si el texto sale de tu equipo, la barra de abajo también lo marca.

| Destino | Qué significa |
|---|---|
| **En este equipo** | No sale a ninguna parte |
| **Tu VPN** | Va a otro equipo tuyo por la VPN, si está activa |
| **Tu red local** | Va a otro equipo de tu red; Raíz avisa si va sin cifrar |
| **Programa intermedio** | Llega a un programa en tu PC, y Raíz no puede ver si lo reenvía |
| **Fuera de tu red** | Va a un servicio en internet, también con los modelos `-cloud` de Ollama |

El destino se decide por la dirección real, no por el nombre del proveedor. Lo que no se puede comprobar nunca se muestra como "en este equipo".

- **Notas privadas:** las notas con `privado: true` o la etiqueta `privado` solo van a una IA en tu equipo, salvo que actives otro destino. Los resúmenes de varias notas las dejan fuera y te avisan. El contenido queda protegido, pero el nombre de la nota sí puede viajar como contexto.
- **Límite:** puedes restringir todo a **Solo mi red y mi VPN** o a **Solo este equipo**. Vale por dispositivo.
- **Lo que reciben los agentes:** `boveda`, el CSV de datos y el índice de la wiki no entregan nada de una nota privada, tampoco de sus archivos adjuntos.

Lo comprobé con un servidor falso que anota todo lo que recibe, 10 textos únicos en notas privadas y 24 comandos de IA:

| Situación | Resultado |
|---|---|
| Sin confiar en ese destino | 0 de 10 textos privados salieron; lo público sí salió |
| Confiando en él (control) | 10 de 10 aparecieron: la prueba sí detecta fugas |
| Límite *Solo este equipo* | 0 pedidos al servidor |
| Nube como principal y otra IA para lo privado | La nube no recibió nada privado |

Las suscripciones pasan por los mismos controles, pero esta prueba no se corrió contra una cuenta real.

### Homelab (opcional)
Todo esto viene apagado. Si usas el vault normal en tu PC, no tienes que hacer nada.

- **IA en otro equipo:** Ollama o cualquier programa compatible con OpenAI (LM Studio, llama.cpp, Hermes, tu agente). La dirección se guarda solo en ese dispositivo, nunca en el vault ni en este repositorio. El botón **Probar** no envía ninguna nota y dice qué falla. Si el equipo no responde, Raíz avisa y no cambia a otra IA por su cuenta.
- **El índice no sale sin permiso:** enviarle tus notas a otro equipo en segundo plano se activa aparte.
- **Combinar IAs:** una para cada uso (modelo rápido, modelo profundo, índice y notas privadas). Por ejemplo: el chat con tu suscripción, el índice en Ollama y lo privado solo en tu equipo.
- **Guías:** [Guía homelab](00%20Dashboard/Guía%20homelab.md), con VPN (Tailscale o Headscale) en vez de abrir puertos y sincronización con Syncthing, cada una con sus costos.

Lo que falta comprobar: esto se probó con errores de red reales y un intermediario en el mismo PC, no con un segundo equipo de verdad. **Las recetas de VPN y Syncthing y el uso en el celular están sin probar**, y la guía lo dice. Si usas iPhone, Syncthing [no tiene soporte oficial en iOS](https://docs.syncthing.net/users/faq.html).

### Un vault grande no debería costar más tokens
Un agente sin mapa lee de más a medida que crece el vault. `boveda` hace que **consulte** en vez de leer. Esto entra al contexto por una búsqueda, en tokens aproximados sobre notas sintéticas:

| Notas | `boveda` | `grep`, máximo 250 líneas | Listar y abrir 3 notas |
|---:|---:|---:|---:|
| 100 | ~580 | ~23.100 | ~2.100 |
| 1.000 | ~630 | ~23.100 | ~3.700 |
| 20.000 | ~650 | ~23.100 | ~3.700 |
| 20.000, con una palabra que está en una sola nota | ~130 | **~25** | ~420 |

El costo de `boveda` casi no crece, y con palabras comunes entrega entre 3 y 6 veces menos que un agente cuidadoso. Con palabras raras, `grep` es más barato.

**Lo que importa es la tarea completa**, así que también se midió con un agente real: Claude Code con Haiku 5.5, en vaults inventados.

| Prueba | Aciertos sin `boveda` | Aciertos con `boveda` | Costo con `boveda` | Costo con `boveda` y `AGENTS.md` |
|---|---:|---:|---:|---:|
| Preguntas sueltas, 300 notas | 22 de 24 | 24 de 24 | −24 % ± 12 | −15 % ± 17 |
| Otras preguntas, 300 notas | 21 de 24 | 24 de 24 | −40 % ± 23 | −30 % ± 33 |
| Preguntas sueltas, 3.000 notas | 23 de 24 | 24 de 24 | −28 % ± 2 | −20 % ± 6 |
| 8 preguntas seguidas en una sesión | 61 de 80 | 75 de 80 | −23 % ± 15 | −11 % ± 12 |
| 8 preguntas seguidas sobre un proyecto que cabe en una nota | 280 de 280 | 280 de 280 | −17 % ± 29 | −2 % ± 37 |

- **Dónde conviene:** cuando lo que buscas está repartido entre muchas notas.
- **Dónde no es seguro:** si todo cabe en una nota corta. Ya no cuesta más, pero ahorró en 19 de 35 conversaciones; en las demás, abrirla salió más barato.
- **Falta medir** otros modelos y vaults reales.

Repítelo tú: [benchmark, límites y datos crudos](.obsidian/plugins/raiz/pruebas/benchmark/README.md). El costo pondera la caché, la entrada y la salida según su precio.

Las ideas vienen de [Lymi](https://github.com/haruxvi/Lymi), otro proyecto mío:
- El índice nunca entra completo al contexto.
- Se devuelven secciones, no archivos.
- Cada respuesta tiene un presupuesto fijo.
- El ahorro se mide, no se promete.

Raíz anota cada llamada a la IA y cada consulta de un agente, y lo muestra en **IA: ver consumo de tokens**. Para ver lo que de verdad gastó Claude Code en una carpeta, usa `boveda.js costo`, que lee sus registros sin mostrar su contenido. La lectura del registro y los pesos de costo se adaptaron de [TokenEconomizer](https://github.com/microsoft/TokenEconomizer) (Microsoft, MIT).

También incorpora ideas de varios proyectos, reescritas desde cero. Entró solo lo que mejoró el resultado sin gastar más a medida que crece el vault:
- **Escribir por secciones** en vez de reescribir páginas enteras ([Serena](https://github.com/oraios/serena)).
- **Lecciones entre sesiones**, para no volver a investigar lo mismo ([memU](https://github.com/NevaMind-AI/memU)).
- **Recorrido del grafo** que no se pierde por las notas centrales, y **quién llama a cada función** ([graphify](https://github.com/Graphify-Labs/graphify) y [Aider](https://github.com/Aider-AI/aider)).
- **Búsqueda por significado sin red ni modelo:** un diccionario de 3 MB sabe que «factura» e *invoice* hablan de lo mismo ([semble](https://github.com/MinishLab/semble)).
- **Dos notas para una respuesta:** si la primera nombra a otra, también la trae ([HippoRAG](https://github.com/OSU-NLP-Group/HippoRAG)).
- **Recuerdos que saben cuándo hacen falta** ([doc2query](https://github.com/castorini/docTTTTTquery)).

### Memoria para tus agentes y tus proyectos
Cada sesión nueva de un agente suele partir de cero: vuelve a leer el repo, repite errores ya resueltos y gasta tokens en lo que ya se sabía. Este vault le da memoria persistente, tanto a un agente que programa contigo como a un sistema de varios agentes con un orquestador.

- **`14 Proyectos`:** una nota por proyecto de desarrollo, con contexto, estado actual, pendientes, decisiones y aprendizajes. La escribes tú y también tus agentes, por secciones. El botón **Instrucciones para tu agente** copia las órdenes exactas, con la ruta de tu vault, para pegarlas en el `AGENTS.md` o `CLAUDE.md` del repo.
- **`15 Agentes`:** cada ejecución queda con su registro (una línea por evento) y un resumen con decisiones, errores y costo por agente. Además hay una memoria que comparten todos los agentes. Un panel la muestra y se actualiza solo mientras hay una ejecución en curso.

```
orquestador  ── ejecucion iniciar ──▶  el id y lo que ya se sabe de algo parecido
cada agente  ── memoria contexto  ──▶  solo lo que toca su tarea (≤ 600 tokens)
cada agente  ── ejecucion evento  ──▶  "ok · 3 eventos · $0.05 de $10"  o  DETENER
cada agente  ── memoria guardar   ──▶  un recuerdo breve; si ya existía, lo refuerza
orquestador  ── ejecucion cerrar  ──▶  el resumen en 15 Agentes/Ejecuciones
```

Lo que se midió en las pruebas:

| Prueba | Resultado |
|---|---|
| Retomar un proyecto | Una llamada: estado, pendientes, últimas decisiones, lo aprendido y las ejecuciones parecidas, dentro de un presupuesto (600 tokens por defecto) |
| Memoria con 10.000 recuerdos | El contexto respeta el presupuesto y tarda ~300 ms |
| 6 agentes anotando a la vez | 240 eventos, ninguna línea rota ni perdida |
| Una segunda ejecución | Empezó sabiendo por qué falló la primera |
| Respetar una decisión que el código no explica (Claude Code, Haiku) | Sin la memoria anclada: 0 de 4. Con ella: 4 de 4 |
| Lo que recibe cada agente trabajador | Entre 9 y 80 tokens por ejecución, sin contar su contexto inicial |
| Herramientas de un trabajador (`--perfil agente`) | 5 herramientas, ~940 tokens por vuelta, frente a ~1.570 del perfil completo |

- **Sirve con cualquier agente:** Hermes, un bot de Grok, Claude Code, Codex, OpenCode o tu propio orquestador en Python. Se conecta por MCP o por terminal, y los datos son markdown y JSON por líneas.
- **Tope de gasto y plazo:** cuando se pasan, la respuesta dice **DETENER**.
- **Nada de esto quita lo que ya hay:** sin perfil, el servidor MCP expone las mismas herramientas de siempre y cuesta lo mismo por vuelta.
- **Conecta tu app una sola vez:** dile a tu IA "conéctate a mi vault en `<ruta>`: lee su `AGENTS.md`. Vamos a hacer una aplicación que…", o usa el botón **🔌 Conectar la carpeta de tu app**. Desde entonces, `contexto "tarea"` reúne en unos 900 tokens el estado, las decisiones, los errores y qué funciones tocar. En Claude Code el estado llega solo al abrir la sesión.
- **Entiende el código en más de 45 lenguajes:** halla la función por lo que hace, aunque preguntes en español y el código esté en inglés; dice quién la llama (`usos`), aunque otras se llamen igual, y cómo se llega de una a otra (`camino`). También sigue lo que une a una app por fuera del código: rutas, plantillas, componentes, páginas web y tablas SQL. En Claude Code, si preguntas algo de eso con tus palabras, la respuesta suele llegar junto con tu mensaje y la IA no tiene que buscarla.
- **Recuerda aunque el proyecto crezca:** con mil recuerdos entrega lo que toca tu tarea en ~930 tokens, en vez de 44 mil. Con Claude real acierta más que teniendo todo en un archivo (58 de 72 tareas contra 48; sin memoria, 12) y cuesta casi 7 veces menos. En Claude Code, lo importante llega solo al escribir tu mensaje.
- **Escucha tus clases:** transcribe audio y video en tu equipo y los encuentra con el minuto (necesita Whisper).
- **Lee tus documentos y recuerda tus imágenes:** `buscar` encuentra dentro de PDF, Word, PowerPoint, Excel, LibreOffice y EPUB, sin instalar nada ni gastar tokens en prepararlos. Un PDF escaneado se lee una vez en tu equipo, sin subirlo ni gastar tokens; en Windows, sin instalar nada. Las imágenes las mira tu IA una vez y quedan buscables.
- **Recuerdos con evidencia:** los que sirven suben, los que hacen fallar avisan y se retiran.
- **Memoria anclada al código:** una decisión o un error se puede unir a un archivo o función (`--archivo src/auth.js#login`). Aparece cuando la IA va a tocar ese código y, si el código cambió y ya no coincide, sale **POR REVISAR** en vez de darse por cierta. Es una señal, no una prueba: compara texto. En otras dos tareas de la misma prueba no hubo diferencia, porque la IA acertaba igual sin ella. [Cómo se usa](<13 Wiki/Reglas.md>) y [cómo se midió](.obsidian/plugins/raiz/pruebas/benchmark/README.md).
- **Privacidad:** tus proyectos y la memoria de tus agentes no se suben a GitHub, y los recuerdos que parecen claves o contraseñas se rechazan.
- **Lo que pone el vault y lo que pones tú:** el vault aporta la memoria, el registro y el tope. La calidad de las respuestas depende del modelo y del orquestador que conectes, y `boveda` suma los costos que le informan los agentes, no ve la factura de tu proveedor.

Las reglas para los agentes están en [AGENTS.md](AGENTS.md).

### Frente a Graphify y no usar nada
[Graphify](https://github.com/Graphify-Labs/graphify) convierte tu proyecto en un mapa que la IA puede consultar. A las dos se les preguntó lo mismo y, siempre que se pudo, decidieron jueces ajenos: compiladores, errores reales ya resueltos y documentación oficial.

| Prueba | `boveda` | Graphify |
|---|---|---|
| Quién llama a una función, aunque otras se llamen igual (600) | **559 respuestas perfectas**, 229 tokens | 337, 709 tokens |
| Lo mismo en 36 lenguajes, con nombres que no se repiten (2.115) | **1.941 perfectas**, 141 tokens | 853, **71 tokens** |
| Quién la usa desde una página web o una plantilla (62) | **54**, y 4 de más | 12 |
| Hallar una función por lo que hace, en ocho librerías sin usar: en inglés y en español (200 en cada idioma) | **144** y **140**, ~380 tokens | 94 y 56, ~1.500 tokens |
| De un error real al archivo que hay que arreglar, en primer lugar (88) | **53** | 18 |
| Lo mismo con Claude: aciertos y costo (70). Claude solo: 64, US$ 0,150 | 65, **US$ 0,138** | 64, US$ 0,155 |
| Preguntas sueltas sobre librerías famosas, con Claude (96). Claude solo: 90, US$ 0,240 | **92, US$ 0,170** | 84, US$ 0,248 |
| El dato que está dentro de un PDF (48) | **43**, 536 tokens | 10, 2.363 tokens |
| Leer un proyecto de 2.746 archivos por primera vez | **2,4 s** | 29,6 s |

- **Dónde Graphify hace más:** mapas visuales y relaciones entre ideas que deduce un modelo. `boveda` no hace ninguna de las dos.
- **En librerías famosas solo ahorra:** Claude ya acierta casi todo por su cuenta. Con `boveda` acierta lo mismo y cuesta 29 % menos.
- **Lo midió quien hizo `boveda`.** Los exámenes se corrieron una sola vez, con proyectos que no se habían mirado, y todo se puede repetir: [resultados, límites y guiones](.obsidian/plugins/raiz/pruebas/benchmark/README.md). No se comparó con las demás herramientas que dieron ideas, salvo semble.

### Instalación
1. Descarga o clona este repositorio y ábrelo en [Obsidian](https://obsidian.md) como vault. Necesitas una versión reciente: 1.9 o superior para las bases, y la última para el Llavero.
2. Cuando Obsidian lo pida, activa los plugins de la comunidad.
3. Instala desde la tienda los dos plugins que no vienen incluidos (ver [TERCEROS.md](TERCEROS.md)).
4. Configura la IA con **✦ IA**. Si eliges Ollama: `Ctrl+P` → **Raíz: Descargar modelos de IA recomendados**.
5. Abre **00 Dashboard → Inicio**. La guía completa está en [00 Dashboard/Guía Raíz.md](00%20Dashboard/Guía%20Raíz.md).

En el iPhone o Android todo funciona menos la IA local: usa un proveedor con API, o la IA de tu PC por VPN (ver la [Guía homelab](00%20Dashboard/Guía%20homelab.md); en el celular está sin probar).

### Comprobar que todo funciona
Las pruebas viven en [.obsidian/plugins/raiz/pruebas](.obsidian/plugins/raiz/pruebas/README.md) y solo necesitan Node.js:

```bash
node .obsidian/plugins/raiz/pruebas/correr.js
```

En cerca de un minuto comprueban el plugin y la herramienta para agentes sin abrir Obsidian. GitHub las corre solas en cada cambio, en Linux y Windows. Con Obsidian abierto con el puerto de depuración, `pruebas/obsidian/correr.js` prueba también lo que se ve: cada panel, los botones, las notas privadas, la red de verdad y una carrera completa al estilo Notion con unas 280 páginas. Al terminar deja tu vault como estaba.

### Carpetas
| Carpeta | Contenido |
|---|---|
| `00 Bandeja` | Capturas rápidas por procesar |
| `00 Dashboard` | Inicio, guía, frases y Mi espacio |
| `01 Diario` … `05 Anual` | Notas del día, la semana, el mes, el trimestre y el año |
| `06 Plantillas` | Plantillas, fondos (`Banners`) y tus imágenes (`Portadas`, que no se suben) |
| `08 Académico` | Asignaturas, panel académico y páginas de estudio |
| `09 Entrenamiento` | Rutinas y panel de entrenamiento |
| `10 Agenda` | Eventos y reuniones |
| `11 Biblioteca` | Juegos, libros, anime, manga, películas, series, videos y cursos |
| `12 Conocimiento` | Notas, mapas de contenido, etiquetas y repaso (las escribes tú) |
| `13 Wiki` | Wiki mantenida por la IA: índice, registro, fuentes, resúmenes, entidades, conceptos, temas y respuestas |
| `14 Proyectos` | Tus proyectos de desarrollo, que escriben tú y tus agentes |
| `15 Agentes` | Ejecuciones, registros y memoria de tus agentes |

### Qué no se sube a este repositorio
Tus API keys, las fuentes de `13 Wiki/Fuentes` y los datos de `13 Wiki/Datos`, tus imágenes de `06 Plantillas/Portadas`, las portadas descargadas de la biblioteca, tus fuentes propias, el índice de la IA (`vectores.json`), la caché y la medición de `boveda`, el texto de tus audios, PDF escaneados e imágenes, tus proyectos y la memoria y los registros de tus agentes (solo se suben sus paneles), las direcciones de tus equipos y tus ajustes de privacidad, tu registro de consumo y el estado de tu espacio de trabajo.

### Aviso sobre software de terceros
Los plugins de la comunidad que vienen en `.obsidian/plugins` **no son de mi autoría**. Pertenecen a sus autores y se incluyen sin modificaciones, cada uno con su licencia original. Los servicios y programas de IA externos se rigen por sus propios términos. El detalle está en **[TERCEROS.md](TERCEROS.md)**.

---

## English

An Obsidian vault for organizing personal, academic and training life, with the AI of your choice: local and free, your subscription, or your own API key. The vault's content and interface are in Spanish.

### What's inside
| Area | What it does |
|---|---|
| **Home** | A clock, area cards, a daily quote, goals, rituals and reflection, and a yearly activity heatmap. |
| **Periodic notes** | Day, week, month, quarter and year. They include AI summaries and ratings, a Wheel of Life, a calendar and a yearly review. |
| **My goals** | Water, food, steps, sleep, weight, reading, study… shown as rings with **+ / −** buttons. Everyone sets their own targets and units, with no imposed formulas. |
| **Training** | Interactive set logging, rest timer with alerts, personal records, progression, consistency and an AI coach. |
| **Academics** | Class schedule, averages, the grade you still need to pass (1–7 scale, configurable) and upcoming exams. |
| **Notion-style study** | Pages with a cover, an icon, properties and subpages, plus databases with views (table, cards, list). Inside any note you can insert linked pages, databases, page cards or any module. Write by hand or with AI. |
| **Library** | Games, books, anime, manga, movies, series, videos and courses, with automatic covers, filters and a status board. |
| **Knowledge** | Maps of content, unlinked mentions, AI-related notes, questions over the whole vault and spaced repetition. |
| **Wiki for AI and agents** | A knowledge base maintained by the AI (the *LLM Wiki* pattern): linked summaries, entities, concepts and topics. It comes with ready-made rules for agents in `AGENTS.md`, and Raíz keeps the index, log and data up to date by itself. |
| **Token savings that scale** | `boveda`, a tool for agents (CLI and MCP server). It searches your notes, PDFs, Word, PowerPoint, Excel files and books by keyword and by meaning, even if you ask in Spanish and they're in English. It reads and writes by section, walks the graph and remembers lessons across sessions. A search costs almost the same with 100 notes as with 20,000. It measures what it spends, even when it isn't worth it, and never lets private notes out. |
| **Projects and memory for agents** | One note per development project (context, current status, to-dos and decisions) and a memory your agents share across sessions. An agent picks up a project with a single ~600-token call, and multi-agent systems log every step under a spending cap and a deadline. |
| **Privacy you can verify** | Raíz shows where the text goes with each AI. Notes with `privado: true` or the `privado` tag stay on your computer unless you allow otherwise, and you can limit everything to your network or your computer. |
| **Homelab (optional)** | Use an AI on your server, combine AIs by use, and follow guides to connect over VPN and sync without a cloud. Without a server, nothing changes. |
| **Inbox, agenda and tags** | Quick capture, events and meetings, dated tasks and organized tags. |
| **Customization** | A background image per note or per section (including images from your PC), typography for body text, headings and the interface, and a calm theme with muted colors. |

All of it is handled by my own plugin, **Raíz** (`.obsidian/plugins/raiz`), written in plain JavaScript with no build step.

### Your AI, your choice
Click **✦ IA** in the bottom right corner. Raíz finds what you have, picks the fast and deep models, and sets everything up.

| Type | Options | Cost |
|---|---|---|
| **On your machine** | Ollama, LM Studio | Free, unlimited and private |
| **Programs on your machine** | OpenClaw, Jan, llama.cpp, vLLM | They run on your computer; whether they forward the text to another service depends on how you set them up |
| **Your subscription** | Claude Pro/Max (Claude Code), ChatGPT Plus/Pro (Codex CLI), Google (Gemini CLI), Kimi (Kimi Code CLI), OpenCode | What you already pay for; counts toward your plan's limits |
| **With an API key** | OpenRouter, Vercel AI Gateway, OpenAI, Anthropic, xAI (Grok), DeepSeek, Kimi (Moonshot), Qwen, Gemini, Mistral, Groq, Together, Fireworks, Perplexity, Cerebras, SambaNova, Hugging Face, NVIDIA NIM, Z.ai (GLM), MiniMax, Cohere, Azure OpenAI, OpenCode Zen | Pay as you go on your account |
| **Other** | Any OpenAI-compatible API, or any command-line program or agent | Depends on the service |

- **With Ollama**, models are chosen from each machine's RAM: a small one with 8 GB and a bigger one with 16 GB.
- **Subscriptions** don't come with an API key, so they run through each company's official program: install it and sign in once. They only work on a computer.
- **API keys** are stored encrypted in Obsidian's **keychain**, on your device only. They never end up in the vault or in this repository.
- **Privacy:** with Ollama or LM Studio on your computer, your notes never leave it. With a cloud service or a subscription, the text the AI analyzes is sent to that service.

### Where your notes go
Each AI has a destination, and Raíz shows it in **Settings → Raíz**. If the text leaves your computer, the status bar marks it too.

| Destination | What it means |
|---|---|
| **En este equipo** (this computer) | It goes nowhere |
| **Tu VPN** (your VPN) | It goes to another of your machines over the VPN, if it's active |
| **Tu red local** (your local network) | It goes to another machine on your network; Raíz warns you if it's unencrypted |
| **Programa intermedio** (a program in between) | It reaches a program on your computer, and Raíz can't see whether it forwards it |
| **Fuera de tu red** (outside your network) | It goes to a service on the internet, including Ollama's `-cloud` models |

The destination comes from the real address, not the provider's name. Anything that can't be verified is never shown as "this computer".

- **Private notes:** notes with `privado: true` or the `privado` tag only go to an AI on your computer unless you enable another destination. Summaries of several notes leave them out and tell you so. The content is protected, but a note's name can still travel as context.
- **Limit:** you can restrict everything to your network and VPN, or to this computer. It applies per device.
- **What agents get:** `boveda`, the data CSV and the wiki index hand out nothing from a private note, including its attachments.

I tested this with a fake server that logs everything it receives, 10 unique strings in private notes and 24 AI commands:

| Scenario | Result |
|---|---|
| Without trusting that destination | 0 of 10 private strings got out; public text did |
| Trusting it (control) | 10 of 10 appeared, so the test does detect leaks |
| Limit set to this computer only | 0 requests to the server |
| Cloud as the main AI and another AI for private notes | The cloud received nothing private |

Subscriptions go through the same checks, but this test didn't run against a real account.

### Homelab (optional)
All of this is off by default. If you use the vault normally on your computer, there's nothing to do.

- **AI on another machine:** Ollama or anything OpenAI-compatible (LM Studio, llama.cpp, Hermes, your own agent). The address is stored on that device only, never in the vault or this repository. The test button sends no notes and tells you what's wrong. If the machine doesn't respond, Raíz warns you and doesn't switch to another AI on its own.
- **The index doesn't leave without permission:** sending your notes to another machine in the background is a separate switch.
- **Combine AIs:** one per use (fast model, deep model, index and private notes). For example: chat with your subscription, the index on Ollama and private notes on your computer only.
- **Guides:** the [homelab guide](00%20Dashboard/Guía%20homelab.md) (in Spanish), with a VPN (Tailscale or Headscale) instead of open ports and syncing with Syncthing, each with its costs.

What's still unverified: this was tested with real network errors and a relay on the same computer, not with an actual second machine. **The VPN and Syncthing recipes and mobile use are untested**, and the guide says so. On iPhone, Syncthing [has no official iOS support](https://docs.syncthing.net/users/faq.html).

### A bigger vault shouldn't cost more tokens
An agent without a map reads too much as the vault grows. `boveda` makes it **query** instead of read. This is what one search adds to the context, in approximate tokens on synthetic notes:

| Notes | `boveda` | `grep`, 250 lines at most | List files and open 3 |
|---:|---:|---:|---:|
| 100 | ~580 | ~23,100 | ~2,100 |
| 1,000 | ~630 | ~23,100 | ~3,700 |
| 20,000 | ~650 | ~23,100 | ~3,700 |
| 20,000, with a word found in a single note | ~130 | **~25** | ~420 |

The cost of `boveda` barely grows, and with common words it returns 3 to 6 times less than a careful agent reads. With rare words, `grep` is cheaper.

**What matters is the whole task**, so it was also measured with a real agent: Claude Code with Haiku 5.5, on made-up vaults.

| Test | Correct without `boveda` | Correct with `boveda` | Cost with `boveda` | Cost with `boveda` and `AGENTS.md` |
|---|---:|---:|---:|---:|
| One-off questions, 300 notes | 22 of 24 | 24 of 24 | −24% ± 12 | −15% ± 17 |
| Other questions, 300 notes | 21 of 24 | 24 of 24 | −40% ± 23 | −30% ± 33 |
| One-off questions, 3,000 notes | 23 of 24 | 24 of 24 | −28% ± 2 | −20% ± 6 |
| 8 questions in a row in one session | 61 of 80 | 75 of 80 | −23% ± 15 | −11% ± 12 |
| 8 questions in a row about a project that fits in one note | 280 of 280 | 280 of 280 | −17% ± 29 | −2% ± 37 |

- **Where it pays off:** when what you're looking for is spread across many notes.
- **Where it isn't certain:** if everything fits in one short note. It no longer costs more, but it saved in 19 of 35 conversations; in the others, opening the note was cheaper.
- **Still to be measured:** other models and real vaults.

Run it yourself: [benchmark, limits and raw data](.obsidian/plugins/raiz/pruebas/benchmark/README.md) (in Spanish). Cost weighs cache, input and output by their price.

The ideas come from [Lymi](https://github.com/haruxvi/Lymi), another project of mine:
- The index never enters the context whole.
- Sections are returned, not files.
- Every answer has a fixed budget.
- Savings are measured, not promised.

Raíz logs every AI call and every agent query, and shows them in **IA: ver consumo de tokens**. To see what Claude Code really spent in a folder, run `boveda.js costo`, which reads its logs without showing their content. The log reading and cost weights are adapted from [TokenEconomizer](https://github.com/microsoft/TokenEconomizer) (Microsoft, MIT).

It also takes ideas from several projects, rewritten from scratch. Only what improved results without costing more as the vault grows made it in:
- **Writing by section** instead of rewriting whole pages ([Serena](https://github.com/oraios/serena)).
- **Lessons across sessions**, so the agent doesn't research the same thing twice ([memU](https://github.com/NevaMind-AI/memU)).
- **Graph walking** that doesn't get lost through hub notes, and **who calls each function** ([graphify](https://github.com/Graphify-Labs/graphify) and [Aider](https://github.com/Aider-AI/aider)).
- **Search by meaning with no network or model:** a 3 MB dictionary knows that *factura* and "invoice" are about the same thing ([semble](https://github.com/MinishLab/semble)).
- **Two notes for one answer:** if the first one names another, it brings that one too ([HippoRAG](https://github.com/OSU-NLP-Group/HippoRAG)).
- **Memories that know when they're needed** ([doc2query](https://github.com/castorini/docTTTTTquery)).

### Memory for your agents and your projects
Every new agent session tends to start from scratch: it rereads the repo, repeats mistakes that were already fixed and spends tokens on what was already known. This vault gives it persistent memory, both for an agent that codes with you and for a multi-agent system with an orchestrator.

- **`14 Proyectos`:** one note per development project, with context, current status, to-dos, decisions and lessons learned. You write it and so do your agents, by section. The **Instrucciones para tu agente** button copies the exact commands, with your vault's path, to paste into the repo's `AGENTS.md` or `CLAUDE.md`.
- **`15 Agentes`:** every run keeps its log (one line per event) and a summary with decisions, errors and cost per agent. There is also a memory shared by all your agents. A panel shows it all and refreshes itself while a run is in progress.

```
orchestrator ── ejecucion iniciar ──▶  the run id and what's already known about similar work
each agent   ── memoria contexto  ──▶  only what its task needs (≤ 600 tokens)
each agent   ── ejecucion evento  ──▶  "ok · 3 eventos · $0.05 de $10"  or  DETENER (stop)
each agent   ── memoria guardar   ──▶  a short memory; if it already existed, it gets reinforced
orchestrator ── ejecucion cerrar  ──▶  the summary in 15 Agentes/Ejecuciones
```

What the tests measured:

| Test | Result |
|---|---|
| Picking up a project | One call: status, to-dos, latest decisions, lessons and similar runs, within a budget (600 tokens by default) |
| Memory with 10,000 entries | The context stays within budget and takes ~300 ms |
| 6 agents logging at the same time | 240 events, no broken or lost lines |
| A second run | It started out knowing why the first one failed |
| Respecting a decision the code doesn't explain (Claude Code, Haiku) | Without anchored memory: 0 of 4. With it: 4 of 4 |
| What each worker agent receives | Between 9 and 80 tokens per run, not counting its initial context |
| A worker's tools (`--perfil agente`) | 5 tools, ~940 tokens per turn, versus ~1,570 for the full profile |

- **Works with any agent:** Hermes, a Grok bot, Claude Code, Codex, OpenCode or your own Python orchestrator. It connects over MCP or the command line, and the data is plain markdown and JSON lines.
- **Spending cap and deadline:** once either is passed, the answer says **DETENER** (stop).
- **Nothing existing is lost:** without a profile, the MCP server exposes the same tools as before and costs the same per turn.
- **Connect your app once:** tell your AI "connect to my vault at `<path>`: read its `AGENTS.md`. We're going to build an app that…", or use the **🔌 Conectar la carpeta de tu app** button. From then on, `contexto "task"` gathers status, decisions, past errors and which functions to touch in about 900 tokens. In Claude Code the status arrives by itself when a session opens.
- **Understands code in more than 45 languages:** finds a function by what it does, even if you ask in Spanish and the code is in English; tells you who calls it (`usos`), even if others share its name, and how one function reaches another (`camino`). It also follows what ties an app together outside the code: routes, templates, components, web pages and SQL tables. In Claude Code, if you ask any of that in your own words, the answer usually arrives with your message and the AI doesn't have to look for it.
- **Remembers as the project grows:** with a thousand memories it hands over what your task needs in ~930 tokens instead of 44,000. With real Claude it gets more right than keeping everything in one file (58 of 72 tasks versus 48; without memory, 12) and costs almost 7 times less. In Claude Code, what matters arrives on its own when you send a message.
- **Listens to your classes:** transcribes audio and video on your computer and finds them by the minute (needs Whisper).
- **Reads your documents and remembers your images:** `buscar` searches inside PDF, Word, PowerPoint, Excel, LibreOffice and EPUB files, with nothing to install and no tokens spent preparing them. A scanned PDF is read once on your computer, with no upload and no tokens; on Windows, with nothing to install. Your AI looks at each image once and it becomes searchable.
- **Memories with evidence:** the ones that help rise, the ones that cause failures carry a warning and get retired.
- **Memory anchored to code:** a decision or an error can be tied to a file or function (`--archivo src/auth.js#login`). It shows up when the AI is about to touch that code and, if the code changed and no longer matches, it's flagged **POR REVISAR** (needs review) instead of being taken as true. It's a hint, not proof: it compares text. In two other tasks of the same test it made no difference, because the AI got them right without it. [How to use it](<13 Wiki/Reglas.md>) and [how it was measured](.obsidian/plugins/raiz/pruebas/benchmark/README.md) (in Spanish).
- **Privacy:** your projects and your agents' memory are not uploaded to GitHub, and memories that look like keys or passwords are rejected.
- **What the vault provides and what you provide:** the vault brings the memory, the log and the cap. Answer quality depends on the model and the orchestrator you connect, and `boveda` adds up the costs your agents report; it can't see your provider's bill.

The rules for agents are in [AGENTS.md](AGENTS.md).

### Compared with Graphify and with using nothing
[Graphify](https://github.com/Graphify-Labs/graphify) turns your project into a map the AI can query. Both were asked the same questions and, wherever possible, the judges were independent: compilers, real bugs that were already fixed, and official documentation.

| Test | `boveda` | Graphify |
|---|---|---|
| Who calls a function, even if others share its name (600) | **559 perfect answers**, 229 tokens | 337, 709 tokens |
| The same in 36 languages, with names that don't repeat (2,115) | **1,941 perfect**, 141 tokens | 853, **71 tokens** |
| Who uses it from a web page or a template (62) | **54**, plus 4 wrong | 12 |
| Finding a function by what it does, in eight unseen libraries: in English and in Spanish (200 in each language) | **144** and **140**, ~380 tokens | 94 and 56, ~1,500 tokens |
| From a real bug to the file that needs fixing, ranked first (88) | **53** | 18 |
| The same with Claude: right answers and cost (70). Claude alone: 64, US$0.150 | 65, **US$0.138** | 64, US$0.155 |
| One-off questions about famous libraries, with Claude (96). Claude alone: 90, US$0.240 | **92, US$0.170** | 84, US$0.248 |
| A fact inside a PDF (48) | **43**, 536 tokens | 10, 2,363 tokens |
| Reading a 2,746-file project for the first time | **2.4 s** | 29.6 s |

- **Where Graphify does more:** visual maps and relationships between ideas inferred by a model. `boveda` does neither.
- **On famous libraries it only saves money:** Claude already gets almost everything right on its own. With `boveda` it is just as accurate and costs 29% less.
- **The author of `boveda` ran these tests.** The exams were run only once, on projects nobody had looked at, and everything can be repeated: [results, limits and scripts](.obsidian/plugins/raiz/pruebas/benchmark/README.md) (in Spanish). The other tools that contributed ideas were not compared, except semble.

### Getting started
1. Download or clone this repository and open it in [Obsidian](https://obsidian.md) as a vault. Use a recent version: 1.9 or later for databases, and the latest one for the keychain.
2. Enable community plugins when Obsidian asks.
3. Install the two plugins that are not bundled from the community store (see [THIRD_PARTY.md](THIRD_PARTY.md)).
4. Set up the AI with **✦ IA**. If you pick Ollama, run `Ctrl+P` → **Raíz: Descargar modelos de IA recomendados** (download recommended AI models).
5. Open **00 Dashboard → Inicio**. The full guide, in Spanish, is in [00 Dashboard/Guía Raíz.md](00%20Dashboard/Guía%20Raíz.md).

On iPhone or Android everything works except local AI: use an API provider, or your computer's AI over a VPN (see the [homelab guide](00%20Dashboard/Guía%20homelab.md); untested on mobile).

### Checking that everything works
The tests live in [.obsidian/plugins/raiz/pruebas](.obsidian/plugins/raiz/pruebas/README.md) (in Spanish) and only need Node.js:

```bash
node .obsidian/plugins/raiz/pruebas/correr.js
```

In about a minute they check the plugin and the agent tool without opening Obsidian. GitHub runs them on every change, on Linux and Windows. With Obsidian open on the debugging port, `pruebas/obsidian/correr.js` also tests what you see: every panel, the buttons, private notes, the real network and a full Notion-style degree with about 280 pages. When it finishes, your vault is left as it was.

### Folders
| Folder | Contents |
|---|---|
| `00 Bandeja` | Inbox: quick captures to process |
| `00 Dashboard` | Home, guide, quotes and personal space |
| `01 Diario` … `05 Anual` | Daily, weekly, monthly, quarterly and yearly notes |
| `06 Plantillas` | Templates, backgrounds (`Banners`) and your own images (`Portadas`, not uploaded) |
| `08 Académico` | Courses, academic dashboard and study pages |
| `09 Entrenamiento` | Routines and training dashboard |
| `10 Agenda` | Events and meetings |
| `11 Biblioteca` | Games, books, anime, manga, movies, series, videos and courses |
| `12 Conocimiento` | Notes, maps of content, tags and review (written by you) |
| `13 Wiki` | AI-maintained wiki: index, log, sources, summaries, entities, concepts, topics and answers |
| `14 Proyectos` | Your development projects, written by you and your agents |
| `15 Agentes` | Your agents' runs, logs and memory |

### What is not in this repository
Your API keys, the sources in `13 Wiki/Fuentes` and the data in `13 Wiki/Datos`, your images in `06 Plantillas/Portadas`, library covers downloaded from external services, your own font files, the AI index (`vectores.json`), the cache and measurements of `boveda`, the text of your audio, scanned PDFs and images, your projects and your agents' memory and logs (only their panels are included), your machines' addresses and your privacy settings, your usage log and your workspace state.

### Third-party software notice
The community plugins bundled in `.obsidian/plugins` were **not written by me**. They belong to their respective authors and are included unmodified, each under its original license. External AI services and programs are governed by their own terms. Details are in **[THIRD_PARTY.md](THIRD_PARTY.md)**.
