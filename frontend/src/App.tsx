import React, { useState } from 'react';
import { ExamConfig, ParsedPaper, QuestionResponseState } from './types';
import { UploadScreen } from './components/UploadScreen';
import { InstructionsScreen } from './components/InstructionsScreen';
import { CBTExamScreen } from './components/CBTExamScreen';
import { ResultScreen } from './components/ResultScreen';

type ScreenPhase = 'upload' | 'instructions' | 'exam' | 'result';

export const App: React.FC = () => {
  const [phase, setPhase] = useState<ScreenPhase>('upload');
  const [paper, setPaper] = useState<ParsedPaper | null>(null);
  const [config, setConfig] = useState<ExamConfig>({
    candidateName: 'Aarav Sharma',
    rollNumber: 'JEE20270412',
    durationMinutes: 180,
    positiveMarks: 4,
    negativeMarks: 1,
    numericalNegativeMarks: 0,
  });
  const [finalResponses, setFinalResponses] = useState<Record<number, QuestionResponseState>>({});
  const [timeTaken, setTimeTaken] = useState(0);

  if (phase === 'upload' || !paper) {
    return (
      <UploadScreen
        config={config}
        onConfigChange={setConfig}
        onPaperReady={(parsed) => {
          setPaper(parsed);
          setPhase('instructions');
        }}
      />
    );
  }

  if (phase === 'instructions') {
    return (
      <InstructionsScreen
        paper={paper}
        config={config}
        onBack={() => setPhase('upload')}
        onStartExam={() => setPhase('exam')}
      />
    );
  }

  if (phase === 'exam') {
    return (
      <CBTExamScreen
        paper={paper}
        config={config}
        onSubmitExam={(responses, elapsed) => {
          setFinalResponses(responses);
          setTimeTaken(elapsed);
          setPhase('result');
        }}
      />
    );
  }

  return (
    <ResultScreen
      paper={paper}
      config={config}
      responses={finalResponses}
      timeTakenSeconds={timeTaken}
      onRetake={() => setPhase('instructions')}
      onNewPaper={() => {
        setPaper(null);
        setPhase('upload');
      }}
    />
  );
};

export default App;
