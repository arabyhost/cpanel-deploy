# cPanel Deploy for Eclipse

Publishes a folder of your workspace on a cPanel hosting account from the folder's own menu, without an FTP program and without SSH.

![The dialog of cPanel Deploy in Eclipse](docs/dialog.png)

It packs the files into one archive, sends it in one HTTPS request with an API token of your account, unpacks it on the server and removes the archive. That works on shared hosting plans, with any hosting company that offers cPanel.

## Install

Needs Eclipse 2022-12 (4.26) or later. In Eclipse:

1. *Help > Install New Software…*, and paste this into *Work with*:

   ```
   https://arabyhost.com/eclipse/
   ```

2. Tick *cPanel Deploy* and follow the steps. The plug-in is not signed, so Eclipse asks whether you trust it.
3. Restart Eclipse.

## Use

1. In cPanel open *Security > Manage API Tokens* and create a token. Some hosting companies switch this page off; ask them.
2. In Eclipse right-click the folder with the finished site, for example `dist` or `target/site`, and choose *Publish to cPanel…*.
3. Write the server's name (the one in the address of your cPanel), your cPanel username, the token and the folder on the server. *Publish*.

The next time everything is filled in and one press of Enter publishes the changes. What happened is written in the *Console* view.

| Field | What it is |
|---|---|
| Server | `server.example.com`, or `name:port` when cPanel is not on port 2083. |
| Folder on the server | Counts from the home folder of the account. The default is `public_html`. It is made when it is missing. |
| Leave out | Names such as `node_modules` or `*.map` anywhere in the folder, or a path such as `docs/draft`. |

## Good to know

- The token lies in Eclipse's secure storage, not in the project. The server's name, the username and the folders lie in `.settings/com.arabyhost.eclipse.cpanel.prefs`, so a team can share them through its repository.
- Files that the server has and your folder lacks stay where they are. The plug-in removes nothing but its own archive.
- A file named `.env` is never sent, because it usually holds passwords.
- The token goes only to the server you name. The certificate is always checked, redirects are not followed, and the token is never written to the log.
- Files are replaced one after the other, so a visitor can meet a mix of old and new for a moment.
- It publishes files. A Java web application (WAR) needs a server with Tomcat, which most cPanel plans do not have.

The dialog speaks English, Arabic and French, after the language of Eclipse.

## Build and test

```bash
mvn verify                                                          # Eclipse 2022-12, with Java 21
mvn verify -Declipse.release=2026-12 -Declipse.java=JavaSE-25       # with Java 25
```

Maven 3.9 builds it. The tests start a real Eclipse, fill in the dialog and publish to a stand-in for cPanel's API, so on a server run them under `xvfb-run`. The API calls are the ones of [cPanel Deploy](https://github.com/arabyhost/cpanel-deploy), which was tried on a live cPanel account. The update site is then in `com.arabyhost.eclipse.cpanel.site/target/repository`.

MIT licence. Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. cPanel is a trademark of cPanel, L.L.C., and Eclipse one of the Eclipse Foundation; this plug-in is not affiliated with either.
