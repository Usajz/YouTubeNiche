# Internetowy Iceberg

Uruchom w katalogu gry poleceniem `node server.js` (Node.js 22.13+), potem otwórz [localhost:3000](http://localhost:3000). Serwer tworzy lokalną bazę SQLite. Możesz ustawić ścieżkę przez `QUIZ_DB`. Do uruchomienia losowego trybu wystarczy też bezpośrednio otworzyć `index.html`.

## Daily

Pięć kategorii dziennie według strefy Europe/Warsaw. Anonimowa sesja w ciasteczku pozwala wznowić grę. Rozpoznana odpowiedź lub wybranie pominięcia zamyka rundę. Nierozpoznaną odpowiedź można zgłosić i spróbować innego wpisu w tym samym pytaniu. Wynik można skopiować bez treści odpowiedzi.

Serwer przechowuje dla każdej edycji zamrożony zestaw pytań, aliasów i stawek. Popularność odpowiedzi to (trafienia z wcześniejszych edycji + 200 × udział początkowy) / (poprawne odpowiedzi z wcześniejszych edycji w kategorii + 200). Udziały początkowe są wyprowadzone z dotychczasowych punktów redakcyjnych i znormalizowane w kategorii. Trafienia dla aliasów i nazwy głównej liczą się razem.

Szacowany udział jest przeliczany logarytmicznie na 1–100 pkt. Przykładowo 10% daje 23 pkt, 1% daje 62 pkt, a 0,1% daje 100 pkt. Pominięta i nierozpoznana odpowiedź daje 0 pkt. Nie każdy zestaw pytań pozwala zdobyć pełne 500 pkt.

## Tryb testowy

Przycisk „Zagraj testowo” losuje pięć różnych kategorii z pełnej puli. Odpowiedzi są punktowane według tego samego modelu co w Daily. Próba testowa jest przechowywana w pamięci serwera do rozpoczęcia kolejnego testu i nie trafia do statystyk Daily.

## Moderacja

Ustaw `QUIZ_MODERATOR_TOKEN` przed uruchomieniem serwera i otwórz [localhost:3000/#moderacja](http://localhost:3000/#moderacja). Panel pokazuje oczekujące zgłoszenia i opcjonalne linki z dowodami. Przy akceptacji podaj dokładną nazwę istniejącej odpowiedzi, aby dodać alias, albo nową nazwę, aby dodać odpowiedź do danej kategorii. Akceptacje obowiązują w kolejnych edycjach i nie zmieniają już uzyskanych wyników.

SQLite wymaga trwałego dysku. W przypadku hostowania za HTTPS ustaw `QUIZ_SECURE_COOKIES=1`. Zasoby serwera są dostępne lokalnie domyślnie. Adres nasłuchu i port można ustawić przez `HOST` oraz `PORT`.
