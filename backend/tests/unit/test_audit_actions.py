"""Every workspace action the app records is one the audit list can show (S-52)."""

import re
from pathlib import Path
from typing import get_args

from app.api.v1.workspace_models import AuditAction

APP = Path(__file__).resolve().parents[2] / "app"
NO_WORKSPACE = {"workspace.deleted"}
"""Kept without a workspace, like the `auth.` events, so no list shows it."""


def test_every_recorded_workspace_action_is_in_the_contract():
    source = "\n".join(path.read_text(encoding="utf-8") for path in APP.rglob("*.py"))
    recorded = set(re.findall(r'record\(\s*session,\s*"([a-z_]+\.[a-z_]+)"', source))
    assert "run.created" in recorded
    shown = {action for action in recorded - NO_WORKSPACE if not action.startswith("auth.")}
    assert shown <= set(get_args(AuditAction))
