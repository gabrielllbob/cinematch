# CineMatch

Catálogo de filmes com busca e filtros, mais um chatbot curador que recomenda filmes
conversando com você sobre seu dia, sua vibe e o tempo que você tem.

**O núcleo funciona sem chave de API.** O catálogo de demonstração e o motor de regras
não dependem de APIs externas; pôsteres remotos e trailers precisam de internet.

**Sprint 08:** [planejamento](PLANO.md) · [roteiro, validação e implantação](docs/SPRINT08.md).
O link deste repositório não substitui o link de uma instância publicada.

---

## O que ele faz

**Catálogo**
- Grade de filmes com pôster, título, ano, duração, nota e gêneros
- Busca em tempo real por título, ator ou diretor (com debounce de 320ms)
- Filtros combináveis: gênero, ano de/até, nota mínima
- Modal de detalhes com sinopse, duração, direção, elenco e trailer do YouTube

**Cinepipo (o chatbot)**
- Triagem conversacional: ele entende "tô estressado e quero algo leve", não "quero comédia"
- Respeita restrições reais de tempo, humor e o que você quer evitar
- Renderiza cards interativos **dentro da conversa**, com o mesmo visual do catálogo
- Cada card abre o modal de detalhes
- 2 a 4 filmes por interação, sempre justificados para o seu momento

**Interface**
- Feed infinito: os filmes chegam conforme você rola, sem botão de "próxima página"
- Ordenações: popularidade, nota, ano mais novo e ano mais antigo
- Trilha luminosa que segue o ponteiro na barra superior (GlowCursor)

---

## GlowCursor (JavaScript puro)

