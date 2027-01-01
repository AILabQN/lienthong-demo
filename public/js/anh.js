// Xử lý ảnh logo / chữ ký ngay trên trình duyệt: thu nhỏ, tách nền, cắt viền thừa, xuất PNG.

/**
 * Làm trong suốt màu nền, lấy màu ở 4 góc ảnh làm nền. Sửa trực tiếp mảng RGBA.
 * Nền có màu (vd logo nền xanh): so theo sắc độ nên bỏ được cả vùng bóng đậm nhạt cùng màu.
 * Nền trắng/xám (vd ảnh chụp chữ ký): so theo độ sáng, chịu được nền giấy không đều.
 */
export function tachNen(px, w, h) {
  // Lùi vào 2% để tránh đường viền mảnh quanh ảnh
  const lx = Math.round(w * 0.02), ly = Math.round(h * 0.02);
  const trong = [[lx, ly], [w - 1 - lx, ly], [lx, h - 1 - ly], [w - 1 - lx, h - 1 - ly]].map(([x, y]) => [0, 1, 2].map((k) => px[(y * w + x) * 4 + k]));
  const giua = (ds, k) => ds.map((c) => c[k]).sort((a, b) => a - b)[1];
  const nen = [0, 1, 2].map((k) => giua(trong, k));
  const max = Math.max(...nen), min = Math.min(...nen);
  const coMau = max - min > 60;
  const dai = Math.hypot(...nen) || 1;
  const kep = (v) => Math.max(0, Math.min(1, v));
  for (let i = 0; i < px.length; i += 4) {
    const c = [px[i], px[i + 1], px[i + 2]];
    let a;
    if (coMau) {
      // Phần vuông góc với màu nền trong không gian RGB: cùng sắc thì ~0 dù sáng hay tối
      const t = (c[0] * nen[0] + c[1] * nen[1] + c[2] * nen[2]) / dai;
      const lech = Math.sqrt(Math.max(0, c[0] ** 2 + c[1] ** 2 + c[2] ** 2 - t * t));
      a = kep((lech - 60) / 60);
    } else {
      const s = (v) => 0.3 * v[0] + 0.59 * v[1] + 0.11 * v[2];
      const mau = Math.max(...c) - Math.min(...c) - (max - min);
      a = Math.max(kep((Math.abs(s(c) - s(nen)) - 35) / 45), kep((mau - 35) / 45));
    }
    const x = (i / 4) % w, y = Math.floor(i / 4 / w);
    if (x < lx || x >= w - lx || y < ly || y >= h - ly) a = 0; // bỏ khung viền mảnh sát mép ảnh
    px[i + 3] = Math.round(px[i + 3] * a);
  }
}

/** Khung chứa phần không trong suốt: [x, y, rộng, cao]; null nếu trống. */
export function khungNoiDung(px, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 40) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

/** Thêm viền sẫm quanh hình đã tách nền, để logo màu nhạt (vàng, trắng) vẫn rõ trên giấy trắng. */
function themVien(c) {
  const r = Math.max(1, Math.round(Math.max(c.width, c.height) / 110));
  const bong = document.createElement('canvas');
  bong.width = c.width + 2 * r;
  bong.height = c.height + 2 * r;
  const g = bong.getContext('2d');
  g.drawImage(c, r, r);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#3a3a3a';
  g.fillRect(0, 0, bong.width, bong.height);
  const kq = document.createElement('canvas');
  kq.width = bong.width;
  kq.height = bong.height;
  const k = kq.getContext('2d');
  for (let i = 0; i < 16; i++) k.drawImage(bong, r * Math.cos((i * Math.PI) / 8), r * Math.sin((i * Math.PI) / 8));
  k.drawImage(c, r, r);
  return kq;
}

/** Đọc file ảnh → data URL PNG, cạnh dài tối đa `max` điểm ảnh. */
export async function docAnh(file, { max = 500, boNen = false, vien = false } = {}) {
  let bm;
  try {
    bm = await createImageBitmap(file);
  } catch {
    throw new Error('Không đọc được ảnh. Hãy dùng file JPG hoặc PNG.');
  }
  const ve = (nguon, sx, sy, sw, sh) => {
    const k = Math.min(1, max / Math.max(sw, sh));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * k));
    c.height = Math.max(1, Math.round(sh * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(nguon, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c;
  };
  let c = ve(bm, 0, 0, bm.width, bm.height);
  if (boNen) {
    const g = c.getContext('2d');
    const d = g.getImageData(0, 0, c.width, c.height);
    tachNen(d.data, c.width, c.height);
    const k = khungNoiDung(d.data, c.width, c.height);
    if (!k) throw new Error('Tách nền xong không còn hình. Hãy bỏ chọn tách nền.');
    g.putImageData(d, 0, 0);
    c = ve(c, ...k);
    if (vien) c = themVien(c);
  }
  return c.toDataURL('image/png');
}
