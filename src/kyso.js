// Ký số đơn thuốc (trường `signature` của API VII).
// Tài liệu chỉ ghi "Chữ ký số của người kê đơn", không quy định dữ liệu ký / thuật toán / định dạng,
// nên các tham số này cấu hình được ở trang Cấu hình ký số (bảng cau_hinh_ky_so).
const crypto = require('node:crypto');
const forge = require('node-forge');
const { one } = require('./db');
const { maHoa, giaiMa } = require('./mahoa');
const { nowStr } = require('./donthuoc');

// ---------- Đọc file PKCS#12 ----------
const attr = (name, field) => name.getField(field)?.value;

/** Đọc .p12/.pfx, trả về khóa riêng (PEM), chứng thư (PEM, DER base64) và thông tin hiển thị. */
function docPfx(buf, matKhau) {
  let p12;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(buf.toString('binary'))), matKhau);
  } catch (e) {
    throw new Error(/MAC|password|Invalid/i.test(e.message) ? 'Sai mật khẩu chứng thư hoặc file không phải PKCS#12' : 'Không đọc được file chứng thư: ' + e.message);
  }
  const keyBag =
    p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0] ||
    p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag]?.[0];
  if (!keyBag?.key) throw new Error('File chứng thư không chứa khóa riêng (private key) RSA');
  const certs = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
  // Chọn chứng thư khớp khóa riêng (file có thể kèm chứng thư CA)
  const cert = certs.map((b) => b.cert).find((c) => c && c.publicKey.n.equals(keyBag.key.n)) || certs[0]?.cert;
  if (!cert) throw new Error('File không chứa chứng thư số');
  const der = Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(), 'binary');
  return {
    keyPem: forge.pki.privateKeyToPem(keyBag.key),
    certPem: forge.pki.certificateToPem(cert),
    certDerB64: der.toString('base64'),
    info: {
      chu_the: attr(cert.subject, 'CN') || cert.subject.attributes.map((a) => a.value).join(', '),
      to_chuc_cap: attr(cert.issuer, 'CN') || attr(cert.issuer, 'O') || '',
      serial: cert.serialNumber.toUpperCase(),
      thumbprint: crypto.createHash('sha1').update(der).digest('hex').toUpperCase(),
      hieu_luc_tu: nowStr(cert.validity.notBefore),
      hieu_luc_den: nowStr(cert.validity.notAfter),
    },
  };
}

// ---------- Dữ liệu ký ----------
/** JSON chuẩn hóa: sắp xếp khóa đệ quy, không khoảng trắng -> kết quả ký ổn định. */
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

function duLieuKy(payload, cauHinh) {
  if (cauHinh.noi_dung_ky === 'MA_DON') return Buffer.from(payload.ma_don_thuoc, 'utf8');
  const { signature, ...rest } = payload;
  return Buffer.from(canonical(rest), 'utf8');
}

const cauHinhCua = async (coSoId) =>
  (await one('SELECT * FROM cau_hinh_ky_so WHERE co_so_id = ?', coSoId)) || {
    co_so_id: coSoId, phuong_thuc: 'TAT', bat_buoc: false, noi_dung_ky: 'PAYLOAD', thuat_toan: 'SHA256', dinh_dang: 'BASE64',
  };

const chungThuCua = (bacSiId) => one('SELECT TOP 1 * FROM chung_thu_so WHERE bac_si_id = ? AND hoat_dong = 1 ORDER BY id DESC', bacSiId);

/** Giá trị trường signature theo định dạng cơ sở chọn. */
const dongGoi = (sig, certDerB64, alg, cauHinh) =>
  cauHinh.dinh_dang === 'JSON'
    ? JSON.stringify({ signature: sig, certificate: certDerB64, algorithm: `${alg.toUpperCase()}withRSA`, signed_data: cauHinh.noi_dung_ky })
    : sig;

const bamDuLieu = (payload, cauHinh) => crypto.createHash('sha256').update(duLieuKy(payload, cauHinh)).digest('hex');
const taiKhoanTuXa = (bacSiId) => one('SELECT * FROM tai_khoan_ky_so WHERE bac_si_id = ?', bacSiId);

