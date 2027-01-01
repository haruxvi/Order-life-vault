# Third-party software

*Versión en español: [TERCEROS.md](TERCEROS.md)*

This repository includes Obsidian community plugins that **I did not write**. They are redistributed **unmodified**, only so the vault works out of the box when cloned. All rights belong to their respective authors.

- Each plugin keeps its original license. The full license text is in `.obsidian/plugins/<plugin>/LICENSE`.
- The source code of each plugin is available in its official repository (links below).
- If you are the author of any of these plugins and would prefer it not be redistributed here, please open an issue and I will remove it.

| Plugin | Folder | Author | License | Official repository |
|---|---|---|---|---|
| Callout Manager | `callout-manager` | eth-p | MIT | https://github.com/eth-p/obsidian-callout-manager |
| Commander | `cmdr` | jsmorabito & phibr0 | MIT | https://github.com/jsmorabito/obsidian-commander |
| Dataview | `dataview` | Michael Brenan | MIT | https://github.com/blacksmithgu/obsidian-dataview |
| Iconic | `iconic` | Holo (gfxholo) | MIT-0 | https://github.com/gfxholo/iconic |
| Journals | `journals` | Sergii Kostyrko | MIT | https://github.com/srg-kostyrko/obsidian-journal |
| Charts | `obsidian-charts` | phibr0 | AGPL-3.0 | https://github.com/phibr0/obsidian-charts |
| Contextual Typography | `obsidian-contextual-typography` | mgmeyers | GPL-3.0 | https://github.com/mgmeyers/obsidian-contextual-typography |
| Meta Bind | `obsidian-meta-bind-plugin` | Moritz Jung | GPL-3.0 | https://github.com/mProjectsCode/obsidian-meta-bind-plugin |
| Smart Typography | `obsidian-smart-typography` | mgmeyers | GPL-3.0 | https://github.com/mgmeyers/obsidian-smart-typography |
| Style Settings | `obsidian-style-settings` | mgmeyers | GPL-3.0 | https://github.com/community-archive/obsidian-style-settings |
| Tracker | `obsidian-tracker` | pyrochlore | MIT | https://github.com/pyrochlore/obsidian-tracker |
| BRAT | `obsidian42-brat` | TfTHacker | MIT | https://github.com/TfTHacker/obsidian42-brat |
| Pixel Banner | `pexels-banner` | Justin Parker (eQui\\ Labs) | Apache-2.0 | https://github.com/jparkerweb/pixel-banner |
| Templater | `templater-obsidian` | SilentVoid13 | AGPL-3.0 | https://github.com/SilentVoid13/Templater |

## Not included (no declared license)
These plugins are used by the vault but are **not redistributed**, because their repositories do not declare a license. Install them from *Settings → Community plugins*:

| Plugin | Author | Official repository |
|---|---|---|
| Image in Editor | Ozan Tellioglu | https://github.com/ozntel/oz-image-in-editor-obsidian |
| Paste URL into selection | denolehov | https://github.com/denolehov/obsidian-url-into-selection |

## External services
- The **AI** runs on whichever provider you choose: local (Ollama, LM Studio, OpenClaw and others), a subscription (through each company's official program: Claude Code, Codex CLI, Gemini CLI, Kimi Code CLI, OpenCode) or your own API key (OpenRouter, OpenAI, Anthropic, xAI, DeepSeek, Mistral and others). None of them are bundled: every service, program and model (for example `qwen2.5` or `bge-m3`) is installed or subscribed to separately and is governed by its own terms and licenses.
- The **Library** queries public APIs for covers and metadata: Steam, OpenLibrary, AniList, Jikan/MyAnimeList, TVMaze and Wikipedia. Downloaded covers belong to their respective owners and are not included in this repository.
- **The programs that read audio and scanned PDFs** (Whisper, ffmpeg, Tesseract and Poppler) are not included: if you want them, you install them yourself and each one keeps its license. On Windows, scanned PDFs are read with what the system already has.
- **Videos and courses** use YouTube's public oEmbed service to fetch titles and thumbnails.
- **Typography** can download fonts from Google Fonts when you pick them. Each font keeps its own license, mostly the SIL Open Font License.

## Adapted code
The `costo` command in `boveda.js` (reading Claude Code logs and the cost weights) is adapted from [TokenEconomizer](https://github.com/microsoft/TokenEconomizer), by Microsoft, under the MIT license:

```
MIT License

Copyright (c) 2026 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Meaning dictionary
`significado.bin`, the 3 MB file that tells `boveda.js` that «factura» and *invoice* mean the same, is built from freely licensed data by others. How it was made is in `.obsidian/plugins/raiz/pruebas/benchmark/significado.py`.

| What | Source | License |
|---|---|---|
| The numbers for each word, shrunk | [potion-multilingual-128M](https://huggingface.co/minishlab/potion-multilingual-128M), made with [Model2Vec](https://github.com/MinishLab/model2vec) | MIT · Copyright (c) 2024 Thomas van Dongen |
| The model that one learned from | [bge-m3](https://huggingface.co/BAAI/bge-m3), by [FlagEmbedding](https://github.com/FlagOpen/FlagEmbedding) | MIT · Copyright (c) 2022 staoxiao |
| Which words are used most | [FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave, from [OpenSubtitles](https://www.opensubtitles.org) subtitles | CC BY-SA 4.0 |
| Same | [Wikipedia](https://huggingface.co/datasets/wikimedia/wikipedia) in Spanish and English | CC BY-SA 4.0 and GFDL |
| Same | [OpenAssistant oasst1](https://huggingface.co/datasets/OpenAssistant/oasst1) | Apache-2.0 |

The numbers are distributed under the MIT license (the text above, with those authors) and the word list under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: only the 40,000 most used words remain, with 128 numbers of 4 bits each.

## My own work
I wrote these myself:
- The **Raíz** plugin (`.obsidian/plugins/raiz`), including the agent tool `boveda.js`, which adapts ideas from my project [Lymi](https://github.com/haruxvi/Lymi) and, rewritten from scratch without copying code, from [graphify](https://github.com/Graphify-Labs/graphify), [memU](https://github.com/NevaMind-AI/memU), [Serena](https://github.com/oraios/serena), [Aider](https://github.com/Aider-AI/aider), [semble](https://github.com/MinishLab/semble), [HippoRAG](https://github.com/OSU-NLP-Group/HippoRAG) and [doc2query](https://github.com/castorini/docTTTTTquery).
- The theme `.obsidian/snippets/raiz-theme.css`.
- The code-generated SVG banners in `06 Plantillas/Banners`.
- The templates in `06 Plantillas`, and the vault's notes and dashboards.
