"""
Detecta sobreposicao no PDF medindo caixas de texto e imagens.

O reportlab posiciona tudo por coordenada; se dois elementos ocupam a
mesma regiao (mesmo X, Y sobreposto), ha colisao. Este script extrai as
coordenadas e reporta pares que se sobrepoem.
"""
import sys
import pymupdf

doc = pymupdf.open("documentacao_tecnica.pdf")

problems = 0
for pno, page in enumerate(doc, start=1):
    # caixas de texto do PDF
    boxes = []
    for blk in page.get_text("dict")["blocks"]:
        if blk.get("type") != 0:
            continue
        for line in blk["lines"]:
            txt = "".join(sp["text"] for sp in line["spans"]).strip()
            if txt:
                boxes.append((pymupdf.Rect(line["bbox"]), txt))

    # imagens
    for info in page.get_image_info():
        r = pymupdf.Rect(info["bbox"])
        boxes.append((r, f"[imagem {info['width']}x{info['height']}]"))

    # sobreposicao com area significativa
    for i in range(len(boxes)):
        for j in range(i + 1, len(boxes)):
            r1, t1 = boxes[i]
            r2, t2 = boxes[j]
            inter = r1 & r2
            if inter.is_empty:
                continue
            a = inter.get_area()
            smaller = min(r1.get_area(), r2.get_area())
            if smaller <= 0:
                continue
            frac = a / smaller
            if frac > 0.25:  # 25% do menor — ignora toques de margem
                problems += 1
                print(
                    f"  p{pno}: SOBREPOSICAO {frac*100:.0f}%\n"
                    f"      '{t1[:44]}'  {r1}\n"
                    f"      '{t2[:44]}'  {r2}"
                )

# texto fora da area util (invadindo margem)
print("\n=== texto fora da margem (2cm = 56.7pt) ===")
for pno, page in enumerate(doc, start=1):
    w = page.rect.width
    for blk in page.get_text("dict")["blocks"]:
        if blk.get("type") != 0:
            continue
        for line in blk["lines"]:
            txt = "".join(sp["text"] for sp in line["spans"]).strip()
            if not txt:
                continue
            x0, _, x1, _ = line["bbox"]
            if x0 < 50 or x1 > w - 50:
                print(f"  p{pno}: '{txt[:52]}' [{x0:.0f}..{x1:.0f}] de {w:.0f}")
                break

print(f"\n  {problems} colisao(oes) encontrada(s)")
sys.exit(1 if problems else 0)
