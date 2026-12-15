// Trình edit video: cắt clip, tua nhanh/chậm, chuyển cảnh theo nhịp nhạc, chèn chữ.
// Mọi thứ render bằng ffmpeg trên máy, không gọi AI.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import { buildAss, fontFamilyName } from './captions.js';

const FPS = 30;

function run(bin, args, cwd, onProgress) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => {
      err += d;
      if (err.length > 200000) err = err.slice(-50000);
      if (onProgress) { const m = String(d).match(/time=(\d+):(\d+):([\d.]+)/); if (m) onProgress(+m[1] * 3600 + +m[2] * 60 + +m[3]); }
    });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`ffmpeg lỗi (mã ${code}):\n` + err.split('\n').slice(-14).join('\n')))));
  });
}

export async function probeClip(file) {
  const out = await run(ffprobeStatic.path, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', file]);
  const j = JSON.parse(out);
  const v = (j.streams || []).find((s) => s.codec_type === 'video') || {};
  return {
    duration: Number(j.format?.duration) || 0,
    width: v.width || 0, height: v.height || 0,
    hasAudio: (j.streams || []).some((s) => s.codec_type === 'audio'),
  };
}

export async function thumbnail(src, t, dst) {
  await run(ffmpegPath, ['-y', '-ss', String(Math.max(0, t)), '-i', src, '-frames:v', '1', '-vf', 'scale=240:-2', '-q:v', '4', dst]);
  return dst;
}

// ---------- Phông chữ ----------
// Phông có sẵn trong Windows và gõ được tiếng Việt
const SYSTEM_FONTS = [
  ['Arial', 'arial.ttf'], ['Arial Đậm', 'arialbd.ttf'], ['Arial Black', 'ariblk.ttf'],
  ['Segoe UI', 'segoeui.ttf'], ['Segoe UI Đậm', 'segoeuib.ttf'], ['Segoe UI Black', 'seguibl.ttf'],
  ['Tahoma Đậm', 'tahomabd.ttf'], ['Verdana Đậm', 'verdanab.ttf'], ['Calibri Đậm', 'calibrib.ttf'],
  ['Trebuchet Đậm', 'trebucbd.ttf'], ['Bahnschrift', 'bahnschrift.ttf'], ['Times New Roman Đậm', 'timesbd.ttf'],
  ['Georgia Đậm', 'georgiab.ttf'], ['Cambria Đậm', 'cambriab.ttf'], ['Comic Sans Đậm', 'comicbd.ttf'],
];
const WIN_FONTS = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts');

export function listFonts(fontsDir) {
  const out = [];
  for (const [name, file] of SYSTEM_FONTS) {
    const p = path.join(WIN_FONTS, file);
    if (fs.existsSync(p)) out.push({ id: 'sys:' + file, name, path: p });
  }
  if (fs.existsSync(fontsDir)) {
    for (const f of fs.readdirSync(fontsDir).filter((x) => /\.(ttf|otf)$/i.test(x)).sort()) {
      out.push({ id: 'user:' + f, name: path.basename(f, path.extname(f)).replace(/[-_]+/g, ' '), path: path.join(fontsDir, f), user: true });
    }
  }
  return out;
}
export function fontPath(fontsDir, fid) {
  const f = listFonts(fontsDir).find((x) => x.id === fid);
  return f ? f.path : path.join(WIN_FONTS, 'arialbd.ttf');
}

// ---------- Tính dòng thời gian ----------
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Độ dài từng đoạn trên dòng thời gian (giây) sau khi cắt và đổi tốc độ. */
const clipLen = (c) => {
  const speed = clamp(Number(c.speed) || 1, 0.25, 4);
  const inP = clamp(Number(c.in) || 0, 0, c.duration);
  const outP = clamp(Number(c.out) || c.duration, inP + 0.1, c.duration);
  const freeze = clamp(Number(c.freeze) || 0, 0, 5);
  return { speed, inP, outP, freeze, len: (outP - inP) / speed + freeze };
};
export function timeline(project) {
  let t = 0;
  const lens = project.clips.map(clipLen);
  const segs = project.clips.map((c, i) => {
    const { speed, inP, outP, freeze, len } = lens[i];
    const last = i === project.clips.length - 1;
    const tr = !last && c.transition && c.transition !== 'cut'
      ? clamp(Number(c.transitionDur) || 0.3, 0.1, Math.min(1.5, len * 0.8, lens[i + 1].len * 0.8)) : 0;
    const s = { i, clip: c, speed, in: inP, out: outP, freeze, len, start: t, trans: tr ? c.transition : 'cut', transDur: tr };
    t += len;
    return s;
  });
  return { segs, total: t };
}

// ---------- Chuyển cảnh ----------
/**
 * Kiểu chuyển cảnh tự chế. Thông số theo kỹ thuật "cut the curve" (HyperFrames, Apache-2.0):
 * cắt đúng lúc chuyển động nhanh nhất, hai bên điểm cắt cùng hướng, cùng tốc độ, cùng độ nhòe.
 *  cut:   có -> cắt cứng tại tỉ lệ này của thời gian chuyển (cảnh cũ ra ngắn, cảnh mới vào dài hơn); không -> hòa bằng `base`
 *  tail:  hiệu ứng cuối clip trước, head: đầu clip sau
 *  scale: [từ, đến, kiểu tăng tốc]   move: [dx từ, dx đến, dy từ, dy đến, kiểu] (tỉ lệ khung hình)
 *  blur:  [từ, đến] (px ở khổ 1080)  shake / spin / glitch: hiệu ứng thêm
 */
const CUSTOM_TR = {
  // Nhóm "cắt theo đà": vận tốc khớp ở điểm cắt
  zoompunch: { cut: 0.3, tail: { scale: [1, 1.2, 'in3'], blur: [0, 18] }, head: { scale: [0.8, 1, 'expo'], blur: [18, 0] } },   // Zoom xuyên
  zoompull: { cut: 0.3, tail: { scale: [1, 0.8, 'in3'], blur: [0, 18] }, head: { scale: [1.25, 1, 'expo'], blur: [18, 0] } },   // Zoom lùi
  curveleft: { cut: 0.5, tail: { move: [0, -0.12, 0, 0, 'in4'], blur: [0, 9] }, head: { move: [0.12, 0, 0, 0, 'out4'], blur: [9, 0] } },
  curveright: { cut: 0.5, tail: { move: [0, 0.12, 0, 0, 'in4'], blur: [0, 9] }, head: { move: [-0.12, 0, 0, 0, 'out4'], blur: [9, 0] } },
  curveup: { cut: 0.5, tail: { move: [0, 0, 0, -0.12, 'in4'], blur: [0, 9] }, head: { move: [0, 0, 0.12, 0, 'out4'], blur: [9, 0] } },
  curvedown: { cut: 0.5, tail: { move: [0, 0, 0, 0.12, 'in4'], blur: [0, 9] }, head: { move: [0, 0, -0.12, 0, 'out4'], blur: [9, 0] } },
  rackfocus: { cut: 0.5, tail: { scale: [1, 1.03, 'in3'], blur: [0, 20] }, head: { scale: [1.03, 1, 'out4'], blur: [20, 0] } },    // Lấy nét
  // Nhóm hòa hình + hiệu ứng
  zoomenter: { base: 'fade', head: { scale: [1.4, 1, 'expo'] } },                                                            // Phóng vào cảnh mới
  flashzoom: { base: 'fadewhite', tail: { scale: [1, 1.3, 'in3'] }, head: { scale: [1.3, 1, 'out4'] } },                       // Chớp sáng + zoom
  spin: { base: 'fade', tail: { spin: 1, scale: [1, 1.6, 'in2'], blur: [0, 12] }, head: { spin: -1, scale: [1.6, 1, 'out2'], blur: [12, 0] } },
  shake: { base: 'fade', tail: { shake: 1 }, head: { shake: 1 } },
  glitch: { base: 'fadefast', tail: { glitch: 1, shake: 0.6 }, head: { glitch: 1, shake: 0.6 } },
  whipleft: { base: 'slideleft', tail: { blur: [0, 26] }, head: { blur: [26, 0] } },
  whipright: { base: 'slideright', tail: { blur: [0, 26] }, head: { blur: [26, 0] } },
  whipup: { base: 'slideup', tail: { blur: [0, 26] }, head: { blur: [26, 0] } },
  whipdown: { base: 'slidedown', tail: { blur: [0, 26] }, head: { blur: [26, 0] } },
  blurfade: { base: 'fade', tail: { blur: [0, 14] }, head: { blur: [14, 0] } },
  pulse: { base: 'fadewhite', tail: { scale: [1, 1.25, 'in2'], shake: 0.5 }, head: { scale: [1.25, 1, 'out2'] } },
};
/** Thời gian chuyển gợi ý cho từng kiểu (giây). */
export const TR_DEFAULT_DUR = { zoompunch: 0.7, zoompull: 0.7, curveleft: 0.6, curveright: 0.6, curveup: 0.6, curvedown: 0.6, rackfocus: 0.6 };
export const XFADE = ['fade', 'fadeblack', 'fadewhite', 'fadegrays', 'fadefast', 'fadeslow', 'dissolve', 'distance', 'pixelize', 'hblur',
  'wipeleft', 'wiperight', 'wipeup', 'wipedown', 'wipetl', 'wipetr', 'wipebl', 'wipebr',
  'slideleft', 'slideright', 'slideup', 'slidedown', 'smoothleft', 'smoothright', 'smoothup', 'smoothdown',
  'coverleft', 'coverright', 'coverup', 'coverdown', 'revealleft', 'revealright', 'revealup', 'revealdown',
  'circleopen', 'circleclose', 'circlecrop', 'rectcrop', 'vertopen', 'vertclose', 'horzopen', 'horzclose', 'radial', 'zoomin',
  'diagtl', 'diagtr', 'diagbl', 'diagbr', 'hlslice', 'hrslice', 'vuslice', 'vdslice', 'squeezeh', 'squeezev',
  'hlwind', 'hrwind', 'vuwind', 'vdwind'];
export const TRANSITION_KEYS = ['cut', ...Object.keys(CUSTOM_TR), ...XFADE];
/** Tham số xfade cho một kiểu chuyển cảnh: cắt cứng (xfade P chạy 1 → 0) hoặc kiểu hòa có sẵn. */
const xfadeArg = (tr) => {
  const c = CUSTOM_TR[tr];
  if (c?.cut) return `transition=custom:expr='if(gt(P,${(1 - c.cut).toFixed(3)}),A,B)'`;
  return `transition=${c?.base || (XFADE.includes(tr) ? tr : 'fade')}`;
};
const EASE = { lin: (p) => p, in2: (p) => `pow(${p},2)`, in3: (p) => `pow(${p},3)`, in4: (p) => `pow(${p},4)`,
  out2: (p) => `(1-pow(1-${p},2))`, out4: (p) => `(1-pow(1-${p},4))`, expo: (p) => `(1-pow(2,-10*${p}))` };

// ---------- Hiệu ứng clip ----------
const FILTERS = {
  vivid: 'eq=saturation=1.35:contrast=1.08',
  warm: 'colorbalance=rs=0.08:gs=0.02:bs=-0.08:rm=0.06:bm=-0.05,eq=saturation=1.1',
  cool: 'colorbalance=rs=-0.06:bs=0.1:rm=-0.04:bm=0.07',
  cinema: 'colorbalance=rs=-0.06:bs=0.08:rh=0.08:bh=-0.07,eq=saturation=1.12:contrast=1.06',
  vintage: 'curves=preset=vintage',
  fade: "curves=all='0/0.08 1/0.94',eq=saturation=0.85",
  bright: 'eq=brightness=0.05:saturation=1.12:gamma=1.08',
  drama: 'curves=preset=strong_contrast,eq=saturation=1.1',
  bw: 'hue=s=0,eq=contrast=1.15',
  sepia: 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131',
  pink: 'colorbalance=rs=0.08:bs=0.06:gm=-0.04,eq=saturation=1.1:brightness=0.03',
};
export const FILTER_KEYS = ['none', ...Object.keys(FILTERS)];
export const MOTION_KEYS = ['none', 'zoomin', 'zoomout', 'panleft', 'panright', 'panup', 'pandown'];
export const EFFECT_KEYS = ['none', 'shake', 'zoombeat', 'flashbeat', 'glitch', 'blur'];

const n3 = (v) => Number(v).toFixed(3);
/** Khung hình tĩnh của clip: z = phóng (1-3), x/y = vị trí (-1 trái/trên … 1 phải/dưới). */
export function clipFrame(c) {
  const f = c?.frame || {};
  return { z: clamp(+f.z || 1, 1, 3), x: clamp(+f.x || 0, -1, 1), y: clamp(+f.y || 0, -1, 1) };
}
/** Mức chuyển động máy quay (0.1-1, mặc định 0.5). */
export const motionAmt = (c) => clamp(+c?.motionAmt || 0.5, 0.1, 1);
/** Dựng chuỗi bộ lọc hiệu ứng cho một đoạn (thời gian cục bộ của đoạn, giây). */
function clipFx(s, prev, p, W, H) {
  const c = s.clip;
  const T = 'TT';                       // thay sau: 't' hoặc '(in/30)'
  const dur = s.len + s.transDur;
  const zs = [], dxs = [], dys = [], rots = [], flashes = [], post = [];
  // Khung hình tĩnh (phóng to + vị trí, kéo trực tiếp trên khung xem) và chuyển động máy quay
  const { z: FZ, x: FX, y: FY } = clipFrame(c);
  const amt = motionAmt(c);
  const cx = 0.5 + FX / 2, cy = 0.5 + FY / 2;   // vị trí khung cắt trong phần dư (0 = sát trái/trên, 1 = sát phải/dưới)
  let px = n3(cx), py = n3(cy);
  const framed = FZ !== 1 || FX !== 0 || FY !== 0;
  if (FZ !== 1) zs.push(n3(FZ));
  // Ken Burns (chuyển động máy quay)
  const m = c.motion || 'none';
  const prog = `min(1,${T}/${n3(Math.max(0.1, s.len))})`;
  const zd = n3(0.36 * amt);                    // mức 0.5 = phóng 18% như trước
  const in01 = (e) => `max(0,min(1,${e}))`;
  if (m === 'zoomin') zs.push(`(1+${zd}*${prog})`);
  if (m === 'zoomout') zs.push(`(1+${zd}-${zd}*${prog})`);
  if (/^pan/.test(m)) {
    zs.push(n3(1 + 0.3 * amt));                 // mức 0.5 = phóng 15% để có chỗ lia
    if (m === 'panleft') px = in01(`${n3(cx)}+0.5-${prog}`);
    if (m === 'panright') px = in01(`${n3(cx)}-0.5+${prog}`);
    if (m === 'panup') py = in01(`${n3(cy)}+0.5-${prog}`);
    if (m === 'pandown') py = in01(`${n3(cy)}-0.5+${prog}`);
  }
  // Hiệu ứng theo nhịp / liên tục
  const fx = c.effect || 'none';
  const every = Math.max(1, Number(p.music?.beatEvery) || 1);
  const beats = (p.music?.file ? (p.music.beats || []) : [])
    .filter((_, i) => i % every === 0)
    .map((b) => b - (Number(p.music.offset) || 0) + (Number(p.music.start) || 0) - s.start)
    .filter((b) => b >= -0.05 && b < s.len).slice(0, 40);
  if (fx === 'shake') { zs.push('1.06'); dxs.push(`0.012*sin(${T}*37)`); dys.push(`0.008*sin(${T}*29+1)`); }
  if (fx === 'zoombeat' && beats.length) zs.push(`(1+${beats.map((b) => `0.09*max(0,1-abs(${T}-${n3(b)})/0.16)`).join('+')})`);
  if (fx === 'flashbeat' && beats.length) flashes.push(beats.map((b) => `0.45*max(0,1-(t-${n3(b)})/0.14)*gte(t,${n3(b)})`).join('+'));
  if (fx === 'glitch') post.push(`rgbashift=rh=${Math.round(W / 90)}:bh=-${Math.round(W / 90)}:enable='lt(mod(t,1.3),0.18)'`);
  if (fx === 'blur') post.push('boxblur=4:1');

  // Chuyển cảnh tự chế: cuối đoạn này (tail) & đầu đoạn này (head, do clip trước quyết định)
  const scales = [];         // hệ số phóng (có thể < 1: thu nhỏ trên nền đen)
  let pad = false;
  const blurAt = (from, to, a, b) => {
    // Nhòe tăng/giảm theo 3 nấc (gblur không đổi độ nhòe theo thời gian được)
    const k = W / 1080, len = b - a;
    [[0, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 1]].forEach(([u, v], i) => {
      const f = from + (to - from) * ((i + 0.5) / 3);
      if (f < 1) return;
      post.push(`gblur=sigma=${(f * k).toFixed(1)}:enable='between(t,${n3(a + len * u)},${n3(a + len * v)})'`);
    });
  };
  const win = (kind, tr, d) => {
    const cfg = CUSTOM_TR[tr]?.[kind];
    if (!cfg) return;
    const cut = CUSTOM_TR[tr].cut;
    // Cửa sổ hiệu ứng (giây, thời gian của đoạn). Có cắt cứng: cảnh cũ chạy tới điểm cắt, cảnh mới chạy từ điểm cắt.
    const a = kind === 'tail' ? s.len : (cut ? d * cut : 0);
    const b = kind === 'tail' ? s.len + (cut ? d * cut : d) : d;
    const pr = `min(1,max(0,(${T}-${n3(a)})/${n3(Math.max(0.01, b - a))}))`;
    const inW = kind === 'tail' ? `gte(${T},${n3(s.len)})` : `lt(${T},${n3(d)})`;
    if (cfg.scale) {
      const [f, t2, e] = cfg.scale;
      scales.push(`(${f}+${n3(t2 - f)}*${EASE[e || 'lin'](pr)})`);
      if (Math.min(f, t2) < 1) pad = true;
    }
    if (cfg.move) {
      const [x0, x1, y0, y1, e] = cfg.move;
      if (x0 || x1) dxs.push(`(${x0}+${n3(x1 - x0)}*${EASE[e || 'lin'](pr)})`);
      if (y0 || y1) dys.push(`(${y0}+${n3(y1 - y0)}*${EASE[e || 'lin'](pr)})`);
      pad = true;
    }
    if (cfg.shake) { zs.push(`(1+0.07*${inW})`); dxs.push(`${inW}*${0.02 * cfg.shake}*sin(${T}*61)`); dys.push(`${inW}*${0.014 * cfg.shake}*sin(${T}*47+2)`); }
    if (cfg.spin) rots.push(`${cfg.spin}*PI*pow(${pr.split(T).join('t')},2)`);
    if (cfg.blur) blurAt(cfg.blur[0], cfg.blur[1], a, b);
    if (cfg.glitch) {
      post.push(`rgbashift=rh=${Math.round(W / 45)}:gv=${Math.round(W / 90)}:bh=-${Math.round(W / 45)}:enable='${kind === 'tail' ? `gte(t,${n3(a)})` : `lt(t,${n3(b)})`}'`);
      post.push(`noise=alls=40:allf=t:enable='${kind === 'tail' ? `gte(t,${n3((a + b) / 2)})` : `lt(t,${n3((a + b) / 2)})`}'`);
    }
  };
  if (s.transDur > 0) win('tail', s.trans, s.transDur);
  if (prev && prev.transDur > 0) win('head', prev.trans, prev.transDur);

  const out = [];
  if (zs.length || scales.length || dxs.length || dys.length || framed || m !== 'none') {
    // pad: thêm viền đen quanh khung để thu nhỏ / dịch khung được (zoompan không cho zoom < 1)
    const K = pad ? 1.26 : 1;
    const Z = [...zs, ...scales].join('*') || '1';
    const X = `(iw-iw/${K})/2+(iw/${K}-iw/zoom)*${px}${dxs.length ? '-iw/' + K + '*(' + dxs.join('+') + ')' : ''}`;
    const Y = `(ih-ih/${K})/2+(ih/${K}-ih/zoom)*${py}${dys.length ? '-ih/' + K + '*(' + dys.join('+') + ')' : ''}`;
    const z = (e) => e.split(T).join(`(in/${FPS})`);
    if (pad) out.push(`pad=${Math.round(W * K / 2) * 2}:${Math.round(H * K / 2) * 2}:(ow-iw)/2:(oh-ih)/2:black`);
    out.push(`zoompan=z='max(1,${K}*(${z(Z)}))':x='${z(X)}':y='${z(Y)}':d=1:s=${W}x${H}:fps=${FPS}`);
  }
  if (rots.length) out.push(`rotate=a='${rots.join('+')}':c=black`);
  out.push(...post);
  // Màu: bộ lọc + chỉnh tay + chớp sáng
  if (FILTERS[c.filter]) out.push(FILTERS[c.filter]);
  const a = c.adjust || {};
  const br = clamp(Number(a.bright) || 0, -100, 100) / 400, ct = 1 + clamp(Number(a.contrast) || 0, -100, 100) / 200, sa = 1 + clamp(Number(a.sat) || 0, -100, 100) / 100;
  if (br || ct !== 1 || sa !== 1 || flashes.length) {
    out.push(`eq=brightness='${n3(br)}${flashes.length ? '+' + flashes.join('+') : ''}':contrast=${n3(ct)}:saturation=${n3(sa)}${flashes.length ? ':eval=frame' : ''}`);
  }
  const temp = clamp(Number(a.temp) || 0, -100, 100);
  if (temp) out.push(`colortemperature=temperature=${Math.round(6500 - temp * 25)}`);
  if (Number(a.vignette) > 0) out.push(`vignette=angle=${n3(0.2 + clamp(Number(a.vignette), 0, 100) / 100 * 0.6)}`);
  void dur;
  return out.map((x) => x.split(T).join('t')).join(',');
}

const atempoChain = (s) => {
  const parts = [];
  let r = s;
  while (r > 2) { parts.push('atempo=2'); r /= 2; }
  while (r < 0.5) { parts.push('atempo=0.5'); r /= 0.5; }
  parts.push('atempo=' + r.toFixed(4));
  return parts.join(',');
};
// Phông chữ trong video không vẽ được emoji màu: bỏ emoji để không hiện ô vuông
export const cleanText = (s) => String(s || '').replace(/\r/g, '')
  .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]/gu, '')
  .replace(/[ \t]+\n/g, '\n').trim();
