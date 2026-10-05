# -*- coding: utf-8 -*-
"""
Gera docs/documentacao_tecnica.docx e .pdf do CineMatch.
Python puro (python-docx + reportlab) — nao exige Word, LibreOffice ou pandoc.
"""
import os
import datetime

from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.section import WD_SECTION

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Image as RLImage, Table, TableStyle,
    PageBreak, KeepTogether,
)

ROOT = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(ROOT, 'assets', 'docs-img')  # JPEG otimizado (ver otimizar_imagens.py)
DIAGRAMS = os.path.join(ROOT, 'assets', 'diagrams')
OUT_DOCX = os.path.join(ROOT, 'documentacao_tecnica.docx')
OUT_PDF = os.path.join(ROOT, 'documentacao_tecnica.pdf')

def _find_img(base, name):
    """Aceita o nome com .png ou .jpg — o conteudo referencia PNG, mas o
    documento usa a versao otimizada em JPEG."""
    stem = os.path.splitext(name)[0]
    for ext in ('.jpg', '.png'):
        p = os.path.join(base, stem + ext)
        if os.path.exists(p):
            return p
    return None


VERSION = '1.1.0'
DATE = datetime.date.today().strftime('%d/%m/%Y')
AUTHOR = 'Equipe de Desenvolvimento — Cinematch'

# Paleta do Design System (espelha src/styles.scss)
BG = RGBColor(0x0B, 0x0E, 0x14)
SURFACE = RGBColor(0x14, 0x19, 0x24)
TEXT = RGBColor(0x1A, 0x1A, 0x1A)
MUTED = RGBColor(0x55, 0x55, 0x55)
PRIMARY = RGBColor(0xC1, 0x7D, 0x0B)
ACCENT = RGBColor(0x0E, 0x7C, 0x86)


# ==========================================================================
# Conteudo
# ==========================================================================

