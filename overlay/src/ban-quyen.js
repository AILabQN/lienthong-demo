// BẢN DEMO — vô hiệu hóa khóa bản quyền. Bản demo là bản mở, không khóa máy.
// Giữ đúng giao diện module của bản chính để routes/auth dùng không cần sửa.
const express = require('express');

const DIEN_THOAI = '0934922799 hoặc 0985074379';
const MA_MAY = 'BAN-DEMO';
const FILE = '';

async function trangThai() {
  return { duoc_chay: true, thong_bao: '' };
}
const congKhai = () => ({ duoc_chay: true, thong_bao: '' });

const router = express.Router();
router.get('/api/ban-quyen', (req, res) => res.json(congKhai()));

// Demo: mọi cơ sở đều được phép.
const duocCoSo = () => true;
const loiCoSo = () => '';

module.exports = { router, trangThai, duocCoSo, loiCoSo, MA_MAY, FILE, DIEN_THOAI, _datKhoa: () => {} };
