# cPanel deploy

Deploys a built site to any cPanel hosting account from a CI pipeline, with an API token. No SSH, no FTP, nothing to install on the server.

Shared hosting plans often come without SSH, so the usual `rsync` step has nothing to connect to. This tool packs the folder your pipeline built, uploads it in one request, unpacks it over `public_html` and removes the archive.

## GitLab CI

```yaml
deploy:
  image:
    name: arabyhost/cpanel-deploy:1
    entrypoint: ['']
  variables:
    CPANEL_HOST: server.example.com
    CPANEL_USERNAME: demo
    CPANEL_SOURCE: dist
  script:
    - cpanel-deploy
```

`CPANEL_TOKEN` is a masked variable of the project.

## Woodpecker and Drone

```yaml
  - name: deploy
    image: arabyhost/cpanel-deploy:1
    settings:
      host: server.example.com
      username: demo
      token:
        from_secret: cpanel_token
      source: dist
```

## Anywhere else

```
docker run --rm -v "$PWD:/site" -w /site -e CPANEL_HOST=server.example.com -e CPANEL_USERNAME=demo -e CPANEL_TOKEN -e CPANEL_SOURCE=dist arabyhost/cpanel-deploy:1
```

## Settings

| Name | Default | |
| --- | --- | --- |
| `CPANEL_HOST` | | the server's own name, the one in the address of your cPanel |
| `CPANEL_USERNAME` | | the cPanel username |
| `CPANEL_TOKEN` | | an API token of that account, from *Security → Manage API Tokens* |
| `CPANEL_SOURCE` | `.` | the folder to deploy |
| `CPANEL_TARGET` | `public_html` | the folder that receives it |
| `CPANEL_EXCLUDE` | | names or paths to leave out, such as `*.map` |

Files that the target has and the build lacks stay on the server. `.git` and `.env` are never uploaded.

- [Three ways to deploy to cPanel automatically, compared](https://arabyhost.com/en/guides/deploy-from-github/)
- [Ready projects for VitePress, Jekyll and Eleventy](https://github.com/arabyhost/cpanel-deploy-examples)
- [Source](https://github.com/arabyhost/cpanel-deploy), which is also a GitHub action

Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. It works with any hosting company's cPanel, and is not a product of cPanel, L.L.C. Built every week from [arabyhost/containers](https://github.com/arabyhost/containers), so the base image keeps its security fixes. Also at `ghcr.io/arabyhost/cpanel-deploy`.
