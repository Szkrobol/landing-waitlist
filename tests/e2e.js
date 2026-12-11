// tests/e2e.js
// Test w prawdziwej przeglądarce (headless Chrome) bez żadnych bibliotek.
// Uruchamia: serwer statyczny, atrapę Supabase REST z regułami RLS, steruje Chrome przez CDP.
// `node tests/e2e.js`

import http from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, normalize } from 'node:path';

const KORZEN = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT_STATYK = 8091;
const PORT_BAZA = 8791;
const PORT_CDP = 9333;
const PROFIL = join(KORZEN, 'tmp', 'profil-chrome');

let przeszlo = 0;
const porazki = [];

function sprawdz(nazwa, warunek, szczegoly = '') {
  if (warunek) przeszlo += 1;
  else porazki.push(`${nazwa}${szczegoly ? ` :: ${szczegoly}` : ''}`);
  const znak = warunek ? 'ok  ' : 'BŁĄD';
  console.log(`  ${znak} ${nazwa}${!warunek && szczegoly ? ` (${szczoly(szczegoly)})` : ''}`);
}

function szczoly(t) {
  return String(t).replace(/\s+/g, ' ').slice(0, 220);
}

function grupa(nazwa) {
  console.log(`\n# ${nazwa}`);
}

// ---------------------------------------------------------------- serwery

const TYPY = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function serwerStatyczny() {
  const serwer = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${PORT_STATYK}`);
    let sciezka = decodeURIComponent(url.pathname);
    if (sciezka === '/') sciezka = '/index.html';
    const plik = normalize(join(KORZEN, sciezka));
    if (!plik.startsWith(KORZEN)) {
      res.writeHead(403).end('zakaz');
      return;
    }
    try {
      const dane = await readFile(plik);
      res.writeHead(200, { 'Content-Type': TYPY[extname(plik)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(dane);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('nie ma');
    }
  });
  return new Promise((resolve) => serwer.listen(PORT_STATYK, '127.0.0.1', () => resolve(serwer)));
}

// Atrapa Supabase: te same reguły, które wymusza RLS z supabase/schema.sql.
function atrapaSupabase() {
  const wiersze = [];
  const log = [];
  const WZOR = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'apikey, authorization, content-type, prefer',
    'Access-Control-Max-Age': '600',
  };

  const serwer = http.createServer((req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${PORT_BAZA}`);

    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors).end();
      return;
    }

    if (url.pathname === '/__stan') {
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ wiersze, log }));
      return;
    }

    if (url.pathname !== '/rest/v1/waitlist') {
      res.writeHead(404, cors).end();
      return;
    }

    const klucz = req.headers.apikey || '';
    if (!klucz || String(req.headers.authorization || '') !== `Bearer ${klucz}`) {
      res.writeHead(401, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Brak klucza API' }));
      return;
    }

    // RLS: brak polityki select, więc odczyt zawsze zwraca pustą listę.
    if (req.method === 'GET') {
      log.push({ metoda: 'GET', wynik: 200, wierszy: 0 });
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
      res.end('[]');
      return;
    }

    if (req.method !== 'POST') {
      res.writeHead(405, cors).end();
      return;
    }

    let ciało = '';
    req.on('data', (k) => {
      ciało += k;
    });
    req.on('end', () => {
      let dane;
      try {
        dane = JSON.parse(ciało || '{}');
      } catch {
        res.writeHead(400, { ...cors, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: '22P02', message: 'invalid json' }));
        return;
      }

      const email = String(dane.email || '').trim().toLowerCase();
      const firma = dane.firma === null || dane.firma === undefined ? null : String(dane.firma).trim();
      const zrodlo = String(dane.zrodlo || 'landing');

      // with check (...) z polityki RLS
      const naruszenia = [];
      if (dane.zgoda !== true) naruszenia.push('zgoda');
      if (!WZOR.test(email) || email.length > 254) naruszenia.push('email');
      if (firma !== null && firma.length > 120) naruszenia.push('firma');
      if (zrodlo.length > 40) naruszenia.push('zrodlo');
      if (naruszenia.length > 0) {
        log.push({ metoda: 'POST', wynik: 403, powod: 'rls', pola: naruszenia });
        res.writeHead(403, { ...cors, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: '42501', message: 'new row violates row-level security policy' }));
        return;
      }

      if (wiersze.some((w) => w.email === email)) {
        log.push({ metoda: 'POST', wynik: 409, powod: 'duplikat' });
        res.writeHead(409, { ...cors, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: '23505', message: 'duplicate key value violates unique constraint "waitlist_email_klucz"' }));
        return;
      }

      wiersze.push({ email, firma, zgoda: dane.zgoda, zrodlo, utworzono: new Date().toISOString() });
      log.push({ metoda: 'POST', wynik: 201, email });
      res.writeHead(201, cors).end();
    });
  });

  return new Promise((resolve) => serwer.listen(PORT_BAZA, '127.0.0.1', () => resolve({ serwer, wiersze, log })));
}

