/**
 * Cookie & age consent storage helpers — browser only.
 */

export const AGE_CONSENT_KEY = 'hanym_age_consent';
export const AGE_CONSENT_COOKIE = 'hanym_age_consent';
/** Event window yang dipancarkan saat status persetujuan usia berubah. */
export const AGE_CONSENT_EVENT = 'hanym:age-consent-changed';

export function isAgeConsented(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const ls = window.localStorage.getItem(AGE_CONSENT_KEY) === 'true';
    const cookie =
      document.cookie
        .split('; ')
        .some((row) => row.startsWith(`${AGE_CONSENT_COOKIE}=true`)) ?? false;
    return ls || cookie;
  } catch {
    return false;
  }
}

export function setAgeConsentValue(value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AGE_CONSENT_KEY, String(value));
    document.cookie = `${AGE_CONSENT_COOKIE}=${value}; path=/; max-age=${
      365 * 24 * 60 * 60
    }; SameSite=Lax`;
  } catch {
    // localStorage / cookie tidak tersedia — tetap diam.
  }
  window.dispatchEvent(
    new CustomEvent(AGE_CONSENT_EVENT, { detail: { accepted: value } }),
  );
}
