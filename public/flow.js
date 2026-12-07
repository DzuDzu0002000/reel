/* Sơ đồ dạng node: nối ảnh, prompt, tạo ảnh AI, tạo video AI và gửi kết quả vào bài đăng.
   Dùng chung các hàm $, $$, api, esc, toast, dialog, usd, vnd, settings của app.js. */
/* global $, $$, api, esc, toast, dialog, usd, vnd, settings, view, route */

// ---------- Định nghĩa các loại node ----------
const PORT_COLORS = { image: '#3b82f6', text: '#a855f7', video: '#10b981' };
const NODE_TYPES = {
  image: {
    title: 'Ảnh', icon: '🖼️', color: '#2563eb', width: 200,
    inputs: [],
    outputs: [{ id: 'image', type: 'image', label: 'ẢNH' }],
  },
  templateScene: {
    title: 'Cảnh mẫu', icon: '🎞️', color: '#0891b2', width: 240,
    inputs: [],
    outputs: [
      { id: 'image', type: 'image', label: 'ẢNH CẢNH' },
      { id: 'layout', type: 'text', label: 'BỐ CỤC' },
      { id: 'motion', type: 'text', label: 'CHUYỂN ĐỘNG' },
    ],
  },
  text: {
    title: 'Prompt', icon: '📝', color: '#7c3aed', width: 240,
    inputs: [],
    outputs: [{ id: 'text', type: 'text', label: 'PROMPT' }],
  },
  genImage: {
    title: 'Tạo ảnh AI', icon: '✨', color: '#e11d48', width: 250, runnable: true,
    inputs: [
      { id: 'prompt', type: 'text', label: 'PROMPT', multi: true },
      { id: 'images', type: 'image', label: 'ẢNH THAM CHIẾU', multi: true },
      { id: 'layout', type: 'image', label: 'BỐ CỤC (chỉ lấy dáng)' },
    ],
    outputs: [{ id: 'image', type: 'image', label: 'ẢNH' }],
  },
  genVideo: {
    title: 'Tạo video AI', icon: '🎬', color: '#ea580c', width: 270, runnable: true,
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
    title: 'Gửi vào bài', icon: '📤', color: '#059669', width: 220,
    inputs: [{ id: 'media', type: ['video', 'image'], label: 'CLIP / ẢNH', multi: true }],
    outputs: [],
  },
};
const NODE_DEFAULTS = {
  image: () => ({}),
  templateScene: () => ({ templateId: '', sceneIndex: 0, layout: '', motion: '' }),
  text: () => ({ text: '' }),
  genImage: () => ({ prompt: '', aspectRatio: '9:16', count: 1, style: 'normal', model: '' }),
  genVideo: () => ({ mode: 'ref', prompt: '', aspectRatio: '9:16', seconds: 8, model: '', resolution: '' }),
  post: () => ({ postId: '' }),
};
const accepts = (port, type) => (Array.isArray(port.type) ? port.type.includes(type) : port.type === type);
const uid = () => Math.random().toString(36).slice(2, 10);
const nodeTitle = (n) => n.data.title?.trim() || NODE_TYPES[n.type].title;

// ---------- Trạng thái trang ----------
let F = null;              // sơ đồ đang mở
let flowState = {};        // trạng thái chạy từng node: { [nodeId]: { status, msg } }
let stopRequested = false;
let running = false;
let saveTimer = null;
let TPLS = [];             // video mẫu đã phân tích
let sel = new Set();       // node đang chọn
let tool = 'select';       // 'select' | 'pan'
let LOGS = [];
let spaceDown = false;
const veoSec = (s) => (s <= 5 ? 4 : s <= 7 ? 6 : 8);
const sceneLabel = (sc, i) => `Cảnh ${i + 1} · ${(sc.end - sc.start).toFixed(1)}s · ${sc.purpose || ''}`;
const opts = () => (F.opts = { threads: 2, prefix: '', ...(F.opts || {}) });

function scheduleSave() {
  clearTimeout(saveTimer);
  $('#fl-saved') && ($('#fl-saved').textContent = 'Đang lưu…');
  saveTimer = setTimeout(async () => {
    if (!F) return;
    try {
      await api('/api/flows/' + F.id, { method: 'PUT', body: { name: F.name, nodes: F.nodes, edges: F.edges, view: F.view, opts: opts() } });
      $('#fl-saved') && ($('#fl-saved').textContent = 'Đã lưu');
    } catch (e) { toast('Không lưu được sơ đồ: ' + e.message, true); }
  }, 600);
}

function log(msg, level = 'info') {
  LOGS.push({ t: new Date().toLocaleTimeString('vi-VN'), msg, level });
  if (LOGS.length > 300) LOGS.shift();
  renderLogs();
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
  if (node.type === 'genImage') return d.outs?.[d.sel || 0] || d.out || null;
  if (node.type === 'genVideo') return portId === 'lastFrame' ? d.out?.lastFrame || null : d.out || null;
  return null;
}
const hasResult = (n) => (n.type === 'genImage' ? !!outputOf(n, 'image') : !!n.data.out);
const nodeById = (nid) => F.nodes.find((n) => n.id === nid);
const edgesInto = (nid, port) => F.edges.filter((e) => e.to === nid && (!port || e.toPort === port))
  .sort((a, b) => (nodeById(a.from)?.y || 0) - (nodeById(b.from)?.y || 0) || (nodeById(a.from)?.x || 0) - (nodeById(b.from)?.x || 0));
const upstreamRunnable = (nid) => edgesInto(nid).map((e) => nodeById(e.from)).filter((s) => s && NODE_TYPES[s.type].runnable);

