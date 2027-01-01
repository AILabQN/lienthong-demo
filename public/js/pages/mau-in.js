import { $, api, esc, setCrumbs, alertBox, toast, isBacSi, homNay, ApiError } from '../core.js';
import { dungDon, gopMau } from '../in-don-mau.js';
import { docAnh } from '../anh.js';

/** Đơn minh họa cho khung xem trước, không lấy dữ liệu bệnh nhân thật. */
const donMau = (r, loai) => ({
  ma_don_thuoc: '00000abc1234-' + loai, loai_don_thuoc: loai, ho_ten_benh_nhan: 'Nguyễn Văn Mẫu', ngay_sinh_benh_nhan: '1990-05-17', gioi_tinh: 2, can_nang: 60,
  ma_dinh_danh_cong_dan: '000000000000', dia_chi: 'Số 1, đường Mẫu, xã Mẫu', so_dien_thoai_nguoi_kham_benh: '0900000000',
  ngay_gio_ke_don: homNay() + ' 08:30:00', ngay_tai_kham: 7, loi_dan: 'Uống thuốc sau khi ăn.',
  chan_doan: [{ ma_chan_doan: 'K04.0', ten_chan_doan: 'Viêm tủy răng' }], dot_dung: [],
  thuoc: [
    { ten_thuoc: 'Thuốc mẫu A', biet_duoc: 'Amoxicilin', ham_luong: '500mg', don_vi_tinh: 'Viên', so_luong: 15, so_ngay: 5, cach_dung: 'Uống sáng 1 viên, trưa 1 viên, tối 1 viên' },
    { ten_thuoc: 'Thuốc mẫu B', biet_duoc: 'Paracetamol', ham_luong: '500mg', don_vi_tinh: 'Viên', so_luong: 6, so_ngay: 3, cach_dung: 'Uống khi đau, cách nhau ít nhất 6 giờ' },
  ],
  co_so: r.tt_co_so, bac_si: r.tt_bac_si || { ho_ten: 'Họ tên bác sĩ' },
  ky_so_luc: homNay() + ' 08:31:00', ky_so_nguoi: r.tt_bac_si?.ho_ten || 'Họ tên bác sĩ', ky_so_to_chuc: 'Tổ chức cấp chứng thư', ky_so_serial: '0000MAU',
});

