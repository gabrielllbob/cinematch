"""Relatório técnico CineMatch (Sprint 08) em PDF e DOCX, formatação ABNT.

Fonte única de conteúdo (lista `B`); tabelas de resultados saem dos JSON de evidência.
Uso: python -X utf8 docs/gerar_abnt_sprint08.py --revision SHA --app-url URL --out DIR
"""
from argparse import ArgumentParser
from datetime import date
from html import escape
import json
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.platypus import (BaseDocTemplate, Frame, Image as PDFImage, KeepTogether, PageBreak,
                                PageTemplate, Paragraph, Spacer, Table, TableStyle)
from reportlab.platypus.tableofcontents import TableOfContents

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt

ROOT = Path(__file__).resolve().parents[1]
REPO = 'https://github.com/gabrielllbob/cinematch'
MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

TITULO = 'CineMatch: catálogo de filmes com curadoria conversacional por inteligência artificial'
LISTA_FIG = []


def mono(path_font='C:/Windows/Fonts/consola.ttf'):
    try:
        return ImageFont.truetype(path_font, 22)
    except OSError:
        return ImageFont.load_default()


def diagrama(path):
    """Arquitetura em escala de cinza (NBR 14724: ilustrações legíveis na impressão)."""
    img = Image.new('RGB', (1500, 520), 'white')
    d = ImageDraw.Draw(img)
    f = mono('C:/Windows/Fonts/arial.ttf')
    boxes = [(30, 'Navegador\nAngular 22\n(Signals)'), (400, 'Express (Node.js)\nmesma origem:\nestáticos + /api\n+ /api-docs'),
             (800, 'Motor de curadoria\ntriagem, candidatos,\nvalidação de IDs'), (1180, 'Provedor de IA\nOpenRouter\n(opcional)')]
    for x, t in boxes:
        d.rounded_rectangle((x, 130, x + 290, 330), 14, outline='black', width=3, fill='#eeeeee')
        d.multiline_text((x + 145, 230), t, fill='black', font=f, anchor='mm', align='center', spacing=8)
    for x in (320, 690, 1090):
        d.line((x, 230, x + 80, 230), fill='black', width=4)
        d.polygon([(x + 80, 230), (x + 62, 220), (x + 62, 240)], fill='black')
    d.rounded_rectangle((800, 400, 1090, 490), 14, outline='black', width=3)
    d.text((945, 445), 'Motor por regras\n(contingência)', fill='black', font=f, anchor='mm', align='center')
    d.line((945, 330, 945, 400), fill='black', width=3)
    d.rounded_rectangle((400, 400, 690, 490), 14, outline='black', width=3)
    d.text((545, 445), 'Catálogo de\ndemonstração (33)', fill='black', font=f, anchor='mm', align='center')
    d.line((545, 330, 545, 400), fill='black', width=3)
    d.text((750, 40), 'Credenciais somente no servidor; o navegador chama /api', fill='black', font=f, anchor='mm')
    img.save(path)


