import time
import urllib.parse
import xml.etree.ElementTree as ET
import asyncio
import base64
import mimetypes
import io
import json
import os
import platform
import re
import shutil
import tempfile
from pathlib import Path
from typing import Optional
from urllib.parse import quote_plus, urlparse

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image

BASE_DIR = Path(__file__).resolve().parent
BIN_NAME = "obscura.exe" if platform.system() == "Windows" else "obscura"
OBSCURA_BIN = str(BASE_DIR / "bin" / BIN_NAME)
HERMES_BIN = os.getenv("HERMES_BIN") or shutil.which("hermes") or "/home/boyke/.local/bin/hermes"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/plain, text/markdown, text/html;q=0.9, */*;q=0.8",
}

STOPWORDS = {
    "dari", "yang", "untuk", "dengan", "pada", "tahun",
    "akhir", "dan", "ini", "itu", "hoaks", "salah",
}
ASSET_EXT = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".css", ".js", ".pdf", ".ico")

app = FastAPI(title="ProjectAntiHoax API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
scrape_lock = asyncio.Semaphore(1)


# Fungsi scraper Komdigi dan TurnBackHoax

def ekstrak_kata_kunci(keyword: str) -> list[str]:
    kata = re.findall(r"[a-zA-Z0-9]{3,}", keyword.lower())
    inti = [k for k in kata if k not in STOPWORDS]
    return inti if inti else kata


def judul_dari_url(url: str) -> str:
    path = urlparse(url).path.rstrip("/")
    slug = path.split("/")[-1]
    slug = re.sub(r"^\d+-", "", slug)
    return slug.replace("-", " ").title()


def potong_head_tail(teks: str, max_chars: int = 3200) -> str:
    if not teks:
        return ""
    # Hapus embed gambar Markdown & rapikan tautan URL panjang
    teks = re.sub(r"!\[[^\]]*\]\([^)]+\)", "", teks)
    teks = re.sub(r"\[([^\]]+)\]\(https?://[^)]+\)", r"\1", teks)
    # Lompati menu navigasi atas sebelum judul artikel (# atau ===)
    match_judul = re.search(r"(^#{1,2}\s+.+|^.+\n={3,})", teks[:2500], re.MULTILINE)
    if match_judul and match_judul.start() > 150:
        teks = teks[match_judul.start():]
    teks = re.sub(r"\n{3,}", "\n\n", teks).strip()
    if len(teks) <= max_chars:
        return teks
    head_len = int(max_chars * 0.68)  # ~2.200 karakter awal (klaim & teras berita)
    tail_len = max_chars - head_len   # ~1.000 karakter akhir (kesimpulan/verdict)
    return f"{teks[:head_len].rstrip()}\n\n[...bagian tengah diringkas...]\n\n{teks[-tail_len:].lstrip()}"


def bersihkan_teks(teks: str) -> str:
    if "Markdown Content:" in teks:
        teks = teks.split("Markdown Content:", 1)[1]

    baris_bersih = []
    for line in teks.splitlines():
        s = line.strip()
        if not s or s.startswith("![Image") or s.startswith("[![Image") or s.startswith("[](http"):
            continue
        if s.count("](http") >= 2 and len(re.sub(r"\[([^\]]+)\]\([^\)]+\)", r"\1", s)) < 80:
            continue
        s = re.sub(r"\[([^\]]+)\]\([^\)]+\)", r"\1", s)
        if len(s) < 35 and not s.startswith("#"):
            continue
        baris_bersih.append(s)

    return potong_head_tail("\n".join(baris_bersih)[:3500])


async def fetch_via_jina(target_url: str, timeout: int = 20) -> str:
    jina_url = f"https://r.jina.ai/{target_url}"
    try:
        async with httpx.AsyncClient(headers=HEADERS, timeout=timeout, follow_redirects=True) as client:
            resp = await client.get(jina_url)
            if resp.status_code == 200:
                return resp.text
    except Exception as e:
        print(f"[WARN] Jina error untuk {target_url}: {e}")
    return ""


async def fetch_via_obscura(target_url: str, dump_mode: str = "text", timeout: int = 15) -> str:
    if not os.path.exists(OBSCURA_BIN):
        return ""

    proc = await asyncio.create_subprocess_exec(
        OBSCURA_BIN,
        "fetch",
        target_url,
        "--wait-until",
        "networkidle0",
        "--dump",
        dump_mode,
        "--timeout",
        str(timeout),
        stdin=asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, _ = await proc.communicate()
    if proc.returncode != 0:
        return ""

    teks = stdout.decode("utf-8", errors="ignore").strip()
    if "This page couldn’t load" in teks or "This page couldn't load" in teks:
        return ""
    return teks


def ekstrak_artikel_dari_markdown(md_text: str, domain_filter: str, kata_kunci: list[str]) -> list[dict]:
    hasil = []
    seen = set()

    for match in re.finditer(r"https?://[^\s\)\"'>\]]+", md_text):
        url = match.group(0).rstrip(".,;:")
        url_lower = url.lower()

        if domain_filter not in url_lower or url in seen:
            continue
        if url_lower.endswith(ASSET_EXT):
            continue
        if domain_filter == "komdigi.go.id" and "/berita/berita-hoaks/detail/" not in url_lower:
            continue
        if domain_filter == "turnbackhoax.id" and "/articles/" not in url_lower:
            continue

        slug_lower = urlparse(url_lower).path
        skor = sum(1 for k in kata_kunci if k in slug_lower)

        if skor >= 1:
            seen.add(url)
            hasil.append({
                "judul": judul_dari_url(url),
                "url": url,
                "skor": skor,
            })

    hasil.sort(key=lambda x: x["skor"], reverse=True)
    return hasil


async def cari_komdigi(keyword: str, max_results: int = 2) -> list[dict]:
    kata_kunci = ekstrak_kata_kunci(keyword)
    md = await fetch_via_jina("https://www.komdigi.go.id/berita/berita-hoaks")
    if not md:
        return []
    return ekstrak_artikel_dari_markdown(md, "komdigi.go.id", kata_kunci)[:max_results]


async def cari_turnbackhoax(keyword: str, max_results: int = 2) -> list[dict]:
    kata_kunci = ekstrak_kata_kunci(keyword)
    query_singkat = " ".join(kata_kunci[:3])
    search_url = f"https://turnbackhoax.id/?s={quote_plus(query_singkat)}"
    md = await fetch_via_jina(search_url)
    if not md:
        return []
    return ekstrak_artikel_dari_markdown(md, "turnbackhoax.id", kata_kunci)[:max_results]


async def ambil_konten_artikel(url: str) -> str:
    teks = await fetch_via_obscura(url, dump_mode="text")
    if len(teks) >= 200:
        return bersihkan_teks(teks)

    md = await fetch_via_jina(url)
    return bersihkan_teks(md)



def _extract_url_from_gnews_b64(article_id: str) -> str:
    try:
        padded = article_id + "=" * (-len(article_id) % 4)
        raw = base64.urlsafe_b64decode(padded)
        m = re.search(rb"https?://[\x21-\x7e]+", raw)
        if m:
            candidate = m.group(0).decode("utf-8", errors="ignore")
            # Potong trailing byte protobuf non-URL jika ada
            candidate = re.split(r'[\x00-\x20"<>\\^`{|}]', candidate)[0]
            if candidate.startswith("http") and "news.google.com" not in candidate:
                return candidate
    except Exception:
        pass
    return ""


async def _decode_google_news_url(client: httpx.AsyncClient, gnews_url: str, fallback_url: str = "") -> str:
    if "news.google.com" not in gnews_url:
        return gnews_url
    try:
        parsed = urlparse(gnews_url)
        parts = [p for p in parsed.path.split("/") if p]
        article_id = parts[-1] if parts else ""
        if not article_id:
            return gnews_url

        direct_url = _extract_url_from_gnews_b64(article_id)
        if direct_url:
            return direct_url

        req_headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
            "Cookie": "SOCS=CAESHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiA_LyaBg",
        }
        page_resp = await client.get(
            f"https://news.google.com/rss/articles/{article_id}",
            headers=req_headers,
            timeout=3.5,
        )
        final_landed = str(page_resp.url)
        if final_landed.startswith("http") and "news.google.com" not in final_landed:
            return final_landed

        m_au = re.search(r'data-n-au=["\']([^"\']+)["\']', page_resp.text)
        if m_au and m_au.group(1).startswith("http"):
            return urllib.parse.unquote(m_au.group(1))

        m_sig = re.search(r'data-n-a-sg=["\']([^"\']+)["\']', page_resp.text)
        m_ts = re.search(r'data-n-a-ts=["\']([^"\']+)["\']', page_resp.text)
        if m_sig and m_ts:
            inner = json.dumps([
                "garturlreq",
                [
                    ["id", "ID", ["FINANCE_TOP_INDICES", "WEB_TEST_1_0_0"], None, None, 1, 1, "ID:id", None, 180, None, None, None, None, None, 0, None, None, [1608992183, 723341000]],
                    "id",
                    "ID",
                    1,
                    [2, 3, 4, 8],
                    1,
                    0,
                    "655000234",
                    0,
                    0,
                    None,
                    0,
                ],
                article_id,
                int(m_ts.group(1)),
                m_sig.group(1),
            ])
            payload = urllib.parse.urlencode({"f.req": json.dumps([[["Fbv4je", inner, None, "generic"]]])})
            batch_resp = await client.post(
                "https://news.google.com/_/DotsSplashUi/data/batchexecute",
                content=payload,
                headers={
                    "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
                    "User-Agent": req_headers["User-Agent"],
                    "Origin": "https://news.google.com",
                    "Referer": "https://news.google.com/",
                    "Cookie": req_headers["Cookie"],
                },
                timeout=3.5,
            )
            m_url = re.search(r'\["garturlres","(https?:[^"\\]+)', batch_resp.text)
            if m_url:
                decoded = m_url.group(1).encode("utf-8").decode("unicode_escape")
                if decoded.startswith("http"):
                    return decoded
    except Exception:
        pass
    return gnews_url


async def _ambil_thumbnail_artikel(client: httpx.AsyncClient, url: str) -> str:
    if not url or "news.google.com" in url:
        return ""
    try:
        async with client.stream(
            "GET",
            url,
            headers={"User-Agent": HEADERS["User-Agent"], "Accept": "text/html"},
            timeout=2.2,
            follow_redirects=True,
        ) as resp:
            if resp.status_code >= 400:
                return ""
            chunks = []
            total = 0
            async for chunk in resp.aiter_bytes():
                chunks.append(chunk)
                total += len(chunk)
                if total >= 32768:
                    break
            head_html = b"".join(chunks).decode("utf-8", errors="ignore")
            patterns = [
                r'<meta[^>]+(?:property|name)=["\'](?:og:image|twitter:image)["\'][^>]+content=["\']([^"\']+)["\']',
                r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:image|twitter:image)["\']',
            ]
            for pat in patterns:
                m = re.search(pat, head_html, re.IGNORECASE)
                if m:
                    img_url = urllib.parse.urljoin(str(resp.url), m.group(1).strip())
                    if img_url.startswith("http"):
                        return img_url
    except Exception:
        pass
    return ""


async def cari_google_news_rss(keyword: str, max_results: int = 4) -> list[dict]:
    encoded = urllib.parse.quote(keyword)
    rss_url = f"https://news.google.com/rss/search?q={encoded}&hl=id&gl=ID&ceid=ID:id"
    try:
        async with httpx.AsyncClient(timeout=4.5, follow_redirects=True) as client:
            resp = await client.get(rss_url, headers={"User-Agent": HEADERS["User-Agent"]})
            if resp.status_code != 200:
                return []
            root = ET.fromstring(resp.text)
            raw_items = []
            for item in root.findall(".//item")[:max_results]:
                title = (item.findtext("title") or "").strip()
                link = (item.findtext("link") or "").strip()
                source_el = item.find("source")
                source_url = (source_el.attrib.get("url", "") if source_el is not None else "").strip()
                pub_date = (item.findtext("pubDate") or "").strip()
                desc_raw = item.findtext("description") or ""
                desc_clean = re.sub(r"<[^>]+>", " ", desc_raw)
                desc_clean = re.sub(r"\s+", " ", desc_clean).strip()
                if title and link:
                    raw_items.append((title, link, source_url, pub_date, desc_clean))

            resolved_urls = await asyncio.gather(
                *(_decode_google_news_url(client, item[1], item[2]) for item in raw_items),
                return_exceptions=True,
            )
            hasil = []
            for (title, link, source_url, pub_date, desc_clean), real_url in zip(raw_items, resolved_urls):
                final_url = real_url if isinstance(real_url, str) and real_url.startswith("http") else link
                domain_sumber = urlparse(final_url if "news.google.com" not in final_url else (source_url or final_url)).netloc.lower()
                if domain_sumber.startswith("www."):
                    domain_sumber = domain_sumber[4:]
                hasil.append({
                    "judul": title,
                    "url": final_url,
                    "domain": domain_sumber,
                    "konten": f"Tanggal: {pub_date}\nRingkasan Berita: {desc_clean or title}",
                })
            return hasil
    except Exception:
        return []


async def cek_klaim_web(keyword: str) -> list[dict]:
    hasil_komdigi, hasil_tbh, hasil_gnews = await asyncio.gather(
        asyncio.wait_for(cari_komdigi(keyword, max_results=2), timeout=5.0),
        asyncio.wait_for(cari_turnbackhoax(keyword, max_results=2), timeout=5.0),
        cari_google_news_rss(keyword, max_results=4),
        return_exceptions=True,
    )
    hasil_komdigi = hasil_komdigi if isinstance(hasil_komdigi, list) else []
    hasil_tbh = hasil_tbh if isinstance(hasil_tbh, list) else []
    hasil_gnews = hasil_gnews if isinstance(hasil_gnews, list) else []

    def norm_url(u: str) -> str:
        return u.split("?")[0].split("#")[0].rstrip("/").lower()

    def norm_judul(j: str) -> str:
        return re.sub(r"[^a-z0-9]+", " ", j.lower()).strip()

    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    daftar_url = []
    for item in hasil_komdigi + hasil_tbh:
        nu = norm_url(item.get("url", ""))
        nt = norm_judul(item.get("judul", ""))
        if not nu or nu in seen_urls or (nt and nt in seen_titles):
            continue
        seen_urls.add(nu)
        if nt:
            seen_titles.add(nt)
        daftar_url.append(item)

    hasil_lengkap = []

    stopwords = {"yang", "dan", "di", "ke", "dari", "ini", "itu", "untuk", "dengan", "pak", "bu", "bpk", "ibu", "soal", "tentang", "berita", "hoaks", "fakta"}
    kata_kunci_inti = [w for w in re.findall(r"[a-z0-9]+", keyword.lower()) if len(w) > 2 and w not in stopwords]

    konten_list = await asyncio.gather(
        *(asyncio.wait_for(ambil_konten_artikel(item["url"]), timeout=4.5) for item in daftar_url),
        return_exceptions=True,
    )
    for item, konten in zip(daftar_url, konten_list):
        if not konten or isinstance(konten, Exception):
            continue
        gabungan = f"{item['judul']} {konten[:1200]}".lower()
        cocok = sum(1 for w in kata_kunci_inti if w in gabungan)
        min_cocok = max(1, len(kata_kunci_inti) // 2) if len(kata_kunci_inti) <= 2 else 2
        if kata_kunci_inti and cocok < min_cocok:
            continue
        hasil_lengkap.append({
            "judul": item["judul"],
            "url": item["url"],
            "konten": konten,
        })

    gnews_relevan = []
    for g in hasil_gnews:
        nu = norm_url(g.get("url", ""))
        nt = norm_judul(g.get("judul", ""))
        if not nu or nu in seen_urls or (nt and nt in seen_titles):
            continue
        if any(w in g["judul"].lower() for w in kata_kunci_inti) or not kata_kunci_inti:
            seen_urls.add(nu)
            if nt:
                seen_titles.add(nt)
            gnews_relevan.append(g)

    if not hasil_lengkap and gnews_relevan:
        target_gnews = gnews_relevan[:2]
        konten_gnews = await asyncio.gather(
            *(asyncio.wait_for(ambil_konten_artikel(g["url"]), timeout=5.0) for g in target_gnews),
            return_exceptions=True,
        )
        for g, isi in zip(target_gnews, konten_gnews):
            if isinstance(isi, str) and len(isi.strip()) > 120:
                hasil_lengkap.append({
                    "judul": g["judul"],
                    "url": g["url"],
                    "konten": f"{g['konten']}\n\nIsi Artikel:\n{isi}",
                })
            else:
                hasil_lengkap.append(g)
        hasil_lengkap.extend(gnews_relevan[2:])
    else:
        hasil_lengkap.extend(gnews_relevan)

    final_refs = hasil_lengkap[:5]
    if final_refs:
        async with httpx.AsyncClient(timeout=2.5, follow_redirects=True) as thumb_client:
            thumbs = await asyncio.gather(
                *(_ambil_thumbnail_artikel(thumb_client, ref["url"]) for ref in final_refs),
                return_exceptions=True,
            )
            for ref, thumb in zip(final_refs, thumbs):
                ref["thumbnail"] = thumb if isinstance(thumb, str) else ""

    return final_refs


# Fungsi integrasi Hermes CLI untuk analisis gambar dan verifikasi fakta

def simpan_gambar_terkompresi(file_bytes: bytes, max_width: int = 1024) -> str:
    img = Image.open(io.BytesIO(file_bytes)).convert("RGB")
    if img.width > max_width:
        ratio = max_width / float(img.width)
        img = img.resize((max_width, int(img.height * ratio)), Image.Resampling.LANCZOS)

    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".jpg")
    img.save(tmp, format="JPEG", quality=80, optimize=True)
    tmp.close()
    return tmp.name


def normalisasi_keyword(teks: str) -> str:
    koreksi = {
        "ijasah": "ijazah",
        "hoax": "hoaks",
        "presidn": "presiden",
        "vaksinasi": "vaksin",
    }
    kata = re.findall(r"[a-zA-Z0-9]+", teks.lower())
    hapus = {"pak", "bu", "bpk", "ibu", "bang", "mas", "mbak"}
    hasil = [koreksi.get(k, k) for k in kata if k not in hapus]
    return " ".join(hasil[:5]).strip() or teks.strip()


def bersihkan_output_hermes(raw_text: str) -> str:
    bersih = re.sub(r"\x1b\[[0-9;]*m", "", raw_text).strip()
    if "Berdasarkan referensi di atas, kembalikan HANYA JSON valid tanpa teks lain:" in bersih:
        bersih = bersih.split("Berdasarkan referensi di atas, kembalikan HANYA JSON valid tanpa teks lain:")[-1]
    elif "Teks input:" in bersih and bersih.startswith("Query:"):
        baris = bersih.splitlines()
        bersih = "\n".join(b for b in baris if not b.startswith("Query:"))
    return bersih.strip()


def parse_json_aman(raw_text: str) -> Optional[dict]:
    bersih = bersihkan_output_hermes(raw_text)
    kandidat = re.findall(r"\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}", bersih, re.DOTALL)
    for blok in reversed(kandidat):
        try:
            obj = json.loads(blok)
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            continue
    return None


_COPILOT_JWT_CACHE: dict[str, tuple[str, float, str]] = {}


def _baca_env_hermes() -> dict[str, str]:
    hasil: dict[str, str] = {}
    env_path = Path.home() / ".hermes" / ".env"
    if not env_path.exists():
        return hasil
    try:
        for line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
            s = line.strip()
            if not s or s.startswith("#") or "=" not in s:
                continue
            k, v = s.split("=", 1)
            hasil[k.strip()] = v.strip().strip('"').strip("'")
    except Exception:
        pass
    return hasil


def _ambil_jwt_disk_hermes() -> Optional[tuple[str, str]]:
    jwt_path = Path.home() / ".hermes" / ".copilot_jwt.json"
    if not jwt_path.exists():
        return None
    try:
        store = json.loads(jwt_path.read_text(encoding="utf-8-sig"))
        now = time.time()
        kandidat = [
            v for v in store.values()
            if isinstance(v, dict)
            and v.get("api_token")
            and float(v.get("expires_at", 0) or 0) - 120 > now
        ]
        if not kandidat:
            return None
        kandidat.sort(key=lambda x: float(x.get("expires_at", 0) or 0), reverse=True)
        terbaru = kandidat[0]
        base = (terbaru.get("base_url") or "https://api.individual.githubcopilot.com").rstrip("/")
        return str(terbaru["api_token"]).strip(), base
    except Exception:
        return None


def _ambil_kredensial_copilot() -> list[dict]:
    kandidat: list[dict] = []
    env_hermes = _baca_env_hermes()
    for var_name in ("COPILOT_GITHUB_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"):
        val = (os.getenv(var_name) or env_hermes.get(var_name) or "").strip()
        if val and not val.startswith("ghp_"):
            kandidat.append({
                "access_token": val,
                "base_url": "https://api.individual.githubcopilot.com",
                "priority": 100,
            })

    auth_path = Path.home() / ".hermes" / "auth.json"
    if auth_path.exists():
        try:
            data = json.loads(auth_path.read_text(encoding="utf-8"))
            pool = data.get("credential_pool", {}).get("copilot", [])
            aktif = [
                item for item in pool
                if item.get("access_token")
                and item.get("last_status") != "exhausted"
                and item.get("failure_reason") != "auth"
            ]
            aktif.sort(key=lambda x: x.get("priority", 0), reverse=True)
            kandidat.extend(aktif)
        except Exception:
            pass
    return kandidat


async def _tukar_token_copilot(client: httpx.AsyncClient, raw_token: str, default_base: str) -> tuple[str, str]:
    if raw_token.startswith("tid="):
        return raw_token, default_base

    now = time.time()
    cached = _COPILOT_JWT_CACHE.get(raw_token)
    if cached and cached[1] - 120 > now:
        return cached[0], cached[2]

    resp = await client.get(
        "https://api.github.com/copilot_internal/v2/token",
        headers={
            "Authorization": f"token {raw_token}",
            "Accept": "application/json",
            "Editor-Version": "vscode/1.104.1",
            "X-GitHub-Api-Version": "2026-08-01",
            "User-Agent": "HermesAgent/1.0",
        },
        timeout=10.0,
    )
    resp.raise_for_status()
    payload = resp.json()
    jwt_token = payload["token"]
    expires_at = float(payload.get("expires_at") or (now + 1500))
    api_base = (payload.get("endpoints") or {}).get("api") or default_base
    _COPILOT_JWT_CACHE[raw_token] = (jwt_token, expires_at, api_base)
    return jwt_token, api_base


async def _kirim_chat_copilot(
    client: httpx.AsyncClient,
    api_token: str,
    api_base: str,
    content: object,
    is_vision: bool,
) -> str:
    headers = {
        "Authorization": f"Bearer {api_token}",
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Editor-Version": "vscode/1.104.1",
        "User-Agent": "HermesAgent/1.0",
        "Copilot-Integration-Id": "vscode-chat",
        "Openai-Intent": "conversation-edits",
        "x-initiator": "user",
        "X-GitHub-Api-Version": "2026-08-01",
    }
    if is_vision:
        headers["Copilot-Vision-Request"] = "true"

    resp = await client.post(
        f"{api_base.rstrip('/')}/chat/completions",
        headers=headers,
        json={
            "model": "gpt-4.1",
            "messages": [{"role": "user", "content": content}],
            "temperature": 0.1,
        },
    )
    resp.raise_for_status()
    data = resp.json()
    return data["choices"][0]["message"]["content"].strip()


async def _tanya_copilot_httpx(prompt: str, image_path: Optional[str] = None) -> str:
    is_vision = bool(image_path and os.path.exists(image_path))
    if is_vision:
        mime = mimetypes.guess_type(image_path)[0] or "image/jpeg"
        with open(image_path, "rb") as img_f:
            b64 = base64.b64encode(img_f.read()).decode("ascii")
        content: object = [
            {"type": "text", "text": prompt},
            {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
        ]
    else:
        content = prompt

    async with httpx.AsyncClient(timeout=25.0) as client:
        jwt_disk = _ambil_jwt_disk_hermes()
        if jwt_disk:
            try:
                return await _kirim_chat_copilot(client, jwt_disk[0], jwt_disk[1], content, is_vision)
            except Exception:
                pass

        kandidat = _ambil_kredensial_copilot()
        if not kandidat:
            raise RuntimeError("Tidak ada kredensial Copilot aktif di .env maupun auth.json")

        last_err: Optional[Exception] = None
        for entry in kandidat:
            try:
                raw_token = entry["access_token"].strip()
                default_base = (entry.get("base_url") or "https://api.individual.githubcopilot.com").rstrip("/")
                api_token, api_base = await _tukar_token_copilot(client, raw_token, default_base)
                return await _kirim_chat_copilot(client, api_token, api_base, content, is_vision)
            except Exception as exc:
                _COPILOT_JWT_CACHE.pop(entry.get("access_token", ""), None)
                last_err = exc

    raise RuntimeError(f"Semua kredensial Copilot gagal: {last_err}")


async def tanya_hermes(prompt: str, image_path: Optional[str] = None) -> str:
    try:
        return await _tanya_copilot_httpx(prompt, image_path=image_path)
    except Exception:
        pass

    if not os.path.exists(HERMES_BIN):
        raise HTTPException(
            status_code=503,
            detail=f"Hermes CLI tidak ditemukan di {HERMES_BIN}. Jalankan endpoint ini di VPS.",
        )

    cmd = [HERMES_BIN, "chat", "-Q", "--oneshot", "--ignore-rules", "--accept-hooks", "--source", "tool", "-q", prompt]
    if image_path:
        cmd.extend(["--image", image_path])

    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await proc.communicate()

    if proc.returncode != 0:
        err = stderr.decode("utf-8", errors="ignore").strip()
        raise HTTPException(status_code=500, detail=f"Hermes error: {err}")

    return stdout.decode("utf-8", errors="ignore").strip()


async def ekstrak_klaim_dan_keyword(teks: Optional[str], image_path: Optional[str]) -> dict:
    if teks and not image_path:
        bersih = teks.strip()
        return {"klaim": bersih, "keyword": normalisasi_keyword(bersih)}
    prompt = (
        "Analisis teks atau gambar berita/pesan ini. Perbaiki salah ketik (typo) ejaan bahasa Indonesia pada keyword "
        "(contoh: 'ijasah' menjadi 'ijazah'), dan hapus kata sapaan seperti 'pak/bu' pada keyword pencarian.\n"
        "Kembalikan HANYA JSON valid tanpa teks lain:\n"
        '{"klaim": "ringkasan 1 kalimat klaim utama", "keyword": "2 sampai 4 kata kunci baku inti pencarian"}\n'
        f"Teks input: {teks or '(lihat gambar terlampir)'}"
    )
    raw = await tanya_hermes(prompt, image_path=image_path)
    parsed = parse_json_aman(raw)
    if parsed and parsed.get("keyword"):
        parsed["keyword"] = normalisasi_keyword(parsed["keyword"])
        return parsed
    fallback_teks = (teks or "Klaim dari gambar").strip()
    return {"klaim": fallback_teks, "keyword": normalisasi_keyword(fallback_teks)}


async def verifikasi_fakta(klaim: str, artikel_rujukan: list[dict]) -> dict:
    konteks_sumber = "\n\n".join(
        f"Judul: {a['judul']}\nURL: {a['url']}\nIsi:\n{a['konten'][:3500]}"
        for a in artikel_rujukan
    ) or "Tidak ditemukan artikel klarifikasi yang cocok di database Komdigi/TurnBackHoax."

    prompt = (
        f"Klaim yang dicek: {klaim}\n\n"
        f"Referensi Cek Fakta:\n{konteks_sumber}\n\n"
        "Berdasarkan referensi di atas, kembalikan HANYA JSON valid tanpa teks lain:\n"
        '{"status": "HOAKS | FAKTA | BELUM TERVERIFIKASI", '
        '"penjelasan": "penjelasan singkat, objektif, dan jelas dalam 2-4 kalimat", '
        '"sumber_valid": ["url1", "url2"]}'
    )
    raw = await tanya_hermes(prompt)
    parsed = parse_json_aman(raw)
    if parsed:
        return parsed
    teks_bersih = bersihkan_output_hermes(raw)
    if not teks_bersih or teks_bersih.startswith("Query:") or "Referensi Cek Fakta:" in teks_bersih:
        if not artikel_rujukan:
            teks_bersih = "Belum ditemukan artikel klarifikasi yang cocok di database Komdigi maupun TurnBackHoax untuk klaim tersebut."
        else:
            teks_bersih = "Ditemukan referensi terkait, namun sistem belum dapat menyimpulkan kebenaran klaim secara otomatis. Silakan periksa tautan referensi yang tersedia."
    return {
        "status": "BELUM TERVERIFIKASI",
        "penjelasan": teks_bersih[:600],
        "sumber_valid": [a["url"] for a in artikel_rujukan],
    }


# Endpoint API FastAPI

@app.get("/api/health")
async def health_check():
    return {
        "status": "ok",
        "obscura_ready": os.path.exists(OBSCURA_BIN),
        "hermes_ready": os.path.exists(HERMES_BIN),
    }


async def cek_hoaks(
    teks: Optional[str] = Form(None),
    gambar: Optional[UploadFile] = File(None),
):
    if not teks and not gambar:
        raise HTTPException(status_code=400, detail="Masukkan teks berita atau unggah gambar.")

    async with scrape_lock:
        tmp_img_path = None
        try:
            if gambar:
                raw_bytes = await gambar.read()
                tmp_img_path = await asyncio.to_thread(simpan_gambar_terkompresi, raw_bytes)

            cache_key = teks.strip().lower() if (teks and not tmp_img_path) else None
            if cache_key and hasattr(app.state, "cache_hoaks"):
                cached = app.state.cache_hoaks.get(cache_key)
                if cached and (time.time() - cached["ts"] < 3600):
                    return cached["data"]

            ekstraksi = await ekstrak_klaim_dan_keyword(teks, tmp_img_path)
            keyword = ekstraksi.get("keyword", teks or "")
            klaim = ekstraksi.get("klaim", teks or "")

            artikel = await cek_klaim_web(keyword)
            hasil = await verifikasi_fakta(klaim, artikel)

            def _get_domain(item: dict) -> str:
                if item.get("domain"):
                    return item["domain"]
                host = urlparse(item.get("url", "")).netloc.lower()
                return host[4:] if host.startswith("www.") else host

            respons_final = {
                "klaim": klaim,
                "keyword": keyword,
                "status": hasil.get("status", "BELUM TERVERIFIKASI"),
                "penjelasan": hasil.get("penjelasan", ""),
                "referensi": [
                    {
                        "judul": a["judul"],
                        "url": a["url"],
                        "domain": _get_domain(a),
                        "thumbnail": a.get("thumbnail", ""),
                    }
                    for a in artikel
                ],
            }
            if cache_key:
                if not hasattr(app.state, "cache_hoaks"):
                    app.state.cache_hoaks = {}
                app.state.cache_hoaks[cache_key] = {"ts": time.time(), "data": respons_final}
            return respons_final
        finally:
            if tmp_img_path and os.path.exists(tmp_img_path):
                os.remove(tmp_img_path)
