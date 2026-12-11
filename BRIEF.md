# Landing i lista oczekujących

**Status:** wdrożone 11.12.2026 · **Właściciel:** Tymoteusz Szkrobol · **Repo:** https://github.com/Szkrobol/landing-waitlist · **Demo:** https://szkrobol.github.io/landing-waitlist/
**Brief z:** 11.12.2026 · **Orchestrator:** sesja Superagent, Issue #1

Landing produktu z listą oczekujących: statyczna strona, zapis przez Supabase REST z RLS, polityka prywatności, eksport CSV.

---

## Cel

Mieć stronę, na której można pokazać produkt i zbierać zapisy, zanim produkt istnieje. Zapis trafia do bazy, którą kontroluje Tymoteusz, a nie do narzędzia, do którego straci dostęp.

## Dla kogo

Produkt A (agent FAQ dla biur rachunkowych) i każdy kolejny pomysł wymagający strony i listy chętnych.

## Zakres MVP

- Sekcje: nagłówek z obietnicą, problem, jak działa (3 kroki), demo (obraz lub krótkie wideo), cennik, FAQ, formularz zapisu, stopka z polityką prywatności.
- Formularz: e-mail, opcjonalnie nazwa firmy, checkbox RODO, honeypot na boty, walidacja po stronie klienta i serwera (RLS).
- Zapis przez Supabase REST (anon key w `config.js`, wklejana przy wdrożeniu), tabela `waitlist` z RLS: insert dla anon, brak select dla anon.
- Panel: instrukcja eksportu CSV z Supabase w README, plus opcjonalny prosty widok admina po kluczu w URL (poza MVP, opisany jako rozszerzenie).
- Wersja awaryjna bez Supabase: `mailto:` z gotową treścią, przełączana flagą w `config.js`.
- SEO: meta, OG image, sitemap, robots, dane strukturalne, szybkie ładowanie bez JS.

## Ekrany

1. Landing (sekcje, jedna kolumna, kotwice).
2. Potwierdzenie zapisu (stan po wysłaniu).
3. Polityka prywatności.

## Stos i ograniczenia


- **Frontend:** HTML + CSS + JavaScript (vanilla, bez frameworka i bez build-stepu). Jeśli okaże się, że framework daje realną korzyść, decyzja musi być uzasadniona w README.
- **Zależności:** tylko biblioteki ładowane lokalnie z `vendor/` (żadnych CDN w produkcji), wersje przypięte.
- **Dane:** pliki JSON w repo albo localStorage. Żadnych encji Base44, żadnych backend functions, żadnych workflowów Base44.
- **Hosting:** GitHub Pages z gałęzi `main`, katalog główny.
- **Sekrety:** `.env` lokalnie, GitHub Secrets w CI. Zero kluczy w repo i w historii commitów.
- **Wygląd:** wspólny motyw `assets/theme.css` (ciemny, responsywny, dostępny), własne SVG zamiast obrazków, bez zewnętrznych fontów.

- Supabase (darmowy plan) albo Neon. Klucz anon w `config.js` jest publiczny z założenia, bezpieczeństwo zapewnia RLS.
- Zero Base44: żadnych encji, formularzy Base44 ani hostingu Base44.

## Kryteria akceptacji


- [x] Działa na GitHub Pages pod publicznym linkiem wpisanym w README.
- [x] Działa na telefonie (360 px) i na desktopie, bez poziomego przewijania.
- [x] Zero requestów do Base44 i zero zależności od płatnych usług.
- [x] README: co robi, jak uruchomić lokalnie, jak wdrożyć, link do demo, ograniczenia.
- [x] `LICENSE` (MIT), `.gitignore`, `BRIEF.md` zaktualizowany o decyzje podjęte w trakcie.
- [x] Testy logiki w `tests/` z runnerem bez zależności (`node tests/run.js`), wszystkie przechodzą.
- [x] Lighthouse (mobile) min. 90 w każdej kategorii poza PWA, jeśli PWA nie dotyczy.
- [x] Commit po polsku: `projekt: co zmieniono`, jedna zmiana = jeden commit.
- [x] Issue z etykietą `orchestrator` zamknięte z linkiem do demo i listą tego, co zostało poza zakresem.

