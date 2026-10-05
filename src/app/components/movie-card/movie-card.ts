import { Component, computed, input, output } from '@angular/core';
import { Movie } from '../../models';

/**
 * Card reutilizado no catalogo e dentro do chat.
 * `compact` reduz a largura para caber no fluxo da conversa.
 */
@Component({
  selector: 'app-movie-card',
  standalone: true,
  template: `
    <article
      class="card"
      [class.card--compact]="compact()"
      (click)="select.emit(movie())"
      (keydown.enter)="select.emit(movie())"
      (keydown.space)="select.emit(movie()); $event.preventDefault()"
      tabindex="0"
      role="button"
      [attr.aria-label]="'Ver detalhes de ' + movie().title"
    >
      <div class="poster">
        @if (posterUrl()) {
          <img [src]="posterUrl()" [alt]="movie().title" loading="lazy" />
        } @else {
          <!-- Capa procedural: no modo demo nao ha poster_path do TMDB.
               Deriva uma arte unica por filme a partir do id e do genero,
               mantendo a paleta do design system. -->
          <div
            class="poster__generated"
            [style.--hue]="hue()"
            [style.--hue2]="hue2()"
            aria-hidden="true"
          >
            <span class="poster__initials">{{ initials() }}</span>
            <span class="poster__year">{{ movie().year }}</span>
          </div>
        }
        @if (movie().rating) {
          <span class="rating" [class.rating--high]="movie().rating! >= 8">
            {{ movie().rating!.toFixed(1) }}
          </span>
        }
      </div>

      <div class="body">
        <h3 class="title" [title]="movie().title">{{ movie().title }}</h3>
        <p class="meta">
          @if (movie().year) {
            <span>{{ movie().year }}</span>
          }
          @if (movie().runtime) {
            <span class="dot" aria-hidden="true">·</span>
            <span>{{ movie().runtime }} min</span>
          }
        </p>
        @if (!compact() && genreChips().length) {
          <ul class="genres">
            @for (g of genreChips(); track g) {
              <li class="chip" [title]="genreOverflow() ? 'Também: ' + genreOverflow().join(', ') : null">
                {{ g }}
              </li>
            }
            @if (genreOverflow().length) {
              <li class="chip chip--more" [attr.title]="genreOverflow().join(', ')">
                +{{ genreOverflow().length }}
              </li>
            }
          </ul>
        }
      </div>
    </article>
  `,
  styleUrl: './movie-card.scss',
})
export class MovieCardComponent {
  readonly movie = input.required<Movie>();
  readonly compact = input(false);
  readonly select = output<Movie>();

  /** Sem chave TMDB o catalogo demo nao tem poster: geramos um fallback tipografico. */
  readonly posterUrl = computed(() => {
    const m = this.movie();
    if (m.poster) return m.poster;
    if (m.poster_path) return `https://image.tmdb.org/t/p/w500${m.poster_path}`;
    return null;
  });

  readonly initials = computed(() => {
    const words = this.movie().title.split(/\s+/).filter(Boolean);
    return words
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  });

  readonly genreChips = computed(() => this.movie().genres.slice(0, 3));

  /**
   * Generos que nao cabem nos 3 chips. Sem isso, um filme de Terror com
   * Terror em 4o lugar (ex.: Coraline, [Animacao, Familia, Fantasia, Terror])
   * aparenta nao ser de Terror quando o filtro esta ativo.
   */
  readonly genreOverflow = computed(() => this.movie().genres.slice(3));

  /**
   * Matiz base estavel por filme: mesma combinacao de id+genero sempre gera
   * a mesma cor, entao a "capa" nao muda entre recarregamentos.
   */
  readonly hue = computed(() => {
    const m = this.movie();
    let h = 0;
    const seed = `${m.id}:${m.genres[0] ?? ''}`;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360;
    return h;
  });

  /** Segunda matiz, deslocada para dar profundidade ao gradiente. */
  readonly hue2 = computed(() => (this.hue() + 40) % 360);
}