const hex = (c, a = 1) => '0x' + String(c || '#ffffff').replace('#', '').slice(0, 6).padEnd(6, '0') + '@' + clamp(a, 0, 1).toFixed(2);

/**
 * Render dự án edit.
 * @param {object} p  dự án
 * @param {object} o  { workDir, outFile, abs: (rel)=>đường dẫn, fontsDir, musicFile, preview, onProgress }
 */
export async function renderEdit(p, o) {
  const { segs, total } = timeline(p);
  if (!segs.length) throw new Error('Chưa có clip nào trên dòng thời gian.');
  const [W, H] = o.size || (o.preview ? [540, 960] : [1080, 1920]);
  const k = W / 1080; // hệ số cỡ chữ khi xem nhanh
  const vq = o.preview ? ['-preset', 'ultrafast', '-crf', '30'] : ['-preset', 'veryfast', '-crf', '19'];
  const work = path.join(o.workDir, o.preview ? '_preview' : '_render');
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  const report = (phase, frac) => o.onProgress?.({ phase, pct: Math.round(frac * 100) });

  // 1) Chuẩn hóa từng đoạn: cắt, đổi tốc độ, đưa về khung dọc, có tiếng (hoặc im lặng)
  const fill = p.fit === 'blur'
    ? `split[a][b];[a]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=20:2,eq=brightness=-0.08[bg];[b]scale=${W}:${H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`
    : `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`;
  for (const s of segs) {
    const c = s.clip;
    const need = s.len + s.transDur;                 // độ dài đoạn cần (thêm phần chồng cho chuyển cảnh)
    const holdEnd = c.reverse || s.freeze > 0;      // đảo ngược / dừng hình: chỉ đọc đúng [in, out], phần thừa giữ khung cuối
    const srcNeed = holdEnd ? s.out - s.in : Math.min(need * s.speed, c.duration - s.in);
    const shortBy = Math.max(0, need - srcNeed / s.speed);
    const src = o.abs(c.file);
    const keepAudio = p.keepClipAudio && c.hasAudio;
    const fxs = clipFx(s, segs[s.i - 1], p, W, H);
    const vf = `[0:v]${c.reverse ? 'reverse,' : ''}setpts=(PTS-STARTPTS)/${s.speed},${fill},setsar=1,fps=${FPS}${shortBy > 0.01 ? `,tpad=stop_mode=clone:stop_duration=${shortBy.toFixed(3)}` : ''}${fxs ? ',' + fxs : ''},format=yuv420p[v]`;
    const af = keepAudio
      ? `[0:a]${c.reverse ? 'areverse,' : ''}asetpts=PTS-STARTPTS,${atempoChain(s.speed)},aresample=44100,volume=${clamp(Number(p.clipVolume ?? 1), 0, 2)},apad[a]`
      : '[1:a]anull[a]';
    const args = ['-y', '-ss', s.in.toFixed(3), '-t', srcNeed.toFixed(3), '-i', src];
    if (!keepAudio) args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo');
    args.push('-filter_complex', `${vf};${af}`, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', ...vq, '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-t', need.toFixed(3), `s${s.i}.mp4`);
    await run(ffmpegPath, args, work);
    report('Đang xử lý clip ' + (s.i + 1) + '/' + segs.length, (s.i + 1) / segs.length * 0.5);
  }

  // 2) Nối các đoạn: chuyển cảnh xfade/acrossfade, hoặc cắt thẳng (concat)
  const args = ['-y'];
  segs.forEach((s) => args.push('-i', `s${s.i}.mp4`));
  const fc = [];
  // Mọi đoạn cùng đơn vị thời gian: concat (cắt thẳng) ra 1/1000000, xfade đòi hai đầu vào khớp nhau
  segs.forEach((s) => fc.push(`[${s.i}:v]settb=AVTB[tv${s.i}]`));
  let vPrev = '[tv0]', aPrev = '[0:a]', acc = 0;
  for (let i = 1; i < segs.length; i++) {
    const prev = segs[i - 1];
    acc += prev.len;
    const vo = `[v${i}]`, ao = `[a${i}]`;
    if (prev.transDur > 0) {
      fc.push(`${vPrev}[tv${i}]xfade=${xfadeArg(prev.trans)}:duration=${prev.transDur.toFixed(3)}:offset=${acc.toFixed(3)}${vo}`);
      fc.push(`${aPrev}[${i}:a]acrossfade=d=${prev.transDur.toFixed(3)}${ao}`);
    } else {
      fc.push(`${vPrev}[tv${i}]concat=n=2:v=1:a=0${vo}`);
      fc.push(`${aPrev}[${i}:a]concat=n=2:v=0:a=1${ao}`);
    }
    vPrev = vo; aPrev = ao;
  }

  // 3) Nhãn dán (ảnh PNG/WebP/GIF trong suốt) — nằm dưới lớp chữ
  let vChain = vPrev;
  let nextInput = segs.length;
  const stickers = (p.stickers || []).filter((st) => st.file && (st.full || (st.end > st.start && st.start < total)) && fs.existsSync(path.join(o.stickersDir || '', st.file)));
  stickers.forEach((st, j) => {
    const src = path.join(o.stickersDir, st.file);
    const isGif = /\.gif$/i.test(st.file);
    if (isGif) args.push('-ignore_loop', '0', '-t', total.toFixed(3), '-i', src);
    else args.push('-loop', '1', '-framerate', String(FPS), '-t', total.toFixed(3), '-i', src);
    const idx = nextInput++;
    const s0 = st.full ? 0 : clamp(+st.start, 0, total), e0 = st.full ? total : clamp(+st.end, s0 + 0.1, total);   // full: suốt video (logo)
    const sw = Math.max(8, Math.round(clamp(+st.w || 0.3, 0.03, 1.5) * W / 2) * 2);
    const rot = ((+st.rot || 0) * Math.PI) / 180;
    const chain = [`[${idx}:v]format=rgba`, `scale=${sw}:-1`];
    if (Math.abs(rot) > 0.001) chain.push(`rotate=${rot.toFixed(4)}:c=none:ow=rotw(${rot.toFixed(4)}):oh=roth(${rot.toFixed(4)})`);
    if (st.flip) chain.push('hflip');
    const op = clamp(+(st.opacity ?? 1), 0.05, 1);
    if (op < 0.999) chain.push(`colorchannelmixer=aa=${op.toFixed(2)}`);
    const anim = st.anim || 'pop';
    if (anim !== 'none') chain.push(`fade=t=in:st=${s0.toFixed(3)}:d=0.2:alpha=1`, `fade=t=out:st=${Math.max(s0, e0 - 0.2).toFixed(3)}:d=0.2:alpha=1`);
    fc.push(`${chain.join(',')}[st${j}]`);
    const X = clamp(+st.x, -0.2, 1.2).toFixed(4), Y = clamp(+st.y, -0.2, 1.2).toFixed(4);
    let dx = '', dy = '';
    if (anim === 'pop') dy = `+H*0.04*max(0,1-(t-${s0.toFixed(3)})/0.25)`;           // trượt lên nhẹ khi hiện
    if (anim === 'bounce') dy = `-abs(sin(PI*2*(t-${s0.toFixed(3)})))*H*0.018`;      // nhún nhảy liên tục
    if (anim === 'shake') dx = `+sin(PI*14*(t-${s0.toFixed(3)}))*W*0.006`;          // lắc nhẹ
    const out = `[so${j}]`;
    fc.push(`${vChain}[st${j}]overlay=x='${X}*W-w/2${dx}':y='${Y}*H-h/2${dy}':eval=frame:enable='between(t,${s0.toFixed(3)},${e0.toFixed(3)})'${out}`);
    vChain = out;
  });

  // 4) Phụ đề (libass): dưới lớp chữ, trên nhãn dán
  const caps = p.captions;
  if (caps?.enabled && (caps.words || []).length) {
    const fp = fontPath(o.fontsDir, caps.style?.font || 'sys:arialbd.ttf');
    fs.mkdirSync(path.join(work, 'capfonts'), { recursive: true });
    fs.copyFileSync(fp, path.join(work, 'capfonts', path.basename(fp)));
    fs.writeFileSync(path.join(work, 'captions.ass'), buildAss(caps, W, H, fontFamilyName(fp), total));
    fc.push(`${vChain}ass=captions.ass:fontsdir=capfonts[cap]`);
    vChain = '[cap]';
  }

  // 5) Chữ
  const texts = (p.texts || []).filter((t) => t.text?.trim() && t.end > t.start && t.start < total);
  const fontCopies = new Map();
  texts.forEach((t, j) => {
    const fp = fontPath(o.fontsDir, t.font);
    if (!fontCopies.has(fp)) {
      const name = `font${fontCopies.size}${path.extname(fp).toLowerCase()}`;
      fs.copyFileSync(fp, path.join(work, name));
      fontCopies.set(fp, name);
    }
    fs.writeFileSync(path.join(work, `t${j}.txt`), cleanText(t.text));
    const s0 = clamp(+t.start, 0, total), e0 = clamp(+t.end, s0 + 0.1, total);
    const size = Math.round((Number(t.size) || 72) * k);
    const fsExpr = t.anim === 'pop' ? `'${size}*min(1,0.55+0.45*(t-${s0})/0.18)'` : String(size);
    const alpha = t.anim === 'fade' || t.anim === 'pop'
      ? `'if(lt(t,${(s0 + 0.2).toFixed(2)}),(t-${s0.toFixed(2)})/0.2,if(gt(t,${(e0 - 0.2).toFixed(2)}),(${e0.toFixed(2)}-t)/0.2,1))'` : '1';
    const opts = [
      `fontfile=${fontCopies.get(fp)}`, `textfile=t${j}.txt`, 'expansion=none', `fontsize=${fsExpr}`, `fontcolor=${hex(t.color)}`,
      `x='${clamp(+t.x, 0, 1).toFixed(4)}*w-text_w/2'`, `y='${clamp(+t.y, 0, 1).toFixed(4)}*h-text_h/2'`,
      'text_align=C', `line_spacing=${Math.round(size * 0.12)}`, `alpha=${alpha}`,
      `enable='between(t,${s0.toFixed(3)},${e0.toFixed(3)})'`,
    ];
    if (+t.stroke > 0) opts.push(`borderw=${Math.max(1, Math.round(+t.stroke * k))}`, `bordercolor=${hex(t.strokeColor || '#000000')}`);
    if (t.box) opts.push('box=1', `boxcolor=${hex(t.boxColor || '#000000', Number(t.boxOpacity ?? 0.55))}`, `boxborderw=${Math.round(size * 0.35)}`);
    if (t.shadow) opts.push(`shadowx=${Math.round(4 * k)}`, `shadowy=${Math.round(4 * k)}`, 'shadowcolor=0x000000@0.55');
    const out = `[tx${j}]`;
    fc.push(`${vChain}drawtext=${opts.join(':')}${out}`);
    vChain = out;
  });
  fc.push(`${vChain}null[vout]`);

  // 6) Nhạc nền
  const mix = [aPrev];
  if (o.musicFile) {
    const mIdx = nextInput++;
    const off = Math.max(0, Number(p.music?.offset) || 0);
    args.push('-ss', off.toFixed(3), '-i', o.musicFile);
    const vol = clamp(Number(p.music?.volume ?? 1), 0, 2);
    // Khối nhạc trên dòng thời gian: bắt đầu ở giây "start", dài "len" (0 = tới hết video), làm to/nhỏ dần ở hai đầu
    const mStart = clamp(Number(p.music?.start) || 0, 0, Math.max(0, total - 0.1));
    const mLen = Number(p.music?.len) > 0 ? Math.min(Number(p.music.len), total - mStart) : total - mStart;
    const fIn = clamp(Number(p.music?.fadeIn) || 0.05, 0.02, mLen / 2);
    const fOut = p.music?.fadeOut != null && p.music.fadeOut !== '' ? clamp(Number(p.music.fadeOut) || 0.02, 0.02, mLen / 2) : Math.min(1.2, mLen / 4);
    const delay = mStart > 0.001 ? `,adelay=delays=${Math.round(mStart * 1000)}:all=1` : '';
    fc.push(`[${mIdx}:a]aresample=44100,atrim=0:${mLen.toFixed(3)},asetpts=PTS-STARTPTS,volume=${vol},afade=t=in:d=${fIn.toFixed(3)},afade=t=out:st=${(mLen - fOut).toFixed(3)}:d=${fOut.toFixed(3)}${delay}[mus]`);
    mix.push('[mus]');
  }
  // Cân âm lượng về -14 LUFS (mức Reels/TikTok/YouTube hay dùng), đỉnh tối đa -1,5 dB. Tắt được bằng p.loudness = false.
  const norm = p.loudness === false || o.preview ? 'anull' : 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=44100';
  fc.push(mix.length > 1 ? `${mix.join('')}amix=inputs=${mix.length}:duration=first:normalize=0,${norm}[aout]` : `${aPrev}${norm}[aout]`);

  args.push('-filter_complex', fc.join(';'), '-map', '[vout]', '-map', '[aout]', '-c:v', 'libx264', ...vq, '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-t', total.toFixed(3), '-movflags', '+faststart', 'out.mp4');
  await run(ffmpegPath, args, work, (sec) => report('Đang ghép, chèn chữ & nhãn dán', 0.5 + Math.min(1, sec / total) * 0.5));
  fs.copyFileSync(path.join(work, 'out.mp4'), o.outFile);
  fs.rmSync(work, { recursive: true, force: true });
  report('Xong', 1);
  return { duration: total, file: o.outFile };
}

// ---------- Tách nhạc / âm thanh từ video ----------
/** Lấy tiếng của video thành file mp3 (có thể cắt đoạn start–end, tính bằng giây). */
export async function extractAudio(src, dst, { start = 0, end = 0 } = {}) {
  const info = await probeClip(src);
  if (!info.hasAudio) throw new Error('Video này không có tiếng.');
  const args = ['-y'];
  if (start > 0) args.push('-ss', String(start));
  args.push('-i', src);
  if (end > start) args.push('-t', String(end - start));
  args.push('-vn', '-map', '0:a:0', '-c:a', 'libmp3lame', '-q:a', '2', dst);
  await run(ffmpegPath, args);
  if (!fs.existsSync(dst)) throw new Error('Không tách được âm thanh.');
  return { file: dst, duration: Math.max(0, (end > start ? end : info.duration) - start) };
}

/** Cắt một đoạn tiếng (mp3 mono 16 kHz, nhẹ) để gửi đi nhận dạng giọng nói. */
export async function extractSpeech(src, dst, { start = 0, dur = 0, speed = 1 } = {}) {
  const args = ['-y', '-ss', String(Math.max(0, start)), '-i', src];
  if (dur > 0) args.push('-t', String(dur));
  args.push('-vn', '-map', '0:a:0', '-af', `${speed !== 1 ? atempoChain(speed) + ',' : ''}aresample=16000`, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '48k', dst);
  await run(ffmpegPath, args);
  return dst;
}
