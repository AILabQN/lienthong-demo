// CHỈ CÓ Ở BẢN DEMO. Trước mỗi lần "Gửi", hiện hộp cho người dùng tự nhập thông
// tin người ký + thông báo rõ HỆ THỐNG KHÔNG LƯU. Sau đó ký (giả lập) và gửi (giả lập).
// Không đụng tới code bản chính: chỉ chèn thêm file này và chặn lời gọi fetch tới /gui.

// ---- Biểu ngữ nhắc nhở (luôn hiển thị) ----
function bangNhac() {
  if (document.getElementById('demo-bang')) return;
  const el = document.createElement('div');
  el.id = 'demo-bang';
  el.style.cssText =
    'position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#fef3c7;color:#92400e;' +
    'border-top:1px solid #f59e0b;padding:7px 14px;font:13px system-ui,sans-serif;text-align:center';
  el.innerHTML =
    '🔒 <b>BẢN DÙNG THỬ</b> — hệ thống <b>KHÔNG lưu</b> thông tin cá nhân/ký số bạn nhập; ' +
    'đơn <b>không</b> gửi lên Cổng quốc gia thật; dữ liệu tự xóa mỗi ngày.';
  document.body.appendChild(el);
  document.body.style.paddingBottom = '40px';
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bangNhac);
else bangNhac();

// ---- Lấy tên hiện tại để điền sẵn ----
let tenGoiY = 'BS. Dùng Thử';
let chucGoiY = 'Bác sĩ';
fetch('/api/auth/me', { credentials: 'same-origin' })
  .then((r) => r.json())
  .then((me) => { if (me?.bac_si?.ho_ten) tenGoiY = me.bac_si.ho_ten; })
  .catch(() => {});

// ---- Hộp nhập thông tin người ký ----
function hoiThongTin() {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.style.cssText =
      'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.45);display:grid;place-items:center;font:14px system-ui,sans-serif';
    wrap.innerHTML = `
      <div style="background:#fff;border-radius:12px;max-width:440px;width:92%;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.3)">
        <h3 style="margin:0 0 4px">Ký số &amp; gửi đơn (bản dùng thử)</h3>
        <div style="background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:8px;padding:9px 11px;margin:10px 0;font-size:13px">
          🔒 Đây là <b>bản dùng thử</b>. Thông tin bạn nhập <b>không được lưu</b>, không gửi lên
          Cổng quốc gia thật. Vui lòng <b>không</b> nhập tài khoản/mật khẩu thật.
        </div>
        <label style="display:block;margin:8px 0 3px;color:#6b7280">Họ tên người ký</label>
        <input id="dk-ten" value="${tenGoiY.replace(/"/g, '&quot;')}" style="width:100%;padding:8px 10px;border:1px solid #d7dee3;border-radius:8px;box-sizing:border-box">
        <label style="display:block;margin:10px 0 3px;color:#6b7280">Chức danh</label>
        <input id="dk-chuc" value="${chucGoiY.replace(/"/g, '&quot;')}" style="width:100%;padding:8px 10px;border:1px solid #d7dee3;border-radius:8px;box-sizing:border-box">
        <label style="display:block;margin:10px 0 3px;color:#6b7280">Số CCCD (tùy ý, không bắt buộc)</label>
        <input id="dk-cccd" inputmode="numeric" placeholder="để trống cũng được" style="width:100%;padding:8px 10px;border:1px solid #d7dee3;border-radius:8px;box-sizing:border-box">
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px">
          <button id="dk-huy" style="padding:9px 16px;border:0;border-radius:8px;background:#eef1f4;cursor:pointer">Hủy</button>
          <button id="dk-ok" style="padding:9px 16px;border:0;border-radius:8px;background:#0b6e69;color:#fff;cursor:pointer;font-weight:600">Ký số &amp; gửi</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const dong = (kq) => { wrap.remove(); resolve(kq); };
    wrap.querySelector('#dk-huy').onclick = () => dong(null);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) dong(null); });
    wrap.querySelector('#dk-ok').onclick = () =>
      dong({
        ho_ten: wrap.querySelector('#dk-ten').value.trim(),
        chuc_danh: wrap.querySelector('#dk-chuc').value.trim(),
      });
    wrap.querySelector('#dk-ten').focus();
  });
}

// ---- Chặn lời gọi "Gửi" để chèn bước ký số demo ----
const _fetch = window.fetch.bind(window);
window.fetch = async (url, opt = {}) => {
  const u = typeof url === 'string' ? url : url?.url || '';
  const m = /\/api\/don-thuoc\/(\d+)\/gui$/.exec(u);
  if (m && String(opt.method || '').toUpperCase() === 'POST') {
    const info = await hoiThongTin();
    if (!info) return new Response(JSON.stringify({ errors: ['Đã hủy ký số.'] }), { status: 400, headers: { 'content-type': 'application/json' } });
    return _fetch('/api/demo/ky-gui/' + m[1], {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(info),
    });
  }
  return _fetch(url, opt);
};
