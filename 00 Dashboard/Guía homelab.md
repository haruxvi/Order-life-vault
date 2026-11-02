---
cssclasses:
  - raiz-panel
---
# Guía homelab (opcional)

**No necesitas nada de esto.** Raíz funciona igual en tu PC, sin servidor. Esta guía es para quien quiere tener su IA o su vault en un equipo propio, sin nube y sin abrir puertos. Raíz no instala nada: los programas los instalas tú, si quieres.

## Qué está probado y qué no
Esta guía no promete más de lo que se comprobó.

| Parte | Estado |
|---|---|
| Lo que hace Raíz: mostrar el destino, probar la conexión, frenar el índice, proteger lo privado | **Probado**, con un intermediario en el mismo PC. Falta probarlo con un segundo equipo real |
| Recetas de Ollama con VPN y red local | **Sin probar.** Escritas a partir de la documentación oficial |
| Tailscale y Headscale | **Sin probar** |
| Syncthing y la plantilla `.stignore` | **Sin probar** |
| iPhone y Android | **Sin probar.** No se sabe si Obsidian móvil acepta direcciones `http` sin cifrar |

Si una receta falla, el botón **Probar** de Raíz te dice en qué parte falló (ver [[#Si algo falla]]).

## ¿Qué quieres hacer?
| Quiero | Necesito | Dónde |
|---|---|---|
| Usar una IA de mi servidor estando en casa | Un equipo con la IA | [[#1. IA en otro equipo]] |
| Usarla también desde fuera de casa | Además, una VPN | [[#2. Llegar desde fuera]] |
| Tener mis notas en varios equipos, sin nube | Syncthing y un equipo siempre encendido | [[#3. Sincronizar sin nube]] |

## 1. IA en otro equipo
Sirve para Ollama y para cualquier programa compatible con OpenAI (LM Studio, llama.cpp, vLLM, Jan, Hermes, OpenClaw o tu propio agente).

### Tres reglas
- **Nunca reenvíes el puerto `11434` en tu router.** Ollama no trae clave de acceso en su servidor local: cualquiera que llegue a ese puerto puede usarlo. En febrero de 2026, un análisis encontró [más de 12.000 Ollama expuestos en internet](https://blog.leakix.net/2026/02/ollama-exposed/).
- **Nunca uses Tailscale Funnel para esto.** [Funnel publica el servicio en todo internet](https://tailscale.com/docs/reference/tailscale-cli/serve).
- **Evita `0.0.0.0`.** Los ejemplos oficiales lo usan, pero hace que Ollama atienda en todas las interfaces de red del equipo. Es mejor indicar una sola IP.

### Opción A: por VPN (la recomendada)
El tráfico entre tus equipos va [cifrado de punta a punta](https://tailscale.com/blog/how-tailscale-works) y Ollama solo atiende en la red de la VPN.

- [ ] Instala Tailscale en los dos equipos, con la misma cuenta.
- [ ] En el servidor, anota su IP de Tailscale con `tailscale ip -4`. Se ve así: `100.x.y.z`.
- [ ] Define `OLLAMA_HOST=100.x.y.z:11434` en el servidor (abajo está cómo) y reinicia Ollama.
- [ ] En Obsidian: **Ajustes → Raíz → IA en otro equipo**. Escribe `http://100.x.y.z:11434` y aprieta **Probar**.
- [ ] Elige los modelos y aprieta **Usar esta IA**.
- [ ] En **A dónde van tus notas** debe decir **Tu VPN**.

Cómo [definir la variable, según la documentación de Ollama](https://docs.ollama.com/faq):

- **Windows:** cierra Ollama desde la barra de tareas. En Configuración, busca "variables de entorno" y entra a **Editar las variables de entorno de tu cuenta**. Crea `OLLAMA_HOST` con ese valor, acepta y abre Ollama desde el menú Inicio.
- **Linux (systemd):** corre `systemctl edit ollama.service` y agrega esto bajo `[Service]`:
  ```
  Environment="OLLAMA_HOST=100.x.y.z:11434"
  ```
  Luego corre `systemctl daemon-reload` y `systemctl restart ollama`.
- **macOS (la app):** corre `launchctl setenv OLLAMA_HOST "100.x.y.z:11434"` y reinicia Ollama.

> [!warning] Sin probar
> Si Ollama parte antes que Tailscale, esa IP todavía no existe y es probable que Ollama no pueda usarla. Si pasa, reinicia Ollama.

### Opción B: solo en tu red local, sin VPN
Es igual a la opción A, con la IP de tu red: `OLLAMA_HOST=192.168.x.y:11434` y `http://192.168.x.y:11434` en Raíz.

Lo que aceptas con esta opción:
- **El texto viaja sin cifrar** por tu red. Raíz te lo avisa.
- **Cualquiera en tu red puede usar ese Ollama**, salvo que lo limites con el firewall del servidor.
- **Raíz no puede comprobar quién responde.** Si llevas el notebook a otra red, otro equipo podría tener esa misma IP. Por eso el índice automático viene apagado.

### Opción C: `tailscale serve` (no recomendada por ahora)
Dejaría a Ollama escuchando solo en su propio equipo y publicaría una dirección HTTPS en tu VPN. Pero al probar Ollama 0.40.13 con un nombre de ese tipo, respondió **403**: solo acepta peticiones dirigidas a su propio nombre, y la [documentación de `tailscale serve`](https://tailscale.com/docs/reference/tailscale-cli/serve) no dice que eso se pueda cambiar. La [documentación de Ollama](https://docs.ollama.com/faq) resuelve casos parecidos con un proxy que reescribe la cabecera `Host`, por ejemplo Nginx con `proxy_set_header Host localhost:11434;`.

### Lo que Raíz hace por ti
- **La dirección se guarda solo en ese dispositivo.** No queda en el vault, no se sincroniza y no se sube a GitHub.
- **El índice no sale sin tu permiso.** El interruptor **Indexar mis notas en…** viene apagado. Mientras lo esté, "Notas relacionadas" y "Preguntar al vault" no funcionan en ese dispositivo.
- **Las notas privadas no salen** hasta que actives **Notas privadas a…** para ese destino.
- **Si el equipo no responde, te avisa** y no cambia a otra IA por su cuenta.
- **El límite manda sobre todo.** Con **Solo este equipo**, no sale nada, aunque hayas marcado un destino como confiable.

## 2. Llegar desde fuera
Nunca abras puertos de tu casa para llegar a la IA o al vault. Con una VPN, tus equipos se ven entre sí como si estuvieran en la misma red.

| | Tailscale | Headscale |
|---|---|---|
| Qué es | Un servicio con cuenta | [Un servidor de coordinación que tú hospedas](https://headscale.net/stable/), compatible con los programas de Tailscale |
| Tus datos | [El tráfico no pasa por su servidor de coordinación](https://tailscale.com/docs/concepts/control-data-planes) | Igual, y la coordinación también es tuya |
| Lo que ve el servicio | [Datos de tus equipos](https://tailscale.com/docs/concepts/control-data-planes): IP, versiones, sistema operativo, ubicación aproximada y claves públicas | Nadie más: esos datos quedan en tu servidor |
| Inicio de sesión | Con un proveedor de identidad (Google, GitHub…) | Lo administras tú |
| Lo que necesitas | Crear una cuenta | [Un servidor con IP pública y el puerto 443 abierto](https://headscale.net/stable/setup/requirements/) |
| Para quién | Lo más simple | Quien quiere depender de menos terceros |

> [!warning] Headscale no es "cero puertos"
> Tus equipos tienen que poder llegar a su servidor. Lo razonable es hospedarlo en una VPS y no abrir un puerto de tu casa. Es un costo y una máquina más que mantener.

Tailscale también tiene relays para cuando dos equipos no logran conectarse directo. Según [su explicación de 2020](https://tailscale.com/blog/how-tailscale-works), esos relays reenvían el tráfico ya cifrado y no pueden leerlo. Esa página es antigua: revísala si esto es clave para ti.

**En el celular:** instala Tailscale y escribe la dirección en **Ajustes → Raíz → IA en otro equipo**. Si `http://100.x.y.z:11434` no funciona en el teléfono, puede ser que Obsidian móvil no acepte `http` sin cifrar. **Eso está sin probar.**

## 3. Sincronizar sin nube
Con Syncthing, tus notas viajan directo entre tus equipos.

> [!danger] Si usas iPhone o iPad, lee esto primero
> Syncthing [no tiene planes de soportar iOS oficialmente](https://docs.syncthing.net/users/faq.html), y [Obsidian tampoco lo soporta ahí](https://obsidian.md/help/sync-notes). Existen apps de terceros, como Möbius Sync y Synctrain, pero [usuarios reportan que iOS limita su sincronización en segundo plano](https://forum.obsidian.md/t/sync-mac-pc-and-ios-using-syncthing-mobius-sync/72022). No las probé. Para iPhone, [Obsidian recomienda iCloud](https://obsidian.md/help/sync-notes), aunque advierte que en Windows puede duplicar o dañar archivos.

En Android, la app oficial se [discontinuó](https://forum.syncthing.net/t/discontinuing-syncthing-android/23002/16) y [Obsidian sugiere Syncthing-Fork](https://obsidian.md/help/sync-notes).

### Antes de empezar
- **No es un respaldo.** [Syncthing lo dice claro](https://docs.syncthing.net/users/faq.html): cualquier cambio o borrado se propaga a todos tus equipos. Sigue haciendo respaldos aparte.
- **Usa un solo servicio de sincronización.** [Obsidian advierte](https://obsidian.md/help/sync-notes) que mezclar varios en el mismo vault puede causar conflictos o dañar archivos.
- **Necesitas un equipo siempre encendido.** Obsidian [dice](https://obsidian.md/help/sync-notes) que así funciona mejor. Ese equipo guardará todas tus notas, también las privadas: protege su disco.

### Pasos
- [ ] Instala Syncthing en cada equipo.
- [ ] Deja la interfaz como viene: [solo atiende en `127.0.0.1:8384`](https://docs.syncthing.net/users/guilisten.html). No la abras a la red.
- [ ] Ponle usuario y contraseña a la interfaz.
- [ ] **Antes de compartir la carpeta**, copia la plantilla `.stignore` de abajo en la raíz del vault, en **cada** equipo.
- [ ] Comparte la carpeta del vault entre tus equipos.
- [ ] En el equipo que está siempre encendido, activa el [versionado de archivos](https://docs.syncthing.net/users/versioning.html): viene apagado.
- [ ] No abras puertos en tu router.

### Plantilla `.stignore`
[Este archivo no se sincroniza](https://docs.syncthing.net/users/ignoring.html): cada equipo necesita el suyo. Evita que viajen datos propios de cada equipo o que se regeneran solos.

```
// Propio de cada equipo
/.obsidian/workspace*.json
/.obsidian/plugins/raiz/.boveda-local.json
// Se regenera solo en cada equipo (el índice se vuelve a crear)
/.obsidian/plugins/raiz/vectores.json
/.obsidian/plugins/raiz/.boveda-cache.json
// Registros de este equipo
/.obsidian/plugins/raiz/consumo.jsonl
/.obsidian/plugins/raiz/.boveda-medicion.jsonl
/.obsidian/plugins/raiz/.boveda-respaldos
// Si el vault también es un repositorio de git
/.git
```

Tus API keys y tus ajustes de privacidad no viajan: quedan en cada dispositivo.

### Qué conviene decidir
**Descubrimiento global y relays.** [Vienen activados](https://docs.syncthing.net/users/security.html). Los relays [no pueden leer tus datos](https://docs.syncthing.net/users/faq.html), pero tu ID de dispositivo y tus puertos sí se anuncian a servidores públicos.

| Opción | A favor | En contra |
|---|---|---|
| Dejarlos activados | Tus equipos se encuentran solos, también fuera de casa | Esos datos llegan a servidores de terceros |
| Apagarlos y usar tu VPN | Nada se anuncia afuera | Debes escribir a mano la dirección de cada equipo, y sin VPN no sincronizan |

### Conflictos
Si editas la misma nota en dos equipos a la vez, [Syncthing guarda la versión más antigua](https://docs.syncthing.net/users/syncing.html) como `Nota.sync-conflict-<fecha>-<hora>-<equipo>.md`, y esa copia también se sincroniza.

- **Búscalas de vez en cuando** escribiendo `sync-conflict` en el buscador de Obsidian. Compara, rescata lo que sirva y borra la copia.
- **Raíz las ignora** en estadísticas, resúmenes, índice y datos para agentes, así que no duplican tus días. Lo que tengan **no cuenta hasta que lo rescates**.
- **Agentes:** corre tus agentes en un solo equipo. Si dos equipos escriben a la vez en `15 Agentes/Memoria/memoria.jsonl`, lo de la copia en conflicto no se usa hasta que lo unas a mano.

## Si algo falla
Esto es lo que te dice el botón **Probar**:

| Mensaje | Qué pasa | Qué revisar |
|---|---|---|
| **No responde** | Nada contesta en esa dirección | Que el equipo esté encendido, la IP y que estés en su red o su VPN |
| **Nada escucha en ese puerto** | Llegaste al equipo, pero la IA no atiende ahí | Que esté corriendo y el valor de `OLLAMA_HOST` |
| **No encuentro el nombre** | El nombre no existe en tu red | Usa la IP, o revisa que la VPN esté activa |
| **Rechazó la conexión (403)** | Ollama solo acepta su propio nombre | Usa la opción A. Si pasas por un proxy, reescribe la cabecera `Host` |
| **No parece Ollama** | Otra cosa contesta en esa dirección | El puerto y la IP |
| **Pide una API key** | El servicio exige clave | Escríbela en el campo de abajo de la dirección |
| **No tiene modelos** | Conectó, pero no hay nada instalado | Instala un modelo en ese equipo |

## Fuentes
Revisadas en noviembre de 2026. Pueden cambiar: ante una duda de seguridad, manda la documentación oficial.

- Ollama: [preguntas frecuentes](https://docs.ollama.com/faq)
- Tailscale: [serve](https://tailscale.com/docs/reference/tailscale-cli/serve) · [plano de control y de datos](https://tailscale.com/docs/concepts/control-data-planes) · [cómo funciona (2020)](https://tailscale.com/blog/how-tailscale-works)
- Headscale: [qué es](https://headscale.net/stable/) · [requisitos](https://headscale.net/stable/setup/requirements/)
- Syncthing: [interfaz](https://docs.syncthing.net/users/guilisten.html) · [`.stignore`](https://docs.syncthing.net/users/ignoring.html) · [conflictos](https://docs.syncthing.net/users/syncing.html) · [versionado](https://docs.syncthing.net/users/versioning.html) · [seguridad](https://docs.syncthing.net/users/security.html) · [preguntas frecuentes](https://docs.syncthing.net/users/faq.html)
- Obsidian: [sincronizar notas](https://obsidian.md/help/sync-notes)
