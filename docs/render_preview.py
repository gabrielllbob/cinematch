"""Renderiza paginas do PDF em PNG para inspecao visual do layout."""
import sys
import os
import pymupdf

doc = pymupdf.open("documentacao_tecnica.pdf")
outdir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache", "pdf-preview")
os.makedirs(outdir, exist_ok=True)

# paginas a renderizar (1-indexadas no argumento, 0-indexadas aqui)
pages = [int(x) for x in sys.argv[1:]] or [3, 4, 5]
for n in pages:
    p = doc[n - 1]
    pix = p.get_pixmap(dpi=90)
    path = os.path.join(outdir, f"pagina-{n:02d}.png")
    pix.save(path)
    print(f"  pagina {n:>2} ({pix.width}x{pix.height}) -> {path}")
