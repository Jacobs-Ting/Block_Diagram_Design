(() => {
  'use strict';
  // Imported layout (ODB++) on the Placement page: import / remove, the parts table with per-part power (W),
  // picking parts in 2D / 3D, and the editor for the picked part. Layout parts are thermal sources only; they do not
  // become page-1 blocks.
  const P = window.Planner, $ = id => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
  let selectedId = null, filter = 'all', query = '', showAll = false;
  const LIMIT = 400;
  const parts = () => P.state.layout?.parts || [];
  const fmt = (n, d = 3) => Number(Number(n).toFixed(d));
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const node = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; };
  const totals = () => { const list = parts(), withPower = list.filter(p => p.powerW > 0); return { n: list.length, top: list.filter(p => p.side === 'top').length, bottom: list.filter(p => p.side === 'bottom').length, powered: withPower.length, watts: withPower.reduce((s, p) => s + p.powerW, 0) }; };
  const prefixOf = p => String(p.refdes).toUpperCase().replace(/[^A-Z].*$/, '');
  const matches = p => {
    if (filter === 'power' && !(p.powerW > 0)) return false;
    if (filter === 'ic' && !/^(U|IC|Q)$/.test(prefixOf(p))) return false;
    if (filter === 'top' && p.side !== 'top') return false;
    if (filter === 'bottom' && p.side !== 'bottom') return false;
    if (!query) return true;
    const q = query.toLowerCase(); return [p.refdes, p.part, p.pkg].some(s => String(s || '').toLowerCase().includes(q));
  };

  function select(id, { reveal = true } = {}) {
    selectedId = parts().some(p => p.id === id) ? id : null;
    // A layout part and a page-1 object are never selected together: the Properties panel shows one of them.
    if (selectedId && P.ui?.selection?.length) P.select(null);
    const p = parts().find(q => q.id === selectedId);
    if (p && reveal) { const sideSel = $('placement-side'); if (sideSel && sideSel.value !== p.side) sideSel.value = p.side; P.placement?.setBoard?.('main'); }
    P.placement?.clearSelection?.();
    P.placement?.render?.();
    renderPanel();
    P.notify('layout-select', selectedId);
    if (p) [...document.querySelectorAll('#layout-table tr[data-layout-part]')].find(tr => tr.dataset.layoutPart === p.id)?.scrollIntoView?.({ block: 'nearest' });
  }
  function setPower(id, value) {
    const p = parts().find(q => q.id === id); if (!p) return false;
    const v = value === '' || value === null ? null : Number(value);
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 1000)) return false;
    p.powerW = v; P.notify('placement-update'); return true;
  }
  function setHeight(id, value) {
    const p = parts().find(q => q.id === id); if (!p) return false;
    const v = value === '' || value === null ? null : Number(value);
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 200)) return false;
    p.height = v; P.notify('placement-update'); return true;
  }

  // Heat sink: a preset key from P.heatsinkPresets, or explicit θsa / θcs / height changes.
  function setHeatsink(id, changes) {
    const p = parts().find(q => q.id === id); if (!p) return false;
    let next;
    if (typeof changes === 'string') {
      const preset = P.heatsinkPresets.find(x => x[0] === changes); if (!preset) return false;
      next = preset[2] === null ? { heatsinkThetaSa: null } : { heatsinkThetaSa: preset[2], heatsinkHeightMm: preset[3], heatsinkThetaCs: p.heatsinkThetaCs ?? P.componentExtraDefaults.heatsinkThetaCs };
    } else next = { ...changes };
    const merged = { heatsinkThetaSa: p.heatsinkThetaSa ?? null, heatsinkThetaCs: p.heatsinkThetaCs ?? P.componentExtraDefaults.heatsinkThetaCs, heatsinkHeightMm: p.heatsinkHeightMm ?? P.componentExtraDefaults.heatsinkHeightMm, ...next };
    if (merged.heatsinkThetaSa === null) { delete p.heatsinkThetaSa; delete p.heatsinkThetaCs; delete p.heatsinkHeightMm; P.notify('placement-update'); return true; }
    if (!P.validHeatsink(merged)) return false;
    Object.assign(p, merged); P.notify('placement-update'); return true;
  }

  // ---- 2D: drawn into the placement parts layer (main board, current face) ----
  function draw(group, face) {
    for (const p of parts()) {
      if (p.side !== face) continue;
      const sel = p.id === selectedId, hot = p.powerW > 0, hs = P.layoutHasHeatsink(p), w = Math.max(p.bodyW || p.w, .1), label = p.refdes;
      const g = node('g', { 'data-layout-part': p.id, class: 'layout-part' + (sel ? ' selected' : '') + (hot ? ' powered' : '') + (hs ? ' heatsink' : ''), tabindex: 0, role: 'button', 'aria-label': `${p.refdes} ${p.part || ''}` });
      g.append(node('polygon', { points: p.poly.map(q => q.join(',')).join(' '), fill: hot ? '#7c4a1d' : '#2a3038', 'fill-opacity': hot ? .92 : .78, stroke: sel ? '#ffffff' : hot ? '#ffb15c' : '#7d8a98', 'stroke-width': sel ? .3 : .08 }));
      if (hs) g.append(node('polygon', { points: p.poly.map(q => q.join(',')).join(' '), fill: 'none', stroke: '#c9d1da', 'stroke-width': .25, 'stroke-dasharray': '.8 .5', 'pointer-events': 'none', class: 'layout-heatsink' }));
      const fs = Math.min(1.4, Math.max(.25, Math.min(w, p.bodyL || p.h) / Math.max(label.length * .62, 1)));
      if (Math.min(p.w, p.h) > .6) g.append(node('text', { x: p.cx, y: p.cy + fs * .35, 'text-anchor': 'middle', 'font-size': fs, fill: hot ? '#ffe0bd' : '#d5dde6', 'pointer-events': 'none' }, label));
      g.append(node('title', {}, `${p.refdes}${p.part ? ' · ' + p.part : ''}${p.pkg ? ' · ' + p.pkg : ''}\n${p.side === 'top' ? 'Top' : 'Bottom'} · ${fmt(p.bodyW || p.w)} × ${fmt(p.bodyL || p.h)} mm · ${p.rotation}° · 高 ${fmt(P.layoutPartHeight(p))} mm${p.height === null ? '（估算）' : ''}\n功耗：${p.powerW > 0 ? p.powerW + ' W' : '未設定'}（點選後可輸入）${hs ? `\n散熱片：θsa ${p.heatsinkThetaSa} °C/W · θcs ${p.heatsinkThetaCs} °C/W · 高 ${p.heatsinkHeightMm} mm` : ''}`));
      group.append(g);
    }
  }

  // ---- Editor for the picked part (placement editor area) ----
  function editor(box) {
    const p = parts().find(q => q.id === selectedId); if (!p) return false;
    box.append(el('strong', '', `${p.refdes}${p.part ? '（' + p.part + '）' : ''}`));
    box.append(el('small', 'stack-note', `Layout 元件（ODB++）· ${p.pkg || '未知封裝'} · ${p.side === 'top' ? 'Top' : 'Bottom'} · 中心 (${fmt(p.cx, 2)}, ${fmt(p.cy, 2)}) mm · ${p.rotation}° · 本體 ${fmt(p.bodyW || p.w, 2)} × ${fmt(p.bodyL || p.h, 2)} mm${p.pins ? ` · ${p.pins} pin` : ''}`));
    const field = (label, value, onChange, attrs) => { const l = el('label', '', label), i = el('input'); i.type = 'number'; Object.assign(i, attrs); i.value = value ?? ''; i.placeholder = attrs.placeholder || ''; i.onchange = () => { if (!onChange(i.value)) { i.setCustomValidity('數值無效'); i.reportValidity(); } else { i.setCustomValidity(''); } }; l.append(i); box.append(l); return i; };
    if (box.id === 'placement-editor') { box.append(el('small', 'stack-note', '在右側 PROPERTIES 面板輸入功耗、高度與散熱片。')); return true; }
    const pw = field('功耗 W', p.powerW, v => setPower(p.id, v), { min: 0, max: 1000, step: .01, id: 'layout-power', placeholder: '未設定' });
    field('高度 mm', p.height, v => setHeight(p.id, v), { min: 0, max: 200, step: .05, id: 'layout-height', placeholder: `估算 ${P.layoutPartHeight(p)}` });
    // Heat sink (ODB++ has none: add it here per part).
    const hsWrap = el('div', 'layout-heatsink-editor'), hsLabel = el('label', '', '散熱片'), hsSel = el('select'); hsSel.id = 'layout-heatsink';
    const hasHs = P.layoutHasHeatsink(p), presetKey = hasHs ? (P.heatsinkPresets.find(x => x[2] === p.heatsinkThetaSa && x[3] === p.heatsinkHeightMm)?.[0] || 'custom') : 'none';
    for (const [k, label, th] of [...P.heatsinkPresets, ...(presetKey === 'custom' ? [['custom', '自訂', null]] : [])]) { const o = el('option', '', th === null || k === 'custom' ? label : `${label} · θsa ≈ ${th} °C/W`); o.value = k; hsSel.append(o); }
    hsSel.value = presetKey; hsSel.onchange = () => { if (hsSel.value !== 'custom') setHeatsink(p.id, hsSel.value); };
    hsLabel.append(hsSel); hsWrap.append(hsLabel); box.append(hsWrap);
    if (hasHs) for (const [key, label, min, max, step] of [['heatsinkThetaSa', '散熱片熱阻 θsa (°C/W)', .05, 200, .1], ['heatsinkThetaCs', '介面材料 θcs (°C/W)', 0, 50, .05], ['heatsinkHeightMm', '散熱片高度 (mm)', .5, 100, .5]]) {
      const i = field(label, p[key], v => v !== '' && setHeatsink(p.id, { [key]: Number(v) }), { min, max, step, id: 'layout-' + key }); hsWrap.append(i.parentNode);
    }
    box.append(el('small', 'stack-note', hasHs ? `總熱阻 θcs + θsa = ${fmt(p.heatsinkThetaSa + p.heatsinkThetaCs, 2)} °C/W，熱經散熱片直接散到環境（散熱片蓋住元件本體 ${fmt(p.w, 1)} × ${fmt(p.h, 1)} mm）。` : 'ODB++ 不含散熱片：可在這裡為這顆元件加上散熱片，預設值是常見尺寸的參考量級，實際請依 datasheet 的 θsa 與導熱墊／膏的 θcs 填入。'));
    const clear = el('button', '', '清除功耗'); clear.onclick = () => { setPower(p.id, null); }; box.append(clear);
    const done = el('button', '', '取消選取'); done.onclick = () => select(null); box.append(done);
    setTimeout(() => { if (document.activeElement === document.body) pw.focus?.(); }, 0);
    return true;
  }

  // ---- Parts table ----
  function renderPanel() {
    const panel = $('layout-panel'); if (!panel) return;
    const L = P.state.layout; panel.hidden = !L; $('layout-remove').hidden = !L;
    if (!L) { $('layout-summary').textContent = ''; return; }
    const t = totals();
    $('layout-summary').textContent = `${L.source?.job || 'ODB++'} / ${L.source?.step || ''} · ${t.n} 顆元件（Top ${t.top} / Bottom ${t.bottom}）· ${L.copperLayers?.length || 0} 層銅 · 已填功耗 ${t.powered} 顆，合計 ${fmt(t.watts, 3)} W${L.parts.some(P.layoutHasHeatsink) ? ` · 散熱片 ${L.parts.filter(P.layoutHasHeatsink).length} 顆` : ''}`;
    const table = $('layout-table'); table.replaceChildren();
    const head = el('tr'); for (const h of ['位號', '料號', '封裝', '面', '尺寸 (mm)', '高 (mm)', '功耗 (W)']) head.append(el('th', '', h)); table.append(head);
    const list = parts().filter(matches).sort((a, b) => (b.powerW || 0) - (a.powerW || 0) || a.refdes.localeCompare(b.refdes, undefined, { numeric: true }));
    const shown = showAll ? list : list.slice(0, LIMIT);
    for (const p of shown) {
      const tr = el('tr'); tr.dataset.layoutPart = p.id; if (p.id === selectedId) tr.className = 'selected';
      const ref = el('td'), b = el('button', 'link-button', p.refdes); b.type = 'button'; b.onclick = () => select(p.id); ref.append(b); tr.append(ref);
      tr.append(el('td', '', p.part || '—'), el('td', '', p.pkg || '—'), el('td', '', p.side === 'top' ? 'TOP' : 'BOT'), el('td', '', `${fmt(p.bodyW || p.w, 2)} × ${fmt(p.bodyL || p.h, 2)}`), el('td', p.height === null ? 'muted' : '', `${fmt(P.layoutPartHeight(p), 2)}${p.height === null ? '*' : ''}`));
      const td = el('td'), i = el('input'); i.type = 'number'; i.min = 0; i.max = 1000; i.step = .01; i.placeholder = '—'; i.value = p.powerW ?? ''; i.className = 'layout-power-input'; i.setAttribute('aria-label', `${p.refdes} 功耗 W`);
      i.onchange = () => { if (!setPower(p.id, i.value)) { i.setCustomValidity('須為 0–1000 W'); i.reportValidity(); } else i.setCustomValidity(''); };
      td.append(i); tr.append(td); table.append(tr);
    }
    const more = $('layout-more'); more.hidden = list.length <= LIMIT; more.textContent = showAll ? '只顯示前 400 筆' : `顯示全部 ${list.length} 筆（目前顯示前 ${LIMIT} 筆）`;
    $('layout-count').textContent = `符合 ${list.length} 筆${list.length !== t.n ? ` / 共 ${t.n}` : ''}`;
  }

  // ---- Import ----
  function apply(result, fileName) {
    const b = result.board, keepThickness = P.state.board.thickness;
    const board = { width: b.width, height: b.height, thickness: b.thickness ?? keepThickness, unit: 'mm', shape: 'poly', cornerRadius: 0, outline: b.outline, holes: b.holes };
    const removed = P.state.placements.filter(p => (p.board || 'main') === 'main').length;
    P.state.placements = P.state.placements.filter(p => (p.board || 'main') !== 'main');
    P.state.board = board;
    P.state.layout = { source: { file: fileName || '', job: result.job, step: result.step, importedAt: new Date().toISOString() }, layers: result.layers.map(l => ({ name: l.name, type: l.type })), copperLayers: result.copperLayers, parts: result.parts };
    selectedId = null; filter = 'all'; query = ''; showAll = false; if ($('layout-search')) $('layout-search').value = ''; if ($('layout-filter')) $('layout-filter').value = 'all';
    const msg = [`已匯入 ODB++「${result.job}」step「${result.step}」：板外框 ${fmt(board.width, 2)} × ${fmt(board.height, 2)} mm、板厚 ${board.thickness} mm${b.thickness === undefined ? '（沿用原設定）' : ''}、${result.copperLayers.length} 層銅、${result.parts.length} 顆元件。`];
    if (removed) msg.push(`原本主板上的 ${removed} 顆規劃擺件已改回未擺放（第一頁的方塊不受影響）。`);
    msg.push('在下方「Layout 元件」清單或直接點選板上元件，輸入功耗（W）後啟動發熱評估。');
    if (result.warnings.length) msg.push('提醒：' + result.warnings.join('；'));
    P.placement?.setBoard?.('main'); P.notify('placement-update');
    $('board-message').textContent = msg.join(' ');
    renderPanel();
  }
  async function run(task, label) {
    const msg = $('board-message'); msg.textContent = `正在讀取 ${label}…`;
    try { apply(await task(), label); }
    catch (e) { msg.textContent = `ODB++ 匯入失敗：${e.message}`; }
  }
  function remove() {
    if (!P.state.layout) return;
    P.state.layout = null; selectedId = null;
    const b = P.state.board; P.state.board = { width: Math.min(1000, Math.max(10, Math.ceil(b.width))), height: Math.min(1000, Math.max(10, Math.ceil(b.height))), thickness: b.thickness, unit: 'mm', shape: 'rect', cornerRadius: 0 };
    P.notify('placement-update'); $('board-message').textContent = '已移除匯入的 Layout，板子改回同尺寸的矩形。'; renderPanel();
  }

  function init() {
    const file = $('layout-file'), folder = $('layout-folder');
    if (!file) return;
    $('layout-import').onclick = () => file.click();
    $('layout-import-folder').onclick = () => folder.click();
    file.onchange = () => { const f = file.files?.[0]; file.value = ''; if (f) run(() => P.odb.fromFile(f), f.name); };
    folder.onchange = () => { const list = [...(folder.files || [])]; folder.value = ''; if (list.length) run(() => P.odb.fromFolder(list), (list[0].webkitRelativePath || '').split('/')[0] || '資料夾'); };
    $('layout-remove').onclick = remove;
    $('layout-search').oninput = e => { query = e.target.value.trim(); renderPanel(); };
    $('layout-filter').onchange = e => { filter = e.target.value; renderPanel(); };
    $('layout-more').onclick = () => { showAll = !showAll; renderPanel(); };
    P.subscribe(({ type }) => { if (type === 'selection' && selectedId && P.ui?.selection?.length) { selectedId = null; renderPanel(); P.placement?.render?.(); } if (type === 'project-load' || type === 'clear') { if (!parts().some(p => p.id === selectedId)) selectedId = null; } if (['placement-update', 'project-load', 'clear'].includes(type)) renderPanel(); });
    renderPanel();
  }
  P.layoutUI = { draw, editor, select, selected: () => selectedId, setPower, setHeight, setHeatsink, apply, remove, renderPanel, init };
  init();
})();
