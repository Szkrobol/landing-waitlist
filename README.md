# Landing i lista oczekujących

Strona produktu z zapisem na listę oczekujących: statyczny HTML, CSS i JavaScript, zapis przez Supabase REST z regułami RLS, polityka prywatności, eksport CSV z panelu Supabase.

**Demo:** https://szkrobol.github.io/landing-waitlist/ · **Produkt:** agent FAQ dla biur rachunkowych · **Licencja:** MIT · **Stan:** wdrożone, 11.12.2026

## Co to jest

Jednostronicowy landing produktu, który jeszcze nie istnieje, plus lista osób chętnych na pilotaż. Strona pokazuje obietnicę, problem, sposób działania, przykładową rozmowę, cennik i FAQ, a na końcu zbiera zapisy. Zapis trafia do bazy, którą kontroluje właściciel projektu, nie do narzędzia, od którego zależy dostęp do danych.

Produkt w treści to agent FAQ dla biur rachunkowych: odpowiada klientom biura na pytania administracyjne (terminy, dokumenty, status rozliczenia) i przekazuje człowiekowi sprawy, których nie powinien rozstrzygać. Treść i ceny pochodzą z planu 14 dni dla tego produktu. Jeśli landing ma dotyczyć innego pomysłu, zmienia się tekst w `index.html`, mechanizm zapisu zostaje ten sam.

## Co jest na stronie

- Nagłówek z obietnicą i dwoma wezwaniami do działania.
- Problem z trzema liczbami, wyraźnie oznaczonymi jako przykład, nie badanie.
- Jak działa: trzy kroki.
- Demo: przykładowa rozmowa klienta z agentem, w tym przekazanie sprawy do człowieka.
- Cennik: audyt, pilotaż 14 dni, wdrożenie od razu.
- FAQ w rozwijanych sekcjach.
- Formularz zapisu: e-mail, opcjonalna nazwa firmy, checkbox zgody, honeypot na boty.
- Potwierdzenie zapisu jako stan na tej samej stronie.
- Osobna strona polityki prywatności.

## Szybki start lokalnie

Projekt jest statyczny i nie ma build-stepu ani zależności.

```bash
git clone https://github.com/Szkrobol/landing-waitlist.git
cd landing-waitlist
python3 -m http.server 8000
# otwórz http://localhost:8000
```

Nie otwieraj `index.html` bezpośrednio z dysku. Formularz korzysta z modułów ES i `fetch`, więc potrzebny jest serwer HTTP.

## Tryby zapisu

Cała konfiguracja jest w `assets/config.js`. Jeden plik, trzy tryby.

| Tryb | Co robi | Kiedy używać |
| --- | --- | --- |
| `mailto` (domyślny) | Otwiera program pocztowy z gotową treścią zapisu na adres z `kontaktEmail`. Zero bazy, zero kont. | Gdy chcesz zbierać zapisy od razu, bez zakładania projektu w Supabase. |
| `supabase` | Wysyła `POST` do tabeli `waitlist` przez REST, kluczem publicznym anon. | Docelowy tryb produkcyjny. |
| `demo` | Zapisuje wpis w `localStorage` przeglądarki i mówi wprost, że nic nie wysłano. | Pokazywanie przepływu bez bazy, testy. |

Jeśli ustawisz `supabase`, ale zapomnisz adresu projektu albo klucza, strona sama zejdzie do `mailto` zamiast udawać, że zapisała. Adres kontaktowy jest w `kontaktEmail`, obecnie adres z historii commitów repozytorium. Zmień go na taki, którego naprawdę używasz do kontaktu z biurami.

## Supabase krok po kroku

1. Załóż darmowy projekt na https://supabase.com/dashboard.
2. Otwórz **SQL Editor**, wklej cały plik [`supabase/schema.sql`](supabase/schema.sql) i kliknij **Run**. Plik jest idempotentny, można go uruchomić ponownie.
3. Wejdź w **Project Settings → API** i skopiuj **Project URL** oraz klucz **anon public**.
4. Wklej je do `assets/config.js`:

```js
window.WAITLIST_CONFIG = {
  tryb: 'supabase',
  supabase: {
    url: 'https://twojprojekt.supabase.co',
    anonKey: 'eyJhbGciOi...',
  },
  kontaktEmail: 'twoj@adres.pl',
  podpis: 'Imię Nazwisko',
};
```

5. Zrób commit i push. GitHub Pages opublikuje zmianę w ciągu minuty.
6. Wyślij testowy zapis przez formularz, a potem sprawdź **Table Editor → waitlist**.

Klucz anon jest publiczny z założenia: trafia do przeglądarki każdego odwiedzającego. Bezpieczeństwo zapewnia RLS, nie tajność klucza. Klucza `service_role` nie wpisuj nigdzie w tej stronie.

### Co robi schemat bazy

