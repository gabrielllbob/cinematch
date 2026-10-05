# CineMatch — Design System

## 1. Fundamentos

### Paleta de Cores

Inspirada em sala de cinema: fundo escuro para concentração, âmbar do projetor como
marca, ciano para ações interativas.

| Token | Hex | RGB | Uso |
|-------|-----|-----|-----|
| `--cm-bg` | `#0B0E14` | 11, 14, 20 | Fundo global |
| `--cm-surface` | `#141924` | 20, 25, 36 | Cards, superfícies elevadas |
| `--cm-surface-2` | `#1D2430` | 29, 36, 48 | Hover, inputs, chips |
| `--cm-border` | `#2A3340` | 42, 51, 64 | Bordas e divisores |
| `--cm-primary` | `#F5A524` | 245, 165, 36 | Marca / ação principal (âmbar projetor) |
| `--cm-primary-hover` | `#FFB84D` | 255, 184, 77 | Hover da primária |
| `--cm-secondary` | `#5B8DEF` | 91, 141, 239 | Informação secundária, links |
| `--cm-accent` | `#22D3EE` | 34, 211, 238 | CTA do chat, highlights |
| `--cm-success` | `#34D399` | 52, 211, 153 | Confirmação, "match encontrado" |
| `--cm-warning` | `#FBBF24` | 251, 191, 36 | Alerta suave |
| `--cm-danger` | `#F87171` | 248, 113, 113 | Erro |
| `--cm-text` | `#E8ECF2` | 232, 236, 242 | Texto principal |
| `--cm-text-muted` | `#98A2B3` | 152, 162, 179 | Texto secundário |
| `--cm-text-faint` | `#6B7684` | 107, 118, 132 | Legendas, timestamps |

### Contraste (WCAG AA)

| Combinação | Razão | Veredito |
|------------|-------|----------|
| `#E8ECF2` sobre `#0B0E14` | 15.8:1 | AAA |
| `#98A2B3` sobre `#141924` | 6.9:1 | AA (normal) |
| `#6B7684` sobre `#141924` | 3.6:1 | Apenas para elementos não-informativos; texto pequeno usa `--cm-text-muted` (6.9:1) |
| `#0B0E14` sobre `#F5A524` | 9.4:1 | AAA (botão primário) |
| `#0B0E14` sobre `#22D3EE` | 10.1:1 | AAA (CTA chat) |
| `#F87171` sobre `#141924` | 6.1:1 | AA (erro) |

> Nota: `--cm-text-faint` fica em 3.6:1. Para uso realmente AA em texto pequeno, use
> `--cm-text-muted` (6.9:1). Mantivemos o faint apenas para elementos não-informativos.

### Escala Tipográfica

| Token | Tamanho | Peso | Line-height | Uso |
|-------|---------|------|-------------|-----|
| `display` | 40px | 800 | 1.1 | Título hero (mobile) |
| `h1` | 32px | 700 | 1.2 | Título de página |
| `h2` | 24px | 700 | 1.3 | Seções |
| `h3` | 18px | 600 | 1.4 | Título de card |
| `body` | 15px | 400 | 1.6 | Texto corrente |
| `body-strong` | 15px | 600 | 1.6 | Destaque |
| `caption` | 13px | 500 | 1.45 | Ano, notas, metadados |
| `caption-sm` | 11px | 600 | 1.4 | Badge de gênero (uppercase, tracking) |

Família: `Inter` (fallback `system-ui`), números tabulares para notas.

### Espaçamentos e Raios

Escala base 4px: `4, 8, 12, 16, 24, 32, 48, 64`.
Raios: `sm 6px` (chips), `md 10px` (inputs/badges), `lg 16px` (cards), `xl 24px` (modal).
Sombras: `sm` cards em repouso, `lg` modal e drawer.

---

## 2. Componentes

### MovieCard (reutilizado em grid E chat)
- Container: `surface`, raio `lg`, overflow hidden, borda `border`
- Pôster: 2:3, `background: surface-2` com skeleton pulsante durante carga
- Hover: `transform: translateY(-4px)`, sombra `lg`, borda → `primary`
- Corpo: título (h3, 2 linhas com ellipsis), ano + badge de nota, chips de gênero
- Foco de teclado: outline `2px solid accent` com offset 2px
- Variante `compact`: largura 240px, usada dentro do chat

### MovieDetailModal
- Overlay: `rgba(0,0,0,.7)` + `backdrop-filter: blur(4px)`
- Painel: `surface`, raio `xl`, max-width 880px, grid 2 colunas (pôster 280px | conteúdo)
- Trailer: iframe do YouTube com `?rel=0`, lazy, ratio 16:9
- Fecha em: botão X, clique no overlay, tecla `Esc`
- Focus trap + retorno de foco ao elemento disparador

