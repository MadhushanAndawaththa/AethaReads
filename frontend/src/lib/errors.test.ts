import { expect, it } from 'vitest';
import { ApiError } from './api';
import { errorText } from './errors';
import { createTranslator } from './i18n';

it('explains the usual failures in the language of the menus', () => {
  const t = createTranslator('si');
  const text = (status: number, code = '') => errorText(new ApiError('Said in English', status, code), t);
  expect(text(401, 'wrong_login')).toBe(t('wrongLogin'));
  expect(text(400, 'link_expired')).toBe(t('linkExpired'));
  expect(text(401)).toBe(t('signInFirst'));
  expect(text(429)).toBe(t('waitAndTry'));
  expect(text(500)).toBe(t('errorTitle'));
  for (const status of [0, 502, 503, 504]) expect(text(status)).toBe(t('noConnection'));
  // What only the server knows is better in English than not at all.
  expect(text(400)).toBe('Said in English');
  expect(errorText(new TypeError('x is undefined'), t)).toBe(t('errorTitle'));
});

it('tells a suspended person why, and how to object', () => {
  const t = createTranslator('ta');
  const text = (reason: string) => errorText(new ApiError(reason, 403, 'suspended'), t);
  expect(text('spam')).toBe(`${t('accountSuspended')} ${t('reasonWas', { reason: t('report_spam') })} ${t('objection')}`);
  expect(text('Three stories from one book')).toContain('Three stories from one book');
  expect(text('')).toBe(`${t('accountSuspended')} ${t('objection')}`);
});
