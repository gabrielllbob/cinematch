"""
Prepara as imagens do documento: converte PNG para JPEG com qualidade
ajustada. Os screenshots de tela cheia sao 1 MB cada em PNG; em JPEG
qualidade 82 caem para ~120 KB sem perda visivel a 12 cm de largura.

Reduzir as imagens antes e o que mantem o PDF/DOCX com tamanho de
e-mail em vez de 10 MB.
"""
import os
import sys
from io import BytesIO

try:
    from PIL import Image
except ImportError:
    print("precisa de Pillow: pip install Pillow", file=sys.stderr)
    raise

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "screenshots")
DST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "docs-img")
QUALITY = 82
# Largura maxima: a maior exibicao no PDF e 12.6cm a ~150dpi.
MAX_W = 1400

os.makedirs(DST, exist_ok=True)

total_src = total_dst = 0
count = 0
for name in sorted(os.listdir(SRC)):
    if not name.lower().endswith(".png"):
        continue
    src = os.path.join(SRC, name)
    out_name = os.path.splitext(name)[0] + ".jpg"
    dst = os.path.join(DST, out_name)

    im = Image.open(src)
    if im.mode in ("RGBA", "LA", "P"):
        # JPEG nao tem canal alpha: composita sobre fundo escuro, que e a
        # cor de fundo da aplicacao.
        bg = Image.new("RGB", im.size, (11, 14, 20))
        im = im.convert("RGBA")
        bg.paste(im, mask=im.split()[-1])
        im = bg
    else:
        im = im.convert("RGB")

    if im.width > MAX_W:
        h = round(im.height * MAX_W / im.width)
        im = im.resize((MAX_W, h), Image.LANCZOS)

    im.save(dst, "JPEG", quality=QUALITY, optimize=True, progressive=True)

    a, b = os.path.getsize(src), os.path.getsize(dst)
    total_src += a
    total_dst += b
    count += 1
    print(f"  {name:<32} {a/1024:>6.0f} KB -> {b/1024:>6.0f} KB  ({im.width}x{im.height})")

print(f"\n  {count} imagens: {total_src/1024/1024:.1f} MB -> {total_dst/1024/1024:.1f} MB")
print(f"  destino: {DST}")
