# QuranSemantic (v2)

Arsitektur baru Mesin Pencarian Al-Quran dengan fokus **desain konsisten** (Emerald-Teal Design System, Light/Dark mode) dan **keamanan by-default** (Cookie JWT HttpOnly, Double-Submit CSRF, Rate Limiting, Security Headers, FTS5 & `.npz` zero-pickle, RBAC terpusat, visualisasi SVG murni, dan zero `dangerouslySetInnerHTML`).

## Struktur Monorepo

```text
semantic-new/
├── backend/              # FastAPI + SQLAlchemy 2.0 + Alembic + SQLite FTS5 + NumPy/SciPy
│   ├── alembic/          # Migrasi skema (0001 initial, 0002 settings, 0003 eval, 0004 rules)
│   ├── app/
│   │   ├── api/v1/       # Router REST API v1 (health, auth, quran, search, playground, evaluation, admin)
│   │   ├── core/         # Config (DATA_DIR), database, security, rate limit, middleware, exceptions
│   │   ├── models/       # SQLAlchemy ORM models
│   │   ├── repositories/ # Query database, FTS5, settings, dan evaluasi
│   │   ├── schemas/      # Pydantic v2 contracts (strict extra="forbid")
│   │   └── services/     # lexical, semantic, registry, builder, job, playground, ontology, xlsx, evaluation
│   ├── scripts/          # seed_quran.py, seed_admin.py, seed_evaluation.py, build_semantic_vectors.py, konverter pretrained
│   └── tests/            # Pytest suite (35 test cases)
├── frontend/             # Next.js 15 App Router + TypeScript + Tailwind CSS v4
│   └── src/
│       ├── app/          # /, /search/*, /playground/*, /evaluation{,/v2,/v3,/v4,/v5}, /login, /admin/*
│       ├── components/   # UI primitives, layout shell, search, playground, evaluation & admin modules
│       └── lib/          # Typed API client (CSRF-aware + FormData), highlighter aman, export CSV/JSON aman
├── data/                 # Di-ignore sepenuhnya oleh Git (lihat .gitignore)
│   ├── quran/surah/      # Dataset 114 surah JSON (6.236 ayat + terjemahan ID + Tafsir Kemenag)
│   ├── ontology/         # ontology.json (63 konsep Islami untuk ekspansi Evaluasi V1)
│   ├── pretrained/       # (Opsional) Model pretrained lama (idwiki_word2vec, fasttext, glove)
│   ├── semantic.db       # SQLite WAL runtime DB (di-generate saat migrasi/seed)
│   └── vectors/          # Artefak model .npz + .meta.json (di-generate saat build vektor)
├── docker-compose.yml
└── .env.example
```

## Fitur Utama

### Halaman Publik
1. **Landing Page (`/`)**: Ringkasan pencarian leksikal cepat + kartu navigasi ke fitur utama.
2. **Pencarian (`/search/*`)**:
   - **Leksikal (`/search/lexical`)**: Mode **Semua Kata (AND)**, **Salah Satu (OR)**, **Frasa Persis**, dan **Regex Aman** (guard anti-ReDoS + timeout) berbasis SQLite FTS5, filter 114 surah, ukuran huruf Arab, highlight murni React, salin ayat, dan drawer **Tafsir Kemenag RI & Konteks Ayat**.
   - **Semantik (`/search/semantic`)**: Model **Word2Vec**, **FastText** (sub-kata karakter 3–5 gram, mendukung kata OOV), **GloVe**, dan **Ensemble (3 Model)** dengan threshold desimal manual atau adaptif (P75), indikator token/OOV, skor per model, serta ekspor CSV/JSON aman.
   - **Kombinasi Model (`/search/combination`)**: Gabungkan `Word2Vec + FastText`, `Word2Vec + GloVe`, `FastText + GloVe`, atau `Ensemble (3 Model)` dengan bobot kustom, *voting bonus*, filter irisan/voting, ringkasan per model, dan ekspor CSV/JSON aman.
3. **Playground Semantik (`/playground/*`)**:
   - **Pipeline Simulator (`/playground`)**: Simulasi end-to-end single & ensemble (`score_fusion`, `rank_fusion`, `concatenation`), bobot per token, tetangga kata terdekat, proyeksi scatter 2D (SVD), dan sandbox threshold/evaluasi P/R/F1.
   - **Lab Pengindeksan (`/playground/indexing`)**: Inspeksi bertahap teks mentah → tokenisasi → vektor `.npz` per surah (114 surah).
   - **Vector Explorer (`/playground/vector-explorer`)**: Eksplorasi 6.236 vektor ayat, pencarian/ranking `match_word`, dan inspeksi dot product (Top-8 dimensi penyumbang).
