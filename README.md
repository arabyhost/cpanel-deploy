# Containers

ArabyHost's open source programs as container images, for `amd64` and `arm64`.

| Image | |
| --- | --- |
| [`cpanel_exporter`](images/cpanel_exporter/README.md) | Prometheus exporter for cPanel hosting accounts: disk, files, bandwidth, mailboxes, SSL dates |
| [`cpanel-deploy`](images/cpanel-deploy/README.md) | Deploy a built site to cPanel hosting from any CI pipeline, with an API token and no SSH or FTP |
| [`dns-zone-check`](images/dns-zone-check/README.md) | Finds the mistakes in a DNS zone file before your name server does, with line and column |
| [`fix-arabic-text`](images/fix-arabic-text/README.md) | Arabic text that shows as symbols, turned back into letters: files, subtitles, SQL dumps |
| [`postgres-domain-names`](images/postgres-domain-names/README.md) | PostgreSQL with functions for domain names in every alphabet: Punycode, checks, links, e-mail |

```
docker pull ghcr.io/arabyhost/dns-zone-check
```

`images.json` lists what is built and how each image is tried before it is published. The workflow builds all of them every week from their released versions, so the base images keep their security fixes.

A fault in a program itself belongs to its own repository, which each page names. More of our work: [open source at ArabyHost](https://arabyhost.com/en/open-source/).

MIT. The programs keep their own licences.
