# Ticket mailer

A form fills an email template with the booking details and the backend sends it through the Brevo API.

## Setup

1. Install Node 18 or newer, then run `npm install`.
2. Copy `.env.example` to `.env` and fill in your Brevo API key, a verified sender address, your brand name, colors and links.
3. Run `npm start` and open http://localhost:3000.

## Files

- `server.js` validates the form, fills `templates/ticket.html`, and calls Brevo's `/v3/smtp/email`.
- `config.js` holds the brand settings, the prohibited-items list and the terms text. Edit these to match your own policies.
- `public/` is the form (plain HTML, CSS and JS) with a live preview.

## Bottom image

On the form, choose a PNG (up to 1 MB) under "Bottom image". It is added at the very bottom of the email, below the whole card. It is embedded as base64, not linked. Gmail hides embedded images in the email body, so keep "Also attach the PNG" ticked and the file arrives as an attachment. Brevo's transactional API has no support for inline (CID) images.

## Notes

- The event image must be a public https link. Email apps block local files and most inline images.
- Sending needs the `ADMIN_KEY` from `.env`, so strangers can't use your Brevo account through this page.
- Send a test to your own address first and check it in Gmail and on your phone.
