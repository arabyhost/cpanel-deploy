# DNS zone check

Reads a DNS zone file and says what is wrong with it, with the line and the column, before a name server refuses it.

```
docker run --rm -v "$PWD:/zones:ro" arabyhost/dns-zone-check example.com.zone
```

Or through a pipe:

```
dig @ns1.example.com example.com AXFR | docker run -i --rm arabyhost/dns-zone-check -
```

Each line of the answer is `file:line:column: level: what is wrong`. It leaves with 1 when there is an error, so a pipeline stops there:

```yaml
zones:
  image:
    name: arabyhost/dns-zone-check:1
    entrypoint: ['']
  script:
    - python -m dnszone zones/*.zone
```

It finds, among others, a name that lacks its final dot, a CNAME beside other records, an MX that points at an address, a TXT record with a string over 255 bytes, and an SPF or DMARC record that receivers would throw away.

- [The same checker in the browser](https://arabyhost.com/en/tools/zone-file-checker/), where the file stays on your computer
- [Source](https://github.com/arabyhost/dns-zone-check), which is also a plugin for Sublime Text and a snap package

Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. Built every week from [arabyhost/containers](https://github.com/arabyhost/containers), so the base image keeps its security fixes. Also at `ghcr.io/arabyhost/dns-zone-check`.
