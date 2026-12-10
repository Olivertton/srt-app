import { cleanWords, groupWords, toSRT, fromSRT, short, parseTime } from './srt.js';
import { nombreHistoria, proponerDesde } from './nombre.js';

const $ = (id) => document.getElementById(id);
const estado = $('estado'), barra = $('barra'), audioEl = $('reproductor'), filasEl = $('filas');

let archivo = null;      // File elegido
let palabras = [];       // palabras con tiempos que devuelve Whisper
let filas = [];          // [{start, end, text}]
let finFrase = null;     // para parar el audio al final de una frase
const GUARDADO = 'srt-app-ultimo';

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

function setEstado(t, error = false) { estado.textContent = t; estado.className = 'estado' + (error ? ' error' : ''); }

// ---------- 1. Elegir audio ----------
$('archivo').addEventListener('change', (e) => {
  archivo = e.target.files[0];
  if (!archivo) return;
  audioEl.src = URL.createObjectURL(archivo);
  audioEl.hidden = false;
  $('transcribir').disabled = false;
  proponerDesde(archivo);
  $('audioNombre').hidden = false;
  setEstado('Listo para transcribir: ' + archivo.name);
});

// Guardar/compartir el audio elegido, renombrado con el nombre de la historia
function audioConNombre() {
  const ext = (archivo.name.match(/\.[^.]+$/) || ['.m4a'])[0].toLowerCase();
  return new File([archivo], nombreHistoria('audio') + ext, { type: archivo.type || 'audio/mp4' });
}
$('guardarAudio').addEventListener('click', () => {
  if (!archivo) return;
  const f = audioConNombre(), a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = f.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  setEstado('Guardado como ' + f.name);
});
if (navigator.canShare && navigator.canShare({ files: [new File([''], 'a.m4a', { type: 'audio/mp4' })] })) {
  $('compartirAudio').hidden = false;
  $('compartirAudio').addEventListener('click', async () => {
    if (!archivo) return;
    const f = audioConNombre();
    try { await navigator.share({ files: [f], title: f.name }); } catch {}
  });
}

if (navigator.gpu) $('gpu').checked = true;
else $('gpu').disabled = true;

// Decodifica el audio a mono 16 kHz, que es lo que pide Whisper
async function leerAudio(file) {
  const buf = await file.arrayBuffer();
  const ctx = new AudioContext({ sampleRate: 16000 });
  const audio = await ctx.decodeAudioData(buf);
  ctx.close();
  if (audio.numberOfChannels === 1) return audio.getChannelData(0);
  const a = audio.getChannelData(0), b = audio.getChannelData(1);
  const mono = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) mono[i] = (a[i] + b[i]) / 2;
  return mono;
}

$('transcribir').addEventListener('click', async () => {
  $('transcribir').disabled = true;
  try {
    setEstado('Leyendo el audio…');
    const audio = await leerAudio(archivo);
    barra.hidden = false; barra.removeAttribute('value');
    worker.postMessage({ audio, model: $('modelo').value, language: $('idioma').value, gpu: $('gpu').checked });
  } catch (err) {
    setEstado('No pude leer el audio: ' + err.message, true);
    $('transcribir').disabled = false;
  }
});

