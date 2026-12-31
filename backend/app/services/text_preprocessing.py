"""Indonesian text preprocessing and character n-gram helpers for semantic embeddings."""
from __future__ import annotations

import re
import threading
from collections.abc import Iterable

# Expanded Indonesian stopword list derived from legacy project + common tafsir function words
DEFAULT_STOPWORDS_ID: frozenset[str] = frozenset(
    {
        "yang", "dan", "di", "ini", "itu", "dengan", "untuk", "pada", "tidak", "adalah",
        "dari", "dalam", "akan", "ke", "juga", "saya", "kamu", "dia", "mereka", "kami",
        "kita", "ada", "oleh", "atau", "sebagai", "tetapi", "bisa", "dapat", "sudah", "belum",
        "yaitu", "jika", "maka", "tentang", "seperti", "hanya", "karena", "secara", "menjadi",
        "telah", "bahwa", "lebih", "sangat", "tersebut", "hingga", "harus", "bagi", "namun",
        "ya", "apabila", "ketika", "sesungguhnya", "wahai", "hai", "kepada", "atas",
        "merupakan", "ia", "nya", "lah", "kah", "pun", "bila", "agar", "supaya", "setelah",
        "sebelum", "sementara", "antara", "serta", "maupun", "bahkan", "tidaklah", "bukan",
        "bukankah", "ialah", "yakni", "lain", "semua", "setiap", "seorang", "suatu", "beberapa",
        "lagi", "masih", "pernah", "selalu", "terus", "pula", "saja", "demi", "kecuali",
        "melainkan", "sedangkan", "padahal", "kini", "nanti", "lalu", "kemudian", "begitu",
        "demikian", "sini", "sana", "situ", "mana", "apa", "siapa", "mengapa", "bagaimana",
        "berapa", "kapan", "tiada", "tak", "tanpa", "sama", "sendiri", "diri", "orang",
    }
)

# Backward-compatible alias
STOPWORDS_ID: frozenset[str] = DEFAULT_STOPWORDS_ID

_LATIN_TOKEN_RE = re.compile(r"[a-z]{2,}")
_VALID_STOPWORD_RE = re.compile(r"^[a-z]{2,40}$")

_LOCK = threading.RLock()
_active_stopwords: frozenset[str] = DEFAULT_STOPWORDS_ID
_active_keep_orang: bool = True
_stopwords_version: int = 1


def normalize_stopword_list(words: Iterable[str]) -> list[str]:
    """Normalize, validate, deduplicate, and sort stopword entries."""
    cleaned: set[str] = set()
    for raw in words:
        tok = str(raw).strip().lower()
        if not tok:
            continue
        if not _VALID_STOPWORD_RE.fullmatch(tok):
            raise ValueError(
                f"Stopword '{raw}' tidak valid. Gunakan hanya huruf kecil a-z (2-40 karakter)."
            )
        cleaned.add(tok)
    return sorted(cleaned)


def get_active_stopwords() -> tuple[frozenset[str], bool]:
    with _LOCK:
        return _active_stopwords, _active_keep_orang


def get_stopwords_version() -> int:
    with _LOCK:
        return _stopwords_version


def set_active_stopwords(words: Iterable[str], *, keep_orang: bool = True) -> None:
    global _active_stopwords, _active_keep_orang, _stopwords_version
    normalized = frozenset(
        tok
        for raw in words
        if (tok := str(raw).strip().lower()) and _VALID_STOPWORD_RE.fullmatch(tok)
    )
    with _LOCK:
        _active_stopwords = normalized
        _active_keep_orang = bool(keep_orang)
        _stopwords_version += 1


def reset_active_stopwords() -> None:
    global _active_stopwords, _active_keep_orang, _stopwords_version
    with _LOCK:
        _active_stopwords = DEFAULT_STOPWORDS_ID
        _active_keep_orang = True
        _stopwords_version += 1


def tokenize_with_breakdown(
    text: str,
    *,
    stopwords: frozenset[str] | None = None,
    keep_orang: bool | None = None,
) -> tuple[list[str], list[str], list[str]]:
    """Return (raw_tokens, removed_stopwords, final_tokens) using active or supplied stopwords."""
    if not text:
        return [], [], []
    raw_tokens = _LATIN_TOKEN_RE.findall(text.lower())
    active_sw, active_keep_orang = get_active_stopwords()
    sw_set = active_sw if stopwords is None else stopwords
    effective_keep_orang = active_keep_orang if keep_orang is None else keep_orang

    removed: list[str] = []
    final: list[str] = []
    for tok in raw_tokens:
        is_kept_orang = effective_keep_orang and tok == "orang"
        if not is_kept_orang and tok in sw_set:
            removed.append(tok)
        else:
            final.append(tok)
    return raw_tokens, removed, final


def tokenize_id(
    text: str,
    *,
    remove_stopwords: bool = True,
    keep_orang: bool | None = None,
) -> list[str]:
    """Lowercase, strip non-Latin punctuation/digits, and optionally remove active stopwords."""
    if not text:
        return []
    if not remove_stopwords:
        return _LATIN_TOKEN_RE.findall(text.lower())
    _, _, final_tokens = tokenize_with_breakdown(text, keep_orang=keep_orang)
    return final_tokens


def char_ngrams(word: str, min_n: int = 3, max_n: int = 5) -> list[str]:
    """Generate FastText-style boundary-padded character n-grams for a word."""
    padded = f"<{word}>"
    grams: list[str] = []
    length = len(padded)
    for n in range(min_n, max_n + 1):
        if length < n:
            continue
        for i in range(length - n + 1):
            grams.append(padded[i : i + n])
    return grams


def word_and_subword_features(word: str, min_n: int = 3, max_n: int = 5) -> list[str]:
    """Return word token plus its character n-grams for FastText representation."""
    return [word, *char_ngrams(word, min_n=min_n, max_n=max_n)]
