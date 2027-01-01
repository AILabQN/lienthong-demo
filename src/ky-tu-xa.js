// Gọi dịch vụ ký số từ xa. Hai nhà cung cấp có cùng giao diện:
//   dsChungThu(kn, userId)                     → [{credential_id, der}]
//   guiKy(kn, tk, [{ma, bam}])                 → {ma_giao_dich, chu_ky?}   (bam: SHA-256 dạng hex)
//   trangThai(kn, tk, maGiaoDich, [{ma}])      → {trang_thai: 'CHO'|'XONG'|'TU_CHOI'|'HET_HAN'|'LOI', chu_ky?, ghi_chu?}
// kn = {moi_truong, client_id, client_secret, profile_id} đã giải mã; chu_ky xếp theo thứ tự tài liệu.
//
// VNPT SmartCA: theo "Tài liệu tích hợp VNPT SmartCA v4.1", mục 3 (bác sĩ xác nhận trên ứng dụng).
// Viettel MySign: theo "Tài liệu tích hợp dịch vụ MySign API+SDK v1.8", Phụ lục 1 mục 2 (ký bất đồng bộ) và mục 4 (mã lỗi).
const crypto = require('node:crypto');
const config = require('./config');

const NHA_CUNG_CAP = {
  VNPT: { ten: 'VNPT SmartCA', url: { THAT: 'https://gwsca.vnpt.vn/sca/sp769', THU: 'https://rmgateway.vnptit.vn/sca/sp769' } },
  VIETTEL: { ten: 'Viettel MySign', url: { THAT: 'https://remotesigning.viettel.vn/vtss/service' } },
};

/** Địa chỉ cố định theo nhà cung cấp, không cho nhập tay để mật khẩu không bị gửi tới nơi khác. */
function diaChi(ncc, moiTruong) {
  if (moiTruong === 'GIA_LAP') {
    if (!config.mock) throw new Error('Kết nối ký số đang để "Giả lập", chỉ dùng được khi chạy thử (MOCK_API=1). Quản trị cần đổi môi trường.');
    return `http://127.0.0.1:${config.port}/mock-ky-so/${ncc.toLowerCase()}`;
  }
  const u = NHA_CUNG_CAP[ncc].url[moiTruong];
  if (!u) throw new Error(`${NHA_CUNG_CAP[ncc].ten} không có môi trường này`);
  return u;
}

