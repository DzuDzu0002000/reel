import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import express from 'express';
import multer from 'multer';
import { getDb, save, id, now, nextPostCode, publicSettings, ROOT, DATA_DIR, MEDIA_DIR, POSTS_DIR, MUSIC_DIR } from './lib/store.js';
import * as ai from './lib/ai.js';
import { assemble } from './lib/video.js';
import { parseCsv, guessColumns, mapRows } from './lib/report.js';

const PORT = Number(process.env.PORT) || 5173;
const app = express();
app.use(express.json({ limit: '25mb' }));
// no-cache: trình duyệt luôn kiểm tra bản mới khi cập nhật tool
app.use(express.static(path.join(ROOT, 'public'), { setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
app.use('/files', express.static(DATA_DIR));

const upload = multer({
  storage: multer.diskStorage({
    destination: MEDIA_DIR,
    filename: (_req, file, cb) => cb(null, id() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
});
const musicUpload = multer({ storage: multer.diskStorage({ destination: MUSIC_DIR, filename: (_r, f, cb) => cb(null, f.originalname.replace(/[^\w.\-]/g, '_')) }) });
const memUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

// Bọc route async để lỗi trả về JSON tiếng Việt
const h = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
  console.error(e);
  res.status(e.status || 500).json({ error: e.message || String(e) });
});
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

const rel = (abs) => path.relative(DATA_DIR, abs).split(path.sep).join('/');
const abs = (r) => path.join(DATA_DIR, r);
const db = () => getDb();
const findOr404 = (list, key, what) => { const x = list.find((i) => i.id === key); if (!x) throw fail(`Không tìm thấy ${what}.`, 404); return x; };
const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function addMedia(m) {
  const item = { id: id(), at: now(), ...m };
  db().media.push(item);
  return item;
}
function mediaUrl(m) { return m ? { ...m, url: '/files/' + m.file } : null; }
function postDir(post) {
  const d = path.join(POSTS_DIR, `${post.code}-${slug(db().products.find((p) => p.id === post.productId)?.name)}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

// ---------- Cài đặt ----------
app.get('/api/settings', (_req, res) => res.json(publicSettings()));
app.put('/api/settings', h((req, res) => {
  const s = db().settings;
  const body = { ...req.body };
  if (!body.apiKey || String(body.apiKey).startsWith('••••')) delete body.apiKey;
  delete body.apiKeySet;
  for (const k of Object.keys(body)) if (k in s) s[k] = typeof s[k] === 'number' ? Number(body[k]) : body[k];
  save();
  res.json(publicSettings());
}));
app.post('/api/settings/test', h(async (_req, res) => {
  const models = await ai.listModels();
  res.json({ ok: true, models });
}));

// ---------- Sản phẩm ----------
app.get('/api/products', (_req, res) => {
  const d = db();
  res.json(d.products.map((p) => ({
    ...p,
    images: p.imageIds.map((i) => mediaUrl(d.media.find((m) => m.id === i))).filter(Boolean),
    postCount: d.posts.filter((x) => x.productId === p.id).length,
  })));
});
app.post('/api/products', upload.array('images', 10), h((req, res) => {
  const b = req.body;
  if (!b.name?.trim()) throw fail('Cần nhập tên sản phẩm.');
  const p = {
    id: id(), name: b.name.trim(), category: b.category || '', shopeeUrl: b.shopeeUrl || '', affiliateLink: b.affiliateLink || '',
    price: Number(b.price) || 0, commissionPct: Number(b.commissionPct) || 0, notes: b.notes || '', imageIds: [], createdAt: now(),
  };
  for (const f of req.files || []) p.imageIds.push(addMedia({ kind: 'image', source: 'upload', productId: p.id, file: rel(f.path) }).id);
  db().products.push(p); save();
  res.json(p);
}));
app.put('/api/products/:id', h((req, res) => {
  const p = findOr404(db().products, req.params.id, 'sản phẩm');
  for (const k of ['name', 'category', 'shopeeUrl', 'affiliateLink', 'notes']) if (k in req.body) p[k] = req.body[k];
  for (const k of ['price', 'commissionPct']) if (k in req.body) p[k] = Number(req.body[k]) || 0;
  if (Array.isArray(req.body.imageIds)) p.imageIds = req.body.imageIds;
  save(); res.json(p);
}));
app.post('/api/products/:id/images', upload.array('images', 10), h((req, res) => {
  const p = findOr404(db().products, req.params.id, 'sản phẩm');
  for (const f of req.files || []) p.imageIds.push(addMedia({ kind: 'image', source: 'upload', productId: p.id, file: rel(f.path) }).id);
  save(); res.json(p);
}));
app.delete('/api/products/:id', h((req, res) => {
  const d = db();
  if (d.posts.some((x) => x.productId === req.params.id)) throw fail('Sản phẩm đang có bài viết. Xóa các bài trước.');
  d.products = d.products.filter((p) => p.id !== req.params.id); save();
  res.json({ ok: true });
}));

// ---------- Ảnh / media ----------
app.get('/api/media', (req, res) => {
  let list = db().media;
  if (req.query.productId) list = list.filter((m) => m.productId === req.query.productId);
  if (req.query.postId) list = list.filter((m) => m.postId === req.query.postId);
  if (req.query.kind) list = list.filter((m) => m.kind === req.query.kind);
  res.json(list.slice().reverse().map(mediaUrl));
});
app.get('/api/image-presets', (_req, res) => res.json(ai.IMAGE_PRESETS));
app.post('/api/media/generate', h(async (req, res) => {
  const { productId, preset = 'studio', customPrompt = '', aspectRatio = '9:16', count = 1, refIds } = req.body;
  const p = findOr404(db().products, productId, 'sản phẩm');
  const ids = refIds?.length ? refIds : p.imageIds.slice(0, 3);
  const refs = ids.map((i) => db().media.find((m) => m.id === i)).filter(Boolean).map((m) => abs(m.file));
  if (!refs.length) throw fail('Sản phẩm chưa có ảnh gốc để làm tham chiếu.');
  const prompt = [ai.IMAGE_PRESETS[preset] || '', customPrompt].filter(Boolean).join(' ');
  const out = [];
  for (let i = 0; i < Math.min(Number(count) || 1, 4); i++) {
    const img = await ai.generateImage({ prompt, refImages: refs, aspectRatio });
    const file = path.join(MEDIA_DIR, id() + (img.mimeType.includes('jpeg') ? '.jpg' : '.png'));
    fs.writeFileSync(file, img.buffer);
    out.push(mediaUrl(addMedia({ kind: 'image', source: 'ai', productId, preset, prompt, aspectRatio, file: rel(file) })));
    save();
  }
  res.json(out);
}));
app.delete('/api/media/:id', h((req, res) => {
  const d = db();
  const m = findOr404(d.media, req.params.id, 'file');
  d.media = d.media.filter((x) => x.id !== m.id);
  for (const p of d.products) p.imageIds = p.imageIds.filter((x) => x !== m.id);
  for (const p of d.posts) p.clips = (p.clips || []).filter((x) => x !== m.id);
  try { fs.unlinkSync(abs(m.file)); } catch { /* đã xóa */ }
  save(); res.json({ ok: true });
}));

// ---------- Nhạc nền ----------
app.get('/api/music', (_req, res) => res.json(fs.readdirSync(MUSIC_DIR).filter((f) => /\.(mp3|m4a|wav|aac|ogg)$/i.test(f))));
app.post('/api/music', musicUpload.array('files', 20), (_req, res) => res.json({ ok: true }));

// ---------- Bài đăng ----------
function postView(p) {
  const d = db();
  const product = d.products.find((x) => x.id === p.productId);
  const orders = d.orders.filter((o) => o.subId && o.subId === p.code);
  return {
    ...p,
    productName: product?.name || '(đã xóa)',
    clipsMedia: (p.clips || []).map((i) => mediaUrl(d.media.find((m) => m.id === i))).filter(Boolean),
    frames: d.media.filter((m) => m.postId === p.id && m.kind === 'image').map(mediaUrl),
    voice: mediaUrl(d.media.find((m) => m.id === p.voiceMediaId)),
    finalUrl: p.finalVideo ? '/files/' + p.finalVideo : null,
    orders: orders.length,
    commission: orders.reduce((a, o) => a + o.commission, 0),
  };
}
const fullComment = (p) => (p.comment || '').replaceAll('{LINK}', p.affiliateLink || db().products.find((x) => x.id === p.productId)?.affiliateLink || '{LINK}');
const spokenLines = (p) => [p.script?.hooks?.[p.hookIndex || 0], ...(p.script?.scenes || []).map((s) => s.voiceover)].filter(Boolean);

app.get('/api/posts', (_req, res) => res.json(db().posts.slice().reverse().map(postView)));
app.get('/api/posts/:id', h((req, res) => res.json(postView(findOr404(db().posts, req.params.id, 'bài')))));

app.post('/api/posts', h(async (req, res) => {
  const { productId, format = 'showcase', seconds = 24, extra = '' } = req.body;
  const product = findOr404(db().products, productId, 'sản phẩm');
  const script = await ai.generateScript(product, { format, seconds: Number(seconds), extra });
  const p = {
    id: id(), code: nextPostCode(), productId, format, seconds: Number(seconds), script, hookIndex: 0,
    caption: [script.caption, '', (script.hashtags || []).map((t) => (t.startsWith('#') ? t : '#' + t)).join(' ')].join('\n').trim(),
    comment: script.comment, affiliateLink: product.affiliateLink || '', status: 'draft', scheduledAt: '', postedAt: '', fbUrl: '',
    views: 0, clips: [], voiceMediaId: '', musicFile: '', finalVideo: '', createdAt: now(),
  };
  db().posts.push(p); save();
  res.json(postView(p));
}));
app.put('/api/posts/:id', h((req, res) => {
  const p = findOr404(db().posts, req.params.id, 'bài');
  const allowed = ['caption', 'comment', 'affiliateLink', 'status', 'scheduledAt', 'postedAt', 'fbUrl', 'hookIndex', 'script', 'clips', 'musicFile', 'views'];
  for (const k of allowed) if (k in req.body) p[k] = req.body[k];
  if (p.status === 'posted' && !p.postedAt) p.postedAt = now().slice(0, 10);
  save(); res.json(postView(p));
}));
app.delete('/api/posts/:id', h((req, res) => {
  db().posts = db().posts.filter((p) => p.id !== req.params.id); save();
  res.json({ ok: true });
}));

// Tạo ảnh khung đầu cho từng cảnh (dùng làm ảnh đầu vào cho Flow/Veo, hoặc làm video ảnh)
app.post('/api/posts/:id/frames', h(async (req, res) => {
  const p = findOr404(db().posts, req.params.id, 'bài');
  const product = findOr404(db().products, p.productId, 'sản phẩm');
  const refs = product.imageIds.slice(0, 3).map((i) => db().media.find((m) => m.id === i)).filter(Boolean).map((m) => abs(m.file));
  if (!refs.length) throw fail('Sản phẩm chưa có ảnh gốc.');
  const only = req.body.sceneIndex;
  const scenes = p.script.scenes.map((s, i) => ({ s, i })).filter(({ i }) => only == null || i === Number(only));
  for (const { s, i } of scenes) {
    const img = await ai.generateImage({ prompt: s.framePrompt + ' Vertical 9:16 frame.', refImages: refs, aspectRatio: '9:16' });
    const file = path.join(MEDIA_DIR, `${p.code}-s${i + 1}-${id()}.png`);
    fs.writeFileSync(file, img.buffer);
    const m = addMedia({ kind: 'image', source: 'ai', productId: p.productId, postId: p.id, sceneIndex: i, prompt: s.framePrompt, file: rel(file) });
    if (!p.clips.includes(m.id)) p.clips.push(m.id);
    save();
  }
  res.json(postView(p));
}));

// Gói prompt cho Flow: prompts.txt + ảnh khung đầu
app.post('/api/posts/:id/flow-pack', h((req, res) => {
  const p = findOr404(db().posts, req.params.id, 'bài');
  const dir = path.join(postDir(p), 'flow');
  fs.mkdirSync(dir, { recursive: true });
  const frames = db().media.filter((m) => m.postId === p.id && m.kind === 'image');
  let txt = `GÓI PROMPT FLOW - ${p.code}\nCách dùng: mở Flow → Frames to Video → tải ảnh canh-N.png → dán prompt tương ứng → tỉ lệ 9:16.\nTải clip về rồi kéo vào mục "Clip" của bài ${p.code} trong Affiliate Studio.\n\n`;
  p.script.scenes.forEach((s, i) => {
    const f = frames.filter((m) => m.sceneIndex === i).pop();
    if (f) fs.copyFileSync(abs(f.file), path.join(dir, `canh-${i + 1}${path.extname(f.file)}`));
    txt += `===== CẢNH ${i + 1} (${s.seconds}s) =====\nẢnh: ${f ? `canh-${i + 1}${path.extname(f.file)}` : '(chưa tạo ảnh khung)'}\nPrompt:\n${s.videoPrompt}\n\nLời đọc: ${s.voiceover}\n\n`;
  });
  fs.writeFileSync(path.join(dir, 'prompts.txt'), txt);
  res.json({ dir, text: txt });
}));

app.post('/api/posts/:id/clips', upload.array('clips', 20), h((req, res) => {
  const p = findOr404(db().posts, req.params.id, 'bài');
  for (const f of req.files || []) {
    const isImg = /\.(png|jpe?g|webp)$/i.test(f.path);
    const m = addMedia({ kind: isImg ? 'image' : 'clip', source: 'upload', productId: p.productId, postId: p.id, file: rel(f.path), name: f.originalname });
    p.clips.push(m.id);
  }
  save(); res.json(postView(p));
}));

app.post('/api/posts/:id/veo', h(async (req, res) => {
  const p = findOr404(db().posts, req.params.id, 'bài');
  const i = Number(req.body.sceneIndex) || 0;
  const s = p.script.scenes[i];
  if (!s) throw fail('Không có cảnh này.');
  const frame = db().media.filter((m) => m.postId === p.id && m.kind === 'image' && m.sceneIndex === i).pop();
  const out = path.join(MEDIA_DIR, `${p.code}-veo-s${i + 1}-${id()}.mp4`);
  await ai.generateVideoClip({ prompt: s.videoPrompt, imageFile: frame ? abs(frame.file) : null, seconds: 8, outFile: out });
  const m = addMedia({ kind: 'clip', source: 'veo', productId: p.productId, postId: p.id, sceneIndex: i, prompt: s.videoPrompt, file: rel(out) });
  // Thay ảnh khung của cảnh bằng clip vừa tạo
  p.clips = p.clips.filter((x) => x !== frame?.id);
  p.clips.splice(Math.min(i, p.clips.length), 0, m.id);
  save(); res.json(postView(p));
}));

app.post('/api/posts/:id/voice', h(async (req, res) => {
  const p = findOr404(db().posts, req.params.id, 'bài');
  const text = spokenLines(p).join(' ');
  if (!text) throw fail('Kịch bản chưa có lời đọc.');
  const out = path.join(MEDIA_DIR, `${p.code}-voice-${id()}.wav`);
  await ai.generateVoice(text, out);
  p.voiceMediaId = addMedia({ kind: 'voice', source: 'ai', productId: p.productId, postId: p.id, file: rel(out) }).id;
  save(); res.json(postView(p));
}));

app.post('/api/posts/:id/render', h(async (req, res) => {
  const p = findOr404(db().posts, req.params.id, 'bài');
  const d = db();
  const clips = (p.clips || []).map((i) => d.media.find((m) => m.id === i)).filter(Boolean).map((m) => abs(m.file));
  const voice = req.body.useVoice !== false ? d.media.find((m) => m.id === p.voiceMediaId) : null;
  const music = req.body.musicFile ?? p.musicFile;
  const dir = postDir(p);
  const out = path.join(dir, `${p.code}.mp4`);
  const r = await assemble({
    clips, lines: spokenLines(p), workDir: dir, outFile: out,
    voiceFile: voice ? abs(voice.file) : '', musicFile: music ? path.join(MUSIC_DIR, music) : '',
    keepClipAudio: req.body.keepClipAudio !== false, subtitles: req.body.subtitles !== false,
  });
  p.finalVideo = rel(out); p.musicFile = music || '';
  if (p.status === 'draft') p.status = 'ready';
  fs.writeFileSync(path.join(dir, 'caption.txt'), p.caption);
  fs.writeFileSync(path.join(dir, 'binh-luan.txt'), fullComment(p));
  save(); res.json({ ...postView(p), duration: r.duration });
}));

app.post('/api/posts/:id/open-folder', h((req, res) => {
  const p = findOr404(db().posts, req.params.id, 'bài');
  const dir = postDir(p);
  fs.writeFileSync(path.join(dir, 'caption.txt'), p.caption);
  fs.writeFileSync(path.join(dir, 'binh-luan.txt'), fullComment(p));
  if (process.platform === 'win32') spawn('explorer.exe', [dir], { detached: true }).unref();
  res.json({ dir });
}));
app.get('/api/posts/:id/comment', h((req, res) => res.json({ text: fullComment(findOr404(db().posts, req.params.id, 'bài')) })));

// ---------- Báo cáo hoa hồng ----------
app.post('/api/orders/preview', memUpload.single('file'), h((req, res) => {
  if (!req.file) throw fail('Chưa chọn file CSV.');
  if (/\.xlsx?$/i.test(req.file.originalname)) throw fail('Đây là file Excel. Mở file và "Lưu thành" CSV UTF-8 rồi tải lên lại.');
  const text = req.file.buffer.toString('utf8');
  const parsed = parseCsv(text);
  res.json({ headers: parsed.headers, guess: guessColumns(parsed.headers), sample: parsed.rows.slice(0, 5), total: parsed.rows.length, text });
}));
app.post('/api/orders/import', h((req, res) => {
  const { text, cols, replace } = req.body;
  if (!cols?.commission) throw fail('Cần chọn cột hoa hồng.');
  const rows = mapRows(parseCsv(text || ''), cols).filter((r) => r.commission || r.orderValue);
  const d = db();
  if (replace) d.orders = [];
  const seen = new Set(d.orders.map((o) => o.orderId && o.orderId + '|' + o.subId).filter(Boolean));
  let added = 0;
  for (const r of rows) {
    const key = r.orderId && r.orderId + '|' + r.subId;
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    d.orders.push({ id: id(), ...r, importedAt: now() });
    added++;
  }
  save();
  res.json({ added, skipped: rows.length - added, total: d.orders.length, matched: rows.filter((r) => d.posts.some((p) => p.code === r.subId)).length });
}));
app.delete('/api/orders', h((_req, res) => { db().orders = []; save(); res.json({ ok: true }); }));

// ---------- Dashboard ----------
app.get('/api/dashboard', h((req, res) => {
  const d = db();
  const days = Math.min(Math.max(Number(req.query.days) || 30, 7), 365);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const keys = [];
  for (let i = days - 1; i >= 0; i--) { const t = new Date(today); t.setDate(t.getDate() - i); keys.push(t.toLocaleDateString('sv-SE')); }
  const from = keys[0];
  const inRange = d.orders.filter((o) => !o.date || o.date >= from);
  const cancelled = (o) => /h(u|ủ)y|cancel/i.test(o.status || '');
  const valid = inRange.filter((o) => !cancelled(o));

  const daily = Object.fromEntries(keys.map((k) => [k, { commission: 0, orders: 0 }]));
  for (const o of valid) if (daily[o.date]) { daily[o.date].commission += o.commission; daily[o.date].orders++; }

  const byPost = {};
  for (const o of valid) if (o.subId) (byPost[o.subId] ||= { commission: 0, orders: 0 }), byPost[o.subId].commission += o.commission, byPost[o.subId].orders++;
  const topPosts = Object.entries(byPost).map(([code, v]) => {
    const p = d.posts.find((x) => x.code === code);
    return { code, ...v, product: p ? d.products.find((x) => x.id === p.productId)?.name : '(không khớp bài nào)' };
  }).sort((a, b) => b.commission - a.commission).slice(0, 8);

  const byCat = {};
  for (const o of valid) {
    const p = d.posts.find((x) => x.code === o.subId);
    const cat = (p && d.products.find((x) => x.id === p.productId)?.category) || 'Chưa xác định';
    byCat[cat] = (byCat[cat] || 0) + o.commission;
  }

  const s = d.settings;
  const spentUsd = d.usage.reduce((a, u) => a + u.costUsd, 0);
  const spentRange = d.usage.filter((u) => u.at.slice(0, 10) >= from).reduce((a, u) => a + u.costUsd, 0);
  let creditDaysLeft = null;
  if (s.creditStart) creditDaysLeft = Math.ceil((new Date(s.creditStart).getTime() + s.creditDays * 864e5 - Date.now()) / 864e5);
  const usageByKind = {};
  for (const u of d.usage) usageByKind[u.kind] = (usageByKind[u.kind] || 0) + u.costUsd;

  const posted = d.posts.filter((p) => p.status === 'posted');
  const commission = valid.reduce((a, o) => a + o.commission, 0);
  res.json({
    days, from,
    kpi: {
      commission, orders: valid.length, cancelled: inRange.length - valid.length,
      orderValue: valid.reduce((a, o) => a + o.orderValue, 0),
      postsPosted: posted.filter((p) => !p.postedAt || p.postedAt >= from).length,
      postsReady: d.posts.filter((p) => p.status === 'ready').length,
      postsDraft: d.posts.filter((p) => p.status === 'draft').length,
      products: d.products.length,
      perPost: posted.length ? commission / posted.length : 0,
      unmatched: valid.filter((o) => !d.posts.some((p) => p.code === o.subId)).length,
    },
    daily: keys.map((k) => ({ date: k, ...daily[k] })),
    topPosts,
    byCategory: Object.entries(byCat).map(([name, v]) => ({ name, commission: v })).sort((a, b) => b.commission - a.commission),
    schedule: d.posts.filter((p) => p.status !== 'posted' && p.scheduledAt).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)).slice(0, 10).map((p) => ({ id: p.id, code: p.code, scheduledAt: p.scheduledAt, status: p.status, product: d.products.find((x) => x.id === p.productId)?.name })),
    cost: { spentUsd, spentRange, budgetUsd: s.creditBudgetUsd, usdToVnd: s.usdToVnd, creditDaysLeft, byKind: usageByKind },
  });
}));

const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  Affiliate Studio đang chạy: http://localhost:${PORT}\n  (Đóng cửa sổ này để tắt)\n`);
});
// Veo/ghép video có thể chạy lâu: tắt giới hạn thời gian request
server.requestTimeout = 0;
server.headersTimeout = 0;
server.timeout = 0;
