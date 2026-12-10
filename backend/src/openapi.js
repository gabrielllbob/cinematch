/**
 * Especificacao OpenAPI 3.0 do CineMatch.
 *
 * Escrita a partir dos contratos REAIS observados na API rodando — nao de
 * documentacao previa. Se um endpoint mudar de forma, este arquivo precisa
 * mudar junto (ha um teste de contrato em e2e/contract-test.cjs).
 */

const spec = {
  openapi: '3.0.3',
  info: {
    title: 'CineMatch API',
    version: '1.1.0',
    description: [
      'API intermediaria do CineMatch: catalogo de filmes (TMDB ou catalogo local)',
      'e chatbot curador com recomendacao de filmes.',
      '',
      '## Autenticacao',
      'Nenhuma nesta versao (o produto nao tem login).',
      '',
      '## Chaves de API',
      'As chaves do TMDB e do provedor de IA ficam **somente no backend**,',
      'em `backend/.env`. O navegador nunca as recebe.',
      '',
      '## Modos de operacao',
      '| Variavel | Efeito |',
      '|---|---|',
      '| `USE_TMDB=false` | Catalogo local de 33 filmes, roda 100% offline |',
      '| `USE_TMDB=true` | Catalogo completo do TMDB (~15.000 filmes) |',
      '| `AI_PROVIDER=none` | Motor local de regras (nao e uma LLM) |',
      '| `AI_PROVIDER=openrouter` (etc.) | LLM real, com consulta ao catalogo |',
      '',
      'Verifique qual esta ativo em `GET /api/health`.',
      '',
      '## Latencia do chat',
      '`POST /api/chat` faz **duas chamadas a IA** quando o provider e uma',
      'LLM: (1) interpreta o pedido e monta uma consulta ao catalogo;',
      '(2) escolhe entre os candidatos e escreve a resposta. Espere 8-20s.',
      'Com `AI_PROVIDER=none` responde em milissegundos.',
    ].join('\n'),
    contact: { name: 'CineMatch' },
    license: { name: 'MIT' },
  },
  servers: [
    { url: '/', description: 'Mesma origem do Swagger' },
  ],
  tags: [
    { name: 'Catalogo', description: 'Filmes, busca, filtros e ordenacao' },
    { name: 'Chat', description: 'Chatbot curador' },
    { name: 'Sistema', description: 'Estado e metadados' },
  ],

  components: {
    schemas: {
      Movie: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 278 },
          title: { type: 'string', example: 'O Poderoso Chefão' },
          original_title: { type: 'string' },
          year: { type: 'integer', nullable: true, example: 1972 },
          rating: { type: 'number', format: 'float', nullable: true, example: 8.7 },
          runtime: { type: 'integer', nullable: true, description: 'Minutos', example: 175 },
          genres: { type: 'array', items: { type: 'string' }, example: ['Crime', 'Drama'] },
          director: { type: 'string', nullable: true, example: 'Francis Ford Coppola' },
          cast: { type: 'array', items: { type: 'string' } },
          overview: { type: 'string' },
          poster_path: { type: 'string', nullable: true, description: 'Caminho relativo no CDN do TMDB' },
          poster: { type: 'string', nullable: true, description: 'URL absoluta. null no catalogo demo' },
          backdrop_path: { type: 'string', nullable: true },
          backdrop: { type: 'string', nullable: true },
          trailer: {
            type: 'string',
            nullable: true,
            description: 'Id do YouTube (11 caracteres). null se o filme nao tem trailer no acervo',
          },
          energy: { type: 'integer', nullable: true, description: 'Intensidade emocional 1-100 (motor local). null quando a IA nao processou', example: 65 },
          tags: { type: 'array', items: { type: 'string' }, nullable: true, description: 'Tags de triagem geradas pelo motor local', example: ['serio','intenso','dialogo'] },
        },
      },
      MovieListResponse: {
        type: 'object',
        properties: {
          results: { type: 'array', items: { $ref: '#/components/schemas/Movie' } },
          total: { type: 'integer', example: 14998, description: 'Total do acervo (nao da pagina)' },
          page: { type: 'integer', example: 1 },
          perPage: { type: 'integer', example: 20 },
          totalPages: {
            type: 'integer',
            example: 500,
            description: 'O TMDB recusa page acima de 500; o teto e clampado aqui',
          },
          sort: { type: 'string', example: 'popular' },
          source: { type: 'string', enum: ['tmdb', 'demo'] },
        },
      },
      SortOption: {
        type: 'object',
        properties: {
          key: { type: 'string', enum: ['popular', 'rating', 'newest', 'oldest'] },
          label: { type: 'string', example: 'Popularidade' },
        },
      },
      ChatRequest: {
        type: 'object',
        required: ['message'],
        properties: {
          message: { type: 'string', example: 'to exausto do trabalho, quero algo leve' },
          history: {
            type: 'array',
            description: 'Turnos anteriores. O backend limita a 12 e trunca cada mensagem em 1000 chars',
            items: {
              type: 'object',
              properties: {
                role: { type: 'string', enum: ['user', 'bot'] },
                content: { type: 'string' },
              },
            },
          },
        },
      },
      ChatResponse: {
        type: 'object',
        properties: {
          message: { type: 'string', description: 'Texto conversacional do Cinepipo' },
          recommendations: {
            type: 'array',
            description: 'Até quatro filmes; pode ser vazio se nenhum for adequado',
            items: {
              type: 'object',
              properties: {
                movieId: { type: 'integer', example: 278 },
                why: { type: 'string', example: 'Porque classico e tenso ao mesmo tempo - 175 min.' },
              },
            },
          },
          provider: {
            type: 'string',
            enum: ['local', 'gemini', 'openai', 'anthropic', 'openrouter', 'ollama'],
            description: 'Quem respondeu de fato',
          },
          model: { type: 'string', nullable: true, description: 'Modelo retornado pelo provedor ou identificador solicitado; nulo no modo local' },
          modelFallback: { type: 'boolean', description: 'A etapa de curadoria usou um modelo secundário configurado' },
          recommendationSource: { type: 'string', enum: ['model', 'rules'], description: 'Origem dos cards; pode diferir do texto da resposta' },
          candidates: {
            type: 'integer',
            description: 'Quantos filmes o catalogo ofereceu como candidatos. So presente quando ha LLM',
          },
          degraded: {
            type: 'boolean',
            description: 'true = a LLM falhou e o motor local assumiu. A resposta ainda e valida',
          },
        },
      },
      Health: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          service: { type: 'string' },
          movieSource: { type: 'string', enum: ['tmdb', 'demo'] },
          aiProvider: { type: 'string' },
          catalogSize: { type: 'integer' },
          uptime: { type: 'integer' },
        },
      },
      Error: {
        type: 'object',
        properties: { error: { type: 'string' }, detail: { type: 'string' } },
      },
    },
  },

  paths: {
    '/api/health': {
      get: {
        tags: ['Sistema'],
        summary: 'Estado do servico e das fontes ativas',
        responses: {
          200: {
            description: 'Servico no ar',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Health' } } },
          },
        },
      },
    },

    '/api/genres': {
      get: {
        tags: ['Catalogo'],
        summary: 'Generos disponiveis para filtro',
        responses: {
          200: {
            description: 'Lista de generos',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { genres: { type: 'array', items: { type: 'string' } } },
                },
              },
            },
          },
        },
      },
    },

    '/api/sorts': {
      get: {
        tags: ['Catalogo'],
        summary: 'Opcoes de ordenacao',
        description: 'A UI le daqui, para nao duplicar a lista de opcoes entre front e back.',
        responses: {
          200: {
            description: 'Ordenacoes e o padrao',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    sorts: { type: 'array', items: { $ref: '#/components/schemas/SortOption' } },
                    default: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },

    '/api/movies': {
      get: {
        tags: ['Catalogo'],
        summary: 'Lista de filmes com filtros e ordenacao',
        description:
          'Alimenta o catalogo e o feed infinito. A UI rola para baixo e pede paginas seguintes; ' +
          'esta rota nunca devolve mais que `perPage` itens.',
        parameters: [
          {
            name: 'genre',
            in: 'query',
            schema: { type: 'string' },
            example: 'Terror',
            description: 'Nome exato do genero, como devolvido por /api/genres',
          },
          { name: 'yearFrom', in: 'query', schema: { type: 'integer' }, example: 1990 },
          { name: 'yearTo', in: 'query', schema: { type: 'integer' }, example: 2000 },
          { name: 'minRating', in: 'query', schema: { type: 'number' }, example: 7.5 },
          {
            name: 'page',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 500, default: 1 },
            description: 'Acima de 500 o TMDB responde 400; o backend devolve lista vazia em vez de erro',
          },
          {
            name: 'sort',
            in: 'query',
            schema: { type: 'string', enum: ['popular', 'rating', 'newest', 'oldest'], default: 'popular' },
            description: 'Valor desconhecido cai no padrao (popular), sem erro',
          },
        ],
        responses: {
          200: {
            description: 'Pagina de filmes',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/MovieListResponse' } } },
          },
          500: { description: 'Falha ao falar com o TMDB', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        },
      },
    },

    '/api/movies/search': {
      get: {
        tags: ['Catalogo'],
        summary: 'Busca por titulo, ator, diretor ou genero',
        description:
          'Nao pagina: o resultado cabe numa tela. Quando a busca esta ativa, ' +
          'o sentinela do feed infinito e escondido na UI.',
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string' }, example: 'nolan' },
        ],
        responses: {
          200: {
            description: 'Resultados da busca',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/MovieListResponse' } } },
          },
        },
      },
    },

    '/api/movies/{id}': {
      get: {
        tags: ['Catalogo'],
        summary: 'Detalhes de um filme',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' }, example: 278 }],
        responses: {
          200: { description: 'Filme', content: { 'application/json': { schema: { $ref: '#/components/schemas/Movie' } } } },
          400: {
            description: 'Id nao numerico ou nao positivo',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
          404: { description: 'Filme inexistente', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        },
      },
    },

    '/api/chat': {
      post: {
        tags: ['Chat'],
        summary: 'Envia uma mensagem ao Cinepipo e recebe recomendacoes',
        description: [
          'Com LLM configurada, o backend primeiro interpreta o pedido e **consulta o',
          'catalogo real** (20 mil filmes), depois entrega os candidatos a IA para',
          'escolha. Por isso a latencia e de 8 a 20 segundos.',
          '',
          '**O chat sempre responde**, mesmo com a LLM fora: em caso de falha usa o motor',
          'local e marca `degraded: true`.',
        ].join('\n'),
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ChatRequest' } } },
        },
        responses: {
          200: { description: 'Resposta do curador', content: { 'application/json': { schema: { $ref: '#/components/schemas/ChatResponse' } } } },
          400: { description: 'Falta o campo "message"', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        },
      },
    },

    '/api/chat/greeting': {
      get: {
        tags: ['Chat'],
        summary: 'Saudacao inicial, sem consumir chamada de IA',
        responses: {
          200: { description: 'Mensagem de boas-vindas', content: { 'application/json': { schema: { $ref: '#/components/schemas/ChatResponse' } } } },
        },
      },
    },
  },
};

module.exports = spec;
