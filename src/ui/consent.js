// Вопрос о статистике (ProAnima Brand, stat-consent): последний шаг первого запуска, а на
// установках постарше — один раз при показе холста. Две равные кнопки и никакого ответа
// по умолчанию: Esc и клик мимо карточки ничего не решают. До ответа не уходит ничего (stats.rs).
import { t, isRtl } from '../i18n/index.js';

const PRODUCT = 'Sketchover';

let root = null;
let onAnswer = () => {};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function answerButton(key, enabled) {
  const b = el('button', 'consent-answer', t(key));
  b.addEventListener('click', () => {
    closeConsent();
    onAnswer(enabled);
  });
  return b;
}

// Клавиши холста молчат, пока вопрос на экране. Tab, Enter и пробел работают у кнопок сами:
// остановка всплытия не отменяет действие по умолчанию.
function onKey(e) {
  e.stopImmediatePropagation();
}

export function askConsent() {
  if (root) return;
  const product = { product: PRODUCT };
  const card = el('div', 'tour-card consent-card');
  card.dir = isRtl() ? 'rtl' : 'ltr';
  card.tabIndex = -1;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  const title = el('h3', null, t('consent.title', product));
  title.id = 'consent-title';
  card.setAttribute('aria-labelledby', title.id);
  const actions = el('div', 'tour-actions consent-actions');
  actions.append(answerButton('consent.no', false), answerButton('consent.yes', true));
  card.append(
    title,
    el('p', null, t('consent.body', product)),
    el('p', 'consent-note', t('consent.updates')),
    actions,
  );
  root = el('div');
  root.id = 'consent';
  root.append(card);
  document.body.append(root);
  addEventListener('keydown', onKey, true);
  card.classList.add('show');
  card.focus();
}

/** Убрать без ответа: спросим при следующем показе холста. */
export function closeConsent() {
  if (!root) return;
  removeEventListener('keydown', onKey, true);
  root.remove();
  root = null;
}

export function initConsent({ answer }) {
  onAnswer = answer;
}
