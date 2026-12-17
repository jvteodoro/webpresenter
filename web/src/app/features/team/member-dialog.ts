import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable } from 'rxjs';
import { ROLE_DESCRIPTIONS } from '../../core/auth/access';
import { ROLE_LABELS, Role } from '../../core/auth/current-user';
import { Member, TeamApi } from '../../core/team/team-api';
import { generatePassword } from './password';

export interface MemberDialogData {
  /** Null: a new person. */
  member: Member | null;
  /** The person is the one signed in: role and access cannot be changed. */
  isMe: boolean;
}

const ROLES: Role[] = ['MUSICIAN', 'WORSHIP_LEADER', 'AV_TECHNICIAN', 'ADMIN'];

/** Adds a person or changes one: name, e-mail, role and (when adding) the first password. Closes with the person. */
@Component({
  selector: 'app-member-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatRadioModule, MatSlideToggleModule, MatTooltipModule],
  template: `
    <h2 mat-dialog-title>{{ editing ? 'Editar pessoa' : 'Nova pessoa' }}</h2>
    <form (submit)="$event.preventDefault(); save()">
      <mat-dialog-content class="form">
        <div class="row">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Nome</mat-label>
            <input matInput name="firstName" [(ngModel)]="firstName" required autocomplete="off" cdkFocusInitial />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Sobrenome</mat-label>
            <input matInput name="lastName" [(ngModel)]="lastName" required autocomplete="off" />
          </mat-form-field>
        </div>
        @if (editing) {
          <p class="username">Usuário: <strong>{{ data.member!.username }}</strong></p>
        } @else {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Usuário</mat-label>
            <input matInput name="username" [(ngModel)]="username" required autocomplete="off" autocapitalize="none"
                   pattern="[A-Za-z0-9._\\-]{3,40}" />
            <mat-hint>Para entrar no sistema. Ex.: maria.silva</mat-hint>
          </mat-form-field>
        }
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>E-mail (opcional)</mat-label>
          <input matInput type="email" name="email" [(ngModel)]="email" autocomplete="off" />
          <mat-hint>Sem e-mail, a pessoa informa o dela no primeiro acesso.</mat-hint>
        </mat-form-field>

        <fieldset class="roles" [disabled]="data.isMe">
          <legend>Papel</legend>
          @if (data.isMe) {
            <p class="note">Você não pode mudar o seu próprio papel.</p>
          }
          <mat-radio-group name="role" [(ngModel)]="role" aria-label="Papel">
            @for (r of roles; track r) {
              <mat-radio-button [value]="r" [disabled]="data.isMe">
                <span class="role-name">{{ labels[r] }}</span>
                <span class="role-description">{{ descriptions[r] }}</span>
              </mat-radio-button>
            }
          </mat-radio-group>
        </fieldset>

        @if (editing) {
          <mat-slide-toggle name="enabled" [(ngModel)]="enabled" [disabled]="data.isMe">
            Pode entrar no sistema
          </mat-slide-toggle>
        } @else {
          <div class="password">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Senha do primeiro acesso</mat-label>
              <input matInput name="password" [type]="showPassword() ? 'text' : 'password'" [(ngModel)]="password"
                     required minlength="8" autocomplete="new-password" />
              <button mat-icon-button matSuffix type="button" (click)="showPassword.set(!showPassword())"
                      [attr.aria-label]="showPassword() ? 'Ocultar senha' : 'Mostrar senha'">
                <mat-icon>{{ showPassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
              </button>
              <mat-hint>Mínimo de 8 caracteres. A pessoa troca no primeiro acesso.</mat-hint>
            </mat-form-field>
            <button mat-stroked-button type="button" (click)="generate()"><mat-icon>casino</mat-icon>Gerar</button>
          </div>
        }
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button type="submit" [disabled]="!valid() || saving()">
          {{ editing ? 'Salvar' : 'Adicionar' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .form {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      width: min(34rem, 80vw);
      padding-top: 0.5rem;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      > mat-form-field {
        flex: 1 1 12rem;
      }
    }
    .username {
      margin: 0 0 0.5rem;
      color: var(--mat-sys-on-surface-variant);
    }
    .roles {
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 0.5rem;
      padding: 0.25rem 0.75rem 0.5rem;
      margin: 0.5rem 0;
      legend {
        padding: 0 0.25rem;
        font: var(--mat-sys-title-small);
      }
      mat-radio-group {
        display: flex;
        flex-direction: column;
      }
    }
    .role-name {
      display: block;
      font-weight: 500;
    }
    .role-description {
      display: block;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
    .password {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      margin-top: 0.5rem;
      mat-form-field {
        flex: 1;
      }
      button {
        margin-top: 0.5rem;
      }
    }
    .note {
      margin: 0.25rem 0;
      color: var(--mat-sys-on-surface-variant);
    }
    .error {
      margin: 0;
      color: var(--mat-sys-error);
    }
  `,
})
export class MemberDialog {
  protected readonly data = inject<MemberDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<MemberDialog, Member>);
  private readonly api = inject(TeamApi);

  protected readonly editing = this.data.member !== null;
  protected readonly roles = ROLES;
  protected readonly labels = ROLE_LABELS;
  protected readonly descriptions = ROLE_DESCRIPTIONS;

  protected readonly firstName = signal(this.data.member?.firstName ?? '');
  protected readonly lastName = signal(this.data.member?.lastName ?? '');
  protected readonly username = signal('');
  protected readonly email = signal(this.data.member?.email ?? '');
  protected readonly role = signal<Role>(this.data.member?.role ?? 'MUSICIAN');
  protected readonly enabled = signal(this.data.member?.enabled ?? true);
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly valid = computed(
    () =>
      !!this.firstName().trim() &&
      !!this.lastName().trim() &&
      (this.editing || (/^[A-Za-z0-9._-]{3,40}$/.test(this.username().trim()) && this.password().length >= 8)),
  );

  protected generate(): void {
    this.password.set(generatePassword());
    this.showPassword.set(true);
  }

  protected save(): void {
    if (!this.valid() || this.saving()) {
      return;
    }
    const base = {
      firstName: this.firstName().trim(),
      lastName: this.lastName().trim(),
      email: this.email().trim(),
      role: this.role(),
    };
    const request: Observable<Member> = this.editing
      ? this.api.update(this.data.member!.id, { ...base, enabled: this.enabled() })
      : this.api.create({ ...base, username: this.username().trim(), password: this.password() });
    this.saving.set(true);
    this.error.set(null);
    request.subscribe({
      next: (member) => this.ref.close(member),
      error: (e: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(e.error?.detail ?? `Não foi possível salvar (${e.status}).`);
      },
    });
  }
}
