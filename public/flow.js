/* Sơ đồ dạng node: nối ảnh, prompt, tạo ảnh AI, tạo video AI và gửi kết quả vào bài đăng.
   Dùng chung các hàm $, $$, api, esc, toast, busy, dialog, usd, vnd, settings của app.js. */
/* global $, $$, api, esc, toast, dialog, usd, vnd, settings, view */

// ---------- Định nghĩa các loại node ----------
const PORT_COLORS = { image: '#3b82f6', text: '#a855f7', video: '#10b981' };
const NODE_TYPES = {
  image: {
    title: '🖼️ Ảnh', width: 210,
    inputs: [],
    outputs: [{ id: 'image', type: 'image', label: 'ẢNH' }],
  },
  templateScene: {
    title: '🎞️ Cảnh mẫu', width: 260,
    inputs: [],
    outputs: [
      { id: 'image', type: 'image', label: 'ẢNH CẢNH' },
      { id: 'layout', type: 'text', label: 'BỐ CỤC' },
      { id: 'motion', type: 'text', label: 'CHUYỂN ĐỘNG' },
    ],
  },
  text: {
    title: '📝 Prompt', width: 240,
    inputs: [],
    outputs: [{ id: 'text', type: 'text', label: 'PROMPT' }],
  },
  genImage: {
    title: '✨ Tạo ảnh AI', width: 260, runnable: true,
    inputs: [
      { id: 'prompt', type: 'text', label: 'PROMPT', multi: true },
      { id: 'images', type: 'image', label: 'ẢNH THAM CHIẾU', multi: true },
      { id: 'layout', type: 'image', label: 'BỐ CỤC (chỉ lấy dáng)' },
    ],
    outputs: [{ id: 'image', type: 'image', label: 'ẢNH' }],
  },
  genVideo: {
    title: '🎬 Tạo video AI', width: 280, runnable: true,
    inputs: [
      { id: 'prompt', type: 'text', label: 'PROMPT', multi: true },
      { id: 'refs', type: 'image', label: 'REF ẢNH', multi: true },
      { id: 'keyframe', type: 'image', label: 'KHUNG ĐẦU' },
      { id: 'lastFrameIn', type: 'image', label: 'KHUNG CUỐI' },
    ],
    outputs: [
      { id: 'video', type: 'video', label: 'VIDEO' },
      { id: 'lastFrame', type: 'image', label: 'KHUNG CUỐI' },
    ],
  },
  post: {
    title: '📤 Gửi vào bài', width: 230,
    inputs: [{ id: 'media', type: ['video', 'image'], label: 'CLIP / ẢNH', multi: true }],
    outputs: [],
  },
};
const NODE_DEFAULTS = {
  image: () => ({}),
  templateScene: () => ({ templateId: '', sceneIndex: 0, layout: '', motion: '' }),
  text: () => ({ text: '' }),
  genImage: () => ({ prompt: '', aspectRatio: '9:16' }),
  genVideo: () => ({ mode: 'ref', prompt: '', aspectRatio: '9:16', seconds: 8, model: '' }),
  post: () => ({ postId: '' }),
};
const accepts = (port, type) => (Array.isArray(port.type) ? port.type.includes(type) : port.type === type);
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- Trạng thái trang ----------
let F = null;            // sơ đồ đang mở
let flowState = {};      // trạng thái chạy từng node: { [nodeId]: { status, msg } }
let stopRequested = false;
let saveTimer = null;
let TPLS = [];           // video mẫu đã phân tích
const veoSec = (s) => (s <= 5 ? 4 : s <= 7 ? 6 : 8);
const sceneLabel = (sc, i) => `Cảnh ${i + 1} · ${(sc.end - sc.start).toFixed(1)}s · ${sc.purpose || ''}`;

function scheduleSave() {
  clearTimeout(saveTimer);
  $('#fl-saved') && ($('#fl-saved').textContent = 'Đang lưu…');
  saveTimer = setTimeout(async () => {
    if (!F) return;
    try {
      await api('/api/flows/' + F.id, { method: 'PUT', body: { name: F.name, nodes: F.nodes, edges: F.edges, view: F.view } });
      $('#fl-saved') && ($('#fl-saved').textContent = 'Đã lưu');
    } catch (e) { toast('Không lưu được sơ đồ: ' + e.message, true); }
  }, 600);
}

// Giá trị ở cổng ra của một node
function outputOf(node, portId) {
  const d = node.data;
  if (node.type === 'image') return d.mediaId ? { id: d.mediaId, url: d.url } : null;
  if (node.type === 'text') return d.text?.trim() ? d.text : null;
  if (node.type === 'templateScene') {
    if (portId === 'image') return d.mediaId ? { id: d.mediaId, url: d.url } : null;
    return d[portId]?.trim() ? d[portId] : null;
  }
  if (node.type === 'genImage') return d.out || null;
  if (node.type === 'genVideo') return portId === 'lastFrame' ? d.out?.lastFrame || null : d.out || null;
  return null;
}
const nodeById = (nid) => F.nodes.find((n) => n.id === nid);
const edgesInto = (nid, port) => F.edges.filter((e) => e.to === nid && (!port || e.toPort === port))
  .sort((a, b) => (nodeById(a.from)?.y || 0) - (nodeById(b.from)?.y || 0) || (nodeById(a.from)?.x || 0) - (nodeById(b.from)?.x || 0));

