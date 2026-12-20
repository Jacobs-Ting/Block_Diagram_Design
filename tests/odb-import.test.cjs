const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');

function load() {
  const window = { DecompressionStream: globalThis.DecompressionStream };
  const ctx = vm.createContext({ window, TextDecoder, Uint8Array, DataView, Map, Set, Math, Number, String, Error, Promise, console });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/odb-import.js'), 'utf8'), ctx);
  return window.Planner;
}
// Minimal ustar writer for fixtures.
function tar(files) {
  const blocks = [];
  for (const [name, data] of Object.entries(files)) {
    const body = Buffer.isBuffer(data) ? data : Buffer.from(data), h = Buffer.alloc(512);
    h.write(name, 0, 100); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(body.length.toString(8).padStart(11, '0') + '\0', 124); h.write('00000000000\0', 136); h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263);
    let sum = 0; for (const b of h) sum += b; h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
    blocks.push(h, body, Buffer.alloc((512 - body.length % 512) % 512));
  }
  blocks.push(Buffer.alloc(1024)); return Buffer.concat(blocks);
}
const job = (extra = {}) => ({
  'demo/matrix/matrix': `STEP {\n COL=1\n NAME=PCB\n}\nLAYER {\n ROW=1\n CONTEXT=BOARD\n TYPE=COMPONENT\n NAME=COMP_+_TOP\n}\nLAYER {\n ROW=2\n CONTEXT=BOARD\n TYPE=SIGNAL\n NAME=TOP\n}\nLAYER {\n ROW=3\n CONTEXT=BOARD\n TYPE=POWER_GROUND\n NAME=GND2\n}\nLAYER {\n ROW=4\n CONTEXT=BOARD\n TYPE=SIGNAL\n NAME=BOTTOM\n}\nLAYER {\n ROW=5\n CONTEXT=BOARD\n TYPE=COMPONENT\n NAME=COMP_+_BOT\n}\nLAYER {\n ROW=6\n CONTEXT=MISC\n TYPE=DOCUMENT\n NAME=NOTES\n}\n`,
  // 100 × 60 mm board (in inches) with a rounded corner at top-right and a 10 × 10 mm hole.
  'demo/steps/pcb/profile': `UNITS=INCH\n#\nS P 0\nOB 0 0 I\nOS 3.937008 0\nOS 3.937008 1.968504\nOC 3.543307 2.362205 3.543307 1.968504 N\nOS 0 2.362205\nOE\nOB 1.968504 0.787402 H\nOS 2.362205 0.787402\nOS 2.362205 1.181102\nOS 1.968504 1.181102\nOE\nSE\n`,
  'demo/steps/pcb/attrlist': `UNITS=MM\n.board_thickness = 1.2\n`,
  'demo/steps/pcb/eda/data': `HDR ODB++ demo\nUNITS=MM\n@0 .comp_height\nPKG QFN48 0.5 -3.5 -3.5 3.5 3.5;0=0.9\nRC -3.5 -3.5 7 7\nPIN 1 S -3 2.75 0 E S\nRC -3.1 2.6 0.2 0.3\nPKG R0402 0.5 -0.5 -0.25 0.5 0.25\nRC -0.5 -0.25 1 0.5\nPIN 1 S -0.4 0 0 E S\nPIN 2 S 0.4 0 0 E S\nPKG BGA 0.8 -7 -5 7 5\nCT\nOB -7 -5 I\nOS 7 -5\nOS 7 5\nOS -7 5\nOE\nCE\n`,
  'demo/steps/pcb/layers/comp_+_top/components': `UNITS=MM\n@0 .comp_height\n&0 1.4\n# CMP 0\nCMP 0 20 40 0 N U1 TPS62130 ;0=1.0;ID=1\nPRP PART_NUMBER 'TPS62130RGTR'\nTOP 0 17 42.75 0 N 1 0 1\nCMP 1 50 30 90 N R1 RES_0402 ;ID=2\nCMP 2 70 20 0 N U2 IMX95 ;ID=3\nPRP COMP_HEIGHT '1.6'\n`,
  'demo/steps/pcb/layers/comp_+_bot/components': `UNITS=MM\nCMP 1 30 15 45 M C5 CAP_0402 ;ID=4\n`,
  ...extra,
});
const tgz = files => zlib.gzipSync(tar(files));

test('Unix .Z (LZW) decoder matches uncompress, including width growth and CLEAR codes', () => {
  const P = load();
  for (const f of ['lzw-sample.Z', 'lzw-sample16.Z']) {
    const z = fs.readFileSync(path.join(__dirname, 'fixtures', f)), expected = execFileSync('gzip', ['-dc'], { input: z });
    const out = Buffer.from(P.odb.unlzw(new Uint8Array(z)));
    assert.equal(out.length, expected.length, f); assert.ok(out.equals(expected), f);
  }
  assert.throws(() => P.odb.unlzw(new Uint8Array([1, 2, 3])), /不是/);
});

