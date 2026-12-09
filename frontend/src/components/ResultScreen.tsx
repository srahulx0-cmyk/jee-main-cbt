import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  MinusCircle,
  Film,
  Download,
  RotateCcw,
  Loader2,
  KeyRound,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import {
  ExamConfig,
  ParsedPaper,
  QuestionResponseState,
  SubjectStat,
} from '../types';
import { MathText } from './MathText';
import { SolutionPaperViewer } from './SolutionPaperViewer';
import { apiUrl } from '../api';

interface ResultScreenProps {
  paper: ParsedPaper;
  config: ExamConfig;
  responses: Record<number, QuestionResponseState>;
  timeTakenSeconds: number;
  onRetake: () => void;
  onNewPaper: () => void;
}

const normalizeAns = (val: string | null | undefined): string => {
  if (!val) return '';
  return val.trim().toUpperCase();
};

const isAnswerMatch = (given: string, correct: string | null, type: 'mcq' | 'numerical'): boolean => {
  if (!given || !correct) return false;
  if (type === 'numerical') {
    const gNum = Number(given);
    const cNum = Number(correct);
    if (!Number.isNaN(gNum) && !Number.isNaN(cNum)) {
      return Math.abs(gNum - cNum) <= 0.01;
    }
  }
  return normalizeAns(given) === normalizeAns(correct);
};

