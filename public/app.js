/* global columnChart, barList */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vnd = (n) => Math.round(n || 0).toLocaleString('vi-VN') + 'đ';
const vndShort = (n) => (n >= 1e6 ? (n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + 'tr' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n)));
const usd = (n) => '$' + (n || 0).toFixed(2);
const STATUS = { draft: 'Nháp', ready: 'Sẵn sàng đăng', posted: 'Đã đăng' };
const FORMATS = { showcase: 'Giới thiệu nhanh', top: 'Món đồ đáng mua', howto: 'Hướng dẫn dùng', compare: 'Trước / sau' };
const FORMAT_NAMES = { ...FORMATS, template: 'Theo video mẫu' };

let settings = null;

async function api(url, opts = {}) {
  const o = { ...opts };
  if (o.body && !(o.body instanceof FormData)) { o.headers = { 'Content-Type': 'application/json' }; o.body = JSON.stringify(o.body); }
  const r = await fetch(url, o);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
function toast(msg, err = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), err ? 9000 : 3500);
}
async function busy(msg, fn) {
  const b = document.createElement('div');
  b.className = 'busy';
  b.innerHTML = `<div>⏳ ${esc(msg)}<div class="muted small mt">Đừng đóng trang này.</div></div>`;
  document.body.appendChild(b);
  try { return await fn(); } catch (e) { toast(e.message, true); throw e; } finally { b.remove(); }
}
const copy = async (text) => { await navigator.clipboard.writeText(text); toast('Đã sao chép'); };
function dialog(html, onMount) {
  const d = document.createElement('dialog');
  d.innerHTML = `<div class="dlg">${html}</div>`;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  onMount?.(d);
  d.showModal();
  return d;
}

// ---------- Router ----------
const routes = { dashboard, products, characters, templates, flows: (a) => window.flowsView(a), kits: (a) => window.kitsView(a), edits: (a) => window.editsView(a), studio: (a) => window.studioView(a), images, posts, post, orders, settingsView };
async function route() {
  const [name, arg] = (location.hash.slice(1) || 'dashboard').split('/');
  const key = name === 'settings' ? 'settingsView' : name;
  $$('nav.side a').forEach((a) => a.classList.toggle('active', a.dataset.view === (name === 'post' ? 'posts' : name)));
  view.classList.toggle('wide', name === 'flows');
  view.innerHTML = '<div class="empty">Đang tải…</div>';
  settings = await api('/api/settings');
  try { await (routes[key] || dashboard)(arg); } catch (e) { view.innerHTML = `<div class="card">Lỗi: ${esc(e.message)}</div>`; }
}
window.addEventListener('hashchange', route);
route();

function setupBanner() {
  const ok = settings.provider === 'vertex' ? !!settings.vertexProject : settings.apiKeySet;
  return ok ? '' : `<div class="banner">Chưa kết nối Gemini. Vào <a href="#settings">Cài đặt</a> để nhập API key (AI Studio) hoặc Project ID (Vertex AI).</div>`;
}