- Tabela `waitlist`: `id`, `email`, `firma`, `zgoda`, `zrodlo`, `utworzono`.
- Ograniczenia `check`: poprawny format e-maila, długości pól, `zgoda` musi być prawdą.
- Unikalny indeks na `lower(email)`: jeden adres, jeden wiersz. Duplikat zwraca 409, a strona pokazuje „ten adres już jest na liście”.
- RLS włączone, jedna polityka `insert` dla roli `anon` z warunkami.
- Brak polityki `select`, `update` i `delete`. Klucz publiczny nie odczyta, nie zmieni i nie usunie żadnego wiersza.
- `revoke` na tabeli dla `anon` i `authenticated`, potem wąski `grant insert, select` dla `anon` oraz pełny dostęp dla `service_role`.

## Test zapisu do bazy: co zostało sprawdzone

Kryterium z briefu wymaga, żeby zapis z formularza trafił do tabeli, a RLS blokował odczyt. Sprawdziłem to w trzech warstwach:

1. **Reguły RLS na prawdziwym PostgreSQL 15** (`tests/rls-postgres.sh`, 12 sprawdzeń). Wczytany dokładnie ten sam `supabase/schema.sql`, role `anon` i `service_role` jak w Supabase. Wynik: poprawny wiersz wchodzi, brak zgody i błędny e-mail są odrzucane przez politykę, duplikat przez indeks, `select` jako `anon` zwraca zero wierszy, `update` i `delete` są zabronione, `service_role` widzi wiersz. Supabase to PostgreSQL, więc reguły działają identycznie.
2. **Klient w prawdziwej przeglądarce** (`tests/e2e.js`, headless Chrome, 56 sprawdzeń). Strona wysyła `POST` z kluczem anon pod adres REST, dostaje 201, pokazuje potwierdzenie, a wpis w bazie ma znormalizowany e-mail, przyciętą nazwę firmy, zgodę i źródło. Duplikat dostaje 409 i inny komunikat. Honeypot nie wysyła nic. `select` kluczem publicznym zwraca pustą listę.
3. **Weryfikacja na żywym projekcie Supabase** wymaga Twojego konta i kluczy, więc nie została wykonana w tej sesji. To jedyny punkt briefu sprawdzony symulacją, nie na hostowanej bazie. Po wklejeniu adresu i klucza według instrukcji wyżej zajmuje 2 minuty: wyślij zapis i sprawdź wiersz w Table Editor.

Test z pkt 2 używa lokalnej atrapy endpointu REST, która wymusza te same warunki co polityka RLS i zwraca te same kody HTTP (201, 403, 409). Atrapa nie zastępuje Supabase, tylko sprawdza, że strona wysyła właściwe dane i poprawnie czyta odpowiedzi.

## Eksport CSV z Supabase

Panel administracyjny jest poza zakresem MVP, więc eksport robisz w Supabase:

1. **Table Editor → waitlist → ⋯ → Export data as CSV** daje całą tabelę.
2. Albo w **SQL Editor**:

```sql
select email, firma, zgoda, zrodlo, utworzono
  from public.waitlist
 order by utworzono desc;
```

i przycisk **Download CSV** pod wynikiem.

Klucz `service_role` (Settings → API) ma pełny dostęp, ale używaj go tylko w panelu Supabase albo po stronie serwera. Nigdy w plikach tej strony.

### Opcjonalne rozszerzenie: widok admina po kluczu w URL

Poza MVP i świadomie nieimplementowane. Pomysł: `admin.html` z długim losowym kluczem w adresie, który wywołuje funkcję Edge (Supabase Functions) trzymającą `service_role` w sekretach projektu, a ta zwraca listę i CSV. Nie zrobiłem tego, bo to nowy wektor ataku i nowa powierzchnia utrzymania, a eksport z panelu Supabase wystarcza przy kilkudziesięciu zapisach.

## Testy

Wszystko bez zależności, sam Node i opcjonalnie lokalny PostgreSQL.

```bash
node tests/run.js          # 125 sprawdzeń: logika, treść, SEO, brak sekretów
node tests/e2e.js          # 56 sprawdzeń w headless Chrome
sudo -u postgres bash tests/rls-postgres.sh   # 12 sprawdzeń RLS na PostgreSQL
```

`tests/e2e.js` sam uruchamia serwer statyczny, atrapę Supabase i Chrome przez protokół DevTools, bez Puppeteera. Sprawdza między innymi:

- walidację po stronie klienta (pusty formularz, błędny adres, brak zgody),
- zapis do bazy i treść wiersza,
- duplikat adresu,
- pusty odczyt kluczem publicznym,
- honeypot,
- tryb demo i tryb mailto,
- wygląd i treść bez JavaScriptu,
- brak poziomego przewijania przy 360 px i 1280 px,
- etykiety pól, link pomijający nawigację,
- zero requestów do Base44 i zero requestów poza własny serwer,
- zero wyjątków w konsoli.

`tests/rls-postgres.sh` wymaga lokalnego PostgreSQL i uprawnień do tworzenia bazy. Tworzy osobną bazę testową, więc nie dotyka danych produkcyjnych.

## Lighthouse (mobile)

