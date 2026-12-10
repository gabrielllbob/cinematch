import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ChatMessage, ChatRecommendation, ChatResponse, Movie } from '../models';
import { MovieService } from './movie.service';

const API = '/api';

interface BotPayload {
  role: 'user' | 'bot';
  content: string;
  movieIds?: number[];
}

/**
 * Estado do chat por Signals. O historico vive enquanto a sessao durar
 * (nao ha persistencia nem login nesta versao).
 */
@Injectable({ providedIn: 'root' })
export class ChatService {
  private readonly http = inject(HttpClient);
  private readonly movies = inject(MovieService);

  private nextId = 1;

  readonly open = signal(false);
  readonly messages = signal<ChatMessage[]>([]);
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);

  readonly hasMessages = computed(() => this.messages().length > 0);

  /** Historico no formato da API, limitado a 12 turnos. */
  private historyForApi(): BotPayload[] {
    return this.messages()
      .slice(-12)
      .map((m) => ({
        role: m.role,
        content: m.content,
        // ids ja mostrados: o backend evita repetir cards em "mostre mais".
        ...(m.recommendations?.length ? { movieIds: m.recommendations.map((r) => r.movieId) } : {}),
      }));
  }

  /** Carrega a saudacao inicial sem gastar chamada de IA. */
  greet(): void {
    if (this.messages().length > 0) return;
    this.messages.set([
      {
        id: this.nextId++,
        role: 'bot',
        content:
          'Eai! Sou o Cinepipo, seu curador de filmes. Me conta: como foi seu dia, ' +
          'o que voce ta precisando agora? Pode ser uma vibe, um sentimento, ate o tempo que voce tem.',
      },
    ]);
  }

  toggle(): void {
    this.open.update((v) => !v);
    if (this.open()) this.greet();
  }

  close(): void {
    this.open.set(false);
  }

  clear(): void {
    this.messages.set([]);
    this.error.set(null);
  }

  send(text: string): void {
    const content = text.trim();
    if (!content || this.sending()) return;

    this.messages.update((msgs) => [
      ...msgs,
      { id: this.nextId++, role: 'user', content },
    ]);
    this.sending.set(true);
    this.error.set(null);

    this.http
      .post<ChatResponse>(`${API}/chat`, {
        message: content,
        history: this.historyForApi(),
      })
      .subscribe({
        next: (res) => {
          this.sending.set(false);
          void this.appendBotMessage(res);
        },
        error: () => {
          this.sending.set(false);
          this.error.set('Nao consegui falar com o curador agora. Tenta de novo em instantes.');
          this.messages.update((msgs) => [
            ...msgs,
            {
              id: this.nextId++,
              role: 'bot',
              content: 'Putz, deu ruim do meu lado. Tenta mandar de novo?',
              error: true,
            },
          ]);
        },
      });
  }

  /**
   * Resolve os filmes recomendados antes de renderizar, para que o card no
   * chat mostre poster, nota e genero — igual ao card do catalogo.
   */
  private async appendBotMessage(res: ChatResponse): Promise<void> {
    const recs: ChatRecommendation[] = res.recommendations ?? [];
    let resolved: Movie[] = [];

    if (recs.length > 0) {
      try {
        const detail$ = recs.map((r) =>
          this.movies.detail(r.movieId).pipe(
            catchError(() => of(null)),
          ),
        );
        const responses = await new Promise<Movie[]>((resolve) => {
          forkJoin(detail$).subscribe((list) => resolve(list.filter(Boolean) as Movie[]));
        });
        resolved = responses;
      } catch {
        resolved = [];
      }
    }

    this.messages.update((msgs) => [
      ...msgs,
      {
        id: this.nextId++,
        role: 'bot',
        content: res.message,
        recommendations: recs,
        movies: resolved,
        degraded: res.degraded,
      },
    ]);
  }

  /** Link de trailer: o YouTube aceita deep link direto para busca. */
  trailerUrl(movie: Movie): string {
    if (movie.trailer) {
      return `https://www.youtube.com/embed/${movie.trailer}?rel=0&modestbranding=1`;
    }
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(
      `${movie.title} trailer`,
    )}`;
  }
}