async function goi(ncc, kn, duong, body, headers = {}) {
  const ten = NHA_CUNG_CAP[ncc].ten;
  let r, text;
  try {
    r = await fetch(diaChi(ncc, kn.moi_truong) + duong, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    text = await r.text();
  } catch (e) {
    if (!/fetch failed|timeout|aborted/i.test(e.message)) throw e;
    throw new Error(`Không kết nối được ${ten}: ${e.cause?.code || e.message}`);
  }
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {}
  return { status: r.status, data };
}

// ---------- VNPT SmartCA ----------
const vnptLoi = (r) => Object.assign(new Error(`VNPT SmartCA báo lỗi ${r.data?.status_code ?? r.status}: ${r.data?.message || 'không có mô tả'}`), { nhaCungCap: true });
async function vnpt(kn, duong, body) {
  const r = await goi('VNPT', kn, duong, body);
  if (r.status >= 400 || !r.data || Number(r.data.status_code) >= 400) throw vnptLoi(r);
  return r.data;
}
const vnptTk = (kn) => ({ sp_id: kn.client_id, sp_password: kn.client_secret });

const VNPT = {
  async dsChungThu(kn, userId) {
    const r = await vnpt(kn, '/v1/credentials/get_certificate', { ...vnptTk(kn), user_id: userId, serial_number: '', transaction_id: crypto.randomUUID() });
    return (r.data?.user_certificates || []).filter((c) => c.cert_data && c.serial_number).map((c) => ({ credential_id: c.serial_number, der: c.cert_data }));
  },
  async guiKy(kn, tk, ds) {
    const r = await vnpt(kn, '/v1/signatures/sign', {
      ...vnptTk(kn),
      user_id: tk.user_id,
      transaction_id: crypto.randomUUID(),
      transaction_desc: ds.length === 1 ? `Ký đơn thuốc ${ds[0].ma}` : `Ký ${ds.length} đơn thuốc`,
      serial_number: tk.credential_id,
      sign_files: ds.map((d) => ({ file_type: 'json', data_to_be_signed: d.bam, doc_id: d.ma, sign_type: 'hash' })),
    });
    if (!r.data?.transaction_id) throw new Error('VNPT SmartCA không trả về mã giao dịch');
    return { ma_giao_dich: r.data.transaction_id };
  },
  async trangThai(kn, tk, ma, ds) {
    const r = await goi('VNPT', kn, `/v1/signatures/sign/${encodeURIComponent(ma)}/status`, {});
    const msg = String(r.data?.message || '');
    const theoMa = new Map((r.data?.data?.signatures || []).map((s) => [s.doc_id, s.signature_value]));
    if (ds.every((d) => theoMa.get(d.ma))) return { trang_thai: 'XONG', chu_ky: ds.map((d) => theoMa.get(d.ma)) };
    if (/reject|denied|refuse|cancel|từ chối|hủy/i.test(msg)) return { trang_thai: 'TU_CHOI', ghi_chu: msg };
    if (/expire|time_?out|hết hạn/i.test(msg)) return { trang_thai: 'HET_HAN', ghi_chu: msg };
    if (r.status >= 400 || !r.data || Number(r.data.status_code) >= 400) return { trang_thai: 'LOI', ghi_chu: vnptLoi(r).message };
    return { trang_thai: 'CHO' };
  },
};

// ---------- Viettel MySign ----------
// Mã 4xxx, 13xxx, 50000 là trạng thái yêu cầu ký (trang 43, 48); mã 58xxx, 86xxx là lỗi gọi API (trang 49-60).
// 59009 không có trong tài liệu, gặp ở mã nguồn mở ViettelConnect.
const MA_LOI_MYSIGN = {
  4004: 'ký thất bại', 4005: 'tài khoản không đủ số dư hoặc lượt ký', 4006: 'chứng thư số chưa nghiệm thu', 4008: 'thuê bao không hợp lệ',
  13003: 'chứng thư số hết hạn', 13004: 'chứng thư số không hợp lệ, hết hạn hoặc bị thu hồi', 50000: 'có lỗi khi lấy thông tin yêu cầu ký',
  58002: 'dịch vụ tạm ngưng, thử lại sau', 58007: 'client_id không tồn tại hoặc client_secret không đúng', 58008: 'mã người dùng không tồn tại', 58029: 'profile_id không tồn tại hoặc đã khóa',
  58032: 'client_id không hợp lệ', 58061: 'quá hạn xác nhận', 58062: 'người ký từ chối', 58063: 'mã chứng thư (credentialID) không hợp lệ',
  58079: 'tài khoản người dùng bị khóa hoặc chưa kích hoạt', 58083: 'ký không thành công', 58092: 'giao dịch đã hết hạn hoặc không tồn tại',
  59009: 'không nhận ra mã người dùng (CCCD phải đủ 12 số, kể cả số 0 ở đầu) hoặc tài khoản chưa kích hoạt', 59033: 'mã người dùng hoặc mật khẩu kết nối không đúng', 86024: 'client_secret không đúng',
};
const MYSIGN_HONG = ['4004', '4005', '4006', '4008', '13003', '13004', '50000']; // các mã còn lại (4000, 4003, 4007, 6000) là đang chờ
/** Nội dung hiện trên ứng dụng MySign: chỉ nhận a-z, A-Z, 0-9, "_", "-", dấu cách; gửi dạng Base64 ngắn hơn 100 ký tự. */
const chuMySign = (s) =>
  Buffer.from(String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w -]/g, ' ').slice(0, 72)).toString('base64');
function viettelLoi(r) {
  const ma = [r.data?.error, r.data?.error_code].find((x) => x != null && x !== '');
  const moTa = MA_LOI_MYSIGN[ma] || r.data?.error_description || 'không có mô tả';
  return Object.assign(new Error(`Viettel MySign báo lỗi ${ma ?? r.status}: ${moTa}`), { nhaCungCap: true, ma: String(ma ?? '') });
}
const token = new Map(); // khóa → {token, het}; chỉ giữ trong bộ nhớ
async function viettel(kn, userId, duong, body) {
  const khoa = crypto.createHash('sha256').update(JSON.stringify([kn.moi_truong, kn.client_id, kn.client_secret, kn.profile_id, userId])).digest('hex');
  let t = token.get(khoa);
  const moi = !t || t.het < Date.now();
  if (moi) {
    const r = await goi('VIETTEL', kn, '/ras/v1/login', { client_id: kn.client_id, client_secret: kn.client_secret, profile_id: kn.profile_id, user_id: userId });
    if (r.status >= 400 || !r.data?.access_token) throw viettelLoi(r);
    t = { token: r.data.access_token, het: Date.now() + Math.max(0, (Number(r.data.expires_in) || 300) - 60) * 1000 };
    token.set(khoa, t);
  }
  const r = await goi('VIETTEL', kn, duong, body, { Authorization: 'Bearer ' + t.token });
  if (r.status === 401) {
    token.delete(khoa); // lần gọi sau sẽ đăng nhập lại; không tự gửi lại yêu cầu ký
    if (!moi && duong !== '/signHash') return viettel(kn, userId, duong, body);
  }
  // Tài liệu ghi lỗi ở cả hai tên "error" và "error_code"; bắt luôn trường hợp trả lỗi kèm HTTP 200
  if (r.status >= 400 || !r.data || ((r.data.error || r.data.error_code) && !r.data.status && !r.data.transactionId && !r.data.signatures)) throw viettelLoi(r);
  return r.data;
}
const viettelCts = async (kn, userId) => {
  const r = await viettel(kn, userId, '/certificates/info', {
    client_id: kn.client_id, client_secret: kn.client_secret, profile_id: kn.profile_id, user_id: userId, certificates: 'chain', certInfo: true, authInfo: true,
  });
  return Array.isArray(r) ? r : [];
};

