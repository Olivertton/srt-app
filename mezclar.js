// Junta el video mudo con la voz en el navegador (ffmpeg.wasm).
// El video se copia tal cual (sin recomprimir, sin perder calidad).
// El audio se copia si ya es AAC/MP3 (m4a del móvil); si no, se convierte a AAC 192k.
import { nombreHistoria, proponerDesde } from './nombre.js';
const $ = (id) => document.getElementById(id);
let ff = null;

function estado(t, error = false) { const e = $('mezEstado'); e.textContent = t; e.className = 'estado' + (error ? ' error' : ''); }

async function cargar() {
  if (ff) return ff;
  estado('Cargando el editor (~32 MB la 1.ª vez)…');
  const { FFmpeg } = await import('./ffmpeg/index.js');
  const f = new FFmpeg();
  f.on('progress', ({ progress }) => {
    if (progress >= 0 && progress <= 1) { $('mezBarra').value = progress; estado(`Juntando… ${Math.round(progress * 100)} %`); }
  });
  await f.load({
    coreURL: new URL('./ffmpeg/core/ffmpeg-core.js', location.href).href,
    wasmURL: new URL('./ffmpeg/core/ffmpeg-core.wasm', location.href).href,
  });
  ff = f;
  return ff;
}

async function juntar() {
  const video = $('mezVideo').files[0];
  const audio = $('mezAudio').files[0] || $('archivo').files[0];
  if (!video) return estado('Elige el video mudo.', true);
  if (!audio) return estado('Elige el audio con tu voz.', true);
  $('mezJuntar').disabled = true;
  $('mezSalida').hidden = true;
  const barra = $('mezBarra'); barra.hidden = false; barra.removeAttribute('value');
  try {
    const f = await cargar();
    estado('Preparando archivos…');
    const extA = (audio.name.match(/\.[^.]+$/) || ['.m4a'])[0].toLowerCase();
    await f.writeFile('v.mp4', new Uint8Array(await video.arrayBuffer()));
    await f.writeFile('a' + extA, new Uint8Array(await audio.arrayBuffer()));
    const base = ['-i', 'v.mp4', '-i', 'a' + extA, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy'];
    const fin = ['-movflags', '+faststart', 'out.mp4'];
    const copiable = ['.m4a', '.mp3', '.aac', '.mp4'].includes(extA);
    let ret = copiable ? await f.exec([...base, '-c:a', 'copy', ...fin]) : -1;
    let copiado = copiable;
    if (ret !== 0) {
      copiado = false;
      estado('Convirtiendo el audio a AAC…');
      ret = await f.exec([...base, '-c:a', 'aac', '-b:a', '192k', ...fin]);
    }
    if (ret !== 0) throw new Error('ffmpeg no pudo juntar los archivos. ¿El video es mp4?');
    const datos = await f.readFile('out.mp4');
    for (const n of ['v.mp4', 'a' + extA, 'out.mp4']) { try { await f.deleteFile(n); } catch {} }
    const nombre = nombreHistoria(video.name.replace(/\.[^.]+$/, '').replace(/-?mudo$/i, '')) + '-con-voz.mp4';
    const file = new File([datos], nombre, { type: 'video/mp4' });
    const url = URL.createObjectURL(file);
    $('mezVista').src = url;
    $('mezDescargar').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = nombre; a.click(); };
    const btnC = $('mezCompartir');
    btnC.hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
    btnC.onclick = async () => { try { await navigator.share({ files: [file], title: nombre }); } catch {} };
    $('mezSalida').hidden = false;
    estado(`Listo (${(datos.length / 1e6).toFixed(1)} MB). Video sin recomprimir; audio ${copiado ? 'copiado tal cual' : 'convertido a AAC 192k'}. Revisa que la voz vaya sincronizada.`);
  } catch (err) {
    estado('No se pudo juntar: ' + (err && err.message || err) + '. Lo del SRT sigue funcionando.', true);
    ff = null; // por si se quedó sin memoria, se vuelve a cargar la próxima vez
  } finally {
    barra.hidden = true;
    $('mezJuntar').disabled = false;
  }
}

$('mezJuntar').addEventListener('click', juntar);
$('mezVideo').addEventListener('change', (e) => proponerDesde(e.target.files[0]));
$('mezAudio').addEventListener('change', (e) => proponerDesde(e.target.files[0]));
