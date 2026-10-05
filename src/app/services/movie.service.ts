import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Movie, MovieFilters, MovieListResponse, SortOption } from '../models';

const API = 'http://localhost:3000/api';

/**
 * Responsavel por todas as chamadas de catalogo. A UI nunca conhece a API key:
 * o backend e o unico que fala com o TMDB.
 */
@Injectable({ providedIn: 'root' })
export class MovieService {
  private readonly http = inject(HttpClient);

  list(filters: MovieFilters): Observable<MovieListResponse> {
    let params = new HttpParams();
    if (filters.genre) params = params.set('genre', filters.genre);
    if (filters.yearFrom) params = params.set('yearFrom', filters.yearFrom);
    if (filters.yearTo) params = params.set('yearTo', filters.yearTo);
    if (filters.minRating) params = params.set('minRating', filters.minRating);
    if (filters.page > 1) params = params.set('page', filters.page);
    params = params.set('sort', filters.sort);
    return this.http.get<MovieListResponse>(`${API}/movies`, { params });
  }

  sorts(): Observable<{ sorts: SortOption[]; default: string }> {
    return this.http.get<{ sorts: SortOption[]; default: string }>(`${API}/sorts`);
  }

  search(query: string): Observable<MovieListResponse> {
    const params = new HttpParams().set('q', query);
    return this.http.get<MovieListResponse>(`${API}/movies/search`, { params });
  }

  detail(id: number): Observable<Movie> {
    return this.http.get<Movie>(`${API}/movies/${id}`);
  }

  genres(): Observable<{ genres: string[] }> {
    return this.http.get<{ genres: string[] }>(`${API}/genres`);
  }
}