const descargas = {};
worker.onmessage = ({ data }) => {
  if (data.type === 'status') { setEstado(data.text); barra.removeAttribute('value'); }
  if (data.type === 'download') {
    descargas[data.file] = data;
    const vals = Object.values(descargas);
    const total = vals.reduce((s, d) => s + d.total, 0), hecho = vals.reduce((s, d) => s + d.loaded, 0);
    barra.max = total; barra.value = hecho;
    setEstado(`Descargando modelo (solo la 1.ª vez)… ${Math.round(hecho / 1e6)} de ${Math.round(total / 1e6)} MB`);
  }
  if (data.type === 'progress') {
    barra.max = data.total; barra.value = data.done;
    let resto = '';
    if (data.done > 0 && data.done < data.total) {
      const seg = Math.round(data.elapsed / data.done * (data.total - data.done));
      resto = ` · faltan ~${seg >= 60 ? Math.round(seg / 60) + ' min' : seg + ' s'}`;
    }
    setEstado(`Transcribiendo ${data.done} de ${data.total} trozos de ~30 s${resto} (${data.device === 'webgpu' ? 'con GPU' : 'sin GPU'})`);
  }
  if (data.type === 'done') {
    barra.hidden = true;
    $('transcribir').disabled = false;
    palabras = cleanWords(data.chunks);
    if (!palabras.length) return setEstado('No se reconoció ninguna palabra. ¿El audio tiene voz?', true);
    filas = groupWords(palabras, { maxWords: +$('maxPalabras').value || 6 });
    setEstado(`Hecho: ${filas.length} frases (${data.device === 'webgpu' ? 'con GPU' : 'modo normal'}). Revisa abajo.`);
    pintar();
  }
  if (data.type === 'error') {
    barra.hidden = true;
    $('transcribir').disabled = false;
    setEstado('Error: ' + data.text + ' — prueba con el modelo «Rápido» o desmarca la GPU.', true);
  }
};

// ---------- Abrir un SRT existente ----------
$('abrirSrt').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  filas = fromSRT(await f.text());
  palabras = [];
  setEstado(`SRT abierto: ${filas.length} frases. Elige también el audio para poder escucharlas.`);
  pintar();
});

// ---------- 2. Editar ----------
function guardar() { try { localStorage.setItem(GUARDADO, JSON.stringify(filas)); } catch {} }

function pintar() {
  $('paso2').hidden = $('paso3').hidden = false;
  $('reagrupar').hidden = !palabras.length;
  filasEl.innerHTML = '';
  filas.forEach((f, i) => {
    const li = document.createElement('li');
    li.dataset.i = i;
    li.innerHTML = `
      <span class="num">${i + 1}</span>
      <div class="cuerpo">
        <div class="tiempos">
          <button class="mini" data-a="play" title="Escuchar">▶</button>
          <input type="text" inputmode="decimal" data-c="start" value="${short(f.start)}" aria-label="Inicio">
          <span>→</span>
          <input type="text" inputmode="decimal" data-c="end" value="${short(f.end)}" aria-label="Fin">
        </div>
        <textarea rows="1" data-c="text"></textarea>
        <div class="acciones">
          <button class="mini" data-a="partir">Partir</button>
          <button class="mini" data-a="unir" ${i === filas.length - 1 ? 'disabled' : ''}>Unir con la siguiente</button>
          <button class="mini" data-a="borrar">Borrar</button>
        </div>
      </div>`;
    li.querySelector('textarea').value = f.text;
    filasEl.appendChild(li);
  });
  guardar();
}

filasEl.addEventListener('change', (e) => {
  const li = e.target.closest('li'); if (!li) return;
  const f = filas[+li.dataset.i], c = e.target.dataset.c;
  if (c === 'text') f.text = e.target.value.replace(/\s*\n\s*/g, ' ');
  else {
    const t = parseTime(e.target.value);
    if (isNaN(t)) { e.target.value = short(f[c]); return; }
    f[c] = t; e.target.value = short(t);
  }
  guardar();
});

filasEl.addEventListener('click', (e) => {
  const a = e.target.dataset.a; if (!a) return;
  const i = +e.target.closest('li').dataset.i, f = filas[i];
  if (a === 'play') {
    if (!audioEl.src) return setEstado('Elige el audio arriba para poder escuchar.', true);
    audioEl.currentTime = f.start; finFrase = f.end; audioEl.play();
  }
  if (a === 'borrar') { filas.splice(i, 1); pintar(); }
  if (a === 'unir') {
    const g = filas[i + 1];
    filas.splice(i, 2, { start: f.start, end: g.end, text: (f.text + ' ' + g.text).trim() });
    pintar();
  }
  if (a === 'partir') {
    const ta = e.target.closest('li').querySelector('textarea');
    let pos = ta.selectionStart;
    if (!pos || pos >= f.text.length) pos = f.text.lastIndexOf(' ', Math.floor(f.text.length / 2)) + 1 || Math.floor(f.text.length / 2);
    const a1 = f.text.slice(0, pos).trim(), a2 = f.text.slice(pos).trim();
    if (!a1 || !a2) return;
    // reparte el tiempo según las palabras (o letras si no hay)
    const t = cortePorPalabras(f, a1) ?? f.start + (f.end - f.start) * (a1.length / (a1.length + a2.length));
    filas.splice(i, 1, { start: f.start, end: t, text: a1 }, { start: t, end: f.end, text: a2 });
    pintar();
  }
});

