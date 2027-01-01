// CHỈ CÓ Ở BẢN DEMO. Chế độ "GỬI THẬT có nhập tay".
// Mặc định TẮT. Chỉ bật khi đặt biến môi trường CHO_GUI_THAT=1 trên host do BẠN kiểm soát.
// Khi bật: mỗi lần gửi, bác sĩ tự nhập cơ sở + tài khoản + chữ ký THẬT; hệ thống gọi thẳng
// Cổng Đơn thuốc quốc gia và KHÔNG lưu bất kỳ thông tin đăng nhập/chữ ký nào (không ghi CSDL,
// không ghi log). Chỉ cập nhật trạng thái đơn (đã gửi / lỗi) trong dữ liệu demo.
//
// KHÔNG sửa code bản chính: file này tái dùng các hàm thuần của bản chính.

const crypto = require('node:crypto');
const express = require('express');
const forge = require('node-forge');
const { napDon, duocXem } = require('./don-service');
const { taoPayload, kiemTra, MA_DON_RE, nowStr } = require('./donthuoc');
const { duLieuKy, docPfx } = require('./kyso');
const { run } = require('./db');

const BAT = process.env.CHO_GUI_THAT === '1';
// URL Cổng thật (không phụ thuộc chế độ giả lập của phần còn lại trong bản demo).
const API = String(process.env.DTQG_API_URL || 'https://api.donthuocquocgia.vn').replace(/\/+$/, '');
const TIMEOUT = 30000;

const s = (v) => String(v == null ? '' : v).trim();

