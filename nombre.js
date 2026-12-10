// Nombre de la historia: se usa para nombrar todo lo que sale de la app
// (audio, .srt, guion y video con voz). Se recuerda el último que escribiste.
const CLAVE = 'srt-app-nombre';
const campo = () => document.getElementById('nombreHistoria');
let escritoAhora = false; // true si lo escribiste en esta visita (entonces no se cambia solo)

// "La mamá del roomie!" -> "la-mama-del-roomie"
export function slug(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

// Nombres que pone el celular solo (no dicen de qué historia es)
export function esGenerico(base) {
  const resto = slug(base).split('-').filter(p => !/^(grabacion|recording|record|rec|voice|nota|de|voz|audio|aud|ptt|vid|video|img|screen|whatsapp|wa\d*|new|sonido|sound|track|pista|captura|mudo|out|final|v\d*|\d+)$/.test(p));
  return !resto.some(p => /[a-z]{3}/.test(p));
}

// Devuelve el nombre limpio, o el plan B si el campo está vacío
export function nombreHistoria(planB = 'historia') { return slug(campo()?.value) || slug(planB) || 'historia'; }

// Al elegir un archivo: si trae un nombre útil y no escribiste uno en esta visita, lo propone
export function proponerDesde(file, quitar = /-?(mudo|con-voz)$/) {
  const c = campo(); if (!c || !file) return;
  const base = slug(file.name.replace(/\.[^.]+$/, '')).replace(quitar, '');
  if (escritoAhora && c.value.trim()) return;
  if (esGenerico(base)) return;
  c.value = base; guardarNombre();
}

function guardarNombre() { try { localStorage.setItem(CLAVE, campo().value); } catch {} }

const c = campo();
if (c) {
  try { c.value = localStorage.getItem(CLAVE) || ''; } catch {}
  c.addEventListener('input', () => { escritoAhora = true; guardarNombre(); });
  c.addEventListener('change', () => { const s = slug(c.value); if (s) c.value = s; guardarNombre(); });
}