// ---------------------------------------------------------------- przeglądarka

class Chrome {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.oczekujace = new Map();
    this.zdarzenia = [];
    this.sessionId = null;
    ws.addEventListener('message', (ev) => {
      const wiadomosc = JSON.parse(ev.data);
      if (wiadomosc.id && this.oczekujace.has(wiadomosc.id)) {
        const { resolve, reject } = this.oczekujace.get(wiadomosc.id);
        this.oczekujace.delete(wiadomosc.id);
        if (wiadomosc.error) reject(new Error(wiadomosc.error.message));
        else resolve(wiadomosc.result);
      } else if (wiadomosc.method) {
        this.zdarzenia.push(wiadomosc);
      }
    });
  }

  wyslij(method, params = {}, sessionId = this.sessionId) {
    const id = ++this.id;
    const paczka = { id, method, params };
    if (sessionId) paczka.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.oczekujace.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(paczka));
      setTimeout(() => {
        if (this.oczekujace.has(id)) {
          this.oczekujace.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 20000);
    });
  }

  async eval(expression) {
    const wynik = await this.wyslij('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (wynik.exceptionDetails) {
      throw new Error(`Wyjątek w przeglądarce: ${wynik.exceptionDetails.text} ${wynik.exceptionDetails.exception?.description || ''}`);
    }
    return wynik.result.value;
  }

  async czekaj(expression, opis, limitMs = 6000) {
    const start = Date.now();
    let ostatni = null;
    while (Date.now() - start < limitMs) {
      try {
        const wartosc = await this.eval(expression);
        if (wartosc) return wartosc;
        ostatni = wartosc;
      } catch (blad) {
        ostatni = blad.message;
      }
      await new Promise((r) => setTimeout(r, 80));
    }
    throw new Error(`Nie doczekałem się: ${opis} (ostatnia wartość: ${JSON.stringify(ostatni)})`);
  }

  async idz(url) {
    await this.wyslij('Page.navigate', { url });
    await this.czekaj('document.readyState === "complete"', `wczytanie ${url}`);
    await this.czekaj('Boolean(window.WAITLIST_CONFIG)', 'konfiguracja strony', 8000);
  }
}

