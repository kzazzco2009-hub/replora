"""P16.4: the scan review endpoints are documented (docs/ocr_review_design.md)."""

import pytest

UUID = "01937a5e-7f00-7000-8000-000000000001"
SCAN = "/api/v1/workspaces/{ws_id}/runs/{run_id}/scan"
IMAGE = f"{SCAN}/pages/{{page}}/image"
PROBLEM = {"application/problem+json": {"schema": {"$ref": "#/components/schemas/ProblemDetails"}}}


@pytest.mark.parametrize(("path", "operation_id"), [(SCAN, "scan_get"), (IMAGE, "scan_image")])
def test_endpoint_is_documented(openapi, path, operation_id):
    documented = openapi["paths"][path]["get"]

    assert documented["operationId"] == operation_id
    for error in ("401", "403", "404", "422", "429"):
        assert documented["responses"][error]["content"] == PROBLEM


def test_the_page_image_is_a_jpeg(openapi):
    content = openapi["paths"][IMAGE]["get"]["responses"]["200"]["content"]

    assert content == {"image/jpeg": {"schema": {"type": "string", "format": "binary"}}}


@pytest.mark.parametrize("page", [0, 21])
def test_a_page_outside_1_to_20_is_refused(client, page):
    response = client.get(IMAGE.format(ws_id=UUID, run_id=UUID, page=page))

    assert response.status_code == 422
    assert [error["path"] for error in response.json()["errors"]] == ["path.page"]


def test_scan_schemas_match_the_design(schemas):
    assert set(schemas["Scan"]["required"]) == {"language", "low_confidence", "pages"}
    assert schemas["Scan"]["properties"]["language"]["enum"] == ["ar", "en"]
    assert set(schemas["ScanPage"]["required"]) == {"page", "lines"}
    assert set(schemas["ScanLine"]["required"]) == {"line", "text", "confidence"}
    confidence = schemas["ScanLine"]["properties"]["confidence"]
    assert (confidence["minimum"], confidence["maximum"]) == (0, 1)
