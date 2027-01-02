"""Generate CI shards or summarize one GitHub Actions attempt from jobs JSON."""

from collections import Counter
from datetime import datetime
import json
from math import ceil
import os
from pathlib import Path
import re
from statistics import median
import sys

CHECK = "Lint, typecheck ve birim testleri"
SHARD = re.compile(r"Playwright \((chromium|webkit) (\d+)/([48])\)")
CHECK_STEPS = {"Yeni Türkçe yorum kapısı", "Kural kopyası atonota/corecore ile aynı mı",
               "Tarayıcı kurulum betiği testi", "Lint", "Typecheck", "Birim testleri",
               "Derleme", "Panel paketindeki adları denetle", "Boyut sınırı"}


def matrix(event, value):
    if event != "workflow_dispatch":
        value = "8"
    if value not in ("4", "8"):
        raise ValueError("Invalid manual shard count")
    total = int(value)
    return {"browser": ["chromium", "webkit"], "shard": list(range(1, total + 1)), "total": [total]}


def failure(job, name):
    result = job.get("conclusion")
    step = next((s["name"] for s in job.get("steps", []) if s["conclusion"] == "failure"), "")
    if result in ("success", "skipped") or (result is None and not step):
        return None
    if result == "cancelled":
        return "iptal"
    if result == "timed_out":
        return "zaman aşımı"
    if name == CHECK:
        return "ön kontrol / " + (step if step in CHECK_STEPS else "kurulum veya diğer")
    if name == "Playwright":
        if step in ("Parça sonuçlarını denetle", "Ön koşulları denetle"):
            return None
        return "rapor toplama"
    if step == "Tarayıcı testleri":
        return "tarayıcı testi"
    if step == "Parça raporunu sakla":
        return "parça raporu"
    return "kurulum" if step else "belirsiz"


def timestamp(job, field):
    return datetime.fromisoformat(job[field].replace("Z", "+00:00")) if job.get(field) else None


def summary(jobs):
    timings, waits, errors = [], [], Counter()
    shards = set()
    check_end = next((timestamp(j, "completed_at") for j in jobs
                      if j["name"].removeprefix("Deney · ") == CHECK and j["conclusion"] == "success"), None)
    for job in jobs:
        name = job["name"].removeprefix("Deney · ")
        shard = SHARD.fullmatch(name)
        if not shard and name not in (CHECK, "Playwright"):
            continue
        error = failure(job, name)
        if error:
            errors[error] += 1
        start, end = timestamp(job, "started_at"), timestamp(job, "completed_at")
        if not (start and end) or job["conclusion"] == "skipped":
            continue
        timings.append((start, end))
        if shard and check_end and start >= check_end:
            waits.append((start - check_end).total_seconds())
            shards.add(shard.groups())

    lines = ["### Web CI ölçümü"]
    if any(j["name"].removeprefix("Deney · ") == "Playwright" and j.get("conclusion") is None
           for j in jobs):
        lines.append("- Rapor toplama sürüyor. Bu süreye toplayıcı dahil değil.")
    if timings:
        elapsed = (max(b for _, b in timings) - min(a for a, _ in timings)).total_seconds()
        cost = sum((b - a).total_seconds() for a, b in timings) / 60
        lines.append(f"- Tamamlanan işlerin süresi {elapsed:.0f} sn, toplam {cost:.1f} iş-dakika.")
    if waits:
        p95 = sorted(waits)[ceil(len(waits) * .95) - 1]
        lines.append(f"- Ön kontrol sonrası bekleme ({len(waits)} parça) "
                     f"p50 {median(waits):.1f} sn, p95 {p95:.0f} sn.")
    complete = any(shards == {(b, str(i), str(n)) for b in ("chromium", "webkit")
                              for i in range(1, n + 1)} for n in (4, 8))
    if not complete or errors:
        lines.append("- Örnek eksik veya hatalı. Başarılı koşulara katmayın.")
    lines.extend(f"- {label} × {count}" for label, count in sorted(errors.items()))
    return "\n".join(lines)


def compare(baseline, candidate):
    revisions = {j.get("head_sha") for j in baseline + candidate}
    if len(revisions) != 1 or not re.fullmatch("[0-9a-f]{40}", revisions.pop() or ""):
        raise ValueError("Aynı revizyonu kullanın.")
    parts = []
    for jobs, n in [(baseline, 8), (candidate, 4)]:
        expected = {CHECK, "Playwright"} | {
            f"Playwright ({b} {i}/{n})" for b in ("chromium", "webkit") for i in range(1, n + 1)}
        names = {j["name"] for j in jobs}
        if (names != {"Deney · " + name for name in expected} or len(jobs) != len(expected)
                or any(j["conclusion"] != "success" or not j.get("started_at") or not j.get("completed_at")
                       for j in jobs)):
            raise ValueError(f"{n} + {n} deneyi eksik veya başarısız.")
        parts.append(f"## {n} + {n}\n{summary(jobs)}")
    return "\n\n".join(parts)


if __name__ == "__main__":
    if sys.argv[1:] == ["--matrix"]:
        print("matrix=" + json.dumps(matrix(os.environ["GITHUB_EVENT_NAME"], os.environ.get("SHARDS"))))
    elif len(sys.argv) == 4 and sys.argv[1] == "--compare":
        print(compare(*(json.loads(Path(path).read_text())["jobs"] for path in sys.argv[2:])))
    else:
        print(summary(json.load(sys.stdin)["jobs"]))
