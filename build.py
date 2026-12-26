"""Builds dist/arabyhost-domain-check-zoho-desk.zip, dist/arabyhost-domain-check-zendesk.zip and the folder dist/freshdesk, which
Freshworks' own `fdk pack` turns into the package it accepts. Needs Python 3.8 or later."""
import json
import pathlib
import re
import shutil
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
SDK = {
    'zoho': 'https://static.zohocdn.com/zohodeskmarketplacesdkstatic/developer_sdk/v1/js/ZohoDeskClientSDK.min.js',
    'zendesk': 'https://static.zdassets.com/zendesk_app_framework_sdk/2.0/zaf_sdk.min.js',
    'freshdesk': '{{{appclient}}}',  # Freshworks writes the address in when it serves the page
}
TEXTS = json.loads((HERE / 'translations/panel.json').read_text(encoding='utf-8'))


# Zoho Desk lets a page ask ten servers at most, named in the manifest: Google's DNS and these nine registries. They are
# .com .net, .org, most new endings (.info .ai .live .agency ...), .xyz, .online .site .store .tech, .app .dev, .shop, .uk, .in
SERVERS = """rdap.verisign.com rdap.publicinterestregistry.org rdap.identitydigital.services rdap.centralnic.com rdap.radix.host
pubapi.registry.google rdap.gmoregistry.net rdap.nominet.uk rdap.nixiregistry.in""".split()


def known():
    text = (HERE / 'panel/registries.js').read_text(encoding='utf-8')
    return {server: endings.split() for server, endings in json.loads(re.search(r'= (\{.*\});', text, re.S).group(1)).items()}


def named():
    return {server: endings for server, endings in known().items() if server.split('/')[2] in SERVERS}


def registries():
    return 'window.REGISTRIES = ' + json.dumps({server: ' '.join(endings) for server, endings in named().items()}, indent=1) + ';\n'


def panel(desk):
    """The panel's files, the same for every help desk but for the SDK and the adapter."""
    read = lambda name: (HERE / name).read_bytes()
    page = (HERE / 'panel/panel.html').read_text(encoding='utf-8').replace('@SDK@', SDK[desk])
    strings = 'window.STRINGS = ' + json.dumps(TEXTS, ensure_ascii=False, indent=1) + ';\n'
    return {
        'panel.html': page.encode(),
        'panel.css': read('panel/panel.css'),
        'panel.js': read('panel/panel.js'),
        'facts.js': read('panel/facts.js'),
        'registries.js': registries().encode() if desk == 'zoho' else read('panel/registries.js'),
        'strings.js': strings.encode(),
        'desk.js': read(desk + '/desk.js'),
    }


def zoho():
    manifest = json.loads((HERE / 'zoho/plugin-manifest.json').read_text(encoding='utf-8'))
    asked = sorted({'/'.join(server.split('/')[:3]) for server in named()})
    manifest['cspDomains']['connect-src'] += asked
    # Zoho asks for resources.json even when the app adds none.
    files = {'plugin-manifest.json': json.dumps(manifest, indent=2).encode(), 'resources.json': b'{}'}
    files.update({'app/' + name: data for name, data in panel('zoho').items()})
    files['app/img/logo.png'] = (HERE / 'art/zoho-logo.png').read_bytes()
    files['app/img/icon.png'] = (HERE / 'art/zoho-icon.png').read_bytes()
    for locale, texts in TEXTS.items():
        files['app/translations/%s.json' % locale] = json.dumps(texts, ensure_ascii=False, indent=1).encode()
    return files


def zendesk():
    files = {'manifest.json': (HERE / 'zendesk/manifest.json').read_bytes()}
    files.update({'assets/' + name: data for name, data in panel('zendesk').items()})
    files['assets/logo.png'] = (HERE / 'art/zendesk-logo.png').read_bytes()
    files['assets/logo-small.png'] = (HERE / 'art/zendesk-logo-small.png').read_bytes()
    for shot in sorted((HERE / 'art').glob('screenshot-*.png')):
        files['assets/' + shot.name] = shot.read_bytes()
    for listing in sorted((HERE / 'zendesk/translations').glob('*.json')):
        files['translations/' + listing.name] = listing.read_bytes()
    return files


def freshdesk():
    files = {name: (HERE / 'freshdesk' / name).read_bytes() for name in ('manifest.json', 'README.md', 'package.json', 'vitest.config.js', 'tests/app.test.js', 'config/iparams.json')}
    files.update({'app/' + name: data for name, data in panel('freshdesk').items()})
    files['app/icon.svg'] = (HERE / 'art/freshdesk-icon.svg').read_bytes()
    return files


def write_folder(name, files):
    target = HERE / 'dist' / name
    shutil.rmtree(target, ignore_errors=True)
    for path in sorted(files):
        (target / path).parent.mkdir(parents=True, exist_ok=True)
        (target / path).write_bytes(files[path])
    print('%s: %d files' % (target.relative_to(HERE), len(files)))


def write(name, files):
    target = HERE / 'dist' / name
    target.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as box:
        for path in sorted(files):
            entry = zipfile.ZipInfo(path, (2026, 1, 1, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.external_attr = 0o644 << 16
            box.writestr(entry, files[path])
    print('%s: %d files, %d bytes' % (target.relative_to(HERE), len(files), target.stat().st_size))


if __name__ == '__main__':
    write('arabyhost-domain-check-zoho-desk.zip', zoho())
    write('arabyhost-domain-check-zendesk.zip', zendesk())
    write_folder('freshdesk', freshdesk())