4. **Evaluasi Pencarian (`/evaluation/*`)**:
   - **V1 Lengkap (`/evaluation`)**: 9 metode (`lexical`, `word2vec`, `fasttext`, `glove`, `ensemble`, serta 4 varian `ontology_*`), manajemen query & ground truth, import Excel `.xlsx` aman / teks CSV, log delta F1, dan modal detail **TP/FP/FN** terpaginasi.
   - **V2 Tanpa Ontologi (`/evaluation/v2`)**: Evaluasi terfokus 5 metode inti tanpa ekspansi ontologi.
   - **V3 Ensemble Lanjutan (`/evaluation/v3`)**: Quick presets (`Balanced`, `Precision Focus`, `Recall Focus`, `Conservative`, `Aggressive`), bobot model, strategi `weighted` / `voting` / `meta` / `all`, grafik batang SVG, perbandingan ensemble, dan analisis sensitivitas threshold.
   - **V4 Terpadu (`/evaluation/v4`)**: Evaluasi live dengan integrasi transparan aturan baseline terverifikasi (input manual / import CSV) per `(topik, threshold W2V/FT/GV)`.
   - **V5 Lab Batch (`/evaluation/v5`)**: Eksperimen multi-threshold hingga 10 set sekaligus dengan progress bar per baris, kontrol **Hentikan**, grafik tren SVG, dan ekspor CSV/JSON.

> Seluruh nilai **threshold** pada antarmuka ditampilkan dalam format desimal 2 angka (contoh `0.35`, `0.55`), bukan persen.

### Panel Admin (RBAC + CSRF + Audit Log)
1. **Login Admin (`/login`)**: Cookie `HttpOnly` JWT + Double-Submit CSRF (`csrf_token` + `X-CSRF-Token`) + rate limiting.
2. **Dashboard Overview (`/admin`)**: KPI surah/ayat/user/pencarian, status indeks FTS5, status model `.npz`, pencarian terbaru, dan audit terbaru.
3. **Pengaturan Pencarian (`/admin/search-settings`)**: Model semantik default, threshold per model, threshold adaptif, bobot kombinasi, serta batas keamanan (`max_page_size`, `max_regex_length`, `max_regex_scan_seconds`).
4. **Manajemen Model & Indeks (`/admin/models`)**: Rebuild FTS5, pantau & rebuild model `.npz` di background (mutex lock + progress), reload dari disk, dan **Uji Cepat Lintas Mesin (Test Bench)**.
5. **Manajemen User (`/admin/users`)**: Tambah/ubah/nonaktifkan/hapus user (password min. 10 karakter, proteksi anti-hapus diri sendiri).
6. **Audit Keamanan (`/admin/audit`)**: Log berpaginasi & filterable untuk seluruh aktivitas sensitif (login, user, settings, index/model, evaluasi).

## Cara Menjalankan (Development)

> **Catatan Pertama Kali Clone:** Seluruh folder `data/` di-ignore oleh Git (lihat [.gitignore](.gitignore)). Sebelum inisialisasi backend, pastikan folder berikut sudah tersedia di lokal:
> - `data/quran/surah/1.json` … `114.json`
> - `data/ontology/ontology.json` *(opsional, diperlukan untuk seed & ekspansi ontologi Evaluasi V1)*

### 1. Backend & Inisialisasi Pertama Kali

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 1) Jalankan migrasi skema database (0001 -> 0004)
.venv/bin/alembic upgrade head

# 2) Import 114 surah (6.236 ayat + Tafsir Kemenag) & bangun indeks SQLite FTS5
.venv/bin/python scripts/seed_quran.py

# 3) (Opsional) Seed 3 query evaluasi awal (sabar, shalat, zakat)
.venv/bin/python scripts/seed_evaluation.py

# 4) Bangun ketiga model semantik zero-pickle (.npz + .meta.json) di data/vectors/
.venv/bin/python scripts/build_semantic_vectors.py --target all --source auto

# 5) Buat akun admin pertama (minimal 10 karakter password)
.venv/bin/python scripts/seed_admin.py --username admin --email admin@quransemantic.local --password "AdminDev!2026#Semantic"

# 6) Jalankan server backend
.venv/bin/uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```

Akses aplikasi di `http://localhost:3000`. API backend otomatis diproksi melalui `/api/v1/*` sehingga cookie tetap first-party (same-origin).

## Penggunaan & Pemeliharaan Model Semantik

