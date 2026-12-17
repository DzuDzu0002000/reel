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

// Lỗi tạm thời phía Google (quá tải, lỗi nội bộ): đợi rồi thử lại vài lần
const TRANSIENT = /"code":\s*(500|502|503|504)\b|"status":\s*"(UNAVAILABLE|INTERNAL)"|high demand|overloaded|ECONNRESET|ETIMEDOUT|fetch failed/;
export async function withRetry(fn, waits = [4000, 10000, 20000]) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= waits.length || !TRANSIENT.test(String(e?.message || e))) throw e;
      console.warn(`Gemini lỗi tạm thời, thử lại sau ${waits[i] / 1000}s…`);
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
}

/** Đổi lỗi dài của Google thành câu tiếng Việt dễ hiểu. Trả về null nếu không nhận ra. */
export function friendlyError(e) {
  const msg = String(e?.message || e || '');
  const model = msg.match(/model: ([\w.\-]+)/)?.[1] || '';
  const retry = msg.match(/retry in ([\d.hms]+)/i)?.[1]?.replace(/\.$/, '');
  if (/RESOURCE_EXHAUSTED|"code":\s*429/.test(msg)) {
    if (/limit: 0\b/.test(msg) && /free_tier|FreeTier/i.test(msg)) {
      return `API key này vẫn đang ở gói MIỄN PHÍ, mà gói miễn phí không được dùng model ${model || 'này'} (hạn mức = 0). Vào aistudio.google.com/apikey, xem cột gói (Plan/Tier) của đúng key đang dán trong Cài đặt: phải là "Tier 1" trở lên, không phải "Free". Nếu vẫn là Free thì bấm "Set up billing" cho đúng project của key đó, đợi vài phút rồi thử lại. Hoặc chuyển sang Vertex AI để dùng credit Google Cloud.`;
    }
    return `Đã hết hạn mức gọi ${model || 'Gemini'}${retry ? `, thử lại sau ${retry}` : ''}. Muốn gọi nhiều hơn thì bật thanh toán cho API key.`;
  }
  if (TRANSIENT.test(msg)) return `Máy chủ Google đang quá tải${model ? ` (${model})` : ''}, đã thử lại vài lần vẫn lỗi. Đợi vài phút rồi bấm lại, hoặc đổi sang model khác trong Cài đặt.`;
  if (/no longer available/i.test(msg)) {
    const old = msg.match(/models\/([\w.\-]+) is no longer/)?.[1], rec = msg.match(/use models\/([\w.\-]+)/)?.[1];
    return `Google đã ngừng cấp model ${old || ''} cho tài khoản mới.${rec ? ` Google gợi ý dùng ${rec}.` : ''} Vào Cài đặt → Kiểm tra kết nối để chọn model khác.`;
  }
  if (/API_KEY_INVALID|API key not valid/i.test(msg)) return 'API key không đúng. Kiểm tra lại key trong Cài đặt.';
  if (/PERMISSION_DENIED|"code":\s*403/.test(msg)) return 'Không có quyền dùng model hoặc API này. Kiểm tra key / project đã bật Vertex AI API chưa.';
  if (/NOT_FOUND|"code":\s*404/.test(msg) && /model/i.test(msg)) return `Không tìm thấy model ${model}. Vào Cài đặt → Kiểm tra kết nối để chọn tên model đúng.`;
  return null;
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
          videoPrompt: { type: Type.STRING, description: 'Prompt tiếng Anh cho Veo/Flow: chuyển động camera, hành động, ánh sáng, dọc 9:16. Không ghi số giây' },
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

function templateBrief(r) {
  const scenes = r.scenes.map((sc, i) => `Cảnh mẫu ${i + 1} (${(sc.end - sc.start).toFixed(1)}s) - ${sc.purpose}
  Cỡ cảnh: ${sc.shot} | Máy quay: ${sc.camera} | Hành động: ${sc.action} | Bối cảnh: ${sc.setting || r.setting}
  Chữ trên màn hình (kiểu): ${sc.onScreenText || '(không)'} | Ý lời nói gốc: ${sc.voiceover || '(không)'}
  Bố cục (EN): ${sc.layoutPrompt}
  Chuyển động (EN): ${sc.motionPrompt}`).join('\n');
  return `LÀM THEO VIDEO MẪU (chỉ học cấu trúc và cách quay, KHÔNG chép lời hay chữ của mẫu):
Tóm tắt mẫu: ${r.summary}
Kiểu mở đầu: ${r.hookStyle} | Nhịp: ${r.pacing} | Giọng/lời: ${r.voiceStyle} | Nhạc: ${r.musicMood} | Chữ trên màn hình: ${r.textOverlay}
${scenes}

YÊU CẦU KHI LÀM THEO MẪU:
- Kịch bản có ĐÚNG ${r.scenes.length} cảnh; cảnh thứ i tương ứng cảnh mẫu thứ i: giữ mục đích, cỡ cảnh, chuyển động máy, kiểu hành động và loại bối cảnh.
- seconds của mỗi cảnh = độ dài cảnh mẫu (làm tròn, tối thiểu 2).
- framePrompt dựa trên "Bố cục" của cảnh mẫu, videoPrompt dựa trên "Chuyển động", nhưng thay đồ vật/trang phục trong mẫu bằng sản phẩm của tôi.
- Câu mở đầu theo đúng kiểu mở đầu của mẫu nhưng nội dung mới cho sản phẩm này. Lời đọc viết mới hoàn toàn, theo phong cách giọng mẫu.`;
}

export async function generateScript(product, { format = 'showcase', seconds = 24, extra = '', character = null, template = null } = {}) {
  const s = getDb().settings;
  const ai = client();
  if (template?.scenes?.length) seconds = Math.round(template.scenes.reduce((a, sc) => a + Math.max(2, sc.end - sc.start), 0));
  const scenesN = template?.scenes?.length || Math.max(2, Math.round(seconds / 8));
  const prompt = `Bạn là người làm nội dung video ngắn affiliate cho Fanpage Facebook ở Việt Nam.
Sản phẩm: ${product.name}
Ngành hàng: ${product.category || 'không rõ'}
Giá: ${product.price ? product.price.toLocaleString('vi-VN') + 'đ' : 'không rõ'}
Ghi chú/đặc điểm: ${product.notes || '(không có)'}
Giọng điệu thương hiệu: ${s.brandTone}
${template ? templateBrief(template) : `Kiểu video: ${FORMATS[format] || FORMATS.showcase}`}
Độ dài: khoảng ${seconds} giây, chia ${scenesN} cảnh${template ? '' : ' (mỗi cảnh ~8 giây, đúng độ dài một clip Veo)'}.
${extra ? 'Yêu cầu thêm: ' + extra : ''}
${character ? `Người dẫn xuất hiện trong video: nhân vật "${character.name}"${character.description ? ' (' + character.description + ')' : ''}. Có ảnh tham chiếu riêng của nhân vật này.
- framePrompt và videoPrompt: gọi là "the presenter from the character reference", mô tả hành động, biểu cảm, trang phục, bối cảnh; KHÔNG tả lại khuôn mặt hay tóc (để ảnh tham chiếu quyết định).
- Người dẫn giới thiệu, cầm, mặc hoặc chỉ vào sản phẩm; không đóng vai khách đã dùng thật.` : ''}

QUY TẮC BẮT BUỘC:
- KHÔNG đóng vai khách hàng đã dùng thật, KHÔNG viết lời chứng thực ("mình dùng 2 tuần thấy...").
- KHÔNG hứa hẹn công dụng y tế, làm đẹp, giảm cân; không bịa số liệu, không nói "rẻ nhất".
- Lời đọc mỗi cảnh ngắn, đọc vừa trong số giây của cảnh (khoảng 2,5 từ/giây).
- Caption có dòng "Video có sử dụng hình ảnh AI minh họa".
- Bình luận ghim dùng đúng chuỗi {LINK} để chèn link.`;

  const res = await withRetry(() => ai.models.generateContent({
    model: s.textModel,
    contents: prompt,
    config: { responseMimeType: 'application/json', responseSchema: scriptSchema, temperature: 0.9 },
  }));
  logUsage('text', s.priceText, `Kịch bản: ${product.name}`);
  return JSON.parse(res.text);
}

// ---------- Phân tích video mẫu ----------
const templateSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Tên ngắn tiếng Việt cho mẫu, VD "Thử đồ phòng thay đồ, POV"' },
    summary: { type: Type.STRING, description: 'Tóm tắt 1-2 câu tiếng Việt: video làm gì, vì sao cuốn' },
    hookStyle: { type: Type.STRING, description: 'Kiểu mở đầu trong 2 giây đầu (tiếng Việt)' },
    pacing: { type: Type.STRING, description: 'Nhịp dựng: số lần cắt, nhanh/chậm (tiếng Việt)' },
    voiceStyle: { type: Type.STRING, description: 'Có lời đọc/nói không, giọng thế nào; nếu chỉ có nhạc thì ghi rõ' },
    musicMood: { type: Type.STRING, description: 'Kiểu nhạc nền, tâm trạng' },
    textOverlay: { type: Type.STRING, description: 'Kiểu chữ trên màn hình: vị trí, nội dung dạng gì (POV, giá, tiêu đề…)' },
    setting: { type: Type.STRING, description: 'Bối cảnh chung' },
    presenterRole: { type: Type.STRING, description: 'Người trong video làm gì (mặc thử, cầm sản phẩm, nói với camera…); không tả khuôn mặt' },
    scenes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          start: { type: Type.NUMBER, description: 'Giây bắt đầu' },
          end: { type: Type.NUMBER, description: 'Giây kết thúc' },
          purpose: { type: Type.STRING, description: 'Vai trò của cảnh: mở đầu, khoe sản phẩm, chi tiết, kêu gọi… (tiếng Việt)' },
          shot: { type: Type.STRING, description: 'Cỡ cảnh: toàn thân, trung cảnh, cận… (tiếng Việt)' },
          camera: { type: Type.STRING, description: 'Máy quay: đứng yên, lia, dí theo, cầm tay… (tiếng Việt)' },
          action: { type: Type.STRING, description: 'Người/vật làm gì (tiếng Việt)' },
          setting: { type: Type.STRING, description: 'Bối cảnh của cảnh này' },
          onScreenText: { type: Type.STRING, description: 'Chữ xuất hiện trên màn hình (nếu có)' },
          voiceover: { type: Type.STRING, description: 'Ý chính lời nói/lời đọc trong cảnh (nếu có)' },
          layoutPrompt: { type: Type.STRING, description: 'English prompt describing composition, framing, camera angle, pose, background and lighting of a key frame. Refer to people as "the presenter". Never describe face, hair or identity.' },
          motionPrompt: { type: Type.STRING, description: 'English prompt for an image-to-video model describing the motion of the presenter and the camera during this scene, vertical 9:16.' },
        },
        required: ['start', 'end', 'purpose', 'shot', 'camera', 'action', 'layoutPrompt', 'motionPrompt'],
      },
    },
  },
  required: ['title', 'summary', 'hookStyle', 'pacing', 'voiceStyle', 'musicMood', 'textOverlay', 'setting', 'presenterRole', 'scenes'],
};

