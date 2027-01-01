import { guiDon } from '../ky-tu-xa.js';
import { luuThanhMau, chonMau, layMau } from '../don-mau.js';
import { $, $$, api, esc, alertBox, toast, debounce, dmy, state, setCrumbs, hashQuery, modal, json, safe, confirmDlg, GIOI_TINH, baoDonThayDoi, ApiError } from '../core.js';

const ROWS = {
  cd: {
    fields: ['ma_chan_doan', 'ten_chan_doan', 'ket_luan'],
    tpl: (r) => `<tr>
      <td><input data-f="ma_chan_doan" list="dlIcd" value="${esc(r.ma_chan_doan)}" placeholder="VD: J02.9"></td>
      <td><input data-f="ten_chan_doan" value="${esc(r.ten_chan_doan)}"></td>
      <td><input data-f="ket_luan" value="${esc(r.ket_luan)}" placeholder="Trống = gửi tên chẩn đoán"></td>
      <td><button type="button" class="icon danger" data-del title="Xóa dòng">×</button></td></tr>`,
  },
  thuoc: {
    fields: ['ma_noi_bo', 'ma_thuoc', 'ten_thuoc', 'biet_duoc', 'ham_luong', 'don_vi_tinh', 'so_luong', 'so_ngay', 'cach_dung'],
    tpl: (r) => `<tr>
      <td><input type="hidden" data-f="ma_noi_bo" value="${esc(r.ma_noi_bo)}"><input data-f="ten_thuoc" maxlength="500" value="${esc(r.ten_thuoc)}" placeholder="Gõ tên, hoạt chất hoặc mã"></td>
      <td><input data-f="biet_duoc" maxlength="1500" value="${esc(r.biet_duoc)}"></td>
      <td><input data-f="ham_luong" maxlength="1500" value="${esc(r.ham_luong)}"></td>
      <td><input data-f="ma_thuoc" maxlength="20" value="${esc(r.ma_thuoc)}"></td>
      <td><input data-f="don_vi_tinh" maxlength="500" value="${esc(r.don_vi_tinh)}"></td>
      <td><input data-f="so_luong" type="number" min="0" step="any" value="${esc(r.so_luong)}"></td>
      <td><input data-f="so_ngay" type="number" min="1" step="1" value="${esc(r.so_ngay)}"></td>
      <td><input data-f="cach_dung" maxlength="500" value="${esc(r.cach_dung)}" placeholder="Đường dùng, liều, thời gian"></td>
      <td><button type="button" class="icon danger" data-del title="Xóa dòng">×</button></td></tr>`,
  },
  dot: {
    fields: ['dot', 'tu_ngay', 'den_ngay', 'so_thang_thuoc'],
    tpl: (r) => `<tr>
      <td><input data-f="dot" type="number" min="1" step="1" value="${esc(r.dot)}"></td>
      <td><input data-f="tu_ngay" type="date" value="${esc(r.tu_ngay)}"></td>
      <td><input data-f="den_ngay" type="date" value="${esc(r.den_ngay)}"></td>
      <td class="colThang"><input data-f="so_thang_thuoc" type="number" min="1" step="1" value="${esc(r.so_thang_thuoc)}"></td>
      <td><button type="button" class="icon danger" data-del title="Xóa dòng">×</button></td></tr>`,
  },
};

