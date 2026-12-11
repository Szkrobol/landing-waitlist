// assets/lib.js
// Logika formularza zapisu. Bez zależności, wspólna dla przeglądarki i testów w Node.
// Eksporty są czystymi funkcjami, żeby dały się sprawdzić bez uruchamiania strony.

export const LIMITY = {
  email: 254,
  firma: 120,
  zrodlo: 40,
};

// Prosty, celowo ostry wzorzec: jeden znak @, kropka w domenie, bez spacji.
const WZOR_EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export function normalizujEmail(wartosc) {
  return String(wartosc ?? '').trim().toLowerCase();
}

export function normalizujFirme(wartosc) {
  return String(wartosc ?? '').trim().replace(/\s+/g, ' ');
}

export function poprawnyEmail(wartosc) {
  const email = normalizujEmail(wartosc);
  if (email.length === 0 || email.length > LIMITY.email) return false;
  if (email.includes('..')) return false;
  return WZOR_EMAIL.test(email);
}

/**
 * Walidacja po stronie klienta. Lustrzana wobec ograniczeń tabeli w Supabase.
 * Zwraca listę błędów per pole, żeby dało się je pokazać przy konkretnym inpucie.
 */
export function walidujZapis({ email, firma = '', zgoda = false } = {}) {
  const bledy = {};
  const emailNorm = normalizujEmail(email);
  const firmaNorm = normalizujFirme(firma);

  if (emailNorm.length === 0) {
    bledy.email = 'Podaj adres e-mail.';
  } else if (!poprawnyEmail(emailNorm)) {
    bledy.email = 'Ten adres nie wygląda na poprawny. Sprawdź, czy nie ma spacji i czy jest kropka w domenie.';
  }

  if (firmaNorm.length > LIMITY.firma) {
    bledy.firma = `Nazwa firmy może mieć maksymalnie ${LIMITY.firma} znaków.`;
  }

  if (zgoda !== true) {
    bledy.zgoda = 'Bez tej zgody nie możemy zapisać adresu na listę.';
  }

  return {
    ok: Object.keys(bledy).length === 0,
    bledy,
    dane: { email: emailNorm, firma: firmaNorm },
  };
}

/**
 * Treść wysyłana do Supabase. Tylko znane pola, bez zgadywania.
 * `zgoda` jest zawsze true, bo formularz bez zgody nie przechodzi walidacji.
 */
export function zbudujPayload({ email, firma = '', zrodlo = 'landing' } = {}) {
  const firmaNorm = normalizujFirme(firma);
  const zrodloNorm = String(zrodlo ?? 'landing').trim().slice(0, LIMITY.zrodlo) || 'landing';
  return {
    email: normalizujEmail(email),
    firma: firmaNorm.length > 0 ? firmaNorm : null,
    zgoda: true,
    zrodlo: zrodloNorm,
  };
}

/**
 * Wersja awaryjna bez bazy: gotowa treść w kliencie poczty.
 * Działa bez JavaScriptu, bez konta i bez żadnej usługi po drodze.
 */
export function zbudujMailto({ adres, email, firma = '', zrodlo = 'landing' } = {}) {
  const doKogo = String(adres ?? '').trim();
  if (!poprawnyEmail(doKogo)) {
    throw new Error('Brak poprawnego adresu kontaktowego w konfiguracji.');
  }
  const emailNorm = normalizujEmail(email);
  const firmaNorm = normalizujFirme(firma);
  const temat = 'Zapis na listę oczekujących: agent FAQ dla biur rachunkowych';
  const linie = [
    'Dzień dobry,',
    '',
    'chcę zapisać się na listę oczekujących na pilotaż agenta FAQ dla biur rachunkowych.',
    '',
    `E-mail: ${emailNorm}`,
  ];
  if (firmaNorm.length > 0) linie.push(`Firma: ${firmaNorm}`);
  linie.push(`Źródło: ${String(zrodlo ?? 'landing').trim() || 'landing'}`);
  linie.push('', 'Zgadzam się na zapis adresu i kontakt w sprawie pilotażu.');
  const body = linie.join('\n');
  return `mailto:${encodeURIComponent(doKogo)}?subject=${encodeURIComponent(temat)}&body=${encodeURIComponent(body)}`;
}

/**
 * Co powiedzieć użytkownikowi po odpowiedzi Supabase.
 * 201 i 200 to sukces, 409 to zwykle duplikat (unique index na e-mailu).
 */
export function interpretujOdpowiedz(status, tresc = '') {
  const kod = Number(status);
  if (kod === 201 || kod === 200 || kod === 204) {
    return { stan: 'ok', komunikat: '' };
  }
  if (kod === 409) {
    return { stan: 'duplikat', komunikat: 'Ten adres jest już na liście. Nie musisz robić nic więcej.' };
  }
  if (kod === 400 || kod === 422) {
    return { stan: 'blad', komunikat: 'Baza odrzuciła zapis. Sprawdź adres e-mail i spróbuj ponownie.' };
  }
  if (kod === 401 || kod === 403) {
    return { stan: 'blad', komunikat: 'Formularz nie ma poprawnego klucza do bazy. Napisz na adres kontaktowy.' };
  }
  if (kod === 429) {
    return { stan: 'blad', komunikat: 'Za dużo prób w krótkim czasie. Spróbuj za minutę.' };
  }
  const opis = String(tresc ?? '').slice(0, 200);
  return {
    stan: 'blad',
    komunikat: 'Nie udało się zapisać adresu. Spróbuj ponownie albo napisz na adres kontaktowy.',
    szczegoly: opis,
  };
}

/**
 * Tryb działania wybrany w config.js. Jeśli Supabase jest wybrany, ale brakuje
 * adresu lub klucza, schodzimy do wersji awaryjnej zamiast udawać, że zapis działa.
 */
export function wybierzTryb(config = {}) {
  const tryb = String(config.tryb ?? '').trim().toLowerCase();
  if (tryb === 'supabase') {
    const url = String(config.supabase?.url ?? '').trim();
    const klucz = String(config.supabase?.anonKey ?? '').trim();
    if (/^https?:\/\//.test(url) && klucz.length > 20) return 'supabase';
    return 'mailto';
  }
  if (tryb === 'demo') return 'demo';
  return 'mailto';
}

/** Adres endpointu REST dla tabeli waitlist. */
export function endpointWaitlist(config = {}) {
  const url = String(config.supabase?.url ?? '').trim().replace(/\/+$/, '');
  return `${url}/rest/v1/waitlist`;
}

/** Nagłówki wymagane przez Supabase REST. Klucz anon jest publiczny, chroni go RLS. */
export function naglowkiSupabase(config = {}) {
  const klucz = String(config.supabase?.anonKey ?? '').trim();
  return {
    apikey: klucz,
    Authorization: `Bearer ${klucz}`,
    'Content-Type': 'application/json',
    Prefer: 'return=minimal',
  };
}

/** Czy formularz w tej przeglądarce zapisuje naprawdę, czy tylko pokazuje stan? */
export function czyZapisPrawdziwy(tryb) {
  return tryb === 'supabase';
}

/** Skrót adresu do potwierdzenia, żeby nie wypisywać go w całości na ekranie. */
export function zamaskujEmail(email) {
  const wartosc = normalizujEmail(email);
  const at = wartosc.indexOf('@');
  if (at < 1) return wartosc;
  const lokalna = wartosc.slice(0, at);
  const domena = wartosc.slice(at + 1);
  const widoczna = lokalna.slice(0, Math.min(2, lokalna.length));
  return `${widoczna}${'*'.repeat(Math.max(1, lokalna.length - widoczna.length))}@${domena}`;
}
