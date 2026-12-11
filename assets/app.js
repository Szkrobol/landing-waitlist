// assets/app.js
// Obsługa formularza zapisu. Bez frameworka, bez zależności.
// Konfigurację czytamy w momencie wysłania, żeby dała się podmienić w testach.

import {
  walidujZapis,
  zbudujPayload,
  zbudujMailto,
  interpretujOdpowiedz,
  wybierzTryb,
  endpointWaitlist,
  naglowkiSupabase,
  zamaskujEmail,
} from './lib.js';

const KLUCZ_DEMO = 'waitlist-demo';
const PROGI = { blad: 'blad', ok: 'ok' };

function konfiguracja() {
  return (typeof window !== 'undefined' && window.WAITLIST_CONFIG) || {};
}

function el(selektor, korzen = document) {
  return korzen.querySelector(selektor);
}

function ustawKomunikatPola(input, tekst) {
  const idOpisu = input.getAttribute('aria-describedby');
  const opis = idOpisu ? document.getElementById(idOpisu) : null;
  if (tekst) {
    input.setAttribute('aria-invalid', 'true');
    if (opis) {
      opis.textContent = tekst;
      opis.hidden = false;
    }
  } else {
    input.removeAttribute('aria-invalid');
    if (opis) {
      opis.textContent = '';
      opis.hidden = true;
    }
  }
}

function pokazBladFormularza(form, tekst) {
  const box = el('[data-rola="blad-formularza"]', form);
  if (!box) return;
  box.textContent = tekst;
  box.hidden = false;
  box.setAttribute('data-stan', PROGI.blad);
}

function ukryjBladFormularza(form) {
  const box = el('[data-rola="blad-formularza"]', form);
  if (!box) return;
  box.textContent = '';
  box.hidden = true;
  box.removeAttribute('data-stan');
}