/** Gemini xem video mẫu và trả về "công thức" để làm lại với sản phẩm khác. */
export async function analyzeTemplate(videoFile, { note = '' } = {}) {
  const s = getDb().settings;
  const ai = client();
  const size = fs.statSync(videoFile).size;
  let videoPart;
  if (size <= 18 * 1024 * 1024) {
    videoPart = { inlineData: { mimeType: 'video/mp4', data: fs.readFileSync(videoFile).toString('base64') } };
  } else if (s.provider !== 'vertex') {
    let f = await ai.files.upload({ file: videoFile, config: { mimeType: 'video/mp4' } });
    const started = Date.now();
    while (f.state === 'PROCESSING') {
      if (Date.now() - started > 3 * 60 * 1000) throw new Error('Google xử lý video quá lâu, thử lại sau.');
      await new Promise((r) => setTimeout(r, 4000));
      f = await ai.files.get({ name: f.name });
    }
    if (f.state === 'FAILED') throw new Error('Google không đọc được video này.');
    videoPart = { fileData: { fileUri: f.uri, mimeType: 'video/mp4' } };
  } else {
    throw new Error('Video mẫu quá dài để gửi qua Vertex AI. Cắt ngắn video (dưới khoảng 3 phút) rồi thử lại.');
  }
  const prompt = `Bạn là đạo diễn video ngắn bán hàng. Xem video mẫu này và rút ra "công thức" để người khác quay lại cùng kiểu với SẢN PHẨM và NGƯỜI DẪN khác.
- Gộp thành 2 đến 6 cảnh chính, mỗi cảnh khoảng 2-8 giây. Nếu video cắt rất nhanh giữa các góc giống nhau, gộp chúng thành một cảnh và ghi rõ nhịp cắt trong "pacing".
- start/end tính bằng giây từ đầu video, nằm trong độ dài video.
- Không nhận diện hay tả khuôn mặt, tên người thật. Gọi người trong video là "người dẫn" / "the presenter".
- Phần tiếng Việt viết ngắn gọn.
${note ? 'Ghi chú của người dùng: ' + note : ''}`;
  const res = await withRetry(() => ai.models.generateContent({
    model: s.textModel,
    contents: [{ role: 'user', parts: [videoPart, { text: prompt }] }],
    config: { responseMimeType: 'application/json', responseSchema: templateSchema, temperature: 0.4 },
  }));
  logUsage('text', s.priceText * 3, 'Phân tích video mẫu');
  const r = JSON.parse(res.text);
  r.scenes = (r.scenes || []).filter((sc) => sc.end > sc.start).sort((a, b) => a.start - b.start);
  if (!r.scenes.length) throw new Error('Gemini không tách được cảnh nào từ video này.');
  return r;
}

