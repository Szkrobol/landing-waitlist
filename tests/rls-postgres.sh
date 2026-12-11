#!/usr/bin/env bash
# tests/rls-postgres.sh
# Sprawdza supabase/schema.sql na prawdziwym PostgreSQL: czy RLS dopuszcza zapis
# i blokuje odczyt kluczem publicznym. Supabase to PostgreSQL, więc zachowanie
# reguł jest to samo.
#
# Wymaga lokalnego PostgreSQL i uprawnień do tworzenia bazy oraz ról.
# Uruchomienie (Debian/Ubuntu):
#   sudo -u postgres bash tests/rls-postgres.sh
# Kod wyjścia 0 oznacza, że wszystkie sprawdzenia przeszły.

set -u

BAZA="${BAZA:-waitlist_rls_test}"
KATALOG="$(cd "$(dirname "$0")/.." && pwd)"
SCHEMAT="$KATALOG/supabase/schema.sql"

if ! command -v psql >/dev/null 2>&1; then
  echo "Brak psql. Zainstaluj PostgreSQL albo uruchom ten test tam, gdzie jest."
  exit 2
fi

if [ ! -f "$SCHEMAT" ]; then
  echo "Nie znalazłem $SCHEMAT"
  exit 2
fi

przeszlo=0
porazki=0

ok() { przeszlo=$((przeszlo + 1)); echo "  ok   $1"; }
blad() { porazki=$((porazki + 1)); echo "  BŁĄD $1 :: $2"; }

# Oczekiwany sukces.
oczekuj_sukcesu() {
  local opis="$1" sql="$2"
  local wynik
  wynik=$(psql -X -q -v ON_ERROR_STOP=1 -d "$BAZA" -c "$sql" 2>&1)
  if [ $? -eq 0 ]; then ok "$opis"; else blad "$opis" "$(echo "$wynik" | head -2 | tr '\n' ' ')"; fi
}

# Oczekiwany błąd zawierający podany fragment.
oczekuj_bledu() {
  local opis="$1" sql="$2" fragment="$3"
  local wynik
  wynik=$(psql -X -q -v ON_ERROR_STOP=1 -d "$BAZA" -c "$sql" 2>&1)
  if [ $? -ne 0 ] && echo "$wynik" | grep -qi "$fragment"; then
    ok "$opis"
  else
    blad "$opis" "$(echo "$wynik" | head -2 | tr '\n' ' ')"
  fi
}

# Oczekiwana liczba wierszy zwrócona przez zapytanie.
oczekuj_liczby() {
  local opis="$1" sql="$2" oczekiwana="$3"
  local wynik
  wynik=$(psql -X -q -t -A -d "$BAZA" -c "$sql" 2>/dev/null | tr -d '[:space:]')
  if [ "$wynik" = "$oczekiwana" ]; then ok "$opis"; else blad "$opis" "otrzymano '$wynik', oczekiwano '$oczekiwana'"; fi
}

echo "# Przygotowanie bazy $BAZA"
psql -X -q -d postgres -c "drop database if exists $BAZA;" >/dev/null 2>&1
psql -X -q -d postgres -c "create database $BAZA;" >/dev/null 2>&1 || {
  echo "Nie mogę utworzyć bazy. Uruchom jako użytkownik postgres."
  exit 2
}

# Role i uprawnienia jak w Supabase.
psql -X -q -d "$BAZA" -c "create role anon nologin;" >/dev/null 2>&1
psql -X -q -d "$BAZA" -c "create role authenticated nologin;" >/dev/null 2>&1
psql -X -q -d "$BAZA" -c "create role service_role nologin bypassrls;" >/dev/null 2>&1
psql -X -q -d "$BAZA" -c "grant usage on schema public to anon, authenticated, service_role;" >/dev/null 2>&1

echo "# Wczytanie supabase/schema.sql"
if psql -X -q -v ON_ERROR_STOP=1 -d "$BAZA" -f "$SCHEMAT" >/dev/null 2>&1; then
  ok "schemat wczytuje się bez błędu"
else
  blad "schemat wczytuje się bez błędu" "$(psql -X -q -v ON_ERROR_STOP=1 -d "$BAZA" -f "$SCHEMAT" 2>&1 | head -3 | tr '\n' ' ')"
fi

echo "# Sprawdzenia RLS"

oczekuj_liczby "RLS jest włączone" \
  "select relrowsecurity from pg_class where oid = 'public.waitlist'::regclass;" "t"

oczekuj_liczby "istnieje dokładnie jedna polityka" \
  "select count(*) from pg_policies where schemaname='public' and tablename='waitlist';" "1"

oczekuj_liczby "brak polityki select dla anon" \
  "select count(*) from pg_policies where schemaname='public' and tablename='waitlist' and cmd='SELECT';" "0"

oczekuj_sukcesu "anon dopisuje poprawny wiersz" \
  "set role anon; insert into public.waitlist (email, firma, zgoda, zrodlo) values ('Biuro.Testowe@Rachunkowosc.PL', 'Biuro Kowalska', true, 'landing');"

oczekuj_bledu "anon nie dopisze bez zgody" \
  "set role anon; insert into public.waitlist (email, zgoda) values ('bez.zgody@example.pl', false);" "row-level security"

oczekuj_bledu "anon nie dopisze z błędnym adresem" \
  "set role anon; insert into public.waitlist (email, zgoda) values ('to nie jest email', true);" "row-level security"

oczekuj_bledu "duplikat adresu jest odrzucany" \
  "set role anon; insert into public.waitlist (email, zgoda) values ('biuro.testowe@rachunkowosc.pl', true);" "duplicate key"

oczekuj_liczby "anon widzi zero wierszy" \
  "set role anon; select count(*) from public.waitlist;" "0"

oczekuj_bledu "anon nie usunie wierszy" \
  "set role anon; delete from public.waitlist;" "permission denied"

oczekuj_bledu "anon nie zmieni wierszy" \
  "set role anon; update public.waitlist set firma = 'X';" "permission denied"

oczekuj_liczby "service_role widzi zapisany wiersz" \
  "set role service_role; select count(*) from public.waitlist;" "1"

echo
echo "===================================================="
if [ "$porazki" -eq 0 ]; then
  echo "OK: $przeszlo sprawdzeń RLS przeszło na PostgreSQL."
  exit 0
else
  echo "BŁĄD: $porazki z $((przeszlo + porazki)) sprawdzeń nie przeszło."
  exit 1
fi