- [ ] Zapis z formularza pojawia się w tabeli Supabase (test wykonany i opisany w README).
      Częściowo: sprawdzone end to end przeciw atrapie REST z regułami RLS i na prawdziwym PostgreSQL 15. Weryfikacja na hostowanym projekcie Supabase wymaga kluczy właściciela, patrz README, sekcja o teście zapisu.
- [x] RLS blokuje odczyt dla anon (próba select zwraca zero wierszy). Sprawdzone na PostgreSQL 15, `tests/rls-postgres.sh`, 12/12.
- [x] Strona działa i wygląda dobrze bez JavaScriptu (formularz ma wersję awaryjną).
- [x] Polityka prywatności zgodna z RODO w podstawowym zakresie: administrator, cel, podstawa, czas, prawa.
- [x] Lighthouse mobile 95+ (wynik 100 w każdej kategorii).

## Poza zakresem

Płatności, logowanie użytkowników, panel administracyjny, mailingi automatyczne.

## Ryzyka

Zbieranie danych bez podstawy prawnej. Rozwiązanie: checkbox zgody, polityka prywatności, minimalny zakres danych (tylko e-mail i opcjonalnie firma).

---

## Definicja ukończenia

Projekt uznajemy za skończony, gdy wszystkie punkty z „Kryteria akceptacji" są spełnione i sprawdzone, demo działa pod publicznym linkiem, a Issue #1 jest zamknięte z podsumowaniem.

---

## Decyzje podjęte w trakcie realizacji (11.12.2026)

1. **Tryb zapisu domyślnie `mailto`, nie `supabase`.** W momencie wdrożenia nie było projektu Supabase ani kluczy, a landing musi działać od pierwszego dnia. Zapis przez program pocztowy jest szczery (nie udaje bazy), a przełączenie to jedna linia w `assets/config.js` po wklejeniu adresu i klucza anon.
2. **Walidacja serwerowa bez backendu.** Zamiast funkcji serwerowej: ograniczenia `check` w tabeli plus polityka RLS `with check`. Klient i baza sprawdzają te same warunki, więc obejście walidacji w przeglądarce nic nie daje.
3. **Potwierdzenie jako stan strony, nie osobny adres.** Trzeci ekran z briefu jest stanem tej samej strony, bo osobny URL po zapisie dublowałby treść i utrudniał powrót. Fokus i `aria-live` przenoszą uwagę na potwierdzenie.
4. **Brak frameworka, brak katalogu `vendor/`.** Zero bibliotek: walidacja, `mailto`, obsługa odpowiedzi HTTP i testy to własny kod. Strona ładuje dwa pliki JS i dwa pliki CSS.
5. **Testy w trzech warstwach.** Logika i pliki (`tests/run.js`), przeglądarka bez Puppeteera przez protokół DevTools (`tests/e2e.js`), RLS na prawdziwym PostgreSQL (`tests/rls-postgres.sh`). Atrapa Supabase istnieje tylko w testach, nie w produkcie.
6. **Obraz OG generowany lokalnie przez Chrome headless.** Brak bibliotek do grafiki, źródło w `narzedzia/og-zrodlo.html`, polecenie w README.
7. **Panel administracyjny i widok po kluczu zostają poza zakresem.** Eksport CSV z panelu Supabase wystarcza, a widok po kluczu wymagałby funkcji serwerowej z kluczem serwisowym, czyli nowego ryzyka.
8. **Treść produktu wzięta z planu 14 dni** (audyt 0 zł, pilotaż 390 zł/mies. po efekcie, wdrożenie 990 zł + 190 zł/mies.). Liczby w sekcji problemu są przykładem, nie badaniem, i tak są opisane na stronie.
9. **Adres kontaktowy z historii commitów repozytorium**, do zmiany w `assets/config.js` i w stopce. Polityka prywatności wskazuje ten sam adres jako kontakt administratora.
