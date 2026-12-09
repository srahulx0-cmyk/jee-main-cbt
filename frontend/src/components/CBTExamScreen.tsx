import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  FileText,
  Info,
  Maximize2,
  Minimize2,
  UserCircle2,
  ZoomIn,
  X,
  Eye,
  Delete,
  LayoutGrid,
} from 'lucide-react';
import {
  ExamConfig,
  ParsedPaper,
  Question,
  QuestionResponseState,
  QuestionStatus,
} from '../types';
import { MathText } from './MathText';
import { PaletteBadge } from './PaletteBadge';
import { apiUrl } from '../api';

interface CBTExamScreenProps {
  paper: ParsedPaper;
  config: ExamConfig;
  onSubmitExam: (
    responses: Record<number, QuestionResponseState>,
    timeTakenSeconds: number
  ) => void;
}

const formatCountdown = (secs: number): string => {
  const s = Math.max(0, secs);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};

export const CBTExamScreen: React.FC<CBTExamScreenProps> = ({
  paper,
  config,
  onSubmitExam,
}) => {
  const totalSeconds = config.durationMinutes * 60;
  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPaperModal, setShowPaperModal] = useState(false);
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [paletteAllSubjects, setPaletteAllSubjects] = useState(false);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);

  // Initialize response state for all questions; Q1 starts as 'not_answered' (visited)
  const [responses, setResponses] = useState<Record<number, QuestionResponseState>>(() => {
    const init: Record<number, QuestionResponseState> = {};
    paper.questions.forEach((q, idx) => {
      init[q.number] = {
        answer: '',
        status: idx === 0 ? 'not_answered' : 'not_visited',
        timeSpentSeconds: 0,
      };
    });
    return init;
  });

  const currentQuestion: Question = paper.questions[currentIndex];
  const activeSubject = currentQuestion?.subject ?? paper.subjects[0];

  // Countdown timer + per-question time tracker
  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
      if (currentQuestion) {
        setResponses((prev) => {
          const cur = prev[currentQuestion.number];
          if (!cur) return prev;
          return {
            ...prev,
            [currentQuestion.number]: {
              ...cur,
              timeSpentSeconds: cur.timeSpentSeconds + 1,
            },
          };
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [currentQuestion?.number]);

  // Auto-submit when timer hits 0
  useEffect(() => {
    if (secondsLeft === 0) {
      onSubmitExam(responses, totalSeconds);
    }
  }, [secondsLeft]);

  // Sync local input when navigating to another question
  const navigateToIndex = (nextIdx: number, updatedResponses?: Record<number, QuestionResponseState>) => {
    if (nextIdx < 0 || nextIdx >= paper.questions.length) return;
    const nextQ = paper.questions[nextIdx];
    const source = updatedResponses ?? responses;
    const nextState = source[nextQ.number];

    if (nextState && nextState.status === 'not_visited') {
      const patched = {
        ...source,
        [nextQ.number]: { ...nextState, status: 'not_answered' as QuestionStatus },
      };
      setResponses(patched);
    }

    setCurrentIndex(nextIdx);
    setSelectedAnswer(nextState?.answer ?? '');
  };

  const commitCurrent = (mode: 'save_next' | 'save_mark' | 'mark_next' | 'clear') => {
    const qNum = currentQuestion.number;
    const trimmed = selectedAnswer.trim();
    let nextStatus: QuestionStatus = 'not_answered';
    let nextAnswer = trimmed;

    if (mode === 'clear') {
      nextAnswer = '';
      nextStatus = 'not_answered';
      setSelectedAnswer('');
      setResponses((prev) => ({
        ...prev,
        [qNum]: { ...prev[qNum], answer: '', status: 'not_answered' },
      }));
      return;
    }

    if (mode === 'save_next') {
      nextStatus = trimmed ? 'answered' : 'not_answered';
    } else if (mode === 'save_mark' || mode === 'mark_next') {
      nextStatus = trimmed ? 'answered_marked' : 'marked_review';
    }

    const updated: Record<number, QuestionResponseState> = {
      ...responses,
      [qNum]: {
        ...responses[qNum],
        answer: nextAnswer,
        status: nextStatus,
      },
    };
    setResponses(updated);

    const nextIdx = (currentIndex + 1) % paper.questions.length;
    navigateToIndex(nextIdx, updated);
  };

  const handleSubjectClick = (subject: string) => {
    const idx = paper.questions.findIndex((q) => q.subject === subject);
    if (idx !== -1) {
      navigateToIndex(idx);
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const statusCounts = useMemo(() => {
    const counts: Record<QuestionStatus, number> = {
      not_visited: 0,
      not_answered: 0,
      answered: 0,
      marked_review: 0,
      answered_marked: 0,
    };
    Object.values(responses).forEach((r) => {
      counts[r.status] = (counts[r.status] || 0) + 1;
    });
    return counts;
  }, [responses]);

  const paletteQuestions = useMemo(() => {
    if (paletteAllSubjects) return paper.questions.map((q, idx) => ({ q, idx }));
    return paper.questions
      .map((q, idx) => ({ q, idx }))
      .filter((item) => item.q.subject === activeSubject);
  }, [paper.questions, activeSubject, paletteAllSubjects]);

  const handleKeypadPress = (key: string) => {
    if (key === 'CLEAR') {
      setSelectedAnswer('');
      return;
    }
    if (key === 'BACK') {
      setSelectedAnswer((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '-' && selectedAnswer.length > 0) return;
    if (key === '.' && selectedAnswer.includes('.')) return;
    if (selectedAnswer.length >= 12) return;
    setSelectedAnswer((prev) => prev + key);
  };

  if (!currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 max-w-md text-center space-y-3 shadow">
          <h2 className="font-bold text-slate-900">No Questions Available</h2>
          <p className="text-sm text-slate-600">
            Could not load questions from this PDF. Please return and upload another PDF.
          </p>
        </div>
      </div>
    );
  }

  const isLowTime = secondsLeft <= 300;
  const negMark =
    currentQuestion.type === 'numerical'
      ? config.numericalNegativeMarks
      : config.negativeMarks;

  return (
    <div className="h-screen flex flex-col bg-slate-100 overflow-hidden select-none">
      {/* Top NTA Header */}
      <header className="bg-[#1A365D] text-white px-4 py-2 flex items-center justify-between gap-3 shrink-0 shadow">
        <div className="flex items-center gap-3 min-w-0">
          <span className="px-2 py-0.5 rounded bg-white/15 text-xs font-bold tracking-wide">
            NTA CBT
          </span>
          <h1 className="text-sm font-bold truncate">{paper.exam_title}</h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPaperModal(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-xs font-medium cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Question Paper
          </button>
          <button
            type="button"
            onClick={() => setShowInstructionsModal(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-xs font-medium cursor-pointer"
          >
            <Info className="w-3.5 h-3.5" />
            Instructions
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
            title="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobilePaletteOpen(true)}
            className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-xs font-bold cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Palette</span>
          </button>

          {/* Timer Pill */}
          <div
            className={`ml-2 px-3 py-1 rounded font-mono-timer text-sm font-bold flex items-center gap-1.5 ${
              isLowTime ? 'bg-red-600 text-white animate-pulse' : 'bg-slate-900/60 text-amber-300'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{formatCountdown(secondsLeft)}</span>
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left: Subject Tabs + Question + Action Bar */}
        <div className="flex-1 flex flex-col min-w-0 bg-white border-r border-slate-300">
          {/* Subject Tabs */}
          <div className="bg-slate-100 border-b border-slate-300 px-3 pt-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {paper.subjects.map((subj) => {
              const isActive = subj === activeSubject;
              const count = paper.questions.filter((q) => q.subject === subj).length;
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => handleSubjectClick(subj)}
                  className={`px-4 py-2 text-xs font-bold rounded-t-md border-t border-l border-r transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#2B6CB0] text-white border-[#2B6CB0]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {subj} ({count})
                </button>
              );
            })}
          </div>

          {/* Question Header */}
          <div className="px-5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50 shrink-0">
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-extrabold text-slate-900">
                Question No. {currentQuestion.number}
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                {currentQuestion.type === 'mcq' ? 'Single Choice MCQ' : 'Numerical Value'}
              </span>
              {currentQuestion.section && (
                <span className="text-[11px] text-slate-500 font-medium">
                  {currentQuestion.section}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs">
              {currentQuestion.page_image_url && (
                <button
                  type="button"
                  onClick={() => setZoomImageUrl(apiUrl(currentQuestion.page_image_url!))}
                  className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  View PDF Page {currentQuestion.page_number}
                </button>
              )}
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
                +{config.positiveMarks} / -{negMark}
              </span>
            </div>
          </div>

          {/* Scrollable Question Body */}
          <div className="flex-1 overflow-y-auto p-6 select-text">
            <div className="max-w-3xl space-y-5">
              <div className="text-[15px] text-slate-900 leading-relaxed">
                <MathText text={currentQuestion.question_latex} />
              </div>

              {/* Cropped Diagram */}
              {currentQuestion.diagram_url && (
                <div className="inline-block border border-slate-200 rounded-lg p-2 bg-slate-50">
                  <img
                    src={apiUrl(currentQuestion.diagram_url)}
                    alt={`Diagram for Question ${currentQuestion.number}`}
                    className="max-h-72 object-contain cursor-zoom-in"
                    onClick={() => setZoomImageUrl(apiUrl(currentQuestion.diagram_url!))}
                  />
                  <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                    <ZoomIn className="w-3 h-3" />
                    Click diagram to enlarge
                  </div>
                </div>
              )}

              {/* MCQ Options */}
              {currentQuestion.type === 'mcq' ? (
                <div className="space-y-2.5 pt-2">
                  {['A', 'B', 'C', 'D'].map((optKey) => {
                    const optText = currentQuestion.options?.[optKey];
                    if (!optText) return null;
                    const checked = selectedAnswer === optKey;
                    return (
                      <label
                        key={optKey}
                        onClick={() => setSelectedAnswer(optKey)}
                        className={`flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                            : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q_${currentQuestion.number}`}
                          checked={checked}
                          onChange={() => setSelectedAnswer(optKey)}
                          className="mt-1 accent-blue-700 w-4 h-4 shrink-0"
                        />
                        <span className="font-bold text-sm text-slate-700 w-5 shrink-0">
                          ({optKey})
                        </span>
                        <div className="text-sm text-slate-900 flex-1">
                          <MathText text={optText} />
                        </div>
                      </label>
                    );
                  })}
                </div>
              ) : (
                /* Numerical Input + NTA Virtual Keypad */
                <div className="pt-2 max-w-xs space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Enter Numerical Answer
                    </label>
                    <input
                      type="text"
                      value={selectedAnswer}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (/^-?\d*\.?\d*$/.test(v)) setSelectedAnswer(v);
                      }}
                      placeholder="Type or use keypad"
                      className="w-full px-3 py-2 font-mono-timer text-base font-bold border-2 border-slate-300 rounded focus:outline-none focus:border-blue-600 bg-white"
                    />
                  </div>
                  <div className="bg-slate-100 border border-slate-300 rounded-lg p-2.5 grid grid-cols-3 gap-1.5">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '.', '-'].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleKeypadPress(k)}
                        className="py-2 bg-white hover:bg-blue-50 border border-slate-300 rounded font-mono-timer font-bold text-sm text-slate-800 cursor-pointer active:scale-95"
                      >
                        {k}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleKeypadPress('BACK')}
                      className="col-span-1 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded font-bold text-xs text-amber-900 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Delete className="w-3.5 h-3.5" />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => handleKeypadPress('CLEAR')}
                      className="col-span-2 py-2 bg-red-50 hover:bg-red-100 border border-red-300 rounded font-bold text-xs text-red-800 cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* NTA Bottom Action Bar */}
          <div className="px-4 py-2.5 bg-slate-100 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => commitCurrent('save_next')}
                className="px-4 py-2 rounded bg-[#2F855A] hover:bg-[#276749] text-white text-xs font-bold cursor-pointer shadow-sm"
              >
                Save &amp; Next
              </button>
              <button
                type="button"
                onClick={() => commitCurrent('clear')}
                className="px-3.5 py-2 rounded bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Clear Response
              </button>
              <button
                type="button"
                onClick={() => commitCurrent('save_mark')}
                className="px-3.5 py-2 rounded bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold cursor-pointer shadow-sm"
              >
                Save &amp; Mark for Review
              </button>
              <button
                type="button"
                onClick={() => commitCurrent('mark_next')}
                className="px-3.5 py-2 rounded bg-[#6B46C1] hover:bg-[#553C9A] text-white text-xs font-bold cursor-pointer shadow-sm"
              >
                Mark for Review &amp; Next
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => navigateToIndex(currentIndex - 1)}
                className="px-3 py-2 rounded bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                &laquo; Back
              </button>
              <button
                type="button"
                disabled={currentIndex === paper.questions.length - 1}
                onClick={() => navigateToIndex(currentIndex + 1)}
                className="px-3 py-2 rounded bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next &raquo;
              </button>
              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="ml-2 px-5 py-2 rounded bg-[#2B6CB0] hover:bg-[#1E4E8C] text-white text-xs font-bold cursor-pointer shadow-sm"
              >
                Submit
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Backdrop for Palette Drawer */}
        {mobilePaletteOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/50 lg:hidden"
            onClick={() => setMobilePaletteOpen(false)}
          />
        )}

        {/* Right Sidebar: Candidate + Legend + Question Palette (Drawer on Mobile, Static on Desktop) */}
        <aside
          className={`fixed inset-y-0 right-0 z-40 w-72 xl:w-80 bg-slate-50 flex flex-col shrink-0 overflow-hidden shadow-2xl lg:shadow-none transform transition-transform duration-200 lg:static lg:translate-x-0 ${
            mobilePaletteOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          {/* Candidate Card */}
          <div className="p-3 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center shrink-0">
                <UserCircle2 className="w-7 h-7" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">{config.candidateName}</div>
                <div className="text-[11px] text-slate-500">Roll: {config.rollNumber}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobilePaletteOpen(false)}
              className="lg:hidden p-1.5 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
              aria-label="Close Palette"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 5-State Legend */}
          <div className="p-3 border-b border-slate-200 bg-white grid grid-cols-2 gap-y-2 gap-x-2 text-[11px] shrink-0">
            <div className="flex items-center gap-1.5">
              <PaletteBadge status="answered" label={statusCounts.answered} size="sm" />
              <span className="text-slate-700">Answered</span>
            </div>
            <div className="flex items-center gap-1.5">
              <PaletteBadge status="not_answered" label={statusCounts.not_answered} size="sm" />
              <span className="text-slate-700">Not Answered</span>
            </div>
            <div className="flex items-center gap-1.5">
              <PaletteBadge status="not_visited" label={statusCounts.not_visited} size="sm" />
              <span className="text-slate-700">Not Visited</span>
            </div>
            <div className="flex items-center gap-1.5">
              <PaletteBadge status="marked_review" label={statusCounts.marked_review} size="sm" />
              <span className="text-slate-700">Marked</span>
            </div>
            <div className="col-span-2 flex items-center gap-1.5">
              <PaletteBadge
                status="answered_marked"
                label={statusCounts.answered_marked}
                size="sm"
              />
              <span className="text-slate-700">Answered &amp; Marked (Evaluated)</span>
            </div>
          </div>

          {/* Palette Header */}
          <div className="px-3 py-2 bg-[#2B6CB0] text-white flex items-center justify-between text-xs font-bold shrink-0">
            <span>{paletteAllSubjects ? 'All Questions' : activeSubject}</span>
            <button
              type="button"
              onClick={() => setPaletteAllSubjects((v) => !v)}
              className="text-[11px] underline font-medium cursor-pointer"
            >
              {paletteAllSubjects ? 'Filter Subject' : 'Show All'}
            </button>
          </div>

          {/* Palette Grid */}
          <div className="flex-1 overflow-y-auto p-3">
            <div className="grid grid-cols-5 gap-2">
              {paletteQuestions.map(({ q, idx }) => {
                const st = responses[q.number]?.status ?? 'not_visited';
                return (
                  <PaletteBadge
                    key={q.number}
                    status={st}
                    label={q.number}
                    active={idx === currentIndex}
                    onClick={() => {
                      navigateToIndex(idx);
                      setMobilePaletteOpen(false);
                    }}
                  />
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {/* Zoom Modal */}
      {zoomImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-6"
          onClick={() => setZoomImageUrl(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh] bg-white rounded-lg p-3 overflow-auto">
            <button
              type="button"
              onClick={() => setZoomImageUrl(null)}
              className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-900 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img src={zoomImageUrl} alt="Enlarged view" className="max-w-full max-h-[82vh] object-contain" />
          </div>
        </div>
      )}

      {/* Full Question Paper Modal */}
      {showPaperModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-6">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3 bg-[#1A365D] text-white flex items-center justify-between">
              <span className="font-bold text-sm">Complete Question Paper ({paper.total_questions} Questions)</span>
              <button type="button" onClick={() => setShowPaperModal(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5 divide-y divide-slate-200">
              {paper.questions.map((q, idx) => (
                <div key={q.number} className="pt-4 first:pt-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-blue-700">
                      Q{q.number}. [{q.subject}]
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPaperModal(false);
                        navigateToIndex(idx);
                      }}
                      className="text-xs text-blue-700 hover:underline font-semibold cursor-pointer"
                    >
                      Jump to Question &rarr;
                    </button>
                  </div>
                  <div className="text-sm text-slate-800">
                    <MathText text={q.question_latex} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Instructions Modal */}
      {showInstructionsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-6">
          <div className="bg-white rounded-xl max-w-xl w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-slate-900">Exam Instructions</h3>
              <button type="button" onClick={() => setShowInstructionsModal(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <ul className="text-sm text-slate-700 space-y-2 list-disc pl-5">
              <li>
                Correct Answer: <strong>+{config.positiveMarks}</strong> marks.
              </li>
              <li>
                Wrong MCQ Answer: <strong>-{config.negativeMarks}</strong> marks.
              </li>
              <li>
                Wrong Numerical Answer: <strong>-{config.numericalNegativeMarks}</strong> marks.
              </li>
              <li>
                Questions marked as <strong>Answered &amp; Marked for Review</strong> are evaluated.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-6">
          <div className="bg-white rounded-xl max-w-lg w-full overflow-hidden shadow-xl">
            <div className="px-5 py-3 bg-[#1A365D] text-white font-bold text-sm">
              Exam Summary — Confirm Submission
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-700">
                Are you sure you want to submit the test? You will not be able to change your answers after submission.
              </p>
              <table className="w-full text-xs border border-slate-200 rounded overflow-hidden">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="p-2 text-left">Subject</th>
                    <th className="p-2 text-center">Total</th>
                    <th className="p-2 text-center">Answered</th>
                    <th className="p-2 text-center">Not Answered</th>
                    <th className="p-2 text-center">Not Visited</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {paper.subjects.map((subj) => {
                    const qs = paper.questions.filter((q) => q.subject === subj);
                    const ans = qs.filter((q) =>
                      ['answered', 'answered_marked'].includes(responses[q.number]?.status)
                    ).length;
                    const notAns = qs.filter((q) =>
                      ['not_answered', 'marked_review'].includes(responses[q.number]?.status)
                    ).length;
                    const notVis = qs.filter(
                      (q) => responses[q.number]?.status === 'not_visited'
                    ).length;
                    return (
                      <tr key={subj}>
                        <td className="p-2 font-semibold">{subj}</td>
                        <td className="p-2 text-center">{qs.length}</td>
                        <td className="p-2 text-center text-emerald-700 font-bold">{ans}</td>
                        <td className="p-2 text-center text-red-600 font-bold">{notAns}</td>
                        <td className="p-2 text-center text-slate-500">{notVis}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="px-4 py-2 rounded border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Resume Test
                </button>
                <button
                  type="button"
                  onClick={() => onSubmitExam(responses, totalSeconds - secondsLeft)}
                  className="px-5 py-2 rounded bg-[#2B6CB0] hover:bg-[#1E4E8C] text-white text-xs font-bold cursor-pointer"
                >
                  Confirm &amp; Submit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
