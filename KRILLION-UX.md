# Krillion.io i projekt UX Internetowego Iceberga

## Zakres

Opis dotyczy gry na `krillion.io`, w tym publicznych ekranów widocznych w anonimowej sesji w Edge. Krillion używa kilku odrębnych form rozgrywki. Wnioski dla Iceberga są osobną propozycją projektową. Ekrany za logowaniem lub odblokowaniem oraz przebieg rzeczywistego meczu wieloosobowego pozostają poza bezpośrednim testem.

## Krillion · od wejścia do pierwszej odpowiedzi

| Krok | Co widzi i robi gracz | Skutek |
|---|---|---|
| 1. Wejście | Na powierzchni widzi nazwę trybu, numer dzisiejszego nurkowania, wynik 0, głębokość 0 i główny przycisk startu. Oprawa pokazuje trasę w głąb oceanu, z punktami orientacyjnymi na różnych wysokościach. | Można zrozumieć cel dzięki temu, że wynik i głębokość są widoczne od początku. Daily można rozpocząć bez logowania. |
| 2. Zasady | Rozwija krótką instrukcję pod ekranem gry. Zasady mówią o siedmiu wspólnych pytaniach, limicie 25 sekund i jednej rozgrywce dziennie. | Dostaje minimum informacji potrzebnych do pierwszej próby. Szczegóły o brakujących odpowiedziach i korekcie są w FAQ. |
| 3. Wybór ścieżki | Może rozpocząć Daily lub wejść do Unlimited, Archive, Themed Packs i Puffer Party. Menu prowadzi też do profilu, znajomych, ustawień i FAQ. | Główna akcja jest wyraźnie oddzielona od wyboru alternatywnego trybu. |
| 4. Odczyt pytania | Po starcie widzi treść pierwszego pytania i odliczanie przed otwarciem pola. HUD pokazuje numer pytania, wynik i głębokość. W obserwowanej sesji pierwsze odliczanie miało 7–8 sekund, a kolejne 3. | Może przeczytać zakres pytania i pomyśleć o odpowiedzi, zanim ruszy 25-sekundowy zegar. |
| 5. Wpis | Po otwarciu pola wpisuje jeden przykład należący do wskazanego zbioru. Zatwierdza Enterem lub przyciskiem Dive. Nie dostaje listy odpowiedzi wielokrotnego wyboru. | Wybiera ryzyko między bezpieczną, oczywistą odpowiedzią a pomysłem, który może dać więcej punktów. |

