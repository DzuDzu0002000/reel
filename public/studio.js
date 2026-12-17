/* Studio người mẫu: nhân vật + sản phẩm + tư thế + bối cảnh + ánh sáng + góc máy + phong cách → ảnh (Gemini) hoặc prompt cho Flow.
   Dùng chung $, $$, api, esc, toast, busy, copy, dialog, view, settings, usd, setupBanner, charOptions của app.js. */
/* global $, $$, api, esc, toast, busy, copy, dialog, view, settings, usd, setupBanner, charOptions */

let SL = null; // thư viện (tư thế, bối cảnh…)
const ST_KEY = 'studioState';
const ST_DEF = { mode: 'wear', characterId: '', productId: '', productImageIds: [], poseId: 'stand', poseText: '', poseRef: null,
  sceneId: '', sceneAngle: 0, useSceneImage: true, sceneRef: null, lightId: '', shot: 'auto', style: 'ugc', note: '', avoid: null, aspectRatio: '9:16', count: 1 };
const stLoad = () => { try { return { ...ST_DEF, ...JSON.parse(localStorage[ST_KEY] || '{}') }; } catch { return { ...ST_DEF }; } };
const stSave = (s) => { localStorage[ST_KEY] = JSON.stringify(s); };
const sceneThumb = (id, a = 0) => `/api/studio/scene-img/${id}/${a}/t`;
const groupOpts = (list, sel, nameAt, groupAt) => {
  const groups = [...new Set(list.map((x) => x[groupAt]))];
  return groups.map((g) => `<optgroup label="${esc(g)}">${list.filter((x) => x[groupAt] === g).map((x) => `<option value="${x.id ?? x[0]}" ${(x.id ?? x[0]) === sel ? 'selected' : ''}>${esc(x[nameAt])}</option>`).join('')}</optgroup>`).join('');
};