// ================= DASHBOARD =================
let dashDays = 30;
async function dashboard() {
  const d = await api('/api/dashboard?days=' + dashDays);
  const k = d.kpi, c = d.cost;
  const budgetPct = c.budgetUsd ? Math.min(100, (c.spentUsd / c.budgetUsd) * 100) : 0;
  view.innerHTML = `
    ${setupBanner()}
    <div class="row"><div><h2>Dashboard</h2><p class="sub">Hoa hồng tính từ báo cáo bạn nhập, khớp với bài qua mã sub_id (P0001…).</p></div>
      <div class="spacer"></div>
      <div class="seg">${[7, 30, 90].map((n) => `<button data-days="${n}" class="${n === dashDays ? 'on' : ''}">${n} ngày</button>`).join('')}</div>
    </div>
    <div class="grid g4">
      <div class="card kpi"><div class="label">Hoa hồng (${d.days} ngày)</div><div class="value">${vnd(k.commission)}</div><div class="note">${k.cancelled ? k.cancelled + ' đơn hủy đã loại' : 'đã loại đơn hủy'}</div></div>
      <div class="card kpi"><div class="label">Số đơn</div><div class="value">${k.orders.toLocaleString('vi-VN')}</div><div class="note">Giá trị đơn ${vnd(k.orderValue)}</div></div>
      <div class="card kpi"><div class="label">Bài đã đăng</div><div class="value">${k.postsPosted}</div><div class="note">${k.postsReady} sẵn sàng · ${k.postsDraft} nháp</div></div>
      <div class="card kpi"><div class="label">Hoa hồng TB / bài đã đăng</div><div class="value">${vnd(k.perPost)}</div><div class="note">${k.products} sản phẩm trong kho</div></div>
    </div>
    <div class="card mt">
      <h3>Hoa hồng theo ngày</h3>
      <div id="ch-daily"></div>
      <details class="table-view"><summary>Xem dạng bảng</summary>
        <table><tr><th>Ngày</th><th class="num">Đơn</th><th class="num">Hoa hồng</th></tr>
        ${d.daily.filter((x) => x.orders).reverse().map((x) => `<tr><td>${x.date}</td><td class="num">${x.orders}</td><td class="num">${vnd(x.commission)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Chưa có đơn</td></tr>'}
        </table></details>
      ${k.unmatched ? `<p class="muted small">${k.unmatched} đơn không khớp mã bài nào (sub_id trống hoặc sai). Khi tạo link affiliate, nhập Sub_id đúng mã bài.</p>` : ''}
    </div>
    <div class="grid g2 mt">
      <div class="card"><h3>Bài ra tiền nhiều nhất</h3><div id="ch-top"></div></div>
      <div class="card"><h3>Hoa hồng theo ngành hàng</h3><div id="ch-cat"></div></div>
    </div>
    <div class="grid g2 mt">
      <div class="card"><h3>Lịch đăng sắp tới</h3>
        ${d.schedule.length ? d.schedule.map((s) => `<div class="list-item"><div><b>${esc(s.code)}</b> · ${esc(s.product)}<div class="muted small">${esc(s.scheduledAt.replace('T', ' '))}</div></div><div class="spacer"></div><span class="pill ${s.status}">${STATUS[s.status]}</span><a class="btn" href="#post/${s.id}">Mở</a></div>`).join('') : '<div class="empty">Chưa hẹn lịch bài nào. Mở một bài và đặt "Lịch đăng".</div>'}
      </div>
      <div class="card"><h3>Chi phí AI (ước tính)</h3>
        <div class="row"><div class="kpi"><div class="label">Đã dùng</div><div class="value">${usd(c.spentUsd)}</div><div class="note">≈ ${vnd(c.spentUsd * c.usdToVnd)} · ${d.days} ngày qua: ${usd(c.spentRange)}</div></div>
          <div class="spacer"></div>
          <div class="kpi" style="text-align:right"><div class="label">Credit còn lại</div><div class="value">${usd(Math.max(0, c.budgetUsd - c.spentUsd))}</div><div class="note">${c.creditDaysLeft == null ? 'Nhập ngày bắt đầu credit trong Cài đặt' : c.creditDaysLeft > 0 ? 'Hết hạn sau ' + c.creditDaysLeft + ' ngày' : 'Credit đã hết hạn'}</div></div>
        </div>
        <div class="meter mt" role="meter" aria-valuenow="${budgetPct.toFixed(0)}" aria-valuemin="0" aria-valuemax="100" aria-label="Đã dùng ${budgetPct.toFixed(0)}% credit"><i style="width:${budgetPct}%"></i></div>
        <div class="muted small mt">Đã dùng ${budgetPct.toFixed(1)}% của ${usd(c.budgetUsd)}. Đây là ước tính theo bảng giá trong Cài đặt; số thật xem ở Google Cloud Billing.</div>
        <div id="ch-cost" class="mt"></div>
      </div>
    </div>`;
  $$('.seg button').forEach((b) => (b.onclick = () => { dashDays = Number(b.dataset.days); dashboard(); }));
  columnChart($('#ch-daily'), d.daily.map((x) => ({
    label: x.date, short: x.date.slice(8) + '/' + x.date.slice(5, 7), value: x.commission,
    tip: `${x.date}<br><b>${vnd(x.commission)}</b> · ${x.orders} đơn`,
  })), { fmt: vnd, axisFmt: vndShort, title: 'Hoa hồng theo ngày' });
  barList($('#ch-top'), d.topPosts.map((p) => ({ label: `${p.code} · ${p.product}`, value: p.commission, tip: `${esc(p.code)} · ${esc(p.product)}<br><b>${vnd(p.commission)}</b> · ${p.orders} đơn` })), { fmt: vnd, empty: 'Chưa có đơn khớp với bài nào. Nhập báo cáo ở mục Báo cáo hoa hồng.' });
  barList($('#ch-cat'), d.byCategory.map((c2) => ({ label: c2.name, value: c2.commission })), { fmt: vnd, empty: 'Chưa có dữ liệu.' });
  const KIND = { text: 'Kịch bản', image: 'Ảnh', tts: 'Giọng đọc', video: 'Video Veo' };
  barList($('#ch-cost'), Object.entries(c.byKind).map(([kk, v]) => ({ label: KIND[kk] || kk, value: v })).sort((a, b) => b.value - a.value), { fmt: usd, empty: 'Chưa dùng API lần nào.' });
}

// ================= SẢN PHẨM =================
async function products() {
  const list = await api('/api/products');
  view.innerHTML = `
    ${setupBanner()}
    <div class="row"><div><h2>Sản phẩm</h2><p class="sub">Kho sản phẩm affiliate. Mỗi sản phẩm cần ít nhất 1 ảnh gốc rõ nét để AI giữ đúng hình dạng.</p></div><div class="spacer"></div><button class="primary" id="add">+ Thêm sản phẩm</button></div>
    <div class="card">${list.length ? list.map((p) => `
      <div class="list-item">
        ${p.images[0] ? `<img src="${p.images[0].url}" alt="">` : '<img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">'}
        <div style="min-width:0"><b>${esc(p.name)}</b> <span class="muted small">${esc(p.category)}</span>
          <div class="muted small">${p.price ? vnd(p.price) : '—'} · hoa hồng ${p.commissionPct || 0}% ≈ ${vnd((p.price * p.commissionPct) / 100)}/đơn · ${p.images.length} ảnh · ${p.postCount} bài</div>
          ${p.affiliateLink ? '' : '<div class="small" style="color:var(--warn)">Chưa có link affiliate</div>'}
        </div>
        <div class="spacer"></div>
        <a class="btn" href="#images/${p.id}">Tạo ảnh</a>
        <button data-newpost="${p.id}" class="primary">Tạo bài</button>
        <button data-edit="${p.id}">Sửa</button>
      </div>`).join('') : '<div class="empty">Chưa có sản phẩm. Bấm "Thêm sản phẩm".</div>'}</div>`;
  $('#add').onclick = () => productForm();
  $$('[data-edit]').forEach((b) => (b.onclick = () => productForm(list.find((p) => p.id === b.dataset.edit))));
  $$('[data-newpost]').forEach((b) => (b.onclick = () => newPostDialog(b.dataset.newpost)));
}

function productForm(p) {
  const d = dialog(`
    <h3>${p ? 'Sửa sản phẩm' : 'Thêm sản phẩm'}</h3>
    <form id="pf">
      <label>Tên sản phẩm *<input name="name" required value="${esc(p?.name)}"></label>
      <div class="grid g2">
        <label>Ngành hàng<input name="category" list="cats" value="${esc(p?.category)}" placeholder="Đồ gia dụng, Mẹ & bé…"></label>
        <label>Giá (đ)<input name="price" type="number" value="${p?.price || ''}"></label>
        <label>Hoa hồng (%)<input name="commissionPct" type="number" step="0.1" value="${p?.commissionPct || ''}"></label>
        <label>Link sản phẩm Shopee<input name="shopeeUrl" value="${esc(p?.shopeeUrl)}"></label>
      </div>
      <datalist id="cats"><option>Đồ gia dụng</option><option>Nhà bếp</option><option>Mẹ & bé</option><option>Phụ kiện điện thoại</option><option>Thời trang</option><option>Thú cưng</option></datalist>
      <label>Link affiliate mặc định<input name="affiliateLink" value="${esc(p?.affiliateLink)}" placeholder="https://s.shopee.vn/…"></label>
      <label>Đặc điểm nổi bật (AI dùng để viết kịch bản)<textarea name="notes" placeholder="Chất liệu, kích thước, điểm khác biệt, ai nên dùng…">${esc(p?.notes)}</textarea></label>
      ${p ? `<div class="thumbs">${p.images.map((m) => `<div class="thumb"><img src="${m.url}"><button type="button" class="x" data-rmimg="${m.id}">✕</button></div>`).join('')}</div>` : ''}
      <label class="mt">${p ? 'Thêm ảnh gốc' : 'Ảnh gốc sản phẩm'} (chụp hoặc tải từ trang Shopee)<input name="images" type="file" accept="image/*" multiple></label>
      <div class="row mt">${p ? '<button type="button" class="danger" id="del">Xóa</button>' : ''}<div class="spacer"></div><button type="button" id="cancel">Hủy</button><button class="primary">Lưu</button></div>
    </form>`);
  $('#cancel', d).onclick = () => d.close();
  $$('[data-rmimg]', d).forEach((b) => (b.onclick = async () => { await api('/api/products/' + p.id, { method: 'PUT', body: { imageIds: p.imageIds.filter((x) => x !== b.dataset.rmimg) } }); b.parentElement.remove(); }));
  if (p) $('#del', d).onclick = async () => { if (!confirm('Xóa sản phẩm này?')) return; try { await api('/api/products/' + p.id, { method: 'DELETE' }); d.close(); route(); } catch (e) { toast(e.message, true); } };
  $('#pf', d).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      if (p) {
        const body = Object.fromEntries([...fd].filter(([k]) => k !== 'images'));
        await api('/api/products/' + p.id, { method: 'PUT', body });
        const files = fd.getAll('images').filter((f) => f.size);
        if (files.length) { const f2 = new FormData(); files.forEach((f) => f2.append('images', f)); await api(`/api/products/${p.id}/images`, { method: 'POST', body: f2 }); }
      } else await api('/api/products', { method: 'POST', body: fd });
      d.close(); toast('Đã lưu'); route();
    } catch (err) { toast(err.message, true); }
  };
}

// ================= NHÂN VẬT =================
const charOptions = (chars, selected) => `<option value="">(không dùng nhân vật)</option>${chars.map((c) => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''} ${c.images.length ? '' : 'disabled'}>${esc(c.name)}${c.images.length ? '' : ' (chưa có ảnh)'}</option>`).join('')}`;

async function characters(charId) {
  const [list, views] = await Promise.all([api('/api/characters'), api('/api/character-views')]);
  const c = list.find((x) => x.id === charId) || list[0];
  view.innerHTML = `
    ${setupBanner()}
    <div class="row"><div><h2>Nhân vật</h2><p class="sub">Người dẫn cố định cho video. Ảnh nhân vật được gửi kèm ảnh sản phẩm khi tạo ảnh khung, để mọi cảnh giữ cùng một khuôn mặt.</p></div><div class="spacer"></div><button class="primary" id="add">+ Thêm nhân vật</button></div>
    ${list.length ? `<div class="grid char-layout">
      <div class="card">${list.map((x) => `
        <a class="list-item char-item ${x.id === c.id ? 'on' : ''}" href="#characters/${x.id}">
          ${x.images[0] ? `<img src="${x.images[0].url}" alt="">` : '<img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">'}
          <div style="min-width:0"><b>${esc(x.name)}</b><div class="muted small">${x.images.length} ảnh · ${x.postCount} bài</div></div>
        </a>`).join('')}</div>
      <div>
        <div class="card">
          <div class="row"><h3 style="margin:0">${esc(c.name)}</h3><div class="spacer"></div><button id="edit">Sửa</button></div>
          <p class="muted small">${esc(c.description) || 'Chưa có mô tả.'}</p>
          <h3 class="mt">Ảnh (${c.images.length})</h3>
          <p class="muted small">Bấm ☆ để chọn ảnh làm tham chiếu (tối đa 3). Chưa chọn ảnh nào thì tool tự dùng 3 ảnh đầu (★ mờ). Bảng nhân vật tổng hợp thường giữ mặt tốt nhất.</p>
          <div class="thumbs">${c.images.map((m) => {
            const picked = c.refIds?.includes(m.id);
            const auto = !c.refIds?.length && c.imageIds.slice(0, 3).includes(m.id);
            return `<div class="thumb big ${picked ? 'ref' : auto ? 'ref auto' : ''}"><a href="${m.url}" target="_blank"><img src="${m.url}" loading="lazy"></a>
              <span class="tag">${m.view ? esc(views[m.view]?.label || m.view) : m.source === 'ai' ? 'AI' : 'Gốc'}</span>
              <button class="star" data-ref="${m.id}" title="${picked ? 'Bỏ khỏi tham chiếu' : auto ? 'Đang được dùng tự động. Bấm để chỉ chọn ảnh này' : 'Dùng làm tham chiếu'}" aria-pressed="${!!picked}">${picked || auto ? '★' : '☆'}</button>
              <button class="x" data-del="${m.id}">✕</button></div>`;
          }).join('') || '<div class="empty">Chưa có ảnh. Tải ảnh lên, hoặc tạo chân dung từ mô tả ở bên dưới.</div>'}</div>
          <label class="mt">Tải thêm ảnh nhân vật<input type="file" id="up" accept="image/*" multiple></label>
        </div>
        <div class="card mt"><h3>Tạo bộ ảnh nhiều góc bằng AI</h3>
          <p class="muted small">Mỗi góc là 1 ảnh, ước tính ${usd(settings.priceImage)}/ảnh. AI dùng ảnh tham chiếu ★ ở trên để giữ khuôn mặt.</p>
          <div class="views">${Object.entries(views).map(([k, v]) => `<label class="chk"><input type="checkbox" value="${k}" ${!c.images.length ? (k === 'portrait' ? 'checked' : 'disabled') : (k === 'sheet' || k === 'face' ? 'checked' : '')}> ${esc(v.label)} <span class="muted">${v.aspectRatio}</span></label>`).join('')}</div>
          <label>Yêu cầu thêm (tùy chọn)<input id="g-extra" placeholder="VD: mặc áo sơ mi trắng, tóc buộc gọn"></label>
          <button class="primary" id="gen">✨ Tạo ảnh đã chọn</button>
        </div>
      </div>
    </div>` : '<div class="card"><div class="empty">Chưa có nhân vật. Bấm "Thêm nhân vật", tải ảnh chân dung của bạn (hoặc người đã đồng ý), hoặc chỉ nhập mô tả để AI tạo người mẫu ảo.</div></div>'}`;
  $('#add').onclick = () => characterForm();
  if (!c) return;
  const reload = () => characters(c.id);
  $('#edit').onclick = () => characterForm(c);
  $('#up').onchange = (e) => busy('Đang tải ảnh…', async () => { const fd = new FormData(); [...e.target.files].forEach((f) => fd.append('images', f)); await api(`/api/characters/${c.id}/images`, { method: 'POST', body: fd }); reload(); });
  $$('[data-del]').forEach((b) => (b.onclick = async () => { if (confirm('Xóa ảnh này?')) { await api('/api/media/' + b.dataset.del, { method: 'DELETE' }); reload(); } }));
  $$('[data-ref]').forEach((b) => (b.onclick = async () => {
    const cur = c.refIds || [];
    const id = b.dataset.ref;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    if (next.length > 3) { toast('Tối đa 3 ảnh tham chiếu. Bỏ bớt một ảnh ★ trước.', true); return; }
    await api('/api/characters/' + c.id, { method: 'PUT', body: { refIds: next } }); reload();
  }));
  $('#gen').onclick = () => {
    const picked = $$('.views input:checked').map((i) => i.value);
    if (!picked.length) { toast('Chọn ít nhất một góc ảnh.', true); return; }
    busy(`Đang tạo ${picked.length} ảnh nhân vật…`, async () => {
      await api(`/api/characters/${c.id}/generate`, { method: 'POST', body: { views: picked, extra: $('#g-extra').value } });
      toast('Đã tạo ảnh'); reload();
    });
  };
}

function characterForm(c) {
  const d = dialog(`
    <h3>${c ? 'Sửa nhân vật' : 'Thêm nhân vật'}</h3>
    <form id="cf">
      <label>Tên nhân vật *<input name="name" required value="${esc(c?.name)}" placeholder="VD: Linh, người mẫu ảo"></label>
      <label>Mô tả (AI dùng khi tạo chân dung và viết kịch bản)<textarea name="description" placeholder="Nữ, khoảng 25 tuổi, tóc nâu dài gợn sóng, phong cách nhẹ nhàng, hay mặc cardigan">${esc(c?.description)}</textarea></label>
      ${c ? '' : '<label>Ảnh chân dung (tùy chọn, rõ mặt, đủ sáng)<input name="images" type="file" accept="image/*" multiple></label>'}
      <p class="muted small">Chỉ dùng ảnh của chính bạn hoặc người đã đồng ý. Video có người mẫu AI cần bật nhãn "Thông tin AI" khi đăng.</p>
      <div class="row mt">${c ? '<button type="button" class="danger" id="del">Xóa nhân vật</button>' : ''}<div class="spacer"></div><button type="button" id="cancel">Hủy</button><button class="primary">Lưu</button></div>
    </form>`);
  $('#cancel', d).onclick = () => d.close();
  if (c) $('#del', d).onclick = async () => {
    if (!confirm(`Xóa nhân vật "${c.name}"? Các bài đang dùng sẽ thành "không dùng nhân vật". Ảnh đã tạo vẫn còn trong thư mục data.`)) return;
    try { await api('/api/characters/' + c.id, { method: 'DELETE' }); d.close(); location.hash = 'characters'; route(); } catch (e) { toast(e.message, true); }
  };
  $('#cf', d).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const r = c ? await api('/api/characters/' + c.id, { method: 'PUT', body: { name: fd.get('name'), description: fd.get('description') } })
        : await api('/api/characters', { method: 'POST', body: fd });
      d.close(); toast('Đã lưu');
      if (location.hash === '#characters/' + r.id) route(); else location.hash = 'characters/' + r.id;
    } catch (err) { toast(err.message, true); }
  };
}

// ================= VIDEO MẪU =================
const fmtSec = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const RECIPE_FIELDS = { summary: 'Tóm tắt', hookStyle: 'Kiểu mở đầu', pacing: 'Nhịp dựng', voiceStyle: 'Giọng / lời', musicMood: 'Nhạc nền', textOverlay: 'Chữ trên màn hình', setting: 'Bối cảnh', presenterRole: 'Người dẫn làm gì' };
const SCENE_FIELDS = { purpose: 'Vai trò', shot: 'Cỡ cảnh', camera: 'Máy quay', action: 'Hành động', setting: 'Bối cảnh', onScreenText: 'Chữ trên màn hình', voiceover: 'Ý lời nói gốc' };

async function templates(tplId) {
  const list = await api('/api/templates');
  const t = list.find((x) => x.id === tplId) || list[0];
  const r = t?.recipe;
  view.innerHTML = `
    ${setupBanner()}
    <div class="row"><div><h2>Video mẫu</h2><p class="sub">Tải video bạn thích lên. Gemini xem và rút ra công thức (cảnh, góc máy, nhịp, kiểu mở đầu), rồi tool làm lại với sản phẩm và người dẫn của bạn.</p></div><div class="spacer"></div><button class="primary" id="add">+ Thêm video mẫu</button></div>
    ${list.length ? `<div class="grid char-layout">
      <div class="card">${list.map((x) => `
        <a class="list-item char-item ${x.id === t.id ? 'on' : ''}" href="#templates/${x.id}">
          ${x.coverUrl ? `<img src="${x.coverUrl}" alt="">` : '<img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">'}
          <div style="min-width:0"><b>${esc(x.name)}</b><div class="muted small">${fmtSec(x.duration || 0)} · ${x.recipe ? x.recipe.scenes.length + ' cảnh' : '<span style="color:var(--warn)">chưa phân tích</span>'} · ${x.postCount} bài</div></div>
        </a>`).join('')}</div>
      <div>
        <div class="card">
          <div class="row"><h3 style="margin:0">${esc(t.name)}</h3><div class="spacer"></div>
            <button id="t-analyze">${r ? '🔄 Phân tích lại' : '🔍 Phân tích bằng Gemini'}</button>
            ${r ? '<button class="primary" id="t-use">✨ Tạo bài theo mẫu này</button><button id="t-flow" title="Mở Sơ đồ và tự tạo node cho từng cảnh">🧩 Dựng sơ đồ</button>' : ''}
            <button class="danger" id="t-del">Xóa</button></div>
          <div class="tpl-top mt">
            <video src="${t.videoUrl}" controls preload="metadata" class="tpl-video"></video>
            <div style="min-width:0;flex:1">
              <label>Tên mẫu<input id="t-name" value="${esc(t.name)}"></label>
              <label>Ghi chú cho AI khi phân tích (tùy chọn)<textarea id="t-note" rows="2" placeholder="VD: tập trung vào cách người dẫn khoe sản phẩm, bỏ qua đoạn cuối">${esc(t.note)}</textarea></label>
              ${t.sourceUrl ? `<p class="small muted">Nguồn: ${esc(t.sourceUrl)}</p>` : ''}
              ${r ? '' : '<p class="muted small">Chưa có công thức. Bấm "Phân tích bằng Gemini" (tốn khoảng vài trăm đồng).</p>'}
            </div>
          </div>
        </div>
        ${r ? `<div class="card mt"><h3>Công thức chung</h3>
          <div class="grid g2">${Object.entries(RECIPE_FIELDS).map(([k, lbl]) => `<label>${lbl}<textarea rows="2" data-rf="${k}">${esc(r[k])}</textarea></label>`).join('')}</div>
        </div>
        <div class="card mt"><h3>Các cảnh (${r.scenes.length})</h3>
          <p class="muted small">Ảnh cảnh mẫu được dùng làm tham chiếu bố cục khi tạo ảnh khung (chỉ lấy góc máy và tư thế, không lấy mặt hay đồ). Sửa chữ cho đúng ý, bỏ cảnh không cần.</p>
          ${r.scenes.map((sc, i) => `<div class="scene tpl-scene" data-si="${i}">
            ${sc.imageUrl ? `<a href="${sc.imageUrl}" target="_blank"><img src="${sc.imageUrl}" alt="Cảnh ${i + 1}"></a>` : '<div></div>'}
            <div style="min-width:0">
              <div class="row"><b>CẢNH ${i + 1} · ${fmtSec(sc.start)}–${fmtSec(sc.end)} (${(sc.end - sc.start).toFixed(1)}s)</b><div class="spacer"></div><button class="small" data-rmscene="${i}">Bỏ cảnh</button></div>
              <div class="grid g2">${Object.entries(SCENE_FIELDS).map(([k, lbl]) => `<label>${lbl}<input data-sf="${k}" value="${esc(sc[k])}"></label>`).join('')}</div>
              <label>Bố cục ảnh khung (EN)<textarea rows="2" data-sf="layoutPrompt">${esc(sc.layoutPrompt)}</textarea></label>
              <label>Chuyển động cho Veo (EN)<textarea rows="2" data-sf="motionPrompt">${esc(sc.motionPrompt)}</textarea></label>
            </div>
          </div>`).join('')}
        </div>` : ''}
        <div class="row mt"><div class="spacer"></div><button class="primary" id="t-save">Lưu</button></div>
      </div>
    </div>` : `<div class="card"><div class="empty">Chưa có video mẫu. Tải video Reels/TikTok bạn muốn học theo (mp4) lên, Gemini sẽ phân tích cấu trúc.<br>Tool chỉ học cách quay và dựng; lời đọc, chữ và hình ảnh đều được làm mới với sản phẩm của bạn.</div></div>`}`;
  $('#add').onclick = () => templateForm();
  if (!t) return;
  const reload = () => templates(t.id);
  const removed = new Set();
  const collect = () => ({
    name: $('#t-name').value, note: $('#t-note').value,
    ...(r ? { recipe: {
      ...Object.fromEntries($$('[data-rf]').map((el) => [el.dataset.rf, el.value])),
      scenes: $$('.tpl-scene').filter((el) => !removed.has(Number(el.dataset.si))).map((el) => ({ index: Number(el.dataset.si), ...Object.fromEntries($$('[data-sf]', el).map((f) => [f.dataset.sf, f.value])) })),
    } } : {}),
  });
  const saveT = () => api('/api/templates/' + t.id, { method: 'PUT', body: collect() });
  $('#t-save').onclick = async () => { try { await saveT(); toast('Đã lưu'); reload(); } catch (e) { toast(e.message, true); } };
  $$('[data-rmscene]').forEach((b) => (b.onclick = () => {
    const i = Number(b.dataset.rmscene);
    removed.add(i);
    b.closest('.tpl-scene').remove();
    toast('Đã bỏ cảnh ' + (i + 1) + '. Bấm Lưu để giữ thay đổi.');
  }));
  $('#t-analyze').onclick = () => {
    if (r && !confirm('Phân tích lại sẽ thay toàn bộ công thức hiện tại (kể cả phần bạn đã sửa). Tiếp tục?')) return;
    busy('Gemini đang xem video mẫu…', async () => { await api('/api/templates/' + t.id, { method: 'PUT', body: { name: $('#t-name').value, note: $('#t-note').value } }); await api(`/api/templates/${t.id}/analyze`, { method: 'POST' }); toast('Đã phân tích xong'); reload(); });
  };
  if (r) $('#t-use').onclick = async () => { try { await saveT(); newPostDialog('', t.id); } catch (e) { toast(e.message, true); } };
  if (r) $('#t-flow').onclick = async () => {
    try {
      await saveT();
      // Tạo sơ đồ trống mới rồi mở hộp "Dựng từ video mẫu" với mẫu này
      const f = await api('/api/flows', { method: 'POST', body: { empty: true, name: 'Theo mẫu: ' + $('#t-name').value } });
      try { sessionStorage.setItem('flowBuildTemplate', t.id); } catch { /* bỏ qua */ }
      location.hash = 'flows/' + f.id;
    } catch (e) { toast(e.message, true); }
  };
  $('#t-del').onclick = async () => {
    if (!confirm(`Xóa video mẫu "${t.name}"? File video và ảnh cảnh của mẫu sẽ bị xóa. Các bài đã làm vẫn giữ nguyên.`)) return;
    await api('/api/templates/' + t.id, { method: 'DELETE' }); location.hash = 'templates'; route();
  };
}

function templateForm() {
  const d = dialog(`
    <h3>Thêm video mẫu</h3>
    <form id="tf">
      <label>File video (mp4, mov, webm; tối đa 500MB, tool chỉ phân tích 3 phút đầu)<input name="video" type="file" accept="video/*" required></label>
      <label>Tên mẫu (để trống thì AI tự đặt)<input name="name" placeholder="VD: Thử đồ phòng thay đồ"></label>
      <label>Link gốc (tùy chọn, để nhớ nguồn)<input name="sourceUrl" placeholder="https://www.facebook.com/reel/…"></label>
      <label>Ghi chú cho AI (tùy chọn)<textarea name="note" rows="2" placeholder="VD: chỉ cần học đoạn khoe sản phẩm"></textarea></label>
      <label class="chk"><input type="checkbox" id="tf-auto" checked> Phân tích bằng Gemini ngay sau khi tải lên</label>
      <p class="muted small">Dùng video mẫu để học cách quay và dựng. Đừng đăng lại nguyên video hay lời của người khác.</p>
      <div class="row mt"><div class="spacer"></div><button type="button" id="cancel">Hủy</button><button class="primary">Tải lên</button></div>
    </form>`);
  $('#cancel', d).onclick = () => d.close();
  $('#tf', d).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const auto = $('#tf-auto', d).checked;
    d.close();
    let t;
    try { t = await busy('Đang tải lên và nén video…', () => api('/api/templates', { method: 'POST', body: fd })); } catch { return; }
    if (auto) { try { await busy('Gemini đang xem video mẫu…', () => api(`/api/templates/${t.id}/analyze`, { method: 'POST' })); toast('Đã phân tích xong'); } catch { /* lỗi đã hiện; mẫu vẫn được lưu */ } }
    if (location.hash === '#templates/' + t.id) route(); else location.hash = 'templates/' + t.id;
  };
}

