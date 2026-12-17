import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { CurrentUser, Role } from './current-user';

const EVERYONE: Role[] = ['ADMIN', 'AV_TECHNICIAN', 'WORSHIP_LEADER', 'MUSICIAN'];
const PLANNERS: Role[] = ['ADMIN', 'AV_TECHNICIAN', 'WORSHIP_LEADER'];
const TECHNICIANS: Role[] = ['ADMIN', 'AV_TECHNICIAN'];

/**
 * Who opens each section of the panel. The server checks every request on its own; this keeps
 * people out of pages they could not use (and out of the menu).
 */
export const SECTION_ROLES = {
  '/ao-vivo': EVERYONE,
  '/eventos': EVERYONE,
  '/musicas': EVERYONE,
  '/calendario': EVERYONE,
  '/liturgia': PLANNERS,
  '/biblioteca': PLANNERS,
  '/fila': TECHNICIANS,
  '/dispositivos': TECHNICIANS,
  '/configuracoes': TECHNICIANS,
  '/equipe': ['ADMIN'] as Role[],
} satisfies Record<string, Role[]>;

export type Section = keyof typeof SECTION_ROLES;

/** What each role may do, as shown on the team page. */
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  ADMIN: 'Tudo, inclusive a equipe: cria pessoas e escolhe o papel de cada uma.',
  AV_TECHNICIAN: 'Opera o evento e cuida da biblioteca, das músicas, dos players, da fila e das configurações.',
  WORSHIP_LEADER: 'Monta eventos, roteiros, liturgias e playlists, e controla o ao vivo.',
  MUSICIAN: 'Acompanha: vê eventos, roteiros, músicas, o calendário e o ao vivo, sem alterar nada.',
};

/** Lets the route open only for the section's roles; others go to their start page. */
export function sectionGuard(section: Section): CanActivateFn {
  return async () => {
    const router = inject(Router);
    const currentUser = inject(CurrentUser);
    await currentUser.load().catch(() => undefined);
    if (currentUser.hasAnyRole(...SECTION_ROLES[section])) {
      return true;
    }
    return router.parseUrl(currentUser.user()?.roles.length ? '/' : '/sem-acesso');
  };
}
