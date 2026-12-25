"""P17.5 IDOR sweep (S‑22): another user's real ids never reach their objects.

Workspace A holds real files, a draft, a finished run with outputs, an invitation, a session, an
export and a saved workflow. The owner of workspace B tries every route that takes an id with A's
ids, under B's own workspace and under A's. Each answer is 404, so nothing is read, changed or
confirmed to exist.
"""

from uuid import uuid4

import pytest
from web import reconciled, signed_in


@pytest.fixture(scope="module")
def world(tmp_path_factory):
    folder = tmp_path_factory.mktemp("idor")
    url = f"sqlite:///{(folder / 'w.db').as_posix()}"
    a = signed_in(url, folder, "a@example.com")
    run = reconciled(a)
    output = a.get(f"/api/v1/workspaces/{a.ws}/runs/{run['id']}/outputs").json()[0]
    invitation = a.post(f"/api/v1/workspaces/{a.ws}/invitations",
                        json={"email": "c@example.com", "role": "viewer"}).json()  # fmt: skip
    files = [f["id"] for f in a.get(f"/api/v1/workspaces/{a.ws}/files").json()["items"]]
    draft = a.post(f"/api/v1/workspaces/{a.ws}/drafts", json={
        "file_ids": files, "planner": "template", "template_id": "reconcile",
    }).json()  # fmt: skip
    flow = a.post(f"/api/v1/workspaces/{a.ws}/workflows",
                  json={"name": "A", "draft_id": draft["id"]}).json()  # fmt: skip
    ids = {
        "a_ws": a.ws,
        "workflow_id": flow["id"],
        "version": 1,
        "run_id": run["id"],
        "artifact_id": output["id"],
        "row": 1,
        "file_id": files[0],
        "draft_id": draft["id"],
        "invitation_id": invitation["id"],
        "user_id": a.get("/api/v1/auth/me").json()["id"],
        "session_id": a.get("/api/v1/auth/sessions").json()[0]["id"],
        "export_id": a.post("/api/v1/auth/me/export").json()["export_id"],
    }
    return a, signed_in(url, folder, "b@example.com"), ids, run


ID_ROUTES = [
    ("GET", "/api/v1/auth/me/export/{export_id}"),
    ("DELETE", "/api/v1/auth/sessions/{session_id}"),
    ("PATCH", "/api/v1/workspaces/{ws}/members/{user_id}"),
    ("DELETE", "/api/v1/workspaces/{ws}/members/{user_id}"),
    ("DELETE", "/api/v1/workspaces/{ws}/invitations/{invitation_id}"),
    ("POST", "/api/v1/workspaces/{ws}/files/{file_id}/complete"),
    ("GET", "/api/v1/workspaces/{ws}/files/{file_id}"),
    ("DELETE", "/api/v1/workspaces/{ws}/files/{file_id}"),
    ("GET", "/api/v1/workspaces/{ws}/files/{file_id}/download"),
    ("GET", "/api/v1/workspaces/{ws}/drafts/{draft_id}"),
    ("PATCH", "/api/v1/workspaces/{ws}/drafts/{draft_id}"),
    ("POST", "/api/v1/workspaces/{ws}/runs/{run_id}/approve"),
    ("POST", "/api/v1/workspaces/{ws}/runs/{run_id}/resolve"),
    ("POST", "/api/v1/workspaces/{ws}/runs/{run_id}/cancel"),
    ("GET", "/api/v1/workspaces/{ws}/runs/{run_id}"),
    ("GET", "/api/v1/workspaces/{ws}/runs/{run_id}/events"),
    ("GET", "/api/v1/workspaces/{ws}/runs/{run_id}/scan"),
    ("GET", "/api/v1/workspaces/{ws}/runs/{run_id}/scan/pages/1/image"),
    ("GET", "/api/v1/workspaces/{ws}/runs/{run_id}/outputs"),
    ("GET", "/api/v1/workspaces/{ws}/runs/{run_id}/outputs/{artifact_id}/preview"),
    ("GET", "/api/v1/workspaces/{ws}/runs/{run_id}/outputs/{artifact_id}/download"),
    ("GET", "/api/v1/workspaces/{ws}/runs/{run_id}/outputs/{artifact_id}/rows/{row}/lineage"),
    ("GET", "/api/v1/workspaces/{ws}/workflows/{workflow_id}"),
    ("DELETE", "/api/v1/workspaces/{ws}/workflows/{workflow_id}"),
    ("POST", "/api/v1/workspaces/{ws}/workflows/{workflow_id}/versions"),
    ("GET", "/api/v1/workspaces/{ws}/workflows/{workflow_id}/versions/{version}"),
    ("POST", "/api/v1/workspaces/{ws}/workflows/{workflow_id}/replay-check"),
    ("PUT", "/api/v1/workspaces/{ws}/workflows/{workflow_id}/schedule"),
    ("DELETE", "/api/v1/workspaces/{ws}/workflows/{workflow_id}/schedule"),
]


