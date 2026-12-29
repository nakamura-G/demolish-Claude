# 重機解体 試作版 開発メモ

目的：**瓦礫を掻き集める快感**と**破壊の爽快感**の検証。優先順位は 1.掻き集め 2.破壊 3.操作性 4.スマホでの軽さ 5.見た目。工場・重機購入・広大なマップはまだ入れない。

## 決まり
- 返答は日本語で、短く、結論から。
- 作者は iPhone だけで遊ぶ（PCはWindows、Macなし）。公開は GitHub Pages（`main` のルート）。作者はホーム画面のアプリを**タスクキルして開き直すだけ**で更新を受け取る。この流れを壊さない。
- コミットの作者は `nakamura-G <nakamura-G@users.noreply.github.com>`。`main` に直接でよい。
- 重機が触れただけで瓦礫が消える・自動で吸い込まれる・走るだけで壊れる仕様にはしない。
- 実在メーカーの名前や意匠は使わない。
- `nakamura-G/demolish-ChatGPT` は別物。混ぜない。

## 更新の手順
1. `index.html` の `data-v="x.y"` を上げる（**これを上げないと届かない**）。ファイルを足したら同じ `index.html` の `#files` にも足す。`service-worker.js` は触らなくてよい。
2. `python3 tools/check_update.py` が ALL OK。
3. push して1〜2分後に公開URLで確認。

## ファイル
- `js/physics.js` 瓦礫の物理（球の位置ベース計算。止まった瓦礫は眠る）。バケットの断面 `BUCKET` と、中に入った瓦礫の記憶 `inB`
- `js/building.js` 建物セル、支えの計算 `solve`、落ちる塊 `islands`、現場 `SITES`
- `js/excavator.js` 重機の見た目・関節・走行・バケットの動き（モードは open / closed / dump）
- `js/looks.js` 質感と瓦礫の形 ／ `js/effects.js` 粉塵・小片・音 ／ `js/main.js` 進行・入力・回収機・HUD
- `tools/auto.js` 自動プレイ。ページ上で読み込むと `__g.demolish(9000)` と `__g.cycle()` が使える（`window.__g` は確認用の入口）

## 手触りの勘どころ
- 押さえた場所まで持ち上げて運び、真上から突き立てる（`planted`）。低いまま動かすと瓦礫を押しのけて集まらない。
- 抱えて旋回する速さの上限（`10.5 / r`）を上げると、運ぶ途中でこぼれる。
- `CLOSED` はバケットの口が水平になる角度。大きくすると付け根側からこぼれる。
