#!/bin/sh
# Makes dist/domain_expiry-<version>.tar.gz with only what a server needs.
set -eu
cd "$(dirname "$0")"
id=domain_expiry
version=$(sed -n 's:.*<version>\(.*\)</version>.*:\1:p' appinfo/info.xml)
mkdir -p dist
tar --sort=name --owner=0 --group=0 --numeric-owner --transform "s:^:$id/:" -czf "dist/$id-$version.tar.gz" \
	CHANGELOG.md LICENSE README.md SECURITY.md appinfo css img js l10n lib templates
echo "dist/$id-$version.tar.gz"