function pokazSukces({ email, tryb, duplikat = false }) {
  const karta = el('[data-rola="karta-zapisu"]');
  const panel = el('[data-rola="potwierdzenie"]');
  if (!karta || !panel) return;

  const naglowek = el('[data-rola="potwierdzenie-naglowek"]', panel);
  const opis = el('[data-rola="potwierdzenie-opis"]', panel);
  const przypis = el('[data-rola="potwierdzenie-przypis"]', panel);

  if (naglowek) {
    naglowek.textContent = duplikat ? 'Ten adres już jest na liście' : 'Jesteś na liście';
  }
  if (opis) {
    const adres = zamaskujEmail(email);
    if (duplikat) {
      opis.textContent = `Adres ${adres} był już zapisany. Odezwę się, gdy pilotaż będzie gotowy do startu.`;
    } else if (tryb === 'supabase') {
      opis.textContent = `Zapisaliśmy ${adres}. Odezwę się, gdy pilotaż będzie gotowy do startu. Jedna wiadomość na temat, bez newslettera.`;
    } else if (tryb === 'mailto') {
      opis.textContent = `Otworzyliśmy Twój program pocztowy z gotową treścią dla ${adres}. Wyślij wiadomość, a adres trafi na listę.`;
    } else {
      opis.textContent = `Tryb demo: ${adres} zapisany tylko w tej przeglądarce. Nic nie zostało wysłane na serwer.`;
    }
  }
  if (przypis) {
    przypis.hidden = tryb !== 'mailto';
  }

  karta.hidden = true;
  panel.hidden = false;
  panel.setAttribute('tabindex', '-1');
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function zapisDemo(payload) {
  try {
    const istniejace = JSON.parse(window.localStorage.getItem(KLUCZ_DEMO) || '[]');
    const lista = Array.isArray(istniejace) ? istniejace : [];
    if (!lista.some((wpis) => wpis && wpis.email === payload.email)) {
      lista.push({ ...payload, utworzono: new Date().toISOString() });
      window.localStorage.setItem(KLUCZ_DEMO, JSON.stringify(lista));
    }
    return true;
  } catch {
    return false;
  }
}

async function zapisSupabase(payload, config) {
  const odpowiedz = await fetch(endpointWaitlist(config), {
    method: 'POST',
    headers: naglowkiSupabase(config),
    body: JSON.stringify(payload),
    mode: 'cors',
    credentials: 'omit',
  });
  const tresc = await odpowiedz.text();
  return interpretujOdpowiedz(odpowiedz.status, tresc);
}

function zainicjujFormularz() {
  const form = el('[data-rola="formularz"]');
  if (!form) return;

  const poleEmail = el('#email', form);
  const poleFirma = el('#firma', form);
  const poleZgoda = el('#zgoda', form);
  const polePulapka = el('#strona_www', form);
  const przycisk = el('button[type="submit"]', form);
  const etykietaPrzycisku = przycisk ? przycisk.textContent : 'Zapisz mnie na listę';

  form.addEventListener('submit', async (zdarzenie) => {
    zdarzenie.preventDefault();
    ukryjBladFormularza(form);

    // Honeypot: bot wypełnia ukryte pole. Udajemy sukces i nic nie wysyłamy.
    if (polePulapka && String(polePulapka.value || '').trim() !== '') {
      pokazSukces({ email: poleEmail ? poleEmail.value : '', tryb: 'demo' });
      return;
    }

    const wynik = walidujZapis({
      email: poleEmail ? poleEmail.value : '',
      firma: poleFirma ? poleFirma.value : '',
      zgoda: Boolean(poleZgoda && poleZgoda.checked),
    });

    ustawKomunikatPola(poleEmail, wynik.bledy.email);
    if (poleFirma) ustawKomunikatPola(poleFirma, wynik.bledy.firma);
    if (poleZgoda) ustawKomunikatPola(poleZgoda, wynik.bledy.zgoda);

    if (!wynik.ok) {
      const pierwsze = [poleEmail, poleFirma, poleZgoda].find((pole) => pole && wynik.bledy[pole.id]);
      if (pierwsze) pierwsze.focus();
      pokazBladFormularza(form, 'Popraw zaznaczone pola i wyślij ponownie.');
      return;
    }

    const config = konfiguracja();
    const tryb = wybierzTryb(config);
    const payload = zbudujPayload({ ...wynik.dane, zrodlo: 'landing' });

    if (przycisk) {
      przycisk.disabled = true;
      przycisk.textContent = 'Zapisuję...';
    }

    try {
      if (tryb === 'supabase') {
        const ocena = await zapisSupabase(payload, config);
        if (ocena.stan === 'ok') {
          pokazSukces({ email: payload.email, tryb });
        } else if (ocena.stan === 'duplikat') {
          pokazSukces({ email: payload.email, tryb, duplikat: true });
        } else {
          pokazBladFormularza(form, ocena.komunikat);
        }
      } else if (tryb === 'demo') {
        const zapisano = zapisDemo(payload);
        if (zapisano) {
          pokazSukces({ email: payload.email, tryb: 'demo' });
        } else {
          pokazBladFormularza(form, 'Przeglądarka zablokowała zapis lokalny. Napisz na adres kontaktowy.');
        }
      } else {
        const adres = String(config.kontaktEmail || '').trim();
        const link = zbudujMailto({ adres, ...payload });
        window.location.href = link;
        pokazSukces({ email: payload.email, tryb: 'mailto' });
      }
    } catch (blad) {
      const tekst = blad && blad.message ? blad.message : 'Nieznany błąd.';
      const komunikat =
        tryb === 'mailto'
          ? `Nie udało się otworzyć programu pocztowego (${tekst}). Napisz ręcznie na adres z polityki prywatności.`
          : 'Nie udało się połączyć z bazą. Sprawdź połączenie i spróbuj ponownie.';
      pokazBladFormularza(form, komunikat);
    } finally {
      if (przycisk) {
        przycisk.disabled = false;
        przycisk.textContent = etykietaPrzycisku;
      }
    }
  });

  // Błąd przy polu znika, gdy użytkownik zaczyna poprawiać wartość.
  [poleEmail, poleFirma].forEach((pole) => {
    if (!pole) return;
    pole.addEventListener('input', () => ustawKomunikatPola(pole, ''));
  });
  if (poleZgoda) {
    poleZgoda.addEventListener('change', () => ustawKomunikatPola(poleZgoda, ''));
  }

  // Kotwice z CTA ustawiają fokus na polu e-mail, żeby nie trzeba było szukać.
  document.querySelectorAll('a[href="#zapis"]').forEach((link) => {
    link.addEventListener('click', () => {
      if (poleEmail) window.setTimeout(() => poleEmail.focus({ preventScroll: true }), 260);
    });
  });
}

function uzupelnijRok() {
  const rok = el('[data-rola="rok"]');
  if (rok) rok.textContent = String(new Date().getFullYear());
}

function uzupelnijAdresKontaktowy() {
  const config = konfiguracja();
  const adres = String(config.kontaktEmail || '').trim();
  document.querySelectorAll('[data-rola="adres-kontaktowy"]').forEach((node) => {
    if (!adres) return;
    node.textContent = adres;
    if (node.tagName === 'A') node.setAttribute('href', `mailto:${adres}`);
  });
  document.querySelectorAll('[data-rola="podpis"]').forEach((node) => {
    if (config.podpis) node.textContent = String(config.podpis);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    zainicjujFormularz();
    uzupelnijRok();
    uzupelnijAdresKontaktowy();
  });
} else {
  zainicjujFormularz();
  uzupelnijRok();
  uzupelnijAdresKontaktowy();
}
