import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/lib/api';
import type { Challenge, Chapter, ContentWarning, Genre, Novel, NovelWithGenres, User } from '@/lib/types';
import { PieceEditor } from './PieceEditor';

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('./AccountPress', () => ({ useConfirmFirst: () => () => {}, useHeldPress: () => {} }));

const user = { id: 'u1', username: 'nimal', display_name: 'Nimal' } as User;
const POEM = 'වැස්ස එනකොට\nඅම්මා මතක් වෙනවා.\n\nරෙදි වැලේ\nමගේ ඉස්කෝලේ ඇඳුම';

const create = vi.spyOn(api, 'createPiece');
const answer = (status: string) => ({ id: 'n1', slug: 'vaessa', chapter: { id: 'n1', novel_id: 'n1', chapter_number: 1, status, title: '', updated_at: 'v1' } }) as Novel & { chapter: Chapter };

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.clear();
  router.replace.mockReset();
  create.mockReset();
  window.history.replaceState(null, '', '/dashboard/novel/new?type=poetry');
  vi.spyOn(api, 'getGenres').mockResolvedValue({ data: [{ id: 'g1', name: 'Horror', slug: 'horror' } as Genre] });
  vi.spyOn(api, 'getContentWarnings').mockResolvedValue({ data: [{ id: 'w1', name: 'Self-harm', slug: 'self-harm' } as ContentWarning] });
});

describe('a short story or a poem on one page', () => {
  it('goes online with one press, in the language it is written in, and opens as readers see it', async () => {
    create.mockResolvedValue(answer('published'));
    render(<PieceEditor type="poetry" user={user} />);
    fill('Title', 'වැස්ස එනකොට');
    fill('Text', POEM);
    expect(screen.getByLabelText('Language of the text')).toHaveValue('si');
    press('Publish');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/novel/vaessa/1'));
    const [sent] = create.mock.calls[0];
    expect(sent).toMatchObject({ title: 'වැස්ස එනකොට', novel_type: 'poetry', language: 'si', chapter: { id: sent.id, title: 'වැස්ස එනකොට', content_md: POEM, status: 'published' } });
  });

  it('asks a poet for no genre and no description', async () => {
    const { unmount } = render(<PieceEditor type="poetry" user={user} />);
    await screen.findByRole('button', { name: 'Self-harm' });
    expect(screen.queryByText('Genre')).toBeNull();
    expect(screen.queryByLabelText(/^Description/)).toBeNull();
    unmount();
    render(<PieceEditor type="short_story" user={user} />);
    expect(await screen.findByRole('button', { name: 'Horror' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Description/)).toBeInTheDocument();
  });

  it('stays with the language the writer chose', () => {
    render(<PieceEditor type="short_story" user={user} />);
    fill('Language of the text', 'bilingual');
    fill('Text', POEM);
    expect(screen.getByLabelText('Language of the text')).toHaveValue('bilingual');
  });

  it('turns English letters into Sinhala from the first word on', async () => {
    render(<PieceEditor type="poetry" user={user} />);
    const writer = userEvent.setup({ delay: null });
    const helper = screen.getByLabelText('Type Sinhala with English letters');
    await writer.click(helper);
    expect(screen.getByLabelText('Language of the text')).toHaveValue('si');
    await writer.type(screen.getByLabelText('Text'), 'mama gedhara yanavaa ');
    expect(screen.getByLabelText('Text')).toHaveValue('මම ගෙදර යනවා ');
    expect(helper).toBeChecked();
    expect(screen.getByLabelText('Language of the text')).toHaveValue('si');
  });

  it('recognises English that was pasted, also with the helper on', () => {
    localStorage.setItem('aetha-singlish', '1');
    render(<PieceEditor type="short_story" user={user} />);
    fill('Text', 'The rain fell on the road for a long time.');
    expect(screen.getByLabelText('Language of the text')).toHaveValue('en');
    fill('Language of the text', 'en');
    expect(screen.queryByLabelText('Type Sinhala with English letters')).toBeNull();
  });

  it('sends the same poem again when no answer came, and stays with the draft', async () => {
    create.mockRejectedValueOnce(new ApiError('No connection', 0)).mockResolvedValue(answer('draft'));
    render(<PieceEditor type="poetry" user={user} />);
    fill('Title', 'Rain');
    fill('Text', 'Rain on the roof, and nobody home.');
    press('Save draft');
    await screen.findByRole('alert');
    press('Save draft');
    await waitFor(() => expect(window.location.search).toBe('?type=poetry&draft=n1'));
    expect(router.replace).not.toHaveBeenCalled();
    const [[first], [second]] = create.mock.calls;
    expect(second.id).toBe(first.id);
    expect(second.chapter.id).toBe(first.id);
  });

  it('brings along what was answered about it after the first save', async () => {
    create.mockResolvedValue(answer('draft'));
    const about = vi.spyOn(api, 'updateNovel').mockResolvedValue({} as Novel);
    const text = vi.spyOn(api, 'updateChapter').mockResolvedValue({ ...answer('published').chapter, updated_at: 'v2' });
    render(<PieceEditor type="poetry" user={user} />);
    fill('Title', 'Rain');
    fill('Text', 'Rain on the roof, and nobody home.');
    press('Save draft');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled());
    press('Self-harm');
    press('Publish');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/novel/vaessa/1'));
    expect(about.mock.calls).toEqual([['n1', expect.objectContaining({ warning_ids: ['w1'], language: 'en' })]]);
    // The warning is there before the first reader can be.
    expect(about.mock.invocationCallOrder[0]).toBeLessThan(text.mock.invocationCallOrder[0]);
  });

  it('opens a draft with all that is known about it, and sends that again only when it changes', async () => {
    const about = vi.spyOn(api, 'updateNovel').mockClear();
    const text = vi.spyOn(api, 'updateChapter').mockResolvedValue({ ...answer('draft').chapter, updated_at: 'v2' });
    const novel = { id: 'n1', slug: 'vaessa', title: 'Rain', language: 'bilingual', description: 'Wet.', tags: ['rain', 'home'], genres: [], warnings: [{ id: 'w1' }] } as unknown as NovelWithGenres;
    render(<PieceEditor type="short_story" user={user} novel={novel} chapter={{ ...answer('draft').chapter, title: 'Rain', content_md: 'Rain on the roof.' }} />);
    expect(await screen.findByRole('button', { name: 'Self-harm' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Language of the text')).toHaveValue('bilingual');
    expect(screen.getByLabelText(/^Tags/)).toHaveValue('rain, home');
    fill('Text', 'Rain on the roof, and nobody home.');
    press('Save draft');
    await waitFor(() => expect(text).toHaveBeenCalled());
    expect(about).not.toHaveBeenCalled();
  });

  it('is entered in the challenge it is written for, in the language of that', async () => {
    create.mockResolvedValue(answer('published'));
    render(<PieceEditor type="poetry" user={user} challenge={{ slug: 'short-ones', language: 'si' } as Challenge} />);
    expect(screen.queryByLabelText('Language of the text')).toBeNull();
    fill('Title', 'වැස්ස එනකොට');
    fill('Text', POEM);
    press('Publish');
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toMatchObject({ challenge: 'short-ones', language: 'si' });
  });
});
