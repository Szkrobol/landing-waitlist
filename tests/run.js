// tests/run.js
// Testy logiki i plików bez żadnych zależności: `node tests/run.js`.
// Nie uruchamia przeglądarki. Testy w przeglądarce są w tests/e2e.js.

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  LIMITY,
  normalizujEmail,
  normalizujFirme,
  poprawnyEmail,
  walidujZapis,
  zbudujPayload,
  zbudujMailto,
  interpretujOdpowiedz,
  wybierzTryb,
  endpointWaitlist,
  naglowkiSupabase,
  czyZapisPrawdziwy,
  zamaskujEmail,
} from '../assets/lib.js';

const KORZEN = join(dirname(fileURLToPath(import.meta.url)), '..');
const plik = (wzgledna) => readFileSync(join(KORZEN, wzgledna), 'utf8');

let przeszlo = 0;
const porazki = [];

function sprawdz(nazwa, warunek, szczegoly = '') {
  if (warunek) {
    przeszlo += 1;
  } else {
    porazki.push(`${nazwa}${szczegoly ? ` :: ${szczegoly}` : ''}`);
  }
}

function rownosc(nazwa, otrzymane, oczekiwane) {
  const a = JSON.stringify(otrzymane);
  const b = JSON.stringify(oczekiwane);
  sprawdz(nazwa, a === b, `otrzymano ${a}, oczekiwano ${b}`);
}

function grupa(nazwa) {
  console.log(`\n# ${nazwa}`);
}

// ---------------------------------------------------------------- e-mail

grupa('Normalizacja i walidacja e-maila');

rownosc('spacje i wielkie litery', normalizujEmail('  Jan.Kowalski@Biuro.PL '), 'jan.kowalski@biuro.pl');
rownosc('null daje pusty string', normalizujEmail(null), '');
sprawdz('poprawny adres', poprawnyEmail('biuro@rachunkowosc.pl'));
sprawdz('poprawny adres z plusem', poprawnyEmail('biuro+pilotaz@rachunkowosc.pl'));
sprawdz('poprawny adres z subdomeną', poprawnyEmail('a@b.c.pl'));
sprawdz('odrzuca bez małpy', !poprawnyEmail('biuro.rachunkowosc.pl'));
sprawdz('odrzuca bez kropki w domenie', !poprawnyEmail('biuro@localhost'));
sprawdz('odrzuca spację', !poprawnyEmail('biuro @rachunkowosc.pl'));
sprawdz('odrzuca dwie małpy', !poprawnyEmail('a@b@c.pl'));
sprawdz('odrzuca podwójną kropkę', !poprawnyEmail('a..b@c.pl'));
sprawdz('odrzuca pusty', !poprawnyEmail(''));
sprawdz('odrzuca za długi', !poprawnyEmail(`${'a'.repeat(LIMITY.email)}@b.pl`));

grupa('Normalizacja nazwy firmy');
rownosc('wielokrotne spacje', normalizujFirme('  Biuro   Rachunkowe  Kowalska '), 'Biuro Rachunkowe Kowalska');
rownosc('pusta wartość', normalizujFirme(undefined), '');

// ------------------------------------------------------------- walidacja

grupa('Walidacja formularza');

{
  const wynik = walidujZapis({ email: 'biuro@rachunkowosc.pl', firma: '', zgoda: true });
  sprawdz('komplet poprawny przechodzi', wynik.ok);
  rownosc('brak błędów', wynik.bledy, {});
  rownosc('adres znormalizowany', wynik.dane.email, 'biuro@rachunkowosc.pl');
}

{
  const wynik = walidujZapis({ email: '', zgoda: false });
  sprawdz('pusty formularz nie przechodzi', !wynik.ok);
  sprawdz('błąd e-maila', Boolean(wynik.bledy.email));
  sprawdz('błąd zgody', Boolean(wynik.bledy.zgoda));
  sprawdz('brak błędu firmy', !wynik.bledy.firma);
}

{
  const wynik = walidujZapis({ email: 'biuro@rachunkowosc.pl', zgoda: false });
  sprawdz('brak zgody blokuje zapis', !wynik.ok);
  sprawdz('komunikat o zgodzie', /zgody/i.test(wynik.bledy.zgoda || ''));
}

