# CineMatch — guia de avaliação e implantação

## Rastreabilidade do enunciado

| Ação | Evidência ou condição restante |
|---|---|
| 1 — Problema, requisitos e planejamento | [Plano](../PLANO.md): cenário de catálogo audiovisual, hipóteses, critérios de aceite e métricas propostas. |
| 2 — Aplicação e IA | Angular 22 + Express; catálogo/consulta → candidatos → modelo → validação de IDs. O motor local é separado e declarado pela API. |
| 3 — Ambiente, publicação e validação | Build integrado, testes e manifesto [Render](../render.yaml). Manifesto não significa publicação: é indispensável uma URL pública verificada. |
| 4 — Arquitetura, tecnologias e resultados | Arquitetura abaixo; README, Swagger, [design system](DESIGN_SYSTEM.md), DER e sequência em `assets/diagrams`. O relatório nominal usa capturas e resultados da execução. |
| 5 — Apresentação | Roteiro de demonstração abaixo; apresentar a autoria, os resultados e o que ainda não foi medido. |
| 6 — Envio final | Entregar no AVA o PDF `gabriellopeslima_desafiosprint08.pdf`, o link da aplicação e o link do repositório. Nenhum envio automatizado. |

```mermaid
flowchart LR
    U[Visitante] --> A[Angular: catálogo e Cinepipo]
    A -->|/api na mesma origem| E[Express: API e Swagger]
    E --> C[Catálogo demo ou TMDB]
    E --> M[Provedor configurado: planejamento e curadoria]
    M --> V[Validação de recomendações contra candidatos]
    C --> V
    E --> F[Motor de regras: modo local ou contingência]
    V --> A
    F --> A
```

## Reproduzir e publicar

1. Com Node 24.21.0 e npm: `npm ci`, `npm ci --prefix backend` e `npm run build`.
2. Para rodar localmente, iniciar `npm start --prefix backend`. Abrir `http://127.0.0.1:3000`, `/api/health` e `/api-docs`. Para desenvolvimento use `npm start` em outro terminal; o Angular encaminha `/api` à porta 3000.
3. No Render, criar um Blueprint apontando para o repositório e `render.yaml`. Esse manifesto começa em modo demo e não envia segredos. Para validar IA generativa, configurar o provedor e o modelo e incluir a chave apenas no painel privado de variáveis. Colocar `USE_TMDB=true` apenas se houver chave e se a atribuição/condições forem atendidas.
4. Depois do deploy, abrir a URL em janela anônima e confirmar catálogo, filtros, modal e chat. `/api/health` descreve a configuração, não prova inferência. O retorno de `POST /api/chat` diferencia `provider`, `model`, `recommendationSource`, `modelFallback` e `degraded`. `recommendationSource: rules` significa que os cards não foram selecionados pela IA.
5. Reexecutar `npm test -- --watch=false` e `node --test e2e/api-contract.test.cjs` após o build. Para o navegador use Playwright em ambiente local isolado, `CINEMATCH_URL` para a origem da aplicação e `node e2e/validar-entrega.cjs`. As métricas são amostras da execução, não SLA nem auditoria WCAG.

### Evidências reproduzíveis

- [Navegador](evidencias/navegador.json) e [capturas desktop](evidencias/catalogo-desktop.png), [chat](evidencias/chat-desktop.png) e [viewport móvel](evidencias/chat-mobile.png).
- `node e2e/avaliar-curadoria.cjs` executa quatro casos sintéticos. O script confronta as recomendações com seus detalhes no catálogo e distingue regras, uso real de modelo e contingência. [Rodada local](evidencias/avaliacao-local.json) e [rodada com OpenRouter](evidencias/avaliacao-openrouter.json).
- Um arranjo ensaiado foi `AI_PROVIDER=openrouter`, `OPENROUTER_MODEL=nvidia/nemotron-3.5-lightning:free`, `OPENROUTER_DISABLE_REASONING=true` e `USE_TMDB=false`. Modelos gratuitos podem mudar ou sofrer limitação de cota. Confirme disponibilidade antes da demonstração; não publique a chave.
- Na rodada registrada, os quatro casos respeitaram as verificações do script. Dois tiveram cards escolhidos pelo modelo; no primeiro, o modelo respondeu, mas os cards vieram das regras; o caso de 30 minutos terminou sem sugestões pelo filtro. O motor por regras também passou nos quatro casos; este conjunto não mede ganho da IA sobre as regras nem a qualidade subjetiva das justificativas.
- Para regenerar a edição nominal em `.local/entrega-sprint08/`, use um ambiente virtual com `reportlab`, `python-docx` e `Pillow` e execute `python docs/gerar_sprint08.py --revision <SHA>`. `--app-url` só deve receber a origem depois de validada externamente.

## Governança e limites

- Sem login nem banco de perfis: a conversa fica na sessão do navegador. O modo generativo encaminha a pergunta e, na redação da resposta, até 12 mensagens de contexto ao provedor; não se deve incluir dados pessoais. Retenção pelo fornecedor depende de seus termos. Pôsteres e trailers usam origens externas.
- Segredos ficam no servidor; `.env` e `.local/` são ignorados. O chat limita corpo, texto, histórico, concorrência e número de chamadas por processo. O limite é compartilhado, não substitui gestão de cotas, proteção distribuída ou monitoramento em produção.
- IDs de recomendações geradas são validados contra os candidatos. A curadoria ainda pode errar gênero, deduzir mal intenções ou oferecer uma justificativa pouco útil. Não interpretar uma captura como medida de qualidade. Auditar a aderência separadamente, com positivos, negativos, casos sem correspondência, idiomas e pedidos de duração.
- Se usar TMDB, revisar condições da API e a atribuição requerida em [TMDB — API FAQ](https://developer.themoviedb.org/docs/faq). Links e capturas não concedem direitos sobre filmes, pôsteres ou trailers.

## Roteiro de apresentação — quatro minutos

1. **Problema (45 s):** visitante sabe a vibe e o tempo, mas não o título. Mostre quando busca e filtros funcionam e quando o chat agrega.
2. **Demonstração (90 s):** escolha um gênero, abra detalhes, faça a pergunta “Recomende uma comédia leve de até 120 minutos” no Cinepipo e abra o card. Mostre um pedido sem correspondência e o comportamento de contingência.
3. **Arquitetura e governança (45 s):** mostre a mesma origem, a validação de IDs e a distinção entre resposta por modelo e por regras.
4. **Resultados e evolução (60 s):** cite resultados verificados, não metas como se fossem resultados. Proponha avaliação pareada com tarefas reais, casos adversos e monitoramento de latência e cotas.