// ---------- Trang ----------
async function flowsView(flowId) {
  const list = await api('/api/flows');
  if (!list.length) {
    view.innerHTML = `
      <h2>Sơ đồ</h2><p class="sub">Nối các bước bằng dây như sơ đồ: ảnh nhân vật / sản phẩm → prompt → tạo ảnh → tạo video → gửi vào bài.</p>
      <div class="card"><div class="empty">Chưa có sơ đồ nào.<br><br><button class="primary" id="fl-first">+ Tạo sơ đồ mẫu (1 ảnh → 3 video nối tiếp)</button> <button id="fl-blank">Sơ đồ trống</button></div></div>`;
    $('#fl-first').onclick = () => createFlow(false);
    $('#fl-blank').onclick = () => createFlow(true);
    return;
  }
  const fid = list.find((x) => x.id === flowId)?.id || list[0].id;
  F = await api('/api/flows/' + fid);
  TPLS = (await api('/api/templates')).filter((t) => t.recipe);
  F.view = F.view || { x: 0, y: 0, z: 1 };
  flowState = {};
  view.innerHTML = `
    ${typeof setupBanner === 'function' ? setupBanner() : ''}
    <div class="fl-bar">
      <select id="fl-pick" aria-label="Chọn sơ đồ">${list.map((x) => `<option value="${x.id}" ${x.id === F.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <input id="fl-name" value="${esc(F.name)}" aria-label="Tên sơ đồ" style="width:180px">
      <button id="fl-new" title="Tạo sơ đồ mới">+ Mới</button>
      <span class="fl-sep"></span>
      <span class="muted small">Thêm:</span>
      ${Object.entries(NODE_TYPES).map(([k, t]) => `<button class="small" data-add="${k}">${t.title}</button>`).join('')}
      <span class="fl-sep"></span>
      <button class="small" id="fl-build" title="Tự tạo node cho từng cảnh của một video mẫu">🎞️ Dựng từ video mẫu</button>
      <span class="spacer"></span>
      <span id="fl-saved" class="muted small">Đã lưu</span>
      <button id="fl-fit" class="small" title="Đưa toàn bộ sơ đồ vào khung">⤢ Vừa khung</button>
      <button id="fl-run" class="primary">▶ Chạy</button>
      <button id="fl-stop" class="danger" disabled>⏹ Dừng</button>
      <button id="fl-del" class="small danger" title="Xóa sơ đồ này">Xóa</button>
    </div>
    <div class="fl-canvas" id="fl-canvas" tabindex="0">
      <div class="fl-world" id="fl-world">
        <svg class="fl-edges" id="fl-edges"></svg>
        <div id="fl-nodes"></div>
      </div>
      <div class="fl-hint muted small">Kéo tiêu đề để di chuyển node · Kéo từ chấm bên phải sang chấm bên trái để nối · Bấm đúp vào dây để xóa · Lăn chuột để phóng to/thu nhỏ · Kéo nền để di chuyển</div>
    </div>`;
  if (settings.provider !== 'vertex') {
    $('.fl-hint').insertAdjacentHTML('beforebegin', '<div class="fl-warn small">Node "Tạo video AI" cần Vertex AI (Cài đặt). Với API key AI Studio, Veo không chạy được.</div>');
  }
  $('#fl-pick').onchange = (e) => (location.hash = 'flows/' + e.target.value);
  $('#fl-name').oninput = (e) => { F.name = e.target.value; scheduleSave(); };
  $('#fl-new').onclick = () => dialog(`<h3>Sơ đồ mới</h3>
      <label>Tên<input id="nf-name" placeholder="VD: Review áo khoác"></label>
      <div class="row mt"><div class="spacer"></div><button id="nf-blank">Sơ đồ trống</button><button class="primary" id="nf-starter">Từ sơ đồ mẫu</button></div>`, (d) => {
    $('#nf-blank', d).onclick = () => { d.close(); createFlow(true, $('#nf-name', d).value); };
    $('#nf-starter', d).onclick = () => { d.close(); createFlow(false, $('#nf-name', d).value); };
  });
  $('#fl-del').onclick = async () => {
    if (!confirm(`Xóa sơ đồ "${F.name}"? Ảnh và video đã tạo vẫn còn trong thư mục data.`)) return;
    await api('/api/flows/' + F.id, { method: 'DELETE' }); F = null; location.hash = 'flows'; route();
  };
  $$('[data-add]').forEach((b) => (b.onclick = () => addNode(b.dataset.add)));
  $('#fl-fit').onclick = fitView;
  $('#fl-build').onclick = () => buildFromTemplate();
  // Mở từ trang Video mẫu ("Dựng sơ đồ từ mẫu này")
  let pending = null;
  try { pending = sessionStorage.getItem('flowBuildTemplate'); sessionStorage.removeItem('flowBuildTemplate'); } catch { /* bỏ qua */ }
  if (pending) setTimeout(() => buildFromTemplate(pending), 50);
  $('#fl-run').onclick = runAll;
  $('#fl-stop').onclick = () => { stopRequested = true; toast('Sẽ dừng sau khi node đang chạy xong.'); };
  setupCanvas();
  renderNodes();
  if (!F.nodes.length) toast('Sơ đồ trống. Bấm các nút "Thêm" ở trên để thêm node.');
}
window.flowsView = flowsView;

async function createFlow(empty, name = '') {
  const f = await api('/api/flows', { method: 'POST', body: { empty, name } });
  location.hash = 'flows/' + f.id;
}

// ---------- Canvas: phóng to, di chuyển ----------
function applyView() {
  $('#fl-world').style.transform = `translate(${F.view.x}px, ${F.view.y}px) scale(${F.view.z})`;
}
function toWorld(clientX, clientY) {
  const r = $('#fl-canvas').getBoundingClientRect();
  return { x: (clientX - r.left - F.view.x) / F.view.z, y: (clientY - r.top - F.view.y) / F.view.z };
}
function setupCanvas() {
  const canvas = $('#fl-canvas');
  applyView();
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const z = Math.min(1.6, Math.max(0.3, F.view.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    F.view.x = mx - ((mx - F.view.x) * z) / F.view.z;
    F.view.y = my - ((my - F.view.y) * z) / F.view.z;
    F.view.z = z;
    applyView(); scheduleSave();
  }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.target !== canvas && e.target.id !== 'fl-world' && e.target.id !== 'fl-edges') return;
    const sx = e.clientX, sy = e.clientY, ox = F.view.x, oy = F.view.y;
    canvas.classList.add('panning');
    const move = (ev) => { F.view.x = ox + ev.clientX - sx; F.view.y = oy + ev.clientY - sy; applyView(); };
    const up = () => { canvas.classList.remove('panning'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); scheduleSave(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}
function fitView() {
  if (!F.nodes.length) return;
  const els = $$('.fl-node');
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const el of els) {
    const n = nodeById(el.dataset.id);
    x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y);
    x1 = Math.max(x1, n.x + el.offsetWidth); y1 = Math.max(y1, n.y + el.offsetHeight);
  }
  const r = $('#fl-canvas').getBoundingClientRect();
  const z = Math.min(1.2, Math.max(0.3, Math.min((r.width - 60) / (x1 - x0), (r.height - 60) / (y1 - y0))));
  F.view = { z, x: (r.width - (x1 - x0) * z) / 2 - x0 * z, y: (r.height - (y1 - y0) * z) / 2 - y0 * z };
  applyView(); scheduleSave();
}

// ---------- Node ----------
function addNode(type) {
  const r = $('#fl-canvas').getBoundingClientRect();
  const c = toWorld(r.left + r.width / 2, r.top + r.height / 3);
  const n = { id: uid(), type, x: Math.round(c.x - 120 + (Math.random() * 60 - 30)), y: Math.round(c.y - 60 + (Math.random() * 60 - 30)), data: NODE_DEFAULTS[type]() };
  F.nodes.push(n);
  renderNodes(); scheduleSave();
}
function removeNode(nid) {
  F.nodes = F.nodes.filter((n) => n.id !== nid);
  F.edges = F.edges.filter((e) => e.from !== nid && e.to !== nid);
  renderNodes(); scheduleSave();
}
function duplicateNode(nid) {
  const n = nodeById(nid);
  const copy = { id: uid(), type: n.type, x: n.x + 30, y: n.y + 30, data: { ...structuredClone(n.data), out: undefined } };
  F.nodes.push(copy);
  renderNodes(); scheduleSave();
}

const portHtml = (n, p, dir) => {
  const color = PORT_COLORS[Array.isArray(p.type) ? p.type[0] : p.type];
  return `<div class="fl-port ${dir}" data-node="${n.id}" data-port="${p.id}" data-dir="${dir}" title="${esc(p.label)}">
    ${dir === 'out' ? `<span class="fl-plabel">${p.label}</span>` : ''}<i style="--pc:${color}"></i>${dir === 'in' ? `<span class="fl-plabel">${p.label}</span>` : ''}</div>`;
};

function nodeBody(n) {
  const d = n.data, st = flowState[n.id] || {};
  switch (n.type) {
    case 'image':
      return `${d.url ? `<img class="fl-prev" src="${esc(d.url)}" alt="">` : '<div class="fl-empty">Chưa chọn ảnh</div>'}
        <div class="row fl-btns"><button class="small" data-act="pick">Chọn ảnh</button><label class="btn small fl-up">Tải lên<input type="file" accept="image/*" data-act="upload" hidden></label></div>
        ${d.label ? `<div class="muted small fl-cap">${esc(d.label)}</div>` : ''}`;
    case 'templateScene': {
      const t = TPLS.find((x) => x.id === d.templateId);
      const sc = t?.recipe.scenes[d.sceneIndex];
      return `<label>Video mẫu<select data-tpl>${TPLS.length ? '<option value="">Chọn mẫu…</option>' : '<option value="">Chưa có mẫu đã phân tích</option>'}${TPLS.map((x) => `<option value="${x.id}" ${x.id === d.templateId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        ${t ? `<label>Cảnh<select data-scene>${t.recipe.scenes.map((c, i) => `<option value="${i}" ${i === Number(d.sceneIndex) ? 'selected' : ''}>${esc(sceneLabel(c, i))}</option>`).join('')}</select></label>` : ''}
        ${d.url ? `<img class="fl-prev fl-scene-img" src="${esc(d.url)}" alt="">` : `<div class="fl-empty">${TPLS.length ? 'Chọn mẫu và cảnh' : 'Vào mục Video mẫu để tải và phân tích video'}</div>`}
        ${sc ? `<div class="muted small">${esc([sc.shot, sc.camera, sc.action].filter(Boolean).join(' · '))}</div>` : ''}
        ${t ? `<label>Bố cục (EN)<textarea data-f="layout" rows="2">${esc(d.layout)}</textarea></label>
        <label>Chuyển động (EN)<textarea data-f="motion" rows="2">${esc(d.motion)}</textarea></label>
        <button class="small" data-act="reset" title="Lấy lại chữ gốc từ video mẫu">↺ Lấy lại từ mẫu</button>` : ''}`;
    }
    case 'text':
      return `<textarea data-f="text" rows="5" placeholder="Nhập prompt (tiếng Việt hoặc Anh). VD: cô gái cười, giơ tay chào camera, ánh sáng tự nhiên">${esc(d.text)}</textarea>`;
    case 'genImage':
      return `<textarea data-f="prompt" rows="3" placeholder="Mô tả ảnh cần tạo (cộng thêm với node Prompt nối vào)">${esc(d.prompt)}</textarea>
        <label>Tỉ lệ<select data-f="aspectRatio">${['9:16', '4:5', '1:1', '16:9'].map((v) => `<option ${v === d.aspectRatio ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        ${d.out ? `<a href="${esc(d.out.url)}" target="_blank"><img class="fl-prev" src="${esc(d.out.url)}" alt=""></a>` : ''}
        <button class="primary small fl-runbtn" data-act="run" ${st.status === 'running' ? 'disabled' : ''}>▶ ${d.out ? 'Tạo lại' : 'Tạo ảnh'} <span class="muted">≈ ${usd(settings.priceImage)}</span></button>`;
    case 'genVideo':
      return `<div class="seg fl-mode">
          <button data-mode="ref" class="${d.mode !== 'keyframe' ? 'on' : ''}" title="Đưa ảnh nhân vật, sản phẩm làm thành phần; AI tự dựng cảnh">✨ Thành phần (REF)</button>
          <button data-mode="keyframe" class="${d.mode === 'keyframe' ? 'on' : ''}" title="Ảnh làm khung đầu của clip">🎞️ Keyframe (I2V)</button></div>
        <textarea data-f="prompt" rows="3" placeholder="Nhập yêu cầu tạo video…">${esc(d.prompt)}</textarea>
        <label>Model<input data-f="model" value="${esc(d.model)}" placeholder="${esc(settings.videoModel)}"></label>
        <div class="grid g2" style="gap:8px">
          <label>Tỉ lệ<select data-f="aspectRatio">${['9:16', '16:9'].map((v) => `<option ${v === d.aspectRatio ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label>Thời lượng<select data-f="seconds">${[4, 6, 8].map((v) => `<option value="${v}" ${v === Number(d.seconds) ? 'selected' : ''}>${v}s</option>`).join('')}</select></label>
        </div>
        ${d.out ? `<video class="fl-prev" src="${esc(d.out.url)}" controls muted preload="metadata"></video>
          <a class="btn small" href="${esc(d.out.url)}" download>⬇ Tải video</a>` : ''}
        <button class="primary small fl-runbtn" data-act="run" ${st.status === 'running' ? 'disabled' : ''}>▶ ${d.out ? 'Tạo lại' : 'Tạo video'} <span class="muted">≈ ${usd(settings.priceVideoPerSec * (Number(d.seconds) || 8))}</span></button>`;
    case 'post':
      return `<select data-f="postId"><option value="">Chọn bài…</option></select>
        <button class="primary small" data-act="send">📤 Thêm vào bài</button>
        <div class="muted small">Clip/ảnh nối vào được thêm theo thứ tự từ trên xuống, trái sang phải.</div>`;
    default: return '';
  }
}

function renderNodes() {
  const host = $('#fl-nodes');
  host.innerHTML = F.nodes.map((n) => {
    const t = NODE_TYPES[n.type];
    if (!t) return '';
    const st = flowState[n.id] || {};
    return `<div class="fl-node ${st.status || ''}" data-id="${n.id}" style="left:${n.x}px;top:${n.y}px;width:${t.width}px">
      <div class="fl-head" data-drag>
        <span>${t.title}</span><span class="spacer"></span>
        ${t.runnable ? `<button class="fl-ic" data-act="run" title="Chạy node này">▶</button>` : ''}
        <button class="fl-ic" data-act="dup" title="Nhân bản">⧉</button>
        <button class="fl-ic" data-act="del" title="Xóa node">✕</button>
      </div>
      <div class="fl-ports-in">${t.inputs.map((p) => portHtml(n, p, 'in')).join('')}</div>
      <div class="fl-body">${nodeBody(n)}</div>
      <div class="fl-ports-out">${t.outputs.map((p) => portHtml(n, p, 'out')).join('')}</div>
      ${st.msg ? `<div class="fl-status ${st.status === 'error' ? 'err' : ''}">${esc(st.msg)}</div>` : ''}
    </div>`;
  }).join('');
  for (const el of $$('.fl-node', host)) bindNode(el);
  fillPostSelects();
  requestAnimationFrame(renderEdges);
}

async function fillPostSelects() {
  const sels = $$('.fl-node select[data-f="postId"]');
  if (!sels.length) return;
  const posts = await api('/api/posts');
  for (const s of sels) {
    const n = nodeById(s.closest('.fl-node').dataset.id);
    s.innerHTML = '<option value="">Chọn bài…</option>' + posts.map((p) => `<option value="${p.id}" ${p.id === n.data.postId ? 'selected' : ''}>${esc(p.code)} · ${esc(p.productName)}</option>`).join('');
  }
}

function bindNode(el) {
  const n = nodeById(el.dataset.id);
  // Kéo node
  $('[data-drag]', el).addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const start = toWorld(e.clientX, e.clientY), ox = n.x, oy = n.y;
    el.classList.add('dragging');
    const move = (ev) => { const p = toWorld(ev.clientX, ev.clientY); n.x = Math.round(ox + p.x - start.x); n.y = Math.round(oy + p.y - start.y); el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; renderEdges(); };
    const up = () => { el.classList.remove('dragging'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); scheduleSave(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
  // Ô nhập
  $$('[data-f]', el).forEach((f) => f.addEventListener(f.tagName === 'SELECT' ? 'change' : 'input', () => {
    n.data[f.dataset.f] = f.dataset.f === 'seconds' ? Number(f.value) : f.value;
    scheduleSave();
    if (f.dataset.f === 'seconds') renderNodes();
  }));
  const tplSel = $('[data-tpl]', el), sceneSel = $('[data-scene]', el);
  if (tplSel) tplSel.onchange = () => setScene(n, tplSel.value, 0);
  if (sceneSel) sceneSel.onchange = () => setScene(n, n.data.templateId, Number(sceneSel.value));
  $$('[data-mode]', el).forEach((b) => (b.onclick = () => { n.data.mode = b.dataset.mode; scheduleSave(); renderNodes(); }));
  $$('[data-act]', el).forEach((b) => {
    const act = b.dataset.act;
    if (act === 'upload') { b.onchange = () => uploadInto(n, b.files); return; }
    b.onclick = () => ({ del: () => removeNode(n.id), dup: () => duplicateNode(n.id), run: () => runOne(n.id), pick: () => pickImage(n), send: () => sendToPost(n), reset: () => setScene(n, n.data.templateId, n.data.sceneIndex) })[act]?.();
  });
  // Bắt đầu nối dây từ cổng ra
  $$('.fl-port.out', el).forEach((p) => p.addEventListener('pointerdown', (e) => startConnect(e, n, p.dataset.port)));
  el.addEventListener('pointerdown', (e) => { if (!e.target.closest('.fl-port')) e.stopPropagation(); });
}

// ---------- Dây nối ----------
function portPoint(nid, portId, dir) {
  const el = $(`.fl-port[data-node="${nid}"][data-port="${portId}"][data-dir="${dir}"] i`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return toWorld(r.left + r.width / 2, r.top + r.height / 2);
}
const curve = (a, b) => { const dx = Math.max(40, Math.abs(b.x - a.x) / 2); return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`; };
function edgeType(e) {
  const t = NODE_TYPES[nodeById(e.from)?.type];
  return t?.outputs.find((p) => p.id === e.fromPort)?.type || 'image';
}
function renderEdges() {
  const svg = $('#fl-edges');
  if (!svg) return;
  svg.innerHTML = F.edges.map((e) => {
    const a = portPoint(e.from, e.fromPort, 'out'), b = portPoint(e.to, e.toPort, 'in');
    if (!a || !b) return '';
    const d = curve(a, b), color = PORT_COLORS[edgeType(e)];
    return `<path class="fl-edge-hit" data-edge="${e.id}" d="${d}"></path><path class="fl-edge" d="${d}" style="stroke:${color}"></path>`;
  }).join('') + '<path id="fl-temp" class="fl-edge temp" d=""></path>';
  $$('.fl-edge-hit', svg).forEach((p) => (p.ondblclick = () => { F.edges = F.edges.filter((x) => x.id !== p.dataset.edge); renderEdges(); scheduleSave(); }));
}
function startConnect(e, n, fromPort) {
  e.preventDefault(); e.stopPropagation();
  const type = NODE_TYPES[n.type].outputs.find((p) => p.id === fromPort).type;
  const a = portPoint(n.id, fromPort, 'out');
  const temp = $('#fl-temp');
  temp.style.stroke = PORT_COLORS[type];
  $$('.fl-port.in').forEach((p) => {
    const tn = nodeById(p.dataset.node);
    const def = NODE_TYPES[tn.type].inputs.find((x) => x.id === p.dataset.port);
    p.classList.toggle('ok', tn.id !== n.id && accepts(def, type));
  });
  const move = (ev) => temp.setAttribute('d', curve(a, toWorld(ev.clientX, ev.clientY)));
  const up = (ev) => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    temp.setAttribute('d', '');
    const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.fl-port.in.ok');
    $$('.fl-port.in').forEach((p) => p.classList.remove('ok'));
    if (!target) return;
    const tn = nodeById(target.dataset.node);
    const def = NODE_TYPES[tn.type].inputs.find((x) => x.id === target.dataset.port);
    if (F.edges.some((x) => x.from === n.id && x.fromPort === fromPort && x.to === tn.id && x.toPort === def.id)) return;
    if (!def.multi) F.edges = F.edges.filter((x) => !(x.to === tn.id && x.toPort === def.id));
    F.edges.push({ id: uid(), from: n.id, fromPort, to: tn.id, toPort: def.id });
    renderEdges(); scheduleSave();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

// ---------- Node ảnh: chọn / tải lên ----------
async function uploadInto(n, files) {
  if (!files?.length) return;
  const fd = new FormData();
  fd.append('images', files[0]);
  const [m] = await api('/api/flows/upload', { method: 'POST', body: fd });
  Object.assign(n.data, { mediaId: m.id, url: m.url, label: files[0].name });
  renderNodes(); scheduleSave();
}
async function pickImage(n) {
  const [products, chars, media] = await Promise.all([api('/api/products'), api('/api/characters'), api('/api/media?kind=image')]);
  const group = (title, items) => items.length ? `<h4>${title}</h4><div class="thumbs">${items.map((it) => `<button type="button" class="thumb pick" data-mid="${it.id}" data-url="${esc(it.url)}" data-label="${esc(it.label)}" title="${esc(it.label)}"><img src="${esc(it.url)}" loading="lazy" alt=""></button>`).join('')}</div>` : '';
  const html = `<h3>Chọn ảnh</h3><div class="fl-picker">
    ${chars.map((c) => group('🧑 ' + esc(c.name), c.images.map((m) => ({ ...m, label: c.name })))).join('')}
    ${products.map((p) => group('🛍️ ' + esc(p.name), p.images.map((m) => ({ ...m, label: p.name })))).join('')}
    ${group('Ảnh đã tạo gần đây', media.filter((m) => m.source === 'ai' || m.source === 'frame').slice(0, 40).map((m) => ({ ...m, label: m.source === 'frame' ? 'Khung video' : 'Ảnh AI' })))}
    ${!chars.length && !products.length && !media.length ? '<div class="empty">Chưa có ảnh nào. Dùng nút "Tải lên" trên node.</div>' : ''}
  </div><div class="row mt"><div class="spacer"></div><button id="pk-c">Đóng</button></div>`;
  dialog(html, (d) => {
    $('#pk-c', d).onclick = () => d.close();
    $$('[data-mid]', d).forEach((b) => (b.onclick = () => { Object.assign(n.data, { mediaId: b.dataset.mid, url: b.dataset.url, label: b.dataset.label }); d.close(); renderNodes(); scheduleSave(); }));
  });
}

// ---------- Cảnh mẫu ----------
async function setScene(n, templateId, idx) {
  const t = TPLS.find((x) => x.id === templateId);
  if (!t) { Object.assign(n.data, { templateId: '', sceneIndex: 0, mediaId: '', url: '', layout: '', motion: '' }); renderNodes(); scheduleSave(); return; }
  const sc = t.recipe.scenes[idx] || t.recipe.scenes[0];
  const i = t.recipe.scenes.indexOf(sc);
  let m = null;
  try { m = await api(`/api/templates/${t.id}/scene-media/${i}`, { method: 'POST' }); } catch (e) { toast(e.message, true); }
  Object.assign(n.data, { templateId: t.id, sceneIndex: i, mediaId: m?.id || '', url: m?.url || '', layout: sc.layoutPrompt || '', motion: sc.motionPrompt || '', seconds: veoSec(sc.end - sc.start) });
  renderNodes(); scheduleSave();
}

// Tự dựng sơ đồ cho mọi cảnh của một video mẫu:
// Cảnh mẫu → Tạo ảnh (bố cục mẫu + nhân vật + sản phẩm) → Tạo video (khung đầu + chuyển động) → Gửi vào bài
async function buildFromTemplate(presetId) {
  if (!TPLS.length) { toast('Chưa có video mẫu đã phân tích. Vào mục Video mẫu để tải video lên.', true); return; }
  const [chars, products, posts] = await Promise.all([api('/api/characters'), api('/api/products'), api('/api/posts')]);
  dialog(`<h3>Dựng sơ đồ từ video mẫu</h3>
    <label>Video mẫu<select id="bt-t">${TPLS.map((t) => `<option value="${t.id}" ${t.id === presetId ? 'selected' : ''}>${esc(t.name)} · ${t.recipe.scenes.length} cảnh</option>`).join('')}</select></label>
    <div id="bt-scenes" class="views"></div>
    <div class="grid g2">
      <label>Người dẫn<select id="bt-c"><option value="">(không)</option>${chars.filter((c) => c.images.length).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
      <label>Sản phẩm<select id="bt-p"><option value="">(không)</option>${products.filter((p) => p.images.length).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
    </div>
    <label>Gửi kết quả vào bài (tùy chọn)<select id="bt-post"><option value="">(không thêm node Gửi vào bài)</option>${posts.map((p) => `<option value="${p.id}">${esc(p.code)} · ${esc(p.productName)}</option>`).join('')}</select></label>
    <p class="muted small">Mỗi cảnh tạo 3 node: <b>Cảnh mẫu</b> → <b>Tạo ảnh AI</b> (lấy dáng và góc máy của cảnh mẫu, nhưng là người dẫn và sản phẩm của bạn) → <b>Tạo video AI</b> (ảnh vừa tạo làm khung đầu, chuyển động theo mẫu). Chưa chạy gì cho tới khi bạn bấm ▶.</p>
    <div class="row mt"><div class="spacer"></div><button id="bt-x">Hủy</button><button class="primary" id="bt-go">Dựng sơ đồ</button></div>`, (d) => {
    const showScenes = () => {
      const t = TPLS.find((x) => x.id === $('#bt-t', d).value);
      $('#bt-scenes', d).innerHTML = t.recipe.scenes.map((sc, i) => `<label class="chk"><input type="checkbox" value="${i}" checked> ${esc(sceneLabel(sc, i))}</label>`).join('');
    };
    $('#bt-t', d).onchange = showScenes; showScenes();
    $('#bt-x', d).onclick = () => d.close();
    $('#bt-go', d).onclick = async () => {
      const t = TPLS.find((x) => x.id === $('#bt-t', d).value);
      const idxs = $$('#bt-scenes input:checked', d).map((i) => Number(i.value));
      if (!idxs.length) { toast('Chọn ít nhất một cảnh.', true); return; }
      const ch = chars.find((c) => c.id === $('#bt-c', d).value);
      const pr = products.find((p) => p.id === $('#bt-p', d).value);
      const postId = $('#bt-post', d).value;
      d.close();
      await placeTemplateNodes(t, idxs, ch, pr, postId);
    };
  });
}

async function placeTemplateNodes(t, idxs, ch, pr, postId) {
  // Đặt bên phải các node đang có
  const x0 = F.nodes.length ? Math.max(...F.nodes.map((n) => n.x)) + 360 : 40;
  const y0 = F.nodes.length ? Math.min(...F.nodes.map((n) => n.y)) : 40;
  const COL = 320;
  const mk = (type, x, y, data) => { const n = { id: uid(), type, x, y, data: { ...NODE_DEFAULTS[type](), ...data } }; F.nodes.push(n); return n; };
  const link = (a, ap, b, bp) => F.edges.push({ id: uid(), from: a.id, fromPort: ap, to: b.id, toPort: bp });
  const pickRef = (item) => { const ids = item.refIds?.length ? item.refIds : item.imageIds; return item.images.find((m) => m.id === ids?.[0]) || item.images[0]; };
  let chNode = null, prNode = null;
  if (ch) { const m = pickRef(ch); chNode = mk('image', x0, y0, { mediaId: m.id, url: m.url, label: ch.name }); }
  if (pr) { const m = pr.images[0]; prNode = mk('image', x0, y0 + 380, { mediaId: m.id, url: m.url, label: pr.name }); }
  const cx = x0 + (chNode || prNode ? COL : 0);
  const videos = [];
  let y = y0;
  for (const i of idxs) {
    const sc = t.recipe.scenes[i];
    let m = null;
    try { m = await api(`/api/templates/${t.id}/scene-media/${i}`, { method: 'POST' }); } catch (e) { toast(e.message, true); }
    const sn = mk('templateScene', cx, y, { templateId: t.id, sceneIndex: i, mediaId: m?.id || '', url: m?.url || '', layout: sc.layoutPrompt || '', motion: sc.motionPrompt || '' });
    const gi = mk('genImage', cx + COL, y, { prompt: [ch && 'The presenter is the person in the reference image.', pr && 'Show the product from the reference image clearly.'].filter(Boolean).join(' ') });
    const gv = mk('genVideo', cx + COL * 2 + 20, y, { mode: 'keyframe', seconds: veoSec(sc.end - sc.start) });
    link(sn, 'image', gi, 'layout');
    link(sn, 'layout', gi, 'prompt');
    if (chNode) link(chNode, 'image', gi, 'images');
    if (prNode) link(prNode, 'image', gi, 'images');
    link(gi, 'image', gv, 'keyframe');
    link(sn, 'motion', gv, 'prompt');
    videos.push(gv);
    // Đo chiều cao thật của node Cảnh mẫu để hàng sau không đè lên
    renderNodes();
    const h = Math.max(...[sn, gi, gv].map((n) => $(`.fl-node[data-id="${n.id}"]`)?.offsetHeight || 600));
    y += h + 40;
  }
  if (postId) {
    const pn = mk('post', cx + COL * 3 + 60, y0, { postId });
    for (const v of videos) link(v, 'video', pn, 'media');
  }
  renderNodes(); scheduleSave();
  setTimeout(fitView, 80);
  toast(`Đã dựng ${idxs.length} cảnh từ "${t.name}". Kiểm tra prompt từng node rồi bấm ▶ Chạy.`);
}

// ---------- Chạy ----------
function setStatus(nid, status, msg = '') {
  flowState[nid] = { status, msg };
  const el = $(`.fl-node[data-id="${nid}"]`);
  if (!el) return;
  el.classList.remove('running', 'done', 'error');
  if (status) el.classList.add(status);
  let s = $('.fl-status', el);
  if (!msg) { s?.remove(); } else {
    if (!s) { s = document.createElement('div'); el.appendChild(s); }
    s.className = 'fl-status' + (status === 'error' ? ' err' : '');
    s.textContent = msg;
  }
  $$('.fl-runbtn, [data-act="run"]', el).forEach((b) => (b.disabled = status === 'running'));
}

// Lấy giá trị đầu vào của node; node phía trước chưa có kết quả thì chạy nó trước
async function gatherInputs(n, visiting) {
  const t = NODE_TYPES[n.type];
  const vals = {};
  for (const p of t.inputs) {
    vals[p.id] = [];
    for (const e of edgesInto(n.id, p.id)) {
      const src = nodeById(e.from);
      if (!src) continue;
      let v = outputOf(src, e.fromPort);
      if (!v && NODE_TYPES[src.type].runnable) { await runNode(src.id, visiting); v = outputOf(src, e.fromPort); }
      if (v) vals[p.id].push(v);
    }
  }
  return vals;
}

async function runNode(nid, visiting = new Set()) {
  if (stopRequested) throw new Error('Đã dừng.');
  if (visiting.has(nid)) throw new Error('Sơ đồ bị nối vòng (node A → B → A). Xóa bớt một dây.');
  visiting.add(nid);
  const n = nodeById(nid);
  const ins = await gatherInputs(n, visiting);
  setStatus(nid, 'running', n.type === 'genVideo' ? 'Đang tạo video (1–5 phút)…' : 'Đang tạo ảnh…');
  const started = Date.now();
  try {
    let r;
    if (n.type === 'genImage') {
      r = await api('/api/flow-run', { method: 'POST', body: { type: 'genImage', params: n.data, inputs: { prompts: ins.prompt, images: ins.images.map((m) => m.id), layout: ins.layout.map((m) => m.id) } } });
      n.data.out = { id: r.media.id, url: r.media.url };
    } else if (n.type === 'genVideo') {
      r = await api('/api/flow-run', { method: 'POST', body: { type: 'genVideo', params: n.data, inputs: {
        prompts: ins.prompt, refs: ins.refs.map((m) => m.id), keyframe: ins.keyframe[0]?.id, lastFrame: ins.lastFrameIn[0]?.id,
      } } });
      n.data.out = { id: r.media.id, url: r.media.url, lastFrame: r.lastFrame ? { id: r.lastFrame.id, url: r.lastFrame.url } : null };
    }
    flowState[nid] = { status: 'done', msg: `Xong sau ${Math.round((Date.now() - started) / 1000)} giây` };
    scheduleSave();
    renderNodes();
  } catch (e) {
    setStatus(nid, 'error', e.message);
    throw e;
  } finally {
    visiting.delete(nid);
  }
}

const videoCost = (nodes) => nodes.filter((n) => n.type === 'genVideo').reduce((a, n) => a + settings.priceVideoPerSec * (Number(n.data.seconds) || 8), 0);

// Các node node cần chạy để có kết quả cho `nid` (gồm cả chính nó)
function pendingChain(nid, acc = new Map()) {
  const n = nodeById(nid);
  if (!n || acc.has(nid)) return acc;
  acc.set(nid, n);
  for (const e of edgesInto(nid)) {
    const src = nodeById(e.from);
    if (src && NODE_TYPES[src.type].runnable && !outputOf(src, e.fromPort)) pendingChain(src.id, acc);
  }
  return acc;
}

function setRunning(on) {
  $('#fl-run') && ($('#fl-run').disabled = on);
  $('#fl-stop') && ($('#fl-stop').disabled = !on);
}

async function runOne(nid) {
  const chain = [...pendingChain(nid).values()];
  const cost = videoCost(chain), imgs = chain.filter((n) => n.type === 'genImage').length;
  const what = [imgs && `${imgs} ảnh`, cost && `video ≈ ${usd(cost)} (${vnd(cost * settings.usdToVnd)})`].filter(Boolean).join(', ');
  if (chain.length > 1 && !confirm(`Node này cần chạy thêm ${chain.length - 1} node phía trước. Sẽ tạo: ${what}. Tiếp tục?`)) return;
  if (chain.length === 1 && cost && !confirm(`Tạo video ước tính ${usd(cost)} (≈ ${vnd(cost * settings.usdToVnd)}). Mất 1–5 phút. Tiếp tục?`)) return;
  stopRequested = false; setRunning(true);
  try { await runNode(nid); toast('Xong'); } catch (e) { if (e.message !== 'Đã dừng.') toast(e.message, true); } finally { setRunning(false); }
}

// Chạy mọi node AI chưa có kết quả, theo thứ tự trước → sau
async function runAll() {
  const todo = F.nodes.filter((n) => NODE_TYPES[n.type]?.runnable && !n.data.out);
  if (!todo.length) { toast('Mọi node đã có kết quả. Bấm ▶ trên từng node để tạo lại.'); return; }
  const cost = videoCost(todo), imgs = todo.filter((n) => n.type === 'genImage').length;
  if (!confirm(`Sẽ chạy ${todo.length} node chưa có kết quả: ${[imgs && `${imgs} ảnh (≈ ${usd(imgs * settings.priceImage)})`, cost && `${todo.length - imgs} video (≈ ${usd(cost)}, ${vnd(cost * settings.usdToVnd)})`].filter(Boolean).join(', ')}.\nNode video mất 1–5 phút mỗi cái. Tiếp tục?`)) return;
  stopRequested = false; setRunning(true);
  const order = todo.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  let ok = 0;
  try {
    for (const n of order) {
      if (stopRequested) break;
      if (n.data.out) { ok++; continue; } // đã chạy khi làm đầu vào cho node khác
      await runNode(n.id);
      ok++;
    }
    toast(stopRequested ? `Đã dừng. Xong ${ok}/${order.length} node.` : `Xong ${ok} node.`);
  } catch (e) {
    if (e.message !== 'Đã dừng.') toast(`Dừng ở một node bị lỗi (xong ${ok}/${order.length}): ${e.message}`, true);
  } finally { setRunning(false); stopRequested = false; }
}

// ---------- Gửi kết quả vào bài ----------
async function sendToPost(n) {
  if (!n.data.postId) { toast('Chọn bài trước.', true); return; }
  const items = edgesInto(n.id, 'media').map((e) => outputOf(nodeById(e.from), e.fromPort)).filter(Boolean);
  if (!items.length) { toast('Chưa có clip/ảnh nào. Nối node video hoặc ảnh vào và chạy trước.', true); return; }
  const p = await api('/api/posts/' + n.data.postId);
  const add = items.map((m) => m.id).filter((x) => !p.clips.includes(x));
  if (!add.length) { toast('Các clip này đã có trong bài.'); return; }
  await api('/api/posts/' + p.id, { method: 'PUT', body: { clips: [...p.clips, ...add] } });
  toast(`Đã thêm ${add.length} clip/ảnh vào bài ${p.code}. Mở bài để ghép video.`);
}

window.addEventListener('resize', () => { if (F && $('#fl-edges')) renderEdges(); });
