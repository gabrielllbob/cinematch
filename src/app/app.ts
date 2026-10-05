import { Component } from '@angular/core';
import { CatalogComponent } from './components/catalog/catalog';

@Component({
  imports: [CatalogComponent],
  selector: 'app-root',
  styleUrl: './app.scss',
  template: '<app-catalog />',
})
export class App {}
