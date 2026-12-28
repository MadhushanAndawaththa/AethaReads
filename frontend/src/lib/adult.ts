// Stories with sexual content stay out of every list until a visitor says they are 18
// or older. The answer is a cookie, so pages made on the server know it too.
export const ADULT_COOKIE = 'aetha_adult';

/** What this browser has chosen. On the server, ask adultAllowed() in adult-server.ts. */
export const showsAdult = () => typeof document !== 'undefined' && document.cookie.split('; ').includes(`${ADULT_COOKIE}=1`);

export function setAdult(on: boolean): void {
  document.cookie = `${ADULT_COOKIE}=${on ? 1 : ''}; path=/; max-age=${on ? 31_536_000 : 0}; samesite=lax`;
}