def body_for(method: str, path: str, run: dict) -> dict | None:
    """A body the route would accept, so only the ownership check can refuse it."""
    if path.endswith("/approve"):
        return {"plan_hash": run["plan_hash"]}
    if path.endswith("/resolve"):
        choice = {"code": "CSV_ROW_RAGGED", "path": "/nodes/0", "value": "skip"}
        return {"plan_hash": run["plan_hash"], "choices": [choice]}
    if "/members/" in path and method == "PATCH":
        return {"role": "viewer"}
    if "/drafts/" in path and method == "PATCH":
        return {"definition": run["definition"]}
    if path.endswith("/versions"):
        return {"base_version": 1, "mapping": {"orders": {"order_id": "id"}}}
    if path.endswith("/schedule") and method == "PUT":
        return {"plan_hash": run["plan_hash"], "days": [1], "patterns": ["a*", "b*"]}
    if path.endswith("/replay-check"):
        return {"file_ids": [str(uuid4()), str(uuid4())]}
    return None


@pytest.mark.parametrize("whose", ["b_ws", "a_ws"])
@pytest.mark.parametrize(("method", "route"), ID_ROUTES)
def test_another_workspaces_ids_give_404(world, whose, method, route):
    a, b, ids, run = world
    path = route.format(ws=b.ws if whose == "b_ws" else ids["a_ws"], **ids)
    headers = {"Idempotency-Key": str(uuid4()), "If-Match": '"x"'}

    response = b.request(method, path, json=body_for(method, path, run), headers=headers)

    assert response.status_code == 404, (path, response.json())


def test_a_draft_cannot_use_another_workspaces_files(world):
    _, b, ids, _ = world
    body = {"file_ids": [ids["file_id"]], "planner": "template", "template_id": "merge"}

    response = b.post(f"/api/v1/workspaces/{b.ws}/drafts", json=body)

    assert response.status_code == 404, response.json()


def test_a_run_cannot_start_from_another_workspaces_draft(world):
    _, b, ids, _ = world

    response = b.post(f"/api/v1/workspaces/{b.ws}/runs", json={"draft_id": ids["draft_id"]},
                      headers={"Idempotency-Key": str(uuid4())})  # fmt: skip

    assert response.status_code == 404, response.json()


def test_a_still_has_everything(world):
    a, _, ids, _ = world

    assert a.get(f"/api/v1/workspaces/{a.ws}/runs/{ids['run_id']}").json()["state"] == "SUCCEEDED"
    assert a.get(f"/api/v1/workspaces/{a.ws}/files/{ids['file_id']}").status_code == 200
    assert a.get(f"/api/v1/auth/me/export/{ids['export_id']}").status_code != 404


def test_a_workflow_cannot_be_saved_from_another_workspaces_draft(world):
    _, b, ids, _ = world

    response = b.post(f"/api/v1/workspaces/{b.ws}/workflows",
                      json={"name": "B", "draft_id": ids["draft_id"]})  # fmt: skip

    assert response.status_code == 404, response.json()


def test_a_replay_cannot_use_another_workspaces_workflow_or_files(world):
    _, b, ids, _ = world
    body = {"workflow_id": ids["workflow_id"], "version": 1, "file_ids": [ids["file_id"]] * 2}

    response = b.post(f"/api/v1/workspaces/{b.ws}/runs", json=body,
                      headers={"Idempotency-Key": str(uuid4())})  # fmt: skip

    assert response.status_code == 404, response.json()


def test_a_still_has_its_workflow(world):
    a, _, ids, _ = world

    response = a.get(f"/api/v1/workspaces/{a.ws}/workflows/{ids['workflow_id']}")

    assert (response.status_code, response.json()["latest_version"]) == (200, 1)
