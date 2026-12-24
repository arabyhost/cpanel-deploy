"""Fills a new Ghost with the demo: python tests/seed.py ar|en"""
import os, re, secrets, struct, sys, time, uuid
from local import HOST, PUBLIC, ROOT, SITES, call
import json

lang = sys.argv[1]
folder = os.path.join(os.path.dirname(__file__), '..', 'demo')
package = json.load(open(f'{folder}/../package.json', encoding='utf-8'))
theme, settings = package['name'], package['config']['custom']
site_url = PUBLIC + SITES[lang][1]


def ask(method, path, body=None, headers=None):
    status, h, data = call(lang, method, '/ghost/api/admin' + path, body, {**auth, **(headers or {})})
    if status >= 300:
        sys.exit(f'{method} {path}: {status} {data[:600].decode("utf-8", "replace")}')
    return h, json.loads(data) if data[:1] == b'{' else {}


for _ in range(60):
    try:
        if call(lang, 'GET', '/ghost/api/admin/site/')[0] == 200: break
    except OSError: pass
    time.sleep(2)
else: sys.exit('Ghost did not start')

raw = open(f'{folder}/{lang}.html', encoding='utf-8').read()
head = re.search(r'<!-- site\n(.*?)-->', raw, re.S).group(1)
site = dict(l.split(': ', 1) for l in head.strip().split('\n') if not l.startswith('tag '))
tags = {}
for l in head.strip().split('\n'):
    if l.startswith('tag '):
        slug, rest = l[4:].split(': ', 1); name, about = rest.split(' = ', 1)
        tags[slug] = {'name': name, 'slug': slug, 'description': about}

auth, password = {}, secrets.token_urlsafe(18)
person = {'name': site['author'], 'email': 'demo@example.com', 'password': password, 'blogTitle': site['title']}
ask('POST', '/authentication/setup/', {'setup': [person]})
h, _ = ask('POST', '/session/', {'username': person['email'], 'password': password})
auth['Cookie'] = '; '.join(c.split(';')[0] for c in h.get_all('Set-Cookie') or [])


def local(link):
    """/en/ and /ar/ are the two demos; any other path is a page of this one"""
    if link.startswith('/en/'): return PUBLIC + link
    if link.startswith('/ar/'): return PUBLIC + link[3:]
    return site_url + link if link.startswith('/') else link


def menu(line):
    return json.dumps([{'label': a.strip(), 'url': local(b.strip())} for a, b in (x.split('=', 1) for x in line.split('|'))])


# what a new Ghost brings with it goes away
_, old = ask('GET', '/posts/?limit=50&fields=id'); [ask('DELETE', f'/posts/{p["id"]}/') for p in old['posts']]
_, old = ask('GET', '/pages/?limit=50&fields=id'); [ask('DELETE', f'/pages/{p["id"]}/') for p in old['pages']]
_, old = ask('GET', '/tags/?limit=50&fields=id'); [ask('DELETE', f'/tags/{p["id"]}/') for p in old['tags']]

pictures, sizes = {}, {}
for name in sorted(os.listdir(f'{folder}/images')):
    if not name.endswith('.jpg'): continue
    data = open(f'{folder}/images/{name}', 'rb').read()
    at = 2
    while data[at + 1] not in (0xC0, 0xC1, 0xC2): at += 2 + struct.unpack('>H', data[at + 2:at + 4])[0]
    sizes[name] = struct.unpack('>HH', data[at + 5:at + 9])[::-1]
    edge = uuid.uuid4().hex
    body = (f'--{edge}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\nContent-Type: image/jpeg\r\n\r\n').encode() + data + f'\r\n--{edge}--\r\n'.encode()
    _, r = ask('POST', '/images/upload/', body, {'Content-Type': f'multipart/form-data; boundary={edge}'})
    pictures[name] = r['images'][0]['url']


def picture(m):
    w, hh = sizes[m[1]]
    rest = re.sub(r' (width|height)="\d+"', '', m[2])
    return f'src="{pictures[m[1]]}" width="{w}" height="{hh}"{rest}>'


for slug, t in tags.items(): ask('POST', '/tags/', {'tags': [t]})
parts = re.split(r'<!-- (post|page) (.*?)-->\n', raw.split('-->\n', 1)[1], flags=re.S)[1:]
for kind, meta, html in zip(parts[::3], parts[1::3], parts[2::3]):
    first, *more = meta.strip().split('\n')
    slug, title, tag, day, image, mark = [x.strip() for x in first.split('|')]
    more = dict(l.split(': ', 1) for l in more)
    html = re.sub(r'src="@([a-z]+\.jpg)"(.*?)>', picture, html)
    html = re.sub(r'href="(/[^"]*)"', lambda m: f'href="{local(m[1])}"', html)
    post = {'title': title, 'slug': slug, 'html': html.strip(), 'custom_excerpt': more.get('excerpt'), 'status': 'published',
            'published_at': day + 'T09:00:00.000Z', 'visibility': 'members' if mark == 'members' else 'public', 'featured': mark == 'featured'}
    if tag: post['tags'] = [{'slug': tag, 'name': tags[tag]['name']}]
    if image: post['feature_image'], post['feature_image_caption'] = pictures[image], more.get('caption')
    ask('POST', f'/{kind}s/?source=html', {f'{kind}s': [post]})

_, me = ask('GET', '/users/me/')
me = me['users'][0]
ask('PUT', f'/users/{me["id"]}/', {'users': [{**me, 'name': site['author'], 'bio': site['bio'], 'slug': site.get('author_slug', theme)}]})
ask('PUT', '/settings/', {'settings': [{'key': k, 'value': v} for k, v in {
    'title': site['title'], 'meta_title': site['meta_title'], 'meta_description': site['meta_description'], 'description': site['description'], 'locale': lang, 'timezone': 'Africa/Cairo', 'accent_color': site['accent'],
    'navigation': menu(site['nav']), 'secondary_navigation': menu(site['nav2']), 'comments_enabled': 'all',
    'cover_image': pictures[site['cover']], 'facebook': None, 'twitter': None}.items()]})
ask('PUT', f'/themes/{theme}/activate/', {})
_, now = ask('GET', '/custom_theme_settings/')
mine = {k: site[k] for k in settings if site.get(k)}
ask('PUT', '/custom_theme_settings/', {'custom_theme_settings': [{**s, 'value': mine.get(s['key'], s['value'])} for s in now['custom_theme_settings']]})
json.dump({'cookie': auth['Cookie']}, open(f'/tmp/{theme}-{lang}.json', 'w'))
print(lang, 'ready:', len(parts) // 3, 'posts and pages,', len(pictures), 'pictures,', len(now['custom_theme_settings']), 'settings')
