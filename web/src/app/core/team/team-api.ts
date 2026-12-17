import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Role } from '../auth/current-user';

/** A person who can sign in. `role` null: signs in but sees nothing. */
export interface Member {
  id: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  enabled: boolean;
  role: Role | null;
  createdAt: string | null;
}

export interface NewMember {
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  /** Temporary: changed at the first sign-in. */
  password: string;
}

export interface MemberChange {
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  enabled: boolean;
}

/** The team (administrators only): people, their role and sign-in. */
@Injectable({ providedIn: 'root' })
export class TeamApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/api/team/members`;

  list(): Observable<Member[]> {
    return this.http.get<Member[]>(this.baseUrl);
  }

  create(member: NewMember): Observable<Member> {
    return this.http.post<Member>(this.baseUrl, member);
  }

  update(id: string, change: MemberChange): Observable<Member> {
    return this.http.put<Member>(`${this.baseUrl}/${id}`, change);
  }

  setPassword(id: string, password: string, temporary: boolean): Observable<void> {
    return this.http.put<void>(`${this.baseUrl}/${id}/password`, { password, temporary });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}

export function memberName(m: Member): string {
  return [m.firstName, m.lastName].filter((s) => !!s?.trim()).join(' ') || m.username;
}
