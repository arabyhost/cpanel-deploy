#!/bin/bash
# The two workflows of templates/, step by step, against a stand-in for cPanel and a real Apache.
#   chain.sh prepare   starts the stand-in for cPanel and builds the Studio and the first version of a site
#   chain.sh second    builds the site again, with one page fewer
#   chain.sh check     serves what arrived with Apache and asks for the pages
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
home=/tmp/account

page() { mkdir -p "$root/dist-site/$1"; echo "<h1>$1</h1>" > "$root/dist-site/$1/index.html"; }

case $1 in
prepare)
  mkdir -p "$home/public_html/uploads"
  echo mine > "$home/public_html/uploads/photo.txt"
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=cpanel.test -addext subjectAltName=IP:172.17.0.1 -keyout key.pem -out cert.pem 2> /dev/null
  git clone -q --depth 1 https://github.com/arabyhost/cpanel-deploy /tmp/cpanel-deploy
  (cd /tmp/cpanel-deploy && go build -o /tmp/serve ./internal/standin/serve)
  nohup /tmp/serve :2083 cert.pem key.pem "$home" > /tmp/serve.log 2>&1 &
  # the Studio, with the very lines of the template
  cd test/studio
  npm install --no-audit --no-fund
  npx sanity build --yes
  python3 - "$root/templates/studio.yml" > /tmp/htaccess.sh <<'END'
import re, sys, textwrap
text = open(sys.argv[1]).read()
print(textwrap.dedent(re.search(r"      - run: \|\n(          cat > dist/\.htaccess.*?\n          END\n)", text, re.S).group(1)))
END
  bash -e /tmp/htaccess.sh
  cat dist/.htaccess
  cd "$root"
  page . ; page blog/one; page blog/two
  ;;
second)
  rm -rf dist-site
  page . ; page blog/two
  ;;
check)
  test -f "$home/public_html/blog/two/index.html"
  test ! -e "$home/public_html/blog/one"
  test -f "$home/public_html/uploads/photo.txt"
  docker run -d --name web -p 8080:80 -v "$home/studio.example.com:/usr/local/apache2/htdocs:ro" httpd:2.4 \
    sh -c "sed -i -e 's/#LoadModule rewrite_module/LoadModule rewrite_module/' -e 's/AllowOverride None/AllowOverride All/' conf/httpd.conf && httpd-foreground" > /dev/null
  sleep 3
  script=$(cd "$home/studio.example.com" && find static -name '*.js' | head -1)
  for ask in "/ 200 html" "/structure/post;abc 200 html" "/$script 200 javascript" "/static/gone.js 404 html"; do
    read -r path code kind <<< "$ask"
    got=$(curl -s -o /tmp/body -w '%{http_code} %{content_type}' "http://127.0.0.1:8080$path")
    echo "$path -> $got"
    [[ $got == "$code "*"$kind"* ]]
  done
  curl -sI http://127.0.0.1:8080/ | grep -i 'cache-control: no-cache'
  ;;
esac
