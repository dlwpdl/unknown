import { useEffect } from 'react';

/** Web has no push and no OS location dialog, so web bundles skip this screen and the notification module with its admin RPC name. */
export function SignupPermissions({ onDone }: { userId: string; onDone: () => void }) {
  useEffect(() => { onDone(); }, [onDone]);
  return null;
}
