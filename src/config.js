const path = require('node:path');

const env = process.env;
const port = Number(env.PORT || 3000);
const mock = env.MOCK_API === '1' || process.argv.includes('--mock');
const trim = (s) => String(s || '').replace(/\/+$/, '');

module.exports = {
  port,
  mock,
  apiUrl: mock ? `http://127.0.0.1:${port}/mock` : trim(env.DTQG_API_URL || 'https://api.donthuocquocgia.vn'),
  webUrl: mock ? `http://127.0.0.1:${port}/mock` : trim(env.DTQG_WEB_URL || 'https://www.donthuocquocgia.vn'),
  // Một hoặc nhiều mã, cách nhau bằng dấu phẩy
  dsCoSo: (env.MA_LIEN_THONG_CO_SO || '').split(/[\s,;]+/).filter(Boolean),
  tenCoSo: (env.TEN_CO_SO || '').trim(),
  appName: env.APP_NAME || (mock ? 'mock' : ''),
  appKey: env.APP_KEY || (mock ? 'mock' : ''),
  // Tên hai trường mà tài liệu API và thủ tục đang chạy trên HIS ghi khác nhau.
  truongHoTen: env.DTQG_TRUONG_HO_TEN || 'ho_ten_benh_nhan',
  truongBhyt: env.DTQG_TRUONG_BHYT || 'ma_so_the_bao_hiem_y_te',
  // Thư mục dữ liệu cục bộ: khóa mã hóa tự sinh, trạng thái API giả lập
  dataDir: path.resolve(env.DATA_DIR || path.join(__dirname, '..', 'data')),
  db: {
    server: (env.DB_SERVER || 'localhost').trim(),
    instance: (env.DB_INSTANCE || '').trim(),
    port: env.DB_PORT ? Number(env.DB_PORT) : undefined,
    name: (env.DB_NAME || 'LienThongDonThuoc').trim(),
    user: env.DB_USER || '',
    password: env.DB_PASSWORD || '',
    encrypt: env.DB_ENCRYPT !== '0',
    trustCert: env.DB_TRUST_CERT !== '0',
    autoMigrate: env.DB_AUTO_MIGRATE !== '0',
  },
  cookieSecure: env.COOKIE_SECURE === '1',
  timeoutMs: 30000,
  // Token hệ thống quốc gia có hiệu lực 7 ngày; trừ 5 phút dự phòng lệch giờ.
  tokenTtlMs: 7 * 24 * 3600 * 1000 - 5 * 60 * 1000,
};
