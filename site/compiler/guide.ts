// A question's guide: an authored account of how someone can work through
// the situation, with each reading noted beside the moment its judgment
// contributes. The guide's prose is editorial. A short excerpt from the
// essay may appear where its exact words help; it is quoted, credited, and
// checked against the essay at build time.
//
// The account is a sequence of units. Each unit is one or more paragraphs
// with one linked {phrase}, and a note on the reading that phrase leads to.
// A question may also name the reading its account follows most closely; the
// guide then opens and closes with that reading. `src/lib/attachments/guides.ts`
// draws the joining strokes between phrases and notes when the margin has room.
import { resumeHref } from './edition.ts';
import type { Excerpt, GuideReading, Question, ReadingNote, ResolvedGuide, Segment } from './types.ts';

interface Context {
  sourcePage(source: string): { title: string; publicUrl: string };
  story: {
    find(section: string, text: string): string[];
    links(id: string): { href: string; text: string }[];
    placeName(id: string): string;
  };
}

const phrase = /\{([^{}]*)\}/g;
const anyBrace = /[{}]/;
const plain = (text: string) => text.replace(phrase, '$1');
const spaced = (text: string) => text.replace(/\s+/g, ' ').trim();

export function resolveGuide(question: Question, { sourcePage, story }: Context): ResolvedGuide {
  const fail = (message: string) => { throw new Error(`Question ${question.id}: ${message}`); };
  for (const [name, text] of [['situation', question.situation], ['lead', question.lead], ['closing', question.closing]]) {
    if (!text?.trim() || anyBrace.test(text)) fail(`its ${name} must be plain prose`);
  }
  const cue = question.cue;
  if (!cue?.section || !cue.text?.trim() || anyBrace.test(cue.text)) fail('its cue must name a chapter and plain source text');
  const locations = story.find(cue.section, spaced(cue.text));
  if (locations.length !== 1) fail(`its cue must occur once in ${cue.section}, found ${locations.length}`);
  const passage = locations[0];
  function reading([source, role]: ReadingNote): GuideReading {
    const { title, publicUrl } = sourcePage(source);
    if (!role.trim() || anyBrace.test(role)) fail('a note is plain prose');
    return { title, publicUrl, role, href: publicUrl + '?question=' + question.id, alsoIn: [] };
  }
  const main = question.reading && reading(question.reading);
  const units = question.guide.map((unit, index) => {
    const where = `guide unit ${index + 1}`;
    const note = reading(unit.note);
    const quote = unit.quote && excerpt(unit.quote, note, where);
    const paragraphs = (unit.text || []).map(segments);
    const phrases = [...(quote?.segments ?? []), ...paragraphs.flat()].filter(part => 'phrase' in part).length;
    if (phrases !== 1) fail(`${where} must link exactly one {phrase} to its note, found ${phrases}`);
    return { note, quote, paragraphs };
  });
  const readings = [...(main ? [main] : []), ...units.map(unit => unit.note)];
  if (new Set(readings.map(reading => reading.publicUrl)).size !== readings.length) {
    fail('a reading appears once in its guide');
  }
  const next = main && { href: main.href, text: `Read ${main.title}` };
  return { passage, next, lead: question.lead, closing: question.closing, main, units, readings };

  function excerpt({ section, text }: Excerpt, note: GuideReading, where: string) {
    const words = spaced(plain(text));
    const found = story.find(section, words);
    if (found.length !== 1) fail(`${where}: its excerpt must occur once in ${section}, found ${found.length}`);
    const parts = segments(text);
    for (const part of parts.filter(part => 'phrase' in part)) {
      const linked = story.links(found[0]).some(link => link.href === note.publicUrl && spaced(link.text) === spaced(part.phrase));
      if (!linked) fail(`${where}: the quoted phrase “${part.phrase}” must be the essay's own link to ${note.title}`);
    }
    const [passage] = found;
    return { passage, segments: parts, href: resumeHref(passage), label: 'Building together · ' + story.placeName(passage) };
  }
  function segments(text: string) {
    const parts: Segment[] = [];
    let last = 0;
    for (const match of text.matchAll(phrase)) {
      if (match.index > last) parts.push({ text: text.slice(last, match.index) });
      if (!match[1].trim()) fail('a {phrase} needs words');
      parts.push({ phrase: match[1] });
      last = match.index + match[0].length;
    }
    if (last < text.length) parts.push({ text: text.slice(last) });
    if (parts.some(part => 'text' in part && anyBrace.test(part.text))) fail(`unbalanced braces in “${text}”`);
    return parts;
  }
}
