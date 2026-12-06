import { useEffect, useState } from 'react';
import { useAuth, DEVELOPER_EMAILS, SKY_EMAILS, ADMIN_EMAILS } from '../context/AuthContext';
import { resolveStaffRole, type StaffRole } from './roles';
import { getStaffDocRole } from './staff';
import type { Actor } from './audit';

/** The signed-in staff member as the rules see them (null for players). */
export function useStaffActor(): { actor: Actor | null; role: StaffRole | null; loading: boolean } {
  const { user } = useAuth();
  const [state, setState] = useState<{ role: StaffRole | null; loading: boolean }>({ role: null, loading: true });
  useEffect(() => {
    if (!user) { setState({ role: null, loading: false }); return; }
    let alive = true;
    getStaffDocRole(user.uid).then(staffDocRole => {
      if (!alive) return;
      setState({ role: resolveStaffRole({ email: user.email, emailVerified: user.emailVerified, staffDocRole, founderEmails: [...DEVELOPER_EMAILS, ...SKY_EMAILS], adminEmails: ADMIN_EMAILS }), loading: false });
    });
    return () => { alive = false; };
  }, [user?.uid]);
  const actor = user && state.role ? { uid: user.uid, email: user.email || '', role: state.role, displayName: user.displayName || undefined } : null;
  return { actor, role: state.role, loading: state.loading };
}

/** Same, outside React (for context functions). */
export async function currentActor(user: { uid: string; email: string | null; emailVerified: boolean; displayName?: string | null } | null): Promise<Actor | null> {
  if (!user) return null;
  const role = resolveStaffRole({ email: user.email, emailVerified: user.emailVerified, staffDocRole: await getStaffDocRole(user.uid), founderEmails: [...DEVELOPER_EMAILS, ...SKY_EMAILS], adminEmails: ADMIN_EMAILS });
  return role ? { uid: user.uid, email: user.email || '', role, displayName: user.displayName || undefined } : null;
}
