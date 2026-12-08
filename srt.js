// Lógica pura: agrupar palabras en frases cortas y generar el texto SRT.

export function cleanWords(chunks) {
  const words = [];
  for (const c of chunks) {
    const text = (c.text || '').trim();
    if (!text) continue;
    let [s, e] = c.timestamp || [null, null];
    if (s == null) s = words.length ? words[words.length - 1].end : 0;
    if (e == null || e < s) e = s + 0.5;
    words.push({ text, start: s, end: e });
  }
  return words;
}

const CONECTORES = new Set(['y', 'e', 'o', 'u', 'que', 'de', 'del', 'el', 'la', 'los', 'las', 'un', 'una', 'en', 'con', 'a', 'al', 'por', 'para', 'mi', 'tu', 'su', 'se', 'me', 'te', 'le', 'lo', 'no', 'pero', 'como', 'cuando', 'porque']);

// opts: maxWords (palabras por frase), maxDur (segundos), gap (pausa que corta)
export function groupWords(words, opts = {}) {
  const maxWords = opts.maxWords ?? 6;
  const maxDur = opts.maxDur ?? 3;
  const gap = opts.gap ?? 0.5;
  const rows = [];
  let cur = [];
  const flush = () => {
    if (!cur.length) return;
    rows.push({
      start: cur[0].start,
      end: cur[cur.length - 1].end,
      text: cur.map(w => w.text).join(' ').replace(/\s+([,.;:?!…])/g, '$1'),
    });
    cur = [];
  };
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1];
    const dur = w.end - cur[0].start;
    const strong = /[.?!…]["»”)]?$/.test(w.text);
    const soft = /[,;:]$/.test(w.text) && cur.length >= 3;
    const pause = next && next.start - w.end > gap;
    if (strong || soft || pause || !next) return flush();
    if (cur.length >= maxWords || dur >= maxDur) {
      // no terminar una frase en "y", "que", "de"...: esa palabra pasa a la siguiente
      const last = cur[cur.length - 1];
      if (cur.length > 2 && CONECTORES.has(last.text.toLowerCase())) {
        cur.pop(); flush(); cur.push(last);
      } else flush();
    }
  });
  return rows;
}

export function fmt(t) {
  t = Math.max(0, t);
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  const r = ms % 1000;
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}

// Texto corto para los campos de tiempo: m:ss.mmm
export function short(t) {
  t = Math.max(0, t);
  const m = Math.floor(t / 60);
  const s = (t - m * 60).toFixed(3).padStart(6, '0');
  return `${m}:${s}`;
}

// Acepta "1:23.450", "1:23,450", "83.45" o "00:01:23,450"
export function parseTime(str) {
  const parts = String(str).trim().replace(',', '.').split(':').map(Number);
  if (parts.some(isNaN)) return NaN;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

export function toSRT(rows) {
  return rows
    .map((r, i) => `${i + 1}\n${fmt(r.start)} --> ${fmt(r.end)}\n${r.text.trim()}\n`)
    .join('\n');
}

// Lee un SRT existente (para volver a editarlo)
export function fromSRT(text) {
  return text.replace(/\r/g, '').trim().split(/\n\s*\n/).map(block => {
    const lines = block.split('\n');
    const i = lines.findIndex(l => l.includes('-->'));
    if (i < 0) return null;
    const [a, b] = lines[i].split('-->');
    return { start: parseTime(a), end: parseTime(b), text: lines.slice(i + 1).join(' ') };
  }).filter(Boolean);
}
