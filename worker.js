// Corre Whisper dentro del navegador (sin servidores). Se ejecuta en un Web Worker
// para que la página no se congele mientras transcribe.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

env.allowLocalModels = false; // descarga el modelo de Hugging Face y lo guarda en caché del navegador

const SR = 16000;
let asr = null;
let loadedKey = '';

async function load(model, device) {
  const key = model + '|' + device;
  if (asr && loadedKey === key) return asr;
  const dtype = device === 'webgpu'
    ? { encoder_model: 'fp32', decoder_model_merged: 'q4' }
    : { encoder_model: 'q8', decoder_model_merged: 'q8' };
  asr = await pipeline('automatic-speech-recognition', model, {
    device,
    dtype,
    progress_callback: (p) => {
      if (p.status === 'progress' && p.total) {
        self.postMessage({ type: 'download', file: p.file, loaded: p.loaded, total: p.total });
      }
    },
  });
  loadedKey = key;
  return asr;
}

// Corta el audio en trozos de hasta 28 s, buscando el momento más silencioso
// entre los segundos 20 y 28 para no partir palabras.
function trozos(audio) {
  const out = [];
  let ini = 0;
  const win = Math.round(0.05 * SR); // ventanas de 50 ms
  while (ini < audio.length) {
    if (audio.length - ini <= 28 * SR) { out.push([ini, audio.length]); break; }
    let mejor = ini + 28 * SR, minE = Infinity;
    for (let p = ini + 20 * SR; p + win <= ini + 28 * SR; p += win) {
      let e = 0;
      for (let k = p; k < p + win; k++) e += audio[k] * audio[k];
      if (e < minE) { minE = e; mejor = p + Math.round(win / 2); }
    }
    out.push([ini, mejor]);
    ini = mejor;
  }
  return out;
}

self.onmessage = async (e) => {
  const { audio, model, language, gpu } = e.data;
  let device = gpu ? 'webgpu' : 'wasm';
  try {
    self.postMessage({ type: 'status', text: 'Cargando modelo…' });
    try {
      await load(model, device);
    } catch (err) {
      if (device !== 'webgpu') throw err;
      device = 'wasm'; // si la GPU falla, se intenta en modo normal
      self.postMessage({ type: 'status', text: 'La GPU no funcionó, usando modo normal…' });
      await load(model, device);
    }
    const partes = trozos(audio);
    const chunks = [];
    const t0 = performance.now();
    for (let i = 0; i < partes.length; i++) {
      const [a, b] = partes[i];
      self.postMessage({ type: 'progress', done: i, total: partes.length, elapsed: (performance.now() - t0) / 1000, device });
      const out = await asr(audio.subarray(a, b), { language, task: 'transcribe', return_timestamps: 'word' });
      const off = a / SR, fin = (b - a) / SR;
      for (const c of out.chunks || []) {
        const [s, en] = c.timestamp;
        chunks.push({ text: c.text, timestamp: [s == null ? null : off + Math.min(s, fin), en == null ? null : off + Math.min(en, fin)] });
      }
    }
    self.postMessage({ type: 'progress', done: partes.length, total: partes.length, elapsed: (performance.now() - t0) / 1000, device });
    self.postMessage({ type: 'done', chunks, device });
  } catch (err) {
    self.postMessage({ type: 'error', text: String(err && err.message || err) });
  }
};
