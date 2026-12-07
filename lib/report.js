// Đọc file CSV báo cáo hoa hồng (Shopee Affiliate hoặc nguồn khác).
// Tự đoán cột theo tên; người dùng có thể chỉnh lại cột trên giao diện.

export function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  const headers = (rows.shift() || []).map((h) => h.trim());
  return { headers, rows };
}

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '');

const GUESS = {
  subId: ['subid', 'subid1', 'subids', 'sub_id'],
  commission: ['hoahongrong', 'tonghoahong', 'hoahong', 'commission', 'netcommission', 'totalcommission', 'affiliatecommission'],
  orderValue: ['giatridonhang', 'giatrimua', 'purchasevalue', 'ordervalue', 'giatri', 'doanhthu'],
  date: ['thoigiandathang', 'ngaydathang', 'ordertime', 'clicktime', 'date', 'ngay', 'thoigian'],
  status: ['trangthaidonhang', 'trangthai', 'orderstatus', 'status'],
  orderId: ['iddonhang', 'madonhang', 'orderid', 'checkoutid'],
};

export function guessColumns(headers) {
  const n = headers.map(norm);
  const pick = {};
  for (const [key, cands] of Object.entries(GUESS)) {
    let idx = -1;
    for (const c of cands) {
      idx = n.findIndex((h) => h === c);
      if (idx < 0) idx = n.findIndex((h) => h.includes(c));
      if (idx >= 0) break;
    }
    pick[key] = idx >= 0 ? headers[idx] : '';
  }
  return pick;
}

export function toNumber(v) {
  if (v == null) return 0;
  let s = String(v).replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  // "1.234.567" hoặc "1,234,567" là số nghìn; "12,5" là số thập phân
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else s = s.replace(',', '.');
  return Number(s) || 0;
}

export function toDate(v) {
  if (!v) return '';
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/); // dd/mm/yyyy
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(s);
  return isNaN(d) ? '' : d.toISOString().slice(0, 10);
}

export function mapRows({ headers, rows }, cols) {
  const ix = (name) => (name ? headers.indexOf(name) : -1);
  const I = Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, ix(v)]));
  return rows.map((r) => ({
    orderId: I.orderId >= 0 ? (r[I.orderId] || '').trim() : '',
    subId: I.subId >= 0 ? (r[I.subId] || '').trim().split(/[-|,\s]/)[0].toUpperCase() : '',
    commission: I.commission >= 0 ? toNumber(r[I.commission]) : 0,
    orderValue: I.orderValue >= 0 ? toNumber(r[I.orderValue]) : 0,
    date: I.date >= 0 ? toDate(r[I.date]) : '',
    status: I.status >= 0 ? (r[I.status] || '').trim() : '',
  }));
}
