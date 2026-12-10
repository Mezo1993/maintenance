Historical: fix_tests.cjs + lib.cjs ran against a mocked backend from before server-side login existed (result file:
docs/audits/2026-12-09/fix_tests_results.json, 4/4 at that time). They no longer run against the current bundle (no mocked login).
Their checks (full backup file, CSV formula neutralisation, invoice retry, bad-image message) should be ported onto lib_int.cjs.
Live suites: ../int_tests.cjs (15 checks) and ../stock_e2e.cjs (15 checks).
