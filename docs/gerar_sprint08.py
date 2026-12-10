"""Gera o relatório nominal privado com evidência registrada, sem inferir deploy."""
from argparse import ArgumentParser
from datetime import date
from html import escape
import json
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Cm, Pt
from PIL import Image, ImageDraw
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, Spacer, Image as PDFImage, PageBreak, SimpleDocTemplate, KeepTogether

ROOT = Path(__file__).resolve().parents[1]
REPO = 'https://github.com/gabrielllbob/cinematch'


def main():
    parser = ArgumentParser()
    parser.add_argument('--author', default='Gabriel Lopes Lima')
    parser.add_argument('--out', type=Path, default=ROOT / '.local/entrega-sprint08')
    parser.add_argument('--evidence', type=Path, default=ROOT / 'docs/evidencias')
    parser.add_argument('--revision')
    parser.add_argument('--app-url', help='Informe apenas após validação externa')
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    ev = json.loads((args.evidence / 'navegador.json').read_text(encoding='utf-8'))
    trial = args.evidence / 'avaliacao-openrouter.json'
    ia = json.loads(trial.read_text(encoding='utf-8')) if trial.exists() else None
    local = json.loads((args.evidence / 'avaliacao-local.json').read_text(encoding='utf-8'))
    rev = f'{REPO}/tree/{args.revision}' if args.revision else REPO
    app = args.app_url or 'Não verificada nesta edição. A execução em loopback não equivale a implantação pública.'
    chat, mobile = ev['chat'], ev['mobile']
    measured = (
        f"Execução no Microsoft Edge {ev['browser']}, registro UTC {ev['utc']}. Catálogo: {ev['initialCards']} cards na carga inicial e {ev['firstCardMs']} ms até o primeiro card. "
        f"O modal fechou com Esc. O Cinepipo respondeu com {chat['count']} cards em {chat['chatCardsMs']} ms, modo {chat['source']}. "
        f"No viewport móvel de 390 × 844 px, a largura do documento foi {mobile['closed']['document']} px com o chat fechado e {mobile['open']['document']} px com ele aberto. "
        f"Erros JavaScript de página observados: {len(ev['errors'])}. Trata-se de uma amostra local, não uma auditoria de acessibilidade, carga ou disponibilidade."
    )
    if ia:
        rows = ia['rows']
        model_rows = [r for r in rows if r['source'] == 'model' and r['model']]
        ids = ', '.join(r['id'] for r in model_rows) or 'nenhum'
        models = ', '.join(sorted({r['model'] for r in model_rows})) or 'nenhum confirmado na rodada'
        hybrid = sum(r['source'] == 'rules' and bool(r['model']) for r in rows)
        inference = (f"O teste exploratório avaliou quatro pedidos sintéticos quanto a gênero, exclusões, duração ou ausência de resultado. "
                     f"Regras: {sum(r['pass'] for r in local['rows'])}/{len(local['rows'])} casos adequados. "
                     f"OpenRouter configurado: {sum(r['pass'] for r in rows)}/{len(rows)} adequados no fluxo completo; "
                     f"{len(model_rows)}/{len(rows)} com cards do modelo ({ids}; {models}); "
                     f"{hybrid} híbrido(s), com texto do modelo e cards das regras; {sum(bool(r['degraded']) for r in rows)} em contingência após erro. "
                     "A ausência de filmes pode ser decidida pelo filtro e não exige que o modelo escreva a resposta. O conjunto pequeno não permite generalizar precisão.")
    else:
        inference = 'O ensaio de IA generativa não está anexado nesta edição; o teste com motor de regras não valida um LLM.'
    pages = [
        ('1 INTRODUÇÃO E PLANEJAMENTO', [
            'Uma operação de catálogo audiovisual precisa atender visitantes que chegam com uma intenção, mas não sabem o título. A busca por título e os filtros ajudam quando a intenção é objetiva. Para pedidos como “quero algo leve e tenho duas horas”, o Cinepipo agrega uma conversa que converte preferências em opções do acervo com justificativas.',
            'Objetivo: integrar o catálogo e a curadoria conversacional sem substituir a navegação manual. Requisitos funcionais: descobrir, filtrar, abrir detalhes e recomendar com cards navegáveis. Requisitos não funcionais: responsividade, navegação por teclado, recuperação de falhas, segregação de credenciais e execução reprodutível.',
            'Plano de entregas: (1) definir tarefa e critérios; (2) integrar catálogo, chat e validação de IDs; (3) tornar a execução reprodutível; (4) medir e documentar resultados; (5) validar implantação e apresentar. O cenário é acadêmico. Não houve estudo com clientes nem medição de impacto comercial.',
            'Estudo proposto: comparar busca/filtros e Cinepipo com as mesmas tarefas, alternando ordem e registrando tempo até escolha elegível, aderência e abandono. Metas, ainda não medidas: reduzir em 20% a mediana de tempo e atingir 90% de aderência às restrições explícitas num conjunto independente.',
        ]),
        ('2 ARQUITETURA E TECNOLOGIAS', [
            'Angular 22 apresenta a interface com Signals. No desenvolvimento, o servidor Angular encaminha /api via proxy; no ambiente integrado, Express serve os arquivos de produção e a API na mesma origem. Swagger descreve a API em /api-docs. O catálogo combina uma base de demonstração em código e um adaptador opcional TMDB, sem banco de perfis.',
            'O fluxo generativo usa uma etapa de planejamento para extrair filtros e uma etapa de curadoria com candidatos do acervo. IDs são validados antes que cards sejam exibidos. O motor de regras roda sem credencial e serve de contingência; seu resultado não é apresentado como inferência do modelo.',
            ('arquitetura.png', 'Figura 1 – Arquitetura lógica e limites de serviço'),
            'API principal: GET /api/health indica configuração; GET /api/movies, /api/movies/search e /api/movies/:id alimentam o catálogo; POST /api/chat recebe pergunta e contexto e devolve mensagem, IDs, justificativas e metadados de origem. A rota de saúde, sozinha, não comprova inferência.',
        ]),
        ('3 EXECUÇÃO, SEGURANÇA E GOVERNANÇA', [
            'Ambiente local sem Docker e sem privilégios administrativos. Com Node 24.21.0, execute: npm ci; npm ci --prefix backend; npm run build; npm start --prefix backend. A origem local padrão é http://127.0.0.1:3000. Em publicação, o manifesto Render instala, compila e inicia frontend e API no mesmo serviço.',
            'Link do repositório: ' + REPO,
            'Revisão de referência: ' + rev,
            'Link da aplicação: ' + app,
            'As credenciais ficam no servidor e não entram no bundle ou no Git. O chat limita o corpo, a pergunta a 600 caracteres, o histórico a 12 entradas e os pedidos a 24 por minuto por processo, com até três em processamento. São proteções básicas; não substituem cotas do provedor ou observabilidade.',
            'O navegador mantém o histórico da sessão. Quando o modo generativo está ativo, a pergunta e o contexto necessário saem para o prestador: não inclua dados pessoais. Não há avaliação das políticas de retenção de todos os fornecedores. Pôsteres e trailers podem contatar serviços externos; uso de TMDB requer revisar atribuição e condições (TMDB, [s. d.]).',
        ]),
        ('4 TESTES E RESULTADOS', [
            'Executáveis: npm test -- --watch=false; node --test e2e/api-contract.test.cjs; node e2e/validar-entrega.cjs. A unidade verifica URL relativa e serialização de filtros/busca. O teste de contrato verifica origem compartilhada, Swagger, validação HTTP, modo por regras, ausência de filmes elegíveis e limite de uso.',
            measured, inference,
            ('catalogo-desktop.png', 'Figura 2 – Catálogo no build integrado, Edge desktop'),
        ]),
        ('5 DEMONSTRAÇÃO E ANÁLISE', [
            'Roteiro: explicar a dificuldade de descobrir um filme, abrir busca e filtros, mostrar detalhes, pedir uma comédia leve de até 120 minutos no Cinepipo e inspecionar um card. Em seguida, pedir um prazo de 30 minutos e mostrar o tratamento quando o acervo não oferece opção adequada. Explicar o modo real em execução e o que ainda não foi medido.',
            ('chat-desktop.png', 'Figura 3 – Cinepipo com recomendações do motor por regras'),
            'A latência do modo local não representa o tempo da IA externa. As métricas de qualidade propostas exigem mais cenários, verificação de duração e gênero, exclusões e pedidos sem resultado. Capturas históricas não substituem o registro do provedor que respondeu em uma execução identificada.',
        ]),
        ('6 CONCLUSÕES E ENTREGA', [
            'O teste integrado demonstrou a navegação e a contingência local. O ensaio de curadoria verificou restrições concretas sobre os cards. Publicação e qualidade da curadoria são evidências independentes do acesso ao código. Não se conclui ganho comercial nem conformidade WCAG integral.',
            'Para a entrega individual no AVA: anexar o PDF nominal e informar os dois links, da aplicação publicada e do repositório. Demonstrar problema, solução e resultados, incluindo limitações. A publicação do código não envia nada ao AVA.',
            ('chat-mobile.png', 'Figura 4 – Interface móvel do chat com o viewport testado'),
        ]),
        ('REFERÊNCIAS', [
            'FORD ENTER. Desafio do Sprint 08: Projeto integrador — desenvolvimento de aplicação com IA. [S. l.]: Ford Enter, [s. d.]. Material didático.',
            'FORD ENTER. Plano de ensino: Sprint 08 — Projeto integrador: desenvolvimento de aplicação com IA. [S. l.]: Ford Enter, [s. d.]. Material didático.',
            f'TMDB. API FAQ. [S. l.]: TMDB, [s. d.]. Disponível em: https://developer.themoviedb.org/docs/faq. Acesso em: {date.today():%d/%m/%Y}.',
        ]),
    ]
    title = 'CINEMATCH: CATÁLOGO E CURADORIA CONVERSACIONAL DE FILMES'
    basename = 'gabriellopeslima_desafiosprint08'
    date_label = str(date.today().year)
    diagram = args.out / 'arquitetura.png'
    img = Image.new('RGB', (1200, 350), 'white')
    draw = ImageDraw.Draw(img)
    boxes = [(30,140,190,215,'Visitante'), (230,140,470,215,'Angular: catálogo e Cinepipo'), (510,140,750,215,'Express: site + /api'), (810,20,1175,100,'Catálogo demo / TMDB'), (810,135,1175,215,'Provedor de IA + validação de IDs'), (810,250,1175,330,'Motor de regras / contingência')]
    for x,y,a,b,label in boxes:
        draw.rounded_rectangle((x,y,a,b), radius=8, fill='#f1f3f5', outline='#252a31', width=3)
        draw.text(((x+a)/2,(y+b)/2),label, fill='#151515', anchor='mm', font_size=19)
    for x,y,a,b in [(190,175,230,175),(470,175,510,175),(750,175,810,60),(750,175,810,175),(750,175,810,290)]:
        draw.line((x,y,a,b), fill='#252a31', width=4)
        draw.polygon(((a,b),(a-12,b-6),(a-12,b+6)), fill='#252a31')
    img.save(diagram)
    styles = getSampleStyleSheet()
    for key in ['Normal','Heading1','Heading2','Title','BodyText']:
        styles[key].textColor = colors.black
    styles['Normal'].fontName = 'Times-Roman'
    styles['Normal'].fontSize = 12
    styles['Normal'].leading = 18
    styles['Normal'].spaceAfter = 11
    styles['Normal'].alignment = 4
    styles['Heading1'].fontSize = 15
    styles['Heading1'].spaceAfter = 18
    word = Document()
    sec = word.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.top_margin = sec.left_margin = Cm(3)
    sec.bottom_margin = sec.right_margin = Cm(2)
    normal = word.styles['Normal']
    normal.font.name, normal.font.size = 'Times New Roman', Pt(12)
    normal.paragraph_format.line_spacing = 1.5
    pdf = []
    for line in ['FORD ENTER — TRILHA INTELIGÊNCIA ARTIFICIAL', args.author, title, 'Projeto Integrador — Sprint 08', date_label]:
        pdf.extend([Spacer(1, 1.5*cm), Paragraph(escape(line), styles['Title'])])
        p = word.add_paragraph(line); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pdf.append(PageBreak()); word.add_page_break()
    pdf.append(Paragraph('SUMÁRIO', styles['Heading1'])); word.add_heading('SUMÁRIO', 1)
    for i, (name, _) in enumerate(pages, 2):
        entry = f'{name} — {i}'
        pdf.append(Paragraph(escape(entry), styles['Normal'])); word.add_paragraph(name)
    for title, items in pages:
        pdf.extend([PageBreak(), Paragraph(escape(title), styles['Heading1'])]); word.add_page_break(); word.add_heading(title, 1)
        for item in items:
            if isinstance(item, tuple):
                fn, caption = item
                f = diagram if fn == 'arquitetura.png' else args.evidence / fn
                with Image.open(f) as picture:
                    w, h = picture.size
                width = min(15*cm, (8.7*cm)*w/h)
                block = [Paragraph(escape(caption), styles['Heading2']), PDFImage(str(f), width=width, height=width*h/w), Paragraph('Fonte: elaboração própria; captura de teste quando aplicável.', styles['Normal'])]
                pdf.append(KeepTogether(block)); word.add_paragraph(caption); word.add_picture(str(f), width=Cm(width/cm)); word.add_paragraph('Fonte: elaboração própria; captura de teste quando aplicável.')
            else:
                text = escape(item)
                for target in dict.fromkeys([rev, REPO, args.app_url]):
                    if target and item.endswith(target):
                        text = escape(item[:-len(target)]) + f'<link href="{escape(target)}">{escape(target)}</link>'
                        break
                pdf.append(Paragraph(text, styles['Normal'])); word.add_paragraph(item)
    def number(canvas, doc):
        if doc.page >= 3:
            canvas.setFont('Times-Roman', 10)
            canvas.drawRightString(A4[0]-2*cm, A4[1]-2*cm, str(doc.page-1))
    pdf_path = args.out / (basename + '.pdf')
    SimpleDocTemplate(str(pdf_path), pagesize=A4, title='CineMatch — Sprint 08', author=args.author,
                      topMargin=3*cm, leftMargin=3*cm, rightMargin=2*cm, bottomMargin=2*cm).build(pdf, onLaterPages=number)
    word.core_properties.title = 'CineMatch — Sprint 08'
    word.core_properties.author = args.author
    word.save(args.out / (basename + '.docx'))
    print(pdf_path)


if __name__ == '__main__':
    main()
