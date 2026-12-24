# PostgreSQL with domain_names

The official `postgres` image with one extension added: functions for domain names in every alphabet.

```
docker run -d --name db -e POSTGRES_PASSWORD=change-me -p 127.0.0.1:5432:5432 arabyhost/postgres-domain-names:18
```

The extension is already created in the first database:

```sql
SELECT domain_from('https://www.مثال.com/عن-الشركة');   -- مثال.com
SELECT domain_ascii('مثال.com');                        -- xn--mgbh0fb.com
SELECT domain_unicode('xn--mgbh0fb.com');               -- مثال.com
SELECT domain_problem('my shop.com');                   -- " " is not allowed in a name
SELECT domain_arab_country('مثال.السعودية');            -- SA
```

In another database, run `CREATE EXTENSION domain_names;` once. All functions are immutable, so an index, a generated column and a `CHECK` can use them.

Tags: `18` (also `latest`) and `17`, each on Alpine. Everything else, volumes and variables included, works as [the official image](https://hub.docker.com/_/postgres) says.

- [Every function](https://github.com/arabyhost/pg-domain-names/blob/main/doc/domain_names.md)
- [Punycode converter in the browser](https://arabyhost.com/en/tools/punycode-converter/)
- [The country domains of the Arab world, and who may register them](https://arabyhost.com/en/guides/arab-country-domains/)

Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. Built every week from [arabyhost/containers](https://github.com/arabyhost/containers), so the base image keeps its security fixes. Also at `ghcr.io/arabyhost/postgres-domain-names`.
