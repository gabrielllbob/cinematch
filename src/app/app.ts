import { Component, inject } from '@angular/core';
import { CatalogComponent } from './components/catalog/catalog';
import { BackgroundService } from './services/background.service';

@Component({
  imports: [CatalogComponent],
  selector: 'app-root',
  styleUrl: './app.scss',
  template: '<app-catalog />',
})
export class App {
  // Injetar instancia o serviço; o efeito de fundo é montado no <body>
  // pelo próprio serviço (afterNextRender), fora de <app-root>.
  private readonly background = inject(BackgroundService);
}
