// CHỈ CÓ Ở BẢN DEMO. Chặn lời gọi "Gửi" để chèn bước ký số.
// Có 2 chế độ (do server quyết định qua /api/demo/cau-hinh):
//  - Giả lập (mặc định): tự nhập tên người ký, KHÔNG lưu, KHÔNG gửi Cổng thật.
//  - Gửi thật (CHO_GUI_THAT=1): tự nhập cơ sở + tài khoản + chữ ký THẬT mỗi lần,
//    hệ thống gửi thẳng Cổng quốc gia và KHÔNG lưu thông tin vừa nhập.
// Không đụng tới code bản chính: chỉ chèn thêm file này và chặn lời gọi fetch tới /gui.

let GUI_THAT = false;

// ---- Biểu ngữ nhắc nhở (luôn hiển thị) ----
function bangNhac() {
  let el = document.getElementById('demo-bang');
  if (!el) {
    el = document.createElement('div');
    el.id = 'demo-bang';
    document.body.appendChild(el);
    document.body.style.paddingBottom = '42px';
  }
  el.style.cssText =
    'position:fixed;left:0;right:0;bottom:0;z-index:9999;padding:7px 14px;' +
    'font:13px system-ui,sans-serif;text-align:center;border-top:1px solid ' +
    (GUI_THAT ? '#ef4444;background:#fee2e2;color:#991b1b' : '#f59e0b;background:#fef3c7;color:#92400e');
  el.innerHTML = GUI_THAT
    ? '⚠️ <b>CHẾ ĐỘ GỬI THẬT</b> — mỗi lần gửi bạn tự nhập cơ sở, tài khoản, chữ ký THẬT. ' +
      'Đơn sẽ gửi <b>thật</b> lên Cổng quốc gia. Hệ thống <b>KHÔNG lưu</b> thông tin bạn nhập.'
    : '🔒 <b>BẢN DÙNG THỬ</b> — hệ thống <b>KHÔNG lưu</b> thông tin cá nhân/ký số bạn nhập; ' +
      'đơn <b>không</b> gửi lên Cổng quốc gia thật; dữ liệu tự xóa mỗi ngày.';
}

// ---- Khởi tạo: hỏi server xem có bật gửi thật không ----
let tenGoiY = 'BS. Dùng Thử';
let chucGoiY = 'Bác sĩ';
async function khoiTao() {
  try {
    const c = await fetch('/api/demo/cau-hinh', { credentials: 'same-origin' }).then((r) => r.json());
    GUI_THAT = !!c.guiThat;
  } catch {}
  try {
    const me = await fetch('/api/auth/me', { credentials: 'same-origin' }).then((r) => r.json());
    if (me?.bac_si?.ho_ten) tenGoiY = me.bac_si.ho_ten;
  } catch {}
  bangNhac();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', khoiTao);
else khoiTao();

const esc = (v) => String(v || '').replace(/"/g, '&quot;');
const O_INPUT = 'width:100%;padding:8px 10px;border:1px solid #d7dee3;border-radius:8px;box-sizing:border-box';
const O_LABEL = 'display:block;margin:9px 0 3px;color:#6b7280';

// ---- Hộp GIẢ LẬP: chỉ tên người ký ----
function hoiGiaLap() {
  return new Promise((resolve) => {
    const noi =
      '<h3 style="margin:0 0 4px">Ký số &amp; gửi đơn (bản dùng thử)</h3>' +
      '<div style="background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:8px;padding:9px 11px;margin:10px 0;font-size:13px">' +
      '🔒 Đây là <b>bản dùng thử</b>. Thông tin bạn nhập <b>không được lưu</b>, không gửi lên Cổng quốc gia thật. Vui lòng <b>không</b> nhập tài khoản/mật khẩu thật.</div>' +
      '<label style="' + O_LABEL + '">Họ tên người ký</label>' +
      '<input id="dk-ten" value="' + esc(tenGoiY) + '" style="' + O_INPUT + '">' +
      '<label style="' + O_LABEL + '">Chức danh</label>' +
      '<input id="dk-chuc" value="' + esc(chucGoiY) + '" style="' + O_INPUT + '">' +
      '<label style="' + O_LABEL + '">Số CCCD (tùy ý)</label>' +
      '<input id="dk-cccd" inputmode="numeric" placeholder="để trống cũng được" style="' + O_INPUT + '">';
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.45);display:grid;place-items:center;font:14px system-ui,sans-serif;overflow:auto;padding:16px';
    wrap.innerHTML =
      '<div style="background:#fff;border-radius:12px;max-width:440px;width:100%;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.3)">' + noi +
      '<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px">' +
      '<button id="dk-huy" style="padding:9px 16px;border:0;border-radius:8px;background:#eef1f4;cursor:pointer">Hủy</button>' +
      '<button id="dk-ok" style="padding:9px 16px;border:0;border-radius:8px;background:#0b6e69;color:#fff;cursor:pointer;font-weight:600">Ký số &amp; gửi</button>' +
      '</div></div>';
    document.body.appendChild(wrap);
    const dong = (kq) => { wrap.remove(); resolve(kq); };
    wrap.querySelector('#dk-huy').onclick = () => dong(null);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) dong(null); });
    wrap.querySelector('#dk-ok').onclick = () => dong({
      url: '/api/demo/ky-gui/',
      body: { ho_ten: wrap.querySelector('#dk-ten').value.trim(), chuc_danh: wrap.querySelector('#dk-chuc').value.trim() },
    });
    wrap.querySelector('#dk-ten').focus();
  });
}

