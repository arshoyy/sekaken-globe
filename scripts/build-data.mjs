#!/usr/bin/env node
// 世界遺産地球儀：UNESCO XML ＋ Wikidata を結合して data/sites.geojson を作る（年1回のバッチ）
//
//   node scripts/build-data.mjs                 … ネットから取得して生成
//   node scripts/build-data.mjs --offline DIR   … DIR/unesco.xml と DIR/wikidata.json を使う（テスト用）
//
// 取得に失敗したら、ダミーを作らずに終了コード 1 で止まる。
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseUnescoXml, aggregateWikidata, baseId, matchJapanName, parseCsv, toCsv,
  estimateGradeFlags, buildFeature,
} from './lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data');
const UA = 'sekaken-globe/0.1 (personal study app; https://github.com/arshoyy)';
const UNESCO_URLS = ['https://whc.unesco.org/en/list/xml', 'https://whc.unesco.org/en/list/xml/'];
const SPARQL = 'https://query.wikidata.org/sparql';
const QUERY = `
SELECT ?item ?whs ?jaLabel ?image ?coord ?sitelinks
       (GROUP_CONCAT(DISTINCT ?countryJa; separator="|") AS ?countriesJa) WHERE {
  ?item wdt:P757 ?whs .
  OPTIONAL { ?item rdfs:label ?jaLabel FILTER(LANG(?jaLabel) = "ja") }
  OPTIONAL { ?item wdt:P18 ?image }
  OPTIONAL { ?item wdt:P625 ?coord }
  OPTIONAL { ?item wikibase:sitelinks ?sitelinks }
  OPTIONAL { ?item wdt:P17 ?country . ?country rdfs:label ?countryJa FILTER(LANG(?countryJa) = "ja") }
}
GROUP BY ?item ?whs ?jaLabel ?image ?coord ?sitelinks`;

