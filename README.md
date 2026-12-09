# DoH Gateway

[![Deploy to Cloudflare](https://img.shields.io/badge/Deploy%20to-Cloudflare-F6821F?logo=cloudflare&logoColor=white)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fmohoyek%2FDoH_Panel)
[![License: MIT](https://img.shields.io/badge/License-MIT-22d3ee.svg)](LICENSE)
[![Made with AI](https://img.shields.io/badge/Made%20with-AI%20by%20Freebuff-3b82f6.svg)](#ساخته-شده-با-هوش-مصنوعی)

**این سایت به تو می‌گوید یک دامنه چه IP دارد، حتی وقتی اینترنت تو جواب DNS را مسدود می‌کند.**

بدون نصب. بدون افزونه. بدون VPN. فقط مرورگر.

![پنل DoH Gateway](docs/screenshot.png)

---

## این ابزار چه کار می‌کند؟

وقتی یک آدرس را در مرورگر می‌نویسی، اول باید IP آن سایت را پیدا کنی. این کار
اسمش «DNS» است. در ایران بعضی وقت‌ها این مرحله را مسدود می‌کنند و سایت باز
نمی‌شود.

این پنل همان پرسش را از راه امن (HTTPS) از یک سرور دیگر می‌پرسد و جواب را به
تو نشان می‌دهد. فقط همین.

---

## استفاده در ۳۰ ثانیه

1. آدرس همین سایت را در مرورگر باز کن.
2. در کادر «نام دامنه» بنویس: `twitter.com`
3. نوع رکورد را روی `A` بگذار. (برای شروع همین کافی است.)
4. دکمه **Resolve** را بزن.
5. نتیجه را ببین. جلوی هر خط یک IP است. با دکمه **copy** آن را کپی کن.

همین. اگر پاسخی دیدی، یعنی DNS محلی تو مشکل دارد، نه سایت.

نکته‌های کوچک:

- اگر خطا دیدی، اول نام دامنه را ساده بنویس، بدون `https://` و بدون `/`.
- برای سایت‌هایی که IP نسخه ۶ دارند، نوع `AAAA` را انتخاب کن.
- برای ایمیل، نوع `MX` را انتخاب کن.
- دکمه بالای صفحه بین حالت تاریک و روشن جابه‌جا می‌کند.

---

## نصب برای خودت (۵ قدم)

1. دکمه **Fork** را بالای همین صفحه بزن. یک کپی از پروژه در حساب خودت ساخته می‌شود.
2. برو به `Settings` → `Secrets and variables` → `Actions` → `New repository secret`.
3. دو مقدار بساز:
   - `CLOUDFLARE_API_TOKEN` — از صفحه توکن‌های Cloudflare. قالب **Edit Cloudflare Workers** را انتخاب کن.
   - `CLOUDFLARE_ACCOUNT_ID` — در آدرس داشبورد Cloudflare پیدا می‌شود: `dash.cloudflare.com/<ACCOUNT_ID>`
4. در فورک خودت یک تغییر کوچک بده و ذخیره کن (مثلاً یک حرف در README). GitHub Actions خودش پروژه را منتشر می‌کند.
5. برو به `Actions` و منتظر بمان تا تیک سبز بیاید. بعد آدرس `https://doh-gateway.<ACCOUNT_ID>.workers.dev` را باز کن.

اگر خطا دیدی، وارد `Actions` شو و پیام خطا را بخوان. پیام‌ها فارسی نیستند، ولی
می‌گویند کدام مقدار کم است.

---

## اجرا روی کامپیوتر خودت

```bash
npm install
npx wrangler dev
```

پنل روی `http://127.0.0.1:8787` باز می‌شود.

---

## چرا این پروژه؟

در ایران فیلتر کردن DNS جلوی باز شدن بعضی سایت‌ها را می‌گیرد. جواب DNS در
شبکه معمولی رمزنگاری ندارد، پس معلوم نیست جواب واقعی است یا جعلی. این پروژه
همان پرسش را داخل اتصال رمزنگاری‌شده می‌فرستد و جواب واقعی را نشان می‌دهد.

این ابزار VPN نیست. فقط پرسش DNS را از راه دیگر می‌فرستد. ترافیک دیگر تو را
عبور نمی‌دهد.

---

## ساخته شده با هوش مصنوعی

این پروژه را کامل یک عامل هوش مصنوعی به نام **Freebuff** طراحی، کدنویسی و
مستندسازی کرده است.

- مجوز: MIT — استفاده، فورک و تغییر آزاد است.
- فونت: Vazirmatn، مجوز SIL OFL 1.1. فایل مجوز فونت در `public/fonts/OFL.txt` است.
- سرور DNS: Cloudflare.

---

## سوال‌های رایج

**صفحه باز نمی‌شود.**
آدرس را با `https://` باز کن. اگر از فایل روی کامپیوتر باز کرده‌ای، کار نمی‌کند.

**خطای ۴۲۹ می‌بینم.**
سرور موقتاً تعداد درخواست را کم کرده است. یک دقیقه صبر کن و دوباره بزن.

**هیچ نتیجه‌ای نمی‌آید.**
نوع رکورد را عوض کن. بعضی دامنه‌ها `A` ندارند و فقط `AAAA` دارند.

**در GitHub خطای «secret» می‌بینم.**
یکی از دو مقدار بالا را نساخته‌ای یا اسمش را اشتباه نوشته‌ای.

**این سایت امن است؟**
نه آنالیتیکس دارد، نه کوکی، نه حساب کاربری. هیچ‌جا نام دامنه‌های تو ذخیره
نمی‌شود.

**می‌توانم آدرس را به همه بدهم؟**
این سایت برای همه باز است. اگر آدرس را همه‌جا بدهی، ممکن است شلوغ شود. برای
استفاده عمومی در Cloudflare یک محدودیت درخواست بگذار.

---

## مجوز

MIT — فایل [LICENSE](LICENSE) را ببین.

---

## English (short)

**DoH Gateway** is a small site that answers DNS questions from your browser.
It sends the question over HTTPS to a Cloudflare Worker, and the Worker asks
Cloudflare's DNS. This works when local DNS is blocked.

Use it:

1. Open the site.
2. Type a domain, for example `twitter.com`.
3. Choose `A`.
4. Press **Resolve**.

To run your own copy: fork this repo, add `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` as GitHub secrets, and push. GitHub Actions deploys the
Worker for you.

This is not a VPN. It only carries DNS questions.

Built by **Freebuff**, an AI agent. License: MIT.
