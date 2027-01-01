import { homNay, api, esc, state, setCrumbs, dmy, dmyHm, loaiBadge, LOAI_DON, hieuLucChungThu, isBacSi, alertBox, $ } from '../core.js';

const SERIES = [
  ['da_gui', 'Đã gửi', 'var(--st-good)'],
  ['loi', 'Gửi lỗi', 'var(--st-critical)'],
  ['khac', 'Chưa gửi (nháp)', 'var(--st-neutral)'],
];

function niceMax(v) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
}
const roundTop = (x, y, w, h, r) => {
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

/** Biểu đồ cột chồng theo ngày (trạng thái), có tooltip và bảng số liệu. */
function bieuDo(el, data) {
  const rows = data.map((d) => ({ ...d, khac: d.tong - d.da_gui - d.loi }));
  const W = 720, H = 220, ml = 34, mr = 8, mt = 10, mb = 26;
  const iw = W - ml - mr, ih = H - mt - mb;
  const max = niceMax(Math.max(1, ...rows.map((r) => r.tong)));
  const y = (v) => mt + ih - (v / max) * ih;
  const step = iw / rows.length;
  const bw = Math.min(28, step * 0.6);
  let svg = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    svg += `<line class="${i ? 'grid-line' : 'baseline'}" x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}"/>`;
    svg += `<text x="${ml - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v * 10) / 10}</text>`;
  }
  rows.forEach((r, i) => {
    const x = ml + step * i + (step - bw) / 2;
    let acc = 0;
    const segs = SERIES.filter(([k]) => r[k] > 0);
    segs.forEach(([k, , color], j) => {
      const y0 = y(acc), y1 = y(acc + r[k]);
      const gap = j > 0 ? 2 : 0; // khe 2px giữa các đoạn
      const h = Math.max(0, y0 - y1 - gap);
      svg += j === segs.length - 1
        ? `<path d="${roundTop(x, y1, bw, h, 4)}" fill="${color}"/>`
        : `<rect x="${x}" y="${y1}" width="${bw}" height="${h}" fill="${color}"/>`;
      acc += r[k];
    });
    if (i % 2 === rows.length % 2 || rows.length <= 7)
      svg += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${r.ngay.slice(8, 10)}/${r.ngay.slice(5, 7)}</text>`;
    svg += `<rect class="hit" data-i="${i}" x="${ml + step * i}" y="${mt}" width="${step}" height="${ih}"/>`;
  });

  el.innerHTML = `
    <div class="legend">${SERIES.map(([, t, c]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>
    <div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Số đơn theo ngày, 14 ngày gần nhất">${svg}</svg><div class="tip hidden"></div></div>
    <details style="margin-top:8px"><summary class="small muted" style="cursor:pointer">Xem dạng bảng</summary>
      <table style="margin-top:6px"><thead><tr><th>Ngày</th><th class="num">Tổng</th><th class="num">Đã gửi</th><th class="num">Lỗi</th><th class="num">Chưa gửi</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${dmy(r.ngay)}</td><td class="num">${r.tong}</td><td class="num">${r.da_gui}</td><td class="num">${r.loi}</td><td class="num">${r.khac}</td></tr>`).join('')}</tbody></table>
    </details>`;

  const chart = $('.chart', el);
  const tip = $('.tip', el);
  chart.addEventListener('mousemove', (e) => {
    const i = e.target.dataset?.i;
    if (i === undefined) return tip.classList.add('hidden');
    const r = rows[i];
    tip.innerHTML = `<b>${dmy(r.ngay)} · ${r.tong} đơn</b>${SERIES.map(([k, t, c]) => `<div><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${c};margin-right:6px"></i>${t}: ${r[k]}</div>`).join('')}`;
    tip.classList.remove('hidden');
    const box = chart.getBoundingClientRect();
    let left = e.clientX - box.left + 12;
    if (left + tip.offsetWidth > box.width) left -= tip.offsetWidth + 24;
    tip.style.left = left + 'px';
    tip.style.top = Math.max(0, e.clientY - box.top - 40) + 'px';
  });
  chart.addEventListener('mouseleave', () => tip.classList.add('hidden'));
}

export default async function tongQuan(view) {
  setCrumbs([['Tổng quan']]);
  const bs = isBacSi();
  const tuXa = state.me.ky_so.phuong_thuc === 'TU_XA';
  const [tk, chungThu, cfg] = await Promise.all([
    api('/api/thong-ke'),
    !bs ? null : tuXa ? api('/api/ky-so/tu-xa/tai-khoan').then((r) => ({ hien_tai: r.tai_khoan })) : api('/api/ky-so/chung-thu'),
    api('/api/ky-so/cau-hinh'),
  ]);
  const dungChungThu = bs && (tuXa || cfg.phuong_thuc === 'PFX');

  // Cảnh báo cấu hình
  const canhBao = [];
  if (!state.me.co_so.ma_bhyt) canhBao.push(bs ? 'Cơ sở chưa cấu hình mã BHYT nên chưa sinh được mã đơn. Liên hệ quản trị.' : 'Chưa cấu hình mã BHYT cơ sở (5 ký tự) — bác sĩ chưa kê đơn được. Vào Cơ sở KCB để cấu hình.');
  if (dungChungThu) {
    const hl = hieuLucChungThu(chungThu.hien_tai?.hieu_luc_den);
    if (hl === 'CHUA_CAI') canhBao.push(`Cơ sở dùng ký số bằng chứng thư nhưng bạn chưa khai báo chứng thư (menu Chữ ký số).${cfg.bat_buoc ? ' Đơn sẽ không gửi được.' : ''}`);
    if (hl === 'HET_HAN') canhBao.push('Chứng thư số của bạn đã hết hạn.');
    if (hl === 'SAP_HET') canhBao.push(`Chứng thư số sẽ hết hạn ngày ${dmy(chungThu.hien_tai.hieu_luc_den)}.`);
  }

  const stat = (k, v, href, bad) => `<a class="stat ${bad && v ? 'bad' : ''}" href="${href}"><div class="v">${v}</div><div class="k">${k}</div></a>`;
  view.innerHTML = `
    <div class="page-head"><div><h1>Tổng quan</h1><div class="sub">${bs ? 'Đơn thuốc do bạn kê' : 'Toàn bộ đơn thuốc của cơ sở'}</div></div>
      <div class="actions">${bs ? '<a class="btn" href="#/import">⇪ Import Excel</a><a class="btn primary" href="#/ke-don">＋ Kê đơn mới</a>' : ''}</div></div>
    ${canhBao.length ? alertBox('warn', 'Cần lưu ý', canhBao) : ''}
    <div class="stats">
      ${stat('Đơn kê hôm nay', tk.hom_nay, '#/don-thuoc?tu=' + homNay())}
      ${stat('Gửi thành công hôm nay', tk.gui_hom_nay, '#/don-thuoc?trang_thai=DA_GUI')}
      ${stat('Đơn gửi lỗi — cần xử lý', tk.LOI, '#/don-thuoc?trang_thai=LOI', true)}
      ${stat('Đơn nháp chưa gửi', tk.NHAP, '#/don-thuoc?trang_thai=NHAP')}
      ${stat('Tổng đơn đã gửi', tk.DA_GUI, '#/don-thuoc?trang_thai=DA_GUI')}
      ${!bs ? stat('Bác sĩ đang hoạt động', tk.bac_si, '#/bac-si') : ''}
    </div>
    <div class="cols">
      <div>
        <div class="card"><div class="card-head"><h2>Số đơn 14 ngày gần nhất</h2></div><div class="card-body" id="chart"></div></div>
        ${!bs ? `<div class="card"><div class="card-head"><h2>Theo bác sĩ</h2><div class="actions"><a class="btn sm" href="#/bac-si">Quản lý bác sĩ</a></div></div>
          <div class="card-body flush table-wrap"><table><thead><tr><th>Bác sĩ</th><th class="num">Tổng đơn</th><th class="num">Đã gửi</th><th class="num">Lỗi</th></tr></thead><tbody>
          ${tk.theo_bac_si.map((b) => `<tr><td><a href="#/bac-si/${b.id}">${esc(b.ho_ten || b.ma_lien_thong)}</a> <span class="muted small mono">${esc(b.ma_lien_thong)}</span></td><td class="num">${b.tong}</td><td class="num">${b.da_gui || 0}</td><td class="num">${b.loi ? `<a href="#/don-thuoc?bac_si_id=${b.id}&trang_thai=LOI">${b.loi}</a>` : 0}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Chưa có bác sĩ</td></tr>'}
          </tbody></table></div></div>` : ''}
      </div>
      <div>
        <div class="card"><div class="card-head"><h2>Đơn lỗi gần đây</h2><div class="actions"><a class="btn sm" href="#/don-thuoc?trang_thai=LOI">Tất cả</a></div></div>
          <div class="card-body">${tk.loi_gan_day.length ? `<ul class="timeline">${tk.loi_gan_day.map((d) => {
            let msg = '';
            try { const p = JSON.parse(d.phan_hoi || '{}'); msg = JSON.stringify(p.danh_sach_cac_loi || p.errors || p.loi || p.canh_bao || p).slice(0, 120); } catch {}
            return `<li class="bad"><a class="t mono" href="#/don-thuoc/${d.id}">${esc(d.ma_don_thuoc)}</a> · ${esc(d.ho_ten_benh_nhan)}<div class="m">${esc(dmyHm(d.updated_at))} — ${esc(msg)}</div></li>`;
          }).join('')}</ul>` : '<p class="muted" style="margin:0">Không có đơn lỗi 👍</p>'}</div></div>
        <div class="card"><div class="card-head"><h2>Theo loại đơn</h2></div><div class="card-body flush"><table><tbody>
          ${Object.keys(LOAI_DON).map((l) => `<tr><td>${loaiBadge(l)}</td><td class="num"><a href="#/don-thuoc?loai=${l}">${tk.theo_loai.find((x) => x.loai === l)?.n || 0}</a></td></tr>`).join('')}
        </tbody></table></div></div>
        <div class="card"><div class="card-head"><h2>Ký số</h2><div class="actions"><a class="btn sm" href="${bs ? '#/chu-ky-so' : '#/cau-hinh-ky-so'}">Cấu hình</a></div></div>
          <div class="card-body small">${{ TAT: 'Cơ sở <b>không ký số</b> đơn thuốc.', PFX: 'Ký tự động bằng <b>chứng thư số (.p12/.pfx)</b> khi gửi đơn.', TU_XA: 'Bác sĩ <b>xác nhận ký trên điện thoại</b> khi gửi đơn.', THU_CONG: 'Bác sĩ <b>dán chuỗi chữ ký số</b> vào đơn.' }[cfg.phuong_thuc]}
          ${cfg.phuong_thuc !== 'TAT' ? `<br>${cfg.bat_buoc ? 'Bắt buộc ký trước khi gửi.' : 'Không bắt buộc.'}` : ''}
          ${dungChungThu ? `<br>Chứng thư của bạn: ${chungThu.hien_tai ? `${esc(chungThu.hien_tai.chu_the)} — hết hạn ${dmy(chungThu.hien_tai.hieu_luc_den)}` : '<b>chưa cài</b>'}` : ''}</div></div>
      </div>
    </div>`;
  bieuDo($('#chart', view), tk.theo_ngay);
}