// ---------- Trang ----------
async function flowsView(flowId) {
  const list = await api('/api/flows');
  if (!list.length) {
    view.innerHTML = `
      <h2>Sơ đồ</h2><p class="sub">Nối các bước bằng dây như sơ đồ: ảnh nhân vật / sản phẩm → prompt → tạo ảnh → tạo video → gửi vào bài.</p>
      <div class="card"><div class="empty">Chưa có sơ đồ nào.<br><br><button class="primary" id="fl-first">📚 Chọn mẫu sơ đồ có sẵn</button> <button id="fl-blank">Sơ đồ trống</button></div></div>`;
    $('#fl-first').onclick = () => templateGallery();
    $('#fl-blank').onclick = () => createFlow(true);
    return;
  }
  const fid = list.find((x) => x.id === flowId)?.id || list[0].id;
  F = await api('/api/flows/' + fid);
  TPLS = (await api('/api/templates')).filter((t) => t.recipe);
  F.view = F.view || { x: 0, y: 0, z: 1 };
  opts();
  flowState = {}; sel = new Set(); LOGS = [];
  view.innerHTML = `
    ${typeof setupBanner === 'function' ? setupBanner() : ''}
    <div class="fl-bar">
      <span class="fl-brand">🧩 SƠ ĐỒ</span>
      <select id="fl-pick" aria-label="Chọn sơ đồ">${list.map((x) => `<option value="${x.id}" ${x.id === F.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <input id="fl-name" value="${esc(F.name)}" aria-label="Tên sơ đồ" style="width:170px">
      <button class="small" id="fl-new" title="Tạo sơ đồ mới">+ Mới</button>
      <button class="small" id="fl-tpl" title="Các sơ đồ dựng sẵn">📚 Mẫu sơ đồ</button>
      <button class="small" id="fl-build" title="Tự tạo node cho từng cảnh của một video mẫu">🎞️ Dựng từ video mẫu</button>
      <button class="small danger" id="fl-del" title="Xóa sơ đồ này">Xóa</button>
      <span class="spacer"></span>
      <span id="fl-saved" class="muted small">Đã lưu</span>
      <button class="small" id="fl-logbtn" title="Nhật ký chạy">LOGS <b id="fl-logn"></b></button>
      <label class="fl-opt" title="Tiền tố đặt tên file khi tải / xuất kết quả">PREFIX<input id="fl-prefix" value="${esc(F.opts.prefix)}" placeholder="VD: AO01" maxlength="20"></label>
      <label class="fl-opt" title="Số node AI chạy cùng lúc">THREADS<select id="fl-threads">${[1, 2, 3, 4].map((v) => `<option ${v === Number(F.opts.threads) ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <button id="fl-run" class="fl-start" title="Chạy mọi node AI chưa có kết quả">▶ START</button>
      <button id="fl-stop" class="fl-stopbtn" disabled title="Dừng: không bắt đầu node mới">⏹ STOP</button>
    </div>
    <div class="fl-wrap">
      <div class="fl-canvas" id="fl-canvas" tabindex="0">
        <div class="fl-world" id="fl-world">
          <svg class="fl-edges" id="fl-edges"></svg>
          <div id="fl-nodes"></div>
        </div>
        <div class="fl-band" id="fl-band" hidden></div>
      </div>
      <div class="fl-rail">
        <button data-rail="add" title="Thêm node">＋</button>
        <div class="fl-railsep"></div>
        <button data-rail="select" title="Chọn (kéo nền để quét chọn nhiều node)">↖</button>
        <button data-rail="pan" title="Kéo khung (giữ phím Space cũng được)">✋</button>
        <div class="fl-railsep"></div>
        <button data-rail="import" title="Nhập sơ đồ từ file .json">⤒</button>
        <button data-rail="export" title="Xuất sơ đồ ra file .json">⤓</button>
        <button data-rail="clear" title="Xóa kết quả của node đang chọn (hoặc cả sơ đồ)">↺</button>
        <div class="fl-railsep"></div>
        <button data-rail="help" title="Hướng dẫn và phím tắt">ⓘ</button>
        <input type="file" id="fl-import" accept=".json,application/json" hidden>
      </div>
      <div class="fl-addmenu" id="fl-addmenu" hidden>
        ${Object.entries(NODE_TYPES).map(([k, t]) => `<button data-add="${k}"><span class="fl-dot" style="background:${t.color}"></span>${t.icon} ${t.title}</button>`).join('')}
      </div>
      <aside class="fl-side" id="fl-side" hidden></aside>
      <div class="fl-zoom">
        <button data-zoom="in" title="Phóng to">＋</button>
        <span id="fl-zl">100%</span>
        <button data-zoom="out" title="Thu nhỏ">－</button>
        <button data-zoom="fit" title="Vừa khung">⤢</button>
      </div>
      <div class="fl-assets" id="fl-assets"></div>
      <div class="fl-logs" id="fl-logs" hidden></div>
      ${settings.provider !== 'vertex' ? '<div class="fl-warn small">Node "Tạo video AI" cần Vertex AI (Cài đặt). Với API key AI Studio, Veo không chạy được.</div>' : ''}
    </div>`;

  $('#fl-pick').onchange = (e) => (location.hash = 'flows/' + e.target.value);
  $('#fl-name').oninput = (e) => { F.name = e.target.value; scheduleSave(); };
  $('#fl-new').onclick = () => dialog(`<h3>Sơ đồ mới</h3>
      <label>Tên<input id="nf-name" placeholder="VD: Review áo khoác"></label>
      <div class="row mt"><div class="spacer"></div><button id="nf-blank">Sơ đồ trống</button><button class="primary" id="nf-tpl">Chọn từ mẫu…</button></div>`, (d) => {
    $('#nf-blank', d).onclick = () => { d.close(); createFlow(true, $('#nf-name', d).value); };
    $('#nf-tpl', d).onclick = () => { const nm = $('#nf-name', d).value; d.close(); templateGallery(nm); };
  });
  $('#fl-del').onclick = async () => {
    if (!confirm(`Xóa sơ đồ "${F.name}"? Ảnh và video đã tạo vẫn còn trong thư mục data.`)) return;
    await api('/api/flows/' + F.id, { method: 'DELETE' }); F = null; location.hash = 'flows'; route();
  };
  $('#fl-tpl').onclick = () => templateGallery();
  $('#fl-build').onclick = () => buildFromTemplate();
  $('#fl-logbtn').onclick = () => { $('#fl-logs').hidden = !$('#fl-logs').hidden; renderLogs(); };
  $('#fl-prefix').oninput = (e) => { F.opts.prefix = e.target.value.replace(/[^\w-]/g, ''); scheduleSave(); renderAssets(); };
  $('#fl-threads').onchange = (e) => { F.opts.threads = Number(e.target.value); scheduleSave(); };
  $('#fl-run').onclick = runAll;
  $('#fl-stop').onclick = () => { stopRequested = true; log('Đã bấm STOP: không bắt đầu node mới, chờ các node đang chạy xong.', 'warn'); toast('Sẽ dừng sau khi các node đang chạy xong.'); };

  // Thanh dọc bên trái
  $$('[data-rail]').forEach((b) => (b.onclick = (e) => railAction(b.dataset.rail, e)));
  $$('[data-add]').forEach((b) => (b.onclick = () => { $('#fl-addmenu').hidden = true; addNode(b.dataset.add); }));
  $('#fl-import').onchange = (e) => importJson(e.target.files[0]);
  $$('[data-zoom]').forEach((b) => (b.onclick = () => (b.dataset.zoom === 'fit' ? fitView() : zoomBy(b.dataset.zoom === 'in' ? 1.2 : 1 / 1.2))));

  // Mở từ trang Video mẫu ("Dựng sơ đồ từ mẫu này")
  let pending = null;
  try { pending = sessionStorage.getItem('flowBuildTemplate'); sessionStorage.removeItem('flowBuildTemplate'); } catch { /* bỏ qua */ }
  if (pending) setTimeout(() => buildFromTemplate(pending === 'pick' ? undefined : pending), 50);

  setupCanvas();
  setTool(tool);
  renderNodes();
  renderAssets();
  renderLogs();
  if (!F.nodes.length) toast('Sơ đồ trống. Bấm ＋ ở thanh bên trái để thêm node, hoặc 📚 Mẫu sơ đồ.');
}
window.flowsView = flowsView;

async function createFlow(empty, name = '', content = null) {
  const f = await api('/api/flows', { method: 'POST', body: { empty: empty || !!content, name } });
  if (content) await api('/api/flows/' + f.id, { method: 'PUT', body: { nodes: content.nodes, edges: content.edges } });
  location.hash = 'flows/' + f.id;
  if (F?.id === f.id) route();
}

function railAction(act, e) {
  if (act === 'add') {
    const m = $('#fl-addmenu');
    m.hidden = !m.hidden;
    if (!m.hidden) m.style.top = (e.currentTarget.offsetTop) + 'px';
  } else if (act === 'select' || act === 'pan') setTool(act);
  else if (act === 'import') $('#fl-import').click();
  else if (act === 'export') exportJson();
  else if (act === 'clear') {
    const ids = sel.size ? [...sel] : F.nodes.map((n) => n.id);
    const targets = ids.map(nodeById).filter((n) => n && NODE_TYPES[n.type].runnable && hasResult(n));
    if (!targets.length) { toast('Không có kết quả nào để xóa.'); return; }
    if (!confirm(`Xóa kết quả của ${targets.length} node${sel.size ? ' đang chọn' : ' (cả sơ đồ)'}? File ảnh/video vẫn còn trong thư mục data.`)) return;
    clearResults(targets.map((n) => n.id));
  } else if (act === 'help') helpDialog();
}
function setTool(t) {
  tool = t;
  $$('[data-rail="select"], [data-rail="pan"]').forEach((b) => b.classList.toggle('on', b.dataset.rail === t));
  $('#fl-canvas')?.classList.toggle('pan-mode', t === 'pan');
}
function helpDialog() {
  dialog(`<h3>Cách dùng Sơ đồ</h3>
    <ul class="small" style="line-height:1.7;padding-left:18px">
      <li><b>＋</b> ở thanh trái để thêm node. Kéo từ chấm bên phải của node này sang chấm bên trái của node khác để nối dây. Bấm đúp vào dây để xóa.</li>
      <li>Bấm vào một node để mở bảng <b>Cài đặt node</b>: tên hiển thị, model, độ phân giải, tỉ lệ, chế độ video, thời lượng, prompt.</li>
      <li>Nút <b>Chạy ▾</b> trên node: chạy node này, chạy từ node này trở về sau, hoặc xóa kết quả.</li>
      <li><b>START</b> chạy mọi node AI chưa có kết quả. <b>THREADS</b> là số node chạy cùng lúc (node nào cần kết quả của node trước thì vẫn đợi). <b>STOP</b> không bắt đầu node mới.</li>
      <li><b>PREFIX</b> dùng để đặt tên file khi tải hoặc xuất kết quả: PREFIX_001.mp4, PREFIX_002.png…</li>
      <li>Node Tạo ảnh có kiểu <b>Storyboard 3×3</b>: một ảnh lưới 9 khung liên tiếp, nối vào REF ẢNH của node video để AI dựng video theo đúng trình tự.</li>
    </ul>
    <h4>Phím tắt</h4>
    <ul class="small" style="line-height:1.7;padding-left:18px">
      <li>Kéo nền: quét chọn nhiều node (chế độ ↖) hoặc kéo khung (chế độ ✋). Giữ <b>Space</b> + kéo để kéo khung.</li>
      <li><b>Shift + bấm</b>: chọn thêm node · <b>Ctrl + A</b>: chọn hết · <b>Ctrl + D</b>: nhân bản · <b>Delete</b>: xóa · <b>Esc</b>: bỏ chọn</li>
      <li>Lăn chuột để phóng to / thu nhỏ.</li>
    </ul>
    <div class="row mt"><div class="spacer"></div><button id="hp-x" class="primary">Đã hiểu</button></div>`, (d) => { $('#hp-x', d).onclick = () => d.close(); });
}

// ---------- Canvas: phóng to, di chuyển, quét chọn ----------
function applyView() {
  $('#fl-world').style.transform = `translate(${F.view.x}px, ${F.view.y}px) scale(${F.view.z})`;
  $('#fl-zl') && ($('#fl-zl').textContent = Math.round(F.view.z * 100) + '%');
}
function toWorld(clientX, clientY) {
  const r = $('#fl-canvas').getBoundingClientRect();
  return { x: (clientX - r.left - F.view.x) / F.view.z, y: (clientY - r.top - F.view.y) / F.view.z };
}
function zoomAt(mx, my, factor) {
  const z = Math.min(1.8, Math.max(0.2, F.view.z * factor));
  F.view.x = mx - ((mx - F.view.x) * z) / F.view.z;
  F.view.y = my - ((my - F.view.y) * z) / F.view.z;
  F.view.z = z;
  applyView(); scheduleSave();
}
function zoomBy(f) { const r = $('#fl-canvas').getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, f); }

function setupCanvas() {
  const canvas = $('#fl-canvas');
  applyView();
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.1 : 1 / 1.1);
  }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.target !== canvas && e.target.id !== 'fl-world' && e.target.id !== 'fl-edges') return;
    closeMenus();
    canvas.focus({ preventScroll: true });
    const sx = e.clientX, sy = e.clientY;
    if (tool === 'pan' || spaceDown || e.button === 1) {
      const ox = F.view.x, oy = F.view.y;
      canvas.classList.add('panning');
      const move = (ev) => { F.view.x = ox + ev.clientX - sx; F.view.y = oy + ev.clientY - sy; applyView(); };
      const up = () => { canvas.classList.remove('panning'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); scheduleSave(); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }
    // Quét chọn
    const r = canvas.getBoundingClientRect();
    const band = $('#fl-band');
    const keep = e.shiftKey ? new Set(sel) : new Set();
    let moved = false;
    const move = (ev) => {
      if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 4) return;
      moved = true;
      const x0 = Math.min(sx, ev.clientX) - r.left, y0 = Math.min(sy, ev.clientY) - r.top;
      const w = Math.abs(ev.clientX - sx), h = Math.abs(ev.clientY - sy);
      Object.assign(band.style, { left: x0 + 'px', top: y0 + 'px', width: w + 'px', height: h + 'px' });
      band.hidden = false;
      const a = toWorld(Math.min(sx, ev.clientX), Math.min(sy, ev.clientY)), b = toWorld(Math.max(sx, ev.clientX), Math.max(sy, ev.clientY));
      sel = new Set(keep);
      for (const el of $$('.fl-node')) {
        const n = nodeById(el.dataset.id);
        if (n.x < b.x && n.x + el.offsetWidth > a.x && n.y < b.y && n.y + el.offsetHeight > a.y) sel.add(n.id);
      }
      paintSelection(false);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      band.hidden = true;
      if (!moved) sel = keep;
      paintSelection();
    };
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
  const padL = 70, padR = 30, padT = 30, padB = 70;
  const z = Math.min(1.2, Math.max(0.2, Math.min((r.width - padL - padR) / (x1 - x0), (r.height - padT - padB) / (y1 - y0))));
  F.view = { z, x: padL + (r.width - padL - padR - (x1 - x0) * z) / 2 - x0 * z, y: padT + (r.height - padT - padB - (y1 - y0) * z) / 2 - y0 * z };
  applyView(); scheduleSave();
}

