import argparse
import base64
import hashlib
from getpass import getpass
import json
import os
from itertools import islice
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
from tempfile import NamedTemporaryFile, TemporaryDirectory
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlencode, urlsplit
from urllib.request import Request, urlopen

from transkrypcje import OUTPUT, TRANSCRIPT_FORMAT, save_transcript, video_id

ROOT = Path(__file__).resolve().parent
DEFAULT_STATE = ROOT / ".pipeline"
SECRETS_PATH = ROOT.parent / ".env.research.local"
RESEARCH_SECRET_NAMES = ("OPENAI_API_KEY", "RESEARCH_DATABASE_URL")
DEFAULT_MODEL = "gpt-4.1-nano"
QUALITY_MODEL = "gpt-4.1-mini"
VIDEO_ID = re.compile(r"[A-Za-z0-9_-]{11}")
CHANNEL_ID = re.compile(r"UC[A-Za-z0-9_-]{22}")

# Identity field followed by supported optional scalar or list fields.
FIELDS = {
    "tworcy": "nazwa imie_i_nazwisko_publiczne jezyki_tworczosci[] spolecznosci[] pierwsza_udokumentowana_aktywnosc aliasy[]",
    "kanaly": "nazwa platforma otwarty poprzednie_nazwy[] prowadzacy[]",
    "aktywnosci": "rola tworca_id kanal_id format gra tresci[] od do ostatnia_potwierdzona_transmisja",
    "serie": "tytul aliasy[] gra jezyk format[] opis kanal_id pierwszy_odcinek ostatni_odcinek liczba_odcinkow powiazane_materialy[] uczestnicy[]",
    "materialy": "tytul aliasy[] typ gra tematy[] jezyk published_at data_transmisji data_publikacji_zapisu kanal_id kanal_transmisji_id seria_id numer_odcinka autorzy[]",
    "wydarzenia": "nazwa aliasy[] typ spolecznosc platformy[] tematy[] od do opis uczestnicy[] przebieg[]",
    "cytaty": "tekst warianty[] wypowiedzial seria_id material_id kontekst",
    "pozostale_obiekty": "nazwa typ aliasy[] opis okres powiazane_id[]",
    "statystyki": "metryka obiekt_id wartosc przyblizona odczytano",
    "przeslanki_redakcyjne": "cecha obiekt_id uzasadnienie",
}
REFERENCES = {
    "tworca_id": {"tworcy"}, "wypowiedzial": {"tworcy"}, "prowadzacy": {"tworcy"},
    "kanal_id": {"kanaly"}, "kanal_transmisji_id": {"kanaly"}, "seria_id": {"serie"},
    "material_id": {"materialy"}, "powiazane_materialy": {"materialy"},
    "obiekt_id": set(FIELDS), "powiazane_id": set(FIELDS),
}
ARRAY_SECTIONS = (*FIELDS, "zrodla", "kandydaci_do_weryfikacji", "decyzje_redakcyjne")
PROMPT_PATH = ROOT / "prompt-pipeline.txt"
IMPORT_MARKER = "Import research: zapisany"


def required_env(name):
    value = os.getenv(name)
    if not value:
        raise ValueError(f"Ustaw {name}.")
    return value


def load_research_env():
    if not SECRETS_PATH.is_file():
        return
    for line in SECRETS_PATH.read_text(encoding="utf-8-sig").splitlines():
        name, separator, value = line.partition("=")
        if separator and name.strip() in RESEARCH_SECRET_NAMES:
            os.environ.setdefault(name.strip(), value.strip())


