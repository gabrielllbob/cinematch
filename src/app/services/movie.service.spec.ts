import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MovieService } from './movie.service';

describe('MovieService', () => {
  let service: MovieService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(MovieService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('preserva filtros e paginação em URL relativa', () => {
    service.list({ page: 2, sort: 'popular', genre: 'Drama', minRating: 8, yearFrom: 0, yearTo: 0 }).subscribe();
    const req = http.expectOne(r => r.url === '/api/movies');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('genre')).toBe('Drama');
    expect(req.request.params.get('minRating')).toBe('8');
    expect(req.request.params.get('page')).toBe('2');
    req.flush({ movies: [] });
  });

  it('mantém a consulta como parâmetro, sem concatenar texto na URL', () => {
    service.search('ação & drama').subscribe();
    const req = http.expectOne(r => r.url === '/api/movies/search');
    expect(req.request.params.get('q')).toBe('ação & drama');
    req.flush({ movies: [] });
  });
});