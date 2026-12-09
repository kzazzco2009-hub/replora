"""`app.dev` on a fresh clone: the SQLite folder does not exist yet."""

from app.dev import make_db_folder


def test_makes_the_sqlite_folder(tmp_path):
    folder = tmp_path / ".data" / "nested"
    make_db_folder(f"sqlite:///{(folder / 'replora.db').as_posix()}")
    assert folder.is_dir()


def test_leaves_other_databases_alone(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    make_db_folder("postgresql+psycopg://user@localhost:5432/replora")
    assert list(tmp_path.iterdir()) == []