// ---------- Ảnh (Nano Banana) ----------
export const IMAGE_PRESETS = {
  studio: 'Professional e-commerce product photo of the exact product in the reference image, clean soft gradient studio background, soft shadows, sharp focus, high-end commercial lighting.',
  lifestyle: 'Lifestyle photo of the exact product in the reference image being used naturally in a modern Vietnamese home, warm natural light, realistic, candid, no text.',
  flatlay: 'Top-down flat lay composition of the exact product in the reference image with tasteful complementary props, pastel background, editorial style.',
  hook: 'Eye-catching vertical 9:16 social media frame featuring the exact product in the reference image, dramatic lighting, strong subject in center, room at top for text overlay, no text.',
};

// Các góc ảnh của bộ nhân vật. `ref: true` = cần ít nhất 1 ảnh nhân vật làm tham chiếu.
export const CHARACTER_VIEWS = {
  portrait: { label: 'Chân dung từ mô tả', aspectRatio: '9:16', ref: false,
    prompt: 'Photorealistic half-body portrait of a person, looking at the camera with a natural friendly expression, plain light grey studio background, soft even lighting, sharp focus, natural skin texture.' },
  sheet: { label: 'Bảng nhân vật tổng hợp', aspectRatio: '16:9', ref: true,
    prompt: 'Professional character reference sheet of the exact same person on a plain light grey studio background: full-body front view and full-body back view standing in a relaxed A-pose on the left, and four head close-ups on the right (front, three-quarter, side profile, extreme close-up of the face). Same outfit in every view, soft even lighting, photorealistic, no text, no labels.' },
  fullFront: { label: 'Toàn thân, chính diện', aspectRatio: '9:16', ref: true,
    prompt: 'Full-body photo of the exact same person standing facing the camera, relaxed natural pose, plain light grey studio background, soft even lighting, photorealistic, head to toe in frame.' },
  face: { label: 'Cận mặt', aspectRatio: '1:1', ref: true,
    prompt: 'Close-up headshot of the exact same person, face filling most of the frame, looking at the camera, neutral friendly expression, plain light grey background, soft even lighting, photorealistic, sharp focus on the eyes.' },
  side: { label: 'Nghiêng 3/4', aspectRatio: '1:1', ref: true,
    prompt: 'Head and shoulders photo of the exact same person turned three-quarters to the side, plain light grey background, soft even lighting, photorealistic.' },
};

