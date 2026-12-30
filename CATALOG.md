# Katalog gier, serii, kanałów i twórców

Katalog to osobny schemat PostgreSQL, zbudowany nad danymi z transkryptów. Słownik pojęć jest w [GLOSSARY.md](GLOSSARY.md), a migracja w [db/catalog-schema.sql](db/catalog-schema.sql).

## Relacje

```mermaid
erDiagram
    GAMES ||--o{ SERIES_GAMES : "pojawia się w"
    SERIES ||--o{ SERIES_GAMES : "obejmuje"
    SERIES ||--o{ SERIES_CREATORS : "ma obsadę"
    CREATORS ||--o{ SERIES_CREATORS : "pełni rolę"
    SERIES ||--o{ SERIES_CHANNELS : "jest publikowana"
    CHANNELS ||--o{ SERIES_CHANNELS : "udostępnia"
    CREATORS ||--o{ CREATOR_CHANNELS : "prowadzi lub współtworzy"
    CHANNELS ||--o{ CREATOR_CHANNELS : "ma prowadzących"
    CREATORS ||--o{ CREATOR_GAME_ACTIVITIES : "podejmuje aktywność"
    GAMES ||--o{ CREATOR_GAME_ACTIVITIES : "dotyczy"
```

| Tabela | Co wpisywać |
|---|---|
| `catalog.objects` | Kanoniczną nazwę, slug i typ. Jedno ID identyfikuje Minecrafta niezależnie od liczby serii. Rejestr mieści też grupy, materiały, wydarzenia i cytaty. |
| `catalog.games`, `catalog.creators`, `catalog.channels`, `catalog.series` | Dane właściwe dla danego typu, np. data wydania gry, platforma i identyfikator kanału, okres oraz stan serii. |
| `catalog.series_games` | Gry w cyklu, rodzaj związku i okres. Wzmianka o grze w pojedynczej wypowiedzi może mieć typ `mentioned`. |
| `catalog.series_creators` | Udział osoby w cyklu. Osoba może mieć kilka ról albo ponownie dołączyć po przerwie. |
| `catalog.series_channels`, `catalog.creator_channels` | Publikacja i transmisja serii na różnych kanałach oraz role osób w prowadzeniu kanałów. |
| `catalog.creator_game_activities` | Obserwacja, że twórca grał, streamował, publikował, relacjonował lub organizował coś związanego z grą. Opcjonalnie wskaż kanał i okres. |
| `catalog.aliases`, `catalog.source_matches`, `catalog.support` | Warianty nazw, redakcyjne powiązania wzmianek z obiektem i dowody konkretnych pól lub relacji. |

Minecraft powinien mieć osobny rekord w `games`. Zestaw „Minecraft → serie → uczestnicy” to wynik zapytania. Wpisywanie listy twórców do rekordu gry utrudniłoby rozróżnienie zarządzania kanałem, występu gościnnego i faktycznego streamowania gry.

Daty zapisuj jako `2014`, `2014-06` lub `2014-06-08` zależnie od precyzji źródła. Początku ani końca nieznanego w materiale nie trzeba uzupełniać. Do ustalenia, czy okresy mogły się przecinać, baza wylicza zakres z podanej precyzji. Widok katalogu zwraca oryginalną precyzję. Pokazanie twórcy po tej ścieżce oznacza udział w cyklu w okresie, który może pokrywać się z obecnością gry. Potwierdzone streamowanie lub granie zapisuje się osobno w `creator_game_activities`.

## Zapytania

Uczestnicy serii powiązanych z Minecraftem wraz z rolą i okresami:

```sql
SELECT series, series_started_on, series_ended_on,
       creator, role, participation_started_on, participation_ended_on
FROM catalog.game_series_creators
WHERE game_slug = 'minecraft'
ORDER BY series, creator, role;
```

Twórcy z bezpośrednio udokumentowanym streamowaniem Minecrafta:

```sql
SELECT creator.name, activity.started_on, activity.ended_on, channel.name AS channel
FROM catalog.creator_game_activities activity
JOIN catalog.objects creator ON creator.id = activity.creator_id
JOIN catalog.objects game ON game.id = activity.game_id
LEFT JOIN catalog.objects channel ON channel.id = activity.channel_id
WHERE game.slug = 'minecraft' AND activity.activity = 'streamed'
ORDER BY creator.name, activity.started_on;
```

## Wypełnianie katalogu

1. Zaimportuj transkrypt do schematu `research` zgodnie z [pipeline'em](PIPELINE.md). Import zachowuje wzmianki i dowody.
2. Po sprawdzeniu tożsamości dodaj wpis do `catalog.objects` i odpowiedni rekord typu w tej samej transakcji. Jeśli kanoniczny wpis już istnieje, dopisz do niego kolejną zgodną wzmiankę przez `catalog.source_matches`. Sama zbieżność nazwy nie wystarcza do scalenia.
3. Zapisz potwierdzone powiązania w odpowiednich tabelach. W `catalog.support` wskaż ID twierdzenia z `research.claims`, jedno ID rekordu docelowego oraz pole, np. `started_on` albo `role_code`. Z `catalog.evidence` odczytasz potem twierdzenie, cytat i link do filmu. Dobierz twierdzenia tak, żeby osobno uzasadniały znane daty i role.
4. Decyzje o odpowiedziach widocznych w obecnej grze nadal przechodzą przez istniejący panel moderacji. Flaga aliasu w katalogu nie aktualizuje funkcji gry.

Najpierw zastosuj `db/research-schema.sql`, potem `db/catalog-schema.sql`. Migracja katalogu dodaje strukturę, widoki i słownik ról. Dane z transkryptów pozostają w schemacie źródłowym do czasu weryfikacji i przypisania.