// ================= STUDIO ẢNH =================
async function images(productId) {
  const [list, presets, chars] = await Promise.all([api('/api/products'), api('/api/image-presets'), api('/api/characters')]);
  if (!list.length) { view.innerHTML = '<div class="empty">Thêm sản phẩm trước đã. <a href="#products">Đến Sản phẩm</a></div>'; return; }
  const pid = productId || list[0].id;
  const p = list.find((x) => x.id === pid) || list[0];
  const media = await api('/api/media?kind=image&productId=' + p.id);
  const PRESET_NAMES = { studio: 'Nền studio', lifestyle: 'Trong nhà thật', flatlay: 'Flat lay', hook: 'Khung mở đầu 9:16' };
  view.innerHTML = `
    ${setupBanner()}
    <h2>Studio ảnh</h2><p class="sub">Tạo ảnh sản phẩm bằng Nano Banana, dùng ảnh gốc làm tham chiếu. Ước tính ${usd(settings.priceImage)}/ảnh.</p>
    <div class="grid g3">
      <div class="card">
        <label>Sản phẩm<select id="prod">${list.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <label>Người mẫu (tùy chọn)<select id="char">${charOptions(chars, '')}</select></label>
        <label>Kiểu ảnh<select id="preset">${Object.keys(presets).map((k) => `<option value="${k}">${PRESET_NAMES[k] || k}</option>`).join('')}</select></label>
        <label>Mô tả thêm (tùy chọn, tiếng Việt hoặc Anh)<textarea id="custom" placeholder="VD: đặt trên bàn gỗ, có ly cà phê, ánh nắng sáng"></textarea></label>
        <div class="grid g2">
          <label>Tỉ lệ<select id="ar"><option>9:16</option><option>4:5</option><option>1:1</option><option>16:9</option></select></label>
          <label>Số ảnh<select id="count"><option>1</option><option>2</option><option>4</option></select></label>
        </div>
        <button class="primary" id="gen">✨ Tạo ảnh</button>
        <p class="muted small mt">Ảnh tham chiếu: ${p.images.length} ảnh gốc của sản phẩm.</p>
      </div>
      <div class="card" style="grid-column: span 2">
        <h3>Ảnh của "${esc(p.name)}" (${media.length})</h3>
        <div class="thumbs">${media.map((m) => `<div class="thumb big"><a href="${m.url}" target="_blank"><img src="${m.url}" loading="lazy"></a><span class="tag">${m.source === 'ai' ? 'AI' : 'Gốc'}</span>${m.source === 'ai' ? `<button class="x" data-del="${m.id}">✕</button>` : ''}</div>`).join('') || '<div class="empty">Chưa có ảnh</div>'}</div>
      </div>
    </div>`;
  $('#prod').onchange = (e) => (location.hash = 'images/' + e.target.value);
  $('#gen').onclick = () => busy('Đang tạo ảnh…', async () => {
    await api('/api/media/generate', { method: 'POST', body: { productId: p.id, preset: $('#preset').value, customPrompt: $('#custom').value, aspectRatio: $('#ar').value, count: Number($('#count').value), characterId: $('#char').value } });
    toast('Đã tạo ảnh'); images(p.id);
  });
  $$('[data-del]').forEach((b) => (b.onclick = async () => { if (confirm('Xóa ảnh này?')) { await api('/api/media/' + b.dataset.del, { method: 'DELETE' }); images(p.id); } }));
}

