# Opcjonalny serwer gry (Cloudflare Worker)

Gra działa bez tego folderu. Serwer dodaje w **trybie losowym** dwie rzeczy, których nie da się bezpiecznie zrobić w przeglądarce:

| Adres | Co robi | Sekret |
|---|---|---|
| `POST /sprawdz` | AI sprawdza w sieci odpowiedź, której nie ma w `data.js` ani w otwartych źródłach. Zalicza ją tylko ze źródłem z wyników wyszukiwania. | `ANTHROPIC_API_KEY` |
| `POST /zglos` | Zakłada Issue z brakującą odpowiedzią i etykietą „brakująca odpowiedź”. | `GITHUB_TOKEN` |

Oba przyjmują `{ "category": "youtuber", "answer": "tekst gracza" }`.

Daily, „Zagraj testowo” i zgłoszenia z Daily obsługuje osobno `quiz-api.js` (Netlify i Neon). Ten serwer ich nie zmienia.

## Uruchomienie

W folderze `backend/`:

1. `npm install`
2. `npx wrangler login`
3. `npx wrangler kv namespace create CACHE` i wklej otrzymane `id` do `wrangler.toml`.
4. W `wrangler.toml` ustaw w `ALLOWED_ORIGINS` adres, pod którym działa gra.
5. `npx wrangler secret put ANTHROPIC_API_KEY`. Klucz utworzysz w [Claude Console](https://platform.claude.com/). Ustaw tam też miesięczny limit wydatków.
6. `npx wrangler secret put GITHUB_TOKEN`. Użyj tokena typu fine-grained tylko do repozytorium gry, z jednym uprawnieniem: Issues, Read and write.
7. `npm run deploy`
8. Adres z ostatniego kroku wpisz w `app.js` jako `BACKEND_URL` i wyślij zmianę na `main`.

Żeby wyłączyć serwer, ustaw z powrotem `BACKEND_URL = ""`.

Do prób lokalnych wpisz sekrety do `backend/.dev.vars` (plik jest w `.gitignore`), dodaj adres lokalnej gry do `ALLOWED_ORIGINS` i uruchom `npm run dev`. `npm test` sprawdza logikę bez sieci i bez kluczy.

## Warto wiedzieć

- **Koszt.** Każda nowa odpowiedź to płatne zapytanie do Claude z wyszukiwaniem. Werdykty są pamiętane przez 30 dni, a jeden adres IP ma limit 10 zapytań na minutę. Limit jest przybliżony, a sprawdzanie adresu strony nie zatrzyma kogoś, kto wysyła zapytania spoza przeglądarki. Właściwym zabezpieczeniem jest limit wydatków w Console.
- **Model** zmienisz w `CLAUDE_MODEL`. Domyślny Claude Opus 5.6 wymaga 30-dniowego przechowywania danych po stronie Anthropic. Gdy model odmówi odpowiedzi, API samo próbuje innego (`fallbacks`).
- **Zgłoszenia są publiczne**, jeśli repozytorium jest publiczne. Issue zawiera tylko kategorię i tekst wpisany przez gracza.
- Zaakceptowana odpowiedź nie trafia sama do bazy. Do `data.js` dopisuj ją ręcznie, po sprawdzeniu.
