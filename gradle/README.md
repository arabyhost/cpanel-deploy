# cPanel Deploy for Gradle

A Gradle plugin that publishes Javadoc, a static site or any other files on a cPanel hosting account, with an API token and without SSH or FTP.

It packs the files into one archive, uploads it in one HTTPS request, unpacks it over the target folder and removes the archive. That works on shared hosting plans that open no SSH, and with any hosting company.

```groovy
plugins {
    id 'java-library'
    id 'com.arabyhost.cpanel-deploy' version '1.0.0'
}

cpanel {
    host = 'server.example.com'
    username = 'demo'
    deployments {
        docs {
            from tasks.named('javadoc')
            target = 'public_html/docs'
        }
    }
}
```

```bash
export CPANEL_TOKEN=...   # cPanel: Security > Manage API Tokens
gradle deployToCpanel
```

The same in Kotlin:

```kotlin
cpanel {
    host.set("server.example.com")
    username.set("demo")
    deployments {
        create("docs") {
            from(tasks.named("javadoc"))
            target.set("public_html/docs")
        }
    }
}
```

`from` takes what Gradle's own `from` takes: a folder, a file tree, or a task, which then runs first. Name as many deployments as you like. Each gets a task of its own, here `deployDocsToCpanel`, and `deployToCpanel` runs all of them.

## Settings

| In `cpanel` | What it is |
|---|---|
| `host` | The server's own name, the one in the address of your cPanel. Port 2083, or write `name:port`. |
| `username` | The cPanel username. |
| `token` | The API token. Leave it out of the build file: it comes from the environment variable `CPANEL_TOKEN`, or from `cpanelToken=...` in the file `.gradle/gradle.properties` of your home folder. |

| In a deployment | What it is |
|---|---|
| `from` | The files, with rules of their own when needed: `from('extra') { into 'more' }`. |
| `include`, `exclude` | Patterns such as `**/*.map`. |
| `target` | The folder that receives the files, inside the account's home. The default is `public_html`. It is made when it is missing. |

## Good to know

- Files that the target has and your build lacks stay where they are. The plugin removes nothing but its own archive.
- A file named `.env` is never uploaded, because it usually holds passwords.
- The token goes only to the host you name. The certificate is always checked, redirects are not followed, and the token is never written to the log.
- A deploy runs every time you ask for it. Gradle cannot know what changed on the server.
- Files are replaced one after the other, so a visitor can meet a mix of old and new for a moment.

It works with the configuration cache, needs Gradle 7.6 or later and Java 8 or later, and brings no other library.

## Tests

`gradle check` runs real builds on Gradle 7.6, 8.14 and 9.2 against a stand-in for cPanel's API. The API calls are the ones of [cPanel Deploy](https://github.com/arabyhost/cpanel-deploy), which was tried on a live cPanel account.

MIT licence. Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. Gradle is a trademark of Gradle, Inc.; this plugin is not affiliated with it.
