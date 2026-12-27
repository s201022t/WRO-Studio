# WRO Studio

Windows で競技用の C++ をシミュレーションし、経路候補、接触、得点、走行誤差を調べるローカルアプリです。

1. Python 3.12 x64（Tk 付き）、Node.js 24 を用意します。外部MOTIONのビルドには Visual Studio の C++ デスクトップ開発環境とWindows SDKも必要です。
2. 初回に setup.cmd を実行します。公式資料と Season.step が揃う開発環境では season.cmd でローカルデータを作ります。
3. start.cmd で起動します。資料がない場合は合成デモを開けます。生成済みの .wproject は「開く」から利用できます。
4. 初回は「シミュレーション」でサンプルを選択し「実行」。配布ZIPではビルド済みC++、ソース版では内蔵Pythonを使います。どちらも導入確認用の独立した直進制御です。
5. MOTION の include を選び、信頼できるコードだけを確認して実行します。PC での実行は完全には隔離されません。

[操作と配布](docs/09_USAGE.md) ・ [競技資料と制約](docs/11_SEASON.md) ・ [AIでデータ作成](docs/12_AI.md) ・ [受入状況](docs/10_ACCEPTANCE_STATUS.md) ・ [実測記録](TEST_RESULTS.md)

競技判定と実機モデルには暫定設定があります。実機との定量比較は未検証です。開発を再開する際は AGENTS.md、DEVELOPMENT_SPEC.md、AUTONOMOUS_POLICY.md、SESSION_HANDOFF.md と TASKS.md を参照してください。

## 競技コースでの操作

「フィールド」でコース、「機体」でロボットを選びます。「機体付き」は両方を変更します。「経路」で固定ドットを置き、目標を順番にクリックして「経路検索」。候補と生成コードを確認し、「生成して実行」で信頼できるMOTIONを実行します。外部C++はPC上の別プロセスで動きます。

[旧V7との対応](docs/14_V7.md) と [統合改修の検証状況](docs/10_ACCEPTANCE_STATUS.md#統合改修の受入再判定) を参照してください。公式画像・参考形状・実機CAD・実機ソースは配布物に含みません。工具の固定走行例は開発時の回帰試験専用です。暫定得点は公式判定を保証しません。

## 開発者向け

[開発入口](AGENTS.md) ・ [仕様索引](docs/15_SPEC_INDEX.md) ・ [品質ゲートと再開](docs/16_HARNESS.md) ・ [UIデザイン規約](docs/17_DESIGN_SYSTEM.md)。`python.cmd tools/quality_gate.py --list` で対象試験を選べます。通常は変更箇所だけ、節目で統合試験を実施します。
