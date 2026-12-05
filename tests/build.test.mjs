// node --test tests/  … データ生成のテスト（オフラインの見本データで）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseId, isDanger, htmlToText, estimateGradeFlags, parseWktPoint } from '../scripts/lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('ID の丸め', () => {
  assert.equal(baseId('320-006'), '320');
  assert.equal(baseId('208bis'), '208');
  assert.equal(baseId('abc'), null);
});

test('危機・概要・座標', () => {
  assert.equal(isDanger('Y'), true);
  assert.equal(isDanger('2016-'), true);
  assert.equal(isDanger('1994-2001'), false);
  assert.equal(isDanger(''), false);
  assert.equal(htmlToText('<p>a &amp; b</p><script>x</script>'), 'a & b\nx');
  assert.deepEqual(parseWktPoint('Point(139.7 35.6)'), [139.7, 35.6]);
});

test('級の推定は日本を全級・世界を著名度順', () => {
  const sites = [
    { id: '1', isJapan: true, popularity: 0 },
    ...Array.from({ length: 800 }, (_, i) => ({ id: String(i + 2), isJapan: false, popularity: 1000 - i })),
  ];
  const f = estimateGradeFlags(sites);
  assert.equal(f[0].in_100, 1);
  assert.equal(f.filter((r) => r.in_100 && r.source === 'estimated').length, 100);
  assert.equal(f.filter((r) => r.in_300 && r.source === 'estimated').length, 300);
  assert.equal(f.filter((r) => r.in_700 && r.source === 'estimated').length, 700);
});

test('見本データから GeoJSON を作る', () => {
  const out = mkdtempSync(join(tmpdir(), 'globe-'));
  execFileSync(process.execPath, [join(ROOT, 'scripts/build-data.mjs'), '--offline', join(ROOT, 'tests/fixtures'), '--out', out]);
  const g = JSON.parse(readFileSync(join(out, 'sites.geojson'), 'utf8'));
  const rep = JSON.parse(readFileSync(join(out, 'build-report.json'), 'utf8'));
  const by = Object.fromEntries(g.features.map((f) => [f.properties.id, f.properties]));
  assert.equal(g.features.length, 5);
  assert.equal(by['660'].ja, '法隆寺地域の仏教建造物');           // 公式和名が Wikidata より優先
  assert.equal(by['660'].ja_official, true);
  assert.match(by['660'].img, /Horyu-ji_East\.jpg/);
  assert.equal(by['660'].desc, 'There are around 48 Buddhist monuments & more.');
  assert.equal(by['1321'].japan, true);                         // 越境でも日本を含めば日本の遺産
  assert.equal(by['1321'].desc.includes('<'), false);
  assert.equal(by['200'].danger, true);
  assert.equal(by['200'].ja, null);                             // 構成資産の名前は使わない
  assert.equal(by['274'].cat, 'M');
  assert.equal(by['274'].states_ja, 'ペルー');
  assert.deepEqual(g.features.find((f) => f.id === 999).geometry.coordinates, [10.5, 20.25]); // Wikidata 座標で補完
  assert.equal(rep.japan_count, 2);
  assert.equal(by['660'].in_100, 1);
});