SECOES = [
    {
        'titulo': '1. Visão Geral',
        'paragrafos': [
            'O CineMatch é uma aplicação web de catálogo de filmes com um chatbot curador '
            'integrado. O usuário navega por um catálogo com busca em tempo real e filtros '
            'combináveis e, quando quiser, conversa com o Cinepipo — um curador que interpreta '
            'sentimentos, restrições de tempo e referências de estilo para indicar filmes na '
            'hora.',
            'Esta primeira entrega não possui autenticação nem login, conforme especificado. '
            'O histórico de conversa vive apenas enquanto a aba estiver aberta.',
            'O projeto roda 100% offline sem nenhuma chave de API: um catálogo de demonstração '
            'com 33 filmes reais e um motor de recomendação local basedo em regras substituem o '
            'TMDB e a IA. Quando as chaves forem fornecidas, ambos são ativados por uma única '
            'variável de ambiente, sem alterar uma linha de código.',
        ],
    },
    {
        'titulo': '2. Arquitetura do Sistema',
        'paragrafos': [
            'A aplicação tem três camadas. O frontend Angular 22 (standalone, Signals) consome '
            'uma API intermediária em Node.js/Express. Essa API é o único ponto de contato com '
            'os serviços externos — as chaves do TMDB e do provedor de IA nunca chegam ao '
            'navegador.',
        ],
        'tabela_arq': [
            ['Camada', 'Tecnologia', 'Responsabilidade'],
            ['Frontend', 'Angular 22 (standalone, Signals)', 'Catálogo, filtros, modal, chat e render dos cards na conversa'],
            ['API', 'Node.js 22 + Express', 'Intermedia TMDB e IA, valida e normaliza as respostas'],
            ['Dados', 'TMDB API / catálogo local', 'Fonte de filmes, pôsteres, trailers e metadados'],
            ['IA', 'Gemini / OpenAI / Anthropic / motor local', 'Triagem conversacional e recomendações estruturadas'],
        ],
    },
    {
        'titulo': '3. A Alma do Bot — Cinepipo',
        'paragrafos': [
            'A personalidade do bot é o produto, não um detalhe. O Cinepipo é um curador de '
            'filmes: amigável, bem-humorado e direto. Ele fala em português do Brasil, com '
            'naturalidade, e nunca soa como um formulário.',
            'A triagem é conversacional. Se o usuário manda algo vago, o Cinepipo faz uma '
            'única pergunta criativa — nunca "qual gênero você prefere?". Se o usuário já '
            'deu o sentimento, ele avança direto com a recomendação.',
            'A personalidade está isolada em um único arquivo, backend/src/prompts.js. Trocar o '
            'bot por outro personagem significa editar esse arquivo; nada mais no sistema muda.',
        ],
        'regras': [
            'Recomenda entre 2 e 4 filmes por interação, sempre ordenados por relevância.',
            'Justifica cada filme em uma frase, ligada ao momento específico do usuário.',
            'Respeita restrições práticas: tempo disponível, humor do dia, o que ele quer evitar.',
            'Usa filme citado como referência para buscar o DNA dele, sem devolver o próprio filme.',
            'Trata "não quero terror" como exclusão real, não como pedido de terror.',
            'Responde a "valeu" sem forçar recomendação.',
        ],
    },
    {
        'titulo': '4. Design System e UX',
        'paragrafos': [
            'A identidade visual nasce da sala de cinema: fundo escuro para concentração, âmbar '
            'do projetor como marca e ciano para ações interativas. Todos os tokens estão '
            'centralizados em src/styles.scss — nenhum componente define cor ou espaçamento '
            'próprio.',
            'O contraste foi verificado contra a norma WCAG AA. Texto principal sobre fundo '
            'escuro atinge 15.8:1 (nível AAA); os textos secundários usam uma cor que garante '
            '6.9:1. O cinza mais claro foi reservado a elementos não informativos.',
        ],
        'tokens': [
            ['Token', 'Hex', 'Uso'],
            ['--cm-bg', '#0B0E14', 'Fundo global'],
            ['--cm-surface', '#141924', 'Cards e superfícies elevadas'],
            ['--cm-primary', '#F5A524', 'Marca e ação principal'],
            ['--cm-accent', '#22D3EE', 'CTA do chat e destaques'],
            ['--cm-text', '#E8ECF2', 'Texto principal (15.8:1)'],
            ['--cm-text-muted', '#98A2B3', 'Texto secundário (6.9:1)'],
        ],
        'estados': [
            ['Estado', 'Tratamento na interface'],
            ['Loading', 'Skeletons com gradiente animado; 3 pontos pulsantes no chat'],
            ['Erro', 'Mensagem amigável e botão "Tentar novamente"; nunca stack trace'],
            ['Vazio', 'Ícone, texto explicativo e ação sugerida ("Limpar filtros")'],
            ['Degradação', 'Se a IA cair, o motor local assume e o chat avisa discretamente'],
        ],
    },
    {
        'titulo': '5. Protótipos e Telas',
        'paragrafos': [
            'As telas abaixo foram capturadas da aplicação em execução, não desenhadas. Todos os '
            'fluxos foram validados automaticamente: 61 verificacoes passaram em tres suites '
            '(30 visuais, 14 do feed infinito, 17 da documentacao da API), sem erros de console.',
        ],
        'telas': [
            ('01-catalogo-desktop.png', 'Catálogo — Desktop',
             'Grade responsiva com pôster, título, ano, duração, nota e gêneros. Busca no topo, '
             'filtros combináveis por gênero, ano e nota mínima, e ordenação em quatro critérios. '
             'Quando não há imagem, o card gera uma capa procedural a partir do id do filme.'),
            ('10-feed-infinito.png', 'Feed infinito',
             'Sem botões de paginação: o catálogo carrega de 20 em 20 conforme a rolagem, '
             'até 500 páginas. Trocar filtro ou ordenação reinicia o feed.'),
            ('02-busca-filtros.png', 'Busca com debounce',
             'A busca dispara após 320ms de inatividade. Verificamos que 6 teclas digitadas geram '
             'apenas 1 requisição à API. Durante a busca o sentinela some: o resultado cabe '
             'numa tela.'),
            ('03-modal-detalhes.png', 'Modal de detalhes',
             'Sinopse, duração, direção, elenco e trailer do YouTube. Fecha por botão, clique '
             'no overlay ou tecla Esc.'),
            ('05-chat-recomendacoes.png', 'Chat com recomendações',
             'O bot devolve texto mais os dados dos filmes. O Angular intercepta o JSON e renderiza '
             'cards interativos dentro do próprio fluxo da conversa.'),
            ('07-chat-multiturno.png', 'Conversa em múltiplos turnos',
             'O histórico alimenta a IA, permitindo refinar a pedido — "tenho só 90 minutos e '
             'quero rir" leva a outra seleção.'),
            ('08-mobile-catalogo.png', 'Catálogo — Mobile',
             'Duas colunas e filtros recolhidos em um painel. O grid usa auto-fill, então a '
             'quebra de layout é limpa.'),
            ('09-mobile-chat.png', 'Chat — Mobile',
             'Em telas estreitas o drawer vira bottom sheet ocupando 78% da altura, com indicador '
             'de arraste.'),
            ('11-swagger.png', 'Documentação da API',
             'Swagger em /api-docs, com o botão “Try it out” para chamar cada endpoint direto '
             'do navegador. A especificação OpenAPI fica em /api-docs.json.'),
        ],
    },
    {
        'titulo': '6. Modelagem de Dados e Processos',
        'paragrafos': [
            'O diagrama entidade-relacionamento abaixo modela o catálogo, com as relações de '
            'gênero, direção, elenco e tags de vibe — as tags alimentam diretamente o motor de '
            'recomendação local.',
            'O segundo diagrama detalha a sequência de uma recomendação, do clique do usuário até '
            'os cards aparecendo na conversa, incluindo o caminho de degradação quando a IA está '
            'indisponível.',
        ],
        'diagramas': [
            ('der.png', 'Diagrama Entidade-Relacionamento'),
            ('uml-chatbot.png', 'Diagrama de Sequência — Recomendação'),
        ],
    },
    {
        'titulo': '7. API REST',
        'paragrafos': [
            'A API expõe 8 rotas de negócio, sem autenticação nesta fase, mais 2 de documentação. '
            'A documentação é interativa: Swagger em /api-docs (com Try it out para chamar '
            'cada endpoint direto do navegador) e a especificação OpenAPI 3.0 em /api-docs.json.',
        ],
        'endpoints': [
            ['Método', 'Rota', 'Descrição'],
            ['GET', '/api/health', 'Estado do serviço, fonte do catálogo e provedor de IA ativos'],
            ['GET', '/api/genres', 'Lista de gêneros disponíveis'],
            ['GET', '/api/movies', 'Lista com filtros genre, yearFrom, yearTo, minRating'],
            ['GET', '/api/movies/search?q=', 'Busca por título, ator ou diretor'],
            ['GET', '/api/movies/:id', 'Detalhes completos + trailer'],
            ['GET', '/api/sorts', 'Opcoes de ordenacao (a UI le daqui)'],
            ['POST', '/api/chat', 'Recebe {message, history} e devolve {message, recommendations}'],
            ['GET', '/api-docs', 'Swagger UI interativo, com "Try it out"'],
            ['GET', '/api-docs.json', 'Especificacao OpenAPI 3.0 em JSON'],
        ],
    },
    {
        'titulo': '8. Segurança e Boas Práticas',
        'paragrafos': [
            'Nenhuma chave de API é exposta ao navegador: o Express é o único processo que lê o '
            '.env. O arquivo está no .gitignore, e só o .env.example, sem segredos, é versionado.',
            'As respostas da IA são sanitizadas no backend antes de chegar à interface: IDs '
            'inexistentes no catálogo são descartados e a lista é limitada a quatro filmes. O '
            'histórico enviado ao modelo é limitado a 12 turnos e 1.000 caracteres por mensagem.',
            'O trailer é um iframe do YouTube com origem validada por formato estrito de ID, '
            'liberado explicitamente via DomSanitizer — a única exceção consciente à sanitização '
            'do Angular, justificada porque a URL nunca vem de entrada livre do usuário.',
        ],
    },
    {
        'titulo': '9. Validação Realizada',
        'paragrafos': [
            'A aplicação foi executada e testada de ponta a ponta em tres suites: visual (30), '
            'feed infinito (14) e documentacao da API (17). Cobrem catálogo, filtros, debounce, '
            'busca por diretor, modal, trailer, chat multiturno, cards na conversa, '
            'responsividade, scroll infinito e o Swagger.',
        ],
        'testes': [
            ['Suite', 'Verificacao', 'Resultado'],
            ['Visual', 'Catalogo carrega com cards', '33 no demo / 20 no TMDB'],
            ['Visual', 'Filtro por genero', '20/20 com Terror'],
            ['Visual', 'Debounce da busca', '1 requisicao para 6 teclas'],
            ['Visual', 'Busca por diretor', 'Pulp Fiction (Tarantino)'],
            ['Visual', 'Modal, trailer e atalho de fechamento', 'OK'],
            ['Visual', 'Chat renderiza cards na conversa', '3-4 cards com justificativa'],
            ['Visual', 'Mobile: 2 colunas e bottom sheet', 'OK'],
            ['Feed', 'Rolar carrega mais filmes', '20 -> 160'],
            ['Feed', 'Nenhum duplicado apos rolar', '0 repetidos'],
            ['Feed', 'Filtro e ordenacao reiniciam o feed', 'OK'],
            ['API', 'Swagger UI renderiza e Try it out chama o backend', '8 operacoes'],
            ['API', 'Contrato bate com a resposta real', 'Movie: 15 campos'],
            ['API', 'Id invalido devolve 400, inexistente 404', 'OK'],
            ['Total', 'Verificacoes em 3 suites', '61 / 61'],
        ],
    },
    {
        'titulo': '10. Como Executar',
        'paragrafos': [
            'O projeto não exige direitos de administrador nem Docker. Basta Node.js 18 ou '
            'superior instalado.',
        ],
        'comandos': [
            '# 1. Backend (porta 3000)',
            'cd backend',
            'npm install',
            'npm run dev',
            '',
            '# 2. Frontend (porta 4200) — em outro terminal',
            'npm install',
            'npm start',
            '',
            '# 3. Abrir http://localhost:4200',
            '',
            '# Opcional: ativar o TMDB e a IA real',
            'cp backend/.env.example backend/.env',
            '# preencher TMDB_API_KEY, USE_TMDB=true, AI_PROVIDER e a chave da IA',
        ],
    },
]