const VIETTEL = {
  async dsChungThu(kn, userId) {
    return (await viettelCts(kn, userId)).flatMap((c) => {
      if (/^disabled$/i.test(c.key?.status) || /^(expired|revoked|suspended)$/i.test(c.cert?.status)) return [];
      // Chuỗi xếp theo thứ tự: người dùng, Viettel-CA, CA gốc. Ứng dụng chỉ ký bằng khóa RSA.
      const der = (c.cert?.certificates || []).find((x) => !docChungThu(x)?.ca);
      return c.credential_id && docChungThu(der)?.khoa.asymmetricKeyType === 'rsa' ? [{ credential_id: c.credential_id, der }] : [];
    });
  },
  async guiKy(kn, tk, ds) {
    if (ds.length > 1) {
      // multisign: số chữ ký tối đa cho một lần xác nhận, tùy gói của người ký
      const toiDa = Number((await viettelCts(kn, tk.user_id)).find((c) => c.credential_id === tk.credential_id)?.multisign);
      if (toiDa >= 1 && ds.length > toiDa) throw new Error(`Gói Viettel MySign của bạn chỉ ký tối đa ${toiDa} đơn mỗi lần xác nhận. Hãy chọn ít đơn hơn.`);
    }
    const r = await viettel(kn, tk.user_id, '/signHash', {
      credentialID: tk.credential_id, client_id: kn.client_id, client_secret: kn.client_secret, numSignatures: ds.length,
      description: chuMySign(ds.length === 1 ? `Ký đơn thuốc ${ds[0].ma}` : `Ký ${ds.length} đơn thuốc`),
      documents: ds.map((d, i) => ({ document_id: String(i + 1), document_name: chuMySign(d.ma) })),
      hash: ds.map((d) => Buffer.from(d.bam, 'hex').toString('base64')),
      hashAlgo: '2.16.840.1.101.3.4.2.1', signAlgo: '1.2.840.113549.1.1.1', async: 2,
    });
    if (Array.isArray(r.signatures) && r.signatures.length === ds.length) return { ma_giao_dich: String(r.transactionId || 'NGAY'), chu_ky: r.signatures };
    if (!r.transactionId) throw new Error('Viettel MySign không trả về mã giao dịch');
    return { ma_giao_dich: String(r.transactionId) };
  },
  async trangThai(kn, tk, ma, ds) {
    let r;
    try {
      r = await viettel(kn, tk.user_id, '/requests/status', { transactionId: ma });
    } catch (e) {
      const tt = { 58061: 'HET_HAN', 58092: 'HET_HAN', 58062: 'TU_CHOI' }[e.ma];
      if (tt) return { trang_thai: tt, ghi_chu: e.message };
      if (e.nhaCungCap) return { trang_thai: 'LOI', ghi_chu: e.message };
      throw e;
    }
    const s = String(r.status ?? '');
    if (s === '1') {
      if (Array.isArray(r.signatures) && r.signatures.length === ds.length) return { trang_thai: 'XONG', chu_ky: r.signatures };
      return { trang_thai: 'LOI', ghi_chu: 'Viettel MySign báo đã ký nhưng trả về không đủ chữ ký' };
    }
    if (s === '4001') return { trang_thai: 'HET_HAN' };
    if (s === '4002') return { trang_thai: 'TU_CHOI' };
    if (MYSIGN_HONG.includes(s)) return { trang_thai: 'LOI', ghi_chu: viettelLoi({ status: 200, data: { error: s, error_description: r.error_description } }).message };
    return { trang_thai: 'CHO' };
  },
};

// ---------- Chứng thư và chữ ký ----------
const ngay = (s) => {
  const d = new Date(s);
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const cn = (dn) => /(?:^|\n)CN=(.+)/.exec(dn || '')?.[1] || null;
const gonB64 = (s) => String(s).replace(/-----[^-]+-----|\s/g, '');

/** Đọc chứng thư X.509 (base64 DER hoặc PEM). null nếu không đọc được. */
function docChungThu(b64) {
  try {
    const der = gonB64(b64);
    const x = new crypto.X509Certificate(Buffer.from(der, 'base64'));
    return {
      ca: x.ca, der, khoa: x.publicKey, chu_the: cn(x.subject) || x.subject.replace(/\n/g, ', ').slice(0, 500), to_chuc_cap: cn(x.issuer),
      serial: x.serialNumber, hieu_luc_tu: ngay(x.validFrom), hieu_luc_den: ngay(x.validTo),
    };
  } catch {
    return null;
  }
}

/** Kiểm tra chữ ký RSA/SHA-256 nhận về có đúng là của chứng thư trên dữ liệu đã gửi ký không. */
function chuKyDung(der, duLieu, chuKyB64) {
  const ct = docChungThu(der);
  try {
    return !!ct && crypto.verify('sha256', duLieu, ct.khoa, Buffer.from(chuKyB64, 'base64'));
  } catch {
    return false;
  }
}

module.exports = { NHA_CUNG_CAP, dichVu: { VNPT, VIETTEL }, docChungThu, chuKyDung, gonB64 };
