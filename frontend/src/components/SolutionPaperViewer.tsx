import React, { useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, X, Download, Maximize2 } from 'lucide-react';
import { Question } from '../types';

interface SolutionPaperViewerProps {
  question: Question;
  correctAnswer: string | null;
  explanation: string;
}

interface PenLine {
  text: string;
  ink: 'blue' | 'magenta' | 'green';
  underline?: boolean;
  boxed?: boolean;
}

/** Convert LaTeX snippets into natural handwritten teacher notation */
function latexToHandwritten(raw: string): string {
  let s = raw.replace(/\$\$/g, '').replace(/\$/g, '');
  s = s.replace(/\\left/g, '').replace(/\\right/g, '');
  s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1) / ($2)');
  s = s.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
  s = s.replace(/\\times/g, '×');
  s = s.replace(/\\cdot/g, '·');
  s = s.replace(/\\div/g, '÷');
  s = s.replace(/\\pm/g, '±');
  s = s.replace(/\\implies/g, '⇒');
  s = s.replace(/\\Rightarrow/g, '⇒');
  s = s.replace(/\\rightarrow/g, '→');
  s = s.replace(/\\to/g, '→');
  s = s.replace(/\\theta/g, 'θ');
  s = s.replace(/\\alpha/g, 'α');
  s = s.replace(/\\beta/g, 'β');
  s = s.replace(/\\gamma/g, 'γ');
  s = s.replace(/\\Delta/g, 'Δ');
  s = s.replace(/\\pi/g, 'π');
  s = s.replace(/\\omega/g, 'ω');
  s = s.replace(/\\mu/g, 'μ');
  s = s.replace(/\\lambda/g, 'λ');
  s = s.replace(/\\circ/g, '°');
  s = s.replace(/\\degree/g, '°');
  s = s.replace(/\\leq/g, '≤');
  s = s.replace(/\\geq/g, '≥');
  s = s.replace(/\\neq/g, '≠');
  s = s.replace(/\\approx/g, '≈');
  s = s.replace(/\\text\{([^{}]+)\}/g, '$1');
  s = s.replace(/\\mathrm\{([^{}]+)\}/g, '$1');
  s = s.replace(/\\vec\{([^{}]+)\}/g, '$1⃗');
  s = s.replace(/\^2\b/g, '²');
  s = s.replace(/\^3\b/g, '³');
  s = s.replace(/\\,/g, ' ');
  s = s.replace(/\\([a-zA-Z]+)/g, '$1');
  s = s.replace(/[{}]/g, '');
  return s.replace(/\s+/g, ' ').trim();
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildPenLines(explanation: string, correctAnswer: string | null): PenLine[] {
  const cleaned = latexToHandwritten(explanation);
  // Split into natural sentences / steps
  const rawSteps = cleaned
    .split(/(?:\.\s+|\n+|;\s+)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const penLines: PenLine[] = [];
  rawSteps.forEach((step, idx) => {
    const wrapped = wrapText(step, 54);
    const isLast = idx === rawSteps.length - 1;
    const ink: PenLine['ink'] =
      idx % 2 === 0 ? 'blue' : 'magenta';
    wrapped.forEach((line, lIdx) => {
      penLines.push({
        text: line,
        ink: isLast ? 'magenta' : ink,
        underline: idx === 1 && lIdx === wrapped.length - 1,
      });
    });
  });

  if (correctAnswer) {
    penLines.push({
      text: `∴ Correct Answer: (${correctAnswer})`,
      ink: 'green',
      boxed: true,
    });
  }

  return penLines;
}

const INK_HEX: Record<PenLine['ink'], string> = {
  blue: '#1D4ED8',
  magenta: '#9D174D',
  green: '#15803D',
};

export const SolutionPaperViewer: React.FC<SolutionPaperViewerProps> = ({
  question,
  correctAnswer,
  explanation,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const svgRef = useRef<SVGSVGElement>(null);

  const paperData = useMemo(() => {
    const qClean = latexToHandwritten(question.question_latex);
    const qLines = wrapText(`Q${question.number}. ${qClean}`, 68);
    const penLines = buildPenLines(explanation, correctAnswer);

    const hasOptions = question.type === 'mcq' && Object.keys(question.options || {}).length > 0;
    const headerHeight = 48 + qLines.length * 24 + (hasOptions ? 58 : 16);
    const bodyHeight = Math.max(120, penLines.length * 34 + 54);
    const totalHeight = headerHeight + bodyHeight + 30;

    return { qLines, penLines, hasOptions, headerHeight, totalHeight };
  }, [question, explanation, correctAnswer]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    setZoom((z) => Math.min(5, Math.max(0.6, Number((z + delta).toFixed(2)))));
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgRef.current);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Q${question.number}_solution_sheet.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderPaperSvg = (interactiveRef?: React.RefObject<SVGSVGElement>) => {
    const W = 820;
    const H = paperData.totalHeight;
    const optEntries = ['A', 'B', 'C', 'D']
      .filter((k) => question.options?.[k])
      .map((k) => `(${k}) ${latexToHandwritten(question.options[k]).slice(0, 32)}`);

    return (
      <svg
        ref={interactiveRef}
        viewBox={`0 0 ${W} ${H}`}
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-auto block select-none"
        style={{ backgroundColor: '#FFFFFF' }}
      >
        {/* Subtle Paper Background & Faint Notebook Rules */}
        <rect x="0" y="0" width={W} height={H} fill="#FFFFFF" />
        <line x1="56" y1="0" x2="56" y2={H} stroke="#FECDD3" strokeWidth="1.5" />
        {Array.from({ length: Math.floor(H / 34) }).map((_, i) => (
          <line
            key={i}
            x1="0"
            y1={paperData.headerHeight + i * 34}
            x2={W}
            y2={paperData.headerHeight + i * 34}
            stroke="#F1F5F9"
            strokeWidth="1"
          />
        ))}

        {/* Subtle Watermark Circle (like PW/coaching sheet) */}
        <g opacity="0.06" transform={`translate(${W - 180}, ${H / 2 + 20})`}>
          <circle cx="0" cy="0" r="115" fill="none" stroke="#0F172A" strokeWidth="14" />
          <text
            x="0"
            y="14"
            textAnchor="middle"
            fontFamily="Georgia, serif"
            fontWeight="700"
            fontSize="54"
            fill="#0F172A"
          >
            CBT
          </text>
        </g>

        {/* Printed Question Header */}
        <g fontFamily="Georgia, 'Times New Roman', serif" fill="#0F172A">
          {paperData.qLines.map((line, i) => (
            <text key={i} x="72" y={36 + i * 24} fontSize="17.5" fontWeight={i === 0 ? '600' : '400'}>
              {line}
            </text>
          ))}

          {paperData.hasOptions && (
            <g fontSize="16">
              {optEntries[0] && (
                <text x="72" y={36 + paperData.qLines.length * 24 + 8}>
                  {optEntries[0]}
                </text>
              )}
              {optEntries[1] && (
                <text x="410" y={36 + paperData.qLines.length * 24 + 8}>
                  {optEntries[1]}
                </text>
              )}
              {optEntries[2] && (
                <text x="72" y={36 + paperData.qLines.length * 24 + 34}>
                  {optEntries[2]}
                </text>
              )}
              {optEntries[3] && (
                <text x="410" y={36 + paperData.qLines.length * 24 + 34}>
                  {optEntries[3]}
                </text>
              )}
            </g>
          )}
        </g>

        {/* Divider */}
        <line
          x1="72"
          y1={paperData.headerHeight - 10}
          x2={W - 36}
          y2={paperData.headerHeight - 10}
          stroke="#CBD5E1"
          strokeWidth="1"
          strokeDasharray="4 4"
        />

        {/* Handwritten Pen-on-Paper Solution */}
        <g fontFamily="'Kalam', 'Segoe Print', cursive" fontSize="22" fontWeight="700">
          {paperData.penLines.map((pl, idx) => {
            const y = paperData.headerHeight + 24 + idx * 34;
            const color = INK_HEX[pl.ink];
            return (
              <g key={idx}>
                {pl.boxed && (
                  <rect
                    x="76"
                    y={y - 24}
                    width={Math.min(W - 120, pl.text.length * 13 + 28)}
                    height="34"
                    rx="6"
                    fill="#DCFCE7"
                    stroke="#15803D"
                    strokeWidth="2"
                  />
                )}
                <text x="86" y={y} fill={color}>
                  {pl.text}
                </text>
                {pl.underline && (
                  <path
                    d={`M 84 ${y + 6} Q ${84 + pl.text.length * 6} ${y + 9} ${Math.min(
                      W - 60,
                      84 + pl.text.length * 11.5
                    )} ${y + 5}`}
                    fill="none"
                    stroke={color}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                )}
              </g>
            );
          })}
        </g>
      </svg>
    );
  };

  return (
    <div className="mt-2 space-y-2">
      {/* Inline Crisp Paper Preview + Open Zoom Button */}
      <div className="border border-slate-300 rounded-lg overflow-hidden bg-white shadow-sm">
        <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-700">
            Pen-on-Paper Solution (HD Vector — Zero Blur Zoom)
          </span>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Zoom In / Out
          </button>
        </div>

        <div
          className="max-h-72 overflow-y-auto cursor-zoom-in"
          onClick={() => {
            setZoom(1.25);
            setPan({ x: 0, y: 0 });
            setModalOpen(true);
          }}
        >
          {renderPaperSvg()}
        </div>
      </div>

      {/* Interactive Pan & Zoom Lightbox (100% - 500% Zero-Blur Vector SVG) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 flex flex-col">
          {/* Toolbar */}
          <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
            <div className="text-sm font-bold">
              Q{question.number} — Pen-on-Paper Solution ({Math.round(zoom * 100)}%)
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.3).toFixed(2))))}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono-timer w-14 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(5, Number((z + 0.3).toFixed(2))))}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download HD Sheet
              </button>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded bg-red-600 hover:bg-red-500 cursor-pointer ml-2"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Pan & Wheel-Zoom Viewport */}
          <div
            className={`flex-1 overflow-hidden flex items-center justify-center p-6 ${
              dragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
            onWheel={handleWheel}
            onMouseDown={(e) => {
              setDragging(true);
              dragStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
            }}
            onMouseMove={(e) => {
              if (!dragging) return;
              setPan({
                x: e.clientX - dragStart.current.x,
                y: e.clientY - dragStart.current.y,
              });
            }}
            onMouseUp={() => setDragging(false)}
            onMouseLeave={() => setDragging(false)}
          >
            <div
              className="w-full max-w-3xl shadow-2xl rounded-lg overflow-hidden border border-slate-700"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
                transition: dragging ? 'none' : 'transform 120ms ease-out',
              }}
            >
              {renderPaperSvg(svgRef)}
            </div>
          </div>

          <div className="py-2 text-center text-xs text-slate-400 bg-slate-900 border-t border-slate-800">
            Scroll mouse wheel to Zoom (up to 500%) • Drag anywhere to Pan • Vector SVG stays razor-sharp with zero blur
          </div>
        </div>
      )}
    </div>
  );
};
