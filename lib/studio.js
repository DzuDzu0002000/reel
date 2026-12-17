// Studio người mẫu: ghép nhân vật + sản phẩm + tư thế + bối cảnh + ánh sáng + góc máy + phong cách thành một prompt.
// Ý tưởng ghép prompt theo ô (slot) học từ PoseWear (MIT). Kho bối cảnh/ánh sáng: CC0 (Shisei / wquguru).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LIBRARY = JSON.parse(fs.readFileSync(path.join(HERE, 'studio-library.json'), 'utf8'));
const SCENES = new Map(LIBRARY.scenes.map((s) => [s.id, s]));
const LIGHTS = new Map(LIBRARY.lights.map((l) => [l.id, l]));

// [id, nhóm, tên, prompt]
export const POSES = [
  ['stand', 'Khoe đồ', 'Đứng thẳng, nhìn camera', 'standing naturally facing the camera, weight on one leg, arms relaxed at the sides, looking into the lens with a soft smile'],
  ['hip', 'Khoe đồ', 'Tay chống hông', 'standing with one hand on the hip, body in a slight three-quarter turn, confident relaxed expression'],
  ['over', 'Khoe đồ', 'Ngoái lại qua vai', 'body turned three-quarters away, looking back over the shoulder toward the camera, showing the side and back of the outfit'],
  ['back', 'Khoe đồ', 'Quay lưng khoe phía sau', 'standing with the back to the camera, head turned slightly to one side, clearly showing the back of the outfit'],
  ['walk', 'Khoe đồ', 'Đang bước tới', 'walking toward the camera mid-stride, natural arm swing, a little motion in the fabric, candid'],
  ['twirl', 'Khoe đồ', 'Xoay người cho váy bay', 'caught mid-twirl so the skirt or loose fabric flares out, joyful expression'],
  ['adjust', 'Khoe đồ', 'Chỉnh cổ áo / gấu áo', 'both hands adjusting the collar or hem of the garment, glancing down at it, natural moment'],
  ['hair', 'Khoe đồ', 'Vuốt tóc, nghiêng đầu', 'one hand lightly touching the hair, head tilted, gentle smile'],
  ['lean', 'Thư giãn', 'Tựa vai vào tường', 'leaning one shoulder against a wall, one ankle crossed over the other, relaxed'],
  ['sit', 'Thư giãn', 'Ngồi ghế, bắt chéo chân', 'sitting relaxed on a chair or ledge, legs crossed, hands resting on the knee'],
  ['floor', 'Thư giãn', 'Ngồi bệt, chống tay', 'sitting on the floor with knees bent to one side, leaning back on one hand'],
  ['mirror', 'Thư giãn', 'Chụp ảnh gương bằng điện thoại', 'taking a mirror selfie with a phone held at chest height, the whole outfit visible in the mirror'],
  ['showup', 'Cầm sản phẩm', 'Giơ sản phẩm lên cạnh mặt', 'holding the product up next to the face with both hands, presenting it to the camera, excited expression'],
  ['showchest', 'Cầm sản phẩm', 'Cầm ngang ngực, tay kia chỉ vào', 'holding the product at chest height with one hand and pointing at it with the other, friendly expression'],
  ['use', 'Cầm sản phẩm', 'Đang dùng sản phẩm', 'naturally using the product, focused on it, candid lifestyle moment'],
  ['unbox', 'Cầm sản phẩm', 'Mở hộp sản phẩm', 'unboxing the product at a table, opening the package with both hands, happily surprised'],
  ['point', 'Cầm sản phẩm', 'Chỉ tay về camera', 'pointing at the camera with a playful, inviting expression'],
];
// [id, tên, prompt]
export const SHOTS = [
  ['auto', 'Tự động', ''],
  ['full', 'Toàn thân', 'full-body framing from head to shoes with a little space above the head'],
  ['knee', 'Từ đầu gối trở lên', 'framed from the knees up'],
  ['half', 'Nửa người', 'waist-up framing'],
  ['face', 'Cận mặt', 'tight close-up on the face and shoulders'],
  ['detail', 'Cận chi tiết sản phẩm', 'close-up detail shot of the product, fabric texture and stitching clearly visible, person partly in frame'],
  ['low', 'Góc thấp (trông cao hơn)', 'low camera angle looking slightly up, making the legs look longer'],
  ['high', 'Góc cao nhìn xuống', 'high camera angle looking down'],
  ['tele', 'Xóa phông (85mm)', '85mm portrait lens look with a softly blurred background'],
  ['wide', 'Thấy cả bối cảnh (35mm)', '35mm lens showing the person and plenty of the surroundings'],
];
export const STYLES = [
  ['ugc', 'Ảnh thật như chụp điện thoại', 'authentic smartphone photo, natural light, true-to-life colours, slightly casual framing, looks like a real customer photo'],
  ['studio', 'Studio thời trang', 'clean high-end fashion studio photo, soft key light, seamless backdrop, lookbook quality'],
  ['street', 'Ảnh đường phố', 'candid street-style photo, natural daylight, shallow depth of field'],
  ['ecom', 'Nền trắng sàn TMĐT', 'e-commerce catalogue photo, pure white background, even shadowless lighting'],
  ['film', 'Màu film ấm', '35mm film photo, warm tones, gentle grain'],
  ['mag', 'Tạp chí', 'fashion magazine editorial, crisp lighting, refined colour grading'],
  ['neon', 'Đêm neon', 'cinematic night photo with pink and blue neon reflections'],
];
export const MODES = { wear: 'Mặc / đeo lên người', hold: 'Cầm / dùng sản phẩm', product: 'Chỉ sản phẩm trong bối cảnh' };
export const DEFAULT_AVOID = 'deformed hands, extra fingers, distorted body, changed face, extra text, watermark, blurry, low quality';

