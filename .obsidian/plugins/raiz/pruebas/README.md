# Pruebas de Raíz y boveda

Comprueban que el plugin y la herramienta para agentes hacen lo que prometen. No necesitan Obsidian ni instalar nada: solo Node.js 22 o superior.

## Cómo correrlas
Desde la carpeta del vault:

```bash
node .obsidian/plugins/raiz/pruebas/correr.js
```

Tardan cerca de un minuto. Con `--mutaciones` además rompen el plugin a propósito, una línea a la vez, para comprobar que las pruebas lo notan:

```bash
node .obsidian/plugins/raiz/pruebas/correr.js --mutaciones
```

GitHub las corre solas en cada cambio, en Linux y en Windows, con Node 22 y 24 (`.github/workflows/pruebas.yml`).

## Qué comprueba cada archivo
| Archivo | Qué comprueba |
|---|---|
| `raiz.test.js` | El plugin, cargando el `main.js` de verdad con un Obsidian simulado: a dónde va el texto con cada proveedor (y que la llamada real va a la dirección anunciada), la regla de privacidad, la IA en otro equipo, la prueba de conexión y la combinación de IAs. |
| `boveda-borde.test.js` | Casos difíciles de `boveda`: notas privadas, `.ignore`, notas gigantes, intentos de escribir fuera de la wiki, finales de línea CRLF y un servidor MCP que no se cae con mensajes rotos. |
| `boveda-agentes.test.js` | Proyectos, memoria y ejecuciones: tope de gasto y de plazo, 6 agentes anotando a la vez, 10.000 recuerdos, perfiles MCP, y una simulación con un orquestador y 6 agentes donde la segunda ejecución recuerda por qué falló la primera. |
| `boveda-medicion.test.js` | Que el ahorro no se infle (una nota no se cuenta dos veces, lo que cuesta se resta), que el panel y `boveda` calculen lo mismo, que `costo` lea bien los registros de Claude Code sin mostrar su contenido, y los benchmarks. |
| `boveda-anclas.test.js` | Recuerdos anclados al código: encontrar una función en 10 lenguajes, avisar cuando el código cambió, archivos movidos o borrados, worktrees, repos con archivos iguales, y el gancho de Claude Code. |
| `boveda-app.test.js` | Una app conectada: conectar y desconectar sin perder nada de lo que ya tenía, el contexto con código dentro de su tope, funciones en varios lenguajes, recuerdos que suben o se retiran y los avisos de Claude Code. |
| `boveda-codigo.test.js` | Quién llama a cada función y cómo se llega de una a otra, en Python, JavaScript, Go y Java; preguntas en español sobre código en inglés; PDF (también dañados, cifrados y privados) e imágenes. |
| `boveda-largo.test.js` | Un proyecto que crece: la decisión correcta entre cientos, lo nuevo sobre lo viejo, lo que llega solo al escribir, las partes de una app y las transcripciones. |
| `boveda-notas.test.js` | Las notas como las escribe una persona: lo privado marcado de cualquier forma, enlaces de todo tipo, alias, etiquetas, propiedades y tareas sin marcar. |
| `boveda-lectura.test.js` | Que todo lo escrito en una nota se encuentre y se lea entero: en 160 notas al azar, cada palabra visible sale y ninguna oculta. Lo que no cabe en la respuesta, o el archivo que no se pudo leer, se dice. |
| `boveda-escribir.test.js` | Que se escriba en la sección que se pidió y no en otra, nunca vacío, y que con cualquier duda la nota quede igual. |
| `boveda-significado.test.js` | Buscar por lo que las palabras quieren decir, en español y en inglés: en las notas, en la memoria y para hallar dónde se arregla un error. |
| `boveda-documentos.test.js` | Lo que hay dentro de un Word, PowerPoint, Excel, LibreOffice, EPUB, CSV o texto; también dañados, con contraseña, privados o hechos para llenar la memoria. |
| `boveda-hostil.test.js` | Archivos, notas y mensajes rotos o hechos para colgar la herramienta. Cada grupo corre aparte y con límite de tiempo. |
| `boveda-cortes.test.js` | Lo que pasa cuando no alcanza el tiempo: lee lo que puede, lo guarda, lo dice y sigue en el próximo mensaje. También un archivo bloqueado y un proyecto con más archivos de los que lee. |
| `boveda-sesion.test.js` | Una nota corta que se consulta varias veces en la misma sesión: va entera una vez, cuando seguir buscando en ella ya costaría más que leerla. Las largas, las privadas y las otras sesiones siguen igual. |
| `boveda-mensaje.test.js` | Lo que llega solo con tu mensaje cuando preguntas quién llama a una función o cómo se llega de una a otra, dicho de muchas formas, y que no se confunda cuando hablas de otra cosa. |
| `boveda-hallar.test.js` | Preguntar por una función con tus palabras ("¿dónde se calcula el envío?"), recuperar la frase exacta de una conversación larga y no traer recuerdos de otros temas. |
| `boveda-escaneado.test.js` | PDF escaneados: cuáles lo son, leerlos una vez, encontrarlos por página, no perder lo que ya se leyó, y lo privado. En Windows usa el lector que trae el sistema; en los demás, uno simulado. |
| `mutaciones.js` | 800 errores puestos a propósito, 37 en `main.js` y 763 en `boveda.js`. Cada uno tiene que hacer fallar a su prueba, que antes tiene que pasar con el programa intacto. |

