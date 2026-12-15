// Ghép video Reels 9:16 bằng ffmpeg: clip Veo/Flow hoặc ảnh (có hiệu ứng lia máy),
// phụ đề, giọng đọc, nhạc nền.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

const W = 1080, H = 1920, FPS = 30;
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function run(bin, args, cwd) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`ffmpeg lỗi (mã ${code}):\n` + err.split('\n').slice(-12).join('\n')))));
  });
}

export async function probe(file) {
  const out = await run(ffprobeStatic.path, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', file]);
  const j = JSON.parse(out);
  return {
    duration: Number(j.format?.duration) || 0,
    hasAudio: (j.streams || []).some((s) => s.codec_type === 'audio'),
  };
}

const VCODEC = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p'];
const ACODEC = ['-c:a', 'aac', '-ar', '44100', '-ac', '2'];

async function normalizeClip(src, dst, imageSeconds, index, maxSeconds = 0) {
  const ext = path.extname(src).toLowerCase();
  if (IMAGE_EXT.has(ext)) {
    const d = imageSeconds;
    // Ảnh tĩnh: phóng to 10% rồi lia chậm, xen kẽ trái→phải / phải→trái
    const dir = index % 2 === 0 ? `(in_w-out_w)*t/${d}` : `(in_w-out_w)*(1-t/${d})`;
    await run(ffmpegPath, [
      '-y', '-loop', '1', '-framerate', String(FPS), '-t', String(d), '-i', src,
      '-f', 'lavfi', '-t', String(d), '-i', 'anullsrc=r=44100:cl=stereo',
      '-filter_complex', `[0:v]scale=${Math.round(W * 1.1)}:${Math.round(H * 1.1)}:force_original_aspect_ratio=increase,crop=${W}:${H}:x='${dir}':y='(in_h-out_h)/2',setsar=1,fps=${FPS}[v]`,
      '-map', '[v]', '-map', '1:a', ...VCODEC, ...ACODEC, '-t', String(d), dst,
    ]);
    return d;
  }
  const info = await probe(src);
  const d = maxSeconds > 0 ? Math.min(info.duration || maxSeconds, maxSeconds) : (info.duration || 8);
  const args = ['-y', '-i', src];
  if (!info.hasAudio) args.push('-f', 'lavfi', '-t', String(d), '-i', 'anullsrc=r=44100:cl=stereo');
  args.push(
    '-filter_complex', `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${FPS}[v]`,
    '-map', '[v]', '-map', info.hasAudio ? '0:a:0' : '1:a', ...VCODEC, ...ACODEC, '-t', String(d), dst,
  );
  await run(ffmpegPath, args);
  return d;
}

// ---------- Phụ đề ----------
function ts(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
}

function chunkWords(text, max = 7) {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length; i += max) out.push(words.slice(i, i + max).join(' '));
  return out;
}

// Chia thời gian theo độ dài chữ: khớp tương đối với giọng đọc mà không cần nhận dạng giọng nói.
export function buildSrt(lines, totalSeconds) {
  const chunks = lines.flatMap((l) => chunkWords(l));
  const totalChars = chunks.reduce((a, c) => a + c.length, 0) || 1;
  let t = 0, i = 1, srt = '';
  for (const c of chunks) {
    const d = (c.length / totalChars) * totalSeconds;
    srt += `${i++}\n${ts(t)} --> ${ts(t + d - 0.05)}\n${c}\n\n`;
    t += d;
  }
  return srt;
}

/**
 * @param {object} o
 * @param {string[]} o.clips  đường dẫn clip/ảnh theo thứ tự
 * @param {string[]} o.lines  lời thoại (để làm phụ đề)
 * @param {string} o.workDir  thư mục làm việc của bài
 * @param {string} o.outFile
 * @param {string} [o.voiceFile]
 * @param {string} [o.musicFile]
 * @param {boolean} [o.keepClipAudio]
 * @param {boolean} [o.subtitles]
 * @param {number} [o.imageSeconds]
 * @param {number[]} [o.clipSeconds]  cắt mỗi clip tối đa bấy nhiêu giây (0 = giữ nguyên)
 */
