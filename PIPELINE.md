# Pipeline danych z YouTube

Uruchamiaj polecenia z katalogu repozytorium (tego z `package.json`). Pipeline działa jako proces na komputerze z Pythonem. Aplikacja gry działa niezależnie.

## Który plik robi co

| Plik | Odpowiedzialność |
|---|---|
| [pipeline.py](transkrypcje/pipeline.py) | Lista filmów, kolejka, ekstrakcja, weryfikacja cytatów, zapis paczki i import. Polecenie `--help` pokazuje dostępne opcje. |
| [transkrypcje.py](transkrypcje/transkrypcje.py) | Zapis polskich napisów do TXT v3. Korzystają z niego pipeline, okno `Uruchom.cmd` i tryb `--batch` czytający `linki.txt`. |
| [prompt-pipeline.txt](transkrypcje/prompt-pipeline.txt) | Instrukcje ekstrakcji dla modelu. Pełny format paczki składa Python. [prompt-gemini.txt](transkrypcje/prompt-gemini.txt) służy do ręcznej analizy poza pipeline'em. |
| [research-schema.sql](db/research-schema.sql) | Tabele badawcze i transakcyjny import JSON v1. [import-research.ps1](db/import-research.ps1) to samodzielny importer PowerShell. |
| [research-review.sql](db/research-review.sql) | Most do istniejącego panelu gry. Kolejkuje pozycje w `public.reports`; decyzję podejmuje moderator. |

## Konfiguracja

- Python 3.10+ dla pipeline'u. Dodatkowe pakiety są opcjonalne.
- Ustaw `OPENAI_API_KEY` do ekstrakcji. Domyślny model to `gpt-4.1-nano`. Gdy porcja nie przejdzie walidacji odpowiedzi lub cytatu, pipeline ponawia tylko tę porcję przez `gpt-4.1-mini`. `OPENAI_MODEL` ustawia model główny, a `OPENAI_FALLBACK_MODEL` model awaryjny. Wartość `off` wyłącza model awaryjny. Oba modele muszą obsługiwać Chat Completions z JSON mode.
- Ustaw `YOUTUBE_API_KEY` z włączonym YouTube Data API v3 do synchronizacji całych kanałów. Istniejący TXT można przeanalizować bez klucza YouTube.
- Przy pobieraniu napisów zainstaluj lokalne zależności przez `transkrypcje/Instaluj-zaleznosci.cmd`. Przy dostarczonym lokalnym audio opcjonalnie zainstaluj Whisper CLI i FFmpeg. Domyślna transkrypcja działa lokalnie przez wielojęzyczny Whisper `tiny`. Przy słabej jakości użyj `transcribe-local --model base` lub ustaw `WHISPER_MODEL`.
- Przy imporcie ustaw `RESEARCH_DATABASE_URL` na adres bazy PostgreSQL 15+. Pipeline korzysta z Node.js i sterownika Neon z zależności projektu (`npm ci`). W środowisku bez sterownika może użyć `psql`. Samodzielny importer PowerShell używa `DATABASE_URL` i wymaga `psql`.
- W lokalnym terminalu możesz uruchomić `python transkrypcje/pipeline.py configure-secrets`. Polecenie pyta o `OPENAI_API_KEY` i `RESEARCH_DATABASE_URL` bez echa, po czym zapisuje je w ignorowanym `.env.research.local` w katalogu repozytorium. To lokalny plik tekstowy. Chroń go tak jak inne sekrety i nie przesyłaj go innym osobom. Zmienne środowiskowe mają pierwszeństwo.
- Zanim wyślesz transkrypty do modelu, uruchom `python transkrypcje/pipeline.py check-db`. Sprawdza połączenie i obecność funkcji importu.

```powershell
psql -X -v ON_ERROR_STOP=1 --dbname $env:RESEARCH_DATABASE_URL -f db/research-schema.sql
```

## Ścieżki uruchomienia

