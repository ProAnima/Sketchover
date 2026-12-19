// «Лицензии третьих сторон» (ProAnima Brand, about-third): окно с текстом списка, который
// scripts/third-party.mjs собирает при сборке. Текст отдаёт Rust-сторона: CSP окна не пускает fetch.
import { t, isRtl } from '../i18n/index.js';
import { api } from './api.js';
import { showError } from './toast.js';

let dialog = null;
let opening = false;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// Клавиши холста молчат, пока окно открыто; Esc, Tab и прокрутка работают как обычно.
function onKey(e) {
  e.stopImmediatePropagation();
}

export async function openLicences() {
  if (dialog || opening) return;
  opening = true;
  let text;
  try {
    text = await api.licences();
  } catch (code) {
    showError(code === 'about.licences_missing' ? t(code) : String(code));
    return;
  } finally {
    opening = false;
  }
  dialog = el('dialog', 'dialog licences');
  dialog.dir = isRtl() ? 'rtl' : 'ltr';
  const title = el('h3', null, t('about.licences'));
  title.id = 'licences-title';
  dialog.setAttribute('aria-labelledby', title.id);
  // Тексты лицензий на английском: слева направо при любом языке интерфейса.
  const body = el('pre', 'licences-text', text);
  body.dir = 'ltr';
  body.tabIndex = 0;
  const actions = el('div', 'card-actions');
  const close = el('button', 'secondary', t('action.close'));
  close.addEventListener('click', closeLicences);
  actions.append(close);
  dialog.append(title, body, actions);
  dialog.addEventListener('close', closeLicences);
  document.body.append(dialog);
  addEventListener('keydown', onKey, true);
  dialog.showModal();
  body.focus();
}

export function closeLicences() {
  if (!dialog) return;
  removeEventListener('keydown', onKey, true);
  dialog.remove();
  dialog = null;
}
