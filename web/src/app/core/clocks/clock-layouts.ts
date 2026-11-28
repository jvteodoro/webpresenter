import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Where a clock sits on a background image, as fractions of the screen (top-left corner), and its look. */
export interface ClockLayout {
  x: number;
  y: number;
  /** Width of the clock block, fraction of the screen's width. */
  width: number;
  /** Height of the digits, fraction of the screen's height. */
  size: number;
  /** #rrggbb */
  color: string;
  showDate: boolean;
  /** False for the defaults shown before a layout is saved for the image. */
  saved: boolean;
}

@Injectable({ providedIn: 'root' })
export class ClockLayoutsApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/api/clock-layouts`;

  get(mediaId: string): Observable<ClockLayout> {
    return this.http.get<ClockLayout>(`${this.baseUrl}/${mediaId}`);
  }

  save(mediaId: string, layout: ClockLayout): Observable<ClockLayout> {
    return this.http.put<ClockLayout>(`${this.baseUrl}/${mediaId}`, layout);
  }
}
