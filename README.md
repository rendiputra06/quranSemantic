# QuranSemantic (v2)

Mesin Pencarian **Semantik & Multi-View** Al-Quran dengan fokus **desain konsisten** (Emerald-Teal Design System, Light/Dark mode) dan **keamanan by-default** (Cookie JWT HttpOnly, Double-Submit CSRF, Rate Limiting, Security Headers, artefak `.npz` zero-pickle, RBAC terpusat, visualisasi SVG murni, dan zero `dangerouslySetInnerHTML`).

## Struktur Monorepo

```text
semantic-new/
├── backend/              # FastAPI + SQLAlchemy 2.0 + Alembic + SQLite + NumPy/SciPy
│   ├── alembic/          # Migrasi skema (0001 → 0005_multiview_cleanup)
│   ├── app/
│   │   ├── api/v1/       # Router REST API v1 (health, auth, quran, search, playground, evaluation, admin)
│   │   ├── core/         # Config (DATA_DIR), database, security, rate limit, middleware, exceptions
│   │   ├── models/       # SQLAlchemy ORM models
│   │   ├── repositories/ # Query database, settings, dan evaluasi
│   │   ├── schemas/      # Pydantic v2 contracts (strict extra="forbid")
│   │   └── services/     # semantic, registry, builder, job, playground, xlsx, evaluation
│   ├── scripts/          # seed_quran.py, seed_admin.py, seed_evaluation.py, build_semantic_vectors.py, konverter pretrained
│   └── tests/            # Pytest suite (27 test cases)
├── frontend/             # Next.js 15 App Router + TypeScript + Tailwind CSS v4
│   └── src/
│       ├── app/          # /, /search/{semantic,combination}, /playground/*, /evaluation{,/v2,/v3,/v4}, /login, /admin/*
│       ├── components/   # UI primitives, layout shell, search, playground, evaluation & admin modules
│       └── lib/          # Typed API client (CSRF-aware + FormData), export CSV/JSON aman
├── data/                 # Di-ignore sepenuhnya oleh Git (lihat .gitignore)
│   ├── quran/surah/      # Dataset 114 surah JSON (6.236 ayat + terjemahan ID + Tafsir Kemenag)
│   ├── pretrained/       # (Opsional) Model pretrained lama (idwiki_word2vec, fasttext, glove)
│   ├── semantic.db       # SQLite WAL runtime DB (di-generate saat migrasi/seed)
│   └── vectors/          # Artefak model .npz + .meta.json (di-generate saat build vektor)
├── docker-compose.yml
└── .env.example
```

## Fitur Utama

### Halaman Publik
1. **Landing Page (`/`)**: Langsung menampilkan **Pencarian Semantik** Al-Quran.
2. **Pencarian (`/search/*`)**:
   - **Semantik (`/search/semantic`)**: Model **Word2Vec**, **FastText** (sub-kata karakter 3–5 gram, mendukung kata OOV), **GloVe**, dan **Multi-View (3 Model)** dengan threshold desimal manual atau adaptif (P75), indikator token/OOV, skor per model, ukuran huruf Arab, drawer **Tafsir Kemenag RI & Konteks Ayat**, serta ekspor CSV/JSON aman.
   - **Kombinasi Model (`/search/combination`)**: Gabungkan `Word2Vec + FastText`, `Word2Vec + GloVe`, `FastText + GloVe`, atau `Multi-View (3 Model)` dengan bobot kustom, *voting bonus*, filter irisan/voting, ringkasan per model, dan ekspor CSV/JSON aman.
3. **Playground Semantik (`/playground/*`)**:
   - **Pipeline Simulator (`/playground`)**: Simulasi end-to-end single & Multi-View (`score_fusion`, `rank_fusion`, `concatenation`), bobot per token, tetangga kata terdekat, proyeksi scatter 2D (SVD), dan sandbox threshold/evaluasi P/R/F1.
   - **Lab Pengindeksan (`/playground/indexing`)**: Inspeksi bertahap teks mentah → tokenisasi → vektor `.npz` per surah (114 surah).
   - **Vector Explorer (`/playground/vector-explorer`)**: Eksplorasi 6.236 vektor ayat, pencarian/ranking `match_word`, dan inspeksi dot product (Top-8 dimensi penyumbang).
