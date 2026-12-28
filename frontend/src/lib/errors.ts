import { ApiError } from './api';
import type { MessageKey, Translate } from './i18n';
import { moderated } from './utils';

// Reasons the server gives a code for, because people meet them often.
const REASONS: Record<string, MessageKey> = {
  wrong_login: 'wrongLogin',
  email_taken: 'emailTaken',
  name_taken: 'nameTaken',
  wrong_password: 'wrongPassword',
  wrong_name: 'wrongName',
  confirm_email: 'confirmEmailFirst',
  link_expired: 'linkExpired',
};

/**
 * What to tell somebody when a request failed. The server explains itself in English only,
 * so the usual reasons are said here, in the language of the menus.
 */
export function errorText(err: unknown, t: Translate): string {
  if (!(err instanceof ApiError)) return t('errorTitle');
  if (err.code === 'suspended') return moderated('accountSuspended', err.message, t);
  if (REASONS[err.code]) return t(REASONS[err.code]);
  if (err.status === 401) return t('signInFirst');
  if (err.status === 429) return t('waitAndTry');
  if (err.status === 500) return t('errorTitle');
  return err.status === 0 || err.status > 500 ? t('noConnection') : err.message;
}