function mimeOf(file) {
  const ext = path.extname(file).toLowerCase();
  return ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
}

const imagePart = (f) => ({ inlineData: { mimeType: mimeOf(f), data: fs.readFileSync(f).toString('base64') } });

/**
 * Tạo ảnh bằng Nano Banana.
 * - refImages: ảnh sản phẩm (cách dùng cũ).
 * - characterImages: ảnh nhân vật / người dẫn, giữ đúng khuôn mặt, tóc, dáng người.
 * - mode 'character': chỉ tạo ảnh nhân vật (không có sản phẩm).
 */
export async function generateImage({ prompt, refImages = [], characterImages = [], layoutImages = [], aspectRatio = '9:16', mode = 'product', model }) {
  const s = getDb().settings;
  const ai = client();
  const parts = [];
  if (layoutImages.length) {
    parts.push({ text: 'LAYOUT reference (composition only): copy the camera angle, framing, pose, body position and type of background. Do NOT copy the face, hair, identity, clothing details, products, logos or any text from this image:' });
    parts.push(...layoutImages.map(imagePart));
  }
  if (refImages.length) {
    if (characterImages.length) parts.push({ text: 'PRODUCT reference image(s):' });
    parts.push(...refImages.map(imagePart));
  }
  if (characterImages.length) {
    parts.push({ text: 'CHARACTER reference image(s) - this is the presenter. Keep the exact same person: face, hairstyle, hair color, skin tone, body proportions:' });
    parts.push(...characterImages.map(imagePart));
  }
  const keep = mode === 'free'
    ? (refImages.length ? ' Keep people and products exactly as they look in the reference images.' : '') + ' Do not add any text or watermark.'
    : mode === 'character'
    ? ' Photorealistic, the exact same person as the character reference. Do not add any text, labels or watermark.'
    : ' Keep the product exactly as in the reference (shape, color, logo).'
      + (characterImages.length ? ' The person in the image must be exactly the character from the character reference.' : '')
      + ' Do not add any text or watermark.';
  parts.push({ text: prompt + keep });
  const res = await withRetry(() => ai.models.generateContent({
    model: model || s.imageModel,
    contents: [{ role: 'user', parts }],
    config: { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio } },
  }));
  const img = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!img) {
    const why = res.candidates?.[0]?.finishReason || res.text || 'không rõ';
    throw new Error('Model không trả về ảnh (' + why + '). Thử đổi prompt hoặc ảnh tham chiếu.');
  }
  logUsage('image', s.priceImage, prompt.slice(0, 80));
  return { buffer: Buffer.from(img.inlineData.data, 'base64'), mimeType: img.inlineData.mimeType || 'image/png' };
}