export const ResultScreen: React.FC<ResultScreenProps> = ({
  paper,
  config,
  responses,
  timeTakenSeconds,
  onRetake,
  onNewPaper,
}) => {
  const [customAnswers, setCustomAnswers] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    paper.questions.forEach((q) => {
      if (q.correct_answer) map[q.number] = q.correct_answer;
    });
    return map;
  });
  const [customExplanations, setCustomExplanations] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    paper.questions.forEach((q) => {
      if (q.explanation) map[q.number] = q.explanation;
    });
    return map;
  });
  const [answerSources, setAnswerSources] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    paper.questions.forEach((q) => {
      if (q.answer_source) map[q.number] = q.answer_source;
    });
    return map;
  });
  const [solvingAll, setSolvingAll] = useState(false);
  const [solvingOne, setSolvingOne] = useState<number | null>(null);
  const [showKeyEditor, setShowKeyEditor] = useState(false);
  const [filter, setFilter] = useState<'all' | 'correct' | 'incorrect' | 'unattempted'>('all');
  const [renderingVideo, setRenderingVideo] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  const evaluation = useMemo(() => {
    let totalScore = 0;
    let maxScore = 0;
    let correct = 0;
    let incorrect = 0;
    let unattempted = 0;
    let markedForReview = 0;

    const subjectMap: Record<string, SubjectStat> = {};
    paper.subjects.forEach((s) => {
      subjectMap[s] = {
        subject: s,
        score: 0,
        maxScore: 0,
        correct: 0,
        incorrect: 0,
        unattempted: 0,
        total: 0,
      };
    });

    const items = paper.questions.map((q) => {
      const resp = responses[q.number];
      const given = resp?.answer?.trim() ?? '';
      const status = resp?.status ?? 'not_visited';
      const isEvaluatedStatus = status === 'answered' || status === 'answered_marked';
      if (status === 'marked_review' || status === 'answered_marked') {
        markedForReview += 1;
      }

      const key = customAnswers[q.number] ?? q.correct_answer;
      const subj = subjectMap[q.subject] ?? (subjectMap[q.subject] = {
        subject: q.subject,
        score: 0,
        maxScore: 0,
        correct: 0,
        incorrect: 0,
        unattempted: 0,
        total: 0,
      });

      subj.total += 1;
      subj.maxScore += config.positiveMarks;
      maxScore += config.positiveMarks;

      let outcome: 'correct' | 'incorrect' | 'unattempted' | 'ungraded' = 'unattempted';
      let delta = 0;

      if (!isEvaluatedStatus || !given) {
        unattempted += 1;
        subj.unattempted += 1;
        outcome = 'unattempted';
      } else if (!key) {
        outcome = 'ungraded';
      } else if (isAnswerMatch(given, key, q.type)) {
        correct += 1;
        subj.correct += 1;
        delta = config.positiveMarks;
        outcome = 'correct';
      } else {
        incorrect += 1;
        subj.incorrect += 1;
        const neg = q.type === 'numerical' ? config.numericalNegativeMarks : config.negativeMarks;
        delta = -neg;
        outcome = 'incorrect';
      }

      totalScore += delta;
      subj.score += delta;

      return { q, given, key, outcome, delta, timeSpent: resp?.timeSpentSeconds ?? 0 };
    });

    const attempted = correct + incorrect;
    const accuracy = attempted > 0 ? (correct / attempted) * 100 : 0;

    return {
      totalScore,
      maxScore,
      correct,
      incorrect,
      unattempted,
      markedForReview,
      accuracy,
      subjectStats: Object.values(subjectMap),
      items,
    };
  }, [paper, responses, customAnswers, config]);

  const handleGenerateVideo = async () => {
    setRenderingVideo(true);
    setRenderError(null);
    try {
      const res = await fetch(apiUrl('/api/render-scorecard'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateName: config.candidateName,
          rollNumber: config.rollNumber,
          examTitle: paper.exam_title,
          score: evaluation.totalScore,
          maxScore: evaluation.maxScore,
          accuracy: Number(evaluation.accuracy.toFixed(1)),
          correct: evaluation.correct,
          incorrect: evaluation.incorrect,
          unattempted: evaluation.unattempted,
          markedForReview: evaluation.markedForReview,
          totalQuestions: paper.total_questions,
          timeTakenSeconds,
          subjectStats: evaluation.subjectStats,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Remotion video render failed.');
      }
      const data = await res.json();
      setVideoUrl(apiUrl(data.video_url));
    } catch (e: unknown) {
      setRenderError(e instanceof Error ? e.message : 'Failed to render video.');
    } finally {
      setRenderingVideo(false);
    }
  };

  const unsolvedCount = useMemo(
    () =>
      paper.questions.filter(
        (q) => !(customAnswers[q.number] ?? q.correct_answer)
      ).length,
    [paper.questions, customAnswers]
  );

  const handleSolveQuestions = async (targets: typeof paper.questions, singleNum?: number) => {
    if (targets.length === 0) return;
    if (singleNum !== undefined) setSolvingOne(singleNum);
    else setSolvingAll(true);

    try {
      const payload = targets.map((q) => ({
        ...q,
        correct_answer: customAnswers[q.number] ?? q.correct_answer ?? null,
        explanation: customExplanations[q.number] ?? q.explanation ?? null,
      }));
      const res = await fetch(apiUrl('/api/solve-missing'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: payload }),
      });
      if (!res.ok) throw new Error('Failed to solve questions.');
      const data = await res.json();
      const nextAns = { ...customAnswers };
      const nextExp = { ...customExplanations };
      const nextSrc = { ...answerSources };
      for (const uq of data.questions || []) {
        if (uq.correct_answer) nextAns[uq.number] = uq.correct_answer;
        if (uq.explanation) nextExp[uq.number] = uq.explanation;
        if (uq.answer_source) nextSrc[uq.number] = uq.answer_source;
      }
      setCustomAnswers(nextAns);
      setCustomExplanations(nextExp);
      setAnswerSources(nextSrc);
    } catch {
      // ignore quietly or keep existing state
    } finally {
      setSolvingAll(false);
      setSolvingOne(null);
    }
  };

  const filteredItems = evaluation.items.filter((it) => {
    if (filter === 'all') return true;
    return it.outcome === filter;
  });

  const mins = Math.floor(timeTakenSeconds / 60);
  const secs = timeTakenSeconds % 60;

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      <header className="bg-[#1A365D] text-white px-6 py-4 shadow">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold">{paper.exam_title} — Performance Report</h1>
            <p className="text-xs text-blue-200">
              {config.candidateName} • Roll No: {config.rollNumber} • Time Taken: {mins}m {secs}s
            </p>
          </div>
          <div className="flex items-center gap-2">
            {unsolvedCount > 0 && (
              <button
                type="button"
                disabled={solvingAll}
                onClick={() =>
                  handleSolveQuestions(
                    paper.questions.filter((q) => !(customAnswers[q.number] ?? q.correct_answer))
                  )
                }
                className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {solvingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {solvingAll ? 'Solving...' : `Solve ${unsolvedCount} Missing with AI`}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowKeyEditor((v) => !v)}
              className="px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {showKeyEditor ? 'Hide Answer Key' : 'Edit Answer Key'}
            </button>
            <button
              type="button"
              onClick={onRetake}
              className="px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retake
            </button>
            <button
              type="button"
              onClick={onNewPaper}
              className="px-3.5 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-xs font-bold cursor-pointer"
            >
              Upload New PDF
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        {/* Top Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="col-span-2 md:col-span-1 bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="text-xs font-semibold text-slate-500">TOTAL SCORE</div>
            <div className="text-3xl font-black text-blue-800 mt-1">
              {evaluation.totalScore}{' '}
              <span className="text-base font-semibold text-slate-400">
                / {evaluation.maxScore}
              </span>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="text-xs font-semibold text-slate-500">ACCURACY</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              {evaluation.accuracy.toFixed(1)}%
            </div>
          </div>
          <div className="bg-emerald-50 rounded-xl border border-emerald-200 p-5">
            <div className="text-xs font-semibold text-emerald-700">CORRECT</div>
            <div className="text-2xl font-extrabold text-emerald-800 mt-1">
              {evaluation.correct}
            </div>
          </div>
          <div className="bg-red-50 rounded-xl border border-red-200 p-5">
            <div className="text-xs font-semibold text-red-700">INCORRECT</div>
            <div className="text-2xl font-extrabold text-red-800 mt-1">
              {evaluation.incorrect}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="text-xs font-semibold text-slate-500">UNATTEMPTED</div>
            <div className="text-2xl font-extrabold text-slate-700 mt-1">
              {evaluation.unattempted}
            </div>
          </div>
        </div>

        {/* Optional Answer Key Editor */}
        {showKeyEditor && (
          <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 mb-3">
              Answer Key Editor (changes update your score immediately)
            </h2>
            <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-10 gap-2">
              {paper.questions.map((q) => (
                <div key={q.number} className="flex flex-col">
                  <label className="text-[11px] font-bold text-slate-500 mb-0.5">
                    Q{q.number}
                  </label>
                  <input
                    type="text"
                    value={customAnswers[q.number] ?? ''}
                    onChange={(e) =>
                      setCustomAnswers((prev) => ({ ...prev, [q.number]: e.target.value }))
                    }
                    placeholder={q.type === 'mcq' ? 'A-D' : 'Num'}
                    className="px-2 py-1 text-xs border border-slate-300 rounded font-mono-timer uppercase"
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Subject Breakdown + Remotion Video Scorecard */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 mb-4">Subject-Wise Breakdown</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="pb-2">Subject</th>
                  <th className="pb-2 text-center">Score</th>
                  <th className="pb-2 text-center">Correct</th>
                  <th className="pb-2 text-center">Wrong</th>
                  <th className="pb-2 text-center">Skipped</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {evaluation.subjectStats.map((s) => (
                  <tr key={s.subject}>
                    <td className="py-3 font-semibold text-slate-800">{s.subject}</td>
                    <td className="py-3 text-center font-bold text-blue-800">
                      {s.score} / {s.maxScore}
                    </td>
                    <td className="py-3 text-center text-emerald-700 font-semibold">{s.correct}</td>
                    <td className="py-3 text-center text-red-600 font-semibold">{s.incorrect}</td>
                    <td className="py-3 text-center text-slate-500">{s.unattempted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-1">
                <Film className="w-4 h-4 text-purple-700" />
                Remotion Video Scorecard
              </div>
              <p className="text-xs text-slate-500 mb-4">
                Render an animated 720p MP4 scorecard reel of your JEE Main result using Remotion.
              </p>

              {videoUrl ? (
                <div className="space-y-3">
                  <video
                    src={videoUrl}
                    controls
                    autoPlay
                    className="w-full rounded-lg border border-slate-200 bg-black"
                  />
                  <a
                    href={videoUrl}
                    download="jee-cbt-scorecard.mp4"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                  >
                    <Download className="w-4 h-4" />
                    Download MP4 Scorecard
                  </a>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={renderingVideo}
                  onClick={handleGenerateVideo}
                  className="w-full py-3 px-4 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {renderingVideo ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Rendering Remotion Video...
                    </>
                  ) : (
                    <>
                      <Film className="w-4 h-4" />
                      Generate Animated Scorecard (MP4)
                    </>
                  )}
                </button>
              )}

              {renderError && (
                <div className="mt-3 p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{renderError}</span>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Question-by-Question Review */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <h2 className="text-sm font-bold text-slate-900">Question-by-Question Review</h2>
            <div className="flex items-center gap-1.5 text-xs">
              {(['all', 'correct', 'incorrect', 'unattempted'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-3 py-1 rounded-full font-semibold capitalize cursor-pointer ${
                    filter === tab
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {filteredItems.map(({ q, given, key, outcome, delta, timeSpent }) => (
              <div key={q.number} className="py-5 first:pt-2 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">Q{q.number}.</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                      {q.subject}
                    </span>
                    {outcome === 'correct' && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" /> +{delta}
                      </span>
                    )}
                    {outcome === 'incorrect' && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-red-600">
                        <XCircle className="w-4 h-4" /> {delta}
                      </span>
                    )}
                    {outcome === 'unattempted' && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                        <MinusCircle className="w-4 h-4" /> Unattempted
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-slate-500">Time: {timeSpent}s</span>
                </div>

                <div className="text-sm text-slate-800">
                  <MathText text={q.question_latex} />
                </div>

                {q.diagram_url && (
                  <img
                    src={apiUrl(q.diagram_url)}
                    alt={`Q${q.number} diagram`}
                    className="max-h-48 border border-slate-200 rounded p-1 bg-slate-50"
                  />
                )}

                <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                  <span>
                    Your Answer:{' '}
                    <strong className="text-slate-900">{given || '—'}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    Correct Answer:{' '}
                    <strong className="text-emerald-700">{key || 'Not in PDF'}</strong>
                    {(answerSources[q.number] ?? q.answer_source) === 'ai_solved' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-semibold">
                        AI Verified
                      </span>
                    )}
                    {(answerSources[q.number] ?? q.answer_source) === 'pdf_key' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                        Official Key
                      </span>
                    )}
                    {!key && (
                      <button
                        type="button"
                        disabled={solvingOne === q.number}
                        onClick={() => handleSolveQuestions([q], q.number)}
                        className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {solvingOne === q.number ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        {solvingOne === q.number ? 'Solving...' : 'Solve with AI'}
                      </button>
                    )}
                  </span>
                </div>

                {(customExplanations[q.number] ?? q.explanation) && (
                  <div className="space-y-2">
                    <SolutionPaperViewer
                      question={q}
                      correctAnswer={key}
                      explanation={(customExplanations[q.number] ?? q.explanation)!}
                    />
                    <details className="p-3 rounded-lg bg-blue-50 border border-blue-100 text-xs text-slate-700">
                      <summary className="cursor-pointer font-bold text-blue-900 select-none">
                        Show Text / LaTeX Explanation
                      </summary>
                      <div className="mt-2">
                        <MathText text={(customExplanations[q.number] ?? q.explanation)!} />
                      </div>
                    </details>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
};
