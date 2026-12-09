import React from 'react';
import { Composition } from 'remotion';
import { Scorecard, ScorecardProps } from './Scorecard';

const defaultProps: ScorecardProps = {
  candidateName: 'Candidate',
  rollNumber: 'JEE20270001',
  examTitle: 'JEE Main Mock Test (CBT)',
  score: 184,
  maxScore: 300,
  accuracy: 82.5,
  correct: 49,
  incorrect: 12,
  unattempted: 14,
  markedForReview: 3,
  totalQuestions: 75,
  timeTakenSeconds: 7420,
  subjectStats: [
    { subject: 'Physics', score: 64, maxScore: 100, correct: 17, incorrect: 4, unattempted: 4, total: 25 },
    { subject: 'Chemistry', score: 72, maxScore: 100, correct: 19, incorrect: 4, unattempted: 2, total: 25 },
    { subject: 'Mathematics', score: 48, maxScore: 100, correct: 13, incorrect: 4, unattempted: 8, total: 25 },
  ],
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="Scorecard"
      component={Scorecard}
      durationInFrames={180}
      fps={30}
      width={1280}
      height={720}
      defaultProps={defaultProps}
    />
  );
};