```powershell
# Sam katalog filmów, bez ekstrakcji AI
python transkrypcje/pipeline.py sync "https://www.youtube.com/@nazwa" --discover-only

# Próbne przetworzenie trzech filmów i import kompletnych paczek
python transkrypcje/pipeline.py sync "https://www.youtube.com/@nazwa" --limit 3 --to-db

# Pełny przebieg oraz jego status
python transkrypcje/pipeline.py sync "https://www.youtube.com/@nazwa" --to-db
python transkrypcje/pipeline.py status
python transkrypcje/pipeline.py retry-failed --to-db

# Cały lokalny folder TXT; zapis do bazy i oznaczanie nagłówków
python transkrypcje/pipeline.py import-transcripts

# Istniejący plik TXT albo ręcznie przygotowany JSON
python transkrypcje/pipeline.py analyze "C:/dane/transkrypt.txt" --to-db
python transkrypcje/pipeline.py import-json "C:/dane/paczka.json"

# Opcjonalny krok przy dostarczonym audio, po którym ponów pracę
python transkrypcje/pipeline.py transcribe-local "C:/dane/nagranie.wav" --source "https://www.youtube.com/watch?v=VIDEO_ID_11"
```

`sync` zapisuje metadane po stronie kolejki i analizuje treść TXT. Data publikacji filmu w kolejce pozostaje osobną informacją względem dat podanych w rozmowie. Filmy bez napisów dostają status `brak_transkryptu`. Wklejony własny TXT umieść w `transkrypcje/transkrypty/` pod nazwą `VIDEO_ID.txt` albo zakończ nazwę `[VIDEO_ID].txt`. Polecenie `transcribe-local` przyjmuje wyłącznie lokalny plik i tworzy TXT pod konwencją `VIDEO_ID.txt`.

## Oznaczanie użytych transkryptów i deduplikacja

`import-transcripts` przetwarza wszystkie TXT w `transkrypcje/transkrypty/`. Flaga `--directory` przyjmuje inny katalog. Włączony import sprawdza kanoniczne ID filmu w PostgreSQL **przed** analizą. Jeśli film jest już w bazie, skrypt pomija model i uzupełnia znacznik w lokalnej kopii TXT, także po zmianie nazwy pliku.

Po zatwierdzeniu kompletnego importu w bazie skrypt wpisuje trzecią linię nagłówka TXT: `Import research: zapisany; video_id=...; import_id=...`. Pierwszy wiersz pozostaje źródłem, a drugi wersją formatu. Znacznik pomija się przy dzieleniu tekstu i liczeniu klucza cache. Stan rozstrzyga baza wskazana przez `RESEARCH_DATABASE_URL`; sam znacznik nie blokuje importu do nowej bazy. Częściowy wynik ani błąd nie oznaczają pliku jako użytego.

Po aktualizacji uruchom ponownie `db/research-schema.sql`. Idempotentny schemat doda rejestr ID filmów. Funkcja importu blokuje podwójny zapis tego samego ID, nawet gdy dwa procesy dotrą do bazy w tym samym czasie. Uruchamiaj ekstrakcję pojedynczym procesem dla danej bazy, żeby równoległe sprawdzanie przed importem nie naliczyło dwukrotnie kosztu AI. Starsze pełne paczki jednoplikowe są wyszukiwane po adresie źródła. Ręczne polecenie `import-json` obsługuje także paczki wieloplikowe i deduplikuje je po całym JSON-ie.

## Wznowienie, koszty i pliki wynikowe

