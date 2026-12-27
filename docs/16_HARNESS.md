# 開発ハーネス・品質ゲート

## 作業フロー
1. main/作業ツリー/remoteを確認。SESSION_HANDOFF冒頭の次の作業を選び、TASKSに要件ID・期待結果・変更範囲を記す。BASE Axx、REWORK Axxは別ID。
2. 関連する仕様・既存コード・試験だけ確認。まず再現（失敗証跡）、最小限の実装、対象scopeを一度実行。失敗時は該当ケースだけ再実行し、理由を記録。検証のための試験条件緩和は禁止。
3. 実UI、物理、コード生成など該当する境界を実際に操作。合成/固定回帰/任意コース/実機は別の結果。全体は機能群の区切り/配布前だけ。性能は同一PC/版/入力/描画条件で比較。
4. 差分確認、独立レビュー、結果を記録して通常push。最新のremote headが変わったら衝突確認してから統合、force禁止。作業ツリーには他者の未push編集が存在し得る。

## コマンド（Windowsのリポジトリルート、Linuxはpythonへ置換）
| scope | コマンド（共通の前半は `python.cmd tools/quality_gate.py`） | 条件 |
|---|---|---|
| portable | `--scope portable` | ハーネス、schema、データ、V7。高速・GUI不要 |
| data | `--scope data` | パッケージ互換・安全 |
| route | `--scope route` | V7＋現行カーブ・ライン・停止・障害物・搬送候補、合成候補の検索時間・予測・動作種ログ |
| drive | `--scope drive` | ローカルのseason.wrobotでV7と通常探索を比較。合成路、予測のみ。V7の前進境界は旋回・後進の有無で判定し、通過実績を意味しない |
| core | `--scope core` | 物理/CAD/センサー/経路/Windows安全 |
| ui | `--scope ui` | 実Tk操作、固定ドット、サンプル走行、レイアウト |
| e2e | `--scope e2e --trusted-motion` | 公式ローカルデータ・MSVC・検証済み固定MOTION版。任意開始姿勢・通常/搬送、固定回帰は別 |
| visual | `--scope visual` | 全タブ2D/3Dとマット比較。実画面の目視が必須。制御コードは実行しない |
| performance | `--scope performance` | Senior各60秒、p5/p50/p95、CPU/メモリ/物理、2D/3D状態hash。p50 2D60/3D30未満はFAIL、3D60は目標 |
| release | `--scope release` | MSVC、配布ZIP展開試験。別PC検証は別 |
| all | `--scope all --trusted-motion` | 節目のみ。実機・外部検証を置き換えない |

`--list`/`--dry-run` で実行内容を確認、scopeは複数指定可。`.build/quality/<UTC>/report.json` に対象commit、dirty、OS、Python、コマンド、秒数、結果、ログ名を出す。stdoutは短く、失敗末尾だけ表示。終了0=選択ゲートすべてPASS、1=FAILあり、2=BLOCKEDあり。中断時は既完了結果を保持。依存未導入、Windows不在、未信頼MOTION、必要データなし、skip、目視未完はPASSにしない。scopeのPASSは受入IDの全条件PASSを意味しない。別PC、実機動画、ライセンスは人の証拠が必要。`tools/quality_gates.json` のacceptanceは追跡対象であり判定の置換ではない。

CIはpush/mainでportableとWindows coreを実行。最小読み取り権限、外部MOTIONコード・実機・公式資料の自動アップロードなし。GUI/GPU/実機は実環境で実行。CIを成功させるため不足依存や不合格を黙ってskipしない。GitHub Actionsのbranch protection自体はこの変更では設定しない。

マット比較には両コースのwprojectと対応する表示用PNGが必要。公式印刷PDFがローカルにある場合は `python.cmd -c "from import_season import prepare_display; prepare_display('senior'); prepare_display('junior')"` で生成できる。原寸CAD未配置時の比較は標準機体のみ。

## 独立レビュー（PR不要）
実装者と異なるCodexレビューセッション、または利用者/別レビュアーに **差分・対象要件・report.json・実画面** のみを渡す。レビュアーは変更を自動修正せず、重大度P0/P1/P2・ファイル行・再現方法・根拠・修正条件を返す。実装者が修正して対象だけ再試験。P0/P1未解決は完成不可。独立担当が使えない場合は SELF REVIEW と記載し、独立済みとはしない。レビュー自体を全小変更で強制せず、機能区切り・リリース・安全境界/UI設計変更で実施。結果はTEST_RESULTSに一行と証跡参照。

## 今の優先課題
- REWORK A02/A03: 別PCの異常22の正確な再現。実行元commit/生成C++/制御hash/MSVC/環境/初期状態/診断を比較。制御異常を隠さない。
- REWORK A04/A05: 固定ドット・目標の順序・ラインとcurve/shift/通過。通常候補で使用可能な動作と実C++互換性を確認し、同じ目標で探索時間・動作種・予測時間・走行時間・終点誤差・接触を記録。固定回帰専用経路は除外。既存比較値を改善するまで性能改善としない。
- REWORK A09/A10: 同解像度・同カメラで実画面比較。3D画質、CAD原寸/衝突差、見切れ、入力遅延、キーボード。機体サンプルの設計と実測を区別。
- REWORK A15/A16: 別PC展開・実機動画＋コードの独立holdout。未入手はBLOCKED。通常の練習動画を使用し専用走行/大量ログは必須にしない。

## 再開とトークン
TASKS冒頭に状態と要件ID、SESSION_HANDOFF冒頭に最後の検証済みcommit・次の一手・必要コマンド・阻害事項、TEST_RESULTSに新しい試験結果と証跡。受入表は変化がある項目だけ。長い過去の台帳はgrepで検索。履歴の再要約・全テストの反復・同じスクリーンショット取得を避ける。ログはGitに含めない。利用規約の制限は回避しない。次セッションは短いSTART_CODEXから再開。

## 参考にした公式資料
- [OpenAI Harness engineering](https://openai.com/index/harness-engineering/): リポジトリ内の知識と検証自動化、観測可能性。
- [Codex Prompting Guide](https://developers.openai.com/cookbook/examples/codex/codex_prompting_guide): 永続規約と個別タスク分離。
- [OpenAI Skills](https://developers.openai.com/plugins/concepts/skills): 用途別の小さな手順をskill化。
- [Anthropic long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents): 小さな増分と明確な引き継ぎ。
- [GitHub Actions workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax): scope別CI、明示権限。