export const scene = (id) => SCENES.get(id);
export const light = (id) => LIGHTS.get(id);
const pick = (list, id) => list.find((x) => x[0] === id);
// Mô tả gốc viết cho ma-nơ-canh; đổi thành người/chủ thể
const clean = (t) => String(t || '').replace(/\b(the |a )?mannequin('s)?\b/gi, (_m, a, p) => (a || '') + 'subject' + (p || ''));

/**
 * Ghép thứ tự ảnh + lời dặn.
 * o = { mode, counts: { person, product, pose, scene }, poseId, poseText, sceneId, sceneAngle, sceneText, lightId, shot, style, note, avoid }
 * Trả về { groups: [{ key, label, count }], prompt }
 */
export function compose(o) {
  const c = o.counts || {};
  let n = 0;
  const range = (k) => { if (!k) return ''; const a = n + 1; n += k; return a === n ? `image ${a}` : `images ${a}–${n}`; };
  const rPerson = o.mode === 'product' ? '' : range(c.person || 0);
  const rProduct = range(c.product || 0);
  const rPose = range(c.pose || 0);
  const rScene = range(c.scene || 0);
  const sc = scene(o.sceneId), li = light(o.lightId);
  const pose = pick(POSES, o.poseId);
  const shot = pick(SHOTS, o.shot) || SHOTS[0];
  const style = pick(STYLES, o.style) || STYLES[0];
  const L = [];
  L.push(o.mode === 'product'
    ? 'Product photo for a social-media sales post.'
    : `Photo of a person ${o.mode === 'wear' ? 'wearing' : 'holding / using'} a product, for a social-media sales post.`);
  if (rPerson) L.push(`Person: ${rPerson} ${c.person > 1 ? 'show' : 'shows'} the model. Keep the exact same person — face, identity, hairstyle, hair colour, skin tone and body proportions. An adult.`);
  else if (o.mode !== 'product') L.push('Person: a friendly young Vietnamese adult model.');
  if (rProduct) {
    if (o.mode === 'wear') L.push(`Product: ${rProduct} ${c.product > 1 ? 'show' : 'shows'} the item to wear. Dress the person in exactly this item — same cut, colour, fabric, pattern, print, buttons, logo and details. Replace their original clothing where the item goes. Do not draw any mannequin or the original product photo background.`);
    else L.push(`Product: ${rProduct} ${c.product > 1 ? 'show' : 'shows'} the product. Reproduce it exactly — same shape, colour, material, logo, label and packaging — at a realistic size.`);
  }
  if (rPose) L.push(`Pose: copy only the body pose and camera angle from ${rPose}. Do not copy that person's face, hair, clothes or background.`);
  else if (o.poseText?.trim()) L.push(`Pose: ${o.poseText.trim()}.`);
  else if (pose && o.mode !== 'product') L.push(`Pose: ${pose[3]}.`);
  if (rScene) L.push(`Setting: use ${rScene} as the environment reference — recreate its place, layout, colours and light${sc ? ` (${clean(sc.en)})` : ''}. Keep the person and product as described above.`);
  else if (o.sceneText?.trim()) L.push(`Setting: ${o.sceneText.trim()}.`);
  else if (sc) L.push(`Setting: ${clean(sc.en)}.`);
  if (li) L.push(`Lighting: ${clean(li.en)}.`);
  if (shot[2]) L.push(`Camera: ${shot[2]}.`);
  L.push(`Look: ${style[2]}.${o.mode === 'wear' ? ' Natural fabric drape with realistic folds and shadows.' : ''} High detail. No added text, no watermark.`);
  if (o.note?.trim()) L.push(`Additional: ${o.note.trim()}`);
  const avoid = o.avoid == null ? DEFAULT_AVOID : o.avoid.trim();
  if (avoid) L.push(`Avoid: ${avoid}.`);
  const groups = [
    rPerson && { key: 'person', label: `PERSON reference (${rPerson})`, count: c.person },
    rProduct && { key: 'product', label: `PRODUCT reference (${rProduct})`, count: c.product },
    rPose && { key: 'pose', label: `POSE reference (${rPose}) — body pose and camera angle only`, count: c.pose },
    rScene && { key: 'scene', label: `SETTING reference (${rScene})`, count: c.scene },
  ].filter(Boolean);
  return { groups, prompt: L.join('\n') };
}
