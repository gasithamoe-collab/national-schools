import React, { useMemo, useState } from 'react';
import { Bot, ShieldCheck, Terminal } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { buildAnonymisedAiContext } from '../utils/security';

export const SecurityAuditPage: React.FC = () => {
  const {
    role,
    schools,
    employees,
    supervisions,
    schoolStatusMap,
    followUps,
    auditLog,
  } = useAppStore();

  const [aiQuery, setAiQuery] = useState('Identify provinces with highest RED school concentration and workload risk.');
  const [aiResponse, setAiResponse] = useState<string | null>(null);

  const anonymisedPayload = useMemo(() => {
    let green = 0;
    let amber = 0;
    let red = 0;
    for (const s of schools) {
      const l = schoolStatusMap.get(s.id)?.trafficLight ?? 'red';
      if (l === 'green') green++;
      else if (l === 'amber') amber++;
      else red++;
    }
    return buildAnonymisedAiContext({
      schools,
      employees,
      supervisions,
      greenSchoolsCount: green,
      amberSchoolsCount: amber,
      redSchoolsCount: red,
      openFollowUpsCount: followUps.filter((f) => f.status !== 'done').length,
      overdueFollowUpsCount: followUps.filter((f) => f.status === 'overdue').length,
    });
  }, [schools, employees, supervisions, schoolStatusMap, followUps]);

  const handleRunAdvisoryAi = (e: React.FormEvent) => {
    e.preventDefault();
    const sortedProvs = Object.entries(anonymisedPayload.byProvince).sort(
      (a, b) => b[1].totalSchools - a[1].totalSchools,
    );
    const topProv = sortedProvs[0];
    setAiResponse(
      `ADVISORY ANALYSIS (PII-Stripped Payload): Evaluated ${anonymisedPayload.totalSchools} National Schools (${anonymisedPayload.schoolTrafficLights.red} RED, ${anonymisedPayload.schoolTrafficLights.amber} AMBER, ${anonymisedPayload.schoolTrafficLights.green} GREEN). Largest province load: ${topProv?.[0]} (${topProv?.[1].totalSchools} schools, ${topProv?.[1].plannedVisits} planned). High-workload anonymised refs (>=70% cap): ${anonymisedPayload.highWorkloadRefs.length}. Overdue follow-ups: ${anonymisedPayload.followUps.overdue}. Suggested Admin Action: Prioritise overdue follow-up closures and lock revisit dates before publishing. (In live deployment, this calls the server-side \`ai-assistant\` Supabase Edge Function with Gemini API.)`,
    );
  };

  return (
    <div className="space-y-6">
      {/* Advisory AI Panel (PRD Section 12) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-base font-bold text-nsslp-navy">
          <Bot className="h-4 w-4 text-nsslp-blue" /> Advisory AI Assistant (PDPA Privacy-Preserving)
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Advisory only — never auto-applies changes. Strictly strips names, addresses, emails, and phones before any LLM call.
        </p>

        <form onSubmit={handleRunAdvisoryAi} className="mt-3 flex gap-2">
          <input
            value={aiQuery}
            onChange={(e) => setAiQuery(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="rounded-lg bg-nsslp-navy px-4 py-1.5 text-xs font-semibold text-white hover:bg-nsslp-blue"
          >
            Analyse (Advisory)
          </button>
        </form>

        {aiResponse && (
          <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-slate-800">
            {aiResponse}
          </div>
        )}

        <details className="mt-3 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-600">
            Inspect Strictly Anonymised LLM Payload (Zero PII)
          </summary>
          <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-emerald-300">
            {JSON.stringify(anonymisedPayload, null, 2)}
          </pre>
        </details>
      </div>

      {/* Cybersecurity & PDPA Controls Matrix */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="flex items-center gap-2 text-sm font-bold text-nsslp-navy">
          <ShieldCheck className="h-4 w-4 text-nsslp-green" /> Cybersecurity & Sri Lanka PDPA No. 9 of 2022 Controls
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          {[
            'PostgreSQL Row Level Security (RLS) enforced across all 21 tables',
            'Public calendar view strictly excludes residence, contact, rating & feedback columns',
            'District-ID-only residence minimisation (street addresses stripped on Excel import)',
            'Spreadsheet formula injection neutralization (=, +, -, @ escaped) in Excel exports',
            'RFC 5545 .ics newline & delimiter escaping',
            'Content-Security-Policy, X-Frame-Options: DENY, HSTS & Referrer-Policy in _headers',
            'DOM-XSS-safe GIS map tooltips (strict HTML entity escaping) & offline-first vector shapefiles',
            'Immutable append-only audit_log with PostgreSQL UPDATE/DELETE block trigger',
            'Server-side Edge Functions for Resend emails & Gemini AI (zero secrets in Vite bundle)',
          ].map((item) => (
            <div key={item} className="flex items-center gap-2 rounded-lg bg-emerald-50/70 px-3 py-2 text-emerald-900">
              <span>✓</span>
              <span>{item}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Audit Log Viewer (Super Admin) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Terminal className="h-4 w-4" /> Immutable Audit Log ({auditLog.length} events)
          </h3>
          {role !== 'dmb_super_admin' && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
              Full Audit Log restricted to DMB Super Admin
            </span>
          )}
        </div>
        {role === 'dmb_super_admin' ? (
          <div className="max-h-72 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-2">Timestamp</th>
                  <th className="p-2">Role</th>
                  <th className="p-2">Action</th>
                  <th className="p-2">Entity</th>
                  <th className="p-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLog.map((entry) => (
                  <tr key={entry.id}>
                    <td className="p-2 font-mono text-[11px]">{entry.createdAt.slice(0, 19).replace('T', ' ')}</td>
                    <td className="p-2 font-semibold">{entry.userRole}</td>
                    <td className="p-2 text-nsslp-navy">{entry.action}</td>
                    <td className="p-2">{entry.entity}</td>
                    <td className="p-2 font-mono text-[11px] text-slate-500">
                      {entry.after ? JSON.stringify(entry.after) : entry.entityId ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Switch to <strong>DMB Super Admin</strong> in the role bar to inspect the full audit trail.
          </p>
        )}
      </div>
    </div>
  );
};
