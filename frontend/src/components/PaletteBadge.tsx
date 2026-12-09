import React from 'react';
import { QuestionStatus } from '../types';

interface PaletteBadgeProps {
  status: QuestionStatus;
  label: React.ReactNode;
  active?: boolean;
  size?: 'sm' | 'md';
  onClick?: () => void;
}

const STATUS_CLASS: Record<QuestionStatus, string> = {
  not_visited: 'nta-shape-not-visited',
  not_answered: 'nta-shape-not-answered',
  answered: 'nta-shape-answered',
  marked_review: 'nta-shape-marked',
  answered_marked: 'nta-shape-answered-marked',
};

export const PaletteBadge: React.FC<PaletteBadgeProps> = ({
  status,
  label,
  active = false,
  size = 'md',
  onClick,
}) => {
  const dims = size === 'sm' ? 'w-7 h-7 text-xs' : 'w-10 h-9 text-sm';
  const ring = active ? 'ring-2 ring-offset-1 ring-blue-600 scale-105' : '';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`relative inline-flex items-center justify-center font-semibold select-none transition-transform ${dims} ${STATUS_CLASS[status]} ${ring} ${
        onClick ? 'cursor-pointer hover:opacity-90' : 'cursor-default'
      }`}
    >
      <span>{label}</span>
      {status === 'answered_marked' && (
        <span
          className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-white"
          title="Answered & Marked for Review"
        />
      )}
    </button>
  );
};