Wynik lokalny i na produkcji (https://szkrobol.github.io/landing-waitlist/), Chrome headless, formularz mobilny, kategorie bez PWA:

| Kategoria | Wynik |
| --- | --- |
| Performance | 100 |
| Accessibility | 100 |
| Best practices | 100 |
| SEO | 100 |

Strona nie ma zewnętrznych fontów, bibliotek ani obrazów rastrowych w treści (poza obrazem OG, który nie ładuje się na stronie). JavaScript to dwa małe pliki, bez frameworka.

Uwaga przy powtarzaniu pomiaru: jeśli w przeglądarce działają rozszerzenia (na przykład wtyczka automatyzacji wpięta na stałe w profil), ich skrypty wchodzą do strony i podnoszą TBT. W takim środowisku wynik spada do około 86 mimo identycznej strony. Pomiar z `--disable-extensions` daje 100.

## Wdrożenie

**GitHub Pages (używane):** gałąź `main`, katalog główny, plik `.nojekyll` wyłącza Jekyll. Push do `main` publikuje zmiany.

**Netlify albo Cloudflare Pages:** wystarczy podać repozytorium, katalog publikacji `.` i puste pole komendy build. Strona jest statyczna, więc działa bez konfiguracji.

**Własna domena:** dowolny z powyższych hostingów pozwala podpiąć domenę. Trzeba wtedy zmienić `canonical`, `og:url`, `og:image`, adresy w `sitemap.xml` i `robots.txt`.

## Struktura

```
.
├── index.html                 # landing, formularz, potwierdzenie
├── polityka-prywatnosci.html  # RODO w podstawowym zakresie
├── assets/
│   ├── theme.css              # wspólny motyw projektów
│   ├── landing.css            # style tej strony
│   ├── config.js              # tryb zapisu, klucz anon, adres kontaktowy
│   ├── lib.js                 # logika: walidacja, payload, mailto, odpowiedzi HTTP
│   ├── app.js                 # obsługa formularza i stanów strony
│   ├── favicon.svg
│   └── og.png                 # obraz do social media, 1200x630
├── supabase/schema.sql        # tabela, ograniczenia, RLS, uprawnienia
├── tests/
│   ├── run.js                 # testy logiki i plików
│   ├── e2e.js                 # test w przeglądarce
│   └── rls-postgres.sh        # RLS na prawdziwym PostgreSQL
├── narzedzia/og-zrodlo.html   # źródło obrazu OG, do regeneracji
├── sitemap.xml, robots.txt, .nojekyll
├── BRIEF.md                   # zakres i kryteria akceptacji
└── README.md
```

Obraz OG odtwarzasz bez bibliotek:

```bash
google-chrome --headless=new --no-sandbox --hide-scrollbars \
  --window-size=1200,630 --screenshot=assets/og.png \
  --virtual-time-budget=1500 file://$PWD/narzedzia/og-zrodlo.html
```

## SEO i dostępność

- Meta description, canonical, Open Graph, Twitter card, `theme-color`, favicon SVG.
- Dane strukturalne JSON-LD: `WebSite`, `Person`, `FAQPage` zgodny z widocznym FAQ.
- `sitemap.xml` i `robots.txt`.
- Treść czytelna bez JavaScriptu, formularz ma wersję awaryjną z linkiem `mailto`.
- Etykiety przy każdym polu, komunikaty błędów powiązane przez `aria-describedby`, `aria-invalid`, `role="alert"`, fokus przenoszony na pierwszy błąd i na potwierdzenie.
- Link pomijający nawigację, kontrast tekstu powyżej 4,5:1, obsługa `prefers-reduced-motion`, tryb jasny i ciemny.

## Prywatność

Formularz zbiera tylko e-mail i opcjonalną nazwę firmy, na podstawie zgody (art. 6 ust. 1 lit. a RODO). Szczegóły: [polityka prywatności](https://szkrobol.github.io/landing-waitlist/polityka-prywatnosci.html). Strona nie używa cookies do śledzenia ani narzędzi analitycznych.

## Ograniczenia i czego nie ma

- **Brak płatności, logowania i panelu administracyjnego.** To świadomie poza zakresem MVP.
- **Brak automatycznych mailingów.** Zapis nie wysyła potwierdzenia mailem, bo to wymaga zewnętrznej usługi.
- **Tryb `mailto` nie zapisuje nic po stronie serwera.** Zapis istnieje dopiero wtedy, gdy ktoś wyśle wiadomość. Dlatego tryb produkcyjny to `supabase`.
- **Brak weryfikacji adresu (double opt-in).** Ktoś może wpisać cudzy adres. Przy kilkudziesięciu zapisach to akceptowalne, przy tysiącach trzeba dodać potwierdzenie mailem.
- **Honeypot nie zatrzyma celowego bota.** Zatrzymuje masowe wypełnianie formularzy, nie ukierunkowany atak. Rate limiting jest po stronie Supabase (limity planu).
- **Tekst produktu i ceny są przykładowe.** Liczby w sekcji problemu to wyliczenie, nie badanie. Trzeba je podmienić na dane z audytu.
- **Weryfikacja na żywym Supabase czeka na klucze.** Patrz sekcja o teście zapisu.

## Licencja

MIT, szczegóły w [LICENSE](LICENSE).
