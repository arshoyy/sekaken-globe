// 世界遺産地球儀：データ生成の部品（外部依存なし・Node 20+）
// UNESCO XML の解析、Wikidata 結果の集約、級フラグの推定、GeoJSON の組み立て。

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n) => (n.toLowerCase() in ENTITIES ? ENTITIES[n.toLowerCase()] : m));
}

function unwrap(raw) {
  const cdata = raw.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return cdata ? cdata[1] : decodeEntities(raw);
}

// HTML を平文にする（概要は画面に textContent で出すので、ここでタグを落とす）
export function htmlToText(html) {
  return decodeEntities(
    String(html ?? '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

// <row> ごとに子要素をオブジェクトにする（タグ名はそのままキー）
export function parseUnescoXml(xml) {
  const rows = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let m;
  while ((m = rowRe.exec(xml))) {
    const obj = {};
    const fieldRe = /<([a-zA-Z_][\w.-]*)\b[^>]*?(?:\/>|>([\s\S]*?)<\/\1>)/g;
    let f;
    while ((f = fieldRe.exec(m[1]))) obj[f[1]] = f[2] === undefined ? '' : unwrap(f[2]).trim();
    rows.push(obj);
  }
  return rows;
}

// UNESCO の ID（"320-006" や "208bis" など）を親遺産の数字 ID に丸める
export function baseId(id) {
  const mm = String(id ?? '').trim().match(/^(\d+)/);
  return mm ? mm[1] : null;
}

const CATEGORY = { cultural: 'C', natural: 'N', mixed: 'M' };
export function normCategory(s) {
  return CATEGORY[String(s ?? '').trim().toLowerCase()] ?? null;
}

// 危機遺産：現在も危機リストに載っているものを true。
// 実データの表記ゆれに備え、"Y" 系・終わりの開いた期間（"2016-"）を危機とみなす。
export function isDanger(s) {
  const t = String(s ?? '').trim();
  if (!t) return false;
  if (/^(1|y|yes|true)$/i.test(t)) return true;
  if (/\d{4}\s*-\s*$/.test(t)) return true;
  return false;
}

export function parseCoord(lat, lon) {
  const la = parseFloat(lat), lo = parseFloat(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  if (Math.abs(la) > 90 || Math.abs(lo) > 180 || (la === 0 && lo === 0)) return null;
  return [Math.round(lo * 1e5) / 1e5, Math.round(la * 1e5) / 1e5];
}

// "Point(139.7 35.6)" → [lon, lat]
export function parseWktPoint(wkt) {
  const mm = String(wkt ?? '').match(/Point\(\s*([-\d.eE]+)\s+([-\d.eE]+)\s*\)/);
  return mm ? parseCoord(mm[2], mm[1]) : null;
}

// Wikidata の行を親 ID ごとに集約する。
// 親アイテム（P757 が数字だけのもの）を優先し、なければサイトリンク数が最大の構成資産を使う。
export function aggregateWikidata(bindings) {
  const byBase = new Map();
  for (const b of bindings) {
    const raw = b.whs?.value;
    const id = baseId(raw);
    if (!id) continue;
    const rec = {
      item: b.item?.value ?? null,
      isParent: /^\d+$/.test(String(raw).trim()),
      ja: b.jaLabel?.value ?? null,
      image: b.image?.value ?? null,
      coord: parseWktPoint(b.coord?.value),
      sitelinks: parseInt(b.sitelinks?.value ?? '0', 10) || 0,
      countriesJa: (b.countriesJa?.value ?? '').split('|').map((s) => s.trim()).filter(Boolean),
    };
    const cur = byBase.get(id);
    if (!cur) { byBase.set(id, { best: rec, maxSitelinks: rec.sitelinks, anyCoord: rec.coord }); continue; }
    cur.maxSitelinks = Math.max(cur.maxSitelinks, rec.sitelinks);
    // 座標の予備：親アイテムに座標がない遺産のため、構成資産の座標を1つ持っておく（親の座標を優先）
    if (rec.coord && (!cur.anyCoord || rec.isParent)) cur.anyCoord = rec.coord;
    const better =
      (rec.isParent && !cur.best.isParent) ||
      (rec.isParent === cur.best.isParent && rec.sitelinks > cur.best.sitelinks);
    if (better) cur.best = rec;
  }
  const out = new Map();
  for (const [id, { best, maxSitelinks, anyCoord }] of byBase) {
    out.set(id, {
      ...best,
      coord: best.coord ?? anyCoord ?? null,
      // 名前・画像は親アイテムのときだけ採用（構成資産の名前は遺産全体の名前ではないため）
      ja: best.isParent ? best.ja : null,
      image: best.isParent ? best.image : null,
      popularity: maxSitelinks,
    });
  }
  return out;
}

// 日本の遺産の公式和名：英語名のキーワードで照合する（ID の記憶違いを避けるため）
export function matchJapanName(site, jaRows) {
  const en = String(site ?? '').toLowerCase();
  for (const r of jaRows) {
    if (r.keyword && en.includes(r.keyword.toLowerCase())) return r;
  }
  return null;
}

export function parseCsv(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  if (!lines.length) return [];
  const head = splitCsvLine(lines[0]);
  return lines.slice(1).map((l) => {
    const cells = splitCsvLine(l);
    return Object.fromEntries(head.map((h, i) => [h.trim(), (cells[i] ?? '').trim()]));
  });
}

function splitCsvLine(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export function toCsv(rows, head) {
  const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [head.join(','), ...rows.map((r) => head.map((h) => esc(r[h] ?? '')).join(','))].join('\n') + '\n';
}

// 級フラグの推定：日本以外の遺産を著名度（Wikidata のサイトリンク数）で並べ、上位 100/300/700 を立てる
export function estimateGradeFlags(sites) {
  const world = sites
    .filter((s) => !s.isJapan)
    .sort((a, b) => b.popularity - a.popularity || Number(a.id) - Number(b.id));
  const rank = new Map(world.map((s, i) => [s.id, i]));
  return sites.map((s) => {
    if (s.isJapan) return { unesco_id: s.id, in_100: 1, in_300: 1, in_700: 1, source: 'japan' };
    const r = rank.get(s.id);
    return { unesco_id: s.id, in_100: r < 100 ? 1 : 0, in_300: r < 300 ? 1 : 0, in_700: r < 700 ? 1 : 0, source: 'estimated' };
  });
}

// 画像：Wikimedia Commons のファイル URL をサムネイル URL とファイルページに変換
export function commonsImage(url, width = 640) {
  if (!url) return null;
  const mm = String(url).match(/Special:FilePath\/(.+)$/);
  if (!mm) return null;
  const file = decodeURIComponent(mm[1]).replace(/ /g, '_');
  const enc = encodeURIComponent(file);
  return {
    thumb: `https://commons.wikimedia.org/wiki/Special:FilePath/${enc}?width=${width}`,
    page: `https://commons.wikimedia.org/wiki/File:${enc}`,
  };
}

export function buildFeature(row, wd, jaOfficial, flags) {
  const id = baseId(row.id_number);
  const coord = parseCoord(row.latitude, row.longitude) ?? wd?.coord ?? null;
  if (!id || !coord) return null;
  const img = commonsImage(wd?.image);
  return {
    type: 'Feature',
    id: Number(id),
    geometry: { type: 'Point', coordinates: coord },
    properties: {
      id,
      en: htmlToText(row.site),
      ja: jaOfficial?.ja || wd?.ja || null,
      ja_official: Boolean(jaOfficial),
      cat: normCategory(row.category),
      danger: isDanger(row.danger),
      year: parseInt(row.date_inscribed, 10) || null,
      criteria: (row.criteria_txt ?? '').trim(),
      states: (row.states ?? '').trim(),
      states_ja: wd?.countriesJa?.join('・') || null,
      iso: (row.iso_code ?? '').trim().toLowerCase(),
      region: (row.region ?? '').trim(),
      transboundary: String(row.transboundary ?? '').trim() === '1',
      desc: htmlToText(row.short_description),
      img: img?.thumb ?? null,
      img_page: img?.page ?? null,
      url: `https://whc.unesco.org/en/list/${id}/`,
      wikidata: wd?.item ?? null,
      in_100: flags?.in_100 ? 1 : 0,
      in_300: flags?.in_300 ? 1 : 0,
      in_700: flags?.in_700 ? 1 : 0,
      grade_source: flags?.source ?? 'none',
    },
  };
}
