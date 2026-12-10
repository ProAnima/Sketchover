// Раскрываемая панель: язык, клавиши (keys-settings, globals-settings), автозапуск, обновления,
// конфиденциальность, «О программе».
import { LANGS, lang, setLang, isRtl, t, translatePage } from '../i18n/index.js';
import { api } from './api.js';

const $ = (s) => document.querySelector(s);
const panel = $('#settings');
const toggle = $('#settings-toggle');
const updateStatus = $('#update-status');
const updateAction = $('#update-action');
const updateProgress = $('#update-progress');

let info = null; // ответ get_settings
let onRelabel = () => {};
let status = { key: '', params: {} }; // последний статус обновлений — чтобы перевести при смене языка
let found = null; // найденное обновление

/* ---------- язык ---------- */
function applyLanguage() {
  translatePage();
  panel.dir = isRtl() ? 'rtl' : 'ltr';
  $('#version').textContent = t('about.version', { version: info.version });
  setStatus(status.key, status.params);
  onRelabel();
  api.setLanguage(info.lang, { show: t('tray.show'), quit: t('tray.quit') });
}

function buildLanguageList() {
  const select = $('#lang');
  const system = document.createElement('option');
  system.value = '';
  system.dataset.i18n = 'settings.system';
  select.append(system);
  for (const [code, { name }] of Object.entries(LANGS)) select.append(new Option(name, code));
  select.value = info.lang ?? '';
  select.addEventListener('change', () => {
    info.lang = select.value || null;
    setLang(info.lang);
    applyLanguage();
  });
}

/* ---------- обновления ---------- */
function setStatus(key, params = {}) {
  status = { key, params };
  updateStatus.textContent = key ? t(key, params) : '';
}

function setAction(key, handler) {
  updateAction.hidden = !key;
  if (!key) return;
  updateAction.dataset.i18n = key;
  updateAction.textContent = t(key);
  updateAction.onclick = handler;
}

async function checkUpdate() {
  setStatus('update.checking');
  setAction(null);
  try {
    found = await api.checkUpdate();
  } catch {
    setStatus('update.failed');
    setAction('update.check', checkUpdate);
    return;
  }
  toggle.classList.toggle('has-update', Boolean(found));
  if (found) {
    setStatus('update.available', { version: found.version });
    setAction('update.install', installUpdate);
  } else {
    setStatus('update.current');
    setAction('update.check', checkUpdate);
  }
}

async function installUpdate() {
  setAction(null);
  updateProgress.hidden = false;
  updateProgress.removeAttribute('value');
  try {
    await api.installUpdate(); // при успехе приложение перезапустится
  } catch {
    updateProgress.hidden = true;
    setStatus('update.failed');
    setAction('update.check', checkUpdate);
  }
}

api.on('update:progress', ({ received, total }) => {
  if (!total) return;
  const percent = Math.floor((received / total) * 100);
  updateProgress.value = percent;
  setStatus('update.downloading', { percent });
});
api.on('update:installing', () => setStatus('update.installing'));

/* ---------- конфиденциальность ---------- */
export function showStatistics(enabled) {
  $('#statistics').checked = enabled;
}

// Ответ на вопрос о статистике; выключатель — тоже ответ: после него не спрашиваем.
export function setStatistics(enabled) {
  const was = info.statisticsEnabled;
  info.statisticsEnabled = enabled;
  info.statisticsAsked = true;
  showStatistics(enabled);
  api.setStatistics(enabled).catch(() => { info.statisticsEnabled = was; showStatistics(was); });
}

/* ---------- панель ---------- */
function setOpen(open) {
  panel.hidden = !open;
  // Памятка справа просвечивала бы сквозь настройки на небольших экранах.
  document.body.classList.toggle('settings-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open && !status.key) checkUpdate();
}
export const isSettingsOpen = () => !panel.hidden;

export function initSettings(appInfo, { relabel, tour }) {
  info = appInfo;
  onRelabel = relabel;
  $('#tour-again').addEventListener('click', () => { setOpen(false); tour(); });
  setLang(info.lang);
  buildLanguageList();

  $('#autostart').checked = info.autostart;
  $('#autostart').addEventListener('change', (e) => {
    api.setAutostart(e.target.checked).catch(() => { e.target.checked = !e.target.checked; });
  });
  $('#auto-update').checked = info.autoUpdate;
  $('#auto-update').addEventListener('change', (e) => api.setAutoUpdate(e.target.checked));
  showStatistics(info.statisticsEnabled);
  $('#statistics').addEventListener('change', (e) => setStatistics(e.target.checked));
  $('#quit').addEventListener('click', () => api.quit());

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  // Клавиши внутри панели не должны переключать инструменты; Esc сворачивает панель.
  panel.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { setOpen(false); toggle.focus(); }
  });

  applyLanguage();
  if (info.autoUpdate) checkUpdate();
}