4. **Evaluasi Pencarian (`/evaluation/*`)**:
   - **V1 Dasar (`/evaluation`)**: 4 model (`word2vec`, `fasttext`, `glove`, `multiview`), manajemen query & ground truth, import Excel `.xlsx` aman / teks CSV, log delta F1, dan modal detail **TP/FP/FN** terpaginasi.
   - **V2 Multi-View Lanjutan (`/evaluation/v2`)**: Quick presets (`Balanced`, `Precision Focus`, `Recall Focus`, `Conservative`, `Aggressive`), bobot model, strategi `weighted` / `voting` / `meta` / `all`, grafik batang SVG, perbandingan Multi-View, dan analisis sensitivitas threshold.
   - **V3 Terpadu (`/evaluation/v3`)**: Evaluasi live dengan integrasi transparan aturan baseline terverifikasi (input manual / import CSV) per `(topik, threshold W2V/FT/GV)`.
   - **V4 Lab Batch (`/evaluation/v4`)**: Eksperimen multi-threshold hingga 10 set sekaligus dengan progress bar per baris, kontrol **Hentikan**, grafik tren SVG, dan ekspor CSV/JSON.

> Seluruh nilai **threshold** pada antarmuka ditampilkan dalam format desimal 2 angka (contoh `0.35`, `0.55`), bukan persen.

### Panel Admin (RBAC + CSRF + Audit Log)
1. **Login Admin (`/login`)**: Cookie `HttpOnly` JWT + Double-Submit CSRF (`csrf_token` + `X-CSRF-Token`) + rate limiting.
2. **Dashboard Overview (`/admin`)**: KPI surah/ayat/user/pencarian, status model `.npz`, pencarian terbaru, dan audit terbaru.
3. **Pengaturan Pencarian (`/admin/search-settings`)**: Model semantik default, threshold per model (termasuk `threshold_multiview`), threshold adaptif, bobot kombinasi, serta batas paginasi (`default_page_size`, `max_page_size`).
4. **Manajemen Model (`/admin/models`)**: Pantau & rebuild model `.npz` di background (mutex lock + progress), reload dari disk, dan **Uji Cepat Lintas Mesin (Test Bench)** untuk 4 mesin semantik (`Word2Vec`, `FastText`, `GloVe`, `Multi-View`).
5. **Manajemen User (`/admin/users`)**: Tambah/ubah/nonaktifkan/hapus user (password min. 10 karakter, proteksi anti-hapus diri sendiri).
6. **Audit Keamanan (`/admin/audit`)**: Log berpaginasi & filterable untuk seluruh aktivitas sensitif (login, user, settings, model, evaluasi).

## Cara Menjalankan (Development)

> **Catatan Pertama Kali Clone:** Seluruh folder `data/` di-ignore oleh Git (lihat [.gitignore](.gitignore)). Pastikan folder `data/quran/surah/1.json` … `114.json` sudah tersedia sebelum menjalankan `seed_quran.py`.

### 1. Backend & Inisialisasi Pertama Kali

Jalankan perintah berikut di dalam folder `backend/` (pastikan `.venv` dibuat di `backend/.venv`, bukan di root repo):

**Linux / macOS:**

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 1) Jalankan migrasi skema database (0001 -> 0006)
.venv/bin/alembic upgrade head

# 2) Import 114 surah (6.236 ayat + Tafsir Kemenag)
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

**Windows (PowerShell):**

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip.exe install -r requirements.txt

# 1) Jalankan migrasi skema database (0001 -> 0006)
.venv\Scripts\alembic.exe upgrade head

# 2) Import 114 surah (6.236 ayat + Tafsir Kemenag)
.venv\Scripts\python.exe scripts\seed_quran.py