Semua model semantik disimpan sebagai file numerik NumPy (`.npz`) + metadata JSON (`.meta.json`) di `data/vectors/` dan dimuat read-only menggunakan `allow_pickle=False`. Ukuran dimensi dibaca dinamis dari metadata (misalnya `word2vec` 200-d, `fasttext` 100-d, `glove` 100-d untuk model pretrained, atau 128-d untuk corpus SVD).

- **Build / rebuild via CLI**:
  ```bash
  cd backend
  .venv/bin/python scripts/build_semantic_vectors.py --target fasttext --source auto
  # --target: all | word2vec | fasttext | glove
  # --source: auto (pakai pretrained jika ada) | pretrained (wajib) | corpus
  ```
- **Menggunakan Model Pretrained Lama (`data/pretrained/`)**:
  Letakkan file model di:
  - `data/pretrained/idwiki_word2vec/idwiki_word2vec_200_new_lower.model` (atau `.vec`/`.txt`)
  - `data/pretrained/fasttext/fasttext_model.model` (atau `.vec`/`.txt`)
  - `data/pretrained/glove/alquran_vectors.txt` (langsung siap pakai)

  Konversi file `.model` Gensim menjadi teks `.vec` aman satu kali menggunakan Docker:
  ```bash
  ./backend/scripts/convert_legacy_models_docker.sh
  ```
  Setelah `.vec` tersedia, jalankan `build_semantic_vectors.py --target all --source auto`. Lihat juga `data/pretrained/README.md` di lokal.
- **Via Panel Admin (`/admin/models`)**:
  - Jika backend dijalankan sebelum vektor dibangun, model tampil **Offline** — cukup klik **Rebuild Semua Model** (berjalan di background dengan progress bar & mutex lock).
  - Setelah rebuild manual via CLI, klik **Muat Ulang dari Disk** agar server membaca artefak terbaru tanpa restart.
- **Verifikasi kesiapan**:
  - `GET /api/v1/search/models` untuk status model, dimensi, ukuran file, dan sumber (`pretrained` vs `corpus_svd`).
  - Gunakan **Uji Cepat Lintas Mesin (Test Bench)** di `/admin/models` untuk membandingkan 5 mesin sekaligus.

---

## Panduan Deployment di Lingkungan Produksi

> **Penting:** Pastikan aplikasi selalu diakses melalui **HTTPS** agar cookie `HttpOnly` dengan flag `COOKIE_SECURE=true` dan `SameSite` terkirim dengan aman.

### Langkah 1 — Siapkan Folder `data/` di Server

Karena `data/` tidak berada di Git, salin dataset statis (dan opsional vektor `.npz` yang sudah dibangun di mesin lokal agar server tidak perlu CPU/RAM besar untuk build awal):

```bash
# Contoh dari mesin lokal ke server produksi
rsync -avz --progress \
  data/quran/ data/ontology/ \
  user@server:/srv/quran-semantic/data/

# (Direkomendasikan) Salin langsung artefak vektor yang sudah jadi (hemat waktu & RAM di server)
rsync -avz --progress data/vectors/ user@server:/srv/quran-semantic/data/vectors/
```

Jika memilih membangun vektor di server, pastikan tersedia RAM memadai (terutama untuk model pretrained `word2vec` 200-d) lalu jalankan `build_semantic_vectors.py` pada langkah di bawah.

### Langkah 2 — Konfigurasi `.env` Produksi

Salin `.env.example` menjadi `.env` di root proyek pada server dan isi nilai yang aman:

```bash
cp .env.example .env
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
```

Nilai wajib yang perlu diperbarui di `.env`:

```env
ENVIRONMENT=production
SECRET_KEY=<hasil-random-48-byte-di-atas>
COOKIE_SECURE=true
CORS_ORIGINS=https://domainkamu.com
DATA_DIR=/app/data
DATABASE_URL=sqlite:////app/data/semantic.db
ACCESS_TOKEN_EXPIRE_MINUTES=60
RATE_LIMIT_ENABLED=true
```

> Saat `ENVIRONMENT=production`, FastAPI otomatis:
> - Menolak startup jika `SECRET_KEY` masih nilai default dev atau kurang dari 32 karakter.
> - Menonaktifkan endpoint `/docs`, `/redoc`, dan `/openapi.json`.
> - Mengaktifkan `COOKIE_SECURE=true`.

### Langkah 3A — Deploy dengan Docker Compose (Direkomendasikan)

