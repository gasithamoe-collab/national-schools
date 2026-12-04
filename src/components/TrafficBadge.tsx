import React from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { TrafficLight } from '../types/domain';

interface TrafficBadgeProps {
  light: TrafficLight;
  label?: string;
  size?: 'sm' | 'md';
}

const STYLES: Record<TrafficLight, { bg: string; text: string; border: string; defaultLabel: string }> = {
  green: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-800',
    border: 'border-emerald-300',
    defaultLabel: 'GREEN',
  },
  amber: {
    bg: 'bg-amber-50',
    text: 'text-amber-900',
    border: 'border-amber-300',
    defaultLabel: 'AMBER',
  },
  red: {
    bg: 'bg-rose-50',
    text: 'text-rose-900',
    border: 'border-rose-300',
    defaultLabel: 'RED',
  },
};

/**
 * WCAG AA accessible Traffic Light badge: always pairs color with an icon and text label (PRD Sec 7).
 */
export const TrafficBadge: React.FC<TrafficBadgeProps> = ({ light, label, size = 'sm' }) => {
  const s = STYLES[light];
  const Icon = light === 'green' ? CheckCircle2 : light === 'amber' ? AlertTriangle : XCircle;
  const pad = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-semibold ${s.bg} ${s.text} ${s.border} ${pad}`}
    >
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
      <span>{label ?? s.defaultLabel}</span>
    </span>
  );
};