def configure_secrets(*, openai_only=False):
    if not sys.stdin.isatty():
        raise ValueError("Uruchom configure-secrets w lokalnym interaktywnym terminalu.")
    if SECRETS_PATH.is_file():
        raise ValueError(f"{SECRETS_PATH.name} już istnieje. Edytuj go lokalnie.")
    names = ("OPENAI_API_KEY",) if openai_only else RESEARCH_SECRET_NAMES
    values = {name: getpass(f"{name}: ").strip() for name in names}
    if not values["OPENAI_API_KEY"].startswith("sk-"):
        raise ValueError("OPENAI_API_KEY powinien zaczynać się od sk-.")
    if not openai_only:
        url = urlsplit(values["RESEARCH_DATABASE_URL"])
        if url.scheme not in {"postgres", "postgresql"} or not url.hostname or not url.password:
            raise ValueError("Wklej pełny adres połączenia PostgreSQL z panelu Neon.")
    with SECRETS_PATH.open("x", encoding="utf-8") as file:
        for name, value in values.items():
            file.write(f"{name}={value}\n")
    print(f"Ustawiono dane w {SECRETS_PATH.name}.")


def request_json(url, *, body=None, headers=None, retries=2):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    request = Request(url, data=data, headers=headers or {})
    for attempt in range(retries + 1):
        try:
            with urlopen(request, timeout=120) as response:
                return json.load(response)
        except HTTPError as error:
            status = error.code
            error.close()
            if status not in {408, 429, 500, 502, 503, 504} or attempt == retries:
                # The request URL can include the YouTube API key.
                raise RuntimeError(f"{urlsplit(url).hostname}: HTTP {status}") from None
        except (URLError, TimeoutError):
            if attempt == retries:
                raise RuntimeError(f"{urlsplit(url).hostname}: problem z połączeniem") from None
        time.sleep(2 ** attempt)


def youtube(endpoint, **params):
    params["key"] = required_env("YOUTUBE_API_KEY")
    url = f"https://www.googleapis.com/youtube/v3/{endpoint}?{urlencode(params)}"
    return request_json(url)


def channel_query(link):
    url = urlsplit(link.strip())
    if url.scheme not in {"https", "http"} or url.hostname not in {
        "youtube.com", "www.youtube.com", "m.youtube.com",
    }:
        raise ValueError("Podaj link YouTube z /@handle, /channel/ID albo /user/nazwa.")
    parts = unquote(url.path).strip("/").split("/")
    if parts[0].startswith("@") and len(parts[0]) > 1:
        return {"forHandle": parts[0]}
    if len(parts) >= 2 and parts[0] == "channel" and CHANNEL_ID.fullmatch(parts[1]):
        return {"id": parts[1]}
    if len(parts) >= 2 and parts[0] == "user" and parts[1]:
        return {"forUsername": parts[1]}
    raise ValueError("Podaj link YouTube z /@handle, /channel/ID albo /user/nazwa.")


def channel_videos(link):
    result = youtube("channels", part="contentDetails", **channel_query(link))
    if len(result.get("items", [])) != 1:
        raise ValueError("Nie udało się rozpoznać kanału.")
    channel = result["items"][0]
    playlist = channel["contentDetails"]["relatedPlaylists"]["uploads"]
    page_token = None
    while True:
        params = {"part": "snippet,contentDetails", "playlistId": playlist, "maxResults": 50}
        if page_token:
            params["pageToken"] = page_token
        page = youtube("playlistItems", **params)
        for item in page.get("items", []):
            details = item.get("contentDetails", {})
            identifier = details.get("videoId", "")
            if VIDEO_ID.fullmatch(identifier):
                yield identifier, {
                    "channel_id": channel["id"],
                    "title": item.get("snippet", {}).get("title"),
                    "published_at": details.get("videoPublishedAt"),
                }
        page_token = page.get("nextPageToken")
        if not page_token:
            return


