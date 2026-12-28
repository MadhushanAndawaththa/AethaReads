import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heldPress } from '@/lib/account';
import { api, ApiError } from '@/lib/api';
import type { Chapter, NovelLanguage, User } from '@/lib/types';
import { ConfirmFirstProvider } from './AccountPress';
import { ChapterEditor, markWords } from './ChapterEditor';

const router = { push: vi.fn(), replace: vi.fn() };
let user: Partial<User> | null = null;
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('./AuthProvider', () => ({ useAuth: () => ({ user, refreshUser: vi.fn() }) }));
HTMLDialogElement.prototype.showModal = function open() { this.open = true; };
HTMLDialogElement.prototype.close = function close() { this.open = false; };

const LONG = 'The last bus to Kandy leaves at nine, and nobody is on it.';
const V1 = '2026-01-01T08:00:00.000001Z';
const V2 = '2026-01-01T09:00:00.000002Z';
const V3 = '2026-01-01T10:00:00.000003Z';

const chapterOf = (more: Partial<Chapter> = {}) => ({
  id: 'c1', novel_id: 'n1', chapter_number: 1, title: 'The bus', content_md: LONG, author_note: '', status: 'draft', updated_at: V1, ...more,
}) as Chapter;

const novelIn = (language: NovelLanguage) => ({ id: 'n1', slug: 'the-bus', language, novel_type: 'web_novel' as const });

const box = () => screen.getByLabelText<HTMLTextAreaElement>('Chapter text');
const title = () => screen.getByLabelText<HTMLInputElement>('Chapter title');
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const write = (text: string) => fireEvent.change(box(), { target: { value: text } });
const copyOf = (key: string) => JSON.parse(localStorage.getItem(`aetha-draft-${key}`) ?? 'null');
const keepCopy = (key: string, copy: object) => localStorage.setItem(`aetha-draft-${key}`, JSON.stringify(copy));

const update = vi.spyOn(api, 'updateChapter');
const create = vi.spyOn(api, 'createChapter');
const current = vi.spyOn(api, 'getChapterForEdit');

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  [update, create, current, router.replace].forEach((mock) => mock.mockReset());
  user = null;
  window.history.replaceState(null, '', '/dashboard/novel/n1/chapter/new');
});
afterEach(() => { vi.useRealTimers(); });

