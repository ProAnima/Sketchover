// «О программе» (AboutDialog бренда, about-content, about-actions): иконка, имя, by ProAnima, версия
// с номером сборки и каналом, у неё «Скопировать сведения», панель значков — сайт, «Что нового»,
// обратная связь, лицензии третьих сторон, правовая информация, конфиденциальность, — копирайт и
// поддержка (about-support). Адреса знает Rust-сторона.
import { lang, t } from '../i18n/index.js';
import { api } from './api.js';
import { showError } from './toast.js';
import { openFeedback } from './feedback.js';
import { openLicences } from './licences.js';

const $ = (s) => document.querySelector(s);
const COPIED_MS = 2000;

let info = null;
let copiedTimer = 0;

/** Подписи, которые зависят от языка: версия и канал. */
export function relabelAbout() {
  // Номер сборки рядом с версией (about-version); у сборки без git его нет.
  const build = info.build ? ` (${info.build})` : '';
  const version = t('about.version', { version: info.version + build });
  // Канал виден, только если он не stable (about-version).
  const channel = info.updatesChannel === 'stable' ? '' : ` · ${t(`settings.updates.${info.updatesChannel}`)}`;
  $('#version').textContent = version + channel;
}

// Подтверждение — у самой кнопки: галочка и подпись, экранному диктору — через role="status".
function confirmCopied(on) {
  clearTimeout(copiedTimer);
  const button = $('#about-copy');
  if (on) button.dataset.confirmed = t('about.copied');
  else delete button.dataset.confirmed;
  $('#about-copied').textContent = on ? t('about.copied') : '';
  if (on) copiedTimer = setTimeout(confirmCopied, COPIED_MS, false);
}

const open = (kind) => () => api.openLink(kind, lang()).catch((e) => showError(String(e)));

export function initAbout(appInfo) {
  info = appInfo;
  $('#copyright').textContent = info.copyright;
  $('#about-site').addEventListener('click', open('site'));
  $('#about-changes').addEventListener('click', open('changes'));
  $('#about-feedback').addEventListener('click', () => openFeedback('report'));
  $('#about-licences').addEventListener('click', openLicences);
  $('#about-legal').addEventListener('click', open('legal'));
  $('#about-privacy').addEventListener('click', open('privacy'));
  $('#about-copy').addEventListener('click', () => {
    api.copyDetails(lang()).then(() => confirmCopied(true), (e) => showError(String(e)));
  });
  // Способов поддержки студия пока не опубликовала (standard.support): помощь — через форму.
  $('#about-support').addEventListener('click', () => openFeedback('help'));
  relabelAbout();
}