/** Tạo ảnh từ nhiều nhóm ảnh tham chiếu, mỗi nhóm có nhãn đứng trước (dùng cho Studio người mẫu). */
export async function generateFromGroups({ groups = [], prompt, aspectRatio = '9:16', model }) {
  const s = getDb().settings;
  const parts = [];
  for (const g of groups) {
    if (!g.files?.length) continue;
    parts.push({ text: g.label + ':' });
    parts.push(...g.files.map(imagePart));
  }
  parts.push({ text: prompt });
  const res = await withRetry(() => client().models.generateContent({
    model: model || s.imageModel,
    contents: [{ role: 'user', parts }],
    config: { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio } },
  }));
  const img = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!img) {
    const why = res.candidates?.[0]?.finishReason || res.text || 'không rõ';
    throw new Error('Model không trả về ảnh (' + why + '). Thử đổi ảnh tham chiếu hoặc bớt yêu cầu.');
  }
  logUsage('image', s.priceImage, 'Studio người mẫu');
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
  const res = await withRetry(() => ai.models.generateContent({
    model: s.ttsModel,
    contents: [{ parts: [{ text: 'Đọc bằng giọng tự nhiên, vui vẻ, tốc độ vừa phải: ' + text }] }],
    config: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: s.ttsVoice || 'Kore' } } } },
  }));
  const data = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!data) throw new Error('Model TTS không trả về âm thanh.');
  const rate = Number((data.mimeType || '').match(/rate=(\d+)/)?.[1]) || 24000;
  fs.writeFileSync(outFile, pcmToWav(Buffer.from(data.data, 'base64'), rate));
  logUsage('tts', s.priceTts, text.slice(0, 60));
  return outFile;
}

