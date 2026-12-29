# cPanel Deploy

[![Tests](https://github.com/arabyhost/cpanel-deploy/actions/workflows/tests.yml/badge.svg)](https://github.com/arabyhost/cpanel-deploy/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Deploy a built site to any cPanel hosting account from a CI pipeline, with an API token. No SSH, no FTP, nothing to install on the server. It runs as a **GitHub action**, a **Woodpecker** or **Drone** plugin, a **GitLab CI** job or a plain container.

Shared hosting plans often come without SSH, so the usual `rsync` step has nothing to connect to. cPanel's API is there on every plan that has API tokens. This tool packs the folder your pipeline built, uploads it in one request, unpacks it over `public_html` and removes the archive.

## GitHub Actions

```yaml
name: Deploy
on:
  push:
    branches: [main]

concurrency: deploy

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npm ci && npm run build
      - uses: arabyhost/cpanel-deploy@v1
        with:
          host: server.example.com
          username: demo
          token: ${{ secrets.CPANEL_TOKEN }}
          source: dist
```

Ready to copy: [VitePress, Jekyll and Eleventy sites](https://github.com/arabyhost/cpanel-deploy-examples) that deploy this way, each with the `.htaccess` it needs. They are built and checked every week.

## Woodpecker CI

```yaml
steps:
  - name: deploy
    image: ghcr.io/arabyhost/cpanel-deploy:1
    settings:
      host: server.example.com
      username: demo
      token:
        from_secret: cpanel_token
      source: dist
```

Drone takes the same step, inside its `kind: pipeline`.

## GitLab CI

```yaml
deploy:
  image:
    name: ghcr.io/arabyhost/cpanel-deploy:1
    entrypoint: ['']
  variables:
    CPANEL_HOST: server.example.com
    CPANEL_USERNAME: demo
    CPANEL_SOURCE: dist
  script:
    - cpanel-deploy
```

`CPANEL_TOKEN` is a masked variable of the project, and `dist` comes from the build job as an artifact.

On your own computer, the same image does it too:

```bash
docker run --rm -v "$PWD:/work" -w /work -e CPANEL_HOST -e CPANEL_USERNAME -e CPANEL_TOKEN -e CPANEL_SOURCE=dist ghcr.io/arabyhost/cpanel-deploy:1
```

## Ant, Maven and Gradle

The folder [ant](ant) holds the same upload as an Apache Ant task, in one jar that Maven and Gradle can run too. It is meant for documentation: Javadoc, Maven sites and anything else a Java build writes.

The folder [gradle](gradle) holds a Gradle plugin that does it with a few lines in the build file.

## Eclipse

The folder [eclipse](eclipse) holds a plug-in for the Eclipse IDE: right-click a folder, choose *Publish to cPanel…*, and it goes up. Install it from `https://arabyhost.com/eclipse/`.

## Buildkite, Tekton and Argo

- [cpanel-deploy-buildkite-plugin](https://github.com/arabyhost/cpanel-deploy-buildkite-plugin): a line in the step that builds the site.
- [tekton-cpanel-deploy](https://github.com/arabyhost/tekton-cpanel-deploy): a Tekton task for a Kubernetes cluster.
- [argo-cpanel-deploy](https://github.com/arabyhost/argo-cpanel-deploy): the same as an Argo Workflows template.

## Get the token

1. In cPanel open **Security › Manage API Tokens** and choose **Create**.
2. Give it a name such as `deploy`, and an expiry date if you like.
3. Copy the token into a secret of your repository. cPanel shows it once.

The token can do all that the account can. Make one for each pipeline, so you can revoke it alone.

If the menu is missing, your hosting company has switched API tokens off. [ArabyHost](https://arabyhost.com/en/) has them on in its website plans.

## Settings

| Setting | Default | What it is |
| --- | --- | --- |
| `host` | | The server's own name, the one in the address of your cPanel. Port 2083, or write `name:port` |
| `username` | | The cPanel username |
| `token` | | An API token of that account |
| `source` | `.` | The folder to deploy, such as `dist` or `build` |
| `target` | `public_html` | The folder that receives it, inside the account's home |
| `exclude` | | Names or paths to leave out, separated by commas or lines: `*.map`, `docs/` |
| `clean` | `false` | `true` also removes what an earlier deploy put there and this build no longer has |

In a container outside these systems, the settings are `CPANEL_HOST`, `CPANEL_USERNAME`, `CPANEL_TOKEN`, `CPANEL_SOURCE`, `CPANEL_TARGET`, `CPANEL_EXCLUDE` and `CPANEL_CLEAN`.

### Pages that went away

An article that was taken offline, or a page with a new address, leaves its old file on the server. With `clean: true` the tool keeps a list of the files it deployed, in `.cpanel-deploy` in the account's home. On the next deploy it moves the ones that are missing from the new build to cPanel's trash, and the folders that became empty with them.

- It only removes files that it brought itself. What you uploaded by hand, what the site wrote and what `exclude` names stay.
- It begins with the first deploy that has the setting on. Files from before are not on the list.
- Old style sheets and scripts go too. A visitor who keeps a page open during a deploy may have to reload it.
- The trash still counts in your disk space until you empty it, in cPanel's File Manager.

## Good to know

- **Nothing is deleted unless you ask.** Files that the target has and the build lacks stay on the server. Uploads and `.htaccess` survive, and so do old assets. `clean` changes that for the files of earlier deploys.
- **`.git` and `.env` never leave the pipeline.** Keep the site's own `.env` on the server.
- **Symbolic links are left out**, and the log names them.
- **It is not atomic.** Files are replaced one after the other, so a visitor can meet a mix of old and new for a moment.
- **It runs no commands on the server.** For `composer install` or a migration you need SSH or cPanel's Git Version Control: the [guide to automatic deploys from GitHub to cPanel hosting](https://arabyhost.com/en/guides/deploy-from-github/) compares the ways.
- **Use the server's name**, not a domain that sits behind Cloudflare or another proxy. The server's certificate is always checked.

The upload uses cPanel's UAPI (`Fileman::upload_files`). cPanel offers unpacking only in its older API 2 (`Fileman::fileop`), which every current version still has.

## Tests

`go test ./...` runs each case against a small stand-in for cPanel's API. Every push also builds the image and runs it as a step of a real Woodpecker pipeline. Version 1.0.0 was tried on a live cPanel 134 account too, and so were the cPanel functions that `clean` uses.

Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. This is not a product of cPanel, L.L.C.

## بالعربية

أداة ترفع موقعك الجاهز من GitHub Actions أو GitLab CI أو Woodpecker إلى أي استضافة cPanel بمفتاح API، بلا SSH ولا FTP. تضغط الملفات وترفعها في طلب واحد ثم تفكّها داخل `public_html`. من [عربي هوست](https://arabyhost.com/web-hosting/)، ومفاتيح API مفتوحة في باقات استضافة المواقع عنده.
