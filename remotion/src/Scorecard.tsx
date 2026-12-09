import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export interface SubjectStat {
  subject: string;
  score: number;
  maxScore: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  total: number;
}

export interface ScorecardProps {
  candidateName: string;
  rollNumber: string;
  examTitle: string;
  score: number;
  maxScore: number;
  accuracy: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  markedForReview: number;
  totalQuestions: number;
  timeTakenSeconds: number;
  subjectStats: SubjectStat[];
}

const formatTime = (secs: number): string => {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
};

const SUBJECT_COLORS: Record<string, string> = {
  Physics: '#2563EB',
  Chemistry: '#0D9488',
  Mathematics: '#7C3AED',
  General: '#475569',
};

export const Scorecard: React.FC<ScorecardProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerEnter = spring({ frame, fps, config: { damping: 18, stiffness: 120 } });
  const scoreEnter = spring({ frame: Math.max(0, frame - 12), fps, config: { damping: 16, stiffness: 100 } });
  const statsEnter = spring({ frame: Math.max(0, frame - 26), fps, config: { damping: 18, stiffness: 110 } });

  const animatedScore = Math.round(
    interpolate(scoreEnter, [0, 1], [0, props.score], { extrapolateRight: 'clamp' })
  );
  const animatedAccuracy = interpolate(scoreEnter, [0, 1], [0, props.accuracy], {
    extrapolateRight: 'clamp',
  }).toFixed(1);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#F1F5F9',
        fontFamily: 'Inter, Segoe UI, Arial, sans-serif',
        color: '#0F172A',
        padding: 48,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      {/* Top NTA-style Navy Banner */}
      <div
        style={{
          backgroundColor: '#1E3A8A',
          borderRadius: 14,
          padding: '24px 32px',
          color: '#FFFFFF',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          transform: `translateY(${interpolate(headerEnter, [0, 1], [-24, 0])}px)`,
          opacity: headerEnter,
          boxShadow: '0 10px 25px rgba(30, 58, 138, 0.2)',
        }}
      >
        <div>
          <div style={{ fontSize: 14, letterSpacing: 1.5, color: '#93C5FD', fontWeight: 700 }}>
            CBT PERFORMANCE SCORECARD
          </div>
          <div style={{ fontSize: 30, fontWeight: 800, marginTop: 4 }}>{props.examTitle}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{props.candidateName}</div>
          <div style={{ fontSize: 14, color: '#BFDBFE', marginTop: 4 }}>
            Roll No: {props.rollNumber} • Time: {formatTime(props.timeTakenSeconds)}
          </div>
        </div>
      </div>

      {/* Middle Row: Score Hero + Subject Breakdown */}
      <div style={{ display: 'flex', gap: 28, flex: 1, marginTop: 28, marginBottom: 28 }}>
        {/* Left Score Card */}
        <div
          style={{
            flex: '0 0 380px',
            backgroundColor: '#FFFFFF',
            borderRadius: 16,
            padding: 32,
            border: '1px solid #E2E8F0',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            transform: `scale(${interpolate(scoreEnter, [0, 1], [0.92, 1])})`,
            opacity: scoreEnter,
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.06)',
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 700, color: '#64748B', letterSpacing: 1 }}>
            TOTAL SCORE
          </div>
          <div style={{ fontSize: 82, fontWeight: 900, color: '#1E3A8A', lineHeight: 1.05, marginTop: 10 }}>
            {animatedScore}
          </div>
          <div style={{ fontSize: 22, fontWeight: 600, color: '#64748B' }}>
            out of {props.maxScore}
          </div>

          <div
            style={{
              marginTop: 28,
              padding: '10px 24px',
              backgroundColor: '#EFF6FF',
              borderRadius: 999,
              border: '1px solid #BFDBFE',
              fontSize: 20,
              fontWeight: 700,
              color: '#1D4ED8',
            }}
          >
            Accuracy: {animatedAccuracy}%
          </div>
        </div>

        {/* Right Subject Breakdown */}
        <div
          style={{
            flex: 1,
            backgroundColor: '#FFFFFF',
            borderRadius: 16,
            padding: 32,
            border: '1px solid #E2E8F0',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 22,
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.06)',
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 800, color: '#1E293B' }}>
            Subject-Wise Performance
          </div>

          {props.subjectStats.map((sub, idx) => {
            const barSpring = spring({
              frame: Math.max(0, frame - 24 - idx * 8),
              fps,
              config: { damping: 16, stiffness: 90 },
            });
            const pct = sub.maxScore > 0 ? Math.max(0, Math.min(100, (sub.score / sub.maxScore) * 100)) : 0;
            const barWidth = interpolate(barSpring, [0, 1], [0, pct]);
            const color = SUBJECT_COLORS[sub.subject] || '#2563EB';

            return (
              <div key={sub.subject} style={{ opacity: barSpring }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: 8,
                    fontSize: 17,
                    fontWeight: 700,
                  }}
                >
                  <span>{sub.subject}</span>
                  <span style={{ color }}>
                    {sub.score} / {sub.maxScore}{' '}
                    <span style={{ color: '#64748B', fontWeight: 500, fontSize: 14 }}>
                      ({sub.correct}C • {sub.incorrect}W • {sub.unattempted}U)
                    </span>
                  </span>
                </div>
                <div
                  style={{
                    height: 18,
                    backgroundColor: '#E2E8F0',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${barWidth}%`,
                      height: '100%',
                      backgroundColor: color,
                      borderRadius: 999,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Summary Tiles */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 20,
          opacity: statsEnter,
          transform: `translateY(${interpolate(statsEnter, [0, 1], [20, 0])}px)`,
        }}
      >
        {[
          { label: 'Correct', value: props.correct, bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' },
          { label: 'Incorrect', value: props.incorrect, bg: '#FEE2E2', text: '#B91C1C', border: '#FCA5A5' },
          { label: 'Unattempted', value: props.unattempted, bg: '#F1F5F9', text: '#334155', border: '#CBD5E1' },
          { label: 'Total Questions', value: props.totalQuestions, bg: '#EDE9FE', text: '#6D28D9', border: '#C4B5FD' },
        ].map((tile) => (
          <div
            key={tile.label}
            style={{
              backgroundColor: tile.bg,
              border: `1px solid ${tile.border}`,
              borderRadius: 12,
              padding: '16px 20px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: 16, fontWeight: 700, color: tile.text }}>{tile.label}</span>
            <span style={{ fontSize: 28, fontWeight: 900, color: tile.text }}>{tile.value}</span>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
