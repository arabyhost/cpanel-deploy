"""A stand-in for the part of cPanel's API that the provider uses. It keeps the account's home in a folder and answers
the way a real server does, refusals included, over HTTPS with a certificate made for the test."""

import json
import os
import pathlib
import ssl
import subprocess
import tarfile
import threading
import urllib.parse
from email import message_from_bytes
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

DAGS = pathlib.Path(__file__).parent / "dags"
os.environ["AIRFLOW__CORE__DAGS_FOLDER"] = str(DAGS)


class Account(HTTPServer):
    def __init__(self, home):
        super().__init__(("localhost", 0), Handler)
        self.home = home
        self.calls = []
        self.tar_says = ""


class Handler(BaseHTTPRequestHandler):
    def _answer(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _known(self):
        if self.headers.get("Authorization") == "cpanel demo:TESTTOKEN":
            return True
        self._answer({"errors": ["Access denied"]}, 401)
        return False

    def do_GET(self):
        self.server.calls.append(self.path)
        if self._known():
            self._answer({"status": 1, "errors": None, "data": {"megabytes_used": 12}})

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        if not self._known():
            return
        if self.path == "/execute/Fileman/upload_files":
            self.server.calls.append("upload")
            head = f"Content-Type: {self.headers['Content-Type']}\r\n\r\n".encode()
            parts = {part.get_param("name", header="content-disposition"): part for part in message_from_bytes(head + body).get_payload()}
            folder = parts["dir"].get_payload(decode=True).decode()
            (self.server.home / folder / parts["file-1"].get_filename()).write_bytes(parts["file-1"].get_payload(decode=True))
            self._answer({"status": 1, "errors": None, "data": {"succeeded": 1, "failed": 0, "uploads": []}})
            return
        form = dict(urllib.parse.parse_qsl(body.decode(), keep_blank_values=True))
        name = form["op"] if form["cpanel_jsonapi_func"] == "fileop" else form["cpanel_jsonapi_func"]
        self.server.calls.append(name)
        row, error, home = {"result": 1}, None, self.server.home
        if name == "mkdir":
            try:
                (home / form["path"] / form["name"]).mkdir()
            except FileExistsError:
                error = "File exists"
        elif name == "extract":
            assert form["destfiles"].startswith("/")
            row["output"] = self.server.tar_says
            with tarfile.open(home / form["sourcefiles"]) as archive:
                archive.extractall(home / form["destfiles"].lstrip("/"))
        elif name == "unlink":
            (home / form["sourcefiles"]).unlink()
        result = {"data": [row], "event": {"result": 1}}
        if error:
            result["error"] = error
        self._answer({"cpanelresult": result})

    def log_message(self, *args):
        pass


@pytest.fixture(scope="session")
def certificate(tmp_path_factory):
    folder = tmp_path_factory.mktemp("tls")
    command = "openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost"
    subprocess.run(
        [*command.split(), "-keyout", folder / "key.pem", "-out", folder / "cert.pem"], check=True, capture_output=True
    )
    return folder


@pytest.fixture
def account(monkeypatch, tmp_path, certificate):
    home = tmp_path / "home"
    (home / "public_html").mkdir(parents=True)
    server = Account(home)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certificate / "cert.pem", certificate / "key.pem")
    server.socket = context.wrap_socket(server.socket, server_side=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    connection = {
        "conn_type": "cpanel",
        "host": "localhost",
        "port": server.server_port,
        "login": "demo",
        "password": "TESTTOKEN",
        "extra": {"verify": str(certificate / "cert.pem")},
    }
    monkeypatch.setenv("AIRFLOW_CONN_CPANEL_DEFAULT", json.dumps(connection))
    monkeypatch.setenv("AIRFLOW_CONN_WRONG_TOKEN", json.dumps({**connection, "password": "OTHER"}))
    monkeypatch.setenv("AIRFLOW_CONN_UNKNOWN_CERTIFICATE", json.dumps({**connection, "extra": {}}))
    yield server
    server.shutdown()
    server.server_close()


@pytest.fixture
def report(tmp_path):
    folder = tmp_path / "report"
    for name, content in {
        "index.html": "new",
        "assets/app.js": "app",
        "assets/app.js.map": "map",
        "أهلا/a b,c.txt": "hello",
        ".well-known/x": "x",
        ".env": "SECRET=1",
        "api/.env": "SECRET=2",
        ".git/HEAD": "ref",
    }.items():
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)
    (folder / "link").symlink_to("/etc/hostname")
    return folder
