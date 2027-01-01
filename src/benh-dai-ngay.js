// Phụ lục VII Thông tư 26/2025/TT-BYT: bệnh được kê đơn ngoại trú trên 30 ngày (tối đa 90 ngày).
// Trích tự động từ văn bản Thông tư. Mã 3 ký tự bao gồm mọi mã con (I10 → I10.x).
// Lưu ý: Phụ lục có mục không ghi mã ICD (Neuroblastomas 6.26, Nôn chu kỳ 10.6) nên kết quả chỉ dùng để CẢNH BÁO.
const MA = new Set([
  'B18.1 C34 C50 C73 C96.6 D56 D57 D58 D59 D60 D61 D66 D67 D69.0',
  'D73.1 D75.2 D76.2 D86 D89.2 E03 E05 E20.8 E21 E22 E23.0 E24 E25 E26',
  'E27 E30.1 E31 E35.1 E72.2 E74.0 E80.5 E83.0 E83.1 E85 E87.6 E89.0 F00 F01',
  'F02 F03 F04 F06 F07 F10 F20 F21 F22 F25 F31 F32 F33 F34',
  'F40 F41 F42 F43.1 F43.2 F45 F60 F61 F62 F68 G04 G09 G12 G13',
  'G20 G21 G24 G30 G35 G36.0 G37.3 G40 G50.0 G51.3 G53.0 G54 G61 G70',
  'G71 G72 G80 H04.1 H16 H20 H21 H30 H33.4 H34.8 H35 H40 H44.1 H44.5',
  'H46 I10 I20 I21 I22 I23 I25 I31.1 I42 I69 I74 I80 I81 I82.0',
  'J17.2 J45 J84 K21.0 K25 K26 K59.0 K71.0 K74.3 K75.4 K76.0 K76.6 K76.9 K80',
  'K83.5 K86.2 L10 L12 L13.0 L14 L20 L26 L30 L40 L41 L44.0 L50 L52',
  'L88 L98.4 M00 M02.8 M02.9 M03 M05 M06 M07.3 M08 M09 M10 M11 M13',
  'M15 M16 M17 M18 M19 M24 M30 M31 M32 M33 M34 M35 M36 M43',
  'M45 M47 M49 M50 M51 M53 M54 M60 M61 M65 M75 M79.3 M79.7 M80',
  'M81 M82 M83 M84.1 M84.4 M85.0 M86 M87.0 M88 M89.0 M90.7 M95 N01 N02',
  'N03 N04 N06 N07 N08 N13 N18 N20 N25 N92.2 P05.1 Q03 Q25.7 Q26',
  'Q44.2 Q44.4 Q44.5 Q44.6 Q44.7 Q85.0 Q87.1 Q90 Q91 R16.0 R18 R77.0 S35.3 T26.2',
  'T95 Z21 Z69.64 Z69.65 Z94',
].join(' ').split(' '));

const KHOANG = [
  [/^B2[0-4]/], // HIV/AIDS
  [/^E1[0-4]/, /^E1[0-4]\.[01]/], // Đái tháo đường, trừ .0 và .1
  [/^F(7\d|8\d|9[0-8])/],
  [/^F11\.[2-9]/],
  [/^F19\.[2-8]/],
];

function duocKeDaiNgay(ma) {
  const m = String(ma || '').trim().toUpperCase();
  if (!m) return false;
  if (KHOANG.some(([co, tru]) => co.test(m) && !(tru && tru.test(m)))) return true;
  for (let n = m.length; n >= 3; n--) if (MA.has(m.slice(0, n))) return true;
  return false;
}

module.exports = { duocKeDaiNgay };
