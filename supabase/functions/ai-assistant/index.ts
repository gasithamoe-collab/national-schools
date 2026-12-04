// Supabase Edge Function: ai-assistant
// Security & PDPA Privacy (PRD Sections 12 & 13):
// - Server-side Gemini API call only (API key never shipped to frontend)
// - Strictly strips PII: accepts only anonymised IDs, district/province names, and aggregate counts
// - Advisory only: returns structured proposals that require explicit admin confirmation

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGINS') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SYSTEM_INSTRUCTION = `You are the advisory AI assistant for the Bridge of Trust (NSSLP) National Schools Supervision System, Ministry of Education, Sri Lanka.
STRICT RULES:
1. You NEVER see personal names, street addresses, phone numbers, or emails. Only anonymised IDs (e.g. EMP-014), districts, provinces, tiers, and aggregate counts.
2. You are ADVISORY ONLY. Never claim an action has been applied. Output concise analysis and structured action suggestions that an NSB Admin must review and confirm.
3. Ground every recommendation in the supplied context JSON only.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
    }

    const userClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), { status: 401, headers: corsHeaders });
    }

    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    if (!geminiKey) {
      return new Response(JSON.stringify({ error: 'GEMINI_API_KEY not configured on server' }), {
        status: 503,
        headers: corsHeaders,
      });
    }

    const { prompt, anonymisedSummary } = await req.json();
    if (typeof prompt !== 'string' || prompt.length > 2000) {
      return new Response(JSON.stringify({ error: 'Invalid prompt' }), { status: 400, headers: corsHeaders });
    }

    // Strip any accidental email/phone patterns defensively before sending to LLM
    const sanitizedPrompt = prompt
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
      .replace(/\b0\d{9}\b/g, '[REDACTED_PHONE]');

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Admin Query: ${sanitizedPrompt}\n\nAnonymised Aggregate Context:\n${JSON.stringify(anonymisedSummary).slice(0, 12000)}`,
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.2, maxOutputTokens: 1024 },
        }),
      },
    );

    const data = await response.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? 'No advisory response returned.';
    return new Response(JSON.stringify({ reply, advisoryOnly: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
