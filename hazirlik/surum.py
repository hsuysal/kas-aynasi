"""Yayından önce çalıştırın: python3 hazirlik/surum.py
Dosya adreslerine içerikten üretilen sürüm (?v=...) ekler; tarayıcı eski ve yeni dosyaları karıştırmaz."""
import hashlib, pathlib, re
K = pathlib.Path(__file__).resolve().parent.parent
oku = lambda f: re.sub(r'\?v=[0-9a-f]{8}', '', (K / f).read_text('utf-8'))
h = hashlib.sha256()
for f in ['app.js', 'rig.js', 'data.js', 'bones.js', 'moves.js', 'exercises.js', 'ekipman.js', 'en.js', 'style.css']: h.update(oku(f).encode())
for f in ['data/hand.json', 'data/hand.bin', 'data/body.json', 'data/body.bin']: h.update((K / f).read_bytes())
v = '?v=' + h.hexdigest()[:8]
a, n = re.subn(r"(from '\./(?:rig|data|bones|moves|exercises|ekipman)\.js)'", rf"\1{v}'", oku('app.js')); assert n == 6, n
e, n = re.subn(r"(from '\./rig\.js)'", rf"\1{v}'", oku('ekipman.js')); assert n == 1, n
a, n = re.subn(r"(\./data/\$\{mode\}\.(?:json|bin))`", rf"\1{v}`", a); assert n == 2, n
a, n = re.subn(r"(import\('\./en\.js)'", rf"\1{v}'", a); assert n == 1, n
i, n = re.subn(r'((?:src|href)="(?:app\.js|style\.css))"', rf'\1{v}"', oku('index.html')); assert n == 2, n
(K / 'app.js').write_text(a, 'utf-8'); (K / 'ekipman.js').write_text(e, 'utf-8'); (K / 'index.html').write_text(i, 'utf-8'); print(v)
