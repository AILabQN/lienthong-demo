// Đơn mẫu của bác sĩ: hộp thoại lưu thành mẫu và hộp thoại chọn mẫu, dùng ở form kê đơn và trang chi tiết đơn.
import { $, api, esc, modal, alertBox, toast, debounce, loaiBadge, homNay, ApiError } from './core.js';

/** Một mẫu trong danh sách: tên, chẩn đoán, thuốc. */
export const tomTatMau = (m) => `<div class="row" style="gap:8px"><strong>${esc(m.ten)}</strong> ${loaiBadge(m.loai_don_thuoc)}</div>
  ${m.ghi_chu ? `<div class="small">${esc(m.ghi_chu)}</div>` : ''}
  <div class="muted small">${esc(m.chan_doan.map((c) => [c.ma_chan_doan, c.ten_chan_doan].filter(Boolean).join(' ')).join('; ') || 'Chưa có chẩn đoán')}</div>
  <div class="small">${m.thuoc.map((t) => `${esc(t.ten_thuoc)}${t.so_luong != null ? ` <span class="muted">${esc(t.so_luong)} ${esc(t.don_vi_tinh || '')}</span>` : ''}`).join(' · ')}</div>`;

export const layMau = (id) => api(`/api/don-mau/${id}?ngay=${homNay()}`);

/** Hỏi tên rồi lưu nội dung đơn đang có thành mẫu. */
export function luuThanhMau(don) {
  const goiY = don.chan_doan?.find((c) => c.ten_chan_doan)?.ten_chan_doan || '';
  const m = modal('Lưu thành đơn mẫu', `<div id="m"></div>
    <label>Tên đơn mẫu <span class="req">*</span></label><input id="mTen" maxlength="200">
    <label style="margin-top:12px">Áp dụng cho, điều cần kiểm tra</label><input id="mGhiChu" maxlength="500" placeholder="VD: Người lớn, không dị ứng penicillin">
    <p class="muted small" style="margin-bottom:0">Mẫu lưu chẩn đoán, thuốc, lời dặn, lưu ý và số ngày tái khám. Không lưu thông tin bệnh nhân và phần kết luận. Nếu lời dặn hoặc lưu ý có nội dung riêng của bệnh nhân này, hãy sửa lại trong mẫu.</p>`,
    { foot: '<button data-close>Hủy</button><button class="primary" id="mLuu">Lưu đơn mẫu</button>' });
  const ten = $('#mTen', m.el);
  ten.value = goiY.slice(0, 200);
  ten.select();
  let ghiDe = null;
  const nut = $('#mLuu', m.el);
  ten.oninput = () => {
    ghiDe = null;
    nut.textContent = 'Lưu đơn mẫu';
  };
  nut.onclick = async () => {
    nut.disabled = true;
    try {
      const body = { ...don, ten: ten.value, ghi_chu: $('#mGhiChu', m.el).value };
      await api('/api/don-mau' + (ghiDe ? '/' + ghiDe : ''), { method: ghiDe ? 'PUT' : 'POST', body });
      m.close();
      toast(`Đã lưu đơn mẫu “${ten.value.trim()}”`);
    } catch (e) {
      ghiDe = (e.status === 409 && e.body.trung_id) || null;
      $('#m', m.el).innerHTML = alertBox('error', '', [...(e instanceof ApiError ? e.errors : [e.message]), ...(ghiDe ? ['Đổi tên khác, hoặc bấm “Ghi đè mẫu cũ”.'] : [])]);
      nut.textContent = ghiDe ? 'Ghi đè mẫu cũ' : 'Lưu đơn mẫu';
      nut.disabled = false;
    }
  };
}

/** Hộp thoại chọn mẫu. onChon(ketQua, kieu): kieu = 'THAY' | 'THEM'. */
export async function chonMau(onChon) {
  const m = modal('Chọn đơn mẫu', `<input id="mQ" placeholder="Tìm theo tên mẫu, chẩn đoán, thuốc…"><div id="mDs" style="margin-top:12px"></div>`, { wide: true });
  const ve = async () => {
    const q = $('#mQ', m.el).value.trim();
    const ds = await api('/api/don-mau?q=' + encodeURIComponent(q));
    $('#mDs', m.el).innerHTML = ds.map((x) => `<div class="row" style="align-items:flex-start;gap:12px;padding:12px 0;border-top:1px solid var(--border)">
      <div style="flex:1;min-width:220px">${tomTatMau(x)}</div>
      <div class="row" style="gap:6px"><button class="sm" data-mau="${x.id}" data-kieu="THEM">Thêm vào đơn</button><button class="sm primary" data-mau="${x.id}" data-kieu="THAY">Dùng mẫu này</button></div></div>`).join('')
      || `<p class="muted">${q ? 'Không tìm thấy đơn mẫu.' : 'Chưa có đơn mẫu. Kê một đơn rồi bấm “Lưu thành đơn mẫu”, hoặc tạo ở trang Đơn mẫu.'}</p>`;
  };
  $('#mQ', m.el).oninput = debounce(ve, 250);
  $('#mDs', m.el).onclick = async (e) => {
    const b = e.target.closest('[data-mau]');
    if (!b) return;
    try {
      const r = await layMau(b.dataset.mau);
      m.close();
      onChon(r, b.dataset.kieu);
    } catch (x) {
      toast(x.message, 'error');
    }
  };
  await ve();
}
