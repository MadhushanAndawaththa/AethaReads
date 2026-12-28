import type { MessageKey } from './i18n';

export type ChapterPublicationStatus = 'draft' | 'published' | 'scheduled';

export const MAX_CHAPTER_LETTERS = 200_000;

// The same rules as validateChapterSubmission in the backend, for a quicker answer.
const htmlPattern = /<\/?(script|iframe|object|embed|form|input|button|style|link|meta)[\s/>]/i;
const markdownNoisePattern = /[>#*_~\-[\]()!`\s]/g;

/** What is wrong with a chapter, or null when it can be saved. */
export function getChapterEditorialError({ title, content, status, publishAt }: {
  title: string;
  content: string;
  status: ChapterPublicationStatus;
  publishAt?: string;
}): MessageKey | null {
  if (!title.trim() || !content.trim()) return 'chapterNeedsText';
  if ([...content].length > MAX_CHAPTER_LETTERS) return 'chapterTooLong';
  if (status === 'draft') return null;

  if (htmlPattern.test(content)) return 'chapterHasHtml';
  if ([...content.replace(markdownNoisePattern, '')].length < 20) return 'chapterTooShort';

  if (status === 'scheduled') {
    const time = publishAt ? new Date(publishAt).getTime() : NaN;
    if (Number.isNaN(time)) return 'chapterNeedsTime';
    if (time <= Date.now()) return 'chapterTimePast';
  }
  return null;
}
