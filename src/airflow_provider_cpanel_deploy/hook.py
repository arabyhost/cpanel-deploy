"""The connection to one cPanel account."""

from __future__ import annotations

import io
import os
import re
import secrets
import tempfile
from collections.abc import Iterator
from typing import IO, Any

import requests

from airflow_provider_cpanel_deploy._compat import BaseHook
from airflow_provider_cpanel_deploy.pack import pack

# where the archive waits: a folder in the account's home, outside the website
PARKING = ".cpanel-deploy"

# what tar prints when a file did not reach its place, although cPanel calls the job done
BROKEN = re.compile(
    r"[^\n]*(?:cannot |not in gzip format|unexpected end|quota exceeded|no space left|permission denied)[^\n]*",
    re.IGNORECASE,
)


class CpanelError(RuntimeError):
    """cPanel refused, or did not answer as cPanel does."""


class _Form:
    """A form with one file, read from the disk piece by piece. cPanel wants to know its length first, so this has a
    length, and nothing else that would make requests send it in chunks of an unknown number."""

    def __init__(self, folder: str, name: str, content: IO[bytes]) -> None:
        self.boundary = secrets.token_hex(16)
        line = f"--{self.boundary}\r\nContent-Disposition: form-data; name="
        head = f'{line}"dir"\r\n\r\n{folder}\r\n{line}"file-1"; filename="{name}"\r\n'
        head += "Content-Type: application/octet-stream\r\n\r\n"
        tail = f"\r\n--{self.boundary}--\r\n"
        size = content.seek(0, os.SEEK_END)
        content.seek(0)
        self._parts = [io.BytesIO(head.encode()), content, io.BytesIO(tail.encode())]
        self._length = len(head.encode()) + size + len(tail)

    def __len__(self) -> int:
        return self._length

    def __iter__(self) -> Iterator[bytes]:
        return iter(lambda: self.read(65536), b"")

    def read(self, size: int = -1) -> bytes:
        while self._parts:
            piece = self._parts[0].read(size)
            if piece:
                return piece
            self._parts.pop(0)
        return b""


