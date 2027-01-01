// 値段と性能の表。お金の単位は円、重さは kg
import { SHAPES as H } from './looks.js';
// 瓦礫の種類。yen は破片1個の買い取り額（石25円は作者の指定。2.37）。重さや大きさでは変えない。
// 先の敷地ほど建物が大きく、石そのものも大きいので、sizeMul 倍で買い取る（最初の4軒は1倍）。kg は縮尺1の時の、破片1個のだいたいの重さ
export const MATS = {
  con: { name: 'コンクリート', yen: 25, kg: 190, col: '#b9b2a4' }, brick: { name: 'れんが・瓦', yen: 40, kg: 125, col: '#b0664a' }, wood: { name: '木材', yen: 60, kg: 45, col: '#a98455' }, steel: { name: '鉄', yen: 150, kg: 40, col: '#8a96a3' }, copper: { name: '銅線', yen: 800, kg: 6, col: '#d98348' },
};
export const MAT_KEYS = Object.keys(MATS);
export const sizeMul = w => { const m = (w / .7) ** 3; return m < 1.25 ? 1 : Math.max(2, Math.round(m)); };
export const MAT_OF = []; for (const k of [H.CHUNK, H.BLOCK, H.SLAB, H.SPLIT, H.PLATE, H.CHIP, H.BIT]) MAT_OF[k] = 0; for (const k of [H.BRICK, H.CLUSTER, H.TILE]) MAT_OF[k] = 1; MAT_OF[H.PLANK] = MAT_OF[H.TIMBER] = 2; for (const k of [H.REBAR, H.BEAM, H.SHEET]) MAT_OF[k] = 3; MAT_OF[H.CABLE] = 4;