// Si tenemos las palabras de Whisper, corta en el tiempo real de la palabra
function cortePorPalabras(f, primeraParte) {
  const n = primeraParte.split(/\s+/).length;
  const dentro = palabras.filter(w => w.start >= f.start - 0.01 && w.end <= f.end + 0.01);
  if (dentro.length < n + 1) return null;
  return dentro[n].start;
}

audioEl.addEventListener('timeupdate', () => {
  const t = audioEl.currentTime;
  if (finFrase != null && t >= finFrase) { audioEl.pause(); finFrase = null; }
  if (!$('seguir').checked) return;
  const i = filas.findIndex(f => t >= f.start && t < f.end);
  filasEl.querySelectorAll('li.activa').forEach(li => li.classList.remove('activa'));
  const li = filasEl.children[i];
  if (li) { li.classList.add('activa'); if (!audioEl.paused && finFrase == null) li.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
});
audioEl.addEventListener('pause', () => { finFrase = null; });

$('reagrupar').addEventListener('click', () => {
  if (!palabras.length) return;
  filas = groupWords(palabras, { maxWords: +$('maxPalabras').value || 6 });
  pintar();
});

// ---------- 3. Descargar ----------
function nombreBase() { return nombreHistoria(archivo ? archivo.name.replace(/\.[^.]+$/, '') : 'subtitulos'); }
function bajar(texto, nombre, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
  a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('descargar').addEventListener('click', () => bajar(toSRT(filas), nombreBase() + '.srt', 'application/x-subrip'));
$('descargarTxt').addEventListener('click', () => bajar(filas.map(f => f.text).join('\n'), nombreBase() + '-guion.txt', 'text/plain'));
function avisar(t) { setEstado(t); const b = $('copiar'); b.textContent = t; setTimeout(() => (b.textContent = 'Copiar texto del SRT'), 2500); }
$('copiar').addEventListener('click', async () => {
  const texto = toSRT(filas);
  try { await navigator.clipboard.writeText(texto); return avisar('✓ Copiado. Pégalo en el chat.'); } catch {}
  // Plan B: mostrar el texto seleccionado para copiarlo a mano
  const ta = $('srtTexto');
  ta.hidden = false; ta.value = texto; ta.focus(); ta.select();
  try { if (document.execCommand('copy')) return avisar('✓ Copiado. Pégalo en el chat.'); } catch {}
  setEstado('Mantén pulsado el texto de abajo → Seleccionar todo → Copiar.');
});
// Compartir el archivo (menú de Android: WhatsApp, Claude, Drive...)
if (navigator.canShare && navigator.canShare({ files: [new File([''], 'a.txt', { type: 'text/plain' })] })) {
  $('compartir').hidden = false;
  $('compartir').addEventListener('click', async () => {
    const f = new File([toSRT(filas)], nombreBase() + '.srt', { type: 'text/plain' });
    try { await navigator.share({ files: [f], title: f.name }); } catch {}
  });
}

// Recupera el último trabajo si se cerró la página
try {
  const prev = JSON.parse(localStorage.getItem(GUARDADO) || 'null');
  if (prev && prev.length) { filas = prev; pintar(); setEstado('Recuperé tu último SRT. Elige el audio para escucharlo.'); }
} catch {}
