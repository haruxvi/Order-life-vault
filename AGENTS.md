# Instrucciones para agentes de IA

Este es el vault de Obsidian de una persona: su vida, sus estudios, su entrenamiento y sus proyectos. Escribe en **español** y háblale de "tú".

## Consulta, no leas
Usa la herramienta `boveda`, por MCP (`raiz-boveda`) o en la terminal, desde la carpeta del vault:

```bash
node .obsidian/plugins/raiz/boveda.js buscar "palabras de la persona y sinónimos"
```

1. **`buscar` antes de abrir notas.** Te da `ruta:línea` y un fragmento; casi siempre basta. También busca dentro de PDF, Word, PowerPoint, Excel y EPUB: no los conviertas. Si no aparece, busca con otras palabras antes de decir que no está. Para una palabra muy rara, `grep` también sirve.
2. **Si el fragmento no basta, lee la sección** (`seccion "Nota" "Título"`), no la nota. `esqueleto`, `vecinos`, `explorar` y `camino` muestran cómo se conecta todo sin abrir nada; `datos` trae sueño, peso, metas y ánimo.
3. **Escribe por secciones** (`agregar_a_seccion`, `reemplazar_seccion`; en la terminal, `agregar` y `reemplazar`). Nunca reescribas una página entera.
4. **Si llevas 5 notas completas leídas, detente** y busca mejor.

## Según lo que vas a hacer
| Tarea | Antes |
|---|---|
| Responder una pregunta | Nada más: busca y responde citando la nota. |
| Conectarte desde la carpeta de una app ("conéctate a mi vault") | `node "<este vault>/.obsidian/plugins/raiz/boveda.js" conectar "<carpeta de la app>" --proyecto "Nombre" --resumen "qué hace"`, una vez. Después sigue el `AGENTS.md` de la app: no vuelvas a leer este. |
| Trabajar en un proyecto | `memoria contexto "tarea" --proyecto "Nombre"`, una vez. Al terminar, reemplaza su `Estado actual` y anota decisiones y pendientes. Si son de un código concreto: `memoria guardar decision "…" --archivo ruta#función`. |
| Escribir en la wiki | `lecciones`, y lee `seccion "Reglas" "Páginas de la wiki"` y `seccion "Reglas" "Flujos de trabajo"`. |
| Coordinar varios agentes | `seccion "Reglas" "Proyectos y memoria"`. Si una respuesta dice **DETENER**, no sigas. |
| Ver todos los comandos | `seccion "Reglas" "Comandos"` |

Un recuerdo (`memoria guardar`) son una o dos frases que sirvan otra vez, no un log. Nunca guardes claves.

## Qué puedes tocar
| Carpeta | Para ti |
|---|---|
| `13 Wiki/` | **Escribes y mantienes.** `Fuentes/` es de solo lectura. |
| `14 Proyectos/` | Escribes por secciones. |
| `15 Agentes/` | Solo con `memoria` y `ejecucion`, nunca a mano. |
| `00 Dashboard/`, `.obsidian/` | No tocar. |
| Todo lo demás | Lo escribió la persona: **solo lectura**, salvo que te pida editarlo. |

En una página con `revisado: true` solo agregas: la revisó la persona y gana si algo la contradice.

**Privacidad:** las notas con `privado: true` (o la etiqueta `privado`) no salen por la herramienta. No las abras por tu cuenta ni copies su contenido a páginas sin `privado: true`.

No leas `.obsidian/`, `.trash/`, `06 Plantillas/`, `11 Biblioteca/_portadas/`, `15 Agentes/Registros/`, `15 Agentes/Memoria/` ni imágenes. Los bloques `dataviewjs`, `base`, `meta-bind`, `raiz-botones` y `raiz-agentes` dibujan paneles: sáltalos.
