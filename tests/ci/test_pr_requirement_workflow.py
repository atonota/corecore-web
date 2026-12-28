"""Check that description edits do not start the requirement check and that a re-run reads the current text."""

import os
from pathlib import Path
import re
import subprocess
import tempfile
import textwrap
import unittest

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / ".github" / "workflows" / "pr-requirement.yml"


class RequirementWorkflow(unittest.TestCase):
    def setUp(self):
        lines = WORKFLOW.read_text(encoding="utf-8").splitlines()
        self.text = "\n".join(line for line in lines if not line.lstrip().startswith("#"))

    def run_last_step(self, gh_script):
        script = re.search(r"(?ms)^        run: \|\n(.*)\Z", self.text)
        self.assertIsNotNone(script, "the last step reads the description itself")
        with tempfile.TemporaryDirectory() as folder:
            gh = Path(folder, "gh")
            gh.write_text("#!/bin/sh\n" + gh_script, encoding="utf-8")
            gh.chmod(0o755)
            return subprocess.run(
                ["bash", "-e", "-c", textwrap.dedent(script.group(1))],
                cwd=ROOT,
                env={
                    "PATH": f"{folder}{os.pathsep}{os.environ['PATH']}",
                    "GH_REPO": "owner/name",
                    "PR_NUMBER": "7",
                },
                capture_output=True,
                text=True,
                check=False,
            )

    def test_edits_do_not_start_it(self):
        self.assertIn("types: [opened, synchronize, reopened]", self.text)
        self.assertNotIn("edited", self.text)

    def test_the_text_of_the_event_is_not_used(self):
        self.assertNotIn("pull_request.body", self.text)

    def test_the_token_can_only_read(self):
        self.assertIn("permissions:\n  contents: read\n  pull-requests: read\n", self.text)
        self.assertNotIn("write", self.text)

    def test_the_current_text_decides(self):
        asked = '[ "$*" = "api repos/owner/name/pulls/7 --jq .body // \\"\\"" ] || exit 9\n'
        good = self.run_last_step(asked + "printf 'Özet\\nGereksinim: G-178\\n'\n")
        self.assertEqual(good.returncode, 0, good.stderr)
        self.assertEqual(self.run_last_step(asked + "echo Özet\n").returncode, 1)

    def test_a_failed_read_is_not_a_pass(self):
        result = self.run_last_step("echo 'Gereksinim: G-178'\nexit 4\n")
        self.assertNotEqual(result.returncode, 0)


if __name__ == "__main__":
    unittest.main()
