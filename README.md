# 世界遺産グローブ（世界遺産検定の学習用）

3D地球儀に全世界遺産をプロットし、検定の級（3級／2級／準1級／1級）と種別で絞り込めるWebアプリ。静的サイト（ビルド不要、`data/sites.geojson` を読むだけ）。

> 仮置き：新規リポジトリ（例 `arshoyy/sekaken-globe`）ができるまで claude-notify の `apps/sekaken-globe/` に置いている。移すときはこのフォルダと `.github/workflows/sekaken-globe-data.yml` をそのまま持っていく（ワークフローの `working-directory` と `paths` を直す）。

## 動かし方
```
cd apps/sekaken-globe
python3 -m http.server 8000   # → http://localhost:8000/
```
地図（MapLibre GL JS 5.6.0・CARTO dark-matter）とフォントは CDN から読む。

## データの作り方（年1回、世界遺産委員会の後）
- GitHub Actions の `sekaken-globe-data` を手動実行（または `scripts/` を変更して push）。
- 中身：`node scripts/build-data.mjs`
  1. UNESCO 公式 XML（https://whc.unesco.org/en/list/xml）を取得
  2. Wikidata SPARQL で P757（世界遺産ID）を持つアイテムを取得。構成資産のサブID（`320-006` など）は親IDに丸め、名前・画像は親アイテムのものだけ使う
  3. 日本の遺産の和名は `data/ja-official-names.csv`（文化庁の一覧の表記）を優先
  4. 代表点1点（UNESCO XML の座標、なければ Wikidata の座標）で GeoJSON 化
  5. 件数・日本の遺産・公式和名の照合漏れ・座標なしで除外したものを `data/build-report.json` に出す
- 取得に失敗したら、ダミーは作らずに失敗で止まる。
- テスト：`node --test tests/build.test.mjs`（オフラインの見本データ）

## 級フィルター
- 公式に公開されているのは件数だけ（3級＝日本全＋世界100、2級＝日本全＋世界300、準1級＝日本全＋世界700、1級＝全件）。
- `data/grade-flags.csv`（unesco_id, in_100, in_300, in_700, source）を独立した入力にしている。
  - いまは **推定**：日本以外を Wikidata のサイトリンク数（各言語版 Wikipedia の記事数＝著名度の代わり）で並べ、上位100/300/700。画面に「推定」と出す。
  - 公式テキスト『世界遺産100／300／700』の目次を UNESCO ID に突合した CSV ができたら、`source=official` で同じ形式に差し替える。`official` の行が1つでもあれば build は推定し直さない。

## 描画エンジン
`js/engine-maplibre.js` だけが MapLibre に依存する。`createEngine(container, { onSelect })` → `{ setData, select, flyTo }` の形を守れば、globe.gl などに差し替えられる。

## 出典・ライセンス
- 遺産データ：UNESCO World Heritage Centre（© UNESCO）。各遺産の UNESCO 公式ページへリンクしている。
- 和名・画像・国名：Wikidata（CC0）。画像は Wikimedia Commons（画像ごとのライセンス。カードからファイルページへリンク）。UNESCO の画像は使っていない。
- 地図：© OpenStreetMap contributors、© CARTO。
