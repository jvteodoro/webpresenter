import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Member, TeamApi, memberName } from '../../core/team/team-api';
import { generatePassword } from './password';

/** A new password for someone who forgot theirs. Closes with true when set. */
@Component({
  selector: 'app-password-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>Nova senha para {{ name }}</h2>
    <form (submit)="$event.preventDefault(); save()">
      <mat-dialog-content class="form">
        <div class="password">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Nova senha</mat-label>
            <input matInput name="password" [type]="show() ? 'text' : 'password'" [(ngModel)]="password" required
                   minlength="8" autocomplete="new-password" cdkFocusInitial />
            <button mat-icon-button matSuffix type="button" (click)="show.set(!show())"
                    [attr.aria-label]="show() ? 'Ocultar senha' : 'Mostrar senha'">
              <mat-icon>{{ show() ? 'visibility_off' : 'visibility' }}</mat-icon>
            </button>
            <mat-hint>Mínimo de 8 caracteres.</mat-hint>
          </mat-form-field>
          <button mat-stroked-button type="button" (click)="generate()"><mat-icon>casino</mat-icon>Gerar</button>
        </div>
        <mat-checkbox name="temporary" [(ngModel)]="temporary">A pessoa troca a senha no próximo acesso</mat-checkbox>
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button type="submit" [disabled]="password().length < 8 || saving()">Definir senha</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .form {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      width: min(30rem, 80vw);
      padding-top: 0.5rem;
    }
    .password {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      mat-form-field {
        flex: 1;
      }
      button {
        margin-top: 0.5rem;
      }
    }
    .error {
      margin: 0;
      color: var(--mat-sys-error);
    }
  `,
})
export class PasswordDialog {
  private readonly member = inject<Member>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PasswordDialog, boolean>);
  private readonly api = inject(TeamApi);

  protected readonly name = memberName(this.member);
  protected readonly password = signal('');
  protected readonly temporary = signal(true);
  protected readonly show = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected generate(): void {
    this.password.set(generatePassword());
    this.show.set(true);
  }

  protected save(): void {
    this.saving.set(true);
    this.error.set(null);
    this.api.setPassword(this.member.id, this.password(), this.temporary()).subscribe({
      next: () => this.ref.close(true),
      error: (e: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(e.error?.detail ?? `Não foi possível definir a senha (${e.status}).`);
      },
    });
  }
}