async function studioView() {
  const [lib, products, chars] = await Promise.all([SL || api('/api/studio/library'), api('/api/products'), api('/api/characters')]);
  SL = lib;
  const S = stLoad();
  if (!products.some((p) => p.id === S.productId)) { S.productId = products[0]?.id || ''; S.productImageIds = []; }
  if (S.characterId && !chars.some((c) => c.id === S.characterId && c.images.length)) S.characterId = '';
  const p = products.find((x) => x.id === S.productId);
  const c = chars.find((x) => x.id === S.characterId);
  S.productImageIds = (S.productImageIds || []).filter((i) => p?.imageIds.includes(i));
  if (p && !S.productImageIds.length) S.productImageIds = p.imageIds.slice(0, 2);
  stSave(S);
  const poses = SL.poses.map(([id, g, n]) => ({ id, g, n }));
  const sc = SL.scenes.find((x) => x.id === S.sceneId);
  const recipes = JSON.parse(localStorage.studioRecipes || '[]');
  const media = p ? await api('/api/media?kind=image&productId=' + p.id) : [];
  const results = [...media.filter((m) => m.preset === 'studio'), ...media.filter((m) => m.preset !== 'studio')];
  const noPerson = S.mode === 'product';

  view.innerHTML = `
    ${setupBanner()}
    <h2>Studio người mẫu</h2>
    <p class="sub">Cho nhân vật của bạn mặc hoặc cầm sản phẩm, chọn tư thế, bối cảnh, ánh sáng, góc máy. Tạo ảnh bằng Gemini (khoảng ${usd(settings.priceImage)}/ảnh) hoặc sao chép prompt sang Flow. Ảnh tạo ra dùng làm khung đầu/cuối cho video.</p>
    <div class="st-wrap">
      <div class="card st-form">
        <div class="seg" id="st-mode">${Object.entries(SL.modes).map(([k, l]) => `<button data-mode="${k}" class="${S.mode === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>

        <div class="st-sec ${noPerson ? 'off' : ''}">
          <h4>1. Người mẫu</h4>
          <select id="st-char">${charOptions(chars, S.characterId)}</select>
          ${c ? `<div class="st-mini">${c.images.slice(0, 4).map((m) => `<img src="${m.url}">`).join('')}</div>` : `<p class="muted small">${chars.length ? 'Không chọn thì AI tự tạo một người mẫu.' : 'Chưa có nhân vật. <a href="#characters">Tạo nhân vật</a> để giữ đúng một gương mặt qua các video.'}</p>`}
        </div>

        <div class="st-sec">
          <h4>2. Sản phẩm</h4>
          ${products.length ? `<select id="st-prod">${products.map((x) => `<option value="${x.id}" ${x.id === S.productId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
          <div class="st-mini pick">${(p?.images || []).map((m) => `<img src="${m.url}" data-pimg="${m.id}" class="${S.productImageIds.includes(m.id) ? 'on' : ''}" title="Bấm để chọn / bỏ (tối đa 3 ảnh)">`).join('') || '<span class="muted small">Sản phẩm chưa có ảnh.</span>'}</div>
          <p class="muted small">Chọn ảnh rõ nhất của sản phẩm (tối đa 3). Ảnh trải phẳng hoặc trên ma-nơ-canh đều được.</p>` : '<p class="muted small"><a href="#products">Thêm sản phẩm</a> trước đã.</p>'}
        </div>

        <div class="st-sec ${noPerson ? 'off' : ''}">
          <h4>3. Tư thế</h4>
          <select id="st-pose">${groupOpts(poses, S.poseId, 'n', 'g')}<option value="custom" ${S.poseId === 'custom' ? 'selected' : ''}>✏️ Tự viết…</option></select>
          ${S.poseId === 'custom' ? `<textarea id="st-posetxt" rows="2" placeholder="VD: ngồi trên bậc thềm, một tay chống cằm">${esc(S.poseText)}</textarea>` : ''}
          <div class="row mt">
            ${S.poseRef ? `<div class="st-ref"><img src="${S.poseRef.url}"><button class="x" id="st-poseref-x" title="Bỏ ảnh tư thế">✕</button></div><span class="muted small">AI chỉ bắt chước dáng người và góc chụp của ảnh này.</span>`
              : `<label class="btn small">📷 Dùng ảnh tư thế mẫu<input type="file" accept="image/*" id="st-poseref" hidden></label><span class="muted small">Tùy chọn: ảnh có dáng bạn thích.</span>`}
          </div>
        </div>

        <div class="st-sec">
          <h4>4. Bối cảnh & ánh sáng</h4>
          <div class="row">
            ${S.sceneRef ? `<div class="st-ref"><img src="${S.sceneRef.url}"><button class="x" id="st-sceneref-x" title="Bỏ ảnh bối cảnh">✕</button></div><div class="muted small">Ảnh bối cảnh của bạn</div>`
              : sc ? `<img class="st-scthumb" src="${sceneThumb(sc.id, S.sceneAngle)}"><div><b>${esc(sc.name)}</b><div class="muted small">${esc(sc.group)}</div>
                ${sc.angles.length > 1 ? `<select id="st-angle" class="small">${sc.angles.map((a, i) => `<option value="${i}" ${i === +S.sceneAngle ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>` : ''}</div>`
              : '<span class="muted small">Chưa chọn (giữ nền như AI tự nghĩ).</span>'}
          </div>
          <div class="row mt">
            <button class="small" id="st-scene">🏙 Chọn từ kho ${SL.scenes.length} bối cảnh</button>
            <label class="btn small">📷 Ảnh của bạn<input type="file" accept="image/*" id="st-sceneref" hidden></label>
            ${sc || S.sceneRef ? '<button class="small" id="st-scene-x">Bỏ bối cảnh</button>' : ''}
          </div>
          ${sc && !S.sceneRef ? `<label class="chk"><input type="checkbox" id="st-useimg" ${S.useSceneImage ? 'checked' : ''}> Gửi kèm ảnh bối cảnh cho AI (giống hơn; bỏ chọn thì chỉ dùng mô tả chữ)</label>` : ''}
          <label>Ánh sáng<select id="st-light"><option value="">Tự nhiên theo bối cảnh</option>${groupOpts(SL.lights, S.lightId, 'name', 'group')}</select></label>
        </div>

        <div class="st-sec">
          <h4>5. Góc máy & phong cách</h4>
          <div class="grid g2">
            <label>Khung hình<select id="st-shot">${SL.shots.map(([k, n]) => `<option value="${k}" ${k === S.shot ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
            <label>Phong cách ảnh<select id="st-style">${SL.styles.map(([k, n]) => `<option value="${k}" ${k === S.style ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
          </div>
          <label>Ghi chú thêm (tiếng Việt hoặc Anh)<textarea id="st-note" rows="2" placeholder="VD: cười tươi, tóc buộc cao, cầm thêm ly trà sữa">${esc(S.note)}</textarea></label>
          <details><summary class="small">Những thứ cần tránh</summary><textarea id="st-avoid" rows="2">${esc(S.avoid ?? SL.avoid)}</textarea></details>
        </div>

        <div class="grid g2">
          <label>Tỉ lệ<select id="st-ar">${['9:16', '4:5', '3:4', '1:1', '16:9'].map((r) => `<option ${r === S.aspectRatio ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
          <label>Số ảnh<select id="st-count">${[1, 2, 4].map((n) => `<option ${n === +S.count ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        </div>
        <div class="row mt">
          <button class="primary" id="st-gen">✨ Tạo ảnh</button>
          <button id="st-copy" title="Prompt kèm thứ tự ảnh cần tải lên, để dán vào Flow hoặc Gemini">📋 Prompt cho Flow</button>
        </div>
        <div class="row mt st-recipes">
          <button class="small" id="st-save">💾 Lưu công thức</button>
          ${recipes.map((r, i) => `<span class="chip"><a href="#" data-rcp="${i}">${esc(r.name)}</a><button class="x" data-rcpx="${i}" title="Xóa">✕</button></span>`).join('')}
        </div>
      </div>

      <div class="card st-out">
        <h3>Ảnh của "${esc(p?.name || '')}" (${results.length})</h3>
        <div class="thumbs">${results.map((m) => `<div class="thumb big"><a href="${m.url}" target="_blank"><img src="${m.url}" loading="lazy"></a><span class="tag">${m.preset === 'studio' ? 'Studio' : m.source === 'ai' ? 'AI' : 'Gốc'}</span>
          <a class="dl" href="${m.url}" download title="Tải về">⬇</a>${m.source === 'ai' ? `<button class="x" data-del="${m.id}" title="Xóa">✕</button>` : ''}</div>`).join('') || '<div class="empty">Chưa có ảnh. Chọn các mục bên trái rồi bấm ✨ Tạo ảnh.</div>'}</div>
        <p class="muted small mt">Ảnh lưu vào sản phẩm này, dùng được ở Bài đăng và Làm video Flow. Bối cảnh & ánh sáng: kho CC0 (Shisei / wquguru) qua danh mục của PoseWear.</p>
      </div>
    </div>`;

  const set = (k, v, rerender = false) => { S[k] = v; stSave(S); if (rerender) studioView(); };
  $$('#st-mode [data-mode]').forEach((b) => (b.onclick = () => set('mode', b.dataset.mode, true)));
  $('#st-char').onchange = (e) => set('characterId', e.target.value, true);
  if ($('#st-prod')) $('#st-prod').onchange = (e) => { S.productImageIds = []; set('productId', e.target.value, true); };
  $$('[data-pimg]').forEach((im) => (im.onclick = () => {
    const id = im.dataset.pimg, on = S.productImageIds.includes(id);
    if (!on && S.productImageIds.length >= 3) return toast('Tối đa 3 ảnh sản phẩm.', true);
    set('productImageIds', on ? S.productImageIds.filter((x) => x !== id) : [...S.productImageIds, id]);
    im.classList.toggle('on', !on);
  }));
  $('#st-pose').onchange = (e) => set('poseId', e.target.value, true);
  if ($('#st-posetxt')) $('#st-posetxt').oninput = (e) => set('poseText', e.target.value);
  const upRef = async (input, key, role) => {
    const f = input.files[0]; if (!f) return;
    const fd = new FormData(); fd.append('image', f); fd.append('role', role);
    await busy('Đang tải ảnh lên…', async () => { const m = await api('/api/studio/ref', { method: 'POST', body: fd }); set(key, { id: m.id, url: m.url }, true); });
  };
  if ($('#st-poseref')) $('#st-poseref').onchange = (e) => upRef(e.target, 'poseRef', 'pose');
  if ($('#st-poseref-x')) $('#st-poseref-x').onclick = () => set('poseRef', null, true);
  if ($('#st-sceneref')) $('#st-sceneref').onchange = (e) => upRef(e.target, 'sceneRef', 'scene');
  if ($('#st-sceneref-x')) $('#st-sceneref-x').onclick = () => set('sceneRef', null, true);
  if ($('#st-scene-x')) $('#st-scene-x').onclick = () => { S.sceneRef = null; set('sceneId', '', true); };
  if ($('#st-angle')) $('#st-angle').onchange = (e) => set('sceneAngle', +e.target.value, true);
  if ($('#st-useimg')) $('#st-useimg').onchange = (e) => set('useSceneImage', e.target.checked);
  $('#st-scene').onclick = () => scenePicker(S, (id) => { S.sceneRef = null; S.sceneAngle = 0; set('sceneId', id, true); });
  $('#st-light').onchange = (e) => set('lightId', e.target.value);
  $('#st-shot').onchange = (e) => set('shot', e.target.value);
  $('#st-style').onchange = (e) => set('style', e.target.value);
  $('#st-note').oninput = (e) => set('note', e.target.value);
  $('#st-avoid').oninput = (e) => set('avoid', e.target.value);
  $('#st-ar').onchange = (e) => set('aspectRatio', e.target.value);
  $('#st-count').onchange = (e) => set('count', +e.target.value);

  const body = () => ({ ...S, poseRefId: S.poseRef?.id, sceneRefId: S.sceneRef?.id });
  $('#st-gen').onclick = () => {
    if (!p && S.mode !== 'wear' && !S.characterId) return toast('Chọn sản phẩm hoặc nhân vật trước.', true);
    busy(`Đang tạo ${S.count} ảnh…`, async () => {
      await api('/api/studio/generate', { method: 'POST', body: body() });
      toast('Đã tạo ảnh'); studioView();
    }).catch(() => {});
  };
  $('#st-copy').onclick = async () => {
    try {
      const r = await api('/api/studio/compose', { method: 'POST', body: body() });
      await copy(r.text);
      if (r.order) toast('Đã chép prompt. Trên Flow, tải ảnh lên đúng thứ tự: ' + r.order.split('\n').length + ' nhóm ảnh (ghi ở đầu prompt).');
    } catch (e) { toast(e.message, true); }
  };
  $('#st-save').onclick = () => {
    const name = prompt('Tên công thức (VD: Áo thun – quán cà phê):', [p?.name, SL.scenes.find((x) => x.id === S.sceneId)?.name].filter(Boolean).join(' – '));
    if (!name) return;
    const { productId, productImageIds, count, ...keep } = S;
    recipes.push({ name, ...keep }); localStorage.studioRecipes = JSON.stringify(recipes.slice(-20)); studioView();
  };
  $$('[data-rcp]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); const { name, ...r } = recipes[+a.dataset.rcp]; Object.assign(S, r); stSave(S); studioView(); toast('Đã dùng công thức "' + name + '" (giữ nguyên sản phẩm đang chọn)'); }));
  $$('[data-rcpx]').forEach((b) => (b.onclick = () => { recipes.splice(+b.dataset.rcpx, 1); localStorage.studioRecipes = JSON.stringify(recipes); studioView(); }));
  $$('[data-del]').forEach((b) => (b.onclick = async () => { if (confirm('Xóa ảnh này?')) { await api('/api/media/' + b.dataset.del, { method: 'DELETE' }); studioView(); } }));
}

function scenePicker(S, onPick) {
  const groups = [...new Set(SL.scenes.map((x) => x.group))];
  let g = SL.scenes.find((x) => x.id === S.sceneId)?.group || groups[0];
  const d = dialog(`<div class="row"><h3 style="margin:0">Chọn bối cảnh</h3><div class="spacer"></div><button class="small" id="sp-close">Đóng</button></div>
    <div class="seg mt" id="sp-tabs"></div><div class="st-scenes" id="sp-grid"></div>
    <p class="muted small">Ảnh mẫu chỉ là bối cảnh trống. AI đặt người mẫu và sản phẩm của bạn vào đó.</p>`);
  const draw = () => {
    $('#sp-tabs', d).innerHTML = groups.map((x) => `<button data-g="${esc(x)}" class="${x === g ? 'on' : ''}">${esc(x)} (${SL.scenes.filter((s) => s.group === x).length})</button>`).join('');
    $('#sp-grid', d).innerHTML = SL.scenes.filter((s) => s.group === g).map((s) => `<button class="st-sc ${s.id === S.sceneId ? 'on' : ''}" data-sc="${s.id}"><img src="${sceneThumb(s.id)}" loading="lazy" alt=""><span>${esc(s.name)}</span></button>`).join('');
    $$('[data-g]', d).forEach((b) => (b.onclick = () => { g = b.dataset.g; draw(); }));
    $$('[data-sc]', d).forEach((b) => (b.onclick = () => { d.close(); onPick(b.dataset.sc); }));
  };
  $('#sp-close', d).onclick = () => d.close();
  draw();
}
window.studioView = studioView;
