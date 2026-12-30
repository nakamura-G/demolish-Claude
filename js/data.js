// 値段と性能の表。お金の単位は円、重さは kg
import { SHAPES as H } from './looks.js';
// 瓦礫の種類: そのまま売る時の 1kg あたりの値段
export const MATS = {
  con: { name: 'コンクリート', yen: 14, col: '#b9b2a4' }, brick: { name: 'れんが・瓦', yen: 24, col: '#b0664a' }, wood: { name: '木材', yen: 52, col: '#a98455' }, steel: { name: '鉄', yen: 260, col: '#8a96a3' }, copper: { name: '銅線', yen: 3200, col: '#d98348' },
};
export const MAT_KEYS = Object.keys(MATS);
export const MAT_OF = []; for (const k of [H.CHUNK, H.BLOCK, H.SLAB, H.SPLIT, H.PLATE, H.CHIP, H.BIT]) MAT_OF[k] = 0; for (const k of [H.BRICK, H.CLUSTER, H.TILE]) MAT_OF[k] = 1; MAT_OF[H.PLANK] = MAT_OF[H.TIMBER] = 2; for (const k of [H.REBAR, H.BEAM, H.SHEET]) MAT_OF[k] = 3; MAT_OF[H.CABLE] = 4;

// 道具と重機。size は中型ショベルを1とした実寸の倍率
export const TOOLS = [
  { id: 'hammer', name: '大槌', cls: 'man', price: 0, feel: '一振りごとに壁を崩す', text: '両手で振るう鉄の大槌。タップした所を殴る。', stat: [1, 1, 1] },
  { id: 'drill', name: '電動ハンマー', cls: 'man', price: 90000, feel: 'なぞった所を連続で砕く', text: '右のパッドでなぞった線に沿って、休まず砕き続ける。', stat: [2, 1, 2] },
  { id: 'mini', name: 'ミニショベル', cls: 'exc', price: 380000, size: .5, speed: 5.6, max: 1.0, feel: '引っかいて、すくって、運ぶ', text: '小さくてもアームの力は人の何十倍。手前に引くとがっつり削れる。', stat: [3, 2, 3] },
  { id: 'loader', name: 'ホイールローダー', cls: 'ldr', price: 1300000, size: .72, speed: 6.2, max: 1.2, feel: '走るだけで瓦礫が山になる', text: '壊すのは苦手。集めて運ぶ速さは別次元。', stat: [1, 4, 5] },
  { id: 'mid', name: '中型ショベル', cls: 'exc', price: 4200000, size: 1, speed: 4.7, max: 1.42, feel: '壁を部屋ごとえぐり取る', text: '主力機。二階建てなら屋根まで届く。', stat: [5, 4, 3] },
  { id: 'dozer', name: 'ブルドーザー', cls: 'doz', price: 9500000, size: 1.1, speed: 5.4, max: 1.35, feel: '山ごと押して穴へ流し込む', text: 'すくわない。敷地の端から端まで、押して押して押し込む。', stat: [1, 6, 4] },
  { id: 'ball', name: '鉄球クレーン', cls: 'crn', price: 24000000, size: 1.15, speed: 3.6, max: .95, feel: '遠心力で壁を突き破る', text: '腕先を振ると、鉄球が遅れて突っ込む。高い所ほど効く。', stat: [7, 0, 2] },
  { id: 'long', name: 'ロングアーム解体機', cls: 'exc', price: 65000000, size: 1.5, l1: 8.6, l2: 6.2, wide: 1.15, speed: 4, max: 1.05, feel: '高い階を上からほどいていく', text: '長い腕で、見上げる高さの階へ直接届く。', stat: [7, 5, 3] },
  { id: 'bigldr', name: '大型ホイールローダー', cls: 'ldr', price: 110000000, size: 1.7, speed: 6.6, max: 1.35, feel: '一度に何十トンもさらう', text: '高層ビルの瓦礫も、数往復で片付ける。', stat: [2, 8, 6] },
  { id: 'titan', name: '超大型解体機', cls: 'exc', price: 260000000, size: 2.7, l1: 6.6, l2: 4.4, wide: 1.25, speed: 4.4, max: 1.4, feel: 'ひとかきで一階分が消える', text: 'これまでの苦労が嘘のように、ビルが崩れていく。', stat: [8, 8, 4] },
  { id: 'gigaldr', name: '超巨大ローダー', cls: 'ldr', price: 1800000000, size: 8, speed: 6.8, max: 1.35, feel: '瓦礫の山が、一杯で消える', text: 'タイヤだけで家より高い。丘の瓦礫をさらうための一台。', stat: [3, 10, 6] },
  { id: 'giga', name: '要塞解体機', cls: 'exc', price: 4500000000, size: 8, l1: 6.8, l2: 4.6, wide: 1.3, speed: 4.6, max: 1.45, giant: true, feel: '建物ではなく、山を削る', text: '全高40m、通路と階段を備えた動く要塞。ひとかきで家が一軒消える。', stat: [10, 10, 4] },
];
export const TOOL = Object.fromEntries(TOOLS.map(t => [t.id, t]));
export const TUNE_MAX = 3, tunePrice = (t, lv) => Math.round((t.price || 60000) * [.35, .6, 1][lv] / 10000) * 10000;   // 改造: 1段ごとに力・速さ・量が上がる
// 現場の設備（どの敷地にも付いてくる）
export const GEAR = [
  { id: 'rolls', name: '破砕ローラー', max: 1, price: [650000], text: '回収口の底で、瓦礫をかみ砕く。買い取り額が25%上がる。' },
  { id: 'auto', name: '自動回収車', max: 3, price: [2600000, 14000000, 80000000], text: '人の乗らない小型ローダー。散らばった瓦礫を拾って回収口へ運び続ける。' },
];
// 工場の設備
export const yen = n => '¥' + Math.round(n).toLocaleString('ja-JP');
export const yenS = n => n >= 1e8 ? '¥' + (n / 1e8).toFixed(n >= 1e9 ? 1 : 2) + '億' : n >= 1e6 ? '¥' + Math.round(n / 1e4).toLocaleString('ja-JP') + '万' : yen(n);
export const ton = kg => kg >= 1e6 ? (kg / 1000).toLocaleString('ja-JP', { maximumFractionDigits: 0 }) : (kg / 1000).toFixed(1);