// ================= BÀI ĐĂNG =================
async function posts() {
  const list = await api('/api/posts');
  view.innerHTML = `
    ${setupBanner()}
    <div class="row"><div><h2>Bài đăng</h2><p class="sub">Mỗi bài có mã riêng (P0001…). Dùng đúng mã này làm <b>Sub_id</b> khi tạo link affiliate để theo dõi đơn.</p></div><div class="spacer"></div><button class="primary" id="new">+ Bài mới</button></div>
    <div class="card">${list.length ? `<table>
      <tr><th>Mã</th><th>Sản phẩm</th><th>Kiểu</th><th>Trạng thái</th><th>Lịch / ngày đăng</th><th class="num">Đơn</th><th class="num">Hoa hồng</th><th></th></tr>
      ${list.map((p) => `<tr><td><b>${p.code}</b></td><td>${esc(p.productName)}</td><td class="muted">${FORMAT_NAMES[p.format] || ''}</td>
        <td><span class="pill ${p.status}">${STATUS[p.status]}</span></td><td class="muted small">${esc(p.postedAt || (p.scheduledAt || '').replace('T', ' '))}</td>
        <td class="num">${p.orders}</td><td class="num">${vnd(p.commission)}</td><td><a class="btn" href="#post/${p.id}">Mở</a></td></tr>`).join('')}
    </table>` : '<div class="empty">Chưa có bài nào.</div>'}</div>`;
  $('#new').onclick = () => newPostDialog();
}

