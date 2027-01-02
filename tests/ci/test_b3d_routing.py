"""Four short WebKit shards run on the own test machines, and only while the machines are idle."""

from pathlib import Path
import re
import unittest

WORKFLOW = Path(__file__).resolve().parents[2] / ".github" / "workflows" / "ci.yml"
ROUTE = (
    "${{ matrix.own && github.event_name == 'pull_request' && "
    "github.event.pull_request.head.repo.full_name == github.repository && "
    "github.event.pull_request.user.login == 'karacaismail' && github.actor == 'karacaismail' && "
    "github.base_ref == 'main' && vars.B3D_CI == '1' && vars.B3D_IDLE == '1' && "
    "'b3d-ci-v1' || 'ubuntu-latest' }}"
)


class Routing(unittest.TestCase):
    def setUp(self):
        self.text = WORKFLOW.read_text(encoding="utf-8")

    def test_only_the_browser_shards_may_leave_the_hosted_machines(self):
        routes = re.findall(r"(?m)^    runs-on: (.+)$", self.text)
        self.assertEqual(sorted(set(routes)), sorted({"ubuntu-latest", ROUTE}))
        self.assertEqual(routes.count(ROUTE), 1)

    def test_every_shard_still_runs_exactly_once(self):
        rows = re.findall(r"- \{ browser: (\w+), shard: (\d+), total: (\d+)(, own: true)? \}", self.text)
        for browser in ("chromium", "webkit"):
            shards = [(int(shard), int(total)) for name, shard, total, _ in rows if name == browser]
            self.assertEqual(shards, [(shard, 8) for shard in range(1, 9)])
        own = [(name, int(shard)) for name, shard, _, flag in rows if flag]
        self.assertEqual(own, [("webkit", 2), ("webkit", 3), ("webkit", 5), ("webkit", 8)])

    def test_the_own_machine_runs_two_workers(self):
        self.assertIn("--workers=${{ runner.environment == 'self-hosted' && 2 || 3 }}", self.text)


if __name__ == "__main__":
    unittest.main()