describe('writing a chapter', () => {
  it('keeps up with a fast writer who types Sinhala with English letters', async () => {
    localStorage.setItem('aetha-singlish', '1');
    render(<ChapterEditor novel={novelIn('si')} />);
    // Without a pause between the keys: the next letter arrives before the browser has drawn the last word.
    const user = userEvent.setup({ delay: null });
    await user.type(box(), 'mama gedhara yanavaa. api kathaa karamu');
    expect(box()).toHaveValue('මම ගෙදර යනවා. අපි කතා karamu');
    await user.tab();
    expect(box()).toHaveValue('මම ගෙදර යනවා. අපි කතා කරමු');
  });

  it('puts a word into the middle of Sinhala text where the caret is', async () => {
    localStorage.setItem('aetha-singlish', '1');
    render(<ChapterEditor novel={novelIn('si')} />);
    const user = userEvent.setup({ delay: null });
    write('මම යනවා');
    await user.type(box(), 'gedhara heta ', { initialSelectionStart: 3, initialSelectionEnd: 3 });
    expect(box()).toHaveValue('මම ගෙදර හෙට යනවා');
  });

  it('turns the title into Sinhala too, without the capital letters phones like to add', async () => {
    localStorage.setItem('aetha-singlish', '1');
    render(<ChapterEditor novel={novelIn('si')} />);
    const user = userEvent.setup({ delay: null });
    await user.type(title(), 'mama gedhara');
    await user.tab();
    expect(title()).toHaveValue('මම ගෙදර');
    for (const field of [title(), box()]) expect(field).toHaveAttribute('autocapitalize', 'none');
  });

  it('leaves English words alone that were not typed just now', async () => {
    localStorage.setItem('aetha-singlish', '1');
    render(<ChapterEditor novel={novelIn('bilingual')} />);
    const user = userEvent.setup({ delay: null });
    write('Meet me at KFC');
    box().focus();
    box().setSelectionRange(14, 14);
    await user.tab();
    expect(box()).toHaveValue('Meet me at KFC');
  });

  it('goes from the title to the text with Enter, and publishes nothing', async () => {
    render(<ChapterEditor novel={novelIn('en')} />);
    const user = userEvent.setup({ delay: null });
    write(LONG);
    await user.type(title(), 'The bus{Enter}');
    expect(box()).toHaveFocus();
    expect(create).not.toHaveBeenCalled();
  });

  it('makes the selected words bold and keeps them selected', async () => {
    render(<ChapterEditor novel={novelIn('en')} />);
    const user = userEvent.setup({ delay: null });
    write('the last bus');
    box().focus();
    box().setSelectionRange(4, 9); // the space behind the word came along
    await user.click(screen.getByLabelText('Bold'));
    expect(box()).toHaveValue('the **last** bus');
    expect(box()).toHaveFocus();
    expect(box().value.slice(box().selectionStart, box().selectionEnd)).toBe('last');
    await user.click(screen.getByLabelText('Italic'));
    expect(box()).toHaveValue('the ***last*** bus');
  });

  it('puts the signs around the words of every line', () => {
    expect(markWords('one\n\n two \n- three\n> 1. four', '**')).toBe('**one**\n\n **two** \n- **three**\n> 1. **four**');
    expect(markWords('one\n- \n', '*')).toBe('*one*\n- \n');
  });

  it('starts a heading or a quote at the beginning of the line', async () => {
    render(<ChapterEditor novel={novelIn('en')} />);
    const user = userEvent.setup({ delay: null });
    write('One\nTwo');
    box().focus();
    box().setSelectionRange(6, 6);
    await user.click(screen.getByLabelText('Heading'));
    expect(box()).toHaveValue('One\n## Two');
    await user.keyboard('!');
    expect(box()).toHaveValue('One\n## Tw!o');
    box().setSelectionRange(0, 0);
    await user.click(screen.getByLabelText('Quote'));
    expect(box()).toHaveValue('> One\n## Tw!o');
  });
});

describe('text that was not saved', () => {
  it('comes back, and goes away when the writer does not want it', async () => {
    keepCopy('c1', { title: 'The bus', content: `${LONG} More.`, note: '', base: V1 });
    render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf()} />);
    expect(box()).toHaveValue(`${LONG} More.`);
    press('Discard it');
    expect(box()).toHaveValue(LONG);
    expect(screen.queryByText('We restored text you had not saved.')).toBeNull();
    expect(copyOf('c1')).toBeNull();
  });

  it('never covers a newer version: the writer sees both and chooses', async () => {
    update.mockResolvedValue(chapterOf({ updated_at: V3 }));
    keepCopy('c1', { title: 'The bus', content: `${LONG} On my phone.`, note: '', base: V1 });
    render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf({ content_md: `${LONG} At home.`, updated_at: V2 })} />);
    expect(box()).toHaveValue(`${LONG} At home.`);

    // Nothing can be saved before that.
    press('Save draft');
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    expect(update).not.toHaveBeenCalled();

    press('See the other version');
    expect(box()).toHaveValue(`${LONG} On my phone.`);
    press('See the other version');
    expect(box()).toHaveValue(`${LONG} At home.`);
    press('See the other version');
    press('Keep this one');
    press('Save draft');
    await waitFor(() => expect(update).toHaveBeenCalledWith('c1', V2, expect.objectContaining({ content_md: `${LONG} On my phone.`, status: 'draft' })));
  });

  it('is kept on the device after a pause, and forgotten when the change is taken back', () => {
    vi.useFakeTimers();
    render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf({ status: 'published' })} />);
    write(`${LONG} More.`);
    act(() => { vi.advanceTimersByTime(1_100); });
    expect(copyOf('c1')).toMatchObject({ content: `${LONG} More.`, base: V1 });
    write(LONG);
    act(() => { vi.advanceTimersByTime(1_100); });
    expect(copyOf('c1')).toBeNull();
  });

  it('goes to the site by itself only when it is a draft that the writer has changed here', async () => {
    vi.useFakeTimers();
    update.mockImplementation(async (_id, _base, body) => chapterOf({ ...body, updated_at: V2 }));

    keepCopy('c1', { title: 'The bus', content: `${LONG} Restored.`, note: '', base: V1 });
    const restored = render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf()} />);
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    restored.unmount();

    const published = render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf({ id: 'c2', status: 'published' })} />);
    write(`${LONG} For readers.`);
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    published.unmount();
    expect(update).not.toHaveBeenCalled();

    render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf({ id: 'c3' })} />);
    write(`${LONG} More.`);
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith('c3', V1, expect.objectContaining({ content_md: `${LONG} More.`, status: 'draft' }));
    expect(copyOf('c3')).toBeNull();
  });
});

