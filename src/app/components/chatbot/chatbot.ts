import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatService } from '../../services/chat.service';
import { Movie } from '../../models';
import { MovieCardComponent } from '../movie-card/movie-card';

@Component({
  selector: 'app-chatbot',
  standalone: true,
  imports: [FormsModule, MovieCardComponent],
  templateUrl: './chatbot.html',
  styleUrl: './chatbot.scss',
})
export class ChatbotComponent {
  readonly chat = inject(ChatService);
  /** Dispara a abertura do modal de detalhes a partir de um card do chat. */
  readonly moviePick = output<Movie>();

  readonly draft = signal('');
  readonly messages = this.chat.messages;
  readonly sending = this.chat.sending;

  private readonly scroller = viewChild<ElementRef<HTMLDivElement>>('scroller');
  private readonly inputBox = viewChild<ElementRef<HTMLTextAreaElement>>('inputBox');

  /** Contador de recomendacoes na conversa, para o badge do FAB. */
  readonly recommendationCount = computed(() =>
    this.messages().reduce((acc, m) => acc + (m.recommendations?.length ?? 0), 0),
  );

  constructor() {
    // Rola para o fim a cada nova mensagem.
    effect(() => {
      this.messages();
      this.sending();
      queueMicrotask(() => {
        const el = this.scroller()?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      });
    });
  }

  submit(): void {
    const text = this.draft().trim();
    if (!text || this.sending()) return;
    this.chat.send(text);
    this.draft.set('');
    queueMicrotask(() => this.inputBox()?.nativeElement.focus());
  }

  onKeydown(event: KeyboardEvent): void {
    // Enter envia; Shift+Enter quebra linha.
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.submit();
    }
  }

  pick(movie: Movie): void {
    this.moviePick.emit(movie);
  }

  whyFor(messageIndex: number, movieId: number): string {
    const rec = this.messages()[messageIndex]?.recommendations?.find(
      (r) => r.movieId === movieId,
    );
    return rec?.why ?? '';
  }

  close(): void {
    this.chat.close();
  }
}
