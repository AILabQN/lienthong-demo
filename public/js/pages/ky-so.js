import { $, api, esc, dmy, dmyHm, setCrumbs, alertBox, toast, modal, confirmDlg, json, state, safe, hieuLucChungThu, fileToBase64, ApiError } from '../core.js';

import { theKetNoi, theTaiKhoan } from './ky-tu-xa.js';

const PHUONG_THUC = {
  TAT: ['Không ký số', 'Đơn gửi lên không kèm trường signature.'],
  PFX: ['Ký bằng chứng thư số (.p12 / .pfx)', 'Mỗi bác sĩ cài chứng thư số của mình; máy chủ tự ký khi gửi đơn. Khóa riêng được mã hóa AES-256-GCM khi lưu.'],
  TU_XA: ['Ký số từ xa: VNPT SmartCA, Viettel MySign', 'Bác sĩ xác nhận trên điện thoại khi gửi đơn. Quản trị nhập kết nối bên dưới, mỗi bác sĩ khai báo tài khoản ở menu Chữ ký số.'],
  THU_CONG: ['Bác sĩ dán chữ ký số thủ công', 'Bác sĩ ký bằng phần mềm/USB token bên ngoài rồi dán chuỗi chữ ký vào form kê đơn.'],
};
const ctBadge = (den) => {
  const hl = hieuLucChungThu(den);
  return `<span class="badge ${hl}">${{ CHUA_CAI: 'Chưa cài', HET_HAN: 'Hết hạn', SAP_HET: 'Sắp hết hạn', CON_HAN: 'Còn hạn' }[hl]}</span>`;
};
const CANH_BAO = 'Tài liệu API chỉ ghi trường signature là "chữ ký số của người kê đơn", không quy định dữ liệu được ký, thuật toán hay định dạng. Hãy xác nhận các tham số dưới đây với đơn vị vận hành hệ thống Đơn thuốc quốc gia trước khi bật trên môi trường thật.';

