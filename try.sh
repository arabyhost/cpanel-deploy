printf '$ORIGIN example.com.\n$TTL 3600\n@ IN SOA ns1.example.com. admin.example.com. 1 7200 3600 1209600 3600\n@ IN NS ns1.example.com.\nns1 IN A 192.0.2.1\nwww IN CNAME example.com\n' > /tmp/z.zone
dns-zone-check /tmp/z.zone; echo "exit $?"
dns-zone-check - < /tmp/z.zone | head -2
dns-zone-check /usr/doc/dns-zone-check-1.0.2/example.zone | tail -3
dns-zone-check --help | head -5
find /usr/share/dns-zone-check -name __pycache__
