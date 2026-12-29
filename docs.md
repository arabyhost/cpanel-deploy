---
name: cPanel Deploy
description: Deploy a built site to cPanel hosting with an API token, without SSH or FTP.
author: ArabyHost
tags: [deploy, publish, cpanel, hosting]
icon: https://arabyhost.com/icon-512.png
containerImage: ghcr.io/arabyhost/cpanel-deploy
containerImageUrl: https://github.com/arabyhost/cpanel-deploy/pkgs/container/cpanel-deploy
url: https://github.com/arabyhost/cpanel-deploy
---

Puts the files your pipeline built on a cPanel hosting account. It works on shared hosting that has no SSH: the plugin
packs the folder, uploads it once through cPanel's API, unpacks it over the target and removes the archive.

```yaml
steps:
  - name: build
    image: node:24-alpine
    commands:
      - npm ci
      - npm run build

  - name: deploy
    image: ghcr.io/arabyhost/cpanel-deploy:1
    settings:
      host: server.example.com
      username: demo
      token:
        from_secret: cpanel_token
      source: dist
    when:
      - event: push
        branch: main
```

Make the token in cPanel, under **Security › Manage API Tokens**. The
[guide to automatic deploys on cPanel hosting](https://arabyhost.com/en/guides/deploy-from-github/) compares this way
with Git Version Control and SSH.

## Settings

| Settings Name | Default       | Description                                                                                  |
| ------------- | ------------- | -------------------------------------------------------------------------------------------- |
| `host`        | _none_        | The server's own name, the one in the address of your cPanel. Port 2083, or write `name:port` |
| `username`    | _none_        | The cPanel username                                                                          |
| `token`       | _none_        | An API token of that account. It can do all that the account can, so keep it in a secret     |
| `source`      | `.`           | The folder to deploy, such as `dist` or `build`                                              |
| `target`      | `public_html` | The folder that receives it, inside the account's home                                       |
| `exclude`     | _none_        | Names or paths to leave out, such as `*.map` or `docs/`                                      |
| `clean`       | `false`       | `true` moves files of earlier deploys that this build lacks to cPanel's trash                |

## Good to know

- Files that the target has and the build lacks stay on the server. Uploads and `.htaccess` survive, and so do old assets.
  `clean` removes the ones that an earlier deploy brought, and nothing else.
- `.git` and `.env` are never uploaded. Symbolic links are left out, and the log names them.
- Files are replaced one after the other, so a visitor can meet a mix of old and new for a moment.
- The certificate of the server is always checked.

Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. It works with any
hosting company's cPanel, and is not a product of cPanel, L.L.C.

## بالعربية

أداة ترفع موقعك الجاهز من GitHub Actions أو GitLab CI أو Woodpecker إلى أي استضافة cPanel بمفتاح API، بلا SSH ولا FTP. تضغط الملفات وترفعها في طلب واحد ثم تفكّها داخل `public_html`. من [عربي هوست](https://arabyhost.com/web-hosting/)، ومفاتيح API مفتوحة في باقات استضافة المواقع عنده.
