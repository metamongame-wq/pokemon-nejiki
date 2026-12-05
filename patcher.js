// BPS パッチをブラウザの中だけで当てる（ファイルはどこにも送らない）
(function (root) {
  const TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    TABLE[n] = c >>> 0;
  }
  function crc32(buf, end) {
    let c = 0xffffffff;
    const n = end === undefined ? buf.length : end;
    for (let i = 0; i < n; i++) c = TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function u32(b, p) {
    return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0;
  }
  function info(patch) {
    const n = patch.length;
    return { source: u32(patch, n - 12), target: u32(patch, n - 8), patch: u32(patch, n - 4) };
  }
  function apply(patch, source) {
    if (String.fromCharCode(patch[0], patch[1], patch[2], patch[3]) !== "BPS1")
      throw new Error("BPSパッチではありません");
    const f = info(patch);
    if (crc32(patch, patch.length - 4) !== f.patch) throw new Error("パッチが壊れています");
    if (crc32(source) !== f.source) throw new Error("SOURCE");
    let p = 4;
    function num() {
      let data = 0, shift = 1;
      for (;;) {
        const x = patch[p++];
        data += (x & 0x7f) * shift;
        if (x & 0x80) return data;
        shift *= 128;
        data += shift;
      }
    }
    num(); // 元のサイズ
    const target = new Uint8Array(num());
    const meta = num(); p += meta; // メタデータ
    const end = patch.length - 12;
    let out = 0, srcRel = 0, tgtRel = 0;
    while (p < end) {
      const d = num();
      const cmd = d % 4, len = Math.floor(d / 4) + 1;
      if (cmd === 0) {
        target.set(source.subarray(out, out + len), out); out += len;
      } else if (cmd === 1) {
        target.set(patch.subarray(p, p + len), out); p += len; out += len;
      } else {
        const o = num();
        const delta = (o % 2 ? -1 : 1) * Math.floor(o / 2);
        if (cmd === 2) {
          srcRel += delta;
          target.set(source.subarray(srcRel, srcRel + len), out); srcRel += len; out += len;
        } else {
          tgtRel += delta;
          for (let i = 0; i < len; i++) target[out++] = target[tgtRel++];
        }
      }
    }
    if (crc32(target) !== f.target) throw new Error("できたROMの確認値が合いません");
    return target;
  }
  root.Bps = { crc32, info, apply };
})(typeof window !== "undefined" ? window : globalThis);