def blocos(a):
    ev = json.loads((a.evidence / 'navegador.json').read_text(encoding='utf-8'))
    local = json.loads((a.evidence / 'avaliacao-local.json').read_text(encoding='utf-8'))['rows']
    ia = json.loads((a.evidence / 'avaliacao-openrouter.json').read_text(encoding='utf-8'))['rows']
    pub = json.loads(a.public_evidence.read_text(encoding='utf-8')) if a.public_evidence and a.public_evidence.exists() else None
    rev = f'{REPO}/tree/{a.revision}' if a.revision else REPO
    n_model = sum(r['source'] == 'model' for r in ia)
    n_hyb = sum(r['source'] == 'rules' and bool(r['model']) for r in ia)
    app = a.app_url
    ch = ev['chat']
    B = []
    p = lambda t: B.append(('p', t))
    h1 = lambda t: B.append(('h1', t))
    h2 = lambda t: B.append(('h2', t))

    h1('INTRODUÇÃO')
    h2('Contexto e problema')
    p('Catálogos audiovisuais costumam oferecer busca por título e filtros por gênero, ano ou nota. Esses recursos atendem bem quem já sabe o que procura, mas atendem mal pedidos formulados como intenção, por exemplo “algo leve para ver em duas horas”. Nessa situação, o visitante precisa traduzir a vontade em combinações de filtros e comparar títulos por conta própria.')
    p('O problema tratado neste projeto é, portanto, o de como ajudar o visitante a passar de uma intenção em linguagem natural para uma lista curta de opções do próprio acervo, sem substituir a navegação manual e sem recomendar títulos inexistentes ou incompatíveis com as restrições declaradas.')
    h2('Justificativa')
    p('A aplicação de modelos de linguagem a esse cenário é adequada porque a tarefa de interpretar pedidos livres e justificar escolhas em texto é difícil de cobrir apenas com regras. Ao mesmo tempo, o uso de IA generativa traz risco de resposta inventada. A solução adotada mantém o catálogo como fonte de verdade e valida no servidor cada título sugerido, de modo que a IA ajuda a escolher, mas não define o que existe no acervo.')
    h2('Objetivos')
    p('O objetivo geral é desenvolver e implantar uma aplicação web de catálogo de filmes com um curador conversacional, o Cinepipo, que recomenda títulos do acervo a partir de pedidos em português.')
    p('Os objetivos específicos são: (a) permitir busca, filtros combináveis e detalhes de cada filme; (b) integrar um modelo de linguagem externo à recomendação, com validação das sugestões; (c) manter um modo de contingência que funcione sem credenciais; (d) publicar código e aplicação em endereços verificáveis; e (e) registrar testes e limitações com evidências reproduzíveis.')
    h2('Delimitação')
    p('O cenário é acadêmico. O sistema não possui autenticação, perfis de usuário nem armazenamento de conversas no servidor. O catálogo de demonstração tem 33 filmes e foi usado no ensaio de curadoria; a aplicação publicada usa a integração com o TMDB, que fornece capas e um acervo de milhares de títulos. Não houve estudo com usuários reais, de modo que não se afirma ganho de conversão, redução de abandono ou satisfação.')
    h2('Método')
    p('O trabalho seguiu cinco etapas: definição de requisitos e critérios de aceitação; implementação da interface, da API e da curadoria; automação de testes de unidade, contrato HTTP e navegador; execução de um ensaio com quatro pedidos sintéticos, no modo por regras e com o modelo externo; e implantação em hospedagem gratuita com verificação do fluxo na URL pública.')

    h1('PLANEJAMENTO E REQUISITOS')
    p('Os requisitos funcionais são: descobrir filmes por busca e filtros; abrir detalhes em um modal; conversar com o Cinepipo e receber de zero a quatro cards de recomendação com justificativa; e navegar pelos cards como em qualquer outro item do catálogo. Os requisitos não funcionais são: layout responsivo sem rolagem horizontal em 390 px de largura, operação por teclado, recuperação de falhas do provedor de IA, separação de credenciais e execução reprodutível sem Docker e sem privilégios administrativos.')
    p('O Quadro 1 relaciona os sete critérios de avaliação do desafio com a evidência produzida. Os critérios não possuem pesos publicados no enunciado; por isso, o quadro indica apenas onde cada evidência se encontra.')
    B.append(('table', 'Quadro 1 – Critérios do desafio e evidências',
              ['Critério', 'Evidência neste trabalho', 'Seção'],
              [['Adequação ao problema de negócio', 'Problema de intenção versus busca por filtros; objetivos e delimitação', '1'],
               ['Correta aplicação de IA', 'Curadoria com validação de IDs; origem da resposta registrada por caso', '4 e 7'],
               ['Qualidade técnica', 'Testes de unidade, de contrato HTTP e de navegador; integração contínua', '7'],
               ['Documentação e completude', 'README, guia da Sprint 08, Swagger e este relatório', '6'],
               ['Implantação e funcionamento', 'Aplicação publicada e fluxo verificado na URL pública', '6 e 7'],
               ['Ética e boas práticas', 'Chaves no servidor, aviso de privacidade, limites de uso', '5'],
               ['Clareza da apresentação', 'Roteiro de demonstração em docs/SPRINT08.md', '8']],
              'Fonte: elaborado pelo autor a partir do enunciado do desafio (FORD ENTER, [s. d.]).'))

    h1('ARQUITETURA E TECNOLOGIAS')
    p('A interface usa Angular 22 com Signals para estado reativo. O servidor usa Node.js e Express: serve os arquivos estáticos da interface e a API na mesma origem, o que evita CORS aberto e impede que o navegador de quem avalia tente acessar um endereço de loopback. A documentação da API é publicada em /api-docs (Swagger). A Figura 1 resume os componentes.')
    B.append(('fig', 'arquitetura.png', 'Figura 1 – Arquitetura lógica do CineMatch', 'Fonte: elaborada pelo autor.'))
    p('As rotas principais são GET /api/health, GET /api/movies, GET /api/movies/search, GET /api/movies/:id, GET /api/genres, GET /api/sorts e POST /api/chat. A rota de saúde indica a configuração, mas não comprova que o modelo respondeu; por isso a resposta do chat inclui os metadados provider, model, recommendationSource e degraded.')

    h1('CURADORIA COM INTELIGÊNCIA ARTIFICIAL')
    p('O fluxo do Cinepipo tem quatro passos. Primeiro, uma etapa de triagem extrai do pedido os critérios explícitos: gêneros desejados ou excluídos e duração máxima. Segundo, o servidor consulta o catálogo e forma uma lista de candidatos que satisfazem esses critérios. Terceiro, o modelo de linguagem escolhe entre os candidatos e escreve uma justificativa curta. Quarto, o servidor valida que cada identificador devolvido pertence ao conjunto de candidatos antes de exibir o card.')
    p('Se não houver candidato que cumpra as restrições, o sistema devolve zero recomendações em vez de relaxar o filtro. Se o provedor falhar, estiver sem credencial ou devolver uma saída sem o formato esperado, o motor por regras responde e a resposta é marcada como contingência. O campo recommendationSource distingue os cards escolhidos pelo modelo (model) dos escolhidos por regras (rules), mesmo quando o texto veio de um modelo.')
    p('O provedor configurado é o OpenRouter, com o modelo nvidia/nemotron-3.5-lightning:free e um modelo secundário, google/gemma-4-31b-it:free. Ambos pertencem à camada gratuita, sujeita a limites de cota e a mudanças de disponibilidade. Durante o desenvolvimento, outros modelos gratuitos responderam com erro 429, saída sem JSON ou indisponibilidade, e o sistema recorreu ao motor por regras nesses casos.')

    h1('SEGURANÇA, ÉTICA E GOVERNANÇA')
    p('As chaves de API ficam apenas em variáveis de ambiente do servidor e não entram no pacote da interface nem no repositório; o arquivo de configuração local é ignorado pelo Git. O servidor limita o corpo das requisições a 24 kB, valida o formato da entrada de chat antes de consultar o provedor, restringe o número de pedidos por minuto e de execuções simultâneas por processo e não devolve detalhes internos de erro ao cliente.')
    p('Quando o modo generativo está ativo, a pergunta e o contexto necessário são enviados a um provedor externo. Por isso, o campo de mensagem avisa que não se devem informar dados pessoais. Não foram avaliadas as políticas de retenção de todos os fornecedores. Os limites em memória não substituem cotas do provedor, observabilidade nem auditoria de segurança. Nenhuma recomendação deve ser entendida como garantia de adequação ao gosto do usuário.')

    h1('IMPLANTAÇÃO E EXECUÇÃO')
    p('A aplicação foi publicada em um serviço web gratuito da plataforma Render, a partir do arquivo render.yaml do repositório. O serviço instala as dependências, gera o build de produção e inicia Express, que serve interface e API. Em plano gratuito, o serviço é suspenso após 15 minutos sem tráfego (RENDER, [s. d.]); a primeira visita depois de uma pausa pode demorar. A chave do OpenRouter é definida no painel da plataforma e não consta no repositório.')
    p(f'Repositório: {REPO}')
    p(f'Revisão de código e evidências: {rev}')
    p(f'Aplicação publicada: {app}')
    p('Execução local, com Node 24.21.0, sem Docker e sem privilégios administrativos: npm ci; npm ci --prefix backend; npm run build; npm start --prefix backend. A aplicação responde em http://127.0.0.1:3000. Para demonstrar sem internet e sem credencial, definem-se AI_PROVIDER=none e USE_TMDB=false; nesse modo, as recomendações vêm do motor por regras.')

    h1('TESTES E RESULTADOS')
    h2('Procedimentos')
    p('Foram usados quatro níveis de verificação: dois testes de unidade do serviço de catálogo; cinco verificações de contrato HTTP sobre o build integrado, sem credenciais; um teste de navegador com Playwright e Microsoft Edge; e um ensaio de curadoria com quatro pedidos sintéticos. Uma execução de integração contínua no GitHub Actions passou para a revisão citada na seção 6.')
    h2('Navegador')
    p(f"No registro UTC {ev['utc']}, com Edge {ev['browser']}, o catálogo exibiu {ev['initialCards']} cards na carga inicial e o modal fechou com a tecla Esc. O Cinepipo devolveu {ch['count']} cards. No viewport móvel de 390 px, a largura do documento foi {ev['mobile']['closed']['document']} px com o chat fechado e {ev['mobile']['open']['document']} px com ele aberto, e não houve erros de JavaScript observados. Essa execução foi local e usou o modo por regras.")
    if pub:
        pc = pub['chat']
        p(f"Na URL pública, o mesmo roteiro foi repetido em {pub['utc']}: {pub['initialCards']} cards iniciais, modal fechado com Esc, chat com {pc['count']} cards em {pc['chatCardsMs']} ms, origem {pc['source']}, provedor {pc['provider']} e modelo {pc['model']}, sem erros de página. O tempo inclui a rede e, quando há modelo externo, a latência do provedor.")
    B.append(('fig', 'catalogo-desktop.png', 'Figura 2 – Catálogo na aplicação publicada, com capas do TMDB (Edge, desktop)', 'Fonte: captura de tela do autor, em 10 dez. 2026.'))
    B.append(('fig', 'chat-desktop.png', 'Figura 3 – Cinepipo com recomendações escolhidas pelo modelo na aplicação publicada', 'Fonte: captura de tela do autor, em 10 dez. 2026.'))
    B.append(('fig', 'chat-mobile.png', 'Figura 4 – Chat na aplicação publicada em viewport móvel de 390 px', 'Fonte: captura de tela do autor, em 10 dez. 2026.'))
    h2('Ensaio de curadoria')
    p('O ensaio usou quatro pedidos sintéticos sobre o acervo de demonstração. Para cada caso, o script consulta no catálogo os detalhes dos filmes recomendados e confere gênero, exclusões e duração. O Quadro 2 apresenta o resultado do motor por regras; o Quadro 3, o do fluxo com o OpenRouter.')
    B.append(('table', 'Quadro 2 – Ensaio com o motor por regras',
              ['Caso', 'Pedido', 'Origem', 'Cards', 'Adequado'],
              [[r['id'], r['message'], r['source'], str(len(r['movies'])), 'sim' if r['pass'] else 'não'] for r in local],
              'Fonte: docs/evidencias/avaliacao-local.json.'))
    B.append(('table', 'Quadro 3 – Ensaio com o fluxo generativo (OpenRouter)',
              ['Caso', 'Origem dos cards', 'Modelo que respondeu', 'Tempo (ms)', 'Adequado'],
              [[r['id'], r['source'], r['model'] or '—', str(r['ms']), 'sim' if r['pass'] else 'não'] for r in ia],
              f"Fonte: docs/evidencias/avaliacao-openrouter.json (UTC {json.loads((a.evidence / 'avaliacao-openrouter.json').read_text(encoding='utf-8'))['utc']})."))
    p(f'Os quatro casos cumpriram as verificações do script. Em {n_model} deles, os cards foram escolhidos pelo modelo; em {n_hyb}, o modelo escreveu a resposta e as regras escolheram os cards; e o caso de 30 minutos terminou sem recomendações, resultado correto porque o acervo de demonstração não tem comédia nessa duração. O motor por regras também passou nos quatro casos, de modo que este ensaio não mede ganho da IA sobre as regras.')
    p('Com o TMDB ativo, as listas da API não trazem duração nem nomes de gênero; por isso, o servidor consulta esses dados dos primeiros candidatos antes de aplicar os filtros do pedido. Sem essa etapa, a primeira versão publicada devolvia zero recomendações para pedidos com limite de duração, falha detectada na verificação da URL pública e corrigida na revisão citada. O ensaio dos Quadros 2 e 3 foi feito com o catálogo de demonstração e não se estende ao acervo do TMDB.')
    h2('Limitações')
    p('O ensaio é pequeno e sintético, a verificação é lexical e estrutural, e a justificativa em texto não foi avaliada por pessoas. Os modelos gratuitos podem falhar ou mudar. As medidas de tempo dependem da máquina, da rede e da carga do provedor. Os testes de contraste, foco e overflow são verificações delimitadas e não equivalem a auditoria de acessibilidade ou de segurança.')

    h1('DEMONSTRAÇÃO')
    p('O roteiro de apresentação tem cinco momentos: expor a dificuldade de escolher um filme por intenção; mostrar busca e filtros; abrir o modal de detalhes; pedir ao Cinepipo “uma comédia leve de até 120 minutos” e inspecionar um card; e pedir uma comédia de até 30 minutos para mostrar o tratamento de ausência de resultado. Em seguida, explica-se qual modo está em execução, com base nos metadados da resposta, e o que ainda não foi medido. Para a apresentação presencial, recomenda-se ensaiar também o modo local sem credenciais.')

    h1('CONCLUSÃO')
    p('O CineMatch cumpre a proposta de combinar catálogo navegável e curadoria conversacional, com validação de cada título recomendado e com contingência por regras. O fluxo foi verificado no navegador, em testes de contrato e em um ensaio com quatro pedidos, e a aplicação foi publicada com código aberto para conferência.')
    p('As conclusões limitam-se às evidências registradas: não há estudo com usuários, medição de impacto de negócio, avaliação de qualidade das justificativas nem garantia de disponibilidade dos modelos gratuitos. Como trabalhos futuros, propõe-se um estudo pareado com tarefas iguais e ordem alternada, medindo o tempo até a primeira escolha elegível e a aderência às restrições, além de um conjunto de casos maior e independente.')
    B.append(('refs', [
        'ANGULAR. Angular documentation. [S. l.]: Google, [s. d.]. Disponível em: https://angular.dev. Acesso em: {d}.',
        'ASSOCIAÇÃO BRASILEIRA DE NORMAS TÉCNICAS. NBR 14724: informação e documentação: trabalhos acadêmicos: apresentação. Rio de Janeiro: ABNT, 2024.',
        'ASSOCIAÇÃO BRASILEIRA DE NORMAS TÉCNICAS. NBR 6023: informação e documentação: referências: elaboração. Rio de Janeiro: ABNT, 2018.',
        'ASSOCIAÇÃO BRASILEIRA DE NORMAS TÉCNICAS. NBR 10520: informação e documentação: citações em documentos: apresentação. Rio de Janeiro: ABNT, 2023.',
        'EXPRESS. Express: Node.js web application framework. [S. l.]: OpenJS Foundation, [s. d.]. Disponível em: https://expressjs.com. Acesso em: {d}.',
        'FORD ENTER. Desafio 08: Projeto integrador: desenvolvimento de aplicação com IA. [S. l.]: Ford Enter, [s. d.]. Material didático.',
        'FORD ENTER. Plano de ensino: Sprint 08: Projeto integrador: desenvolvimento de aplicação com IA. [S. l.]: Ford Enter, [s. d.]. Material didático.',
        'OPENROUTER. OpenRouter documentation. [S. l.]: OpenRouter, [s. d.]. Disponível em: https://openrouter.ai/docs. Acesso em: {d}.',
        'PLAYWRIGHT. Playwright documentation. [S. l.]: Microsoft, [s. d.]. Disponível em: https://playwright.dev. Acesso em: {d}.',
        'RENDER. Deploy for free. [S. l.]: Render, [s. d.]. Disponível em: https://render.com/docs/free. Acesso em: {d}.',
        'TMDB. API FAQ. [S. l.]: TMDB, [s. d.]. Disponível em: https://developer.themoviedb.org/docs/faq. Acesso em: {d}.']))
    B.append(('apx', 'APÊNDICE A – COMANDOS DE REPRODUÇÃO'))
    p('Verificação local, a partir da raiz do projeto: npm test -- --watch=false; npm run build; node --test e2e/api-contract.test.cjs. Em outro terminal, com AI_PROVIDER=none, USE_TMDB=false e PORT=5195: node backend/src/server.js, seguido de node e2e/avaliar-curadoria.cjs e node e2e/validar-entrega.cjs, com as variáveis CINEMATCH_URL, CINEMATCH_RESULTS, CINEMATCH_EVIDENCE e CINEMATCH_BROWSER descritas em docs/SPRINT08.md.')
    B.append(('apx', 'APÊNDICE B – PEDIDOS DO ENSAIO'))
    B.append(('table', 'Quadro 4 – Pedidos sintéticos e critérios', ['Caso', 'Pedido', 'Critério verificado'],
              [[r['id'], r['message'], ('sem resultado esperado' if r.get('empty') else f"duração ≤ {r.get('max')} min" + (f"; gênero {r['genre']}" if r.get('genre') else ''))] for r in ia],
              'Fonte: docs/evidencias/avaliacao-openrouter.json.'))
    return B, ev


