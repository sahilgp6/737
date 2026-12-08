"""Write the full offline file list into sw.js (between the PRECACHE markers): every app file the Flight Deck and the QB need."""
import re, subprocess, sys
root = sys.argv[1] if len(sys.argv) > 1 else '.'
files = subprocess.run(['git', '-C', root, 'ls-files', 'flight-deck'], capture_output=True, text=True).stdout.split()
keep = [f for f in files if re.search(r'\.(json|js|mjs|css|jpg|png|woff2)$', f) and not f.endswith(('design.html', '/panel.js'))]
base = ['', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'flight-deck/index.html']
urls = base + sorted(keep)
p = f'{root}/sw.js'; s = open(p).read()
block = 'const PRECACHE_URLS = [\n' + ',\n'.join(f"  APP_URL + '{u}'" if u else '  APP_URL' for u in urls) + '\n];'
s2 = re.sub(r'const PRECACHE_URLS = \[.*?\n\];', lambda m: block, s, count=1, flags=re.S)
open(p, 'w').write(s2); print(len(urls), 'files in the offline list')