### Chatbot Drawer
- Desktop: 380px à direita, altura total, borda esquerda `border`
- Mobile: bottom sheet 100vw × 78vh, cantos superiores arredondados, drag handle visual
- Mensagens: bot alinhado à esquerda (`surface-2`), usuário à direita (`primary` com texto escuro)
- Cards dentro da mensagem: variante `compact`, com botão "Ver detalhes" que abre o modal principal
- Estado de digitação: 3 pontos animados (stagger 160ms)

### Filtros
- Barra de busca: input com ícone, `surface-2`, `border` no focus
- Chips de gênero: pill, `surface-2` → selecionado `accent` com texto escuro
- Ano/nota: `<input type="number">` e `<input type="range">` com thumb `accent`
- Mobile: busca full-width; filtros colapsam em um `<details>` "Filtros (n)"

---

## 3. Estados (obrigatório em todo componente com dados)

| Estado | Tratamento |
|--------|-----------|
| **Loading** | Skeleton com gradiente animado `--cm-surface-2` ↔ `--cm-surface`; shimmer 1.4s infinito. No chat, 3 bolhas pulsantes. Respeita `prefers-reduced-motion` (skeleton vira sólido) |
| **Erro** | Card inline com ícone, mensagem amigável e botão "Tentar novamente". Nunca mostra stack trace |
| **Vazio** | Ilustração (ícone grande em `text-faint`), mensagem explicativa, ação sugerida ("Limpar filtros") |
| **Sucesso** | Conteúdo + micro-confirmação visual (`success` em elementos newly added) |
| **Offline/IA indisponível** | Fallback pro motor local, com aviso discreto no chat |

Microinterações: `transition: all .2s cubic-bezier(.4,0,.2,1)` em hover/focus.

---

## 4. Wireframes

### Catálogo — Desktop (≥1024px)
```
┌──────────────────────────────────────────────────────────────┐
│ ▣ CineMatch          [ 🔍 Buscar título ou ator…      ]     │
│ [Todos][Ação][Drama][Comédia][Ficção][Terror]                │
│ Ano [____]–[____]   Nota mín. ──────●────── 6.0   (12 结果) │
├──────────────────────────────────────────────────────────────┤
│ ┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐                              │
│ │poster│ │    │ │    │ │    │ │    │      grid 5 colunas        │
│ │título│ │    │ │    │ │    │ │    │      gap 20px              │
│ │8.2  │ │    │ │    │ │    │ │    │      ratio 2:3             │
│ └────┘ └────┘ └────┘ └────┘ └────┘                              │
└──────────────────────────────────────────────────────────────┘
                                              [ 💬 Cinepipo ] ← FAB
```

### Catálogo — Mobile (<768px)
```
┌───────────────────────┐
│ ▣ CineMatch       [☰] │
│ [ 🔍 Buscar…       ] │
│ [Filtros (2)      ▾] │
│ ┌────┐ ┌────┐          │
│ │    │ │    │   2 col  │
│ │    │ │    │          │
│ └────┘ └────┘          │
│ ┌────┐ ┌────┐          │
│ │    │ │    │          │
│ └────┘ └────┘          │
└───────────────────────┘
   [ 💬 ]  ← FAB bottom-right
```

### Modal de Detalhes
```
┌────────────────────────────────────────────┐
│                                    [ ✕ ]  │
│  ┌────────┐  TÍTULO DO FILME               │
│  │ poster │  2019 · Drama · ⭐ 8.2          │
│  │        │  Sinopse completa de duas ou   │
│  └────────┘  três linhas…                  │
│              ────────────────────────      │
│              Duração   136 min              │
│              Direção   fulano beltrano       │
│              Elenco    A, B, C              │
│              ┌──────────────────────┐      │
│              │   ▶ YouTube Trailer  │      │
│              └──────────────────────┘      │
└────────────────────────────────────────────┘
```

### Chatbot (drawer)
```
│╭────────────────────────────╮
││ 🎬 Cinepipo            [×] │  header sticky
││    seu curador de filmes   │
│├────────────────────────────┤
││ [bot] E aí! Tô precisando   │
││       de uma pessoa pra      │
││       assistir hoje...       │
││                            │
││              [user] tô     │
││              estressado,    │
││              quero leve     │
││                            │
││ [bot] Fechado. Vou de      │
││       something cozy.       │
││  ┌────┐ ┌────┐             │
││  │card│ │card│  ← compact  │
││  │ ✓  │ │ ✓  │             │
││  └────┘ └────┘             │
││  [Ver detalhes] [Ver...]    │
├────────────────────────────┤
│ [ Digite sua vibe...      ] │
└────────────────────────────┯
```

## 5. Responsividade

| Breakpoint | Comportamento |
|------------|---------------|
| < 480px | 2 colunas, filtros em `<details>`, chat = bottom sheet 78vh, modal em coluna única com pôster 160px |
| 480–767px | 2–3 colunas, filtros em linha |
| 768–1023px | 3 colunas, drawer do chat 360px |
| ≥ 1024px | 5 colunas, filtros sempre visíveis, chat 380px |

Mobile-first: CSS grid com `repeat(auto-fill, minmax(...))` para o grid de filmes.
