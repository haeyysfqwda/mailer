// Branding and the fixed text blocks of the email. Edit these to match your own policies.
// Hosting dashboards (Render, etc.) keep quotes and spaces you type, and people often leave off the "#".
// This cleans the value up and falls back to the default if it is not a valid hex color.
function color(value, fallback) {
  const v = String(value || '').trim().replace(/^["']+|["']+$/g, '').trim();
  const hex = v.replace(/^#/, '');
  if (/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return '#' + hex;
  if (v) console.warn(`Ignoring invalid brand color "${value}". Use a hex code like #7c4dff.`);
  return fallback;
}

module.exports = {
  brandName: process.env.BRAND_NAME || 'Your Brand',
  accent: color(process.env.BRAND_COLOR, '#7c4dff'),
  accentLight: color(process.env.BRAND_ACCENT_LIGHT, '#b9a4ff'),
  logoUrl: process.env.BRAND_LOGO_URL || '',
  supportEmail: process.env.SUPPORT_EMAIL || '',
  supportPhone: process.env.SUPPORT_PHONE || '',

  prohibited: [
    'Alcohol',
    'Audio recorders',
    'Bags and backpacks',
    'Balloons',
    'Bottles and glass containers',
    'Cameras and video recorders',
    'Coins',
    'Dangerous or flammable goods',
    'Firecrackers and weapons',
    'Helmets',
    'Laptops',
    'Laser lights and pointers',
    'Lighters and matchboxes',
    'Metal containers',
    'Musical instruments',
    'Outside food',
    'Pens and pencils',
    'Posters and banners',
    'Radios',
    'Sharp objects such as knives',
    'Sprays',
    'Sporting balls',
    'Tobacco products',
    'Umbrellas',
    'Whistles, horns and loud hailers',
    'Wooden sticks',
  ],

  terms: [
    'Carry a valid photo ID. Entry is through the QR code available in your account.',
    'Each ticket admits one person and is non-transferable. It may not be resold or used for any commercial or promotional purpose without written permission from the organiser.',
    'The ticket is valid only for the stand, seat, date and time shown on it. Once you exit the venue, the ticket is no longer valid for re-entry.',
    'Present your ticket whenever the organiser asks for it.',
    'The organiser may carry out security checks at any time and may confiscate prohibited items without any obligation to return or compensate you for them.',
    'Items on the prohibited list are not allowed inside the venue.',
    'Abusive, discriminatory or threatening language or behaviour will not be tolerated and can lead to ejection from the venue and further action.',
    'Entering the field of play or throwing objects is strictly prohibited.',
    'By attending, you consent to being filmed and recorded as part of the event.',
    'Selling or offering any product or service inside the venue is prohibited, as is any form of ambush marketing.',
    'Refunds are issued only if the event is cancelled before it begins. The organiser has no obligation to reschedule.',
    'The organiser is not liable for any delay, change or loss caused by circumstances beyond its reasonable control.',
    'Entry is also subject to the ground regulations of the venue.',
    'Your data is used for booking-related communications and updates.',
  ],
};
