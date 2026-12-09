/**
 * DoH Gateway panel — pure JavaScript DNS wire-format encoder + decoder.
 * No dependencies, no CDN. MIT.
 */
(() => {
  'use strict';

  /* ---------------------------------------------------------------
   * Config
   * ------------------------------------------------------------- */
  const REPO_URL = 'https://github.com/REPO_OWNER/doh-gateway';
  const ENDPOINT = '/dns-query';

  const TYPES = {
    A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28, SRV: 33, CAA: 257,
  };
  const TYPE_NAMES = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k]));
  const CLASS_NAMES = { 1: 'IN', 3: 'CH', 4: 'HS', 255: 'ANY' };
  const RCODE_NAMES = {
    0: 'NOERROR', 1: 'FORMERR', 2: 'SERVFAIL', 3: 'NXDOMAIN',
    4: 'NOTIMP', 5: 'REFUSED',
  };

  /* ---------------------------------------------------------------
   * Encoder
   * ------------------------------------------------------------- */
  function randomId() {
    const buf = new Uint16Array(1);
    crypto.getRandomValues(buf);
    return buf[0];
  }

  /** ASCII labels only, after punycode conversion. Returns array of byte arrays. */
  function encodeName(name) {
    const clean = name.replace(/\.$/, '');
    if (!clean) return [new Uint8Array([0])];
    const labels = clean.split('.');
    const parts = [];
    for (const label of labels) {
      if (!label) throw new Error('EMPTY_LABEL');
      const bytes = new TextEncoder().encode(label);
      if (bytes.length > 63) throw new Error('LABEL_TOO_LONG');
      parts.push(new Uint8Array([bytes.length]), bytes);
    }
    parts.push(new Uint8Array([0]));
    return parts;
  }

  function concatBytes(chunks) {
    let total = 0;
    for (const c of chunks) total += c.length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) { out.set(c, pos); pos += c.length; }
    return out;
  }

  function u16(value) {
    return new Uint8Array([(value >> 8) & 0xff, value & 0xff]);
  }

  function buildQuery(name, typeName) {
    const type = TYPES[typeName] || 1;
    const id = randomId();
    const header = new Uint8Array(12);
    const hv = new DataView(header.buffer);
    hv.setUint16(0, id);      // ID
    hv.setUint16(2, 0x0100);  // RD = 1
    hv.setUint16(4, 1);       // QDCOUNT
    // ANCOUNT, NSCOUNT, ARCOUNT stay 0
    const question = concatBytes([...encodeName(name), u16(type), u16(1)]);
    return { message: concatBytes([header, question]), id };
  }

  /* ---------------------------------------------------------------
   * Base64url helpers
   * ------------------------------------------------------------- */
  function bytesToBase64Url(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /* ---------------------------------------------------------------
   * Decoder
   * ------------------------------------------------------------- */
  function readName(view, offset) {
    const labels = [];
    let pos = offset;
    let jumped = false;
    let nextOffset = offset;
    let guard = 0;

    while (true) {
      if (guard++ > 128) throw new Error('NAME_LOOP');
      if (pos >= view.byteLength) throw new Error('NAME_OUT_OF_RANGE');
      const len = view.getUint8(pos);
      if ((len & 0xc0) === 0xc0) {
        if (pos + 1 >= view.byteLength) throw new Error('POINTER_OUT_OF_RANGE');
        const pointer = ((len & 0x3f) << 8) | view.getUint8(pos + 1);
        if (!jumped) nextOffset = pos + 2;
        jumped = true;
        pos = pointer;
        continue;
      }
      if (len === 0) {
        if (!jumped) nextOffset = pos + 1;
        break;
      }
      if (pos + 1 + len > view.byteLength) throw new Error('LABEL_OUT_OF_RANGE');
      const labelBytes = new Uint8Array(view.buffer, view.byteOffset + pos + 1, len);
      labels.push(new TextDecoder().decode(labelBytes));
      pos += 1 + len;
    }
    return { name: labels.join('.'), offset: nextOffset };
  }

  function formatIPv4(bytes) {
    return Array.from(bytes).join('.');
  }

  function formatIPv6(bytes) {
    const groups = [];
    for (let i = 0; i < 16; i += 2) groups.push(((bytes[i] << 8) | bytes[i + 1]).toString(16));
    // Compress the longest run of zero groups.
    let bestStart = -1, bestLen = 0, start = -1, len = 0;
    groups.forEach((g, i) => {
      if (g === '0') {
        if (start === -1) start = i;
        len = i - start + 1;
        if (len > bestLen) { bestLen = len; bestStart = start; }
      } else { start = -1; len = 0; }
    });
    if (bestLen > 1) {
      const head = groups.slice(0, bestStart).join(':');
      const tail = groups.slice(bestStart + bestLen).join(':');
      return `${head}::${tail}`;
    }
    return groups.join(':');
  }

  function readRdata(view, rdataStart, rdlength, type) {
    const end = rdataStart + rdlength;
    switch (type) {
      case TYPES.A: {
        if (rdlength !== 4) return '?';
        return formatIPv4(new Uint8Array(view.buffer, view.byteOffset + rdataStart, 4));
      }
      case TYPES.AAAA: {
        if (rdlength !== 16) return '?';
        return formatIPv6(new Uint8Array(view.buffer, view.byteOffset + rdataStart, 16));
      }
      case TYPES.CNAME:
      case TYPES.NS: {
        return readName(view, rdataStart).name;
      }
      case TYPES.MX: {
        const pref = view.getUint16(rdataStart);
        const host = readName(view, rdataStart + 2).name;
        return `${pref} ${host}`;
      }
      case TYPES.TXT: {
        const parts = [];
        let pos = rdataStart;
        while (pos < end) {
          const len = view.getUint8(pos);
          pos += 1;
          if (pos + len > end) break;
          const slice = new Uint8Array(view.buffer, view.byteOffset + pos, len);
          parts.push(new TextDecoder().decode(slice));
          pos += len;
        }
        return parts.map((p) => `"${p}"`).join(' ');
      }
      case TYPES.SOA: {
        const mname = readName(view, rdataStart);
        const rname = readName(view, mname.offset);
        const p = rname.offset;
        if (p + 20 > end) return '?';
        const nums = [];
        for (let i = 0; i < 5; i++) nums.push(view.getUint32(p + i * 4));
        return `${mname.name} ${rname.name} ${nums.join(' ')}`;
      }
      default: {
        const bytes = new Uint8Array(view.buffer, view.byteOffset + rdataStart, rdlength);
        return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
      }
    }
  }

  function parseMessage(buffer) {
    const view = new DataView(buffer);
    if (view.byteLength < 12) throw new Error('SHORT_MESSAGE');
    const header = {
      id: view.getUint16(0),
      qr: (view.getUint8(2) & 0x80) >> 7,
      opcode: (view.getUint8(2) & 0x78) >> 3,
      aa: (view.getUint8(2) & 0x04) >> 2,
      tc: (view.getUint8(2) & 0x02) >> 1,
      rd: view.getUint8(2) & 0x01,
      ra: (view.getUint8(3) & 0x80) >> 7,
      rcode: view.getUint8(3) & 0x0f,
      qdcount: view.getUint16(4),
      ancount: view.getUint16(6),
      nscount: view.getUint16(8),
      arcount: view.getUint16(10),
    };

    let offset = 12;
    const questions = [];
    for (let i = 0; i < header.qdcount; i++) {
      const q = readName(view, offset);
      const qtype = view.getUint16(q.offset);
      const qclass = view.getUint16(q.offset + 2);
      questions.push({ name: q.name, type: qtype, class: qclass });
      offset = q.offset + 4;
    }

    function readSection(count) {
      const out = [];
      for (let i = 0; i < count; i++) {
        const rr = readName(view, offset);
        if (rr.offset + 10 > view.byteLength) throw new Error('RR_OUT_OF_RANGE');
        const type = view.getUint16(rr.offset);
        const cls = view.getUint16(rr.offset + 2);
        const ttl = view.getUint32(rr.offset + 4);
        const rdlength = view.getUint16(rr.offset + 8);
        const rdataStart = rr.offset + 10;
        if (rdataStart + rdlength > view.byteLength) throw new Error('RDATA_OUT_OF_RANGE');
        out.push({
          name: rr.name,
          type,
          typeName: TYPE_NAMES[type] || `TYPE${type}`,
          class: CLASS_NAMES[cls] || `CLASS${cls}`,
          ttl,
          value: readRdata(view, rdataStart, rdlength, type),
        });
        offset = rdataStart + rdlength;
      }
      return out;
    }

    const answers = readSection(header.ancount);
    const authority = readSection(header.nscount);
    const additional = readSection(header.arcount);

    return { header, questions, answers, authority, additional };
  }

  /* ---------------------------------------------------------------
   * Pixel helpers
   * ------------------------------------------------------------- */
  function hexDump(buffer) {
    const bytes = new Uint8Array(buffer);
    const lines = [];
    for (let i = 0; i < bytes.length; i += 16) {
      const slice = Array.from(bytes.subarray(i, i + 16));
      const hex = slice.map((b) => b.toString(16).padStart(2, '0')).join(' ');
      const ascii = slice.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
      lines.push(`${i.toString(16).padStart(4, '0')}  ${hex.padEnd(47, ' ')}  ${ascii}`);
    }
    return lines.join('\n');
  }

  function normaliseDomain(raw) {
    let value = String(raw || '').trim();
    if (!value) throw new Error('EMPTY_DOMAIN');
    value = value.replace(/^[a-z]+:\/\//i, '');       // drop scheme
    value = value.split('/')[0].split('?')[0].split('#')[0];
    value = value.split('@').pop();                    // drop userinfo
    value = value.replace(/:\d+$/, '');                // drop port
    value = value.replace(/\.$/, '');
    if (!value) throw new Error('EMPTY_DOMAIN');
    // Convert internationalised names to punycode with the URL parser.
    try {
      const host = new URL(`http://${value}`).hostname;
      if (host) value = host;
    } catch { /* keep the raw value */ }
    if (!/^[a-z0-9.-]+$/i.test(value)) throw new Error('BAD_CHARS');
    if (value.length > 253) throw new Error('TOO_LONG');
    if (!value.includes('.')) throw new Error('NO_DOT');
    return value;
  }

  /* ---------------------------------------------------------------
   * DOM
   * ------------------------------------------------------------- */
  const form = document.getElementById('dns-form');
  if (!form) return;

  const $ = (id) => document.getElementById(id);
  const domainInput = $('domain');
  const rtypeSelect = $('rtype');
  const resolveBtn = $('resolve-btn');
  const statusEl = $('status');
  const resultsEl = $('results');
  const metaEl = $('result-meta');
  const answerList = $('answer-list');
  const rawDetails = $('raw-details');
  const rawOutput = $('raw-output');
  const errorBox = $('error-box');
  const errorMain = $('error-main');
  const errorCauses = $('error-causes');
  const endpointNote = $('endpoint-note');
  const showRaw = $('show-raw');

  /* ---- Theme ---- */
  const themeBtn = $('theme-toggle');
  const THEME_KEY = 'doh-gateway-theme';
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    if (themeBtn) themeBtn.setAttribute('aria-pressed', theme === 'light' ? 'true' : 'false');
  }
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') applyTheme(saved);
  } catch { /* storage blocked */ }
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
    });
  }

  /* ---- Repo links ---- */
  document.querySelectorAll('#repo-link-hero, #repo-link-footer').forEach((a) => {
    a.href = REPO_URL;
  });
  const workflowLink = $('workflow-link');
  if (workflowLink) workflowLink.href = `${REPO_URL}/actions/workflows/deploy.yml`;
  const deployBtn = $('deploy-btn');
  if (deployBtn) {
    deployBtn.href = `https://deploy.workers.cloudflare.com/?url=${encodeURIComponent(REPO_URL)}`;
  }

  /* ---- Transport switch ---- */
  function currentMode() {
    const checked = form.querySelector('input[name="mode"]:checked');
    return checked ? checked.value : 'POST';
  }
  function syncEndpointNote() {
    if (!endpointNote) return;
    endpointNote.textContent = currentMode() === 'POST'
      ? 'POST /dns-query  ·  Content-Type: application/dns-message'
      : 'GET /dns-query?dns=<base64url>';
  }
  form.querySelectorAll('input[name="mode"]').forEach((el) => {
    el.addEventListener('change', syncEndpointNote);
  });
  syncEndpointNote();

  if (showRaw) {
    showRaw.addEventListener('change', () => {
      rawDetails.open = showRaw.checked;
    });
  }

  /* ---- Rendering ---- */
  function setStatus(text, busy) {
    statusEl.textContent = text || '';
    statusEl.classList.toggle('is-busy', Boolean(busy));
  }

  function clearOutput() {
    resultsEl.hidden = true;
    errorBox.hidden = true;
    metaEl.textContent = '';
    answerList.textContent = '';
    rawOutput.textContent = '';
  }

  function addMeta(label, value) {
    const div = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value;
    div.append(dt, dd);
    metaEl.append(div);
  }

  function addAnswer(record) {
    const li = document.createElement('li');
    li.className = 'answer';

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = record.typeName;

    const value = document.createElement('span');
    value.className = 'value';
    value.dir = 'ltr';
    value.textContent = record.value;

    const sub = document.createElement('span');
    sub.className = 'sub';
    sub.dir = 'ltr';
    sub.textContent = `${record.name} · TTL ${record.ttl}s · ${record.class}`;

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'copy';
    copy.textContent = 'copy';
    copy.setAttribute('aria-label', `کپی مقدار ${record.value}`);
    copy.addEventListener('click', async () => {
      const ok = await copyText(record.value);
      copy.textContent = ok ? 'copied' : 'failed';
      copy.classList.toggle('is-done', ok);
      window.setTimeout(() => {
        copy.textContent = 'copy';
        copy.classList.remove('is-done');
      }, 1400);
    });

    li.append(badge, value, copy, sub);
    answerList.append(li);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch { /* fall through */ }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function showError(mainText, causes) {
    errorMain.textContent = mainText;
    errorCauses.textContent = '';
    for (const cause of causes) {
      const li = document.createElement('li');
      li.textContent = cause;
      errorCauses.append(li);
    }
    errorBox.hidden = false;
  }

  /* ---- Query flow ---- */
  let busy = false;

  async function runQuery(event) {
    event.preventDefault();
    if (busy) return;

    clearOutput();

    let domain;
    try {
      domain = normaliseDomain(domainInput.value);
      domainInput.removeAttribute('aria-invalid');
      domainInput.value = domain;
    } catch (err) {
      domainInput.setAttribute('aria-invalid', 'true');
      const map = {
        EMPTY_DOMAIN: 'نام دامنه خالی است. یک دامنه بنویسید، مثل twitter.com.',
        BAD_CHARS: 'نام دامنه کاراکتر غیرمجاز دارد. فقط حرف، رقم، نقطه و خط تیره مجاز است.',
        TOO_LONG: 'نام دامنه بیش از ۲۵۳ کاراکتر است.',
        NO_DOT: 'نام دامنه باید حداقل یک نقطه داشته باشد، مثل example.com.',
      };
      setStatus('');
      showError(map[err.message] || 'نام دامنه معتبر نیست.', ['مثال درست: twitter.com']);
      domainInput.focus();
      return;
    }

    const typeName = rtypeSelect.value;
    const mode = currentMode();

    busy = true;
    resolveBtn.disabled = true;
    resolveBtn.textContent = 'Resolving…';
    setStatus(`در حال پرسش از ${ENDPOINT} …`, true);

    const started = performance.now();
    let responseBuffer = null;

    try {
      const { message } = buildQuery(domain, typeName);

      let response;
      if (mode === 'POST') {
        response = await fetch(ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/dns-message',
            Accept: 'application/dns-message',
          },
          body: message,
          cache: 'no-store',
        });
      } else {
        const url = `${ENDPOINT}?dns=${bytesToBase64Url(message)}`;
        response = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/dns-message' },
          cache: 'no-store',
        });
      }

      const elapsed = Math.round(performance.now() - started);

      if (!response.ok) {
        let detail = '';
        const contentType = response.headers.get('Content-Type') || '';
        try {
          if (contentType.includes('application/json')) {
            const payload = await response.json();
            detail = payload.message || payload.error || '';
          } else {
            detail = await response.text();
          }
        } catch { /* ignore */ }
        setStatus('');
        showError(
          `سرور با کد ${response.status} پاسخ داد.`,
          [
            detail ? `پیام سرور: ${detail}` : 'سرور پیام خطا نفرستاد.',
            'اگر کد ۴۲۹ است، Cloudflare درخواست‌ها را محدود کرده است. چند لحظه بعد دوباره تلاش کنید.',
            'اگر کد ۴۰۵ یا ۴۰۴ است، مسیر /dns-query روی این Worker فعال نیست.',
          ],
        );
        return;
      }

      responseBuffer = await response.arrayBuffer();
      const parsed = parseMessage(responseBuffer);

      const answers = parsed.answers;
      const rcode = parsed.header.rcode;

      addMeta('زمان رفت و برگشت', `${elapsed} ms`);
      addMeta('RCODE', `${RCODE_NAMES[rcode] || rcode}`);
      addMeta('پاسخ‌ها', String(parsed.header.ancount));
      addMeta('روش', mode);
      addMeta('حجم', `${responseBuffer.byteLength} B`);
      if (parsed.header.tc) addMeta('برش', 'TC=1');

      if (answers.length > 0) {
        answers.forEach(addAnswer);
        setStatus(`پاسخ از DoH دریافت شد — ${answers.length} رکورد ${typeName}، ${elapsed} میلی‌ثانیه.`, false);
      } else {
        const causes = [
          `پاسخ از DoH رسید اما هیچ رکورد ${typeName} نداشت (RCODE: ${RCODE_NAMES[rcode] || rcode}).`,
          'این دامنه در DNS محلی شما مسدود است — اما از طریق DoH پاسخ گرفتیم.',
          'اگر RCODE برابر NXDOMAIN است، دامنه واقعاً وجود ندارد یا نوع رکورد را اشتباه انتخاب کرده‌اید.',
          'برای دامنه‌ای که IP نسخه ۴ ندارد، نوع AAAA یا CNAME را امتحان کنید.',
        ];
        showError('رکوردی برای نمایش نیست.', causes);
        setStatus(`پاسخ رسید — بدون رکورد ${typeName}، ${elapsed} میلی‌ثانیه.`, false);
      }

      if (parsed.authority.length) {
        const ns = parsed.authority.filter((r) => r.typeName === 'SOA' || r.typeName === 'NS');
        if (ns.length) addMeta('authority', ns[0].typeName);
      }

      rawOutput.textContent = hexDump(responseBuffer);
      resultsEl.hidden = false;
      if (showRaw && showRaw.checked) rawDetails.open = true;

      if (answers.length > 0) {
        errorBox.hidden = true;
      }
    } catch (err) {
      setStatus('');
      const friendly = err && err.message;
      let causes;
      if (friendly === 'SHORT_MESSAGE' || friendly === 'RDATA_OUT_OF_RANGE' || friendly === 'RR_OUT_OF_RANGE') {
        causes = [
          'پاسخ سرور یک پیام DNS معتبر نبود.',
          'شاید یک صفحه خطای HTML برگشت. تب Network را در ابزار توسعه‌گر مرورگر ببینید.',
        ];
      } else {
        causes = [
          'اتصال شبکه قطع است یا این Worker بالا نیست.',
          'درخواست به دلیل CORS رد شد. هدرهای Worker را بررسی کنید.',
          'اگر از فایل محلی (file://) باز کرده‌اید، پنل کار نمی‌کند. آدرس Worker را باز کنید.',
          'این دامنه در DNS محلی شما مسدود است — اما اگر DoH جواب داد، DNS شما مشکل دارد نه سرور.',
        ];
      }
      const message = friendly && /^[A-Z_]+$/.test(friendly)
        ? 'پاسخ DNS را نتوانستیم بخوانیم.'
        : `خطای شبکه یا امنیتی: ${friendly || 'نامشخص'}`;
      showError(message, causes);
      responseBuffer = null;
    } finally {
      busy = false;
      resolveBtn.disabled = false;
      resolveBtn.textContent = 'Resolve';
    }
  }

  form.addEventListener('submit', runQuery);

  // Allow Enter in the select without breaking the form.
  rtypeSelect.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      form.requestSubmit();
    }
  });
})();
