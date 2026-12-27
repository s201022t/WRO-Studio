---
name: wro-route-review
description: V7互換・ライン/カーブ・MOTION生成・経路探索速度と実行精度の調査、検証で使用。
---
1. docs/14_V7.md、統合仕様15節、改修1/2節と対象route/テストを確認。固定回帰例を汎用探索に混ぜない。
2. `python.cmd tools/quality_gate.py --scope route`。信頼済みMOTION・実コースは `--scope e2e --trusted-motion`。
3. 探索時間、動作種、停止/通過、予測と実走行時間、終点誤差、接触、同じ目標で比較。未対応API/実機精度を断定しない。
4. 差分レビューでコード生成、符号、停止、候補ランキング、失敗表示、キャンセルを検査。