/** laMau: dùng cùng form để soạn đơn mẫu, ẩn phần bệnh nhân và ký số. */
const HTML = (kySo, laMau) => `
<div class="page-head"><div><h1 id="fTitle"></h1><div class="sub mono" id="fMa"></div></div>
  <div class="actions">${laMau ? '' : '<button type="button" id="btnChonMau">❐ Chọn đơn mẫu</button><button type="button" id="btnLuuMau">Lưu thành đơn mẫu</button>'}<a class="btn" id="fBack">Hủy</a></div></div>
<div id="fMsg"></div>
<form id="fDon" autocomplete="off" onsubmit="return false">
  ${laMau ? `<div class="card"><div class="card-head"><h2>Đơn mẫu</h2></div><div class="card-body grid">
    <div class="c6"><label>Tên đơn mẫu <span class="req">*</span></label><input name="ten" maxlength="200" placeholder="VD: Viêm họng cấp, người lớn"></div>
    <div class="c6"><label>Áp dụng cho, điều cần kiểm tra</label><input name="ghi_chu" maxlength="500" placeholder="VD: Không dị ứng penicillin"></div>
  </div></div>` : ''}
  <div class="card"><div class="card-head"><h2>1. Loại đơn</h2></div><div class="card-body grid">
    <div class="c5"><label>Loại đơn thuốc <span class="req">*</span></label>
      <select name="loai_don_thuoc" id="loai">
        <option value="c">c · Đơn thuốc thông thường</option><option value="n">n · Đơn thuốc gây nghiện</option>
        <option value="h">h · Đơn thuốc hướng thần &amp; tiền chất</option><option value="y">y · Đơn thuốc y học cổ truyền</option>
      </select></div>
    <div class="c5" id="wrapHTDT"><label>Hình thức điều trị <span class="req">*</span></label><select name="hinh_thuc_dieu_tri" id="htdt"></select></div>
  </div></div>

  <div class="card ${laMau ? 'hidden' : ''}"><div class="card-head"><h2>2. Bệnh nhân</h2></div><div class="card-body">
    <div class="suggest" style="margin-bottom:14px">
      <input id="bnSearch" placeholder="🔎 Tìm bệnh nhân đã khám theo tên, CCCD, mã BHYT, số điện thoại…">
      <div class="suggest-list hidden" id="bnList"></div>
    </div>
    <input type="hidden" name="benh_nhan_id">
    <div class="grid">
      <div class="c5"><label>Họ tên <span class="req">*</span></label><input name="ho_ten_benh_nhan" maxlength="500"></div>
      <div class="c3"><label>Ngày sinh <span class="req">*</span></label><input type="date" name="ngay_sinh_benh_nhan" id="ngaySinh"><div class="hint" id="tuoi"></div></div>
      <div class="c2"><label>Giới tính <span class="req">*</span></label><select name="gioi_tinh"><option value="2">Nam</option><option value="3">Nữ</option><option value="1">Chưa rõ</option></select></div>
      <div class="c2"><label>Cân nặng (kg) <span class="req hidden" data-tre>*</span></label><input type="number" step="0.1" min="0" name="can_nang"></div>
      <div class="c4"><label>Mã định danh công dân (CCCD)</label><input name="ma_dinh_danh_cong_dan" maxlength="12" inputmode="numeric" placeholder="12 chữ số"></div>
      <div class="c4"><label>Mã định danh y tế</label><input name="ma_dinh_danh_y_te" maxlength="10"></div>
      <div class="c4"><label>Số thẻ / mã số BHYT</label><input name="ma_the_bhyt" maxlength="17" placeholder="10–17 ký tự"></div>
      <div class="c8"><label>Địa chỉ <span class="req">*</span></label><input name="dia_chi" maxlength="500"></div>
      <div class="c4"><label>Số điện thoại</label><input name="so_dien_thoai_nguoi_kham_benh" maxlength="12" inputmode="numeric"></div>
      <div class="c12"><label>Thông tin người giám hộ <span class="req hidden" id="giamHoReq">* (bệnh nhân dưới 72 tháng tuổi)</span></label>
        <input name="thong_tin_nguoi_giam_ho" maxlength="500" placeholder="Họ tên, số điện thoại, địa chỉ người giám hộ"></div>
    </div>
  </div></div>

  <div class="card"><div class="card-head"><h2>3. Chẩn đoán ${laMau ? '' : '<span class="req">*</span>'}</h2><div class="actions"><button type="button" class="sm" data-add="cd">＋ Thêm chẩn đoán</button></div></div>
    <div class="card-body"><table class="edit ${laMau ? 'an-ket-luan' : ''}"><thead><tr><th style="width:150px">Mã ICD10</th><th>Tên chẩn đoán</th><th>Kết luận</th><th style="width:40px"></th></tr></thead><tbody data-rows="cd"></tbody></table></div></div>

  <div class="card"><div class="card-head"><h2>4. Thuốc <span class="req">*</span></h2><div class="actions"><button type="button" class="sm" data-add="thuoc">＋ Thêm thuốc</button></div></div>
    <div class="card-body table-wrap"><table class="edit"><thead><tr>
      <th style="min-width:180px">Tên thuốc</th><th id="thBietDuoc" style="min-width:150px">Hoạt chất</th><th style="width:110px">Hàm lượng</th><th style="width:110px" title="Mã do Cục Quản lý Dược cấp, gửi lên hệ thống">Mã quốc gia</th><th style="width:80px">ĐVT</th>
      <th style="width:80px">SL</th><th style="width:70px" title="Số ngày dùng, để kiểm tra giới hạn theo Thông tư 26/2025">Số ngày</th><th style="min-width:220px;width:24%">Cách dùng</th><th style="width:40px"></th></tr></thead><tbody data-rows="thuoc"></tbody></table>
      <div class="hint">Gõ tên, hoạt chất hoặc mã nội bộ ở cột Tên thuốc (không cần dấu) rồi chọn từ danh mục để điền các cột còn lại.</div></div></div>

  <div class="card" id="wrapDot"><div class="card-head"><h2>5. Đợt dùng thuốc ${laMau ? '<span class="muted small">(chỉ lưu số ngày, khi kê sẽ tính lại từ ngày kê)</span>' : '<span class="req">*</span>'}</h2><div class="actions"><button type="button" class="sm" data-add="dot">＋ Thêm đợt</button></div></div>
    <div class="card-body"><table class="edit"><thead><tr><th style="width:90px">Đợt</th><th>Từ ngày</th><th>Đến ngày</th><th class="colThang" style="width:140px">Số thang thuốc</th><th style="width:40px"></th></tr></thead><tbody data-rows="dot"></tbody></table></div></div>

  <div class="card"><div class="card-head"><h2>${laMau ? 'Dặn dò' : 'Dặn dò &amp; ký số'}</h2></div><div class="card-body grid">
    <div class="c6"><label>Lời dặn <span class="muted" id="loiDanHint"></span></label><textarea name="loi_dan" maxlength="2000"></textarea></div>
    <div class="c6"><label>Lưu ý</label><textarea name="luu_y" maxlength="2000"></textarea></div>
    <div class="c3"><label>Tái khám sau (số ngày)</label><input type="number" min="0" step="1" name="ngay_tai_kham"></div>
    <div class="c9 ${laMau ? 'hidden' : ''}">${
      kySo.phuong_thuc === 'THU_CONG'
        ? `<label>Chữ ký số ${kySo.bat_buoc ? '<span class="req">* (cơ sở bắt buộc)</span>' : '(tùy chọn)'}</label><textarea name="signature" placeholder="Dán chuỗi chữ ký số do phần mềm ký số sinh ra"></textarea>`
        : kySo.phuong_thuc === 'PFX'
          ? `<label>Chữ ký số</label><div class="alert info" style="margin:0">Đơn sẽ được <b>ký tự động</b> bằng chứng thư số của bạn khi gửi. <a href="#/chu-ky-so">Quản lý chứng thư</a></div>`
          : kySo.phuong_thuc === 'TU_XA'
          ? `<label>Chữ ký số</label><div class="alert info" style="margin:0">Khi gửi, bạn <b>xác nhận ký trên điện thoại</b>. <a href="#/chu-ky-so">Tài khoản ký số</a></div>`
          : `<label>Chữ ký số</label><div class="muted small" style="padding-top:6px">Cơ sở không dùng ký số.</div>`
    }</div>
  </div></div>

  <div class="sticky-actions">
    ${laMau ? '<button type="button" class="primary" id="btnSaveMau">Lưu đơn mẫu</button>' : `<button type="button" id="btnPreview">Xem dữ liệu gửi</button>
    <button type="button" id="btnSave">Lưu nháp</button>
    <button type="button" class="primary" id="btnSaveSend">Lưu &amp; gửi lên hệ thống</button>`}
  </div>
</form>
<datalist id="dlIcd"></datalist><div class="suggest-list hidden" id="goiYThuoc" style="position:fixed;right:auto"></div>`;

