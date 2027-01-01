// Ký số từ xa phía trình duyệt: gửi yêu cầu, chờ bác sĩ xác nhận trên điện thoại.
import { $, api, esc, modal } from './core.js';

export const SO_DON_MOT_LAN = 50;
const nghi = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ký các đơn (tối đa 50). Xong thì kết thúc bình thường, không ký được thì ném lỗi có .errors. */
export async function kyTuXa(ids) {
  const loi = (msg) => Object.assign(new Error(msg), { errors: [msg] });
  const g = await api('/api/ky-so/tu-xa/bat-dau', { method: 'POST', body: { ids } });
  if (g.trang_thai === 'XONG') return;
  const m = modal('Chờ xác nhận ký số', `<p style="margin-top:0">Mở ứng dụng <b>${esc(g.ten_nha_cung_cap)}</b> trên điện thoại và xác nhận ký <b>${g.so_don}</b> đơn thuốc. Nên xác nhận ngay, Viettel chỉ chờ khoảng 2 phút.</p>
    <p class="mono small">${g.ma_don.slice(0, 5).map(esc).join('<br>')}${g.so_don > 5 ? `<br>… và ${g.so_don - 5} đơn khác` : ''}</p>
    <div class="row"><progress style="flex:1"></progress><span class="small muted" id="kyDem"></span></div>
    <p class="hint" style="margin-bottom:0">Đối chiếu mã đơn trên điện thoại trước khi xác nhận. Đóng cửa sổ này là dừng chờ, đơn chưa được gửi.</p>`);
  let dong = false;
  m.el.addEventListener('close', () => (dong = true));
  const dau = Date.now();
  let matMang = 0;
  try {
    while (Date.now() - dau < 6 * 60000) {
      for (let i = 0; i < 3 && !dong; i++) {
        $('#kyDem', m.el).textContent = `${Math.round((Date.now() - dau) / 1000)} giây`;
        await nghi(1000);
      }
      if (dong) throw loi('Đã dừng chờ ký số. Đơn chưa được gửi.');
      let r;
      try {
        r = await api(`/api/ky-so/tu-xa/giao-dich/${g.id}/kiem-tra`, { method: 'POST', body: {} });
        matMang = 0;
      } catch (e) {
        // Chập chờn mạng thì hỏi lại vài lần, không bỏ ngay giao dịch đang chờ
        if (e.status === 401 || e.status === 404 || ++matMang >= 4) throw e.errors ? e : loi('Mất kết nối khi chờ ký số: ' + e.message);
        continue;
      }
      if (r.trang_thai === 'XONG') return;
      if (r.thong_bao) throw loi(r.thong_bao);
    }
    throw loi('Quá thời gian chờ ký số, hãy gửi lại.');
  } finally {
    if (!dong) m.close();
  }
}

/** Gửi một đơn; cần ký từ xa thì ký rồi gửi lại. */
export async function guiDon(id) {
  const gui = () => api(`/api/don-thuoc/${id}/gui`, { method: 'POST', body: {} });
  try {
    return await gui();
  } catch (e) {
    if (!e.body?.can_ky) throw e;
  }
  await kyTuXa([id]);
  return gui();
}
