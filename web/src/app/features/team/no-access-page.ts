import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CurrentUser } from '../../core/auth/current-user';

/** For someone who signs in without a role yet: nothing to show until an administrator gives one. */
@Component({
  selector: 'app-no-access-page',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <div class="box">
      <mat-icon>lock_person</mat-icon>
      <h1>Sua conta ainda não tem um papel</h1>
      <p>Você entrou como <strong>{{ currentUser.displayName() }}</strong>, mas ainda não pode ver nada no sistema.
        Peça a um administrador que escolha o seu papel na tela Equipe.</p>
      <button mat-stroked-button (click)="currentUser.logout()"><mat-icon>logout</mat-icon>Sair</button>
    </div>
  `,
  styles: `
    .box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.75rem;
      max-width: 32rem;
      margin: 3rem auto;
      text-align: center;
    }
    mat-icon:first-child {
      width: 3rem;
      height: 3rem;
      font-size: 3rem;
      color: var(--mat-sys-on-surface-variant);
    }
    h1 {
      margin: 0;
      font: var(--mat-sys-headline-small);
    }
    p {
      margin: 0;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class NoAccessPage {
  protected readonly currentUser = inject(CurrentUser);
}
