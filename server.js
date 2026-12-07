import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import express from 'express';
import multer from 'multer';
import { getDb, save, id, now, nextPostCode, publicSettings, ROOT, DATA_DIR, MEDIA_DIR, POSTS_DIR, MUSIC_DIR, TEMPLATES_DIR } from './lib/store.js';
import * as ai from './lib/ai.js';
import { assemble, probe, compressForAnalysis, extractFrame } from './lib/video.js';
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
  const friendly = ai.friendlyError(e);
  res.status(e.status && e.status < 600 ? e.status : 500).json({ error: friendly || e.message || String(e) });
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

// ---------- Nhân vật / người dẫn ----------
const MAX_CHAR_REFS = 3;
const characterView = (c) => {
  const d = db();
  return {
    ...c,
    images: c.imageIds.map((i) => mediaUrl(d.media.find((m) => m.id === i))).filter(Boolean),
    postCount: d.posts.filter((x) => x.characterId === c.id).length,
  };
};
// Ảnh tham chiếu của nhân vật: ảnh được đánh dấu, nếu chưa có thì lấy các ảnh đầu tiên
function characterRefs(c) {
  if (!c) return [];
  const ids = (c.refIds?.length ? c.refIds : c.imageIds).filter((i) => c.imageIds.includes(i)).slice(0, MAX_CHAR_REFS);
  return ids.map((i) => db().media.find((m) => m.id === i)).filter(Boolean).map((m) => abs(m.file));
}
const findCharacter = (cid) => (cid ? findOr404(db().characters, cid, 'nhân vật') : null);

app.get('/api/characters', (_req, res) => res.json(db().characters.map(characterView)));
app.get('/api/character-views', (_req, res) => res.json(Object.fromEntries(Object.entries(ai.CHARACTER_VIEWS).map(([k, v]) => [k, { label: v.label, ref: v.ref, aspectRatio: v.aspectRatio }]))));
app.post('/api/characters', upload.array('images', 10), h((req, res) => {
  const b = req.body;
  if (!b.name?.trim()) throw fail('Cần đặt tên nhân vật.');
  const c = { id: id(), name: b.name.trim(), description: b.description || '', imageIds: [], refIds: [], createdAt: now() };
  for (const f of req.files || []) c.imageIds.push(addMedia({ kind: 'image', source: 'upload', characterId: c.id, file: rel(f.path) }).id);
  db().characters.push(c); save();
  res.json(characterView(c));
}));
app.put('/api/characters/:id', h((req, res) => {
  const c = findCharacter(req.params.id);
  for (const k of ['name', 'description']) if (k in req.body) c[k] = String(req.body[k] || '');
  if (Array.isArray(req.body.imageIds)) c.imageIds = req.body.imageIds.filter((i) => c.imageIds.includes(i));
  if (Array.isArray(req.body.refIds)) c.refIds = req.body.refIds.filter((i) => c.imageIds.includes(i)).slice(0, MAX_CHAR_REFS);
  c.refIds = (c.refIds || []).filter((i) => c.imageIds.includes(i));
  save(); res.json(characterView(c));
}));
app.post('/api/characters/:id/images', upload.array('images', 10), h((req, res) => {
  const c = findCharacter(req.params.id);
  for (const f of req.files || []) c.imageIds.push(addMedia({ kind: 'image', source: 'upload', characterId: c.id, file: rel(f.path) }).id);
  save(); res.json(characterView(c));
}));
// Tạo các góc ảnh (bảng nhân vật, toàn thân, cận mặt…) từ ảnh tham chiếu hoặc từ mô tả
app.post('/api/characters/:id/generate', h(async (req, res) => {
  const c = findCharacter(req.params.id);
  const views = (Array.isArray(req.body.views) ? req.body.views : []).filter((v) => ai.CHARACTER_VIEWS[v]);
  if (!views.length) throw fail('Chọn ít nhất một góc ảnh.');
  const extra = String(req.body.extra || '').trim();
  for (const v of views) {
    const spec = ai.CHARACTER_VIEWS[v];
    const refs = characterRefs(c);
    if (spec.ref && !refs.length) throw fail(`"${spec.label}" cần ít nhất 1 ảnh nhân vật. Tải ảnh lên hoặc tạo "Chân dung từ mô tả" trước.`);
    if (!spec.ref && !refs.length && !c.description.trim() && !extra) throw fail('Nhập mô tả nhân vật (tuổi, giới tính, tóc, phong cách…) để AI tạo chân dung.');
    const prompt = [spec.prompt, c.description && `Character: ${c.description}.`, extra].filter(Boolean).join(' ');
    const img = await ai.generateImage({ prompt, characterImages: refs, aspectRatio: spec.aspectRatio, mode: 'character' });
    const file = path.join(MEDIA_DIR, `char-${c.id}-${v}-${id()}` + (img.mimeType.includes('jpeg') ? '.jpg' : '.png'));
    fs.writeFileSync(file, img.buffer);
    const m = addMedia({ kind: 'image', source: 'ai', characterId: c.id, view: v, prompt, aspectRatio: spec.aspectRatio, file: rel(file) });
    c.imageIds.push(m.id);
    // Bảng nhân vật chứa nhiều góc nhất, nên ưu tiên làm tham chiếu
    if (v === 'sheet' && !(c.refIds || []).includes(m.id)) c.refIds = [m.id, ...(c.refIds || [])].slice(0, MAX_CHAR_REFS);
    save();
  }
  res.json(characterView(c));
}));
app.delete('/api/characters/:id', h((req, res) => {
  const d = db();
  findCharacter(req.params.id);
  for (const p of d.posts) if (p.characterId === req.params.id) p.characterId = '';
  d.characters = d.characters.filter((c) => c.id !== req.params.id); save();
  res.json({ ok: true });
}));