test('ODB++ .tgz: outline (inch → mm, y flipped, arc, hole), thickness, layers, components with bodies, heights, sides', async () => {
  const P = load(), files = await P.odb.readArchive(new Uint8Array(tgz(job())));
  const r = await P.odb.parse(files);
  assert.equal(r.step, 'pcb'); assert.equal(r.job, 'demo');
  assert.ok(Math.abs(r.board.width - 100) < 1e-3 && Math.abs(r.board.height - 60) < 1e-3, JSON.stringify([r.board.width, r.board.height]));
  assert.equal(r.board.thickness, 1.2);
  assert.ok(r.board.outline.length > 10, 'arc sampled');
  assert.ok(r.board.outline.every(([x, y]) => x >= -1e-6 && x <= 100.001 && y >= -1e-6 && y <= 60.001));
  // The rounded corner is at the top-right (CAD max-y): near (100, 0) there is no board.
  assert.ok(!r.board.outline.some(([x, y]) => x > 99.9 && y < .1));
  assert.equal(r.board.holes.length, 1); const hx = r.board.holes[0].map(p => p[0]), hy = r.board.holes[0].map(p => p[1]);
  assert.ok(Math.abs(Math.min(...hx) - 50) < 1e-3 && Math.abs(Math.max(...hy) - 40) < 1e-3 && Math.abs(Math.min(...hy) - 30) < 1e-3);
  assert.equal(JSON.stringify(r.copperLayers), JSON.stringify(['TOP', 'GND2', 'BOTTOM']));
  const byRef = Object.fromEntries(r.parts.map(p => [p.refdes, p]));
  assert.deepEqual(Object.keys(byRef).sort(), ['C5', 'R1', 'U1', 'U2']);
  const u1 = byRef.U1; assert.equal(u1.side, 'top'); assert.equal(u1.pkg, 'QFN48'); assert.equal(u1.height, 1.0); assert.equal(u1.w, 7); assert.equal(u1.h, 7); assert.equal(u1.cx, 20); assert.equal(u1.cy, 20); assert.equal(u1.x, 16.5); assert.equal(u1.y, 16.5);
  const r1 = byRef.R1; assert.ok(Math.abs(r1.w - .5) < 1e-6 && Math.abs(r1.h - 1) < 1e-6, 'rotated 90°');
  assert.equal(byRef.U2.height, 1.6); assert.equal(byRef.U2.w, 14); assert.equal(byRef.U2.h, 10);
  const c5 = byRef.C5; assert.equal(c5.side, 'bottom'); assert.equal(c5.height, null); assert.ok(Math.abs(c5.w - 1.5 / Math.SQRT2) < 1e-3, '45° bbox');
  assert.ok(r.warnings.some(w => /高度/.test(w)));
});

test('ODB++ archives: .Z members, zip container, missing pieces and errors', async () => {
  const P = load(), dir = fs.mkdtempSync('/tmp/odbz-'), plain = path.join(dir, 'data');
  fs.writeFileSync(plain, job()['demo/steps/pcb/eda/data']);
  const z = execFileSync('compress', ['-c', plain]);
  const files = job(); delete files['demo/steps/pcb/eda/data']; files['demo/steps/pcb/eda/data.Z'] = z;
  const r = await P.odb.parse(await P.odb.readArchive(new Uint8Array(tgz(files))));
  assert.equal(r.parts.find(p => p.refdes === 'U1').pkg, 'QFN48');
  // Stored zip (method 0) wrapping the same tree.
  const entries = Object.entries(job()).map(([n, d]) => [n, Buffer.from(d)]);
  const local = [], central = []; let off = 0;
  for (const [n, d] of entries) {
    const name = Buffer.from(n), crc = zlib.crc32 ? zlib.crc32(d) : 0, h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, name, d); central.push(c, name); off += 30 + name.length + d.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  const zr = await P.odb.parse(await P.odb.readArchive(new Uint8Array(Buffer.concat([...local, cd, e]))));
  assert.equal(zr.parts.length, 4);
  // No eda/data: bodies from pins / 1 mm default; no components: outline only.
  const noEda = job(); delete noEda['demo/steps/pcb/eda/data']; const ne = await P.odb.parse(await P.odb.readArchive(new Uint8Array(tgz(noEda))));
  assert.ok(ne.warnings.some(w => /封裝/.test(w))); assert.ok(ne.parts.find(p => p.refdes === 'R1').w > 0);
  const bare = job(); for (const k of Object.keys(bare)) if (/components/.test(k)) delete bare[k]; const br = await P.odb.parse(await P.odb.readArchive(new Uint8Array(tgz(bare))));
  assert.equal(br.parts.length, 0); assert.ok(br.warnings.some(w => /元件層/.test(w)));
  await assert.rejects(P.odb.parse(await P.odb.readArchive(new Uint8Array(tgz({ 'x/readme.txt': 'hi' })))), /matrix/);
});
test('Allegro export: .comp_height_area is not a height, inch heights convert, "???" part names fall back to VALUE / PART_NAME', async () => {
  const P = load();
  const comps = `UNITS=INCH\n@0 .comp_height_area\n@1 .comp_height\n&0 BGA\n# CMP 0\nCMP 0 0.8 0.8 0.0 N U1 ??? ;0=2405,1=0.019685\nPRP PART_NAME 'NVT4857UK_0'\nPRP VALUE 'NVT4858HK'\n# CMP 1\nCMP 1 2 1 0.0 N R1 ??? ;0=2406\nPRP PART_NAME 'R0402_1'\n`;
  const r = await P.odb.parse(await P.odb.readArchive(new Uint8Array(tgz(job({ 'demo/steps/pcb/layers/comp_+_top/components': comps })))));
  const byRef = Object.fromEntries(r.parts.map(p => [p.refdes, p]));
  assert.ok(Math.abs(byRef.U1.height - .5) < 1e-3, String(byRef.U1.height)); assert.equal(byRef.U1.part, 'NVT4858HK');
  assert.equal(byRef.R1.height, null); assert.equal(byRef.R1.part, 'R0402_1');
});