// Phím tắt (gắn một lần)
if (!window.__flKeys) {
  window.__flKeys = true;
  window.addEventListener('keydown', (e) => {
    if (!F || !$('#fl-canvas')) return;
    const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
    if (e.code === 'Space' && !typing) { spaceDown = true; $('#fl-canvas').classList.add('pan-mode'); e.preventDefault(); return; }
    if (typing || document.querySelector('dialog[open]')) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.key === 'Delete' || e.key === 'Backspace') { if (sel.size) { e.preventDefault(); removeNodes([...sel]); } }
    else if (ctrl && e.key.toLowerCase() === 'd') { if (sel.size) { e.preventDefault(); duplicateNodes([...sel]); } }
    else if (ctrl && e.key.toLowerCase() === 'a') { e.preventDefault(); sel = new Set(F.nodes.map((n) => n.id)); paintSelection(); }
    else if (e.key === 'Escape') { sel = new Set(); closeMenus(); paintSelection(); }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') { spaceDown = false; $('#fl-canvas')?.classList.toggle('pan-mode', tool === 'pan'); }
  });
  window.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('.fl-menu, [data-act="menu"]')) $$('.fl-menu').forEach((m) => (m.hidden = true));
    if (!e.target.closest?.('.fl-addmenu, [data-rail="add"]')) $('#fl-addmenu') && ($('#fl-addmenu').hidden = true);
  });
  window.addEventListener('resize', () => { if (F && $('#fl-edges')) renderEdges(); });
}
function closeMenus() { $$('.fl-menu').forEach((m) => (m.hidden = true)); $('#fl-addmenu') && ($('#fl-addmenu').hidden = true); }

// ---------- Node: thêm / xóa / nhân bản ----------
function addNode(type, at) {
  const r = $('#fl-canvas').getBoundingClientRect();
  const c = at || toWorld(r.left + r.width / 2, r.top + r.height / 3);
  const n = { id: uid(), type, x: Math.round(c.x - 120 + (Math.random() * 60 - 30)), y: Math.round(c.y - 60 + (Math.random() * 60 - 30)), data: NODE_DEFAULTS[type]() };
  F.nodes.push(n);
  sel = new Set([n.id]);
  renderNodes(); scheduleSave();
  return n;
}
function removeNodes(ids) {
  const s = new Set(ids);
  F.nodes = F.nodes.filter((n) => !s.has(n.id));
  F.edges = F.edges.filter((e) => !s.has(e.from) && !s.has(e.to));
  ids.forEach((i) => sel.delete(i));
  renderNodes(); renderAssets(); scheduleSave();
}
function duplicateNodes(ids) {
  const map = {};
  for (const nid of ids) {
    const n = nodeById(nid);
    if (!n) continue;
    const data = structuredClone(n.data);
    delete data.out; delete data.outs; delete data.sel;
    const copy = { id: uid(), type: n.type, x: n.x + 40, y: n.y + 40, data };
    map[nid] = copy.id;
    F.nodes.push(copy);
  }
  // Giữ dây nối giữa các node được nhân bản cùng nhau
  for (const e of F.edges.slice()) if (map[e.from] && map[e.to]) F.edges.push({ ...e, id: uid(), from: map[e.from], to: map[e.to] });
  sel = new Set(Object.values(map));
  renderNodes(); scheduleSave();
}
function clearResults(ids) {
  for (const nid of ids) {
    const n = nodeById(nid);
    if (!n) continue;
    delete n.data.out; delete n.data.outs; delete n.data.sel;
    delete flowState[nid];
  }
  renderNodes(); renderAssets(); scheduleSave();
}

// ---------- Vẽ node ----------
const portHtml = (n, p, dir) => {
  const color = PORT_COLORS[Array.isArray(p.type) ? p.type[0] : p.type];
  return `<div class="fl-port ${dir}" data-node="${n.id}" data-port="${p.id}" data-dir="${dir}" title="${esc(p.label)}">
    ${dir === 'out' ? `<span class="fl-plabel">${p.label}</span>` : ''}<i style="--pc:${color}"></i>${dir === 'in' ? `<span class="fl-plabel">${p.label}</span>` : ''}</div>`;
};
const imageCost = (n) => settings.priceImage * (Number(n.data.count) || 1);
const clipCost = (n) => settings.priceVideoPerSec * (Number(n.data.seconds) || 8);
function badge(n) {
  const d = n.data;
  if (n.type === 'genVideo') return [d.aspectRatio, `${d.seconds}s`, d.mode === 'keyframe' ? 'Khung' : 'Tham chiếu', d.resolution].filter(Boolean).join(' · ');
  if (n.type === 'genImage') return [d.aspectRatio, d.style === 'storyboard' ? 'Storyboard' : '', `${d.count || 1} ảnh`].filter(Boolean).join(' · ');
  return '';
}
// Ảnh nhỏ của các đầu vào đã nối (giống chip "Image 1, Image 2")
function inputChips(n) {
  const chips = [];
  for (const p of NODE_TYPES[n.type].inputs) {
    for (const e of edgesInto(n.id, p.id)) {
      const v = outputOf(nodeById(e.from), e.fromPort);
      if (v?.url) chips.push(`<span class="fl-chip" title="${esc(p.label)}"><img src="${esc(v.url)}" alt=""><b>${chips.length + 1}</b></span>`);
    }
  }
  return chips.length ? `<div class="fl-chips">${chips.join('')}</div>` : '';
}
function runButton(n) {
  const st = flowState[n.id] || {};
  const cost = n.type === 'genVideo' ? clipCost(n) : imageCost(n);
  const busy = st.status === 'running' || st.status === 'queued';
  return `<div class="fl-runwrap">
    <button class="fl-run ${n.type}" data-act="run" ${busy || running ? 'disabled' : ''}>▶ Chạy <span>≈ ${usd(cost)}</span></button><button class="fl-run ${n.type} caret" data-act="menu" title="Tùy chọn chạy">▾</button>
    <div class="fl-menu" hidden>
      <button data-act="run">▶ Chạy node này</button>
      <button data-act="runFrom">⏩ Chạy từ đây trở đi</button>
      <button data-act="clearOut" ${hasResult(n) ? '' : 'disabled'}>↺ Xóa kết quả</button>
    </div>
  </div>`;
}

