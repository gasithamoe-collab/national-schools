import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  Activity,
  Calendar,
  ClipboardCheck,
  Cpu,
  Globe,
  History,
  Map as MapIcon,
  School,
  Send,
  ShieldCheck,
  Sliders,
  Users,
} from 'lucide-react';
import { AppProvider, useAppStore } from './store/useAppStore';
import type { UserRole } from './types/domain';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const SchoolsPage = lazy(() =>
  import('./pages/SchoolsPage').then((m) => ({ default: m.SchoolsPage })),
);
const RoutePlannerPage = lazy(() =>
  import('./pages/RoutePlannerPage').then((m) => ({ default: m.RoutePlannerPage })),
);
const EmployeesPage = lazy(() =>
  import('./pages/EmployeesPage').then((m) => ({ default: m.EmployeesPage })),
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage })),
);
const RulesPage = lazy(() =>
  import('./pages/RulesPage').then((m) => ({ default: m.RulesPage })),
);
const GeneratePage = lazy(() =>
  import('./pages/GeneratePage').then((m) => ({ default: m.GeneratePage })),
);
const CalendarReviewPage = lazy(() =>
  import('./pages/CalendarReviewPage').then((m) => ({ default: m.CalendarReviewPage })),
);
const PublishNotifyPage = lazy(() =>
  import('./pages/PublishNotifyPage').then((m) => ({ default: m.PublishNotifyPage })),
);
const ExecutionPage = lazy(() =>
  import('./pages/ExecutionPage').then((m) => ({ default: m.ExecutionPage })),
);
const PublicCalendarPage = lazy(() =>
  import('./pages/PublicCalendarPage').then((m) => ({ default: m.PublicCalendarPage })),
);
const SecurityAuditPage = lazy(() =>
  import('./pages/SecurityAuditPage').then((m) => ({ default: m.SecurityAuditPage })),
);

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Activity, roles: ['dmb_super_admin', 'nsb_admin'] },
  { id: 'schools', label: 'Schools (396)', icon: School, roles: ['dmb_super_admin', 'nsb_admin'] },
  {
    id: 'routes',
    label: 'GIS & Route Planner',
    icon: MapIcon,
    roles: ['dmb_super_admin', 'nsb_admin', 'official'],
  },
  { id: 'employees', label: 'Employees', icon: Users, roles: ['dmb_super_admin', 'nsb_admin'] },
  { id: 'history', label: 'History', icon: History, roles: ['dmb_super_admin', 'nsb_admin'] },
  { id: 'rules', label: 'Rules & Quotas', icon: Sliders, roles: ['dmb_super_admin', 'nsb_admin'] },
  { id: 'generate', label: 'Generate Plan', icon: Cpu, roles: ['dmb_super_admin', 'nsb_admin'] },
  { id: 'calendar', label: 'Calendar Review', icon: Calendar, roles: ['dmb_super_admin', 'nsb_admin'] },
  { id: 'publish', label: 'Publish & Notify', icon: Send, roles: ['dmb_super_admin', 'nsb_admin'] },
  {
    id: 'execution',
    label: 'Execution & Follow-Up',
    icon: ClipboardCheck,
    roles: ['dmb_super_admin', 'nsb_admin', 'official'],
  },
  {
    id: 'security',
    label: 'AI & Audit Log',
    icon: ShieldCheck,
    roles: ['dmb_super_admin', 'nsb_admin'],
  },
  {
    id: 'public',
    label: 'Public Calendar',
    icon: Globe,
    roles: ['dmb_super_admin', 'nsb_admin', 'official', 'public'],
  },
];

const AppShell: React.FC = () => {
  const { role, setRole, mfaVerified, setMfaVerified } = useAppStore();
  const [activeTab, setActiveTab] = useState<string>('dashboard');

  const allowedTabs = NAV_ITEMS.filter((n) => n.roles.includes(role));

  useEffect(() => {
    if (!allowedTabs.some((t) => t.id === activeTab)) {
      setActiveTab(allowedTabs[0]?.id ?? 'public');
    }
  }, [role, activeTab, allowedTabs]);

  const isAdmin = role === 'dmb_super_admin' || role === 'nsb_admin';

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <img
              src="/nsslp-logo.jpg"
              alt="NSSLP National Schools Support and Linkage Program Logo"
              className="h-11 w-11 rounded-lg border border-slate-200 object-contain"
            />
            <div>
              <h1 className="text-sm font-extrabold tracking-tight text-nsslp-navy sm:text-base">
                Bridge of Trust — NSSLP
              </h1>
              <p className="text-[11px] text-slate-500">
                National Schools Branch (NSB) · Ministry of Education, Sri Lanka
              </p>
            </div>
          </div>

          {/* Demo RBAC Role Switcher + Admin MFA Badge */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setMfaVerified(!mfaVerified)}
                className={`rounded-lg border px-2.5 py-1 font-semibold ${
                  mfaVerified
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-rose-300 bg-rose-50 text-rose-800'
                }`}
              >
                {mfaVerified ? 'MFA Verified ✓' : 'MFA Required'}
              </button>
            )}
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
              <span className="font-medium text-slate-600">Role View:</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="bg-transparent font-bold text-nsslp-navy focus:outline-none"
                aria-label="Active User Role"
              >
                <option value="dmb_super_admin">DMB Super Admin</option>
                <option value="nsb_admin">NSB Admin</option>
                <option value="official">Official (Magic-Link)</option>
                <option value="public">Public (No Login)</option>
              </select>
            </label>
          </div>
        </div>

        {/* Navigation Pills */}
        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2" aria-label="Primary Navigation">
          {allowedTabs.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-nsslp-navy text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6">
        {isAdmin && !mfaVerified ? (
          <div className="mx-auto max-w-md rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
            <h2 className="text-base font-bold text-rose-900">MFA Verification Required</h2>
            <p className="mt-2 text-xs text-slate-600">
              Per PRD Section 2, DMB Super Admin and NSB Admin accounts require multi-factor authentication.
            </p>
            <button
              type="button"
              onClick={() => setMfaVerified(true)}
              className="mt-4 rounded-lg bg-nsslp-navy px-4 py-2 text-xs font-semibold text-white"
            >
              Verify Admin MFA Session
            </button>
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                Loading module...
              </div>
            }
          >
            {activeTab === 'dashboard' && <DashboardPage onNavigate={setActiveTab} />}
            {activeTab === 'schools' && <SchoolsPage />}
            {activeTab === 'routes' && <RoutePlannerPage />}
            {activeTab === 'employees' && <EmployeesPage />}
            {activeTab === 'history' && <HistoryPage />}
            {activeTab === 'rules' && <RulesPage />}
            {activeTab === 'generate' && <GeneratePage onGoCalendar={() => setActiveTab('calendar')} />}
            {activeTab === 'calendar' && <CalendarReviewPage />}
            {activeTab === 'publish' && <PublishNotifyPage />}
            {activeTab === 'execution' && <ExecutionPage />}
            {activeTab === 'security' && <SecurityAuditPage />}
            {activeTab === 'public' && <PublicCalendarPage />}
          </Suspense>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-3 text-center text-[11px] text-slate-500">
        Bridge of Trust (NSSLP) — Decision-Support Tool · Synthetic personnel demo dataset active · Compliant with Sri Lanka PDPA No. 9 of 2022
      </footer>
    </div>
  );
};

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}

export default App;
