// Mã vạch Code 128 dạng SVG. Hàm thuần, không dùng DOM.
const MAU = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 ' +
  '212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
  '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 ' +
  '214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112').split(' ');
const BAT_DAU_B = 104, BAT_DAU_C = 105, SANG_B = 100, KET_THUC = 106;

/** Dãy số ở đầu (từ 4 chữ số) dùng bộ C, mỗi ký hiệu 2 chữ số, nên mã vạch ngắn hơn; phần còn lại dùng bộ B. */
export function maHoa128(s) {
  if (!/^[\x20-\x7e]+$/.test(s || '')) return null;
  const so = /^(?:\d\d){2,}/.exec(s)?.[0] || '';
  const ma = so ? [BAT_DAU_C, ...so.match(/\d\d/g).map(Number)] : [BAT_DAU_B];
  const con = s.slice(so.length);
  if (so && con) ma.push(SANG_B);
  for (const c of con) ma.push(c.charCodeAt(0) - 32);
  ma.push(ma.reduce((t, v, i) => t + v * (i || 1), 0) % 103, KET_THUC);
  return ma;
}

/** SVG mã vạch, vạch nhỏ nhất rộng 0,26 mm để máy in văn phòng in rõ. */
export function maVachSvg(s, { cao = 8, vach = 0.26 } = {}) {
  const ma = maHoa128(s);
  if (!ma) return '';
  let x = 0;
  let d = '';
  for (const k of ma) [...MAU[k]].forEach((w, i) => {
    if (i % 2 === 0) d += `M${x} 0h${w}v1h-${w}z`;
    x += Number(w);
  });
  return `<svg class="mavach" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x} 1" preserveAspectRatio="none" shape-rendering="crispEdges" style="width:${(x * vach).toFixed(2)}mm;height:${cao}mm"><path d="${d}"/></svg>`;
}
