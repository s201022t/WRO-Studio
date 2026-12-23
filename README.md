# WRO Studio — Codex 開発引き継ぎ
2026-12-23 JST | 仕様パッケージ 1.0（実装済みアプリではない）

## 最初に
1. ZIPを新規の開発フォルダに展開し、既存リポジトリへ統合する場合はブランチ上で既存AGENTS.mdを尊重する。
2. Codexでそのフォルダを開き、START_CODEX.mdを指示として送る。AGENTS.mdは自動読込対象。
3. docs/01_REQUIREMENTS.mdを最上位の機能仕様として、docs/02〜07を実装契約として使う。
4. references/01は初回の歴史的報告書。後日入手したHAR/JSの確認結果は references/03_STATIC_ANALYSIS.md が優先。過去のMOTIONレビューも当時のスナップショット。
5. schemas/ と examples/ は新規設計の契約と合成サンプル。実機測定値ではない。python tools/validate_examples.py で検証可能（jsonschema必要）。
6. docs/08_ACCEPTANCE.md の全必須試験を実施。実機試験未実施なら「未検証」と明示。

目標：日常の競技C++編集はVS Codeのみ。ロボットを選択し、フィールドを選び、走行・停止・リセット。経路指定→検索→生成→即実行。写真/動画＋任意CADからChatGPT/Codexがロボット定義を生成、通常走行動画＋同一プログラムから補正定義を生成。アプリはこれらを取り込みシミュレーションする。AI APIや専用チャットUI不要。

既存資産の状態は references/04_EXISTING_ASSETS.md。参考サイトのソース・モデル・マット・HARそのものは再配布しない。自作資産を使う。

## 自律進行と再開
AGENTS.md末尾の規約に従い、トークン消費を抑え、TASKS.md / SESSION_HANDOFF.md / TEST_RESULTS.mdを定期更新。通常の判断は自律進行。余計なブランチ・PRは作らない。制限に達して停止した場合、Codexの自動再起動/自動解除は保証できないが、再開時に同一作業を続ける。再開指示例：「SESSION_HANDOFF.mdとTASKS.mdを読み、未完の作業を続行。追加の指示待ちをせず全必須機能と試験を完了してください。」

開発中のアプリは [Windows 操作手順](docs/09_USAGE.md) を参照してください。現在の試験状況は TEST_RESULTS.md にあります。
