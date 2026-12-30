import argparse
from concurrent.futures import ThreadPoolExecutor
import html
import json
from pathlib import Path
from queue import Empty, Queue
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit


ROOT = Path(__file__).resolve().parent
LINKS = ROOT / "linki.txt"
OUTPUT = ROOT / "transkrypty"
LIBRARIES = ROOT / ".dependencies"
TRANSCRIPT_FORMAT = "Format: TXT v3"
TIMING = re.compile(
    r"^((?:\d{2,}:)?\d{2}:\d{2}\.\d{3})\s+-->\s+"
    r"((?:\d{2,}:)?\d{2}:\d{2}\.\d{3})(?:\s|$)"
)
INLINE_TIMING = re.compile(r"<(?:\d{2,}:)?\d{2}:\d{2}\.\d{3}>")


def video_id(link):
    url = urlsplit(link.strip())
    path = url.path.strip("/").split("/")
    identifier = ""
    if url.scheme in {"http", "https"}:
        if url.hostname == "youtu.be" and len(path) == 1:
            identifier = path[0]
        elif url.hostname in {"youtube.com", "www.youtube.com", "m.youtube.com"}:
            if path == ["watch"]:
                identifier = parse_qs(url.query).get("v", [""])[0]
            elif len(path) == 2 and path[0] in {"live", "shorts", "embed"}:
                identifier = path[1]
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", identifier):
        raise ValueError("Wklej link do pojedynczego filmu YouTube.")
    return identifier


def transcript_lines(vtt):
    cues = []
    for block in re.split(r"\n[ \t]*\n", vtt.strip()):
        lines = block.splitlines()
        match = TIMING.match(lines[0])
        text_start = 1
        if not match and len(lines) > 1 and not lines[0].startswith(("NOTE", "STYLE", "REGION")):
            match = TIMING.match(lines[1])
            text_start = 2
        if not match:
            continue
        start, end = (stamp if stamp.count(":") == 2 else "00:" + stamp
                      for stamp in match.groups())
        payload = " ".join(lines[text_start:])
        words = html.unescape(re.sub(r"<[^>]*>", "", payload)).split()
        if words:
            cues.append((start, end, words, bool(INLINE_TIMING.search(payload))))

    previous_end = None
    previous_words = []
    previous_rolling = False
    for start, end, words, has_inline_timing in cues:
        # YouTube's rolling captions include short transition cues and
        # word-level timestamps. Keep plain subtitle tracks as authored.
        start_ms = timestamp_milliseconds(start)
        end_ms = timestamp_milliseconds(end)
        short_transition = 0 < end_ms - start_ms <= 20
        rolling = has_inline_timing or short_transition
        overlap = 0
        if previous_end is not None and start <= previous_end and (rolling or previous_rolling):
            for count in range(min(len(previous_words), len(words)), 0, -1):
                if previous_words[-count:] == words[:count]:
                    overlap = count
                    break
        if overlap < len(words):
            yield " ".join(words[overlap:])
        previous_end, previous_words, previous_rolling = end, words, rolling


def timestamp_milliseconds(stamp):
    hours, minutes, seconds = stamp.split(":")
    whole_seconds, milliseconds = seconds.split(".")
    return ((int(hours) * 60 + int(minutes)) * 60 + int(whole_seconds)) * 1000 + int(milliseconds)


