"""Browser shards run on the own test machines when the hosted machines are full.

The server writes the shards that fit right now into the repository variable B3D_JOBS, for example
"|webkit-2|webkit-3|". It writes "|none|" while GitHub has free machines or while the server is busy.
"""

from pathlib import Path
import re
import unittest

WORKFLOW = Path(__file__).resolve().parents[2] / ".github" / "workflows" / "ci.yml"
ROUTE = (
    "${{ github.event_name == 'pull_request' && "
    "github.event.pull_request.head.repo.full_name == github.repository && "
    "github.event.pull_request.user.login == 'karacaismail' && github.actor == 'karacaismail' && "
    "github.base_ref == 'main' && vars.B3D_CI == '1' && "
    "contains(vars.B3D_JOBS, format('|{0}-{1}|', matrix.browser, matrix.shard)) && "
    "'b3d-ci-v1' || 'ubuntu-latest' }}"
)
RESULT_ROUTE = ROUTE.replace("format('|{0}-{1}|', matrix.browser, matrix.shard)", "'|playwright-result|'")


class Routing(unittest.TestCase):
    def setUp(self):
        self.text = WORKFLOW.read_text(encoding="utf-8")

    def test_only_the_shards_and_their_result_may_leave_the_hosted_machines(self):
        routes = re.findall(r"(?m)^    runs-on: (.+)$", self.text)
        self.assertEqual(sorted(set(routes)), sorted({"ubuntu-latest", ROUTE, RESULT_ROUTE}))
        self.assertEqual((routes.count(ROUTE), routes.count(RESULT_ROUTE)), (1, 1))

    def test_every_shard_still_runs_exactly_once(self):
        rows = re.findall(r"- \{ browser: (\w+), shard: (\d+), total: (\d+) \}", self.text)
        for browser in ("chromium", "webkit"):
            shards = [(int(shard), int(total)) for name, shard, total in rows if name == browser]
            self.assertEqual(shards, [(shard, 8) for shard in range(1, 9)])

    def test_the_own_machine_runs_two_workers(self):
        self.assertIn("--workers=${{ runner.environment == 'self-hosted' && 2 || 3 }}", self.text)

    def test_reports_of_both_kinds_of_machines_can_be_merged(self):
        """The folders differ. Without the config file Playwright refuses to merge the reports."""
        self.assertIn("playwright merge-reports --config playwright.config.ts --reporter html ./all-blob-reports", self.text)


if __name__ == "__main__":
    unittest.main()