- Domyślna kolejka, wyniki i cache są w ignorowanym przez Git katalogu `transkrypcje/.pipeline/`. Globalna flaga `--state-dir` może wskazać inny trwały katalog. Uruchamiaj jeden aktywny proces na katalog stanu. W Harmonogramie zadań Windows ustaw katalog roboczy repo i zasadę pomijania startu przy uruchomionej instancji.
- `videos/<video_id>/video.json` zawiera metadane. `job.json` zawiera stan zadania. `analysis.json` wskazuje ścieżkę paczki, błędy, liczniki tokenów i liczbę zaakceptowanych porcji w podziale na modele. Dla polecenia `analyze` stan trafia pod `local/`.
- Skrypt używa plików `chunk-*.json` jako trwałych punktów wznowienia. Model główny, awaryjny, prompt i tekst wpływają na klucz cache. Zmiana modelu rozpoczyna nową wersję analizy. Po zmianie semantyki ekstrakcji lub dzielenia podbij wersję przy wywołaniu `digest` w `analyze`.
- Sukces jednej porcji zapisuje się natychmiast. Brakujące porcje są wykonywane przy ponowieniu. `czesciowy` zachowuje poprawny JSON i początek nieprzeanalizowanej porcji. Automatyczny import `--to-db` wymaga pełnej paczki. `import-json` pozwala ręcznie zaimportować wynik częściowy.
- `usage` obejmuje zapisane wyniki wszystkich porcji bieżącej wersji, także odczytanych z cache. To koszt analizy wersji liczony w tokenach. Licznik pomija nieudane wywołania. Kod ponawia przejściowe błędy HTTP i połączenia. Wady odpowiedzi modelu zostawiają porcję do ponowienia.
- Cytat musi wystąpić dosłownie i jednoznacznie w porcji TXT z ujednoliconymi łamaniami wierszy. Model ocenia sens wypowiedzi, a kod sprawdza tekst i odwołania. Sprzeczne wartości i niepewne tożsamości trafiają do kandydatów. Zakres pól obsługiwanych automatycznie jest podany w `FIELDS`; pozostałe twierdzenia zachowuje sekcja kandydatów.

## Droga z researchu do gry

W bazie PostgreSQL używanej przez grę zastosuj `db/schema.sql`, `db/research-schema.sql` oraz `db/research-review.sql` w tej kolejności. Jeśli research działa na osobnej bazie, jej dane można oceniać osobno, a do publikacji użyć paczki zaimportowanej do bazy gry.

```sql
SELECT id, import_id, section, name
FROM research.entities
WHERE name IS NOT NULL
ORDER BY id DESC;
```

```powershell
python transkrypcje/pipeline.py queue-review 123 seria "Nazwa serii"
```

Wybierz ID po sprawdzeniu dowodów i podaj kategorię z `data.js`. Polecenie przyjmuje obiekty z pełnego importu z dowodem zawierającym link YouTube. Następnie moderator używa istniejącego ekranu `/#moderacja`. Akceptacja zapisuje odpowiedź lub alias w `additions`, a status zgłoszenia można sprawdzić w `research.review_status`. Zamrożone edycje pozostają takie jak w dotychczasowym przepływie gry. Wspólną odpowiedź dla wzmianek z wielu filmów moderator wybiera przez wskazanie tej samej kanonicznej nazwy przy akceptacji. Lokalny wariant gry oparty na SQLite nie korzysta z mostu PostgreSQL.

## Przekazanie pracy Dybale

1. Claude Dybali otwiera repozytorium i ładuje [CLAUDE.md](CLAUDE.md) oraz [AGENTS.md](AGENTS.md).
2. Gdy dostanie linki do kanałów, przygotowuje je do uruchomienia lokalnego albo wykonuje `sync --discover-only` ze swoim kluczem YouTube. Eksperymenty bez kluczy może przeprowadzać na przykładowym TXT i podstawionych odpowiedziach modelu.
3. Antoni uruchamia analizę płatną i import na swoim komputerze. Jeśli Neon jest już dostępny przez autoryzowany konektor, do lokalnej ekstrakcji wystarczy `python transkrypcje/pipeline.py configure-secrets --openai-only`. Samodzielne polecenie `import-transcripts` wymaga też lokalnego `RESEARCH_DATABASE_URL`.
4. Wynik przekazywany drugiej osobie zawiera komendy i status zadania, liczbę importów, opcjonalne ID oraz błędy z pominięciem danych uwierzytelniających. Plik `.env.research.local` pozostaje na komputerze właściciela.
