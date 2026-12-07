// Kết nối Gemini: chạy được qua AI Studio (API key) hoặc Vertex AI (Google Cloud).
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import { getDb, logUsage } from './store.js';

function client() {
  const s = getDb().settings;
  if (s.provider === 'vertex') {
    if (!s.vertexProject) throw new Error('Chưa nhập Project ID của Google Cloud (Cài đặt → Vertex AI).');
    return new GoogleGenAI({ vertexai: true, project: s.vertexProject, location: s.vertexLocation || 'us-central1' });
  }
  if (!s.apiKey) throw new Error('Chưa nhập Gemini API key (Cài đặt).');
  return new GoogleGenAI({ apiKey: s.apiKey });
}

export async function listModels() {
  const ai = client();
  const out = [];
  const pager = await ai.models.list({ config: { pageSize: 100 } });
  for await (const m of pager) {
    out.push({ name: (m.name || '').replace(/^.*models\//, ''), displayName: m.displayName || '', actions: m.supportedActions || [] });
  }
  return out;
}

// ---------- Kịch bản + caption ----------
const scriptSchema = {
  type: Type.OBJECT,
  properties: {
    hooks: { type: Type.ARRAY, items: { type: Type.STRING }, description: '3 câu mở đầu giữ chân người xem trong 2 giây đầu' },
    scenes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          voiceover: { type: Type.STRING, description: 'Lời đọc tiếng Việt của cảnh' },
          visual: { type: Type.STRING, description: 'Mô tả hình ảnh tiếng Việt' },
          framePrompt: { type: Type.STRING, description: 'Prompt tiếng Anh để tạo ảnh khung đầu (Nano Banana), giữ đúng sản phẩm trong ảnh tham chiếu' },
          videoPrompt: { type: Type.STRING, description: 'Prompt tiếng Anh cho Veo/Flow: chuyển động camera, hành động, ánh sáng, 8 giây, dọc 9:16' },
          seconds: { type: Type.NUMBER },
        },
        required: ['voiceover', 'visual', 'framePrompt', 'videoPrompt', 'seconds'],
      },
    },
    caption: { type: Type.STRING, description: 'Caption Facebook Reels tiếng Việt, có kêu gọi xem link ở bình luận' },
    hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
    comment: { type: Type.STRING, description: 'Nội dung bình luận ghim, có chỗ {LINK}' },
  },
  required: ['hooks', 'scenes', 'caption', 'hashtags', 'comment'],
};

const FORMATS = {
  showcase: 'Giới thiệu nhanh 1 sản phẩm: vấn đề → sản phẩm giải quyết thế nào → điểm đáng giá → kêu gọi.',
  top: 'Dạng "món đồ đáng mua": nêu tình huống đời thường, sản phẩm xuất hiện như giải pháp, liệt kê 3 điểm hay.',
  howto: 'Hướng dẫn cách dùng / mẹo dùng sản phẩm theo từng bước.',
  compare: 'So sánh trước/sau khi có sản phẩm (không bịa số liệu, không hứa hẹn kết quả).',
};

export async function generateScript(product, { format = 'showcase', seconds = 24, extra = '' } = {}) {
  const s = getDb().settings;
  const ai = client();
  const scenesN = Math.max(2, Math.round(seconds / 8));
  const prompt = `Bạn là người làm nội dung video ngắn affiliate cho Fanpage Facebook ở Việt Nam.
Sản phẩm: ${product.name}
Ngành hàng: ${product.category || 'không rõ'}
Giá: ${product.price ? product.price.toLocaleString('vi-VN') + 'đ' : 'không rõ'}
Ghi chú/đặc điểm: ${product.notes || '(không có)'}
Giọng điệu thương hiệu: ${s.brandTone}
Kiểu video: ${FORMATS[format] || FORMATS.showcase}
Độ dài: khoảng ${seconds} giây, chia ${scenesN} cảnh (mỗi cảnh ~8 giây, đúng độ dài một clip Veo).
${extra ? 'Yêu cầu thêm: ' + extra : ''}

QUY TẮC BẮT BUỘC:
- KHÔNG đóng vai khách hàng đã dùng thật, KHÔNG viết lời chứng thực ("mình dùng 2 tuần thấy...").
- KHÔNG hứa hẹn công dụng y tế, làm đẹp, giảm cân; không bịa số liệu, không nói "rẻ nhất".
- Lời đọc mỗi cảnh ngắn, đọc vừa trong số giây của cảnh (khoảng 2,5 từ/giây).
- Caption có dòng "Video có sử dụng hình ảnh AI minh họa".
- Bình luận ghim dùng đúng chuỗi {LINK} để chèn link.`;

  const res = await ai.models.generateContent({
    model: s.textModel,
    contents: prompt,
    config: { responseMimeType: 'application/json', responseSchema: scriptSchema, temperature: 0.9 },
  });
  logUsage('text', s.priceText, `Kịch bản: ${product.name}`);
  return JSON.parse(res.text);
}

