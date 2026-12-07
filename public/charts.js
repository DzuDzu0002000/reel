// Biểu đồ SVG nhỏ gọn, không cần thư viện ngoài.
// Cột mảnh (≤24px), đầu bo 4px, chân vuông trên trục; lưới mảnh; tooltip khi rê chuột.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };
  function niceMax(v) {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }
  // Cột bo góc trên, chân vuông
  function barPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h);
    if (h <= 0) return '';
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }
  function hbarPath(x, y, w, h, r) {
    r = Math.min(r, h / 2, w);
    if (w <= 0) return '';
    return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  }
  function tipFor(container) {
    let t = container.querySelector('.tip');
    if (!t) { t = document.createElement('div'); t.className = 'tip'; container.appendChild(t); }
    return t;
  }

  // data: [{label, value, tip}] ; opts: {height, fmt, axisFmt, labelEvery}
  window.columnChart = function (container, data, opts = {}) {
    container.innerHTML = '';
    container.classList.add('chart');
    const W = container.clientWidth || 600, H = opts.height || 220;
    const m = { t: 10, r: 8, b: 24, l: 56 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': opts.title || 'Biểu đồ cột' }, container);
    const fmtAxis = opts.axisFmt || opts.fmt || String;
    for (let i = 0; i <= 4; i++) {
      const y = m.t + ih - (ih * i) / 4;
      el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: 'gridline' }, svg);
      const tx = el('text', { x: m.l - 8, y: y + 4, 'text-anchor': 'end', class: 'axis-label' }, svg);
      tx.textContent = fmtAxis((max * i) / 4);
    }
    const band = iw / Math.max(1, data.length);
    const bw = Math.max(2, Math.min(24, band - 2)); // khe 2px giữa các cột
    const every = opts.labelEvery || Math.ceil(data.length / 8);
    const tip = tipFor(container);
    const bars = [];
    data.forEach((d, i) => {
      const x = m.l + band * i + (band - bw) / 2;
      const h = (d.value / max) * ih;
      const p = el('path', { d: barPath(x, m.t + ih - h, bw, h, 4), class: 'bar' }, svg);
      bars.push(p);
      if (i % every === 0 || (i === data.length - 1 && i % every >= every / 2)) {
        const tx = el('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis-label' }, svg);
        tx.textContent = d.short || d.label;
      }
      const hit = el('rect', { x: m.l + band * i, y: m.t, width: band, height: ih, class: 'hit', tabindex: 0, 'aria-label': `${d.label}: ${(opts.fmt || String)(d.value)}` }, svg);
      const show = () => {
        bars.forEach((b, j) => b.classList.toggle('dim', j !== i));
        tip.innerHTML = d.tip || `${d.label}<br><b>${(opts.fmt || String)(d.value)}</b>`;
        tip.style.left = ((x + bw / 2) / W) * 100 + '%';
        tip.style.top = Math.max(0, m.t + ih - h) + 'px';
        tip.style.display = 'block';
      };
      const hide = () => { bars.forEach((b) => b.classList.remove('dim')); tip.style.display = 'none'; };
      hit.addEventListener('mouseenter', show); hit.addEventListener('focus', show);
      hit.addEventListener('mouseleave', hide); hit.addEventListener('blur', hide);
    });
    el('line', { x1: m.l, x2: W - m.r, y1: m.t + ih, y2: m.t + ih, stroke: 'var(--text-secondary)', 'stroke-width': 1 }, svg);
  };

  // rows: [{label, value, tip}] — thanh ngang, nhãn bên trái, giá trị ở đầu thanh
  window.barList = function (container, rows, opts = {}) {
    container.innerHTML = '';
    container.classList.add('chart');
    if (!rows.length) { container.innerHTML = `<div class="empty">${opts.empty || 'Chưa có dữ liệu'}</div>`; return; }
    const W = container.clientWidth || 500, rowH = 30, bh = 14;
    const labelW = Math.min(180, W * 0.38), valW = 90;
    const H = rows.length * rowH + 4;
    const max = Math.max(...rows.map((r) => r.value)) || 1;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': opts.title || 'Biểu đồ thanh' }, container);
    const tip = tipFor(container);
    const iw = W - labelW - valW;
    rows.forEach((r, i) => {
      const y = i * rowH + (rowH - bh) / 2;
      const lab = el('text', { x: 0, y: y + bh - 2, class: 'axis-label' }, svg);
      const maxCh = Math.max(6, Math.floor((labelW - 10) / 6.3));
      const text = r.label.length > maxCh ? r.label.slice(0, maxCh - 1) + '…' : r.label;
      lab.textContent = text;
      const w = Math.max(2, (r.value / max) * iw);
      el('path', { d: hbarPath(labelW, y, w, bh, 4), class: 'bar' }, svg);
      const v = el('text', { x: labelW + w + 6, y: y + bh - 2, class: 'val-label' }, svg);
      v.textContent = (opts.fmt || String)(r.value);
      const hit = el('rect', { x: 0, y: i * rowH, width: W, height: rowH, class: 'hit', tabindex: 0, 'aria-label': `${r.label}: ${(opts.fmt || String)(r.value)}` }, svg);
      const show = () => { tip.innerHTML = r.tip || `${r.label}<br><b>${(opts.fmt || String)(r.value)}</b>`; tip.style.left = ((labelW + w / 2) / W) * 100 + '%'; tip.style.top = y + 'px'; tip.style.display = 'block'; };
      const hide = () => (tip.style.display = 'none');
      hit.addEventListener('mouseenter', show); hit.addEventListener('focus', show);
      hit.addEventListener('mouseleave', hide); hit.addEventListener('blur', hide);
    });
  };
})();
