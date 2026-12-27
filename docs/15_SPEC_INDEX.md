# 仕様索引（現行の入口）
全必須機能は初回完成版の範囲。内部の実装順を分けるだけで、機能を削除しない。

## 優先順位と矛盾の解消
1. 最新のユーザー指示。2. [統合改修](../WRO_STUDIO_REWORK.md) の追加・修正要件。3. [統合仕様](../DEVELOPMENT_SPEC.md) と [初期要求](01_REQUIREMENTS.md)。4. 下記の個別設計・schema・合成例。古い記録は証拠であり現行命令ではない。
- VS Code：外部プロジェクトをワンクリックで開くのは必須。エディタ内蔵は不要。倍速、コマ送り、リプレイ、ゴースト、専用走行補正モードは不要。Resetで再実行。内部探索の高速化は必要。
- 通常の検証済みpushは許可済み。承認例外は現行AUTONOMOUS_POLICYのみ。固定回帰経路は汎用探索の成果と混同しない。
- 性能は統合仕様21節の2D60/3D60目標、通常3D30以上。環境・測定法・p50/p95を区別。A20/21と改修A09を同一IDにしない。

| 対象 | 要件の入口 | 実装の起点 |
|---|---|---|
| C++/MOTION・安全 | [04](04_MOTION_CPP.md)、統合11–14節、改修1・6節 | host.py、runner.cpp、hal/、winjob.py、world.py |
| 物理・機体・CAD | [02](02_ARCHITECTURE.md)、統合7–10・13節、改修4節 | scene.py、cad.py、world.py、contacts.py |
| 経路/V7・固定ドット | [06](06_ROUTE_OPTIMIZATION.md)、[14](14_V7.md)、統合15節、改修2節 | route.py/.mjs、dots.py、line_network.py、legacy/diffdrive-cad/competition/ |
| UI・描画 | [07](07_UI_UX.md)、[17](17_DESIGN_SYSTEM.md)、統合18節、改修3節 | studio.py、viewport.py、design_tokens.py |
| フィールド・採点 | [11](11_SEASON.md)、統合3–6節、改修5節 | import_season.py、competition.py |
| データ/共有/補正 | [03](03_DATA_FORMAT.md)、[05](05_VIDEO_CALIBRATION.md)、[12](12_AI.md)、統合16–19節 | packages.py、records.py、data_tool.py、schemas/、examples/ |
| 配布とライセンス | [09](09_USAGE.md)、[13](13_LICENSES.md)、統合20–21節 | setup.cmd、start.cmd、build_release.py |

受入IDは初期仕様 [BASE A01–A25](08_ACCEPTANCE.md)、改修 [REWORK A01–A16](../WRO_STUDIO_REWORK.md#8-必須受入テスト実ui操作自動回帰) の二系統。両方保持する。結果は [10](10_ACCEPTANCE_STATUS.md)、試験証跡は [TEST_RESULTS](../TEST_RESULTS.md)、現在の優先順位は [TASKS](../TASKS.md)。履歴は必要時のみ参照。
