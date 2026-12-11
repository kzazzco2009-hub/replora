"""P18.7: the suite drops the `public` schema of TEST_DATABASE_URL, so only a `*_test` database."""

import pytest
from conftest import checked_test_url


@pytest.mark.parametrize("url", [
    "postgresql://postgres.ref:pw@aws-0-eu-central-1.pooler.supabase.com:5432/postgres",
    "postgresql://replora:replora@localhost:5432/replora",
])  # fmt: skip
def test_a_database_not_named_test_is_refused(url):
    with pytest.raises(pytest.UsageError, match="_test"):
        checked_test_url(url)


@pytest.mark.parametrize("url", [
    None,
    "postgresql://replora:replora@localhost:5432/replora_test",
    "postgresql://postgres.ref:pw@aws-0-eu-central-1.pooler.supabase.com:5432/replora_test?sslmode=require",
])  # fmt: skip
def test_a_test_database_or_none_is_kept(url):
    assert checked_test_url(url) == url
