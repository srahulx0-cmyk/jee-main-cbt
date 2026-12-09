import React, { useState } from 'react';
import { ExamConfig, ParsedPaper } from '../types';
import { PaletteBadge } from './PaletteBadge';
import { ArrowLeft, Eye, UserCircle2, X } from 'lucide-react';
import { MathText } from './MathText';

interface InstructionsScreenProps {
  paper: ParsedPaper;
  config: ExamConfig;
  onBack: () => void;
  onStartExam: () => void;
}

export const InstructionsScreen: React.FC<InstructionsScreenProps> = ({
  paper,
  config,
  onBack,
  onStartExam,
}) => {
  const [agreed, setAgreed] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      {/* Top NTA Header */}
      <header className="bg-[#1A365D] text-white px-6 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-base font-bold">{paper.exam_title}</h1>
          <p className="text-xs text-blue-200">General Instructions — Computer Based Test (CBT)</p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="text-xs flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Change Paper
        </button>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
        {/* Left Instructions */}
        <div className="lg:col-span-9 p-6 lg:p-8 overflow-y-auto border-r border-slate-200">
          <h2 className="text-lg font-bold text-slate-900 border-b border-slate-200 pb-2 mb-4">
            Please read the instructions carefully
          </h2>

          <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
            <p className="font-semibold text-slate-900">General Instructions:</p>
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                Total duration of this examination is{' '}
                <strong>{config.durationMinutes} minutes</strong> for{' '}
                <strong>{paper.total_questions} questions</strong> across{' '}
                <strong>{paper.subjects.join(', ')}</strong>.
              </li>
              <li>
                The clock will be set at the server. The countdown timer in the top right corner of
                screen will display the remaining time available for you to complete the
                examination. When the timer reaches zero, the examination will end by itself.
              </li>
              <li>
                Marking Scheme: <strong>+{config.positiveMarks}</strong> for each correct answer,{' '}
                <strong>-{config.negativeMarks}</strong> for each wrong MCQ answer, and{' '}
                <strong>-{config.numericalNegativeMarks}</strong> for wrong Numerical Value answer.
              </li>
              <li>
                The Question Palette displayed on the right side of screen will show the status of
                each question using one of the following symbols:
              </li>
            </ol>

            {/* Exact 5-symbol NTA Legend */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3 my-4">
              <div className="flex items-center gap-3">
                <PaletteBadge status="not_visited" label="1" size="sm" />
                <span>You have not visited the question yet.</span>
              </div>
              <div className="flex items-center gap-3">
                <PaletteBadge status="not_answered" label="2" size="sm" />
                <span>You have not answered the question.</span>
              </div>
              <div className="flex items-center gap-3">
                <PaletteBadge status="answered" label="3" size="sm" />
                <span>You have answered the question.</span>
              </div>
              <div className="flex items-center gap-3">
                <PaletteBadge status="marked_review" label="4" size="sm" />
                <span>
                  You have NOT answered the question, but have marked the question for review.
                </span>
              </div>
              <div className="flex items-center gap-3">
                <PaletteBadge status="answered_marked" label="5" size="sm" />
                <span>
                  The question(s) "Answered and Marked for Review" will be considered for evaluation.
                </span>
              </div>
            </div>

            <p className="font-semibold text-slate-900">Navigating to a Question:</p>
            <ol className="list-decimal pl-5 space-y-1.5" start={5}>
              <li>
                Click on the question number in the Question Palette at the right of your screen to
                go to that numbered question directly.
              </li>
              <li>
                Click on <strong>Save &amp; Next</strong> to save your answer for the current question
                and then go to the next question.
              </li>
              <li>
                Click on <strong>Mark for Review &amp; Next</strong> to save your answer for the
                current question, mark it for review, and then go to the next question.
              </li>
            </ol>
          </div>

          {/* Declaration */}
          <div className="mt-8 pt-5 border-t border-slate-200 space-y-4">
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-1 w-4 h-4 accent-blue-700"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                I have read and understood the instructions. All computer hardware allotted to me are
                in proper working condition. I declare that I am not in possession of any prohibited
                devices.
              </span>
            </label>

            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={!agreed || paper.total_questions === 0}
                onClick={onStartExam}
                className="px-8 py-2.5 rounded bg-[#2B6CB0] hover:bg-[#1E4E8C] text-white font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm"
              >
                {paper.total_questions === 0 ? 'No Questions Found in PDF' : 'I am ready to begin'}
              </button>
            </div>
          </div>
        </div>

        {/* Right Candidate Profile */}
        <aside className="lg:col-span-3 bg-slate-50 p-6 flex flex-col items-center text-center">
          <div className="w-24 h-24 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center mb-3 border border-blue-200">
            <UserCircle2 className="w-16 h-16" />
          </div>
          <div className="font-bold text-slate-900 text-base">{config.candidateName}</div>
          <div className="text-xs text-slate-500 mt-1">Roll No: {config.rollNumber}</div>
          <div className="w-full border-t border-slate-200 my-5" />
          <div className="w-full text-left text-xs space-y-2 text-slate-600">
            <div className="flex justify-between">
              <span>Paper Questions:</span>
              <strong className="text-slate-900">{paper.total_questions}</strong>
            </div>
            <div className="flex justify-between">
              <span>Subjects:</span>
              <strong className="text-slate-900">{paper.subjects.length}</strong>
            </div>
            <div className="flex justify-between">
              <span>Answer Key &amp; Solutions:</span>
              <strong className="text-emerald-700">
                {paper.has_answer_key ? 'Ready' : 'Manual/Optional'}
              </strong>
            </div>
            <div className="pt-2 border-t border-slate-200 space-y-1">
              {paper.subjects.map((subj) => (
                <div key={subj} className="flex justify-between text-[11px]">
                  <span>{subj}:</span>
                  <strong className="text-slate-800">
                    {paper.questions.filter((q) => q.subject === subj).length} Qs
                  </strong>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowPreview(true)}
              className="mt-3 w-full py-2 px-3 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              Preview Extracted Questions
            </button>
          </div>
        </aside>
      </div>

      {showPreview && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-6">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3 bg-[#1A365D] text-white flex items-center justify-between">
              <span className="font-bold text-sm">
                Extracted Questions Preview ({paper.total_questions} Questions)
              </span>
              <button type="button" onClick={() => setShowPreview(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4 divide-y divide-slate-200">
              {paper.questions.map((q) => (
                <div key={q.number} className="pt-3 first:pt-0 text-sm">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-bold text-blue-800">Q{q.number}.</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                      {q.subject} • {q.type.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-slate-800">
                    <MathText text={q.question_latex} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
