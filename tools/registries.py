"""Writes src/Registries.cs from IANA's list of registries that answer over RDAP: python3 tools/registries.py"""
import json
import urllib.request

with urllib.request.urlopen("https://data.iana.org/rdap/dns.json") as answer:
    data = json.load(answer)
rows = {}
for endings, servers in data["services"]:
    secure = [server for server in servers if server.startswith("https://")]
    if secure:
        rows.setdefault(secure[0].rstrip("/") + "/", []).extend(endings)
lines = "\n".join(f'      "{server} {" ".join(sorted(rows[server]))}",' for server in sorted(rows))
with open("src/Registries.cs", "w", encoding="utf-8") as file:
    file.write(f"""// Made by tools/registries.py from https://data.iana.org/rdap/dns.json, {data["publication"][:10]}. Do not edit by hand.
namespace KeeDomainExpiry
{{
  internal static class Registries
  {{
    /// <summary>The server of a registry, then the endings it answers for.</summary>
    internal static readonly string[] Rows =
    {{
{lines}
    }};
  }}
}}
""")
print(len(rows), "servers,", sum(map(len, rows.values())), "endings")