// ===================== Quản trị: chính sách ký số =====================
export async function trangCauHinhKySo(view) {
  setCrumbs([['Cấu hình'], ['Cấu hình ký số']]);
  const [cfg, dsGoc] = await Promise.all([api('/api/ky-so/cau-hinh'), api('/api/ky-so/bac-si')]);
  const ds = cfg.phuong_thuc === 'TU_XA' ? dsGoc.map((b) => ({ ...b, chu_the: b.tx_chu_the, to_chuc_cap: b.tx_to_chuc_cap, serial: b.tx_serial, hieu_luc_den: b.tx_hieu_luc_den, ngay_cai: b.tx_ngay_cai })) : dsGoc;
  view.innerHTML = `
  <div class="page-head"><div><h1>Cấu hình ký số</h1><div class="sub">Chính sách ký số đơn thuốc (trường <span class="mono">signature</span> của API gửi đơn) áp dụng cho toàn cơ sở</div></div></div>
  ${alertBox('warn', CANH_BAO)}
  <div class="cols">
    <form class="card" id="f"><div class="card-head"><h2>Chính sách</h2></div><div class="card-body">
      <label>Phương thức ký</label>
      ${Object.entries(PHUONG_THUC).map(([k, [t, d]]) => `<label class="radio-card"><span class="t"><input type="radio" name="phuong_thuc" value="${k}"> ${t}</span><div class="d">${d}</div></label>`).join('')}
      <div id="chiTiet">
        <label class="check" style="margin:14px 0"><input type="checkbox" name="bat_buoc"> <span><b>Bắt buộc ký số</b> — chặn gửi đơn nếu không ký được (chưa cài chứng thư, chứng thư hết hạn, chưa dán chữ ký)</span></label>
        <div class="grid" id="thamSo">
          <div class="c12"><label>Dữ liệu được ký</label><select name="noi_dung_ky">
            <option value="PAYLOAD">Toàn bộ dữ liệu đơn (JSON chuẩn hóa: sắp xếp khóa, bỏ trường signature)</option>
            <option value="MA_DON">Chỉ mã đơn thuốc</option></select></div>
          <div class="c6" id="oThuatToan"><label>Thuật toán</label><select name="thuat_toan"><option value="SHA256">SHA256withRSA</option><option value="SHA1">SHA1withRSA</option></select></div>
          <div class="c6"><label>Định dạng giá trị signature</label><select name="dinh_dang">
            <option value="BASE64">Base64 của chữ ký</option>
            <option value="JSON">Chuỗi JSON: chữ ký + chứng thư (Base64) + thuật toán</option></select></div>
        </div>
      </div>
    </div><div class="card-body" style="border-top:1px solid var(--border)"><button class="primary">Lưu cấu hình ký số</button>
      <span class="muted small" style="margin-left:8px">${cfg.updated_at ? 'Cập nhật ' + esc(dmyHm(cfg.updated_at)) : 'Chưa cấu hình'}</span></div></form>
    <div class="card"><div class="card-head"><h2>Cách hoạt động</h2></div><div class="card-body small">
      <ol style="padding-left:18px;margin:0">
        <li>Quản trị chọn phương thức ký. Ký từ xa thì nhập thêm kết nối nhà cung cấp.</li>
        <li>Mỗi bác sĩ đăng nhập, vào menu <b>Chữ ký số</b>: tải file .p12/.pfx, hoặc nhập số CCCD và chọn chứng thư (ký từ xa).</li>
        <li>Khi bác sĩ gửi đơn, dữ liệu được ký theo tham số bên cạnh (ký từ xa thì bác sĩ xác nhận trên điện thoại) và điền vào trường <span class="mono">signature</span>.</li>
        <li>Lịch sử đơn ghi lại thời điểm ký và serial chứng thư.</li>
      </ol>
      <p class="muted">Chứng thư trên USB token chưa hỗ trợ trực tiếp; dùng phương thức dán thủ công.</p></div></div>
  </div>
  <div class="cols-2 hidden" id="ketNoi"></div>
  <div class="card"><div class="card-head"><h2>Chứng thư số của bác sĩ</h2></div><div class="card-body flush table-wrap"><table>
    <thead><tr><th>Bác sĩ</th><th>Trạng thái</th><th>Chủ thể</th><th>Tổ chức cấp</th><th>Serial</th><th>Hiệu lực đến</th><th>Cài lúc</th></tr></thead>
    <tbody>${ds.map((b) => `<tr><td><a href="#/bac-si/${b.id}">${esc(b.ho_ten || b.ma_lien_thong)}</a><div class="muted small mono">${esc(b.ma_lien_thong)}</div></td>
      <td>${ctBadge(b.hieu_luc_den)}</td><td>${esc(b.chu_the || '')}</td><td>${esc(b.to_chuc_cap || '')}</td><td class="mono small">${esc(b.serial || '')}</td>
      <td>${esc(dmy(b.hieu_luc_den))}</td><td class="small">${esc(dmyHm(b.ngay_cai))}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Chưa có bác sĩ</td></tr>'}</tbody></table></div></div>`;

  const f = $('#f', view);
  f.elements.phuong_thuc.value = cfg.phuong_thuc;
  f.elements.bat_buoc.checked = !!cfg.bat_buoc;
  f.elements.noi_dung_ky.value = cfg.noi_dung_ky;
  f.elements.thuat_toan.value = cfg.thuat_toan;
  f.elements.dinh_dang.value = cfg.dinh_dang;
  const capNhat = () => {
    const pt = f.elements.phuong_thuc.value;
    $('#chiTiet', view).classList.toggle('hidden', pt === 'TAT');
    $('#thamSo', view).classList.toggle('hidden', !['PFX', 'TU_XA'].includes(pt));
    $('#oThuatToan', view).classList.toggle('hidden', pt === 'TU_XA');
    $('#ketNoi', view).classList.toggle('hidden', pt !== 'TU_XA');
  };
  await theKetNoi($('#ketNoi', view));
  f.addEventListener('change', capNhat);
  capNhat();
  f.onsubmit = safe(async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(f));
    body.bat_buoc = f.elements.bat_buoc.checked;
    const r = await api('/api/ky-so/cau-hinh', { method: 'PUT', body });
    state.me.ky_so = { phuong_thuc: r.phuong_thuc, bat_buoc: r.bat_buoc };
    toast('Đã lưu cấu hình ký số');
    trangCauHinhKySo(view);
  });
}

