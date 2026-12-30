"""Indonesian text preprocessing and character n-gram helpers for semantic embeddings."""
from __future__ import annotations

import re

# Expanded Indonesian stopword list derived from legacy project + common tafsir function words
STOPWORDS_ID: frozenset[str] = frozenset(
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

_LATIN_TOKEN_RE = re.compile(r"[a-z]{2,}")


def tokenize_id(text: str, *, remove_stopwords: bool = True, keep_orang: bool = True) -> list[str]:
    """Lowercase, strip non-Latin punctuation/digits, and optionally remove stopwords."""
    if not text:
        return []
    lowered = text.lower()
    raw_tokens = _LATIN_TOKEN_RE.findall(lowered)
    if not remove_stopwords:
        return raw_tokens
    if keep_orang:
        # Keep "orang" for queries like "orang tua", filter other stopwords
        return [tok for tok in raw_tokens if tok == "orang" or tok not in STOPWORDS_ID]
    return [tok for tok in raw_tokens if tok not in STOPWORDS_ID]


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

