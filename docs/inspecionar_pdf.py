"""Inspeciona o layout do PDF gerado: paginas, imagens e onde ha transbordo."""
import pypdf
import sys

r = pypdf.PdfReader("documentacao_tecnica.pdf")
print(f"paginas: {len(r.pages)}\n")
for i, p in enumerate(r.pages):
    t = (p.extract_text() or "").strip()
    try:
        imgs = len(p.images)
    except Exception:
        imgs = 0
    head = t.split("\n")[0][:56] if t else "(sem texto)"
    flag = ""
    # pagina quase vazia com imagem = imagem sozinha, indicio de transbordo
    if len(t) < 60 and imgs > 0:
        flag = "  << imagem isolada, pagina mal aproveitada"
    print(f"  p{i+1:>2} imgs={imgs} chars={len(t):>4}  {head}{flag}")
