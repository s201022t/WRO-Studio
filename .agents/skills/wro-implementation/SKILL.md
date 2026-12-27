---
name: wro-implementation
description: WRO Studioの仕様・実装・回帰試験・再開と通常pushを行うときに使用。
---
1. AGENTS.md、SESSION_HANDOFF冒頭、TASKS優先残件、docs/15_SPEC_INDEX.mdから対象だけ読む。
2. 要件ID、再現、期待結果、変更範囲を特定。最小の実装を行う。
3. `python.cmd tools/quality_gate.py --list` からscope選択。該当だけ試験、FAIL/skipは原因を残す。
4. docs/16_HARNESS.mdに従って証跡・独立レビュー・非force push。手続きだけでなく実装を続ける。