/** Ký dữ liệu bằng chứng thư đã lưu. Trả về {signature, serial}. */
function kyBangChungThu(ct, payload, cauHinh) {
  const now = nowStr();
  if (ct.hieu_luc_den < now) throw new Error(`Chứng thư số đã hết hạn từ ${ct.hieu_luc_den}`);
  if (ct.hieu_luc_tu > now) throw new Error(`Chứng thư số chưa đến ngày hiệu lực (${ct.hieu_luc_tu})`);
  const p = docPfx(giaiMa(ct.pfx_ma_hoa), giaiMa(ct.mat_khau_ma_hoa).toString('utf8'));
  const alg = cauHinh.thuat_toan === 'SHA1' ? 'sha1' : 'sha256';
  const sig = crypto.sign(alg, duLieuKy(payload, cauHinh), p.keyPem).toString('base64');
  const signature = dongGoi(sig, p.certDerB64, alg, cauHinh);
  return { signature, serial: ct.serial, nguoi: ct.chu_the, to_chuc: ct.to_chuc_cap, certPem: p.certPem };
}

/**
 * Áp dụng chính sách ký số cho payload trước khi gửi.
 * @returns {Promise<{payload, kySo: {serial, nguoi?, to_chuc?}|null}>}  ném lỗi nếu bắt buộc ký mà không ký được
 */
async function apDungKySo(payload, { coSoId, bacSiId, don }) {
  const ch = await cauHinhCua(coSoId);
  if (ch.phuong_thuc === 'TAT') {
    delete payload.signature;
    return { payload, kySo: null };
  }
  if (ch.phuong_thuc === 'THU_CONG') {
    if (ch.bat_buoc && !payload.signature) throw new Error('Cơ sở yêu cầu chữ ký số: hãy dán chuỗi chữ ký số vào đơn trước khi gửi');
    return { payload, kySo: payload.signature ? { serial: 'THU_CONG' } : null };
  }
  if (ch.phuong_thuc === 'TU_XA') {
    delete payload.signature;
    if (!(await taiKhoanTuXa(bacSiId))) {
      if (ch.bat_buoc) throw new Error('Cơ sở yêu cầu ký số nhưng bác sĩ chưa khai báo tài khoản ký số từ xa (menu Chữ ký số)');
      return { payload, kySo: null };
    }
    // Chữ ký đã lấy về trước đó chỉ dùng được khi nội dung đơn chưa đổi
    if (!don.signature || don.ky_so_bam !== bamDuLieu(payload, ch)) throw Object.assign(new Error('Đơn cần được bác sĩ ký số trước khi gửi'), { canKy: true });
    payload.signature = don.signature;
    return { payload, kySo: { serial: don.ky_so_serial, nguoi: don.ky_so_nguoi, to_chuc: don.ky_so_to_chuc, luc: don.ky_so_luc } };
  }
  // PFX
  const ct = await chungThuCua(bacSiId);
  if (!ct) {
    if (ch.bat_buoc) throw new Error('Cơ sở yêu cầu ký số nhưng bác sĩ chưa cài chứng thư số (menu Chữ ký số)');
    delete payload.signature;
    return { payload, kySo: null };
  }
  const k = kyBangChungThu(ct, payload, ch);
  payload.signature = k.signature;
  return { payload, kySo: { serial: k.serial, nguoi: k.nguoi, to_chuc: k.to_chuc } };
}

/** Ký thử và tự kiểm tra lại bằng khóa công khai của chứng thư. */
function kyThu(ct, cauHinh) {
  const mau = { ma_don_thuoc: '00000test0000-c', ho_ten_benh_nhan: 'Ký thử', ngay_gio_ke_don: nowStr() };
  const k = kyBangChungThu(ct, mau, cauHinh);
  const sig = cauHinh.dinh_dang === 'JSON' ? JSON.parse(k.signature).signature : k.signature;
  const alg = cauHinh.thuat_toan === 'SHA1' ? 'sha1' : 'sha256';
  const hopLe = crypto.verify(alg, duLieuKy(mau, cauHinh), k.certPem, Buffer.from(sig, 'base64'));
  return { du_lieu_mau: mau, du_lieu_ky: duLieuKy(mau, cauHinh).toString('utf8'), signature: k.signature, xac_minh: hopLe };
}

module.exports = { dongGoi, bamDuLieu, duLieuKy, taiKhoanTuXa, maHoa, giaiMa, docPfx, canonical, cauHinhCua, chungThuCua, apDungKySo, kyThu };