# ----------------------------- PDF -----------------------------
FONT, FONTB = 'Times-Roman', 'Times-Bold'
S = {
    'body': ParagraphStyle('body', fontName=FONT, fontSize=12, leading=18, alignment=TA_JUSTIFY, firstLineIndent=1.25 * cm),
    'plain': ParagraphStyle('plain', fontName=FONT, fontSize=12, leading=18, alignment=TA_LEFT),
    'center': ParagraphStyle('center', fontName=FONT, fontSize=12, leading=18, alignment=TA_CENTER),
    'centerb': ParagraphStyle('centerb', fontName=FONTB, fontSize=12, leading=18, alignment=TA_CENTER),
    'h1': ParagraphStyle('h1', fontName=FONTB, fontSize=12, leading=18, spaceBefore=0, spaceAfter=18, keepWithNext=1),
    'h2': ParagraphStyle('h2', fontName=FONT, fontSize=12, leading=18, spaceBefore=12, spaceAfter=12, keepWithNext=1),
    'h1c': ParagraphStyle('h1c', fontName=FONTB, fontSize=12, leading=18, alignment=TA_CENTER, spaceAfter=18, keepWithNext=1),
    'cap': ParagraphStyle('cap', fontName=FONT, fontSize=10, leading=12, alignment=TA_CENTER, spaceAfter=6, keepWithNext=1),
    'src': ParagraphStyle('src', fontName=FONT, fontSize=10, leading=12, alignment=TA_CENTER, spaceBefore=4, spaceAfter=14),
    'cell': ParagraphStyle('cell', fontName=FONT, fontSize=10, leading=12, alignment=TA_LEFT),
    'cellh': ParagraphStyle('cellh', fontName=FONTB, fontSize=10, leading=12, alignment=TA_LEFT),
    'ref': ParagraphStyle('ref', fontName=FONT, fontSize=12, leading=14, alignment=TA_LEFT, spaceAfter=14),
    'abs': ParagraphStyle('abs', fontName=FONT, fontSize=12, leading=14, alignment=TA_JUSTIFY),
}


