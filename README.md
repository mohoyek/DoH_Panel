# DoH Gateway

DNS-over-HTTPS gateway on Cloudflare Workers. Resolve blocked domains straight
from your browser. No install, no extension, no VPN.

<!-- Replace OWNER with your GitHub user or organisation after the first push. -->
[![Deploy to Cloudflare](https://img.shields.io/badge/Deploy%20to-Cloudflare-F6821F?logo=cloudflare&logoColor=white)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2FOWNER%2Fdoh-gateway)
[![License: MIT](https://img.shields.io/badge/License-MIT-22d3ee.svg)](LICENSE)
[![Made with AI](https://img.shields.io/badge/Made%20with-AI%20by%20Freebuff-3b82f6.svg)](#credits--ai-disclosure)
[![Deploy workflow](https://github.com/OWNER/doh-gateway/actions/workflows/deploy.yml/badge.svg)](https://github.com/OWNER/doh-gateway/actions/workflows/deploy.yml)

---

## فارسی

**DoH Gateway** یک Worker روی Cloudflare است که کوئری DNS شما را داخل HTTPS
می‌فرستد و پاسخ خام DNS را برمی‌گرداند. وقتی ISP یا دولت کوئری DNS را مسدود
می‌کند، مرورگر شما نمی‌تواند IP سایت‌هایی مثل `twitter.com`، `youtube.com` یا
`telegram.org` را پیدا کند. این پنل همان کوئری را از راه DoH انجام می‌دهد.

- پنل کامل فارسی و راست‌به‌چپ، با فونت Vazirmatn به‌صورت میزبانی‌شده (بدون CDN).
- ابزار کوئری با کدگذاری و کدگشایی کامل wire-format در جاوااسکریپت خالص.
- پشتیبانی از POST (باینری) و GET (base64url)، مطابق RFC 8484.
- حالت تاریک و روشن، ذخیره‌شده در `localStorage`.
- مجوز MIT.

### راه‌اندازی در ۶۰ ثانیه

1. این ریپو را **Fork** کنید.
2. در GitHub: `Settings → Secrets and variables → Actions` و دو secret بسازید:
   - `CLOUDFLARE_API_TOKEN` — از [پروفایل Cloudflare](https://dash.cloudflare.com/profile/api-tokens) با قالب **Edit Cloudflare Workers**.
   - `CLOUDFLARE_ACCOUNT_ID` — از آدرس داشبورد: `dash.cloudflare.com/<ACCOUNT_ID>`.
3. یک commit به `main` بزنید. GitHub Actions خودکار دیپلوی می‌کند.
4. آدرس `https://doh-gateway.<ACCOUNT_ID>.workers.dev` را باز کنید.

> بعد از اولین push، `OWNER` را در README و `REPO_OWNER` را در
> `public/app.js` با نام کاربری خود عوض کنید تا دکمه‌های GitHub درست شوند.

### اجرای محلی

```bash
npm install
npx wrangler dev
# http://127.0.0.1:8787
```

### تست سریع با curl

```bash
# POST باینری
curl -s -o /dev/null -w '%{http_code}\n' \
  -H 'content-type: application/dns-message' \
  --data-binary @query.bin \
  http://127.0.0.1:8787/dns-query
```

---

## English

**DoH Gateway** is a Cloudflare Worker that proxies DNS-over-HTTPS (RFC 8484).
It takes a DNS query from the browser, forwards it to Cloudflare's DoH endpoint,
and returns the raw binary DNS answer with CORS enabled. The panel is a single
RTL-first page that builds and parses DNS messages in plain JavaScript.

### 60-second quick start

```bash
git clone https://github.com/OWNER/doh-gateway.git
cd doh-gateway
npm install
npx wrangler login
npx wrangler deploy --minify
```

Then open `https://doh-gateway.<your-account>.workers.dev`.

After the first push, replace `OWNER` in this README and `REPO_OWNER` in
`public/app.js` with your GitHub user name so the repo links and badges work.

For CI deploys, add the two secrets above and push to `main`.

### Endpoints

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/dns-query` | Body must be `application/dns-message` |
| `GET` | `/dns-query?dns=<base64url>` | RFC 8484 GET form |
| `OPTIONS` | `/dns-query` | CORS preflight, `204` |
| `GET` | `/` and static files | Served from `public/` through the `ASSETS` binding |

Responses use `Content-Type: application/dns-message` and
`Cache-Control: max-age=300`. Errors are JSON:
`{ "status": 400, "error": "bad_dns_message", "message": "…" }`.

Change the resolver with the `DNS_UPSTREAM` var in `wrangler.toml`
(default `https://cloudflare-dns.com/dns-query`).

### Panel screenshot

![DoH Gateway panel](docs/screenshot.png)

> The screenshot shows the local `wrangler dev` build of the panel.

### Why this exists

In Iran, DNS resolution is filtered at the network level: many domains return a
block page address or no answer at all. The filtering targets the DNS protocol,
which normally travels in clear text over UDP port 53, so the client cannot tell
a filtered answer from a real one. DNS-over-HTTPS carries the same query inside
a TLS connection to a resolver outside the filtered network. This project gives
a browser user that path without installing a VPN or an app: the query is built
in JavaScript and sent to a Worker you control, which forwards it to Cloudflare.
The result is DNS answers only. Other traffic is not tunnelled.

### Project layout

```
worker.js                 DoH proxy + static asset routing
wrangler.toml             Worker name, ASSETS binding, DNS_UPSTREAM var
public/index.html         Single-page bilingual panel
public/style.css          Design system, RTL, dark/light themes, @font-face
public/app.js             DNS encoder/decoder (pure JS) + UI logic
public/fonts/             Vazirmatn Regular/Bold woff2 + OFL.txt
.github/workflows/deploy.yml  CI deploy with wrangler v4
```

### Credits & AI Disclosure

This project was **designed, coded and documented in full by Freebuff**, an AI
coding agent. The panel and the README state this on purpose.

- Agent: **Freebuff**
- Font: [Vazirmatn](https://github.com/rastikerdar/vazirmatn) by Saber Rastikerdar, SIL OFL 1.1 (see `public/fonts/OFL.txt`).
- Spec: [RFC 8484](https://datatracker.ietf.org/doc/html/rfc8484).
- Resolver: Cloudflare 1.1.1.1 DoH.

### Troubleshooting

**The workflow fails with "Missing secret"**
Add both `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The token needs the
*Edit Cloudflare Workers* permission on the right account. A token from a
different account gives `Authentication error [code: 10000]`.

**CORS error in the console**
The panel must be opened from the Worker URL, not from `file://`. The Worker
adds `Access-Control-Allow-Origin: *` on every `/dns-query` response and answers
`OPTIONS` with `204`. If you put a custom domain in front, keep those headers.

**429 or slow answers**
Cloudflare's DoH endpoint rate limits bursts. Answers are cached for 300
seconds, so repeated queries are cheap. If you see `upstream_rate_limited`,
wait a moment or point `DNS_UPSTREAM` at another RFC 8484 resolver
(for example `https://dns.google/dns-query`).

**Empty answer for a valid domain**
Check the record type. Many CDN names have no `MX`; a domain without IPv4 may
answer only `AAAA`.

### Security notes

- This Worker is an open DNS proxy. Anyone who finds the URL can use it.
- For a public deployment, add rate limiting before you share the URL. Options:
  Cloudflare's built-in Rate Limiting rules (dashboard, or the
  `rate_limiting` binding), Cloudflare Turnstile on the panel, or a simple
  per-IP counter in a Durable Object.
- Keep `DNS_UPSTREAM` on an HTTPS endpoint you trust. The Worker does not
  inspect answers, so a bad upstream can return anything.
- No analytics, no cookies, no logs of query names are written by this code.
  Cloudflare still sees requests that pass through it.

### License

MIT — see [LICENSE](LICENSE). Fonts are under the SIL Open Font License 1.1.
