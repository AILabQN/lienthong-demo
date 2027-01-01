// Client gọi API hệ thống Đơn thuốc quốc gia (mục III -> VIII của tài liệu).
// Mọi lần gọi đều được ghi vào api_log (đã che mật khẩu / token / chữ ký).
const config = require('./config');
const { insert } = require('./db');

function maskRequest(body) {
  if (!body || typeof body !== 'object') return body;
  const c = { ...body };
  if ('password' in c) c.password = '***';
  if (typeof c.signature === 'string' && c.signature.length > 40) c.signature = c.signature.slice(0, 40) + `…(${c.signature.length} ký tự)`;
  return c;
}

function maskResponse(data) {
  if (data && typeof data === 'object' && typeof data.token === 'string') return { ...data, token: data.token.slice(0, 8) + '…' };
  return data;
}

/**
 * @param ctx {coSoId, nguoiGoi, donThuocId}
 * @returns {Promise<{ok, status, data, error, logId}>}
 */
async function call({ api, method = 'POST', base = 'api', path, body, token, headers = {} }, ctx = {}) {
  const url = (base === 'web' ? config.webUrl : config.apiUrl) + path;
  const h = { 'Content-Type': 'application/json', Accept: 'application/json', ...headers };
  if (token) h.Authorization = `Bearer ${token}`;

  const t0 = Date.now();
  let status = 0;
  let data = null;
  let error = null;
  try {
    const res = await fetch(url, {
      method,
      headers: h,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    status = res.status;
    const text = await res.text();
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
  } catch (e) {
    error = e.name === 'TimeoutError' ? 'Hết thời gian chờ phản hồi từ hệ thống quốc gia' : `Lỗi kết nối: ${e.message}`;
  }

  let logId = null;
  try {
    logId = await insert('api_log', {
      api,
      method,
      url,
      request_body: body ? JSON.stringify(maskRequest(body)) : null,
      http_status: status || null,
      response_body: data == null ? null : JSON.stringify(maskResponse(data)),
      loi: error && error.slice(0, 1000),
      thoi_luong_ms: Date.now() - t0,
      don_thuoc_id: ctx.donThuocId,
      nguoi_goi: ctx.nguoiGoi,
      co_so_id: ctx.coSoId,
    });
  } catch (e) {
    console.error('Không ghi được api_log:', e.message);
  }

  return { ok: status >= 200 && status < 300, status, data, error, logId };
}

// Gom mọi thông báo lỗi trong phản hồi (định dạng danh_sach_cac_loi không được tài liệu mô tả rõ).
function flattenErrors(res) {
  if (res.error) return [res.error];
  const out = [];
  const walk = (v) => {
    if (v == null) return;
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === 'object') Object.values(v).forEach(walk);
    else out.push(String(v));
  };
  const d = res.data;
  if (d && typeof d === 'object' && (d.danh_sach_cac_loi || d.errors)) walk(d.danh_sach_cac_loi || d.errors);
  else walk(d);
  if (!out.length) out.push(`Hệ thống quốc gia trả về mã lỗi HTTP ${res.status}`);
  return [...new Set(out)];
}

const tokenOf = (data) => (data && typeof data === 'object' ? data.token || data.access_token : null);

module.exports = {
  flattenErrors,
  tokenOf,

  // III
  dangNhapCoSo: (ma, password, ctx) =>
    call(
      { api: 'dang-nhap-co-so', path: '/api/auth/dang-nhap-co-so-kham-chua-benh', body: { ma_lien_thong_co_so_kham_chua_benh: ma, password } },
      { nguoiGoi: `co_so:${ma}`, ...ctx },
    ),

  // IV
  themBacSi: (token, maBacSi, ctx) =>
    call({ api: 'them-bac-si', path: '/api/v1/them-bac-si', token, body: { ma_lien_thong_bac_si: maBacSi } }, ctx),

  // V
  xoaBacSi: (token, maBacSi, ctx) =>
    call({ api: 'xoa-bac-si', path: '/api/v1/xoa-bac-si', token, body: { ma_lien_thong_bac_si: maBacSi } }, ctx),

  // VI
  dangNhapBacSi: (maBacSi, maCoSo, password, ctx) =>
    call(
      {
        api: 'dang-nhap-bac-si',
        path: '/api/auth/dang-nhap-bac-si',
        body: { ma_lien_thong_bac_si: maBacSi, ma_lien_thong_co_so_kham_chua_benh: maCoSo, password },
      },
      { nguoiGoi: `bac_si:${maBacSi}`, ...ctx },
    ),

  // VII
  guiDonThuoc: (token, payload, ctx) => call({ api: 'gui-don-thuoc', path: '/api/v1/gui-don-thuoc', token, body: payload }, ctx),

  // VIII (cần app-name / app-key)
  layDonThuoc: (maDon, { appName, appKey }, ctx) =>
    call(
      {
        api: 'thong-tin-don-thuoc',
        method: 'GET',
        base: 'web',
        path: `/api/v1/thong-tin-don-thuoc/${encodeURIComponent(maDon)}`,
        headers: { 'app-name': appName, 'app-key': appKey },
      },
      ctx,
    ),
};