export default async function keDon(view, id, laMau = false) {
  const kySo = state.me.ky_so;
  view.innerHTML = HTML(kySo, laMau);
  const form = $('#fDon', view);
  let dsThuoc = [];
  let trThuoc = null; // dòng thuốc đang mở gợi ý
  let thayTheId = null;
  const icdCache = new Map();
  let editingId = id || null;

  const body = (k) => $(`[data-rows="${k}"]`, form);
  const addRow = (k, r = {}) => {
    body(k).insertAdjacentHTML('beforeend', ROWS[k].tpl(r));
    capNhatLoai();
  };
  const setRows = (k, rows) => {
    body(k).innerHTML = '';
    (rows.length ? rows : [{}]).forEach((r) => addRow(k, r));
  };
  const getRows = (k) =>
    $$('tr', body(k)).map((tr) => Object.fromEntries(ROWS[k].fields.map((f) => [f, $(`[data-f="${f}"]`, tr)?.value ?? ''])));

  function capNhatLoai() {
    const loai = $('#loai', form).value;
    $('#wrapHTDT', form).classList.toggle('hidden', loai !== 'c');
    $('#wrapDot', form).classList.toggle('hidden', loai === 'c');
    $$('.colThang', form).forEach((e) => e.classList.toggle('hidden', loai !== 'y'));
    $('#thBietDuoc', form).textContent = loai === 'y' ? 'Tên dược liệu / vị thuốc' : 'Hoạt chất';
    $('#loiDanHint', form).textContent = loai === 'y' ? '(ghi cách sắc thuốc, cách uống thuốc)' : '';
    if (loai !== 'c' && !$$('tr', body('dot')).length) addRow('dot', { dot: 1 });
  }
  function capNhatTuoi() {
    const v = $('#ngaySinh', form).value;
    if (!v) return ($('#tuoi', form).textContent = ''), $('#giamHoReq', form).classList.add('hidden'), $('[data-tre]', form).classList.add('hidden');
    const dob = new Date(v + 'T00:00:00');
    const now = new Date();
    let m = (now.getFullYear() - dob.getFullYear()) * 12 + now.getMonth() - dob.getMonth();
    if (now.getDate() < dob.getDate()) m--;
    $('#tuoi', form).textContent = m < 0 ? 'Ngày sinh ở tương lai' : m < 72 ? `${m} tháng tuổi` : `${Math.floor(m / 12)} tuổi`;
    $('#giamHoReq', form).classList.toggle('hidden', !(m >= 0 && m < 72));
    $('[data-tre]', form).classList.toggle('hidden', !(m >= 0 && m < 72));
  }
  const fillBn = (b) => {
    const map = {
      benh_nhan_id: b.id, ho_ten_benh_nhan: b.ho_ten, ngay_sinh_benh_nhan: b.ngay_sinh, gioi_tinh: b.gioi_tinh, can_nang: b.can_nang,
      ma_dinh_danh_cong_dan: b.ma_dinh_danh_cong_dan, ma_dinh_danh_y_te: b.ma_dinh_danh_y_te, ma_the_bhyt: b.ma_the_bhyt,
      dia_chi: b.dia_chi, so_dien_thoai_nguoi_kham_benh: b.so_dien_thoai, thong_tin_nguoi_giam_ho: b.thong_tin_nguoi_giam_ho,
    };
    for (const [k, v] of Object.entries(map)) if (form.elements[k]) form.elements[k].value = v ?? '';
    capNhatTuoi();
  };

  // ---- Sự kiện ----
  $('#loai', form).addEventListener('change', capNhatLoai);
  $('#ngaySinh', form).addEventListener('change', capNhatTuoi);
  $$('[data-add]', form).forEach((b) =>
    b.addEventListener('click', () => addRow(b.dataset.add, b.dataset.add === 'dot' ? { dot: $$('tr', body('dot')).length + 1 } : {})),
  );
  form.addEventListener('click', (e) => e.target.matches('[data-del]') && e.target.closest('tr').remove());
  form.addEventListener('input', debounce(async (e) => {
    const f = e.target.dataset.f;
    if (f === 'ma_chan_doan' && e.target.value) {
      const ds = await api('/api/dm/icd10?q=' + encodeURIComponent(e.target.value));
      ds.forEach((x) => icdCache.set(x.ma, x));
      $('#dlIcd', view).innerHTML = ds.map((x) => `<option value="${esc(x.ma)}">${esc(x.ten)}</option>`).join('');
    }
    if (f === 'ten_thuoc') await goiYThuoc(e.target);
  }, 200));

  // ---- Gợi ý thuốc từ danh mục ----
  const hopThuoc = $('#goiYThuoc', view);
  const dongGoiY = () => hopThuoc.classList.add('hidden');
  async function goiYThuoc(inp) {
    const q = inp.value.trim();
    if (q.length < 2) return dongGoiY();
    const ds = await api('/api/dm/thuoc?limit=30&q=' + encodeURIComponent(q));
    if (document.activeElement !== inp || inp.value.trim() !== q) return; // người dùng đã gõ tiếp hoặc rời ô
    dsThuoc = ds;
    trThuoc = inp.closest('tr');
    if (!ds.length) return dongGoiY();
    const r = inp.getBoundingClientRect();
    Object.assign(hopThuoc.style, { left: r.left + 'px', top: r.bottom + 'px', width: Math.max(r.width, 420) + 'px' });
    hopThuoc.innerHTML = ds.map((x, i) => `<div data-i="${i}"><strong>${esc(x.ten_thuoc)}</strong> ${esc((x.ham_luong || '').slice(0, 60))} · ${esc(x.don_vi_tinh || '')}
      <div class="muted small">${esc((x.biet_duoc || '').slice(0, 120))} · <span class="mono">${esc(x.ma_thuoc)}</span>${x.duong_dung ? ' · ' + esc(x.duong_dung) : ''}</div></div>`).join('');
    hopThuoc.scrollTop = 0;
    hopThuoc.classList.remove('hidden');
  }
  // mousedown chạy trước blur nên không mất lựa chọn
  hopThuoc.addEventListener('mousedown', (e) => {
    const el = e.target.closest('[data-i]');
    if (!el || !trThuoc) return;
    e.preventDefault();
    const x = dsThuoc[Number(el.dataset.i)];
    const dat = { ma_noi_bo: x.ma_thuoc, ma_thuoc: x.ma_quoc_gia, ten_thuoc: x.ten_thuoc, biet_duoc: x.biet_duoc, ham_luong: x.ham_luong, don_vi_tinh: x.don_vi_tinh };
    for (const [k, v] of Object.entries(dat)) $(`[data-f="${k}"]`, trThuoc).value = v ?? '';
    const cd = $('[data-f="cach_dung"]', trThuoc);
    if (!cd.value) cd.value = x.cach_dung_mac_dinh || (x.duong_dung && !/^uống$/i.test(x.duong_dung) ? x.duong_dung + ': ' : '');
    dongGoiY();
    $('[data-f="so_luong"]', trThuoc).focus();
  });
  form.addEventListener('focusout', (e) => e.target.dataset.f === 'ten_thuoc' && dongGoiY());
  form.addEventListener('keydown', (e) => e.key === 'Escape' && dongGoiY());
  form.addEventListener('change', (e) => {
    const tr = e.target.closest('tr');
    const f = e.target.dataset.f;
    const set = (k, v) => {
      const el = $(`[data-f="${k}"]`, tr);
      if (el && !el.value && v) el.value = v;
    };
    if (f === 'ma_chan_doan' && icdCache.has(e.target.value)) set('ten_chan_doan', icdCache.get(e.target.value).ten);
    // Tự gõ tên khác sau khi đã chọn từ danh mục -> không còn là thuốc đó nữa
    if (f === 'ten_thuoc') $('[data-f="ma_noi_bo"]', tr).value = '', $('[data-f="ma_thuoc"]', tr).value = '';
  });
  let bnResults = [];
  $('#bnSearch', view).addEventListener('input', debounce(async (e) => {
    const q = e.target.value.trim();
    if (q.length < 2) return $('#bnList', view).classList.add('hidden');
    bnResults = (await api('/api/benh-nhan?size=10&q=' + encodeURIComponent(q))).items;
    $('#bnList', view).innerHTML =
      bnResults.map((b, i) => `<div data-i="${i}"><strong>${esc(b.ho_ten)}</strong> · ${esc(dmy(b.ngay_sinh))} · ${esc(GIOI_TINH[b.gioi_tinh] || '')}
        <div class="muted small">${esc([b.ma_dinh_danh_cong_dan, b.ma_the_bhyt, b.so_dien_thoai, b.dia_chi].filter(Boolean).join(' · '))} · ${b.so_don} đơn</div></div>`).join('') ||
      '<div class="muted">Không tìm thấy</div>';
    $('#bnList', view).classList.remove('hidden');
  }, 250));
  $('#bnList', view).addEventListener('click', (e) => {
    const el = e.target.closest('[data-i]');
    if (!el) return;
    fillBn(bnResults[Number(el.dataset.i)]);
    $('#bnList', view).classList.add('hidden');
    $('#bnSearch', view).value = '';
  });
  view.addEventListener('click', (e) => !e.target.closest('.suggest') && $('#bnList', view)?.classList.add('hidden'));

  // ---- Lưu / gửi ----
  const collect = () => {
    const o = Object.fromEntries(new FormData(form));
    o.chan_doan = getRows('cd');
    o.thuoc = getRows('thuoc');
    o.dot_dung = o.loai_don_thuoc === 'c' ? [] : getRows('dot');
    if (o.loai_don_thuoc !== 'c') o.hinh_thuc_dieu_tri = '';
    if (!editingId && thayTheId) o.thay_the_id = thayTheId;
    return o;
  };
  const showValidation = (r) => {
    $('#fMsg', view).innerHTML =
      alertBox('error', r.errors?.length ? 'Đơn chưa đủ điều kiện gửi:' : '', r.errors || []) +
      alertBox('warn', r.warnings?.length ? 'Lưu ý:' : '', r.warnings || []);
  };
  async function save() {
    const b = collect();
    const r = editingId ? await api('/api/don-thuoc/' + editingId, { method: 'PUT', body: b }) : await api('/api/don-thuoc', { method: 'POST', body: b });
    if (!editingId) history.replaceState(null, '', `#/don-thuoc/${r.don.id}/sua`);
    editingId = r.don.id;
    setTieuDe(r.don.ma_don_thuoc);
    return r;
  }
  const btns = () => $$('.sticky-actions button', view);
  const busy = (fn) => async () => {
    btns().forEach((b) => (b.disabled = true));
    try {
      await fn();
    } catch (e) {
      $('#fMsg', view).innerHTML = alertBox('error', 'Không thực hiện được', e instanceof ApiError ? e.errors : [e.message]);
      window.scrollTo(0, 0);
    } finally {
      btns().forEach((b) => (b.disabled = false));
    }
  };
  if (laMau)
    $('#btnSaveMau', view).onclick = busy(async () => {
      await api('/api/don-mau' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: collect() });
      toast('Đã lưu đơn mẫu');
      location.hash = '#/don-mau';
    });
  else ganNutDon();

  // ---- Đơn mẫu ----
  const coDuLieu = (r, boQua = []) => Object.entries(r).some(([k, v]) => !boQua.includes(k) && v !== '');
  /** Chỉ thay chẩn đoán, thuốc, dặn dò; thông tin bệnh nhân giữ nguyên. */
  function dungMau({ mau, canh_bao }, kieu) {
    const el = form.elements;
    const boQua = [];
    if (kieu === 'THEM') {
      if (mau.loai_don_thuoc !== el.loai_don_thuoc.value)
        return toast(`Đơn mẫu “${mau.ten}” khác loại với đơn đang kê nên không thêm chung được. Hãy kê đơn riêng.`, 'error', 7000);
      const cd = getRows('cd').filter((r) => coDuLieu(r));
      const th = getRows('thuoc').filter((r) => coDuLieu(r));
      const trung = (a, b) => (a.ma_noi_bo && b.ma_noi_bo ? a.ma_noi_bo === b.ma_noi_bo : a.ten_thuoc.trim().toLowerCase() === (b.ten_thuoc || '').trim().toLowerCase());
      setRows('cd', [...cd, ...mau.chan_doan.filter((m) => !cd.some((c) => c.ma_chan_doan === m.ma_chan_doan))]);
      setRows('thuoc', [...th, ...mau.thuoc.filter((m) => !th.some((t) => trung(t, m)) || !boQua.push(m.ten_thuoc))]);
      for (const k of ['loi_dan', 'luu_y', 'ngay_tai_kham', 'hinh_thuc_dieu_tri']) if (!el[k].value) el[k].value = mau[k] ?? '';
    } else {
      for (const k of ['loai_don_thuoc', 'hinh_thuc_dieu_tri', 'loi_dan', 'luu_y', 'ngay_tai_kham']) el[k].value = mau[k] ?? '';
      setRows('cd', mau.chan_doan);
      setRows('thuoc', mau.thuoc);
      body('dot').innerHTML = '';
      mau.dot_dung.forEach((r) => addRow('dot', r));
    }
    capNhatLoai();
    const bn = [$('#tuoi', form).textContent, el.can_nang.value && el.can_nang.value + ' kg'].filter(Boolean).join(', ');
    $('#fMsg', view).innerHTML = alertBox('warn', `Đã ${kieu === 'THEM' ? 'thêm' : 'nạp'} đơn mẫu “${mau.ten}”. Kiểm tra lại trước khi gửi:`, [
      ...(mau.ghi_chu ? [`Ghi chú của mẫu: ${mau.ghi_chu}`] : []),
      `Chẩn đoán, liều, số lượng, số ngày và cách dùng phải đúng với bệnh nhân này${bn ? ` (${bn})` : ''}; hỏi dị ứng và thuốc đang dùng.`,
      ...(boQua.length ? [`Không thêm vì đơn đã có: ${boQua.join(', ')}`] : []),
      ...canh_bao,
    ]);
    window.scrollTo(0, 0);
  }
  if (!laMau) {
    $('#btnLuuMau', view).onclick = () => {
      if (!getRows('thuoc').some((r) => r.ten_thuoc.trim())) return toast('Nhập ít nhất một thuốc trước khi lưu thành đơn mẫu', 'warn');
      luuThanhMau(collect());
    };
    $('#btnChonMau', view).onclick = safe(() => chonMau(async (r, kieu) => {
      const daCo = getRows('thuoc').some((x) => coDuLieu(x)) || getRows('cd').some((x) => coDuLieu(x));
      if (kieu === 'THAY' && daCo && !(await confirmDlg('Chẩn đoán, thuốc và dặn dò đang nhập sẽ được thay bằng đơn mẫu. Thông tin bệnh nhân giữ nguyên.', { ok: 'Thay bằng mẫu' }))) return;
      dungMau(r, kieu);
    }));
  }

  function ganNutDon() {
  $('#btnSave', view).onclick = busy(async () => {
    const r = await save();
    showValidation(r);
    toast(`Đã lưu nháp ${r.don.ma_don_thuoc}`);
    baoDonThayDoi();
  });
  $('#btnSaveSend', view).onclick = busy(async () => {
    const r = await save();
    if (r.errors.length) {
      showValidation(r);
      window.scrollTo(0, 0);
      return toast('Đã lưu nháp nhưng đơn chưa đủ điều kiện gửi', 'warn');
    }
    try {
      const g = await guiDon(r.don.id);
      toast(`${g.message}: ${g.don.ma_don_thuoc}`);
      baoDonThayDoi();
      location.hash = `#/don-thuoc/${r.don.id}`;
    } catch (e) {
      baoDonThayDoi();
      $('#fMsg', view).innerHTML = alertBox('error', 'Không gửi được đơn — đơn đã được lưu, xem lỗi rồi gửi lại:', e.errors || [e.message]);
      window.scrollTo(0, 0);
    }
  });
  $('#btnPreview', view).onclick = busy(async () => {
    const r = await save();
    const p = await api(`/api/don-thuoc/${r.don.id}/payload`);
    modal('Dữ liệu sẽ gửi lên /api/v1/gui-don-thuoc', alertBox('error', p.errors.length ? 'Chưa đủ điều kiện gửi:' : '', p.errors) +
      (['PFX', 'TU_XA'].includes(kySo.phuong_thuc) ? alertBox('info', 'Trường signature sẽ được thêm khi ký số lúc gửi.') : '') + json(p.payload), { wide: true });
  });
  }

  // ---- Nạp dữ liệu ----
  function setTieuDe(ma) {
    if (laMau) {
      $('#fTitle', view).textContent = id ? 'Sửa đơn mẫu' : 'Tạo đơn mẫu';
      $('#fBack', view).href = '#/don-mau';
      return setCrumbs([['Đơn mẫu', '#/don-mau'], [id ? 'Sửa' : 'Tạo mới']]);
    }
    $('#fTitle', view).textContent = editingId ? 'Sửa đơn thuốc' : 'Kê đơn mới';
    $('#fMa', view).textContent = ma || '';
    $('#fBack', view).href = editingId ? `#/don-thuoc/${editingId}` : '#/don-thuoc';
    setCrumbs(editingId ? [['Đơn thuốc', '#/don-thuoc'], [ma, `#/don-thuoc/${editingId}`], ['Sửa']] : [['Đơn thuốc', '#/don-thuoc'], ['Kê đơn mới']]);
  }
  const ht = await api('/api/dm/hinh-thuc-dieu-tri?limit=100');
  $('#htdt', form).innerHTML = '<option value="">— Chọn —</option>' + ht.map((x) => `<option value="${x.ma}">${x.ma} · ${esc(x.ten)}</option>`).join('');

  let d = { chan_doan: [], thuoc: [], dot_dung: [], loai_don_thuoc: 'c', gioi_tinh: 2 };
  if (laMau) {
    if (id) {
      const r = await layMau(id);
      d = r.mau;
      $('#fMsg', view).innerHTML = alertBox('warn', r.canh_bao.length ? 'Danh mục thuốc đã thay đổi so với lúc lưu mẫu:' : '', r.canh_bao);
    }
  } else if (id) {
    const r = await api('/api/don-thuoc/' + id);
    if (!['NHAP', 'LOI'].includes(r.don.trang_thai)) return (location.hash = `#/don-thuoc/${id}`);
    d = r.don;
    showValidation(r);
  } else if (!state.me.co_so.ma_bhyt) {
    $('#fMsg', view).innerHTML = alertBox('warn', 'Cơ sở chưa cấu hình mã BHYT (5 ký tự) nên chưa sinh được mã đơn. Liên hệ quản trị cơ sở.');
  }
  const cuId = Number(hashQuery().thay_the);
  if (!id && cuId) {
    // Kê đơn mới thay thế đơn đã gửi: chép nội dung, sinh mã đơn mới khi lưu
    const cu = (await api('/api/don-thuoc/' + cuId)).don;
    thayTheId = cuId;
    d = { ...cu, ma_don_thuoc: null, signature: null };
    $('#fMsg', view).insertAdjacentHTML('beforeend', alertBox('info', `Đơn mới thay thế đơn ${cu.ma_don_thuoc}. Sửa nội dung rồi lưu và gửi; đơn cũ vẫn còn trên hệ thống quốc gia vì API không có chức năng hủy.`));
  }
  setTieuDe(d.ma_don_thuoc);
  for (const el of form.elements) if (el.name && el.name in d && el.name !== 'benh_nhan_id') el.value = d[el.name] ?? '';
  form.elements.benh_nhan_id.value = d.benh_nhan_id ?? '';
  setRows('cd', d.chan_doan);
  setRows('thuoc', d.thuoc);
  body('dot').innerHTML = '';
  d.dot_dung.forEach((r) => addRow('dot', r));
  capNhatLoai();
  capNhatTuoi();

  const bnId = hashQuery().benh_nhan_id;
  if (!id && bnId) fillBn(await api('/api/benh-nhan/' + bnId));
  const mauId = Number(hashQuery().mau);
  if (!laMau && !id && mauId) dungMau(await layMau(mauId), 'THAY');
}
