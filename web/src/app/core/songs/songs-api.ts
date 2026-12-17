import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DownloadUrl } from '../media/media';
import { SongCollection, SongDetail, SongInput, SongPage, Timing } from './song';

@Injectable({ providedIn: 'root' })
export class SongsApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/api`;

  /** @param loose only songs in no album */
  search(q: string, collection: string | null, offset: number, limit = 50, loose = false): Observable<SongPage> {
    let params = new HttpParams().set('q', q).set('offset', offset).set('limit', limit).set('loose', loose);
    if (collection) {
      params = params.set('collection', collection);
    }
    return this.http.get<SongPage>(`${this.baseUrl}/songs`, { params });
  }

  get(id: string): Observable<SongDetail> {
    return this.http.get<SongDetail>(`${this.baseUrl}/songs/${id}`);
  }

  collections(): Observable<SongCollection[]> {
    return this.http.get<SongCollection[]>(`${this.baseUrl}/song-collections`);
  }

  update(id: string, input: SongInput): Observable<SongDetail> {
    return this.http.put<SongDetail>(`${this.baseUrl}/songs/${id}`, input);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/songs/${id}`);
  }

  setTiming(id: string, recordingId: string, timing: Partial<Timing>): Observable<SongDetail> {
    return this.http.put<SongDetail>(`${this.baseUrl}/songs/${id}/recordings/${recordingId}/timing`, timing);
  }

  /** A loose song from an uploaded recording (its title is the song's). */
  fromRecording(mediaId: string, title: string): Observable<SongDetail> {
    return this.http.post<SongDetail>(`${this.baseUrl}/songs/from-recording`, { mediaId, title });
  }

  mediaUrl(mediaId: string): Observable<DownloadUrl> {
    return this.http.get<DownloadUrl>(`${this.baseUrl}/media/${mediaId}/download-url`);
  }
}
