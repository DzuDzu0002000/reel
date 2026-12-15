/* Làm video bằng Google Flow (không gọi API AI):
   tách video mẫu thành cảnh → prompt cho từng cảnh → làm clip trên Flow → tải clip về → ghép.
   Dùng chung $, $$, api, esc, toast, busy, copy, dialog, view, route của app.js. */
/* global $, $$, api, esc, toast, busy, copy, dialog, view, route */

// [độ nhạy chuyển cảnh, độ dài cảnh tối thiểu (giây), nhãn]
const SENS = [[0.4, 4, 'Ít cảnh'], [0.3, 2.5, 'Vừa'], [0.12, 1.2, 'Nhiều cảnh']];
const OUTFIT = [['video', 'Như video mẫu'], ['photo', 'Như ảnh nhân vật'], ['product', 'Là sản phẩm']];
const sec = (s) => (Number(s) || 0).toFixed(1) + 's';
let K = null;
let kitSaveTimer = null;
let kitPending = {};

async function kitsView(kid) {
  if (kid) return kitDetail(kid);
  const [list, tpls] = await Promise.all([api('/api/kits'), api('/api/templates')]);
  view.innerHTML = `
    <h2>Làm video bằng Google Flow</h2>
    <p class="sub">Không tốn tiền API: tool tách video mẫu thành từng cảnh và viết sẵn prompt. Bạn làm clip trên Google Flow, tải clip về, tool ghép lại thành video hoàn chỉnh.</p>
    <div class="kit-steps">
      <div><b>1</b>Chọn video mẫu → tool tự tách cảnh</div>
      <div><b>2</b>Chọn nhân vật, sản phẩm → mỗi cảnh có prompt</div>
      <div><b>3</b>Xuất gói → làm từng clip trên Flow</div>
      <div><b>4</b>Tải clip lên → ghép thành video</div>
    </div>
    <div class="card mt">
      <h3>+ Dự án mới</h3>
      <div class="grid g2">
        <label>Lấy từ Video mẫu đã có<select id="k-tpl"><option value="">(chọn video mẫu…)</option>${tpls.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label>
        <label>…hoặc tải video mới lên<input type="file" id="k-file" accept="video/*"></label>
      </div>
      <div class="row mt">
        <label style="margin:0">Tên dự án<input id="k-name" placeholder="VD: Váy Tết - mẫu thử đồ" style="width:260px"></label>
        <span class="muted small">Tách cảnh:</span>
        <div class="seg" id="k-sens">${SENS.map(([v, m, l]) => `<button type="button" data-v="${v}" data-min="${m}" class="${v === 0.3 ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="spacer"></div>
        <button class="primary" id="k-go">✂️ Tạo dự án & tách cảnh</button>
      </div>
      <p class="muted small">Tách cảnh chạy ngay trên máy bằng ffmpeg, không gọi AI. Cảnh dài hơn 8 giây được chia nhỏ (Flow làm tối đa khoảng 8 giây mỗi clip).</p>
    </div>
    <div class="card mt">
      <h3>Dự án đã tạo</h3>
      ${list.length ? `<div class="kit-list">${list.map((k) => `<a class="kit-item" href="#kits/${k.id}">
          ${k.coverUrl ? `<img src="${esc(k.coverUrl)}" alt="">` : '<div class="kit-noimg">🎞️</div>'}
          <div><b>${esc(k.name)}</b>
            <div class="muted small">${k.activeCount} cảnh · đã có ${k.doneCount}/${k.activeCount} clip ${k.finalUrl ? '· <span style="color:var(--good)">✓ đã ghép</span>' : ''}</div>
            <div class="kit-bar"><i style="width:${k.activeCount ? (k.doneCount / k.activeCount) * 100 : 0}%"></i></div>
          </div></a>`).join('')}</div>` : '<div class="empty">Chưa có dự án nào.</div>'}
    </div>`;
  let sens = 0.3, minLen = 2.5;
  $$('#k-sens button').forEach((b) => (b.onclick = () => { sens = Number(b.dataset.v); minLen = Number(b.dataset.min); $$('#k-sens button').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#k-go').onclick = async () => {
    const file = $('#k-file').files[0], tpl = $('#k-tpl').value;
    if (!file && !tpl) { toast('Chọn một video mẫu hoặc tải video lên.', true); return; }
    const fd = new FormData();
    if (file) fd.append('video', file); else fd.append('templateId', tpl);
    fd.append('name', $('#k-name').value);
    fd.append('threshold', sens);
    fd.append('minLen', minLen);
    const k = await busy('Đang tách cảnh… (video dài có thể mất 1–2 phút)', () => api('/api/kits', { method: 'POST', body: fd }));
    location.hash = 'kits/' + k.id;
  };
}
window.kitsView = kitsView;

// ---------- Chi tiết dự án ----------
async function kitDetail(kid) {
  K = await api('/api/kits/' + kid);
  const [chars, products, music] = await Promise.all([api('/api/characters'), api('/api/products'), api('/api/music')]);
  const active = K.scenes.filter((s) => !s.skip);
  const done = active.filter((s) => s.result).length;
  view.innerHTML = `
    <div class="row"><a href="#kits" class="muted small">← Tất cả dự án</a></div>
    <div class="row"><input id="kd-name" class="kit-title" value="${esc(K.name)}" aria-label="Tên dự án">
      <div class="spacer"></div>
      <button id="kd-folder">📂 Mở thư mục</button>
      <button class="danger" id="kd-del">Xóa dự án</button></div>
    <p class="sub">${K.templateName ? `Từ video mẫu "${esc(K.templateName)}" · ` : ''}${sec(K.duration)} · ${K.scenes.length} cảnh</p>

    <div class="card">
      <h3>① Nhân vật & sản phẩm của bạn</h3>
      <div class="grid g2">
        <div class="kit-pick">
          ${K.characterImg ? `<img src="${esc(K.characterImg)}" alt="">` : '<div class="kit-noimg">🧑</div>'}
          <label>Nhân vật (thay người trong video)<select id="kd-char"><option value="">(không, chỉ đổi sang người khác)</option>${chars.filter((c) => c.images.length).map((c) => `<option value="${c.id}" ${c.id === K.characterId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
            ${chars.length ? '' : '<span class="muted small">Chưa có nhân vật. Thêm ở mục 🧑 Nhân vật (chỉ cần tải ảnh lên, không cần tạo bằng AI).</span>'}</label>
        </div>
        <div class="kit-pick">
          ${K.productImg ? `<img src="${esc(K.productImg)}" alt="">` : '<div class="kit-noimg">🛍️</div>'}
          <label>Sản phẩm (tùy chọn)<select id="kd-prod"><option value="">(không)</option>${products.filter((p) => p.images.length).map((p) => `<option value="${p.id}" ${p.id === K.productId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        </div>
      </div>
      <div class="row mt"><span class="small">Trang phục:</span>
        <div class="seg" id="kd-outfit">${OUTFIT.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === K.outfitMode ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="grid g3 mt">
        <label>Mô tả trang phục / sản phẩm (tùy chọn)<input data-kf="outfitNote" value="${esc(K.outfitNote)}" placeholder="VD: white top with red bow, red pleated skirt"></label>
        <label>Bối cảnh (để trống = giống video mẫu)<input data-kf="setting" value="${esc(K.setting)}" placeholder="VD: bright bedroom with a mirror"></label>
        <label>Yêu cầu thêm cho mọi cảnh<input data-kf="extra" value="${esc(K.extra)}" placeholder="VD: warm cinematic color grading"></label>
      </div>
      <p class="muted small">Prompt viết bằng tiếng Anh để Flow làm theo chính xác hơn; các ô mô tả nên ghi tiếng Anh. Ô nào để trống thì prompt dùng theo video mẫu.</p>
    </div>

    <div class="card mt">
      <div class="row"><h3 style="margin:0">② Các cảnh (${active.length}${K.scenes.length !== active.length ? ` / ${K.scenes.length}` : ''})</h3><div class="spacer"></div>
        <span class="muted small">Tách lại:</span>
        <div class="seg" id="kd-sens">${SENS.map(([v, m, l]) => `<button type="button" data-v="${v}" data-min="${m}" class="${v === Number(K.threshold || 0.3) ? 'on' : ''}">${l}</button>`).join('')}</div>
        <button id="kd-export" class="primary">📦 Xuất gói cho Flow</button>
      </div>
      <p class="muted small">Mỗi cảnh: đính kèm <b>clip mẫu</b> của cảnh${K.characterImg ? ' + <b>ảnh nhân vật</b>' : ''}${K.productImg ? ' + <b>ảnh sản phẩm</b>' : ''} vào Google Flow rồi dán prompt. "Xuất gói" chép sẵn tất cả vào một thư mục kèm file prompts.txt.</p>
      <div class="kit-scenes">${K.scenes.map(sceneCard).join('')}</div>
    </div>

    <div class="card mt">
      <h3>③ Ghép video</h3>
      <div class="row">
        <div class="kit-progress"><b>${done}/${active.length}</b> cảnh đã có clip</div>
        <label class="btn">⬆ Tải nhiều clip một lúc<input type="file" id="kd-bulk" accept="video/*" multiple hidden></label>
        <span class="muted small">Clip được xếp vào các cảnh còn trống theo thứ tự tên file (canh-01, canh-02…).</span>
      </div>
      <div class="row mt">
        <label style="margin:0">Nhạc nền<select id="kd-music"><option value="">(không)</option><option value="__source__" ${K.musicFile === '__source__' ? 'selected' : ''}>🎵 Nhạc của video mẫu (khớp nhịp)</option>${music.map((m) => `<option ${m === K.musicFile ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
        <label class="chk"><input type="checkbox" id="kd-audio" checked> Giữ tiếng của clip</label>
        <label class="chk" title="Clip Flow thường dài 8 giây; cắt lại cho bằng độ dài cảnh mẫu để giữ nhịp video"><input type="checkbox" id="kd-trim" checked> Cắt mỗi clip bằng độ dài cảnh mẫu</label>
        ${done < active.length ? '<label class="chk"><input type="checkbox" id="kd-partial"> Ghép phần đã có (bỏ qua cảnh thiếu)</label>' : ''}
        <div class="spacer"></div>
        <button class="primary" id="kd-render" ${done ? '' : 'disabled'}>🎬 Ghép video</button>
        <button id="kd-edit" ${done ? '' : 'disabled'} title="Đưa các clip sang trình Edit video để khớp nhạc, chèn chữ">✂️ Edit theo nhạc</button>
      </div>
      ${K.finalUrl ? `<div class="kit-final mt"><video src="${esc(K.finalUrl)}?t=${Date.now()}" controls preload="metadata"></video>
        <div><p><b>✓ Đã ghép xong</b></p><a class="btn primary" href="${esc(K.finalUrl)}" download>⬇ Tải video</a> <button id="kd-folder2">📂 Mở thư mục</button></div></div>` : ''}
    </div>`;
  bindKit();
}

function sceneCard(sc, i) {
  const custom = !!sc.prompt?.trim();
  return `<div class="kit-scene ${sc.skip ? 'skip' : ''} ${sc.result ? 'has' : ''}" data-i="${i}" data-sid="${sc.id}">
    <div class="kit-shead"><b>Cảnh ${sc.no}</b><span class="muted small">${sec(sc.start)} → ${sec(sc.end)} · ${sec(sc.end - sc.start)}</span><span class="spacer"></span>
      ${sc.result ? '<span class="pill posted">✓ có clip</span>' : sc.skip ? '<span class="pill draft">bỏ qua</span>' : ''}</div>
    <div class="kit-pair">
      <figure><video src="${esc(sc.clipUrl)}" controls muted preload="metadata" ${sc.frameUrl ? `poster="${esc(sc.frameUrl)}"` : ''}></video><figcaption>Mẫu · <a href="${esc(sc.clipUrl)}" download="canh-${sc.no}.mp4">⬇ tải</a></figcaption></figure>
      <figure>${sc.result ? `<video src="${esc(sc.resultUrl)}" controls muted preload="metadata"></video><figcaption>Clip từ Flow · <label class="kit-link">đổi<input type="file" accept="video/*" data-up="${i}" hidden></label> · <a href="#" data-act="unres">xóa</a></figcaption>`
        : `<label class="kit-drop">⬆<br>Tải clip<br>từ Flow<input type="file" accept="video/*" data-up="${i}" hidden></label><figcaption>Chưa có</figcaption>`}</figure>
    </div>
    <label>Động tác trong cảnh (tùy chọn, tiếng Anh)<input data-sf="action" value="${esc(sc.action)}" placeholder="Để trống = làm giống hệt video mẫu"></label>
    <label class="kit-plabel">Prompt cho Flow ${custom ? '<span class="pill ready">đã sửa tay</span>' : '<span class="muted small">(tự động)</span>'}
      <textarea data-sf="prompt" rows="5">${esc(sc.finalPrompt)}</textarea></label>
    <div class="row kit-sbtns">
      <button class="primary small" data-act="copy">📋 Copy prompt</button>
      ${custom ? '<button class="small" data-act="auto" title="Bỏ chữ đã sửa, dùng prompt tự động">↺ Tự động</button>' : ''}
      <span class="spacer"></span>
      <button class="small" data-act="split" title="Chia cảnh này làm đôi">✂️ Chia đôi</button>
      ${i < K.scenes.length - 1 ? '<button class="small" data-act="merge" title="Gộp với cảnh ngay sau">⤵ Gộp</button>' : ''}
      <button class="small" data-act="skip">${sc.skip ? '↩ Dùng lại' : '🚫 Bỏ qua'}</button>
    </div>
  </div>`;
}

// Lưu (gộp các thay đổi gần nhau), rồi cập nhật prompt tự động của các cảnh chưa sửa tay
function kitSave(patch, rerender = false) {
  Object.assign(kitPending, patch);
  if (patch.scenes) kitPending.scenes = mergeScenePatches(kitPending._scenes = [...(kitPending._scenes || []), ...patch.scenes]);
  clearTimeout(kitSaveTimer);
  kitSaveTimer = setTimeout(async () => {
    const body = { ...kitPending }; delete body._scenes;
    kitPending = {};
    try {
      K = await api('/api/kits/' + K.id, { method: 'PUT', body });
      if (rerender) return kitDetail(K.id);
      for (const sc of K.scenes) {
        const ta = $(`.kit-scene[data-sid="${sc.id}"] textarea[data-sf="prompt"]`);
        if (ta && document.activeElement !== ta && !sc.prompt?.trim()) ta.value = sc.finalPrompt;
      }
    } catch (e) { toast('Không lưu được: ' + e.message, true); }
  }, rerender ? 50 : 500);
}
function mergeScenePatches(list) {
  const m = new Map();
  for (const p of list) m.set(p.id, { ...(m.get(p.id) || {}), ...p });
  return [...m.values()];
}

function bindKit() {
  $('#kd-name').oninput = (e) => kitSave({ name: e.target.value });
  $('#kd-char').onchange = (e) => kitSave({ characterId: e.target.value }, true);
  $('#kd-prod').onchange = (e) => kitSave({ productId: e.target.value }, true);
  $$('#kd-outfit button').forEach((b) => (b.onclick = () => {
    if (b.dataset.v === 'photo' && !K.characterId) { toast('Chọn nhân vật trước.', true); return; }
    if (b.dataset.v === 'product' && !K.productId) { toast('Chọn sản phẩm trước.', true); return; }
    $$('#kd-outfit button').forEach((x) => x.classList.toggle('on', x === b));
    kitSave({ outfitMode: b.dataset.v });
  }));
  $$('[data-kf]').forEach((f) => (f.oninput = () => kitSave({ [f.dataset.kf]: f.value })));
  const openFolder = () => api(`/api/kits/${K.id}/open-folder`, { method: 'POST' }).then((r) => toast('Đã mở thư mục:\n' + r.dir));
  $('#kd-folder').onclick = openFolder;
  if ($('#kd-folder2')) $('#kd-folder2').onclick = openFolder;
  $('#kd-del').onclick = async () => {
    if (!confirm(`Xóa dự án "${K.name}" cùng các clip đã tải lên và video đã ghép? Không khôi phục được.`)) return;
    await api('/api/kits/' + K.id, { method: 'DELETE' }); location.hash = 'kits';
  };
  $$('#kd-sens button').forEach((b) => (b.onclick = async () => {
    if (K.scenes.some((s) => s.result) && !confirm('Tách lại sẽ xóa các cảnh hiện tại và các clip đã tải lên cho từng cảnh. Tiếp tục?')) return;
    await busy('Đang tách lại cảnh…', () => api(`/api/kits/${K.id}/split`, { method: 'POST', body: { threshold: Number(b.dataset.v), minLen: Number(b.dataset.min) } }));
    kitDetail(K.id);
  }));
  $('#kd-export').onclick = async () => {
    const r = await busy('Đang chép gói…', () => api(`/api/kits/${K.id}/export`, { method: 'POST' }));
    toast('Đã xuất gói vào thư mục:\n' + r.dir);
  };
  $('#kd-bulk').onchange = (e) => uploadResults(e.target.files, null);
  $('#kd-edit').onclick = () => busy('Đang chuyển clip sang trình edit…', async () => {
    const e = await api('/api/edits', { method: 'POST', body: { kitId: K.id } });
    location.hash = 'edits/' + e.id;
  });
  $('#kd-render').onclick = async () => {
    const r = await busy('Đang ghép video…', () => api(`/api/kits/${K.id}/render`, { method: 'POST', body: {
      musicFile: $('#kd-music').value, keepClipAudio: $('#kd-audio').checked, trimToScene: $('#kd-trim').checked, allowMissing: !!$('#kd-partial')?.checked,
    } }));
    toast(`Đã ghép xong video ${Math.round(r.duration)} giây.`);
    await kitDetail(K.id);
    $('.kit-final')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  for (const card of $$('.kit-scene')) {
    const i = Number(card.dataset.i), sc = K.scenes[i];
    $('[data-sf="action"]', card).oninput = (e) => { sc.action = e.target.value; kitSave({ scenes: [{ id: sc.id, action: e.target.value }] }); };
    $('[data-sf="prompt"]', card).oninput = (e) => { sc.prompt = e.target.value; kitSave({ scenes: [{ id: sc.id, prompt: e.target.value }] }); };
    $('[data-sf="prompt"]', card).onchange = () => kitSave({}, true);
    $$('[data-up]', card).forEach((inp) => (inp.onchange = () => uploadResults(inp.files, i)));
    $$('[data-act]', card).forEach((b) => (b.onclick = async (e) => {
      e.preventDefault();
      const act = b.dataset.act;
      if (act === 'copy') return copy($('[data-sf="prompt"]', card).value);
      if (act === 'auto') return kitSave({ scenes: [{ id: sc.id, prompt: '' }] }, true);
      if (act === 'skip') return kitSave({ scenes: [{ id: sc.id, skip: !sc.skip }] }, true);
      if (act === 'unres') {
        if (!confirm(`Xóa clip đã tải lên của cảnh ${sc.no}?`)) return;
        await api(`/api/kits/${K.id}/results/${i}`, { method: 'DELETE' }); return kitDetail(K.id);
      }
      if (act === 'merge' || act === 'split') {
        if ((sc.result || (act === 'merge' && K.scenes[i + 1]?.result)) && !confirm('Clip đã tải lên của cảnh này sẽ bị xóa. Tiếp tục?')) return;
        await busy(act === 'merge' ? 'Đang gộp cảnh…' : 'Đang chia cảnh…', () => api(`/api/kits/${K.id}/${act === 'merge' ? 'merge' : 'split-scene'}/${i}`, { method: 'POST' }));
        return kitDetail(K.id);
      }
    }));
  }
}

async function uploadResults(files, sceneIndex) {
  if (!files?.length) return;
  const fd = new FormData();
  for (const f of files) fd.append('clips', f);
  const r = await busy(`Đang tải ${files.length} clip lên…`, () => api(`/api/kits/${K.id}/results${sceneIndex != null ? '?scene=' + sceneIndex : ''}`, { method: 'POST', body: fd }));
  if (r.extra) toast(`Có ${r.extra} clip thừa (không còn cảnh trống) nên không dùng.`, true);
  else toast('Đã tải clip lên.');
  kitDetail(K.id);
}
