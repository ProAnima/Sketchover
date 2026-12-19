// «О программе» (ProAnima Brand, about-content): иконка, имя, by ProAnima, версия с каналом,
// копирайт, сайт продукта, «Что нового», обратная связь (fb-entry), лицензии третьих сторон,
// конфиденциальность и «Скопировать сведения». Адреса знает Rust-сторона.
import { lang, t } from '../i18n/index.js';
import { api } from './api.js';
import { showToast, showError } from './toast.js';
import { openFeedback } from './feedback.js';
import { openLicences } from './licences.js';

const $ = (s) => document.querySelector(s);

let info = null;

/** Подписи, которые зависят от языка: версия и канал. */
export function relabelAbout() {
  const version = t('about.version', { version: info.version });
  // Канал виден, только если он не stable (about-version).
  const channel = info.updatesChannel === 'stable' ? '' : ` · ${t(`settings.updates.${info.updatesChannel}`)}`;
  $('#version').textContent = version + channel;
}

export function initAbout(appInfo) {
  info = appInfo;
  $('#copyright').textContent = info.copyright;
  $('#about-site').addEventListener('click', () => api.openLink('site', lang()).catch((e) => showError(String(e))));
  $('#about-changes').addEventListener('click', () => api.openLink('changes', lang()).catch((e) => showError(String(e))));
  $('#about-feedback').addEventListener('click', openFeedback);
  $('#about-licences').addEventListener('click', openLicences);
  $('#about-privacy').addEventListener('click', () => api.openLink('privacy', lang()).catch((e) => showError(String(e))));
  $('#about-copy').addEventListener('click', () => {
    api.copyDetails(lang()).then(() => showToast(t('about.copied'), { tone: 'success' }), (e) => showError(String(e)));
  });
  relabelAbout();
}
