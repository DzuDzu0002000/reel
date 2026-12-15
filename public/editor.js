/* Trình edit video: xếp clip, cắt, tua nhanh/chậm, chuyển cảnh khớp nhịp nhạc, chèn chữ.
   Xem trước ngay trên trình duyệt; xuất video bằng ffmpeg trên máy.
   Dùng chung $, $$, api, esc, toast, busy, dialog, view của app.js. */
/* global $, $, api, esc, toast, busy, dialog, view, analyzeMusic, BUILTIN_STICKERS, rasterizeSticker */
(function () {
  // Chuyển cảnh theo nhóm. Nhóm đầu là các kiểu tự làm (zoom, xoay, glitch…), còn lại là kiểu có sẵn của ffmpeg.
  const TR_GROUPS = [
    ['⚡ Cắt theo đà (mượt kiểu dựng chuyên nghiệp)', [
      ['zoompunch', 'Zoom xuyên', '🔍'], ['zoompull', 'Zoom lùi', '🔭'], ['curveleft', 'Theo đà sang trái', '⇐'], ['curveright', 'Theo đà sang phải', '⇒'],
      ['curveup', 'Theo đà lên', '⇑'], ['curvedown', 'Theo đà xuống', '⇓'], ['rackfocus', 'Lấy nét', '◎']]],
    ['🔥 Hot cho video bắt trend', [
      ['cut', 'Cắt thẳng', '✂'], ['flashzoom', 'Chớp sáng + zoom', '⚡'], ['whipleft', 'Vụt sang trái', '⇠'],
      ['whipright', 'Vụt sang phải', '⇢'], ['whipup', 'Vụt lên', '⇡'], ['whipdown', 'Vụt xuống', '⇣'], ['spin', 'Xoay vòng', '🌀'],
      ['glitch', 'Glitch nhiễu', '📺'], ['shake', 'Rung lắc', '〰'], ['pulse', 'Nhịp đập', '💥'], ['zoomenter', 'Phóng vào cảnh mới', '⤢'],
      ['blurfade', 'Mờ nhòe', '◌'], ['fadewhite', 'Chớp trắng', '⬜'], ['fadeblack', 'Chớp đen', '⬛']]],
    ['Mờ & hòa', [
      ['fade', 'Mờ dần', '◐'], ['dissolve', 'Hòa tan', '░'], ['fadegrays', 'Qua đen trắng', '◑'], ['fadefast', 'Mờ nhanh', '◒'],
      ['fadeslow', 'Mờ chậm', '◓'], ['distance', 'Tan màu', '▒'], ['hblur', 'Nhòe ngang', '≋'], ['pixelize', 'Vỡ điểm ảnh', '▦'], ['zoomin', 'Phóng to mờ', '⊕']]],
    ['Trượt & đẩy', [
      ['slideleft', 'Trượt trái', '←'], ['slideright', 'Trượt phải', '→'], ['slideup', 'Trượt lên', '↑'], ['slidedown', 'Trượt xuống', '↓'],
      ['smoothleft', 'Lướt mượt trái', '↞'], ['smoothright', 'Lướt mượt phải', '↠'], ['smoothup', 'Lướt mượt lên', '↟'], ['smoothdown', 'Lướt mượt xuống', '↡'],
      ['coverleft', 'Đè sang trái', '⇤'], ['coverright', 'Đè sang phải', '⇥'], ['coverup', 'Đè lên', '⤒'], ['coverdown', 'Đè xuống', '⤓'],
      ['revealleft', 'Kéo mở trái', '⟵'], ['revealright', 'Kéo mở phải', '⟶'], ['revealup', 'Kéo mở lên', '⟰'], ['revealdown', 'Kéo mở xuống', '⟱'],
      ['squeezeh', 'Ép ngang', '⇔'], ['squeezev', 'Ép dọc', '⇕']]],
    ['Gạt', [
      ['wipeleft', 'Gạt trái', '◧'], ['wiperight', 'Gạt phải', '◨'], ['wipeup', 'Gạt lên', '⬒'], ['wipedown', 'Gạt xuống', '⬓'],
      ['wipetl', 'Gạt chéo ↖', '◤'], ['wipetr', 'Gạt chéo ↗', '◥'], ['wipebl', 'Gạt chéo ↙', '◣'], ['wipebr', 'Gạt chéo ↘', '◢'],
      ['diagtl', 'Chéo ↖', '⟋'], ['diagtr', 'Chéo ↗', '⟍'], ['diagbl', 'Chéo ↙', '⟋'], ['diagbr', 'Chéo ↘', '⟍']]],
    ['Hình khối', [
      ['circleopen', 'Mở tròn', '◯'], ['circleclose', 'Khép tròn', '●'], ['circlecrop', 'Lỗ tròn', '◉'], ['rectcrop', 'Lỗ vuông', '▣'],
      ['vertopen', 'Mở dọc', '⇿'], ['vertclose', 'Khép dọc', '⇼'], ['horzopen', 'Mở ngang', '⇳'], ['horzclose', 'Khép ngang', '⥮'], ['radial', 'Quay kim', '◔']]],
    ['Lát cắt & gió', [
      ['hlslice', 'Lát ngang trái', '☰'], ['hrslice', 'Lát ngang phải', '☰'], ['vuslice', 'Lát dọc lên', '⫼'], ['vdslice', 'Lát dọc xuống', '⫼'],
      ['hlwind', 'Gió thổi trái', '≺'], ['hrwind', 'Gió thổi phải', '≻'], ['vuwind', 'Gió thổi lên', '⋏'], ['vdwind', 'Gió thổi xuống', '⋎']]],
  ];
  const TRANSITIONS = TR_GROUPS.flatMap(([, list]) => list);
  const TR_LABEL = Object.fromEntries(TRANSITIONS.map(([k, l]) => [k, l]));
  const TR_DUR = { zoompunch: 0.7, zoompull: 0.7, curveleft: 0.6, curveright: 0.6, curveup: 0.6, curvedown: 0.6, rackfocus: 0.6 };
  const TR_HOT = ['zoompunch', 'zoompull', 'curveleft', 'curveright', 'curveup', 'curvedown', 'flashzoom', 'whipleft', 'whipright', 'whipup', 'whipdown', 'spin', 'glitch', 'shake', 'pulse', 'zoomenter', 'fadewhite'];
  const FILTERS_UI = [
    ['none', 'Gốc', ''], ['vivid', 'Rực rỡ', 'saturate(1.35) contrast(1.08)'], ['warm', 'Ấm', 'sepia(.18) saturate(1.15)'],
    ['cool', 'Lạnh', 'hue-rotate(-12deg) saturate(1.05) brightness(1.02)'], ['cinema', 'Điện ảnh', 'contrast(1.08) saturate(1.1) hue-rotate(-8deg)'],
    ['vintage', 'Cổ điển', 'sepia(.35) contrast(.95)'], ['fade', 'Nhạt film', 'contrast(.88) saturate(.85) brightness(1.05)'],
    ['bright', 'Sáng trong', 'brightness(1.08) saturate(1.12)'], ['drama', 'Kịch tính', 'contrast(1.3) saturate(1.1)'],
    ['bw', 'Đen trắng', 'grayscale(1) contrast(1.15)'], ['sepia', 'Nâu cũ', 'sepia(1)'], ['pink', 'Hồng ngọt', 'saturate(1.1) hue-rotate(-10deg) brightness(1.03)'],
  ];
  const MOTIONS = [['none', 'Không'], ['zoomin', 'Từ từ phóng to'], ['zoomout', 'Từ từ thu nhỏ'], ['panleft', 'Lia sang trái'], ['panright', 'Lia sang phải'], ['panup', 'Lia lên'], ['pandown', 'Lia xuống']];
  const CAMS = [['none', '⊘', 'Không chuyển động', 'Đứng yên'], ['zoomin', '⤢', 'Từ từ phóng to', 'Zoom vào'], ['zoomout', '⤡', 'Từ từ thu nhỏ', 'Zoom ra'],
    ['panleft', '←', 'Lia sang trái', 'Trái'], ['panright', '→', 'Lia sang phải', 'Phải'], ['panup', '↑', 'Lia lên', 'Lên'], ['pandown', '↓', 'Lia xuống', 'Xuống']];
  const frameOf = (c) => { const f = c?.frame || {}; return { z: Math.min(3, Math.max(1, +f.z || 1)), x: Math.min(1, Math.max(-1, +f.x || 0)), y: Math.min(1, Math.max(-1, +f.y || 0)) }; };
  const amtOf = (c) => Math.min(1, Math.max(0.1, +c?.motionAmt || 0.5));
  const EFFECTS = [['none', 'Không'], ['zoombeat', 'Giật zoom theo nhịp'], ['flashbeat', 'Chớp sáng theo nhịp'], ['shake', 'Rung máy quay'], ['glitch', 'Glitch'], ['blur', 'Làm mờ']];
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
  const PRESETS = {
    title: { label: 'Tiêu đề vàng', font: 'sys:seguibl.ttf', size: 96, color: '#ffe14d', stroke: 7, strokeColor: '#000000', box: false, shadow: true, y: 0.2, anim: 'pop' },
    red: { label: 'Chữ trắng nền đỏ', font: 'sys:arialbd.ttf', size: 64, color: '#ffffff', stroke: 0, box: true, boxColor: '#e53935', boxOpacity: 0.95, shadow: false, y: 0.78, anim: 'fade' },
    sub: { label: 'Phụ đề trắng', font: 'sys:segoeuib.ttf', size: 58, color: '#ffffff', stroke: 4, strokeColor: '#000000', box: false, shadow: true, y: 0.82, anim: 'none' },
    price: { label: 'Giá sale', font: 'sys:ariblk.ttf', size: 120, color: '#ff3b30', stroke: 8, strokeColor: '#ffffff', box: false, shadow: true, y: 0.5, anim: 'pop' },
    dark: { label: 'Chữ trắng nền đen', font: 'sys:segoeuib.ttf', size: 54, color: '#ffffff', stroke: 0, box: true, boxColor: '#000000', boxOpacity: 0.6, shadow: false, y: 0.65, anim: 'fade' },
  };

  let E = null;            // dự án đang mở
  let SEL = null;          // { type: 'clip'|'text', id }
  let T = 0;               // vị trí vạch đỏ (giây)
  let PLAY = false, t0 = 0, raf = 0, curSeg = -1;
  let XT = false;
  let SRC = null;  // video trong thư viện đang được xem thử   // đang xem bản render chính xác ngay trong khung xem
  let PPS = 40;            // số px cho 1 giây trên dòng thời gian
  let zoom = 1;
  let SNAP = true;
  let HIST = [], FUT = [], LAST = null, KNOWN = new Set();
  const OPEN_SECS = { tr: true, look: false, fx: false };   // mục nào đang mở trong khung chỉnh clip
  const secOpen = (k) => !!OPEN_SECS[k];
  let MUSIC = null;        // kết quả dò nhịp
  let fonts = [], musicList = [], posts = [], stickerLib = [];
  let saveTimer = null;
  const loadedFonts = new Set();

  const fmt = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const r3 = (v) => Math.round(v * 1000) / 1000;

  // ---------- Tính dòng thời gian (giống server) ----------
  function tl() {
    let t = 0;
    const segs = E.clips.map((c, i) => {
      const speed = clamp(+c.speed || 1, 0.25, 4);
      const len = (c.out - c.in) / speed + clamp(+c.freeze || 0, 0, 5);
      const s = { i, c, speed, start: t, len, end: t + len };
      t += len;
      return s;
    });
    return { segs, total: t };
  }
  const segAt = (t, segs) => segs.find((s) => t >= s.start && t < s.end) || segs[segs.length - 1];
  const relBeats = (full) => {
    const m = E.music, st = m.start || 0, end = !full && m.len > 0 ? st + m.len + 0.001 : Infinity;
    return (m.beats || []).map((b) => b - (m.offset || 0) + st).filter((b) => b >= st - 0.001 && b <= end);
  };
  function nearestBeat(t, maxDist = Infinity) {
    let best = null, bd = maxDist;
    for (const b of relBeats(true)) { const d = Math.abs(b - t); if (d < bd) { bd = d; best = b; } if (b > t + maxDist) break; }
    return best;
  }

  // ---------- Lưu ----------
  function payload() {
    E.clips.forEach((c) => KNOWN.add(c.id));
    return {
      deleted: [...KNOWN].filter((id) => !E.clips.some((c) => c.id === id)),
      name: E.name, fit: E.fit, keepClipAudio: E.keepClipAudio, clipVolume: E.clipVolume,
      clips: E.clips.map(({ id, in: i, out, speed, transition, transitionDur, beats, filter, adjust, motion, motionAmt, frame, effect, reverse, freeze }) => ({
        id, in: r3(i), out: r3(out), speed, transition, transitionDur, beats: beats || 0,
        filter: filter || 'none', adjust: adjust || {}, motion: motion || 'none', motionAmt: +motionAmt || 0.5, frame: frame || { z: 1, x: 0, y: 0 }, effect: effect || 'none', reverse: !!reverse, freeze: +freeze || 0,
      })),
      texts: E.texts, stickers: E.stickers, captions: E.captions, loudness: E.loudness !== false, music: { file: E.music.file, offset: r3(E.music.offset || 0), start: r3(E.music.start || 0), len: r3(E.music.len || 0), fadeIn: E.music.fadeIn || 0, fadeOut: E.music.fadeOut ?? null, volume: E.music.volume, bpm: E.music.bpm || 0, beats: E.music.beats || [], beatEvery: E.music.beatEvery || 2 },
    };
  }
  function save(now = false) {
    clearTimeout(saveTimer);
    record();
    const go = () => api('/api/edits/' + E.id, { method: 'PUT', body: payload() }).then(() => setStatus('Đã lưu')).catch((e) => toast(e.message, true));
    setStatus('Đang lưu…');
    if (now) return go();
    saveTimer = setTimeout(go, 600);
  }
  const setStatus = (s) => { const el = $('#ed-status'); if (el) el.textContent = s; };
  const changed = (what = 'all') => {
    if (what === 'all' || what === 'tl') renderTimeline();
    if (what === 'all' || what === 'insp') renderInspector();
    renderOverlay(); showFrame();
    save();
  };

  // ---------- Danh sách dự án ----------
  async function editsView(eid) {
    if (eid) return editDetail(eid);
    document.body.classList.remove('cc-mode');
    const [list, kits] = await Promise.all([api('/api/edits'), api('/api/kits').catch(() => [])]);
    view.innerHTML = `
      <div class="row"><h2 style="margin:0">Edit video</h2><div class="spacer"></div><button id="e-brand">🎨 Bộ thương hiệu</button></div>
      <p class="sub">Tải các clip đã làm trên Google Flow vào, xếp theo nhịp nhạc, cắt, tua nhanh/chậm, chèn chữ rồi xuất video dọc 9:16. Chạy trên máy, không tốn tiền API.</p>
      <div class="card">
        <h3>+ Dự án edit mới</h3>
        <div class="grid g3">
          <label>Tên<input id="e-name" placeholder="VD: Váy Tết - bản nhạc remix"></label>
          <label>Tải clip lên (chọn nhiều file)<input type="file" id="e-files" accept="video/*" multiple></label>
          <label>…hoặc lấy clip từ dự án Làm video Flow<select id="e-kit"><option value="">(không)</option>${kits.filter((k) => k.doneCount).map((k) => `<option value="${k.id}">${esc(k.name || 'Dự án')} · ${k.doneCount} clip</option>`).join('')}</select></label>
        </div>
        <div class="row"><div class="spacer"></div><button class="primary" id="e-go">🎬 Tạo & mở trình edit</button></div>
      </div>
      <div class="card mt">${list.length ? list.map((e) => `
        <div class="list-item">
          ${e.coverUrl ? `<img src="${e.coverUrl}" alt="">` : '<img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">'}
          <div><b>${esc(e.name)}</b><div class="muted small">${e.clipCount} clip · ${fmt(e.total)}${e.finalUrl ? ' · đã xuất video' : ''}</div></div>
          <div class="spacer"></div>
          ${e.finalUrl ? `<a class="btn" href="${e.finalUrl}" target="_blank">▶ Xem</a>` : ''}
          <a class="btn primary" href="#edits/${e.id}">Mở</a>
          <button class="danger" data-del="${e.id}">Xóa</button>
        </div>`).join('') : '<div class="empty">Chưa có dự án edit nào.</div>'}</div>`;
    $('#e-brand').onclick = brandDialog;
    $('#e-go').onclick = () => busy('Đang tạo dự án…', async () => {
      const files = [...$('#e-files').files];
      const kitId = $('#e-kit').value;
      if (!files.length && !kitId) { toast('Chọn clip để tải lên hoặc một dự án Flow.', true); return; }
      const e = await api('/api/edits', { method: 'POST', body: { name: $('#e-name').value, kitId } });
      if (files.length) { const fd = new FormData(); files.forEach((f) => fd.append('clips', f)); await api(`/api/edits/${e.id}/clips`, { method: 'POST', body: fd }); }
      location.hash = 'edits/' + e.id;
    });
    $$('[data-del]').forEach((b) => (b.onclick = async () => {
      if (!confirm('Xóa dự án edit này? Clip đã tải lên và video đã xuất của dự án sẽ bị xóa.')) return;
      try { await api('/api/edits/' + b.dataset.del, { method: 'DELETE' }); editsView(); } catch (e) { toast(e.message, true); }
    }));
  }
  window.editsView = editsView;

  // ---------- Màn hình edit ----------
  async function editDetail(eid) {
    stop();
    [E, fonts, musicList, posts, stickerLib] = await Promise.all([api('/api/edits/' + eid), api('/api/fonts'), api('/api/music'), api('/api/posts').catch(() => []), api('/api/stickers').catch(() => [])]);
    E.texts ||= []; E.stickers ||= []; E.captions ||= { enabled: true, words: [], style: {} }; CAPENG = null;
    XT = false; SRC = null; HIST = []; FUT = []; KNOWN = new Set(E.clips.map((c) => c.id)); LAST = snap(); E.music ||= { file: '', offset: 0, volume: 1, beats: [], beatEvery: 2 };
    SEL = E.clips[0] ? { type: 'clip', id: E.clips[0].id } : null;
    T = 0; curSeg = -1; MUSIC = null; zoom = 1;
    fonts.forEach(loadFont);
    document.body.classList.add('cc-mode');
    view.innerHTML = `
      <div class="cc">
        <header class="cc-top">
          <a class="cc-back" href="#edits" title="Về danh sách dự án">‹</a>
          <input id="ed-name" class="cc-name" value="${esc(E.name)}">
          <span class="muted small" id="ed-status"></span>
          <div class="spacer"></div>
          <button id="ed-brand" title="Logo, phông, màu, phụ đề, chuyển cảnh của fanpage">🎨 Áp thương hiệu</button>
          <button id="ed-preview" title="Render nhanh bản 540×960 có đủ chuyển cảnh, hiệu ứng, phát ngay trong khung xem">👁 Xem thử chính xác</button>
          <button class="primary" id="ed-export">⬆ Xuất video</button>
        </header>
        <div class="cc-mid">
          <aside class="cc-left">
            <nav class="cc-tabs">
              ${CC_TABS.map(([k, ic, l, sh]) => `<button class="cc-tab" data-tab="${k}" title="${l}"><i>${ic}</i>${sh || l}</button>`).join('')}
            </nav>
            <div class="cc-panel">
              <div class="cc-pane" data-pane="media">
                <div class="row"><b>Thư viện</b><div class="spacer"></div><label class="btn small primary" style="margin:0">＋ Nhập<input type="file" id="ed-add" accept="video/*" multiple hidden></label></div>
                <div class="cc-drop" id="cc-drop">Kéo thả file video vào đây để nhập. Bấm một video để xem thử, kéo xuống dòng thời gian để dùng.</div>
                <div class="cc-media" id="cc-media"></div>
              </div>
              <div class="cc-pane" data-pane="audio"><div class="card" id="musicbox"></div></div>
              <div class="cc-pane" data-pane="text">
                <div class="row"><b>Kiểu chữ</b><div class="spacer"></div><button class="small" id="ed-addtext" title="Phím T">＋ Chữ mặc định</button></div>
                <p class="muted small">Bấm một kiểu để chèn tại vạch đỏ.</p>
                <div class="cc-tpls" id="cc-tpls"></div>
              </div>
              <div class="cc-pane" data-pane="sticker">
                <div class="row"><b>Nhãn dán</b><div class="spacer"></div><button class="small" id="ed-addsticker" title="Phím N">⤢ Bảng lớn</button></div>
                <div id="cc-stk"></div>
              </div>
              <div class="cc-pane" data-pane="trans"><div id="cc-tr"></div></div>
              <div class="cc-pane" data-pane="cap"><div class="card" id="capbox"></div></div>
              <div class="cc-pane" data-pane="out"><div class="card" id="outbox"></div></div>
            </div>
          </aside>
          <section class="cc-player">
            <div class="cc-phead"><span>Trình phát</span><div class="spacer"></div>
              <select id="ed-fit" title="Cách đưa clip vào khung 9:16"><option value="crop">9:16 · lấp đầy</option><option value="blur">9:16 · nền mờ</option></select></div>
            <div class="cc-stagewrap">
              <div class="ed-stage" id="stage"><video id="pv" playsinline preload="auto"></video><div id="vign"></div><div id="ov"></div><div class="fr-box" id="frbox"></div><div class="ed-empty" id="pv-empty">Chưa có clip · bấm ＋ Nhập bên trái</div></div>
            </div>
            <div class="cc-pbar">
              <input type="range" id="ed-seek" class="ed-seek" min="0" max="1" step="0.01" value="0" title="Kéo để tua">
              <div class="cc-pctl">
                <span class="mono" id="ed-time">0:00.0 / 0:00.0</span>
                <button class="cc-play" id="ed-play" title="Phát / dừng (phím cách)">▶</button>
                <span class="muted small cc-hint">Space phát · ←/→ từng khung</span>
              </div>
              <div class="cc-cam" id="ccam"></div>
            </div>
          </section>
          <aside class="cc-right"><div class="card ed-insp" id="insp"></div></aside>
        </div>
        <section class="cc-tl">
          <div class="cc-tlbar">
            <button class="cc-ib" id="tl-undo" title="Hoàn tác (Ctrl+Z)" disabled>↶</button>
            <button class="cc-ib" id="tl-redo" title="Làm lại (Ctrl+Y)" disabled>↷</button>
            <span class="cc-sep"></span>
            <button class="cc-ib" id="ed-split" title="Tách tại vạch đỏ (S)">✂</button>
            <button class="cc-ib" id="tl-dup" title="Nhân đôi (Ctrl+D)">⧉</button>
            <button class="cc-ib" id="tl-del" title="Xóa mục đang chọn (Delete)" disabled>🗑</button>
            <span class="cc-sep"></span>
            <button class="cc-auto" id="tl-auto" title="Tự cắt các video theo nhịp nhạc và gắn chuyển cảnh">✨ Tự dựng theo nhạc</button>
            <span class="muted small cc-hint">Chuột phải vào khối để có thêm thao tác · kéo mép clip để cắt</span>
            <div class="spacer"></div>
            <label class="cc-tg" title="Khi kéo, tự hít vào vạch nhịp"><input type="checkbox" id="ed-snap" ${SNAP ? 'checked' : ''}><span>🧲 Hít nhịp</span></label>
            <label class="cc-tg" title="Hiện vạch nhịp nhạc"><input type="checkbox" id="ed-beats" ${localStorage.hideBeats === '1' ? '' : 'checked'}><span>♪ Hiện nhịp</span></label>
            <span class="cc-sep"></span>
            <button class="cc-ib" id="ed-zout" title="Thu nhỏ dòng thời gian">－</button>
            <input type="range" id="ed-zoom" class="cc-zoom" min="-3" max="5" step="0.1" value="0" title="Phóng to / thu nhỏ">
            <button class="cc-ib" id="ed-zin" title="Phóng to dòng thời gian">＋</button>
          </div>
          <div class="cc-tlbody">
            <div class="cc-heads" id="tl-heads"></div>
            <div class="ed-tl" id="tl"></div>
          </div>
        </section>
      </div>
      <audio id="au" preload="auto"></audio>`;
    $('#ed-fit').value = E.fit || 'crop';
    $('#ed-brand').onclick = applyBrandDialog;
    $('#ed-name').onchange = (e) => { E.name = e.target.value; save(); };
    $('#ed-fit').onchange = (e) => { E.fit = e.target.value; $('#stage').classList.toggle('fit-blur', E.fit === 'blur'); save(); };
    $('#stage').classList.toggle('fit-blur', E.fit === 'blur');
    bindFrameEditing();
    $('#ed-play').onclick = () => (PLAY ? stop() : play());
    $('#ed-split').onclick = splitAtPlayhead;
    $('#ed-addtext').onclick = () => addText('title');
    $('#ed-addsticker').onclick = openStickerPicker;
    $('#ed-add').onchange = (e) => { importMedia([...e.target.files]); e.target.value = ''; };
    $('#ed-snap').onchange = (e) => (SNAP = e.target.checked);
    $('#ed-seek').oninput = (e) => (SRC ? srcSeek(+e.target.value) : seek(+e.target.value));
    $('#tl-undo').onclick = () => undoRedo(-1);
    $('#tl-redo').onclick = () => undoRedo(1);
    $('#tl-del').onclick = deleteSel;
    $('#ed-beats').onchange = (e) => { localStorage.hideBeats = e.target.checked ? '0' : '1'; renderTimeline(); };
    $('#ed-zin').onclick = () => { zoom = Math.min(32, zoom * 1.5); renderTimeline(); };
    $('#ed-zout').onclick = () => { zoom = Math.max(0.125, zoom / 1.5); renderTimeline(); };
    $('#ed-zoom').oninput = (e) => { zoom = 2 ** +e.target.value; renderTimeline(); };
    $('#tl-dup').onclick = duplicateSel;
    $('#tl-auto').onclick = autoEditDialog;
    $$('.cc-tab').forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
    setTab(localStorage.ccTab || 'media');
    renderTpls();
    const drop = $('#cc-drop'), left = $('.cc-left');
    left.ondragover = (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); drop.classList.add('on'); } };
    left.ondragleave = (e) => { if (!left.contains(e.relatedTarget)) drop.classList.remove('on'); };
    left.ondrop = (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault(); drop.classList.remove('on');
      const vids = [...e.dataTransfer.files].filter((x) => /^video\//.test(x.type) || /\.(mp4|mov|webm|mkv)$/i.test(x.name));
      if (vids.length) importMedia(vids); else toast('Chỉ nhận file video.', true);
    };
    $('#ed-preview').onclick = () => startRender(true);
    $('#ed-export').onclick = () => startRender(false);
    document.onkeydown = onKey;
    const pv = $('#pv');
    pv.muted = !E.keepClipAudio;
    renderTimeline(); renderInspector(); renderMusic(); renderOut(); renderOverlay(); showFrame(); renderCaptions();
    if (E.music.file) loadMusic(false);
    if (E.job?.running) pollJob();
    window.addEventListener('resize', onResize);
  }
  function onResize() { if (!$('#tl')) { window.removeEventListener('resize', onResize); return; } renderTimeline(); renderOverlay(); }
  function onKey(e) {
    if (!$('#tl')) { document.onkeydown = null; return; }
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.querySelector('dialog[open]')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undoRedo(e.shiftKey ? 1 : -1); return; }
    if (mod && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); undoRedo(1); return; }
    if (mod && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); duplicateSel(); return; }
    if (mod) return;
    if (e.code === 'Space') { e.preventDefault(); PLAY ? stop() : play(); }
    else if (e.key === 's' || e.key === 'S') splitAtPlayhead();
    else if (e.key === 't' || e.key === 'T') addText('title');
    else if (e.key === 'ArrowLeft') { const d = e.shiftKey ? 1 : 1 / 30; SRC ? srcSeek($('#pvx').currentTime - d) : seek(T - d); }
    else if (e.key === 'ArrowRight') { const d = e.shiftKey ? 1 : 1 / 30; SRC ? srcSeek($('#pvx').currentTime + d) : seek(T + d); }
    else if (e.key === 'n' || e.key === 'N') openStickerPicker();
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSel(); }
    else if (e.key === 'Escape') { closeCtx(); SEL = null; renderTimeline(); renderInspector(); renderOverlay(); }
  }

  async function uploadClips(files) {
    if (!files.length) return;
    await busy(`Đang tải ${files.length} clip lên…`, async () => {
      const fd = new FormData(); files.forEach((f) => fd.append('clips', f));
      await save(true);
      const r = await api(`/api/edits/${E.id}/clips`, { method: 'POST', body: fd });
      E.clips = r.clips; if (r.media) E.media = r.media;
      if (!SEL && E.clips[0]) SEL = { type: 'clip', id: E.clips[0].id };
      changed();
    });
  }

  // ---------- Xem trước ----------
  // Bản xem thử chính xác phát ngay trong khung xem, dùng chung nút ▶, vạch đỏ và đồng hồ
  function enterExact(url) {
    const st = $('#stage');
    if (!st) return;
    stop();
    if (SRC) exitSource();
    const { x, b } = ensurePvx();
    b.innerHTML = '🎯 Bản chính xác <button class="small" title="Quay về xem nhanh để sửa">✕</button>';
    b.querySelector('button').onclick = () => exitExact();
    x.src = url;
    x.onended = () => { if (PLAY && XT) { T = tl().total; stop(); updatePlayhead(); } };
    XT = true; st.classList.add('exact');
    T = 0; seek(0); play();
  }
  function exitExact() {
    if (!XT) return;
    stop(); XT = false;
    const st = $('#stage'); if (st) st.classList.remove('exact');
    const x = $('#pvx'); if (x) x.pause();
    curSeg = -1; showFrame(); renderOverlay();
  }
  function play() {
    if (SRC) {
      const x = $('#pvx');
      if (x.ended || x.currentTime >= (SRC.duration || x.duration) - 0.05) x.currentTime = 0;
      PLAY = true; x.play().catch(() => {});
      $('#ed-play').textContent = '⏸';
      raf = requestAnimationFrame(tick);
      return;
    }
    const { total } = tl();
    if (!total) return;
    if (T >= total - 0.05) T = 0;
    if (XT) {
      const x = $('#pvx');
      PLAY = true; x.currentTime = T; x.play().catch(() => {});
      $('#ed-play').textContent = '⏸';
      raf = requestAnimationFrame(tick);
      return;
    }
    PLAY = true; curSeg = -1;
    t0 = performance.now() - T * 1000;
    const au = $('#au');
    if (E.music.file && au.src) { au.pause(); syncMusic(true); }
    $('#ed-play').textContent = '⏸';
    raf = requestAnimationFrame(tick);
  }
  function stop() {
    PLAY = false; cancelAnimationFrame(raf);
    const pv = $('#pv'), au = $('#au');
    pv?.pause(); au?.pause(); $('#pvx')?.pause();
    if ($('#ed-play')) $('#ed-play').textContent = '▶';
  }
  function tick() {
    if (!PLAY) return;
    if (SRC) { srcUi(); raf = requestAnimationFrame(tick); return; }
    const { total } = tl();
    if (XT) {
      const x = $('#pvx');
      T = Math.min(x.currentTime, total);
      $('#ed-time').textContent = `${fmt(T)} / ${fmt(total)}`;
      updatePlayhead();
      raf = requestAnimationFrame(tick);
      return;
    }
    T = (performance.now() - t0) / 1000;
    if (T >= total) { T = total; stop(); }
    showFrame(); renderOverlay(); updatePlayhead(); syncMusic();
    if (PLAY) raf = requestAnimationFrame(tick);
  }
  function seek(t) {
    if (SRC) exitSource();
    const { total } = tl();
    T = clamp(t, 0, Math.max(0, total - 0.001));
    if (XT) { const x = $('#pvx'); if (x) x.currentTime = T; }
    else if (PLAY) { t0 = performance.now() - T * 1000; curSeg = -1; syncMusic(true); }
    showFrame(); renderOverlay(); updatePlayhead();
  }
  // Xem trước gần đúng màu & chuyển động bằng CSS (bản xuất dùng ffmpeg nên chính xác hơn)
  const lookCss = (c) => {
    const f = (FILTERS_UI.find((x) => x[0] === c.filter) || FILTERS_UI[0])[2];
    const a = c.adjust || {};
    const adj = [];
    if (a.bright) adj.push(`brightness(${(1 + a.bright / 200).toFixed(3)})`);
    if (a.contrast) adj.push(`contrast(${(1 + a.contrast / 200).toFixed(3)})`);
    if (a.sat) adj.push(`saturate(${(1 + a.sat / 100).toFixed(3)})`);
    if (a.temp > 0) adj.push(`sepia(${(a.temp / 300).toFixed(3)})`);
    if (a.temp < 0) adj.push(`hue-rotate(${(a.temp / 8).toFixed(1)}deg)`);
    if (c.effect === 'blur') adj.push('blur(2px)');
    return [f, ...adj].filter(Boolean).join(' ');
  };
  function applyLook(pv, s, localT) {
    const c = s.c;
    pv.style.filter = lookCss(c);
    const p = clamp(localT / Math.max(0.1, s.len), 0, 1);
    // Giống hệt công thức xuất video (lib/editor.js clipFx): khung tĩnh × chuyển động
    const fr = frameOf(c), amt = amtOf(c), zd = 0.36 * amt;
    let z = fr.z, cx = 0.5 + fr.x / 2, cy = 0.5 + fr.y / 2;
    if (c.motion === 'zoomin') z *= 1 + zd * p;
    if (c.motion === 'zoomout') z *= 1 + zd - zd * p;
    if (/^pan/.test(c.motion || '')) {
      z *= 1 + 0.3 * amt;
      if (c.motion === 'panleft') cx += 0.5 - p;
      if (c.motion === 'panright') cx += p - 0.5;
      if (c.motion === 'panup') cy += 0.5 - p;
      if (c.motion === 'pandown') cy += p - 0.5;
    }
    // Khung cắt ở vị trí cx (0-1) trong phần dư → dịch hình ngược lại (theo % kích thước trước khi phóng)
    let x = -(clamp(cx, 0, 1) - 0.5) * (z - 1) / z * 100, y = -(clamp(cy, 0, 1) - 0.5) * (z - 1) / z * 100;
    if (c.effect === 'shake') { z *= 1.06; x += Math.sin(localT * 37) * 1.2; y += Math.sin(localT * 29 + 1) * 0.8; }
    const o = trLook(s, localT);
    z *= o.z; x += o.x; y += o.y;
    const tf = [];
    if (z !== 1 || x || y) tf.push(`scale(${z.toFixed(4)}) translate(${x.toFixed(2)}%, ${y.toFixed(2)}%)`);
    if (o.rot) tf.push(`rotate(${o.rot.toFixed(1)}deg)`);
    if (o.sx !== 1 || o.sy !== 1) tf.push(`scale(${o.sx.toFixed(3)}, ${o.sy.toFixed(3)})`);
    pv.style.transform = tf.join(' ');
    const ex = [];
    if (o.blur > 0.2) ex.push(`blur(${o.blur.toFixed(1)}px)`);
    if (Math.abs(o.bright - 1) > 0.01) ex.push(`brightness(${o.bright.toFixed(2)})`);
    if (o.hue) ex.push(`hue-rotate(${o.hue.toFixed(0)}deg)`);
    if (o.sat !== 1) ex.push(`saturate(${o.sat.toFixed(2)})`);
    if (o.gray) ex.push(`grayscale(${o.gray.toFixed(2)})`);
    if (ex.length) pv.style.filter = [pv.style.filter, ...ex].filter(Boolean).join(' ');
    pv.style.opacity = o.op < 0.999 ? o.op.toFixed(3) : '';
    pv.style.clipPath = o.clip;
    const vg = $('#vign');
    if (vg) vg.style.opacity = ((c.adjust?.vignette || 0) / 100).toFixed(2);
  }
  // ---------- Máy quay: khung zoom trên khung xem (2) + thanh lia máy dưới khung xem (3) ----------
  const selClip = () => (SEL?.type === 'clip' ? E.clips.find((x) => x.id === SEL.id) : null);
  /** Đưa vạch đỏ vào clip đang chọn để khung xem hiện đúng clip đang chỉnh. */
  function showSelClip(c) {
    const s = tl().segs.find((x) => x.c.id === c.id);
    if (s && (T < s.start || T >= s.end)) seek(s.start + Math.min(0.05, s.len / 4));
  }
  let frSaveT = 0;
  function setFrame(c, f, live) {
    c.frame = { z: +clamp(f.z, 1, 3).toFixed(3), x: +clamp(f.x, -1, 1).toFixed(3), y: +clamp(f.y, -1, 1).toFixed(3) };
    showSelClip(c); showFrame();
    const zv = $('#fr-zv'); if (zv) zv.textContent = Math.round(c.frame.z * 100) + '%';
    clearTimeout(frSaveT);
    if (live) frSaveT = setTimeout(() => { save(); renderCam(); }, 400);
    else { save(); renderCam(); }
  }
  function renderCam() {
    const bar = $('#ccam'), box = $('#frbox');
    if (!bar || !box) return;
    const c = selClip();
    box.classList.toggle('on', !!c);
    if (!c) {
      bar.innerHTML = '<span class="muted small">🎥 Bấm một clip trên dòng thời gian để zoom khung hình và chọn kiểu lia máy cho clip đó</span>';
      box.innerHTML = '';
      return;
    }
    const i = E.clips.indexOf(c), m = c.motion || 'none', amt = amtOf(c), fr = frameOf(c);
    bar.innerHTML = `<span class="small cam-l">🎥 Máy quay · Clip ${i + 1}</span>
      <div class="cam-btns">${CAMS.map(([k, ic, l, sh]) => `<button class="cam-b ${k === m ? 'on' : ''}" data-cam="${k}" title="${l}"><b>${ic}</b>${sh}</button>`).join('')}</div>
      <label class="cam-amt small" title="Chuyển động mạnh hay nhẹ">Mức<input type="range" id="cam-amt" min="0.1" max="1" step="0.05" value="${amt}" ${m === 'none' ? 'disabled' : ''}><b id="cam-amtv">${Math.round(amt * 100)}%</b></label>
      <button class="small" id="cam-all" title="Dùng kiểu máy quay, mức và khung zoom này cho mọi clip">Áp cho mọi clip</button>`;
    $$('[data-cam]', bar).forEach((b) => (b.onclick = () => {
      stopIfPlaying(); c.motion = b.dataset.cam; curSeg = -1; changed(); showSelClip(c);
    }));
    $('#cam-amt').oninput = (e) => { c.motionAmt = +e.target.value; $('#cam-amtv').textContent = Math.round(c.motionAmt * 100) + '%'; showSelClip(c); showFrame(); };
    $('#cam-amt').onchange = () => save();
    $('#cam-all').onclick = () => {
      E.clips.forEach((x) => { x.motion = c.motion || 'none'; x.motionAmt = amtOf(c); x.frame = { ...frameOf(c) }; });
      curSeg = -1; changed(); toast('Đã dùng kiểu máy quay này cho mọi clip.');
    };
    const moved = fr.z !== 1 || fr.x || fr.y;
    box.innerHTML = `<div class="fr-tools"><span>🔍</span><button data-fz="-1" title="Thu nhỏ khung">－</button><b id="fr-zv">${Math.round(fr.z * 100)}%</b><button data-fz="1" title="Phóng to khung">＋</button><button id="fr-reset" title="Đặt lại khung về 100%" ${moved ? '' : 'disabled'}>↺</button></div>
      <div class="fr-hint">Lăn chuột để zoom · kéo hình để dời khung</div>`;
    $$('[data-fz]', box).forEach((b) => (b.onclick = () => { const f = frameOf(c); setFrame(c, { ...f, z: f.z + 0.1 * +b.dataset.fz }); }));
    $('#fr-reset').onclick = () => setFrame(c, { z: 1, x: 0, y: 0 });
  }
  function bindFrameEditing() {
    const stage = $('#stage'), ov = $('#ov');
    stage.addEventListener('wheel', (e) => {
      const c = selClip();
      if (!c || stage.classList.contains('exact')) return;
      e.preventDefault(); stopIfPlaying();
      const f = frameOf(c);
      setFrame(c, { ...f, z: f.z * (e.deltaY < 0 ? 1.06 : 1 / 1.06) }, true);
    }, { passive: false });
    ov.addEventListener('pointerdown', (e) => {
      const c = selClip();
      if (e.target !== ov || e.button || !c) return;
      const f0 = frameOf(c);
      if (f0.z <= 1.001) { toast('Phóng to khung trước (lăn chuột hoặc bấm ＋) rồi mới kéo dời được.'); return; }
      e.preventDefault(); stopIfPlaying(); showSelClip(c);
      const r = stage.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
      ov.setPointerCapture(e.pointerId); stage.classList.add('fr-drag');
      ov.onpointermove = (ev) => setFrame(c, { z: f0.z, x: f0.x - 2 * (ev.clientX - sx) / ((f0.z - 1) * r.width), y: f0.y - 2 * (ev.clientY - sy) / ((f0.z - 1) * r.height) }, true);
      ov.onpointerup = () => { ov.onpointermove = ov.onpointerup = null; stage.classList.remove('fr-drag'); clearTimeout(frSaveT); save(); renderCam(); };
    });
  }
  function showFrame() {
    const pv = $('#pv');
    if (!pv) return;
    if (SRC) return;
    if (XT) {
      const x = $('#pvx');
      if (x && !PLAY && Math.abs(x.currentTime - T) > 0.03) x.currentTime = T;
      $('#ed-time').textContent = `${fmt(T)} / ${fmt(tl().total)}`;
      return;
    }
    const { segs } = tl();
    $('#pv-empty').style.display = segs.length ? 'none' : '';
    if (!segs.length) { pv.removeAttribute('src'); return; }
    const s = segAt(T, segs);
    // Đảo ngược / dừng hình: trình duyệt không phát ngược được nên tua từng khung
    const local = Math.max(0, (T - s.start) * s.speed), srcLen = s.c.out - s.c.in;
    const still = !!s.c.reverse || local >= srcLen - 0.02;
    const target = s.c.reverse ? s.c.out - Math.min(local, srcLen) : s.c.in + Math.min(local, srcLen);
    applyLook(pv, s, T - s.start);
    if (still && PLAY) {
      if (curSeg !== s.i || !pv.src.endsWith(s.c.url)) { curSeg = s.i; if (!pv.src.endsWith(s.c.url)) pv.src = s.c.url; }
      pv.pause();
      if (Math.abs(pv.currentTime - target) > 0.06) pv.currentTime = target;
      $('#ed-time').textContent = `${fmt(T)} / ${fmt(tl().total)}`;
      return;
    }
    pv.muted = !E.keepClipAudio;
    pv.volume = clamp(E.clipVolume ?? 1, 0, 1);
    if (curSeg !== s.i || !pv.src.endsWith(s.c.url)) {
      curSeg = s.i;
      const apply = () => { pv.currentTime = target; pv.playbackRate = s.speed; if (PLAY) pv.play().catch(() => {}); else pv.pause(); };
      if (!pv.src.endsWith(s.c.url)) { pv.src = s.c.url; pv.addEventListener('loadedmetadata', apply, { once: true }); } else apply();
    } else if (PLAY) {
      pv.playbackRate = s.speed;
      if (Math.abs(pv.currentTime - target) > 0.25) pv.currentTime = target;
      if (pv.paused) pv.play().catch(() => {});
    } else if (Math.abs(pv.currentTime - target) > 0.02) pv.currentTime = target;
    const { total } = tl();
    $('#ed-time').textContent = `${fmt(T)} / ${fmt(total)}`;
  }

  // ---------- Chữ trên khung xem trước ----------
  function loadFont(f) {
    if (loadedFonts.has(f.id)) return;
    loadedFonts.add(f.id);
    const ff = new FontFace(fontFamily(f.id), `url("${f.url}")`);
    ff.load().then((x) => { document.fonts.add(x); renderOverlay(); }).catch(() => {});
  }
  const fontFamily = (fid) => 'edf_' + String(fid).replace(/[^\w]/g, '_');
  const rgba = (hex, a) => { const h = (hex || '#000000').replace('#', ''); return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`; };

  function renderOverlay() {
    const ov = $('#ov'), stage = $('#stage');
    if (!ov) return;
    const k = stage.clientWidth / 1080;
    ov.innerHTML = '';
    for (const st of E.stickers) {
      const on = st.full || (T >= st.start && T < st.end);
      const sel = SEL?.type === 'sticker' && SEL.id === st.id;
      if (!on && !sel) continue;
      const d = document.createElement('div');
      d.className = 'ed-stk' + (sel ? ' sel' : '') + (on ? '' : ' ghost');
      Object.assign(d.style, { left: st.x * 100 + '%', top: st.y * 100 + '%', width: st.w * 100 + '%', transform: `translate(-50%,-50%) rotate(${st.rot || 0}deg) scaleX(${st.flip ? -1 : 1})`, opacity: st.opacity ?? 1 });
      d.innerHTML = `<img src="/files/stickers/${encodeURIComponent(st.file)}" draggable="false" alt="">${sel ? '<span class="stk-rs" title="Kéo để đổi cỡ"></span>' : ''}`;
      d.onpointerdown = (ev) => (ev.target.classList.contains('stk-rs') ? resizeSticker(ev, st, d) : dragText(ev, st, d, 'sticker'));
      ov.appendChild(d);
    }
    capOverlay(ov, k);
    for (const t of E.texts) {
      const on = T >= t.start && T < t.end;
      const sel = SEL?.type === 'text' && SEL.id === t.id;
      if (!on && !sel) continue;
      const d = document.createElement('div');
      d.className = 'ed-txt' + (sel ? ' sel' : '') + (on ? '' : ' ghost');
      d.textContent = t.text || ' ';
      const size = t.size * k;
      Object.assign(d.style, {
        left: t.x * 100 + '%', top: t.y * 100 + '%', fontFamily: `${fontFamily(t.font)}, Arial, sans-serif`, fontSize: size + 'px',
        color: t.color, lineHeight: 1.12,
        webkitTextStroke: t.stroke ? `${t.stroke * k * 2}px ${t.strokeColor}` : '',
        background: t.box ? rgba(t.boxColor, t.boxOpacity ?? 0.55) : 'transparent',
        padding: t.box ? `${size * 0.18}px ${size * 0.35}px` : '0',
        textShadow: t.shadow ? `${4 * k}px ${4 * k}px ${6 * k}px rgba(0,0,0,.55)` : 'none',
      });
      d.onpointerdown = (ev) => dragText(ev, t, d);
      ov.appendChild(d);
    }
  }
  function dragText(ev, t, el, kind = 'text') {
    ev.preventDefault();
    if (SEL?.type !== kind || SEL.id !== t.id) { SEL = { type: kind, id: t.id }; renderInspector(); renderTimeline(); $$('#ov .sel').forEach((x) => x.classList.toggle('sel', false)); el.classList.add('sel'); }
    const r = $('#stage').getBoundingClientRect();
    const sx = ev.clientX, sy = ev.clientY, ox = t.x, oy = t.y;
    el.setPointerCapture(ev.pointerId);
    el.onpointermove = (e) => {
      t.x = clamp(ox + (e.clientX - sx) / r.width, 0.05, 0.95);
      t.y = clamp(oy + (e.clientY - sy) / r.height, 0.04, 0.96);
      // Hít vào giữa theo chiều ngang
      if (Math.abs(t.x - 0.5) < 0.02) t.x = 0.5;
      el.style.left = t.x * 100 + '%'; el.style.top = t.y * 100 + '%';
    };
    el.onpointerup = () => { el.onpointermove = null; el.onpointerup = null; renderOverlay(); save(); };
  }
  function resizeSticker(ev, st, el) {
    ev.preventDefault(); ev.stopPropagation();
    const r = $('#stage').getBoundingClientRect();
    const cx = r.left + st.x * r.width, cy = r.top + st.y * r.height;
    const d0 = Math.hypot(ev.clientX - cx, ev.clientY - cy) || 1, w0 = st.w;
    const mv = (e) => { st.w = clamp(w0 * (Math.hypot(e.clientX - cx, e.clientY - cy) / d0), 0.04, 1.5); el.style.width = st.w * 100 + '%'; };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', () => { window.removeEventListener('pointermove', mv); renderInspector(); save(); }, { once: true });
  }

  // ---------- Dòng thời gian ----------
  function renderTimeline() {
    const box = $('#tl');
    if (!box) return;
    const { segs, total } = tl();
    const viewW = box.clientWidth - 24;
    const span = Math.max(total, ...E.texts.map((t) => t.end), ...E.stickers.map((x) => (x.full ? 0 : x.end)), ...capWords().map((w) => w.e), 5) + 2;
    PPS = Math.max(8, (viewW / span) * zoom);
    const W = Math.max(viewW, span * PPS);
    const beats = relBeats().filter((b) => b <= span);
    const every = E.music.beatEvery || 2;
    const step = PPS > 60 ? 1 : PPS > 25 ? 2 : PPS > 12 ? 5 : 10;
    let ruler = '';
    for (let s = 0; s <= span; s += step) ruler += `<span style="left:${s * PPS}px">${fmt(s).replace(/\.0$/, '')}</span>`;
    const showB = localStorage.hideBeats !== '1';
    const beatLines = showB ? beats.map((b, i) => `<i class="${i % every === 0 ? 'strong' : ''}" style="left:${b * PPS}px"></i>`).join('') : '';
    const beatDots = showB ? beats.map((b, i) => `<b class="tl-bdot${i % every === 0 ? ' strong' : ''}" style="left:${b * PPS}px"></b>`).join('') : '';
    const clips = segs.map((s) => {
      const sel = SEL?.type === 'clip' && SEL.id === s.c.id;
      const w = Math.max(6, s.len * PPS);
      return `<div class="tl-clip${sel ? ' sel' : ''}" data-cid="${s.c.id}" style="left:${s.start * PPS}px;width:${w}px;background-image:url('${s.c.thumbUrl || ''}')">
        <div class="tl-body" draggable="true"><b>${s.i + 1}</b>${w > 70 ? ` ${s.speed !== 1 ? s.speed + 'x · ' : ''}${s.len.toFixed(1)}s` : ''}</div>
        <span class="tl-h l" data-h="in"></span><span class="tl-h r" data-h="out"></span>
        ${w > 40 && [s.c.reverse && '⟲', s.c.freeze > 0 && '❚❚', s.c.filter && s.c.filter !== 'none' && '🎨', s.c.motion && s.c.motion !== 'none' && '🎥', s.c.effect && s.c.effect !== 'none' && '✨'].filter(Boolean).length
    ? `<span class="tl-fx">${[s.c.reverse && '⟲', s.c.freeze > 0 && '❚❚', s.c.filter && s.c.filter !== 'none' && '🎨', s.c.motion && s.c.motion !== 'none' && '🎥', s.c.effect && s.c.effect !== 'none' && '✨'].filter(Boolean).join(' ')}</span>` : ''}
        ${s.i < segs.length - 1 ? (s.c.transition && s.c.transition !== 'cut' ? `<span class="tl-tr" data-tri="${s.i}" title="Chuyển cảnh: ${esc(TR_LABEL[s.c.transition] || s.c.transition)} — bấm để đổi">◆</span>` : `<span class="tl-tr off" data-tri="${s.i}" title="Cắt thẳng — bấm để thêm chuyển cảnh">⋈</span>`) : ''}
      </div>`;
    }).join('');
    const texts = E.texts.map((t) => {
      const sel = SEL?.type === 'text' && SEL.id === t.id;
      return `<div class="tl-text${sel ? ' sel' : ''}" data-tid="${t.id}" style="left:${t.start * PPS}px;width:${Math.max(8, (t.end - t.start) * PPS)}px">
        <span class="tl-tbody">${esc((t.text || '').split('\n')[0] || 'Chữ')}</span><span class="tl-h r" data-h="end"></span></div>`;
    }).join('');
    const stks = E.stickers.map((st) => {
      const sel = SEL?.type === 'sticker' && SEL.id === st.id;
      const a0 = st.full ? 0 : st.start, a1 = st.full ? total : st.end;
      return `<div class="tl-text tl-stk${sel ? ' sel' : ''}" data-sid="${st.id}" style="left:${a0 * PPS}px;width:${Math.max(8, (a1 - a0) * PPS)}px"${st.full ? ' title="Logo: hiện suốt video"' : ''}>
        <span class="tl-tbody"><img src="/files/stickers/${encodeURIComponent(st.file)}" alt=""></span><span class="tl-h r" data-h="end"></span></div>`;
    }).join('');
    box.innerHTML = `<div class="tl-inner" style="width:${W}px">
      <div class="tl-ruler" id="tl-ruler">${ruler}${beatDots}</div>
      <div class="tl-beats">${beatLines}</div>
      <div class="tl-row tl-v" id="tl-v">${clips || '<div class="muted small" style="padding:18px">Kéo video từ thư viện bên trái thả vào đây</div>'}</div>
      <div class="tl-row tl-t" id="tl-t">${texts}</div>
      <div class="tl-row tl-t tl-s" id="tl-s">${stks}</div>
      ${capWords().length ? `<div class="tl-row tl-t tl-c" id="tl-c">${capGroups().map((g) => `<div class="tl-cap${SEL?.type === 'cap' && SEL.id === g[0].s ? ' sel' : ''}" data-cs="${g[0].s}" style="left:${g[0].s * PPS}px;width:${Math.max(6, (g[g.length - 1].e - g[0].s) * PPS)}px" title="${esc(g.map((w) => w.w).join(' '))}">${esc(g.map((w) => w.w).join(' '))}</div>`).join('')}</div>` : ''}
      <div class="tl-row tl-m" id="tl-m">${E.music.file ? `<div class="tl-mus${SEL?.type === 'music' ? ' sel' : ''}" id="tl-mus" style="left:${(E.music.start || 0) * PPS}px;width:${Math.max(8, musicPlayLen() * PPS)}px"><canvas id="tl-wave" height="44"></canvas><span class="tl-mname">🎵 ${esc(E.music.file.replace(/^[0-9a-f-]{36}-/, ''))}</span><span class="tl-h l" data-mh="l"></span><span class="tl-h r" data-mh="r"></span></div>` : '<span class="muted small" style="position:absolute;left:8px;top:14px">Chưa có nhạc nền: kéo video hoặc file nhạc thả vào đây</span>'}</div>
      <div class="tl-end" style="left:${total * PPS}px"></div>
      <div class="tl-ins" id="tl-ins"></div>
      <div class="tl-ph" id="tl-ph"></div>
    </div>`;
    drawWave(W);
    updatePlayhead();
    bindTimeline();
    updUndoBtns();
    renderHeads(); renderMedia();
  }
  function updatePlayhead() {
    const sk = $('#ed-seek');
    if (sk && !SRC) {
      const tot = tl().total;
      sk.max = Math.max(0.01, tot).toFixed(2); sk.value = T.toFixed(2);
      sk.style.setProperty('--p', (tot ? (T / tot) * 100 : 0).toFixed(2) + '%');
    }
    const ph = $('#tl-ph');
    if (!ph) return;
    ph.style.left = T * PPS + 'px';
    const box = $('#tl');
    const x = T * PPS;
    if (PLAY && (x > box.scrollLeft + box.clientWidth - 40 || x < box.scrollLeft)) box.scrollLeft = x - 40;
  }
  function drawWave(W) {
    const cv = $('#tl-wave');
    if (!cv) return;
    const st = E.music.start || 0;
    W = Math.min(30000, Math.max(8, Math.ceil(musicPlayLen() * PPS)));
    cv.width = W; cv.style.width = W + 'px';
    const g = cv.getContext('2d');
    g.clearRect(0, 0, W, 44);
    if (!MUSIC) return;
    const css = getComputedStyle(document.documentElement);
    g.fillStyle = css.getPropertyValue('--series-1').trim() || '#257de0';
    const per = MUSIC.duration / MUSIC.peaks.length;
    const off = E.music.offset || 0;
    for (let x = 0; x < W; x += 2) {
      const t = off + x / PPS;
      if (t > MUSIC.duration) break;
      const v = MUSIC.peaks[Math.floor(t / per)] || 0;
      const h = Math.max(1, v * 40);
      g.fillRect(x, 22 - h / 2, 1.5, h);
    }
    if (localStorage.hideBeats !== '1') {
      const every = E.music.beatEvery || 2;
      relBeats().forEach((b, i) => { g.fillStyle = i % every === 0 ? '#ff9f0a' : 'rgba(255,159,10,.45)'; g.fillRect(Math.round((b - st) * PPS), 0, i % every === 0 ? 2 : 1, 44); });
    }
  }

  function bindTimeline() {
    const seekFromEvent = (e) => { const r = $('#tl').querySelector('.tl-inner').getBoundingClientRect(); seek(Math.max(0, (e.clientX - r.left) / PPS)); };
    $$('.tl-cap').forEach((el) => {
      el.onpointerdown = (e) => { if (e.button) return; e.stopPropagation(); stopIfPlaying(); SEL = { type: 'cap', id: +el.dataset.cs }; seek(+el.dataset.cs + 0.01); renderTimeline(); renderInspector(); };
      el.oncontextmenu = (e) => ctxFor(e, { type: 'cap', id: +el.dataset.cs });
    });
    $$('.tl-clip').forEach((el) => (el.oncontextmenu = (e) => ctxFor(e, { type: 'clip', id: el.dataset.cid })));
    $$('.tl-text:not(.tl-stk)').forEach((el) => (el.oncontextmenu = (e) => ctxFor(e, { type: 'text', id: el.dataset.tid })));
    $$('.tl-stk').forEach((el) => (el.oncontextmenu = (e) => ctxFor(e, { type: 'sticker', id: el.dataset.sid })));
    // Bấm vào chỗ trống của các hàng: tua tới đó và bỏ chọn
    $$('#tl-v, #tl-t, #tl-s, #tl-c').forEach((row) => (row.onpointerdown = (e) => {
      if (e.target !== row || e.button) return;
      stopIfPlaying(); SEL = null; seekFromEvent(e); renderTimeline(); renderInspector(); renderOverlay();
    }));
    const box = $('#tl');
    // Bấm thước / vùng trống để tua
    $('#tl-ruler').onpointerdown = (e) => {
      stopIfPlaying(); seekFromEvent(e);
      const mv = (ev) => seekFromEvent(ev);
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', () => window.removeEventListener('pointermove', mv), { once: true });
    };
    // Thả video / file nhạc xuống hàng Nhạc để lấy nhạc nền
    const mrow = $('#tl-m');
    mrow.ondragover = (e) => { if (!isMedia(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; mrow.classList.add('drop-on'); };
    mrow.ondragleave = (e) => { if (!mrow.contains(e.relatedTarget)) mrow.classList.remove('drop-on'); };
    mrow.ondrop = (e) => { if (!isMedia(e)) return; e.preventDefault(); mrow.classList.remove('drop-on'); dropOnMusic(e); };
    // Kéo dải nhạc để chọn đoạn nhạc bắt đầu
    // Khối nhạc: kéo thân để dời, kéo mép để cắt ngắn; bấm chỗ trống để tua
    const mb = $('#tl-mus');
    if (mb) {
      mb.onpointerdown = (e) => musicDrag(e, e.target.dataset.mh || 'move');
      mb.oncontextmenu = (e) => ctxFor(e, { type: 'music', id: 'music' });
    }
    $('#tl-m').onpointerdown = (e) => { if (e.button || e.target.closest('#tl-mus')) return; seekFromEvent(e); if (SEL) { SEL = null; renderTimeline(); renderInspector(); } };
    // Dấu chuyển cảnh giữa hai clip: bấm để mở tab Chuyển cảnh
    $$('.tl-tr').forEach((el) => {
      el.onpointerdown = (e) => {
        if (e.button) return;
        e.stopPropagation(); e.preventDefault(); stopIfPlaying();
        const sg = tl().segs[+el.dataset.tri];
        SEL = { type: 'clip', id: sg.c.id }; seek(Math.max(0, sg.end - 0.6));
        setTab('trans'); renderTimeline(); renderInspector();
      };
    });
    // Thả video từ thư viện (hoặc file từ máy) xuống hàng video
    const vrow = $('#tl-v'), ins = $('#tl-ins');
    const tAt = (x) => Math.max(0, (x - $('#tl .tl-inner').getBoundingClientRect().left) / PPS);
    const isMedia = (e) => { const ty = [...e.dataTransfer.types]; return ty.includes('text/mid') || ty.includes('Files'); };
    vrow.ondragover = (e) => {
      if (!isMedia(e)) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
      const { segs, total } = tl(); const i = insertIndexAt(tAt(e.clientX));
      ins.style.left = (i < segs.length ? segs[i].start : total) * PPS + 'px'; ins.style.top = vrow.offsetTop + 'px'; ins.style.height = vrow.offsetHeight + 'px';
      ins.classList.add('on');
    };
    vrow.ondragleave = (e) => { if (!vrow.contains(e.relatedTarget)) ins.classList.remove('on'); };
    vrow.ondrop = (e) => {
      ins.classList.remove('on');
      const mid = e.dataTransfer.getData('text/mid');
      const i = insertIndexAt(tAt(e.clientX));
      if (mid) { e.preventDefault(); addFromMedia(mid, i); }
      else if (e.dataTransfer.files.length) {
        e.preventDefault();
        const vids = [...e.dataTransfer.files].filter((x) => /^video\//.test(x.type) || /\.(mp4|mov|webm|mkv)$/i.test(x.name));
        if (vids.length) uploadClips(vids);
      }
    };
    // Clip
    $$('.tl-clip').forEach((el) => {
      const c = E.clips.find((x) => x.id === el.dataset.cid);
      el.querySelector('.tl-body').onclick = () => {
        SEL = { type: 'clip', id: c.id };
        const s = tl().segs.find((x) => x.c.id === c.id);
        if (T < s.start || T >= s.end) seek(s.start + 0.001);
        renderTimeline(); renderInspector(); renderOverlay();
      };
      const body = el.querySelector('.tl-body');
      body.ondragstart = (e) => { e.dataTransfer.setData('text/cid', c.id); e.dataTransfer.effectAllowed = 'move'; };
      el.ondragover = (e) => { e.preventDefault(); if ([...e.dataTransfer.types].includes('text/cid')) el.classList.add('drop'); };
      el.ondragleave = () => el.classList.remove('drop');
      el.ondrop = (e) => {
        e.preventDefault(); el.classList.remove('drop');
        const from = e.dataTransfer.getData('text/cid');
        if (!from || from === c.id) return;
        const moving = E.clips.find((x) => x.id === from);
        const r = el.getBoundingClientRect();
        const after = e.clientX > r.left + r.width / 2;
        E.clips = E.clips.filter((x) => x.id !== from);
        E.clips.splice(E.clips.indexOf(c) + (after ? 1 : 0), 0, moving);
        curSeg = -1; changed();
      };
      el.querySelectorAll('.tl-h').forEach((hd) => (hd.onpointerdown = (e) => trimDrag(e, c, hd.dataset.h)));
    });
    // Chữ
    $$('.tl-text:not(.tl-stk)').forEach((el) => {
      const t = E.texts.find((x) => x.id === el.dataset.tid);
      el.querySelector('.tl-tbody').onpointerdown = (e) => textDrag(e, t, 'move');
      el.querySelector('.tl-h').onpointerdown = (e) => textDrag(e, t, 'end');
    });
    $$('.tl-stk').forEach((el) => {
      const st = E.stickers.find((x) => x.id === el.dataset.sid);
      if (st.full) {   // logo suốt video: chỉ chọn, không kéo thời gian
        el.querySelector('.tl-tbody').onpointerdown = (e) => { e.stopPropagation(); SEL = { type: 'sticker', id: st.id }; renderInspector(); renderTimeline(); renderOverlay(); };
        el.querySelector('.tl-h').style.display = 'none';
        return;
      }
      el.querySelector('.tl-tbody').onpointerdown = (e) => textDrag(e, st, 'move', 'sticker');
      el.querySelector('.tl-h').onpointerdown = (e) => textDrag(e, st, 'end', 'sticker');
    });
  }
  const stopIfPlaying = () => { if (PLAY) stop(); };

  function snapTime(t) {
    if (!SNAP) return t;
    const b = nearestBeat(t, 14 / PPS);
    return b == null ? t : b;
  }
  function trimDrag(e, c, which) {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation(); stopIfPlaying();
    SEL = { type: 'clip', id: c.id };
    const sx = e.clientX, in0 = c.in, out0 = c.out;
    const speed = clamp(+c.speed || 1, 0.25, 4);
    const segStart = tl().segs.find((x) => x.c.id === c.id).start;
    const mv = (ev) => {
      const dSrc = ((ev.clientX - sx) / PPS) * speed;
      if (which === 'out') {
        let out = clamp(out0 + dSrc, c.in + 0.1, c.duration);
        const fz = clamp(+c.freeze || 0, 0, 5);
        const endT = snapTime(segStart + (out - c.in) / speed + fz);
        out = clamp(c.in + (endT - fz - segStart) * speed, c.in + 0.1, c.duration);
        c.out = out; T = segStart + (out - c.in) / speed - 0.001;
      } else {
        c.in = clamp(in0 + dSrc, 0, c.out - 0.1);
        T = segStart;
      }
      c.beats = 0; curSeg = -1;
      renderTimeline(); showFrame(); renderOverlay();
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', () => { window.removeEventListener('pointermove', mv); renderInspector(); save(); }, { once: true });
  }
  function textDrag(e, t, mode, kind = 'text') {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation(); stopIfPlaying();
    if (SEL?.type !== kind || SEL.id !== t.id) { SEL = { type: kind, id: t.id }; renderInspector(); }
    const sx = e.clientX, s0 = t.start, e0 = t.end;
    let moved = false;
    const mv = (ev) => {
      const d = (ev.clientX - sx) / PPS;
      if (Math.abs(ev.clientX - sx) > 2) moved = true;
      if (mode === 'move') {
        const len = e0 - s0;
        t.start = Math.max(0, snapTime(s0 + d)); t.end = t.start + len;
      } else t.end = Math.max(t.start + 0.2, snapTime(e0 + d));
      renderTimeline(); renderOverlay();
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', () => {
      window.removeEventListener('pointermove', mv);
      if (!moved && mode === 'move') seek(Math.max(T, t.start) < t.end && T >= t.start ? T : t.start + 0.01);
      renderTimeline(); renderInspector(); renderOverlay(); save();
    }, { once: true });
  }

  // ---------- Hoàn tác / xóa / nhân đôi / menu chuột phải ----------
  const snap = () => JSON.stringify({ clips: E.clips, texts: E.texts, stickers: E.stickers, captions: E.captions, music: { ...E.music, beats: undefined }, keepClipAudio: E.keepClipAudio, clipVolume: E.clipVolume });
  function record() {
    const s = snap();
    if (LAST && s !== LAST) { exitExact(); exitSource(); HIST.push(LAST); if (HIST.length > 80) HIST.shift(); FUT = []; }
    LAST = s; updUndoBtns();
  }
  function updUndoBtns() {
    const u = $('#tl-undo'), r = $('#tl-redo'), d = $('#tl-del');
    if (u) u.disabled = !HIST.length;
    if (r) r.disabled = !FUT.length;
    if (d) d.disabled = !selItem();
  }
  function undoRedo(dir) {
    stopIfPlaying(); record();
    const from = dir < 0 ? HIST : FUT, to = dir < 0 ? FUT : HIST;
    if (!from.length) return toast(dir < 0 ? 'Không còn gì để hoàn tác.' : 'Không còn gì để làm lại.');
    to.push(LAST);
    const s = JSON.parse((LAST = from.pop()));
    const oldFile = E.music.file;
    Object.assign(E, { clips: s.clips, texts: s.texts, stickers: s.stickers, captions: s.captions, keepClipAudio: s.keepClipAudio, clipVolume: s.clipVolume });
    E.music = { ...s.music, beats: s.music.file === oldFile ? E.music.beats : [] };
    if (!selItem()) SEL = null;
    curSeg = -1; T = Math.min(T, tl().total);
    renderTimeline(); renderInspector(); renderMusic(); renderCaptions(); renderOverlay(); showFrame();
    if (E.music.file !== oldFile) { MUSIC = null; if (E.music.file) loadMusic(false); else $('#au').removeAttribute('src'); }
    clearTimeout(saveTimer);
    api('/api/edits/' + E.id, { method: 'PUT', body: payload() }).then(() => setStatus('Đã lưu')).catch((e) => toast(e.message, true));
    updUndoBtns();
    toast(dir < 0 ? 'Đã hoàn tác (Ctrl+Z)' : 'Đã làm lại (Ctrl+Y)');
  }
  function selItem() {
    if (!SEL) return null;
    if (SEL.type === 'clip') return E.clips.find((x) => x.id === SEL.id);
    if (SEL.type === 'text') return E.texts.find((x) => x.id === SEL.id);
    if (SEL.type === 'sticker') return E.stickers.find((x) => x.id === SEL.id);
    if (SEL.type === 'cap') return capGroups().find((g) => g[0].s === SEL.id);
    if (SEL.type === 'music') return E.music.file ? E.music : null;
    return null;
  }
  const HINT = ' · Ctrl+Z để hoàn tác';
  function deleteSel() {
    const it = selItem();
    if (!it) return;
    stopIfPlaying();
    if (SEL.type === 'clip') {
      const i = E.clips.indexOf(it);
      E.clips = E.clips.filter((x) => x !== it);
      const nx = E.clips[Math.min(i, E.clips.length - 1)];
      SEL = nx ? { type: 'clip', id: nx.id } : null;
      curSeg = -1; T = Math.min(T, tl().total);
      toast(`Đã xóa clip ${i + 1}` + HINT);
    } else if (SEL.type === 'text') { E.texts = E.texts.filter((x) => x !== it); SEL = null; toast('Đã xóa chữ' + HINT); }
    else if (SEL.type === 'sticker') { E.stickers = E.stickers.filter((x) => x !== it); SEL = null; toast('Đã xóa nhãn dán' + HINT); }
    else if (SEL.type === 'cap') { E.captions.words = capWords().filter((w) => !it.includes(w)); SEL = null; renderCaptions(); toast('Đã xóa dòng phụ đề' + HINT); }
    else if (SEL.type === 'music') { Object.assign(E.music, { file: '', beats: [], start: 0, len: 0 }); MUSIC = null; $('#au').removeAttribute('src'); SEL = null; renderMusic(); toast('Đã xóa nhạc nền' + HINT); }
    changed();
  }
  async function duplicateSel() {
    const it = selItem();
    if (!it || SEL.type === 'music') return;
    const nid = () => Math.random().toString(36).slice(2, 10);
    if (SEL.type === 'clip') {
      await save(true);
      const r = await api(`/api/edits/${E.id}/clips/${it.id}/duplicate`, { method: 'POST' });
      E.clips = r.clips; E.clips.forEach((c) => KNOWN.add(c.id)); curSeg = -1;
      const i = E.clips.findIndex((c) => c.id === it.id);
      if (E.clips[i + 1]) SEL = { type: 'clip', id: E.clips[i + 1].id };
      changed(); toast('Đã nhân đôi clip');
    } else if (SEL.type === 'text' || SEL.type === 'sticker') {
      const list = SEL.type === 'text' ? E.texts : E.stickers;
      const c = { ...it, id: nid(), start: r3(it.end), end: r3(it.end + (it.end - it.start)), full: false };
      list.push(c); SEL = { type: SEL.type, id: c.id }; changed(); toast('Đã nhân đôi');
    }
  }
  function moveSelToPlayhead() {
    const it = selItem();
    if (!it || !(SEL.type === 'text' || SEL.type === 'sticker') || it.full) return;
    const len = it.end - it.start; it.start = r3(T); it.end = r3(T + len); changed();
  }
  function closeCtx() { $('#tl-ctx')?.remove?.call($('#tl-ctx')); }
  function openCtx(ev, items) {
    ev.preventDefault(); ev.stopPropagation(); closeCtx();
    const m = document.createElement('div');
    m.id = 'tl-ctx'; m.className = 'tl-ctx';
    m.innerHTML = items.map((x, i) => (x === '-' ? '<hr>' : `<button data-i="${i}" ${x[2] === false ? 'disabled' : ''}>${x[0]}${x[3] ? `<span>${x[3]}</span>` : ''}</button>`)).join('');
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(ev.clientX, innerWidth - r.width - 8) + 'px';
    m.style.top = Math.min(ev.clientY, innerHeight - r.height - 8) + 'px';
    m.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; closeCtx(); items[+b.dataset.i][1](); };
    setTimeout(() => window.addEventListener('pointerdown', (e) => { if (!m.contains(e.target)) closeCtx(); }, { once: true, capture: true }));
  }
  function ctxFor(ev, sel) {
    SEL = sel; renderTimeline(); renderInspector(); renderOverlay();
    const it = selItem();
    if (!it) return;
    const items = [];
    if (sel.type === 'clip') {
      const s = tl().segs.find((x) => x.c.id === it.id);
      const i = E.clips.indexOf(it);
      items.push(['✂ Tách tại vạch đỏ', splitAtPlayhead, T > s.start + 0.1 && T < s.end - 0.1, 'S']);
      items.push(['⧉ Nhân đôi', duplicateSel, true, 'Ctrl+D']);
      items.push(['◀ Dời lên trước', () => { E.clips.splice(i, 1); E.clips.splice(i - 1, 0, it); curSeg = -1; changed(); }, i > 0]);
      items.push(['▶ Dời ra sau', () => { E.clips.splice(i, 1); E.clips.splice(i + 1, 0, it); curSeg = -1; changed(); }, i < E.clips.length - 1]);
      items.push(['⏵ Tua tới đầu clip', () => seek(s.start + 0.001)]);
    } else if (sel.type === 'music') {
      const a = E.music.start || 0, L = musicPlayLen();
      const inside = T > a + 0.1 && T < a + L - 0.1;
      items.push(['✂ Cắt bỏ phần sau vạch đỏ', () => musicCut('after'), inside]);
      items.push(['✂ Cắt bỏ phần trước vạch đỏ', () => musicCut('before'), inside]);
      items.push(['⇤ Đưa đầu nhạc tới vạch đỏ', () => { E.music.start = r3(T); changed(); renderMusic(); }]);
      items.push(['↔ Dài hết video', () => { E.music.start = 0; E.music.len = 0; changed(); renderMusic(); }]);
      items.push(['⏵ Tua tới đầu nhạc', () => seek(a + 0.01)]);
    } else if (sel.type === 'cap') {
      items.push(['⏵ Tua tới dòng này', () => seek(it[0].s + 0.01)]);
    } else {
      items.push(['⧉ Nhân đôi', duplicateSel, !it.full, 'Ctrl+D']);
      items.push(['⇤ Đưa tới vạch đỏ', moveSelToPlayhead, !it.full]);
      items.push(['⏵ Tua tới đầu khối', () => seek((it.full ? 0 : it.start) + 0.01)]);
    }
    items.push('-', ['🗑 Xóa', deleteSel, true, 'Delete']);
    openCtx(ev, items);
  }

  // ---------- Thao tác ----------
  async function splitAtPlayhead() {
    const { segs } = tl();
    if (!segs.length) return;
    const s = segAt(T, segs);
    const at = s.c.in + (T - s.start) * s.speed;
    try {
      await save(true);
      const r = await api(`/api/edits/${E.id}/clips/${s.c.id}/split`, { method: 'POST', body: { at } });
      E.clips = r.clips; SEL = { type: 'clip', id: E.clips[s.i + 1].id }; curSeg = -1;
      renderTimeline(); renderInspector(); toast('Đã tách clip ' + (s.i + 1) + ' làm 2');
    } catch (e) { toast(e.message, true); }
  }
  function addText(preset) {
    const p = PRESETS[preset] || PRESETS.title;
    const { segs, total } = tl();
    const s = segs.length ? segAt(T, segs) : null;
    const start = +T.toFixed(2);
    const end = +Math.min(Math.max(total, start + 0.5), s ? Math.max(s.end, start + 1.5) : start + 2).toFixed(2);
    const t = { id: Math.random().toString(36).slice(2, 10), text: preset === 'price' ? 'CHỈ 99K' : 'Nhập chữ ở đây', x: 0.5, ...p, start, end };
    delete t.label;
    E.texts.push(t);
    SEL = { type: 'text', id: t.id };
    changed();
    setTimeout(() => { const ta = $('#tx-text'); if (ta) { ta.focus(); ta.select(); } }, 30);
  }

  // Khớp nhịp: chế độ 1 — giữ độ dài, đưa điểm cắt vào nhịp gần nhất
  function snapCutsToBeats() {
    const every = E.music.beatEvery || 2;
    const grid = relBeats().filter((_, i) => i % every === 0);
    if (!grid.length) return toast('Chưa dò được nhịp. Chọn nhạc nền trước.', true);
    let start = 0, moved = 0;
    for (const c of E.clips) {
      const sp = clamp(+c.speed || 1, 0.25, 4);
      const fz = clamp(+c.freeze || 0, 0, 5);
      const end = start + (c.out - c.in) / sp + fz;
      const maxEnd = start + (c.duration - c.in) / sp + fz;
      const cand = grid.filter((g) => g > start + fz + 0.25 && g <= maxEnd + 0.001);
      if (cand.length) {
        const best = cand.reduce((a, b) => (Math.abs(b - end) < Math.abs(a - end) ? b : a));
        const out = clamp(c.in + (best - start - fz) * sp, c.in + 0.1, c.duration);
        if (Math.abs(out - c.out) > 0.01) moved++;
        c.out = out; c.beats = 0;
      }
      start += (c.out - c.in) / sp + fz;
    }
    curSeg = -1; changed();
    toast(`Đã đưa ${moved} điểm cắt vào nhịp (mỗi ${every} nhịp).`);
  }
  // Khớp nhịp: chế độ 2 — mỗi clip dài đúng N nhịp (nhịp dồn dập)
  function fixedBeatsPerClip() {
    const every = E.music.beatEvery || 2;
    const beats = relBeats();
    if (beats.length < 2) return toast('Chưa dò được nhịp. Chọn nhạc nền trước.', true);
    alignOffset(false);
    const b = relBeats();
    const period = (b[b.length - 1] - b[0]) / (b.length - 1);
    const at = (i) => (i < b.length ? b[i] : b[b.length - 1] + (i - b.length + 1) * period);
    let bi = 0, slowed = 0;
    for (const c of E.clips) {
      let k = c.beats || every;
      let sp = clamp(+c.speed || 1, 0.25, 4);
      const fz = Math.min(clamp(+c.freeze || 0, 0, 5), (at(bi + k) - at(bi)) * 0.8);
      if (fz !== (+c.freeze || 0)) c.freeze = +fz.toFixed(2);
      let len = at(bi + k) - at(bi) - fz;
      const avail = c.duration - c.in;
      while (k > 1 && len * sp > avail) { k--; len = at(bi + k) - at(bi); }
      if (len * sp > avail) { sp = clamp(avail / len, 0.25, 4); c.speed = +sp.toFixed(3); slowed++; }
      c.out = clamp(c.in + len * sp, c.in + 0.1, c.duration);
      bi += k;
    }
    curSeg = -1; changed();
    toast(`Mỗi clip dài ${every} nhịp${slowed ? ` (${slowed} clip quá ngắn nên đã được làm chậm lại)` : ''}. Phần thừa của clip bị cắt bớt · Ctrl+Z để hoàn tác.`);
  }
  function alignOffset(notify = true) {
    const beats = E.music.beats || [];
    if (!beats.length) return;
    const off = E.music.offset || 0;
    E.music.offset = beats.reduce((a, b) => (Math.abs(b - off) < Math.abs(a - off) ? b : a));
    if (notify) { changed('tl'); renderMusic(); toast('Video bắt đầu đúng vào một nhịp nhạc.'); }
  }

  // ---------- Bảng chỉnh ----------
  function renderInspector() {
    const box = $('#insp');
    if (!box) return;
    renderTrPane();
    renderCam();
    if (SEL?.type === 'music') return musicInspector(box);
    if (SEL?.type === 'text') return textInspector(box, E.texts.find((t) => t.id === SEL.id));
    if (SEL?.type === 'sticker') return stickerInspector(box, E.stickers.find((x) => x.id === SEL.id));
    const c = SEL?.type === 'clip' ? E.clips.find((x) => x.id === SEL.id) : null;
    if (!c) {
      box.innerHTML = `<h3>Chỉnh sửa</h3><p class="muted">Bấm vào một clip hoặc khối chữ trên dòng thời gian để chỉnh.</p>
        <div class="row">${Object.entries(PRESETS).map(([k, p]) => `<button data-preset="${k}">＋ ${esc(p.label)}</button>`).join('')}</div>`;
      $$('[data-preset]', box).forEach((b) => (b.onclick = () => addText(b.dataset.preset)));
      return;
    }
    const i = E.clips.indexOf(c);
    const isLast = i === E.clips.length - 1;
    const sp = +c.speed || 1;
    box.innerHTML = `
      <div class="row"><h3 style="margin:0">Clip ${i + 1}</h3><span class="muted small" title="${esc(c.name)}">${esc((c.name || '').slice(0, 28))} · gốc ${c.duration.toFixed(1)}s · ${c.width}×${c.height}</span></div>
      <div class="grid g2 mt">
        <label>Bắt đầu từ giây<div class="row" style="gap:4px;flex-wrap:nowrap"><input type="number" id="c-in" step="0.1" min="0" value="${c.in.toFixed(2)}"><button id="c-in-now" title="Lấy vị trí vạch đỏ">⌖</button></div></label>
        <label>Kết thúc ở giây<div class="row" style="gap:4px;flex-wrap:nowrap"><input type="number" id="c-out" step="0.1" value="${c.out.toFixed(2)}"><button id="c-out-now" title="Lấy vị trí vạch đỏ">⌖</button></div></label>
      </div>
      <p class="muted small" style="margin-top:-4px">Dùng ${(c.out - c.in).toFixed(1)}s / ${c.duration.toFixed(1)}s của clip gốc → dài ${((c.out - c.in) / sp).toFixed(2)}s trong video.${c.in > 0.05 || c.out < c.duration - 0.05 ? ` <button class="small" id="c-full" title="Bỏ phần cắt, dùng lại cả clip">↔ Dùng cả clip</button>` : ''}</p>
      <label>Tốc độ: <b id="c-spv">${sp}x</b> ${sp > 1 ? '(tua nhanh)' : sp < 1 ? '(chậm)' : ''}
        <input type="range" id="c-sp" min="0.25" max="4" step="0.05" value="${sp}"></label>
      <div class="row" style="gap:4px">${SPEEDS.map((v) => `<button class="small ${v === sp ? 'primary' : ''}" data-sp="${v}">${v}x</button>`).join('')}</div>
      <label class="mt">Số nhịp nhạc cho clip này (dùng với nút "Mỗi clip N nhịp")
        <div class="row" style="gap:4px;flex-wrap:nowrap"><button id="c-bm">－</button><input id="c-beats" type="number" min="0" max="64" value="${c.beats || 0}" style="width:70px;text-align:center"><button id="c-bp">＋</button><span class="muted small">0 = theo mặc định</span></div></label>
      <details class="ed-sec" ${secOpen('tr') ? 'open' : ''} data-sec="tr"><summary>Chuyển cảnh sang clip ${i + 2}: <span class="muted">${isLast ? '(clip cuối)' : esc(TR_LABEL[c.transition || 'cut'] || c.transition)}</span></summary>
      ${isLast ? '<p class="muted small">Clip cuối không có chuyển cảnh. Chọn clip khác để đặt chuyển cảnh.</p>' : `
        <div class="row" style="gap:6px;align-items:flex-end">
          <label style="flex:1;margin:0">Thời gian chuyển: <b id="c-trdv">${(+c.transitionDur || 0.3).toFixed(2)}s</b><input type="range" id="c-trd" min="0.1" max="1.2" step="0.05" value="${+c.transitionDur || 0.3}" ${(c.transition || 'cut') === 'cut' ? 'disabled' : ''}></label>
          <button class="small" id="c-tr-prev" ${(c.transition || 'cut') === 'cut' ? 'disabled' : ''}>▶ Xem thử chuyển cảnh</button>
        </div>
        <video id="c-tr-video" class="tr-prev" muted playsinline loop style="display:none"></video>
        <div class="row" style="gap:4px;margin-top:6px">
          <button class="small" id="c-tr-all">Dùng kiểu này cho mọi clip</button>
          <button class="small" id="c-tr-rand" title="Mỗi điểm nối một kiểu ngẫu nhiên trong nhóm Hot">🎲 Ngẫu nhiên cho mọi clip</button>
          <button class="small" id="c-tr-none">Bỏ hết chuyển cảnh</button>
        </div>
        ${TR_GROUPS.map(([g, list]) => `<div class="tr-grp">${g}</div><div class="tr-grid">${list.map(([v, l, ic]) =>
          `<button class="tr-cell ${v === (c.transition || 'cut') ? 'on' : ''}" data-tr="${v}" title="${esc(l)}"><b>${ic}</b>${esc(l)}</button>`).join('')}</div>`).join('')}`}
      </details>
      <details class="ed-sec" ${secOpen('look') ? 'open' : ''} data-sec="look"><summary>Bộ lọc & chỉnh màu ${c.filter && c.filter !== 'none' ? `<span class="muted">· ${esc((FILTERS_UI.find((x) => x[0] === c.filter) || [])[1] || '')}</span>` : ''}</summary>
        <div class="flt-grid">${FILTERS_UI.map(([k, l, css]) => `<button class="flt-cell ${k === (c.filter || 'none') ? 'on' : ''}" data-flt="${k}"><img src="${c.thumbUrl || ''}" style="filter:${css}" alt="">${l}</button>`).join('')}</div>
        <div class="grid g2 mt">
          ${[['bright', 'Độ sáng', -100], ['contrast', 'Tương phản', -100], ['sat', 'Độ bão hòa', -100], ['temp', 'Nhiệt độ màu (lạnh ↔ ấm)', -100], ['vignette', 'Tối góc', 0]].map(([k, l, mn]) =>
            `<label>${l}: <b>${(c.adjust || {})[k] || 0}</b><input type="range" data-adj="${k}" min="${mn}" max="100" value="${(c.adjust || {})[k] || 0}"></label>`).join('')}
        </div>
        <div class="row" style="gap:4px"><button class="small" id="c-look-all">Dùng màu này cho mọi clip</button><button class="small" id="c-look-reset">Đặt lại màu</button></div>
      </details>
      <details class="ed-sec" ${secOpen('fx') ? 'open' : ''} data-sec="fx"><summary>Chuyển động, hiệu ứng, tua ngược, dừng hình</summary>
        <div class="grid g2">
          <label>Chuyển động máy quay<select id="c-motion">${MOTIONS.map(([k, l]) => `<option value="${k}" ${k === (c.motion || 'none') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label>Hiệu ứng<select id="c-effect">${EFFECTS.map(([k, l]) => `<option value="${k}" ${k === (c.effect || 'none') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="row" style="gap:6px;margin:0"><input type="checkbox" id="c-rev" ${c.reverse ? 'checked' : ''} style="width:auto"> Tua ngược (phát lùi)</label>
          <label>Dừng hình ở cuối: <b>${(+c.freeze || 0).toFixed(1)}s</b><input type="range" id="c-freeze" min="0" max="3" step="0.1" value="${+c.freeze || 0}"></label>
        </div>
        <p class="muted small">"Theo nhịp" cần có nhạc nền đã dò nhịp. Khung xem trước chỉ mô phỏng gần đúng, bấm <b>Xem thử chính xác</b> để thấy đúng hiệu ứng.</p>
      </details>
      <div class="row mt">
        <button id="c-split">✂ Tách tại vạch đỏ</button><button id="c-dup">⧉ Nhân bản</button>
        <button id="c-audio" title="Lưu tiếng của clip này thành file nhạc để dùng làm nhạc nền" ${c.hasAudio ? '' : 'disabled'}>🎵 Lấy tiếng làm nhạc</button>
        <button id="c-left" ${i === 0 ? 'disabled' : ''}>◀ Lên trước</button><button id="c-right" ${isLast ? 'disabled' : ''}>Ra sau ▶</button>
        <div class="spacer"></div><button class="danger" id="c-del">Xóa clip</button>
      </div>
      <div class="row mt" style="gap:4px"><span class="muted small">Thêm chữ:</span>${Object.entries(PRESETS).map(([k, p]) => `<button class="small" data-preset="${k}">＋ ${esc(p.label)}</button>`).join('')}</div>`;
    const set = (fn) => { fn(); c.beats = c.beats || 0; curSeg = -1; changed(); };
    const srcNow = () => { const s = tl().segs.find((x) => x.c.id === c.id); return clamp(s.c.in + (T - s.start) * s.speed, 0, c.duration); };
    if ($('#c-full')) $('#c-full').onclick = () => set(() => { c.in = 0; c.out = c.duration; c.beats = 0; });
    $('#c-in').onchange = (e) => set(() => (c.in = clamp(+e.target.value, 0, c.out - 0.1)));
    $('#c-out').onchange = (e) => set(() => (c.out = clamp(+e.target.value, c.in + 0.1, c.duration)));
    $('#c-in-now').onclick = () => set(() => (c.in = clamp(srcNow(), 0, c.out - 0.1)));
    $('#c-out-now').onclick = () => set(() => (c.out = clamp(srcNow(), c.in + 0.1, c.duration)));
    $('#c-sp').oninput = (e) => { $('#c-spv').textContent = (+e.target.value).toFixed(2) + 'x'; };
    $('#c-sp').onchange = (e) => set(() => (c.speed = +(+e.target.value).toFixed(2)));
    $$('[data-sp]', box).forEach((b) => (b.onclick = () => set(() => (c.speed = +b.dataset.sp))));
    $('#c-bm').onclick = () => set(() => (c.beats = Math.max(0, (c.beats || 0) - 1)));
    $('#c-bp').onclick = () => set(() => (c.beats = Math.min(64, (c.beats || E.music.beatEvery || 2) + (c.beats ? 1 : 0))));
    $('#c-beats').onchange = (e) => set(() => (c.beats = clamp(Math.round(+e.target.value) || 0, 0, 64)));
    $$('details.ed-sec', box).forEach((d) => (d.ontoggle = () => { OPEN_SECS[d.dataset.sec] = d.open; }));
    if (!isLast) {
      const previewTr = async () => {
        const v = $('#c-tr-video'), b = $('#c-tr-prev');
        if (!v || (c.transition || 'cut') === 'cut') return;
        b.disabled = true; b.textContent = 'Đang tạo…';
        try {
          await save(true);
          const r = await api(`/api/edits/${E.id}/preview-transition`, { method: 'POST', body: { cid: c.id } });
          if (!$('#c-tr-video')) return;
          v.src = r.url; v.style.display = 'block'; v.play().catch(() => {});
        } catch (e) { toast(e.message, true); } finally { if ($('#c-tr-prev')) { b.disabled = false; b.textContent = '▶ Xem thử chuyển cảnh'; } }
      };
      $$('[data-tr]', box).forEach((b) => (b.onclick = () => {
        set(() => { c.transition = b.dataset.tr; if (TR_DUR[b.dataset.tr]) c.transitionDur = TR_DUR[b.dataset.tr]; });
        if (b.dataset.tr !== 'cut') setTimeout(previewTr, 0);
      }));
      $('#c-trd').oninput = (e) => { $('#c-trdv').textContent = (+e.target.value).toFixed(2) + 's'; };
      $('#c-trd').onchange = (e) => set(() => (c.transitionDur = +e.target.value));
      $('#c-tr-prev').onclick = previewTr;
      $('#c-tr-all').onclick = () => set(() => E.clips.forEach((x) => { x.transition = c.transition || 'cut'; x.transitionDur = c.transitionDur || 0.3; }));
      $('#c-tr-rand').onclick = () => {
        let last = '';
        set(() => E.clips.forEach((x) => {
          const pool = TR_HOT.filter((k) => k !== last);
          x.transition = last = pool[Math.floor(Math.random() * pool.length)];
          x.transitionDur = TR_DUR[x.transition] || 0.4;
        }));
        toast('Đã đặt chuyển cảnh ngẫu nhiên. Bấm lần nữa để đổi bộ khác.');
      };
      $('#c-tr-none').onclick = () => set(() => E.clips.forEach((x) => (x.transition = 'cut')));
    }
    // Màu & hiệu ứng
    $$('[data-flt]', box).forEach((b) => (b.onclick = () => set(() => (c.filter = b.dataset.flt))));
    $$('[data-adj]', box).forEach((r) => {
      r.oninput = () => { c.adjust = { ...(c.adjust || {}), [r.dataset.adj]: +r.value }; r.parentElement.querySelector('b').textContent = r.value; showFrame(); };
      r.onchange = () => save();
    });
    $('#c-look-all').onclick = () => { E.clips.forEach((x) => { x.filter = c.filter || 'none'; x.adjust = { ...(c.adjust || {}) }; }); changed(); toast('Đã áp màu cho mọi clip.'); };
    $('#c-look-reset').onclick = () => set(() => { c.filter = 'none'; c.adjust = {}; });
    $('#c-motion').onchange = (e) => set(() => (c.motion = e.target.value));
    $('#c-effect').onchange = (e) => {
      if (/beat/.test(e.target.value) && !(E.music.beats || []).length) toast('Hiệu ứng theo nhịp cần nhạc nền đã dò nhịp.', true);
      set(() => (c.effect = e.target.value));
    };
    $('#c-rev').onchange = (e) => set(() => (c.reverse = e.target.checked));
    $('#c-freeze').oninput = (e) => { e.target.parentElement.querySelector('b').textContent = (+e.target.value).toFixed(1) + 's'; };
    $('#c-freeze').onchange = (e) => set(() => (c.freeze = +e.target.value));
    $('#c-split').onclick = splitAtPlayhead;
    $('#c-audio').onclick = () => busy('Đang tách tiếng của clip…', async () => {
      const r = await api(`/api/edits/${E.id}/clips/${c.id}/extract-audio`, { method: 'POST' });
      await useMusicFile(r.file);
      toast('Đã lưu tiếng của clip thành nhạc "' + r.file + '" và đặt làm nhạc nền.');
    });
    $('#c-dup').onclick = async () => { await save(true); const r = await api(`/api/edits/${E.id}/clips/${c.id}/duplicate`, { method: 'POST' }); E.clips = r.clips; curSeg = -1; renderTimeline(); renderInspector(); };
    $('#c-left').onclick = () => set(() => { E.clips.splice(i, 1); E.clips.splice(i - 1, 0, c); });
    $('#c-right').onclick = () => set(() => { E.clips.splice(i, 1); E.clips.splice(i + 1, 0, c); });
    $('#c-del').onclick = () => { SEL = { type: 'clip', id: c.id }; deleteSel(); };
    $$('[data-preset]', box).forEach((b) => (b.onclick = () => addText(b.dataset.preset)));
  }

  function textInspector(box, t) {
    if (!t) { SEL = null; return renderInspector(); }
    box.innerHTML = `
      <div class="row"><h3 style="margin:0">Chữ</h3><div class="spacer"></div><button class="danger small" id="tx-del">Xóa chữ</button></div>
      <label class="mt">Nội dung (Enter để xuống dòng)<textarea id="tx-text" rows="2">${esc(t.text)}</textarea></label>
      <p class="muted small" style="margin-top:-6px">Emoji (😍👇) không hiện được trong video xuất ra nên sẽ tự bỏ.</p>
      <div class="row" style="gap:4px">${Object.entries(PRESETS).map(([k, p]) => `<button class="small" data-style="${k}">${esc(p.label)}</button>`).join('')}</div>
      <div class="grid g2 mt">
        <label>Phông chữ<select id="tx-font">${fonts.map((f) => `<option value="${esc(f.id)}" ${f.id === t.font ? 'selected' : ''} style="font-family:${fontFamily(f.id)}">${esc(f.name)}${f.user ? ' ★' : ''}</option>`).join('')}</select></label>
        <label>Thêm phông (.ttf, .otf)<input type="file" id="tx-upfont" accept=".ttf,.otf" multiple></label>
        <label>Cỡ chữ: <b>${t.size}</b><input type="range" id="tx-size" min="24" max="220" value="${t.size}"></label>
        <label>Màu chữ<input type="color" id="tx-color" value="${t.color}"></label>
        <label>Viền chữ: <b>${t.stroke}</b><input type="range" id="tx-stroke" min="0" max="16" value="${t.stroke}"></label>
        <label>Màu viền<input type="color" id="tx-scolor" value="${t.strokeColor || '#000000'}"></label>
      </div>
      <div class="row small">
        <label class="row" style="margin:0;gap:4px"><input type="checkbox" id="tx-box" ${t.box ? 'checked' : ''} style="width:auto"> Nền chữ</label>
        <input type="color" id="tx-bcolor" value="${t.boxColor || '#000000'}" style="width:44px;padding:2px">
        <input type="range" id="tx-bop" min="0.1" max="1" step="0.05" value="${t.boxOpacity ?? 0.55}" style="width:110px" title="Độ đậm nền">
        <label class="row" style="margin:0;gap:4px"><input type="checkbox" id="tx-shadow" ${t.shadow ? 'checked' : ''} style="width:auto"> Bóng đổ</label>
      </div>
      <div class="row mt" style="gap:4px"><span class="muted small">Vị trí (hoặc kéo chữ trên khung):</span>
        <button class="small" data-y="0.15">Trên</button><button class="small" data-y="0.5">Giữa</button><button class="small" data-y="0.82">Dưới</button></div>
      <div class="grid g3 mt">
        <label>Hiện từ giây<input type="number" id="tx-start" step="0.1" min="0" value="${t.start.toFixed(2)}"></label>
        <label>Đến giây<input type="number" id="tx-end" step="0.1" min="0" value="${t.end.toFixed(2)}"></label>
        <label>Hiệu ứng<select id="tx-anim"><option value="none">Không</option><option value="fade">Hiện mờ dần</option><option value="pop">Bật nảy</option></select></label>
      </div>
      <div class="row" style="gap:4px"><button class="small" id="tx-at">Bắt đầu tại vạch đỏ</button><button class="small" id="tx-clip">Khớp theo clip đang xem</button><button class="small" id="tx-all">Suốt cả video</button></div>`;
    $('#tx-anim').value = t.anim || 'fade';
    const upd = (fn, rerenderInsp = false) => { fn(); renderOverlay(); renderTimeline(); if (rerenderInsp) renderInspector(); save(); };
    $('#tx-text').oninput = (e) => { t.text = e.target.value; renderOverlay(); renderTimeline(); save(); };
    $('#tx-font').onchange = (e) => upd(() => (t.font = e.target.value));
    $('#tx-size').oninput = (e) => { t.size = +e.target.value; e.target.previousElementSibling.textContent = t.size; renderOverlay(); save(); };
    $('#tx-color').oninput = (e) => { t.color = e.target.value; renderOverlay(); save(); };
    $('#tx-stroke').oninput = (e) => { t.stroke = +e.target.value; e.target.previousElementSibling.textContent = t.stroke; renderOverlay(); save(); };
    $('#tx-scolor').oninput = (e) => { t.strokeColor = e.target.value; renderOverlay(); save(); };
    $('#tx-box').onchange = (e) => upd(() => (t.box = e.target.checked));
    $('#tx-bcolor').oninput = (e) => { t.boxColor = e.target.value; renderOverlay(); save(); };
    $('#tx-bop').oninput = (e) => { t.boxOpacity = +e.target.value; renderOverlay(); save(); };
    $('#tx-shadow').onchange = (e) => upd(() => (t.shadow = e.target.checked));
    $$('[data-y]', box).forEach((b) => (b.onclick = () => upd(() => { t.y = +b.dataset.y; t.x = 0.5; })));
    $$('[data-style]', box).forEach((b) => (b.onclick = () => upd(() => { const p = { ...PRESETS[b.dataset.style] }; delete p.label; Object.assign(t, p); }, true)));
    $('#tx-start').onchange = (e) => upd(() => { const len = t.end - t.start; t.start = Math.max(0, +e.target.value); if (t.end <= t.start) t.end = t.start + len; }, true);
    $('#tx-end').onchange = (e) => upd(() => (t.end = Math.max(t.start + 0.2, +e.target.value)), true);
    $('#tx-anim').onchange = (e) => upd(() => (t.anim = e.target.value));
    $('#tx-at').onclick = () => upd(() => { const len = t.end - t.start; t.start = +T.toFixed(2); t.end = t.start + len; }, true);
    $('#tx-clip').onclick = () => upd(() => { const s = segAt(T, tl().segs); if (s) { t.start = +s.start.toFixed(2); t.end = +s.end.toFixed(2); } }, true);
    $('#tx-all').onclick = () => upd(() => { t.start = 0; t.end = +tl().total.toFixed(2); }, true);
    $('#tx-del').onclick = () => { E.texts = E.texts.filter((x) => x.id !== t.id); SEL = null; changed(); };
    $('#tx-upfont').onchange = (e) => busy('Đang thêm phông…', async () => {
      const fd = new FormData(); [...e.target.files].forEach((f) => fd.append('files', f));
      await api('/api/fonts', { method: 'POST', body: fd });
      fonts = await api('/api/fonts'); fonts.forEach(loadFont);
      const added = fonts.filter((f) => f.user).pop();
      if (added) t.font = added.id;
      renderInspector(); renderOverlay(); save();
      toast('Đã thêm phông. Phông phải có dấu tiếng Việt thì chữ mới hiện đúng.');
    });
  }

  // ---------- Nhãn dán ----------
  const ANIMS_ST = [['pop', 'Bật lên'], ['fade', 'Hiện mờ'], ['bounce', 'Nhún nhảy'], ['shake', 'Lắc'], ['none', 'Không']];
  async function builtinFile(item) {
    const name = 'builtin-' + item.key + '.png';
    if (stickerLib.some((x) => x.name === name)) return name;
    const blob = await rasterizeSticker(item.svg, 640);
    const fd = new FormData(); fd.append('files', blob, name);
    const r = await api('/api/stickers?builtin=' + item.key, { method: 'POST', body: fd });
    stickerLib = r.list;
    return name;
  }
  function addSticker(file) {
    const { total } = tl();
    const start = clamp(T, 0, Math.max(0, total - 0.3));
    const st = { id: Math.random().toString(36).slice(2, 10), file, x: 0.5, y: 0.62, w: 0.32, rot: 0, opacity: 1, flip: false, start: r3(start), end: r3(Math.min(start + 2, Math.max(total, start + 0.5))), anim: 'pop' };
    addStickerHook?.(st);
    E.stickers.push(st);
    SEL = { type: 'sticker', id: st.id };
    changed();
  }
  function openStickerPicker() {
    stopIfPlaying();
    const own = () => stickerLib.filter((x) => !x.builtin);
    const d = dialog(`
      <div class="row"><h3 style="margin:0">Chèn nhãn dán</h3><div class="spacer"></div><button class="small" data-x>Đóng</button></div>
      <p class="muted small">Bấm vào nhãn dán để chèn tại vạch đỏ. Sau đó kéo trên khung hình để đặt chỗ, kéo chấm góc để đổi cỡ.</p>
      <h4 class="mt">Bộ có sẵn</h4>
      <div class="stk-grid" id="stk-builtin">${BUILTIN_STICKERS.map((s, i) => `<button class="stk-cell" data-b="${i}" title="${esc(s.label)}">${s.svg.replace('<svg ', '<svg preserveAspectRatio="xMidYMid meet" ')}</button>`).join('')}</div>
      <div class="row mt"><h4 style="margin:0">Nhãn dán của bạn</h4><div class="spacer"></div>
        <label class="btn small" style="margin:0">＋ Tải ảnh lên (PNG nền trong suốt, WebP, GIF)<input type="file" id="stk-up" accept=".png,.webp,.gif,.jpg,.jpeg" multiple hidden></label></div>
      <div class="stk-grid" id="stk-own"></div>
      <p class="muted small">Mẹo: ảnh PNG nền trong suốt đẹp nhất. GIF động sẽ chạy lặp lại trong video.</p>`, (dl) => {
      dl.style.width = 'min(760px, 94vw)';
    });
    const drawOwn = () => {
      const box = d.querySelector('#stk-own');
      box.innerHTML = own().map((x) => `<div class="stk-cell" data-f="${esc(x.name)}"><img src="${x.url}" alt=""><span class="stk-del" data-del="${esc(x.name)}" title="Xóa khỏi thư viện">×</span></div>`).join('') || '<span class="muted small">Chưa có. Tải ảnh lên để dùng lại cho các video sau.</span>';
      box.querySelectorAll('[data-f]').forEach((el) => (el.onclick = (e) => {
        if (e.target.dataset.del) return;
        d.close(); addSticker(el.dataset.f);
      }));
      box.querySelectorAll('[data-del]').forEach((el) => (el.onclick = async () => {
        if (!confirm('Xóa nhãn dán này khỏi thư viện?')) return;
        stickerLib = await api('/api/stickers/' + encodeURIComponent(el.dataset.del), { method: 'DELETE' });
        drawOwn();
      }));
    };
    drawOwn();
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelectorAll('[data-b]').forEach((el) => (el.onclick = async () => {
      try { const name = await builtinFile(BUILTIN_STICKERS[+el.dataset.b]); d.close(); addSticker(name); } catch (e) { toast(e.message, true); }
    }));
    d.querySelector('#stk-up').onchange = async (e) => {
      const files = [...e.target.files]; if (!files.length) return;
      const fd = new FormData(); files.forEach((x) => fd.append('files', x));
      try { const r = await api('/api/stickers', { method: 'POST', body: fd }); stickerLib = r.list; drawOwn(); toast('Đã thêm ' + r.added.length + ' nhãn dán'); } catch (er) { toast(er.message, true); }
    };
  }
  function stickerInspector(box, st) {
    if (!st) { SEL = null; return renderInspector(); }
    box.innerHTML = `
      <div class="row"><h3 style="margin:0">Nhãn dán</h3><div class="spacer"></div><button class="small" id="sk-swap">Đổi hình</button><button class="danger small" id="sk-del">Xóa</button></div>
      <div class="stk-prev"><img src="/files/stickers/${encodeURIComponent(st.file)}" alt=""></div>
      <div class="grid g2 mt">
        <label>Cỡ: <b>${Math.round(st.w * 100)}%</b> chiều ngang<input type="range" id="sk-w" min="4" max="120" value="${Math.round(st.w * 100)}"></label>
        <label>Xoay: <b>${st.rot || 0}°</b><input type="range" id="sk-rot" min="-180" max="180" value="${st.rot || 0}"></label>
        <label>Độ trong: <b>${Math.round((st.opacity ?? 1) * 100)}%</b><input type="range" id="sk-op" min="10" max="100" value="${Math.round((st.opacity ?? 1) * 100)}"></label>
        <label>Hiệu ứng<select id="sk-anim">${ANIMS_ST.map(([k, l]) => `<option value="${k}" ${k === st.anim ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Hiện từ (giây)<input type="number" step="0.05" id="sk-start" value="${st.start}"></label>
        <label>Đến (giây)<input type="number" step="0.05" id="sk-end" value="${st.end}"></label>
      </div>
      <div class="row" style="gap:4px">
        <button class="small" id="sk-flip">⇋ Lật ngang</button>
        <button class="small" id="sk-at">Bắt đầu tại vạch đỏ</button>
        <button class="small" id="sk-beat">Khớp 2 nhịp từ vạch đỏ</button>
        <button class="small" id="sk-dup">⧉ Nhân bản</button>
      </div>
      <div class="row mt" style="gap:4px">${[['Trên', 0.5, 0.2], ['Giữa', 0.5, 0.5], ['Dưới', 0.5, 0.78], ['Góc trái', 0.2, 0.3], ['Góc phải', 0.8, 0.3]].map(([l, x, y]) => `<button class="small" data-pos="${x},${y}">${l}</button>`).join('')}</div>`;
    const upd = (fn) => { fn(); renderOverlay(); renderTimeline(); save(); };
    const rng = (id, fn) => ($(id).oninput = (e) => { fn(+e.target.value); e.target.parentElement.querySelector('b').textContent = id === '#sk-rot' ? e.target.value + '°' : e.target.value + '%'; renderOverlay(); save(); });
    rng('#sk-w', (v) => (st.w = v / 100));
    rng('#sk-rot', (v) => (st.rot = v));
    rng('#sk-op', (v) => (st.opacity = v / 100));
    $('#sk-anim').onchange = (e) => upd(() => (st.anim = e.target.value));
    $('#sk-start').onchange = (e) => upd(() => { const len = st.end - st.start; st.start = Math.max(0, +e.target.value); if (st.end <= st.start) st.end = st.start + len; });
    $('#sk-end').onchange = (e) => upd(() => (st.end = Math.max(st.start + 0.1, +e.target.value)));
    $('#sk-flip').onclick = () => upd(() => (st.flip = !st.flip));
    $('#sk-at').onclick = () => { const len = st.end - st.start; st.start = r3(T); st.end = r3(T + len); changed(); };
    $('#sk-beat').onclick = () => {
      const bs = relBeats(); const every = E.music.beatEvery || 2;
      if (!bs.length) return toast('Chọn nhạc nền trước để có nhịp.', true);
      const i = bs.findIndex((b) => b >= T - 0.05); if (i < 0) return;
      st.start = r3(bs[i]); st.end = r3(bs[Math.min(bs.length - 1, i + 2)] > st.start ? bs[Math.min(bs.length - 1, i + 2)] : st.start + 1);
      void every; changed();
    };
    $('#sk-dup').onclick = () => { const c = { ...st, id: Math.random().toString(36).slice(2, 10), start: st.end, end: st.end + (st.end - st.start) }; E.stickers.push(c); SEL = { type: 'sticker', id: c.id }; changed(); };
    $('#sk-del').onclick = () => { E.stickers = E.stickers.filter((x) => x.id !== st.id); SEL = null; changed(); };
    $('#sk-swap').onclick = () => { const keep = st; E.stickers = E.stickers.filter((x) => x.id !== st.id); openStickerPickerReplace(keep); };
    $$('[data-pos]').forEach((b) => (b.onclick = () => upd(() => { [st.x, st.y] = b.dataset.pos.split(',').map(Number); })));
  }
  // Đổi hình: mở bảng chọn, hình mới giữ nguyên vị trí, cỡ và thời gian
  function openStickerPickerReplace(old) {
    const before = E.stickers.length;
    const restore = () => { if (E.stickers.length === before) { E.stickers.push(old); SEL = { type: 'sticker', id: old.id }; changed(); } };
    const origAdd = addStickerHook;
    addStickerHook = (st) => { Object.assign(st, { x: old.x, y: old.y, w: old.w, rot: old.rot, opacity: old.opacity, flip: old.flip, start: old.start, end: old.end, anim: old.anim }); };
    openStickerPicker();
    const dl = [...document.querySelectorAll('dialog')].pop();
    dl.addEventListener('close', () => { addStickerHook = origAdd; setTimeout(restore, 0); });
  }
  let addStickerHook = null;

  // ---------- Tách nhạc từ video ----------
  async function useMusicFile(file) {
    musicList = await api('/api/music');
    Object.assign(E.music, { file, offset: 0, beats: [], start: 0, len: 0 }); MUSIC = null;
    renderMusic(); renderTimeline(); save(); loadMusic(true);
  }
  function extractMusicDialog() {
    stopIfPlaying();
    const d = dialog(`
      <h3>🎬 Tách nhạc từ video</h3>
      <p class="muted small">Chọn một video (mp4, mov, webm…). Tool lấy phần âm thanh, lưu thành file mp3 trong thư viện nhạc và đặt làm nhạc nền. Chỉ dùng nhạc bạn được phép dùng: nhạc có bản quyền có thể khiến video bị tắt tiếng hoặc gỡ.</p>
      <label class="mt">Video<input type="file" id="mx-file" accept="video/*,.mp4,.mov,.webm,.mkv,.m4v"></label>
      <video id="mx-prev" controls style="width:100%;max-height:220px;display:none;background:#000;border-radius:8px"></video>
      <div class="grid g2 mt">
        <label>Tên file nhạc<input id="mx-name" placeholder="Tự đặt theo tên video"></label>
        <span></span>
        <label>Lấy từ giây (để trống = từ đầu)<div class="row" style="gap:4px"><input type="number" step="0.1" min="0" id="mx-start"><button class="small" id="mx-s" type="button">Lấy vị trí đang xem</button></div></label>
        <label>Đến giây (để trống = hết video)<div class="row" style="gap:4px"><input type="number" step="0.1" min="0" id="mx-end"><button class="small" id="mx-e" type="button">Lấy vị trí đang xem</button></div></label>
      </div>
      <div class="row mt"><div class="spacer"></div><button data-x>Hủy</button><button class="primary" id="mx-go">Tách nhạc</button></div>`);
    const v = d.querySelector('#mx-prev');
    let url = '';
    d.addEventListener('close', () => url && URL.revokeObjectURL(url));
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('#mx-file').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(f); v.src = url; v.style.display = 'block';
      if (!d.querySelector('#mx-name').value) d.querySelector('#mx-name').value = f.name.replace(/\.[^.]+$/, '');
    };
    d.querySelector('#mx-s').onclick = () => (d.querySelector('#mx-start').value = v.currentTime.toFixed(1));
    d.querySelector('#mx-e').onclick = () => (d.querySelector('#mx-end').value = v.currentTime.toFixed(1));
    d.querySelector('#mx-go').onclick = async () => {
      const f = d.querySelector('#mx-file').files[0];
      if (!f) return toast('Chọn video trước.', true);
      const fd = new FormData();
      fd.append('video', f);
      fd.append('name', d.querySelector('#mx-name').value);
      fd.append('start', d.querySelector('#mx-start').value || '0');
      fd.append('end', d.querySelector('#mx-end').value || '0');
      d.close();
      await busy('Đang tách nhạc từ video…', async () => {
        const r = await api('/api/music/extract', { method: 'POST', body: fd });
        await useMusicFile(r.file);
        toast(`Đã tách được ${r.duration.toFixed(1)} giây nhạc: ${r.file}`);
      });
    };
  }

  // ---------- Bố cục kiểu trình edit máy tính: tab bên trái ----------
  const CC_TABS = [['media', '🎞', 'Media'], ['audio', '🎵', 'Âm thanh', 'Nhạc'], ['text', 'T', 'Chữ'], ['sticker', '★', 'Nhãn dán', 'Nhãn'], ['trans', '⇄', 'Chuyển cảnh', 'Chuyển'], ['cap', '💬', 'Phụ đề'], ['out', '⬆', 'Xuất']];
  function setTab(k) {
    if (!CC_TABS.some((x) => x[0] === k)) k = 'media';
    localStorage.ccTab = k;
    $$('.cc-tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === k));
    $$('.cc-pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === k));
    if (k === 'sticker') renderStkPane();
    if (k === 'trans') renderTrPane();
  }
  window.addEventListener('hashchange', () => { if (!/^#edits\/./.test(location.hash)) document.body.classList.remove('cc-mode'); });
  function renderMedia() {
    const box = $('#cc-media');
    if (!box) return;
    const used = (m) => E.clips.some((c) => c.file === m.file);
    box.innerHTML = (E.media || []).map((m) => `
      <div class="cc-mi${SRC?.id === m.id ? ' sel' : ''}" data-mid="${m.id}" draggable="true" title="${esc(m.name || '')} · bấm để xem, kéo xuống dòng thời gian để dùng">
        <span class="cc-th" style="background-image:url('${m.thumbUrl || ''}')">
          <em>${fmt(m.duration).replace(/\.\d$/, '')}</em>
          ${used(m) ? '<b class="cc-used" title="Đã có trên dòng thời gian">✓</b>' : ''}
          <button class="cc-add" data-addm="${m.id}" title="Thêm vào dòng thời gian">＋</button>
          <button class="cc-mdel" data-delm="${m.id}" title="Bỏ khỏi thư viện">×</button>
        </span>
        <span class="cc-mn">${esc((m.name || 'Video').replace(/\.[a-z0-9]+$/i, ''))}</span>
      </div>`).join('') || '<p class="muted small">Chưa có video. Bấm ＋ Nhập hoặc kéo thả file vào đây.</p>';
    $$('[data-mid]', box).forEach((el) => {
      const m = E.media.find((x) => x.id === el.dataset.mid);
      el.onclick = (e) => { if (e.target.closest('button')) return; enterSource(m); };
      el.ondragstart = (e) => { e.dataTransfer.setData('text/mid', m.id); e.dataTransfer.effectAllowed = 'copy'; document.body.classList.add('cc-dragging'); };
      el.ondragend = () => { document.body.classList.remove('cc-dragging'); $('#tl-ins')?.classList.remove('on'); };
    });
    $$('[data-addm]', box).forEach((b) => (b.onclick = () => addFromMedia(b.dataset.addm, insertAfterPlayhead())));
    $$('[data-delm]', box).forEach((b) => (b.onclick = async () => {
      const m = E.media.find((x) => x.id === b.dataset.delm);
      if (!confirm(used(m) ? `Bỏ "${m.name}" khỏi thư viện? Clip đã đặt trên dòng thời gian vẫn giữ nguyên.` : `Bỏ "${m.name}" khỏi thư viện và xóa file?`)) return;
      if (SRC?.id === m.id) exitSource();
      await save(true);
      const r = await api(`/api/edits/${E.id}/media/${m.id}`, { method: 'DELETE' });
      E.media = r.media; renderMedia();
    }));
  }
  // Nút ＋: chèn ngay sau clip đang nằm dưới vạch đỏ
  function insertAfterPlayhead() {
    const { segs } = tl();
    if (!segs.length) return 0;
    return segAt(T, segs).i + 1;
  }
  // Chèn trước clip mà thời điểm t rơi vào nửa đầu của nó
  function insertIndexAt(t) {
    const { segs } = tl();
    const i = segs.findIndex((s) => t < s.start + s.len / 2);
    return i < 0 ? segs.length : i;
  }
  async function importMedia(files) {
    if (!files.length) return;
    await busy(`Đang nhập ${files.length} video…`, async () => {
      await save(true);
      const r = await api(`/api/edits/${E.id}/media`, { method: 'POST', body: (() => { const fd = new FormData(); files.forEach((f) => fd.append('clips', f)); return fd; })() });
      E.media = r.media;
      setTab('media'); renderMedia();
      toast(`Đã nhập ${r.added.length} video vào thư viện. Kéo xuống dòng thời gian để dùng.`);
    });
  }
  async function addFromMedia(mid, index) {
    stopIfPlaying();
    try {
      await save(true);
      const r = await api(`/api/edits/${E.id}/clips/from-media`, { method: 'POST', body: { mediaId: mid, index } });
      exitSource();
      E.clips = r.clips; E.media = r.media; E.clips.forEach((c) => KNOWN.add(c.id));
      SEL = { type: 'clip', id: r.clipId }; curSeg = -1;
      const s = tl().segs.find((x) => x.c.id === r.clipId);
      T = s ? s.start + 0.001 : T;
      changed();
    } catch (e) { toast(e.message, true); }
  }
  // Xem thử một video trong thư viện ngay ở khung xem (chưa đụng tới dòng thời gian)
  function ensurePvx() {
    const st = $('#stage');
    let x = $('#pvx'), b = $('#stage .xt-badge');
    if (!x) {
      x = document.createElement('video'); x.id = 'pvx'; x.playsInline = true; x.preload = 'auto';
      b = document.createElement('div'); b.className = 'xt-badge';
      st.append(x, b);
    }
    return { x, b, st };
  }
  function enterSource(m) {
    stop();
    if (XT) exitExact();
    const { x, b, st } = ensurePvx();
    SRC = m;
    b.innerHTML = `🎞 ${esc((m.name || 'Video').replace(/\.[a-z0-9]+$/i, '').slice(0, 22))} <button class="small primary" title="Chèn vào dòng thời gian tại vạch đỏ">＋ Thêm</button><button class="small" title="Quay về xem dòng thời gian">✕</button>`;
    const [add, close] = b.querySelectorAll('button');
    add.onclick = () => addFromMedia(m.id, insertAfterPlayhead());
    close.onclick = () => exitSource();
    x.src = m.url; x.muted = false; x.volume = 1;
    x.onended = () => { if (PLAY && SRC) stop(); };
    x.onloadedmetadata = () => { if (SRC === m) { x.currentTime = 0.05; srcUi(); } };
    st.classList.add('exact', 'src');
    renderMedia(); srcUi();
  }
  function exitSource() {
    if (!SRC) return;
    stop(); SRC = null;
    const st = $('#stage'); if (st) st.classList.remove('exact', 'src');
    $('#pvx')?.pause();
    curSeg = -1; renderMedia(); showFrame(); renderOverlay(); updatePlayhead();
  }
  function srcUi() {
    const x = $('#pvx'), sk = $('#ed-seek');
    if (!x || !SRC) return;
    const dur = SRC.duration || x.duration || 0;
    $('#ed-time').textContent = `${fmt(x.currentTime || 0)} / ${fmt(dur)}`;
    if (sk) { sk.max = Math.max(0.01, dur).toFixed(2); sk.value = (x.currentTime || 0).toFixed(2); sk.style.setProperty('--p', (dur ? ((x.currentTime || 0) / dur) * 100 : 0).toFixed(2) + '%'); }
  }
  function srcSeek(t) { const x = $('#pvx'); if (!x || !SRC) return; x.currentTime = clamp(t, 0, SRC.duration || x.duration || 0); srcUi(); }

  function renderTpls() {
    const box = $('#cc-tpls');
    if (!box) return;
    box.innerHTML = Object.entries(PRESETS).map(([k, p]) => {
      const st = [`font-family:${fontFamily(p.font)},Arial,sans-serif`, `color:${p.color}`];
      if (p.stroke) st.push(`-webkit-text-stroke:${Math.min(3, p.stroke / 3)}px ${p.strokeColor || '#000'}`, 'paint-order:stroke fill');
      if (p.box) st.push(`background:${p.boxColor}`, 'padding:0 6px', 'border-radius:3px');
      return `<button class="cc-tpl" data-preset="${k}"><span style="${st.join(';')}">Aa</span><small>${esc(p.label)}</small></button>`;
    }).join('');
    $$('[data-preset]', box).forEach((b) => (b.onclick = () => addText(b.dataset.preset)));
  }
  function renderStkPane() {
    const box = $('#cc-stk');
    if (!box) return;
    const own = stickerLib.filter((x) => !x.builtin);
    box.innerHTML = `
      <div class="stk-grid cc-sg">${BUILTIN_STICKERS.map((s, i) => `<button class="stk-cell" data-b="${i}" title="${esc(s.label)}">${s.svg.replace('<svg ', '<svg preserveAspectRatio="xMidYMid meet" ')}</button>`).join('')}</div>
      <div class="row mt"><b class="small">Của bạn</b><div class="spacer"></div><label class="btn small" style="margin:0">＋ Tải lên<input type="file" id="cc-stk-up" accept=".png,.webp,.gif,.jpg,.jpeg" multiple hidden></label></div>
      <div class="stk-grid cc-sg">${own.map((x) => `<button class="stk-cell" data-f="${esc(x.name)}"><img src="${x.url}" alt=""></button>`).join('') || '<span class="muted small">Chưa có. PNG nền trong suốt hoặc GIF động.</span>'}</div>`;
    $$('[data-b]', box).forEach((el) => (el.onclick = async () => {
      try { addSticker(await builtinFile(BUILTIN_STICKERS[+el.dataset.b])); } catch (e) { toast(e.message, true); }
    }));
    $$('[data-f]', box).forEach((el) => (el.onclick = () => addSticker(el.dataset.f)));
    $('#cc-stk-up').onchange = async (e) => {
      const files = [...e.target.files]; if (!files.length) return;
      const fd = new FormData(); files.forEach((x) => fd.append('files', x));
      try { const r = await api('/api/stickers', { method: 'POST', body: fd }); stickerLib = r.list; renderStkPane(); toast('Đã thêm ' + r.added.length + ' nhãn dán'); } catch (er) { toast(er.message, true); }
    };
  }
  function renderHeads() {
    const box = $('#tl-heads');
    if (!box) return;
    const rows = [['tl-v', '🎞', 'Video'], ['tl-t', 'T', 'Chữ'], ['tl-s', '★', 'Nhãn dán'], ['tl-c', '💬', 'Phụ đề'], ['tl-m', '🎵', 'Nhạc']];
    box.innerHTML = rows.filter(([id]) => document.getElementById(id)).map(([id, ic, l]) => {
      const el = document.getElementById(id);
      return `<div style="height:${el.offsetHeight}px;margin-top:${getComputedStyle(el).marginTop}"><i>${ic}</i>${l}</div>`;
    }).join('');
    box.style.paddingTop = ($('#tl-ruler')?.offsetHeight || 22) + 'px';
    const zr = $('#ed-zoom'); if (zr) zr.value = Math.log2(zoom).toFixed(2);
  }

  // ---------- Phụ đề ----------
  let CAPENG = null;   // { gemini, whisper: {python, installed}, styles }
  const capWords = () => E.captions?.words || [];
  function capGroups(words = capWords(), maxChars = E.captions?.style?.maxChars || 26) {
    const out = []; let cur = [];
    for (const w of words) {
      const gap = cur.length ? w.s - cur[cur.length - 1].e : 0;
      if (cur.length && ((cur.map((x) => x.w).join(' ') + ' ' + w.w).length > maxChars || gap >= 0.35)) { out.push(cur); cur = []; }
      cur.push(w);
      if (/[.?!…]$/.test(w.w)) { out.push(cur); cur = []; }
    }
    if (cur.length) out.push(cur);
    return out;
  }
  // Rải đều chữ trong khoảng [s, e]; *chữ* = từ nhấn
  function spread(text, s, e) {
    const ws = String(text).split(/\s+/).filter(Boolean).map((w) => ({ key: /^\*.+\*$/.test(w), w: w.replace(/^\*|\*$/g, '') })).filter((x) => x.w);
    const total = ws.reduce((n, x) => n + x.w.length + 1, 0) || 1;
    let t = s;
    return ws.map((x) => { const d = (e - s) * ((x.w.length + 1) / total); const o = { w: x.w, s: r3(t), e: r3(t + d), ...(x.key ? { key: true } : {}) }; t += d; return o; });
  }
  function capOverlay(ov, k) {
    const c = E.captions;
    if (!c?.enabled || !capWords().length) return;
    const st = c.style || {};
    const up = (w) => (st.upper ? w.toLocaleUpperCase('vi') : w);
    let html = '';
    if (st.mode === 'word') {
      const ws = capWords();
      const i = ws.findIndex((w, j) => T >= w.s && T < Math.min(ws[j + 1]?.s ?? Infinity, w.e + 0.6));
      if (i < 0) return;
      html = `<span class="${ws[i].key ? 'k' : ''}">${esc(up(ws[i].w))}</span>`;
    } else {
      const g = capGroups().find((x) => T >= x[0].s && T < x[x.length - 1].e + 0.15);
      if (!g) return;
      html = g.map((w, j) => {
        const active = st.mode !== 'plain' && T >= w.s && (j === g.length - 1 || T < g[j + 1].s);
        return `<span class="${active ? 'a' : ''}${w.key ? ' k' : ''}">${esc(up(w.w))}</span>`;
      }).join(' ');
    }
    const d = document.createElement('div');
    d.className = 'ed-cap' + (st.box ? ' box' : '');
    Object.assign(d.style, {
      top: (st.y || 0.72) * 100 + '%', fontFamily: `${fontFamily(st.font)}, Arial, sans-serif`, fontSize: (st.size || 64) * k + 'px', color: st.color || '#fff',
      webkitTextStroke: !st.box && st.stroke ? `${st.stroke * k * 2}px #000` : '', '--hl': st.highlight || '#ffe14d',
    });
    d.innerHTML = html;
    ov.appendChild(d);
  }
  async function renderCaptions() {
    const box = $('#capbox');
    if (!box) return;
    E.captions ||= { enabled: true, words: [], style: {} };
    const c = E.captions, st = c.style || {};
    if (localStorage.capMin === '1') {
      box.innerHTML = `<div class="row" style="cursor:pointer" id="cp-max-btn"><h3 style="margin:0">💬 Phụ đề</h3>${capWords().length ? `<span class="muted small">${capWords().length} chữ${c.enabled ? '' : ' · đang ẩn'}</span>` : ''}<div class="spacer"></div><button class="small" title="Mở rộng">▾</button></div>`;
      $('#cp-max-btn').onclick = () => { localStorage.capMin = '0'; renderCaptions(); };
      return;
    }
    if (!CAPENG) { box.innerHTML = '<h3>💬 Phụ đề</h3><p class="muted small">Đang kiểm tra…</p>'; CAPENG = await api('/api/captions/engines').catch(() => ({ gemini: false, whisper: {}, styles: {} })); if (!$('#capbox')) return; }
    const styles = CAPENG.styles || {};
    const groups = capGroups();
    const head = `<div class="row"><h3 style="margin:0">💬 Phụ đề</h3><div class="spacer"></div>
      ${capWords().length ? `<label class="row small" style="margin:0;gap:4px"><input type="checkbox" id="cp-on" ${c.enabled ? 'checked' : ''} style="width:auto"> Hiện trong video</label>` : ''}<button class="small" id="cp-min" title="Thu nhỏ">▴</button></div>`;
    const make = `
      <div class="grid g2 mt">
        <label>Nghe từ<select id="cp-src"><option value="clips">Tiếng trong các clip</option><option value="music" ${E.music.file ? '' : 'disabled'}>Nhạc nền / giọng đọc đang chọn</option></select></label>
        <label>Ngôn ngữ<select id="cp-lang"><option value="vi">Tiếng Việt</option><option value="en">Tiếng Anh</option><option value="auto">Tự nhận</option></select></label>
      </div>
      <div class="row" style="gap:6px">
        <button id="cp-gem" ${CAPENG.gemini ? '' : 'disabled'} title="${CAPENG.gemini ? 'Gửi tiếng cho Gemini nghe, tốn rất ít phí API' : 'Chưa nhập Gemini API key (Cài đặt)'}">✨ Tạo bằng Gemini</button>
        <button id="cp-wh" title="Chạy trên máy, miễn phí">🖥 Tạo bằng Whisper (miễn phí)</button>
        <select id="cp-model" style="width:auto" title="Mô hình Whisper: medium chính xác hơn cho tiếng Việt nhưng chậm hơn"><option value="small">small (nhanh)</option><option value="medium">medium (chuẩn hơn)</option></select>
      </div>
      ${CAPENG.whisper?.installed ? '' : `<p class="muted small">Whisper chưa cài trên máy. Muốn dùng thì mở PowerShell chạy <code>pip install faster-whisper</code>, lần đầu tạo phụ đề sẽ tải mô hình (0,5–1,5 GB).</p>`}
      <div class="row" style="gap:6px">
        <label class="btn small" style="margin:0">📄 Nhập file .srt<input type="file" id="cp-srt" accept=".srt,text/plain" hidden></label>
        <button class="small" id="cp-type">⌨ Tự gõ phụ đề</button>
      </div>`;
    const styleUi = capWords().length ? `
      <div class="row mt" style="gap:4px">${Object.entries(styles).map(([kk, s]) => `<button class="small ${st.preset === kk ? 'primary' : ''}" data-cps="${kk}" title="${esc(s.label)}">${esc(s.label.split(',')[0])}</button>`).join('')}</div>
      <div class="grid g2 mt">
        <label>Phông<select id="cp-font">${fonts.map((f) => `<option value="${esc(f.id)}" ${f.id === st.font ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
        <label>Cỡ: <b>${st.size}</b><input type="range" id="cp-size" min="28" max="160" value="${st.size || 64}"></label>
        <label>Vị trí dọc: <b>${Math.round((st.y || 0.72) * 100)}%</b><input type="range" id="cp-y" min="8" max="92" value="${Math.round((st.y || 0.72) * 100)}"></label>
        <label>Số chữ mỗi dòng: <b>${st.maxChars || 26}</b><input type="range" id="cp-max" min="8" max="48" value="${st.maxChars || 26}"></label>
        <label>Màu chữ<input type="color" id="cp-color" value="${st.color || '#ffffff'}"></label>
        <label>Màu từ đang đọc / từ nhấn<input type="color" id="cp-hl" value="${st.highlight || '#ffe14d'}"></label>
      </div>
      <label class="row small" style="gap:6px;margin:0"><input type="checkbox" id="cp-up" ${st.upper ? 'checked' : ''} style="width:auto"> VIẾT HOA</label>
      <p class="muted small">Sửa chữ ngay trong từng dòng. Bọc một chữ trong dấu sao (<code>*đẹp*</code>) để nhấn mạnh: chữ to hơn, đổi màu. Mỗi câu chỉ nên nhấn 1 chữ.</p>
      <div class="cap-list">${groups.map((g, i) => `<div class="row cap-line" style="gap:6px;flex-wrap:nowrap"><button class="small mono" data-cpseek="${g[0].s}" title="Tua tới">${fmt(g[0].s)}</button><input data-cpg="${i}" value="${esc(g.map((w) => (w.key ? `*${w.w}*` : w.w)).join(' '))}"></div>`).join('')}</div>
      <div class="row mt" style="gap:4px">
        <button class="small" id="cp-early">⏪ Sớm 0,1s</button><button class="small" id="cp-late">Muộn 0,1s ⏩</button>
        <a class="btn small" href="/api/edits/${E.id}/captions.srt" download>⬇ Xuất .srt</a>
        <div class="spacer"></div><button class="small" id="cp-redo">Tạo lại</button><button class="small danger" id="cp-clear">Xóa phụ đề</button>
      </div>` : '';
    box.innerHTML = head + (capWords().length ? styleUi : make);
    $('#cp-min').onclick = () => { localStorage.capMin = '1'; renderCaptions(); };
    const after = (r) => { E.captions = r.captions; renderCaptions(); renderTimeline(); renderOverlay(); };
    const auto = (engine) => busy(engine === 'whisper' ? 'Whisper đang nghe (lần đầu tải mô hình có thể lâu)…' : 'Gemini đang nghe…', async () => {
      await save(true);
      after(await api(`/api/edits/${E.id}/captions/auto`, { method: 'POST', body: { engine, source: $('#cp-src').value, lang: $('#cp-lang').value, model: $('#cp-model').value } }));
      toast(`Đã tạo ${capWords().length} chữ phụ đề. Kiểm tra lại chính tả trước khi xuất.`);
    });
    if (!capWords().length) {
      $('#cp-gem').onclick = () => auto('gemini');
      $('#cp-wh').onclick = () => auto('whisper');
      $('#cp-srt').onchange = (e) => busy('Đang đọc .srt…', async () => {
        const f = e.target.files[0]; if (!f) return;
        after(await api(`/api/edits/${E.id}/captions/srt`, { method: 'POST', body: { srt: await f.text() } }));
      });
      $('#cp-type').onclick = () => {
        const d = dialog(`<h3>⌨ Tự gõ phụ đề</h3><p class="muted small">Mỗi dòng một câu. Các câu được rải đều từ vạch đỏ đến hết video, sau đó bạn chỉnh lại được. Bọc chữ trong *dấu sao* để nhấn.</p>
          <textarea id="cp-txt" rows="8" placeholder="Chiếc váy này *đẹp* quá các bạn ơi&#10;Giảm 50% chỉ hôm nay"></textarea>
          <div class="row mt"><div class="spacer"></div><button data-x>Hủy</button><button class="primary" id="cp-ok">Thêm phụ đề</button></div>`);
        d.querySelector('[data-x]').onclick = () => d.close();
        d.querySelector('#cp-ok').onclick = () => {
          const lines = d.querySelector('#cp-txt').value.split('\n').map((x) => x.trim()).filter(Boolean);
          const { total } = tl();
          const start = T < total - 1 ? T : 0, span = Math.max(1, total - start);
          const tot = lines.reduce((n, l) => n + l.length, 0) || 1;
          let t = start; const words = [];
          for (const l of lines) { const dd = span * (l.length / tot); words.push(...spread(l, t, t + dd * 0.95)); t += dd; }
          E.captions.words = words; E.captions.source = 'manual'; E.captions.enabled = true;
          d.close(); changed(); renderCaptions();
        };
      };
      return;
    }
    const setSt = (o, re = true) => { E.captions.style = { ...E.captions.style, ...o }; renderOverlay(); save(); if (re) renderCaptions(); };
    $('#cp-on').onchange = (e) => { E.captions.enabled = e.target.checked; renderOverlay(); save(); };
    $$('[data-cps]', box).forEach((b) => (b.onclick = () => { const s = styles[b.dataset.cps]; setSt({ preset: b.dataset.cps, mode: s.mode, size: s.size, color: s.color, highlight: s.highlight, stroke: s.stroke, box: s.box, upper: s.upper, maxChars: s.maxChars }); renderTimeline(); }));
    $('#cp-font').onchange = (e) => setSt({ font: e.target.value });
    const rng = (id, key, f = (v) => v, lab = (v) => v) => {
      $(id).oninput = (e) => { E.captions.style[key] = f(+e.target.value); e.target.parentElement.querySelector('b').textContent = lab(e.target.value); renderOverlay(); };
      $(id).onchange = () => { save(); if (key === 'maxChars') { renderCaptions(); renderTimeline(); } };
    };
    rng('#cp-size', 'size'); rng('#cp-y', 'y', (v) => v / 100, (v) => v + '%'); rng('#cp-max', 'maxChars');
    $('#cp-color').onchange = (e) => setSt({ color: e.target.value }, false);
    $('#cp-hl').onchange = (e) => setSt({ highlight: e.target.value }, false);
    $('#cp-up').onchange = (e) => setSt({ upper: e.target.checked }, false);
    $$('[data-cpseek]', box).forEach((b) => (b.onclick = () => seek(+b.dataset.cpseek + 0.01)));
    $$('[data-cpg]', box).forEach((inp) => (inp.onchange = () => {
      const gs = capGroups(); const g = gs[+inp.dataset.cpg]; if (!g) return;
      const s = g[0].s, e = g[g.length - 1].e;
      const parts = inp.value.split(/\s+/).filter(Boolean);
      // Cùng số chữ: giữ nguyên thời gian từng chữ; khác: rải đều lại
      const nw = parts.length === g.length
        ? g.map((w, j) => ({ ...w, w: parts[j].replace(/^\*|\*$/g, ''), key: /^\*.+\*$/.test(parts[j]) || undefined }))
        : spread(inp.value, s, e);
      const rest = capWords().filter((w) => !g.includes(w));
      E.captions.words = [...rest, ...nw].sort((a, b) => a.s - b.s);
      changed(); renderCaptions();
    }));
    const shift = (d) => { E.captions.words = capWords().map((w) => ({ ...w, s: r3(Math.max(0, w.s + d)), e: r3(Math.max(0.05, w.e + d)) })); changed(); renderCaptions(); };
    $('#cp-early').onclick = () => shift(-0.1);
    $('#cp-late').onclick = () => shift(0.1);
    $('#cp-redo').onclick = () => { if (!confirm('Bỏ phụ đề hiện tại để tạo lại?')) return; E.captions.words = []; save(); renderCaptions(); renderTimeline(); renderOverlay(); };
    $('#cp-clear').onclick = () => { if (!confirm('Xóa toàn bộ phụ đề?')) return; E.captions.words = []; save(); renderCaptions(); renderTimeline(); renderOverlay(); };
  }

  // ---------- Bộ thương hiệu ----------
  async function brandDialog() {
    const [b, fl, stk] = await Promise.all([api('/api/brand'), api('/api/fonts'), api('/api/stickers')]);
    fl.forEach(loadFont);
    let logo = b.logo;
    const capStyles = (await api('/api/captions/engines').catch(() => ({ styles: {} }))).styles || {};
    const fontSel = (id, v) => `<select id="${id}">${fl.map((f) => `<option value="${esc(f.id)}" ${f.id === v ? 'selected' : ''}>${esc(f.name)}${f.user ? ' ★' : ''}</option>`).join('')}</select>`;
    const d = dialog(`
      <div class="row"><h3 style="margin:0">🎨 Bộ thương hiệu</h3><div class="spacer"></div><button class="small" data-x>Đóng</button></div>
      <p class="muted small">Lưu một lần phông, màu, phụ đề, chuyển cảnh và logo của fanpage. Trong trình edit bấm "🎨 Áp thương hiệu" để dùng, hoặc bật tự áp cho mọi dự án mới.</p>
      <div class="grid g2 mt">
        <label>Tên thương hiệu / fanpage<input id="b-name" value="${esc(b.name || '')}"></label><span></span>
        <label>Phông tiêu đề${fontSel('b-ft', b.fontTitle)}</label>
        <label>Phông nội dung & phụ đề${fontSel('b-fb', b.fontBody)}</label>
        <label>Màu chính (tiêu đề)<input type="color" id="b-pri" value="${b.primary}"></label>
        <label>Màu nhấn (giá, nền chữ)<input type="color" id="b-acc" value="${b.accent}"></label>
        <label>Kiểu phụ đề<select id="b-cap"><option value="">(không đổi)</option>${Object.entries(capStyles).map(([k, s]) => `<option value="${k}" ${b.caption?.preset === k ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>
        <label>Chuyển cảnh mặc định<select id="b-tr"><option value="">(không đổi)</option>${TR_GROUPS.map(([g, list]) => `<optgroup label="${esc(g)}">${list.filter(([k]) => k !== 'cut').map(([k, l]) => `<option value="${k}" ${b.transition === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</optgroup>`).join('')}</select></label>
        <label>Bộ lọc màu mặc định<select id="b-flt">${FILTERS_UI.map(([k, l]) => `<option value="${k}" ${b.filter === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Thời gian chuyển cảnh: <b>${(+b.transitionDur || 0.6).toFixed(2)}s</b><input type="range" id="b-trd" min="0.2" max="1.2" step="0.05" value="${b.transitionDur || 0.6}"></label>
      </div>
      <h4 class="mt">Logo góc màn hình</h4>
      <p class="muted small">Logo của chính fanpage, hiện suốt video. Ảnh PNG nền trong suốt là đẹp nhất.</p>
      <div class="row" style="gap:8px;align-items:center">
        <div class="stk-prev" style="width:110px;height:80px;margin:0" id="b-logo-prev">${logo?.file ? `<img src="/files/stickers/${encodeURIComponent(logo.file)}">` : '<span class="muted small">Chưa có</span>'}</div>
        <label class="btn small" style="margin:0">Tải logo lên<input type="file" id="b-logo-up" accept=".png,.webp,.jpg,.jpeg" hidden></label>
        <select id="b-logo-pick" style="width:auto"><option value="">…hoặc chọn từ thư viện nhãn dán</option>${stk.filter((x) => !x.builtin).map((x) => `<option value="${esc(x.name)}">${esc(x.name.replace(/^[0-9a-f]{8}-/, ''))}</option>`).join('')}</select>
        <button class="small" id="b-logo-del" ${logo ? '' : 'disabled'}>Bỏ logo</button>
      </div>
      <div class="grid g2 mt">
        <label>Góc<select id="b-logo-pos"><option value="0.85,0.08">Trên phải</option><option value="0.15,0.08">Trên trái</option><option value="0.85,0.93">Dưới phải</option><option value="0.15,0.93">Dưới trái</option></select></label>
        <label>Cỡ: <b>${Math.round((logo?.w || 0.18) * 100)}%</b><input type="range" id="b-logo-w" min="6" max="40" value="${Math.round((logo?.w || 0.18) * 100)}"></label>
      </div>
      <label class="row mt" style="gap:6px"><input type="checkbox" id="b-auto" ${b.applyOnNew ? 'checked' : ''} style="width:auto"> Tự áp cho mọi dự án edit mới</label>
      <div class="row mt"><div class="spacer"></div><button class="primary" id="b-save">Lưu bộ thương hiệu</button></div>`, (dl) => { dl.style.width = 'min(720px, 94vw)'; });
    if (logo) d.querySelector('#b-logo-pos').value = `${logo.x},${logo.y}`;
    const showLogo = () => { d.querySelector('#b-logo-prev').innerHTML = logo?.file ? `<img src="/files/stickers/${encodeURIComponent(logo.file)}">` : '<span class="muted small">Chưa có</span>'; d.querySelector('#b-logo-del').disabled = !logo; };
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('#b-trd').oninput = (e) => (e.target.parentElement.querySelector('b').textContent = (+e.target.value).toFixed(2) + 's');
    d.querySelector('#b-logo-w').oninput = (e) => (e.target.parentElement.querySelector('b').textContent = e.target.value + '%');
    d.querySelector('#b-logo-up').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const fd = new FormData(); fd.append('files', f);
      try { const r = await api('/api/stickers', { method: 'POST', body: fd }); logo = { ...(logo || {}), file: r.added[0].name }; showLogo(); } catch (er) { toast(er.message, true); }
    };
    d.querySelector('#b-logo-pick').onchange = (e) => { if (e.target.value) { logo = { ...(logo || {}), file: e.target.value }; showLogo(); } };
    d.querySelector('#b-logo-del').onclick = () => { logo = null; showLogo(); };
    d.querySelector('#b-save').onclick = async () => {
      const cap = d.querySelector('#b-cap').value;
      const [lx, ly] = d.querySelector('#b-logo-pos').value.split(',').map(Number);
      const body = {
        name: d.querySelector('#b-name').value, fontTitle: d.querySelector('#b-ft').value, fontBody: d.querySelector('#b-fb').value,
        primary: d.querySelector('#b-pri').value, accent: d.querySelector('#b-acc').value,
        caption: cap ? { ...capStyles[cap], preset: cap, font: d.querySelector('#b-fb').value, highlight: d.querySelector('#b-pri').value } : null,
        transition: d.querySelector('#b-tr').value, transitionDur: +d.querySelector('#b-trd').value, filter: d.querySelector('#b-flt').value,
        logo: logo?.file ? { file: logo.file, x: lx, y: ly, w: +d.querySelector('#b-logo-w').value / 100, opacity: 0.92 } : null,
        applyOnNew: d.querySelector('#b-auto').checked,
      };
      try { BRAND = await api('/api/brand', { method: 'PUT', body }); d.close(); toast('Đã lưu bộ thương hiệu.'); } catch (er) { toast(er.message, true); }
    };
  }
  let BRAND = null;
  async function applyBrandDialog() {
    BRAND = await api('/api/brand');
    if (!BRAND.name && !BRAND.logo && !BRAND.transition && !BRAND.caption && BRAND.filter === 'none') {
      toast('Chưa có bộ thương hiệu. Mở để tạo.'); return brandDialog();
    }
    const d = dialog(`<h3>🎨 Áp bộ thương hiệu${BRAND.name ? ': ' + esc(BRAND.name) : ''}</h3>
      ${[['logo', 'Logo góc màn hình', !!BRAND.logo], ['transitions', 'Chuyển cảnh cho mọi clip', !!BRAND.transition], ['filter', 'Bộ lọc màu cho mọi clip', BRAND.filter !== 'none'],
        ['captionsStyle', 'Kiểu phụ đề', !!BRAND.caption], ['fonts', 'Đổi phông chữ đã chèn sang phông thương hiệu', true]]
      .map(([k, l, on]) => `<label class="row" style="gap:6px"><input type="checkbox" data-bk="${k}" ${on ? 'checked' : 'disabled'} style="width:auto"> ${l}</label>`).join('')}
      <div class="row mt"><button class="small" id="bd-edit">Sửa bộ thương hiệu</button><div class="spacer"></div><button data-x>Hủy</button><button class="primary" id="bd-ok">Áp dụng</button></div>`);
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('#bd-edit').onclick = () => { d.close(); brandDialog(); };
    d.querySelector('#bd-ok').onclick = async () => {
      const body = Object.fromEntries([...d.querySelectorAll('[data-bk]')].map((x) => [x.dataset.bk, x.checked && !x.disabled]));
      d.close();
      await save(true);
      const r = await api(`/api/edits/${E.id}/apply-brand`, { method: 'POST', body });
      Object.assign(E, { clips: r.clips, stickers: r.stickers, captions: r.captions, texts: r.texts });
      curSeg = -1; renderTimeline(); renderInspector(); renderCaptions(); renderOverlay(); showFrame();
      toast('Đã áp bộ thương hiệu.');
    };
  }

  // ---------- ✨ Tự dựng theo nhạc ----------
  const AUTO_CURVE = ['zoompunch', 'zoompull', 'curveleft', 'curveright', 'curveup', 'curvedown', 'rackfocus'];
  const AUTO_MOTION = ['zoomin', 'zoomout', 'panleft', 'panright', 'panup', 'pandown'];
  function autoSources(which) {
    const media = E.media || [];
    if (which === 'timeline') {
      const files = [...new Set(E.clips.map((c) => c.file))];
      return files.map((f) => media.find((m) => m.file === f)).filter(Boolean);
    }
    return media;
  }
  function autoEditDialog() {
    stopIfPlaying();
    if (!E.music.file) { setTab('audio'); return toast('Chọn nhạc nền trước: tab 🎵 Âm thanh, hoặc kéo video nhạc thả xuống hàng Nhạc.', true); }
    if ((E.music.beats || []).length < 4) return toast('Đang dò nhịp nhạc, đợi vài giây rồi bấm lại.', true);
    const onTl = autoSources('timeline').length, inLib = autoSources('library').length;
    if (!inLib) { setTab('media'); return toast('Nhập video vào thư viện trước (tab Media).', true); }
    const songLeft = Math.max(1, (MUSIC?.duration || (E.music.beats.at(-1) + 1)) - (E.music.offset || 0));
    const o = { source: onTl ? 'timeline' : 'library', beats: '2', length: 'song', trans: 'strong', fx: 'none', motion: true, mute: true, ...(JSON.parse(localStorage.autoEdit || '{}')) };
    const sel = (id, opts, v) => `<select id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const d = dialog(`
      <div class="row"><h3 style="margin:0">✨ Tự dựng theo nhạc</h3><div class="spacer"></div><button class="small" data-x>Đóng</button></div>
      <p class="muted small">Nhạc ${Math.round(E.music.bpm || 0)} BPM, còn ${fmt(songLeft)} từ điểm bắt đầu. Tool cắt các video thành nhiều đoạn ngắn đúng nhịp, xếp xen kẽ cho kín độ dài, rồi gắn chuyển cảnh. Dòng thời gian hiện tại sẽ được thay; bấm Ctrl+Z để quay lại.</p>
      <div class="grid g2 mt">
        <label>Lấy cảnh từ${sel('ae-src', [['timeline', `${onTl} video đang ở dòng thời gian`], ['library', `Cả ${inLib} video trong thư viện`]].filter(([k]) => k === 'library' || onTl), o.source)}</label>
        <label>Độ dài video${sel('ae-len', [['song', `Hết bài (${fmt(songLeft).replace(/\.\d$/, '')})`], ['15', '15 giây'], ['30', '30 giây'], ['45', '45 giây'], ['60', '60 giây']], o.length)}</label>
        <label>Mỗi cảnh dài${sel('ae-beats', [['1', '1 nhịp (rất dồn dập)'], ['2', '2 nhịp (nhanh)'], ['mix', '2-2-1-1 (nhanh, có nhấn)'], ['4', '4 nhịp (vừa)'], ['8', '8 nhịp (chậm)']], o.beats)}</label>
        <label>Chuyển cảnh${sel('ae-trans', [['strong', 'Cắt theo đà ở nhịp mạnh (khuyên dùng)'], ['all', 'Cắt theo đà ở mọi cảnh'], ['hot', 'Hỗn hợp nổi bật ở nhịp mạnh'], ['none', 'Không, cắt thẳng theo nhịp']], o.trans)}</label>
        <label>Hiệu ứng theo nhịp${sel('ae-fx', [['none', 'Không'], ['zoombeat', 'Nảy zoom mỗi nhịp'], ['flashbeat', 'Nháy sáng mỗi nhịp'], ['some', 'Thỉnh thoảng nảy zoom']], o.fx)}</label>
        <span></span>
      </div>
      <label class="row" style="gap:6px"><input type="checkbox" id="ae-motion" ${o.motion ? 'checked' : ''} style="width:auto"> Thêm chuyển động máy nhẹ (zoom, lia) cho từng cảnh</label>
      <label class="row" style="gap:6px"><input type="checkbox" id="ae-mute" ${o.mute ? 'checked' : ''} style="width:auto"> Tắt tiếng gốc của clip, chỉ để nhạc</label>
      <p class="muted small" id="ae-info"></p>
      <div class="row mt"><div class="spacer"></div><button data-x>Hủy</button><button class="primary" id="ae-go">✨ Dựng</button></div>`, (dl) => { dl.style.width = 'min(640px, 94vw)'; });
    const read = () => ({ source: d.querySelector('#ae-src').value, length: d.querySelector('#ae-len').value, beats: d.querySelector('#ae-beats').value, trans: d.querySelector('#ae-trans').value, fx: d.querySelector('#ae-fx').value, motion: d.querySelector('#ae-motion').checked, mute: d.querySelector('#ae-mute').checked });
    const info = () => { const plan = autoPlan(read()); d.querySelector('#ae-info').textContent = plan.length ? `≈ ${plan.length} cảnh, video dài ${fmt(plan.total)}.` : ''; };
    d.querySelectorAll('select, input').forEach((x) => (x.onchange = info));
    info();
    d.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => d.close()));
    d.querySelector('#ae-go').onclick = async () => {
      const opt = read();
      localStorage.autoEdit = JSON.stringify(opt);
      d.close();
      await autoEdit(opt);
    };
  }
  // Lên danh sách đoạn cắt (chưa gửi đi)
  function autoPlan(o) {
    const srcs = autoSources(o.source).map((m) => ({ m, cur: 0 }));
    if (!srcs.length) return [];
    const b = relBeats().filter((x) => x >= -0.001);
    if (b.length < 2) return [];
    // Bắt đầu đúng nhịp đầu tiên
    const t0 = b[0];
    const period = (b[b.length - 1] - b[0]) / (b.length - 1);
    const at = (i) => (i < b.length ? b[i] : b[b.length - 1] + (i - b.length + 1) * period) - t0;
    const songLeft = Math.max(1, (MUSIC?.duration || (E.music.beats.at(-1) + period)) - (E.music.offset || 0) - t0);
    const L = o.length === 'song' ? songLeft : Math.min(+o.length, songLeft);
    const pattern = o.beats === 'mix' ? [2, 2, 1, 1] : [+o.beats || 2];
    const out = [];
    let i = 0, n = 0, lastTr = '', lastMo = '';
    while (at(i) < L - 0.25 && out.length < 400) {
      const k = pattern[n % pattern.length];
      const a = at(i), z = Math.min(at(i + k), L), dur = z - a;
      if (dur < 0.12) break;
      const s = srcs[n % srcs.length];
      const avail = s.m.duration;
      const sp = dur > avail ? clamp(avail / dur, 0.25, 1) : 1;
      const need = dur * sp;
      if (s.cur + need > avail - 0.05) s.cur = 0;
      // Chuyển cảnh: ở nhịp mạnh = điểm cắt rơi vào đầu ô nhịp (mỗi 4 nhịp)
      const strongCut = (i + k) % 4 === 0;
      let tr = 'cut';
      const pick = (list) => { let x; do { x = list[Math.floor(Math.random() * list.length)]; } while (list.length > 1 && x === lastTr); lastTr = x; return x; };
      if (o.trans === 'all' || (o.trans === 'strong' && strongCut)) tr = pick(AUTO_CURVE);
      else if (o.trans === 'hot' && strongCut) tr = pick(TR_HOT);
      const trDur = tr === 'cut' ? 0.3 : +Math.min(TR_DUR[tr] || 0.5, dur * 0.6).toFixed(2);
      let mo = 'none';
      if (o.motion) { do { mo = AUTO_MOTION[Math.floor(Math.random() * AUTO_MOTION.length)]; } while (mo === lastMo); lastMo = mo; }
      const fx = o.fx === 'some' ? (n % 4 === 2 ? 'zoombeat' : 'none') : o.fx;
      out.push({ mediaId: s.m.id, in: r3(s.cur), out: r3(s.cur + need), speed: +sp.toFixed(3), transition: tr, transitionDur: trDur, effect: fx, motion: mo });
      s.cur += need;
      i += k; n++;
    }
    if (out.length) out[out.length - 1].transition = 'cut';
    out.total = out.reduce((t, c) => t + (c.out - c.in) / c.speed, 0);
    return out;
  }
  async function autoEdit(o) {
    E.music.start = 0; E.music.len = 0;
    const plan = autoPlan(o);
    if (!plan.length) return toast('Chưa đủ dữ liệu để dựng (cần nhạc đã dò nhịp và ít nhất 1 video).', true);
    await busy(`Đang dựng ${plan.length} cảnh theo nhạc…`, async () => {
      // Nhạc vào đúng nhịp đầu tiên, video bắt đầu ngay đó
      const first = relBeats().find((x) => x >= -0.001) || 0;
      E.music.offset = r3((E.music.offset || 0) + first);
      await save(true);
      const r = await api(`/api/edits/${E.id}/clips/replace`, { method: 'POST', body: { clips: plan, keepClipAudio: !o.mute } });
      exitSource(); exitExact();
      E.clips = r.clips; E.media = r.media; E.keepClipAudio = r.keepClipAudio;
      E.clips.forEach((c) => KNOWN.add(c.id));
      SEL = null; curSeg = -1; T = 0; zoom = 1;
      changed(); renderMusic();
      toast(`Đã dựng ${plan.length} cảnh, dài ${fmt(plan.total)}. Bấm ▶ để xem, "Xem thử chính xác" để xem có chuyển cảnh. Không ưng thì Ctrl+Z hoặc dựng lại (mỗi lần chuyển cảnh sẽ khác).`);
    });
  }
  // Kéo video (thư viện hoặc file) / file nhạc thả xuống hàng Nhạc
  async function dropOnMusic(e) {
    const mid = e.dataTransfer.getData('text/mid');
    const files = [...e.dataTransfer.files];
    await busy('Đang lấy nhạc…', async () => {
      let file = '';
      if (mid) {
        await save(true);
        file = (await api(`/api/edits/${E.id}/media/${mid}/extract-audio`, { method: 'POST' })).file;
      } else if (files[0] && /^audio\//.test(files[0].type)) {
        const fd = new FormData(); fd.append('files', files[0]);
        await api('/api/music', { method: 'POST', body: fd });
        const list = await api('/api/music');
        file = list.find((x) => x === files[0].name.replace(/[^\w.\-]/g, '_')) || list[list.length - 1];
      } else if (files[0]) {
        const fd = new FormData(); fd.append('video', files[0]); fd.append('name', files[0].name.replace(/\.[a-z0-9]+$/i, '') + '-nhac');
        file = (await api('/api/music/extract', { method: 'POST', body: fd })).file;
      }
      if (!file) return;
      await useMusicFile(file);
      toast('Đã đặt nhạc nền và đang dò nhịp. Xong thì bấm ✨ Tự dựng theo nhạc.');
    });
  }

  // ---------- Mô phỏng chuyển cảnh trong khung xem nhanh ----------
  // Bản xuất dùng ffmpeg (chính xác); ở đây chỉ dựng lại cảm giác bằng CSS: zoom, lia, nhòe, sáng, mờ, gạt.
  const easeOut = (p) => 1 - (1 - p) ** 3;
  const easeIn = (p) => p ** 3;
  function trHead(k, p, o, lt) {
    const q = 1 - p;
    const dir = { left: [1, 0], right: [-1, 0], up: [0, 1], down: [0, -1] };
    const m = k.match(/^(curve|whip|slide|smooth|cover)(left|right|up|down)$/);
    if (m) {
      const [dx, dy] = dir[m[2]];
      const amt = m[1] === 'curve' ? 12 : m[1] === 'whip' ? 35 : 100;
      o.x += dx * amt * q; o.y += dy * amt * q;
      if (m[1] === 'curve') o.blur += 8 * q;
      if (m[1] === 'whip') o.blur += 14 * q;
      return;
    }
    switch (k) {
      case 'zoompunch': o.z *= 0.8 + 0.2 * p; o.blur += 10 * q; break;
      case 'zoompull': o.z *= 1.25 - 0.25 * p; o.blur += 5 * q; break;
      case 'rackfocus': o.blur += 12 * q; o.z *= 1 + 0.03 * q; break;
      case 'flashzoom': o.bright += 2.5 * q; o.z *= 1 + 0.3 * q; break;
      case 'zoomenter': o.z *= 1 + 0.4 * q; o.op *= p; break;
      case 'spin': o.rot += 140 * q; o.z *= 1 + 0.25 * q; o.blur += 4 * q; break;
      case 'glitch': o.x += Math.sin(lt * 90) * 4 * q; o.hue += 160 * q; o.sat = 1 + 2 * q; break;
      case 'shake': o.x += Math.sin(lt * 60) * 5 * q; o.y += Math.cos(lt * 47) * 4 * q; o.z *= 1 + 0.06 * q; break;
      case 'pulse': o.bright += 1.4 * q; o.z *= 1 + 0.15 * q; break;
      case 'blurfade': case 'hblur': case 'zoomin': o.blur += 10 * q; o.op *= 0.35 + 0.65 * p; break;
      case 'fadewhite': o.bright += 3 * q; break;
      case 'fadeblack': o.bright *= 0.05 + 0.95 * p; break;
      case 'fadegrays': o.gray = q; break;
      case 'pixelize': o.blur += 5 * q; o.op *= 0.5 + 0.5 * p; break;
      case 'circleopen': case 'circlecrop': o.clip = `circle(${(p * 75).toFixed(1)}% at 50% 50%)`; break;
      case 'circleclose': o.clip = `circle(${(p * 75).toFixed(1)}% at 50% 50%)`; o.op *= 0.6 + 0.4 * p; break;
      case 'rectcrop': o.clip = `inset(${(q * 50).toFixed(1)}%)`; break;
      case 'vertopen': case 'vertclose': o.clip = `inset(0 ${(q * 50).toFixed(1)}%)`; break;
      case 'horzopen': case 'horzclose': o.clip = `inset(${(q * 50).toFixed(1)}% 0)`; break;
      case 'wipeleft': case 'hlslice': case 'hlwind': o.clip = `inset(0 0 0 ${(q * 100).toFixed(1)}%)`; break;
      case 'wiperight': case 'hrslice': case 'hrwind': o.clip = `inset(0 ${(q * 100).toFixed(1)}% 0 0)`; break;
      case 'wipeup': case 'vuslice': case 'vuwind': o.clip = `inset(${(q * 100).toFixed(1)}% 0 0 0)`; break;
      case 'wipedown': case 'vdslice': case 'vdwind': o.clip = `inset(0 0 ${(q * 100).toFixed(1)}% 0)`; break;
      case 'squeezeh': o.sx = 0.2 + 0.8 * p; break;
      case 'squeezev': o.sy = 0.2 + 0.8 * p; break;
      default: o.op *= p; // mờ dần, hòa tan, gạt chéo, quay kim, kéo mở…
    }
  }
  function trTail(k, p, o, lt) {
    const dir = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
    const m = k.match(/^(curve|whip)(left|right|up|down)$/);
    if (m) {
      const [dx, dy] = dir[m[2]];
      const amt = m[1] === 'curve' ? 12 : 30;
      o.x += dx * amt * p; o.y += dy * amt * p; o.blur += (m[1] === 'curve' ? 8 : 14) * p;
      return;
    }
    switch (k) {
      case 'zoompunch': o.z *= 1 + 0.2 * p; o.blur += 10 * p; break;
      case 'zoompull': o.z *= 1 - 0.2 * p; o.blur += 4 * p; break;
      case 'rackfocus': o.blur += 12 * p; break;
      case 'flashzoom': o.bright += 2 * p; o.z *= 1 + 0.15 * p; break;
      case 'spin': o.rot -= 60 * p; o.blur += 3 * p; break;
      case 'pulse': o.bright += 0.8 * p; break;
      case 'fadewhite': o.bright += 3 * p; break;
      case 'fadeblack': o.bright *= 1 - 0.95 * p; break;
      case 'glitch': o.x += Math.sin(lt * 90) * 4 * p; o.hue -= 120 * p; break;
      case 'shake': o.x += Math.sin(lt * 60) * 5 * p; o.y += Math.cos(lt * 47) * 4 * p; break;
      default: if (!/^(slide|smooth|cover|reveal|wipe|circle|rect|vert|horz|squeeze|diag|hl|hr|vu|vd|radial)/.test(k)) o.op *= 1 - 0.5 * p;
    }
  }
  function trLook(s, lt) {
    const o = { z: 1, x: 0, y: 0, blur: 0, bright: 1, op: 1, rot: 0, hue: 0, sat: 1, gray: 0, sx: 1, sy: 1, clip: '' };
    const { segs } = tl();
    const prev = segs[s.i - 1];
    if (prev && prev.c.transition && prev.c.transition !== 'cut') {
      const d = clamp(+prev.c.transitionDur || 0.5, 0.1, 1.5);
      if (lt < d) trHead(prev.c.transition, easeOut(clamp(lt / d, 0, 1)), o, lt);
    }
    if (s.i < segs.length - 1 && s.c.transition && s.c.transition !== 'cut') {
      const d = clamp(+s.c.transitionDur || 0.5, 0.1, 1.5) * 0.45;
      const r = s.len - lt;
      if (r < d) trTail(s.c.transition, easeIn(clamp(1 - r / d, 0, 1)), o, lt);
    }
    return o;
  }

  // ---------- Tab Chuyển cảnh ----------
  function trTarget() {
    const { segs } = tl();
    if (segs.length < 2) return null;
    let s = SEL?.type === 'clip' ? segs.find((x) => x.c.id === SEL.id) : null;
    s ||= segAt(T, segs);
    if (s.i === segs.length - 1) s = segs[s.i - 1];
    return s;
  }
  let trPrevTimer = 0;
  function previewBoundary(i) {
    const s = tl().segs[i];
    if (!s) return;
    if (XT) exitExact();
    if (SRC) exitSource();
    clearTimeout(trPrevTimer);
    seek(Math.max(0, s.end - 1.1));
    play();
    trPrevTimer = setTimeout(() => { if (PLAY) stop(); }, 2300);
  }
  function pickTransition(s, k) {
    const c = s.c;
    c.transition = k;
    if (k !== 'cut') c.transitionDur = TR_DUR[k] || (+c.transitionDur > 0.25 ? +c.transitionDur : 0.5);
    SEL = { type: 'clip', id: c.id };
    changed();
    if (k !== 'cut') previewBoundary(s.i);
  }
  function renderTrPane() {
    const box = $('#cc-tr');
    if (!box || localStorage.ccTab !== 'trans') return;
    const { segs } = tl();
    const s = trTarget();
    if (!s) { box.innerHTML = '<p class="muted small">Cần ít nhất 2 clip trên dòng thời gian để có điểm nối.</p>'; return; }
    const c = s.c, cur = c.transition || 'cut';
    box.innerHTML = `
      <div class="cc-trhead">
        <button class="small" id="tr-prev" ${s.i ? '' : 'disabled'} title="Điểm nối trước">‹</button>
        <div><div class="small muted">Điểm nối</div><b>Clip ${s.i + 1} → ${s.i + 2}</b> · <span class="${cur === 'cut' ? 'muted' : 'cc-acc'}">${esc(TR_LABEL[cur] || cur)}</span></div>
        <button class="small" id="tr-next" ${s.i < segs.length - 2 ? '' : 'disabled'} title="Điểm nối sau">›</button>
      </div>
      ${cur !== 'cut' ? `<label class="mt">Thời gian chuyển: <b>${(+c.transitionDur || 0.5).toFixed(2)}s</b><input type="range" id="tr-dur" min="0.2" max="1.5" step="0.05" value="${+c.transitionDur || 0.5}"></label>` : ''}
      <div class="row" style="gap:4px;flex-wrap:wrap">
        <button class="small" id="tr-play">▶ Xem điểm nối</button>
        <button class="small" id="tr-all" ${cur === 'cut' ? 'disabled' : ''}>Dùng cho mọi điểm nối</button>
        <button class="small" id="tr-rand">🎲 Ngẫu nhiên</button>
        <button class="small" id="tr-none">Bỏ hết</button>
      </div>
      <p class="muted small">Bấm một kiểu để áp vào điểm nối này và xem ngay. Khung xem nhanh mô phỏng gần đúng; bấm "Xem thử chính xác" để xem giống hệt video xuất.</p>
      ${TR_GROUPS.map(([g, list]) => `<div class="tr-grp">${g}</div><div class="tr-grid">${list.map(([v, l, ic]) =>
        `<button class="tr-cell ${v === cur ? 'on' : ''}" data-trk="${v}" title="${esc(l)}"><b>${ic}</b>${esc(l)}</button>`).join('')}</div>`).join('')}`;
    $$('[data-trk]', box).forEach((b) => (b.onclick = () => pickTransition(s, b.dataset.trk)));
    const go = (j) => { const t = tl().segs[j]; SEL = { type: 'clip', id: t.c.id }; seek(Math.max(0, t.end - 0.6)); renderTimeline(); renderInspector(); };
    $('#tr-prev').onclick = () => go(s.i - 1);
    $('#tr-next').onclick = () => go(s.i + 1);
    $('#tr-play').onclick = () => previewBoundary(s.i);
    if ($('#tr-dur')) {
      $('#tr-dur').oninput = (e) => { c.transitionDur = +e.target.value; e.target.parentElement.querySelector('b').textContent = (+e.target.value).toFixed(2) + 's'; };
      $('#tr-dur').onchange = () => { changed(); previewBoundary(s.i); };
    }
    $('#tr-all').onclick = () => { E.clips.forEach((x, j) => { if (j < E.clips.length - 1) { x.transition = cur; x.transitionDur = c.transitionDur; } }); curSeg = -1; changed(); toast('Đã dùng "' + (TR_LABEL[cur] || cur) + '" cho mọi điểm nối.'); };
    $('#tr-rand').onclick = () => {
      let last = '';
      E.clips.forEach((x, j) => {
        if (j === E.clips.length - 1) return;
        let k; do { k = TR_HOT[Math.floor(Math.random() * TR_HOT.length)]; } while (k === last);
        last = k; x.transition = k; x.transitionDur = TR_DUR[k] || 0.5;
      });
      curSeg = -1; changed(); toast('Mỗi điểm nối một kiểu ngẫu nhiên. Bấm lại để đổi.');
    };
    $('#tr-none').onclick = () => { E.clips.forEach((x) => (x.transition = 'cut')); curSeg = -1; changed(); };
  }

  // ---------- Khối nhạc trên dòng thời gian: dời, cắt hai đầu, làm to/nhỏ dần ----------
  function musicPlayLen() {
    const m = E.music, st = m.start || 0;
    const songLeft = MUSIC ? Math.max(0, MUSIC.duration - (m.offset || 0)) : Infinity;
    const lim = m.len > 0 ? m.len : Infinity;
    return Math.max(0, Math.min(lim, songLeft, Math.max(tl().total, 0.5) - st));
  }
  function musicPos(t) {
    const m = E.music, st = m.start || 0;
    if (t < st || t >= st + musicPlayLen()) return null;
    return (m.offset || 0) + (t - st);
  }
  function musicVol(t) {
    const m = E.music, local = t - (m.start || 0), L = musicPlayLen();
    let f = 1;
    const fi = +m.fadeIn || 0, fo = m.fadeOut == null ? Math.min(1.2, L / 4) : +m.fadeOut;
    if (fi > 0.06 && local < fi) f *= Math.max(0, local / fi);
    if (fo > 0.06 && L - local < fo) f *= Math.max(0, (L - local) / fo);
    return clamp((E.music.volume ?? 1) * f, 0, 1);
  }
  function syncMusic(force) {
    const au = $('#au');
    if (!au || !E.music.file || !au.src) return;
    const pos = PLAY ? musicPos(T) : null;
    if (pos == null) { if (!au.paused) au.pause(); return; }
    au.volume = musicVol(T);
    if (au.paused) { au.currentTime = pos; au.play().catch(() => {}); }
    else if (force || Math.abs(au.currentTime - pos) > 0.25) au.currentTime = pos;
  }
  function musicDrag(e, mode) {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation(); stopIfPlaying();
    if (SEL?.type !== 'music') { SEL = { type: 'music', id: 'music' }; renderInspector(); }
    const m = E.music, sx = e.clientX;
    const st0 = m.start || 0, off0 = m.offset || 0, len0 = musicPlayLen();
    const songLeft0 = MUSIC ? MUSIC.duration - off0 : Infinity;
    let moved = false;
    const mv = (ev) => {
      let d = (ev.clientX - sx) / PPS;
      if (Math.abs(ev.clientX - sx) > 2) moved = true;
      if (mode === 'move') {
        m.start = r3(Math.max(0, st0 + d));
      } else if (mode === 'l') {
        d = clamp(d, -Math.min(st0, off0), len0 - 0.3);
        const ns = snapTime(st0 + d); d = clamp(ns - st0, -Math.min(st0, off0), len0 - 0.3);
        m.start = r3(st0 + d); m.offset = r3(off0 + d); m.len = r3(len0 - d);
      } else {
        const end = snapTime(st0 + len0 + d);
        m.len = r3(clamp(end - st0, 0.3, songLeft0));
      }
      renderTimeline(); renderMusic();
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', () => {
      window.removeEventListener('pointermove', mv);
      if (!moved && mode === 'move') seekKeep(e);
      renderTimeline(); renderInspector(); save();
    }, { once: true });
    const seekKeep = (ev) => { const r = $('#tl .tl-inner').getBoundingClientRect(); T = clamp((ev.clientX - r.left) / PPS, 0, Math.max(0, tl().total - 0.001)); showFrame(); renderOverlay(); updatePlayhead(); };
  }
  function musicCut(where) {
    const m = E.music, st = m.start || 0, L = musicPlayLen();
    if (T <= st + 0.1 || T >= st + L - 0.1) return toast('Đặt vạch đỏ vào giữa khối nhạc trước.', true);
    if (where === 'after') m.len = r3(T - st);
    else { const d = T - st; m.offset = r3((m.offset || 0) + d); m.start = r3(T); m.len = r3(L - d); }
    changed(); renderMusic();
  }
  function musicInspector(box) {
    const m = E.music;
    if (!m.file) { SEL = null; return renderInspector(); }
    const L = musicPlayLen();
    box.innerHTML = `
      <div class="row"><h3 style="margin:0">🎵 Nhạc nền</h3><div class="spacer"></div><button class="danger small" id="mi-del">Xóa nhạc</button></div>
      <p class="muted small" style="word-break:break-all">${esc(m.file)} · ${Math.round(m.bpm || 0)} BPM</p>
      <div class="grid g2">
        <label>Vào ở giây (trên video)<input type="number" step="0.05" min="0" id="mi-start" value="${(m.start || 0).toFixed(2)}"></label>
        <label>Dài (giây)<input type="number" step="0.05" min="0.3" id="mi-len" value="${L.toFixed(2)}"></label>
        <label>Lấy nhạc từ giây (trong bài)<input type="number" step="0.05" min="0" id="mi-off" value="${(m.offset || 0).toFixed(2)}"></label>
        <label>Âm lượng: <b>${Math.round((m.volume ?? 1) * 100)}%</b><input type="range" id="mi-vol" min="0" max="1.5" step="0.05" value="${m.volume ?? 1}"></label>
        <label>To dần ở đầu: <b>${(+m.fadeIn || 0).toFixed(1)}s</b><input type="range" id="mi-fi" min="0" max="5" step="0.1" value="${+m.fadeIn || 0}"></label>
        <label>Nhỏ dần ở cuối: <b>${m.fadeOut == null ? 'tự động' : (+m.fadeOut).toFixed(1) + 's'}</b><input type="range" id="mi-fo" min="0" max="5" step="0.1" value="${m.fadeOut == null ? Math.min(1.2, L / 4).toFixed(1) : m.fadeOut}"></label>
      </div>
      <div class="row" style="gap:4px;flex-wrap:wrap">
        <button class="small" id="mi-cut">✂ Cắt bỏ phần sau vạch đỏ</button>
        <button class="small" id="mi-cutl">✂ Cắt bỏ phần trước vạch đỏ</button>
        <button class="small" id="mi-full">↔ Dài hết video</button>
      </div>
      <p class="muted small">Trên dòng thời gian: kéo khối nhạc để dời, kéo mép trái/phải để cắt ngắn (bật "Hít nhịp" thì mép hít vào nhịp), chuột phải để có thêm thao tác.</p>`;
    const upd = (fn) => { fn(); curSeg = -1; renderTimeline(); renderMusic(); save(); };
    $('#mi-start').onchange = (e) => upd(() => (m.start = Math.max(0, +e.target.value || 0)));
    $('#mi-len').onchange = (e) => upd(() => (m.len = Math.max(0.3, +e.target.value || 0.3)));
    $('#mi-off').onchange = (e) => upd(() => (m.offset = Math.max(0, +e.target.value || 0)));
    const rng = (id, fn, lab) => {
      $(id).oninput = (e) => { fn(+e.target.value); e.target.parentElement.querySelector('b').textContent = lab(+e.target.value); };
      $(id).onchange = () => save();
    };
    rng('#mi-vol', (v) => (m.volume = v), (v) => Math.round(v * 100) + '%');
    rng('#mi-fi', (v) => (m.fadeIn = v), (v) => v.toFixed(1) + 's');
    rng('#mi-fo', (v) => (m.fadeOut = v), (v) => v.toFixed(1) + 's');
    $('#mi-cut').onclick = () => musicCut('after');
    $('#mi-cutl').onclick = () => musicCut('before');
    $('#mi-full').onclick = () => upd(() => { m.start = 0; m.len = 0; });
    $('#mi-del').onclick = () => { SEL = { type: 'music', id: 'music' }; deleteSel(); };
  }

  // ---------- Nhạc & nhịp ----------
  function renderMusic() {
    const box = $('#musicbox');
    if (!box) return;
    const m = E.music;
    const every = m.beatEvery || 2;
    box.innerHTML = `
      <h3>🎵 Nhạc nền & nhịp</h3>
      <div class="row" style="gap:6px;flex-wrap:nowrap">
        <select id="m-file"><option value="">(không có nhạc)</option>${musicList.map((f) => `<option ${f === m.file ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select>
        <label class="btn" style="margin:0;white-space:nowrap">Tải nhạc<input type="file" id="m-up" accept="audio/*" hidden></label>
      </div>
      <div class="row" style="gap:6px;margin-top:6px">
        <button class="small" id="m-extract" title="Lấy phần âm thanh trong một video (mp4, mov…) thành file nhạc">🎬 Tách nhạc từ video</button>
      </div>
      <p class="small ${MUSIC ? '' : 'muted'}" id="m-info">${m.file ? (MUSIC ? `≈ <b>${MUSIC.bpm} BPM</b> · ${m.beats.length} nhịp · bài dài ${fmt(MUSIC.duration)}` : 'Đang dò nhịp…') : 'Chọn nhạc để tool dò nhịp và khớp chuyển cảnh.'}</p>
      ${m.file ? `
      <label>Bắt đầu nhạc từ giây: <b>${(m.offset || 0).toFixed(2)}</b> <span class="muted small">(hoặc kéo dải sóng nhạc)</span>
        <input type="range" id="m-off" min="0" max="${MUSIC ? Math.max(0, MUSIC.duration - 1).toFixed(1) : 300}" step="0.05" value="${m.offset || 0}"></label>
      <div class="row" style="gap:4px"><button class="small" id="m-align">Bắt đầu đúng nhịp</button><button class="small" id="m-listen">▶ Nghe đoạn này</button></div>
      <label class="mt">Âm lượng nhạc<input type="range" id="m-vol" min="0" max="1.5" step="0.05" value="${m.volume ?? 1}"></label>
      <label>Chuyển cảnh mỗi
        <div class="seg" id="m-every">${[1, 2, 4, 8].map((n) => `<button type="button" data-n="${n}" class="${n === every ? 'on' : ''}">${n} nhịp</button>`).join('')}</div></label>
      <div class="grid" style="gap:6px">
        <button class="primary" id="m-snap" title="Giữ độ dài các clip, chỉ dời điểm cắt vào nhịp gần nhất">🎯 Khớp điểm cắt vào nhịp</button>
        <button id="m-fixed" title="Mỗi clip dài đúng ${every} nhịp, hợp video nhịp nhanh">🥁 Mỗi clip ${every} nhịp</button>
      </div>
      <p class="muted small">Mẹo: muốn nhiều cảnh ngắn chuyển dồn dập theo nhạc, dùng ✂ Tách để chia mỗi clip 8 giây thành 3–4 đoạn, rồi bấm "Mỗi clip 1 hoặc 2 nhịp".</p>` : ''}
      <hr style="border:none;border-top:1px solid var(--border);margin:12px 0">
      ${m.file ? `<button class="primary mt" id="m-auto" style="width:100%;justify-content:center">✨ Tự dựng video theo nhạc này</button>` : `<p class="muted small">Mẹo: kéo một video nhạc từ thư viện thả xuống hàng 🎵 Nhạc ở dòng thời gian để lấy nhạc.</p>`}
      <label class="row" style="margin:0;gap:6px" title="Đưa độ to cả video về -14 LUFS, mức Reels/TikTok hay dùng"><input type="checkbox" id="m-loud" ${E.loudness !== false ? 'checked' : ''} style="width:auto"> Cân âm lượng chuẩn Reels (-14 LUFS)</label>
      <label class="row" style="margin:0;gap:6px"><input type="checkbox" id="m-keep" ${E.keepClipAudio ? 'checked' : ''} style="width:auto"> Giữ tiếng gốc của clip</label>
      ${E.keepClipAudio ? `<label>Âm lượng tiếng clip<input type="range" id="m-cvol" min="0" max="1.5" step="0.05" value="${E.clipVolume ?? 1}"></label>` : ''}`;
    $('#m-file').onchange = (e) => { E.music.file = e.target.value; E.music.offset = 0; E.music.start = 0; E.music.len = 0; E.music.beats = []; MUSIC = null; renderMusic(); renderTimeline(); save(); if (E.music.file) loadMusic(true); else { $('#au').removeAttribute('src'); } };
    $('#m-extract').onclick = extractMusicDialog;
    if ($('#m-auto')) $('#m-auto').onclick = autoEditDialog;
    $('#m-up').onchange = (e) => busy('Đang tải nhạc…', async () => {
      const f = e.target.files[0]; if (!f) return;
      const fd = new FormData(); fd.append('files', f);
      await api('/api/music', { method: 'POST', body: fd });
      const list = await api('/api/music');
      await useMusicFile(list.find((x) => x === f.name.replace(/[^\w.\-]/g, '_')) || list[list.length - 1]);
    });
    $('#m-loud').onchange = (e) => { E.loudness = e.target.checked; save(); };
    $('#m-keep').onchange = (e) => { E.keepClipAudio = e.target.checked; renderMusic(); showFrame(); save(); };
    if ($('#m-cvol')) $('#m-cvol').oninput = (e) => { E.clipVolume = +e.target.value; save(); };
    if (!m.file) return;
    $('#m-off').oninput = (e) => { E.music.offset = +e.target.value; e.target.parentElement.querySelector('b').textContent = E.music.offset.toFixed(2); renderTimeline(); };
    $('#m-off').onchange = () => save();
    $('#m-align').onclick = () => { alignOffset(); save(); };
    $('#m-listen').onclick = () => { seek(0); play(); };
    $('#m-vol').oninput = (e) => { E.music.volume = +e.target.value; $('#au').volume = clamp(E.music.volume, 0, 1); save(); };
    $$('#m-every button').forEach((b) => (b.onclick = () => { E.music.beatEvery = +b.dataset.n; renderMusic(); renderTimeline(); save(); }));
    $('#m-snap').onclick = snapCutsToBeats;
    $('#m-fixed').onclick = fixedBeatsPerClip;
  }
  async function loadMusic(fresh) {
    const url = '/files/music/' + encodeURIComponent(E.music.file);
    const au = $('#au');
    au.src = url;
    try {
      MUSIC = await analyzeMusic(url);
      if (fresh || !E.music.beats?.length) {
        E.music.beats = MUSIC.beats; E.music.bpm = MUSIC.bpm;
        // Mặc định cho video bắt đầu đúng nhịp đầu tiên có tiếng
        if (fresh) E.music.offset = MUSIC.beats.find((b) => b > 0.05) || 0;
        save();
      }
    } catch (e) {
      MUSIC = null; toast('Không đọc được file nhạc: ' + e.message, true);
    }
    renderMusic(); renderTimeline();
  }

  // ---------- Xuất video ----------
  function renderOut(job) {
    const box = $('#outbox');
    if (!box) return;
    job ||= E.job;
    const running = job?.running;
    const v = Date.now();
    box.innerHTML = `
      <h3>⬇ Video</h3>
      ${running ? `<div class="small">${esc(job.phase || 'Đang render')} · ${job.pct || 0}%</div><div class="meter mt"><i style="width:${job.pct || 0}%"></i></div>` : ''}
      ${job?.error ? `<div class="small" style="color:var(--bad);white-space:pre-wrap;max-height:120px;overflow:auto">Lỗi: ${esc(job.error)}</div>` : ''}
      ${E.previewUrl && (!E.finalUrl || job?.preview) && !running ? `<div class="row mt small" style="gap:6px"><span class="muted">Bản xem thử chính xác phát ở khung xem bên trái.</span><button class="small" id="o-xt">▶ Xem lại</button></div>` : ''}
      ${E.finalUrl ? `<video class="final" controls src="${E.finalUrl}?v=${v}"></video>
        <div class="row mt" style="gap:4px">
          <a class="btn" href="${E.finalUrl}" download>⬇ Tải file</a>
          <button id="o-open">📁 Mở thư mục</button>
        </div>
        ${posts.length ? `<div class="row mt" style="gap:4px;flex-wrap:nowrap"><select id="o-post"><option value="">Gắn vào bài đăng…</option>${posts.map((p) => `<option value="${p.id}">${esc(p.code)} · ${esc(p.productName)}</option>`).join('')}</select><button id="o-attach">Gắn</button></div>` : ''}` : (running ? '' : '<p class="muted small">Chưa xuất video. Bấm "Xuất video" ở trên khi đã ưng.</p>')}
      <p class="muted small mt">Nhớ bật nhãn "Thông tin AI" khi đăng Reels.</p>`;
    if ($('#o-xt')) $('#o-xt').onclick = () => enterExact(E.previewUrl + '?v=' + Date.now());
    if ($('#o-open')) $('#o-open').onclick = () => api(`/api/edits/${E.id}/open-folder`, { method: 'POST' });
    if ($('#o-attach')) $('#o-attach').onclick = async () => {
      const pid = $('#o-post').value; if (!pid) return toast('Chọn bài đăng trước.', true);
      try { const r = await api(`/api/edits/${E.id}/attach-post`, { method: 'POST', body: { postId: pid } }); toast('Đã gắn video vào bài ' + r.code); } catch (e) { toast(e.message, true); }
    };
  }
  async function startRender(preview) {
    if (!preview) setTab('out');
    if (!E.clips.length) return toast('Chưa có clip nào.', true);
    stop();
    try {
      await save(true);
      await api(`/api/edits/${E.id}/render`, { method: 'POST', body: { preview } });
      pollJob();
    } catch (e) { toast(e.message, true); }
  }
  async function pollJob() {
    const id = E.id;
    $('#ed-export').disabled = $('#ed-preview').disabled = true;
    for (;;) {
      if (!E || E.id !== id || !$('#outbox')) return;
      const r = await api(`/api/edits/${id}/job`).catch(() => null);
      if (!r) return;
      renderOut(r.job);
      if (!r.job?.running) {
        E.finalUrl = r.finalUrl; E.previewUrl = r.previewUrl; E.job = r.job;
        $('#ed-export').disabled = $('#ed-preview').disabled = false;
        renderOut(r.job);
        if (!r.job?.error) {
          toast(r.job?.preview ? 'Đã render bản xem thử' : 'Đã xuất video xong');
          if (r.job?.preview) {
            enterExact(r.previewUrl + '?v=' + Date.now()); $('#stage').scrollIntoView({ block: 'nearest' });
          }
        }
        return;
      }
      await new Promise((ok) => setTimeout(ok, 700));
    }
  }
})();