export async function assemble(o) {
  if (!o.clips?.length) throw new Error('Chưa có clip hoặc ảnh nào để ghép.');
  const work = path.join(o.workDir, '_work');
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });

  const voiceDur = o.voiceFile ? (await probe(o.voiceFile)).duration : 0;
  // Nếu dùng ảnh tĩnh và có giọng đọc: chia đều thời lượng giọng cho các ảnh
  const imgCount = o.clips.filter((c) => IMAGE_EXT.has(path.extname(c).toLowerCase())).length;
  const imageSeconds = o.imageSeconds || (voiceDur && imgCount === o.clips.length ? Math.max(2, (voiceDur + 0.6) / imgCount) : 3);

  const parts = [];
  for (let i = 0; i < o.clips.length; i++) {
    const dst = path.join(work, `n${i}.mp4`);
    await normalizeClip(o.clips[i], dst, imageSeconds, i, o.clipSeconds?.[i] || 0);
    parts.push(dst);
  }
  fs.writeFileSync(path.join(work, 'list.txt'), parts.map((p) => `file '${path.basename(p)}'`).join('\n'));
  await run(ffmpegPath, ['-y', '-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', 'joined.mp4'], work);
  const videoDur = (await probe(path.join(work, 'joined.mp4'))).duration;
  const target = Math.max(videoDur, voiceDur ? voiceDur + 0.6 : 0);

  const useSubs = o.subtitles !== false && o.lines?.some((l) => l && l.trim());
  if (useSubs) fs.writeFileSync(path.join(work, 'subs.srt'), buildSrt(o.lines.filter(Boolean), voiceDur || videoDur));

  const args = ['-y', '-i', 'joined.mp4'];
  let n = 1;
  const voiceIdx = o.voiceFile ? n++ : -1;
  if (o.voiceFile) args.push('-i', path.resolve(o.voiceFile));
  const musicIdx = o.musicFile ? n++ : -1;
  if (o.musicFile) args.push('-stream_loop', '-1', '-i', path.resolve(o.musicFile));

  const pad = target - videoDur > 0.05 ? `,tpad=stop_mode=clone:stop_duration=${(target - videoDur).toFixed(2)}` : '';
  const subs = useSubs
    ? `,subtitles=subs.srt:force_style='FontName=Arial,FontSize=13,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=70'`
    : '';
  const fc = [`[0:v]null${pad}${subs}[v]`];
  const mix = [];
  const keepVol = o.keepClipAudio === false ? 0 : (o.voiceFile ? 0.35 : 1);
  fc.push(`[0:a]volume=${keepVol},apad[a0]`); mix.push('[a0]');
  if (voiceIdx > 0) { fc.push(`[${voiceIdx}:a]aresample=44100,volume=1.0,apad[a1]`); mix.push('[a1]'); }
  if (musicIdx > 0) { fc.push(`[${musicIdx}:a]aresample=44100,volume=0.12[a2]`); mix.push('[a2]'); }
  fc.push(`${mix.join('')}amix=inputs=${mix.length}:duration=longest:normalize=0[a]`);

  const tmpOut = path.join(work, 'final.mp4');
  args.push('-filter_complex', fc.join(';'), '-map', '[v]', '-map', '[a]', ...VCODEC, ...ACODEC, '-t', target.toFixed(2), '-movflags', '+faststart', 'final.mp4');
  await run(ffmpegPath, args, work);
  fs.copyFileSync(tmpOut, o.outFile);
  fs.rmSync(work, { recursive: true, force: true });
  return { duration: target, file: o.outFile };
}

// ---------- Video mẫu ----------
/** Nén video mẫu để gửi cho Gemini: cạnh dài tối đa 640px, 15 khung/giây, tối đa `maxSeconds` giây. */
export async function compressForAnalysis(src, dst, maxSeconds = 180) {
  await run(ffmpegPath, [
    '-y', '-i', src, '-t', String(maxSeconds),
    '-vf', "scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)',fps=15",
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '48k', '-ac', '1', '-movflags', '+faststart', dst,
  ]);
  return dst;
}

