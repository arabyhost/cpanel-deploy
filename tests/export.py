"""Writes a still copy of both sites, ready for any web server: python tests/export.py <folder>"""
import html, os, re, sys
from urllib.parse import quote, urljoin, urldefrag, unquote
from local import PUBLIC, SITES, call

out = sys.argv[1]
queue, seen = [PUBLIC + '/', PUBLIC + '/en/', PUBLIC + '/404-page/', PUBLIC + '/rss/', PUBLIC + '/en/rss/'], set()
extra = set()
while queue:
    url = urldefrag(queue.pop())[0]
    if url in seen or not url.startswith(PUBLIC): continue
    seen.add(url)
    lang = 'en' if url.startswith(PUBLIC + '/en/') else 'ar'
    status, h, data = call(lang, 'GET', url[len(PUBLIC) + len(SITES[lang][1]):])
    missing = url.endswith('/404-page/')
    if status != 200 and not missing:
        print(status, url)
        continue
    path = unquote(url[len(PUBLIC):].split('?')[0])
    kind = (h.get('Content-Type') or '').split(';')[0]
    if missing: path = '/404.html'
    elif path.endswith('/'): path += {'text/html': 'index.html'}.get(kind, 'index.xml')
    to = out + path; os.makedirs(os.path.dirname(to), exist_ok=True)
    if kind in ('text/html', 'text/css'):
        text = data.decode()
        for m in re.finditer(r'(?:href|src|content|poster|data-[a-z-]+)="([^"]+)"|url\(["\']?([^"\')]+)["\']?\)', text):
            link = html.unescape(m[1] or m[2])
            if m[0].startswith(('content', 'data-')) and not link.startswith('https://'): continue
            full = quote(urljoin(url, link), safe=":/%?=&#+,;@")
            if full.startswith(PUBLIC) and '/ghost/api/' not in full and not full.endswith('/webmentions/receive/') and '/ghost/' not in full: queue.append(full)
        for m in re.finditer(r'srcset="([^"]+)"', text):
            for one in html.unescape(m[1]).split(','): queue.append(quote(urljoin(url, one.strip().split(' ')[0]), safe=":/%?=&#+,;@"))
        for m in re.finditer(r'data-post-id="([0-9a-f]+)"', text): extra.add((lang, 'comments/post/' + m[1] + '/'))
        for m in re.finditer(r'data-key="([0-9a-f]+)"', text): extra.add((lang, m[1]))
    open(to, 'wb').write(data)

# what the search and the subscription window read
for lang, key in extra:
    if key.startswith('comments/'):
        status, _, data = call(lang, 'GET', f'/members/api/{key}?limit=20&page=1')
        if status == 200:
            to = f'{out}{SITES[lang][1]}/members/api/{key}index.json'; os.makedirs(os.path.dirname(to), exist_ok=True); open(to, 'wb').write(data)
        continue
    for what, ask in (('posts', 'limit=100&fields=id,slug,title,excerpt,url,updated_at,visibility'), ('tags', 'limit=100'), ('authors', 'limit=100'), ('settings', ''), ('tiers', 'include=monthly_price,yearly_price,benefits&limit=100'),
                      ('newsletters', 'limit=100'), ('offers', ''), ('search-index/posts', 'limit=100'), ('search-index/tags', 'limit=100'), ('search-index/authors', 'limit=100')):
        status, _, data = call(lang, 'GET', f'/ghost/api/content/{what}/?key={key}&{ask}')
        if status == 200:
            to = f'{out}{SITES[lang][1]}/ghost/api/content/{what}/index.json'; os.makedirs(os.path.dirname(to), exist_ok=True); open(to, 'wb').write(data)
        else: print(status, what)
print(sum(len(f) for _, _, f in os.walk(out)), 'files')