// ===================== Bác sĩ: chứng thư số cá nhân =====================
export async function trangChuKySo(view) {
  setCrumbs([['Cá nhân'], ['Chữ ký số']]);
  const [cfg, ct] = await Promise.all([api('/api/ky-so/cau-hinh'), api('/api/ky-so/chung-thu')]);
  if (cfg.phuong_thuc === 'TU_XA') {
    view.innerHTML = `<div class="page-head"><div><h1>Chữ ký số của tôi</h1><div class="sub">Ký số từ xa: khi gửi đơn, bạn xác nhận trên điện thoại</div></div></div>
      ${alertBox('info', `Chính sách của cơ sở: ${PHUONG_THUC.TU_XA[0]}${cfg.bat_buoc ? ' — bắt buộc.' : ' — không bắt buộc.'}`)}<div id="tuXa"></div>`;
    return theTaiKhoan($('#tuXa', view));
  }
  const c = ct.hien_tai;
  const kv = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  view.innerHTML = `
  <div class="page-head"><div><h1>Chữ ký số của tôi</h1><div class="sub">Chứng thư số dùng để ký đơn thuốc trước khi gửi lên hệ thống quốc gia</div></div></div>
  ${alertBox(cfg.phuong_thuc === 'PFX' ? 'info' : 'warn', `Chính sách của cơ sở: ${PHUONG_THUC[cfg.phuong_thuc][0]}${cfg.phuong_thuc !== 'TAT' ? (cfg.bat_buoc ? ' — bắt buộc.' : ' — không bắt buộc.') : '.'}`,
    cfg.phuong_thuc === 'PFX' ? [] : [cfg.phuong_thuc === 'THU_CONG' ? 'Cơ sở dùng chữ ký dán thủ công trên form kê đơn; chứng thư cài ở đây chỉ được dùng khi quản trị chuyển sang phương thức ký bằng chứng thư.' : 'Cơ sở đang tắt ký số; chứng thư cài ở đây chỉ được dùng khi quản trị bật ký bằng chứng thư.'])}
  <div class="cols-2">
    <div class="card"><div class="card-head"><h2>Chứng thư đang dùng</h2>${c ? `<div class="actions"><button class="sm" id="kyThu">Ký thử</button><button class="sm danger" id="go">Gỡ</button></div>` : ''}</div>
      <div class="card-body">${c ? `<dl class="kv">
        ${kv('Trạng thái', ctBadge(c.hieu_luc_den))}${kv('Chủ thể', esc(c.chu_the))}${kv('Tổ chức cấp', esc(c.to_chuc_cap))}
        ${kv('Serial', `<span class="mono small">${esc(c.serial)}</span>`)}${kv('Thumbprint (SHA-1)', `<span class="mono small">${esc(c.thumbprint)}</span>`)}
        ${kv('Hiệu lực', `${esc(dmyHm(c.hieu_luc_tu))} → ${esc(dmyHm(c.hieu_luc_den))}`)}${kv('File', esc(c.ten_file))}${kv('Cài lúc', esc(dmyHm(c.created_at)))}</dl>`
        : '<p class="muted" style="margin:0">Chưa cài chứng thư số.</p>'}</div></div>
    <form class="card" id="f"><div class="card-head"><h2>${c ? 'Thay chứng thư' : 'Cài chứng thư số'}</h2></div><div class="card-body">
      <div id="msg"></div>
      <div style="margin-bottom:12px"><label>File chứng thư (.p12 / .pfx) <span class="req">*</span></label><input type="file" name="file" accept=".p12,.pfx"></div>
      <div style="margin-bottom:12px"><label>Mật khẩu chứng thư</label><input type="password" name="mat_khau" autocomplete="new-password"></div>
      <p class="hint">File phải chứa khóa riêng RSA. Mật khẩu và file được mã hóa trước khi lưu trên máy chủ, chỉ dùng để ký đơn của chính bạn.</p>
      <button class="primary">Kiểm tra &amp; cài đặt</button></div></form>
  </div>
  <div class="card"><div class="card-head"><h2>Lịch sử chứng thư</h2></div><div class="card-body flush table-wrap"><table>
    <thead><tr><th>Cài lúc</th><th>Chủ thể</th><th>Tổ chức cấp</th><th>Serial</th><th>Hiệu lực đến</th><th>Đang dùng</th></tr></thead><tbody>
    ${ct.lich_su.map((x) => `<tr><td>${esc(dmyHm(x.created_at))}</td><td>${esc(x.chu_the)}</td><td>${esc(x.to_chuc_cap)}</td><td class="mono small">${esc(x.serial)}</td>
      <td>${esc(dmy(x.hieu_luc_den))}</td><td>${x.hoat_dong ? '✓' : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Chưa có</td></tr>'}</tbody></table></div></div>`;

  const f = $('#f', view);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const file = f.elements.file.files[0];
    if (!file) return ($('#msg', view).innerHTML = alertBox('error', 'Chọn file chứng thư'));
    try {
      await api('/api/ky-so/chung-thu', { method: 'POST', body: { file_base64: await fileToBase64(file), mat_khau: f.elements.mat_khau.value, ten_file: file.name } });
      toast('Đã cài chứng thư số');
      trangChuKySo(view);
    } catch (err) {
      $('#msg', view).innerHTML = alertBox('error', 'Không cài được chứng thư', err instanceof ApiError ? err.errors : [err.message]);
    }
  };
  if (c) {
    $('#go', view).onclick = safe(async () => {
      if (!(await confirmDlg('Gỡ chứng thư số đang dùng?', { ok: 'Gỡ', danger: true }))) return;
      await api('/api/ky-so/chung-thu', { method: 'DELETE' });
      trangChuKySo(view);
    });
    $('#kyThu', view).onclick = safe(async () => {
      const r = await api('/api/ky-so/ky-thu', { method: 'POST', body: {} });
      modal('Kết quả ký thử', `${alertBox(r.xac_minh ? 'ok' : 'error', r.xac_minh ? 'Ký thành công và xác minh lại bằng khóa công khai: HỢP LỆ' : 'Xác minh chữ ký THẤT BẠI')}
        <h3>Dữ liệu được ký</h3>${json(r.du_lieu_ky)}<h3 style="margin-top:12px">Giá trị signature</h3>${json(r.signature)}`, { wide: true });
    });
  }
}
