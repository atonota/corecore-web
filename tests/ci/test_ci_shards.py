"""Protect automatic CI, manual comparisons and reporting from regression."""

from pathlib import Path
import runpy
import unittest

ROOT = Path(__file__).resolve().parents[2]
CI = (ROOT / ".github/workflows/ci.yml").read_text()


class Configuration(unittest.TestCase):
    def test_only_manual_comparisons_can_change_shards(self):
        self.assertIn("workflow_dispatch:", CI)
        self.assertIn("default: '8'", CI)
        self.assertIn("github.event_name == 'workflow_dispatch' && 'benchmark' || github.ref", CI)
        self.assertIn("cancel-in-progress: ${{ github.event_name != 'workflow_dispatch' }}", CI)
        self.assertIn("fromJSON(needs.checks.outputs.matrix)", CI)
        self.assertIn("timeout-minutes: 35", CI)
        self.assertIn("fail-fast: false", CI)
        self.assertIn("'^chromium-' || '^(webkit-|iphone-13)'", CI)

    def test_mandatory_checks_and_diagnostics_are_independent(self):
        self.assertIn("|| 'Lint, typecheck ve birim testleri'", CI)
        self.assertIn("|| 'Playwright'", CI)
        self.assertIn("needs: [checks, e2e]", CI)
        self.assertIn('test "$CHECKS" = success', CI)
        self.assertIn('test "$E2E" = success', CI)
        self.assertIn("attempts/$GITHUB_RUN_ATTEMPT/jobs", CI)
        self.assertIn("actions: read", CI)
        self.assertNotIn("actions: write", CI)
        self.assertEqual(CI.count("continue-on-error: true"), 1)

    def test_cache_keys_do_not_cross_toolchains(self):
        action = (ROOT / ".github/actions/playwright-browsers/action.yml").read_text()
        self.assertEqual(CI.count("cache-dependency-path: |"), 3)
        self.assertIn("hashFiles('.nvmrc', 'package-lock.json')", action)
        self.assertIn("outputs.pw", action)
        self.assertIn("runner.arch", action)
        self.assertIn("steps.browsers.outputs.cache-hit", action)
        self.assertNotIn("path: node_modules", action)


class Metrics(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.script = runpy.run_path(str(ROOT / "scripts/ci_shards.py"))

    def test_matrix(self):
        for event, value, total in [
            ("push", "4", 8), ("pull_request", "4", 8),
            ("workflow_dispatch", "4", 4), ("workflow_dispatch", "8", 8),
        ]:
            self.assertEqual(self.script["matrix"](event, value), {
                "browser": ["chromium", "webkit"], "shard": list(range(1, total + 1)), "total": [total]
            })
        with self.assertRaises(ValueError):
            self.script["matrix"]("workflow_dispatch", "0")

    def test_compares_only_complete_successful_attempts_of_the_same_revision(self):
        def sample(n):
            names = ["Lint, typecheck ve birim testleri", "Playwright"]
            names += [f"Playwright ({b} {i}/{n})" for b in ("chromium", "webkit") for i in range(1, n + 1)]
            jobs = []
            for name in names:
                start, end = (0, 3) if name.startswith("Lint") else (5, 6)
                jobs.append(dict(job("Deney · " + name, start, end), head_sha="a" * 40))
            return jobs

        a, b = sample(8), sample(4)
        compare = self.script["compare"]
        self.assertIn("8 + 8", compare(a, b))
        self.assertIn("4 + 4", compare(a, b))
        for bad in (b[:-1], a, [dict(j, head_sha="b" * 40) for j in b],
                    [dict(j, conclusion="cancelled") for j in b]):
            with self.assertRaises(ValueError):
                compare(a, bad)

    def test_summary_separates_setup_test_and_aggregation_failures(self):
        jobs = [
            job("Lint, typecheck ve birim testleri", 0, 3),
            job("Playwright (chromium 1/8)", 4, 9, "failure", "Tarayıcıyı kur"),
            job("Playwright (webkit 1/8)", 8, 15, "failure", "Tarayıcı testleri"),
            job("Playwright", 16, 17, "failure", "Raporları birleştir"),
        ]
        summary = self.script["summary"](jobs)
        for expected in ["300 sn", "16.0 iş-dakika", "1020 sn", "kurulum", "tarayıcı testi", "rapor toplama"]:
            self.assertIn(expected, summary)
        self.assertIn("eksik", summary)

    def test_precheck_failure_does_not_count_skips_or_aggregate_as_test_failure(self):
        jobs = [
            job("Deney · Lint, typecheck ve birim testleri", 0, 3, "failure", "Typecheck"),
            {"name": "Deney · Playwright (chromium 1/4)", "conclusion": "skipped"},
            job("Deney · Playwright", 3, 4, "failure", "Parça sonuçlarını denetle"),
        ]
        summary = self.script["summary"](jobs)
        self.assertIn("Typecheck", summary)
        self.assertNotIn("tarayıcı testi", summary)
        self.assertNotIn("rapor toplama", summary)
        self.assertNotIn("p95", summary)

    def test_live_summary_separates_an_unfinished_report_step(self):
        aggregate = job("Playwright", 16, 17, "failure", "Raporları birleştir")
        aggregate.update(completed_at=None, conclusion=None)
        result = self.script["summary"]([aggregate])
        self.assertIn("rapor toplama", result)

    def test_cancellation_and_timeout_are_separate(self):
        jobs = [job("Playwright (chromium 1/4)", 5, 6, "cancelled"),
                job("Playwright (webkit 1/4)", 5, 40, "timed_out")]
        summary = self.script["summary"](jobs)
        self.assertIn("iptal", summary)
        self.assertIn("zaman aşımı", summary)
        self.assertNotIn("p95", summary)


def job(name, start, end, result="success", step=None):
    return {"name": name, "conclusion": result,
            "started_at": f"2027-01-02T03:{start:02}:00Z",
            "completed_at": f"2027-01-02T03:{end:02}:00Z",
            "steps": [{"name": step, "conclusion": result}] if step else []}