class CpanelHook(BaseHook):
    """Talks to a hosting account with the API token of an Airflow connection of the type ``cpanel``.

    The connection holds the server's name in ``host``, the cPanel username in ``login`` and the token in
    ``password``. The port is 2083 unless you write another. ``{"verify": "/path/to/ca.pem"}`` in the extra field names
    the certificate authority to trust, for a server whose certificate is not signed by a public one.

    :param cpanel_conn_id: the connection's id.
    """

    conn_name_attr = "cpanel_conn_id"
    default_conn_name = "cpanel_default"
    conn_type = "cpanel"
    hook_name = "cPanel"

    def __init__(self, cpanel_conn_id: str = default_conn_name, timeout: float = 300) -> None:
        super().__init__()
        self.cpanel_conn_id = cpanel_conn_id
        self.timeout = timeout
        self._session: requests.Session | None = None
        self._base = ""
        self._username = ""

    @classmethod
    def get_ui_field_behaviour(cls) -> dict[str, Any]:
        return {
            "hidden_fields": ["schema"],
            "relabeling": {"password": "API token", "login": "cPanel username"},
            "placeholders": {"host": "server.example.com", "port": "2083"},
        }

    def get_conn(self) -> requests.Session:
        """A session that carries the token. It is made once for a hook."""
        if self._session is None:
            connection = self.get_connection(self.cpanel_conn_id)
            host = (connection.host or "").strip().removeprefix("https://").rstrip("/")
            if not re.fullmatch(r"[A-Za-z0-9.-]+", host):
                raise ValueError(f"The host of {self.cpanel_conn_id!r} is not a server name such as server.example.com.")
            if not connection.login or not connection.password:
                raise ValueError(f"The connection {self.cpanel_conn_id!r} needs a cPanel username and an API token.")
            session = requests.Session()
            session.trust_env = False  # a .netrc on the worker would replace the token
            session.headers["Authorization"] = f"cpanel {connection.login}:{connection.password}"
            session.verify = connection.extra_dejson.get("verify", True) or True
            self._base = f"https://{host}:{connection.port or 2083}"
            self._username = connection.login
            self._session = session
        return self._session

    def _send(self, method: str, path: str, **options: Any) -> dict[str, Any]:
        session = self.get_conn()
        # a redirect would carry the token to another place, so it is an error
        answer = session.request(method, self._base + path, timeout=self.timeout, allow_redirects=False, **options)
        if answer.status_code in (401, 403):
            raise CpanelError("cPanel refused the username or the API token.")
        if 300 <= answer.status_code < 400:
            raise CpanelError("The server answers with a redirect: use its own name, not a site behind a proxy.")
        if answer.status_code != 200:
            raise CpanelError(f"cPanel answered HTTP {answer.status_code}.")
        try:
            data = answer.json()
        except ValueError:
            data = None
        if not isinstance(data, dict):
            raise CpanelError("The server did not answer as cPanel does. Is the port right?")
        return data

    def uapi(self, module: str, function: str, **params: Any) -> Any:
        """Call a function of cPanel's UAPI and give its data, such as ``uapi("Quota", "get_quota_info")``."""
        return self._data(self._send("GET", f"/execute/{module}/{function}", params=params))

    @staticmethod
    def _data(answer: dict[str, Any]) -> Any:
        if answer.get("status") != 1:
            raise CpanelError("; ".join(answer.get("errors") or []) or "cPanel refused and gave no reason.")
        return answer.get("data")

    def _file(self, function: str, **values: str) -> str:
        """One of the File Manager's own operations. UAPI has none of them, so this is cPanel API 2."""
        form = {
            "cpanel_jsonapi_user": self._username,
            "cpanel_jsonapi_apiversion": "2",
            "cpanel_jsonapi_module": "Fileman",
            "cpanel_jsonapi_func": function,
            **values,
        }
        result = self._send("POST", "/json-api/cpanel", data=form).get("cpanelresult") or {}
        if result.get("error"):
            raise CpanelError(result["error"])
        rows = result.get("data")
        rows = [row for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []
        for row in rows:
            if row.get("result") == 0:
                raise CpanelError(row.get("err") or row.get("reason") or "The operation failed and cPanel gave no reason.")
        event = result.get("event") or {}
        if event.get("result") != 1:
            raise CpanelError(event.get("reason") or "The operation failed and cPanel gave no reason.")
        return "\n".join(str(row.get("output") or "") for row in rows)

    def _folders(self, target: str, mode: str) -> None:
        parent = ""
        for name in target.split("/"):
            try:
                self._file("mkdir", path=parent, name=name, permissions=mode)
            except CpanelError as error:
                if "exist" not in str(error).lower():
                    raise
            parent = f"{parent}/{name}" if parent else name

    def deploy(self, source: str, target: str = "public_html", exclude: list[str] | None = None) -> int:
        """Publish the content of a folder inside a folder of the account's home, and give the number of files.

        Files that the target has and the source lacks stay where they are.
        """
        target = target.strip("/")
        if not target or any(part in ("", ".", "..") for part in target.split("/")):
            raise ValueError("The target is a folder inside the account's home, such as public_html/reports.")
        with tempfile.TemporaryFile() as archive:
            files, links = pack(source, exclude or [], archive)
            for link in links:
                self.log.warning("Left out, a symbolic link: %s", link)
            self.get_conn()
            name = f"cpanel-deploy-{secrets.token_hex(12)}.tar.gz"
            parked = f"{PARKING}/{name}"
            self._folders(PARKING, "0700")
            form = _Form(PARKING, name, archive)
            data = self._data(
                self._send(
                    "POST",
                    "/execute/Fileman/upload_files",
                    data=form,
                    headers={"Content-Type": f"multipart/form-data; boundary={form.boundary}"},
                )
            )
            if data.get("succeeded") != 1:
                reasons = [upload.get("reason") for upload in data.get("uploads") or [] if upload.get("reason")]
                raise CpanelError("; ".join(reasons) or "cPanel did not take the file and gave no reason.")
        try:
            self._folders(target, "0755")
            output = self._file("fileop", op="extract", sourcefiles=parked, destfiles="/" + target, doubledecode="0")
            line = BROKEN.search(output)
            if line:
                raise CpanelError(f"The files could not be unpacked in {target}: {line.group().strip()}")
        finally:
            try:
                self._file("fileop", op="unlink", sourcefiles=parked, doubledecode="0")
            except (CpanelError, requests.RequestException) as error:
                self.log.warning("The archive %s could not be removed, remove it by hand: %s", parked, error)
        return files

    def test_connection(self) -> tuple[bool, str]:
        """The Test button of the connection form."""
        try:
            self.uapi("Quota", "get_quota_info")
        except (CpanelError, ValueError, requests.RequestException) as error:
            return False, str(error)
        return True, "The username and the API token work."