function nodeBody(n) {
  const d = n.data;
  switch (n.type) {
    case 'image':
      return `${d.url ? `<img class="fl-prev" src="${esc(d.url)}" alt="">` : '<div class="fl-empty">Chưa chọn ảnh</div>'}
        <div class="row fl-btns"><button class="small" data-act="pick">Chọn ảnh</button><label class="btn small fl-up">Tải lên<input type="file" accept="image/*" data-act="upload" hidden></label></div>
        ${d.label ? `<div class="muted small fl-cap">${esc(d.label)}</div>` : ''}`;
    case 'templateScene': {
      const t = TPLS.find((x) => x.id === d.templateId);
      const sc = t?.recipe.scenes[d.sceneIndex];
      return `${d.url ? `<img class="fl-prev fl-scene-img" src="${esc(d.url)}" alt="">` : `<div class="fl-empty">${TPLS.length ? 'Chọn mẫu và cảnh' : 'Vào mục Video mẫu để tải và phân tích video'}</div>`}
        <select data-tpl aria-label="Video mẫu">${TPLS.length ? '<option value="">Chọn mẫu…</option>' : '<option value="">Chưa có mẫu đã phân tích</option>'}${TPLS.map((x) => `<option value="${x.id}" ${x.id === d.templateId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        ${t ? `<select data-scene aria-label="Cảnh">${t.recipe.scenes.map((c, i) => `<option value="${i}" ${i === Number(d.sceneIndex) ? 'selected' : ''}>${esc(sceneLabel(c, i))}</option>`).join('')}</select>` : ''}
        ${sc ? `<div class="muted small">${esc([sc.shot, sc.camera, sc.action].filter(Boolean).join(' · '))}</div>` : ''}`;
    }
    case 'text':
      return `<textarea data-f="text" rows="5" placeholder="Nhập prompt (tiếng Việt hoặc Anh). VD: cô gái cười, giơ tay chào camera, ánh sáng tự nhiên">${esc(d.text)}</textarea>`;
    case 'genImage': {
      const outs = d.outs || (d.out ? [d.out] : []);
      const cur = outputOf(n, 'image');
      return `<div class="fl-media ${d.aspectRatio === '16:9' ? 'wide' : ''}">
          ${cur ? `<a href="${esc(cur.url)}" target="_blank"><img src="${esc(cur.url)}" alt=""></a>` : `<div class="fl-ph">${d.style === 'storyboard' ? '▦ Storyboard 3×3' : '🖼️ Chưa có ảnh'}</div>`}
          <span class="fl-badge">${esc(badge(n))}</span>
        </div>
        ${outs.length > 1 ? `<div class="fl-outs">${outs.map((o, i) => `<button class="${i === (d.sel || 0) ? 'on' : ''}" data-out="${i}" title="Dùng ảnh ${i + 1} làm đầu ra"><img src="${esc(o.url)}" alt=""></button>`).join('')}</div>` : ''}
        ${inputChips(n)}
        <textarea data-f="prompt" rows="2" placeholder="Mô tả ảnh cần tạo (cộng thêm với node Prompt nối vào)">${esc(d.prompt)}</textarea>
        ${runButton(n)}`;
    }
    case 'genVideo':
      return `<div class="fl-media ${d.aspectRatio === '16:9' ? 'wide' : ''}">
          ${d.out ? `<video src="${esc(d.out.url)}" controls muted preload="metadata"></video>` : '<div class="fl-ph">🎬 Chưa có video</div>'}
          <span class="fl-badge">${esc(badge(n))}</span>
        </div>
        ${inputChips(n)}
        <textarea data-f="prompt" rows="2" placeholder="Nhập yêu cầu tạo video…">${esc(d.prompt)}</textarea>
        ${runButton(n)}`;
    case 'post':
      return `<select data-f="postId"><option value="">Chọn bài…</option></select>
        <button class="primary small" data-act="send">📤 Thêm vào bài</button>
        <div class="muted small">Clip/ảnh nối vào được thêm theo thứ tự từ trên xuống, trái sang phải.</div>`;
    default: return '';
  }
}

function nodeHtml(n) {
  const t = NODE_TYPES[n.type];
  if (!t) return '';
  const st = flowState[n.id] || {};
  return `<div class="fl-node ${st.status || ''} ${sel.has(n.id) ? 'sel' : ''}" data-id="${n.id}" style="left:${n.x}px;top:${n.y}px;width:${t.width}px;--nc:${t.color}">
    <div class="fl-head" data-drag>
      <span class="fl-dot" style="background:${t.color}"></span>
      <span class="fl-title" title="${esc(nodeTitle(n))}">${t.icon} ${esc(nodeTitle(n))}</span><span class="spacer"></span>
      <button class="fl-ic" data-act="dup" title="Nhân bản (Ctrl+D)">⧉</button>
      <button class="fl-ic" data-act="settings" title="Cài đặt node">⚙</button>
      <button class="fl-ic" data-act="del" title="Xóa node (Delete)">✕</button>
    </div>
    <div class="fl-ports-in">${t.inputs.map((p) => portHtml(n, p, 'in')).join('')}</div>
    <div class="fl-body">${nodeBody(n)}</div>
    <div class="fl-ports-out">${t.outputs.map((p) => portHtml(n, p, 'out')).join('')}</div>
    ${st.msg ? `<div class="fl-status ${st.status === 'error' ? 'err' : ''}">${esc(st.msg)}</div>` : ''}
  </div>`;
}

function renderNodes() {
  const host = $('#fl-nodes');
  if (!host) return;
  host.innerHTML = F.nodes.map(nodeHtml).join('');
  for (const el of $$('.fl-node', host)) bindNode(el);
  fillPostSelects();
  renderSide();
  requestAnimationFrame(renderEdges);
}
// Vẽ lại một node (không làm mất chữ đang gõ ở node khác)
function refreshNode(nid) {
  const n = nodeById(nid), el = $(`.fl-node[data-id="${nid}"]`);
  if (!n || !el) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = nodeHtml(n);
  const fresh = tmp.firstElementChild;
  el.replaceWith(fresh);
  bindNode(fresh);
  if (n.type === 'post') fillPostSelects();
  requestAnimationFrame(renderEdges);
}
function paintSelection(side = true) {
  $$('.fl-node').forEach((el) => el.classList.toggle('sel', sel.has(el.dataset.id)));
  if (side) renderSide();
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
  // Chọn node
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.fl-port')) return;
    e.stopPropagation();
    if (e.shiftKey) { sel.has(n.id) ? sel.delete(n.id) : sel.add(n.id); paintSelection(); }
    else if (!sel.has(n.id)) { sel = new Set([n.id]); paintSelection(); }
  });
  // Kéo node (kéo cả nhóm đang chọn)
  $('[data-drag]', el).addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const start = toWorld(e.clientX, e.clientY);
    const group = (sel.has(n.id) ? [...sel] : [n.id]).map(nodeById).filter(Boolean).map((m) => ({ m, ox: m.x, oy: m.y, el: $(`.fl-node[data-id="${m.id}"]`) }));
    group.forEach((g) => g.el?.classList.add('dragging'));
    const move = (ev) => {
      const p = toWorld(ev.clientX, ev.clientY);
      for (const g of group) { g.m.x = Math.round(g.ox + p.x - start.x); g.m.y = Math.round(g.oy + p.y - start.y); if (g.el) { g.el.style.left = g.m.x + 'px'; g.el.style.top = g.m.y + 'px'; } }
      renderEdges();
    };
    const up = () => { group.forEach((g) => g.el?.classList.remove('dragging')); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); scheduleSave(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
  // Ô nhập ngay trên node
  $$('[data-f]', el).forEach((f) => f.addEventListener(f.tagName === 'SELECT' ? 'change' : 'input', () => {
    n.data[f.dataset.f] = f.value;
    const twin = $(`#fl-side [data-sf="${f.dataset.f}"]`);
    if (twin && $('#fl-side').dataset.id === n.id) twin.value = f.value;
    scheduleSave();
  }));
  const tplSel = $('[data-tpl]', el), sceneSel = $('[data-scene]', el);
  if (tplSel) tplSel.onchange = () => setScene(n, tplSel.value, 0);
  if (sceneSel) sceneSel.onchange = () => setScene(n, n.data.templateId, Number(sceneSel.value));
  $$('[data-out]', el).forEach((b) => (b.onclick = () => { n.data.sel = Number(b.dataset.out); n.data.out = n.data.outs[n.data.sel]; refreshNode(n.id); refreshDownstream(n.id); scheduleSave(); }));
  $$('[data-act]', el).forEach((b) => {
    const act = b.dataset.act;
    if (act === 'upload') { b.onchange = () => uploadInto(n, b.files); return; }
    b.onclick = (e) => {
      e.stopPropagation();
      if (b.closest('.fl-menu')) b.closest('.fl-menu').hidden = true;
      ({
        del: () => removeNodes([n.id]),
        dup: () => duplicateNodes([n.id]),
        settings: () => { sel = new Set([n.id]); paintSelection(); },
        run: () => runOne(n.id),
        runFrom: () => runFrom(n.id),
        clearOut: () => clearResults([n.id]),
        menu: () => { const m = $('.fl-menu', el); const open = m.hidden; closeMenus(); m.hidden = !open; },
        pick: () => pickImage(n),
        send: () => sendToPost(n),
      })[act]?.();
    };
  });
  // Bắt đầu nối dây từ cổng ra
  $$('.fl-port.out', el).forEach((p) => p.addEventListener('pointerdown', (e) => startConnect(e, n, p.dataset.port)));
}
// Node phía sau hiển thị ảnh nhỏ của đầu vào → vẽ lại khi đầu vào đổi
function refreshDownstream(nid) {
  for (const e of F.edges) if (e.from === nid) refreshNode(e.to);
}