/** Cắt 1 khung hình tại giây `t` thành ảnh jpg. */
export async function extractFrame(src, t, dst) {
  await run(ffmpegPath, ['-y', '-ss', String(Math.max(0, t)), '-i', src, '-frames:v', '1', '-q:v', '3', dst]);
  if (!fs.existsSync(dst)) throw new Error('Không cắt được ảnh tại giây ' + t);
  return dst;
}

// ---------- Tách cảnh (chạy trên máy, không gọi AI) ----------
/** Tìm các điểm chuyển cảnh bằng bộ lọc scene của ffmpeg. Trả về danh sách giây. */
export function detectCuts(src, threshold = 0.3) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath, ['-hide_banner', '-i', src, '-an', '-vf', `scale=320:-2,select='gt(scene,${threshold})',showinfo`, '-f', 'null', '-'], { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error('ffmpeg không đọc được video:\n' + err.split('\n').slice(-6).join('\n')));
      resolve([...err.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1])).filter((t) => t > 0));
    });
  });
}

/**
 * Chia video thành các đoạn: cắt ở điểm chuyển cảnh, gộp đoạn quá ngắn,
 * chia nhỏ đoạn dài hơn maxLen (Flow/Veo làm tối đa khoảng 8 giây mỗi clip).
 */
export function buildSegments(cuts, duration, { minLen = 1.2, maxLen = 8 } = {}) {
  const pts = [0, ...cuts.filter((t) => t < duration - 0.3).sort((a, b) => a - b), duration];
  let segs = [];
  for (let i = 0; i < pts.length - 1; i++) if (pts[i + 1] - pts[i] > 0.05) segs.push({ start: pts[i], end: pts[i + 1] });
  // Gộp đoạn ngắn vào đoạn trước (hoặc đoạn sau nếu là đoạn đầu)
  const merged = [];
  for (const s of segs) {
    const last = merged[merged.length - 1];
    if (last && (s.end - s.start < minLen || last.end - last.start < minLen) && s.end - last.start <= maxLen) last.end = s.end;
    else merged.push({ ...s });
  }
  segs = [];
  for (const s of merged) {
    const len = s.end - s.start;
    const n = Math.ceil(len / maxLen - 1e-6);
    for (let k = 0; k < n; k++) segs.push({ start: s.start + (len * k) / n, end: s.start + (len * (k + 1)) / n });
  }
  return segs.map((s) => ({ start: +s.start.toFixed(2), end: +s.end.toFixed(2) }));
}

/** Cắt một đoạn video thành file mp4 riêng (giữ tiếng, cạnh dài tối đa 1080px). */
export async function cutClip(src, start, end, dst) {
  await run(ffmpegPath, [
    '-y', '-ss', String(start), '-i', src, '-t', String(Math.max(0.3, end - start)),
    '-vf', "scale='if(gt(iw,ih),min(1080,iw),-2)':'if(gt(iw,ih),-2,min(1080,ih))'",
    ...VCODEC, ...ACODEC, '-movflags', '+faststart', dst,
  ]);
  return dst;
}

/** Thay toàn bộ tiếng của video bằng tiếng của một file khác (VD: nhạc của video mẫu), mờ dần ở cuối. */
export async function replaceAudio(videoFile, audioSrc, outFile, { offset = 0 } = {}) {
  const src = await probe(audioSrc);
  if (!src.hasAudio) throw new Error('Video mẫu không có tiếng để lấy làm nhạc.');
  const d = (await probe(videoFile)).duration;
  const fade = Math.min(0.8, d / 4);
  await run(ffmpegPath, [
    '-y', '-i', videoFile, '-ss', String(offset), '-i', audioSrc,
    '-map', '0:v', '-map', '1:a:0', '-c:v', 'copy', ...ACODEC,
    '-af', `apad,afade=t=out:st=${(d - fade).toFixed(2)}:d=${fade.toFixed(2)}`, '-t', d.toFixed(2), '-movflags', '+faststart', outFile,
  ]);
  return outFile;
}
