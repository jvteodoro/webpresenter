import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { filter, switchMap } from 'rxjs';
import { ROLE_DESCRIPTIONS } from '../../core/auth/access';
import { CurrentUser, ROLE_LABELS, Role } from '../../core/auth/current-user';
import { Member, TeamApi, memberName } from '../../core/team/team-api';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/dialogs/confirm-dialog';
import { MemberDialog, MemberDialogData } from './member-dialog';
import { PasswordDialog } from './password-dialog';

const ROLE_ORDER: (Role | null)[] = ['ADMIN', 'AV_TECHNICIAN', 'WORSHIP_LEADER', 'MUSICIAN', null];
const ROLE_ICONS: Record<Role, string> = {
  ADMIN: 'shield_person',
  AV_TECHNICIAN: 'settings_input_hdmi',
  WORSHIP_LEADER: 'mic',
  MUSICIAN: 'music_note',
};

/** The team: who signs in to the panel and with which role (administrators only). */
@Component({
  selector: 'app-team-page',
  imports: [FormsModule, MatButtonModule, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatMenuModule, MatProgressBarModule, MatTooltipModule],
  templateUrl: './team-page.html',
  styleUrl: './team-page.scss',
})
export class TeamPage {
  private readonly api = inject(TeamApi);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly currentUser = inject(CurrentUser);

  protected readonly labels = ROLE_LABELS;
  protected readonly descriptions = ROLE_DESCRIPTIONS;
  protected readonly icons = ROLE_ICONS;
  protected readonly name = memberName;
  protected readonly rolesInOrder = ROLE_ORDER.filter((r): r is Role => r !== null);

  protected readonly members = signal<Member[] | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly roleFilter = signal<Role | null>(null);

  protected readonly counts = computed(() => {
    const counts = new Map<Role | null, number>();
    for (const m of this.members() ?? []) {
      counts.set(m.role, (counts.get(m.role) ?? 0) + 1);
    }
    return counts;
  });

  protected readonly shown = computed(() => {
    const q = normalize(this.query().trim());
    const role = this.roleFilter();
    return (this.members() ?? [])
      .filter((m) => role === null || m.role === role)
      .filter((m) => !q || normalize(`${memberName(m)} ${m.username} ${m.email ?? ''}`).includes(q))
      .sort((a, b) =>
        ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || memberName(a).localeCompare(memberName(b), 'pt-BR'),
      );
  });

  constructor() {
    this.load();
  }

  protected isMe(m: Member): boolean {
    return m.username === this.currentUser.user()?.username;
  }

  protected add(): void {
    this.open({ member: null, isMe: false }, (m) => `${memberName(m)} foi adicionado(a) como ${ROLE_LABELS[m.role!]}.`);
  }

  protected edit(m: Member): void {
    this.open({ member: m, isMe: this.isMe(m) }, (saved) => `Alterações salvas: ${memberName(saved)}.`);
  }

  protected resetPassword(m: Member): void {
    this.dialog
      .open<PasswordDialog, Member, boolean>(PasswordDialog, { data: m })
      .afterClosed()
      .pipe(filter(Boolean))
      .subscribe(() => this.snackBar.open(`Senha definida para ${memberName(m)}.`, 'OK', { duration: 4000 }));
  }

  protected toggleAccess(m: Member): void {
    const enabled = !m.enabled;
    this.api
      .update(m.id, { firstName: m.firstName ?? '', lastName: m.lastName ?? '', email: m.email ?? '', role: m.role ?? 'MUSICIAN', enabled })
      .subscribe({
        next: (saved) => {
          this.replace(saved);
          this.snackBar.open(enabled ? `${memberName(m)} pode entrar de novo.` : `${memberName(m)} não pode mais entrar.`, 'OK', { duration: 4000 });
        },
        error: (e: HttpErrorResponse) => this.fail(e),
      });
  }

  protected remove(m: Member): void {
    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
        data: {
          title: 'Excluir pessoa',
          message: `${memberName(m)} (${m.username}) não poderá mais entrar no sistema, e a conta será apagada. Isso não pode ser desfeito; para só bloquear o acesso, use "Bloquear acesso".`,
          confirmLabel: 'Excluir',
          destructive: true,
        },
      })
      .afterClosed()
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.delete(m.id)),
      )
      .subscribe({
        next: () => {
          this.members.update((list) => (list ?? []).filter((x) => x.id !== m.id));
          this.snackBar.open(`${memberName(m)} foi excluído(a).`, 'OK', { duration: 4000 });
        },
        error: (e: HttpErrorResponse) => this.fail(e),
      });
  }

  private open(data: MemberDialogData, message: (m: Member) => string): void {
    this.dialog
      .open<MemberDialog, MemberDialogData, Member>(MemberDialog, { data, autoFocus: 'first-tabbable' })
      .afterClosed()
      .pipe(filter((m): m is Member => !!m))
      .subscribe((m) => {
        this.replace(m);
        this.snackBar.open(message(m), 'OK', { duration: 4000 });
      });
  }

  private replace(m: Member): void {
    this.members.update((list) => {
      const others = (list ?? []).filter((x) => x.id !== m.id);
      return [...others, m];
    });
  }

  private load(): void {
    this.api.list().subscribe({
      next: (members) => {
        this.members.set(members);
        this.loadError.set(null);
      },
      error: (e: HttpErrorResponse) => this.loadError.set(e.error?.detail ?? `Não foi possível carregar a equipe (${e.status}).`),
    });
  }

  private fail(e: HttpErrorResponse): void {
    this.snackBar.open(e.error?.detail ?? `Não foi possível concluir (${e.status}).`, 'OK', { duration: 6000 });
  }
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
