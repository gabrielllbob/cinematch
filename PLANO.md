# CineMatch — PLANO

Catálogo de filmes com busca/filtros e chatbot curador que recomenda filmes em tempo real.

## Requisitos

| # | Requisito | Status |
|---|-----------|--------|
| R1 | Grid de filmes (pôster, título, ano, nota, gêneros) | ✅ |
| R2 | Modal de detalhes (sinopse, duração, direção, elenco, trailer) | ✅ |
| R3 | Busca em tempo real com debounce (título/ator) | ✅ |
| R4 | Filtros combináveis: gênero, ano de/até, nota mínima | ✅ |
| R5 | Estado reativo (Angular Signals) | ✅ |
| R6 | Chatbot em drawer lateral retrátil | ✅ |
| R7 | Cards interativos renderizados DENTRO do fluxo do chat | ✅ |
| R8 | Bot "Cinepipo" — tom conversational, triagem não-mecânica | ✅ |
| R9 | 2–4 filmes por interação, payload `{message, recommendations}` | ✅ |
| R10 | Loading skeletons na busca e na resposta do chat | ✅ |
| R11 | Estados de erro e vazio com retry | ✅ |
| R12 | `.env.example` documentado | ✅ |
| R13 | Roda 100% offline com mock (sem chave TMDB) | ✅ |
| R14 | Integração TMDB real pronta pra ativar por flag | ✅ |
| R15 | Backend Express intermedeia TMDB + IA (chaves nunca no browser) | ✅ |

## Decisões de escopo

- **Sem autenticação/login** (requisito explícito do cliente).
- **Persona**: Cinepipo — bem-humorado, acessível. Definido por mim (campo veio vazio na spec);
  isolado em `backend/src/prompts.js` para troca trivial.
- **Backend**: Node.js + Express (escolhido pelo cliente). Sem build step, sem TypeScript no
  backend para manter o loop de iteração rápido.
- **IA**: modo mock por padrão (motor de regras local que simula a triagem), com caminho
  pronto para Gemini/OpenAI/Anthropic via `AI_PROVIDER` + `AI_API_KEY`.
- **TMDB**: modo mock por padrão com catálogo curado de ~24 filmes reais, integração real
  via `TMDB_API_KEY` + `USE_TMDB=true`.

## Arquitetura

```
┌──────────────────────────────┐
│  Angular 20 (standalone)     │
│  CatalogComponent            │
│   ├─ MovieCardComponent      │  ← Signal-based state
│   ├─ MovieDetailModal        │
│   └─ ChatbotComponent (drawer)│
│  MovieService / ChatService  │
└───────────┬──────────────────┘
            │ HTTP :3000/api
┌───────────▼──────────────────┐
│  Express (backend/)          │
│   /api/movies                │  → TMDB real OU catálogo local
│   /api/movies/search         │
│   /api/movies/:id            │
│   /api/chat                  │  → Gemini/OpenAI/Anthropic OU motor local
└──────────────────────────────┘
```

Contrato do chat (normalizado no backend, idem na UI):

```json
{ "message": "texto do bot", "recommendations": [ {movieId, title, ...} ] }
```

## Mapa de rotas

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/health` | Health check |
| GET | `/api/movies` | Lista com filtros `genre`, `yearFrom`, `yearTo`, `minRating` |
| GET | `/api/movies/search?q=` | Busca título/ator |
| GET | `/api/movies/:id` | Detalhes + trailer |
| GET | `/api/genres` | Gêneros disponíveis |
| POST | `/api/chat` | `{ message, history[] }` → `{ message, recommendations[] }` |

## Execução

```bash
cd backend  && npm install && npm run dev   # :3000
cd frontend && npm install && npm start     # :4200
```

## Riscos e mitigações

| Risco | Mitigação |
|-------|-----------|
| Sem chave TMDB | Catálogo mock com metadados reais; toggle `USE_TMDB` |
| Sem chave de IA | Motor de recomendação local baseado em tags/gênero; toggle `AI_PROVIDER` |
| CORS | `cors()` liberado apenas em dev (localhost:4200) |
| Chaves expostas no browser | Backend é o único ponto que lê `.env`; Angular nunca vê a chave |
