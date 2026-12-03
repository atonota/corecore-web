"""Check the Linux visual regression gate (G-74, AJA-6429).

The gate compares screenshots with reference images. The references are made only on
GitHub's `ubuntu-24.04` runner. Font rendering changes with the operating system, so a
reference made on macOS is not valid. Firefox is not run (project decision).

The test reads the workflow as text. The standard library has no YAML parser.

Run from the repository root:
    python3 -I -m unittest discover -s tests/ci
"""

from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / ".github" / "workflows" / "ci.yml"
CONFIG = ROOT / "playwright.visual.config.ts"
SPEC_DIR = ROOT / "tests" / "visual"
SNAP_DIR = SPEC_DIR / "__screenshots__"
AGENTS = ROOT / "AGENTS.md"
BROWSER_ACTION = ROOT / ".github" / "actions" / "playwright-browsers" / "action.yml"

PINNED_RUNNER = "ubuntu-24.04"
BROWSERS = {"chromium", "webkit"}


def code_lines(text):
    """Return the text without comment-only lines."""
    return "\n".join(
        line
        for line in text.splitlines()
        if not line.lstrip().startswith("#") and not line.lstrip().startswith("//")
    )


def job_block(workflow, name):
    """Return the lines of one top-level job (two-space indent) in the workflow."""
    lines = workflow.splitlines()
    start = None
    for i, line in enumerate(lines):
        if line == f"  {name}:":
            start = i
            break
    if start is None:
        return ""
    end = len(lines)
    for j in range(start + 1, len(lines)):
        if re.match(r"^  [A-Za-z0-9_-]+:\s*$", lines[j]):
            end = j
            break
    return "\n".join(lines[start:end])


def project_names(config):
    return re.findall(r"name:\s*'([^']+)'", config)


def screenshot_names():
    names = set()
    for spec in SPEC_DIR.glob("*.spec.ts"):
        text = spec.read_text("utf-8")
        names.update(re.findall(r"toHaveScreenshot\(\s*'([^']+\.png)'", text))
        # A page list: `{ name: 'shell', path: ... }` with `toHaveScreenshot(`${name}.png`)`.
        if re.search(r"toHaveScreenshot\(\s*`\$\{name\}\.png`", text):
            names.update(f"{n}.png" for n in re.findall(r"\{\s*name:\s*'([^']+)',\s*path:", text))
    return names


class VisualGateWorkflow(unittest.TestCase):
    def setUp(self):
        self.workflow = code_lines(WORKFLOW.read_text(encoding="utf-8"))
        self.job = job_block(self.workflow, "visual")
        self.assertTrue(self.job, "ci.yml must have a `visual` job")

    def test_runs_on_the_pinned_linux_runner(self):
        self.assertRegex(self.job, re.compile(rf"^\s*runs-on:\s*{re.escape(PINNED_RUNNER)}\s*$", re.MULTILINE))
        self.assertNotIn("ubuntu-latest", self.job, "the reference runner must not move with ubuntu-latest")

    def test_runs_chromium_and_webkit_only(self):
        matrix = re.search(r"^\s*browser:\s*\[([^\]]*)\]", self.job, re.MULTILINE)
        self.assertIsNotNone(matrix, "the visual job needs a `browser: [...]` matrix")
        self.assertEqual({b.strip() for b in matrix.group(1).split(",")}, BROWSERS)
        self.assertNotIn("firefox", self.workflow.lower())

    def test_uses_the_visual_config(self):
        self.assertIn("playwright test -c playwright.visual.config.ts", self.job)

    def test_compare_mode_never_writes_references(self):
        self.assertIn("--update-snapshots=none", self.job)

    def test_baseline_mode_is_manual_and_uploads_an_artifact(self):
        self.assertRegex(self.workflow, r"workflow_dispatch:\s*\n\s+inputs:\s*\n\s+visual_baseline:")
        self.assertIn("--update-snapshots=all", self.job)
        self.assertIn("inputs.visual_baseline", self.job)
        self.assertRegex(self.job, r"name:\s*gorsel-referans-\$\{\{ matrix.browser \}\}")

    def test_aggregator_waits_for_the_visual_job(self):
        result = job_block(self.workflow, "e2e-result")
        self.assertRegex(result, r"needs:\s*\[[^\]]*\bvisual\b[^\]]*\]")
        self.assertIn("needs.visual.result", result)

    def test_baseline_mode_cannot_pass_the_aggregator(self):
        """A reference run compares nothing, so it must not write a green `Playwright` check.

        `Playwright` is a required check. The reference run is started on the PR branch, so its
        checks land on the same commit as the PR run. The aggregator must fail in that mode.
        """
        result = job_block(self.workflow, "e2e-result")
        # A skipped aggregator would count as green for a required check.
        self.assertRegex(result, re.compile(r"^    if:\s*\$\{\{ always\(\) \}\}\s*$", re.MULTILINE))
        self.assertRegex(result, r"BASELINE:\s*\$\{\{ inputs\.visual_baseline \}\}")
        self.assertIn('test "$BASELINE" != true', result)
        check = result[result.index("Parça sonuçlarını denetle"):]
        self.assertRegex(check, r"if:\s*\$\{\{ always\(\) \}\}")
        self.assertIn('test "$BASELINE" != true', check)

    def test_baseline_mode_skips_the_browser_matrix(self):
        """The reference run only makes images. The ten e2e shards add nothing to it."""
        e2e = job_block(self.workflow, "e2e")
        self.assertRegex(e2e, re.compile(r"^    if:\s*\$\{\{ !inputs\.visual_baseline \}\}\s*$", re.MULTILINE))