def transcript_filename(metadata, identifier):
    def safe_part(value, limit):
        return " ".join(re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", value).split())[:limit].rstrip(" .")

    title = safe_part(metadata.get("title") or "", 95) or "Film YouTube"
    channel = safe_part(metadata.get("channel") or metadata.get("uploader") or "", 45)
    if not channel:
        channel = "Nieznany kanał"
    return f"{title} - {channel} [{identifier}].txt"


def is_current_transcript(path):
    with path.open(encoding="utf-8-sig") as existing:
        existing.readline()
        return existing.readline().strip() == TRANSCRIPT_FORMAT


def save_transcript(identifier):
    url = f"https://www.youtube.com/watch?v={identifier}"
    OUTPUT.mkdir(exist_ok=True)
    legacy = OUTPUT / f"{identifier}.txt"
    for existing in OUTPUT.glob("*.txt"):
        if existing.name.endswith(f"[{identifier}].txt") and is_current_transcript(existing):
            return f"Już zapisano {existing.name}"
    rename_only = legacy.is_file() and is_current_transcript(legacy)

    with TemporaryDirectory(prefix="iceberg-") as directory:
        interpreter = Path(sys.executable)
        if interpreter.name.lower() == "pythonw.exe":
            interpreter = interpreter.with_name("python.exe")
        runtime = ["--js-runtimes", "node"] if shutil.which("node") else []
        subtitles = [] if rename_only else [
            "--write-subs", "--write-auto-subs", "--sub-langs", "pl", "--sub-format", "vtt",
        ]
        result = subprocess.run(
            [str(interpreter), "-X", "utf8", "-c",
             "import sys; sys.path.insert(0, sys.argv.pop(1)); import yt_dlp; yt_dlp.main()",
             str(LIBRARIES), "--ignore-config", "--no-playlist", "--skip-download",
             "--write-info-json", *subtitles,
             "--output", str(Path(directory) / "napisy.%(ext)s"),
             "--socket-timeout", "20", "--retries", "1", *runtime, "--", url],
            capture_output=True, encoding="utf-8", errors="replace", timeout=120,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if result.returncode:
            if "No module named 'yt_dlp'" in result.stderr:
                raise RuntimeError("Brakuje yt-dlp. Uruchom Instaluj-zaleznosci.cmd.")
            details = result.stderr.strip().splitlines() or result.stdout.strip().splitlines()
            raise RuntimeError(details[-1] if details else "Pobieranie napisów nie powiodło się.")
        metadata_path = Path(directory) / "napisy.info.json"
        if not metadata_path.is_file():
            raise RuntimeError("YouTube nie zwrócił informacji o filmie.")
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        target = OUTPUT / transcript_filename(metadata, identifier)
        if rename_only:
            legacy.replace(target)
            return f"Zmieniono nazwę na {target.name}"
        captions = Path(directory) / "napisy.pl.vtt"
        if not captions.is_file():
            raise RuntimeError("Film nie udostępnia polskich napisów VTT.")
        lines = list(transcript_lines(captions.read_text(encoding="utf-8-sig")))
        if not lines:
            raise RuntimeError("Napisy nie zawierają tekstu ze znacznikami czasu.")
        temporary = target.with_suffix(".tmp")
        temporary.write_text(
            f"Źródło: {url}\n{TRANSCRIPT_FORMAT}\n\n" + "\n".join(lines) + "\n",
            encoding="utf-8",
        )
        temporary.replace(target)
        if legacy.is_file():
            legacy.unlink()
    return f"Zapisano {target.name}"


def run_batch():
    failed = False
    for line in LINKS.read_text(encoding="utf-8-sig").splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        try:
            print(save_transcript(video_id(line)))
        except (ValueError, RuntimeError, OSError, subprocess.SubprocessError) as error:
            print(f"{line.strip()} — {error}", file=sys.stderr)
            failed = True
    return int(failed)


def run_gui():
    import os
    import tkinter as tk
    from tkinter import ttk

    window = tk.Tk()
    window.title("Transkrypty icebergów")
    window.geometry("650x365")
    window.minsize(470, 285)
    panel = ttk.Frame(window, padding=16)
    panel.pack(fill="both", expand=True)
    ttk.Label(
        panel,
        text="Wklej link i naciśnij Enter. Puste pole wczytuje linki.txt.",
    ).pack(anchor="w")
    entry = ttk.Entry(panel)
    entry.pack(fill="x", pady=(8, 10))
    actions = ttk.Frame(panel)
    actions.pack(fill="x")
    log = tk.Text(panel, height=10, wrap="word", state="disabled")
    log.pack(fill="both", expand=True, pady=(12, 0))
    executor = ThreadPoolExecutor(max_workers=1)
    results = Queue()
    pending = set()

    def show(message):
        log.configure(state="normal")
        log.insert("end", message + "\n")
        log.see("end")
        log.configure(state="disabled")

    def download(identifier):
        try:
            message = save_transcript(identifier)
        except (RuntimeError, OSError, subprocess.SubprocessError) as error:
            message = f"{identifier} — {error}"
        results.put((identifier, message))

    def enqueue(link):
        try:
            identifier = video_id(link)
        except ValueError as error:
            show(str(error))
            return False
        if identifier not in pending:
            pending.add(identifier)
            show(f"W kolejce: {identifier}")
            executor.submit(download, identifier)
        return True

    def submit(event=None):
        link = entry.get().strip()
        if not link:
            enqueue_batch()
        elif enqueue(link):
            entry.delete(0, "end")
        entry.focus_set()

    def enqueue_batch():
        try:
            found = False
            for line in LINKS.read_text(encoding="utf-8-sig").splitlines():
                if line.strip() and not line.lstrip().startswith("#"):
                    found = True
                    enqueue(line)
            if not found:
                show("Plik linki.txt jest pusty. Wklej link w oknie lub dodaj go do pliku.")
        except (OSError, UnicodeError) as error:
            show(f"Nie można odczytać linki.txt — {error}")

    def poll():
        while True:
            try:
                identifier, message = results.get_nowait()
            except Empty:
                break
            pending.discard(identifier)
            show(message)
        window.after(150, poll)

    def open_output():
        OUTPUT.mkdir(exist_ok=True)
        os.startfile(OUTPUT)

    def close():
        executor.shutdown(wait=False, cancel_futures=True)
        window.destroy()

    ttk.Button(actions, text="Przetwórz", command=submit).pack(side="left")
    ttk.Button(actions, text="Otwórz folder TXT", command=open_output).pack(side="right")
    entry.bind("<Return>", submit)
    entry.focus_set()
    window.protocol("WM_DELETE_WINDOW", close)
    poll()
    window.mainloop()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Zapisuje polskie napisy YouTube do TXT.")
    parser.add_argument("--batch", action="store_true", help="Przetwórz linki.txt bez okna.")
    sys.exit(run_batch() if parser.parse_args().batch else run_gui())
