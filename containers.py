"""What the workflow asks of images.json.

  python3 containers.py builds   the list of images to build, for GitHub Actions
  python3 containers.py pages    writes images/<name>/README.md to each image's page on Docker Hub"""
import json
import os
import pathlib
import sys
import urllib.request

HERE = pathlib.Path(__file__).parent
IMAGES = json.loads((HERE / "images.json").read_text(encoding="utf-8"))
HUB = "https://hub.docker.com/v2"


def builds():
    out = []
    for image in IMAGES:
        for build in image["builds"]:
            arguments = " ".join("--build-arg %s=%s" % pair for pair in build.get("args", {}).items())
            out.append({
                "name": image["name"],
                "context": image.get("context", "images/" + image["name"]),
                "platforms": image["platforms"],
                "github": image.get("github", True),
                "tags": " ".join(build["tags"]),
                "args": arguments,
                "test": build.get("test", image.get("test", "")),
            })
    return out


def call(method, path, body, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    request = urllib.request.Request(HUB + path, json.dumps(body).encode(), headers, method=method)
    with urllib.request.urlopen(request, timeout=30) as answer:
        return json.load(answer)


def pages():
    user = os.environ["HUB_USER"]
    token = call("POST", "/auth/token", {"identifier": user, "secret": os.environ["HUB_TOKEN"]})["access_token"]
    for image in IMAGES:
        text = (HERE / "images" / image["name"] / "README.md").read_text(encoding="utf-8")
        call("PATCH", "/repositories/%s/%s/" % (user, image["name"]), {"description": image["short"], "full_description": text}, token)
        print("written:", image["name"])


def check():
    for image in IMAGES:
        text = (HERE / "images" / image["name"] / "README.md").read_text(encoding="utf-8")
        assert len(image["short"]) <= 100, "%s: the short text has %d letters, Docker Hub takes 100" % (image["name"], len(image["short"]))
        assert len(text.encode()) <= 25000, image["name"] + ": the page is too long for Docker Hub"
        assert text.startswith("# "), image["name"]


if __name__ == "__main__":
    check()
    if sys.argv[1:] == ["builds"]:
        print("builds=" + json.dumps(builds()))
    elif sys.argv[1:] == ["pages"]:
        pages()
    else:
        sys.exit(__doc__)
