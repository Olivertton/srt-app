# Sacar SRT de un audio

Página web gratis que transcribe un audio (m4a, mp3, wav…) con Whisper **dentro del navegador** y genera un `.srt` con frases cortas y tiempos. El audio no se sube a ningún servidor. Funciona en el móvil (Chrome) y en el ordenador.

## Cómo se usa
0. Escribe el nombre de la historia (se recuerda el último; si el archivo ya trae un nombre útil, se propone solo). Todo lo que sale de la app se llama así: `nombre.m4a` (botón «Guardar audio con el nombre»), `nombre.srt`, `nombre-guion.txt` y `nombre-con-voz.mp4`.
1. Elige el audio.
2. Modelo «Preciso» (mejor para español) o «Rápido». La primera vez descarga el modelo (~250 MB o ~80 MB); después queda guardado.
3. Transcribir. Revisa cada frase con ▶, corrige texto y tiempos, usa «Partir» o «Unir».
4. Descargar .srt.

## Publicar en GitHub Pages
1. Crea un repositorio público en GitHub (p. ej. `srt-app`).
2. Sube estos archivos a la raíz: `index.html`, `app.js`, `nombre.js`, `mezclar.js`, `srt.js`, `worker.js`, `style.css`, `.nojekyll`.
3. En el repo: Settings → Pages → Source: «Deploy from a branch», rama `main`, carpeta `/ (root)` → Save.
4. En 1–2 minutos queda en `https://TU-USUARIO.github.io/srt-app/`.

## Probar en el ordenador sin publicar
No funciona abriendo `index.html` con doble clic (los navegadores bloquean el worker). Usa un servidor local, por ejemplo `python3 -m http.server` en esta carpeta y abre `http://localhost:8000`.

## Técnica
- [Transformers.js](https://github.com/huggingface/transformers.js) 4.3.2 desde jsDelivr.
- Modelos `onnx-community/whisper-base_timestamped` (por defecto) y `whisper-small_timestamped`; el audio se corta en trozos de ~28 s por silencios (tiempos por palabra).
- Las palabras se agrupan en frases: corte en punto, coma (si hay 3+ palabras), pausa > 0,5 s, 6 palabras o 3 s.

## Extra: juntar voz y video
Usa [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) 0.12 (carpeta `ffmpeg/`, copiada de npm `@ffmpeg/ffmpeg` 0.12.15 y `@ffmpeg/core` 0.12.10). El núcleo de FFmpeg es GPL; su código fuente está en ese repositorio. El video se copia sin recomprimir; el audio se copia si es m4a/mp3/aac y si no se convierte a AAC 192k.
