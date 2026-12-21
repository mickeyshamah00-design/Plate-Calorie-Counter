"""Build calorie-logger/assets/plate.html: the Plate app as one HTML document.

The app is developed as app/index.html + app/logic.js + app/app.js. Claude can only publish a
single document in some places (claude.ai chat), so the skill ships this inlined copy.
Run after any change to the app:  python tools/build_single.py
"""
import pathlib

root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'app' / 'index.html').read_text(encoding='utf-8')
for name in ('logic.js', 'app.js'):
    js = (root / 'app' / name).read_text(encoding='utf-8')
    js = js.replace('</', '<\\/')  # a literal </script> inside inline JS would end the script early
    tag = '<script src="%s"></script>' % name
    assert html.count(tag) == 1, tag
    html = html.replace(tag, '<script>\n/* %s */\n%s\n</script>' % (name, js))
out = root / 'calorie-logger' / 'assets' / 'plate.html'
out.write_text(html, encoding='utf-8', newline='\n')
print('wrote', out.relative_to(root), len(html.encode('utf-8')), 'bytes')
