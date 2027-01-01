import { $, api, esc, dmy, dmyHm, debounce, pager, setCrumbs, isBacSi, modal, toast, alertBox, safe, GIOI_TINH, ApiError } from '../core.js';
import { bangDon } from './don-list.js';

export async function trangBenhNhan(view) {
  setCrumbs([['Bệnh nhân']]);
  view.innerHTML = `<div class="page-head"><div><h1>Bệnh nhân</h1><div class="sub">Hồ sơ bệnh nhân được tạo/cập nhật tự động khi kê đơn</div></div></div>
  <div class="card">
    <div class="filters"><div style="flex:1"><label>Tìm kiếm</label><input id="q" placeholder="Họ tên, CCCD, mã định danh y tế, mã BHYT, số điện thoại"></div></div>
    <div class="table-wrap"><table><thead><tr><th>Họ tên</th><th>Ngày sinh</th><th>Giới tính</th><th>CCCD</th><th>Mã BHYT</th><th>Điện thoại</th><th class="num">Số đơn</th><th>Lần kê gần nhất</th></tr></thead>
      <tbody id="body"></tbody></table></div>
    <div class="pager" id="pager"></div></div>`;
  let page = 1;
  async function load() {
    const r = await api(`/api/benh-nhan?page=${page}&q=${encodeURIComponent($('#q', view).value)}`);
    $('#body', view).innerHTML = r.items.map((b) => `<tr class="clickable" onclick="location.hash='#/benh-nhan/${b.id}'">
      <td><a href="#/benh-nhan/${b.id}">${esc(b.ho_ten)}</a></td><td>${esc(dmy(b.ngay_sinh))}</td><td>${esc(GIOI_TINH[b.gioi_tinh] || '')}</td>
      <td class="mono">${esc(b.ma_dinh_danh_cong_dan)}</td><td class="mono">${esc(b.ma_the_bhyt)}</td><td>${esc(b.so_dien_thoai)}</td>
      <td class="num">${b.so_don}</td><td>${esc(dmyHm(b.lan_kham_cuoi))}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">Không có bệnh nhân</td></tr>';
    pager($('#pager', view), r, (p) => ((page = p), load()));
  }
  $('#q', view).oninput = debounce(() => ((page = 1), load()), 300);
  await load();
}

const FIELDS = [
  ['ho_ten', 'Họ tên *', 'c6'], ['ngay_sinh', 'Ngày sinh', 'c3', 'date'], ['gioi_tinh', 'Giới tính', 'c3', 'gt'],
  ['ma_dinh_danh_cong_dan', 'CCCD', 'c4'], ['ma_dinh_danh_y_te', 'Mã định danh y tế', 'c4'], ['ma_the_bhyt', 'Mã số BHYT', 'c4'],
  ['can_nang', 'Cân nặng (kg)', 'c3', 'number'], ['so_dien_thoai', 'Số điện thoại', 'c3'], ['dia_chi', 'Địa chỉ', 'c6'],
  ['thong_tin_nguoi_giam_ho', 'Người giám hộ', 'c12'],
];

export async function trangChiTietBenhNhan(view, id) {
  const b = await api('/api/benh-nhan/' + id);
  setCrumbs([['Bệnh nhân', '#/benh-nhan'], [b.ho_ten]]);
  const kv = (k, v) => `<dt>${k}</dt><dd>${esc(v || '—')}</dd>`;
  view.innerHTML = `
  <div class="page-head"><div><h1>${esc(b.ho_ten)}</h1><div class="sub">${esc(dmy(b.ngay_sinh))} · ${esc(GIOI_TINH[b.gioi_tinh] || '')}</div></div>
    <div class="actions"><button id="sua">Sửa thông tin</button>${isBacSi() ? `<a class="btn primary" href="#/ke-don?benh_nhan_id=${b.id}">＋ Kê đơn cho bệnh nhân này</a>` : ''}</div></div>
  <div class="card"><div class="card-head"><h2>Thông tin hành chính</h2><span class="muted small">Cập nhật lần cuối ${esc(dmyHm(b.updated_at))}</span></div>
    <div class="card-body cols-2"><dl class="kv">${kv('CCCD', b.ma_dinh_danh_cong_dan)}${kv('Mã định danh y tế', b.ma_dinh_danh_y_te)}${kv('Mã số BHYT', b.ma_the_bhyt)}${kv('Cân nặng', b.can_nang != null ? b.can_nang + ' kg' : '')}</dl>
      <dl class="kv">${kv('Địa chỉ', b.dia_chi)}${kv('Số điện thoại', b.so_dien_thoai)}${kv('Người giám hộ', b.thong_tin_nguoi_giam_ho)}</dl></div>
    <div class="card-body" style="padding-top:0"><span class="hint">Sửa hồ sơ không làm thay đổi các đơn đã kê (đơn lưu bản sao thông tin tại thời điểm kê).</span></div></div>
  <div id="bang"></div>`;
  $('#sua', view).onclick = () => {
    const m = modal('Sửa thông tin bệnh nhân', `<div id="m"></div><form class="grid" id="f">${FIELDS.map(([k, t, c, kind]) => `<div class="${c}"><label>${t}</label>${
      kind === 'gt' ? `<select name="${k}"><option value="2">Nam</option><option value="3">Nữ</option><option value="1">Chưa rõ</option></select>`
        : `<input name="${k}" type="${kind || 'text'}" ${kind === 'number' ? 'step="0.1"' : ''}>`}</div>`).join('')}</form>`,
      { foot: '<button data-close>Hủy</button><button class="primary" id="luu">Lưu</button>' });
    const f = $('#f', m.el);
    for (const [k] of FIELDS) f.elements[k].value = b[k] ?? '';
    $('#luu', m.el).onclick = async () => {
      try {
        await api('/api/benh-nhan/' + id, { method: 'PUT', body: Object.fromEntries(new FormData(f)) });
        m.close();
        toast('Đã cập nhật');
        trangChiTietBenhNhan(view, id);
      } catch (e) {
        $('#m', m.el).innerHTML = alertBox('error', '', e instanceof ApiError ? e.errors : [e.message]);
      }
    };
  };
  await bangDon($('#bang', view), { fixed: { benh_nhan_id: id }, title: 'Đơn thuốc của bệnh nhân' });
}