describe('saving a chapter', () => {
  it('stops at a version from another window and overwrites nothing', async () => {
    update.mockRejectedValue(new ApiError('changed', 409));
    current.mockResolvedValue(chapterOf({ content_md: `${LONG} At home.`, updated_at: V2 }));
    render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf()} />);
    write(`${LONG} On my phone.`);
    press('Save draft');
    await screen.findByText(/This text was also changed somewhere else/);
    expect(box()).toHaveValue(`${LONG} On my phone.`);
    expect(update).toHaveBeenCalledTimes(1);
    press('See the other version');
    expect(box()).toHaveValue(`${LONG} At home.`);
  });

  it('recognises its own text when the answer to it was lost', async () => {
    update.mockRejectedValueOnce(new ApiError('No connection', 0));
    render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf()} />);
    write(`${LONG} One.`);
    press('Save draft');
    await screen.findByRole('alert');

    update.mockRejectedValueOnce(new ApiError('changed', 409)).mockResolvedValueOnce(chapterOf({ updated_at: V3 }));
    current.mockResolvedValue(chapterOf({ content_md: `${LONG} One.`, updated_at: V2 }));
    write(`${LONG} One. Two.`);
    press('Save draft');
    await waitFor(() => expect(update).toHaveBeenLastCalledWith('c1', V2, expect.objectContaining({ content_md: `${LONG} One. Two.` })));
    expect(screen.queryByText('See the other version')).toBeNull();
  });

  it('does not take a chapter offline that went online in the meantime', async () => {
    update.mockRejectedValueOnce(new ApiError('changed', 409));
    current.mockResolvedValue(chapterOf({ status: 'published', updated_at: V2 }));
    render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf({ status: 'scheduled', published_at: '2026-01-01T08:30:00Z' })} />);
    write(`${LONG} More.`);
    press('Save draft');
    await screen.findByText(/This was published in the meantime/);
    expect(update).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
  });

  it('adds a new chapter once, even after a lost answer and a closed page', async () => {
    create.mockRejectedValue(new ApiError('No connection', 0));
    const first = render(<ChapterEditor novel={novelIn('en')} />);
    fireEvent.change(title(), { target: { value: 'The bus' } });
    write(LONG);
    press('Publish');
    await screen.findByRole('alert');
    press('Publish');
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    first.unmount();

    create.mockResolvedValue(chapterOf({ status: 'published' }));
    const second = render(<ChapterEditor novel={novelIn('en')} />);
    expect(box()).toHaveValue(LONG);
    press('Publish');
    await waitFor(() => expect(router.replace.mock.calls).toEqual([['/novel/the-bus/1']]));
    // That page is on its way: a second press must not add another chapter.
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(new Set(create.mock.calls.map(([, id]) => id)).size).toBe(1);
    second.unmount();
    expect(copyOf('new-n1')).toBeNull();
  });

  it('gives the next chapter an id of its own after the restored one was thrown away', async () => {
    create.mockRejectedValue(new ApiError('No connection', 0));
    keepCopy('new-n1', { title: 'The bus', content: LONG, note: '', sentAs: 'sent-before' });
    render(<ChapterEditor novel={novelIn('en')} />);
    press('Discard it');
    expect(box()).toHaveValue('');
    fireEvent.change(title(), { target: { value: 'Another' } });
    write(`Another one. ${LONG}`);
    press('Save draft');
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][1]).not.toBe('sent-before');
    expect(copyOf('new-n1').sentAs).toBe(create.mock.calls[0][1]);
  });

  it('keeps the chapter as a draft while the email address is not confirmed, and publishes it as soon as it is', async () => {
    user = { email: 'nimal@example.test', email_verified: false };
    create.mockRejectedValueOnce(new ApiError('confirm first', 403, 'confirm_email')).mockImplementation(async (_novel, id) => chapterOf({ id }));
    update.mockImplementation(async (id) => chapterOf({ id, status: 'published', updated_at: V2 }));
    const page = () => <ConfirmFirstProvider><ChapterEditor novel={novelIn('en')} /></ConfirmFirstProvider>;
    const { rerender } = render(page());
    fireEvent.change(title(), { target: { value: 'The bus' } });
    write(LONG);
    press('Publish');
    expect(await screen.findByRole('dialog')).toHaveTextContent(/^Confirm your email ?Your text is saved as a draft\. .*nimal@example\.test.* “Publish” is then done for you\./);
    expect(create.mock.calls.map(([, , body]) => body.status)).toEqual(['published', 'draft']);
    expect(router.replace).not.toHaveBeenCalled();
    // The email opens another tab, and its button leads to the draft.
    const [[, id]] = create.mock.calls;
    expect(heldPress()?.path).toBe(`/dashboard/chapter/${id}/edit`);

    user = { ...user, email_verified: true };
    rerender(page());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/novel/the-bus/1'));
    expect(update.mock.calls).toEqual([[id, V1, expect.objectContaining({ status: 'published', content_md: LONG })]]);
    expect(heldPress()).toBeNull();
  });

  it('leaves the writer in the text after saving a new draft, and sends what follows to the same chapter', async () => {
    create.mockImplementation(async (_novel, id) => chapterOf({ id }));
    update.mockImplementation(async (id) => chapterOf({ id, status: 'published', updated_at: V2 }));
    render(<ChapterEditor novel={novelIn('en')} />);
    fireEvent.change(title(), { target: { value: 'The bus' } });
    write(LONG);
    press('Save draft');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled());
    const [[, id]] = create.mock.calls;
    // Opened again, this address leads to the draft and not to an empty page.
    expect(window.location.search).toBe(`?draft=${id}`);
    expect(router.replace).not.toHaveBeenCalled();
    expect(box()).toHaveValue(LONG);

    write(`${LONG} At last.`);
    fireEvent(document, new Event('visibilitychange'));
    press('Publish');
    await waitFor(() => expect(router.replace.mock.calls).toEqual([['/novel/the-bus/1']]));
    expect(create).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0].slice(0, 2)).toEqual([id, V1]);
  });

  it('goes to the studio with the date when a chapter is to come out later, and stays for changes to what is out', async () => {
    update.mockImplementation(async (id, _base, body) => chapterOf({ id, status: body.status, published_at: body.publish_at, updated_at: V2 }));
    const { unmount } = render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf()} />);
    fireEvent.click(screen.getByLabelText('Schedule'));
    fireEvent.change(screen.getByLabelText(/Publish at/), { target: { value: '2099-01-05T18:30' } });
    press('Schedule');
    await waitFor(() => expect(router.replace.mock.calls).toEqual([['/dashboard/novel/n1']]));
    unmount();
    render(<ChapterEditor novel={novelIn('en')} chapter={chapterOf({ id: 'c2', status: 'published' })} />);
    write(`${LONG} At last.`);
    press('Save changes');
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled());
    expect(router.replace).toHaveBeenCalledTimes(1);
  });
});
