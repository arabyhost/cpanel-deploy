"""Runs real builds with the jar, against a small stand-in for cPanel's API that unpacks what it gets."""
import cgi_free as forms
import http.server
import json
import os
import pathlib
import shutil
import ssl
import subprocess
import tarfile
import tempfile
import threading
import time
import unittest
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
JAR = ROOT / "build" / "ant-cpanel.jar"
TOKEN = "TESTTOKEN1234567890"
BUILD = """<?xml version="1.0" encoding="UTF-8"?>
<project name="shop" default="deploy" xmlns:cp="antlib:com.arabyhost.ant">
  <target name="deploy">
    <cp:deploy host="${host}" username="demo" tokenfile="${token}">
      <fileset dir="dist" excludes="**/*.map"/>
    </cp:deploy>
  </target>
  <target name="deep">
    <cp:deploy host="${host}" username="demo" tokenfile="${token}" target="/sites/shop/web/">
      <fileset dir="dist" includes="index.html"/>
      <zipfileset src="docs.zip" prefix="docs"/>
    </cp:deploy>
  </target>
  <target name="variable"><cp:deploy host="${host}" username="demo"><fileset dir="dist"/></cp:deploy></target>
  <target name="careful"><cp:deploy host="${host}" username="demo" tokenfile="${token}" failonerror="false"><fileset dir="dist"/></cp:deploy><echo message="went on"/></target>
  <target name="nothing"><cp:deploy host="${host}" username="demo" tokenfile="${token}"><fileset dir="dist" includes="*.none"/></cp:deploy></target>
  <target name="outside"><cp:deploy host="${host}" username="demo" tokenfile="${token}" target="../other"><fileset dir="dist"/></cp:deploy></target>
  <target name="nohost"><cp:deploy username="demo" tokenfile="${token}"><fileset dir="dist"/></cp:deploy></target>
</project>
"""


class CPanel(http.server.BaseHTTPRequestHandler):
    home = None
    calls = []
    status = 200
    raw = None
    output = ""
    refuse_upload = ""

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        if self.headers["Authorization"] != "cpanel demo:" + TOKEN:
            return self.say(401, b"")
        if self.status != 200 or self.raw is not None:
            return self.say(self.status, self.raw or b"")
        if self.path == "/execute/Fileman/upload_files":
            fields = forms.read(self.headers["Content-Type"], body)
            self.calls.append("upload")
            if self.refuse_upload:
                return self.tell({"status": 0, "errors": [self.refuse_upload], "data": None})
            name, content = fields["file-1"]
            (self.home / fields["dir"][1].decode() / name).write_bytes(content)
            return self.tell({"status": 1, "errors": None, "data": {"succeeded": 1, "failed": 0, "uploads": []}})
        form = dict(urllib.parse.parse_qsl(body.decode(), keep_blank_values=True))
        assert form["cpanel_jsonapi_user"] == "demo" and form["cpanel_jsonapi_module"] == "Fileman", form
        what = form["cpanel_jsonapi_func"]
        what = form["op"] if what == "fileop" else what
        self.calls.append(what)
        row, error = {"result": 1}, None
        if what == "mkdir":
            try:
                (self.home / form["path"] / form["name"]).mkdir()
            except FileExistsError:
                error = "File exists"
        elif what == "extract":
            target = self.home / form["destfiles"].lstrip("/")
            with tarfile.open(self.home / form["sourcefiles"]) as archive:
                names = archive.getnames()
                assert not [n for n in names if n.startswith("/") or ".." in n.split("/")], names
                CPanel.modes = {m.name: oct(m.mode) for m in archive}
            # a real server unpacks with GNU tar
            subprocess.run(["tar", "-xzf", str(self.home / form["sourcefiles"]), "-C", str(target)], check=True, capture_output=True,
                           env=dict(os.environ, LC_ALL="C"))
            row["output"] = self.output
        elif what == "unlink":
            (self.home / form["sourcefiles"]).unlink()
        answer = {"data": [row], "event": {"result": 1}}
        if error:
            answer["error"] = error
        self.tell({"cpanelresult": answer})

    def tell(self, value):
        self.say(200, json.dumps(value).encode())

    def say(self, status, body):
        self.send_response(status)
        if 300 <= status < 400:
            self.send_header("Location", "https://example.com/")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


