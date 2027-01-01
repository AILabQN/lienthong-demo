// Cấu hình liên thông của từng cơ sở, quản trị nhập trên trang "Cơ sở KCB".
// Ô nào để trống thì dùng giá trị trong .env.
const config = require('./config');
const { one } = require('./db');
const { giaiMa } = require('./mahoa');

const TRUONG_HO_TEN = ['ho_ten_benh_nhan', 'ten_benh_nhan'];
const TRUONG_BHYT = ['ma_so_the_bao_hiem_y_te', 'ma_so_bao_hiem_y_te'];

async function cauHinhLienThong(coSoId) {
  const c = (await one('SELECT truong_ho_ten, truong_bhyt, truong_so_thang, app_name, app_key FROM co_so_kcb WHERE id = ?', coSoId)) || {};
  let appKey = '';
  try {
    if (c.app_key) appKey = giaiMa(c.app_key).toString('utf8');
  } catch {
    console.warn('Không giải mã được app-key đã lưu (APP_SECRET đã đổi). Hãy nhập lại ở trang Cơ sở KCB.');
  }
  // app-name và app-key là một cặp: đã nhập trên giao diện thì không trộn với .env
  const cap = c.app_name ? { appName: c.app_name, appKey } : { appName: config.appName, appKey: config.appKey };
  return {
    truongHoTen: c.truong_ho_ten || config.truongHoTen,
    truongBhyt: c.truong_bhyt || config.truongBhyt,
    truongSoThang: c.truong_so_thang || 'so_thang_thuoc',
    ...cap,
    coTraCuu: !!(cap.appName && cap.appKey),
  };
}

module.exports = { cauHinhLienThong, TRUONG_HO_TEN, TRUONG_BHYT };
