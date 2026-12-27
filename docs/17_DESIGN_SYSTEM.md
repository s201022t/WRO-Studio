# WRO Studio デザインシステム（独自・Windows）
Apple HIGを主軸に情報の優先順位・アクセシビリティ・段階的開示を優先。外観の複製や複数フレームワークの導入はしない。

| 公式資料 | 採用する考え方 |
|---|---|
| [Apple HIG Layout](https://developer.apple.com/design/human-interface-guidelines/layout) | 内容の階層、可変ウィンドウ、段階開示、文字拡大 |
| [Material 3](https://m3.material.io/foundations/layout/canonical-layouts) | ウィンドウ幅に適応する主領域＋詳細 |
| [Fluent 2 Layout](https://fluent2.microsoft.design/layout) | 関連項目の近接、共通余白・トークン |
| [Carbon Spacing](https://carbondesignsystem.com/elements/spacing/overview/) | 構造化スペーシングと整列 |
| [Atlassian Spacing](https://atlassian.design/foundations/spacing/) | グループ間の一定リズム |
| [Ant Grid](https://ant.design/components/grid/) | 比率・整列。24カラム方式をTkへ強制移植しない |

## 単一トークン
実装は `design_tokens.py`、検査は `tools/test_design_tokens.py`。余白は論理単位0/4/8/12/16/24/32/48/64のみ。小余白4、ボタン内部8、グループ12/16、領域24/32。TkのフォントはDPIに応じたポイント、余白と物理mmや描画座標を混同しない。文字は日本語UIフォントの本文10pt、セクション12pt、タイトル14pt。小さい文字を増やさず拡大時は折返しとスクロール。色は意味別（surface/text/muted/control/primary/nav）。本文・操作文字のコントラスト4.5:1以上を目標。色のみで状態を伝えず、フォーカス・選択・無効・エラーを識別できること。既存Tkにない見た目のための追加ライブラリは不要。

## 構成
4画面のみ（シミュレーション/経路/機体/フィールド）。中央はコース/機体の主キャンバス、右は選択中の設定、下に実行・停止・リセットと状態。機体画面の中心はロボット単体。通常操作は明確な日本語、詳細は必要時だけ。無効な操作は無効表示＋理由、エラーは原因と次の手順。経路は目標追加→探索→候補→生成して実行。外部VS Codeは1ボタン、内蔵編集なし。リプレイ等の不要機能は追加しない。複数の主要ボタンを無条件で並べず、現在の操作に応じて主要操作を限定する。

## 検査
1366×768/1920×1080、100/125/150% DPIで全4画面、2D/3D、スクロール、フォーカス順、キーボード、ラベル欠け、メニュー・ダイアログ確認。狭幅では詳細を折りたたむ等でキャンバスを保持。画面が大きいほどキャンバスを優先。フォントDPI・キーボード・動的状態・折返しは静的検査で保証できない。`--scope ui` と `--scope visual` の実画面、変更前後の同条件画像を独立レビュアーが確認し、見切れ・読めない文字・不要操作・誤操作をP1以上で修正。設計トークンはstudio.py/dots.pyの明示paddingに適用済み。全ウィジェットの再設計、DPI実測、実画面完成判定は未実施。
