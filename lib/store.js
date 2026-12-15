// Kho dữ liệu đơn giản: một file JSON trong thư mục data/.
// Ghi ra file tạm rồi đổi tên để không hỏng dữ liệu nếu tắt ngang.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.join(ROOT, 'data');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
export const POSTS_DIR = path.join(DATA_DIR, 'posts');
export const MUSIC_DIR = path.join(DATA_DIR, 'music');
export const TEMPLATES_DIR = path.join(DATA_DIR, 'templates');
export const KITS_DIR = path.join(DATA_DIR, 'kits');
export const EDITS_DIR = path.join(DATA_DIR, 'edits');
export const FONTS_DIR = path.join(DATA_DIR, 'fonts');
export const STICKERS_DIR = path.join(DATA_DIR, 'stickers');
const DB_FILE = path.join(DATA_DIR, 'db.json');

for (const d of [DATA_DIR, MEDIA_DIR, POSTS_DIR, MUSIC_DIR, TEMPLATES_DIR, KITS_DIR, EDITS_DIR, FONTS_DIR, STICKERS_DIR]) fs.mkdirSync(d, { recursive: true });

export const DEFAULT_SETTINGS = {
  provider: 'aistudio',          // 'aistudio' | 'vertex'
  apiKey: '',                    // Gemini API key (AI Studio)
  vertexProject: '',
  vertexLocation: 'us-central1',
  textModel: 'gemini-3.5-flash-lite', // gemini-2.5-flash đã ngừng cấp cho tài khoản mới
  imageModel: 'gemini-2.5-flash-image',
  ttsModel: 'gemini-2.5-flash-preview-tts',
  videoModel: 'veo-3.1-fast-generate-preview',
  ttsVoice: 'Kore',
  usdToVnd: 26000,
  // Giá ước tính (USD) để theo dõi chi phí - chỉnh theo bảng giá thực tế
  priceText: 0.002,              // mỗi lần viết kịch bản
  priceImage: 0.039,             // mỗi ảnh
  priceTts: 0.005,               // mỗi lần đọc giọng
  priceVideoPerSec: 0.15,        // mỗi giây video Veo
  creditBudgetUsd: 300,          // credit đang có
  creditStart: '',               // ngày bắt đầu credit (YYYY-MM-DD)
  creditDays: 90,
  brandTone: 'Thân thiện, ngắn gọn, giọng người Việt trẻ, không phóng đại công dụng',
  pageName: '',
};

const EMPTY = { settings: { ...DEFAULT_SETTINGS }, products: [], characters: [], templates: [], flows: [], kits: [], edits: [], posts: [], media: [], orders: [], usage: [], seq: { post: 0 } };

let db = load();

function load() {
  if (!fs.existsSync(DB_FILE)) return structuredClone(EMPTY);
  const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  const merged = { ...structuredClone(EMPTY), ...raw };
  merged.settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
  merged.seq = { ...EMPTY.seq, ...(raw.seq || {}) };
  return merged;
}

export function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

export const getDb = () => db;
export const id = () => crypto.randomUUID().slice(0, 8);
export const now = () => new Date().toISOString();

export function nextPostCode() {
  db.seq.post += 1;
  return 'P' + String(db.seq.post).padStart(4, '0');
}

export function logUsage(kind, costUsd, note = '') {
  db.usage.push({ id: id(), kind, costUsd: Number(costUsd) || 0, note, at: now() });
  save();
}

export function publicSettings() {
  const s = { ...db.settings };
  s.apiKeySet = !!s.apiKey;
  s.apiKey = s.apiKey ? '••••' + s.apiKey.slice(-4) : '';
  return s;
}
