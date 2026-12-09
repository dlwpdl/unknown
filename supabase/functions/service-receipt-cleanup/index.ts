// @ts-nocheck
// eslint-disable-next-line import/no-unresolved -- Deno resolves npm: imports at deployment.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleQuestPhotoCleanup } from '../_shared/quest-photo-cleanup.ts';

// Receipt photos of 생활 서비스 price reports, 30 days after review (20261208120000_service_price_reports.sql).
Deno.serve((request) => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return handleQuestPhotoCleanup(request, {
    secret: Deno.env.get('PUSH_NOTIFICATIONS_SECRET'),
    rpc: (name, args) => supabase.rpc(name, args),
    remove: (paths) => supabase.storage.from('service-price-receipts').remove(paths),
    rpcs: { claim: 'claim_service_receipt_cleanup', finish: 'finish_service_receipt_cleanup' },
  });
});