# ==========================================================================
# DOCX
# ==========================================================================

def build_docx():
    doc = Document()
    for section in doc.sections:
        section.left_margin = Inches(0.9)
        section.right_margin = Inches(0.9)
        section.top_margin = Inches(0.9)
        section.bottom_margin = Inches(0.9)

    normal = doc.styles['Normal']
    normal.font.name = 'Calibri'
    normal.font.size = Pt(10.5)

    # --- Capa ---
    for _ in range(5):
        doc.add_paragraph()
    t = doc.add_paragraph()
    t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = t.add_run('CineMatch')
    run.font.size = Pt(40)
    run.font.bold = True
    run.font.color.rgb = PRIMARY

    s = doc.add_paragraph()
    s.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = s.add_run('Catálogo de filmes com chatbot curador')
    r.font.size = Pt(15)
    r.font.color.rgb = MUTED

    doc.add_paragraph()
    d = doc.add_paragraph()
    d.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = d.add_run('Documentação Técnica')
    r.font.size = Pt(13)
    r.font.bold = True

    doc.add_paragraph()
    for label, value in [
        ('Versão', VERSION),
        ('Data', DATE),
        ('Autor', AUTHOR),
        ('Stack', 'Angular 22 · Node.js/Express · TMDB · Gemini/OpenAI/Anthropic'),
        ('Status', 'Validado — 26/26 verificações visuais, 0 erros de console'),
    ]:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(f'{label}: ')
        r.font.bold = True
        r.font.size = Pt(10)
        r2 = p.add_run(value)
        r2.font.size = Pt(10)
        r2.font.color.rgb = MUTED

    doc.add_page_break()

    # --- Seções ---
    for sec in SECOES:
        h = doc.add_heading(sec['titulo'], level=1)
        for run in h.runs:
            run.font.color.rgb = ACCENT

        for para in sec.get('paragrafos', []):
            doc.add_paragraph(para)

        if 'tabela_arq' in sec:
            _docx_table(doc, sec['tabela_arq'])
        if 'tokens' in sec:
            _docx_table(doc, sec['tokens'])
        if 'estados' in sec:
            _docx_table(doc, sec['estados'])
        if 'endpoints' in sec:
            _docx_table(doc, sec['endpoints'])
        if 'testes' in sec:
            _docx_table(doc, sec['testes'])

        if 'regras' in sec:
            doc.add_paragraph()
            sub = doc.add_heading('Diretrizes de comportamento', level=2)
            for run in sub.runs:
                run.font.color.rgb = ACCENT
            for regra in sec['regras']:
                doc.add_paragraph(regra, style='List Bullet')

        if 'comandos' in sec:
            doc.add_paragraph()
            p = doc.add_paragraph()
            r = p.add_run('\n'.join(sec['comandos']))
            r.font.name = 'Consolas'
            r.font.size = Pt(8.5)
            r.font.color.rgb = BG

        for img, titulo, descricao in sec.get('telas', []):
            path = _find_img(SHOTS, img)
            if path:
                cap = doc.add_paragraph()
                cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
                r = cap.add_run(titulo)
                r.font.bold = True
                r.font.size = Pt(11)
                # 5.6in: com 6.0 a imagem de 1440x900 ficava 3.75in de altura e
                # empurrava a legenda para a pagina seguinte no Word tambem.
                doc.add_picture(path, width=Inches(5.6))
                doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
                d2 = doc.add_paragraph(descricao)
                d2.alignment = WD_ALIGN_PARAGRAPH.CENTER
                for run in d2.runs:
                    run.font.size = Pt(9)
                    run.font.color.rgb = MUTED
                doc.add_paragraph()

        for img, titulo in sec.get('diagramas', []):
            path = os.path.join(DIAGRAMS, img)
            if os.path.exists(path):
                cap = doc.add_paragraph()
                cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
                r = cap.add_run(titulo)
                r.font.bold = True
                r.font.size = Pt(11)
                doc.add_picture(path, width=Inches(6.0))
                doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
                doc.add_paragraph()

    doc.save(OUT_DOCX)
    return OUT_DOCX


