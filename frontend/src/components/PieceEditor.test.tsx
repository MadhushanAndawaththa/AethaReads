import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/lib/api';
import type { Chapter, ContentWarning, Genre, Novel, User } from '@/lib/types';
import { PieceEditor } from './PieceEditor';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const user = { id: 'u1', username: 'nimal', display_name: 'Nimal' } as User;
const POEM = 'වැස්ස එනකොට\nඅම්මා මතක් වෙනවා.\n\nරෙදි වැලේ\nමගේ ඉස්කෝලේ ඇඳුම';

const create = vi.spyOn(api, 'createPiece');
const answer = (status: string) => ({ id: 'n1', slug: 'vaessa', chapter: { id: 'n1', novel_id: 'n1', status, title: '', updated_at: 'v1' } }) as Novel & { chapter: Chapter };

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.clear();
  push.mockReset();
  create.mockReset();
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
    await waitFor(() => expect(push).toHaveBeenCalledWith('/novel/vaessa/1'));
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

  it('sends the same poem again when no answer came, and leaves a draft in the studio', async () => {
    create.mockRejectedValueOnce(new ApiError('No connection', 0)).mockResolvedValue(answer('draft'));
    render(<PieceEditor type="poetry" user={user} />);
    fill('Title', 'Rain');
    fill('Text', 'Rain on the roof, and nobody home.');
    press('Save draft');
    await screen.findByRole('alert');
    expect(push).not.toHaveBeenCalled();
    press('Save draft');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard/novel/n1'));
    const [[first], [second]] = create.mock.calls;
    expect(second.id).toBe(first.id);
    expect(second.chapter.id).toBe(first.id);
  });
});
