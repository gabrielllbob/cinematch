# Diagnóstico do layout — documentacao_tecnica.pdf

Data: 2026-10-05 · PDF com 22 páginas, DOCX com 9 imagens

## Sintomas relatados
"Estava bonito, mas tinha algumas coisas ficando em cima das outras."

## Causas raiz (verificadas por render das páginas)

### 1. Tabelas estouram a margem direita — CAUSA PRINCIPAL
`_pdf_table()` escolhe colWidths fixas por número de colunas:

```python
colWidths=[5.2*cm, 3.2*cm, 7.8*cm]   # 3 colunas = 16.2 cm
colWidths=[3.6*cm, 4.4*cm, 8.2*cm]   # 3 colunas, variante = 16.2 cm
```

A largura útil do A4 com margens de 2cm é **17 cm**. 16.2 cm cabe…
mas reportlab NAO divide: quando o conteúdo de uma celula e maior que a
coluna, a tabela cresce para a direita e invade a margem.

Pior: tabelas de 3 colunas caem no `else` (3.6+4.4+8.2), que é mais
estreito, e o texto "Mensagens com deficit de votacao" estoura.

**Correção:** calcular as larguras a partir da largura útil e usar
`Paragraph` dentro das celulas (permite quebra de linha em vez de
transbordo).

### 2. Imagem e legenda se separam
Cada imagem mede 15.5 cm de largura. Com ratio 1.6 (1440x900), a altura
resultante é ~9.7 cm. A area util tem ~24.7 cm de altura. Imagem + titulo
+ legenda cabem — MAS o reportlab quebra a pagina quando o bloco nao
cabe inteiro, jogando a legenda para a pagina seguinte.

Resultado observado: 8 paginas com `imgs=1 chars=41`, ou seja, **a
imagem ocupa a pagina sozinha e a legenda fica orfa na pagina seguinte**.

**Correcao:** reduzir a largura maxima da imagem para ~13 cm e agrupar
titulo+imagem+legenda num unico bloco com `KeepTogether`.

### 3. Paginas subaproveitadas
22 paginas para o conteudo. Metade sao paginas com uma unica imagem e
41 caracteres (so o rodape). Metade do documento e branco.

**Correcao:** imagens menores + KeepTogether deve reduzir para ~14-16
paginas com uso denso.

### 4. Duplicacao de assets
`docs/assets/screenshots/` tem 12 arquivos, incluindo
`01b-paginacao.png` — de uma funcionalidade **removida** (feed infinito
substituiu a paginacao). E `docs/diagramas/` duplica
`docs/assets/diagrams/`.

**Correcao:** limpar screenshots obsoletos e remover a pasta duplicada.

### 5. Conteudo desatualizado
- "26 de 26 verificacoes" → hoje sao 44 (30 visual + 14 feed infinito)
- Menciona paginacao, que nao existe mais
- Nao menciona o feed infinito nem a consulta ao catalogo pela IA
- A secao 7 (API REST) esta desatualizada: faltam `/api/sorts`,
  e o contrato de `/api/movies` mudou (page, perPage, totalPages, sort)

## Prioridade
1. Largura das tabelas (o que o usuario viu como "em cima umas das outras")
2. Agrupar imagem+legenda e reduzir tamanho
3. Atualizar conteudo
4. Limpar assets obsoletos
