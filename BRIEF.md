# Landing i lista oczekujących

**Status:** w budowie · **Właściciel:** Tymoteusz Szkrobol · **Repo:** https://github.com/Szkrobol/landing-waitlist · **Demo:** https://szkrobol.github.io/landing-waitlist/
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


- [ ] Działa na GitHub Pages pod publicznym linkiem wpisanym w README.
- [ ] Działa na telefonie (360 px) i na desktopie, bez poziomego przewijania.
- [ ] Zero requestów do Base44 i zero zależności od płatnych usług.
- [ ] README: co robi, jak uruchomić lokalnie, jak wdrożyć, link do demo, ograniczenia.
- [ ] `LICENSE` (MIT), `.gitignore`, `BRIEF.md` zaktualizowany o decyzje podjęte w trakcie.
- [ ] Testy logiki w `tests/` z runnerem bez zależności (`node tests/run.js` albo `python tests/run.py`), wszystkie przechodzą.
- [ ] Lighthouse (mobile) min. 90 w każdej kategorii poza PWA, jeśli PWA nie dotyczy.
- [ ] Commit po polsku: `projekt: co zmieniono`, jedna zmiana = jeden commit.
- [ ] Issue z etykietą `orchestrator` zamknięte z linkiem do demo i listą tego, co zostało poza zakresem.

- [ ] Zapis z formularza pojawia się w tabeli Supabase (test wykonany i opisany w README).
- [ ] RLS blokuje odczyt dla anon (próba select zwraca zero wierszy).
- [ ] Strona działa i wygląda dobrze bez JavaScriptu (formularz ma wersję awaryjną).
- [ ] Polityka prywatności zgodna z RODO w podstawowym zakresie: administrator, cel, podstawa, czas, prawa.
- [ ] Lighthouse mobile 95+.

## Poza zakresem

Płatności, logowanie użytkowników, panel administracyjny, mailingi automatyczne.

## Ryzyka

Zbieranie danych bez podstawy prawnej. Rozwiązanie: checkbox zgody, polityka prywatności, minimalny zakres danych (tylko e-mail i opcjonalnie firma).

---

## Definicja ukończenia

Projekt uznajemy za skończony, gdy wszystkie punkty z „Kryteria akceptacji" są spełnione i sprawdzone, demo działa pod publicznym linkiem, a Issue #1 jest zamknięte z podsumowaniem.
