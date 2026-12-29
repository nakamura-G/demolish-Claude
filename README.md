# 重機解体

スマホのブラウザで遊ぶ、3Dの解体・資源回収・自動化ゲーム。
大槌ひとつから廃墟の街を壊し、瓦礫をかき集めて売り、道具と重機を買い、更地に工場を建てて自動化を広げる。

遊ぶ：https://nakamura-g.github.io/demolish-Claude/ （iPhoneはSafariの共有ボタン →「ホーム画面に追加」で全画面・オフライン対応。進み具合は端末に自動保存）

- 街区8つ、敷地21か所。すべて構造も壊れ方も違う廃墟
- 大槌・電動ハンマー・ミニショベルから、鉄球クレーン・超大型解体機まで10種類
- 更地はそのまま工場用地。コンベアでつないで、破砕・選別・圧縮・ブロック製造・出荷

使用ライブラリ：three.js 0.180.0（MIT、lib/LICENSE）、書体 Saira Condensed（SIL OFL、lib/LICENSE-saira.txt）

## 素材（すべて CC0）
- Poly Haven：worn_mossy_plasterwall, cracked_concrete_wall, dirty_concrete, gravel_embedded_concrete, red_bricks_04, damaged_plaster, dirt, concrete_debris, rubble, rust_coarse_01, peeling_painted_wall, rough_concrete, old_planks_02, brown_planks_09 ／ モデル exterior_aircon_unit, rollershutter_door, concrete_road_barrier_02, utility_box_01 ／ 環境光 abandoned_tank_farm_03
- ambientCG：PaintedMetal001, PaintedMetal006, Metal005, Metal025, CorrugatedSteel003, CorrugatedSteel005, RoofingTiles013A, Asphalt022, Grass004
- 建物・重機・工場・人・音は、すべてこのゲームのために作ったもの（3D形状は `js/`、音はその場で合成）
