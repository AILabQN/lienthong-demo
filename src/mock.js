// API giả lập hệ thống Đơn thuốc quốc gia, theo hợp đồng trong tài liệu (mục III -> VIII).
// Chỉ bật khi MOCK_API=1. Mật khẩu "sai" giả lập trường hợp đăng nhập thất bại.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const config = require('./config');

const file = path.join(config.dataDir, 'mock-state.json');
let state = { tokens: {}, bacSi: {}, don: {} };
try {
  state = { ...state, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
} catch {}
const save = () => {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 1));
};

const loi = (res, status, ...msgs) => res.status(status).json({ danh_sach_cac_loi: msgs });

function auth(type) {
  return (req, res, next) => {
    const m = /^bearer\s+(.+)$/i.exec(req.get('authorization') || '');
    const t = m && state.tokens[m[1]];
    if (!t || t.type !== type || t.exp < Date.now()) return res.status(401).json({ message: 'Unauthenticated.' });
    req.tk = t;
    next();
  };
}

function issue(type, info) {
  const token = `mock-${type}-${crypto.randomBytes(16).toString('hex')}`;
  state.tokens[token] = { type, ...info, exp: Date.now() + 7 * 24 * 3600 * 1000 };
  save();
  return { token, token_type: 'bearer' };
}

const r = express.Router();

r.post('/api/auth/dang-nhap-co-so-kham-chua-benh', (req, res) => {
  const { ma_lien_thong_co_so_kham_chua_benh: ma, password } = req.body || {};
  if (!ma || !password || password === 'sai') return loi(res, 422, 'Mã liên thông cơ sở khám chữa bệnh hoặc mật khẩu không đúng');
  res.json(issue('coso', { ma }));
});

r.post('/api/v1/them-bac-si', auth('coso'), (req, res) => {
  const ma = req.body?.ma_lien_thong_bac_si;
  if (!ma) return loi(res, 422, 'Mã liên thông bác sĩ là bắt buộc');
  const ds = (state.bacSi[req.tk.ma] ||= []);
  if (ds.includes(ma)) return loi(res, 422, 'Bác sĩ đã có trong cơ sở khám chữa bệnh');
  ds.push(ma);
  save();
  res.json({ success: 'Bạn đã thêm bác sĩ thành công' });
});

r.post('/api/v1/xoa-bac-si', auth('coso'), (req, res) => {
  const ma = req.body?.ma_lien_thong_bac_si;
  const ds = state.bacSi[req.tk.ma] || [];
  if (!ds.includes(ma)) return loi(res, 422, 'Bác sĩ không thuộc cơ sở khám chữa bệnh');
  state.bacSi[req.tk.ma] = ds.filter((x) => x !== ma);
  save();
  res.json({ success: 'Bạn đã xóa bác sĩ khỏi cơ sở khám chữa bệnh thành công' });
});

r.post('/api/auth/dang-nhap-bac-si', (req, res) => {
  const { ma_lien_thong_bac_si: bs, ma_lien_thong_co_so_kham_chua_benh: cs, password } = req.body || {};
  if (!bs || !cs || !password || password === 'sai') return loi(res, 422, 'Mã liên thông hoặc mật khẩu không đúng');
  if (!(state.bacSi[cs] || []).includes(bs)) return loi(res, 422, 'Bác sĩ chưa được thêm vào cơ sở khám chữa bệnh');
  const t = issue('bacsi', { ma: bs, coSo: cs });
  res.json({ token: t.token, tocken_type: 'bearer' }); // giữ nguyên lỗi chính tả như tài liệu
});

r.post('/api/v1/gui-don-thuoc', auth('bacsi'), (req, res) => {
  const b = req.body || {};
  const e = [];
  if (!/^[0-9A-Za-z]{12}-[chny]$/.test(b.ma_don_thuoc || '')) e.push('Mã đơn thuốc không đúng định dạng');
  if (state.don[b.ma_don_thuoc]) e.push('Mã đơn thuốc đã tồn tại');
  if (!['c', 'h', 'n', 'y'].includes(b.loai_don_thuoc)) e.push('Loại đơn thuốc không hợp lệ');
  for (const k of ['ho_ten_benh_nhan', 'ngay_sinh_benh_nhan', 'gioi_tinh', 'dia_chi'])
    if (b[k] == null || b[k] === '') e.push(`Trường ${k} là bắt buộc`);
  if (b.ngay_sinh_benh_nhan && !/^\d{2}\/\d{2}\/\d{4}$/.test(b.ngay_sinh_benh_nhan)) e.push('ngay_sinh_benh_nhan phải có định dạng d/m/Y');
  if (!Array.isArray(b.chan_doan) || !b.chan_doan.length) e.push('Chẩn đoán là bắt buộc');
  else if (b.chan_doan.some((c) => !c.ket_luan)) e.push('Kết luận đang bị trống');
  if (!Array.isArray(b.thong_tin_don_thuoc) || !b.thong_tin_don_thuoc.length) e.push('Thông tin đơn thuốc là bắt buộc');
  if (b.loai_don_thuoc === 'c' && b.hinh_thuc_dieu_tri == null) e.push('Hình thức điều trị là bắt buộc với đơn thuốc cơ bản');
  if (['h', 'n', 'y'].includes(b.loai_don_thuoc) && !(b.dot_dung_thuoc || []).length) e.push('Đợt dùng thuốc là bắt buộc');
  if (e.length) return loi(res, 422, ...e);
  state.don[b.ma_don_thuoc] = { ...b, _bac_si: req.tk.ma, _co_so: req.tk.coSo, _nhan_luc: new Date().toISOString() };
  save();
  res.json({ success: 'Gửi đơn thuốc thành công' });
});

r.get('/api/v1/thong-tin-don-thuoc/:ma', (req, res) => {
  if (!req.get('app-name') || !req.get('app-key')) return res.status(401).json({ message: 'Thiếu app-name/app-key' });
  const d = state.don[req.params.ma];
  if (!d) return loi(res, 404, 'Không tìm thấy đơn thuốc');
  const { _bac_si, _co_so, _nhan_luc, signature, ...rest } = d;
  res.json({ ...rest, ten_bac_si: _bac_si, ten_co_so_kham_chua_benh: _co_so, so_dien_thoai_co_so_kham_chua_benh: '' });
});

module.exports = r;