// ---------- Bảng Cài đặt node ----------
const seg = (key, items, cur) => `<div class="seg fl-seg">${items.map(([v, label]) => `<button type="button" data-sv="${key}" data-v="${esc(v)}" class="${String(v) === String(cur ?? '') ? 'on' : ''}">${label}</button>`).join('')}</div>`;
function renderSide() {
  const side = $('#fl-side');
  if (!side) return;
  const n = sel.size === 1 ? nodeById([...sel][0]) : null;
  if (!n) { side.hidden = true; side.dataset.id = ''; return; }
  const t = NODE_TYPES[n.type], d = n.data;
  let cfg = '';
  if (n.type === 'genImage') {
    cfg = `<h5>Cấu hình model</h5>
      <label>Mẫu AI<input data-sf="model" value="${esc(d.model || '')}" placeholder="${esc(settings.imageModel || 'mặc định trong Cài đặt')}" list="fl-imgmodels"></label>
      <datalist id="fl-imgmodels"><option value="gemini-2.5-flash-image"><option value="gemini-3.1-flash-image"><option value="gemini-3-pro-image-preview"></datalist>
      <h5>Định dạng &amp; chế độ</h5>
      <label>Kiểu ảnh</label>${seg('style', [['normal', 'Ảnh thường'], ['storyboard', '▦ Storyboard 3×3']], d.style || 'normal')}
      <label>Tỉ lệ</label>${seg('aspectRatio', [['9:16', '9:16'], ['4:5', '4:5'], ['1:1', '1:1'], ['16:9', '16:9']], d.aspectRatio)}
      <label>Số ảnh mỗi lần chạy</label>${seg('count', [[1, '1'], [2, '2'], [3, '3'], [4, '4']], d.count || 1)}
      <p class="muted small">Chi phí ước tính: ${usd(imageCost(n))} (${vnd(imageCost(n) * settings.usdToVnd)})</p>`;
  } else if (n.type === 'genVideo') {
    cfg = `<h5>Cấu hình model</h5>
      <label>Mẫu AI<input data-sf="model" value="${esc(d.model || '')}" placeholder="${esc(settings.videoModel || 'mặc định trong Cài đặt')}" list="fl-vidmodels"></label>
      <datalist id="fl-vidmodels"><option value="veo-3.1-fast-generate-preview"><option value="veo-3.1-generate-preview"><option value="veo-3.0-fast-generate-001"><option value="veo-2.0-generate-001"></datalist>
      <label>Độ phân giải</label>${seg('resolution', [['', 'Mặc định'], ['720p', '720p'], ['1080p', '1080p']], d.resolution || '')}
      <h5>Định dạng &amp; chế độ</h5>
      <label>Tỉ lệ khung</label>${seg('aspectRatio', [['9:16', '9:16 dọc'], ['16:9', '16:9 ngang']], d.aspectRatio)}
      <label>Chế độ video</label>${seg('mode', [['keyframe', '🎞️ Khung hình'], ['ref', '✨ Tham chiếu']], d.mode === 'keyframe' ? 'keyframe' : 'ref')}
      <p class="muted small">${d.mode === 'keyframe' ? 'Ảnh nối vào KHUNG ĐẦU (và KHUNG CUỐI nếu có) là khung hình của clip.' : 'Ảnh nối vào REF ẢNH (tối đa 3) là thành phần: nhân vật, sản phẩm, storyboard; AI tự dựng cảnh.'}</p>
      <label>Thời lượng: <b id="fl-secv">${d.seconds}s</b></label>
      <input type="range" min="4" max="8" step="2" data-sf="seconds" value="${Number(d.seconds) || 8}">
      <p class="muted small">Chi phí ước tính: ${usd(clipCost(n))} (${vnd(clipCost(n) * settings.usdToVnd)})</p>`;
  } else if (n.type === 'templateScene' && d.templateId) {
    cfg = `<h5>Prompt lấy từ cảnh mẫu</h5>
      <label>Bố cục (EN)<textarea data-sf="layout" rows="4">${esc(d.layout)}</textarea></label>
      <label>Chuyển động (EN)<textarea data-sf="motion" rows="4">${esc(d.motion)}</textarea></label>
      <button class="small" data-side="reset">↺ Lấy lại chữ gốc từ mẫu</button>`;
  } else if (n.type === 'image') {
    cfg = `<h5>Ảnh</h5>${d.url ? `<img class="fl-sideimg" src="${esc(d.url)}" alt="">` : ''}
      <div class="row"><button class="small" data-side="pick">Chọn ảnh…</button></div>`;
  }
  const promptKey = n.type === 'text' ? 'text' : (n.type === 'genImage' || n.type === 'genVideo') ? 'prompt' : null;
  side.dataset.id = n.id;
  side.hidden = false;
  side.innerHTML = `
    <div class="fl-sidehead"><b>CÀI ĐẶT NODE</b><span class="spacer"></span><button class="fl-ic" data-side="close" title="Đóng">✕</button></div>
    <div class="fl-sidebody">
      <h5>Danh tính</h5>
      <label>Tên hiển thị node<input data-sf="title" value="${esc(d.title || '')}" placeholder="${esc(t.title)}"></label>
      ${cfg}
      ${promptKey ? `<h5>Câu lệnh (prompt)</h5><textarea data-sf="${promptKey}" rows="7" placeholder="${n.type === 'genVideo' ? 'VD: Use #Image 1 strictly as a chronological storyboard…' : 'Nhập câu lệnh…'}">${esc(d[promptKey] || '')}</textarea>
        ${n.type !== 'text' ? '<p class="muted small">Được nối thêm với chữ của các node Prompt cắm vào cổng PROMPT.</p>' : ''}` : ''}
      <h5>Thông tin</h5>
      <div class="fl-kv"><span>Node ID</span><code>${esc(n.id)}</code></div>
      <div class="fl-kv"><span>Loại node</span><code>${esc(n.type)}</code></div>
      ${t.runnable ? `<div class="fl-kv"><span>Kết quả</span><span>${hasResult(n) ? '✅ Đã có' : '—'}</span></div>` : ''}
    </div>`;
  const textKeys = new Set(['title', 'model', 'prompt', 'text', 'layout', 'motion']);
  $$('[data-sf]', side).forEach((f) => f.addEventListener('input', () => {
    const k = f.dataset.sf;
    n.data[k] = k === 'seconds' ? Number(f.value) : f.value;
    if (k === 'seconds') { $('#fl-secv').textContent = f.value + 's'; refreshNode(n.id); }
    else if (k === 'title') { const el = $(`.fl-node[data-id="${n.id}"] .fl-title`); if (el) el.textContent = `${t.icon} ${nodeTitle(n)}`; }
    else if (textKeys.has(k)) { const twin = $(`.fl-node[data-id="${n.id}"] [data-f="${k}"]`); if (twin) twin.value = f.value; }
    scheduleSave();
  }));
  $$('[data-sv]', side).forEach((b) => (b.onclick = () => {
    const k = b.dataset.sv;
    n.data[k] = k === 'count' ? Number(b.dataset.v) : b.dataset.v;
    scheduleSave(); refreshNode(n.id); renderSide();
  }));
  $$('[data-side]', side).forEach((b) => (b.onclick = () => ({
    close: () => { sel = new Set(); paintSelection(); },
    reset: () => setScene(n, n.data.templateId, n.data.sceneIndex),
    pick: () => pickImage(n),
  })[b.dataset.side]?.()));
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
    const live = flowState[e.to]?.status === 'running' ? ' live' : '';
    return `<path class="fl-edge-hit" data-edge="${e.id}" d="${d}"></path><path class="fl-edge${live}" d="${d}" style="stroke:${color}"></path>`;
  }).join('') + '<path id="fl-temp" class="fl-edge temp" d=""></path>';
  $$('.fl-edge-hit', svg).forEach((p) => (p.ondblclick = () => {
    const e = F.edges.find((x) => x.id === p.dataset.edge);
    F.edges = F.edges.filter((x) => x.id !== p.dataset.edge);
    if (e) refreshNode(e.to); else renderEdges();
    scheduleSave();
  }));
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
    refreshNode(tn.id); scheduleSave();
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
  refreshNode(n.id); refreshDownstream(n.id); renderSide(); scheduleSave();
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
    $$('[data-mid]', d).forEach((b) => (b.onclick = () => {
      Object.assign(n.data, { mediaId: b.dataset.mid, url: b.dataset.url, label: b.dataset.label });
      d.close(); refreshNode(n.id); refreshDownstream(n.id); renderSide(); scheduleSave();
    }));
  });
}

