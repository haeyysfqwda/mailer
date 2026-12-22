const form = document.getElementById('ticket-form');
const statusEl = document.getElementById('status');
const frame = document.getElementById('preview-frame');
const emptyMsg = document.getElementById('preview-empty');
const previewBtn = document.getElementById('preview-btn');
const sendBtn = document.getElementById('send-btn');

// Keep "number of tickets" in step with the seats typed, until the user edits it themselves.
let countEdited = false;
form.elements.ticketCount.addEventListener('input', () => (countEdited = true));
form.elements.seatNumbers.addEventListener('input', (e) => {
  if (countEdited) return;
  const seats = e.target.value.split(',').map((s) => s.trim()).filter(Boolean).length;
  if (seats > 0) form.elements.ticketCount.value = seats;
});

function setStatus(kind, messages) {
  statusEl.className = kind;
  statusEl.innerHTML = '';
  const list = Array.isArray(messages) ? messages : [messages];
  if (list.length === 1) {
    statusEl.textContent = list[0];
    return;
  }
  const ul = document.createElement('ul');
  list.forEach((m) => {
    const li = document.createElement('li');
    li.textContent = m;
    ul.appendChild(li);
  });
  statusEl.appendChild(ul);
}

const imageInput = document.getElementById('bottom-image');
const MAX_IMAGE_BYTES = 1024 * 1024;

// Reads the chosen PNG as a base64 string (no "data:" prefix). Empty string if none chosen.
function readImage() {
  const file = imageInput.files[0];
  if (!file) return Promise.resolve('');
  if (file.type !== 'image/png') return Promise.reject(new Error('Bottom image must be a PNG file.'));
  if (file.size > MAX_IMAGE_BYTES) return Promise.reject(new Error('Bottom image is too large. Keep it under 1 MB.'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.readAsDataURL(file);
  });
}

async function collect() {
  const data = Object.fromEntries(new FormData(form));
  delete data.accessKey;
  delete data.bottomImageFile;
  data.attachImage = form.elements.attachImage.checked;
  data.showQrBlock = form.elements.showQrBlock.checked;
  data.qrLocked = form.elements.qrLocked.checked;
  data.bottomImage = await readImage();
  return data;
}

async function post(url, body, headers = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(JSON.stringify(json.errors || ['Something went wrong.']));
  return json;
}

function errorsFrom(err) {
  try {
    const parsed = JSON.parse(err.message);
    if (Array.isArray(parsed)) return parsed;
  } catch (_) { /* not JSON */ }
  return [err.message];
}

async function showPreview() {
  const { html } = await post('/api/preview', await collect());
  frame.srcdoc = html;
  frame.style.display = 'block';
  emptyMsg.style.display = 'none';
}

previewBtn.addEventListener('click', async () => {
  setStatus('', 'Building preview...');
  previewBtn.disabled = true;
  try {
    await showPreview();
    setStatus('ok', 'Preview updated.');
  } catch (err) {
    setStatus('error', errorsFrom(err));
  } finally {
    previewBtn.disabled = false;
  }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = form.elements.accessKey.value;
  if (!key) {
    setStatus('error', 'Enter the access key to send.');
    return;
  }
  setStatus('', 'Sending...');
  sendBtn.disabled = true;
  try {
    const result = await post('/api/send', await collect(), { 'x-admin-key': key });
    await showPreview();
    setStatus('ok', `Sent to ${form.elements.receiverEmail.value}. Booking reference ${result.bookingRef}.`);
  } catch (err) {
    setStatus('error', errorsFrom(err));
  } finally {
    sendBtn.disabled = false;
  }
});

