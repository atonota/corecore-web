"""Sadece depo sahibinin iç dallarını sunucu testlerine yönlendir."""

import json
import os
import re
import subprocess
import textwrap
import unittest
from pathlib import Path

WORKFLOW = Path(__file__).resolve().parents[2] / ".github/workflows/ci.yml"


class RoutingTests(unittest.TestCase):
    def test_complete_browser_matrix(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("fromJSON(needs.checks.outputs.browsers)", text)
        self.assertIn("--workers=${{ matrix.workers }}", text)
        self.assertIn("timeout-minutes: 25", text)
        code = textwrap.dedent(
            text.split("node <<'NODE' >> \"$GITHUB_OUTPUT\"\n", 1)[1].split(
                "\n          NODE", 1
            )[0]
        )
        for env, sizes, workers in [
            ("github-hosted", (8, 6), 3),
            ("self-hosted", (24, 18), 2),
        ]:
            out = subprocess.check_output(
                ["node", "-e", code], env={**os.environ, "TEST_HOST": env}, text=True
            )
            self.assertTrue(out.startswith("browsers="))
            rows = json.loads(out.split("=", 1)[1])["include"]
            self.assertEqual(len(rows), sum(sizes))
            for browser, count in zip(["chromium", "webkit"], sizes):
                selected = [r for r in rows if r["browser"] == browser]
                self.assertEqual(
                    [r["shard"] for r in selected], list(range(1, count + 1))
                )
                self.assertTrue(
                    all(
                        r["total"] == count and r["workers"] == workers
                        for r in selected
                    )
                )

    def test_owner_only_with_hosted_fallback(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        targets = {"checks", "e2e", "e2e-result", "unit"}
        sections = re.split(
            r"^  ([a-z][a-z0-9-]*):\s*\n",
            text.split("\njobs:\n", 1)[1],
            flags=re.MULTILINE,
        )
        jobs = dict(zip(sections[1::2], sections[2::2]))
        self.assertFalse(targets - jobs.keys())
        self.assertIn('["1/4","2/4","3/4","4/4"]', jobs["unit"])
        self.assertIn('npm test -- --shard="$PART"', jobs["unit"])
        self.assertIn('npm test -- --shard="$PART" --maxWorkers=2', jobs["unit"])
        self.assertNotIn("--testTimeout", jobs["unit"])
        self.assertIn('test "$E2E" != skipped', jobs["e2e-result"])
        self.assertIn("needs: [checks, unit]", jobs["e2e"])
        self.assertIn("needs.unit.result", jobs["e2e-result"])
        self.assertIn('test "$UNIT" = success', jobs["e2e-result"])
        for name, body in jobs.items():
            with self.subTest(job=name):
                route = body.split("runs-on:", 1)[1].splitlines()[0].strip()
                if name not in targets:
                    self.assertNotIn("b3d-ci", route)
                    continue
                self.assertEqual(
                    route,
                    (
                        "${{ github.event_name == 'pull_request' && "
                        "github.event.pull_request.head.repo.full_name == github.repository && "
                        "github.event.pull_request.user.login == 'karacaismail' && "
                        "github.actor == 'karacaismail' && github.base_ref == 'main' && "
                        "vars.B3D_CI == '1' && 'b3d-ci-v1' || 'ubuntu-latest' }}"
                    ),
                )
                self.assertIn("timeout-minutes:", body)