// ---------- Ảnh (Nano Banana) ----------
export const IMAGE_PRESETS = {
  studio: 'Professional e-commerce product photo of the exact product in the reference image, clean soft gradient studio background, soft shadows, sharp focus, high-end commercial lighting.',
  lifestyle: 'Lifestyle photo of the exact product in the reference image being used naturally in a modern Vietnamese home, warm natural light, realistic, candid, no text.',
  flatlay: 'Top-down flat lay composition of the exact product in the reference image with tasteful complementary props, pastel background, editorial style.',
  hook: 'Eye-catching vertical 9:16 social media frame featuring the exact product in the reference image, dramatic lighting, strong subject in center, room at top for text overlay, no text.',
};

function mimeOf(file) {
  const ext = path.extname(file).toLowerCase();
  return ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
}

export async function generateImage({ prompt, refImages = [], aspectRatio = '9:16' }) {
  const s = getDb().settings;
  const ai = client();
  const parts = refImages.map((f) => ({ inlineData: { mimeType: mimeOf(f), data: fs.readFileSync(f).toString('base64') } }));
  parts.push({ text: prompt + ' Keep the product exactly as in the reference (shape, color, logo). Do not add any text or watermark.' });
  const res = await ai.models.generateContent({
    model: s.imageModel,
    contents: [{ role: 'user', parts }],
    config: { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio } },
  });
  const img = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!img) {
    const why = res.candidates?.[0]?.finishReason || res.text || 'không rõ';
    throw new Error('Model không trả về ảnh (' + why + '). Thử đổi prompt hoặc ảnh tham chiếu.');
  }
  logUsage('image', s.priceImage, prompt.slice(0, 80));
  return { buffer: Buffer.from(img.inlineData.data, 'base64'), mimeType: img.inlineData.mimeType || 'image/png' };
}

// ---------- Giọng đọc (Gemini TTS) ----------
function pcmToWav(pcm, sampleRate = 24000, channels = 1, bits = 16) {
  const h = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bits) / 8;
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(byteRate, 28); h.writeUInt16LE((channels * bits) / 8, 32);
  h.writeUInt16LE(bits, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export async function generateVoice(text, outFile) {
  const s = getDb().settings;
  const ai = client();
  const res = await ai.models.generateContent({
    model: s.ttsModel,
    contents: [{ parts: [{ text: 'Đọc bằng giọng tự nhiên, vui vẻ, tốc độ vừa phải: ' + text }] }],
    config: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: s.ttsVoice || 'Kore' } } } },
  });
  const data = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!data) throw new Error('Model TTS không trả về âm thanh.');
  const rate = Number((data.mimeType || '').match(/rate=(\d+)/)?.[1]) || 24000;
  fs.writeFileSync(outFile, pcmToWav(Buffer.from(data.data, 'base64'), rate));
  logUsage('tts', s.priceTts, text.slice(0, 60));
  return outFile;
}

// ---------- Video (Veo API, tùy chọn, tốn phí) ----------
export async function generateVideoClip({ prompt, imageFile, seconds = 8, outFile }) {
  const s = getDb().settings;
  const ai = client();
  const params = {
    model: s.videoModel,
    prompt,
    config: { aspectRatio: '9:16', numberOfVideos: 1, durationSeconds: seconds },
  };
  if (imageFile) params.image = { imageBytes: fs.readFileSync(imageFile).toString('base64'), mimeType: mimeOf(imageFile) };
  let op = await ai.models.generateVideos(params);
  const started = Date.now();
  while (!op.done) {
    if (Date.now() - started > 10 * 60 * 1000) throw new Error('Veo chạy quá 10 phút, đã dừng chờ.');
    await new Promise((r) => setTimeout(r, 10000));
    op = await ai.operations.getVideosOperation({ operation: op });
  }
  if (op.error) throw new Error('Veo lỗi: ' + (op.error.message || JSON.stringify(op.error)));
  const video = op.response?.generatedVideos?.[0]?.video;
  if (!video) throw new Error('Veo không trả về video (có thể bị bộ lọc an toàn chặn).');
  if (video.videoBytes) fs.writeFileSync(outFile, Buffer.from(video.videoBytes, 'base64'));
  else await ai.files.download({ file: video, downloadPath: outFile });
  logUsage('video', s.priceVideoPerSec * seconds, prompt.slice(0, 60));
  return outFile;
}