Y estas, solo sobre el código (qué define cada archivo y quién usa cada función):

| Archivo | Qué comprueba |
|---|---|
| `boveda-lenguajes.test.js` | Las funciones y clases de un archivo en cada lenguaje: su nombre, dónde empiezan y dónde terminan. |
| `boveda-llamadas.test.js` | Lo que se llama sin paréntesis, lo que solo se nombra, lo que se parece pero es otra cosa, y quién importa un archivo. |
| `boveda-tipos.test.js` | Dos clases sin relación con un método del mismo nombre: quién usa `Caja.cobrar` no puede traer lo que es de `Cuenta`. Lo que no se sabe va aparte, como posible. |
| `boveda-objetos.test.js` | Lo mismo en Pascal, Visual Basic, F#, PowerShell, OCaml, Crystal, SystemVerilog, Lua y Perl. |
| `boveda-nombres.test.js` | De dónde viene cada nombre: importado con otro nombre, de un paquete de fuera, de un hook o de un almacén, tapado por una variable o en la base de datos que usa la app. |
| `boveda-maneras.test.js` | Lo mismo escrito de muchas maneras: `prototype`, sobrecargas, objetos que reúnen servicios. Y que puedas pedir una función como te salga: `Caja.cobrar`, `caja.py:12` o `App\Caja::cobrar`. |
| `boveda-paginas.test.js` | Quién usa una función desde una página o una plantilla: un `onclick`, un `<script src>`, `{{ pedido.total }}`, en Django, Rails, Laravel, Spring, ASP.NET, Go, Angular o Vue. Y quién usa un archivo que no se importa: una plantilla, un componente, un `.css`. |
| `boveda-nombradas.test.js` | Funciones que se usan sin llamarlas: `add_action('init', 'menu')`, `pedidos#pagar`, `patch("tienda.caja.cobrar")`, una escena de Godot o un `Procfile`. Si dos clases tienen un método con ese nombre, de cuál es. |
| `boveda-textos.test.js` | Un texto o un comentario que nombra a una función no la llama; el código que un texto lleva dentro, sí. |
| `boveda-expresiones.test.js` | Todos los lugares de una línea donde cabe una llamada, en 46 lenguajes. |
| `boveda-formatos.test.js` | Que el estilo no cambie la respuesta: los casos de arriba con tabuladores, llaves abajo, un argumento por línea o comentarios con código por todas partes. |

Las pruebas de `boveda` crean su propio vault en una carpeta temporal y la borran al terminar: no leen ni tocan tus notas.

## Dentro de Obsidian
Lo que se ve (paneles, botones, ajustes y comandos), las notas privadas con un servidor que anota todo lo que recibe y los errores de red de verdad se prueban con Obsidian abierto, en `obsidian/`.

1. Abre Obsidian con el puerto de depuración (puede quedar minimizado o detrás de otras ventanas):
   - Windows: `& "$env:LOCALAPPDATA\Programs\Obsidian\Obsidian.exe" --remote-debugging-port=9333`
   - macOS: `open -a Obsidian --args --remote-debugging-port=9333`
   - Linux: `obsidian --remote-debugging-port=9333`
2. Desde la carpeta del vault:

```bash
node .obsidian/plugins/raiz/pruebas/obsidian/correr.js
```

