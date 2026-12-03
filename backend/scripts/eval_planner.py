"""T12.6: plan 20 made-up reconciliation requests with the real AI; 85 % must be valid drafts.

Run from `backend/` with a key and model in `.env`: `uv run python -m scripts.eval_planner`.
"""

import json
import sys
import time
from pathlib import Path

from app.config import Settings
from app.ops.shared import shared_file
from app.planner.ai import plan_with_ai
from app.planner.openrouter import OpenRouter, PlannerFailed, client_of

PROMPTS = Path(__file__).parents[1] / "tests" / "fixtures" / "planner_prompts.json"
REQUIRED = 0.85
PAUSE = 4  # seconds between prompts: free models allow 20 requests a minute


def outcome(client: OpenRouter, case: dict) -> tuple[bool, str]:
    """Whether the draft is valid, and its operations or why it failed."""
    contents = [file["content"].encode() for file in case["files"]]
    files = [shared_file(f["label"], f["format"], content, share_samples=False)
             for f, content in zip(case["files"], contents, strict=True)]  # fmt: skip
    sizes = [len(content) for content in contents]
    try:
        draft, tokens = plan_with_ai(client, case["prompt"], files, sizes, case["locale"])
    except PlannerFailed as error:
        return False, f"{error} ({error.tokens} tokens)"
    steps = [f"{n.operation.id}{n.params or ''}" for n in draft.definition.nodes]
    return True, f"{' > '.join(steps)} ({tokens} tokens)"


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    client = client_of(Settings())
    if client is None:
        sys.exit("Set OPENROUTER_API_KEY and a :free OPENROUTER_MODEL in .env")
    cases = json.loads(PROMPTS.read_text(encoding="utf-8"))
    valid = 0
    for case in cases:
        start = time.monotonic()
        ok, detail = outcome(client, case)
        valid += ok
        seconds = time.monotonic() - start
        print(f"{'ok  ' if ok else 'FAIL'} {case['id']} {seconds:.1f}s {detail}", flush=True)
        time.sleep(PAUSE)
    print(f"{client.model}: {valid}/{len(cases)} valid")
    sys.exit(valid < REQUIRED * len(cases))


if __name__ == "__main__":
    main()