def linkify(t):
    return re.sub(r'(https?://[^\s<]+?)(?=[.,;)]?(\s|$))', r'<link href="\1" color="black"><u>\1</u></link>', escape(t))


class Fig(TableOfContents):
    def notify(self, kind, stuff):
        if kind == 'FigEntry':
            super().notify('TOCEntry', stuff)


class Quad(TableOfContents):
    def notify(self, kind, stuff):
        if kind == 'QuadEntry':
            super().notify('TOCEntry', stuff)


class Doc(BaseDocTemplate):
    def afterFlowable(self, flowable):
        fl = flowable
        st = getattr(fl, 'style', None)
        name = getattr(st, 'name', '')
        if name in ('h1', 'h2', 'cap'):
            key = f'k{self.seq.nextf("bm")}'
            fl._bm = key
            self.canv.bookmarkPage(key)
            text = fl.getPlainText()
            if name == 'h1':
                self.notify('TOCEntry', (0, text, self.page, key))
            elif name == 'h2':
                self.notify('TOCEntry', (1, text, self.page, key))
            elif text.startswith('Figura'):
                self.notify('FigEntry', (0, text, self.page, key))
            elif text.startswith('Quadro'):
                self.notify('QuadEntry', (0, text, self.page, key))


def toc_style(prefix):
    return [ParagraphStyle(f'{prefix}{i}', fontName=FONT, fontSize=12, leading=16, leftIndent=0.6 * cm * i, rightIndent=1.0 * cm, firstLineIndent=0, spaceAfter=4) for i in range(2)]


