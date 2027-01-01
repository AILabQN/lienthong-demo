import { $, api, esc, setCrumbs, alertBox, toast, state, dmyHm, ApiError } from '../core.js';

export default async function coSo(view) {
  setCrumbs([['Hệ thống'], ['Cơ sở KCB']]);
  const cs = await api('/api/admin/co-so');
  view.innerHTML = `
  <div class="page-head"><div><h1>Cấu hình cơ sở khám chữa bệnh</h1><div class="sub">Cập nhật lần cuối ${esc(dmyHm(cs.updated_at))}</div></div></div>
  <div id="msg">${cs.ma_bhyt ? '' : alertBox('warn', 'Cần nhập mã BHYT cơ sở (5 ký tự) để bác sĩ có thể kê đơn.')}</div>
  <div class="cols">
    <div class="card"><div class="card-head"><h2>Thông tin cơ sở</h2></div><div class="card-body">
      <form id="f" class="grid">
        <div class="c6"><label>Mã liên thông cơ sở</label><input name="ma_lien_thong" disabled>
          <div class="hint">Do hệ thống Đơn thuốc quốc gia cấp, dùng để đăng nhập (ví dụ 0151002).</div></div>
        <div class="c6"><label>Mã BHYT cơ sở (5 ký tự) <span class="req">*</span></label><input name="ma_bhyt" maxlength="5">
          <div class="hint">Là 5 ký tự đầu của mọi mã đơn thuốc. Chưa có thì đăng ký tại donthuocquocgia.vn.</div></div>
        <div class="c6"><label>Tên cơ sở</label><input name="ten" maxlength="500"></div>
        <div class="c6"><label>Đơn vị chủ quản</label><input name="don_vi_chu_quan" maxlength="500" placeholder="VD: SỞ Y TẾ TỈNH QUẢNG NGÃI"><div class="hint">In ở đầu đơn thuốc.</div></div>
        <div class="c4"><label>Số điện thoại</label><input name="so_dien_thoai" maxlength="50"></div>
        <div class="c8"><label>Địa chỉ</label><input name="dia_chi" maxlength="500"></div>
        <div class="c12"><button class="primary">Lưu cấu hình</button></div>
      </form></div></div>
    <div class="card"><div class="card-head"><h2>Kết nối hệ thống quốc gia</h2></div><div class="card-body small">
      <dl class="kv" style="grid-template-columns:120px 1fr">
        <dt>Chế độ</dt><dd>${state.me.mock ? '<span class="mock-flag">API GIẢ LẬP</span>' : 'Hệ thống thật'}</dd>
        <dt>Phiên quản trị</dt><dd>hết hạn ${esc(dmyHm(state.me.het_han))}</dd>
      </dl>
      <div id="msgLt"></div>
      <form id="lt" class="grid" style="margin-top:12px">
        <div class="c12"><label>Tên trường họ tên bệnh nhân</label><select name="truong_ho_ten"><option value="ho_ten_benh_nhan">ho_ten_benh_nhan (tài liệu API)</option><option value="ten_benh_nhan">ten_benh_nhan (HIS)</option></select></div>
        <div class="c12"><label>Tên trường BHYT</label><select name="truong_bhyt"><option value="ma_so_the_bao_hiem_y_te">ma_so_the_bao_hiem_y_te (tài liệu API)</option><option value="ma_so_bao_hiem_y_te">ma_so_bao_hiem_y_te (HIS)</option></select>
          <div class="hint">Tài liệu và HIS ghi khác nhau. Chỉ đổi khi đơn vị vận hành xác nhận.</div></div>
        <div class="c12"><label>Tên trường số thang (đơn y học cổ truyền)</label><input name="truong_so_thang" maxlength="50"></div>
        <div class="c12"><label>app-name</label><input name="app_name" maxlength="200" autocomplete="off"></div>
        <div class="c12"><label>app-key</label><input name="app_key" type="password" maxlength="200" autocomplete="new-password">
          <div class="hint">Dùng để tra cứu đơn đã gửi. Để trống app-key thì giữ khóa đã lưu; xóa app-name thì bỏ cả hai.</div></div>
        <div class="c12"><button class="primary">Lưu kết nối</button></div>
      </form></div></div>
  </div>`;
  const f = $('#f', view);
  for (const el of f.elements) if (el.name) el.value = cs[el.name] ?? '';
  const lt = $('#lt', view);
  const veLt = (d) => {
    for (const k of ['truong_ho_ten', 'truong_bhyt', 'truong_so_thang', 'app_name']) lt.elements[k].value = d[k] ?? '';
    lt.elements.app_key.value = '';
    lt.elements.app_key.placeholder = d.co_app_key ? '•••••• (đã lưu)' : '';
  };
  veLt(cs);
  lt.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/admin/lien-thong', { method: 'PUT', body: Object.fromEntries(new FormData(lt)) });
      veLt(r);
      state.me.co_tra_cuu = r.co_tra_cuu;
      $('#msgLt', view).innerHTML = '';
      toast('Đã lưu cấu hình kết nối');
    } catch (err) {
      $('#msgLt', view).innerHTML = alertBox('error', '', err instanceof ApiError ? err.errors : [err.message]);
    }
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/admin/co-so', { method: 'PUT', body: Object.fromEntries(new FormData(f)) });
      state.me.co_so = { ...state.me.co_so, ...r };
      $('#msg', view).innerHTML = '';
      toast('Đã lưu cấu hình');
    } catch (err) {
      $('#msg', view).innerHTML = alertBox('error', '', err instanceof ApiError ? err.errors : [err.message]);
    }
  };
}