# 3) (Opsional) Seed 3 query evaluasi awal (sabar, shalat, zakat)
.venv\Scripts\python.exe scripts\seed_evaluation.py

# 4) Bangun ketiga model semantik zero-pickle (.npz + .meta.json) di data/vectors/
.venv\Scripts\python.exe scripts\build_semantic_vectors.py --target all --source auto

# 5) Buat akun admin pertama (minimal 10 karakter password)
.venv\Scripts\python.exe scripts\seed_admin.py --username admin --email admin@quransemantic.local --password "AdminDev!2026#Semantic"

# 6) Jalankan server backend
.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 2. Frontend (Next.js)

Buka **terminal terpisah** agar backend (`port 8000`) dan frontend (`port 3000`) berjalan bersamaan:

**Linux / macOS:**

```bash
cd frontend
npm install
npm run dev
```

**Windows (PowerShell):**

> **Tips PowerShell:** Jika `npm` gagal dengan error `AuthorizationManager check failed` (karena `npm.ps1` diblokir oleh Execution Policy Windows), gunakan `npm.cmd` atau jalankan di Command Prompt (`cmd`), atau aktifkan izin script lokal via `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Akses aplikasi di `http://localhost:3000`. API backend otomatis diproksi melalui `/api/v1/*` sehingga cookie tetap first-party (same-origin).

## Panduan Deployment di Lingkungan Produksi (Docker)

`docker-compose.yml` menjalankan `backend` secara internal (`expose: 8000`, `user: "1000:1000"`, `read_only: true`, `--workers 1`) dan `frontend` di **`127.0.0.1:5008:3000`** (gunakan reverse proxy Nginx/Caddy HTTPS di host).

### 1. Siapkan `data/` dan `.env`

```bash
rsync -avz --progress data/quran/ user@server:/srv/quran-semantic/data/quran/
rsync -avz --progress data/vectors/ user@server:/srv/quran-semantic/data/vectors/

# Di server:
cp .env.example .env
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
# Isi ENVIRONMENT=production, SECRET_KEY=<random>, COOKIE_SECURE=true,
# CORS_ORIGINS=https://domainkamu.com, DATA_DIR=/app/data,
# DATABASE_URL=sqlite:////app/data/semantic.db
sudo chown -R 1000:1000 data/
```

### 2. Build, Migrasi & Seed

```bash
docker compose up -d --build
docker compose exec backend alembic upgrade head
docker compose exec backend python scripts/seed_quran.py
docker compose exec backend python scripts/seed_evaluation.py
docker compose exec backend python scripts/seed_admin.py \
  --username admin \
  --email admin@domainkamu.com \
  --password "GantiDenganPasswordKuat!2026"

# Verifikasi
docker compose ps
curl -sf http://127.0.0.1:5008/api/v1/health
```

> **Catatan Update dari Versi Lama (Ensemble → Multi-View):**
> Setelah `git pull && docker compose up -d --build`, wajib jalankan:
> ```bash
> docker compose exec backend alembic upgrade head
> ```
> Migrasi `0005_multiview_cleanup` akan otomatis merename kolom `threshold_ensemble → threshold_multiview`, menghapus kolom regex & tabel `verses_fts`, serta membersihkan riwayat evaluasi `lexical` / `ontology_*`.

### 3. Reverse Proxy Nginx (Port Host `5008`)

Arahkan seluruh `proxy_pass` ke `http://127.0.0.1:5008` dengan `client_max_body_size 5m;` (upload `.xlsx` dibatasi 2 MB oleh backend) dan header `X-Forwarded-For` / `X-Forwarded-Proto`.

### 4. Backup SQLite WAL

```bash
sqlite3 /srv/quran-semantic/data/semantic.db ".backup '/srv/backups/semantic-$(date +%Y%m%d).db'"
```

## Pengujian & Build

```bash
cd backend && .venv/bin/pytest -v
cd ../frontend && npm run lint && npm run build
```
