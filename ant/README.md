# ant-cpanel

An [Apache Ant](https://ant.apache.org/) task that puts files on a cPanel hosting account, with an API token and without SSH or FTP. **Maven** and **Gradle** run the same jar.

It packs your files into one archive, uploads it in one HTTPS request, unpacks it over the target folder and removes the archive. That works on shared hosting plans where `<scp>` has no server to talk to, and it is quicker than `<ftp>` when there are many small files, such as Javadoc.

```xml
<project name="docs" default="publish" xmlns:cp="antlib:com.arabyhost.ant">
  <target name="publish">
    <cp:deploy host="server.example.com" username="demo" target="public_html/docs">
      <fileset dir="build/docs"/>
    </cp:deploy>
  </target>
</project>
```

```bash
curl -L -o lib/ant-cpanel.jar --create-dirs https://github.com/arabyhost/cpanel-deploy/releases/download/ant-v1.0.0/ant-cpanel.jar
export CPANEL_TOKEN=...   # cPanel: Security > Manage API Tokens
ant -lib lib
```

Complete examples that make the documentation of a small library and publish it: [Ant](examples/ant/build.xml), [Maven](examples/maven/pom.xml) and [Gradle](examples/gradle/build.gradle). The [guide](https://arabyhost.com/en/guides/publish-javadoc-maven-ant-gradle/) explains each of them step by step.

## Attributes

| Attribute | What it is |
|---|---|
| `host` | The server's own name, the one in the address of your cPanel. Port 2083, or write `name:port`. |
| `username` | The cPanel username. |
| `target` | The folder that receives the files, inside the account's home. The default is `public_html`. It is made when it is missing. |
| `tokenfile` | A file that holds the API token. Without it the token comes from the environment variable `CPANEL_TOKEN`. |
| `failonerror` | Whether the build stops when the files do not arrive. The default is `true`. |

Inside the task go one or more filesets, or any other collection of resources. A `zipfileset` works too, with its `prefix`.

## Good to know

- Files that the target has and your build lacks stay where they are. The task removes nothing but its own archive.
- A file named `.env` is never uploaded, because it usually holds passwords. The log names the ones that were left out.
- The token goes only to the host you name. The certificate is always checked, redirects are not followed, and the token is never written to the log. It cannot be given as an attribute, so that it does not end in a build file.
- Files are replaced one after the other, so a visitor can meet a mix of old and new for a moment.

It is compiled for Java 8, needs Ant 1.9 or later and brings no other library.

## Tests

`ant jar` writes `build/ant-cpanel.jar`. `python3 tests/test_ant.py` then runs real builds against a small stand-in for cPanel's API: Ant 1.9.16 and 1.10.18, each on Java 8 and Java 25, and the three examples as they stand. The API calls are the ones of [cPanel Deploy](https://github.com/arabyhost/cpanel-deploy), which was tried on a live cPanel account.

MIT licence. Made by [ArabyHost](https://arabyhost.com/en/), web hosting and domains for Egypt and the Arab world. It works with any company's cPanel.