// ---- Client gọi Cổng thật (KHÔNG ghi log, KHÔNG lưu) ----
async function goi(path, { body, token } = {}) {
  const h = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  let status = 0;
  let data = null;
  let error = null;
  try {
    const res = await fetch(API + path, {
      method: 'POST',
      headers: h,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    status = res.status;
    const text = await res.text();
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  } catch (e) {
    error = e.name === 'TimeoutError' ? 'Hết thời gian chờ phản hồi từ Cổng quốc gia' : 'Lỗi kết nối Cổng quốc gia: ' + e.message;
  }
  return { ok: status >= 200 && status < 300, status, data, error };
}

function gomLoi(r) {
  if (r.error) return [r.error];
  const out = [];
  const walk = (v) => {
    if (v == null) return;
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === 'object') Object.values(v).forEach(walk);
    else out.push(String(v));
  };
  const d = r.data;
  if (d && typeof d === 'object' && (d.danh_sach_cac_loi || d.errors)) walk(d.danh_sach_cac_loi || d.errors);
  else walk(d);
  if (!out.length) out.push('Cổng quốc gia trả về mã lỗi HTTP ' + r.status);
  return [...new Set(out)];
}
const layToken = (d) => (d && typeof d === 'object' ? d.token || d.access_token : null);

// ---- Ký số tại chỗ bằng file chứng thư (.p12/.pfx) người dùng tải lên; ký xong hủy ngay ----
function kyBangPfx(payload, pfxBuf, matKhau) {
  const p = docPfx(pfxBuf, matKhau); // ném lỗi rõ nếu sai mật khẩu / sai file
  const duLieu = duLieuKy(payload, { noi_dung_ky: 'PAYLOAD' }); // ký trên toàn payload (trừ signature), SHA256
  const sig = crypto.sign('sha256', duLieu, p.keyPem).toString('base64');
  return { signature: sig, serial: p.info.serial, nguoi: p.info.chu_the };
}

const router = express.Router();

// Cho frontend biết bản này có bật gửi thật hay không (để đổi lời nhắc + form).
router.get('/api/demo/cau-hinh', (req, res) => {
  res.json({ guiThat: BAT });
});

// GỬI THẬT: tự nhập cơ sở + tài khoản + chữ ký, KHÔNG lưu, gửi thẳng Cổng quốc gia.
router.post('/api/demo/gui-that/:id', async (req, res) => {
  if (!BAT) return res.status(403).json({ errors: ['Bản demo này không bật chế độ gửi thật.'] });
  if (!req.phien?.bac_si_id) return res.status(401).json({ errors: ['Chưa đăng nhập'] });

  const id = Number(req.params.id);
  const b = req.body || {};
  const coSoMa = s(b.co_so_ma);
  const coSoMk = s(b.co_so_mk);
  const bacSiMa = s(b.bac_si_ma);
  const bacSiMk = s(b.bac_si_mk) || coSoMk; // nhiều cơ sở dùng chung một mật khẩu
  const kyKieu = s(b.ky_kieu) || 'DAN';

  const thieu = [];
  if (!coSoMa) thieu.push('mã liên thông cơ sở');
  if (!coSoMk) thieu.push('mật khẩu cơ sở');
  if (!bacSiMa) thieu.push('mã liên thông bác sĩ');
  if (thieu.length) return res.status(400).json({ errors: ['Vui lòng nhập: ' + thieu.join(', ')] });

  const d = await napDon(id);
  if (!duocXem(req.phien, d)) return res.status(404).json({ errors: ['Không tìm thấy đơn thuốc'] });
  if (d.trang_thai === 'DA_GUI') return res.status(409).json({ errors: ['Đơn đã được gửi thành công trước đó'] });

  // Cho phép nhập đúng mã đơn thật của cơ sở (mã demo sinh theo cơ sở demo nên có thể không hợp lệ ở Cổng thật).
  if (s(b.ma_don)) {
    if (!MA_DON_RE.test(s(b.ma_don))) return res.status(400).json({ errors: ['Mã đơn thay thế không đúng cấu trúc 14 ký tự (vd 51002AL10353-c)'] });
    d.ma_don_thuoc = s(b.ma_don);
  }

  const kt = kiemTra(d);
  if (kt.errors.length) return res.status(400).json({ errors: kt.errors });

  // Dựng payload gửi Cổng (dùng tên trường mặc định .env của bản chính).
  const payload = taoPayload(d);
  delete payload.signature;

  // --- Ký số ---
  try {
    if (kyKieu === 'PFX') {
      const pfxB64 = s(b.pfx_b64);
      if (!pfxB64) return res.status(400).json({ errors: ['Chưa chọn file chứng thư số (.p12/.pfx)'] });
      const buf = Buffer.from(pfxB64, 'base64');
      const k = kyBangPfx(payload, buf, s(b.pfx_mk));
      payload.signature = k.signature;
    } else { // DAN: dán sẵn chuỗi chữ ký số
      const sig = s(b.signature);
      if (sig) payload.signature = sig;
    }
  } catch (e) {
    return res.status(400).json({ errors: ['Ký số thất bại: ' + e.message] });
  }

  // --- Đăng nhập Cổng thật rồi gửi (KHÔNG lưu mật khẩu/token/chữ ký) ---
  const cs = await goi('/api/auth/dang-nhap-co-so-kham-chua-benh', { body: { ma_lien_thong_co_so_kham_chua_benh: coSoMa, password: coSoMk } });
  if (!cs.ok) return res.status(422).json({ errors: ['Đăng nhập cơ sở thất bại: ' + gomLoi(cs).join('; ')] });
  const coToken = layToken(cs.data);
  if (!coToken) return res.status(422).json({ errors: ['Cổng không trả về token cơ sở'] });

  // Thêm bác sĩ vào cơ sở (bỏ qua nếu đã có).
  await goi('/api/v1/them-bac-si', { token: coToken, body: { ma_lien_thong_bac_si: bacSiMa } });

  const bs = await goi('/api/auth/dang-nhap-bac-si', { body: { ma_lien_thong_bac_si: bacSiMa, ma_lien_thong_co_so_kham_chua_benh: coSoMa, password: bacSiMk } });
  if (!bs.ok) return res.status(422).json({ errors: ['Đăng nhập bác sĩ thất bại: ' + gomLoi(bs).join('; ')] });
  const bsToken = layToken(bs.data);
  if (!bsToken) return res.status(422).json({ errors: ['Cổng không trả về token bác sĩ'] });

  const gui = await goi('/api/v1/gui-don-thuoc', { token: bsToken, body: payload });

  // Chỉ cập nhật TRẠNG THÁI đơn (dữ liệu demo). KHÔNG lưu payload/chữ ký/tài khoản.
  const now = nowStr();
  await run(
    "UPDATE don_thuoc SET trang_thai = ?, so_lan_gui = so_lan_gui + 1, http_status = ?, ngay_gui_thanh_cong = ?, updated_at = ? WHERE id = ?",
    gui.ok ? 'DA_GUI' : 'LOI', gui.status || null, gui.ok ? now : null, now, id,
  );

  if (gui.ok) return res.json({ ok: true, status: 200, errors: [], thong_bao: 'Đã gửi THẬT lên Cổng quốc gia thành công. Hệ thống không lưu thông tin bạn vừa nhập.' });
  return res.status(422).json({ ok: false, status: gui.status, errors: gomLoi(gui) });
});

module.exports = router;
module.exports.BAT = BAT;
