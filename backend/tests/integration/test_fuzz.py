"""T8.2: schemathesis fuzzes every v1 operation, signed in, against the frozen `openapi.json`.

No response may be a 5xx, and every response must match its documented schema and media type.
Only the operations that end the fuzzer's own session are left out.
"""

import pytest
import schemathesis
from hypothesis import HealthCheck, settings
from schemathesis.checks import (
    content_type_conformance,
    not_a_server_error,
    response_schema_conformance,
)
from web import signed_in

ENDS_THE_SESSION = {"auth_logout", "auth_delete_me", "auth_revoke_session"}
CHECKS = [not_a_server_error, response_schema_conformance, content_type_conformance]


@pytest.fixture(scope="module")
def web(tmp_path_factory):
    folder = tmp_path_factory.mktemp("fuzz")
    return signed_in(f"sqlite:///{(folder / 'fuzz.db').as_posix()}", folder)


@pytest.fixture(scope="module")
def api(web):
    schema = schemathesis.openapi.from_asgi("/openapi.json", web.app)
    for operation_id in sorted(ENDS_THE_SESSION):
        schema = schema.exclude(operation_id=operation_id)
    return schema


schema = schemathesis.pytest.from_fixture("api")


@schema.parametrize()
@settings(max_examples=12, deadline=None, suppress_health_check=list(HealthCheck))
def test_no_operation_errors_or_breaks_its_schema(case, web):
    if "ws_id" in (case.path_parameters or {}):
        case.path_parameters["ws_id"] = web.ws
    case.call_and_validate(
        headers={"X-CSRF-Token": web.cookies["replora_csrf"]}, cookies=dict(web.cookies),
        checks=CHECKS,
    )  # fmt: skip
