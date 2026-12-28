import { expect, it } from 'vitest';
import { roundTop } from './NovelStatistics';

it('ends the scale of a chart at a round number', () => {
  expect([0, 1, 2, 3, 5, 9, 10, 11, 21, 41, 61, 99, 100, 230, 1500].map(roundTop)).toEqual([2, 2, 2, 4, 6, 10, 10, 20, 40, 60, 80, 100, 100, 400, 2000]);
});
