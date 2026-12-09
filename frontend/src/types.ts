export type QuestionType = 'mcq' | 'numerical';

export type QuestionStatus =
  | 'not_visited'
  | 'not_answered'
  | 'answered'
  | 'marked_review'
  | 'answered_marked';

export interface Question {
  number: number;
  subject: string;
  section?: string;
  type: QuestionType;
  question_latex: string;
  options: Record<string, string>;
  correct_answer: string | null;
  answer_source?: 'pdf_key' | 'ai_solved' | null;
  explanation?: string | null;
  page_number: number;
  diagram_url?: string | null;
  page_image_url?: string | null;
}

export interface ParsedPaper {
  job_id: string;
  exam_title: string;
  total_pages: number;
  total_questions: number;
  subjects: string[];
  parser_used: string;
  has_answer_key: boolean;
  questions: Question[];
}

export interface ExamConfig {
  candidateName: string;
  rollNumber: string;
  durationMinutes: number;
  positiveMarks: number;
  negativeMarks: number;
  numericalNegativeMarks: number;
}

export interface QuestionResponseState {
  answer: string;
  status: QuestionStatus;
  timeSpentSeconds: number;
}

export interface SubjectStat {
  subject: string;
  score: number;
  maxScore: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  total: number;
}