`docker-compose.yml` sudah dikonfigurasi dengan **non-root user (`1000:1000`)**, **filesystem read-only**, **`tmpfs`**, **healthcheck backend**, serta argumen build `BACKEND_INTERNAL_URL=http://backend:8000/api/v1` untuk proxy Next.js.

```bash
cd /srv/quran-semantic

# Pastikan user container (uid 1000) punya izin tulis ke volume data/
sudo chown -R 1000:1000 data

# Build & jalankan container di background
docker compose up -d --build

# Inisialisasi skema, dataset, dan admin (sekali saja saat deploy pertama)
docker compose exec backend alembic upgrade head
docker compose exec backend python scripts/seed_quran.py
docker compose exec backend python scripts/seed_evaluation.py
docker compose exec backend python scripts/seed_admin.py \
  --username admin \
  --email admin@domainkamu.com \
  --password "GantiDenganPasswordKuat!2026"

# Hanya jika data/vectors/ belum disalin dari lokal:
docker compose exec backend python scripts/build_semantic_vectors.py --target all --source auto
```

Verifikasi container sehat:

```bash
docker compose ps
curl -sf http://127.0.0.1:5008/api/v1/health
```

> **Catatan Worker SQLite:** `backend/Dockerfile` menggunakan `--workers 1` agar SQLite WAL, in-memory rate limiter, mutex background job rebuild model, dan memori array `.npz` tetap konsisten dan hemat RAM. Jika nantinya butuh multi-worker / multi-replica, migrasikan database ke **PostgreSQL** dan rate limiter/job state ke **Redis**.

### Langkah 3B — Alternatif Bare-Metal / VPS (`systemd` + Reverse Proxy)

1. Jalankan setup backend (`venv`, `alembic upgrade head`, `seed_quran.py`, `seed_evaluation.py`, `seed_admin.py`, `build_semantic_vectors.py`) dengan `ENVIRONMENT=production` dan `DATA_DIR=/srv/quran-semantic/data`.
2. Build & jalankan frontend produksi:
   ```bash
   cd /srv/quran-semantic/frontend
   npm ci
   BACKEND_INTERNAL_URL=http://127.0.0.1:8000/api/v1 npm run build
   npm run start -- -H 127.0.0.1 -p 3000
   ```
3. Jalankan backend & frontend melalui `systemd` (`Restart=always`, `User=appuser`, `EnvironmentFile=/srv/quran-semantic/.env`), lalu pasang **Nginx** atau **Caddy** di depan port `3000` dengan HTTPS (Let's Encrypt):

   ```nginx
   server {
       listen 443 ssl http2;
       server_name domainkamu.com;

       # ssl_certificate / ssl_certificate_key dari Certbot

       client_max_body_size 5m;  # Untuk upload file .xlsx evaluasi (batas app 2 MB)

       location / {
           proxy_pass http://127.0.0.1:5008;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }
   }
   ```

   *(Backend port `8000` hanya di-`expose` di jaringan internal Docker — tidak dibuka ke host maupun publik karena semua request API diproksi lewat `/api/v1/*` oleh Next.js di port `5008`.)*

### Langkah 4 — Operasional, Backup & Pembaruan

- **Backup SQLite WAL yang aman** (jangan sekadar `cp semantic.db` saat server menulis):
  ```bash
  sqlite3 /srv/quran-semantic/data/semantic.db ".backup '/srv/backups/semantic-$(date +%Y%m%d).db'"
  ```
- **Prosedur update versi baru**:
  ```bash
  cd /srv/quran-semantic
  git pull origin main
  docker compose up -d --build
  docker compose exec backend alembic upgrade head
  ```
- **Checklist sebelum go-live**:
  - [ ] `ENVIRONMENT=production` dan `SECRET_KEY` unik ≥32 karakter.
  - [ ] `COOKIE_SECURE=true` dan domain sudah menggunakan HTTPS valid.
  - [ ] Port `8000` hanya terikat ke `127.0.0.1` (bukan `0.0.0.0` publik).
  - [ ] Password admin kuat & tidak menggunakan credential default development.
  - [ ] Jadwal backup harian `semantic.db` aktif & pernah diuji restore.
  - [ ] Endpoint `/api/v1/health` dan `/api/v1/search/models` mengembalikan status sehat (`ready: true`).

## Pengujian & Build

```bash
# Backend tests (35 test cases: keamanan, RBAC/CSRF, leksikal, semantik, kombinasi,
# settings & models, pretrained loader, playground, dan evaluasi V1–V5)
cd backend
.venv/bin/pytest -v

# Frontend lint & production build
cd ../frontend
npm run lint
npm run build
```
