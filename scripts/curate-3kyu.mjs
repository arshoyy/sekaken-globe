// 3級の範囲（世界の遺産）と日本語のひとこと解説を作る。
//   node scripts/curate-3kyu.mjs
// - data/sites.geojson の英語名で照合し、data/ja-notes.csv と data/grade-flags.csv（in_100）を書き換える。
// - 公式テキスト『きほんを学ぶ世界遺産100』の目次とは未照合。出題頻度の高い遺産を選んだもの（source=curated）。
//   公式の目次ができたら grade-flags.csv を source=official で差し替える。
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');

// [英語名の正規表現, 和名（表示用・なければ空）, ひとこと解説]
const WORLD = [
  // ── 自然・複合 ──
  [/^Galápagos Islands/, '', 'エクアドル沖の火山島。ダーウィンが進化論の着想を得た島で、1978年の最初の登録の一つ。'],
  [/^Yellowstone/, '', 'アメリカ。1872年に世界初の国立公園に。間欠泉や温泉が世界最大級に集まる。最初の12件の一つ。'],
  [/^Grand Canyon/, '', 'アメリカ・アリゾナ州。コロラド川が大地を削った大峡谷で、むき出しの地層に地球の歴史が見える。'],
  [/^Yosemite/, '', 'アメリカ・カリフォルニア州。氷河が削った花崗岩の絶壁と、巨木セコイアの森。'],
  [/^Everglades/, '', 'アメリカ・フロリダ半島の大湿地。開発や水質悪化で危機遺産に記載されたことがある。'],
  [/^Hawaii Volcanoes/, '', 'アメリカ・ハワイ島。今も活動するキラウエア火山とマウナ・ロア火山。'],
  [/^Canadian Rocky Mountain Parks/, '', 'カナダ。氷河と湖の山岳景観。カンブリア紀の化石を含むバージェス頁岩がある。'],
  [/^Great Barrier Reef/, '', 'オーストラリア北東岸の世界最大のサンゴ礁。海水温の上昇による白化が課題。'],
  [/^Uluṟu-Kata Tjuṯa|^Uluru/, '', 'オーストラリア。巨大な一枚岩ウルルと先住民アボリジニの文化が評価された複合遺産。'],
  [/^Tongariro/, '', 'ニュージーランド。先住民マオリの聖地として、世界で初めて「文化的景観」で評価された複合遺産。'],
  [/^Serengeti/, '', 'タンザニアのサバンナ。ヌーやシマウマの大群が季節ごとに大移動する。'],
  [/^Kilimanjaro/, '', 'タンザニア。アフリカ最高峰（約5,895m）。赤道近くなのに山頂に氷河がある。'],
  [/^Ngorongoro/, '', 'タンザニア。巨大なカルデラに野生動物が集まる。人類の祖先の足跡化石も見つかった複合遺産。'],
  [/^Mosi-oa-Tunya/, 'ヴィクトリアの滝', 'ザンビアとジンバブエの国境。現地語で「雷鳴のとどろく水煙」。'],
  [/^Virunga/, '', 'コンゴ民主共和国。マウンテンゴリラの生息地。紛争や密猟で危機遺産に記載。'],
  [/^Okavango Delta/, '', 'ボツワナ。海に注がず内陸の砂漠で消える川がつくる大湿地。'],
  [/^Iguazu National Park/, 'イグアス国立公園（アルゼンチン）', 'アルゼンチン側。同じ滝をブラジルも別に登録している。'],
  [/^Iguaçu National Park/, 'イグアス国立公園（ブラジル）', 'ブラジル側。同じ滝をアルゼンチンも別に登録している。'],
  [/^Los Glaciares/, '', 'アルゼンチン・パタゴニア。ペリト・モレノ氷河が湖に崩れ落ちる。'],
  [/^Central Amazon Conservation/, '', 'ブラジル。アマゾン川流域の熱帯雨林と、そこに広がる生態系。'],
  [/^Ha Long Bay/, '', 'ベトナム北部。石灰岩の小島が約2,000も海に浮かぶカルスト地形。'],
  [/^Jiuzhaigou/, '', '中国・四川省。石灰を含む水がつくる、青や緑に澄んだ湖と滝が連なる。'],
  [/^Mount Taishan/, '泰山', '中国・山東省。歴代皇帝が天地を祀った聖なる山。複合遺産。'],
  [/^Sagarmatha/, '', 'ネパール。世界最高峰エベレスト（サガルマータ）を含む。'],
  [/^Komodo/, '', 'インドネシア。世界最大のトカゲ、コモドオオトカゲがすむ島々。'],
  [/^Lake Baikal/, '', 'ロシア。世界で最も古く深い湖。バイカルアザラシなど固有種が多い。'],
  [/^Göreme National Park/, 'ギョレメ国立公園とカッパドキアの岩窟群', 'トルコ。火山灰が削られた奇岩と、岩を掘った教会・住居。複合遺産。'],
  [/^Swiss Alps Jungfrau-Aletsch/, 'スイス・アルプス ユングフラウ-アレッチ', 'スイス。アルプス最大のアレッチ氷河と、ユングフラウなどの名峰。'],
  [/^Historic Sanctuary of Machu Picchu/, 'マチュ・ピチュ', 'ペルーのアンデス山中、標高約2,400mのインカ帝国の都市遺跡。周囲の自然とあわせた複合遺産。'],
  // ── アジア・オセアニアの文化 ──
  [/^The Great Wall/, '万里の長城', '中国北部。秦の始皇帝がつなげた城壁がもとだが、今残る多くは明の時代のもの。'],
  [/^Mausoleum of the First Qin Emperor/, '秦の始皇帝陵', '中国・西安。陵墓の近くから等身大の兵士や馬の像「兵馬俑」が見つかった。'],
  [/^Imperial Palaces of the Ming and Qing/, '北京と瀋陽の故宮', '中国。明・清の皇帝の宮殿。北京の紫禁城は世界最大級の木造建築群。'],
  [/^Historic Ensemble of the Potala Palace/, '', '中国・チベット自治区ラサ。ダライ・ラマの宮殿で、チベット仏教の中心。'],
  [/^Mogao Caves/, '', '中国・敦煌。シルク・ロードの要衝にある仏教の石窟群。'],
  [/^Silk Roads: the Routes Network of Chang/, 'シルク・ロード：長安－天山回廊の交易路網', '中国・カザフスタン・キルギスが共同推薦。国境を越える交易路をまとめて登録。'],
  [/^Angkor$/, 'アンコール', 'カンボジア。クメール王朝の都。アンコール・ワットはもとヒンドゥー教寺院。危機遺産から2004年に解除。'],
  [/^Borobudur/, '', 'インドネシア・ジャワ島。世界最大級の仏教寺院遺跡。'],
  [/^Bagan$/, '', 'ミャンマー。平原に数千の仏塔や寺院が並ぶ仏教遺跡。'],
  [/^Historic City of Ayutthaya/, '', 'タイ。アユタヤ王朝の都。ビルマ軍に破壊された寺院群が残る。'],
  [/^Taj Mahal/, '', 'インド・アーグラ。ムガル帝国の皇帝シャー・ジャハーンが亡き妃のために建てた白大理石の霊廟。'],
  [/^Ajanta Caves/, '', 'インド。岩山を掘った仏教石窟で、壁画は法隆寺の壁画にも影響したといわれる。'],
  [/^Kathmandu Valley/, '', 'ネパール。ヒンドゥー教と仏教の寺院や王宮が集まる盆地。'],
  [/^Ancient City of Sigiriya/, '', 'スリランカ。巨大な岩山の頂上に築かれた王宮跡。'],
  [/^Cultural Landscape and Archaeological Remains of the Bamiyan/, 'バーミヤン渓谷', 'アフガニスタン。2001年にタリバンが大仏を破壊。危機遺産。'],
  [/^Archaeological Ruins at Moenjodaro/, 'モエンジョ・ダーロ', 'パキスタン。インダス文明の計画都市の遺跡。'],
  [/^Persepolis/, '', 'イラン。アケメネス朝ペルシアの都の遺跡。'],
  [/^Meidan Emam/, 'イスファハーンのイマーム広場', 'イラン・イスファハーン。「イスファハーンは世界の半分」と称えられた広場とモスク。'],
  [/^Town of Luang Prabang/, '', 'ラオス。仏教寺院とフランス植民地時代の建物が調和する古都。'],
  [/^Sydney Opera House/, 'シドニー・オペラハウス', 'オーストラリア。ヨーン・ウツソン設計。2007年登録の20世紀建築の代表。'],
  // ── 中東・アフリカ ──
  [/^Memphis and its Necropolis/, 'ギザのピラミッド（メンフィスとその墓地遺跡）', 'エジプト。クフ王のピラミッドが最大。スフィンクスも含む。'],
  [/^Nubian Monuments from Abu Simbel/, 'アブ・シンベル神殿（ヌビア遺跡群）', 'エジプト。ラムセス2世の神殿。ダムの水没から救う国際キャンペーンが世界遺産条約のきっかけに。'],
  [/^Ancient Thebes/, '古代都市テーベと墓地遺跡', 'エジプト・ルクソール。カルナック神殿や、ツタンカーメンの墓がある王家の谷。'],
  [/^Petra$/, 'ペトラ', 'ヨルダン。ナバテア人が岩山を削って築いた都。宝物殿エル・ハズネが有名。'],
  [/^Old City of Jerusalem/, 'エルサレムの旧市街とその城壁群', '3つの宗教の聖地。ヨルダンの推薦で登録され、危機遺産に記載。'],
  [/^Site of Palmyra/, '', 'シリア。ローマ時代の隊商都市。2015年に過激派組織が破壊。危機遺産。'],
  [/^Historic Areas of Istanbul/, 'イスタンブール歴史地区', 'トルコ。アヤ・ソフィアやブルー・モスク。東西文明の交差点。'],
  [/^Medina of Fez/, '', 'モロッコ。迷路のような路地が続く、世界最大級の旧市街。'],
  [/^Timbuktu/, 'トンブクトゥ', 'マリ。サハラ交易で栄えた学問の都。泥のモスクが残る。危機遺産。'],
  [/^Rock-Hewn Churches, Lalibela/, '', 'エチオピア。岩を掘り下げてつくった教会群。最初の12件の一つ。'],
  [/^Great Zimbabwe/, '', 'ジンバブエ。石を積んだ巨大な都市遺跡。国名の由来。'],
  [/^Island of Gorée/, '', 'セネガル。奴隷貿易の拠点だった島。負の遺産。'],
  [/^Robben Island/, '', '南アフリカ。マンデラが収監された政治犯の収容所。負の遺産。'],
  // ── ヨーロッパ ──
  [/^Acropolis, Athens/, 'アテネのアクロポリス', 'ギリシャ。女神アテナを祀るパルテノン神殿（ドーリア式）。'],
  [/^Archaeological Site of Delphi/, 'デルフィの古代遺跡', 'ギリシャ。古代、アポロンの神託を受けた聖地。'],
  [/^Archaeological Site of Olympia/, '', 'ギリシャ。古代オリンピック発祥の地。'],
  [/^Historic Centre of Rome/, 'ローマ歴史地区', 'イタリア。コロッセウムやフォロ・ロマーノ。一部はバチカンと共同。'],
  [/^Vatican City/, 'バチカン市国', '国全体が世界遺産。サン・ピエトロ大聖堂。カトリックの総本山。'],
  [/^Historic Centre of Florence/, 'フィレンツェ歴史地区', 'イタリア。メディチ家の保護でルネサンスが花開いた都市。'],
  [/^Venice and its Lagoon/, 'ヴェネツィアとその潟', 'イタリア。潟の上に築かれた水の都。オーバーツーリズムと高潮が課題。'],
  [/^Piazza del Duomo, Pisa/, 'ピサのドゥオモ広場', 'イタリア。大聖堂・洗礼堂・斜塔（鐘楼）・墓所。'],
  [/^Archaeological Areas of Pompei/, 'ポンペイ', 'イタリア。79年のヴェスヴィオ火山の噴火で埋もれたローマ都市。'],
  [/^Paris, Banks of the Seine/, 'パリのセーヌ河岸', 'フランス。エッフェル塔、ノートル・ダム大聖堂（2019年火災、2024年再開）。'],
  [/^Palace and Park of Versailles/, 'ヴェルサイユ宮殿と庭園', 'フランス。太陽王ルイ14世の宮殿。鏡の間とフランス式庭園。'],
  [/^Mont-Saint-Michel/, 'モン・サン・ミシェルとその湾', 'フランス。潮の満ち引きで島になる修道院。巡礼地。'],
  [/^Chartres Cathedral/, 'シャルトル大聖堂', 'フランス。ゴシック建築の傑作。ステンドグラスの青が有名。'],
  [/^Alhambra, Generalife/, 'グラナダのアルハンブラ宮殿', 'スペイン。イスラーム王朝ナスル朝の宮殿。'],
  [/^Works of Antoni Gaudí/, 'アントニ・ガウディの作品群', 'スペイン・バルセロナ。サグラダ・ファミリア、グエル公園など。'],
  [/^Historic Centre of Cordoba/, 'コルドバ歴史地区', 'スペイン。モスクを大聖堂に改築したメスキータ。'],
  [/^Cologne Cathedral/, 'ケルン大聖堂', 'ドイツのゴシック大聖堂。高層ビル計画で2004〜06年に危機遺産。'],
  [/^Aachen Cathedral/, '', 'ドイツ。カール大帝の宮廷礼拝堂。最初の12件の一つ。'],
  [/^Palace of Westminster/, 'ウェストミンスター宮殿', 'イギリス・ロンドン。国会議事堂とビッグ・ベン、ウェストミンスター寺院。'],
  [/^Stonehenge/, 'ストーンヘンジ', 'イギリス。巨大な立石が円形に並ぶ先史時代の遺跡。'],
  [/^Tower of London/, 'ロンドン塔', 'イギリス。王宮・牢獄・処刑場として使われた城塞。'],
  [/^Auschwitz Birkenau/, 'アウシュヴィッツ・ビルケナウ', 'ポーランド。ナチス・ドイツの強制収容所。負の遺産。'],
  [/^Historic Centre of Warsaw/, 'ワルシャワ歴史地区', 'ポーランド。戦争で破壊された旧市街を、市民が「壁のひび一本まで」再建。'],
  [/^Historic Centre of Kraków/, 'クラクフ歴史地区', 'ポーランドの旧都。最初の12件の一つ。'],
  [/^Wieliczka and Bochnia/, 'ヴィエリチカ岩塩坑', 'ポーランド。岩塩を掘った坑道に、塩でできた礼拝堂がある。最初の12件の一つ。'],
  [/^Kremlin and Red Square/, 'クレムリンと赤の広場', 'ロシア・モスクワ。ねぎ坊主屋根の聖ワシリー大聖堂を含む。'],
  [/^Historic Centre of Saint Petersburg/, 'サンクト・ペテルブルク歴史地区', 'ロシア。ピョートル大帝が築いた都。エルミタージュ美術館。'],
  [/^Historic Centre of Prague/, 'プラハ歴史地区', 'チェコ。「百塔の街」。プラハ城とカレル橋。'],
  [/^Budapest/, 'ブダペスト', 'ハンガリー。ドナウ川をはさむブダとペスト。'],
  [/^Old City of Dubrovnik/, 'ドゥブロヴニク旧市街', 'クロアチア。「アドリア海の真珠」。内戦で被害を受け、危機遺産になったことがある。'],
  [/^Meteora/, 'メテオラ', 'ギリシャ。奇岩の上に建つ修道院群。複合遺産。'],
  // ── 南北アメリカ ──
  [/^Statue of Liberty/, '自由の女神像', 'アメリカ・ニューヨーク。フランスから贈られた自由の象徴。'],
  [/^Independence Hall/, '独立記念館', 'アメリカ・フィラデルフィア。独立宣言と合衆国憲法が署名された場所。'],
  [/^Pre-Hispanic City of Chichen-Itza/, 'チチェン・イッツァ', 'メキシコ。マヤ文明。春分・秋分にククルカンのピラミッドに蛇の影が現れる。'],
  [/^Pre-Hispanic City of Teotihuacan/, 'テオティワカン', 'メキシコ。「太陽のピラミッド」「月のピラミッド」がある古代都市。'],
  [/^City of Cuzco/, 'クスコ市街', 'ペルー。インカ帝国の都。インカの石組みの上にスペインの建物が建つ。'],
  [/^Lines and Geoglyphs of Nasca/, 'ナスカとパルパの地上絵', 'ペルー。上空からでないと全体がわからない巨大な地上絵。'],
  [/^Rapa Nui/, 'ラパ・ヌイ国立公園', 'チリ領イースター島。モアイ像。'],
  [/^Brasilia/, 'ブラジリア', 'ブラジル。高原に計画的につくられた首都。上空から見ると飛行機の形。'],
  [/^Old Havana/, 'オールド・ハバナ', 'キューバ。スペイン植民地時代の街並みと要塞。'],
];

