// Phụ đề: chia dòng, đọc/ghi .srt, dựng file .ass (libass vẽ trong ffmpeg), nhận dạng giọng nói bằng Whisper trên máy.
// Cách chia dòng và tô từ đang đọc học theo ytb-edit-kit (MIT); kiểu "dòng phụ đề + vài từ nhấn" theo HyperFrames (Apache-2.0).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const CAPTION_STYLES = {
  karaoke: { label: 'Chữ trắng viền đen, từ đang đọc màu vàng', mode: 'line', size: 64, color: '#ffffff', highlight: '#ffe14d', stroke: 5, box: false, upper: false, maxChars: 26 },
  box: { label: 'Hộp đen chữ trắng', mode: 'line', size: 56, color: '#ffffff', highlight: '#ffe14d', stroke: 0, box: true, upper: false, maxChars: 28 },
  pop: { label: 'Từng chữ to, bật lên (kiểu TikTok)', mode: 'word', size: 96, color: '#ffffff', highlight: '#ffe14d', stroke: 7, box: false, upper: true, maxChars: 14 },
  clean: { label: 'Phụ đề đơn giản', mode: 'plain', size: 52, color: '#ffffff', highlight: '#ffffff', stroke: 3, box: false, upper: false, maxChars: 32 },
};
export const defaultCaptions = () => ({ enabled: true, words: [], source: '', style: { preset: 'karaoke', font: 'sys:arialbd.ttf', y: 0.72, ...CAPTION_STYLES.karaoke } });

const cleanWord = (w) => String(w || '').replace(/[{}\\]/g, '')
  .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}]/gu, '').trim();

/** Chia từ thành các dòng: tối đa maxChars ký tự, ngắt khi ngừng nói ≥ 0,35 giây hoặc hết câu. */
export function groupWords(words, maxChars = 26) {
  const groups = [];
  let cur = [];
  for (const w of words) {
    const gap = cur.length ? w.s - cur[cur.length - 1].e : 0;
    if (cur.length && ((cur.map((x) => x.w).join(' ') + ' ' + w.w).length > maxChars || gap >= 0.35)) { groups.push(cur); cur = []; }
    cur.push(w);
    if (/[.?!…]$/.test(w.w)) { groups.push(cur); cur = []; }
  }
  if (cur.length) groups.push(cur);
  return groups;
}

/** Rải đều các từ của một câu vào khoảng [s, e] (dùng cho .srt và khi sửa chữ). */
export function spreadWords(text, s, e) {
  const ws = String(text).split(/\s+/).map(cleanWord).filter(Boolean);
  if (!ws.length) return [];
  const total = ws.reduce((n, w) => n + w.length + 1, 0);
  let t = s;
  return ws.map((w) => {
    const d = (e - s) * ((w.length + 1) / total);
    const o = { w, s: +t.toFixed(3), e: +(t + d).toFixed(3) };
    t += d;
    return o;
  });
}

const srtTime = (t) => {
  const ms = Math.round(Math.max(0, t) * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};
export function parseSrt(text) {
  const words = [];
  const toSec = (x) => { const m = x.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : NaN; };
  for (const block of String(text).replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.split('\n').filter((l) => l.trim());
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti < 0) continue;
    const [a, b] = lines[ti].split('-->').map(toSec);
    if (!(b > a)) continue;
    const body = lines.slice(ti + 1).join(' ').replace(/<[^>]+>/g, '');
    words.push(...spreadWords(body, a, b));
  }
  return words;
}
export function toSrt(words, maxChars = 32) {
  return groupWords(words, maxChars).map((g, i) => `${i + 1}\n${srtTime(g[0].s)} --> ${srtTime(g[g.length - 1].e)}\n${g.map((w) => w.w).join(' ')}\n`).join('\n');
}

// ---------- Tên phông trong file .ttf/.otf (bảng "name") để libass tìm đúng phông ----------
export function fontFamilyName(file) {
  try {
    const b = fs.readFileSync(file);
    const n = b.readUInt16BE(4);
    for (let i = 0; i < n; i++) {
      const rec = 12 + i * 16;
      if (b.toString('ascii', rec, rec + 4) !== 'name') continue;
      const off = b.readUInt32BE(rec + 8);
      const count = b.readUInt16BE(off + 2), strOff = off + b.readUInt16BE(off + 4);
      const found = {};
      for (let j = 0; j < count; j++) {
        const r = off + 6 + j * 12;
        const plat = b.readUInt16BE(r), nameId = b.readUInt16BE(r + 6), len = b.readUInt16BE(r + 8), o = b.readUInt16BE(r + 10);
        if (![1, 2, 4].includes(nameId) || found[nameId]) continue;
        const raw = b.subarray(strOff + o, strOff + o + len);
        if (plat === 3 || plat === 0) { let s = ''; for (let k = 0; k + 1 < raw.length; k += 2) s += String.fromCharCode(raw.readUInt16BE(k)); found[nameId] = s; }
        else if (plat === 1) found[nameId] = raw.toString('latin1');
      }
      return { family: found[1] || 'Arial', sub: found[2] || 'Regular', full: found[4] || found[1] || 'Arial' };
    }
  } catch { /* bỏ qua */ }
  return { family: 'Arial', sub: 'Bold', full: 'Arial Bold' };
}