def build_pdf(a, B, ev, path, nome_completo, cidade):
    ano = date.today().year
    mes = MESES[date.today().month - 1]
    story = []
    para = lambda t, s: story.append(Paragraph(t, S[s]))
    # Capa
    para('FORD ENTER', 'centerb'); para('TRILHA DE INTELIGÊNCIA ARTIFICIAL', 'centerb')
    story.append(Spacer(1, 3 * cm)); para(escape(nome_completo.upper()), 'centerb')
    story.append(Spacer(1, 5 * cm)); para(escape(TITULO.upper()), 'centerb')
    story.append(Spacer(1, 6 * cm))
    if cidade:
        para(escape(cidade), 'center')
    para(str(ano), 'center')
    story.append(PageBreak())
    # Folha de rosto
    para(escape(nome_completo.upper()), 'centerb'); story.append(Spacer(1, 4 * cm))
    para(escape(TITULO.upper()), 'centerb'); story.append(Spacer(1, 3 * cm))
    nota = ParagraphStyle('nota', parent=S['abs'], leftIndent=8 * cm, fontSize=10, leading=12)
    story.append(Paragraph('Relatório técnico apresentado como atividade avaliativa do Sprint 08, Projeto Integrador: Desenvolvimento de Aplicação com IA, da trilha de Inteligência Artificial do programa Ford Enter.', nota))
    story.append(Spacer(1, 6 * cm))
    if cidade:
        para(escape(cidade), 'center')
    para(str(ano), 'center')
    story.append(PageBreak())
    # Resumo / Abstract
    para('RESUMO', 'h1c')
    story.append(Paragraph('Este relatório descreve o CineMatch, uma aplicação web de catálogo de filmes com um curador conversacional, o Cinepipo, que recomenda títulos do acervo a partir de pedidos em linguagem natural. A solução usa Angular 22 na interface e Node.js com Express na API, publicados em uma única origem. A curadoria extrai restrições do pedido, forma candidatos no catálogo, usa um modelo de linguagem externo para escolher e justificar e valida cada identificador antes de exibir o resultado; na falta de modelo ou em caso de erro, um motor por regras responde. Em um ensaio com quatro pedidos sintéticos, todos cumpriram as verificações; o modelo escolheu os cards em parte dos casos, e o ensaio não mede ganho sobre as regras. A aplicação e o código foram publicados com endereços verificáveis. Não houve estudo com usuários, e os modelos usados pertencem a uma camada gratuita sujeita a limites.', S['abs']))
    story.append(Spacer(1, 12))
    story.append(Paragraph('<b>Palavras-chave:</b> inteligência artificial generativa; sistemas de recomendação; catálogo de filmes; Angular; Express.', S['abs']))
    story.append(PageBreak())
    para('ABSTRACT', 'h1c')
    story.append(Paragraph('This report describes CineMatch, a web movie catalog with a conversational curator, Cinepipo, which recommends catalog titles from natural-language requests. The interface uses Angular 22 and the API uses Node.js with Express, served from a single origin. The curation step extracts constraints from the request, builds candidates from the catalog, asks an external language model to choose and justify, and validates every identifier before display; when the model is unavailable or fails, a rule-based engine answers. In a trial with four synthetic requests, all passed the checks; the model chose the cards in part of the cases, and the trial does not measure gains over the rules. Code and application were published at verifiable addresses. No user study was carried out, and the models belong to a free tier subject to limits.', S['abs']))
    story.append(Spacer(1, 12))
    story.append(Paragraph('<b>Keywords:</b> generative artificial intelligence; recommender systems; movie catalog; Angular; Express.', S['abs']))
    story.append(PageBreak())
    figs, quads = Fig(), Quad()
    figs.levelStyles = quads.levelStyles = toc_style('lf')
    para('LISTA DE ILUSTRAÇÕES', 'h1c'); story.append(figs); story.append(PageBreak())
    para('LISTA DE QUADROS', 'h1c'); story.append(quads); story.append(PageBreak())
    toc = TableOfContents(); toc.levelStyles = toc_style('lt')
    para('SUMÁRIO', 'h1c'); story.append(toc)
    n1 = 0; n2 = 0; first = True
    for b in B:
        k = b[0]
        if k == 'h1':
            n1 += 1; n2 = 0
            story.append(PageBreak())
            story.append(Paragraph(f'{n1} {escape(b[1])}', S['h1']))
        elif k == 'h2':
            n2 += 1
            story.append(Paragraph(f'{n1}.{n2} {escape(b[1])}', S['h2']))
        elif k == 'p':
            story.append(Paragraph(linkify(b[1]), S['body']))
        elif k == 'fig':
            f = a.out / b[1] if b[1] == 'arquitetura.png' else a.evidence / b[1]
            with Image.open(f) as im:
                w, h = im.size
            width = min(15 * cm, 8.8 * cm * w / h); height = width * h / w
            story.append(KeepTogether([Paragraph(escape(b[2]), S['cap']), PDFImage(str(f), width=width, height=height), Paragraph(escape(b[3]), S['src'])]))
        elif k == 'table':
            rows = [[Paragraph(escape(c), S['cellh']) for c in b[2]]] + [[Paragraph(escape(c), S['cell']) for c in r] for r in b[3]]
            ncol = len(b[2]); avail = 16 * cm
            ws = {3: [5.2, 8.8, 2.0], 5: [1.4, 6.6, 2.4, 3.0, 2.6]}.get(ncol)
            if b[1].startswith('Quadro 3'):
                ws = [1.4, 3.0, 6.6, 2.4, 2.6]
            if b[1].startswith('Quadro 4'):
                ws = [1.6, 7.4, 7.0]
            cw = [w * cm for w in ws] if ws else [avail / ncol] * ncol
            t = Table(rows, colWidths=cw, repeatRows=1)
            t.setStyle(TableStyle([('GRID', (0, 0), (-1, -1), 0.5, colors.black), ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#e6e6e6')),
                                   ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('TOPPADDING', (0, 0), (-1, -1), 3), ('BOTTOMPADDING', (0, 0), (-1, -1), 3)]))
            story.append(Paragraph(escape(b[1]), S['cap'])); story.append(t); story.append(Paragraph(escape(b[4]), S['src']))
        elif k == 'refs':
            story.append(PageBreak()); story.append(Paragraph('REFERÊNCIAS', S['h1c']))
            d = date.today().strftime('%d/%m/%Y')
            for r in b[1]:
                story.append(Paragraph(linkify(r.format(d=d)), S['ref']))
        elif k == 'apx':
            story.append(PageBreak()); story.append(Paragraph(escape(b[1]), S['h1c']))
    # Sem recuo no primeiro parágrafo é opcional; aqui todos têm recuo.

    def paginar(c, doc):
        c.setFont(FONT, 10)
        if doc.page >= 8:  # numeração visível a partir da primeira página textual
            c.drawRightString(A4[0] - 2 * cm, A4[1] - 1.5 * cm, str(doc.page))

    frame = Frame(3 * cm, 2 * cm, A4[0] - 5 * cm, A4[1] - 5 * cm, id='f', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    doc = Doc(str(path), pagesize=A4, title='CineMatch: relatório técnico da Sprint 08', author=nome_completo,
              pageTemplates=[PageTemplate(id='p', frames=[frame], onPage=paginar)])
    doc.multiBuild(story)


# ----------------------------- DOCX -----------------------------
def campo(par, instr):
    for t, txt in (('begin', None), (None, instr), ('separate', None), ('text', 'Atualize o campo (F9) para gerar o sumário.'), ('end', None)):
        r = par.add_run()
        if t in ('begin', 'separate', 'end'):
            e = OxmlElement('w:fldChar'); e.set(qn('w:fldCharType'), t); r._r.append(e)
        elif t == 'text':
            r.text = txt
        else:
            e = OxmlElement('w:instrText'); e.set(qn('xml:space'), 'preserve'); e.text = txt; r._r.append(e)


def build_docx(a, B, path, nome_completo, cidade):
    w = Document()
    sec = w.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin, sec.top_margin, sec.right_margin, sec.bottom_margin = Cm(3), Cm(3), Cm(2), Cm(2)
    for nm in ('Normal', 'Heading 1', 'Heading 2'):
        st = w.styles[nm]; st.font.name = 'Times New Roman'; st.font.size = Pt(12); st.font.bold = nm == 'Heading 1'
        st.font.italic = False; st.font.color.rgb = None
        st.paragraph_format.line_spacing = 1.5
        rpr = st.element.get_or_add_rPr(); rf = rpr.find(qn('w:rFonts'))
        if rf is None:
            rf = OxmlElement('w:rFonts'); rpr.append(rf)
        for att in ('w:ascii', 'w:hAnsi', 'w:eastAsia', 'w:cs'):
            rf.set(qn(att), 'Times New Roman')
    center = lambda t, b=False: (lambda p: (setattr(p, 'alignment', WD_ALIGN_PARAGRAPH.CENTER), p.add_run(t).__setattr__('bold', b)))(w.add_paragraph())
    ano = str(date.today().year)
    center('FORD ENTER', True); center('TRILHA DE INTELIGÊNCIA ARTIFICIAL', True)
    for _ in range(3): w.add_paragraph()
    center(nome_completo.upper(), True)
    for _ in range(5): w.add_paragraph()
    center(TITULO.upper(), True)
    for _ in range(6): w.add_paragraph()
    if cidade: center(cidade)
    center(ano); w.add_page_break()
    center(nome_completo.upper(), True)
    for _ in range(3): w.add_paragraph()
    center(TITULO.upper(), True)
    for _ in range(2): w.add_paragraph()
    p = w.add_paragraph('Relatório técnico apresentado como atividade avaliativa do Sprint 08, Projeto Integrador: Desenvolvimento de Aplicação com IA, da trilha de Inteligência Artificial do programa Ford Enter.')
    p.paragraph_format.left_indent = Cm(8); p.paragraph_format.line_spacing = 1.0
    for _ in range(5): w.add_paragraph()
    if cidade: center(cidade)
    center(ano); w.add_page_break()
    center('SUMÁRIO', True)
    campo(w.add_paragraph(), 'TOC \\o "1-2" \\h \\z \\u')
    n1 = n2 = 0
    for b in B:
        k = b[0]
        if k == 'h1':
            n1 += 1; n2 = 0; w.add_page_break(); w.add_heading(f'{n1} {b[1]}', 1)
        elif k == 'h2':
            n2 += 1; w.add_heading(f'{n1}.{n2} {b[1]}', 2)
        elif k == 'p':
            p = w.add_paragraph(b[1]); p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY; p.paragraph_format.first_line_indent = Cm(1.25)
        elif k == 'fig':
            f = a.out / b[1] if b[1] == 'arquitetura.png' else a.evidence / b[1]
            with Image.open(f) as im:
                wd, ht = im.size
            width = min(15, 8.8 * wd / ht)
            c = w.add_paragraph(b[2]); c.alignment = WD_ALIGN_PARAGRAPH.CENTER; c.paragraph_format.keep_with_next = True
            for r in c.runs: r.font.size = Pt(10)
            w.add_picture(str(f), width=Cm(width)); w.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
            s = w.add_paragraph(b[3]); s.alignment = WD_ALIGN_PARAGRAPH.CENTER
            for r in s.runs: r.font.size = Pt(10)
        elif k == 'table':
            c = w.add_paragraph(b[1]); c.alignment = WD_ALIGN_PARAGRAPH.CENTER; c.paragraph_format.keep_with_next = True
            t = w.add_table(rows=1, cols=len(b[2])); t.style = 'Table Grid'
            for i, h in enumerate(b[2]):
                t.rows[0].cells[i].text = h
                for r in t.rows[0].cells[i].paragraphs[0].runs: r.bold = True; r.font.size = Pt(10)
            for row in b[3]:
                cells = t.add_row().cells
                for i, v in enumerate(row):
                    cells[i].text = v
                    for r in cells[i].paragraphs[0].runs: r.font.size = Pt(10)
            s = w.add_paragraph(b[4]); s.alignment = WD_ALIGN_PARAGRAPH.CENTER
            for r in s.runs: r.font.size = Pt(10)
        elif k == 'refs':
            w.add_page_break(); center('REFERÊNCIAS', True)
            d = date.today().strftime('%d/%m/%Y')
            for r in b[1]:
                q = w.add_paragraph(r.format(d=d)); q.paragraph_format.line_spacing = 1.0; q.paragraph_format.space_after = Pt(12)
        elif k == 'apx':
            w.add_page_break(); center(b[1], True)
    w.core_properties.title = 'CineMatch: relatório técnico da Sprint 08'
    w.core_properties.author = nome_completo
    w.save(path)


def main():
    ap = ArgumentParser()
    ap.add_argument('--author', default='Gabriel Lopes Lima')
    ap.add_argument('--city', default='')
    ap.add_argument('--out', type=Path, default=ROOT / '.local/entrega-sprint08-abnt')
    ap.add_argument('--evidence', type=Path, default=ROOT / 'docs/evidencias')
    ap.add_argument('--public-evidence', type=Path)
    ap.add_argument('--revision', required=True)
    ap.add_argument('--app-url', required=True)
    ap.add_argument('--basename', default='gabriellopeslima_desafiosprint08')
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    diagrama(a.out / 'arquitetura.png')
    B, ev = blocos(a)
    pdf_path = a.out / f'{a.basename}.pdf'
    build_pdf(a, B, ev, pdf_path, a.author, a.city)
    build_docx(a, B, a.out / f'{a.basename}.docx', a.author, a.city)
    print(pdf_path)


if __name__ == '__main__':
    main()
