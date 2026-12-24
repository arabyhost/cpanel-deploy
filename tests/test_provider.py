import importlib.util
import pathlib

import pytest
import requests

from airflow_provider_cpanel_deploy import __version__
from airflow_provider_cpanel_deploy.hook import PARKING, CpanelError, CpanelHook
from airflow_provider_cpanel_deploy.operator import CpanelDeployOperator
from airflow_provider_cpanel_deploy.pack import skipped

HERE = pathlib.Path(__file__).parent


def load_dag(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_publishes_and_leaves_the_rest_alone(account, report):
    site = account.home / "public_html"
    (site / "index.html").write_text("old")
    (site / "photo.jpg").write_text("photo")
    task = CpanelDeployOperator(task_id="publish", source=str(report), exclude=["*.map"])
    assert task.execute({}) == 4
    assert (site / "index.html").read_text() == "new"
    assert (site / "photo.jpg").read_text() == "photo"
    assert (site / "أهلا" / "a b,c.txt").read_text() == "hello"
    assert (site / ".well-known" / "x").read_text() == "x"
    for name in (".env", "api/.env", ".git", "assets/app.js.map", "link"):
        assert not (site / name).exists(), name
    assert list((account.home / PARKING).iterdir()) == []


def test_makes_a_deep_target(account, report):
    CpanelHook().deploy(str(report), "/public_html/reports/2026-12-24/")
    assert (account.home / "public_html/reports/2026-12-24/index.html").read_text() == "new"


def test_a_big_file_arrives_whole(account, tmp_path):
    content = bytes(range(256)) * 20000
    folder = tmp_path / "big"
    folder.mkdir()
    (folder / "data.bin").write_bytes(content)
    CpanelHook().deploy(str(folder))
    assert (account.home / "public_html" / "data.bin").read_bytes() == content


def test_says_what_went_wrong(account, report, tmp_path):
    with pytest.raises(CpanelError, match="refused the username or the API token"):
        CpanelHook("wrong_token").deploy(str(report))
    with pytest.raises(requests.exceptions.SSLError):
        CpanelHook("unknown_certificate").deploy(str(report))
    with pytest.raises(ValueError, match="is not a folder"):
        CpanelHook().deploy(str(tmp_path / "nothing"))
    (tmp_path / "empty").mkdir()
    with pytest.raises(ValueError, match="has no files"):
        CpanelHook().deploy(str(tmp_path / "empty"))
    for target in ("", "/", "../other", "public_html/../.ssh"):
        with pytest.raises(ValueError, match="inside the account's home"):
            CpanelHook().deploy(str(report), target)
    assert account.calls == []


def test_a_file_that_did_not_reach_its_place_fails_the_task(account, report):
    account.tar_says = "index.html\ntar: ./index.html: Cannot open: Permission denied\n"
    with pytest.raises(CpanelError, match="Cannot open: Permission denied"):
        CpanelHook().deploy(str(report))
    assert account.calls[-1] == "unlink"


def test_connection_button(account):
    assert CpanelHook().test_connection() == (True, "The username and the API token work.")
    assert CpanelHook("wrong_token").test_connection() == (False, "cPanel refused the username or the API token.")


def test_what_stays_out():
    assert skipped("a/.git", [])
    assert skipped("a/b.tmp", ["*.tmp"])
    assert skipped("drafts", ["/drafts/"])
    assert not skipped("a/drafts", ["/drafts/"])
    assert not skipped(".gitignore", [])


def test_a_whole_run(account, tmp_path, monkeypatch):
    """Airflow itself runs the DAG, and the page is in the folder that the template named."""
    monkeypatch.setenv("WHOLE_RUN_FOLDER", str(tmp_path / "written"))
    run = load_dag(HERE / "dags" / "whole_run.py").dag.test()
    assert str(getattr(run.state, "value", run.state)) == "success"
    assert (account.home / "public_html/reports/whole_run/index.html").read_text() == "<h1>Sales</h1>"


def test_airflow_finds_the_provider():
    from airflow.providers_manager import ProvidersManager

    manager = ProvidersManager()
    assert manager.providers["airflow-provider-cpanel-deploy"].version == __version__
    hook = manager.hooks["cpanel"]
    assert hook.hook_name == "cPanel"
    assert hook.connection_id_attribute_name == "cpanel_conn_id"


def test_example_dag_loads():
    load_dag(HERE.parent / "example_dags" / "example_cpanel_deploy.py")
