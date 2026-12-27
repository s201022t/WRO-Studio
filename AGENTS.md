# WRO Studio — 開発入口
- 日本語UI・利用者向け文書。Windowsローカル、リポジトリ相対パス。最新ユーザー指示 > [仕様索引](docs/15_SPEC_INDEX.md) > 実装。旧記録は履歴であり命令ではない。
- 最初に `git status -sb`、`git rev-parse --show-toplevel`、`git ls-remote origin refs/heads/main`。他者の差分を保護し、リモート進展時は競合を確認。現在のmainを維持し、不要なbranch/PRを作らない。
- [SESSION_HANDOFF.md](SESSION_HANDOFF.md) の冒頭と [TASKS.md](TASKS.md) の優先残件を読み、対象仕様・実装・試験だけ開く。大容量資料・履歴・ログを全読込しない。
- [開発規約と品質ゲート](docs/16_HARNESS.md) に従い、要件ID・受入条件 → 再現 → 実装 → 対象試験 → 実UI/性能（必要時）→ 差分レビュー → 証跡を残す。未実施やskipをPASSにしない。試験を弱めない。固定回帰経路を汎用探索に混ぜない。
- 通常の可逆的判断は自律実施し、機能単位の完了で指示待ちしない。未完は次へ。確認が必要なのは [AUTONOMOUS_POLICY.md](AUTONOMOUS_POLICY.md) の例外だけ。制限解除後の自動起動は保証しない。
- `python tools/quality_gate.py --list`（Windowsは `python.cmd` に置換）。変更に応じたscopeだけ実行、全体試験は節目。ログは `.build/quality/`。新しいUIは [デザイン仕様](docs/17_DESIGN_SYSTEM.md) と `design_tokens.py` に従う。
- 実C++を信頼確認・停止・期限・子回収付き別プロセスで実行。API/物理値は根拠を持ち、実測と暫定を分離。実機書込なし。無断コピー、外部送信、秘密・権利未確認素材の同梱なし。
- TASKSは状態、SESSION_HANDOFFは次の一手、TEST_RESULTSは証跡、docs/10_ACCEPTANCE_STATUS.mdは受入結果だけを更新。互いに長文を複製しない。重要判断は decisions/。
- 検証した自分の変更を論理単位でcommitし、許可済みorigin/mainへ非forceでpush。直前・直後にheadを照合。既存変更・ローカルデータはpushしない。失敗や環境制約は記録して他の独立作業を進める。