def read_json(path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        try:
            json.dump(payload, file, ensure_ascii=False, indent=2)
            file.write("\n")
        except BaseException:
            file.close()
            temporary.unlink(missing_ok=True)
            raise
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def transcript_text(path):
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    url = None
    if lines and lines[0].startswith("Źródło: "):
        url = lines.pop(0).removeprefix("Źródło: ").strip() or None
    if lines and lines[0] == TRANSCRIPT_FORMAT:
        lines.pop(0)
    if lines and lines[0].startswith(IMPORT_MARKER):
        lines.pop(0)
    text = " ".join(line.strip() for line in lines if line.strip())
    if not text:
        raise ValueError("Transkrypt jest pusty.")
    return url, text


def chunks(text, size=6000, overlap=300):
    start = 0
    while start < len(text):
        end = min(start + size, len(text))
        if end < len(text):
            split = text.rfind(" ", start + size // 2, end)
            if split != -1:
                end = split
        yield text[start:end]
        if end == len(text):
            break
        start = end - overlap


def digest(*values):
    return hashlib.sha256(json.dumps(values, ensure_ascii=False).encode("utf-8")).hexdigest()


def extract_chunk(text, model, prompt):
    payload = {
        "model": model,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": prompt},
            {"role": "user", "content": text},
        ],
    }
    response = request_json(
        "https://api.openai.com/v1/chat/completions",
        body=payload,
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + required_env("OPENAI_API_KEY"),
        },
    )
    choice = response["choices"][0]
    if choice["finish_reason"] != "stop" or not choice["message"].get("content"):
        raise ValueError("Model nie zwrócił kompletnego wyniku.")
    records = json.loads(choice["message"]["content"]).get("fakty")
    if not isinstance(records, list):
        raise ValueError("Oczekiwano tablicy fakty.")
    for record in records:
        if not isinstance(record, dict):
            raise ValueError("Błędny rekord faktu.")
        for field in ("sekcja", "obiekt", "pole", "cytat", "twierdzenie"):
            if not isinstance(record.get(field), str) or not record[field].strip():
                raise ValueError(f"Brak pola {field} w rekordzie.")
        if not isinstance(record.get("wartosc"), (str, bool, int, float, dict)):
            raise ValueError("Oczekiwano pojedynczej wartości lub obiektu udziału.")
        if not isinstance(record.get("niepewnosc"), (str, type(None))):
            raise ValueError("Nieprawidłowa niepewność.")
        if text.count(record["cytat"]) != 1:
            raise ValueError("Cytat musi wystąpić dosłownie i jednoznacznie w porcji.")
    return {"records": records, "usage": response.get("usage", {})}