export default async function trangMauIn(view) {
  setCrumbs([[isBacSi() ? 'Cá nhân' : 'Hệ thống'], ['Mẫu in đơn']]);
  const bs = isBacSi();
  let r = await api('/api/mau-in');
  const biKhoa = bs && gopMau(r.co_so).cho_bac_si !== '1';
  const cua = () => (bs ? r.bac_si : r.co_so);
  const anhMoi = {}; // logo, chu_ky: chỉ có khi người dùng đổi
  const keThua = bs ? '<option value="">Theo cơ sở</option>' : '';
  const o = (c, ten, nhan, goiY = '') => `<div class="${c}"><label>${nhan}</label><input name="${ten}" maxlength="200" placeholder="${esc(goiY)}"></div>`;
  const chon = (c, ten, nhan, ds) => `<div class="${c}"><label>${nhan}</label><select name="${ten}">${keThua}${ds.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>`;
  const anh = (ten, nhan, goiY) => `<div class="c12" data-anh="${ten}"><label>${nhan}</label><div class="row"><span class="khung-anh"></span>
    <input type="file" accept="image/png,image/jpeg" style="width:auto;flex:1;min-width:180px"><button type="button" class="sm danger" data-xoa>Xóa ảnh</button></div>
    <label class="check" style="margin-top:6px"><input type="checkbox" data-nen checked> Tách nền (bỏ màu nền quanh hình)</label>${ten === 'logo' ? '<label class="check" style="margin-top:4px"><input type="checkbox" data-vien> Thêm viền sẫm (cho logo màu nhạt như vàng, trắng)</label>' : ''}<div class="hint">${goiY}</div></div>`;
  const cs = bs ? gopMau(r.co_so) : {};
  const tt = r.tt_co_so;

  view.innerHTML = `
  <div class="page-head"><div><h1>Mẫu in đơn thuốc</h1><div class="sub">${bs ? 'Phần riêng của bạn. Ô để trống thì dùng theo mẫu của cơ sở.' : 'Mẫu chung của cơ sở. Ô để trống thì lấy từ trang Cơ sở KCB.'}</div></div></div>
  <div id="msg">${biKhoa ? alertBox('info', 'Cơ sở dùng chung một mẫu. Bạn chỉ cần khai chuyên khoa và ảnh chữ ký.') : ''}</div>
  <div class="cols-mau"><form id="f">
    ${bs ? `<div class="card"><div class="card-head"><h2>Bác sĩ</h2></div><div class="card-body grid">
      ${o('c12', 'chuyen_khoa', 'Dòng chuyên khoa (dưới tên bác sĩ)', 'VD: Chuyên Khoa Răng Hàm Mặt')}
      ${anh('chu_ky', 'Ảnh chữ ký tay', 'Ký bằng bút đậm trên giấy trắng rồi chụp thẳng. Đây chỉ là hình in trên giấy, không thay cho chữ ký số.')}
    </div></div>` : ''}
    <div class="card ${biKhoa ? 'hidden' : ''}"><div class="card-head"><h2>Đầu đơn</h2></div><div class="card-body grid">
      ${anh('logo', 'Logo', 'JPG hoặc PNG.' + (bs ? ' Không chọn thì dùng logo của cơ sở.' : ''))}
      ${o('c12', 'dong_tren', 'Dòng trên', cs.dong_tren || tt.don_vi_chu_quan || 'VD: PHÒNG KHÁM RĂNG HÀM MẶT')}
      ${o('c12', 'ten_lon', 'Tên lớn', cs.ten_lon || tt.ten || '')}
      ${o('c6', 'dong_duoi', 'Dòng dưới tên', cs.dong_duoi || 'VD: Chuyên khoa: Cấp I')}
      ${o('c6', 'giay_phep', 'Giấy phép số', cs.giay_phep || '')}
      ${o('c8', 'dia_chi', 'Địa chỉ', cs.dia_chi || tt.dia_chi || '').replace('maxlength="200"', 'maxlength="500"')}
      ${o('c4', 'dien_thoai', 'Điện thoại', cs.dien_thoai || tt.so_dien_thoai || '').replace('maxlength="200"', 'maxlength="100"')}
    </div></div>
    <div class="card ${biKhoa ? 'hidden' : ''}"><div class="card-head"><h2>Kiểu in</h2></div><div class="card-body grid">
      ${chon('c6', 'mau', 'Bố cục', [['PHONG_KHAM', 'Toa phòng khám'], ['THONG_TU', 'Mẫu Thông tư 26/2025']])}
      ${chon('c6', 'kho', 'Khổ giấy', [['A5', 'A5 dọc'], ['A4', 'A4 dọc']])}
      <div class="c6"><label>Màu tên, tiêu đề</label><input type="color" name="mau_chinh"></div>
      <div class="c6"><label>Màu chữ in sẵn</label><input type="color" name="mau_phu"></div>
      <div class="c12"><button type="button" class="sm" id="mauGoc">${bs ? 'Dùng màu của cơ sở' : 'Về màu mặc định'}</button></div>
      ${chon('c6', 'hien_chu_ky', 'In ảnh chữ ký tay', [['KHI_KY_SO', 'Chỉ khi đơn đã ký số'], ['LUON', 'Luôn in'], ['KHONG', 'Không in']])}
      ${chon('c6', 'hien_ky_so', 'In thông tin ký số', [['1', 'Có, khi đơn đã ký số'], ['0', 'Không']])}
      ${bs ? '' : chon('c12', 'cho_bac_si', 'Bác sĩ tự đặt đầu đơn, logo, màu riêng', [['1', 'Cho phép'], ['0', 'Không, dùng chung mẫu cơ sở']])}
      <div class="c12 hint">Đơn gây nghiện (n) và hướng thần (h) luôn in theo mẫu riêng của Thông tư, có kèm logo.</div>
    </div></div>
    <button class="primary">Lưu mẫu in</button>
  </form>
  <div class="card xem-truoc"><div class="card-head"><h2>Xem trước</h2><div class="actions"><select id="loaiXem"><option value="c">Đơn thường</option><option value="n">Đơn gây nghiện</option></select></div></div>
    <iframe id="xem" title="Xem trước mẫu in"></iframe></div></div>`;

  const f = $('#f', view);
  const khung = $('#xem', view);
  const macDinh = () => gopMau(bs ? r.co_so : null);
  let mauDaChon; // ô màu không để trống được nên phải nhớ người dùng có đổi hay không

  const layCauHinh = () => {
    const c = Object.fromEntries([...new FormData(f)].filter(([, v]) => typeof v === 'string'));
    for (const k of ['mau_chinh', 'mau_phu']) if (!mauDaChon.has(k)) c[k] = '';
    return c;
  };
  const hienTai = () => ({ cau_hinh: layCauHinh(), logo: 'logo' in anhMoi ? anhMoi.logo : cua().logo, chu_ky: 'chu_ky' in anhMoi ? anhMoi.chu_ky : cua().chu_ky });
  function veXem() {
    const t = hienTai();
    for (const el of f.querySelectorAll('[data-anh]')) {
      const a = t[el.dataset.anh];
      $('.khung-anh', el).innerHTML = a ? `<img src="${esc(a)}" alt="">` : '<span class="muted small">Chưa có</span>';
      $('[data-xoa]', el).classList.toggle('hidden', !a);
    }
    const m = bs ? gopMau(r.co_so, t) : gopMau(t);
    khung.srcdoc = `<!DOCTYPE html><link rel="stylesheet" href="/css/in-don.css"><body class="${m.kho === 'A4' ? 'a4' : ''}" style="margin:0;padding:8mm;background:#fff">${dungDon(donMau(r, $('#loaiXem', view).value), m)}</body>`;
  }
  khung.onload = () => (khung.style.height = khung.contentDocument.documentElement.scrollHeight + 'px');
  function dien() {
    const c = cua().cau_hinh;
    const nen = macDinh();
    mauDaChon = new Set(['mau_chinh', 'mau_phu'].filter((k) => c[k]));
    for (const el of f.elements) if (el.name) el.value = c[el.name] ?? (el.type === 'color' || (!bs && el.tagName === 'SELECT') ? nen[el.name] : '');
    veXem();
  }
  dien();

  f.addEventListener('input', (e) => {
    if (e.target.type === 'color') mauDaChon.add(e.target.name);
    if (e.target.name) veXem();
  });
  $('#loaiXem', view).onchange = veXem;
  $('#mauGoc', view).onclick = () => {
    mauDaChon.clear();
    for (const k of ['mau_chinh', 'mau_phu']) f.elements[k].value = macDinh()[k];
    veXem();
  };
  for (const el of f.querySelectorAll('[data-anh]')) {
    const ten = el.dataset.anh;
    const file = $('input[type=file]', el);
    const doc = async () => {
      if (!file.files[0]) return;
      try {
        anhMoi[ten] = await docAnh(file.files[0], { boNen: $('[data-nen]', el).checked, vien: !!$('[data-vien]', el)?.checked });
        veXem();
      } catch (e) {
        toast(e.message, 'error');
      }
    };
    file.onchange = doc;
    for (const c of el.querySelectorAll('input[type=checkbox]')) c.onchange = doc;
    $('[data-xoa]', el).onclick = () => {
      anhMoi[ten] = null;
      file.value = '';
      veXem();
    };
  }
  f.onsubmit = async (e) => {
    e.preventDefault();
    try {
      r = await api('/api/mau-in', { method: 'PUT', body: { cau_hinh: layCauHinh(), ...anhMoi } });
      for (const k of Object.keys(anhMoi)) delete anhMoi[k];
      for (const el of f.querySelectorAll('input[type=file]')) el.value = '';
      $('#msg', view).innerHTML = '';
      dien();
      toast('Đã lưu mẫu in');
    } catch (err) {
      $('#msg', view).innerHTML = alertBox('error', 'Không lưu được', err instanceof ApiError ? err.errors : [err.message]);
      window.scrollTo(0, 0);
    }
  };
}