// ---------- Cảnh mẫu ----------
async function setScene(n, templateId, idx) {
  const t = TPLS.find((x) => x.id === templateId);
  if (!t) { Object.assign(n.data, { templateId: '', sceneIndex: 0, mediaId: '', url: '', layout: '', motion: '' }); refreshNode(n.id); renderSide(); scheduleSave(); return; }
  const sc = t.recipe.scenes[idx] || t.recipe.scenes[0];
  const i = t.recipe.scenes.indexOf(sc);
  let m = null;
  try { m = await api(`/api/templates/${t.id}/scene-media/${i}`, { method: 'POST' }); } catch (e) { toast(e.message, true); }
  Object.assign(n.data, { templateId: t.id, sceneIndex: i, mediaId: m?.id || '', url: m?.url || '', layout: sc.layoutPrompt || '', motion: sc.motionPrompt || '', seconds: veoSec(sc.end - sc.start) });
  refreshNode(n.id); refreshDownstream(n.id); renderSide(); scheduleSave();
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
    <p class="muted small">Mỗi cảnh tạo 3 node: <b>Cảnh mẫu</b> → <b>Tạo ảnh AI</b> (lấy dáng và góc máy của cảnh mẫu, nhưng là người dẫn và sản phẩm của bạn) → <b>Tạo video AI</b> (ảnh vừa tạo làm khung đầu, chuyển động theo mẫu). Chưa chạy gì cho tới khi bạn bấm Chạy.</p>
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
  const COL = 310;
  const mk = (type, x, y, data) => { const n = { id: uid(), type, x, y, data: { ...NODE_DEFAULTS[type](), ...data } }; F.nodes.push(n); return n; };
  const link = (a, ap, b, bp) => F.edges.push({ id: uid(), from: a.id, fromPort: ap, to: b.id, toPort: bp });
  const pickRef = (item) => { const ids = item.refIds?.length ? item.refIds : item.imageIds; return item.images.find((m) => m.id === ids?.[0]) || item.images[0]; };
  let chNode = null, prNode = null;
  if (ch) { const m = pickRef(ch); chNode = mk('image', x0, y0, { mediaId: m.id, url: m.url, label: ch.name, title: ch.name }); }
  if (pr) { const m = pr.images[0]; prNode = mk('image', x0, y0 + 380, { mediaId: m.id, url: m.url, label: pr.name, title: pr.name }); }
  const cx = x0 + (chNode || prNode ? COL : 0);
  const videos = [];
  let y = y0;
  for (const i of idxs) {
    const sc = t.recipe.scenes[i];
    let m = null;
    try { m = await api(`/api/templates/${t.id}/scene-media/${i}`, { method: 'POST' }); } catch (e) { toast(e.message, true); }
    const sn = mk('templateScene', cx, y, { templateId: t.id, sceneIndex: i, mediaId: m?.id || '', url: m?.url || '', layout: sc.layoutPrompt || '', motion: sc.motionPrompt || '', title: `Cảnh ${i + 1}` });
    const gi = mk('genImage', cx + COL, y, { title: `Ảnh cảnh ${i + 1}`, prompt: [ch && 'The presenter is the person in the reference image.', pr && 'Show the product from the reference image clearly.'].filter(Boolean).join(' ') });
    const gv = mk('genVideo', cx + COL * 2 + 10, y, { title: `Video cảnh ${i + 1}`, mode: 'keyframe', seconds: veoSec(sc.end - sc.start) });
    link(sn, 'image', gi, 'layout');
    link(sn, 'layout', gi, 'prompt');
    if (chNode) link(chNode, 'image', gi, 'images');
    if (prNode) link(prNode, 'image', gi, 'images');
    link(gi, 'image', gv, 'keyframe');
    link(sn, 'motion', gv, 'prompt');
    videos.push(gv);
    // Đo chiều cao thật để hàng sau không đè lên
    renderNodes();
    const h = Math.max(...[sn, gi, gv].map((n) => $(`.fl-node[data-id="${n.id}"]`)?.offsetHeight || 600));
    y += h + 40;
  }
  if (postId) {
    const pn = mk('post', cx + COL * 3 + 50, y0, { postId });
    for (const v of videos) link(v, 'video', pn, 'media');
  }
  sel = new Set();
  renderNodes(); scheduleSave();
  setTimeout(fitView, 80);
  log(`Đã dựng ${idxs.length} cảnh từ video mẫu "${t.name}".`);
  toast(`Đã dựng ${idxs.length} cảnh từ "${t.name}". Kiểm tra prompt từng node rồi bấm START.`);
}

