export interface Movie {
  id: number;
  title: string;
  original_title: string;
  year: number | null;
  rating: number | null;
  runtime: number | null;
  genres: string[];
  director: string | null;
  cast: string[];
  overview: string;
  poster_path: string | null;
  poster: string | null;
  backdrop_path: string | null;
  backdrop: string | null;
  trailer: string | null;
}

export interface MovieListResponse {
  results: Movie[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
  sort: string;
  source: string;
}

export interface SortOption {
  key: string;
  label: string;
}

export interface ChatRecommendation {
  movieId: number;
  why: string;
  movie?: Movie;
}

export interface ChatResponse {
  message: string;
  recommendations: ChatRecommendation[];
  provider?: string;
  degraded?: boolean;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'bot';
  content: string;
  recommendations?: ChatRecommendation[];
  /** Filmes resolvidos via MovieService para render dos cards no chat. */
  movies?: Movie[];
  degraded?: boolean;
  error?: boolean;
}

export interface MovieFilters {
  genre: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  minRating: number | null;
  page: number;
  sort: string;
}

export type LoadState = 'idle' | 'loading' | 'success' | 'error';