{
  const wynik = walidujZapis({ email: 'biuro@rachunkowosc.pl', firma: 'x'.repeat(LIMITY.firma + 1), zgoda: true });
  sprawdz('za długa nazwa firmy blokuje', !wynik.ok);
  sprawdz('błąd firmy', Boolean(wynik.bledy.firma));
}

{
  const wynik = walidujZapis({ email: 'biuro@rachunkowosc.pl', firma: 'x'.repeat(LIMITY.firma), zgoda: true });
  sprawdz('nazwa firmy na granicy przechodzi', wynik.ok);
}

{
  const wynik = walidujZapis({ email: 'to nie jest email', zgoda: true });
  sprawdz('błędny e-mail blokuje', !wynik.ok);
  sprawdz('komunikat o adresie', /adres/i.test(wynik.bledy.email || ''));
}

// ---------------------------------------------------------------- payload

grupa('Treść wysyłana do bazy');

rownosc('payload bez firmy', zbudujPayload({ email: ' Biuro@Rachunkowosc.PL ', firma: '   ' }), {
  email: 'biuro@rachunkowosc.pl',
  firma: null,
  zgoda: true,
  zrodlo: 'landing',
});

rownosc('payload z firmą', zbudujPayload({ email: 'a@b.pl', firma: '  Biuro  Kowalska ', zrodlo: 'landing' }), {
  email: 'a@b.pl',
  firma: 'Biuro Kowalska',
  zgoda: true,
  zrodlo: 'landing',
});

sprawdz('payload nie zawiera pól spoza schematu', Object.keys(zbudujPayload({ email: 'a@b.pl' })).sort().join(',') === 'email,firma,zgoda,zrodlo');

{
  const payload = zbudujPayload({ email: 'a@b.pl', zrodlo: 'x'.repeat(200) });
  sprawdz('zrodlo przycięte do limitu', payload.zrodlo.length <= LIMITY.zrodlo);
}

// ----------------------------------------------------------------- mailto

grupa('Wersja awaryjna mailto');

{
  const url = zbudujMailto({ adres: 'TymoteuszSzkrobol@gmail.com', email: 'Biuro@Rachunkowosc.pl', firma: 'Biuro Kowalska' });
  sprawdz('zaczyna się od mailto:', url.startsWith('mailto:TymoteuszSzkrobol%40gmail.com?'));
  sprawdz('ma temat', url.includes('subject='));
  sprawdz('ma treść', url.includes('body='));
  const dekodowany = decodeURIComponent(url);
  sprawdz('treść zawiera e-mail', dekodowany.includes('biuro@rachunkowosc.pl'));
  sprawdz('treść zawiera firmę', dekodowany.includes('Biuro Kowalska'));
  sprawdz('treść zawiera zgodę', /zgadzam się/i.test(dekodowany));
  sprawdz('brak surowych spacji w URL', !url.includes(' '));
}

{
  const url = zbudujMailto({ adres: 'a@b.pl', email: 'c@d.pl' });
  sprawdz('bez firmy nie ma pustej linii Firmy', !decodeURIComponent(url).includes('Firma:'));
}

{
  let rzucil = false;
  try {
    zbudujMailto({ adres: '', email: 'c@d.pl' });
  } catch {
    rzucil = true;
  }
  sprawdz('brak adresu kontaktowego rzuca błąd', rzucil);
}

// -------------------------------------------------------------- odpowiedzi

grupa('Interpretacja odpowiedzi Supabase');

rownosc('201 to sukces', interpretujOdpowiedz(201).stan, 'ok');
rownosc('200 to sukces', interpretujOdpowiedz(200).stan, 'ok');
rownosc('204 to sukces', interpretujOdpowiedz(204).stan, 'ok');
rownosc('409 to duplikat', interpretujOdpowiedz(409, '').stan, 'duplikat');
sprawdz('409 ma komunikat', interpretujOdpowiedz(409).komunikat.length > 0);
rownosc('400 to błąd', interpretujOdpowiedz(400, 'invalid input').stan, 'blad');
rownosc('401 to błąd', interpretujOdpowiedz(401).stan, 'blad');
rownosc('403 to błąd', interpretujOdpowiedz(403).stan, 'blad');
rownosc('429 to błąd', interpretujOdpowiedz(429).stan, 'blad');
rownosc('500 to błąd', interpretujOdpowiedz(500, 'boom').stan, 'blad');
sprawdz('szczegóły przycięte', interpretujOdpowiedz(500, 'x'.repeat(1000)).szczegoly.length <= 200);
rownosc('status jako tekst działa', interpretujOdpowiedz('201').stan, 'ok');