// ---------- Mẫu sơ đồ có sẵn ----------
const STORYBOARD_VIDEO_PROMPT = 'Use #Image 1 strictly as a chronological storyboard: follow the panels in order from top-left to bottom-right as one continuous shot sequence. Keep the same person, outfit, product and location as in the storyboard. Natural motion, realistic lighting, no text on screen.';
const FLOW_TEMPLATES = [
  {
    id: 'chain3', icon: '🎬', name: '1 ảnh → 3 video nối tiếp',
    desc: 'Một ảnh nhân vật làm tham chiếu cho 3 clip; khung cuối clip trước nối sang clip sau cho liền mạch.',
    build: (mk, link) => {
      const img = mk('image', 40, 40, { title: 'Nhân vật' });
      const p = mk('text', 40, 400, { title: 'Kịch bản chung', text: '' });
      const vs = [0, 1, 2].map((i) => mk('genVideo', 330 + i * 310, 40, { title: `Clip ${i + 1}`, mode: 'ref' }));
      vs.forEach((v, i) => { link(img, 'image', v, 'refs'); if (i) link(vs[i - 1], 'lastFrame', v, 'refs'); });
      link(p, 'text', vs[0], 'prompt');
    },
  },
  {
    id: 'storyboard', icon: '▦', name: 'Storyboard → Video',
    desc: 'Nhân vật + sản phẩm → 1 ảnh storyboard 3×3 (9 khung liên tiếp) → video dựng theo đúng trình tự storyboard.',
    build: (mk, link) => {
      const c = mk('image', 40, 40, { title: 'Nhân vật' });
      const pr = mk('image', 40, 380, { title: 'Sản phẩm' });
      const story = mk('text', 300, 40, { title: 'Câu chuyện', text: 'Cô gái mở hộp, lấy sản phẩm ra, dùng thử và cười hài lòng với camera.' });
      const sb = mk('genImage', 590, 40, { title: 'Storyboard', style: 'storyboard', aspectRatio: '9:16' });
      const v = mk('genVideo', 890, 40, { title: 'Video theo storyboard', mode: 'ref', prompt: STORYBOARD_VIDEO_PROMPT });
      link(c, 'image', sb, 'images'); link(pr, 'image', sb, 'images'); link(story, 'text', sb, 'prompt');
      link(sb, 'image', v, 'refs');
    },
  },
  {
    id: 'tryon', icon: '👗', name: 'Mặc thử / cầm sản phẩm → Video',
    desc: 'Ghép người mẫu với sản phẩm thành ảnh (tạo 2 phương án để chọn), rồi lấy ảnh làm khung đầu cho video.',
    build: (mk, link) => {
      const c = mk('image', 40, 40, { title: 'Người mẫu' });
      const pr = mk('image', 40, 380, { title: 'Sản phẩm' });
      const gi = mk('genImage', 300, 40, { title: 'Ảnh mặc thử', count: 2, prompt: 'The person from the reference is wearing / holding the product from the reference, full body, natural light, lifestyle photo.' });
      const v = mk('genVideo', 600, 40, { title: 'Video giới thiệu', mode: 'keyframe', prompt: 'She turns slowly to show the product, smiles at the camera, gentle handheld camera movement.' });
      link(c, 'image', gi, 'images'); link(pr, 'image', gi, 'images'); link(gi, 'image', v, 'keyframe');
    },
  },
  {
    id: 'angles', icon: '📸', name: 'Review sản phẩm 4 góc',
    desc: 'Một ảnh sản phẩm → 4 ảnh ở 4 bối cảnh khác nhau để làm slide / ảnh bìa.',
    build: (mk, link) => {
      const pr = mk('image', 40, 160, { title: 'Sản phẩm' });
      const shots = [
        ['Mặt trước', 'Clean studio product shot, front view, soft shadow, white background.'],
        ['Cầm trên tay', 'A hand holding the product close to the camera, shallow depth of field, cozy room.'],
        ['Chi tiết', 'Extreme close-up of the product texture and details, macro photography.'],
        ['Phong cách sống', 'The product placed in a stylish everyday scene, warm natural light, lifestyle photo.'],
      ];
      shots.forEach(([t, p], i) => { const g = mk('genImage', 300 + (i % 2) * 280, 20 + Math.floor(i / 2) * 420, { title: t, prompt: p, aspectRatio: '4:5' }); link(pr, 'image', g, 'images'); });
    },
  },
];
function templateGallery(name = '') {
  const inFlow = !!(F && $('#fl-canvas'));
  dialog(`<h3>📚 Mẫu sơ đồ có sẵn</h3>
    <div class="fl-gallery">
      ${FLOW_TEMPLATES.map((t) => `<button type="button" class="fl-gcard" data-g="${t.id}"><span class="fl-gic">${t.icon}</span><b>${esc(t.name)}</b><span class="muted small">${esc(t.desc)}</span></button>`).join('')}
      <button type="button" class="fl-gcard" data-g="video"><span class="fl-gic">🎞️</span><b>Theo video mẫu đã phân tích</b><span class="muted small">Mỗi cảnh của video mẫu thành một hàng: cảnh mẫu → ảnh → video.</span></button>
    </div>
    ${inFlow ? '<label class="chk mt"><input type="checkbox" id="tg-here"> Thêm vào sơ đồ đang mở (không tạo sơ đồ mới)</label>' : ''}
    <div class="row mt"><div class="spacer"></div><button id="tg-x">Đóng</button></div>`, (d) => {
    $('#tg-x', d).onclick = () => d.close();
    $$('[data-g]', d).forEach((b) => (b.onclick = async () => {
      const here = $('#tg-here', d)?.checked;
      d.close();
      if (b.dataset.g === 'video') {
        if (!inFlow || !here) { try { sessionStorage.setItem('flowBuildTemplate', 'pick'); } catch { /* bỏ qua */ } await createFlow(true, name || 'Theo video mẫu'); return; }
        buildFromTemplate(); return;
      }
      const tpl = FLOW_TEMPLATES.find((x) => x.id === b.dataset.g);
      const nodes = [], edges = [];
      const ox = here ? (F.nodes.length ? Math.max(...F.nodes.map((n) => n.x)) + 360 : 40) : 0;
      const oy = here ? (F.nodes.length ? Math.min(...F.nodes.map((n) => n.y)) : 40) : 0;
      const mk = (type, x, y, data = {}) => { const n = { id: uid(), type, x: x + ox, y: y + oy, data: { ...NODE_DEFAULTS[type](), ...data } }; nodes.push(n); return n; };
      const link = (a, ap, c, cp) => edges.push({ id: uid(), from: a.id, fromPort: ap, to: c.id, toPort: cp });
      tpl.build(mk, link);
      if (here) {
        F.nodes.push(...nodes); F.edges.push(...edges);
        sel = new Set(nodes.map((n) => n.id));
        renderNodes(); scheduleSave(); setTimeout(fitView, 80);
        log(`Đã thêm mẫu "${tpl.name}".`);
      } else {
        await createFlow(true, name || tpl.name, { nodes, edges });
      }
    }));
  });
}

