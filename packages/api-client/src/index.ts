import type {
  ITracker,
  IPriceSnapshot,
  ISearchResultItem,
  SearchSessionStatus,
} from "@price-tracker/shared";

export interface CreateTrackerInput {
  url: string;
  targetPrice: number;
}

export interface SearchSessionResponse {
  _id: string;
  query: string;
  status: SearchSessionStatus;
  results: ISearchResultItem[];
  createdAt: string;
}

export class PriceTrackerApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    // Strip trailing slash if present so URLs never have double slashes "//"
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  private async request<T>(path: string, options?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options?.headers || {}),
      }, 
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      throw new Error(
        `API Error ${response.status} on ${path}: ${errorBody || response.statusText}`,
      );
    }

    return response.json() as Promise<T>;
  }

  // Group 1: Trackers Endpoints
  readonly trackers = {
    getAll: (): Promise<ITracker[]> => this.request<ITracker[]>("/trackers"),

    getOne: (id: string): Promise<ITracker> =>
      this.request<ITracker>(`/trackers/${id}`),

    create: (input: CreateTrackerInput): Promise<ITracker> =>
      this.request<ITracker>("/trackers", {
        method: "POST",
        body: JSON.stringify(input),
      }),

    triggerCheck: (
      id: string,
    ): Promise<{ queued: boolean; trackerId: string }> =>
      this.request<{ queued: boolean; trackerId: string }>(
        `/trackers/${id}/check`,
        { method: "POST" },
      ),

    getHistory: (id: string): Promise<IPriceSnapshot[]> =>
      this.request<IPriceSnapshot[]>(`/trackers/${id}/history`),

    remove: (id: string): Promise<{ success: boolean }> =>
      this.request<{ success: boolean }>(`/trackers/${id}`, {
        method: "DELETE",
      }),
  };

  // Group 2: Search Aggregator Endpoints
  readonly search = {
    initiate: (query: string): Promise<{ sessionId: string }> =>
      this.request<{ sessionId: string }>("/search", {
        method: "POST",
        body: JSON.stringify({ query }),
      }),

    getSession: (sessionId: string): Promise<SearchSessionResponse> =>
      this.request<SearchSessionResponse>(`/search/${sessionId}`),
  };
}
