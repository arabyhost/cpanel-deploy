#!/bin/bash
# Makes the package that Joomla installs: com_arabyhosttextrepair-<version>.zip
cd "$(dirname "$0")" || exit 1
version=$(sed -n 's:.*<version>\(.*\)</version>.*:\1:p' arabyhosttextrepair.xml)
rm -f com_arabyhosttextrepair-*.zip
zip -q -r -X "com_arabyhosttextrepair-$version.zip" arabyhosttextrepair.xml LICENSE admin media
echo "com_arabyhosttextrepair-$version.zip"
