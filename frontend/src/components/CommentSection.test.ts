import { expect, it } from 'vitest';
import type { Comment } from '@/lib/types';
import { insertComment } from './CommentSection';

const comment = (id: string, path: string, parent_id?: string) => ({ id, path, parent_id }) as Comment;

it('puts a new comment first, and an answer below everything already said in its thread', () => {
  const list = [comment('a', '1'), comment('a1', '1.1', 'a'), comment('a11', '1.1.1', 'a1'), comment('b', '2'), comment('c', '10')];
  const ids = (added: Comment) => insertComment(list, added).map((item) => item.id).join(' ');
  expect(ids(comment('new', '1.2', 'a'))).toBe('a a1 a11 new b c');
  expect(ids(comment('new', '1.1.2', 'a1'))).toBe('a a1 a11 new b c');
  expect(ids(comment('new', '2.1', 'b'))).toBe('a a1 a11 b new c');
  expect(ids(comment('new', '11'))).toBe('new a a1 a11 b c');
  expect(insertComment([], comment('first', '1')).map((item) => item.id)).toEqual(['first']);
});