async function polaczZChrome() {
  const start = Date.now();
  while (Date.now() - start < 20000) {
    try {
      const odpowiedz = await fetch(`http://127.0.0.1:${PORT_CDP}/json/version`);
      const dane = await odpowiedz.json();
      if (dane.webSocketDebuggerUrl) return dane.webSocketDebuggerUrl;
    } catch {
      // Chrome jeszcze nie wstał.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Chrome nie wystawił portu CDP.');
}

// ---------------------------------------------------------------- scenariusze

const KONFIG_BAZA = `{
  tryb: 'supabase',
  supabase: { url: 'http://127.0.0.1:${PORT_BAZA}', anonKey: 'testowy-klucz-anon-1234567890abcdef' },
  kontaktEmail: 'TymoteuszSzkrobol@gmail.com',
  podpis: 'Tymoteusz Szkrobol'
}`;

const WYPELNIJ = (email, firma = '', zgoda = true, pulapka = '') => `(() => {
  const ustaw = (selektor, wartosc) => {
    const pole = document.querySelector(selektor);
    pole.value = wartosc;
    pole.dispatchEvent(new Event('input', { bubbles: true }));
  };
  ustaw('#email', ${JSON.stringify(email)});
  ustaw('#firma', ${JSON.stringify(firma)});
  ustaw('#strona_www', ${JSON.stringify(pulapka)});
  const zgoda = document.querySelector('#zgoda');
  zgoda.checked = ${zgoda ? 'true' : 'false'};
  zgoda.dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector('[data-rola="formularz"]').requestSubmit();
  return true;
})()`;

async function main() {
  await rm(PROFIL, { recursive: true, force: true });
  await mkdir(PROFIL, { recursive: true });

  const statyk = await serwerStatyczny();
  const baza = await atrapaSupabase();

  const chrome = spawn('google-chrome', [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${PROFIL}`,
    `--remote-debugging-port=${PORT_CDP}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let klient = null;
  try {
    const wsUrl = await polaczZChrome();
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    klient = new Chrome(ws);

    const { targetId } = await klient.wyslij('Target.createTarget', { url: 'about:blank' }, null);
    const { sessionId } = await klient.wyslij('Target.attachToTarget', { targetId, flatten: true }, null);
    klient.sessionId = sessionId;

    await klient.wyslij('Page.enable');
    await klient.wyslij('Runtime.enable');
    await klient.wyslij('Network.enable');
    await klient.wyslij('Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    });

    const adres = `http://127.0.0.1:${PORT_STATYK}/`;

    // ---------------------------------------------------------- 1. wygląd
    grupa('Strona główna');
    await klient.idz(adres);
    const tytul = await klient.eval('document.title');
    sprawdz('tytuł strony', /Agent FAQ dla biur rachunkowych/.test(tytul), tytul);
    sprawdz('jeden h1', await klient.eval('document.querySelectorAll("h1").length === 1'));
    sprawdz('sekcje widoczne', await klient.eval(`['#problem','#jak-dziala','#demo','#cennik','#faq','#zapis'].every(s => Boolean(document.querySelector(s)))`));
    sprawdz('formularz widoczny', await klient.eval('!document.querySelector("[data-rola=\\"karta-zapisu\\"]").hidden'));
    sprawdz('CSS motywu wczytany', await klient.eval('getComputedStyle(document.body).backgroundColor !== "rgba(0, 0, 0, 0)"'));
    sprawdz('moduł JS wystartował', await klient.eval('Boolean(document.querySelector("[data-rola=\\"formularz\\"]").onsubmit === null)'));

    // ---------------------------------------------------------- 2. walidacja
    grupa('Walidacja po stronie klienta');
    const stanPrzed = (await (await fetch(`http://127.0.0.1:${PORT_BAZA}/__stan`)).json()).log.length;
    await klient.eval(WYPELNIJ('', '', false));
    await klient.czekaj('!document.querySelector("[data-rola=\\"blad-formularza\\"]").hidden', 'błąd formularza');
    sprawdz('pusty formularz pokazuje błąd', await klient.eval('document.querySelector("[data-rola=\\"blad-formularza\\"]").textContent.length > 5'));
    sprawdz('pole e-mail oznaczone jako błędne', await klient.eval('document.querySelector("#email").getAttribute("aria-invalid") === "true"'));
    sprawdz('komunikat o zgodzie', await klient.eval('document.querySelector("#zgoda-opis").textContent.length > 5'));
    sprawdz('nic nie wysłano do bazy', (await (await fetch(`http://127.0.0.1:${PORT_BAZA}/__stan`)).json()).log.length === stanPrzed);

    await klient.eval(WYPELNIJ('to nie jest email', '', true));
    await klient.czekaj('document.querySelector("#email-opis").textContent.length > 5', 'błąd adresu');
    sprawdz('błędny adres pokazuje komunikat', await klient.eval('/adres/i.test(document.querySelector("#email-opis").textContent)'));
    sprawdz('po błędzie formularz nadal widoczny', await klient.eval('!document.querySelector("[data-rola=\\"karta-zapisu\\"]").hidden'));

    // ---------------------------------------------------------- 3. zapis do bazy
    grupa('Zapis do bazy (tryb supabase)');
    await klient.idz(adres);
    await klient.eval(`window.WAITLIST_CONFIG = ${KONFIG_BAZA}; true`);
    await klient.eval(WYPELNIJ('  Biuro.Testowe@Rachunkowosc.PL ', ' Biuro   Kowalska ', true));
    await klient.czekaj('!document.querySelector("[data-rola=\\"potwierdzenie\\"]").hidden', 'potwierdzenie zapisu');
    const potwierdzenie = await klient.eval('document.querySelector("[data-rola=\\"potwierdzenie-opis\\"]").textContent');
    sprawdz('potwierdzenie widoczne', /Zapisaliśmy/i.test(potwierdzenie), potwierdzenie);
    sprawdz('adres zamaskowany w potwierdzeniu', /^bi\*+@rachunkowosc\.pl$/.test(potwierdzenie.match(/[^\s]+@rachunkowosc\.pl/)?.[0] || ''), potwierdzenie);
    sprawdz('formularz ukryty po zapisie', await klient.eval('document.querySelector("[data-rola=\\"karta-zapisu\\"]").hidden'));
    sprawdz('fokus na potwierdzeniu', await klient.eval('document.activeElement === document.querySelector("[data-rola=\\"potwierdzenie\\"]")'));

    const stan = await (await fetch(`http://127.0.0.1:${PORT_BAZA}/__stan`)).json();
    sprawdz('baza dostała jeden wiersz', stan.wiersze.length === 1, JSON.stringify(stan.wiersze));
    if (stan.wiersze.length === 1) {
      const w = stan.wiersze[0];
      sprawdz('e-mail znormalizowany', w.email === 'biuro.testowe@rachunkowosc.pl', w.email);
      sprawdz('firma przycięta', w.firma === 'Biuro Kowalska', String(w.firma));
      sprawdz('zgoda zapisana', w.zgoda === true);
      sprawdz('źródło zapisu', w.zrodlo === 'landing', String(w.zrodlo));
      sprawdz('brak pól spoza schematu', Object.keys(w).sort().join(',') === 'email,firma,utworzono,zgoda,zrodlo');
    }

    // ---------------------------------------------------------- 4. duplikat
    grupa('Powtórzony adres');
    await klient.idz(adres);
    await klient.eval(`window.WAITLIST_CONFIG = ${KONFIG_BAZA}; true`);
    await klient.eval(WYPELNIJ('biuro.testowe@rachunkowosc.pl', '', true));
    await klient.czekaj('!document.querySelector("[data-rola=\\"potwierdzenie\\"]").hidden', 'potwierdzenie duplikatu');
    const naglowekDuplikatu = await klient.eval('document.querySelector("[data-rola=\\"potwierdzenie-naglowek\\"]").textContent');
    sprawdz('duplikat pokazuje inny nagłówek', /już jest na liście/i.test(naglowekDuplikatu), naglowekDuplikatu);
    const stan2 = await (await fetch(`http://127.0.0.1:${PORT_BAZA}/__stan`)).json();
    sprawdz('duplikat nie tworzy drugiego wiersza', stan2.wiersze.length === 1, `wierszy: ${stan2.wiersze.length}`);

    // ---------------------------------------------------------- 5. RLS
    grupa('RLS: odczyt kluczem publicznym');
    const odczyt = await klient.eval(`fetch('http://127.0.0.1:${PORT_BAZA}/rest/v1/waitlist?select=*', {
      headers: { apikey: 'testowy-klucz-anon-1234567890abcdef', Authorization: 'Bearer testowy-klucz-anon-1234567890abcdef' }
    }).then(r => r.json()).then(d => ({ status: Array.isArray(d) ? 'tablica' : 'inne', ile: Array.isArray(d) ? d.length : -1 }))`);
    sprawdz('select zwraca pustą listę', odczyt.ile === 0, JSON.stringify(odczyt));
    sprawdz('select nie ujawnia adresów', odczyt.status === 'tablica');

    // ---------------------------------------------------------- 6. honeypot
    grupa('Honeypot na boty');
    const stanPrzedPulapka = (await (await fetch(`http://127.0.0.1:${PORT_BAZA}/__stan`)).json()).log.length;
    await klient.idz(adres);
    await klient.eval(`window.WAITLIST_CONFIG = ${KONFIG_BAZA}; true`);
    await klient.eval(WYPELNIJ('bot@example.com', '', true, 'http://spam.example'));
    await klient.czekaj('!document.querySelector("[data-rola=\\"potwierdzenie\\"]").hidden', 'potwierdzenie po honeypocie');
    const stan3 = await (await fetch(`http://127.0.0.1:${PORT_BAZA}/__stan`)).json();
    sprawdz('honeypot nie wysyła zapisu', stan3.log.length === stanPrzedPulapka, `wywołań: ${stan3.log.length - stanPrzedPulapka}`);
    sprawdz('honeypot nie zapisuje wiersza', stan3.wiersze.length === 1);
    sprawdz('honeypot nie udaje prawdziwego zapisu', await klient.eval('/tryb demo/i.test(document.querySelector("[data-rola=\\"potwierdzenie-opis\\"]").textContent)'));

    // ---------------------------------------------------------- 7. demo
    grupa('Tryb demo (localStorage)');
    await klient.idz(adres);
    await klient.eval(`window.localStorage.removeItem('waitlist-demo'); window.WAITLIST_CONFIG = { tryb: 'demo', kontaktEmail: 'TymoteuszSzkrobol@gmail.com' }; true`);
    await klient.eval(WYPELNIJ('demo@example.com', 'Demo', true));
    await klient.czekaj('!document.querySelector("[data-rola=\\"potwierdzenie\\"]").hidden', 'potwierdzenie demo');
    const wpisyDemo = await klient.eval(`JSON.parse(window.localStorage.getItem('waitlist-demo') || '[]').length`);
    sprawdz('demo zapisuje w localStorage', wpisyDemo === 1, `wpisów: ${wpisyDemo}`);
    sprawdz('demo mówi wprost, że nic nie wysłano', await klient.eval('/nic nie zostało wysłane/i.test(document.querySelector("[data-rola=\\"potwierdzenie-opis\\"]").textContent)'));

    // ---------------------------------------------------------- 8. mailto
    grupa('Tryb mailto (bez bazy)');
    await klient.idz(adres);
    const mailto = await klient.eval(`import('/assets/lib.js').then(L => {
      const config = { tryb: 'mailto', kontaktEmail: 'TymoteuszSzkrobol@gmail.com' };
      return L.zbudujMailto({ adres: config.kontaktEmail, email: 'Biuro@Rachunkowosc.pl', firma: 'Biuro Kowalska', zrodlo: 'landing' });
    })`);
    sprawdz('mailto generuje link', typeof mailto === 'string' && mailto.startsWith('mailto:'));
    sprawdz('mailto ma zaszyty adres', decodeURIComponent(mailto).includes('biuro@rachunkowosc.pl'));

    // ---------------------------------------------------------- 9. bez JS
    grupa('Strona bez JavaScriptu');
    await klient.wyslij('Emulation.setScriptExecutionDisabled', { value: true });
    await klient.wyslij('Page.navigate', { url: adres });
    await klient.czekaj('document.readyState === "complete"', 'wczytanie bez JS');
    const bezJs = await klient.eval('document.body.innerText');
    sprawdz('treść widoczna bez JS', /Klient pyta o termin/.test(bezJs));
    sprawdz('sekcje i cennik bez JS', /390 zł/.test(bezJs) && /Audyt/.test(bezJs));
    sprawdz('wersja awaryjna z mailem widoczna', /Napisz maila z zapisem/.test(bezJs));
    sprawdz('ostrzeżenie o JavaScriptcie', /wymaga włączonego JavaScriptu/i.test(bezJs));
    sprawdz('formularz nadal w DOM', await klient.eval('Boolean(document.querySelector("#email"))'));
    sprawdz('link mailto w wersji awaryjnej', await klient.eval('Boolean(document.querySelector(".bez-js a[href^=\\"mailto:\\"]"))'));
    await klient.wyslij('Emulation.setScriptExecutionDisabled', { value: false });

    // ---------------------------------------------------------- 10. mobile
    grupa('Telefon 360 px');
    await klient.wyslij('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 2, mobile: true });
    await klient.idz(adres);
    const szerokosc = await klient.eval('({ dokument: document.documentElement.scrollWidth, okno: window.innerWidth })');
    sprawdz('brak poziomego przewijania', szerokosc.dokument <= szerokosc.okno + 1, JSON.stringify(szerokosc));
    const szersze = await klient.eval(`Array.from(document.querySelectorAll('body *')).filter(n => n.getBoundingClientRect().right > window.innerWidth + 1).map(n => n.tagName + '.' + n.className).slice(0, 5)`);
    sprawdz('żaden element nie wystaje poza ekran', szersze.length === 0, JSON.stringify(szersze));
    sprawdz('przycisk zapisu ma pełną szerokość', await klient.eval('document.querySelector(".btn-szeroki").getBoundingClientRect().width > 240'));

    grupa('Desktop 1280 px');
    await klient.wyslij('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await klient.idz(adres);
    const desktop = await klient.eval('({ dokument: document.documentElement.scrollWidth, okno: window.innerWidth })');
    sprawdz('brak poziomego przewijania na desktopie', desktop.dokument <= desktop.okno + 1, JSON.stringify(desktop));

    // ---------------------------------------------------------- 11. dostępność
    grupa('Dostępność i etykiety');
    sprawdz('każde pole ma etykietę', await klient.eval(`Array.from(document.querySelectorAll('input')).every(p => Boolean(document.querySelector('label[for="' + p.id + '"]')) || p.closest('label') !== null)`));
    sprawdz('link pomijający nawigację', await klient.eval('Boolean(document.querySelector("a.skip[href=\\"#tresc\\"]"))'));
    sprawdz('przycisk ma tekst', await klient.eval('document.querySelector("button[type=submit]").textContent.trim().length > 3'));
    sprawdz('obraz OG ma alt', await klient.eval('document.querySelector("meta[property=\\"og:image:alt\\"]").content.length > 5'));

    // ---------------------------------------------------------- 12. polityka
    grupa('Polityka prywatności');
    await klient.idz(`${adres}polityka-prywatnosci.html`);
    const polityka = await klient.eval('document.body.innerText');
    sprawdz('tytuł polityki', await klient.eval('/Polityka prywatności/.test(document.title)'));
    sprawdz('administrator wskazany', /Administratorem danych/.test(polityka));
    sprawdz('podstawa prawna', /art\. 6 ust\. 1 lit\. a RODO/.test(polityka));
    sprawdz('prawa i PUODO', /Prezesa Urzędu Ochrony Danych Osobowych/.test(polityka));
    sprawdz('czas przechowywania', /24 miesiące/.test(polityka));
    sprawdz('powrót na stronę główną', await klient.eval('Boolean(document.querySelector("a[href=\\"index.html\\"]"))'));

    // ---------------------------------------------------------- 13. sieć
    grupa('Ruch sieciowy');
    const zadania = klient.zdarzenia
      .filter((z) => z.method === 'Network.requestWillBeSent')
      .map((z) => z.params.request.url);
    const base44 = zadania.filter((u) => /base44/i.test(u));
    sprawdz('zero requestów do Base44', base44.length === 0, JSON.stringify(base44));
    const wlasne = [`http://127.0.0.1:${PORT_STATYK}`, `http://127.0.0.1:${PORT_BAZA}`];
    const zewnetrzne = zadania
      .filter((u) => /^https?:/.test(u))
      .filter((u) => !wlasne.some((baza) => u.startsWith(baza)));
    sprawdz('zero requestów poza własnym serwerem', zewnetrzne.length === 0, JSON.stringify(zewnetrzne.slice(0, 5)));

    const bledyKonsoli = klient.zdarzenia.filter((z) => z.method === 'Runtime.exceptionThrown');
    sprawdz('zero wyjątków w konsoli', bledyKonsoli.length === 0, JSON.stringify(bledyKonsoli.map((b) => b.params.exceptionDetails.text)));
  } finally {
    if (klient) {
      try {
        await klient.wyslij('Browser.close', {}, null);
      } catch {
        // Zamknięcie najlepszym wysiłkiem.
      }
    }
    chrome.kill('SIGKILL');
    statyk.close();
    baza.serwer.close();
  }

  console.log(`\n${'='.repeat(52)}`);
  if (porazki.length === 0) {
    console.log(`OK: ${przeszlo} sprawdzeń w przeglądarce przeszło.`);
    process.exit(0);
  } else {
    console.log(`BŁĄD: ${porazki.length} z ${przeszlo + porazki.length} sprawdzeń nie przeszło:`);
    porazki.forEach((p) => console.log(`  - ${p}`));
    process.exit(1);
  }
}

main().catch((blad) => {
  console.error('\nTest przerwany:', blad.message);
  process.exit(1);
});
