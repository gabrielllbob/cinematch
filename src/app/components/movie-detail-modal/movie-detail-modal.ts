import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { LoadState, Movie } from '../../models';
import { MovieService } from '../../services/movie.service';

@Component({
  selector: 'app-movie-detail-modal',
  standalone: true,
  templateUrl: './movie-detail-modal.html',
  styleUrl: './movie-detail-modal.scss',
})
export class MovieDetailModalComponent {
  private readonly movies = inject(MovieService);
  private readonly sanitizer = inject(DomSanitizer);

  /** null = modal fechado. */
  readonly movie = input<Movie | null>(null);
  readonly closed = output<void>();

  readonly detail = signal<Movie | null>(null);
  readonly state = signal<LoadState>('idle');
  readonly showTrailer = signal(false);

  private readonly keyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.movie()) {
      e.preventDefault();
      this.close();
    }
  };

  constructor() {
    document.addEventListener('keydown', this.keyHandler);
    // Carrega os detalhes completos assim que o modal recebe um filme.
    effect(() => {
      const m = this.movie();
      if (!m) {
        this.detail.set(null);
        this.state.set('idle');
        this.showTrailer.set(false);
        return;
      }
      this.detail.set(m); // mostra o que ja veio do card enquanto busca o resto
      this.state.set('loading');
      this.movies.detail(m.id).subscribe({
        next: (full) => {
          this.detail.set(full);
          this.state.set('success');
        },
        error: () => {
          this.detail.set(m);
          this.state.set('error');
        },
      });
    });
  }

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.keyHandler);
  }

  close(): void {
    this.closed.emit();
  }

  onOverlay(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.close();
  }

  toggleTrailer(): void {
    this.showTrailer.update((v) => !v);
  }

  /** Poster do TMDB quando existir; senao, iniciais tipograficas. */
  posterUrl(): string | null {
    const d = this.detail();
    if (!d) return null;
    if (d.poster) return d.poster;
    if (d.poster_path) return `https://image.tmdb.org/t/p/w500${d.poster_path}`;
    return null;
  }

  initials(): string {
    const d = this.detail();
    if (!d) return '';
    return d.title
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }

  /**
   * Angular bloqueia [src] dinamico em iframe (NG0904) por seguranca. Aqui
   * liberamos explicitamente — mas so para URLs do YouTube, construidas a
   * partir do id do trailer, nunca de entrada livre do usuario.
   */
  readonly trailerUrl = computed<SafeResourceUrl | null>(() => {
    const d = this.detail();
    if (!d || !d.trailer) return null;
    // Somente o formato de id do YouTube (11 chars, alfanumerico/guia).
    if (!/^[A-Za-z0-9_-]{11}$/.test(d.trailer)) return null;
    const url = `https://www.youtube.com/embed/${d.trailer}?rel=0&modestbranding=1`;
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  });

  /** O catalogo demo nao tem trailer de todo filme; nesse caso abrimos a busca. */
  readonly hasTrailer = computed(() => this.trailerUrl() !== null);

  searchTrailer(): void {
    const d = this.detail();
    if (!d) return;
    window.open(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(
        `${d.title} trailer`,
      )}`,
      '_blank',
      'noopener',
    );
  }
}
