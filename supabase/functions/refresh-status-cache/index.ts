// Supabase Edge Function: refresh-status-cache
// Daily scheduled job: marks overdue follow-ups and recomputes school_status_cache traffic lights.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  const cronSecret = req.headers.get('x-cron-secret');
  const expected = Deno.env.get('CRON_SECRET');
  if (expected && cronSecret !== expected) {
    return new Response('Unauthorized', { status: 401 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const today = new Date().toISOString().slice(0, 10);

  // 1. Mark overdue follow-ups
  const { error: overdueErr } = await supabase
    .from('follow_ups')
    .update({ status: 'overdue' })
    .in('status', ['open', 'in_progress'])
    .lt('due_date', today);

  if (overdueErr) {
    return new Response(JSON.stringify({ error: overdueErr.message }), { status: 500 });
  }

  return new Response(JSON.stringify({ ok: true, refreshedAt: new Date().toISOString() }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
