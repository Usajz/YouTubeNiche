# Internetowy Iceberg

Uruchom w katalogu gry poleceniem `node server.js` (Node.js 22.13+), potem otwórz [localhost:3000](http://localhost:3000). Serwer tworzy lokalną bazę SQLite. Możesz ustawić ścieżkę przez `QUIZ_DB`. Do uruchomienia losowego trybu wystarczy też bezpośrednio otworzyć `index.html`.

## Wygląd: kafejka i winda

Gra toczy się na ekranie monitora w kafejce internetowej. Po każdej rundzie winda zjeżdża piętro niżej, do tej samej kafejki kilka lat wcześniej. Przy 10 rundach piętro zmienia się co dwie rundy.

| Era | Piętro | Lata | Klimat |
|---|---|---|---|
| 1 | Parter | 2020–2026 | stream room, neony |
| 2 | −1 | 2015–2019 | YouTube, CS:GO, fotele gamingowe |
| 3 | −2 | 2010–2014 | Minecraft, Kwejk, głośniki 2.1 |
| 4 | −3 | 2005–2009 | piwnica, monitory CRT, kable |
| 5 | −4 | 1995–2003 | Windows 95, modem, szum kineskopu |

- Kolory i ramki interfejsu: bloki `[data-era="1"]`–`[data-era="5"]` na początku `style.css`.
- Lata, nazwy pięter i rysunki pokoi: `kafejka.js`. Lista `ERAS` jest na górze, a rysunki w `rooms`.
- Czcionki Jersey 20 i VT323 (licencja OFL, pełne polskie znaki) są w `fonts/`, więc strona nie łączy się z Google.
- Przy systemowym ustawieniu ograniczenia ruchu piętra zmieniają się bez animacji.

## Opcjonalny serwer AI i zgłoszeń

Folder `backend/` zawiera gotowy Cloudflare Worker do trybu losowego: sprawdzanie niszowych odpowiedzi przez AI i zgłoszenia do GitHub Issues. Jest wyłączony, dopóki `BACKEND_URL` w `app.js` jest pusty. Instrukcja: [backend/README.md](backend/README.md).

## Daily

Pięć kategorii dziennie według strefy Europe/Warsaw. Anonimowa sesja w ciasteczku pozwala wznowić grę. Rozpoznana odpowiedź lub wybranie pominięcia zamyka rundę. Nierozpoznaną odpowiedź można zgłosić i spróbować innego wpisu w tym samym pytaniu. Wynik można skopiować bez treści odpowiedzi.

Serwer przechowuje dla każdej edycji zamrożony zestaw pytań, aliasów i stawek. Popularność odpowiedzi to (trafienia z wcześniejszych edycji + 200 × udział początkowy) / (poprawne odpowiedzi z wcześniejszych edycji w kategorii + 200). Udziały początkowe są wyprowadzone z dotychczasowych punktów redakcyjnych i znormalizowane w kategorii. Trafienia dla aliasów i nazwy głównej liczą się razem.

Szacowany udział jest przeliczany logarytmicznie na 1–100 pkt. Przykładowo 10% daje 23 pkt, 1% daje 62 pkt, a 0,1% daje 100 pkt. Pominięta i nierozpoznana odpowiedź daje 0 pkt. Nie każdy zestaw pytań pozwala zdobyć pełne 500 pkt.

## Tryb testowy

Przycisk „Zagraj testowo” losuje pięć różnych kategorii z pełnej puli. Odpowiedzi są punktowane według tego samego modelu co w Daily. Każda nowa próba zastępuje poprzednią grę testową w tej sesji. Próby testowe nie trafiają do statystyk Daily.

## Moderacja

Ustaw `QUIZ_MODERATOR_TOKEN` przed uruchomieniem serwera i otwórz [localhost:3000/#moderacja](http://localhost:3000/#moderacja). Panel pokazuje oczekujące zgłoszenia i opcjonalne linki z dowodami. Przy akceptacji podaj dokładną nazwę istniejącej odpowiedzi, aby dodać alias, albo nową nazwę, aby dodać odpowiedź do danej kategorii. Akceptacje obowiązują w kolejnych edycjach i nie zmieniają już uzyskanych wyników.

SQLite wymaga trwałego dysku. W przypadku hostowania za HTTPS ustaw `QUIZ_SECURE_COOKIES=1`. Zasoby serwera są dostępne lokalnie domyślnie. Adres nasłuchu i port można ustawić przez `HOST` oraz `PORT`.

## Netlify i Neon

Projekt Netlify buduje gałąź `main` z GitHuba poleceniem `npm run build`. Katalog `dist` zawiera wyłącznie statyczne zasoby, a `netlify/functions/quiz.mjs` obsługuje ścieżki `/api/daily`, `/api/practice`, `/api/report` i `/api/moderation`.

Ustaw w Netlify produkcyjne zmienne `DATABASE_URL` (adres połączenia Neon z rolą aplikacji) i `QUIZ_MODERATOR_TOKEN` (sekret do panelu `/#moderacja`). Sekrety trzymaj w ustawieniach Netlify. Zmiany zmiennych zostaną zastosowane po kolejnym wdrożeniu. Schemat startowy znajduje się w `db/schema.sql`. Zmiany struktury bazy stosuj w Neon przed wdrożeniem kodu, który ich wymaga.

Tryb testowy w wersji online zapisuje bieżącą rozgrywkę w osobnej tabeli na 24 godziny. Dzięki temu kolejne rundy działają także po zmianie instancji funkcji. Próby testowe nie wchodzą do statystyk Daily.

Lokalne `npm start` nadal korzysta z SQLite i tej samej logiki gry.

## Tagi, aliasy i źródła spoza bazy

Hasło w `data.js` może mieć pola `tags` (krótkie etykiety widoczne przy wyniku) i `verify` (czego nie udało się potwierdzić). Oba są opcjonalne. Kategoria ma własne `tags`, wspólne dla wszystkich haseł.

Tagi uzupełniaj partiami:

1. `node narzedzia/tagi.js status` pokazuje stan.
2. `node narzedzia/tagi.js eksport youtuber 50` zapisuje do `partia.json` 50 haseł bez tagów.
3. Uzupełnij `tags`, a w razie potrzeby `verify`, `newAliases` i `source`.
4. `node narzedzia/tagi.js wczytaj` sprawdza partię i dopisuje ją do `data.js`.
5. `node narzedzia/testy.js` uruchamia testy.

W trybie losowym odpowiedź, której nie ma w `data.js`, jest zawsze sprawdzana w tle w otwartych źródłach. Żadne nie wymaga klucza ani serwera, bo wszystkie pozwalają na zapytania prosto z przeglądarki (CORS):

| Źródło | Adres | Kategorie |
| --- | --- | --- |
| Polska Wikipedia | `pl.wikipedia.org/w/api.php` | youtuber, streamer, strona, gra, flash, relikt, seria, mem |
| Polska YouTube Wiki (Fandom) | `youtube.fandom.com/pl/api.php` | youtuber, wczesny YouTube, streamer, drama, seria |
| Wikidane | `www.wikidata.org/w/api.php` | youtuber, streamer, strona, gra, flash, relikt, seria, mem |
| Polskie Lost Media Wiki (Miraheze) | `plm.miraheze.org/w/api.php` | strona, gra, flash, relikt, seria |
| TVmaze | `api.tvmaze.com` | seria (polskie serie z YouTube'a) |
| CheapShark | `www.cheapshark.com/api/1.0` | gra (sklepy z grami na PC, tylko dokładna nazwa) |
| Wikisłownik | `pl.wiktionary.org/w/api.php` | slang (tylko znaczenia oznaczone jako slang) |

Źródła są pytane po kolei. Na jedno gra czeka najwyżej 4 sekundy, na całość 12, a zegar rundy wtedy stoi. Źródło, które zawiedzie, jest pomijane przez minutę. Wynik, także negatywny, zostaje w `localStorage` na 30 dni. Potwierdzone hasło daje stałe 40 pkt (`EXTERNAL_POINTS`). Nowe źródło dopisuje się do listy `SOURCES` w `app.js`.

Cytatów, past, virali oraz polityków i celebrytów żadne z tych źródeł nie potwierdza wiarygodnie, więc tam liczy się tylko baza. Daily i tryb testowy rozpoznają odpowiedzi po stronie serwera i nie korzystają z tych źródeł.

## Automatyzacja transkryptów i danych gry

[Pipeline danych z YouTube](PIPELINE.md) opisuje analizę w ChatGPT, Claude lub Gemini bez klucza API, sprawdzanie cytatów, import do PostgreSQL i przekazanie propozycji do moderacji. Automatyczna analiza przez OpenAI API jest opcjonalna.

## Katalog gier i twórców

[Katalog danych](CATALOG.md) opisuje relacje między grami, seriami, kanałami i twórcami oraz zapytania z rolami, datami i dowodami.
