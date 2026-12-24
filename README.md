# WRO Studio

Windows で競技用の C++ をシミュレーションし、経路候補、接触、得点、走行誤差を調べるローカルアプリです。

1. Python 3.12 x64（Tk 付き）、Node.js 24 を用意します。外部MOTIONのビルドには Visual Studio の C++ デスクトップ開発環境とWindows SDKも必要です。
2. 初回に setup.cmd を実行します。公式資料と Season.step が揃う開発環境では season.cmd でローカルデータを作ります。
3. start.cmd で起動します。資料がない場合は合成デモを開けます。生成済みの .wproject は「開く」から利用できます。
4. 初回は「シミュレーション」でサンプルを選択し「実行」。配布ZIPではビルド済みC++、ソース版では内蔵Pythonを使います。どちらも導入確認用の独立した直進制御です。
5. MOTION の include を選び、信頼できるコードだけを確認して実行します。PC での実行は完全には隔離されません。

[操作と配布](docs/09_USAGE.md) ・ [競技資料と制約](docs/11_SEASON.md) ・ [AIでデータ作成](docs/12_AI.md) ・ [受入状況](docs/10_ACCEPTANCE_STATUS.md) ・ [実測記録](TEST_RESULTS.md)

競技判定と実機モデルには暫定設定があります。実機との定量比較は未検証です。開発を再開する際は AGENTS.md、DEVELOPMENT_SPEC.md、AUTONOMOUS_POLICY.md、SESSION_HANDOFF.md と TASKS.md を参照してください。
