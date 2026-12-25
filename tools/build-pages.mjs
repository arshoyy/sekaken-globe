// 検索から人が来る入口として、読めるページ（静的HTML）を guide/ に書き出す。AIなし。
// 入力：data/sites.geojson, data/questions.json, data/ja-notes.csv, data/affiliate.json
// 実行：node tools/build-pages.mjs  （データ更新や問題追加のあとに1回）
// scripts/ に置かないのは、scripts/ の変更でデータ生成の Actions が動くため。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const BASE = 'https://arshoyy.github.io/sekaken-globe/';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const geo = JSON.parse(rd('data/sites.geojson')).features.map((f) => f.properties);
const qd = JSON.parse(rd('data/questions.json'));
const aff = JSON.parse(rd('data/affiliate.json'));
const notes = new Map();
for (const line of rd('data/ja-notes.csv').split('\n')) {
  if (!line || line.startsWith('#') || line.startsWith('unesco_id')) continue;
  const [id, ja, ...rest] = line.split(',');
  notes.set(id, { ja, note: rest.join(',') });
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CAT = { C: '文化遺産', N: '自然遺産', M: '複合遺産' };
const name = (p) => notes.get(p.id)?.ja || p.ja || p.en;
const qBySite = new Map();
for (const q of qd.questions) if (q.site) (qBySite.get(q.site) || qBySite.set(q.site, []).get(q.site)).push(q);

const tag = (aff.amazon_tag || '').trim();
const amazon = (q) => `https://www.amazon.co.jp/s?k=${encodeURIComponent(q)}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}`;
function books(grade) {
  const list = aff.books.filter((b) => !grade || b.grade === grade);
  if (!list.length) return '';
  return `<section class="books"><h2>公式の本で仕上げる</h2>
<p>このサイトの問題は自作で、公式テキストの目次とは照合していません。本番の言い回しに慣れるには、公式テキストと過去問題集を1冊ずつ持っておくのが近道です。</p>
<ul>${list.map((b) => `<li><a href="${esc(amazon(b.q))}" target="_blank" rel="${tag ? 'sponsored nofollow noopener' : 'noopener'}">${esc(b.title)}</a><small>${esc(b.kind)}</small></li>`).join('')}</ul>
${tag ? '<p class="pr">※ このリンクは広告（Amazonアソシエイト）です。購入されると運営者に紹介料が入ります。</p>' : ''}</section>`;
}

function quiz(q) {
  return `<details class="q"><summary>${esc(q.q)}</summary><p><b>答え：${esc(q.opts[0])}</b><br>${esc(q.exp)}</p></details>`;
}

function page({ path, title, desc, h1, lead, body, grade = '3' }) {
  const url = BASE + path;
  return `<!doctype html>
<html lang="ja"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${BASE}icons/icon-512.png"><meta property="og:locale" content="ja_JP">
<meta name="twitter:card" content="summary">
<link rel="icon" type="image/png" sizes="192x192" href="../icons/icon-192.png">
<link rel="stylesheet" href="guide.css">
</head><body><div class="wrap">
<nav class="crumbs"><a href="../">地球儀</a><a href="../drill.html">ドリル</a><a href="./">3級の勉強ガイド</a></nav>
<h1>${esc(h1)}</h1>
<p class="lead">${lead}</p>
${body}
<p class="cta"><a href="../drill.html">3級ドリルで確認する（無料・登録なし）→</a></p>
${books(grade)}
<footer>データ：UNESCO World Heritage Centre（© UNESCO）・Wikidata（CC0）。問題と解説は学習用の自作で、公式の過去問ではありません。最新の出題範囲は<a href="https://www.sekaken.jp/" target="_blank" rel="noopener">世界遺産検定の公式サイト</a>で確かめてください。</footer>
</div></body></html>
`;
}

function siteRow(p) {
  const qs = qBySite.get(p.id) || [];
  const note = notes.get(p.id)?.note;
  return `<article class="site" id="s${esc(p.id)}">
<h3>${esc(name(p))}</h3>
<p class="meta">${esc(p.states_ja || p.states)}・${esc(CAT[p.cat] || '')}・${esc(p.year)}年登録${p.danger ? '・危機遺産' : ''}</p>
${note ? `<p>${esc(note)}</p>` : ''}
${qs.map(quiz).join('')}
<p class="links"><a href="../#site-${esc(p.id)}">地球儀で場所を見る</a>　<a href="${esc(p.url)}" target="_blank" rel="noopener">UNESCO公式（英語）</a></p>
</article>`;
}

mkdirSync(new URL('../guide/', import.meta.url), { recursive: true });
const out = (f, s) => writeFileSync(new URL('../guide/' + f, import.meta.url), s);

const japan = geo.filter((p) => p.japan).sort((a, b) => a.year - b.year || a.id - b.id);
const world = geo.filter((p) => p.in_100 && !p.japan).sort((a, b) => (a.states_ja || '').localeCompare(b.states_ja || '', 'ja') || a.year - b.year);
const kiso = qd.questions.filter((q) => q.sec === 'k');
const jiji = qd.questions.filter((q) => q.sec === 's');

out('japan.html', page({
  path: 'guide/japan.html',
  title: `日本の世界遺産${japan.length}件 一覧と覚え方｜世界遺産検定3級`,
  desc: `日本の世界遺産${japan.length}件を登録年順に、ひとこと解説と確認問題つきで。世界遺産検定3級は日本の遺産が全件範囲です。`,
  h1: `日本の世界遺産 ${japan.length}件`,
  lead: `3級では日本の遺産がすべて範囲に入ります。登録年の順に並べ、各遺産に「ひとことで言うと」と確認問題をつけました。問題をタップすると答えが出ます。`,
  body: `<p class="count">文化遺産 ${japan.filter((p) => p.cat === 'C').length}件・自然遺産 ${japan.filter((p) => p.cat === 'N').length}件</p>` + japan.map(siteRow).join('\n'),
}));

out('world.html', page({
  path: 'guide/world.html',
  title: `世界遺産検定3級 世界の遺産${world.length}件まとめ（国別）`,
  desc: `3級で出題されやすい世界の遺産${world.length}件を国別に。ひとこと解説、確認問題、地球儀での場所つき。`,
  h1: `3級によく出る世界の遺産 ${world.length}件`,
  lead: `公式テキスト『世界遺産100』に出てきやすい遺産を選び、国ごとに並べました（公式の目次とは照合していません）。場所が思い浮かばないものは「地球儀で場所を見る」から確かめられます。`,
  body: world.map(siteRow).join('\n'),
}));

out('kiso.html', page({
  path: 'guide/kiso.html',
  title: '世界遺産検定3級 基礎知識・時事の要点（一問一答）',
  desc: `世界遺産条約、登録の流れ、登録基準など、3級の基礎知識を一問一答${kiso.length + jiji.length}問で。`,
  h1: '基礎知識と時事の要点',
  lead: '本番では4分の1ほどが基礎知識です。条約・機関・登録の流れは確実に取れるようにしておくと、合格ラインの60点がぐっと近くなります。問題をタップすると答えが出ます。',
  body: `<h2>基礎知識（${kiso.length}問）</h2>${kiso.map(quiz).join('')}<h2>その他・時事（${jiji.length}問）</h2>${jiji.map(quiz).join('')}`,
}));

out('index.html', page({
  path: 'guide/',
  title: '世界遺産検定3級の勉強ガイド｜地球儀と無料ドリルで覚える',
  desc: '世界遺産検定3級を、日本の遺産・世界の遺産・基礎知識の3つに分けて、無料で確認できるまとめ。地球儀で場所を見ながら覚えられます。',
  h1: '世界遺産検定3級の勉強ガイド',
  lead: '3級は日本の遺産すべてと、世界の主な遺産が範囲です。場所が分からないまま名前だけ覚えると取りこぼしやすいので、このサイトでは地球儀で場所を見てからドリルで確かめる順番をすすめています。',
  body: `<h2>3つの範囲から始める</h2>
<ul class="hub">
<li><a href="japan.html">日本の世界遺産 ${japan.length}件</a><small>全件が範囲。登録年の順に</small></li>
<li><a href="world.html">世界の遺産 ${world.length}件</a><small>国別。よく出るものを中心に</small></li>
<li><a href="kiso.html">基礎知識と時事</a><small>条約・機関・登録基準を一問一答で</small></li>
</ul>
<h2>進め方の例</h2>
<ol><li>日本の遺産を登録年順に一通り読む</li><li>世界の遺産を、地球儀で地域ごとに見る</li><li>ドリルの「ミニ模試」で全体を確かめ、「苦手だけ」で仕上げる</li></ol>
<p>試験の形式・日程・受検料は年によって変わるので、申し込む前に公式サイトで確かめてください。</p>`,
}));

writeFileSync(new URL('../guide/guide.css', import.meta.url), `:root{color-scheme:light dark;--bg:light-dark(#f6f4ee,#11161f);--card:light-dark(#fff,#1a2130);--ink:light-dark(#16202e,#e9edf4);--sub:light-dark(#5b6474,#9ba6b8);--line:light-dark(#dcd8cd,#2c3546);--ai:light-dark(#1d3f7a,#8fb0ea)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.75 system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif}
.wrap{max-width:760px;margin:0 auto;padding:20px max(4vw,14px) 48px}a{color:var(--ai)}
.crumbs{display:flex;gap:14px;font-size:14px;margin-bottom:8px}h1{font-size:1.6rem;line-height:1.35;margin:.4em 0}.lead{color:var(--sub)}
h2{font-size:1.2rem;margin-top:2em;border-bottom:1px solid var(--line);padding-bottom:4px}
.site{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 16px;margin:12px 0}.site h3{margin:0;font-size:1.05rem}
.meta{color:var(--sub);font-size:14px;margin:2px 0 6px}.links{font-size:14px}
details.q{border-top:1px dashed var(--line);padding:6px 0}details.q summary{cursor:pointer;font-weight:600}details.q p{margin:6px 0 0}
.hub li{margin:8px 0}.hub small,.books small{display:block;color:var(--sub);font-size:13px}
.cta a{display:inline-block;background:var(--ai);color:light-dark(#fff,#0f1622);padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:700}
.books{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:4px 16px 12px;margin-top:24px}.pr{font-size:13px;color:var(--sub)}
footer{margin-top:32px;font-size:13px;color:var(--sub)}
`);

// sitemap と robots
const urls = ['', 'drill.html', 'drill2.html', 'guide/', 'guide/japan.html', 'guide/world.html', 'guide/kiso.html'];
writeFileSync(new URL('../sitemap.xml', import.meta.url), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${BASE}${u}</loc></url>`).join('\n')}
</urlset>
`);
writeFileSync(new URL('../robots.txt', import.meta.url), `User-agent: *\nAllow: /\nSitemap: ${BASE}sitemap.xml\n`);
console.log(`guide: 日本${japan.length} 世界${world.length} 基礎${kiso.length} 時事${jiji.length} / amazon_tag=${tag ? 'あり' : 'なし'}`);
