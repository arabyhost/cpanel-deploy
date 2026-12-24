"""The task that publishes a folder."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from airflow_provider_cpanel_deploy._compat import BaseOperator
from airflow_provider_cpanel_deploy.hook import CpanelHook


class CpanelDeployOperator(BaseOperator):
    """Publish a folder on a cPanel hosting account, with an API token and no SSH.

    The folder is packed, uploaded in one request and unpacked in its place, and the archive is removed. Files that the
    target has and the source lacks stay where they are. ``.git`` and ``.env`` never go up.

    The task's result is the number of files.

    :param source: the folder on the worker, such as ``/tmp/reports/{{ ds }}``.
    :param target: the folder that receives its content, inside the account's home.
    :param exclude: names or paths to leave out, such as ``*.tmp``.
    :param cpanel_conn_id: the Airflow connection that holds the server, the username and the token.
    """

    template_fields: Sequence[str] = ("source", "target", "exclude")
    ui_color = "#e2f3ee"

    def __init__(
        self,
        *,
        source: str,
        target: str = "public_html",
        exclude: list[str] | None = None,
        cpanel_conn_id: str = CpanelHook.default_conn_name,
        **kwargs: Any,
    ) -> None:
        super().__init__(**kwargs)
        self.source = source
        self.target = target
        self.exclude = exclude
        self.cpanel_conn_id = cpanel_conn_id

    def execute(self, context: Any) -> int:
        files = CpanelHook(self.cpanel_conn_id).deploy(self.source, self.target, self.exclude)
        self.log.info("Published %s files in %s.", files, self.target)
        return files