// ------------------------------------------------------------------ tryby

grupa('Wybór trybu zapisu');

rownosc('brak konfiguracji daje mailto', wybierzTryb({}), 'mailto');
rownosc('jawny mailto', wybierzTryb({ tryb: 'mailto' }), 'mailto');
rownosc('jawny demo', wybierzTryb({ tryb: 'demo' }), 'demo');
rownosc('supabase bez klucza schodzi do mailto', wybierzTryb({ tryb: 'supabase', supabase: { url: 'https://x.supabase.co', anonKey: '' } }), 'mailto');
rownosc('supabase bez url schodzi do mailto', wybierzTryb({ tryb: 'supabase', supabase: { url: '', anonKey: 'a'.repeat(40) } }), 'mailto');
rownosc('supabase kompletny', wybierzTryb({ tryb: 'supabase', supabase: { url: 'https://abcdefgh.supabase.co', anonKey: 'a'.repeat(40) } }), 'supabase');
rownosc('nieznany tryb daje mailto', wybierzTryb({ tryb: 'cokolwiek' }), 'mailto');

grupa('Adres i nagłówki Supabase');
rownosc('endpoint', endpointWaitlist({ supabase: { url: 'https://abcdefgh.supabase.co/' } }), 'https://abcdefgh.supabase.co/rest/v1/waitlist');
{
  const naglowki = naglowkiSupabase({ supabase: { anonKey: 'klucz-publiczny' } });
  rownosc('apikey', naglowki.apikey, 'klucz-publiczny');
  rownosc('authorization', naglowki.Authorization, 'Bearer klucz-publiczny');
  rownosc('prefer', naglowki.Prefer, 'return=minimal');
  sprawdz('content-type json', naglowki['Content-Type'] === 'application/json');
}
sprawdz('demo nie jest prawdziwym zapisem', !czyZapisPrawdziwy('demo'));
sprawdz('mailto nie jest prawdziwym zapisem', !czyZapisPrawdziwy('mailto'));
sprawdz('supabase jest prawdziwym zapisem', czyZapisPrawdziwy('supabase'));

grupa('Maskowanie adresu w potwierdzeniu');
rownosc('maskuje lokalną część', zamaskujEmail('biuro@rachunkowosc.pl'), 'bi***@rachunkowosc.pl');
rownosc('krótka lokalna część', zamaskujEmail('a@b.pl'), 'a*@b.pl');
rownosc('bez małpy zwraca jak jest', zamaskujEmail('cokolwiek'), 'cokolwiek');

// ------------------------------------------------------------------ pliki

grupa('Pliki strony i SEO');

const wymaganePliki = [
  'index.html',
  'polityka-prywatnosci.html',
  'assets/theme.css',
  'assets/landing.css',
  'assets/lib.js',
  'assets/app.js',
  'assets/config.js',
  'assets/favicon.svg',
  'assets/og.png',
  'sitemap.xml',
  'robots.txt',
  '.nojekyll',
  'BRIEF.md',
  'LICENSE',
  '.gitignore',
];
wymaganePliki.forEach((nazwa) => sprawdz(`plik istnieje: ${nazwa}`, existsSync(join(KORZEN, nazwa))));

const index = plik('index.html');
const polityka = plik('polityka-prywatnosci.html');

['id="problem"', 'id="jak-dziala"', 'id="demo"', 'id="cennik"', 'id="faq"', 'id="zapis"'].forEach((selektor) => {
  sprawdz(`sekcja w index.html: ${selektor}`, index.includes(selektor));
});

