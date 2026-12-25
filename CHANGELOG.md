# Changelog

## 1.1.0

- `clean`: files that an earlier deploy brought and the new build no longer has go to cPanel's trash, with the folders that became empty. Off by default, and it never touches a file that came from anywhere else.

## 1.0.1

- The image describes itself: version, documentation, licence and maintainer. The tool is unchanged.

## 1.0.0

- First release: packs a folder, uploads it through cPanel's API with a token, unpacks it over the target and removes the archive.
