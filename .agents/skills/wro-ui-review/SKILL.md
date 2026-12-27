---
name: wro-ui-review
description: WRO StudioのUI、アクセシビリティ、描画、実画面の独立レビューに使用。
---
1. docs/17_DESIGN_SYSTEM.md、design_tokens.pyを基準に対象画面を確認。
2. `python.cmd tools/quality_gate.py --scope ui --scope visual`。承認済み固定MOTION版の比較だけ `--trusted-motion`。
3. 画像は実画面のみ。同条件before/after、4画面、2D/3D、DPI、入力、フォーカス、見切れを確認。目視できなければBLOCKED。
4. 独立レビューではP0/P1/P2、根拠画像/行、再現と修正条件を返す。実装者と別のレビューでない場合SELFと明記。