const JAPAN = {
  660: '奈良県。法隆寺と法起寺。世界最古級の木造建築群。1993年、日本最初の登録。',
  661: '兵庫県。白鷺城。大天守と小天守を渡櫓でつなぐ連立式。1993年登録。',
  662: '鹿児島県。縄文杉と、標高で植物が移り変わる垂直分布。1993年登録の自然遺産。',
  663: '青森県・秋田県。人の手がほとんど入っていないブナの原生林。1993年登録の自然遺産。',
  688: '京都市・宇治市・大津市（延暦寺は滋賀）。17の寺社と城（二条城）。',
  734: '岐阜県・富山県。豪雪に耐える合掌造りの集落。住民の助け合い「結」で守る。',
  775: '広島県。核兵器の惨禍を伝える負の遺産。基準(vi)のみで登録。',
  776: '広島県。平清盛が整えた寝殿造の社殿。背後の弥山原始林も含む。',
  870: '奈良県。東大寺・興福寺・春日大社・唐招提寺・平城宮跡など8資産。',
  913: '栃木県。東照宮・二荒山神社・輪王寺の2社1寺。東照宮は権現造。',
  972: '沖縄県。首里城跡などのグスクと、聖地の斎場御嶽。登録は遺構で、復元建物は対象外。',
  1142: '三重・奈良・和歌山。吉野・大峯、熊野三山、高野山と、熊野古道などの参詣道。',
  1193: '北海道。流氷が育む、海と陸がつながる生態系。海域も含む自然遺産。',
  1246: '島根県。森林を守りながら銀を生産した鉱山と街並み。',
  1277: '岩手県。奥州藤原氏が浄土思想にもとづき築いた中尊寺金色堂・毛越寺など。',
  1321: '東京・上野の国立西洋美術館。7か国17資産、大陸をまたぐ登録。',
  1362: '東京都。大陸とつながったことのない海洋島で、独自の進化（基準ix）。東洋のガラパゴス。',
  1418: '静岡県・山梨県。信仰の対象と芸術の源泉として文化遺産。三保松原も含む。',
  1449: '群馬県。1872年の官営模範工場。フランス人ブリュナが指導。',
  1484: '8県23資産。製鉄・製鋼、造船、石炭産業。稼働中の資産も含む。軍艦島も。',
  1495: '長崎県・熊本県。禁教期に信仰を守った「潜伏」キリシタンの集落と大浦天主堂。',
  1535: '福岡県。沖ノ島は島全体が御神体。約8万点の奉献品から「海の正倉院」。',
  1574: '鹿児島県・沖縄県。アマミノクロウサギやイリオモテヤマネコ。生物多様性（基準x）。',
  1593: '大阪府。仁徳天皇陵古墳（大仙古墳）を含む49基の古墳。',
  1632: '北海道・青森・岩手・秋田の17遺跡。農耕以前の定住と精神文化。三内丸山遺跡など。',
  1698: '新潟県。機械化以前の手工業で金を生産した鉱山。2024年登録。',
  1757: '奈良県。飛鳥宮跡・藤原宮跡・高松塚古墳など19資産。2026年登録の最新。',
};

