import {
  Component,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { LoadState, Movie, MovieFilters, SortOption } from '../../models';
import { MovieService } from '../../services/movie.service';
import { ChatService } from '../../services/chat.service';
import { MovieCardComponent } from '../movie-card/movie-card';
import { MovieDetailModalComponent } from '../movie-detail-modal/movie-detail-modal';
import { ChatbotComponent } from '../chatbot/chatbot';
import { GlowCursorDirective } from '../../directives/glow-cursor.directive';
import { RippleDistortionDirective } from '../../directives/ripple-distortion.directive';

const DEBOUNCE_MS = 320;
/** Margem antecipada para carregar a proxima pagina antes do fim da tela. */
const LOAD_MARGIN_PX = '600px';

@Component({
  selector: 'app-catalog',
  standalone: true,
  imports: [
    FormsModule,
    MovieCardComponent,
    MovieDetailModalComponent,
    ChatbotComponent,
    GlowCursorDirective,
    RippleDistortionDirective,
  ],
  templateUrl: './catalog.html',
  styleUrl: './catalog.scss',
})
export class CatalogComponent implements OnDestroy {
  private readonly movies = inject(MovieService);
  readonly chat = inject(ChatService);

  readonly query = signal('');
  readonly genres = signal<string[]>([]);

  readonly genre = signal<string | null>(null);
  readonly yearFrom = signal<number | null>(null);
  readonly yearTo = signal<number | null>(null);
  readonly minRating = signal<number | null>(null);
  readonly sort = signal('popular');
  readonly sorts = signal<SortOption[]>([
    { key: 'popular', label: 'Popularidade' },
    { key: 'rating', label: 'Nota' },
    { key: 'newest', label: 'Ano (mais novo primeiro)' },
    { key: 'oldest', label: 'Ano (mais antigo primeiro)' },
  ]);

  readonly results = signal<Movie[]>([]);
  readonly state = signal<LoadState>('idle');
  readonly errorMessage = signal('');
  readonly filtersOpen = signal(false);

  readonly selected = signal<Movie | null>(null);
  readonly chatOpen = signal(false);

  readonly total = signal(0);
  /** Carregando uma pagina adicional (acrescenta ao feed, nao reseta). */
  readonly loadingMore = signal(false);

  /** Feed infinito: qual pagina buscar e se ainda ha acervo. */
  private nextPage = 1;
  private exhausted = false;
  private busy = false;
  /** Descarta respostas obsoletas: rolar rapido pode misturar paginas. */
  private requestId = 0;

  private readonly search$ = new Subject<string>();
  private readonly sentinel = viewChild<ElementRef<HTMLDivElement>>('sentinel');
  private observer: IntersectionObserver | null = null;

  readonly activeFilterCount = computed(
    () =>
      [this.genre(), this.yearFrom(), this.yearTo(), this.minRating()].filter(
        (v) => v !== null && v !== '',
      ).length,
  );

  readonly hasResults = computed(() => this.results().length > 0);
  readonly isLoading = computed(() => this.state() === 'loading');
  /** Busca textual ativa: sem feed infinito, o resultado cabe numa tela. */
  readonly isSearching = computed(() => this.query().trim().length > 0);
  /** O acervo acabou — todos os resultados já estão na tela. */
  readonly feedEnded = computed(
    () => this.state() === 'success' && this.exhaustedFlag() && this.results().length > 0,
  );
  /** Espelho de `exhausted` para o template (que não enxerga campo privado). */
  private readonly exhaustedFlag = signal(false);

  constructor() {
    // Busca com debounce: cada tecla nao vira uma requisicao.
    this.search$
      .pipe(debounceTime(DEBOUNCE_MS), distinctUntilChanged())
      .subscribe((q) => {
        if (q.trim()) this.fetchSearch(q.trim());
        else this.resetFeed();
      });

    this.loadGenres();
    this.loadSorts();
    this.resetFeed();

    // O sentinela so entra no DOM depois que os primeiros cards chegam da
    // API, entao nao basta um afterNextRender: esperamos o elemento existir.
    void this.watchForSentinel();
  }

  /**
   * Liga o IntersectionObserver no sentinela. Chamado de novo a cada carga,
   * porque o template recria o elemento quando o estado muda.
   */
  private observeSentinel(): void {
    const el = this.sentinel()?.nativeElement;
    if (!el) return;
    this.observer?.disconnect();
    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) this.loadMore();
      },
      { rootMargin: LOAD_MARGIN_PX },
    );
    this.observer.observe(el);
  }

  /**
   * O sentinela so existe no DOM depois que hasResults() vira true, o que
   * acontece uma renderizacao APOS a chamada da API. afterNextRender roda
   * cedo demais. Aqui esperamos o elemento aparecer de fato.
   */
  private async watchForSentinel(tries = 40): Promise<void> {
    for (let i = 0; i < tries; i++) {
      const el = this.sentinel()?.nativeElement;
      if (el) {
        this.observeSentinel();
        return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  loadSorts(): void {
    this.movies.sorts().subscribe({
      next: (res) => {
        if (res.sorts?.length) this.sorts.set(res.sorts);
        if (res.default) this.sort.set(res.default);
      },
      error: () => {
        /* mantem a lista padrao do signal */
      },
    });
  }

  loadGenres(): void {
    this.movies.genres().subscribe({
      next: (res) => this.genres.set(res.genres),
      error: () => this.genres.set([]),
    });
  }

  /** Reinicia o feed e busca a primeira pagina. */
  resetFeed(): void {
    this.nextPage = 1;
    this.exhausted = false;
    this.exhaustedFlag.set(false);
    this.busy = false;
    this.loadingMore.set(false);
    this.state.set('loading');
    this.fetchPage(1, true);
  }

  private currentFilters(page: number): MovieFilters {
    return {
      genre: this.genre(),
      yearFrom: this.yearFrom(),
      yearTo: this.yearTo(),
      minRating: this.minRating(),
      page,
      sort: this.sort(),
    };
  }

  /**
   * Busca uma pagina. `replace` troca a lista; sem ele, anexa (feed).
   * O requestId descarta respostas de requisicoes antigas, senao rolar
   * rapido poderia misturar paginas fora de ordem.
   */
  private fetchPage(page: number, replace: boolean): void {
    const id = ++this.requestId;
    this.busy = true;

    this.movies.list(this.currentFilters(page)).subscribe({
      next: (res) => {
        if (id !== this.requestId) return;
        if (replace) {
          this.results.set(res.results);
          this.state.set('success');
        } else {
          // O TMDB pode repetir um id entre paginas: o ranking de
          // popularidade muda enquanto a gente pagina, e o mesmo filme acaba
          // cabendo em duas. Deduplica antes de anexar, senao o card aparece
          // duas vezes no feed.
          const known = new Set(this.results().map((m) => m.id));
          const fresh = res.results.filter((m) => !known.has(m.id));
          this.results.update((prev) => [...prev, ...fresh]);
        }
        this.total.set(res.total ?? res.results.length);
        this.nextPage = page + 1;
        // O TMDB corta em 500 paginas; alem disso nao ha o que buscar.
        const maxPages = res.totalPages ?? 1;
        this.exhausted = res.results.length === 0 || page >= maxPages;
        this.exhaustedFlag.set(this.exhausted);
        this.busy = false;
        this.loadingMore.set(false);
        // Reanexa o observer em AMBOS os casos. Tanto anexar quanto
        // substituir recriam o elemento do sentinela (@if hasResults), e o
        // observer preso ao elemento velho nunca dispara de novo — o feed
        // travava na pagina 1 depois de aplicar qualquer filtro.
        void this.watchForSentinel();
      },
      error: () => {
        if (id !== this.requestId) return;
        this.busy = false;
        this.loadingMore.set(false);
        if (replace) {
          this.results.set([]);
          this.state.set('error');
          this.errorMessage.set('Nao consegui carregar o catalogo. O backend ta rodando em :3000?');
        } else {
          this.exhausted = true; // erro pontual nao deve travar o scroll
          this.exhaustedFlag.set(true);
        }
      },
    });
  }

  /** Chamado pelo sentinela quando ele entra na viewport. */
  loadMore(): void {
    if (this.busy || this.exhausted || this.isSearching()) return;
    if (this.state() !== 'success') return;
    this.busy = true;
    this.loadingMore.set(true);
    this.fetchPage(this.nextPage, false);
  }

  private fetchSearch(term: string): void {
    const id = ++this.requestId;
    this.exhausted = true; // busca textual nao pagina
    this.exhaustedFlag.set(true);
    this.state.set('loading');
    this.movies.search(term).subscribe({
      next: (res) => {
        if (id !== this.requestId) return;
        this.results.set(res.results);
        this.total.set(res.total ?? res.results.length);
        this.state.set('success');
      },
      error: () => {
        if (id !== this.requestId) return;
        this.results.set([]);
        this.state.set('error');
        this.errorMessage.set('Nao consegui buscar agora. Tente de novo.');
      },
    });
  }

  onQueryChange(value: string): void {
    this.query.set(value);
    this.search$.next(value);
  }

  toggleGenre(g: string): void {
    this.genre.update((cur) => (cur === g ? null : g));
    this.resetFeed();
  }

  setYearFrom(value: string): void {
    this.yearFrom.set(value ? Number(value) : null);
    this.resetFeed();
  }

  setYearTo(value: string): void {
    this.yearTo.set(value ? Number(value) : null);
    this.resetFeed();
  }

  setMinRating(value: string): void {
    this.minRating.set(value ? Number(value) : null);
    this.resetFeed();
  }

  setSort(value: string): void {
    if (value === this.sort()) return;
    this.sort.set(value);
    this.resetFeed();
  }

  clearFilters(): void {
    this.genre.set(null);
    this.yearFrom.set(null);
    this.yearTo.set(null);
    this.minRating.set(null);
    this.query.set('');
    this.resetFeed();
  }

  openDetails(movie: Movie): void {
    this.selected.set(movie);
  }

  closeDetails(): void {
    this.selected.set(null);
  }

  toggleChat(): void {
    this.chat.toggle();
    this.chatOpen.set(this.chat.open());
  }
}
