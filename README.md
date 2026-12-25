# 世界遺産グローブ（世界遺産検定の学習用）

3D地球儀に全世界遺産をプロットし、検定の級（3級／2級／準1級／1級）と種別で絞り込めるWebアプリ。静的サイト（ビルド不要、`data/sites.geojson` を読むだけ）。
公開：https://arshoyy.github.io/sekaken-globe/

- **地球儀**（`index.html`）：3級の遺産にはカードに日本語の「ひとことで言うと」（`data/ja-notes.csv`）が出る。`#site-<UNESCO ID>` で特定の遺産を開ける。
- **スマホアプリ（PWA）**：Safari／Chromeで開いて「ホーム画面に追加」。`sw.js` がアプリ本体・遺産データ・見た地図をオフライン用に保存する。アプリのファイルを変えたら `sw.js` の `VERSION` を上げる。
- **ドリル**（`drill.html`）：3級の4択112問。ミニ模試（本番の配点比率どおり）・分野別・苦手だけ・未回答から。解説の「地球儀で場所を見る」から該当の遺産へ飛ぶ。記録はブラウザの localStorage。

## 動かし方
```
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

## 3級の範囲（世界の遺産）と日本語解説
- `node scripts/curate-3kyu.mjs` が、出題されやすい世界の遺産約100件を英語名で照合し、`grade-flags.csv` の in_100（source=curated）と `data/ja-notes.csv` を書き出す。公式テキストの目次とは未照合なので画面にもそう出している。
- build は source=curated / official の行があれば推定し直さない。年1回のデータ更新のあとは curate-3kyu.mjs も実行する。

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

## 検索の入口（まとめページ）と参考書リンク
- `node tools/build-pages.mjs` が `guide/`（3級の勉強ガイド・日本の遺産・世界の遺産・基礎知識）と `sitemap.xml`・`robots.txt` を書き出す。問題やデータを変えたら実行し直す。`scripts/` に置かないのは、そこを変えるとデータ生成の Actions が動くため。
- 参考書の案内は `data/affiliate.json`。`amazon_tag` が空なら紹介料の付かない普通のリンクで、広告表記も出ない。Amazonアソシエイトに登録したら tag を入れて実行し直すと、`rel="sponsored"` と「広告です」の表記が付く。

## 2級ドリル
- `drill2.html` が `data/questions-2kyu.json`（自作200問：基礎40・日本45・アジア/オセアニア30・ヨーロッパ40・アフリカ/中東22・南北アメリカ23）を読む。記録は localStorage の `isan2-v1`（3級とは別）。
- 2026-12-25 に1問ずつ見直し済み。2026年登録の3件はUNESCOの決定と報道で確認。原爆ドームの問いは「被爆当時の建物名」に直した。公式の過去問ではない。
