// Tiện ích dùng chung cho mọi trang.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Trạng thái phiên đăng nhập (gán ở app.js). */
export const state = { me: null };

export class ApiError extends Error {
  constructor(status, body) {
    super((body && body.errors && body.errors.join('; ')) || `HTTP ${status}`);
    this.status = status;
    this.body = body || {};
    this.errors = (body && body.errors) || [this.message];
  }
}

async function xuLy(res) {
  let data = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) {
    if (res.status === 401 && data && data.can_dang_nhap) {
      toast('Phiên đăng nhập đã hết hạn. Đang chuyển về trang đăng nhập…', 'warn');
      setTimeout(() => (location.href = '/?het_han=1'), 1500);
    }
    if (data && data.khoa_ban_quyen) setTimeout(() => location.reload(), 1500); // tải lại sẽ hiện trang bản quyền
    throw new ApiError(res.status, data);
  }
  return data;
}

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  return xuLy(res);
}

/** Gửi file nhị phân. */
export async function upload(path, file) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
    body: file,
    credentials: 'same-origin',
  });
  return xuLy(res);
}

export function toast(msg, type = 'ok', ms = 4500) {
  let box = $('#toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = `alert ${type}`;
  el.innerHTML = Array.isArray(msg) ? `<ul>${msg.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : esc(msg);
  box.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export function alertBox(type, title, items = []) {
  if (!items.length && !title) return '';
  return `<div class="alert ${type}">${title ? `<strong>${esc(title)}</strong>` : ''}${
    items.length ? `<ul>${items.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''
  }</div>`;
}

export const TRANG_THAI = {
  NHAP: 'Nháp', DANG_GUI: 'Đang gửi', LOI: 'Gửi lỗi', DA_GUI: 'Đã gửi',
  DA_THEM: 'Đang hoạt động', DA_XOA: 'Đã xóa', CHUA_THEM: 'Chưa xác nhận',
  CON_HAN: 'Còn hạn', SAP_HET: 'Sắp hết hạn', HET_HAN: 'Hết hạn', CHUA_CAI: 'Chưa cài',
};
/** Ngày hôm nay theo giờ máy người dùng (toISOString là giờ UTC, lệch ngày trước 7h sáng). */
export const homNay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const LOAI_DON = { c: 'Thông thường', n: 'Gây nghiện', h: 'Hướng thần & tiền chất', y: 'Y học cổ truyền' };
export const GIOI_TINH = { 1: 'Chưa rõ', 2: 'Nam', 3: 'Nữ' };
export const HANH_DONG = {
  TAO: 'Tạo đơn', SUA: 'Sửa đơn', IMPORT: 'Nhập từ Excel', KY_SO: 'Ký số', KY_SO_LOI: 'Ký số thất bại',
  GUI_THANH_CONG: 'Gửi thành công', GUI_LOI: 'Gửi thất bại',
};

export const badge = (tt) => `<span class="badge ${esc(tt)}">${esc(TRANG_THAI[tt] || tt)}</span>`;
export const loaiBadge = (l) => `<span class="badge loai" title="${esc(LOAI_DON[l])}">${esc(l)} · ${esc(LOAI_DON[l] || '')}</span>`;
export const dmy = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : iso || '');
export const dmyHm = (s) => (s ? `${dmy(s.slice(0, 10))} ${s.slice(11, 16)}` : '');
export const json = (v) => {
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {}
  }
  return `<pre class="json">${esc(typeof v === 'string' ? v : JSON.stringify(v, null, 2))}</pre>`;
};

/** Trạng thái hiệu lực chứng thư. */
export function hieuLucChungThu(den) {
  if (!den) return 'CHUA_CAI';
  const con = (new Date(den.replace(' ', 'T')) - new Date()) / 86400000;
  return con < 0 ? 'HET_HAN' : con < 30 ? 'SAP_HET' : 'CON_HAN';
}

export function debounce(fn, ms = 250) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

/** Hộp thoại. Trả về {el, body, close}. */
export function modal(title, html, { wide = false, foot = '' } = {}) {
  const d = document.createElement('dialog');
  if (wide) d.className = 'wide';
  d.innerHTML = `<div class="dlg-head"><strong>${esc(title)}</strong><span class="spacer"></span><button class="sm" data-close>Đóng</button></div>
    <div class="dlg-body">${html}</div>${foot ? `<div class="dlg-foot">${foot}</div>` : ''}`;
  document.body.appendChild(d);
  const close = () => {
    d.close();
    d.remove();
  };
  d.addEventListener('click', (e) => {
    if (e.target.matches('[data-close]') || e.target === d) close();
  });
  d.addEventListener('cancel', close);
  d.showModal();
  return { el: d, body: $('.dlg-body', d), close };
}

export function confirmDlg(message, { ok = 'Đồng ý', danger = false } = {}) {
  return new Promise((resolve) => {
    const m = modal('Xác nhận', `<p style="margin:0">${esc(message)}</p>`, {
      foot: `<button data-close>Hủy</button><button class="${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button>`,
    });
    m.el.addEventListener('close', () => resolve(false));
    $('[data-ok]', m.el).onclick = () => {
      resolve(true);
      m.close();
    };
  });
}

/** Phân trang. r = {total, page, size} */
export function pager(el, r, onPage) {
  const pages = Math.max(1, Math.ceil(r.total / r.size));
  const from = r.total ? (r.page - 1) * r.size + 1 : 0;
  const to = Math.min(r.total, r.page * r.size);
  el.innerHTML = `<span class="muted small">${from}–${to} / ${r.total}</span>
    <button class="sm" ${r.page <= 1 ? 'disabled' : ''} data-p="${r.page - 1}">‹ Trước</button>
    <span class="small">Trang ${r.page}/${pages}</span>
    <button class="sm" ${r.page >= pages ? 'disabled' : ''} data-p="${r.page + 1}">Sau ›</button>`;
  $$('button', el).forEach((b) => (b.onclick = () => onPage(Number(b.dataset.p))));
}

/** Tham số query trong hash: #/duong-dan?a=1 */
export function hashQuery() {
  const i = location.hash.indexOf('?');
  return Object.fromEntries(new URLSearchParams(i >= 0 ? location.hash.slice(i + 1) : ''));
}
export function setHashQuery(obj) {
  const base = location.hash.split('?')[0] || '#/';
  const q = new URLSearchParams(Object.entries(obj).filter(([, v]) => v !== '' && v != null)).toString();
  history.replaceState(null, '', base + (q ? '?' + q : ''));
}

export const isBacSi = () => state.me?.loai === 'BAC_SI';

/** Breadcrumb trên thanh trên cùng: [[tên, href?], ...] */
export function setCrumbs(items) {
  $('#crumbs').innerHTML = items.map(([t, href]) => (href ? `<a href="${href}">${esc(t)}</a>` : `<b>${esc(t)}</b>`)).join(' / ');
  document.title = `${items.at(-1)[0]} · Liên thông đơn thuốc`;
}

/** Báo cho khung ứng dụng biết dữ liệu đơn đã đổi (cập nhật bộ đếm lỗi trên menu). */
export const baoDonThayDoi = () => window.dispatchEvent(new Event('don-thay-doi'));

/** Bắt lỗi API trong handler sự kiện và báo cho người dùng. */
export const safe = (fn) => async (...a) => {
  try {
    await fn(...a);
  } catch (e) {
    if (e instanceof ApiError) toast(e.errors, 'error', 7000);
    else {
      console.error(e);
      toast(e.message, 'error');
    }
  }
};

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}
