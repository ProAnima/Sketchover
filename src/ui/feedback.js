// Обратная связь (ProAnima Brand, fb-*): окно с текстом, необязательным адресом для ответа и
// галочкой «приложить картинку холста». Уходит в ProAnima Hub только по «Отправить», без связи
// с согласием на статистику. Закрыл или не отправилось — черновик остаётся до следующего раза.
import { lang, t, isRtl } from '../i18n/index.js';
import { api } from './api.js';
import { hasDrawing, drawingPngBase64 } from './export.js';
import { showToast } from './toast.js';
import { icon } from '../brand/pa-icons.js';

export const PRODUCT_CONTACT = 'info@proanima.net'; // name.contact бренда — запасной путь (fb-result)
const MAX_MESSAGE = 20000;
const SENT_TOAST_MS = 8000; // номер обращения нужно успеть прочитать
// Коды ошибок Rust-стороны и хаба, для которых у бренда есть свой текст; остальное — «не удалось».
const ERRORS = {
  'feedback.rate_limited': 'feedback.rate_limited',
  'feedback.file_too_large': 'feedback.too_large',
  'feedback.email_invalid': 'feedback.email_invalid',
};

let dialog = null;
const emptyDraft = () => ({ message: '', email: '', image: false });
// Предложение помочь (about-support) — своё письмо: черновик не смешивается с сообщением о проблеме.
const drafts = { report: emptyDraft(), help: emptyDraft() };
const TITLES = { report: 'feedback.title', help: 'support.link' };
const QUESTIONS = { report: 'feedback.message', help: 'about.help_message' };
let sending = false;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function field(labelKey, control) {
  const label = el('label', 'form-field');
  label.append(el('span', 'label', t(labelKey)), control);
  return label;
}

// Клавиши холста молчат, пока форма открыта; ввод в поля работает как обычно.
// Пока письмо уходит, Esc гасим ещё на нажатии: отменять событие cancel WebView даёт не каждый
// раз (повторный Esc без клика закрывает окно всё равно), а ошибку отправки надо показать в окне.
function onKey(e) {
  e.stopImmediatePropagation();
  if (e.key === 'Escape' && sending) e.preventDefault();
}

function button(key, className, onClick) {
  const b = el('button', className, t(key));
  b.addEventListener('click', onClick);
  return b;
}

/** `report` — обратная связь, `help` — предложить помощь: без картинки холста. */
export function openFeedback(kind) {
  if (dialog) return;
  const draft = drafts[kind];
  dialog = el('dialog', 'dialog feedback');
  dialog.dir = isRtl() ? 'rtl' : 'ltr';
  const title = el('h3', null, t(TITLES[kind]));
  title.id = 'feedback-title';
  dialog.setAttribute('aria-labelledby', title.id);

  const message = el('textarea');
  message.rows = 5;
  message.maxLength = MAX_MESSAGE;
  message.value = draft.message;
  const email = el('input');
  email.type = 'email';
  email.maxLength = 254;
  email.autocomplete = 'email';
  email.value = draft.email;
  // Картинку холста предлагаем, только если на нём что-то есть. Галочка по умолчанию снята.
  const image = el('input', 'check');
  image.type = 'checkbox';
  image.checked = draft.image;
  const imageRow = el('label', 'check-row');
  imageRow.append(image, el('span', null, t('feedback.screenshot')));
  imageRow.hidden = kind === 'help' || !hasDrawing();

  const status = el('p', 'error');
  status.setAttribute('role', 'alert');
  // Пока письмо уходит, на кнопке крутится знак ожидания; ширина кнопки не меняется.
  const send = button('feedback.send', 'primary', () => submit());
  send.append(icon('loader-circle', { size: 16, className: 'pa-ui-icon spin' }));
  const actions = el('div', 'card-actions');
  const later = button('action.not_now', 'text', closeFeedback);
  actions.append(later, send);

  const keep = () => { drafts[kind] = { message: message.value, email: email.value, image: image.checked }; };
  for (const input of [message, email, image]) input.addEventListener('input', keep);
  const ready = () => {
    send.disabled = sending || !message.value.trim();
    send.classList.toggle('busy', sending);
    later.disabled = sending;
  };
  message.addEventListener('input', ready);
  ready();

  async function submit() {
    if (sending || !message.value.trim()) return;
    sending = true;
    ready();
    status.textContent = '';
    email.removeAttribute('aria-invalid');
    try {
      const picture = image.checked && !imageRow.hidden ? await drawingPngBase64() : null;
      const id = await api.sendFeedback(message.value, email.value, picture, lang());
      sending = false;
      drafts[kind] = emptyDraft();
      closeFeedback();
      showToast(t('feedback.sent', { id }), { tone: 'success', duration: SENT_TOAST_MS });
    } catch (code) {
      sending = false;
      ready();
      if (code === 'feedback.email_invalid') {
        email.setAttribute('aria-invalid', 'true');
        email.focus();
      }
      // Текст остаётся в форме, кнопка — та же «Отправить»; запасной путь — почта студии.
      status.textContent = ERRORS[code]
        ? t(ERRORS[code])
        : `${t('feedback.failed')} ${t('feedback.fallback', { email: PRODUCT_CONTACT })}`;
    }
  }

  dialog.append(
    title,
    field(QUESTIONS[kind], message),
    field('feedback.email', email),
    imageRow,
    el('p', 'note', t('feedback.meta')),
    status,
    actions,
  );
  // Esc и закрытие системой: пока письмо уходит, окно остаётся.
  dialog.addEventListener('cancel', (e) => { if (sending) e.preventDefault(); });
  dialog.addEventListener('close', closeFeedback);
  document.body.append(dialog);
  addEventListener('keydown', onKey, true);
  dialog.showModal();
  message.focus();
}

/** Убрать форму; черновик остаётся до следующего открытия. Пока письмо уходит, форма остаётся:
 * иначе номер обращения или ошибка пришли бы в уже закрытое окно (dlg-error). */
export function closeFeedback() {
  if (!dialog || sending) return;
  removeEventListener('keydown', onKey, true);
  dialog.remove();
  dialog = null;
}
