import { guiDon } from '../ky-tu-xa.js';
import { luuThanhMau } from '../don-mau.js';
import { $, api, esc, badge, loaiBadge, dmy, dmyHm, json, alertBox, toast, modal, confirmDlg, isBacSi, state, setCrumbs, safe, GIOI_TINH, HANH_DONG, TRANG_THAI, baoDonThayDoi } from '../core.js';

const kv = (k, v) => (v === null || v === undefined || v === '' ? '' : `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`);
const LOP = { GUI_THANH_CONG: 'ok', GUI_LOI: 'bad', KY_SO_LOI: 'bad', KY_SO: 'info' };

export default async function chiTietDon(view, id, msgHtml = '') {
  const [r, ls] = await Promise.all([api('/api/don-thuoc/' + id), api(`/api/don-thuoc/${id}/lich-su`)]);
  const d = r.don;
  const bs = isBacSi();
  const sua = bs && ['NHAP', 'LOI'].includes(d.trang_thai);
  setCrumbs([['Đơn thuốc', '#/don-thuoc'], [d.ma_don_thuoc]]);

  let phanHoi = null;
  try { phanHoi = d.phan_hoi ? JSON.parse(d.phan_hoi) : null; } catch {}

  view.innerHTML = `
  <div class="page-head">
    <div><h1 class="mono">${esc(d.ma_don_thuoc)}</h1>
      <div class="sub row" style="gap:6px;margin-top:6px">${badge(d.trang_thai)} ${loaiBadge(d.loai_don_thuoc)} ${d.ky_so_luc ? '<span class="badge loai">✎ Đã ký số</span>' : ''}
        <span>· Kê lúc ${esc(dmyHm(d.ngay_gio_ke_don))} bởi ${esc(d.bac_si?.ho_ten || d.bac_si?.ma_lien_thong)}</span></div></div>
    <div class="actions">
      <a class="btn" href="/in-don?id=${d.id}" target="_blank">🖨 In đơn</a>
      <button id="aPayload">Xem dữ liệu gửi</button>
      ${state.me.co_tra_cuu && d.trang_thai === 'DA_GUI' ? '<button id="aTraCuu">Tra cứu trên hệ thống</button>' : ''}
      ${bs && d.trang_thai === 'DA_GUI' ? `<a class="btn" href="#/ke-don?thay_the=${d.id}">Kê đơn thay thế</a>` : ''}
      ${bs ? `<a class="btn" href="#/ke-don?benh_nhan_id=${d.benh_nhan_id}">Kê đơn mới cho BN này</a>` : ''}
      ${bs && d.thuoc.length ? '<button id="aMau">Lưu thành đơn mẫu</button>' : ''}
      ${sua && d.trang_thai === 'NHAP' && !d.so_lan_gui ? '<button class="danger" id="aXoa">Xóa nháp</button>' : ''}
      ${sua ? `<a class="btn" href="#/don-thuoc/${d.id}/sua">Sửa</a><button class="primary" id="aGui">${d.so_lan_gui ? 'Gửi lại' : 'Gửi lên hệ thống'}</button>` : ''}
    </div>
  </div>
  <div id="dMsg">${msgHtml}${
    d.trang_thai === 'DA_GUI'
      ? alertBox('ok', `Đã gửi thành công lên hệ thống Đơn thuốc quốc gia lúc ${dmyHm(d.ngay_gui_thanh_cong)}.`)
      : (r.errors.length ? alertBox('error', 'Đơn chưa đủ điều kiện gửi:', r.errors) : '') + (r.warnings.length ? alertBox('warn', 'Lưu ý:', r.warnings) : '')
  }</div>
  <div class="cols">
    <div>
      <div class="card"><div class="card-head"><h2>Bệnh nhân</h2>${d.benh_nhan_id ? `<div class="actions"><a class="btn sm" href="#/benh-nhan/${d.benh_nhan_id}">Hồ sơ bệnh nhân</a></div>` : ''}</div>
        <div class="card-body"><dl class="kv">
          ${kv('Họ tên', d.ho_ten_benh_nhan)}${kv('Ngày sinh', dmy(d.ngay_sinh_benh_nhan))}${kv('Giới tính', GIOI_TINH[d.gioi_tinh])}
          ${kv('Cân nặng', d.can_nang != null ? d.can_nang + ' kg' : '')}${kv('CCCD', d.ma_dinh_danh_cong_dan)}${kv('Mã định danh y tế', d.ma_dinh_danh_y_te)}
          ${kv('Mã số BHYT', d.ma_the_bhyt)}${kv('Địa chỉ', d.dia_chi)}${kv('Số điện thoại', d.so_dien_thoai_nguoi_kham_benh)}${kv('Người giám hộ', d.thong_tin_nguoi_giam_ho)}
        </dl></div></div>
      <div class="card"><div class="card-head"><h2>Chẩn đoán</h2></div><div class="card-body flush"><table>
        <thead><tr><th>Mã ICD10</th><th>Tên chẩn đoán</th><th>Kết luận</th></tr></thead><tbody>
        ${d.chan_doan.map((c) => `<tr><td class="mono">${esc(c.ma_chan_doan)}</td><td>${esc(c.ten_chan_doan)}</td><td>${esc(c.ket_luan)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">Chưa có</td></tr>'}
      </tbody></table></div></div>
      <div class="card"><div class="card-head"><h2>Thuốc (${d.thuoc.length})</h2></div><div class="card-body flush table-wrap"><table>
        <thead><tr><th>#</th><th>Mã quốc gia</th><th>Tên thuốc</th><th>${d.loai_don_thuoc === 'y' ? 'Dược liệu' : 'Hoạt chất'}</th><th class="num">SL</th><th>ĐVT</th><th class="num">Số ngày</th><th>Cách dùng</th></tr></thead><tbody>
        ${d.thuoc.map((t, i) => `<tr><td>${i + 1}</td><td class="mono">${esc(t.ma_thuoc)}</td><td>${esc(t.ten_thuoc)}${t.ham_luong ? ` <span class="muted">${esc(t.ham_luong)}</span>` : ''}${t.ma_noi_bo ? `<div class="muted small mono">${esc(t.ma_noi_bo)}</div>` : ''}</td><td>${esc(t.biet_duoc)}</td><td class="num">${esc(t.so_luong)}</td><td>${esc(t.don_vi_tinh)}</td><td class="num">${esc(t.so_ngay ?? '')}</td><td>${esc(t.cach_dung)}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">Chưa có</td></tr>'}
      </tbody></table></div></div>
      ${d.dot_dung.length ? `<div class="card"><div class="card-head"><h2>Đợt dùng thuốc</h2></div><div class="card-body flush"><table>
        <thead><tr><th>Đợt</th><th>Từ ngày</th><th>Đến ngày</th><th class="num">Số thang</th></tr></thead><tbody>
        ${d.dot_dung.map((x) => `<tr><td>${esc(x.dot)}</td><td>${esc(dmy(x.tu_ngay))}</td><td>${esc(dmy(x.den_ngay))}</td><td class="num">${esc(x.so_thang_thuoc ?? '')}</td></tr>`).join('')}
      </tbody></table></div></div>` : ''}
      <div class="card"><div class="card-head"><h2>Dặn dò</h2></div><div class="card-body"><dl class="kv">
        ${kv('Hình thức điều trị', d.hinh_thuc_dieu_tri != null ? `${d.hinh_thuc_dieu_tri} · ${d.ten_hinh_thuc_dieu_tri || ''}` : '')}
        ${kv('Tái khám sau', d.ngay_tai_kham != null ? d.ngay_tai_kham + ' ngày' : '')}${kv('Lời dặn', d.loi_dan)}${kv('Lưu ý', d.luu_y)}
      </dl>${!d.hinh_thuc_dieu_tri && !d.loi_dan && !d.luu_y && d.ngay_tai_kham == null ? '<span class="muted">Không có</span>' : ''}</div></div>
    </div>

    <div>
      <div class="card"><div class="card-head"><h2>Liên thông</h2></div><div class="card-body"><dl class="kv" style="grid-template-columns:130px 1fr">
        <dt>Trạng thái</dt><dd>${badge(d.trang_thai)}</dd>
        ${kv('Số lần gửi', d.so_lan_gui)}${kv('HTTP gần nhất', d.http_status)}${kv('Gửi thành công', dmyHm(d.ngay_gui_thanh_cong))}
        ${kv('Ký số lúc', dmyHm(d.ky_so_luc))}${kv('Người ký', d.ky_so_nguoi)}${kv('Tổ chức cấp chứng thư', d.ky_so_to_chuc)}${kv('Serial chứng thư', d.ky_so_serial)}
        ${d.thay_the ? `<dt>Thay thế đơn</dt><dd><a class="mono" href="#/don-thuoc/${d.thay_the.id}">${esc(d.thay_the.ma_don_thuoc)}</a></dd>` : ''}
        ${d.bi_thay_the_boi ? `<dt>Được thay bằng</dt><dd><a class="mono" href="#/don-thuoc/${d.bi_thay_the_boi.id}">${esc(d.bi_thay_the_boi.ma_don_thuoc)}</a></dd>` : ''}
        ${d.import_lo ? `<dt>Nguồn</dt><dd><a href="#/lo-import/${d.import_lo.id}">Lô import #${d.import_lo.id}</a><div class="muted small">${esc(d.import_lo.ten_file)}</div></dd>` : '<dt>Nguồn</dt><dd>Kê trên form</dd>'}
      </dl>
      ${phanHoi ? `<h3 style="margin-top:14px">Phản hồi gần nhất</h3>${json(phanHoi)}` : ''}
      ${d.payload_gui ? `<details style="margin-top:10px"><summary style="cursor:pointer" class="small">Dữ liệu đã gửi lần gần nhất</summary>${json(d.payload_gui)}</details>` : ''}
      </div></div>
      <div class="card"><div class="card-head"><h2>Lịch sử</h2></div><div class="card-body">
        ${ls.length ? `<ul class="timeline">${ls.map((l) => `<li class="${LOP[l.hanh_dong] || ''}">
          <div class="t">${esc(HANH_DONG[l.hanh_dong] || l.hanh_dong)}</div>
          <div class="m">${esc(dmyHm(l.thoi_gian))}${l.thoi_gian.slice(16)} · ${esc(l.nguoi || '')}${l.thoi_luong_ms != null ? ` · ${l.thoi_luong_ms} ms` : ''}</div>
          ${l.ghi_chu ? `<div class="small">${esc(l.ghi_chu)}</div>` : ''}
          ${l.api_log_id && !bs ? `<a class="small" href="#/nhat-ky?don_thuoc_id=${d.id}">Xem nhật ký API</a>` : ''}</li>`).join('')}</ul>` : '<span class="muted">Chưa có</span>'}
      </div></div>
    </div>
  </div>`;

  if ($('#aMau', view)) $('#aMau', view).onclick = () => luuThanhMau(d);
  $('#aPayload', view).onclick = safe(async () => {
    const p = await api(`/api/don-thuoc/${d.id}/payload`);
    modal('Dữ liệu gửi lên /api/v1/gui-don-thuoc', alertBox('error', p.errors.length ? 'Chưa đủ điều kiện gửi:' : '', p.errors) +
      (['PFX', 'TU_XA'].includes(state.me.ky_so.phuong_thuc) && d.trang_thai !== 'DA_GUI' ? alertBox('info', 'Trường signature sẽ được thêm khi ký số lúc gửi.') : '') + json(p.payload), { wide: true });
  });
  if ($('#aTraCuu', view))
    $('#aTraCuu', view).onclick = safe(async () => {
      const t = await api(`/api/don-thuoc/${d.id}/tra-cuu`);
      modal('Đơn thuốc trên hệ thống quốc gia (API lấy đơn thuốc)', json(t.data), { wide: true });
    });
  if ($('#aXoa', view))
    $('#aXoa', view).onclick = safe(async () => {
      if (!(await confirmDlg(`Xóa đơn nháp ${d.ma_don_thuoc}?`, { ok: 'Xóa', danger: true }))) return;
      await api('/api/don-thuoc/' + d.id, { method: 'DELETE' });
      toast('Đã xóa đơn nháp');
      baoDonThayDoi();
      location.hash = '#/don-thuoc';
    });
  if ($('#aGui', view))
    $('#aGui', view).onclick = async (e) => {
      e.target.disabled = true;
      let msg;
      try {
        const g = await guiDon(d.id);
        toast(`${g.message}: ${g.don.ma_don_thuoc}`);
        msg = '';
      } catch (err) {
        msg = alertBox('error', 'Không gửi được đơn:', err.errors || [err.message]);
      }
      baoDonThayDoi();
      await chiTietDon(view, id, msg);
    };
}
