import type { annotation, initial } from './marginalia.ts';
import type { editionNote } from './edition.ts';

export interface RouteEntry {
  sourcePath: string;
  role: 'story' | 'editorial' | 'reading';
  slug: string;
  publicUrl: string;
  physicalFile: string;
  legacyRedirects: string[];
}

export interface RouteManifest {
  routes: RouteEntry[];
  bySource: Map<string, RouteEntry>;
  byUrl: Map<string, RouteEntry>;
  carryable: Set<string>;
}

export interface PassageMeta {
  excerpt: string;
  chapter: string;
  section: string;
}

export interface SectionHeading {
  id: string;
  title: string;
  number: string;
}

export type MarginalNoteData = typeof annotation & {
  initial: typeof initial;
  beforeHtml: string;
  anchorHtml: string;
  afterHtml: string;
  stanceHref: string;
  relationship: { evaluating: string; forming: string };
};

export type StoryBlock =
  | { type: 'prose'; html: string }
  | { type: 'opening'; editionNote: typeof editionNote; copyHtml: string }
  | { type: 'annotation'; note: MarginalNoteData }
  | { type: 'return'; reflectionHtml: string };

export interface Excerpt { section: string; text: string }
export type ReadingNote = [source: string, role: string];
export interface Question {
  id: string;
  question: string;
  short: string;
  situation: string;
  cue: Excerpt;
  lead: string;
  closing: string;
  reading?: ReadingNote;
  plate?: boolean;
  guide: { quote?: Excerpt; text?: string[]; note: ReadingNote }[];
}

export interface GuideReading {
  title: string;
  publicUrl: string;
  href: string;
  role: string;
  alsoIn: { target: string; text: string }[];
}

export type Segment = { text: string } | { phrase: string };
export interface GuideUnit {
  note: GuideReading;
  quote?: { passage: string; segments: Segment[]; href: string; label: string };
  paragraphs: Segment[][];
}

export interface ResolvedGuide {
  passage: string;
  lead: string;
  closing: string;
  main?: GuideReading;
  next?: { href: string; text: string };
  units: GuideUnit[];
  readings: GuideReading[];
}

export interface QuestionEntrance extends Pick<Question, 'id' | 'question' | 'short' | 'situation' | 'plate'> {
  passage: string;
  guide: ResolvedGuide;
}

export interface IndexEntry {
  title: string;
  publicUrl: string;
  gloss: string;
  locators: { label: string; href: string; ariaLabel: string; title: string }[];
  see: { label: string; href: string }[];
}

export interface IndexGroup {
  id: string;
  heading: string;
  about: string;
  entries: IndexEntry[];
}

export interface PageMetadata {
  titleTag: string;
  description: string;
  canonical: string;
  og: {
    type: 'article'; siteName: string; title: string; description: string; url: string;
    image: string; width: number; height: number; alt: string;
  };
  twitterCard: 'summary_large_image';
}

export type CompiledPage = {
  route: RouteEntry;
  title: string;
  description: string;
  readingKind: string | null;
  sections: SectionHeading[];
  pageMeta: PageMetadata;
  bodyClasses: string[];
  besideQuestions: { id: string; question: string; role: string }[];
} & (
  | { role: 'story'; blocks: StoryBlock[] }
  | { role: 'reading' | 'editorial'; titleHtml: string; introHtml: string; restHtml: string }
);

export interface CompiledEdition {
  manifest: RouteManifest;
  pages: CompiledPage[];
  passages: Record<string, PassageMeta>;
  returnAnchor: string;
  citations: Map<string, string[]>;
  referrers: Map<string, Set<string>>;
  entrances: QuestionEntrance[];
  entrancesFor: Map<string, QuestionEntrance[]>;
  indexGroups: IndexGroup[];
}

export interface VercelConfig {
  framework: null;
  buildCommand: null;
  installCommand: null;
  outputDirectory: '.';
  cleanUrls: false;
  trailingSlash: false;
  redirects: { source: string; destination: string; permanent: true }[];
  rewrites: { source: string; destination: string }[];
}