class VisualGateConfig(unittest.TestCase):
    def setUp(self):
        self.assertTrue(CONFIG.is_file(), "playwright.visual.config.ts is missing")
        self.config = code_lines(CONFIG.read_text(encoding="utf-8"))

    def test_projects_are_chromium_and_webkit(self):
        names = project_names(self.config)
        self.assertTrue(names, "the visual config must define projects")
        for name in names:
            self.assertRegex(name, r"^visual-(chromium|webkit)-")
        self.assertEqual({n.split("-")[1] for n in names}, BROWSERS)

    def test_references_live_under_tests_visual(self):
        self.assertIn("tests/visual/__screenshots__/{projectName}/{arg}{ext}", self.config)

    def test_every_screenshot_has_a_reference_for_every_project(self):
        names = screenshot_names()
        self.assertTrue(names, "tests/visual must hold at least one toHaveScreenshot call")
        missing = [
            f"{project}/{name}"
            for project in project_names(self.config)
            for name in sorted(names)
            if not (SNAP_DIR / project / name).is_file()
        ]
        self.assertEqual(missing, [], "references are made on the Linux runner, see AGENTS.md")

    def test_no_orphan_references(self):
        if not SNAP_DIR.is_dir():
            return
        names = screenshot_names()
        projects = set(project_names(self.config))
        orphans = [
            str(p.relative_to(SNAP_DIR))
            for p in SNAP_DIR.rglob("*.png")
            if p.parent.name not in projects or p.name not in names
        ]
        self.assertEqual(orphans, [])


class VisualGateInstructions(unittest.TestCase):
    def test_agents_md_describes_the_reference_refresh(self):
        text = AGENTS.read_text(encoding="utf-8")
        self.assertIn("gh workflow run ci.yml --ref <dal> -f visual_baseline=true", text)
        self.assertIn(PINNED_RUNNER, text)
        self.assertIn("gorsel-referans-", text)

    def test_agents_md_says_the_reference_run_is_red(self):
        text = AGENTS.read_text(encoding="utf-8")
        self.assertIn("Referans koşusu “Playwright” denetimini kırmızı yazar.", text)


class BrowserCachePerImage(unittest.TestCase):
    """The browser cache must not cross runner images.

    WebKit is built per Ubuntu release. A cache made on ubuntu-latest (Ubuntu 26) and restored on
    ubuntu-24.04 fails with a missing `libicudata.so.78` (CI run 46946075836, AJA-6429).
    """

    def test_browser_cache_key_names_the_runner_os(self):
        text = code_lines(BROWSER_ACTION.read_text(encoding="utf-8"))
        keys = re.findall(r"^\s*key:\s*(pw-browsers-.+)$", text, re.MULTILINE)
        self.assertEqual(len(keys), 1)
        self.assertIn("steps.meta.outputs.os", keys[0])


if __name__ == "__main__":
    unittest.main()