// ---------- File .ass ----------
const assColor = (hex, alpha = 0) => {
  const h = String(hex || '#ffffff').replace('#', '').padEnd(6, '0');
  return `&H${Math.round(alpha * 255).toString(16).padStart(2, '0')}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
};
const assTime = (t) => {
  const cs = Math.round(Math.max(0, t) * 100);
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
};
/**
 * @param caps  { words: [{w, s, e, key}], style }
 * @param font  { family, sub }  phông đã chép vào thư mục fontsdir
 */
export function buildAss(caps, W, H, font, total) {
  const st = { ...CAPTION_STYLES.karaoke, ...(caps.style || {}) };
  const k = W / 1080;
  const size = Math.round(clamp(+st.size || 64, 20, 200) * k);
  const bold = /bold|black|heavy/i.test(font.sub) ? -1 : 0;
  const outline = st.box ? Math.round(size * 0.22) : Math.round(clamp(+st.stroke || 0, 0, 16) * k);
  const x = Math.round(W / 2), y = Math.round(clamp(+st.y || 0.72, 0.05, 0.95) * H);
  const hl = assColor(st.highlight), base = assColor(st.color);
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,${font.family},${size},${base},${hl},${st.box ? assColor('#000000', 0.35) : '&H00000000'},${assColor('#000000', 0.45)},${bold},0,0,0,100,100,0,0,${st.box ? 3 : 1},${outline},${st.box ? 0 : Math.round(2 * k)},5,40,40,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const up = (w) => (st.upper ? w.toLocaleUpperCase('vi') : w);
  const words = (caps.words || []).filter((w) => w.w && w.e > w.s && w.s < total).map((w) => ({ ...w, w: cleanWord(w.w) })).filter((w) => w.w);
  const ev = [];
  const pos = `{\\an5\\pos(${x},${y})}`;
  const keyTag = (w) => (w.key ? `{\\c${hl}\\fscx125\\fscy125}` : '');
  if (st.mode === 'word') {
    words.forEach((w, i) => {
      const end = Math.min(total, i + 1 < words.length ? Math.min(words[i + 1].s, w.e + 0.6) : w.e + 0.4);
      const big = w.key ? `\\c${hl}\\fscx130\\fscy130` : '';
      ev.push(`Dialogue: 0,${assTime(w.s)},${assTime(Math.max(end, w.s + 0.12))},Cap,,0,0,0,,${pos}{\\fscx70\\fscy70\\t(0,90,\\fscx100\\fscy100)${big}}${up(w.w)}`);
    });
  } else {
    for (const g of groupWords(words, clamp(+st.maxChars || 26, 8, 60))) {
      const gs = g[0].s, ge = Math.min(total, g[g.length - 1].e + 0.15);
      if (st.mode === 'plain') {
        ev.push(`Dialogue: 0,${assTime(gs)},${assTime(ge)},Cap,,0,0,0,,${pos}${g.map((w) => `${keyTag(w)}${up(w.w)}${w.key ? '{\\r}' : ''}`).join(' ')}`);
        continue;
      }
      // Mỗi từ một sự kiện: cả dòng hiện, từ đang đọc đổi màu và to lên một chút
      g.forEach((w, i) => {
        const s = i === 0 ? gs : w.s;
        const e = i + 1 < g.length ? g[i + 1].s : ge;
        if (e <= s) return;
        const txt = g.map((x, j) => (j === i
          ? `{\\c${hl}\\fscx${x.key ? 125 : 110}\\fscy${x.key ? 125 : 110}}${up(x.w)}{\\r}`
          : `${keyTag(x)}${up(x.w)}${x.key ? '{\\r}' : ''}`)).join(' ');
        ev.push(`Dialogue: 0,${assTime(s)},${assTime(e)},Cap,,0,0,0,,${pos}${txt}`);
      });
    }
  }
  return head + ev.join('\n') + '\n';
}

// ---------- Whisper trên máy (miễn phí, cần: pip install faster-whisper) ----------
const PY = process.platform === 'win32' ? 'python' : 'python3';
let whisperCache = null;
export function whisperStatus() {
  if (whisperCache) return Promise.resolve(whisperCache);
  return new Promise((resolve) => {
    const p = spawn(PY, ['-c', 'import faster_whisper,sys;print(faster_whisper.__version__)'], { windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', () => resolve({ python: false, installed: false }));
    p.on('close', (code) => {
      const r = { python: !/not found|is not recognized/i.test(err), installed: code === 0, version: out.trim() };
      if (r.installed) whisperCache = r;
      resolve(r);
    });
  });
}
/** Nhận dạng giọng nói → [{w, s, e}]. Lần đầu tải mô hình (small ≈ 0,5 GB, medium ≈ 1,5 GB). */
export function transcribeWhisper(audioFile, { lang = 'vi', model = 'small', onLine } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(PY, [path.join(ROOT, 'tools', 'whisper_words.py'), audioFile, lang, model], { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => { err += d; onLine?.(String(d)); });
    p.on('error', (e) => reject(new Error('Không chạy được Python: ' + e.message)));
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error('Whisper lỗi: ' + err.split('\n').filter(Boolean).slice(-3).join(' ')));
      try { resolve(JSON.parse(out.trim().split('\n').pop())); } catch { reject(new Error('Whisper trả về dữ liệu lạ.')); }
    });
  });
}
