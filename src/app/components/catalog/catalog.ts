import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged, switchMap, of, catchError } from 'rxjs';
import { LoadState, Movie, MovieFilters, SortOption } from '../../models';
import { MovieService } from '../../services/movie.service';
import { ChatService } from '../../services/chat.service';
import { MovieCardComponent } from '../movie-card/movie-card';
import { MovieDetailModalComponent } from '../movie-detail-modal/movie-detail-modal';
import { ChatbotComponent } from '../chatbot/chatbot';

const DEBOUNCE_MS = 320;

@Component({
  selector: 'app-catalog',
  standalone: true,
  imports: [
    FormsModule,
    MovieCardComponent,
    MovieDetailModalComponent,
    ChatbotComponent,
  ],
  templateUrl: './catalog.html',
  styleUrl: './catalog.scss',
})
export class CatalogComponent {
  private readonly movies = inject(MovieService);
  readonly chat = inject(ChatService);

  readonly query = signal('');
  readonly genres = signal<string[]>([]);

  readonly genre = signal<string | null>(null);
  readonly yearFrom = signal<number | null>(null);
  readonly yearTo = signal<number | null>(null);
  readonly minRating = signal<number | null>(null);

  // Paginacao e ordenacao
  readonly page = signal(1);
  readonly sort = signal('popular');
  readonly totalPages = signal(1);
  readonly total = signal(0);
  readonly sorts = signal<SortOption[]>([
    { key: 'popular', label: 'Popularidade' },
    { key: 'rating', label: 'Nota' },
    { key: 'newest', label: 'Ano (mais novo primeiro)' },
    { key: 'oldest', label: 'Ano (mais antigo primeiro)' },
  ]);

  readonly canPrev = computed(() => this.page() > 1);
  readonly canNext = computed(() => this.page() < this.totalPages());

  readonly results = signal<Movie[]>([]);
  readonly state = signal<LoadState>('idle');
  readonly errorMessage = signal('');
  readonly filtersOpen = signal(false);

  readonly selected = signal<Movie | null>(null);
  readonly chatOpen = signal(false);

  private readonly search$ = new Subject<string>();
  private lastQuery = '';

  readonly activeFilterCount = computed(
    () =>
      [this.genre(), this.yearFrom(), this.yearTo(), this.minRating()].filter(
        (v) => v !== null && v !== '',
      ).length,
  );

  readonly hasResults = computed(() => this.results().length > 0);
  readonly isLoading = computed(() => this.state() === 'loading');

  constructor() {
    // Busca com debounce: cada tecla nao vira uma requisicao.
    this.search$
      .pipe(
        debounceTime(DEBOUNCE_MS),
        distinctUntilChanged(),
        switchMap((q) => (q ? this.movies.search(q) : of({ results: [], total: 0, source: '' }))),
      )
      .subscribe({
        next: (res) => {
          // Resultado da busca tem precedencia enquanto o usuario digita.
          if (this.query().trim()) {
            this.results.set(res.results);
            this.state.set('success');
          }
        },
        error: () => {
          if (this.query().trim()) {
            this.results.set([]);
            this.state.set('error');
            this.errorMessage.set('Nao consegui buscar agora.');
          }
        },
      });

    this.loadGenres();
    this.loadSorts();
    this.reload();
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

  /** Recarrega a lista aplicando todos os filtros ativos. */
  reload(): void {
    const term = this.query().trim();

    if (term) {
      // Ha texto: a busca por titulo/ator tem precedencia sobre os filtros.
      this.movies.search(term).subscribe({
        next: (res) => {
          this.results.set(res.results);
          this.state.set('success');
        },
        error: () => {
          this.results.set([]);
          this.state.set('error');
          this.errorMessage.set('Nao consegui carregar o catalogo. O backend ta rodando?');
        },
      });
      return;
    }

    const filters: MovieFilters = {
      genre: this.genre(),
      yearFrom: this.yearFrom(),
      yearTo: this.yearTo(),
      minRating: this.minRating(),
      page: this.page(),
      sort: this.sort(),
    };

    this.state.set('loading');
    this.movies.list(filters).subscribe({
      next: (res) => {
        this.results.set(res.results);
        // Busca em texto nao tem paginacao: a resposta traz so results/total/source.
        // Guarding evita totalPages/NaN na barra de paginacao.
        this.totalPages.set(res.totalPages ?? 1);
        this.total.set(res.total ?? res.results.length);
        // Se o filtro reduziu o acervo, a pagina atual pode ter ficado fora
        // do intervalo: volta para a ultima pagina valida.
        if (res.page && res.page !== this.page()) {
          this.page.set(res.page);
          return;
        }
        this.state.set('success');
      },
      error: () => {
        this.results.set([]);
        this.state.set('error');
        this.errorMessage.set('Nao consegui carregar o catalogo. O backend ta rodando em :3000?');
      },
    });
  }

  /** Vai para uma pagina especifica. */
  goToPage(target: number): void {
    const next = Math.min(Math.max(1, target), this.totalPages());
    if (next === this.page()) return;
    this.page.set(next);
    this.reload();
    this.scrollToTop();
  }

  nextPage(): void {
    if (this.canNext()) this.goToPage(this.page() + 1);
  }

  prevPage(): void {
    if (this.canPrev()) this.goToPage(this.page() - 1);
  }

  /** Trocar a ordenacao reinicia na pagina 1: os indices mudam totalmente. */
  setSort(value: string): void {
    if (value === this.sort()) return;
    this.sort.set(value);
    this.page.set(1);
    this.reload();
    this.scrollToTop();
  }

  /** Ao filtrar, sempre voltar para o inicio — nao faz sentido ver a pagina 7
   * de um filtro novo que talvez nem tenha 7 paginas. */
  private resetToFirstPage(): void {
    if (this.page() === 1) {
      this.reload();
      return;
    }
    this.page.set(1);
    this.reload();
    this.scrollToTop();
  }

  private scrollToTop(): void {
    queueMicrotask(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  onQueryChange(value: string): void {
    this.query.set(value);
    this.lastQuery = value.trim();
    this.search$.next(value);

    // Busca em texto nao usa paginacao: o resultado cabe numa tela só.
    this.page.set(1);
    // Texto limpo volta para o catalogo filtrado.
    if (!value.trim()) {
      this.state.set('loading');
      this.reload();
    } else {
      this.state.set('loading');
    }
  }

  toggleGenre(g: string): void {
    this.genre.update((cur) => (cur === g ? null : g));
    this.resetToFirstPage();
  }

  setYearFrom(value: string): void {
    this.yearFrom.set(value ? Number(value) : null);
    this.resetToFirstPage();
  }

  setYearTo(value: string): void {
    this.yearTo.set(value ? Number(value) : null);
    this.resetToFirstPage();
  }

  setMinRating(value: string): void {
    this.minRating.set(value ? Number(value) : null);
    this.resetToFirstPage();
  }

  clearFilters(): void {
    this.genre.set(null);
    this.yearFrom.set(null);
    this.yearTo.set(null);
    this.minRating.set(null);
    this.query.set('');
    this.page.set(1);
    this.reload();
    this.scrollToTop();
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
