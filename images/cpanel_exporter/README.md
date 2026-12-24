# cPanel exporter

A [Prometheus](https://prometheus.io/) exporter that tells how full your cPanel hosting accounts are and when their SSL certificates end: disk space, number of files, bandwidth, mailboxes, databases, memory and certificates.

It asks cPanel's own API with an API token of each account. No root, no WHM and nothing to install on the hosting server, so it works with shared hosting from any company that runs cPanel, and one exporter watches all of your accounts.

## Run it

Create a token in each cPanel under *Security → Manage API Tokens*, keep it in a file, and write `/etc/cpanel_exporter/cpanel_exporter.yml`:

```yaml
accounts:
  shop:
    host: server.example.com   # the name in the address of your cPanel
    user: shop
    token_file: /etc/cpanel_exporter/shop.token
```

```
docker run -d -p 10083:10083 -v /etc/cpanel_exporter:/etc/cpanel_exporter:ro arabyhost/cpanel_exporter:1
```

The container runs as the user 65532, which must be able to read the token files. Then point Prometheus at port 10083, with a `scrape_timeout` of 30 seconds.

The same in Compose:

```yaml
services:
  cpanel_exporter:
    image: arabyhost/cpanel_exporter:1
    restart: unless-stopped
    ports: ['127.0.0.1:10083:10083']
    volumes: ['./cpanel_exporter:/etc/cpanel_exporter:ro']
```

## What comes with it

- Seven alert rules and a Grafana dashboard, [in the repository](https://github.com/arabyhost/cpanel_exporter).
- [What each number means, and what to do when it is too high](https://arabyhost.com/en/guides/monitor-cpanel-account/).
- A Helm chart: `oci://ghcr.io/arabyhost/charts/cpanel-exporter`.

A token opens the whole cPanel account, so give it an expiry date. The exporter itself only reads.

Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. It works with any hosting company's cPanel, and is not a product of cPanel, L.L.C. Built every week from [arabyhost/containers](https://github.com/arabyhost/containers), so the base image keeps its security fixes. Also at `ghcr.io/arabyhost/cpanel_exporter`.