// ---------- Nhập / xuất ----------
const fileSlug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'so-do';
function exportJson() {
  const data = { app: 'affiliate-studio-flow', version: 1, name: F.name, nodes: F.nodes, edges: F.edges, opts: F.opts };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = `${F.opts.prefix ? F.opts.prefix + '_' : ''}${fileSlug(F.name)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  log(`Đã xuất sơ đồ ra file ${a.download}.`);
}
async function importJson(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) throw new Error('File không phải sơ đồ (thiếu nodes / edges).');
    const nodes = data.nodes.filter((n) => NODE_TYPES[n.type]);
    const ids = new Set(nodes.map((n) => n.id));
    await createFlow(true, (data.name || file.name.replace(/\.json$/i, '')) + ' (nhập)', { nodes, edges: data.edges.filter((e) => ids.has(e.from) && ids.has(e.to)) });
    toast('Đã nhập sơ đồ thành sơ đồ mới.');
  } catch (e) { toast('Không nhập được: ' + e.message, true); }
  $('#fl-import') && ($('#fl-import').value = '');
}

// ---------- Danh sách kết quả ----------
function flowAssets() {
  const items = [];
  for (const n of F.nodes.slice().sort((a, b) => a.x - b.x || a.y - b.y)) {
    if (n.type === 'genImage') (n.data.outs || (n.data.out ? [n.data.out] : [])).forEach((o) => items.push({ ...o, kind: 'image', node: nodeTitle(n) }));
    if (n.type === 'genVideo' && n.data.out) items.push({ id: n.data.out.id, url: n.data.out.url, kind: 'video', node: nodeTitle(n) });
  }
  return items;
}
let assetsOpen = false;
function renderAssets() {
  const box = $('#fl-assets');
  if (!box) return;
  const items = flowAssets();
  const pre = F.opts.prefix || 'KQ';
  const ext = (u) => (u.match(/\.\w+$/) || ['.png'])[0];
  box.classList.toggle('open', assetsOpen);
  box.innerHTML = `<button class="fl-assethead" id="fl-assettoggle">📦 KẾT QUẢ <b>${items.length}</b><span class="spacer"></span>${assetsOpen ? '▾' : '▸'}</button>
    ${assetsOpen ? `<div class="fl-assetlist">${items.length ? items.map((it, i) => `<div class="fl-asset">
        <a href="${esc(it.url)}" target="_blank" title="${esc(it.node)}">${it.kind === 'video' ? `<video src="${esc(it.url)}" muted preload="metadata"></video><span class="fl-vtag">▶</span>` : `<img src="${esc(it.url)}" alt="" loading="lazy">`}</a>
        <div class="fl-assetmeta"><span title="${esc(it.node)}">${esc(pre)}_${String(i + 1).padStart(3, '0')}</span><a href="${esc(it.url)}" download="${esc(pre)}_${String(i + 1).padStart(3, '0')}${ext(it.url)}" title="Tải về">⬇</a></div>
      </div>`).join('') : '<div class="muted small" style="padding:10px">Chưa có kết quả. Chạy các node Tạo ảnh / Tạo video.</div>'}</div>
      ${items.length ? '<button class="small fl-exportall" id="fl-exportall">📁 Xuất tất cả ra thư mục</button>' : ''}` : ''}`;
  $('#fl-assettoggle').onclick = () => { assetsOpen = !assetsOpen; renderAssets(); };
  const ex = $('#fl-exportall');
  if (ex) ex.onclick = async () => {
    try {
      const r = await api(`/api/flows/${F.id}/export-assets`, { method: 'POST', body: { prefix: F.opts.prefix, items: items.map((it) => it.id) } });
      log(`Đã xuất ${r.count} file ra ${r.dir}`);
      toast(`Đã xuất ${r.count} file vào thư mục:\n${r.dir}`);
    } catch (e) { toast(e.message, true); }
  };
}

function renderLogs() {
  const box = $('#fl-logs');
  const errs = LOGS.filter((l) => l.level === 'error').length;
  $('#fl-logn') && ($('#fl-logn').textContent = errs ? `(${errs} lỗi)` : LOGS.length ? `(${LOGS.length})` : '');
  if (!box || box.hidden) return;
  box.innerHTML = `<div class="fl-sidehead"><b>NHẬT KÝ</b><span class="spacer"></span><button class="fl-ic" id="fl-logclear" title="Xóa nhật ký">🗑</button><button class="fl-ic" id="fl-logclose" title="Đóng">✕</button></div>
    <div class="fl-loglist">${LOGS.length ? LOGS.map((l) => `<div class="fl-log ${l.level}"><span>${esc(l.t)}</span>${esc(l.msg)}</div>`).join('') : '<div class="muted small">Chưa có gì. Bấm START hoặc Chạy trên một node.</div>'}</div>`;
  $('#fl-logclear').onclick = () => { LOGS = []; renderLogs(); };
  $('#fl-logclose').onclick = () => { box.hidden = true; };
  const list = $('.fl-loglist', box); list.scrollTop = list.scrollHeight;
}

// ---------- Chạy ----------
function setStatus(nid, status, msg = '') {
  flowState[nid] = { status, msg };
  refreshNode(nid);
}

// Chạy một node; mọi node phía trước đã có kết quả (bộ lập lịch lo việc đó)
async function execNode(nid) {
  const n = nodeById(nid);
  if (!n) throw new Error('Node đã bị xóa.');
  const t = NODE_TYPES[n.type];
  const ins = {};
  for (const p of t.inputs) ins[p.id] = edgesInto(n.id, p.id).map((e) => { const s = nodeById(e.from); return s ? outputOf(s, e.fromPort) : null; }).filter(Boolean);
  const label = `"${nodeTitle(n)}"`;
  setStatus(nid, 'running', n.type === 'genVideo' ? 'Đang tạo video (1–5 phút)…' : `Đang tạo ${n.data.count > 1 ? n.data.count + ' ảnh' : 'ảnh'}…`);
  log(`▶ Bắt đầu ${label}`);
  const started = Date.now();
  try {
    if (n.type === 'genImage') {
      const r = await api('/api/flow-run', { method: 'POST', body: { type: 'genImage', params: n.data, inputs: { prompts: ins.prompt, images: ins.images.map((m) => m.id), layout: ins.layout.map((m) => m.id) } } });
      const outs = (r.medias || [r.media]).map((m) => ({ id: m.id, url: m.url }));
      Object.assign(n.data, { outs, sel: 0, out: outs[0] });
    } else if (n.type === 'genVideo') {
      const r = await api('/api/flow-run', { method: 'POST', body: { type: 'genVideo', params: n.data, inputs: {
        prompts: ins.prompt, refs: ins.refs.map((m) => m.id), keyframe: ins.keyframe[0]?.id, lastFrame: ins.lastFrameIn[0]?.id,
      } } });
      n.data.out = { id: r.media.id, url: r.media.url, lastFrame: r.lastFrame ? { id: r.lastFrame.id, url: r.lastFrame.url } : null };
    }
    const secs = Math.round((Date.now() - started) / 1000);
    setStatus(nid, 'done', `Xong sau ${secs} giây`);
    log(`✓ Xong ${label} (${secs}s)`, 'ok');
    refreshDownstream(nid);
    renderAssets();
    if ($('#fl-side').dataset.id === nid) renderSide();
    scheduleSave();
  } catch (e) {
    setStatus(nid, 'error', e.message);
    log(`✗ Lỗi ở ${label}: ${e.message}`, 'error');
    throw e;
  }
}

function setRunning(on) {
  running = on;
  $('#fl-run') && ($('#fl-run').disabled = on);
  $('#fl-stop') && ($('#fl-stop').disabled = !on);
  $$('.fl-run').forEach((b) => (b.disabled = on));
}

// Bộ lập lịch: chạy các node trong `targets`, tối đa THREADS node cùng lúc, node sau đợi node trước
async function schedule(targetIds, what) {
  if (running) { toast('Sơ đồ đang chạy. Bấm STOP hoặc đợi xong.', true); return; }
  const set = new Set(targetIds);
  const addUp = (nid) => { for (const s of upstreamRunnable(nid)) if (!set.has(s.id) && !hasResult(s)) { set.add(s.id); addUp(s.id); } };
  [...set].forEach(addUp);
  // Kiểm tra nối vòng
  const seen = new Set(), stack = new Set();
  const cyc = (nid) => { if (stack.has(nid)) return true; if (seen.has(nid)) return false; seen.add(nid); stack.add(nid); const r = upstreamRunnable(nid).some((s) => set.has(s.id) && cyc(s.id)); stack.delete(nid); return r; };
  if ([...set].some(cyc)) { toast('Sơ đồ bị nối vòng (node A → B → A). Xóa bớt một dây.', true); return; }

  const nodes = [...set].map(nodeById);
  const imgs = nodes.filter((n) => n.type === 'genImage').reduce((a, n) => a + (Number(n.data.count) || 1), 0);
  const vids = nodes.filter((n) => n.type === 'genVideo');
  const cost = imgs * settings.priceImage + vids.reduce((a, n) => a + clipCost(n), 0);
  const threads = Number(F.opts.threads) || 1;
  const parts = [imgs && `${imgs} ảnh`, vids.length && `${vids.length} video`].filter(Boolean).join(' + ');
  if (!confirm(`${what}: ${nodes.length} node (${parts}).\nChi phí ước tính ≈ ${usd(cost)} (${vnd(cost * settings.usdToVnd)}). Chạy ${threads} node cùng lúc.${vids.length ? '\nMỗi video mất 1–5 phút.' : ''}\nTiếp tục?`)) return;

  stopRequested = false; setRunning(true);
  for (const nid of set) setStatus(nid, 'queued', 'Đang chờ…');
  log(`${what}: ${nodes.length} node, ${threads} luồng.`);
  const done = new Set(), failed = new Set(), active = new Set();
  await new Promise((resolve) => {
    const pump = () => {
      let changed = true;
      while (changed) {
        changed = false;
        for (const nid of set) {
          if (done.has(nid) || failed.has(nid) || active.has(nid)) continue;
          const deps = upstreamRunnable(nid).filter((s) => set.has(s.id)).map((s) => s.id);
          if (deps.some((d) => failed.has(d))) { failed.add(nid); setStatus(nid, 'error', 'Bỏ qua: node phía trước bị lỗi'); changed = true; continue; }
          if (stopRequested || active.size >= threads || !deps.every((d) => done.has(d))) continue;
          active.add(nid);
          execNode(nid).then(() => done.add(nid), () => failed.add(nid)).finally(() => { active.delete(nid); pump(); });
        }
      }
      if (!active.size) resolve();
    };
    pump();
  });
  for (const nid of set) if (flowState[nid]?.status === 'queued') setStatus(nid, '', '');
  setRunning(false);
  const msg = `${stopRequested ? 'Đã dừng. ' : ''}Xong ${done.size}/${set.size} node${failed.size ? `, ${failed.size} lỗi (xem LOGS)` : ''}.`;
  log(msg, failed.size ? 'error' : 'ok');
  toast(msg, !!failed.size);
  stopRequested = false;
  renderNodes();
}

const runOne = (nid) => schedule([nid], `Chạy "${nodeTitle(nodeById(nid))}"`);
function runFrom(nid) {
  const out = new Set([nid]);
  const walk = (id) => { for (const e of F.edges) if (e.from === id && !out.has(e.to)) { out.add(e.to); walk(e.to); } };
  walk(nid);
  const ids = [...out].filter((x) => NODE_TYPES[nodeById(x)?.type]?.runnable);
  schedule(ids, `Chạy từ "${nodeTitle(nodeById(nid))}" trở đi`);
}
function runAll() {
  const todo = F.nodes.filter((n) => NODE_TYPES[n.type]?.runnable && !hasResult(n)).map((n) => n.id);
  if (!todo.length) { toast('Mọi node đã có kết quả. Dùng Chạy ▾ trên từng node để tạo lại.'); return; }
  schedule(todo, 'START');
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
  log(`Đã thêm ${add.length} clip/ảnh vào bài ${p.code}.`, 'ok');
  toast(`Đã thêm ${add.length} clip/ảnh vào bài ${p.code}. Mở bài để ghép video.`);
}