function docFileB64(inp) {
  return new Promise((resolve) => {
    const f = inp.files && inp.files[0];
    if (!f) return resolve('');
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',').pop());
    r.onerror = () => resolve('');
    r.readAsDataURL(f);
  });
}

// ---- Hộp GỬI THẬT: cơ sở + tài khoản + chữ ký thật ----
function hoiGuiThat() {
  return new Promise((resolve) => {
    const noi =
      '<h3 style="margin:0 0 4px">Gửi THẬT lên Cổng quốc gia</h3>' +
      '<div style="background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:8px;padding:9px 11px;margin:10px 0;font-size:13px">' +
      '⚠️ Đơn sẽ được gửi <b>thật</b>. Nhập đúng mã/tài khoản <b>thật</b> của bạn. ' +
      'Hệ thống <b>KHÔNG lưu</b> mật khẩu và chữ ký — chỉ dùng một lần để gửi rồi hủy ngay.</div>' +
      '<label style="' + O_LABEL + '">Mã liên thông cơ sở</label>' +
      '<input id="gt-csma" style="' + O_INPUT + '" autocomplete="off">' +
      '<label style="' + O_LABEL + '">Mật khẩu cơ sở</label>' +
      '<input id="gt-csmk" type="password" style="' + O_INPUT + '" autocomplete="off">' +
      '<label style="' + O_LABEL + '">Mã liên thông bác sĩ</label>' +
      '<input id="gt-bsma" style="' + O_INPUT + '" autocomplete="off">' +
      '<label style="' + O_LABEL + '">Mật khẩu bác sĩ <span style="color:#9ca3af">(để trống nếu dùng chung mật khẩu cơ sở)</span></label>' +
      '<input id="gt-bsmk" type="password" style="' + O_INPUT + '" autocomplete="off">' +
      '<label style="' + O_LABEL + '">Mã đơn thật <span style="color:#9ca3af">(tùy ý, vd 51002AL10353-c)</span></label>' +
      '<input id="gt-madon" style="' + O_INPUT + '" placeholder="để trống: dùng mã đơn hiện tại" autocomplete="off">' +
      '<label style="' + O_LABEL + '">Chữ ký số</label>' +
      '<select id="gt-kieu" style="' + O_INPUT + '">' +
      '<option value="DAN">Dán sẵn chuỗi chữ ký số</option>' +
      '<option value="PFX">Tải file chứng thư (.p12/.pfx) + mật khẩu</option>' +
      '<option value="KHONG">Không ký (nếu Cổng không bắt buộc)</option></select>' +
      '<div id="gt-dan"><label style="' + O_LABEL + '">Chuỗi chữ ký (Base64)</label>' +
      '<textarea id="gt-sig" rows="2" style="' + O_INPUT + ';resize:vertical"></textarea></div>' +
      '<div id="gt-pfx" style="display:none">' +
      '<label style="' + O_LABEL + '">File chứng thư (.p12/.pfx)</label>' +
      '<input id="gt-file" type="file" accept=".p12,.pfx" style="' + O_INPUT + '">' +
      '<label style="' + O_LABEL + '">Mật khẩu chứng thư</label>' +
      '<input id="gt-pmk" type="password" style="' + O_INPUT + '" autocomplete="off">' +
      '<div style="color:#9ca3af;font-size:12px;margin-top:4px">File được dùng để ký ngay tại máy chủ rồi hủy, không lưu lại.</div></div>';
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.5);display:grid;place-items:center;font:14px system-ui,sans-serif;overflow:auto;padding:16px';
    wrap.innerHTML =
      '<div style="background:#fff;border-radius:12px;max-width:460px;width:100%;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.3);max-height:92vh;overflow:auto">' + noi +
      '<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px">' +
      '<button id="dk-huy" style="padding:9px 16px;border:0;border-radius:8px;background:#eef1f4;cursor:pointer">Hủy</button>' +
      '<button id="dk-ok" style="padding:9px 16px;border:0;border-radius:8px;background:#b91c1c;color:#fff;cursor:pointer;font-weight:600">Gửi THẬT</button>' +
      '</div></div>';
    document.body.appendChild(wrap);
    const q = (id) => wrap.querySelector(id);
    const dong = (kq) => { wrap.remove(); resolve(kq); };
    q('#gt-kieu').onchange = () => {
      const v = q('#gt-kieu').value;
      q('#gt-dan').style.display = v === 'DAN' ? '' : 'none';
      q('#gt-pfx').style.display = v === 'PFX' ? '' : 'none';
    };
    q('#dk-huy').onclick = () => dong(null);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) dong(null); });
    q('#dk-ok').onclick = async () => {
      const kieu = q('#gt-kieu').value;
      const body = {
        co_so_ma: q('#gt-csma').value.trim(),
        co_so_mk: q('#gt-csmk').value,
        bac_si_ma: q('#gt-bsma').value.trim(),
        bac_si_mk: q('#gt-bsmk').value,
        ma_don: q('#gt-madon').value.trim(),
        ky_kieu: kieu,
      };
      if (kieu === 'DAN') body.signature = q('#gt-sig').value.trim();
      if (kieu === 'PFX') { body.pfx_b64 = await docFileB64(q('#gt-file')); body.pfx_mk = q('#gt-pmk').value; }
      dong({ url: '/api/demo/gui-that/', body });
    };
    q('#gt-csma').focus();
  });
}

// ---- Chặn lời gọi "Gửi" ----
const _fetch = window.fetch.bind(window);
window.fetch = async (url, opt = {}) => {
  const u = typeof url === 'string' ? url : url?.url || '';
  const m = /\/api\/don-thuoc\/(\d+)\/gui$/.exec(u);
  if (m && String(opt.method || '').toUpperCase() === 'POST') {
    const info = GUI_THAT ? await hoiGuiThat() : await hoiGiaLap();
    if (!info) return new Response(JSON.stringify({ errors: ['Đã hủy gửi đơn.'] }), { status: 400, headers: { 'content-type': 'application/json' } });
    return _fetch(info.url + m[1], {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(info.body),
    });
  }
  return _fetch(url, opt);
};