sprawdz('jeden h1', (index.match(/<h1[\s>]/g) || []).length === 1);
sprawdz('lang=pl', index.includes('<html lang="pl"'));
sprawdz('viewport', index.includes('name="viewport"'));
sprawdz('meta description', /name="description"/.test(index));
sprawdz('canonical', /rel="canonical"/.test(index));
sprawdz('og:image', /property="og:image"/.test(index));
sprawdz('twitter card', /name="twitter:card"/.test(index));
sprawdz('dane strukturalne FAQPage', index.includes('"@type": "FAQPage"'));
sprawdz('honeypot w formularzu', index.includes('id="strona_www"'));
sprawdz('checkbox zgody', /type="checkbox" id="zgoda"/.test(index));
sprawdz('wersja bez JS (noscript)', index.includes('<noscript>'));
sprawdz('link do polityki prywatności', index.includes('polityka-prywatnosci.html'));
sprawdz('polityka: administrator', /Administratorem danych/i.test(polityka));
sprawdz('polityka: podstawa prawna', /art\. 6 ust\. 1 lit\. a RODO/.test(polityka));
sprawdz('polityka: prawa i PUODO', /Prezesa Urzędu Ochrony Danych Osobowych/.test(polityka));
sprawdz('polityka: czas przechowywania', /24 miesiące/.test(polityka));
sprawdz('polityka: cookies', /cookies/i.test(polityka));

sprawdz('sitemap ma stronę główną', plik('sitemap.xml').includes('<loc>https://szkrobol.github.io/landing-waitlist/</loc>'));
sprawdz('robots wskazuje sitemap', plik('robots.txt').includes('Sitemap: https://szkrobol.github.io/landing-waitlist/sitemap.xml'));
sprawdz('brak Base44 w index.html', !/base44/i.test(index));
sprawdz('brak Base44 w polityce', !/base44/i.test(polityka));

// JSON-LD musi być poprawnym JSON-em.
{
  const dopasowanie = index.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  let ok = false;
  try {
    const dane = JSON.parse(dopasowanie[1]);
    ok = Array.isArray(dane['@graph']) && dane['@graph'].some((w) => w['@type'] === 'FAQPage');
  } catch {
    ok = false;
  }
  sprawdz('JSON-LD parsuje się', ok);
}

// Sekrety: żadnych kluczy w repo.
{
  const konfiguracja = plik('assets/config.js');
  sprawdz('config: tryb z listy', /tryb: '(mailto|supabase|demo)'/.test(konfiguracja));
  sprawdz('config: pusty url', /url: ''/.test(konfiguracja));
  sprawdz('config: pusty anonKey', /anonKey: ''/.test(konfiguracja));
  sprawdz('config: brak klucza JWT', !/eyJ[A-Za-z0-9_-]{10,}/.test(konfiguracja));
  sprawdz('config: brak service_role', !/service_role/i.test(konfiguracja));
}

// Kod nie może zależeć od Base44 ani płatnych usług.
{
  const plikiKodu = ['index.html', 'polityka-prywatnosci.html', 'assets/app.js', 'assets/lib.js', 'assets/config.js', 'assets/landing.css'];
  const zakazane = [/base44/i, /cdn\./i, /googleapis/i, /jsdelivr/i, /unpkg/i, /cdnjs/i];
  const naruszenia = [];
  plikiKodu.forEach((nazwa) => {
    const tresc = plik(nazwa);
    zakazane.forEach((wzorzec) => {
      if (wzorzec.test(tresc)) naruszenia.push(`${nazwa}: ${wzorzec}`);
    });
  });
  rownosc('zero zależności zewnętrznych i Base44', naruszenia, []);
}

// Schemat bazy: RLS włączone, brak polityki select dla anon.
{
  const schemat = plik('supabase/schema.sql');
  sprawdz('schema: enable row level security', /enable row level security/i.test(schemat));
  sprawdz('schema: polityka insert dla anon', /for insert[\s\S]{0,40}to anon/i.test(schemat));
  sprawdz('schema: brak polityki select', !/for select/i.test(schemat));
  sprawdz('schema: unikalny e-mail', /unique index[\s\S]{0,80}lower\(email\)/i.test(schemat));
  sprawdz('schema: revoke dla anon', /revoke all on public\.waitlist from anon/i.test(schemat));
}

// ------------------------------------------------------------------ wynik

console.log(`\n${'='.repeat(52)}`);
if (porazki.length === 0) {
  console.log(`OK: ${przeszlo} sprawdzeń przeszło.`);
  process.exit(0);
} else {
  console.log(`BŁĄD: ${porazki.length} z ${przeszlo + porazki.length} sprawdzeń nie przeszło:`);
  porazki.forEach((p) => console.log(`  - ${p}`));
  process.exit(1);
}
