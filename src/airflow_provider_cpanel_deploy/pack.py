"""The folder as one archive."""

from __future__ import annotations

import fnmatch
import os
import tarfile
from typing import IO

# always stays out: the history of the code, and the file that holds passwords
ALWAYS = (".git", ".env")


def skipped(relative: str, exclude: list[str]) -> bool:
    """A pattern without a slash matches a name at any depth; one with a slash matches from the folder itself."""
    base = relative.rsplit("/", 1)[-1]
    if base in ALWAYS:
        return True
    for pattern in exclude:
        pattern = pattern.rstrip("/")
        if "/" in pattern:
            if fnmatch.fnmatchcase(relative, pattern.lstrip("/")):
                return True
        elif fnmatch.fnmatchcase(base, pattern):
            return True
    return False


def pack(source: str, exclude: list[str], into: IO[bytes]) -> tuple[int, list[str]]:
    """Write ``source`` as a tar.gz. Gives the number of files, and the symbolic links that were left out."""
    if not os.path.isdir(source):
        raise ValueError(f"The source {source!r} is not a folder on this worker.")
    files, links = 0, []
    with tarfile.open(fileobj=into, mode="w:gz") as archive:
        for folder, folders, names in os.walk(source):
            here = os.path.relpath(folder, source).replace(os.sep, "/")
            here = "" if here == "." else here + "/"
            for name in sorted(folders):
                if os.path.islink(os.path.join(folder, name)):
                    links.append(here + name)
            folders[:] = sorted(
                name
                for name in folders
                if not skipped(here + name, exclude) and not os.path.islink(os.path.join(folder, name))
            )
            for name in folders:
                entry = tarfile.TarInfo(here + name)
                entry.type, entry.mode = tarfile.DIRTYPE, 0o755
                entry.mtime = int(os.path.getmtime(os.path.join(folder, name)))
                archive.addfile(entry)
            for name in sorted(names):
                path = os.path.join(folder, name)
                if skipped(here + name, exclude):
                    continue
                if os.path.islink(path):
                    links.append(here + name)
                    continue
                if not os.path.isfile(path):
                    continue
                with open(path, "rb") as content:
                    status = os.fstat(content.fileno())
                    entry = tarfile.TarInfo(here + name)
                    entry.size, entry.mtime = status.st_size, int(status.st_mtime)
                    entry.mode = 0o755 if status.st_mode & 0o100 else 0o644
                    archive.addfile(entry, content)
                files += 1
    if not files:
        raise ValueError(f"The source folder {source!r} has no files: did the task before this one write them?")
    return files, links
