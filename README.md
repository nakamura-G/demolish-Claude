# 重機解体

スマホのブラウザで遊ぶ、3Dの解体・資源回収・自動化ゲーム。
大槌ひとつから廃墟の街を壊し、瓦礫をかき集めて売り、道具と重機を買い、更地に工場を建てて自動化を広げる。

遊ぶ：https://nakamura-g.github.io/demolish-Claude/ （iPhoneはSafariの共有ボタン →「ホーム画面に追加」で全画面・オフライン対応。進み具合は端末に自動保存）

- ひと続きの世界。はじめに動けるのは崖の上の廃屋だけ。更地にするたびに道が開き、住宅街・駅・高架道路・団地・工場地帯・港・オフィス街・高層街へ広がる
- 奥の丘にそびえる巨大廃墟は、はじめから見えていて、最後に本当に壊せる（遠くの建物は絵ではなく、壊せる建物そのもの）
- 廃墟は32か所。すべて構造も壊れ方も違う
- 大槌・電動ハンマー・ミニショベルから、全高40mの要塞解体機まで12種類
- 現場にコンベアを敷いて、瓦礫を回収口まで自動で運べる。かき込み機・自動グラップル・破砕/磁選/AI選別ゲート・ダンプ積み場
- リヤカー、クローラー運搬車、吸引車、グラップルなど運搬の機械も段階的に増える
- 更地はそのまま工場用地。コンベアでつないで、破砕・選別・圧縮・ブロック製造・出荷。離れた所からも、動いている様子が見える

使用ライブラリ：three.js 0.180.0（MIT、lib/LICENSE）、書体 Saira Condensed（SIL OFL、lib/LICENSE-saira.txt）

## 素材（すべて CC0）
- Poly Haven：worn_mossy_plasterwall, cracked_concrete_wall, dirty_concrete, gravel_embedded_concrete, red_bricks_04, damaged_plaster, dirt, concrete_debris, rubble, rust_coarse_01, peeling_painted_wall, rough_concrete, old_planks_02, brown_planks_09 ／ モデル exterior_aircon_unit ／ 空と環境光 kloofendal_48d_partly_cloudy_puresky
- ambientCG：PaintedMetal001, PaintedMetal006, Metal005, Metal025, CorrugatedSteel003, CorrugatedSteel005, RoofingTiles013A, Asphalt022, Grass004
- 主人公と大槌の3Dモデル（`assets/worker.glb`）は nakamura-G が制作
- 建物・重機・工場・音は、すべてこのゲームのために作ったもの（3D形状は `js/`、音はその場で合成）