// ---------- Video (Veo API, tùy chọn, tốn phí) ----------
/** Độ dài clip Veo gần nhất với số giây của cảnh: Veo 3 nhận 4/6/8 giây, Veo 2 nhận 5–8 giây. */
// ---------- Phụ đề: nghe giọng nói, trả về từng chữ kèm thời gian ----------
const wordsSchema = {
  type: Type.OBJECT,
  properties: {
    words: {
      type: Type.ARRAY,
      items: { type: Type.OBJECT, properties: { w: { type: Type.STRING }, s: { type: Type.NUMBER }, e: { type: Type.NUMBER } }, required: ['w', 's', 'e'] },
    },
  },
  required: ['words'],
};
/** audioFile: mp3 ngắn (vài phút trở xuống). Trả về [{w, s, e}] tính bằng giây từ đầu file. */
export async function transcribeWords(audioFile, { lang = 'vi', duration = 0 } = {}) {
  const s = getDb().settings;
  const ai = client();
  const part = { inlineData: { mimeType: 'audio/mp3', data: fs.readFileSync(audioFile).toString('base64') } };
  const prompt = `Chép lại chính xác lời nói trong file âm thanh này${lang === 'vi' ? ' (tiếng Việt, viết đúng dấu)' : lang === 'auto' ? '' : ` (ngôn ngữ: ${lang})`}.
- Trả về TỪNG CHỮ theo thứ tự, mỗi chữ có s = giây bắt đầu, e = giây kết thúc, tính từ đầu file${duration ? `, file dài ${duration.toFixed(1)} giây` : ''}.
- Giữ dấu câu dính vào chữ đứng trước (ví dụ "nhé.").
- Bỏ tiếng ậm ừ, tiếng nhạc, tiếng động. Không có lời nói thì trả về mảng rỗng.`;
  const res = await withRetry(() => ai.models.generateContent({
    model: s.textModel,
    contents: [{ role: 'user', parts: [part, { text: prompt }] }],
    config: { responseMimeType: 'application/json', responseSchema: wordsSchema, temperature: 0 },
  }));
  logUsage('text', s.priceText, 'Phụ đề tự động');
  const r = JSON.parse(res.text);
  return (r.words || []).filter((w) => w.w && Number.isFinite(+w.s) && Number.isFinite(+w.e))
    .map((w) => ({ w: String(w.w).trim(), s: +w.s, e: Math.max(+w.e, +w.s + 0.05) }))
    .sort((a, b) => a.s - b.s);
}

export function veoSeconds(sec) {
  const model = getDb().settings.videoModel || '';
  const want = Number(sec) || 8;
  if (/veo-2/.test(model)) return Math.min(8, Math.max(5, Math.round(want)));
  return want <= 5 ? 4 : want <= 7 ? 6 : 8;
}

export const VEO_NEEDS_VERTEX = 'Veo API chỉ chạy được qua Vertex AI (Google Cloud), không chạy bằng API key AI Studio. Cách khác: bấm "Xuất gói prompt cho Flow" để làm clip miễn phí trên Flow, hoặc chuyển Cài đặt sang Vertex AI.';
const imageBytes = (f) => ({ imageBytes: fs.readFileSync(f).toString('base64'), mimeType: mimeOf(f) });

/**
 * Tạo clip bằng Veo.
 * - imageFile: ảnh khung đầu (chế độ Keyframe / I2V).
 * - lastFrameFile: ảnh khung cuối (tùy chọn, đi cùng imageFile).
 * - refFiles: tối đa 3 ảnh "thành phần" (nhân vật, sản phẩm, bối cảnh) để Veo tự dựng cảnh (chế độ REF).
 */
export async function generateVideoClip({ prompt, imageFile, lastFrameFile, refFiles = [], seconds = 8, aspectRatio = '9:16', model, resolution, outFile }) {
  const s = getDb().settings;
  // Thư viện @google/genai bản 3.x chỉ hỗ trợ tạo video qua Vertex AI
  if (s.provider !== 'vertex') throw Object.assign(new Error(VEO_NEEDS_VERTEX), { status: 400 });
  const ai = client();
  const source = { prompt };
  const config = { aspectRatio, numberOfVideos: 1, durationSeconds: seconds };
  if (resolution === '720p' || resolution === '1080p') config.resolution = resolution;
  if (refFiles.length) {
    config.referenceImages = refFiles.slice(0, 3).map((f) => ({ image: imageBytes(f), referenceType: 'ASSET' }));
  } else if (imageFile) {
    source.image = imageBytes(imageFile);
    if (lastFrameFile) config.lastFrame = imageBytes(lastFrameFile);
  }
  const params = { model: model || s.videoModel, source, config };
  let op = await withRetry(() => ai.models.generateVideos(params));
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
