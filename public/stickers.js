/* Bộ nhãn dán có sẵn (tự vẽ bằng SVG). Khi chèn, trình duyệt vẽ ra ảnh PNG trong suốt
   rồi lưu vào thư viện nhãn dán để ffmpeg dùng khi xuất video. */
(function () {
  const F = "font-family=\"'Arial Black','Segoe UI Black',Arial,sans-serif\" font-weight=\"900\"";
  const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
  const txt = (x, y, size, fill, s, extra = '') => `<text x="${x}" y="${y}" ${F} font-size="${size}" fill="${fill}" text-anchor="middle" dominant-baseline="central" ${extra}>${s}</text>`;
  const star = (cx, cy, r1, r2, n) => {
    let d = '';
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? r2 : r1, a = (Math.PI * i) / n - Math.PI / 2;
      d += `${i ? 'L' : 'M'}${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }
    return d + 'Z';
  };
  const pill = (w, h, fill, text, color = '#fff', size = 64, stroke = '') => svg(w, h,
    `<rect x="8" y="8" width="${w - 16}" height="${h - 16}" rx="${(h - 16) / 2}" fill="${fill}" ${stroke}/>${txt(w / 2, h / 2 + 2, size, color, text)}`);

  const S = [
    ['arrow-down', 'Mũi tên xuống', svg(300, 400, '<path d="M95 20h110v190h70L150 380 25 210h70z" fill="#ff2d2d" stroke="#fff" stroke-width="16" stroke-linejoin="round"/>')],
    ['arrow-right', 'Mũi tên phải', svg(400, 260, '<path d="M20 85h200V20l160 110-160 110v-65H20z" fill="#ffd400" stroke="#111" stroke-width="14" stroke-linejoin="round"/>')],
    ['arrow-curve', 'Mũi tên cong', svg(360, 360, '<path d="M60 60C220 40 300 140 270 250" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round"/><path d="M60 60C220 40 300 140 270 250" fill="none" stroke="#ff2d2d" stroke-width="24" stroke-linecap="round"/><path d="M205 225l70 95 55-110z" fill="#ff2d2d" stroke="#fff" stroke-width="10" stroke-linejoin="round"/>')],
    ['circle', 'Vòng khoanh đỏ', svg(420, 300, '<ellipse cx="210" cy="150" rx="185" ry="120" fill="none" stroke="#ff2d2d" stroke-width="18" transform="rotate(-6 210 150)"/><path d="M60 95C120 30 330 20 395 120" fill="none" stroke="#ff2d2d" stroke-width="12" stroke-linecap="round"/>')],
    ['underline', 'Gạch chân vàng', svg(500, 120, '<path d="M20 80C140 40 300 30 480 55" fill="none" stroke="#ffd400" stroke-width="30" stroke-linecap="round"/><path d="M60 100C200 70 330 68 440 85" fill="none" stroke="#ffd400" stroke-width="14" stroke-linecap="round" opacity=".8"/>')],
    ['sale', 'SALE', svg(400, 400, `<path d="${star(200, 200, 190, 150, 18)}" fill="#e60023" stroke="#fff" stroke-width="10"/>${txt(200, 205, 104, '#fff', 'SALE')}`)],
    ['sale50', '-50%', svg(420, 260, `<path d="M20 130 100 20h300v220H100z" fill="#ffd400" stroke="#111" stroke-width="10" stroke-linejoin="round"/><circle cx="95" cy="130" r="20" fill="#111"/>${txt(258, 133, 110, '#e60023', '-50%')}`)],
    ['hot', 'HOT', svg(360, 200, `<rect x="10" y="10" width="340" height="180" rx="40" fill="#ff5a00"/><path d="M60 150c-30-40 0-80 20-100 0 30 20 40 30 30 0-30 20-50 20-70 40 30 60 90 30 140z" fill="#ffd400"/>${txt(225, 102, 100, '#fff', 'HOT')}`)],
    ['new', 'NEW', svg(320, 320, `<path d="${star(160, 160, 150, 128, 24)}" fill="#00b35a" stroke="#fff" stroke-width="8"/>${txt(160, 164, 92, '#fff', 'NEW')}`)],
    ['freeship', 'FREESHIP', svg(520, 180, `<path d="M10 30h500l-40 60 40 60H10l40-60z" fill="#00a9a5" stroke="#fff" stroke-width="8" stroke-linejoin="round"/>${txt(260, 92, 74, '#fff', 'FREESHIP')}`)],
    ['link', 'Link ở bình luận', svg(560, 300, `<path d="M40 20h480a30 30 0 0 1 30 30v130a30 30 0 0 1-30 30H330l-50 70-50-70H40a30 30 0 0 1-30-30V50a30 30 0 0 1 30-30z" fill="#fff" stroke="#e60023" stroke-width="10"/>${txt(280, 88, 54, '#e60023', 'LINK Ở')}${txt(280, 150, 54, '#e60023', 'BÌNH LUẬN')}`)],
    ['buy', 'MUA NGAY', svg(480, 200, `<rect x="10" y="20" width="440" height="150" rx="75" fill="#e60023" stroke="#fff" stroke-width="10"/>${txt(230, 97, 72, '#fff', 'MUA NGAY')}<path d="M395 120l55 75 12-30 30-10z" fill="#fff" stroke="#111" stroke-width="8" stroke-linejoin="round"/>`)],
    ['bestseller', 'BÁN CHẠY', svg(380, 380, `<path d="M120 250 80 370l70-30 40 40 20-120zM260 250l40 120-70-30-40 40-20-120z" fill="#c8102e"/><circle cx="190" cy="165" r="150" fill="#f5b700" stroke="#fff" stroke-width="10"/><circle cx="190" cy="165" r="118" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="10 8"/>${txt(190, 140, 56, '#7a3b00', 'BÁN')}${txt(190, 200, 56, '#7a3b00', 'CHẠY')}`)],
    ['today', 'CHỈ HÔM NAY', pill(520, 170, '#111', 'CHỈ HÔM NAY', '#ffd400', 62, 'stroke="#ffd400" stroke-width="8"')],
    ['stamp', 'CHỐT ĐƠN', svg(460, 220, `<g transform="rotate(-8 230 110)"><rect x="20" y="30" width="420" height="160" rx="18" fill="none" stroke="#e60023" stroke-width="14"/><rect x="38" y="48" width="384" height="124" rx="10" fill="none" stroke="#e60023" stroke-width="5"/>${txt(230, 113, 80, '#e60023', 'CHỐT ĐƠN')}</g>`)],
    ['before', 'TRƯỚC', pill(300, 150, '#555', 'TRƯỚC', '#fff', 64)],
    ['after', 'SAU', pill(260, 150, '#00b35a', 'SAU', '#fff', 70)],
    ['wow', 'WOW!', svg(400, 360, `<path d="${star(200, 180, 180, 120, 12)}" fill="#ffe14d" stroke="#111" stroke-width="10" stroke-linejoin="round"/>${txt(200, 186, 96, '#111', 'WOW!')}`)],
    ['heart', 'Trái tim', svg(320, 290, '<path d="M160 275C40 190 10 130 30 80 50 30 120 20 160 75c40-55 110-45 130 5 20 50-10 110-130 195z" fill="#ff3b6b" stroke="#fff" stroke-width="12" stroke-linejoin="round"/>')],
    ['star', 'Ngôi sao', svg(320, 310, `<path d="${star(160, 165, 150, 62, 5)}" fill="#ffd400" stroke="#fff" stroke-width="10" stroke-linejoin="round"/>`)],
    ['sparkle', 'Lấp lánh', svg(300, 300, '<path d="M150 10c12 90 50 128 140 140-90 12-128 50-140 140-12-90-50-128-140-140 90-12 128-50 140-140z" fill="#fff6b0" stroke="#ffd400" stroke-width="6"/><path d="M245 30c4 30 16 42 46 46-30 4-42 16-46 46-4-30-16-42-46-46 30-4 42-16 46-46z" fill="#fff"/>')],
    ['check', 'Dấu tích', svg(300, 300, '<circle cx="150" cy="150" r="138" fill="#00b35a" stroke="#fff" stroke-width="10"/><path d="M80 155l50 50 95-105" fill="none" stroke="#fff" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>')],
    ['cross', 'Dấu X', svg(300, 300, '<circle cx="150" cy="150" r="138" fill="#e60023" stroke="#fff" stroke-width="10"/><path d="M95 95l110 110M205 95 95 205" stroke="#fff" stroke-width="32" stroke-linecap="round"/>')],
    ['fire', 'Ngọn lửa', svg(260, 340, '<path d="M130 330C40 330 10 260 30 200c15-45 50-60 45-120 45 30 60 70 55 100 25-20 30-60 20-100 70 50 100 120 90 180-10 50-50 70-110 70z" fill="#ff5a00" stroke="#fff" stroke-width="10" stroke-linejoin="round"/><path d="M130 320c-40 0-60-30-50-65 8-25 30-35 35-60 30 25 50 50 50 80 0 25-15 45-35 45z" fill="#ffd400"/>')],
  ];

  window.BUILTIN_STICKERS = S.map(([key, label, s]) => ({ key, label, svg: s }));

  /** Vẽ SVG ra PNG trong suốt (cạnh dài `size` px). */
  window.rasterizeSticker = function (svgText, size = 640) {
    return new Promise((resolve, reject) => {
      const m = svgText.match(/width="(\d+)" height="(\d+)"/);
      const w0 = m ? +m[1] : 400, h0 = m ? +m[2] : 400;
      const k = size / Math.max(w0, h0);
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('Không vẽ được nhãn dán'))), 'image/png');
      };
      img.onerror = () => reject(new Error('SVG lỗi'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
    });
  };
})();
