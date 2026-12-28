'use client';

import { useRef, useState } from 'react';
import { api, type ChapterInput } from '@/lib/api';
import { entryRefused } from '@/lib/errors';
import { languageOf } from '@/lib/speech';
import type { Challenge, Chapter, NovelLanguage, NovelWithGenres, User } from '@/lib/types';
import { TextEditor, useAfterSaving, useSinglish } from './ChapterEditor';
import { useI18n } from './I18nProvider';
import { CoverField, DescriptionField, GenreField, LanguageField, splitTags, TagsField, useFields, WarningField } from './StoryFields';
import { useToast } from './Toast';
import { useChapterDraft } from './useChapterDraft';

interface Props {
  type: 'short_story' | 'poetry';
  user: User;
  /** The work and its text, once they are on the site. */
  novel?: NovelWithGenres;
  chapter?: Chapter;
  /** What it is written for, if anything. */
  challenge?: Challenge | null;
  /** Called when a new work has arrived on the site. */
  onCreated?: () => void;
}

/** A short story or a poem: one title and one text, written and published on one page. Only in the browser. */
export function PieceEditor({ type, user, novel, chapter, challenge, onCreated }: Props) {
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const after = useAfterSaving();
  const [values, field] = useFields({
    description: novel?.description ?? '', cover_url: novel?.cover_url ?? '', tags: novel?.tags?.join(', ') ?? '',
    genre_ids: novel?.genres?.map((genre) => genre.id) ?? [], warning_ids: novel?.warnings?.map((warning) => warning.id) ?? [],
  });
  const [chosen, setLanguage] = useState<NovelLanguage | undefined>(novel?.language ?? (challenge?.language || undefined));
  const helper = useSinglish();
  // Many people write Sinhala with English menus, so their words decide until they choose. With
  // the helper on, a last word in English letters is Sinhala that is still being typed.
  const finished = (text: string) => (helper[0] ? text.replace(/[a-z]+$/i, '') : text);
  const language = (title: string, content: string) => chosen ?? languageOf(`${finished(title)} ${finished(content)}`) ?? (helper[0] ? 'si' : locale);
  const about = (title: string, content: string) => ({ ...values, language: language(title, content), tags: splitTags(values.tags) });

  const work = useRef({ id: novel?.id ?? '', slug: novel?.slug ?? '' });
  // What the site knows about the work, apart from its text.
  const known = useRef(JSON.stringify(about('', '')));

  const draft = useChapterDraft({
    name: `new-${type}-${user.id}`, chapter,
    // The work and its text share one id. Sent again after a lost answer, neither appears twice.
    create: async (id, body) => {
      const now = about(body.title, body.content_md);
      const made = await api.createPiece({ ...now, id, title: body.title, novel_type: type, challenge: challenge?.slug, chapter: { id, ...body } });
      work.current = made;
      known.current = JSON.stringify(now);
      if (made.entry_refused) toast(entryRefused(made.entry_refused, t), 'info');
      onCreated?.();
      return made.chapter;
    },
    alongside: async (body: ChapterInput) => {
      const now = about(body.title, body.content_md);
      if (JSON.stringify(now) === known.current) return;
      await api.updateNovel(work.current.id, now);
      known.current = JSON.stringify(now);
    },
    onSaved: (saved, was) => after(work.current.slug, saved, was),
  });

  return (
    <TextEditor
      draft={draft} helper={chosen === 'en' || chosen === 'ta' ? undefined : helper} whole verse={type === 'poetry'}
      due={chapter?.status === 'scheduled' ? chapter.published_at : undefined}
      // A challenge in one language has answered this already.
      above={!challenge?.language && <div className="mb-4 max-w-56"><LanguageField value={language(draft.text.title, draft.text.content)} onChange={setLanguage} /></div>}
      details={<>
        {type === 'short_story' && <DescriptionField {...field('description')} />}
        <TagsField {...field('tags')} />
        <CoverField title={draft.text.title} author={user.display_name || user.username} {...field('cover_url')} />
      </>}
    >
      <div className="mb-3 space-y-5">
        {type === 'short_story' && <GenreField {...field('genre_ids')} />}
        <WarningField {...field('warning_ids')} forChallenge={!!challenge} />
      </div>
    </TextEditor>
  );
}
