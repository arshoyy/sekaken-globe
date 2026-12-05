import { createEngine } from './engine-maplibre.js';

const CAT_JA = { C: '文化遺産', N: '自然遺産', M: '複合遺産' };
// 級 → 世界の遺産の対象フラグ（日本の遺産は全級で対象）
const GRADES = {
  '3': { label: '3級', flag: 'in_100' },
  '2': { label: '2級', flag: 'in_300' },
  p1: { label: '準1級', flag: 'in_700' },
  '1': { label: '1級', flag: null },
};

const $ = (id) => document.getElementById(id);
const state = { grade: '3', cats: new Set(['C', 'N', 'M']), selected: null };
let all = [];
let byId = new Map();
let engine;
let visible = [];
const notes = new Map(); // unesco_id -> { ja, note }

const GRADE_NOTE = {
  '3': '3級の世界の遺産は<b>出題されやすい約100件</b>を選んだもの（公式テキストの目次とは未照合）',
  '2': '2級・準1級の世界の遺産の範囲は<b>推定</b>（公式テキスト未照合）',
  p1: '2級・準1級の世界の遺産の範囲は<b>推定</b>（公式テキスト未照合）',
  '1': '',
};

function inGrade(p, grade) {
  const flag = GRADES[grade].flag;
  return !flag || p.japan || p[flag] === 1;
}

function applyFilters() {
  visible = all.filter((f) => state.cats.has(f.properties.cat) && inGrade(f.properties, state.grade));
  engine?.setData({ type: 'FeatureCollection', features: visible });
  $('count').textContent = visible.length.toLocaleString('ja-JP');
  $('total').textContent = `/ ${all.length.toLocaleString('ja-JP')} 件`;
  $('gradeNote').innerHTML = GRADE_NOTE[state.grade];
  $('gradeNote').hidden = state.grade === '1';
}

function gradesOf(p) {
  return ['3', '2', 'p1', '1']
    .filter((g) => inGrade(p, g))
    .map((g) => GRADES[g].label);
}

function setText(id, text) { $(id).textContent = text ?? '—'; }

function showCard(id) {
  const f = byId.get(id);
  if (!f) return;
  const p = f.properties;
  state.selected = id;
  engine?.select(id);

  const tags = $('cardTags');
  tags.replaceChildren();
  const addTag = (text, cls) => { const s = document.createElement('span'); s.className = `tag ${cls}`; s.textContent = text; tags.append(s); };
  addTag(CAT_JA[p.cat] ?? '—', (p.cat ?? '').toLowerCase());
  if (p.danger) addTag('危機遺産', 'danger');
  if (p.transboundary) addTag('越境', '');
  if (p.japan) addTag('日本', '');
  if (p.coord_approx) addTag('位置は概略', '');

  setText('cardJa', p.ja || p.en);
  setText('cardEn', p.ja ? p.en : '');
  setText('cardStates', p.states_ja || p.states);
  setText('cardYear', p.year ? `${p.year}年` : null);
  setText('cardCriteria', p.criteria || null);
  setText('cardDesc', p.desc || '（概要なし）');
  const n = notes.get(String(p.id));
  $('cardPoint').hidden = !n?.note;
  $('cardNote').textContent = n?.note ?? '';

  const g = $('cardGrades');
  g.replaceChildren(document.createTextNode(gradesOf(p).join('・')));
  if (!p.japan && p.grade_source !== 'official') {
    const e = document.createElement('span');
    e.className = 'est';
    e.textContent = p.in_100 ? '（3級は出題されやすいものを選定）' : '（1級以外は推定）';
    g.append(' ', e);
  }

  const wrap = $('cardImgWrap');
  if (p.img) {
    $('cardImg').src = p.img;
    $('cardImg').alt = p.ja || p.en;
    $('cardImgCredit').href = p.img_page;
    wrap.hidden = false;
  } else {
    wrap.hidden = true;
  }
  $('cardLink').href = p.url;
  $('card').hidden = false;
  $('card').scrollTop = 0;
  if (location.hash !== `#site-${id}`) history.replaceState(null, '', `#site-${id}`);
}

function hideCard() {
  if (location.hash.startsWith('#site-')) history.replaceState(null, '', location.pathname + location.search);
  $('card').hidden = true;
  state.selected = null;
  engine?.select(null);
}

async function goTo(id) {
  const f = byId.get(id);
  if (!f) return;
  hideCard();
  if (engine) await engine.flyTo(f.geometry.coordinates);
  showCard(id);
}