// ---------- Video mẫu ----------
const templateDir = (t) => path.join(TEMPLATES_DIR, t.id);
const templateView = (t) => ({
  ...t,
  videoUrl: t.file ? '/files/' + t.file : null,
  coverUrl: t.cover ? '/files/' + t.cover : null,
  recipe: t.recipe ? { ...t.recipe, scenes: t.recipe.scenes.map((sc) => ({ ...sc, imageUrl: sc.image ? '/files/' + sc.image : null })) } : null,
  postCount: db().posts.filter((p) => p.templateId === t.id).length,
});
const findTemplate = (tid) => (tid ? findOr404(db().templates, tid, 'video mẫu') : null);
const videoUpload = multer({
  storage: multer.diskStorage({ destination: TEMPLATES_DIR, filename: (_r, f, cb) => cb(null, 'up-' + id() + path.extname(f.originalname).toLowerCase()) }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => cb(null, /^video\//.test(f.mimetype) || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.originalname)),
});

// Ảnh cảnh mẫu dưới dạng media, để dùng trong Sơ đồ (node Cảnh mẫu)
function dropTemplateMedia(t) {
  db().media = db().media.filter((m) => m.templateId !== t.id);
  for (const sc of t.recipe?.scenes || []) delete sc.mediaId;
}
function ensureSceneMedia(t, i) {
  const sc = t.recipe?.scenes?.[i];
  if (!sc) throw fail('Mẫu không có cảnh này.', 404);
  if (!sc.image || !fs.existsSync(abs(sc.image))) throw fail('Cảnh này chưa có ảnh. Bấm "Phân tích lại" ở mục Video mẫu.');
  let m = sc.mediaId && db().media.find((x) => x.id === sc.mediaId);
  if (!m) { m = addMedia({ kind: 'image', source: 'template', templateId: t.id, sceneIndex: i, file: sc.image }); sc.mediaId = m.id; save(); }
  return m;
}
app.post('/api/templates/:id/scene-media/:i', h((req, res) => {
  const t = findTemplate(req.params.id);
  res.json(mediaUrl(ensureSceneMedia(t, Number(req.params.i))));
}));
app.get('/api/templates', (_req, res) => res.json(db().templates.slice().reverse().map(templateView)));
app.post('/api/templates', videoUpload.single('video'), h(async (req, res) => {
  if (!req.file) throw fail('Chưa chọn file video (mp4, mov, webm).');
  const t = { id: id(), name: (req.body.name || '').trim() || path.parse(req.file.originalname).name, note: req.body.note || '', sourceUrl: req.body.sourceUrl || '', renamed: !!(req.body.name || '').trim(), recipe: null, createdAt: now() };
  const dir = templateDir(t);
  fs.mkdirSync(dir, { recursive: true });
  try {
    const src = path.join(dir, 'source' + (path.extname(req.file.originalname).toLowerCase() || '.mp4'));
    fs.renameSync(req.file.path, src);
    const info = await probe(src);
    if (!info.duration) throw fail('Không đọc được video này. Thử file mp4 khác.');
    t.duration = info.duration;
    t.file = rel(src);
    // Bản nén nhỏ để gửi cho Gemini (tối đa 3 phút)
    await compressForAnalysis(src, path.join(dir, 'analysis.mp4'), 180);
    t.analysisFile = rel(path.join(dir, 'analysis.mp4'));
    t.cover = rel(await extractFrame(src, Math.min(1, info.duration / 2), path.join(dir, 'cover.jpg')));
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    try { fs.unlinkSync(req.file.path); } catch { /* đã chuyển */ }
    throw e;
  }
  db().templates.push(t); save();
  res.json(templateView(t));
}));
app.post('/api/templates/:id/analyze', h(async (req, res) => {
  const t = findTemplate(req.params.id);
  const recipe = await ai.analyzeTemplate(abs(t.analysisFile), { note: t.note });
  const src = abs(t.file);
  for (const f of fs.readdirSync(templateDir(t))) if (/^scene-\d+\.jpg$/.test(f)) fs.unlinkSync(path.join(templateDir(t), f));
  dropTemplateMedia(t);
  for (const [i, sc] of recipe.scenes.entries()) {
    sc.start = Math.max(0, Math.min(sc.start, t.duration));
    sc.end = Math.max(sc.start + 0.5, Math.min(sc.end, t.duration));
    try { sc.image = rel(await extractFrame(src, (sc.start + sc.end) / 2, path.join(templateDir(t), `scene-${i + 1}.jpg`))); } catch { sc.image = ''; }
  }
  if (!t.renamed && recipe.title) t.name = recipe.title;
  t.recipe = recipe; t.analyzedAt = now();
  save(); res.json(templateView(t));
}));
app.put('/api/templates/:id', h((req, res) => {
  const t = findTemplate(req.params.id);
  if ('name' in req.body) { t.name = String(req.body.name || '').trim() || t.name; t.renamed = true; }
  if ('note' in req.body) t.note = String(req.body.note || '');
  if (req.body.recipe && t.recipe) {
    const r = req.body.recipe;
    for (const k of ['summary', 'hookStyle', 'pacing', 'voiceStyle', 'musicMood', 'textOverlay', 'setting', 'presenterRole']) if (k in r) t.recipe[k] = String(r[k] ?? '');
    if (Array.isArray(r.scenes)) {
      // Chỉ sửa chữ, giữ thời gian và ảnh cảnh; cho phép bỏ bớt cảnh
      const keep = r.scenes.filter((sc) => t.recipe.scenes[sc.index]).map((sc) => {
        const old = t.recipe.scenes[sc.index];
        const out = { ...old };
        for (const k of ['purpose', 'shot', 'camera', 'action', 'setting', 'onScreenText', 'voiceover', 'layoutPrompt', 'motionPrompt']) if (k in sc) out[k] = String(sc[k] ?? '');
        return out;
      });
      if (!keep.length) throw fail('Mẫu phải còn ít nhất 1 cảnh.');
      t.recipe.scenes = keep;
    }
  }
  save(); res.json(templateView(t));
}));
app.delete('/api/templates/:id', h((req, res) => {
  const t = findTemplate(req.params.id);
  dropTemplateMedia(t);
  for (const p of db().posts) if (p.templateId === t.id) p.templateId = '';
  db().templates = db().templates.filter((x) => x.id !== t.id);
  fs.rmSync(templateDir(t), { recursive: true, force: true });
  save(); res.json({ ok: true });
}));

// ---------- Sơ đồ (workflow dạng node) ----------
const flowSummary = (f) => ({ id: f.id, name: f.name, nodeCount: f.nodes.length, updatedAt: f.updatedAt });
// Sơ đồ mẫu giống video tham khảo: 1 ảnh nhân vật → 3 node tạo video nối tiếp nhau
function starterFlow() {
  const n = (type, x, y, data = {}) => ({ id: id(), type, x, y, data });
  const img = n('image', 40, 40);
  const prompt = n('text', 40, 430, { text: '' });
  const v1 = n('genVideo', 340, 60, { mode: 'ref', prompt: '', aspectRatio: '9:16', seconds: 8 });
  const v2 = n('genVideo', 680, 60, { mode: 'ref', prompt: '', aspectRatio: '9:16', seconds: 8 });
  const v3 = n('genVideo', 1020, 60, { mode: 'ref', prompt: '', aspectRatio: '9:16', seconds: 8 });
  const e = (from, fromPort, to, toPort) => ({ id: id(), from, fromPort, to, toPort });
  return {
    nodes: [img, prompt, v1, v2, v3],
    edges: [e(img.id, 'image', v1.id, 'refs'), e(prompt.id, 'text', v1.id, 'prompt'), e(v1.id, 'lastFrame', v2.id, 'refs'), e(img.id, 'image', v2.id, 'refs'), e(v2.id, 'lastFrame', v3.id, 'refs'), e(img.id, 'image', v3.id, 'refs')],
  };
}
app.get('/api/flows', (_req, res) => res.json(db().flows.slice().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).map(flowSummary)));
app.get('/api/flows/:id', h((req, res) => res.json(findOr404(db().flows, req.params.id, 'sơ đồ'))));
app.post('/api/flows', h((req, res) => {
  const base = req.body.empty ? { nodes: [], edges: [] } : starterFlow();
  const f = { id: id(), name: (req.body.name || '').trim() || 'Sơ đồ ' + (db().flows.length + 1), ...base, view: { x: 0, y: 0, z: 1 }, createdAt: now(), updatedAt: now() };
  db().flows.push(f); save();
  res.json(f);
}));
app.put('/api/flows/:id', h((req, res) => {
  const f = findOr404(db().flows, req.params.id, 'sơ đồ');
  if ('name' in req.body) f.name = String(req.body.name || '').trim() || f.name;
  if (Array.isArray(req.body.nodes)) f.nodes = req.body.nodes;
  if (Array.isArray(req.body.edges)) f.edges = req.body.edges;
  if (req.body.view) f.view = req.body.view;
  if (req.body.opts && typeof req.body.opts === 'object') {
    const o = req.body.opts;
    f.opts = { threads: Math.min(4, Math.max(1, Number(o.threads) || 1)), prefix: String(o.prefix || '').replace(/[^\w-]/g, '').slice(0, 20) };
  }
  f.updatedAt = now();
  save(); res.json(flowSummary(f));
}));
app.delete('/api/flows/:id', h((req, res) => {
  findOr404(db().flows, req.params.id, 'sơ đồ');
  db().flows = db().flows.filter((f) => f.id !== req.params.id); save();
  res.json({ ok: true });
}));
app.post('/api/flows/upload', upload.array('images', 20), h((req, res) => {
  res.json((req.files || []).map((f) => mediaUrl(addMedia({ kind: 'image', source: 'upload', flow: true, file: rel(f.path), name: f.originalname }))));
}));

const mediaFile = (mid, what = 'ảnh') => {
  const m = db().media.find((x) => x.id === mid);
  if (!m || !fs.existsSync(abs(m.file))) throw fail(`Không tìm thấy ${what} đầu vào (có thể đã bị xóa). Chạy lại node phía trước.`);
  return abs(m.file);
};
// Chạy một node AI. Đầu vào là id của media / chữ đã có từ các node nối vào.
app.post('/api/flow-run', h(async (req, res) => {
  const { type, params = {}, inputs = {} } = req.body;
  const promptText = [...(inputs.prompts || []), params.prompt].map((x) => String(x || '').trim()).filter(Boolean).join('\n');
  if (type === 'genImage') {
    const refs = (inputs.images || []).slice(0, 4).map((m) => mediaFile(m));
    const layout = (inputs.layout || []).slice(0, 1).map((m) => mediaFile(m, 'ảnh bố cục'));
    if (!promptText && !refs.length) throw fail('Node "Tạo ảnh" cần prompt hoặc ảnh tham chiếu.');
    const count = Math.min(4, Math.max(1, Number(params.count) || 1));
    let prompt = promptText || 'Recreate this image as a clean, high quality photo.';
    if (params.style === 'storyboard') {
      prompt = 'Create ONE image that is a 3x3 storyboard grid (9 equal panels, thin white gutters) showing 9 consecutive moments of the same short video, in chronological order from top-left to bottom-right. '
        + 'Every panel must show the exact same person and the exact same product from the reference images, same outfit and same location, with natural changes of camera angle and action between panels. No captions, numbers or text in any panel. '
        + 'Story: ' + prompt;
    }
    const medias = [];
    for (let i = 0; i < count; i++) {
      const img = await ai.generateImage({ prompt, refImages: refs, layoutImages: layout, aspectRatio: params.aspectRatio || '9:16', mode: 'free', model: params.model || undefined });
      const file = path.join(MEDIA_DIR, 'flow-' + id() + (img.mimeType.includes('jpeg') ? '.jpg' : '.png'));
      fs.writeFileSync(file, img.buffer);
      medias.push(mediaUrl(addMedia({ kind: 'image', source: 'ai', flow: true, prompt: promptText, file: rel(file) })));
      save();
    }
    return res.json({ media: medias[0], medias });
  }
  if (type === 'genVideo') {
    if (!promptText) throw fail('Node "Tạo video" cần prompt: gõ vào ô prompt hoặc nối một node Prompt vào.');
    const refs = (inputs.refs || []).map((m) => mediaFile(m));
    const key = inputs.keyframe ? mediaFile(inputs.keyframe) : (params.mode === 'keyframe' ? refs[0] : null);
    if (params.mode === 'keyframe' && !key) throw fail('Chế độ Keyframe cần 1 ảnh khung đầu.');
    const seconds = [4, 6, 8].includes(Number(params.seconds)) ? Number(params.seconds) : 8;
    const out = path.join(MEDIA_DIR, `flow-veo-${id()}.mp4`);
    await ai.generateVideoClip({
      prompt: promptText, seconds, aspectRatio: params.aspectRatio || '9:16', model: params.model || undefined, resolution: params.resolution || undefined, outFile: out,
      ...(params.mode === 'keyframe' ? { imageFile: key, lastFrameFile: inputs.lastFrame ? mediaFile(inputs.lastFrame) : undefined } : { refFiles: refs.slice(0, 3) }),
    });
    const clip = addMedia({ kind: 'clip', source: 'veo', flow: true, prompt: promptText, file: rel(out) });
    // Khung cuối: để nối sang node video tiếp theo cho liền mạch
    let last = null;
    try {
      const d = (await probe(out)).duration || seconds;
      const jpg = path.join(MEDIA_DIR, `flow-last-${id()}.jpg`);
      await extractFrame(out, Math.max(0, d - 0.1), jpg);
      last = addMedia({ kind: 'image', source: 'frame', flow: true, file: rel(jpg) });
    } catch { /* không cắt được khung cuối thì bỏ qua */ }
    save();
    return res.json({ media: mediaUrl(clip), lastFrame: mediaUrl(last) });
  }
  throw fail('Loại node không chạy được: ' + type);
}));

// Xuất kết quả của sơ đồ ra một thư mục, đặt tên theo PREFIX_001, PREFIX_002...
app.post('/api/flows/:id/export-assets', h(async (req, res) => {
  const f = findOr404(db().flows, req.params.id, 'sơ đồ');
  const prefix = String(req.body.prefix || f.opts?.prefix || 'KQ').replace(/[^\w-]/g, '').slice(0, 20) || 'KQ';
  const items = (req.body.items || []).map((mid) => db().media.find((m) => m.id === mid)).filter((m) => m && fs.existsSync(abs(m.file)));
  if (!items.length) throw fail('Sơ đồ chưa có kết quả nào để xuất.');
  const dir = path.join(DATA_DIR, 'exports', `${prefix}_${slug(f.name) || 'so-do'}_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`);
  fs.mkdirSync(dir, { recursive: true });
  items.forEach((m, i) => fs.copyFileSync(abs(m.file), path.join(dir, `${prefix}_${String(i + 1).padStart(3, '0')}${path.extname(m.file)}`)));
  if (process.platform === 'win32') spawn('explorer.exe', [dir], { detached: true }).unref();
  res.json({ dir, count: items.length });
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
  const { productId, preset = 'studio', customPrompt = '', aspectRatio = '9:16', count = 1, refIds, characterId } = req.body;
  const p = findOr404(db().products, productId, 'sản phẩm');
  const character = findCharacter(characterId);
  const charRefs = characterRefs(character);
  if (character && !charRefs.length) throw fail(`Nhân vật "${character.name}" chưa có ảnh.`);
  const ids = refIds?.length ? refIds : p.imageIds.slice(0, character ? 2 : 3);
  const refs = ids.map((i) => db().media.find((m) => m.id === i)).filter(Boolean).map((m) => abs(m.file));
  if (!refs.length) throw fail('Sản phẩm chưa có ảnh gốc để làm tham chiếu.');
  const prompt = [ai.IMAGE_PRESETS[preset] || '', character && 'The presenter from the character reference is holding, wearing or using the product naturally.', customPrompt].filter(Boolean).join(' ');
  const out = [];
  for (let i = 0; i < Math.min(Number(count) || 1, 4); i++) {
    const img = await ai.generateImage({ prompt, refImages: refs, characterImages: charRefs.slice(0, 2), aspectRatio });
    const file = path.join(MEDIA_DIR, id() + (img.mimeType.includes('jpeg') ? '.jpg' : '.png'));
    fs.writeFileSync(file, img.buffer);
    out.push(mediaUrl(addMedia({ kind: 'image', source: 'ai', productId, characterId: character?.id, preset, prompt, aspectRatio, file: rel(file) })));
    save();
  }
  res.json(out);
}));
app.delete('/api/media/:id', h((req, res) => {
  const d = db();
  const m = findOr404(d.media, req.params.id, 'file');
  d.media = d.media.filter((x) => x.id !== m.id);
  for (const p of d.products) p.imageIds = p.imageIds.filter((x) => x !== m.id);
  for (const c of d.characters) { c.imageIds = c.imageIds.filter((x) => x !== m.id); c.refIds = (c.refIds || []).filter((x) => x !== m.id); }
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
    characterName: d.characters.find((c) => c.id === p.characterId)?.name || '',
    templateName: d.templates.find((t) => t.id === p.templateId)?.name || '',
    veoSeconds: (p.script?.scenes || []).map((s) => (p.templateId ? ai.veoSeconds(s.seconds) : 8)),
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
  const { productId, format = 'showcase', extra = '', characterId = '', templateId = '' } = req.body;
  let seconds = Number(req.body.seconds) || 24;
  const product = findOr404(db().products, productId, 'sản phẩm');
  const character = findCharacter(characterId);
  const template = findTemplate(templateId);
  if (template && !template.recipe) throw fail(`Video mẫu "${template.name}" chưa được phân tích.`);
  const script = await ai.generateScript(product, { format, seconds, extra, character, template: template?.recipe });
  if (template) seconds = Math.round(script.scenes.reduce((a, s) => a + (Number(s.seconds) || 0), 0)) || seconds;
  const p = {
    id: id(), code: nextPostCode(), productId, characterId: character?.id || '', templateId: template?.id || '', format: template ? 'template' : format, seconds: Number(seconds), script, hookIndex: 0,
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
  if ('characterId' in req.body) p.characterId = findCharacter(req.body.characterId)?.id || '';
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
  const character = p.characterId ? db().characters.find((c) => c.id === p.characterId) : null;
  const charRefs = characterRefs(character).slice(0, 2);
  // Có nhân vật thì bớt 1 ảnh sản phẩm để tổng số ảnh tham chiếu không quá nhiều
  const refs = product.imageIds.slice(0, charRefs.length ? 2 : 3).map((i) => db().media.find((m) => m.id === i)).filter(Boolean).map((m) => abs(m.file));
  if (!refs.length) throw fail('Sản phẩm chưa có ảnh gốc.');
  const only = req.body.sceneIndex;
  const scenes = p.script.scenes.map((s, i) => ({ s, i })).filter(({ i }) => only == null || i === Number(only));
  // Theo video mẫu: ảnh cảnh mẫu tương ứng làm tham chiếu bố cục
  const tpl = p.templateId ? db().templates.find((t) => t.id === p.templateId) : null;
  for (const { s, i } of scenes) {
    const layout = tpl?.recipe?.scenes?.[i]?.image;
    const img = await ai.generateImage({ prompt: s.framePrompt + ' Vertical 9:16 frame.', refImages: refs, characterImages: charRefs, layoutImages: layout && fs.existsSync(abs(layout)) ? [abs(layout)] : [], aspectRatio: '9:16' });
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
  let txt = `GÓI PROMPT FLOW - ${p.code}\nCách dùng: mở Flow → Frames to Video → tải ảnh canh-N.png → dán prompt tương ứng → tỉ lệ 9:16.\nTải clip về rồi kéo vào mục "Clip" của bài ${p.code} trong Affiliate Studio.\n`;
  const character = p.characterId ? db().characters.find((c) => c.id === p.characterId) : null;
  const charRefs = characterRefs(character);
  charRefs.forEach((f, i) => fs.copyFileSync(f, path.join(dir, `nhan-vat-${i + 1}${path.extname(f)}`)));
  if (charRefs.length) txt += `Nhân vật: ${character.name}. Ảnh nhân vật: ${charRefs.map((f, i) => `nhan-vat-${i + 1}${path.extname(f)}`).join(', ')}. Nếu dùng "Ingredients to Video" trong Flow, thêm các ảnh này cùng ảnh sản phẩm.\n`;
  txt += '\n';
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
  await ai.generateVideoClip({ prompt: s.videoPrompt, imageFile: frame ? abs(frame.file) : null, seconds: p.templateId ? ai.veoSeconds(s.seconds) : 8, outFile: out });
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