Tardan entre 15 y 30 minutos y manejan Obsidian solas: no lo uses mientras tanto. Las que usan una IA real necesitan Ollama en tu equipo; sin Ollama se saltan. Para correr solo algunas, nombra sus archivos: `node .obsidian/plugins/raiz/pruebas/obsidian/correr.js proyectos red-real`.

| Archivo | Qué comprueba |
|---|---|
| `bateria.js` | Que el plugin carga y se recarga limpio, los comandos, **cada panel del vault** sin errores, las notas periódicas, las metas, el estudio, la biblioteca (con los proveedores reales), los fondos y la tipografía. |
| `homelab.js` | La Guía homelab y que una copia de conflicto de Syncthing no cuente como otro día. |
| `proyectos.js` | Proyectos y agentes: un agente que escribe por la terminal y el panel que se actualiza solo. |
| `usar-ia.js`, `barra-ia.js`, `combinar-ias.js` | Los botones y la barra de la IA con clics de verdad, y una respuesta real por cada ruta. |
| `canario.js` | Que nada de una nota privada sale hacia una IA de afuera: un servidor falso anota todo lo que recibe. |
| `red-real.js` | Cada error de red con su diagnóstico y una IA "en otro equipo" detrás de un intermediario. |
| `estudio-grande.js` | Uso real de las páginas de estudio: una carrera completa al estilo Notion (asignaturas, unidades y notas con contenido, unas 280 páginas) con nombres repetidos como "Introducción" o "Resumen" en cada asignatura y una cadena de 9 niveles. Comprueba la madre de cada nota, la numeración, las migas de pan, las tablas, renombrar, borrar, que tus agentes la encuentren y los tiempos. Con `--asignaturas 10 --unidades 8 --notas 12` crea unas 1.000; con `--dejar` no la borra, para que la recorras. |

**Minimizado o tapado.** Una ventana tapada no se pinta y una minimizada mide 1 × 1 píxel, así que las notas no se dibujan. Mientras corren, las pruebas piden una captura de 1 píxel cada 300 ms (eso obliga a pintar), simulan una vista grande y hacen que la página se crea visible. Al terminar dejan Obsidian como estaba. Si una corrida se corta a la mitad y Obsidian se ve raro, ejecuta `node .obsidian/plugins/raiz/pruebas/obsidian/lib/cdp.js --restaurar`.

**Tus notas y tus datos.** Las pruebas trabajan sobre tu vault, con cuidado:
- Las notas de prueba van en 2031 y 2001, no reemplazan ninguna nota que ya exista y se borran al final.
- Antes de empezar guardan una foto del vault, de tus ajustes y de los datos del plugin: tu índice de notas para la IA (`vectores.json`), el registro de uso de la IA (`consumo.jsonl`) y los de boveda.
- Entre un grupo y otro, y al terminar, dejan esos datos como estaban con el plugin apagado, para que no los reescriba desde su memoria. También restauran lo que generan en la wiki (Registro, Índice, CSV) y la memoria de agentes.
- Al final comprueban que ninguna nota tuya, ni tus ajustes, ni tu índice, ni tus registros quedaron distintos.

## Qué no cubren
- **La calidad de las respuestas de una IA:** se comprueba a dónde va el texto y que llegue una respuesta, no si es buena. Para los agentes que usan `boveda`, eso lo mide el [benchmark](benchmark/README.md).
- **Una red de verdad entre equipos:** un segundo equipo, una VPN o el celular.

## Al cambiar el plugin
- Si agregas una función, agrega su caso en el archivo que corresponda: una línea `caso('qué debe pasar', condición, detalle)`.
- Los casos sobre código están en `casos/`: son archivos de ejemplo con una marca en cada línea que llama a algo, como `caja.cobrar(1); //«Caja.cobrar»`. Las marcas se explican en `lib/marcas.js`.
- Para no esperar a todas las mutaciones, corre solo las de una suite: `node .obsidian/plugins/raiz/pruebas/mutaciones.js boveda-tipos`. Con `--revisar` solo mira, en un segundo, que cada línea que rompe siga ahí.
- Si una mutación dice `NO APLICA`, la línea que rompía ya no existe en `main.js` o en `boveda.js`: actualiza su texto en `mutaciones.js`.
- Si una mutación dice `NO DETECTADO`, a las pruebas les falta comprobar justo eso.
- Si dice `NO SIRVE`, la suite ya falla sin ningún error puesto: arréglala antes, porque así todo parecería detectado.