def _docx_table(doc, rows):
    table = doc.add_table(rows=len(rows), cols=len(rows[0]))
    table.style = 'Light Grid Accent 1'
    for i, row in enumerate(rows):
        for j, cell in enumerate(row):
            c = table.cell(i, j)
            c.text = cell
            for para in c.paragraphs:
                for run in para.runs:
                    run.font.size = Pt(9)
                    if i == 0:
                        run.font.bold = True
    doc.add_paragraph()


# ==========================================================================
# PDF
# ==========================================================================

def build_pdf():
    styles = getSampleStyleSheet()
    # leading explicito: o reportlab herda o do estilo base e usa isso para
    # posicionar a proxima linha. Sem declarar, um titulo pode encostar no
    # paragrafo que vem depois.
    h1 = ParagraphStyle('h1', parent=styles['Heading1'], fontSize=17, leading=22,
                        fontName='Helvetica-Bold',
                        textColor=colors.HexColor('#0E7C86'),
                        spaceBefore=16, spaceAfter=9)
    h2 = ParagraphStyle('h2', parent=styles['Heading2'], fontSize=12, leading=16,
                        fontName='Helvetica-Bold',
                        textColor=colors.HexColor('#333333'),
                        spaceBefore=11, spaceAfter=5)
    body = ParagraphStyle('body', parent=styles['BodyText'], fontSize=9.8, leading=14.5,
                          textColor=colors.HexColor('#1A1A1A'), spaceAfter=7)
    small = ParagraphStyle('small', parent=body, fontSize=8.4, leading=11,
                           textColor=colors.HexColor('#555555'))
    code = ParagraphStyle('code', parent=body, fontName='Courier', fontSize=8.2,
                          backColor=colors.HexColor('#F2F4F7'), leftIndent=8, spaceAfter=9)
    cap = ParagraphStyle('cap', parent=small, alignment=1, leading=11,
                          spaceBefore=3, spaceAfter=13)

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont('Helvetica', 7.5)
        canvas.setFillColor(colors.HexColor('#888888'))
        canvas.drawString(2 * cm, 1.2 * cm, 'CineMatch — Documentação Técnica')
        canvas.drawRightString(A4[0] - 2 * cm, 1.2 * cm, f'Página {doc.page}')
        canvas.restoreState()

    doc = SimpleDocTemplate(OUT_PDF, pagesize=A4,
                            leftMargin=2 * cm, rightMargin=2 * cm,
                            topMargin=2 * cm, bottomMargin=2 * cm,
                            title='CineMatch — Documentação Técnica', author=AUTHOR)

    story = []

    # Capa
    #
    # leading e obrigatorio: o reportlab posiciona a linha pela altura do
    # estilo, nao pelo <font size>. Com fontSize=40 e o leading herdado do
    # corpo (11.8), o subtitolo seguinte era desenhado DENTRO da caixa do
    # titulo — era o "titulo sobrepondo" apontado na revisao do documento.
    cover_title = ParagraphStyle(
        'ctitle', parent=body, fontName='Helvetica-Bold', fontSize=40,
        leading=46, alignment=1, spaceAfter=10,
        textColor=colors.HexColor('#C17D0B'))
    cover_sub = ParagraphStyle(
        'csub', parent=body, fontSize=13, leading=18, alignment=1,
        spaceAfter=30, textColor=colors.HexColor('#555555'))
    cover_doc = ParagraphStyle(
        'cdoc', parent=body, fontName='Helvetica-Bold', fontSize=12,
        leading=16, alignment=1, spaceAfter=28,
        textColor=colors.HexColor('#1A1A1A'))

    story.append(Spacer(1, 5.2 * cm))
    story.append(Paragraph('CineMatch', cover_title))
    story.append(Paragraph('Catálogo de filmes com chatbot curador', cover_sub))
    story.append(Paragraph('Documentação Técnica', cover_doc))

    cover = [
        ['Versão', VERSION],
        ['Data', DATE],
        ['Autor', AUTHOR],
        ['Stack', 'Angular 22 · Node.js/Express · TMDB · Gemini/OpenAI/Anthropic'],
        ['Status', 'Validado — 61 verificacoes em 3 suites, 0 erros de console'],
    ]
    t = Table(cover, colWidths=[3.2 * cm, 11 * cm], hAlign='CENTER')
    t.setStyle(TableStyle([
        ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold', 9.5),
        ('FONTNAME', (1, 0), (1, -1), 'Helvetica', 9.5),
        ('TEXTCOLOR', (1, 0), (1, -1), colors.HexColor('#555555')),
        ('ALIGN', (1, 0), (1, -1), 'RIGHT'),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
        ('LINEBELOW', (0, 0), (-1, -2), 0.4, colors.HexColor('#E3E6EA')),
    ]))
    story.append(t)
    story.append(PageBreak())

    for sec in SECOES:
        story.append(Paragraph(sec['titulo'], h1))
        for para in sec.get('paragrafos', []):
            story.append(Paragraph(para, body))

        for key in ('tabela_arq', 'tokens', 'estados', 'endpoints', 'testes'):
            if key in sec:
                story.append(_pdf_table(sec[key], body))

        if 'regras' in sec:
            story.append(Paragraph('Diretrizes de comportamento', h2))
            for regra in sec['regras']:
                story.append(Paragraph(f'• {regra}', body))

        if 'comandos' in sec:
            story.append(Spacer(1, 6))
            story.append(Paragraph(
                '<br/>'.join(sec['comandos']).replace(' ', '&nbsp;'), code))

        # Duas figuras por pagina, com quebra explicita. Sem o PageBreak, o
        # reportlab empilha ate a proxima nao caber e a ultima fica sozinha
        # numa pagina — era o que dava a aparencia de "coisa em cima da outra".
        telas = sec.get('telas', [])
        for i, (img, titulo, descricao) in enumerate(telas):
            path = _find_img(SHOTS, img)
            if not path:
                continue
            if i > 0 and i % 2 == 0:
                story.append(PageBreak())
            story.append(KeepTogether([
                Paragraph(f'<b>{titulo}</b>', ParagraphStyle('ct', parent=body, alignment=1,
                                                              spaceBefore=8, spaceAfter=3)),
                _pdf_image(path, 12.4),
                Paragraph(descricao, cap),
            ]))

        # Os diagramas pertencem apenas a secao de modelagem de dados.
        for img, titulo in sec.get('diagramas', []):
            path = os.path.join(DIAGRAMS, img)
            if os.path.exists(path):
                story.append(KeepTogether([
                    Paragraph(f'<b>{titulo}</b>', ParagraphStyle('dt', parent=body, alignment=1,
                                                                  spaceBefore=10, spaceAfter=4)),
                    _pdf_image(path, 14.5),
                    Spacer(1, 8),
                ]))

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return OUT_PDF


