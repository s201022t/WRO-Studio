# セッション引継ぎ（初期状態）
更新日：2026-12-23 JST
現在：仕様ZIPを作成。アプリ実装未着手。
次の1手：T01。作業ツリー・利用可能な既存資産・技術選定を確認して進める。
ブランチ：未指定。現在の作業ブランチを維持し、不要なPR/branchを作らない。
完了：仕様・スキーマ・合成サンプル作成。
未完：アプリ全機能、Windows実機、物理・実機精度の検証。
再開時に追記：変更ファイル、直近テスト、失敗原因、決定・根拠、次の実装手順、未解決事項、未コミット差分。

## 2026-12-23 22:43 JST
利用者確認済み C:\Users\dench\Documents\work\WRO-Studio main。未コミット。git status -sb と git diff を確認。packages.py、test_packages.py、requirements.txt、.gitignore、decisions/001-local.md を追加し tools/validate_examples.py の文字コードを修正。試験は TEST_RESULTS.md。PowerShell で $env:PYTHONPATH='.deps' を設定し & "$HOME\AppData\Local\Python\pythoncore-3.12-64\python.exe" -m unittest で再試験。次は T01 の ../WRO2027/Robot/include 依存調査と MSVC ホスト適合試験。信頼確認前に外部ソースをビルドしない。T02 部分実装、T03以降未着手。
22:47 host.py runner.cpp winjob.py world.py probe.py test_job.py test_world.py を追加。T03/04部分実装。次はUI接続と低速合成条件の閉ループ試験。承認範囲は decisions/002-host.md。
## 2026-12-23 22:51 JST
T05/06/08 部分実装。start.cmd、studio.py、route.py、route.mjs、route_probe.py、test_ui.py。V7 competition/engine.mjs をそのままNodeから呼ぶ。実行は python -X utf8 route_probe.py。成功条件と制限は TEST_RESULTS.md。次はプロジェクト内の生成ソースと補正の紐付け、個別パッケージ読込、接触モデル。全変更は main 上未コミット。
## 2026-12-23 22:55 JST
T02/T04〜T08継続。contacts.py records.py ui_probe.py を追加。平面矩形の押し出しと壁、機体/フィールド/補正の個別入出力、寸法・配置とseed変更、補正比較・適合検査、.wrun 出力。次はサーボ・3D接触とCAD。アプリは start.cmd。オフライン試験は既存 .deps と Python 3.12、Node 24、MSVC2019。機体を変更してもホスト合成係数は固定。実機設定/リポジトリには変更なし。
23:02 JST SceneをMuJoCoに変更、CADと仮想サーボに対応。decisions/003-scene.md参照。次はA22と最新UI再試験。
23:06 A22 完了。verify_firmware.py にて d43dae1 固定版の許可済み二種ホスト試験とmotion2350ビルド。ツールは .build/pio 内、再配布禁止。次はタイヤ力・センサーと異常試験。
## 2026-12-23 23:28 JST
main・既存差分維持。Studioは start.cmd で起動。docs/09_USAGE.md、docs/10_ACCEPTANCE_STATUS.md と decisions/004-validation.md 参照。タブ式UI、V7検索と候補走行比較、状態復元、立体動力学、CAD、補正比較、走行記録、全32件前後の自動試験群を追加。試験用コードは承認済み d43dae1 固定。実機と外部送信は操作していない。次は最終再試験と残件の確認。実機走行動画は作業ツリーにない。
## 23:29 JST 最新
全体試験33件・V7 14件・サンプル5件成功。UI統合試験も完走。現在の main の未コミット変更を保持、実行中の試験プロセスなし。操作は docs/09_USAGE.md、証跡は docs/evidence/studio-route.jpg と TEST_RESULTS.md。再開時は git status -sb、git diff --stat の後 docs/10_ACCEPTANCE_STATUS.md の残件を参照。次は複雑場面と150%DPIの計測、ライン網経路・曲線の校正条件の検証。実機検証には同一ソースと独立走行動画が必要。外部への再配布は権利確認前に行わない。
