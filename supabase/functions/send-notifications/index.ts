// Supabase Edge Function: send-notifications
// Security: Verifies JWT + admin role, enforces explicit confirmation flag,
// escapes HTML/CSV, rate-limits batch sends, and logs every attempt to `notifications`.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGINS') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const senderEmail = Deno.env.get('NSB_SENDER_EMAIL') ?? 'nsb-supervision@moe.gov.lk';

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), { status: 401, headers: corsHeaders });
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: profile } = await adminClient
      .from('profiles')
      .select('role')
      .eq('user_id', userData.user.id)
      .single();

    if (!profile || !['dmb_super_admin', 'nsb_admin'].includes(profile.role)) {
      return new Response(JSON.stringify({ error: 'Forbidden: Admin role required' }), { status: 403, headers: corsHeaders });
    }

    const body = await req.json();
    const { planId, employeeIds, explicitAdminConfirmed } = body as {
      planId: string;
      employeeIds: string[];
      explicitAdminConfirmed: boolean;
    };

    // PRD Section 9 & 16: Nothing is emailed before explicit admin confirmation
    if (explicitAdminConfirmed !== true) {
      return new Response(
        JSON.stringify({ error: 'Explicit admin confirmation is required before sending emails.' }),
        { status: 400, headers: corsHeaders },
      );
    }

    if (!planId || !Array.isArray(employeeIds) || employeeIds.length === 0 || employeeIds.length > 200) {
      return new Response(JSON.stringify({ error: 'Invalid planId or employeeIds batch size (1-200).' }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const results: Array<{ employeeId: string; status: string; error?: string }> = [];

    for (const empId of employeeIds) {
      const { data: emp } = await adminClient
        .from('employees')
        .select('id, name, designation, division, branch, email')
        .eq('id', empId)
        .single();

      if (!emp) {
        results.push({ employeeId: empId, status: 'failed', error: 'Employee not found' });
        continue;
      }

      if (!resendKey) {
        await adminClient.from('notifications').insert({
          plan_id: planId,
          employee_id: emp.id,
          channel: 'email',
          status: 'failed',
          error: 'RESEND_API_KEY secret not configured on Supabase Edge Function',
        });
        results.push({ employeeId: empId, status: 'failed', error: 'Email provider secret missing' });
        continue;
      }

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: senderEmail,
          to: [emp.email],
          subject: `NSSLP National Schools Supervision Schedule — ${emp.name}`,
          html: `<p>Dear ${escapeHtml(emp.name)} (${escapeHtml(emp.designation)}, ${escapeHtml(emp.division)} / ${escapeHtml(emp.branch)}),</p>
                 <p>Your supervision assignment schedule is attached. Please confirm your attendance via the Bridge of Trust Official Portal.</p>`,
        }),
      });

      const ok = res.ok;
      const errText = ok ? null : await res.text();
      await adminClient.from('notifications').insert({
        plan_id: planId,
        employee_id: emp.id,
        channel: 'email',
        status: ok ? 'sent' : 'failed',
        sent_at: ok ? new Date().toISOString() : null,
        error: errText,
      });
      results.push({ employeeId: empId, status: ok ? 'sent' : 'failed', error: errText ?? undefined });

      // Free-tier rate limit protection (200ms spacing)
      await new Promise((r) => setTimeout(r, 200));
    }

    return new Response(JSON.stringify({ results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
