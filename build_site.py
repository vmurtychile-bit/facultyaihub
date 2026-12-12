"""Build the static site in site/ from the page sources in webpages/.

Usage: python3 build_site.py
"""
import json, os, re, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'webpages')
APP = os.path.join(HERE, 'src')    # hand-written app code (accounts, admin, AI), copied as-is
OUT = os.path.join(HERE, 'site')

# Added to every designed page: account button and its styles.
APP_HEAD = '<link rel="stylesheet" href="css/app.css">\n<script type="module" src="js/account-widget.js"></script>'

PAGES = {
    'TimeMachine.dc.html': ('index.html', 'Time Machine · facultyaihub.com'),
    'Tango.dc.html': ('tango.html', 'Tango · facultyaihub.com'),
    'TeachingStudio.dc.html': ('teaching-studio.html', 'Teaching Studio · facultyaihub.com'),
    'ToolKit.dc.html': ('toolkit.html', 'Tool Kit · facultyaihub.com'),
    'Talk.dc.html': ('talk.html', 'Talk · facultyaihub.com'),
}
DESC = 'Preferred futures for teaching entrepreneurship and innovation with AI. / Futuros preferidos para enseñar emprendimiento e innovación con IA.'


def build_page(src_name, out_name, title):
    s = open(os.path.join(SRC, src_name), encoding='utf-8').read()
    for a, (b, _) in PAGES.items():
        s = s.replace(f'href="{a}"', f'href="{b}"')
    xdc = re.search(r'<x-dc>(.*)</x-dc>', s, re.S).group(1)
    helmet = re.search(r'<helmet>(.*?)</helmet>', xdc, re.S)
    head_extra = helmet.group(1).strip() if helmet else ''
    body_tpl = xdc.replace(helmet.group(0), '') if helmet else xdc
    # <select> cannot hold <sc-for> in parsed HTML: expand known option loops
    body_tpl = re.sub(
        r'<sc-for list="\{\{topicOptions\}\}" as="o"[^>]*><option value="\{\{o\.id\}\}">\{\{o\.label\}\}</option></sc-for>',
        '<option value="policy">{{t.tPolicy}}</option><option value="assessment">{{t.tAssess}}</option>'
        '<option value="workload">{{t.tWork}}</option><option value="skills">{{t.tSkills}}</option><option value="tools">{{t.tTools}}</option>',
        body_tpl)
    assert '<select' not in body_tpl or 'sc-for list="{{topicOptions}}"' not in body_tpl
    script = re.search(r'<script type="text/x-dc"[^>]*data-props=\'(.*?)\'>(.*?)</script>', s, re.S)
    props_spec = json.loads(script.group(1).replace('&amp;', '&').replace('&#39;', "'"))
    props = {k: v.get('default') for k, v in props_spec.items() if not k.startswith('$') and isinstance(v, dict)}
    logic = script.group(2).strip()
    html = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{DESC}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{DESC}">
{head_extra}
<style>html,body{{height:100%}}#app{{min-height:100%}}#app>div{{min-height:100vh}}</style>
<script src="dc-lite.js"></script>
{APP_HEAD}
</head>
<body>
<div id="app"></div>
<template id="tpl">{body_tpl}</template>
<script>
{logic}
DCLite.mount(Component, document.getElementById('tpl'), document.getElementById('app'), {json.dumps(props)});
</script>
</body>
</html>
'''
    # newline='\n': same output on Windows and Mac, so rebuilding never shows false changes
    open(os.path.join(OUT, out_name), 'w', encoding='utf-8', newline='\n').write(html)


def main():
    os.makedirs(OUT, exist_ok=True)
    img_out = os.path.join(OUT, 'images')
    os.makedirs(img_out, exist_ok=True)
    for f in os.listdir(os.path.join(SRC, 'images')):
        if not f.startswith('unused-'):
            shutil.copy2(os.path.join(SRC, 'images', f), os.path.join(img_out, f))
    for src, (out, title) in PAGES.items():
        build_page(src, out, title)
    # App code: account and admin pages, shared JS and CSS
    for root, _dirs, files in os.walk(APP):
        rel = os.path.relpath(root, APP)
        dest = os.path.join(OUT, rel) if rel != '.' else OUT
        os.makedirs(dest, exist_ok=True)
        for f in files:
            shutil.copy2(os.path.join(root, f), os.path.join(dest, f))
    json.dump({'cleanUrls': True, 'trailingSlash': False}, open(os.path.join(OUT, 'vercel.json'), 'w', newline='\n'), indent=2)
    print('built', sorted(os.listdir(OUT)))


if __name__ == '__main__':
    main()
