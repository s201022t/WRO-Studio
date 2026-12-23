# 001 ローカル実行
E ドライブがなく利用者指定変更により C ドライブの現行 main で開発。Windows Python 3.12（PSF）で ZIP をメモリ内検証。登録資産だけ保存し既存ファイルは排他的作成で保護。入れ子を含め展開総量500 MiB。requirements.txt が固定版一覧。attrs、jsonschema、jsonschema-specifications、referencing、rpds-py は MIT、typing_extensions は PSF-2.0。再構築は python -m pip install --only-binary=:all: --target .deps -r requirements.txt。
V7 は legacy/diffdrive-cad の React/Vite。別途権利と利用対象を確認。隣接 WRO2027 は指定 origin の main d43dae1。Robot/include/program.h の6呼出は docs/04 と一致。motion.h の Action と End を確認。リモート最新との一致、単位・符号、HAL、利用権は未確認。VS2019 Community MSVC 14.28.29333 を候補とする。実機設定は変更しない。