async function newPostDialog(productId, templateId) {
  const [list, chars, tpls] = await Promise.all([api('/api/products'), api('/api/characters'), api('/api/templates')]);
  if (!list.length) { toast('Thêm sản phẩm trước đã.', true); location.hash = 'products'; return; }
  const d = dialog(`
    <h3>Tạo bài mới</h3>
    <label>Sản phẩm<select id="np-p">${list.map((x) => `<option value="${x.id}" ${x.id === productId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label>Người dẫn${chars.length ? '' : ' <a href="#characters">(tạo nhân vật)</a>'}<select id="np-ch">${charOptions(chars, '')}</select></label>
    <label>Làm theo video mẫu${tpls.length ? '' : ' <a href="#templates">(thêm video mẫu)</a>'}<select id="np-t"><option value="">(không, tự viết theo kiểu video)</option>${tpls.map((t) => `<option value="${t.id}" ${t.id === templateId ? 'selected' : ''} ${t.recipe ? '' : 'disabled'}>${esc(t.name)}${t.recipe ? ` · ${t.recipe.scenes.length} cảnh` : ' (chưa phân tích)'}</option>`).join('')}</select></label>
    <p class="muted small" id="np-tnote"></p>
    <div class="grid g2">
      <label>Kiểu video<select id="np-f">${Object.entries(FORMATS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Độ dài<select id="np-s"><option value="16">~16 giây (2 cảnh)</option><option value="24" selected>~24 giây (3 cảnh)</option><option value="32">~32 giây (4 cảnh)</option></select></label>
    </div>
    <label>Yêu cầu thêm (tùy chọn)<textarea id="np-e" placeholder="VD: nhắm tới mẹ bỉm, nhấn mạnh dễ vệ sinh"></textarea></label>
    <div class="row"><div class="spacer"></div><button id="np-c">Hủy</button><button class="primary" id="np-go">✨ Viết kịch bản</button></div>`);
  $('#np-c', d).onclick = () => d.close();
  const syncTpl = () => {
    const t = tpls.find((x) => x.id === $('#np-t', d).value);
    $('#np-f', d).disabled = $('#np-s', d).disabled = !!t;
    $('#np-tnote', d).textContent = t ? `Kịch bản sẽ có ${t.recipe.scenes.length} cảnh, khoảng ${Math.round(t.recipe.scenes.reduce((a, s) => a + Math.max(2, s.end - s.start), 0))} giây, theo bố cục và nhịp của mẫu. Lời đọc được viết mới.` : '';
  };
  $('#np-t', d).onchange = syncTpl; syncTpl();
  $('#np-go', d).onclick = () => busy('AI đang viết kịch bản…', async () => {
    const p = await api('/api/posts', { method: 'POST', body: { productId: $('#np-p', d).value, format: $('#np-f', d).value, seconds: Number($('#np-s', d).value), extra: $('#np-e', d).value, characterId: $('#np-ch', d).value, templateId: $('#np-t', d).value } });
    d.close(); location.hash = 'post/' + p.id;
  });
}

async function post(postId) {
  const [p, music, chars] = await Promise.all([api('/api/posts/' + postId), api('/api/music'), api('/api/characters')]);
  const sc = p.script;
  view.innerHTML = `
    ${setupBanner()}
    <div class="row"><a href="#posts">← Bài đăng</a></div>
    <div class="row mt"><div><h2>${p.code} · ${esc(p.productName)}</h2><p class="sub">${FORMAT_NAMES[p.format] || ''}${p.templateName ? ` <a href="#templates/${p.templateId}">“${esc(p.templateName)}”</a>` : ''} · ~${p.seconds}s · <span class="pill ${p.status}">${STATUS[p.status]}</span></p></div><div class="spacer"></div><button class="danger" id="del">Xóa bài</button></div>
    <div class="grid g2">
      <div>
        <div class="card"><h3>1. Câu mở đầu (chọn 1)</h3>
          ${sc.hooks.map((t, i) => `<div class="hook ${i === (p.hookIndex || 0) ? 'on' : ''}" data-hook="${i}">${esc(t)}</div>`).join('')}
        </div>
        <div class="card mt"><h3>Người dẫn</h3>
          <div class="row"><select id="char" style="flex:1;width:auto">${charOptions(chars, p.characterId)}</select><a class="btn" href="#characters${p.characterId ? '/' + p.characterId : ''}">Quản lý</a></div>
          <p class="muted small">Ảnh khung sẽ dùng cả ảnh sản phẩm và ảnh nhân vật. Đổi người dẫn sau khi đã viết kịch bản thì nên sửa lại prompt các cảnh cho khớp.</p>
        </div>
        <div class="card mt"><h3>2. Kịch bản theo cảnh</h3>
          ${sc.scenes.map((s, i) => `<div class="scene">
            <div class="row"><b>CẢNH ${i + 1} · ${s.seconds}s</b><div class="spacer"></div>
              <button data-frame="${i}" class="small">🖼️ Tạo ảnh khung</button>
              <button data-veo="${i}" class="small" title="Clip ${p.veoSeconds[i]} giây, tốn khoảng ${usd(settings.priceVideoPerSec * p.veoSeconds[i])}">🎥 Veo API</button></div>
            <label>Lời đọc<textarea data-f="voiceover" data-i="${i}" rows="2">${esc(s.voiceover)}</textarea></label>
            <label>Hình ảnh: <span class="muted">${esc(s.visual)}</span></label>
            <label>Prompt video (Flow/Veo)<textarea data-f="videoPrompt" data-i="${i}" rows="3">${esc(s.videoPrompt)}</textarea></label>
          </div>`).join('')}
          <div class="row"><button id="save-script">Lưu kịch bản</button><button id="frames-all">🖼️ Tạo ảnh khung cho tất cả cảnh</button><button id="flow">📦 Xuất gói prompt cho Flow</button></div>
        </div>
      </div>
      <div>
        <div class="card"><h3>3. Clip / ảnh để ghép (theo thứ tự)</h3>
          <div class="thumbs" id="clips">${p.clipsMedia.map((m, i) => `<div class="thumb" draggable="true" data-id="${m.id}">${m.kind === 'clip' ? `<video src="${m.url}" muted></video>` : `<img src="${m.url}">`}<span class="tag">${i + 1} · ${m.kind === 'clip' ? (m.source === 'veo' ? 'Veo' : 'Clip') : 'Ảnh'}</span><button class="x" data-rmclip="${m.id}">✕</button></div>`).join('') || '<div class="muted">Chưa có. Tạo ảnh khung, hoặc tải clip từ Flow lên.</div>'}</div>
          <p class="muted small">Kéo thả để đổi thứ tự. Ảnh tĩnh sẽ có hiệu ứng lia máy, nên chỉ dùng ảnh cũng ra được video.</p>
          <label>Tải clip từ Flow (hoặc ảnh) lên<input type="file" id="up-clips" multiple accept="video/*,image/*"></label>
        </div>
        <div class="card mt"><h3>4. Âm thanh & ghép video</h3>
          <div class="row"><button id="voice">🗣️ ${p.voice ? 'Tạo lại' : 'Tạo'} giọng đọc AI</button>${p.voice ? `<audio controls src="${p.voice.url}" style="height:32px"></audio>` : ''}</div>
          <div class="grid g2 mt">
            <label>Nhạc nền<select id="music"><option value="">(không)</option>${music.map((f) => `<option ${f === p.musicFile ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
            <label>Thêm nhạc (mp3)<input type="file" id="up-music" accept="audio/*" multiple></label>
          </div>
          <div class="row small"><label><input type="checkbox" id="o-subs" checked style="width:auto"> Phụ đề</label><label><input type="checkbox" id="o-voice" checked style="width:auto"> Giọng đọc</label><label><input type="checkbox" id="o-clipaudio" checked style="width:auto"> Giữ tiếng của clip</label></div>
          <button class="primary" id="render">🎬 Ghép video 9:16</button>
          ${p.finalUrl ? `<div class="mt"><video class="final" controls src="${p.finalUrl}?t=${Date.now()}"></video></div>` : ''}
        </div>
        <div class="card mt"><h3>5. Đăng lên Facebook</h3>
          <label>Link affiliate cho bài này (Sub_id = <b>${p.code}</b>)<input id="link" value="${esc(p.affiliateLink)}" placeholder="https://s.shopee.vn/…"></label>
          <label>Caption<textarea id="caption" rows="6">${esc(p.caption)}</textarea></label>
          <label>Bình luận ghim ({LINK} sẽ được thay bằng link)<textarea id="comment" rows="3">${esc(p.comment)}</textarea></label>
          <div class="row"><button id="cp-cap">📋 Copy caption</button><button id="cp-cmt">📋 Copy bình luận</button><button id="open">📁 Mở thư mục bài</button></div>
          <div class="grid g2 mt">
            <label>Trạng thái<select id="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === p.status ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
            <label>Lịch đăng<input type="datetime-local" id="sched" value="${esc(p.scheduledAt)}"></label>
            <label>Link bài trên Facebook<input id="fburl" value="${esc(p.fbUrl)}"></label>
            <label>Lượt xem<input type="number" id="views" value="${p.views || 0}"></label>
          </div>
          <button class="primary" id="save-post">Lưu</button>
          <p class="muted small mt">Mẹo: tải video lên Meta Business Suite → Reels → hẹn giờ, bật nhãn "Thông tin AI". Sau khi đăng, dán link affiliate vào bình luận đầu tiên.</p>
        </div>
      </div>
    </div>`;

  const reload = () => post(postId);
  const scriptFromForm = () => {
    const s = structuredClone(sc);
    $$('[data-f]').forEach((t) => (s.scenes[t.dataset.i][t.dataset.f] = t.value));
    return s;
  };
  $('#del').onclick = async () => { if (confirm('Xóa bài ' + p.code + '?')) { await api('/api/posts/' + p.id, { method: 'DELETE' }); location.hash = 'posts'; } };
  $('#char').onchange = async (e) => { await api('/api/posts/' + p.id, { method: 'PUT', body: { characterId: e.target.value } }); toast(e.target.value ? 'Đã gắn người dẫn' : 'Đã bỏ người dẫn'); };
  $$('[data-hook]').forEach((el) => (el.onclick = async () => { await api('/api/posts/' + p.id, { method: 'PUT', body: { hookIndex: Number(el.dataset.hook) } }); reload(); }));
  $('#save-script').onclick = async () => { await api('/api/posts/' + p.id, { method: 'PUT', body: { script: scriptFromForm() } }); toast('Đã lưu kịch bản'); };
  const saveScript = () => api('/api/posts/' + p.id, { method: 'PUT', body: { script: scriptFromForm() } });
  $('#frames-all').onclick = () => busy(`Đang tạo ${sc.scenes.length} ảnh khung…`, async () => { await saveScript(); await api(`/api/posts/${p.id}/frames`, { method: 'POST', body: {} }); reload(); });
  $$('[data-frame]').forEach((b) => (b.onclick = () => busy('Đang tạo ảnh khung…', async () => { await saveScript(); await api(`/api/posts/${p.id}/frames`, { method: 'POST', body: { sceneIndex: Number(b.dataset.frame) } }); reload(); })));
  $$('[data-veo]').forEach((b) => (b.onclick = () => {
    if (settings.provider !== 'vertex') { toast('Veo API chỉ chạy được qua Vertex AI (Google Cloud), không chạy bằng API key AI Studio.\nDùng "📦 Xuất gói prompt cho Flow" để làm clip miễn phí, hoặc chuyển Cài đặt sang Vertex AI.', true); return; }
    const secs = p.veoSeconds[Number(b.dataset.veo)] || 8, est = settings.priceVideoPerSec * secs;
    if (!confirm(`Tạo clip ${secs} giây bằng Veo API cho cảnh ${Number(b.dataset.veo) + 1}?\nChi phí ước tính ${usd(est)} (≈ ${vnd(est * settings.usdToVnd)}). Mất 1–5 phút.`)) return;
    busy('Veo đang tạo video (1–5 phút)…', async () => { await saveScript(); await api(`/api/posts/${p.id}/veo`, { method: 'POST', body: { sceneIndex: Number(b.dataset.veo) } }); reload(); });
  }));
  $('#flow').onclick = () => busy('Đang xuất gói…', async () => {
    await saveScript();
    const r = await api(`/api/posts/${p.id}/flow-pack`, { method: 'POST' });
    await api(`/api/posts/${p.id}/open-folder`, { method: 'POST' });
    dialog(`<h3>Gói prompt cho Flow</h3><p class="muted small">Đã lưu vào: ${esc(r.dir)}</p><textarea rows="16" readonly>${esc(r.text)}</textarea><div class="row mt"><div class="spacer"></div><button onclick="this.closest('dialog').close()">Đóng</button></div>`);
  });
  $$('[data-rmclip]').forEach((b) => (b.onclick = async () => { await api('/api/posts/' + p.id, { method: 'PUT', body: { clips: p.clips.filter((x) => x !== b.dataset.rmclip) } }); reload(); }));
  // Kéo thả đổi thứ tự
  let dragId = null;
  $$('#clips .thumb').forEach((t) => {
    t.ondragstart = () => (dragId = t.dataset.id);
    t.ondragover = (e) => e.preventDefault();
    t.ondrop = async () => {
      const ids = p.clips.filter((x) => x !== dragId);
      ids.splice(ids.indexOf(t.dataset.id) + (p.clips.indexOf(dragId) < p.clips.indexOf(t.dataset.id) ? 1 : 0), 0, dragId);
      await api('/api/posts/' + p.id, { method: 'PUT', body: { clips: ids } }); reload();
    };
  });
  $('#up-clips').onchange = (e) => busy('Đang tải lên…', async () => { const fd = new FormData(); [...e.target.files].forEach((f) => fd.append('clips', f)); await api(`/api/posts/${p.id}/clips`, { method: 'POST', body: fd }); reload(); });
  $('#up-music').onchange = (e) => busy('Đang tải nhạc…', async () => { const fd = new FormData(); [...e.target.files].forEach((f) => fd.append('files', f)); await api('/api/music', { method: 'POST', body: fd }); reload(); });
  $('#voice').onclick = () => busy('Đang tạo giọng đọc…', async () => { await saveScript(); await api(`/api/posts/${p.id}/voice`, { method: 'POST' }); reload(); });
  $('#render').onclick = () => busy('Đang ghép video…', async () => {
    await saveScript();
    const r = await api(`/api/posts/${p.id}/render`, { method: 'POST', body: { musicFile: $('#music').value, subtitles: $('#o-subs').checked, useVoice: $('#o-voice').checked, keepClipAudio: $('#o-clipaudio').checked } });
    toast(`Đã ghép xong video ${r.duration.toFixed(1)} giây`); reload();
  });
  const savePost = () => api('/api/posts/' + p.id, { method: 'PUT', body: { affiliateLink: $('#link').value, caption: $('#caption').value, comment: $('#comment').value, status: $('#status').value, scheduledAt: $('#sched').value, fbUrl: $('#fburl').value, views: Number($('#views').value) || 0 } });
  $('#save-post').onclick = async () => { await savePost(); toast('Đã lưu'); reload(); };
  $('#cp-cap').onclick = () => copy($('#caption').value);
  $('#cp-cmt').onclick = async () => { await savePost(); copy((await api(`/api/posts/${p.id}/comment`)).text); };
  $('#open').onclick = async () => { await savePost(); const r = await api(`/api/posts/${p.id}/open-folder`, { method: 'POST' }); toast('Thư mục: ' + r.dir); };
}

// ================= BÁO CÁO HOA HỒNG =================
async function orders() {
  view.innerHTML = `
    <h2>Báo cáo hoa hồng</h2>
    <p class="sub">Tải báo cáo từ Shopee Affiliate (Báo cáo → Báo cáo hoa hồng → Xuất CSV), rồi nhập vào đây. Đơn trùng sẽ tự bỏ qua.</p>
    <div class="card">
      <label>File CSV<input type="file" id="csv" accept=".csv,text/csv"></label>
      <div id="map"></div>
    </div>
    <div class="card mt"><h3>Cách để đơn khớp với bài</h3>
      <p>Khi tạo link affiliate trong Shopee Affiliate (Công cụ → Link tùy chỉnh), điền <b>Sub_id</b> = mã bài (VD <b>P0001</b>). Báo cáo sẽ có cột Sub_id và dashboard tự biết bài nào ra đơn.</p>
      <button class="danger" id="clear">Xóa toàn bộ dữ liệu đơn đã nhập</button>
    </div>`;
  $('#clear').onclick = async () => { if (confirm('Xóa toàn bộ dữ liệu đơn đã nhập?')) { await api('/api/orders', { method: 'DELETE' }); toast('Đã xóa'); } };
  $('#csv').onchange = (e) => busy('Đang đọc file…', async () => {
    const fd = new FormData(); fd.append('file', e.target.files[0]);
    const r = await api('/api/orders/preview', { method: 'POST', body: fd });
    const FIELDS = { subId: 'Sub_id (mã bài)', commission: 'Hoa hồng *', orderValue: 'Giá trị đơn', date: 'Ngày đặt hàng', status: 'Trạng thái đơn', orderId: 'Mã đơn (để chống trùng)' };
    $('#map').innerHTML = `
      <p class="muted">${r.total} dòng. Kiểm tra lại cột tương ứng:</p>
      <div class="grid g3">${Object.entries(FIELDS).map(([k, lbl]) => `<label>${lbl}<select data-col="${k}"><option value="">(không có)</option>${r.headers.map((hh) => `<option ${hh === r.guess[k] ? 'selected' : ''}>${esc(hh)}</option>`).join('')}</select></label>`).join('')}</div>
      <div style="overflow:auto"><table class="small"><tr>${r.headers.map((hh) => `<th>${esc(hh)}</th>`).join('')}</tr>${r.sample.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>
      <div class="row mt"><label style="margin:0"><input type="checkbox" id="replace" style="width:auto"> Thay toàn bộ dữ liệu cũ</label><div class="spacer"></div><button class="primary" id="imp">Nhập ${r.total} dòng</button></div>`;
    $('#imp').onclick = () => busy('Đang nhập…', async () => {
      const cols = Object.fromEntries($$('[data-col]').map((s) => [s.dataset.col, s.value]));
      const res = await api('/api/orders/import', { method: 'POST', body: { text: r.text, cols, replace: $('#replace').checked } });
      toast(`Đã nhập ${res.added} đơn (bỏ qua ${res.skipped} trùng). ${res.matched} đơn khớp mã bài.`);
      location.hash = 'dashboard';
    });
  });
}

// ================= CÀI ĐẶT =================
async function settingsView() {
  const s = settings;
  view.innerHTML = `
    <h2>Cài đặt</h2><p class="sub">Lưu trên máy bạn, trong file data/db.json.</p>
    <form id="sf" class="grid g2">
      <div class="card"><h3>Kết nối Gemini</h3>
        <label>Cách kết nối<select name="provider">
          <option value="aistudio" ${s.provider === 'aistudio' ? 'selected' : ''}>AI Studio – API key (free tier + credit hằng tháng của gói Pro)</option>
          <option value="vertex" ${s.provider === 'vertex' ? 'selected' : ''}>Vertex AI – Google Cloud (dùng credit $300)</option></select></label>
        <div id="p-aistudio"><label>Gemini API key ${s.apiKeySet ? `<span class="muted">(đã lưu: ${esc(s.apiKey)})</span>` : ''}<input name="apiKey" type="password" placeholder="${s.apiKeySet ? 'Để trống nếu không đổi' : 'Dán key từ aistudio.google.com/apikey'}" autocomplete="off"></label></div>
        <div id="p-vertex">
          <label>Google Cloud Project ID<input name="vertexProject" value="${esc(s.vertexProject)}"></label>
          <label>Vùng (location)<input name="vertexLocation" value="${esc(s.vertexLocation)}"></label>
          <p class="muted small">Cần đăng nhập Google Cloud trên máy một lần: cài gcloud CLI rồi chạy <code>gcloud auth application-default login</code>. Xem README.</p>
        </div>
        <div class="row"><button type="button" id="test">🔌 Kiểm tra kết nối & liệt kê model</button></div>
        <div id="models" class="small mt"></div>
      </div>
      <div class="card"><h3>Model</h3>
        <label>Viết kịch bản<input name="textModel" value="${esc(s.textModel)}" list="ml"></label>
        <label>Tạo ảnh (Nano Banana)<input name="imageModel" value="${esc(s.imageModel)}" list="ml"></label>
        <label>Giọng đọc (TTS)<input name="ttsModel" value="${esc(s.ttsModel)}" list="ml"></label>
        <label>Giọng<select name="ttsVoice">${['Kore', 'Puck', 'Charon', 'Aoede', 'Leda', 'Zephyr', 'Fenrir', 'Sulafat'].map((v) => `<option ${v === s.ttsVoice ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Video (Veo)<input name="videoModel" value="${esc(s.videoModel)}" list="ml"></label>
        <datalist id="ml"></datalist>
        <p class="muted small">Tên model Google thay đổi theo thời gian. Bấm "Kiểm tra kết nối" để xem tên model hiện có rồi chọn.</p>
      </div>
      <div class="card"><h3>Credit & chi phí (để dashboard ước tính)</h3>
        <div class="grid g2">
          <label>Credit có (USD)<input name="creditBudgetUsd" type="number" value="${s.creditBudgetUsd}"></label>
          <label>Ngày bắt đầu credit<input name="creditStart" type="date" value="${esc(s.creditStart)}"></label>
          <label>Hạn dùng (ngày)<input name="creditDays" type="number" value="${s.creditDays}"></label>
          <label>Tỉ giá USD → VND<input name="usdToVnd" type="number" value="${s.usdToVnd}"></label>
          <label>Giá 1 kịch bản ($)<input name="priceText" type="number" step="0.001" value="${s.priceText}"></label>
          <label>Giá 1 ảnh ($)<input name="priceImage" type="number" step="0.001" value="${s.priceImage}"></label>
          <label>Giá 1 lần đọc giọng ($)<input name="priceTts" type="number" step="0.001" value="${s.priceTts}"></label>
          <label>Giá video Veo / giây ($)<input name="priceVideoPerSec" type="number" step="0.01" value="${s.priceVideoPerSec}"></label>
        </div>
      </div>
      <div class="card"><h3>Thương hiệu</h3>
        <label>Tên Fanpage<input name="pageName" value="${esc(s.pageName)}"></label>
        <label>Giọng điệu nội dung<textarea name="brandTone">${esc(s.brandTone)}</textarea></label>
        <button class="primary">Lưu cài đặt</button>
      </div>
    </form>`;
  const toggle = () => { const v = $('[name=provider]').value; $('#p-aistudio').style.display = v === 'aistudio' ? '' : 'none'; $('#p-vertex').style.display = v === 'vertex' ? '' : 'none'; };
  $('[name=provider]').onchange = toggle; toggle();
  const doSave = async () => { settings = await api('/api/settings', { method: 'PUT', body: Object.fromEntries(new FormData($('#sf'))) }); };
  $('#sf').onsubmit = async (e) => { e.preventDefault(); try { await doSave(); toast('Đã lưu cài đặt'); settingsView(); } catch (err) { toast(err.message, true); } };
  $('#test').onclick = () => busy('Đang kiểm tra…', async () => {
    await doSave();
    const r = await api('/api/settings/test', { method: 'POST' });
    const pick = (re) => r.models.filter((m) => re.test(m.name)).map((m) => m.name);
    const groups = { 'Văn bản': pick(/^gemini-(?!.*(image|tts|embedding|audio|live))/), 'Ảnh': pick(/image/), 'Giọng (TTS)': pick(/tts/), 'Video (Veo)': pick(/veo/) };
    $('#ml').innerHTML = r.models.map((m) => `<option value="${esc(m.name)}">`).join('');
    $('#models').innerHTML = `<b style="color:var(--good)">✓ Kết nối được</b> · ${r.models.length} model<br>` + Object.entries(groups).map(([g, ns]) => `<div class="mt"><b>${g}:</b> ${ns.slice(0, 12).map(esc).join(', ') || '<span class="muted">không thấy</span>'}</div>`).join('');
  });
}