class Builds(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.keys = pathlib.Path(tempfile.mkdtemp())
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=localhost",
                        "-addext", "subjectAltName=DNS:localhost", "-keyout", str(cls.keys / "key"), "-out", str(cls.keys / "crt")],
                       check=True, capture_output=True)
        subprocess.run([str(pathlib.Path(os.environ["JAVA_HOME"]) / "bin" / "keytool"), "-importcert", "-noprompt", "-alias", "test",
                        "-file", str(cls.keys / "crt"), "-keystore", str(cls.keys / "trust"), "-storepass", "changeit"],
                       check=True, capture_output=True)
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), CPanel)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cls.keys / "crt", cls.keys / "key")
        cls.server.socket = context.wrap_socket(cls.server.socket, server_side=True)
        cls.host = "localhost:%d" % cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        shutil.rmtree(cls.keys)

    def setUp(self):
        self.dir = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        self.home = self.dir / "home"
        (self.home / "public_html" / "uploads").mkdir(parents=True)
        (self.home / "public_html" / "index.html").write_text("old")
        (self.home / "public_html" / "uploads" / "photo.jpg").write_text("photo")
        CPanel.home, CPanel.calls, CPanel.status, CPanel.raw = self.home, [], 200, None
        CPanel.output, CPanel.refuse_upload = "", ""
        long = "a-very-long-folder-name-that-old-archives-cannot-hold/" * 4 + "page.html"
        for name, text in {
            "index.html": "new", "assets/app.js": "app", "assets/app.js.map": "map", "أهلا/صفحة أولى.html": "مرحبا",
            ".env": "SECRET=1", "api/.env": "SECRET=2", ".htaccess": "Options -Indexes", long: "long", "empty.txt": "",
        }.items():
            path = self.dir / "dist" / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
        self.long = long
        (self.dir / "build.xml").write_text(BUILD, encoding="utf-8")
        (self.dir / "token").write_text(TOKEN + "\n")

    def ant(self, target, trust=True, env=None, **properties):
        run = dict(os.environ, LC_ALL="C.UTF-8", **(env or {}))
        run["ANT_OPTS"] = ("-Djavax.net.ssl.trustStore=%s -Djavax.net.ssl.trustStorePassword=changeit " % (self.keys / "trust") if trust else "") + "-Dfile.encoding=UTF-8"
        values = dict({"host": self.host, "token": str(self.dir / "token")}, **properties)
        done = subprocess.run(["ant", "-lib", str(JAR), *["-D%s=%s" % v for v in values.items() if v[1] is not None], target],
                              cwd=self.dir, env=run, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
        text = done.stdout.decode("utf-8", "replace")
        self.assertNotIn(TOKEN, text)
        self.assertEqual([], list((self.home / ".cpanel-deploy").glob("*")) if (self.home / ".cpanel-deploy").exists() else [], text)
        return done.returncode, text

    def site(self, name, root="public_html"):
        return (self.home / root / name).read_text(encoding="utf-8")

    def test_deploys_and_leaves_the_rest_alone(self):
        code, text = self.ant("deploy")
        self.assertEqual(0, code, text)
        self.assertEqual(["new", "app", "مرحبا", "photo", "long", "", "Options -Indexes"],
                         [self.site(n) for n in ("index.html", "assets/app.js", "أهلا/صفحة أولى.html", "uploads/photo.jpg", self.long, "empty.txt", ".htaccess")])
        for name in (".env", "api/.env", "assets/app.js.map"):
            self.assertFalse((self.home / "public_html" / name).exists(), name)
        self.assertIn("Left out, it holds passwords: api/.env", text)
        self.assertIn("Packed 6 files", text)
        self.assertIn("Deployed to public_html on localhost", text)
        self.assertEqual(["mkdir", "upload", "mkdir", "extract", "unlink"], CPanel.calls)
        self.assertEqual({"0o755", "0o644"}, set(CPanel.modes.values()))

    def test_a_deep_target_and_files_of_a_zip(self):
        import zipfile
        with zipfile.ZipFile(self.dir / "docs.zip", "w") as z:
            z.writestr("guide/one.html", "one")
        code, text = self.ant("deep")
        self.assertEqual(0, code, text)
        self.assertEqual("new", self.site("index.html", "sites/shop/web"))
        self.assertEqual("one", self.site("docs/guide/one.html", "sites/shop/web"))
        self.assertEqual("old", self.site("index.html"))

    def test_the_token_from_the_environment(self):
        code, text = self.ant("variable", env={"CPANEL_TOKEN": TOKEN}, token=None)
        self.assertEqual(0, code, text)
        self.assertEqual("new", self.site("index.html"))
        code, text = self.ant("variable", token=None)
        self.assertIn("There is no API token", text)
        self.assertEqual(1, code)

    def stops(self, words, target="deploy", **more):
        code, text = self.ant(target, **more)
        self.assertEqual(1, code, text)
        self.assertIn(words, text)
        self.assertEqual("old", self.site("index.html"))

    def test_a_wrong_token(self):
        (self.dir / "token").write_text("ANOTHERTOKEN")
        self.stops("cPanel refused the username or the API token")

    def test_a_token_file_with_two_lines(self):
        (self.dir / "token").write_text("ONE\nTWO")
        self.stops("must hold one cPanel API token and nothing else")

    def test_a_proxy(self):
        CPanel.status = 302
        self.stops("use the server's own name")

    def test_another_service(self):
        CPanel.raw = b"<html>"
        self.stops("the answer is not cPanel's")

    def test_a_broken_server(self):
        CPanel.status = 502
        self.stops("HTTP 502")

    def test_a_certificate_nobody_signed(self):
        self.stops("there is no answer from the server", trust=False)
        self.assertEqual([], CPanel.calls)

    def test_a_refused_upload(self):
        CPanel.refuse_upload = 'The file is too large for "demo" \u2014 \\ limit'
        self.stops('The upload failed: The file is too large for "demo" \u2014 \\ limit')

    def test_no_files(self):
        self.stops("There are no files to deploy", "nothing")
        self.assertEqual([], CPanel.calls)

    def test_a_target_outside_the_account(self):
        self.stops("The target must be a folder inside the account's home", "outside")

    def test_no_host(self):
        self.stops("Give <deploy> the host and the username", "nohost")

    def test_a_host_that_is_an_address(self):
        self.stops("is not a server name", host="https://example.com/cpanel")

    def test_a_full_account(self):
        CPanel.output = "a\ntar: index.html: Cannot write: Disk quota exceeded\n"
        code, text = self.ant("deploy")
        self.assertEqual(1, code)
        self.assertIn("could not be unpacked in public_html: tar: index.html: Cannot write: Disk quota exceeded", text)

    def test_a_build_that_goes_on(self):
        CPanel.status = 500
        code, text = self.ant("careful")
        self.assertEqual(0, code, text)
        self.assertIn("went on", text)
        self.assertIn("HTTP 500", text)

    def example(self, folder, *command):
        """Runs an example as it stands in the folder examples, with the test's server in the place of server.example.com."""
        if not shutil.which(command[0]):
            self.skipTest(command[0] + " is not here")
        home = self.dir / "example"
        shutil.copytree(ROOT / "examples" / folder, home)
        (home / "lib").mkdir(exist_ok=True)
        shutil.copy(JAR, home / "lib" / "ant-cpanel.jar")
        for name in ("build.xml", "pom.xml", "build.gradle"):
            if (home / name).exists():
                text = (home / name).read_text(encoding="utf-8")
                self.assertIn("server.example.com", text)
                (home / name).write_text(text.replace("server.example.com", self.host), encoding="utf-8")
        trust = "-Djavax.net.ssl.trustStore=%s -Djavax.net.ssl.trustStorePassword=changeit -Dfile.encoding=UTF-8" % self.trust_all()
        for wait in (15, 45, 0):
            done = subprocess.run(command, cwd=home, env=dict(os.environ, LC_ALL="C.UTF-8", JAVA_TOOL_OPTIONS=trust, CPANEL_TOKEN=TOKEN),
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=400)
            text = done.stdout.decode("utf-8", "replace")
            # Maven's plugins come from its repository, which is busy at times. That is not what is tested here.
            if done.returncode == 0 or not wait or not ("Could not transfer" in text or "could not be resolved" in text):
                break
            time.sleep(wait)
        print("\n[%s] %s" % (folder, " | ".join(l.strip() for l in text.splitlines() if "acked " in l or "eployed to" in l)))
        self.assertEqual(0, done.returncode, text[-6000:])
        self.assertNotIn(TOKEN, text)
        self.assertIn("Deployed to public_html/docs", text)
        self.assertEqual("old", self.site("index.html"))
        self.assertEqual([], list((self.home / ".cpanel-deploy").glob("*")))
        return sorted(str(p.relative_to(self.home / "public_html/docs")) for p in (self.home / "public_html/docs").rglob("Money.html"))

    def trust_all(self):
        """Java's own list of authorities with the test's certificate added, because Maven must still reach its repository."""
        home = pathlib.Path(os.environ["JAVA_HOME"])
        store = next(p for p in (home / "lib/security/cacerts", home / "jre/lib/security/cacerts") if p.exists())
        shutil.copy(store, self.dir / "cacerts")
        (self.dir / "cacerts").chmod(0o644)
        subprocess.run([str(home / "bin" / "keytool"), "-importcert", "-noprompt", "-alias", "test", "-file", str(self.keys / "crt"),
                        "-keystore", str(self.dir / "cacerts"), "-storepass", "changeit"], check=True, capture_output=True)
        return self.dir / "cacerts"

    def newer(self):
        if (pathlib.Path(os.environ["JAVA_HOME"]) / "jre").exists():
            self.skipTest("this example is written for Java 17 and later")

    def test_the_ant_example(self):
        self.assertEqual(["com/example/Money.html"], self.example("ant", "ant", "-lib", "lib"))

    def test_the_gradle_example(self):
        self.newer()
        self.assertEqual(["com/example/Money.html"], self.example("gradle", "gradle", "--no-daemon", "-i", "publishDocs"))

    def test_the_maven_example(self):
        self.newer()
        self.assertIn("apidocs/com/example/Money.html", self.example("maven", "mvn", "-B", "post-site"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