const esc = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

const fc = JSON.parse(await readFile(join(DATA, 'sites.geojson'), 'utf8'));
const feats = fc.features;
const picked = new Map(); // id -> [ja, note]
const misses = [];
for (const [re, ja, note] of WORLD) {
  const hits = feats.filter((f) => !f.properties.japan && re.test(f.properties.en.trim()));
  if (hits.length !== 1) { misses.push(`${re} → ${hits.length}件 ${hits.map((h) => h.properties.en).join(' | ')}`); continue; }
  picked.set(String(hits[0].properties.id), [ja, note]);
}
if (misses.length) { console.error('照合できなかった：\n' + misses.join('\n')); process.exit(1); }

const notes = [['unesco_id', 'ja', 'note']];
for (const [id, note] of Object.entries(JAPAN)) notes.push([id, '', note]);
for (const [id, [ja, note]] of picked) notes.push([id, ja, note]);
await writeFile(join(DATA, 'ja-notes.csv'),
  '# 日本語のひとこと解説（scripts/curate-3kyu.mjs が生成）。ja は表示名の上書き（空なら Wikidata の和名）\n'
  + notes.map((r) => r.map((v) => esc(String(v))).join(',')).join('\n') + '\n');

// grade-flags：3級（in_100）を差し替え。3級に入れたものは2級・準1級にも入れる
const flagsPath = join(DATA, 'grade-flags.csv');
const lines = (await readFile(flagsPath, 'utf8')).split('\n');
const out = [];
for (const line of lines) {
  if (!line || line.startsWith('#') || line.startsWith('unesco_id')) { out.push(line); continue; }
  const [id, , in300, in700, src] = line.split(',');
  if (src === 'japan') { out.push(line); continue; }
  const in3 = picked.has(id);
  out.push([id, in3 ? 1 : 0, in3 ? 1 : in300, in3 ? 1 : in700, 'curated'].join(','));
}
await writeFile(flagsPath, out.join('\n'));

// sites.geojson にも反映（build を回さなくても表示に効くように）
for (const f of feats) {
  const p = f.properties;
  if (p.japan) continue;
  const in3 = picked.has(String(p.id));
  p.in_100 = in3 ? 1 : 0;
  if (in3) { p.in_300 = 1; p.in_700 = 1; }
  p.grade_source = 'curated';
}
await writeFile(join(DATA, 'sites.geojson'), JSON.stringify(fc));
console.log(`3級（世界）${picked.size}件、日本 ${Object.keys(JAPAN).length}件の解説を書き出し`);