async function fetchText(url, opts = {}, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...opts, headers: { 'User-Agent': UA, ...(opts.headers ?? {}) } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      last = e;
      console.warn(`  取得失敗 (${i + 1}/${tries}) ${url}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
  }
  throw last;
}

async function loadSources(offlineDir) {
  if (offlineDir) {
    return {
      xml: await readFile(join(offlineDir, 'unesco.xml'), 'utf8'),
      wd: JSON.parse(await readFile(join(offlineDir, 'wikidata.json'), 'utf8')),
    };
  }
  let xml = null;
  for (const u of UNESCO_URLS) {
    try { xml = await fetchText(u, { headers: { Accept: 'application/xml,text/xml' } }); break; } catch { /* 次の URL */ }
  }
  if (!xml || !/<row\b/.test(xml)) throw new Error('UNESCO XML を取得できなかった（ボット対策・URL 変更の可能性）');
  const body = new URLSearchParams({ query: QUERY, format: 'json' });
  const wdText = await fetchText(SPARQL, {
    method: 'POST',
    body,
    headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  return { xml, wd: JSON.parse(wdText) };
}

async function main() {
  const offIdx = process.argv.indexOf('--offline');
  const offlineDir = offIdx > 0 ? process.argv[offIdx + 1] : null;
  const outDir = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : DATA;

  console.log('1) 取得');
  const { xml, wd } = await loadSources(offlineDir);
  const rows = parseUnescoXml(xml);
  const bindings = wd?.results?.bindings ?? [];
  console.log(`  UNESCO XML: ${rows.length} 行 / Wikidata: ${bindings.length} 行`);
  if (rows.length < 1000 && !offlineDir) throw new Error(`UNESCO XML の件数が少なすぎる（${rows.length}）`);

  // 同じ親 ID が複数行あれば先頭を採用（代表点1点に正規化）
  const byId = new Map();
  for (const r of rows) {
    const id = baseId(r.id_number);
    if (id && !byId.has(id)) byId.set(id, r);
  }
  const wdMap = aggregateWikidata(bindings);

  console.log('2) 日本の遺産の公式和名');
  const jaRows = parseCsv(await readFile(join(DATA, 'ja-official-names.csv'), 'utf8'));
  const japan = [];
  const sites = [];
  for (const [id, r] of byId) {
    const isJapan = String(r.iso_code ?? '').toLowerCase().split(/[,\s]+/).includes('jp');
    const jaOfficial = isJapan ? matchJapanName(r.site, jaRows) : null;
    if (isJapan) japan.push({ id, en: r.site, ja: jaOfficial?.ja ?? null, year: r.date_inscribed });
    sites.push({ id, row: r, isJapan, jaOfficial, popularity: wdMap.get(id)?.popularity ?? 0 });
  }

  console.log('3) 級フラグ');
  await mkdir(outDir, { recursive: true });
  const flagsPath = join(outDir, 'grade-flags.csv');
  let flagRows = existsSync(flagsPath) ? parseCsv(await readFile(flagsPath, 'utf8')) : [];
  const kept = flagRows.find((r) => r.source === 'official' || r.source === 'curated')?.source;
  const hasOfficial = kept === 'official';
  if (kept) {
    console.log(`  ${kept} の行があるので grade-flags.csv をそのまま使う（推定し直さない。curated は scripts/curate-3kyu.mjs で作り直す）`);
  } else {
    flagRows = estimateGradeFlags(sites);
    await writeFile(flagsPath, '# 級フラグ。source=official（または curated）の行が1つでもあれば build は推定し直さない（公式テキスト目次ベースに差し替えるときはこの形式で）\n'
      + toCsv(flagRows, ['unesco_id', 'in_100', 'in_300', 'in_700', 'source']));
  }
  const flagMap = new Map(flagRows.map((r) => [String(r.unesco_id), {
    in_100: r.in_100 === '1' || r.in_100 === 1, in_300: r.in_300 === '1' || r.in_300 === 1,
    in_700: r.in_700 === '1' || r.in_700 === 1, source: r.source,
  }]));

  console.log('4) GeoJSON');
  const overrides = new Map();
  const ovPath = join(DATA, 'coord-overrides.csv');
  if (existsSync(ovPath)) {
    for (const r of parseCsv(await readFile(ovPath, 'utf8'))) overrides.set(String(r.unesco_id), r);
  }
  const features = [];
  const dropped = [];
  const approx = [];
  for (const s of sites) {
    let f = buildFeature(s.row, wdMap.get(s.id), s.jaOfficial, flagMap.get(s.id));
    if (!f && overrides.has(s.id)) {
      const o = overrides.get(s.id);
      f = buildFeature({ ...s.row, latitude: o.lat, longitude: o.lon }, wdMap.get(s.id), s.jaOfficial, flagMap.get(s.id));
      if (f) { f.properties.coord_approx = true; approx.push(`${s.id} ${o.note}`); }
    }
    if (f) { f.properties.japan = s.isJapan; features.push(f); } else dropped.push({ id: s.id, en: s.row.site });
  }
  features.sort((a, b) => a.id - b.id);

  const count = (fn) => features.filter(fn).length;
  const dangerRaw = {};
  for (const r of byId.values()) { const k = String(r.danger ?? '').slice(0, 20); dangerRaw[k] = (dangerRaw[k] ?? 0) + 1; }
  const report = {
    generated_at: new Date().toISOString(),
    sources: { unesco: UNESCO_URLS[0], wikidata: SPARQL },
    total: features.length,
    by_category: { C: count((f) => f.properties.cat === 'C'), N: count((f) => f.properties.cat === 'N'), M: count((f) => f.properties.cat === 'M') },
    danger: count((f) => f.properties.danger),
    with_ja: count((f) => f.properties.ja),
    with_image: count((f) => f.properties.img),
    grade: { in_100: count((f) => f.properties.in_100), in_300: count((f) => f.properties.in_300), in_700: count((f) => f.properties.in_700) },
    grade_source: kept ?? 'estimated',
    japan_count: japan.length,
    japan_unmatched_official_name: japan.filter((j) => !j.ja).map((j) => `${j.id} ${j.en}`),
    japan,
    dropped_no_coord: dropped,
    coord_from_overrides: approx,
    danger_raw_values: dangerRaw,
  };

  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'sites.geojson'), JSON.stringify({ type: 'FeatureCollection', features }));
  await writeFile(join(outDir, 'build-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`  ${features.length} 件（文化 ${report.by_category.C}・自然 ${report.by_category.N}・複合 ${report.by_category.M}、危機 ${report.danger}）`);
  console.log(`  日本 ${japan.length} 件（公式和名なし ${report.japan_unmatched_official_name.length}）、座標なしで除外 ${dropped.length}`);
}

main().catch((e) => { console.error('失敗:', e.message); process.exit(1); });