# Largura util do A4 com as margens de 2cm.
USABLE_W = A4[0] - 4 * cm

# Proporcoes por numero de colunas. A soma e sempre 1.0, entao a tabela
# ocupa exatamente a largura util — sem invadir a margem.
COL_RATIOS = {
    2: [0.28, 0.72],
    3: [0.22, 0.20, 0.58],
    4: [0.14, 0.30, 0.28, 0.28],
}


def _pdf_table(rows, body_style):
    """Tabela com largura calculada e celulas como Paragraph.

    O reportlab NAO quebra texto dentro de uma string de celula: um texto
    maior que a coluna faz a tabela crescer para fora da margem. Envolver
    cada celula em Paragraph deixa o texto quebrar dentro da coluna.
    """
    ncols = len(rows[0])
    ratios = COL_RATIOS.get(ncols, [1 / ncols] * ncols)
    widths = [USABLE_W * r for r in ratios]

    cell = ParagraphStyle('cell', parent=body_style, fontSize=7.6, leading=9.6,
                          spaceAfter=0, spaceBefore=0)
    head = ParagraphStyle('cellh', parent=cell, textColor=colors.white,
                          fontName='Helvetica-Bold')
    data = [[Paragraph(str(c), head if i == 0 else cell) for c in row]
            for i, row in enumerate(rows)]

    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#0B0E14')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold', 8.4),
        ('FONTNAME', (0, 1), (-1, -1), 'Helvetica', 8.2),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('GRID', (0, 0), (-1, -1), 0.3, colors.HexColor('#D8DCE1')),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F7F8FA')]),
        ('TOPPADDING', (0, 0), (-1, -1), 5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ('LEFTPADDING', (0, 0), (-1, -1), 6),
    ]))
    return t


def _pdf_image(path, max_w_cm):
    """Dimensiona a imagem em CENTIMETROS de saida.

    Antes este codigo recebia um valor ja multiplicado por `cm` e
    multiplicava de novo, entao 12.4cm viravam 12.4 x 28.35 = 351pt: a
    imagem saia 3x maior que a pagina e ocupava a folha inteira sozinha.
    Agora recebe o numero em cm e converte uma vez so.
    """
    from reportlab.lib.utils import ImageReader
    iw, ih = ImageReader(path).getSize()
    max_w_pt = max_w_cm * cm
    max_h_pt = A4[1] - 4.6 * cm   # margens + titulo + legenda + folga
    scale = min(max_h_pt / ih, max_w_pt / iw)
    return RLImage(path, width=iw * scale, height=ih * scale)


if __name__ == '__main__':
    d = build_docx()
    p = build_pdf()
    for f in (d, p):
        print(f'{f}  ({os.path.getsize(f) / 1024:.0f} KB)')
