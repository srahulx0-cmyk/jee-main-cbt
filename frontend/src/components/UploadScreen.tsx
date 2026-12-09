import React, { useEffect, useRef, useState } from 'react';
import { FileUp, Sparkles, Clock, Award, User, Hash, CheckCircle2, AlertCircle, Loader2, Smartphone, Server } from 'lucide-react';
import { ExamConfig, ParsedPaper } from '../types';
import { apiUrl, getServerBaseUrl, isNativeApp, setServerBaseUrl } from '../api';

interface UploadScreenProps {
  config: ExamConfig;
  onConfigChange: (next: ExamConfig) => void;
  onPaperReady: (paper: ParsedPaper) => void;
}

export const UploadScreen: React.FC<UploadScreenProps> = ({
  config,
  onConfigChange,
  onPaperReady,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [language, setLanguage] = useState<'english' | 'hindi' | 'auto'>('english');
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [serverUrl, setServerUrl] = useState(() => getServerBaseUrl());
  const [showServerConfig, setShowServerConfig] = useState(() => isNativeApp() || Boolean(getServerBaseUrl()));

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    setInstallPrompt(null);
  };

  const pollJob = async (jobId: string) => {
    let transientErrors = 0;
    while (true) {
      try {
        const res = await fetch(apiUrl(`/api/jobs/${jobId}`), {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        const text = await res.text();
        if (!res.ok || text.trim().startsWith('<')) {
          throw new Error('Transient non-JSON response');
        }
        const data = JSON.parse(text);
        transientErrors = 0;
        setProgress(data.progress ?? 10);
        setStatusMessage(data.message ?? 'Processing...');

        if (data.status === 'completed' && data.result) {
          setLoading(false);
          onPaperReady(data.result as ParsedPaper);
          return;
        }
        if (data.status === 'failed') {
          throw new Error(data.message || 'PDF extraction failed.');
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.message.includes('PDF extraction failed')) {
          throw err;
        }
        transientErrors += 1;
        if (transientErrors > 10) {
          throw new Error('Lost connection to backend while parsing PDF. Please check your internet or Server URL.');
        }
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  };

  const handleFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please select a valid PDF file (.pdf).');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError('PDF is larger than 50 MB. Please upload a smaller or compressed PDF.');
      return;
    }
    setError(null);
    setLoading(true);
    setProgress(5);
    setStatusMessage(`Uploading ${file.name}...`);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('language', language);
      const res = await fetch(apiUrl('/api/upload-pdf'), {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Upload failed.');
      }
      const { job_id } = await res.json();
      await pollJob(job_id);
    } catch (e: unknown) {
      setLoading(false);
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  };

  const handleLoadSample = async () => {
    setError(null);
    setLoading(true);
    setProgress(8);
    setStatusMessage('Loading workspace sample paper...');

    try {
      const res = await fetch(apiUrl('/api/load-sample'), { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Sample PDF could not be loaded.');
      }
      const { job_id } = await res.json();
      await pollJob(job_id);
    } catch (e: unknown) {
      setLoading(false);
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-100">
      {/* Official NTA-inspired Top Banner */}
      <header className="bg-[#1A365D] text-white shadow-md">
        <div className="max-w-6xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center font-extrabold text-lg tracking-tight">
              NTA
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">
                JEE Main CBT Simulator
              </h1>
              <p className="text-xs text-blue-200">
                Convert any PDF question paper into an authentic Computer Based Test
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallApp}
                className="px-3 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Install Android App
              </button>
            )}
            <div className="flex items-center gap-2 text-xs bg-white/10 px-3 py-1.5 rounded-full border border-white/15">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden sm:inline">AI Vision + KaTeX + Remotion Scorecard</span>
              <span className="sm:hidden">PWA Mobile Ready</span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: PDF Upload */}
        <section className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <h2 className="text-base font-bold text-slate-800 mb-1">
            1. Upload Test Paper (PDF)
          </h2>
          <p className="text-sm text-slate-500 mb-5">
            Supports JEE Main, JEE Advanced, WBJEE, coaching DPPs, and mock test PDFs with math formulas, chemical equations, and diagrams.
          </p>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            <div>
              <div className="text-xs font-bold text-slate-800">Extraction Language</div>
              <div className="text-[11px] text-slate-500">
                For bilingual PDFs, extract only your chosen language
              </div>
            </div>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-semibold">
              {([
                { id: 'english', label: 'English Only' },
                { id: 'hindi', label: 'Hindi Only' },
                { id: 'auto', label: 'Auto' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={loading}
                  onClick={() => setLanguage(opt.id)}
                  className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                    language === opt.id
                      ? 'bg-[#1A365D] text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file && !loading) handleFile(file);
            }}
            onClick={() => !loading && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-10 text-center transition-colors cursor-pointer ${
              dragging
                ? 'border-blue-600 bg-blue-50'
                : 'border-slate-300 hover:border-blue-500 hover:bg-slate-50'
            } ${loading ? 'pointer-events-none opacity-75' : ''}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />

            {loading ? (
              <div className="flex flex-col items-center">
                <Loader2 className="w-10 h-10 text-blue-700 animate-spin mb-3" />
                <p className="font-semibold text-slate-800 text-sm">{statusMessage}</p>
                <div className="w-full max-w-md bg-slate-200 h-2.5 rounded-full mt-4 overflow-hidden">
                  <div
                    className="bg-blue-700 h-full transition-all duration-500 rounded-full"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500 mt-2">{progress}% complete</p>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <div className="w-14 h-14 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center mb-3">
                  <FileUp className="w-7 h-7" />
                </div>
                <p className="font-semibold text-slate-800">
                  Drop your PDF here, or click to browse
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Questions, options, LaTeX formulas, diagrams & answer keys are extracted automatically
                </p>
              </div>
            )}
          </div>

          {error && (
            <div className="mt-4 p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-5 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-700">
                Want to try it right now?
              </p>
              <p className="text-xs text-slate-500">
                Load the workspace sample paper (`WBJEE_2027_Predicted_Mock_Paper_PC.pdf`)
              </p>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={handleLoadSample}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              Load Sample Mock Paper
            </button>
          </div>
        </section>

        {/* Right: Exam Configuration */}
        <section className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-800">
            2. Candidate & Exam Settings
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                <User className="w-3.5 h-3.5 inline mr-1" />
                Candidate Name
              </label>
              <input
                type="text"
                value={config.candidateName}
                onChange={(e) => onConfigChange({ ...config, candidateName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                <Hash className="w-3.5 h-3.5 inline mr-1" />
                Roll / Application No.
              </label>
              <input
                type="text"
                value={config.rollNumber}
                onChange={(e) => onConfigChange({ ...config, rollNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              <Clock className="w-3.5 h-3.5 inline mr-1" />
              Exam Duration (Minutes)
            </label>
            <input
              type="number"
              min={10}
              max={360}
              value={config.durationMinutes}
              onChange={(e) =>
                onConfigChange({ ...config, durationMinutes: Math.max(10, Number(e.target.value) || 180) })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Correct (+)
              </label>
              <input
                type="number"
                step="0.5"
                value={config.positiveMarks}
                onChange={(e) =>
                  onConfigChange({ ...config, positiveMarks: Number(e.target.value) || 4 })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                MCQ Wrong (-)
              </label>
              <input
                type="number"
                step="0.25"
                min={0}
                value={config.negativeMarks}
                onChange={(e) =>
                  onConfigChange({ ...config, negativeMarks: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Num Wrong (-)
              </label>
              <input
                type="number"
                step="0.25"
                min={0}
                value={config.numericalNegativeMarks}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    numericalNegativeMarks: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-600 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-blue-700" />
                Backend Server URL {isNativeApp() ? '(Required on Phone)' : '(Optional)'}
              </span>
              {!isNativeApp() && (
                <button
                  type="button"
                  onClick={() => setShowServerConfig((v) => !v)}
                  className="text-[11px] text-blue-700 font-semibold hover:underline cursor-pointer"
                >
                  {showServerConfig ? 'Hide' : 'Configure'}
                </button>
              )}
            </div>
            {showServerConfig && (
              <div className="space-y-1.5 pt-1">
                <input
                  type="url"
                  value={serverUrl}
                  onChange={(e) => {
                    setServerUrl(e.target.value);
                    setServerBaseUrl(e.target.value);
                  }}
                  placeholder="http://192.168.1.10:8000 (leave empty on same host)"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <p className="text-[11px] text-slate-500">
                  On Android APK, enter your PC&apos;s Wi-Fi IP (e.g. <code>http://192.168.x.x:8000</code>) or hosted HTTPS URL.
                </p>
              </div>
            )}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-600 space-y-1.5">
            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
              <Award className="w-4 h-4 text-blue-700" />
              Included CBT Features
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Authentic 5-state NTA Question Palette & Subject Tabs</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Virtual Numerical Keypad + KaTeX Equation Rendering</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Remotion Animated Scorecard Video Export (MP4)</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
