(() => {
  'use strict';
  // ODB++ import (read-only, all in the browser): board outline (profile), stack-up rows (matrix), components
  // (comp_+_top / comp_+_bot) with package bodies from eda/data. Archives: .tgz / .tar / .zip or an unpacked folder;
  // individual members may be Unix-compressed (.Z, LZW) or gzipped (.gz). Coordinates are converted to mm with the
  // origin at the top-left of the board outline and y pointing down (STRATUM placement coordinates).
  const P = window.Planner = window.Planner || {};
  const INCH = 25.4;

  // ---- Decompression ----
  async function streamDecompress(bytes, format) {
    const DS = (typeof window !== 'undefined' && window.DecompressionStream) || globalThis.DecompressionStream;
    if (!DS) throw new Error('此瀏覽器不支援解壓縮（DecompressionStream），請改用最新版 Chrome / Edge / Safari，或先把 ODB++ 解壓縮成資料夾再匯入。');
    const ds = new DS(format), writer = ds.writable.getWriter(), reader = ds.readable.getReader(), chunks = [];
    const done = (async () => { for (;;) { const r = await reader.read(); if (r.done) break; chunks.push(r.value); } })();
    writer.write(bytes); writer.close(); await done;
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0)); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
  }
  const gunzip = bytes => streamDecompress(bytes, 'gzip');
  const isGzip = b => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;
  const isLzw = b => b.length > 2 && b[0] === 0x1f && b[1] === 0x9d;

  // Unix compress (.Z) decoder, following ncompress: LSB-first codes, 9..maxbits wide, codes read in groups of
  // n_bits bytes (the stream skips to the next group boundary whenever the width grows or a CLEAR code arrives).
  function unlzw(bytes) {
    if (!isLzw(bytes)) throw new Error('不是 .Z（LZW）壓縮檔');
    const maxbits = bytes[2] & 0x1f, block = (bytes[2] & 0x80) !== 0, maxmax = 1 << maxbits;
    if (maxbits < 9 || maxbits > 16) throw new Error('不支援的 .Z 壓縮參數');
    const prefix = new Uint32Array(maxmax), suffix = new Uint8Array(maxmax), stack = new Uint8Array(maxmax);
    for (let i = 0; i < 256; i++) suffix[i] = i;
    let out = new Uint8Array(Math.max(1024, bytes.length * 4)), olen = 0;
    const push = b => { if (olen >= out.length) { const n = new Uint8Array(out.length * 2); n.set(out); out = n; } out[olen++] = b; };
    const total = (bytes.length - 3) * 8, data = bytes.subarray(3);
    let nBits = 9, maxcode = (1 << nBits) - 1, freeEnt = block ? 257 : 256, base = 0, pos = 0, oldcode = -1, finchar = 0;
    const read = () => { const p = base + pos, i = p >> 3; const v = (data[i] | (data[i + 1] << 8) | (data[i + 2] << 16)) >>> (p & 7); pos += nBits; return v & ((1 << nBits) - 1); };
    const align = () => { const g = nBits << 3; pos = ((pos - 1) + (g - ((pos - 1 + g) % g))); base += pos; pos = 0; };
    while (base + pos + nBits <= total) {
      if (freeEnt > maxcode) { align(); nBits++; maxcode = nBits === maxbits ? maxmax : (1 << nBits) - 1; continue; }
      if (base + pos + nBits > total) break;
      let code = read();
      if (oldcode === -1) { if (code >= 256) throw new Error('.Z 資料損毀'); oldcode = finchar = code; push(code); continue; }
      if (code === 256 && block) { prefix.fill(0, 0, 256); freeEnt = 256; align(); nBits = 9; maxcode = (1 << nBits) - 1; continue; }
      const incode = code; let sp = 0;
      if (code >= freeEnt) { if (code > freeEnt) throw new Error('.Z 資料損毀'); stack[sp++] = finchar; code = oldcode; }
      while (code >= 256) { stack[sp++] = suffix[code]; code = prefix[code]; }
      stack[sp++] = finchar = suffix[code];
      while (sp > 0) push(stack[--sp]);
      if (freeEnt < maxmax) { prefix[freeEnt] = oldcode; suffix[freeEnt] = finchar; freeEnt++; }
      oldcode = incode;
    }
    return out.subarray(0, olen);
  }

  // ---- Archives ----
  function untar(bytes) {
    const files = new Map(), dec = new TextDecoder('latin1'), str = (o, n) => dec.decode(bytes.subarray(o, o + n)).replace(/\0[\s\S]*$/, '');
    let off = 0, longName = null;
    while (off + 512 <= bytes.length) {
      if (bytes.subarray(off, off + 512).every(b => b === 0)) break;
      let name = str(off, 100); const size = parseInt(str(off + 124, 12).trim() || '0', 8) || 0, type = String.fromCharCode(bytes[off + 156] || 48), magic = str(off + 257, 6), prefix = magic.startsWith('ustar') ? str(off + 345, 155) : '';
      if (prefix) name = prefix + '/' + name;
      const body = bytes.subarray(off + 512, off + 512 + size);
      if (type === 'L') longName = dec.decode(body).replace(/\0[\s\S]*$/, '');
      else if (type === '0' || type === '\0' || type === '7') { files.set(longName || name, body); longName = null; }
      else longName = null;
      off += 512 + Math.ceil(size / 512) * 512;
    }
    return files;
  }
  async function unzip(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map(), dec = new TextDecoder();
    let eocd = -1; for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('ZIP 檔結構無效');
    const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP 目錄無效');
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), local = dv.getUint32(p + 42, true);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen)); p += 46 + nlen + xlen + clen;
      if (name.endsWith('/')) continue;
      const lnl = dv.getUint16(local + 26, true), lxl = dv.getUint16(local + 28, true), start = local + 30 + lnl + lxl, raw = bytes.subarray(start, start + csize);
      if (method === 0) files.set(name, raw); else if (method === 8) files.set(name, await streamDecompress(raw, 'deflate-raw')); else throw new Error(`ZIP 內的 ${name} 使用不支援的壓縮方式 (${method})`);
    }
    return files;
  }
  // bytes → Map(path → Uint8Array). Accepts .tgz/.tar.gz, .tar, .zip; a nested single .tgz inside a zip is opened too.
  async function readArchive(bytes) {
    if (isGzip(bytes)) bytes = await gunzip(bytes);
    let files;
    if (bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) files = await unzip(bytes);
    else if (bytes.length > 262 && new TextDecoder('latin1').decode(bytes.subarray(257, 262)) === 'ustar' || bytes.length >= 512) files = untar(bytes);
    else throw new Error('無法辨識的壓縮格式（請用 .tgz / .tar / .zip）');
    if (![...files.keys()].some(k => /(^|\/)matrix\/matrix(\.z|\.gz)?$/i.test(k))) {
      const inner = [...files.entries()].find(([k]) => /\.(tgz|tar\.gz|tar|zip)$/i.test(k));
      if (inner) return readArchive(inner[1]);
    }
    return files;
  }

  // ---- File access inside the job (case-insensitive, transparent .Z / .gz) ----
  function jobView(files) {
    const keys = [...files.keys()], mk = keys.find(k => /(^|\/)matrix\/matrix(\.z|\.gz)?$/i.test(k));
    if (!mk) throw new Error('找不到 ODB++ 的 matrix/matrix，請確認匯入的是 ODB++ 專案（.tgz / .zip 或資料夾）。');
    const root = mk.replace(/matrix\/matrix(\.z|\.gz)?$/i, ''), index = new Map();
    for (const k of keys) if (k.toLowerCase().startsWith(root.toLowerCase())) index.set(k.slice(root.length).toLowerCase(), k);
    const decoder = new TextDecoder('utf-8');
    const raw = async rel => { rel = rel.toLowerCase(); for (const [suffix, kind] of [['', null], ['.z', 'z'], ['.gz', 'gz']]) { const k = index.get(rel + suffix); if (!k) continue; let b = files.get(k); if (kind === 'z' || isLzw(b)) b = unlzw(b); else if (kind === 'gz' || isGzip(b)) b = await gunzip(b); return b; } return null; };
    return { root: root.replace(/\/$/, ''), list: () => [...index.keys()], exists: rel => [...['', '.z', '.gz']].some(s => index.has(rel.toLowerCase() + s)), text: async rel => { const b = await raw(rel); return b ? decoder.decode(b) : null; } };
  }

  // ---- Text parsers ----
  const lines = t => t.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const unitsOf = (t, fallback = 'INCH') => { const m = /^\s*(?:UNITS\s*=\s*|U\s+)(MM|INCH)\b/im.exec(t || ''); return m ? m[1].toUpperCase() : fallback; };
  function parseMatrix(t) {
    const out = { steps: [], layers: [] }; let cur = null, kind = null;
    for (const l of lines(t)) {
      const open = /^(STEP|LAYER)\s*\{/i.exec(l); if (open) { kind = open[1].toUpperCase(); cur = {}; continue; }
      if (l.startsWith('}')) { if (cur) (kind === 'STEP' ? out.steps : out.layers).push(cur); cur = null; continue; }
      const kv = /^([A-Z_]+)\s*=\s*(.*)$/i.exec(l); if (cur && kv) cur[kv[1].toUpperCase()] = kv[2].trim();
    }
    out.layers.sort((a, b) => Number(a.ROW) - Number(b.ROW));
    return out;
  }
  // Contours of a features file made of surfaces (profile): [{type:'I'|'H', pts:[[x,y]...]}] in file units, CAD y-up.
  function parseContours(t) {
    const contours = []; let cur = null, last = null;
    for (const l of lines(t)) {
      const f = l.split(/\s+/);
      if (f[0] === 'OB') { last = [Number(f[1]), Number(f[2])]; cur = { type: (f[3] || 'I').toUpperCase() === 'H' ? 'H' : 'I', pts: [last] }; }
      else if (f[0] === 'OS' && cur) { last = [Number(f[1]), Number(f[2])]; cur.pts.push(last); }
      else if (f[0] === 'OC' && cur) {
        const e = [Number(f[1]), Number(f[2])], c = [Number(f[3]), Number(f[4])], cw = (f[5] || 'Y').toUpperCase() === 'Y', r = Math.hypot(last[0] - c[0], last[1] - c[1]);
        let a0 = Math.atan2(last[1] - c[1], last[0] - c[0]), a1 = Math.atan2(e[1] - c[1], e[0] - c[0]);
        if (cw) { while (a1 >= a0 - 1e-12) a1 -= 2 * Math.PI; } else { while (a1 <= a0 + 1e-12) a1 += 2 * Math.PI; }
        const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 24)));
        for (let i = 1; i < n; i++) { const a = a0 + (a1 - a0) * i / n; cur.pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
        cur.pts.push(e); last = e;
      }
      else if (f[0] === 'OE' && cur) { if (cur.pts.length > 2) { const a = cur.pts[0], b = cur.pts[cur.pts.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9) cur.pts.pop(); contours.push(cur); } cur = null; }
    }
    return contours;
  }
  const polyArea = pts => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  // Attribute dictionaries (@n name / &n text) and per-record attribute lists ";0=1.2,3,5=4".
  function attrTables(t) { const names = {}, texts = {}; for (const l of lines(t)) { let m = /^@(\d+)\s+(.+)$/.exec(l); if (m) names[m[1]] = m[2].trim(); m = /^&(\d+)\s+(.+)$/.exec(l); if (m) texts[m[1]] = m[2].trim(); } return { names, texts }; }
  function recordAttrs(rest, tables) {
    const out = {}; if (!rest) return out;
    for (const item of rest.split(',')) { const [k, v] = item.split('='); const name = tables.names[k?.trim()]; if (!name) continue; out[name] = v === undefined ? true : (tables.texts[v.trim()] ?? v.trim()); }
    return out;
  }
  // Component height: exact names first (.comp_height, COMP_HEIGHT, HEIGHT, PACKAGE_HEIGHT…); never an area / layer / keep-out attribute
  // such as Allegro's `.comp_height_area`. Values outside 0–100 mm are ignored as implausible.
  const HEIGHT_EXACT = /^\.?(comp_|component_|package_|pkg_|body_|max_|place_)?height(_max)?$/i, HEIGHT_BAD = /area|lyr|layer|keep|min|offset|clear/i;
  const heightFrom = (obj, scale) => {
    const entries = Object.entries(obj || {}).filter(([k]) => /height/i.test(k) && !HEIGHT_BAD.test(k)).sort(([a], [b]) => HEIGHT_EXACT.test(b) - HEIGHT_EXACT.test(a));
    for (const [, v] of entries) { const m = /[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/.exec(String(v)), n = m ? Number(m[0]) * scale : NaN; if (Number.isFinite(n) && n > 0 && n <= 100) return n; }
    return null;
  };
  // eda/data packages: index order = pkg_ref. Body = first outline record (RC / CR / SQ / contour), else the PKG box.
  function parseEda(t) {
    if (!t) return { units: 'INCH', pkgs: [] };
    const units = unitsOf(t), tables = attrTables(t), pkgs = []; let pkg = null, inContour = null;
    const grow = (p, x0, y0, x1, y1) => { if (p.body) return; p.body = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) }; };
    for (const l of lines(t)) {
      const [head, attrs] = l.split(';'), f = head.trim().split(/\s+/);
      if (f[0] === 'PKG') { pkg = { name: f[1], box: { x0: Number(f[3]), y0: Number(f[4]), x1: Number(f[5]), y1: Number(f[6]) }, body: null, attrs: recordAttrs(attrs, tables), props: {}, pins: 0 }; pkgs.push(pkg); inContour = null; continue; }
      if (!pkg) continue;
      if (f[0] === 'PIN') { pkg.pins++; pkg.pinPhase = true; continue; }
      if (pkg.pinPhase) { if (f[0] === 'PRP') { const m = /^PRP\s+(\S+)\s+'(.*)'/.exec(l); if (m) pkg.props[m[1]] = m[2]; } continue; }
      if (f[0] === 'PRP') { const m = /^PRP\s+(\S+)\s+'(.*)'/.exec(l); if (m) pkg.props[m[1]] = m[2]; continue; }
      if (f[0] === 'RC') grow(pkg, Number(f[1]), Number(f[2]), Number(f[1]) + Number(f[3]), Number(f[2]) + Number(f[4]));
      else if (f[0] === 'CR') grow(pkg, Number(f[1]) - Number(f[3]), Number(f[2]) - Number(f[3]), Number(f[1]) + Number(f[3]), Number(f[2]) + Number(f[3]));
      else if (f[0] === 'SQ') grow(pkg, Number(f[1]) - Number(f[3]), Number(f[2]) - Number(f[3]), Number(f[1]) + Number(f[3]), Number(f[2]) + Number(f[3]));
      else if (f[0] === 'CT' && !pkg.body) inContour = { pts: [] };
      else if (inContour && (f[0] === 'OB' || f[0] === 'OS' || f[0] === 'OC')) inContour.pts.push([Number(f[1]), Number(f[2])]);
      else if (f[0] === 'CE' && inContour) { if (inContour.pts.length) { const xs = inContour.pts.map(p => p[0]), ys = inContour.pts.map(p => p[1]); grow(pkg, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)); } inContour = null; }
    }
    return { units, pkgs };
  }
  // comp_+_top / comp_+_bot components file.
  function parseComponents(t) {
    const units = unitsOf(t), tables = attrTables(t), comps = []; let cur = null;
    for (const l of lines(t)) {
      if (l.startsWith('CMP ')) { const [head, attrs] = l.split(';'), f = head.trim().split(/\s+/); cur = { pkgRef: Number(f[1]), x: Number(f[2]), y: Number(f[3]), rot: Number(f[4]) || 0, mirror: (f[5] || 'N').toUpperCase() === 'M', refdes: f[6] || '?', part: f.slice(7).join(' ') || '', attrs: recordAttrs(attrs, tables), props: {}, pins: [] }; comps.push(cur); continue; }
      if (!cur) continue;
      if (l.startsWith('PRP ')) { const m = /^PRP\s+(\S+)\s+'(.*)'/.exec(l); if (m) cur.props[m[1]] = m[2]; }
      else if (l.startsWith('TOP ')) { const f = l.split(/\s+/); cur.pins.push([Number(f[2]), Number(f[3])]); }
    }
    return { units, comps };
  }
  const parseAttrlist = t => { const out = {}; if (!t) return out; out.UNITS = unitsOf(t, null); for (const l of lines(t)) { const m = /^(\.?[A-Za-z0-9_]+)\s*=\s*(.+)$/.exec(l); if (m) out[m[1].toLowerCase()] = m[2].trim(); } return out; };

  // Default heights (mm) when the export carries none: a coarse guess by reference designator.
  const heightGuess = refdes => { const p = String(refdes).toUpperCase().replace(/[^A-Z].*$/, ''); return /^(U|IC|Q)$/.test(p) ? 1.0 : /^(R|C|L|FB|D|LED)$/.test(p) ? 0.5 : /^(J|P|CN|CON|X)$/.test(p) ? 3.0 : /^(Y|XTAL|OSC)$/.test(p) ? 0.8 : /^(SW|S|BT)$/.test(p) ? 2.0 : 0.8; };

  async function parse(files, { step: wantStep = null } = {}) {
    const job = jobView(files), warnings = [];
    const matrix = parseMatrix(await job.text('matrix/matrix') || '');
    const stepNames = [...new Set(job.list().map(k => /^steps\/([^/]+)\//.exec(k)?.[1]).filter(Boolean))];
    if (!stepNames.length) throw new Error('ODB++ 內沒有任何 step（steps/…）。');
    const hasComps = s => job.list().some(k => k.startsWith(`steps/${s}/layers/`) && /\/components(\.z|\.gz)?$/.test(k));
    const score = s => (job.exists(`steps/${s}/profile`) ? 4 : 0) + (hasComps(s) ? 4 : 0) + (/pcb|board|brd/i.test(s) ? 2 : 0) - (/panel|array|pnl/i.test(s) ? 5 : 0);
    const step = wantStep && stepNames.includes(wantStep) ? wantStep : [...stepNames].sort((a, b) => score(b) - score(a))[0];
    // Outline
    const profText = await job.text(`steps/${step}/profile`);
    if (!profText) throw new Error(`step「${step}」沒有 profile（板外框）。`);
    const pScale = unitsOf(profText) === 'MM' ? 1 : INCH, contours = parseContours(profText).map(c => ({ ...c, pts: c.pts.map(([x, y]) => [x * pScale, y * pScale]) }));
    const islands = contours.filter(c => c.type === 'I').sort((a, b) => Math.abs(polyArea(b.pts)) - Math.abs(polyArea(a.pts)));
    if (!islands.length) throw new Error('profile 內沒有板外框輪廓。');
    if (islands.length > 1) warnings.push(`板外框有 ${islands.length} 個獨立區塊，只採用面積最大的一塊。`);
    const outer = islands[0].pts, xs = outer.map(p => p[0]), ys = outer.map(p => p[1]), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const toBoard = ([x, y]) => [Number((x - minX).toFixed(4)), Number((maxY - y).toFixed(4))];
    const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    const holes = contours.filter(c => c.type === 'H' && inside(c.pts[0], outer)).map(c => c.pts.map(toBoard));
    const board = { width: Number((maxX - minX).toFixed(4)), height: Number((maxY - minY).toFixed(4)), outline: outer.map(toBoard), holes };
    // Thickness
    for (const rel of [`steps/${step}/attrlist`, 'misc/attrlist']) { const a = parseAttrlist(await job.text(rel)); const v = parseFloat(a['.board_thickness']); if (Number.isFinite(v) && v > 0) { board.thickness = Number(((a.UNITS === 'INCH' || (!a.UNITS && v < .2)) ? v * INCH : v).toFixed(3)); break; } }
    // Layers
    const layers = matrix.layers.filter(l => (l.CONTEXT || 'BOARD').toUpperCase() === 'BOARD').map(l => ({ name: l.NAME, type: (l.TYPE || '').toUpperCase(), row: Number(l.ROW) }));
    const copper = layers.filter(l => ['SIGNAL', 'POWER_GROUND', 'MIXED'].includes(l.type));
    // Packages + components
    const eda = parseEda(await job.text(`steps/${step}/eda/data`)), eScale = eda.units === 'MM' ? 1 : INCH;
    if (!eda.pkgs.length) warnings.push('eda/data 沒有封裝資料，元件外框改用焊墊範圍估算。');
    const compLayers = job.list().filter(k => k.startsWith(`steps/${step}/layers/`) && /\/components(\.z|\.gz)?$/.test(k)).map(k => k.split('/')[3]);
    const uniqueLayers = [...new Set(compLayers)], parts = [], seen = new Map();
    let estimated = 0;
    for (const lname of uniqueLayers) {
      const mrow = layers.find(l => l.name?.toLowerCase() === lname) || matrix.layers.find(l => l.NAME?.toLowerCase() === lname);
      const side = /bot/i.test(lname) ? 'bottom' : /top/i.test(lname) ? 'top' : (mrow && copper.length && mrow.row > copper[copper.length - 1].row ? 'bottom' : 'top');
      const { units, comps } = parseComponents(await job.text(`steps/${step}/layers/${lname}/components`) || '');
      const cScale = units === 'MM' ? 1 : INCH;
      for (const c of comps) {
        const pkg = eda.pkgs[c.pkgRef];
        let box = pkg ? (pkg.body || pkg.box) : null, scale = eScale;
        if (!box || !(box.x1 > box.x0 && box.y1 > box.y0)) {
          // Fall back to the pin field (board coordinates → package frame is unknown, so take it around the origin).
          if (c.pins.length) { const px = c.pins.map(p => (p[0] - c.x) * cScale), py = c.pins.map(p => (p[1] - c.y) * cScale), m = .3; box = { x0: Math.min(...px) - m, y0: Math.min(...py) - m, x1: Math.max(...px) + m, y1: Math.max(...py) + m }; scale = 1; c.pinFrame = true; }
          else { box = { x0: -.5, y0: -.5, x1: .5, y1: .5 }; scale = 1; }
        }
        const corners = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]].map(([x, y]) => [x * scale, y * scale]);
        const th = c.rot * Math.PI / 180, cos = Math.cos(th), sin = Math.sin(th), cx = c.x * cScale, cy = c.y * cScale;
        // Package frame → board: mirror for bottom-side parts, then rotate clockwise (ODB++ convention), then offset.
        const placed = c.pinFrame ? corners.map(([x, y]) => [cx + x, cy + y]) : corners.map(([x, y]) => { const mx = c.mirror ? -x : x; return [cx + mx * cos + y * sin, cy - mx * sin + y * cos]; });
        const poly = placed.map(toBoard), pxs = poly.map(p => p[0]), pys = poly.map(p => p[1]);
        const height = heightFrom(c.attrs, cScale) ?? heightFrom(c.props, 1) ?? (pkg ? heightFrom(pkg.attrs, eScale) ?? heightFrom(pkg.props, 1) : null);
        if (height === null) estimated++;
        let id = c.refdes; if (seen.has(id)) { seen.set(id, seen.get(id) + 1); id = `${c.refdes}#${seen.get(id)}`; } else seen.set(id, 1);
        const center = toBoard([cx, cy]);
        const pv = k => Object.entries(c.props || {}).find(([n]) => n.toUpperCase() === k)?.[1], partName = c.part && !/^\?+$/.test(c.part) ? c.part : (pv('VALUE') || pv('PART_NAME') || pv('PART_NUMBER') || pv('DEVICE') || '');
        parts.push({ id, refdes: c.refdes, part: partName, pkg: pkg?.name || '', side, x: Number(Math.min(...pxs).toFixed(4)), y: Number(Math.min(...pys).toFixed(4)), w: Number((Math.max(...pxs) - Math.min(...pxs)).toFixed(4)), h: Number((Math.max(...pys) - Math.min(...pys)).toFixed(4)),
          cx: center[0], cy: center[1], rotation: Number(c.rot.toFixed(3)), bodyW: Number(((box.x1 - box.x0) * scale).toFixed(4)), bodyL: Number(((box.y1 - box.y0) * scale).toFixed(4)), poly, height: height === null ? null : Number(height.toFixed(3)), pins: c.pins.length || pkg?.pins || 0, powerW: null });
      }
    }
    if (!uniqueLayers.length) warnings.push('找不到元件層（comp_+_top / comp_+_bot），只匯入板外框。');
    if (estimated) warnings.push(`${estimated} 顆元件沒有高度屬性，3D 與散熱面積改用位號類別估算的高度。`);
    if (board.thickness === undefined) warnings.push('匯出檔沒有板厚（.board_thickness），沿用目前設定的板厚。');
    return { job: job.root.split('/').pop() || 'ODB++', step, steps: stepNames, board, layers, copperLayers: copper.map(l => l.name), parts, warnings };
  }

  // Entry points: a File (archive) or a FileList from a folder picker.
  async function fromFile(file) { return parse(await readArchive(new Uint8Array(await file.arrayBuffer()))); }
  async function fromFolder(list) { const files = new Map(); for (const f of list) files.set(f.webkitRelativePath || f.name, new Uint8Array(await f.arrayBuffer())); return parse(files); }

  P.odb = { readArchive, untar, unzip, unlzw, parse, fromFile, fromFolder, parseContours, parseComponents, parseEda, parseMatrix };
})();
