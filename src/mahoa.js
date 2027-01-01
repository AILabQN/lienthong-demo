// Mã hóa dữ liệu nhạy cảm khi lưu CSDL (chứng thư số, mật khẩu chứng thư, token quốc gia): AES-256-GCM.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');

function layKhoa() {
  let secret = process.env.APP_SECRET;
  if (!secret) {
    const f = path.join(config.dataDir, 'app-secret.key');
    if (!fs.existsSync(f)) {
      fs.mkdirSync(config.dataDir, { recursive: true });
      fs.writeFileSync(f, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
      console.warn(`⚠ Chưa đặt APP_SECRET: đã sinh khóa tại ${f}. Mất file này sẽ không giải mã được chứng thư đã lưu.`);
    }
    secret = fs.readFileSync(f, 'utf8').trim();
  }
  return crypto.createHash('sha256').update(secret).digest();
}
const KHOA = layKhoa();

function maHoa(buf) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KHOA, iv);
  const enc = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
function giaiMa(b64) {
  const raw = Buffer.from(b64, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', KHOA, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]);
}

module.exports = { maHoa, giaiMa };
