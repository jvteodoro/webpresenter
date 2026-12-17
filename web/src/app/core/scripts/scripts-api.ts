import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DocNode, Script } from './script';

@Injectable({ providedIn: 'root' })
export class ScriptsApi {
  private readonly http = inject(HttpClient);

  get(eventId: string): Observable<Script> {
    return this.http.get<Script>(this.url(eventId));
  }

  /** @param version the version this one replaces (null: the first) */
  save(eventId: string, content: DocNode, version: number | null): Observable<Script> {
    return this.http.put<Script>(this.url(eventId), { content, version });
  }

  private url(eventId: string): string {
    return `${environment.apiUrl}/api/events/${eventId}/script`;
  }
}
