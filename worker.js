// Corre Whisper dentro del navegador (sin servidores). Se ejecuta en un Web Worker
// para que la página no se congele mientras transcribe.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

env.allowLocalModels = false; // descarga el modelo de Hugging Face y lo guarda en caché del navegador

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
    self.postMessage({ type: 'status', text: 'Transcribiendo… (puede tardar unos minutos)' });
    const out = await asr(audio, {
      language,
      task: 'transcribe',
      return_timestamps: 'word',
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    self.postMessage({ type: 'done', chunks: out.chunks || [], text: out.text, device });
  } catch (err) {
    self.postMessage({ type: 'error', text: String(err && err.message || err) });
  }
};