def build_package(filename, url, records, failed):
    package = {section: [] for section in ARRAY_SECTIONS}
    package["schema_version"] = 1
    package["analiza"] = {
        "status": "czesciowy" if failed else "pelny",
        "pliki": [{"nazwa": filename, "url": url}],
        "uwagi": [f"{filename}: {note}" for note in failed],
    }
    if url is None:
        package["analiza"]["uwagi"].append("Brak URL w nagłówku transkryptu.")

    evidence = {}
    objects = {}
    seen = set()

    def attach(item, field, statement, quote):
        if quote not in evidence:
            source = {
                "id": f"zrodlo_{len(evidence) + 1:04d}", "url": url,
                "plik": filename, "fragment": quote, "potwierdza": [],
            }
            evidence[quote] = source
            package["zrodla"].append(source)
        source = evidence[quote]
        claim = {"obiekt_id": item["id"], "pole": field, "twierdzenie": statement}
        if claim not in source["potwierdza"]:
            source["potwierdza"].append(claim)
        if source["id"] not in item["dowody"]:
            item["dowody"].append(source["id"])

    def candidate(record, reason, item=None):
        entries = package["kandydaci_do_weryfikacji"]
        entry = {
            "id": f"kandydat_{len(entries) + 1:04d}",
            "obiekt_id": item["id"] if item else None,
            "twierdzenie": record["twierdzenie"], "powod": reason,
            "status": "do_weryfikacji", "dowody": [],
        }
        entries.append(entry)
        attach(entry, "twierdzenie", record["twierdzenie"], record["cytat"])

    pending = []
    for record in records:
        signature = digest(record)
        if signature in seen:
            continue
        seen.add(signature)
        section, label, field = (record[key].strip() for key in ("sekcja", "obiekt", "pole"))
        fields = FIELDS.get(section, "").split()
        if record.get("niepewnosc"):
            candidate(record, record["niepewnosc"])
            continue
        if not fields or (field not in fields and f"{field}[]" not in fields):
            candidate(record, "Pole wymaga ręcznego przypisania do schematu.")
            continue
        key = (section, label.casefold())
        if key not in objects:
            entry = {"id": f"{section}_{len(package[section]) + 1:04d}", "dowody": []}
            for name in fields:
                entry[name.removesuffix("[]")] = [] if name.endswith("[]") else None
            objects[key] = entry
            package[section].append(entry)
        pending.append((record, fields, field, objects[key]))

    for record, fields, field, item in pending:
        value = record["wartosc"]
        if field in {"uczestnicy", "autorzy", "przebieg"} or (
            field == "aliasy" and "imie_i_nazwisko_publiczne" in fields
        ):
            if field == "aliasy" and isinstance(value, str) and value.strip():
                entries = item[field]
                alias = next((entry for entry in entries if entry["tekst"] == value), None)
                if alias is None:
                    alias = {
                        "tekst": value, "typ": None, "uzywany_od": None,
                        "uzywany_do": None, "akceptuj_w_grze": None, "dowody": [],
                    }
                    entries.append(alias)
                attach(item, f"aliasy[{entries.index(alias)}].tekst", record["twierdzenie"], record["cytat"])
                source_id = evidence[record["cytat"]]["id"]
                if source_id not in alias["dowody"]:
                    alias["dowody"].append(source_id)
                continue
            if field == "przebieg" and isinstance(value, dict) and isinstance(value.get("opis"), str):
                step = {"data": value.get("data"), "opis": value["opis"], "dowody": []}
                entries = item[field]
                existing = next((entry for entry in entries if (
                    entry["data"], entry["opis"]
                ) == (step["data"], step["opis"])), None)
                if existing is None:
                    existing = step
                    entries.append(existing)
                prefix = f"przebieg[{entries.index(existing)}]"
                attach(item, f"{prefix}.opis", record["twierdzenie"], record["cytat"])
                if existing["data"] is not None:
                    attach(item, f"{prefix}.data", record["twierdzenie"], record["cytat"])
                source_id = evidence[record["cytat"]]["id"]
                if source_id not in existing["dowody"]:
                    existing["dowody"].append(source_id)
                continue
            if field in {"uczestnicy", "autorzy"} and isinstance(value, dict):
                creator = objects.get(("tworcy", str(value.get("tworca", "")).strip().casefold()))
                role = value.get("rola")
                if creator and isinstance(role, str) and role.strip():
                    event = "przebieg[]" in fields
                    entries = item[field]
                    participation = next((entry for entry in entries if (
                        entry["tworca_id"] == creator["id"] and (not event or entry["rola"] == role)
                    )), None)
                    if participation is None:
                        participation = {"tworca_id": creator["id"], "dowody": []}
                        participation.update({"rola": role} if event else {"role": []})
                        entries.append(participation)
                    prefix = f"{field}[{entries.index(participation)}]"
                    role_path = "rola"
                    if not event:
                        if role not in participation["role"]:
                            participation["role"].append(role)
                        role_path = f"role[{participation['role'].index(role)}]"
                    attach(item, f"{prefix}.tworca_id", record["twierdzenie"], record["cytat"])
                    attach(item, f"{prefix}.{role_path}", record["twierdzenie"], record["cytat"])
                    source_id = evidence[record["cytat"]]["id"]
                    if source_id not in participation["dowody"]:
                        participation["dowody"].append(source_id)
                    continue
            candidate(record, "Brak wymaganych pól udziału, aliasu lub przebiegu.", item)
            continue
        if isinstance(value, dict):
            candidate(record, "Pole wymaga pojedynczej wartości.", item)
            continue
        if field in REFERENCES:
            matching = [
                entry["id"] for (section, label), entry in objects.items()
                if section in REFERENCES[field] and label == str(value).strip().casefold()
            ]
            if len(matching) != 1:
                candidate(record, "Brak jednoznacznego obiektu dla powiązania.", item)
                continue
            value = matching[0]
        if f"{field}[]" in fields:
            if value not in item[field]:
                item[field].append(value)
            path = f"{field}[{item[field].index(value)}]"
        elif item[field] is None or item[field] == value:
            item[field] = value
            path = field
        else:
            candidate(record, f"Sprzeczna wartość pola {field}.", item)
            continue
        attach(item, path, record["twierdzenie"], record["cytat"])

    return package


