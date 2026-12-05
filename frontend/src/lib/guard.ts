import 'server-only';
import { redirect } from 'next/navigation';
import { can, getMe, Me } from './api';

/** Server pages: make sure the user has at least one of the permissions, else show "no access". */
export async function requirePerm(...perms: string[]): Promise<Me> {
  const me = await getMe();
  if (!me) redirect('/login');
  if (!perms.some((p) => can(me, p))) redirect('/no-access');
  return me;
}
