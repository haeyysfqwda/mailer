require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('./config');

const app = express();
app.use(express.json({ limit: '3mb' })); // room for a base64 PNG up to MAX_IMAGE_BYTES
app.use(express.static(path.join(__dirname, 'public')));

const template = fs.readFileSync(path.join(__dirname, 'templates', 'ticket.html'), 'utf8');

/* ---------- helpers ---------- */

// Escape anything that goes into HTML so a stray < or " can't break the email.
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Single pass: {{key}} is escaped, {{{key}}} is trusted HTML built below.
// One pass means a value containing "{{x}}" is never expanded a second time.
function render(tpl, vars) {
  return tpl.replace(/\{\{\{(\w+)\}\}\}|\{\{(\w+)\}\}/g, (_, raw, safe) =>
    raw ? String(vars[raw] ?? '') : esc(vars[safe])
  );
}

const clean = (v, max) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);

const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 chars, no look-alikes
const makeRef = () => Array.from(crypto.randomBytes(6), (b) => REF_CHARS[b % 32]).join('');

function fmtTime(t) {
  const [h, m] = t.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

function keyOk(provided) {
  const a = Buffer.from(String(provided || ''));
  const b = Buffer.from(process.env.ADMIN_KEY || '');
  return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ---------- bottom image ---------- */

const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MB keeps the whole email under Brevo's size limit
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Takes the base64 string sent by the form, returns { b64 } or { error }.
function checkImage(raw) {
  const b64 = String(raw || '').replace(/^data:image\/png;base64,/, '').replace(/\s+/g, '');
  if (!b64) return { b64: '' };
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { error: 'Bottom image could not be read. Upload a PNG file.' };
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < PNG_MAGIC.length || !buf.subarray(0, 8).equals(PNG_MAGIC))
    return { error: 'Bottom image must be a PNG file.' };
  if (buf.length > MAX_IMAGE_BYTES)
    return { error: `Bottom image is too large. Keep it under ${MAX_IMAGE_BYTES / 1024 / 1024} MB.` };
  return { b64 };
}

/* ---------- validation ---------- */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(body) {
  const d = {
    customerName: clean(body.customerName, 80),
    receiverEmail: clean(body.receiverEmail, 120),
    eventName: clean(body.eventName, 150),
    eventImageUrl: clean(body.eventImageUrl, 500),
    qrImageUrl: clean(body.qrImageUrl, 500),
    venueName: clean(body.venueName, 120),
    venueAddress: clean(body.venueAddress, 250),
    ticketCount: parseInt(body.ticketCount, 10),
    standName: clean(body.standName, 100),
    seatNumbers: clean(body.seatNumbers, 200),
    date: clean(body.date, 10),
    startTime: clean(body.startTime, 5),
    endTime: clean(body.endTime, 5),
    amountPaid: clean(body.amountPaid, 30),
    bookingRef: clean(body.bookingRef, 12).toUpperCase(),
    qrLocked: !(body.qrLocked === false || body.qrLocked === 'false'),
    showQrBlock: !(body.showQrBlock === false || body.showQrBlock === 'false'),
    attachImage: body.attachImage === true || body.attachImage === 'true',
  };

  const errors = [];
  const img = checkImage(body.bottomImage);
  if (img.error) errors.push(img.error);
  d.bottomImage = img.b64 || '';
  const required = {
    customerName: 'Customer name',
    receiverEmail: 'Receiver email',
    eventName: 'Event name',
    eventImageUrl: 'Event image link',
    venueName: 'Venue name',
    venueAddress: 'Venue address',
    seatNumbers: 'Seat numbers',
    date: 'Date',
    startTime: 'Start time',
  };
  for (const [k, label] of Object.entries(required)) if (!d[k]) errors.push(`${label} is required.`);

  if (d.receiverEmail && !EMAIL_RE.test(d.receiverEmail)) errors.push('Receiver email is not a valid address.');
  if (d.eventImageUrl && !/^https:\/\/[^\s"'<>]+$/i.test(d.eventImageUrl))
    errors.push('Event image must be a public https:// link (email apps block local files).');
  if (d.qrImageUrl && !/^https:\/\/[^\s"'<>]+$/i.test(d.qrImageUrl))
    errors.push('QR block image must be a public https:// link, or left blank.');
  if (!Number.isInteger(d.ticketCount) || d.ticketCount < 1 || d.ticketCount > 50)
    errors.push('Number of tickets must be between 1 and 50.');
  if (d.date && (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || isNaN(new Date(`${d.date}T00:00:00`))))
    errors.push('Date is not valid.');
  if (d.startTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.startTime)) errors.push('Start time is not valid.');
  if (d.endTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.endTime)) errors.push('End time is not valid.');
  if (d.bookingRef && !/^[A-Z0-9]{4,12}$/.test(d.bookingRef))
    errors.push('Booking reference must be 4–12 letters or digits, or left blank.');

  if (!d.bookingRef) d.bookingRef = makeRef();
  return { d, errors };
}

/* ---------- email building ---------- */

function renderEmail(d) {
  const dateText = new Date(`${d.date}T00:00:00`).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeText = d.endTime ? `${fmtTime(d.startTime)} - ${fmtTime(d.endTime)}` : fmtTime(d.startTime);

  const brandMark = config.logoUrl
    ? `<img src="${esc(config.logoUrl)}" alt="${esc(config.brandName)}" height="32" style="display:block;border:0;height:32px;width:auto;">`
    : esc(config.brandName);

  const standRow = d.standName
    ? `<tr><td style="padding:12px 16px;border-top:1px solid #2e2e33;font-size:15px;font-weight:bold;color:#ffffff;">${esc(d.standName)}</td></tr>`
    : '';

  const paidBlock = d.amountPaid
    ? `<tr><td style="padding:12px 16px 16px 16px;border-top:1px solid #2e2e33;"><div style="font-size:12px;color:#9a9aa2;">Paid</div><div style="font-size:16px;font-weight:bold;color:#ffffff;margin-top:6px;">${esc(d.amountPaid)}</div></td></tr>`
    : '';

  const cell = (item) =>
    `<td width="50%" valign="top" style="padding:6px 8px 6px 0;font-size:14px;line-height:19px;color:#e8e8ea;"><span style="color:#e5484d;">&#8856;</span>&nbsp; ${esc(item)}</td>`;
  let prohibitedRows = '';
  for (let i = 0; i < config.prohibited.length; i += 2) {
    const right = config.prohibited[i + 1];
    prohibitedRows += `<tr>${cell(config.prohibited[i])}${right ? cell(right) : '<td width="50%"></td>'}</tr>`;
  }

  const termsList = config.terms.map((t) => `<li style="margin-bottom:6px;">${esc(t)}</li>`).join('');

  const link = 'style="color:#b9a4ff;text-decoration:none;"';
  const contacts = [];
  if (config.supportEmail) contacts.push(`mail us at <a href="mailto:${esc(config.supportEmail)}" ${link}>${esc(config.supportEmail)}</a>`);
  if (config.supportPhone) contacts.push(`call <a href="tel:${esc(config.supportPhone)}" ${link}>${esc(config.supportPhone)}</a>`);
  const helpLine = contacts.length
    ? `${contacts.join(' or ')} with the booking reference ${esc(d.bookingRef)} and we'll help you out.`
    : `Reply to this email with the booking reference ${esc(d.bookingRef)} and we'll help you out.`;

  const directionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.venueName} ${d.venueAddress}`)}`;

  // Sits below the whole card, outside the template's content blocks.
  const bottomImageBlock = d.bottomImage
    ? `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin-top:16px;"><tr><td><img src="data:image/png;base64,${d.bottomImage}" width="600" alt="" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:12px;"></td></tr></table>`
    : '';

  // Optional image inside the "Entry will be through the QR code" box.
  const qrImageBlock = d.qrImageUrl
    ? `<div style="margin-top:14px;"><img src="${esc(d.qrImageUrl)}" width="220" alt="" style="display:block;width:220px;max-width:100%;height:auto;border:0;border-radius:6px;"></div>`
    : '';

  // Shown only while the QR code is still locked.
  const qrLockedLine = d.qrLocked
    ? `<div style="margin-top:14px;">QR Code Will Be Visible 4 Hrs Before The Event</div>`
    : '';

  // The whole "Entry will be through the QR code" box. Left out completely when showQrBlock is false.
  const qrBlock = d.showQrBlock
    ? `<!-- Entry info box -->
<tr><td style="padding:8px 20px 16px 20px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="background:#26233a;border-left:4px solid ${esc(config.accent)};border-radius:4px;padding:16px;font-size:14px;line-height:22px;color:#b4b4bc;">
      Entry will be through the QR code.${qrImageBlock}
${qrLockedLine}
    </td>
  </tr></table>
</td></tr>
`
    : '';

  return render(template, {
    qrBlock,
    bottomImageBlock,
    accent: config.accent,
    accentLight: config.accentLight,
    brandMark,
    bookingRef: d.bookingRef,
    customerName: d.customerName,
    eventName: d.eventName,
    eventImageUrl: d.eventImageUrl,
    venueName: d.venueName,
    venueAddress: d.venueAddress,
    seatNumbers: d.seatNumbers,
    ticketLabel: `${d.ticketCount} ${d.ticketCount === 1 ? 'Ticket' : 'Tickets'}`,
    dateText,
    timeText,
    directionsUrl,
    standRow,
    paidBlock,
    prohibitedRows,
    termsList,
    helpLine,
  });
}

/* ---------- routes ---------- */

app.post('/api/preview', (req, res) => {
  const { d, errors } = validate(req.body || {});
  if (errors.length) return res.status(400).json({ errors });
  res.json({ html: renderEmail(d) });
});

app.post('/api/send', async (req, res) => {
  if (!keyOk(req.get('x-admin-key'))) return res.status(401).json({ errors: ['Access key is wrong.'] });
  if (!process.env.BREVO_API_KEY || !process.env.SENDER_EMAIL)
    return res.status(500).json({ errors: ['Server is missing BREVO_API_KEY or SENDER_EMAIL.'] });

  const { d, errors } = validate(req.body || {});
  if (errors.length) return res.status(400).json({ errors });

  try {
    const brevo = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(30000),
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': process.env.BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: { name: process.env.SENDER_NAME || config.brandName, email: process.env.SENDER_EMAIL },
        to: [{ email: d.receiverEmail, name: d.customerName }],
        subject: `Booking confirmed: ${d.eventName}`,
        htmlContent: renderEmail(d),
        // Gmail won't show base64 images inside the email body, so the PNG can also go along as a normal attachment.
        ...(d.bottomImage && d.attachImage ? { attachment: [{ name: 'ticket-image.png', content: d.bottomImage }] } : {}),
      }),
    });

    const result = await brevo.json().catch(() => ({}));
    if (!brevo.ok) {
      return res.status(502).json({ errors: [`Brevo rejected the email: ${result.message || brevo.status}`] });
    }
    res.json({ ok: true, messageId: result.messageId, bookingRef: d.bookingRef });
  } catch (err) {
    // Node's fetch hides the real reason in err.cause (ENOTFOUND, ETIMEDOUT, ECONNRESET...).
    const why = err.cause ? `${err.cause.code || ''} ${err.cause.message || ''}`.trim() : '';
    console.error('Brevo request failed:', err);
    res.status(502).json({ errors: [`Could not reach Brevo: ${err.message}${why ? ` (${why})` : ''}`] });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Ticket mailer running at http://localhost:${port}`));