[Daily w Krillion.io](https://krillion.io/) · [FAQ twórcy](https://krillion.io/faq)

## Krillion · pętla jednej rundy

| Zdarzenie | Reakcja gry | Co może zrobić gracz |
|---|---|---|
| Wpis nierozpoznany | Pole pozostaje dostępne, pytanie i licznik rund się nie zmieniają, a czas dalej płynie. | Poprawić pisownię lub wysłać inną odpowiedź. |
| Zaproponowana korekta | Przy włączonym podglądzie pojawia się wpis gracza i rozpoznana nazwa. Na przykład testowa literówka w nazwie gatunku filmu pokazała propozycję do potwierdzenia, bez przyznania punktów. | Wysłać drugi raz, aby zatwierdzić, albo edytować tekst. |
| Wpis rozpoznany | Gra kończy przyjmowanie wpisów w rundzie, ujawnia rozpoznaną odpowiedź i wizualizuje jej poziom na pionowej skali. Animacja zmienia głębokość, a HUD aktualizuje wynik. | Odczytać, co zostało zaakceptowane i ile było warte. Potem świadomie przejść dalej przyciskiem. |
| Koniec czasu | Runda zamyka się bez punktów. Pojawia się akcja prowadząca do kolejnego pytania. | Kontynuować Daily mimo pustej rundy. |
| Następne pytanie | Zmienia się treść i numer rundy. Znowu jest czas na przeczytanie pytania przed aktywacją pola. | Zmienić strategię na podstawie poprzedniego wyniku. |

Krillion akceptuje część literówek i aliasów. Według twórcy bank odpowiedzi powstaje przez łączenie i czyszczenie odpowiednich źródeł. Automatyczna korekta obejmuje aliasy, więc potrafi przypisać wpis do innego hasła niż zamierzone. Twórca potwierdza też, że w banku zdarzają się braki. [FAQ twórcy](https://krillion.io/faq)

### Skala wyniku

| Poziom | Punkty | Przyrost głębokości |
|---|---:|---:|
| Plankton | 10 | 100 m |
| Too clever | 15 | 150 m |
| Schooler | 30 | 300 m |
| Rare | 60 | 600 m |
| Deep cut | 85 | 850 m |
| One in a Krillion | 100 | 1000 m |

W teście poprawna odpowiedź „Horror” dała 10 pkt i przesunęła licznik o 100 m. Gra animowała ten przyrost przed odblokowaniem następnego kroku. Brak trafienia daje 0 pkt. Maksimum to 700 pkt i 7000 m. W FAQ twórca rozróżnia scoring na podstawie miar znajomości haseł od pytań ocenianych przy wsparciu modeli językowych i ręcznej kontroli. Hasło warte 100 pkt uwzględnia też satysfakcję z odkrycia. Sam poziom punktowy nie wystarcza do wyliczenia odsetka graczy, którzy podali dane hasło. [Zasady na ekranie Daily](https://krillion.io/) · [FAQ o metodzie oceny](https://krillion.io/faq)

## Krillion · zakończenie, wynik i powrót

1. Po siódmej rundzie HUD pokazuje koniec nurkowania, a przycisk **Surface** otwiera podsumowanie.
2. Pierwszy blok podsumowania pokazuje numer edycji, wynik i głębokość. Obok jest wykres rozkładu wyników dnia, znacznik pozycji gracza i komunikat informujący, jaki odsetek graczy uzyskał niższy wynik.
3. Dziennik przedstawia siedem rund na skali głębokości. Osobna legenda klasyfikuje sumę punktów w pięciu zakresach: 0–150, 151–250, 251–350, 351–449 i 450+. To klasyfikacja całej gry, niezależna od sześciu poziomów pojedynczej odpowiedzi.
4. Podsumowanie ma dwie akcje udostępniania: kopiowanie wyniku i przekazanie do aplikacji przez **Share**. W ustawieniach można dołączyć adres gry.
5. Sekcja wyników poszczególnych rund pokazuje pytanie, rozpoznaną odpowiedź, jej punkty i liczbę osób, które podały to samo hasło. Wiersz da się rozwinąć do przeglądu odpowiedzi. Liczba dopasowań na ekranie końcowym i poziom punktowy mają różne znaczenie.
6. Dalej widać serię, liczbę rozegranych Daily, średnią, najlepszy wynik i odliczanie do kolejnej edycji. Gracz ma też przejście do Unlimited, archiwum, pakietów lub Puffer Party. Przy końcu strony może zaproponować pytanie i ocenić nurkowanie od 1 do 5.

W pełnym przejściu edycji 168 siedem popularnych trafień dało 70 pkt i 700 m. W osobnym przejściu sprawdziłem odrzucenie wpisu, upływ czasu i wznowienie nieukończonego Daily w tym samym profilu. [Daily w Krillion.io](https://krillion.io/) · [Dziennik gracza](https://krillion.io/account)

## Krillion · ekrany i tryby poza Daily

| Ekran | Ścieżka użytkownika | Zakres sprawdzenia |
|---|---|---|
| Unlimited | Wybiera Endless Dive i rozpoczyna rozgrywkę z osobnego ekranu. Numer rozgrywki jest widoczny przy starcie, a ekrany prowadzą też z powrotem do Daily i archiwum. | Dziennik pokazał 76 numerowanych zejść i pozycję nieskończoną. Powtórki zachowują najlepszy wynik. |
| Archive | Otwiera archiwum starych Daily. W anonimowej sesji widziałem ekran odblokowania Unlimited i odnośnik do przywrócenia dostępu. | Ekran przed odblokowaniem. |
| Themed Packs | Wybiera pakiet słowny, filmowy, sportowy lub geograficzny. Kafle podają liczbę rozgrywek w każdej serii. Strona oznaczała tę ofertę jako bezpłatną betę i pokazywała szykowany pakiet muzyczny. | Publiczny katalog oraz wejście do pierwszej rozgrywki filmowej. Po wejściu zmienia się także oprawa i jednostka postępu. |
| Puffer Party | Wpisuje pseudonim. Może wybrać wielkość gry i wejść do dobierania graczy z rankingiem lub bez, utworzyć pokój, wpisać kod albo dołączyć z listy publicznej. Lista pokazuje liczebność i stan pokoju. | Publiczny ekran wejściowy i zasady. Meczu z innymi graczami nie rozgrywałem. |
| My Krillion | Otwiera osobisty dziennik. Widzi aktualną i najlepszą serię, liczbę Daily, najlepszy wynik, ukończone tryby oraz zdobyte postacie. Dzień zmienia się o północy czasu wschodniego USA. Powtórka archiwum nie przedłuża serii. | Publiczny ekran statystyk i opis zasad serii. |
| Friends | Wybiera logowanie Google, aby dodać znajomych i porównywać dzienne wyniki oraz odpowiedzi w prywatnym rankingu. Interfejs zapowiada zapytanie o przeniesienie wcześniejszej historii z urządzenia. | Ekran przed logowaniem. |

[Unlimited](https://krillion.io/unlimited/classic) · [Archive](https://krillion.io/archive) · [Packs](https://krillion.io/packs) · [Puffer Party](https://krillion.io/party) · [My Krillion](https://krillion.io/account) · [Friends](https://krillion.io/friends)

### Ustawienia i powody powrotu

Ustawienia pozwalają ograniczyć animacje, poprawić rozróżnialność kolorów, włączyć albo wyłączyć podgląd korekt przed naliczeniem punktów oraz zdecydować, czy po odrzuceniu pole ma się wyczyścić. Osobny przełącznik dodaje adres gry do udostępnianego wyniku. Na ekranie startowym dostępne są też przełącznik dźwięku i garderoba. W dzienniku i wyborze postaci widać nagrody za ciąg rozegranych Daily.

[Menu gry](https://krillion.io/) · [Dziennik i nagrody](https://krillion.io/account)

### Puffer Party · przebieg wynikający z zasad

1. Gracze trafiają do wspólnego pokoju. Każdy próbuje nazwać pasujący przykład, zanim puffer wybuchnie.
2. Poprawna odpowiedź przekazuje puffer dalej. Gracze nie mogą powtarzać odpowiedzi już użytych przy bieżącym pytaniu. Rzadszy wpis przybliża gracza do zdobycia dodatkowego serca. Wspólny bezpiecznik nie zeruje się przy przekazaniu. Według FAQ domyślny nowy bezpiecznik jest losowany z zakresu 10–30 sekund.
3. Jeżeli w chwili przekazania zostało mniej niż 8 sekund, kolejny gracz dostaje co najmniej 8 sekund. Po wybuchu gra losuje kolejny bezpiecznik.
4. Celem jest zostać ostatnim graczem w rozgrywce. Licznik w Party jest mechaniką współdzieloną. Indywidualny limit na pytanie w Daily działa osobno.

[Publiczny ekran Puffer Party](https://krillion.io/party) · [FAQ o bezpieczniku](https://krillion.io/faq)

## Internetowy Iceberg · proponowane doświadczenie gracza

### Wejście

- Główna akcja to **Daily**, z datą, pięcioma kategoriami i zapowiedzią, że punktuje rzadkość odpowiedzi. Stan przycisku odpowiada sytuacji: **Zagraj**, **Wznów** albo **Zobacz wynik**.
- Obok **Zagraj testowo**. Losuje pięć różnych kategorii, pokazuje tę samą skalę co Daily i pozwala od razu zagrać w nowy zestaw. Próby testowe nie wpływają na stawki Daily.
- Krótka zasada przed startem: uznany wpis kończy rundę. Nierozpoznany można poprawić, zgłosić lub wybrać pominięcie. Pierwszą wersję projektujemy bez obowiązkowego konta.

### Runda

| Stan | Interfejs | Przejście |
|---|---|---|
| Pytanie gotowe | Numer 1/5, kategoria, pytanie z widocznym kryterium, suma punktów, pole i akcje Sprawdź oraz Pomiń. | Sprawdź wysyła tekst do serwera. Pomiń wyraźnie zamyka rundę za 0 pkt. |
| Sprawdzanie | Przycisk sprawdzania jest tymczasowo nieaktywny. | Odpowiedź wraca jako rozpoznana, nierozpoznana lub błąd połączenia. |
| Nie udało się potwierdzić | Zachowujemy treść pytania i wpis, zaznaczamy odpowiedź do szybkiej edycji. Krótki komunikat i akcja Zgłoś odpowiedź. | Kolejna próba wraca do sprawdzania. Zgłoszenie otwiera miejsce na opcjonalny link i kończy się potwierdzeniem w tej samej rundzie. |
| Rozpoznano | Pokazujemy kanoniczną nazwę, zdobyte punkty i szacowaną popularność w tej kategorii. | W docelowym UX kolejne pytanie otwiera jawny przycisk po przeczytaniu informacji zwrotnej. |
| Błąd połączenia | Informacja o problemie obok pola. Wpis zostaje. | Ponowienie pobiera stan zapisany przez serwer. |
| Koniec | Wynik, pięć wierszy z odpowiedziami i punktami, skrót do udostępnienia bez haseł. | Kopiuj wynik, wróć do menu lub uruchom losowy test. |

### Punktacja, której gracz może zaufać

- W Daily każdy ma te same kategorie i stawki zamrożone na dzień. Wpis i jego alias prowadzą do tego samego hasła. Pierwsza uznana odpowiedź zapisuje punkty; pominięcie zapisuje 0 pkt.
- Podstawą stawki jest udział danego hasła w poprawnych odpowiedziach na to pytanie, wygładzony szacunkiem początkowym. Waga szacunku wynosi dziś 200 odpowiedzi na kategorię. Model daje więcej punktów za niższy udział. Interfejs używa określenia „szacowana popularność”.
- Jeżeli dodamy korektę literówek, wynik wyszukiwania powinien najpierw pokazać rozpoznaną nazwę i wymagać potwierdzenia. Krótkie i wieloznaczne nicki to pierwsze przypadki do testów.
- Nierozpoznane próby i powtórki wysyłki nie zwiększają liczników trafień. Moderator może zaakceptować brakujący wpis jako nową odpowiedź lub alias. Ten wpis zacznie działać od kolejnej edycji.
- Udostępnienie zawiera datę, wynik, pięć znaczników rund i link. Przy zablokowanym schowku pokazujemy zaznaczony tekst do ręcznego skopiowania.

### Kolejność dalszych prac

1. Wydzielić ekran jakości odpowiedzi pomiędzy pytaniem a następną rundą. Gracz ma zobaczyć, jaki nick został przypisany i skąd wzięły się punkty, zanim wyświetli się następne pytanie.
2. Dopracować kryteria kategorii i krótkie opisy odkryć o polskim YouTubie. Sprawdzić na telefonach najdłuższe pytania, nicki z aliasami i powrót z formularza zgłoszenia.
3. Porównać w testach wersję bez stopera i z limitem. Jeśli wprowadzimy stoper, próba zgłoszenia nie powinna skracać czasu na następną odpowiedź; sposób zakończenia rundy po czasie wymaga osobnej decyzji.
4. Po ukończeniu pętli Daily rozważyć historię wyników, serie dni i pokoje ze znajomymi. Najpierw zbierać dane potrzebne do uczciwego porównywania punktów.