def postgres_scalar(sql):
    database_url = required_env("RESEARCH_DATABASE_URL")
    if shutil.which("node") and (ROOT.parent / "node_modules" / "@neondatabase" / "serverless").is_dir():
        command = ["node", str(ROOT / "neon-query.mjs")]
    elif shutil.which("psql"):
        command = ["psql", "-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1", "--dbname", database_url]
    else:
        raise ValueError("Potrzebny psql albo Node.js z zależnościami projektu (npm ci).")
    try:
        result = subprocess.run(
            command, input=sql.encode("ascii"), capture_output=True, timeout=120, check=True,
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError("Minął limit czasu zapytania PostgreSQL.") from None
    except subprocess.CalledProcessError:
        raise RuntimeError("Zapytanie PostgreSQL nie powiodło się. Sprawdź adres, schemat i uprawnienia roli.") from None
    return int(result.stdout.strip())

def import_package(path, identifier=None):
    payload = base64.b64encode(path.read_bytes()).decode("ascii")
    filename = base64.b64encode(path.name.encode("utf-8")).decode("ascii")
    function = "import_video" if identifier else "import_json"
    video_argument = f", '{safe_video_id(identifier)}'" if identifier else ""
    sql = (
        f"SELECT research.{function}("
        f"convert_from(decode('{payload}', 'base64'), 'UTF8')::jsonb,"
        f"convert_from(decode('{filename}', 'base64'), 'UTF8'){video_argument});"
    )
    return postgres_scalar(sql)


def queue_review(entity_id, category, answer):
    result = subprocess.run(
        ["node", "-e", "process.stdout.write(JSON.stringify(require('./data.js').map(x => x.id)))"],
        cwd=ROOT.parent, check=True, stdout=subprocess.PIPE,
    )
    if category not in json.loads(result.stdout):
        raise ValueError("Nieznana kategoria gry.")
    answer = answer.strip()
    if not answer or len(answer) > 80 or not any(char.isalnum() for char in answer):
        raise ValueError("Podaj odpowiedź o długości do 80 znaków.")
    category_b64, answer_b64 = [
        base64.b64encode(value.encode("utf-8")).decode("ascii") for value in (category, answer)
    ]
    return postgres_scalar(
        f"SELECT research.queue_review({entity_id}, "
        f"convert_from(decode('{category_b64}', 'base64'), 'UTF8'), "
        f"convert_from(decode('{answer_b64}', 'base64'), 'UTF8'));"
    )

def safe_video_id(identifier):
    if not VIDEO_ID.fullmatch(identifier):
        raise ValueError("Nieprawidłowe ID filmu.")
    return identifier


def mark_imported(path, url, text, identifier, import_id):
    if transcript_text(path) != (url, text):
        raise ValueError("Plik zmienił się podczas pracy. Zapisano import, ale nie oznaczono TXT.")
    original = path.read_bytes()
    lines = original.splitlines(keepends=True)
    index = 2 if len(lines) > 1 and lines[1].decode("utf-8").strip() == TRANSCRIPT_FORMAT else 1
    marker = f"{IMPORT_MARKER}; video_id={identifier}; import_id={import_id}".encode("utf-8")
    newline = b"\r\n" if lines[0].endswith(b"\r\n") else b"\n"
    if index < len(lines) and lines[index].startswith(IMPORT_MARKER.encode("utf-8")):
        lines[index] = marker + newline
    else:
        lines.insert(index, marker + newline)
    result = b"".join(lines)
    if result == original:
        return
    with NamedTemporaryFile(dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        file.write(result)
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def find_video_import(identifier):
    return postgres_scalar(f"SELECT coalesce(research.find_video_import('{safe_video_id(identifier)}'), 0);")


def analyze(path, job_dir, *, to_db=False):
    url, text = transcript_text(path)
    identifier = None
    if to_db:
        if not url:
            raise ValueError("Automatyczny import wymaga linku filmu w nagłówku TXT.")
        identifier = video_id(url)
        previous = find_video_import(identifier)
        if previous:
            mark_imported(path, url, text, identifier, previous)
            state = {
                "status": "pelny", "transcript": str(path.resolve()),
                "import_id": previous, "skipped": True,
            }
            write_json(job_dir / "analysis.json", state)
            return state
        required_env("OPENAI_API_KEY")
    model = os.getenv("OPENAI_MODEL", DEFAULT_MODEL)
    fallback = os.getenv("OPENAI_FALLBACK_MODEL", QUALITY_MODEL if model == DEFAULT_MODEL else "")
    if fallback == "off":
        fallback = ""
    prompt = PROMPT_PATH.read_text(encoding="utf-8") + "\n" + json.dumps(FIELDS, ensure_ascii=False)
    version = digest(url, text, model, fallback, prompt, "pipeline-v1")
    run_dir = job_dir / version
    records, failed, usage = [], [], {}
    models_used = {}
    for number, chunk in enumerate(chunks(text), 1):
        cache = run_dir / f"chunk-{number:04d}.json"
        try:
            result = read_json(cache)
            if result is None:
                try:
                    result = {**extract_chunk(chunk, model, prompt), "model": model}
                except (ValueError, KeyError) as error:
                    if not fallback or fallback == model:
                        raise
                    print(f"Porcja {number}: {error} Ponawiam modelem {fallback}.", file=sys.stderr)
                    result = {**extract_chunk(chunk, fallback, prompt), "model": fallback}
                write_json(cache, result)
            models_used[result["model"]] = models_used.get(result["model"], 0) + 1
            records.extend(result["records"])
            for key, value in result["usage"].items():
                if isinstance(value, int):
                    usage[key] = usage.get(key, 0) + value
        except (ValueError, KeyError, RuntimeError, OSError) as error:
            failed.append(f"Porcja {number}: {error}. Wznów od: {chunk[:90]}")
            if not os.getenv("OPENAI_API_KEY") or str(error).endswith(("HTTP 401", "HTTP 403", "HTTP 429")):
                break
    package = build_package(path.name, url, records, failed)
    package_path = run_dir / "package.json"
    write_json(package_path, package)
    state = {
        "status": "czesciowy" if failed else "pelny",
        "transcript": str(path.resolve()), "package": str(package_path.resolve()),
        "model": model, "fallback_model": fallback or None,
        "chunks_by_model": models_used, "usage": usage, "errors": failed,
    }
    write_json(job_dir / "analysis.json", state)
    if to_db and not failed:
        state["import_id"] = import_package(package_path, identifier)
        mark_imported(path, url, text, identifier, state["import_id"])
        write_json(job_dir / "analysis.json", state)
    return state


def locate_transcript(identifier):
    preferred = sorted(OUTPUT.glob(f"*{identifier}*.txt"))
    for path in preferred:
        if path.name.endswith(f"[{identifier}].txt"):
            return path
    legacy = OUTPUT / f"{identifier}.txt"
    return legacy if legacy.is_file() else None


def process_video(job, to_db):
    metadata = read_json(job / "video.json")
    identifier = metadata["video_id"]
    path = locate_transcript(identifier)
    try:
        if path is None and to_db:
            previous = find_video_import(identifier)
            if previous:
                write_json(job / "job.json", {"status": "pelny", "import_id": previous, "skipped": True})
                return True
        if path is None:
            save_transcript(identifier)
            path = locate_transcript(identifier)
            if path is None:
                raise RuntimeError("Po pobraniu brak pliku TXT.")
    except (ValueError, RuntimeError, OSError, subprocess.SubprocessError) as error:
        write_json(job / "job.json", {"status": "brak_transkryptu", "error": str(error)})
        return False

    try:
        result = analyze(path, job, to_db=to_db)
    except (ValueError, RuntimeError, OSError, subprocess.SubprocessError) as error:
        write_json(job / "job.json", {"status": "blad", "error": str(error)})
        return False
    write_json(job / "job.json", {"status": result["status"], "import_id": result.get("import_id")})
    return result["status"] == "pelny"


def transcribe_local(audio, source, output, model):
    identifier = video_id(source)
    if not shutil.which("whisper"):
        raise ValueError("Brakuje polecenia whisper. Zainstaluj openai-whisper i FFmpeg.")
    with TemporaryDirectory() as temporary:
        subprocess.run(
            ["whisper", str(audio.resolve(strict=True)), "--language", "pl", "--model", model,
             "--output_format", "txt", "--output_dir", temporary],
            check=True,
        )
        text = (Path(temporary) / f"{audio.stem}.txt").read_text(encoding="utf-8").strip()
        if not text:
            raise ValueError("Whisper nie zwrócił tekstu.")
        output.mkdir(parents=True, exist_ok=True)
        path = output / f"{identifier}.txt"
        with path.open("x", encoding="utf-8") as file:
            file.write(f"Źródło: https://www.youtube.com/watch?v={identifier}\n{TRANSCRIPT_FORMAT}\n\n{text}\n")
        return path


def main():
    parser = argparse.ArgumentParser(description="YouTube -> TXT -> fakty z dowodami -> PostgreSQL.")
    parser.add_argument("--state-dir", type=Path, default=DEFAULT_STATE)
    commands = parser.add_subparsers(dest="command", required=True)
    sync = commands.add_parser("sync", help="Wykryj filmy na kanale i przetwórz je.")
    sync.add_argument("channel")
    sync.add_argument("--limit", type=int)
    sync.add_argument("--to-db", action="store_true")
    sync.add_argument("--discover-only", action="store_true")
    direct = commands.add_parser("analyze", help="Przeanalizuj istniejący TXT.")
    direct.add_argument("transcript", type=Path)
    direct.add_argument("--to-db", action="store_true")
    batch = commands.add_parser("import-transcripts", help="Importuj istniejące pliki TXT i oznacz użyte.")
    batch.add_argument("--directory", type=Path, default=OUTPUT)
    retry = commands.add_parser("retry-failed")
    retry.add_argument("--to-db", action="store_true")
    commands.add_parser("status")
    secrets = commands.add_parser("configure-secrets", help="Wprowadź sekrety lokalnie bez echa.")
    secrets.add_argument("--openai-only", action="store_true", help="Zapisz tylko klucz OpenAI.")
    commands.add_parser("check-db", help="Sprawdź połączenie i obecność funkcji importu.")
    importer = commands.add_parser("import-json", help="Zaimportuj gotową paczkę JSON v1.")
    importer.add_argument("package", type=Path)
    review = commands.add_parser("queue-review", help="Dodaj pozycję do panelu moderacji gry.")
    review.add_argument("entity_id", type=int)
    review.add_argument("category")
    review.add_argument("answer")
    local = commands.add_parser("transcribe-local", help="Utwórz TXT z dostarczonego audio.")
    local.add_argument("audio", type=Path)
    local.add_argument("--source", required=True)
    local.add_argument("--model", default=os.getenv("WHISPER_MODEL") or "tiny")
    args = parser.parse_args()
    if args.command == "configure-secrets":
        configure_secrets(openai_only=args.openai_only)
        return 0
    load_research_env()
    if args.command == "check-db":
        ready = postgres_scalar("SELECT (to_regprocedure('research.import_video(jsonb,text,text)') IS NOT NULL)::int;")
        if not ready:
            raise ValueError("Połączenie działa, ale brakuje funkcji research.import_video.")
        print("Połączenie z PostgreSQL działa. Schemat research gotowy.")
        return 0
    state = args.state_dir.resolve()
    video_jobs = state / "videos"

    if args.command == "queue-review":
        print(f"report_id={queue_review(args.entity_id, args.category, args.answer)}")
        return 0
    if args.command == "transcribe-local":
        print(transcribe_local(args.audio, args.source, OUTPUT, args.model))
        return 0
    if args.command == "import-json":
        print(f"import_id={import_package(args.package)}")
        return 0
    if args.command == "import-transcripts":
        if not args.directory.is_dir():
            raise ValueError("Nie znaleziono katalogu transkryptów.")
        required_env("RESEARCH_DATABASE_URL")
        paths = sorted(path for path in args.directory.glob("*.txt") if path.is_file())
        if not paths:
            raise ValueError("Brak plików TXT do przetworzenia.")
        failures = 0
        imported = 0
        skipped = 0
        for path in paths:
            try:
                result = analyze(path, state / "local" / digest(str(path.resolve())), to_db=True)
                if result.get("skipped"):
                    skipped += 1
                elif result["status"] == "pelny":
                    imported += 1
                else:
                    failures += 1
                print(f"{path.name}: {result}", flush=True)
            except (ValueError, RuntimeError, OSError, subprocess.SubprocessError) as error:
                failures += 1
                print(f"{path.name}: {error}", file=sys.stderr)
        print(f"Pliki: {len(paths)}. Importy: {imported}. Pominięte po ID: {skipped}. Błędy: {failures}.")
        return int(failures > 0)
    if args.command == "analyze":
        args.transcript = args.transcript.resolve(strict=True)
        result = analyze(args.transcript, state / "local" / digest(str(args.transcript)), to_db=args.to_db)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return int(result["status"] != "pelny")
    if args.command == "status":
        entries = sorted([*video_jobs.glob("*/video.json"), *state.glob("local/*/analysis.json")])
        for path in entries:
            if path.name == "video.json":
                state_path = path.with_name("job.json")
                metadata = read_json(path)
                label = metadata.get("title") or metadata["video_id"]
            else:
                state_path = path
                label = Path(read_json(path)["transcript"]).name
            result = read_json(state_path, {"status": "oczekuje"})
            print(f"{result['status']}\t{label}\t{result.get('error', '')}")
        return 0
    if args.command == "sync":
        if args.limit is not None and args.limit < 1:
            parser.error("--limit musi być dodatni.")
        jobs = []
        for identifier, metadata in islice(channel_videos(args.channel), args.limit):
            job = video_jobs / identifier
            write_json(job / "video.json", {"video_id": identifier, **metadata})
            if job not in jobs:
                jobs.append(job)
        print(f"Wykryto {len(jobs)} filmów.")
        if args.discover_only:
            return 0
    else:
        jobs = [
            path.parent for path in sorted(video_jobs.glob("*/video.json"))
            if read_json(path.with_name("job.json"), {}).get("status") != "pelny"
            or (args.to_db and not read_json(path.with_name("job.json"), {}).get("import_id"))
        ]
    if not args.to_db:
        required_env("OPENAI_API_KEY")
    if args.to_db:
        required_env("RESEARCH_DATABASE_URL")
    failed = False
    for job in jobs:
        ok = process_video(job, args.to_db)
        print(f"{job.name}: {read_json(job / 'job.json')}", flush=True)
        failed |= not ok
    return int(failed)


if __name__ == "__main__":
    sys.stdout.reconfigure(errors="backslashreplace")
    sys.stderr.reconfigure(errors="backslashreplace")
    try:
        sys.exit(main())
    except (ValueError, KeyError, RuntimeError, OSError, subprocess.SubprocessError) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