// 道具と重機。size は中型ショベルを1とした実寸の倍率。lift は運べる数の下限（縮尺の大きい敷地でも、猫車の45個より少なくしない）
export const TOOLS = [
  { id: 'hammer', name: '大槌', cls: 'man', price: 0, feel: '一振りごとに壁を崩す', text: '両手で振るう鉄の大槌。タップした所を殴る。', stat: [1, 1, 1] },
  { id: 'drill', name: '電動ハンマー', cls: 'man', price: 16000, feel: '倒した方向を連続で砕く', text: '右のパッドを倒した方向へ向いて、休まず砕き続ける。', stat: [2, 1, 2] },
  { id: 'mini', lift: 50, name: 'ミニショベル', cls: 'exc', price: 96000, size: .5, speed: 5.6, max: 1.0, feel: '引っかいて、すくって、運ぶ', text: '小さくてもアームの力は人の何十倍。手前に引くとがっつり削れる。', stat: [3, 2, 3] },
  { id: 'rear', lift: 60, name: 'リヤカー', cls: 'car', bed: 'rear', man: true, tab: 'haul', price: 110000, size: .62, speed: 3.6, max: 1.7, feel: '近づくだけで、荷台に山盛り', text: '瓦礫のそばへ押して行くと、勝手に積み上がる。回収口で「投入」。', stat: [0, 2, 3] },
  { id: 'crawl', lift: 100, name: 'クローラー運搬車', cls: 'car', bed: 'crawl', tab: 'haul', price: 160000, size: 1, speed: 5.4, max: 1.6, feel: '瓦礫の上を、ものともせず進む', text: '履帯で瓦礫の山を踏み越え、積みながら走る。', stat: [0, 4, 4] },
  { id: 'skid', lift: 70, name: 'スキッドステアローダー', cls: 'ldr', skid: true, tab: 'haul', price: 140000, size: .5, nim: 1.5, speed: 7.4, max: 1.05, feel: 'その場でくるりと回る', text: '狭い所へ入り込み、すくって、すぐ引き返す。', stat: [1, 3, 7] },
  { id: 'loader', lift: 110, tab: 'haul', name: 'ホイールローダー', cls: 'ldr', price: 190000, size: .72, speed: 6.2, max: 1.2, feel: '走るだけで瓦礫が山になる', text: '壊すのは苦手。集めて運ぶ速さは別次元。', stat: [1, 4, 5] },
  { id: 'vac', lift: 150, name: '吸引車', cls: 'car', bed: 'vac', tab: 'haul', price: 260000, size: 1.1, speed: 5, max: 1.5, feel: '瓦礫が次々と、管へ吸い込まれる', text: '近づくだけで、小石も大きな塊も一気に吸う。仕上げに強い。', stat: [0, 6, 3] },
  { id: 'mid', lift: 120, name: '中型ショベル', cls: 'exc', price: 220000, size: 1, speed: 4.7, max: 1.42, feel: '壁を部屋ごとえぐり取る', text: '主力機。二階建てなら屋根まで届く。', stat: [5, 4, 3] },
  { id: 'dozer', tab: 'haul', name: 'ブルドーザー', cls: 'doz', price: 340000, size: 1.1, speed: 5.4, max: 1.35, feel: '山ごと押して穴へ流し込む', text: 'すくわない。敷地の端から端まで、押して押して押し込む。', stat: [1, 6, 4] },
  { id: 'grap', lift: 160, name: 'グラップル付きショベル', cls: 'exc', grab: true, pow: .7, tab: 'haul', price: 290000, size: 1.05, speed: 5, max: 1.42, feel: '鉄骨も大きな塊も、わしづかみ', text: '「すくう」で周りの瓦礫をまとめてつかむ。壊す力は控えめ。', stat: [3, 6, 4] },
  { id: 'ball', name: '鉄球クレーン', cls: 'crn', price: 440000, size: 1.15, speed: 3.6, max: .95, feel: '遠心力で壁を突き破る', text: '腕先を振ると、鉄球が遅れて突っ込む。高い所ほど効く。', stat: [7, 0, 2] },
  { id: 'long', lift: 140, name: 'ロングアーム解体機', cls: 'exc', price: 800000, size: 1.5, l1: 8.6, l2: 6.2, wide: 1.15, speed: 4, max: 1.05, feel: '高い階を上からほどいていく', text: '長い腕で、見上げる高さの階へ直接届く。', stat: [7, 5, 3] },
  { id: 'bigldr', lift: 260, tab: 'haul', name: '大型ホイールローダー', cls: 'ldr', price: 1400000, size: 1.7, speed: 6.6, max: 1.35, feel: '一度に何十トンもさらう', text: '高層ビルの瓦礫も、数往復で片付ける。', stat: [2, 8, 6] },
  { id: 'bigcr', lift: 320, name: '大型クローラーダンプ', cls: 'car', bed: 'crawl', big: 4.5, tab: 'haul', price: 1100000, size: 3, speed: 5.6, max: 1.9, feel: '通った跡に、瓦礫が残らない', text: '建物ひとつ分の瓦礫を、走りながら積み込む。', stat: [0, 9, 5] },
  { id: 'titan', lift: 240, name: '超大型解体機', cls: 'exc', price: 2900000, size: 2.7, l1: 6.6, l2: 4.4, wide: 1.25, speed: 4.4, max: 1.4, feel: 'ひとかきで一階分が消える', text: 'これまでの苦労が嘘のように、ビルが崩れていく。', stat: [8, 8, 4] },
  { id: 'gigaldr', lift: 600, tab: 'haul', name: '超巨大ローダー', cls: 'ldr', price: 9600000, size: 8, speed: 6.8, max: 1.35, feel: '瓦礫の山が、一杯で消える', text: 'タイヤだけで家より高い。丘の瓦礫をさらうための一台。', stat: [3, 10, 6] },
  { id: 'giga', lift: 500, name: '要塞解体機', cls: 'exc', price: 19000000, size: 8, l1: 6.8, l2: 4.6, wide: 1.3, speed: 4.6, max: 1.45, giant: true, feel: '建物ではなく、山を削る', text: '全高25m、通路と階段を備えた動く要塞。ひとかきで家が一軒消える。', stat: [10, 10, 4] },
];
export const TOOL = Object.fromEntries(TOOLS.map(t => [t.id, t]));
// デバッグ用。店の「壊す」のいちばん下に0円で出す。目標には出さない
TOOL.tank = { id: 'tank', name: '超巨大戦車', cls: 'tank', price: 0, size: 1, max: 1, feel: '一発で建物ごと吹き飛ばす', text: 'カメラを向けた先に砲塔が向く。照準の所へ、発砲ボタンで撃つ。走れば建物を踏み潰す。設計図から組み上げた、昔の重機。', stat: [10, 0, 5] };
// 人が手で使う運ぶ道具（作者の指定。個数は敷地の縮尺で変えない）。R=拾う広さ, rate=1秒に積む個数, run=走る速さの倍率。猫車の番号 snow は昔の保存のまま
export const CARRY = [
  { id: 'hand', name: '手で運ぶ', price: 0, cap: 1, R: 1.15, rate: 3, run: 1.32 },
  { id: 'sack', name: 'ガラ袋', price: 300, cap: 3, R: 1.2, rate: 5, run: 1.26, text: '白い編み袋。口を両手でつかんで運ぶ。' },
  { id: 'pail', name: 'バケツ', price: 900, cap: 6, R: 1.25, rate: 7, run: 1.2, text: '両手に1つずつ下げる、めっきの丸バケツ。' },
  { id: 'crate', name: '収穫かご', price: 1800, cap: 10, R: 1.3, rate: 10, run: 1.12, text: '畑で使う丈夫なコンテナ。腰の前で抱える。' },
  { id: 'tarp', name: '運搬シート', price: 3000, cap: 16, R: 1.7, rate: 14, run: .95, text: '厚手のシートに載せて、角を握って引きずる。' },
  { id: 'dolly', name: '小型台車', price: 4800, cap: 30, R: 1.5, rate: 20, run: 1.06, text: '取っ手付きの台車。平らな荷台に山積みにして押す。' },
  { id: 'snow', name: '猫車', price: 10000, cap: 45, R: 1.6, rate: 26, run: .98, text: '工事現場の一輪車。深い荷台で、人の手ではいちばん運べる。' },
];
export const TOTE = Object.fromEntries(CARRY.map(c => [c.id, c]));
// 現場の設備（どの敷地にも付いてくる）
export const GEAR = [
  ...CARRY.slice(1).map(c => ({ id: c.id, name: c.name, tab: 'haul', max: 1, price: [c.price], tote: c.cap, text: `${c.text}一度に<b>${c.cap}個</b>。` })),
  { id: 'rolls', name: '破砕ローラー', max: 1, price: [72000], text: '回収口の底で、瓦礫をかみ砕く。買い取り額が25%上がる。' },
  { id: 'auto', name: '自動回収車', max: 3, price: [210000, 720000, 3200000], text: '人の乗らない小型ローダー。散らばった瓦礫を拾い、回収口か、回収口へつながるコンベアの近い方へ運び続ける。' },
  { id: 'speed', name: 'コンベアの高速化', max: 4, price: [32000, 160000, 720000, 3200000], text: '現場に敷いたコンベア・かき込み機・自動グラップルが、すべて速くなる。' },
];
// 現場に敷くラインの設備。price は 2.11 までの保存を精算する時だけ使う（今の値段は GEAR）
export const LINE = {
  belt: { name: 'コンベア', price: 400, s: 1, text: '指でなぞって回収口までつなぐ。瓦礫を押し込めば、あとは勝手に運ぶ' },
  rake: { name: 'かき込み機', price: 10000, s: 2, text: '周りの瓦礫を腕でかき寄せ、矢印の先のコンベアへ流す' },
  crush: { name: '破砕ゲート', price: 16000, s: 1, gate: true, bonus: .4, mats: [0, 1, 2], text: 'コンベアの上に置く。通ったコンクリート・れんが・木材の値段が40%上がる' },
  mag: { name: '磁選ゲート', price: 27000, s: 1, gate: true, bonus: .6, mats: [3, 4], text: 'コンベアの上に置く。通った鉄と銅の値段が60%上がる' },
  crane: { name: '自動グラップル', price: 50000, s: 2, text: '広い範囲の瓦礫をつかみ、近くのコンベアへ下ろし続ける' },
  dump: { name: 'ダンプ積み場', price: 72000, s: 2, edge: true, text: '敷地の端に置く、もう1つの出口。ダンプが遠くの処理場へ運び、30%高く売れる' },
  scan: { name: 'AI選別ゲート', price: 100000, s: 1, gate: true, bonus: .25, mats: [0, 1, 2, 3, 4], text: 'コンベアの上に置く。すべての瓦礫の値段が25%上がる' },
};
// 設備は店で買い切り。どの敷地でも、持っている台数だけ何度でも置ける（コンベアは最初から使い放題）
GEAR.splice(1, 0, ...Object.entries({ rake: [28000, 64000, 140000, 320000, 720000, 1600000], crush: [40000, 360000], mag: [56000, 480000], crane: [120000, 480000, 2000000], dump: [150000, 880000], scan: [300000, 2400000] }).map(([id, price]) => ({ id, name: LINE[id].name, line: true, max: price.length, price, text: LINE[id].text })));
// 工場の設備
export const yen = n => '¥' + Math.round(n).toLocaleString('ja-JP');
export const yenS = n => n >= 1e8 ? '¥' + (n / 1e8).toFixed(n >= 1e9 ? 1 : 2) + '億' : n >= 1e6 ? '¥' + Math.round(n / 1e4).toLocaleString('ja-JP') + '万' : yen(n);
export const ton = kg => kg >= 1e6 ? (kg / 1000).toLocaleString('ja-JP', { maximumFractionDigits: 0 }) : (kg / 1000).toFixed(1);