function setupControls() {
  $('grade').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-grade]');
    if (!b) return;
    state.grade = b.dataset.grade;
    for (const x of $('grade').querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
    applyFilters();
  });
  $('cats').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cat]');
    if (!b) return;
    const c = b.dataset.cat;
    if (state.cats.has(c) && state.cats.size === 1) return; // 全部消えないように
    state.cats.has(c) ? state.cats.delete(c) : state.cats.add(c);
    b.setAttribute('aria-pressed', String(state.cats.has(c)));
    applyFilters();
  });
  $('random').addEventListener('click', () => {
    if (!visible.length) return;
    const f = visible[Math.floor(Math.random() * visible.length)];
    goTo(String(f.properties.id));
  });
  $('close').addEventListener('click', hideCard);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideCard(); });
  setupSearch();
}

function norm(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s・\-ー－]/g, '');
}

function setupSearch() {
  const input = $('q');
  const list = $('suggest');
  let items = [];
  let cursor = -1;

  const render = () => {
    list.replaceChildren();
    items.forEach((f, i) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === cursor));
      const dot = document.createElement('i');
      dot.className = `dot ${(f.properties.cat ?? '').toLowerCase()}`;
      const name = document.createElement('span');
      name.textContent = f.properties.ja || f.properties.en;
      const sub = document.createElement('small');
      sub.textContent = f.properties.states_ja || f.properties.states;
      li.append(dot, name, sub);
      li.addEventListener('mousedown', (e) => { e.preventDefault(); pick(i); });
      list.append(li);
    });
    list.hidden = items.length === 0;
  };
  const pick = (i) => {
    const f = items[i];
    if (!f) return;
    input.value = f.properties.ja || f.properties.en;
    items = []; render(); input.blur();
    goTo(String(f.properties.id));
  };
  input.addEventListener('input', () => {
    const q = norm(input.value);
    cursor = -1;
    items = q
      ? all.filter((f) => {
        const p = f.properties;
        return [p.ja, p.en, p.states, p.states_ja].some((v) => norm(v).includes(q));
      }).slice(0, 8)
      : [];
    render();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { cursor = Math.min(cursor + 1, items.length - 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { cursor = Math.max(cursor - 1, 0); render(); e.preventDefault(); }
    else if (e.key === 'Enter') pick(cursor < 0 ? 0 : cursor);
  });
  input.addEventListener('blur', () => { list.hidden = true; });
}

function showError(msg) {
  const el = $('error');
  el.textContent = msg;
  el.hidden = false;
}

function parseCsvLine(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}

async function loadNotes() {
  try {
    const res = await fetch('data/ja-notes.csv');
    if (!res.ok) return;
    const rows = (await res.text()).split('\n').filter((l) => l && !l.startsWith('#')).slice(1);
    for (const l of rows) {
      const [id, ja, note] = parseCsvLine(l);
      notes.set(id, { ja, note });
    }
  } catch { /* 解説がなくても地球儀は動く */ }
}

function siteFromHash() {
  const m = location.hash.match(/^#site-([\w-]+)$/);
  return m && byId.has(m[1]) ? m[1] : null;
}

async function main() {
  setupControls();
  try {
    const res = await fetch('data/sites.geojson');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const fc = await res.json();
    all = fc.features;
    await loadNotes();
    for (const f of all) {
      const n = notes.get(String(f.properties.id));
      if (n?.ja) f.properties.ja = n.ja;
    }
    byId = new Map(all.map((f) => [String(f.properties.id), f]));
  } catch (e) {
    showError(`遺産データ（data/sites.geojson）を読み込めませんでした：${e.message}。データ生成（scripts/build-data.mjs）がまだ実行されていない可能性があります。`);
    return;
  }
  applyFilters();
  const first = siteFromHash();
  if (first) showCard(first); // 地球儀の読み込みを待たずにカードを出す
  window.addEventListener('hashchange', () => { const id = siteFromHash(); if (id && id !== state.selected) goTo(id); });
  try {
    engine = await createEngine($('globe'), { onSelect: showCard });
    applyFilters();
    if (state.selected) {
      const f = byId.get(state.selected);
      engine.select(state.selected);
      engine.flyTo(f.geometry.coordinates);
    }
  } catch (e) {
    showError(`地球儀を表示できませんでした：${e.message ?? e}`);
  }
}

main();
