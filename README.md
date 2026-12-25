# Publish a Sanity site to cPanel hosting

[![Tests](https://github.com/arabyhost/sanity-cpanel-publish/actions/workflows/test.yml/badge.svg)](https://github.com/arabyhost/sanity-cpanel-publish/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An editor presses Publish in [Sanity](https://www.sanity.io), and a few minutes later the page is on your own hosting account. This is the part between the two:

1. A **Sanity Function** notices the change and starts a build on GitHub.
2. A **GitHub workflow** builds the site and uploads it through cPanel's API. No SSH, no FTP, nothing to install on the server.
3. When a page was unpublished, its file leaves the server too.

It works with any site that builds to plain files (Astro, Next.js with `output: 'export'`, Eleventy, Nuxt generate, Vite) and with **every hosting company that runs cPanel**, on ordinary shared plans. A second workflow puts **Sanity Studio** itself on a subdomain of yours.

The same steps with more explanation, in English and Arabic: [publish a Sanity site on cPanel hosting](https://arabyhost.com/en/guides/publish-sanity-site-cpanel/).

## What you need

- The site's code in a GitHub repository, building to a folder such as `dist`.
- A hosting account with cPanel and **Security › Manage API Tokens** in it. If the menu is missing, your hosting company has switched it off.
- Node.js 24 on your computer, for the Sanity commands.

## 1. The workflow

Copy [`templates/site.yml`](templates/site.yml) to `.github/workflows/site.yml` in the site's repository. Then, in the repository under **Settings › Secrets and variables › Actions**, add:

| Kind | Name | Value |
| --- | --- | --- |
| Variable | `CPANEL_HOST` | The server's own name, the one in the address of your cPanel |
| Variable | `CPANEL_USERNAME` | Your cPanel username |
| Secret | `CPANEL_TOKEN` | The token from **Manage API Tokens**. cPanel shows it once |
| Variable | `SANITY_PROJECT_ID`, `SANITY_DATASET` | Whatever your build reads. Rename them to fit your code |
| Secret | `SANITY_API_READ_TOKEN` | Only for a private dataset, with the *Viewer* role |

Run it once by hand from the **Actions** tab, and look at the site.

## 2. The function

In the folder of your Sanity project:

```sh
curl --create-dirs -o functions/publish-site/index.ts \
  https://raw.githubusercontent.com/arabyhost/sanity-cpanel-publish/v1.0.0/functions/publish-site/index.ts
```

and in `sanity.blueprint.ts` (`npx sanity@latest blueprints init` makes one):

```ts
import {defineBlueprint, defineDocumentFunction} from '@sanity/blueprints'

export default defineBlueprint({
  resources: [
    defineDocumentFunction({
      name: 'publish-site',
      event: {
        on: ['create', 'update', 'delete'],
        filter: '_type in ["page", "post", "author", "siteSettings"]',
        projection: '{"id": _id, "type": _type, "what": delta::operation()}',
      },
      env: {GITHUB_REPOSITORY: 'your-name/your-site'},
    }),
  ],
})
```

Name only the types that the site shows. Drafts start nothing: the function sees published documents.

Make a [fine-grained token](https://github.com/settings/personal-access-tokens/new) on GitHub for **this repository only**, with one permission: **Actions, read and write**. It can start the workflow and cannot change your code. Then:

```sh
npx sanity@latest blueprints deploy
npx sanity@latest functions env add publish-site GITHUB_DEPLOY_TOKEN github_pat_...
```

Publish something, and watch the **Actions** tab. The run is named after the change, such as `post update 4f2a…`.

| Variable | Default | What it is |
| --- | --- | --- |
| `GITHUB_REPOSITORY` | | `owner/repository` of the site |
| `GITHUB_DEPLOY_TOKEN` | | The token. Add it with the command above, never in the blueprint file |
| `GITHUB_WORKFLOW_FILE` | `site.yml` | The workflow's file name |
| `GITHUB_BRANCH` | `main` | The branch to build |

## Ten edits in a row are two builds

GitHub runs one build of the group at a time and keeps only the newest of the ones that wait. The site always ends with the latest content, and an afternoon of corrections does not become fifty builds.

## Pages that were unpublished

`clean: true` in the workflow is [cpanel-deploy](https://github.com/arabyhost/cpanel-deploy)'s own setting. It keeps a list of the files it brought, and moves the ones that the new build lacks to cPanel's trash. Files that you uploaded by hand, and folders such as `uploads`, are never touched.

## Sanity Studio on your own subdomain

[`templates/studio.yml`](templates/studio.yml) builds the Studio and uploads it with the `.htaccess` that its addresses need. Before the first run:

1. Make the subdomain in cPanel under **Domains**, and write its folder as `target`.
2. Allow the address in Sanity: `npx sanity@latest cors add https://studio.example.com --credentials`
3. After it is up, tell Sanity where it is: `npx sanity@latest deploy --external --url https://studio.example.com`

## When nothing happens

- `npx sanity@latest functions logs publish-site` says why a build did not start: a token that ended, a missing permission, a workflow without `workflow_dispatch`.
- The run on GitHub says why an upload did not arrive.
- GitHub ends a fine-grained token on the date you gave it. Put that date in your calendar.

## Tests

Every change runs the function through Sanity's own command, `sanity functions test`, against a stand-in for GitHub. A second job builds a real Studio, uploads it and a small site to a stand-in for cPanel, publishes the site again with one page fewer, and asks a real Apache for the pages.

## Security

Found a security problem? Write to **support@arabyhost.com** with the subject "Security", and please do not open a public issue.

MIT. Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. Not a product of Sanity, GitHub or cPanel, L.L.C.
