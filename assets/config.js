// assets/config.js
// Jedyne miejsce z ustawieniami wdrożenia. Zmieniasz tutaj, nie w kodzie strony.
// Ten plik jest publiczny z założenia: klucz anon z Supabase jest kluczem publicznym,
// a bezpieczeństwo zapewnia RLS w bazie (patrz supabase/schema.sql).

window.WAITLIST_CONFIG = {
  // 'mailto'   zapis przez program pocztowy (działa od razu, bez bazy)
  // 'supabase' zapis do tabeli waitlist przez Supabase REST (wymaga url i anonKey)
  // 'demo'     zapis tylko w localStorage przeglądarki, do pokazania przepływu
  tryb: 'mailto',

  supabase: {
    // Adres projektu, np. 'https://abcdefghijklm.supabase.co' (bez ukośnika na końcu)
    url: '',
    // Klucz publiczny anon z ustawień projektu: Settings -> API -> Project API keys
    anonKey: '',
  },

  // Adres, na który trafia zapis w trybie 'mailto' i na który można zgłosić wypis.
  // Zmień na adres, którego naprawdę używasz do kontaktu z biurami.
  kontaktEmail: 'TymoteuszSzkrobol@gmail.com',

  // Podpis w treści maila i w stopce strony.
  podpis: 'Tymoteusz Szkrobol',
};
