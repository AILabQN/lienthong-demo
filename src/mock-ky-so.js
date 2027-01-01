// Dịch vụ ký số từ xa giả lập (chỉ gắn khi MOCK_API=1), theo hợp đồng của VNPT SmartCA và Viettel MySign.
// Chứng thư tự sinh, ghi rõ GIẢ LẬP. Lần hỏi trạng thái thứ 2 trở đi coi như bác sĩ đã xác nhận.
// Mật khẩu "sai" → từ chối đăng nhập; user_id "00000tuchoi" → bác sĩ từ chối ký.
const crypto = require('node:crypto');
const express = require('express');
const forge = require('node-forge');

let ct = null;
function chungThu() {
  if (ct) return ct;
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const c = forge.pki.createCertificate();
  c.publicKey = forge.pki.publicKeyFromPem(publicKey);
  c.serialNumber = '00' + crypto.randomBytes(8).toString('hex');
  c.validity.notBefore = new Date(Date.now() - 86400000);
  c.validity.notAfter = new Date(Date.now() + 365 * 86400000);
  c.setSubject([{ name: 'commonName', value: 'CHUNG THU GIA LAP' }]);
  c.setIssuer([{ name: 'commonName', value: 'CA GIA LAP' }]);
  c.sign(forge.pki.privateKeyFromPem(privateKey), forge.md.sha256.create());
  return (ct = { khoa: privateKey, der: Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(c)).getBytes(), 'binary').toString('base64'), serial: c.serialNumber });
}
/** Ký RSA PKCS#1 v1.5 trên mã băm SHA-256 có sẵn (thêm DigestInfo). */
const kyBam = (bam) =>
  crypto.privateEncrypt({ key: chungThu().khoa, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.concat([Buffer.from('3031300d060960864801650304020105000420', 'hex'), bam])).toString('base64');
const gd = new Map();

const r = express.Router();
const vnpt = (req, res, next) => (!req.body?.sp_id || !req.body.sp_password || req.body.sp_password === 'sai' ? res.status(401).json({ status_code: 401, message: 'SP_CREDENTIAL_INVALID' }) : next());
r.post('/vnpt/v1/credentials/get_certificate', vnpt, (req, res) =>
  res.json({ status_code: 200, message: 'Success', data: { user_certificates: [{ cert_status: 'Đang hoạt động', serial_number: chungThu().serial, cert_data: chungThu().der }] } }));
r.post('/vnpt/v1/signatures/sign', vnpt, (req, res) => {
  const b = req.body;
  if (b.serial_number !== chungThu().serial || !b.sign_files?.every((f) => /^[0-9a-f]{64}$/.test(f.data_to_be_signed) && f.doc_id && f.file_type && f.sign_type === 'hash'))
    return res.status(400).json({ status_code: 400, message: 'BAD_REQUEST' });
  gd.set(b.transaction_id, { lan: 0, user: b.user_id, ds: b.sign_files });
  res.json({ status_code: 200, message: 'sig_wait_for_user_confirm', data: { transaction_id: b.transaction_id, tran_code: crypto.randomUUID() } });
});
r.post('/vnpt/v1/signatures/sign/:ma/status', (req, res) => {
  const g = gd.get(req.params.ma);
  if (!g) return res.status(400).json({ status_code: 400, message: 'TRANSACTION_NOT_FOUND' });
  if (++g.lan < 2) return res.json({ status_code: 200, message: 'PENDING', data: { transaction_id: req.params.ma, signatures: null } });
  if (g.user === '00000tuchoi') return res.json({ status_code: 200, message: 'REJECTED', data: { transaction_id: req.params.ma, signatures: null } });
  res.json({ status_code: 200, message: 'SUCCESS', data: { transaction_id: req.params.ma, signatures: g.ds.map((f) => ({ doc_id: f.doc_id, signature_value: kyBam(Buffer.from(f.data_to_be_signed, 'hex')), timestamp_signature: null })) } });
});

const RSA = '1.2.840.113549.1.1.1';
/** Chữ hiện trên ứng dụng MySign: Base64 dưới 100 ký tự, nội dung không dấu. */
const chuHopLe = (s) => typeof s === 'string' && s.length < 100 && /^[\w -]+$/.test(Buffer.from(s, 'base64').toString('utf8')) && Buffer.from(s, 'base64').toString('base64') === s;
const TOKEN = 'mock-' + crypto.randomBytes(8).toString('hex');
const bearer = (req, res, next) => (req.get('authorization') === 'Bearer ' + TOKEN ? next() : res.status(401).json({ error: 'invalid_token' }));
r.post('/viettel/ras/v1/login', (req, res) => {
  const b = req.body || {};
  if (!b.client_id || !b.client_secret || !b.profile_id || !b.user_id) return res.status(400).json({ error: '58040', error_description: 'The request is missing a required parameter' });
  if (b.client_secret === 'sai') return res.status(401).json({ error: '59033', error_description: 'Failed to process request - user ID or password is invalid' });
  res.json({ access_token: TOKEN, refresh_token: '', token_type: 'Bearer', expires_in: '3600' });
});
r.post('/viettel/certificates/info', bearer, (req, res) => res.json([
  { credential_id: 'cred-gia-lap', key: { status: 'ENABLED', algo: [RSA], len: 2048, curve: null }, cert: { status: 'valid', certificates: [chungThu().der] }, authMode: 'implicit', multisign: '3', SCAL: '2' },
  { credential_id: 'cred-da-khoa', key: { status: 'DISABLED', algo: [RSA] }, cert: { status: 'valid', certificates: [chungThu().der] }, multisign: '3' },
]));
r.post('/viettel/signHash', bearer, (req, res) => {
  const b = req.body;
  const sai = (error_description) => res.status(400).json({ error: 'invalid_request', error_description });
  if (b.credentialID !== 'cred-gia-lap') return sai('Invalid parameter credentialID');
  if (!b.client_id || !b.client_secret || b.async !== 2 || b.signAlgo !== RSA || b.hashAlgo !== '2.16.840.1.101.3.4.2.1') return sai('The request is missing a required parameter');
  if (!b.hash?.length || b.numSignatures !== b.hash.length || b.documents?.length !== b.hash.length) return sai('Invalid parameter numSignatures');
  if (!b.hash.every((h) => Buffer.from(h, 'base64').length === 32)) return sai('Invalid Base64 hash string parameter');
  if (!chuHopLe(b.description) || !b.documents.every((d) => d.document_id && chuHopLe(d.document_name))) return sai('description, document_name phải là Base64 của chữ không dấu');
  const ma = crypto.randomUUID();
  gd.set(ma, { lan: 0, ds: b.hash });
  res.json({ transactionId: ma });
});
r.post('/viettel/requests/status', bearer, (req, res) => {
  const g = gd.get(req.body.transactionId);
  if (!g) return res.status(400).json({ error: '58092' });
  if (++g.lan < 2) return res.json({ status: '4000' });
  res.json({ status: '1', signatures: g.ds.map((h) => kyBam(Buffer.from(h, 'base64'))) });
});

module.exports = r;
