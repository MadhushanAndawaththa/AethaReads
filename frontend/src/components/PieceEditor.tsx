'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { languageOf } from '@/lib/speech';
import type { NovelLanguage, User } from '@/lib/types';
import { TextEditor } from './ChapterEditor';
import { useI18n } from './I18nProvider';
import { CoverField, DescriptionField, GenreField, LanguageField, splitTags, TagsField, useFields, WarningField } from './StoryFields';
import { useChapterDraft } from './useChapterDraft';

/** A new short story or poem: one title and one text, published from one page. Only in the browser. */
export function PieceEditor({ type, user }: { type: 'short_story' | 'poetry'; user: User }) {
  const { locale } = useI18n();
  const router = useRouter();
  const [values, field] = useFields({ description: '', cover_url: '', genre_ids: [] as string[], warning_ids: [] as string[], tags: '' });
  const [chosen, setLanguage] = useState<NovelLanguage>();
  // Many people write Sinhala with English menus, so their words decide until they choose.
  const language = (text: string) => chosen ?? languageOf(text) ?? locale;
  const slug = useRef('');

  const draft = useChapterDraft({
    name: `new-${type}-${user.id}`,
    // The work and its text share one id. Sent again after a lost answer, neither appears twice.
    create: async (id, body) => {
      const made = await api.createPiece({
        ...values, id, title: body.title, novel_type: type, language: language(`${body.title} ${body.content_md}`), tags: splitTags(values.tags), chapter: { id, ...body },
      });
      slug.current = made.slug;
      return made.chapter;
    },
    // What is published opens as readers see it, ready to be shared.
    onCreated: ({ novel_id: novelId, status }) => router.push(status === 'published' && slug.current ? `/novel/${slug.current}/1` : `/dashboard/novel/${novelId}`),
  });

  return (
    <TextEditor
      draft={draft} language={language(`${draft.text.title} ${draft.text.content}`)} whole verse={type === 'poetry'}
      above={<div className="mb-4 max-w-56"><LanguageField value={language(`${draft.text.title} ${draft.text.content}`)} onChange={setLanguage} /></div>}
      details={<>
        {type === 'short_story' && <DescriptionField {...field('description')} />}
        <TagsField {...field('tags')} />
        <CoverField title={draft.text.title} author={user.display_name || user.username} {...field('cover_url')} />
      </>}
    >
      <div className="mb-3 space-y-5">
        {type === 'short_story' && <GenreField {...field('genre_ids')} />}
        <WarningField {...field('warning_ids')} />
      </div>
    </TextEditor>
  );
}