O efeito de trilha luminosa do topo veio do componente **GlowCursor** do
[React Bits](https://reactbits.dev), convertido de React para **JavaScript puro** em
`src/glow-cursor/glow-cursor.js` — sem React, sem JSX, sem dependência de framework.

| React | JavaScript puro |
|---|---|
| `useRef` | variáveis do closure |
| `useEffect(() => {...}, [dpr])` | `createGlowCursor()` / `destroy()` |
| `propsRef.current = {...}` | `setConfig({...})` a qualquer momento |
| `children` (ReactNode) | o conteúdo que já existe no container |

A lógica, os shaders GLSL e o comportamento são idênticos ao original. O que mudou foi
só a forma de ligar e desligar.

**Uso direto:**

```js
import { createGlowCursor } from './glow-cursor/glow-cursor';

const cursor = createGlowCursor(document.querySelector('#palco'), {
  color: '#22d3ee',
  secondaryColor: '#f5a524',
  trailLength: 26,
});

cursor.setConfig({ trailWidth: 12 }); // atualiza ao vivo
cursor.destroy();                      // remove listeners e libera a GPU
```

**No Angular**, use a diretiva `appGlowCursor` — ela cria o efeito, repassa todas as
opções e chama `destroy()` sozinha:

```html
<header class="topbar" appGlowCursor color="#22d3ee" [trailLength]="26">
```

A diretiva **não liga o efeito** em dois casos, de propósito:

- **dispositivo sem ponteiro** (`hover: hover` falso) — em toque não existe cursor a seguir;
- **`prefers-reduced-motion`** — critério de acessibilidade (WCAG 2.3.3).

O canvas fica com `pointer-events: none` e o conteúdo do palco recebe `z-index: 1`, então
marca, busca e botões continuam clicáveis e legíveis por cima da trilha.

---

## Requisitos

- **Node.js 18 ou superior** (testado no 22 e 26)
- Nada mais. Sem Docker, sem sudo, sem banco de dados.

## Como rodar

```bash
# 1. Backend (porta 3000)
cd backend
npm install
npm run dev

# 2. Frontend (porta 4200) — em outro terminal
npm install
npm start
```

Abra **http://localhost:4200**.

---

## Ativando o TMDB e a IA reais

O projeto já tem a integração pronta. Basta criar o `.env`:

```bash
cd backend
cp .env.example .env
```

Depois preencha em `backend/.env`:

```dotenv
# Catálogo real
TMDB_API_KEY=sua_chave
USE_TMDB=true

# IA real (escolha um provedor)
# --- OpenRouter (recomendado: uma chave, centenas de modelos) ---
AI_PROVIDER=openrouter
OPENROUTER_API_KEY=sua_chave
OPENROUTER_MODEL=poolside/laguna-s-2.1:free
OPENROUTER_FALLBACKS=poolside/laguna-xs-2.1:free,moonshotai/kimi-k2.6

# --- Ollama Cloud (modelos gratuitos, sem custo) ---
# AI_PROVIDER=ollama
# OLLAMA_API_KEY=sua_chave
# OLLAMA_MODEL=gpt-oss:20b

# --- Outros ---
# AI_PROVIDER=gemini    + GEMINI_API_KEY
# AI_PROVIDER=openai    + OPENAI_API_KEY
# AI_PROVIDER=anthropic + ANTHROPIC_API_KEY
```

Reinicie o backend. `/api/health` mostra qual fonte está ativa.

### Trocando de provedor de IA

Toda a seleção vive em `backend/.env` — nenhum código precisa mudar. O
`OPENROUTER_FALLBACKS` aceita uma lista separada por vírgula: se o modelo
principal devolver `429` (rate limit), `404`, erro de rede ou responder sem
JSON, o backend tenta o próximo da lista antes de cair no motor local.

```dotenv
# Exemplo: cadeia OpenRouter -> Ollama Cloud -> motor local
AI_PROVIDER=openrouter
OPENROUTER_MODEL=poolside/laguna-s-2.1:free
OPENROUTER_FALLBACKS=poolside/laguna-xs-2.1:free,moonshotai/kimi-k2.6
```

- Chave do TMDB: https://www.themoviedb.org/settings/api
- OpenRouter: https://openrouter.ai/keys
- Ollama Cloud: https://ollama.com/settings
- Gemini: https://aistudio.google.com/apikey

**Nenhuma chave chega ao navegador.** O Express é o único processo que lê o `.env`.

---

## O que acontece se a IA cair

O backend cai automaticamente para o motor local de recomendação e marca a resposta como
`degraded`. O chat mostra um aviso discreto e continua funcionando. Você nunca fica sem
resposta.

---

## Trocando a personalidade do bot

Tudo está em `backend/src/prompts.js`. O nome, o tom, as regras de triagem e o formato da
saída ficam no mesmo arquivo. Edite e reinicie — nada mais no sistema muda.

---

## Testes

```bash
# Requer os dois servidores rodando
npm install --no-save playwright
npx playwright install chromium
node e2e/visual-test.cjs
```

O teste cobre catálogo, filtros, debounce, busca por diretor, modal, trailer, atalho de
fechamento, chat com múltiplos turnos, cards dentro da conversa e responsividade. Gera
screenshots em `docs/assets/screenshots/`.

**Última execução: 26/26 verificações passaram, 0 erros de console.**

---

## Documentação

| Arquivo | Conteúdo |
|---------|----------|
| [`PLANO.md`](PLANO.md) | Requisitos, escopo, arquitetura, mapa de rotas |
| [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) | Tokens, tipografia, componentes, wireframes, contraste WCAG |
| [`docs/documentacao_tecnica.pdf`](docs/documentacao_tecnica.pdf) | Documento completo com telas e diagramas |
| [`docs/documentacao_tecnica.docx`](docs/documentacao_tecnica.docx) | Mesmo documento, editável |
| `docs/diagramas/` | DER e UML de sequência em Mermaid |

Para regerar a documentação: `python docs/gerar_docs.py`

---

## Estrutura

```
cinematch/
├── src/                          # Angular
│   ├── styles.scss               # Design tokens
│   └── app/
│       ├── models.ts
│       ├── services/             # MovieService, ChatService
│       └── components/
│           ├── catalog/          # Layout + filtros + busca
│           ├── movie-card/       # Card reutilizável (grade e chat)
│           ├── movie-detail-modal/
│           └── chatbot/          # Drawer do Cinepipo
├── backend/
│   ├── .env.example
│   └── src/
│       ├── server.js             # Express
│       ├── movies.js             # TMDB ou catálogo local
│       ├── ai.js                 # Gemini/OpenAI/Anthropic + fallback
│       ├── localEngine.js        # Motor de recomendação por regras
│       ├── prompts.js            # A alma do bot
│       └── data/catalog.js       # 33 filmes de demonstração
├── e2e/visual-test.cjs
└── docs/
```

---

## API

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/health` | Estado do serviço e fontes ativas |
| GET | `/api/genres` | Gêneros disponíveis |
| GET | `/api/movies` | Lista com `genre`, `yearFrom`, `yearTo`, `minRating` |
| GET | `/api/movies/search?q=` | Busca por título, ator ou diretor |
| GET | `/api/movies/:id` | Detalhes + trailer |
| POST | `/api/chat` | `{message, history}` → `{message, recommendations}` |

---

## Stack

Angular 22 (standalone, Signals) · Node.js · Express · TMDB API · Gemini / OpenAI / Anthropic
