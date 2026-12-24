# DNS Zone Check

Finds the mistakes in a DNS zone file before they are live: the dot that is missing at the end
of a name, the DMARC record that a semicolon cut in two, the second SPF record that switches off
the first. A package for [Sublime Text](https://www.sublimetext.com/) 4.

![A zone file in Sublime Text. Five lines are underlined, and beside each stands what is wrong, with a link that repairs it where one can.](docs/marks.png)

Nothing leaves your computer: the package reads the text and asks no server, not even DNS.

## Use

Open the zone, or paste the export of your provider into a new tab. Then open the command
palette and choose **DNS Zone Check: Check This File**.

- Each problem is underlined, with a sentence that says what will happen.
- Where only one repair makes sense there is a link for it, such as *Add the dot*.
- The list at the bottom goes from line to line with <kbd>F4</kbd>.
- The marks follow while you type. **DNS Zone Check: Clear** removes them.

It reads the files of BIND, NSD, Knot and PowerDNS, the exports of cPanel and Cloudflare, and the
answer of `dig AXFR`. A few records without the rest of the zone are fine too.

To check on each save, set `check_on_save` under **Preferences › Package Settings › DNS Zone
Check**. The package sets no key bindings. If you want one:

```json
{ "keys": ["ctrl+alt+z"], "command": "dns_zone_check" }
```

## What it finds

| | |
|---|---|
| **Names** | a missing dot at the end, web addresses instead of names, names that are not ASCII (with their `xn--` form), names that are too long or point to nothing in this zone |
| **CNAME** | beside other records, twice, on the zone's own name, to itself |
| **MX, NS, SRV** | an address instead of a name, a name that is a CNAME, a missing priority, `0 .` beside other servers |
| **A, AAAA** | addresses that are none, or of the other kind, or that work only inside your network |
| **TXT** | a semicolon outside quotation marks, spaces outside quotation marks, a text over 255 bytes |
| **SPF** | two records, more than 10 lookups, `+all`, parts that do not exist, pieces joined without a space, no ending |
| **DKIM** | damaged or incomplete keys, keys that are too short, withdrawn keys |
| **DMARC** | the wrong place, values that are not allowed, tags that [RFC 9989](https://www.rfc-editor.org/rfc/rfc9989.html) removed, reports to a domain that has to allow them |
| **SOA, CAA, TTL** | missing or extra values, one lifetime for each set of records, records that are there twice |

What only the live DNS knows, it cannot tell: whether a mail server answers, or how many lookups
hide behind an `include` of another domain. It counts at least one for each of those.

The reasons behind the mail records are explained in
[Set up SPF, DKIM and DMARC](https://arabyhost.com/en/guides/setup-spf-dkim-dmarc/), and
[this generator](https://arabyhost.com/en/tools/dmarc-generator/) writes a DMARC record.

## Without the editor

The checks are plain Python without dependencies:

```
$ python3 -m dnszone example.com.zone
example.com.zone:9:22: error: The dot at the end is missing, so DNS reads mail.example.com.example.com.
```

The command ends with 1 when it found an error, so it can stand in front of a deployment.

In the browser, the same checks are on the [DNS zone file checker](https://arabyhost.com/en/tools/zone-file-checker/), and for
many files at once there is an [extension for DuckDB](https://github.com/arabyhost/duckdb-zonefile).

## Install

Through [Package Control](https://packagecontrol.io/): **Package Control: Install Package**, then
**DNS Zone Check**. Or clone this repository into the folder that **Preferences › Browse
Packages…** opens, under the name `DNS Zone Check`.

## Tests

The checks run on Python 3.8 and 3.14, the two versions that Sublime Text brings, and the marks and
repairs inside Sublime Text on Linux, macOS and Windows. A wrong alarm is a bug: please
[open an issue](https://github.com/arabyhost/dns-zone-check/issues) with the line that caused it.

Made by [ArabyHost](https://arabyhost.com/en/), a web host in Cairo. The code was written with the
help of Claude and is tested as described above. MIT licence.
