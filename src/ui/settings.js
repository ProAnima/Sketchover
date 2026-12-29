// Раскрываемая панель настроек в порядке разделов бренда (set-order): общие (язык, автозапуск,
// обучение), горячие клавиши (keys-settings, globals-settings), обновления, конфиденциальность,
// (updates.js), дополнительно, «О программе» (about.js). Изменения действуют сразу, без «Сохранить».
import { LANGS, setLang, isRtl, t, translatePage } from '../i18n/index.js';
import { api } from './api.js';
import { initAbout, relabelAbout } from './about.js';
import { showToast, showError } from './toast.js';
import { PRODUCT_CONTACT } from './feedback.js';
import { initUpdates, checkOnce, relabelUpdates } from './updates.js';
import { actionFor } from './shortcuts.js';
import { comboFromEvent } from '../core/keymap.js';
import { isMac } from './keys.js';

const $ = (s) => document.querySelector(s);
const panel = $('#settings');
const toggle = $('#settings-toggle');

let info = null; // ответ get_settings
let onRelabel = () => {};

/* ---------- язык ---------- */
function applyLanguage() {
  translatePage();
  panel.dir = isRtl() ? 'rtl' : 'ltr';
  showInstallIds();
  relabelAbout();
  relabelUpdates();
  onRelabel();
  api.setLanguage(info.language, { show: t('tray.show'), quit: t('tray.quit') });
}

function buildLanguageList() {
  const select = $('#lang');
  const system = document.createElement('option');
  system.value = 'system';
  system.dataset.i18n = 'settings.language.system';
  select.append(system);
  for (const { code, name } of LANGS) select.append(new Option(name, code));
  select.value = info.language;
  select.addEventListener('change', () => {
    info.language = select.value;
    setLang(info.language);
    applyLanguage();
  });
}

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
  api.setStatistics(enabled).then(
    (ids) => { Object.assign(info, ids); showInstallIds(); },
    () => { info.statisticsEnabled = was; showStatistics(was); },
  );
}

// Пока статистика выключена, а сообщение о прежнем номере не закрыто, отправленное лежит под ним:
// его и называет вопрос об удалении.
const deletesPrevious = () => !info.statisticsEnabled && Boolean(info.previousInstallId);

// Номер установки или, пока не закрыто сообщение, прежний (stat-number, stat-number-old).
function showInstallIds() {
  const { installId, previousInstallId } = info;
  $('#install-id').hidden = !installId || Boolean(previousInstallId);
  $('#install-id-number').textContent = installId;
  $('#previous-id').hidden = !previousInstallId;
  $('#previous-id-number').textContent = previousInstallId ?? '';
  $('#delete-id').hidden = !installId;
  $('#delete-id-label').textContent = t(deletesPrevious() ? 'settings.install_id.old' : 'settings.install_id.label');
  $('#delete-id-number').textContent = deletesPrevious() ? previousInstallId : installId;
  for (const id of ['previous', 'delete']) {
    $(`#${id}-id-hint`).textContent = t('settings.install_id.old_hint', { email: PRODUCT_CONTACT });
  }
}

function copyInstallId(previous) {
  api.copyInstallId(previous).then(
    () => showToast(t('settings.install_id.copied'), { tone: 'success' }),
    (e) => { console.error(e); showError(t('file.copyFailed')); },
  );
}

function initInstallIds() {
  $('#install-id-copy').addEventListener('click', () => copyInstallId(false));
  $('#previous-id-copy').addEventListener('click', () => copyInstallId(true));
  $('#delete-id-copy').addEventListener('click', () => copyInstallId(deletesPrevious()));
  $('#previous-id-close').addEventListener('click', () => {
    api.forgetPreviousInstallId().then((ids) => {
      Object.assign(info, ids);
      showInstallIds();
      if (!info.previousInstallId) $('#install-id-copy').focus(); // кнопка с фокусом исчезла вместе с сообщением
    }, (e) => showError(String(e)));
  });
}

/* ---------- сброс и свои данные ---------- */
// Сначала вопрос — что пропадёт и что останется (Settings бренда: сброс с подтверждением).
// Возвращает закрытие вопроса.
function confirmed(button, name, apply) {
  const ask = (open) => {
    $(`#${name}-confirm`).hidden = !open;
    button.hidden = open;
    button.setAttribute('aria-expanded', String(open));
  };
  // Фокус — на безопасной кнопке (Dialog бренда).
  button.addEventListener('click', () => { ask(true); $(`#${name}-cancel`).focus(); });
  $(`#${name}-cancel`).addEventListener('click', () => { ask(false); button.focus(); });
  // Интерфейс перечитывает настройки заново.
  $(`#${name}-apply`).addEventListener('click', () => {
    apply().then(() => location.reload(), (e) => showError(String(e)));
  });
  return () => ask(false);
}

let closeQuestions = [];

function initData() {
  closeQuestions = [
    // Данные и ответы человека остаются (Settings::reset).
    confirmed($('#reset-settings'), 'reset', api.resetSettings),
    // Уходит всё своё (set-data), и то немногое, что помнит окно: памятка, исчезающие рисунки.
    confirmed($('#delete-data'), 'delete', () => api.deleteData().then(() => localStorage.clear())),
  ];
  $('#export-data').addEventListener('click', () => {
    api.exportData().then(
      (name) => { if (name) showToast(t('file.saved', { name }), { tone: 'success' }); },
      (e) => { console.error(e); showError(t('file.failed')); },
    );
  });
}

/* ---------- панель ---------- */
function setOpen(open) {
  panel.hidden = !open;
  if (!open) for (const close of closeQuestions) close();
  // Памятка справа просвечивала бы сквозь настройки на небольших экранах.
  document.body.classList.toggle('settings-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open) checkOnce();
}
export const isSettingsOpen = () => !panel.hidden;
/** Ctrl+, (Cmd+, на macOS) — открыть или свернуть настройки (set-shortcut). */
export const toggleSettings = () => setOpen(panel.hidden);

export function initSettings(appInfo, { relabel, tour }) {
  info = appInfo;
  onRelabel = relabel;
  $('#tour-again').addEventListener('click', () => { setOpen(false); tour(); });
  setLang(info.language);
  buildLanguageList();

  $('#autostart').checked = info.autostart;
  $('#autostart').addEventListener('change', (e) => {
    api.setAutostart(e.target.checked).catch(() => { e.target.checked = !e.target.checked; });
  });
  showStatistics(info.statisticsEnabled);
  $('#statistics').addEventListener('change', (e) => setStatistics(e.target.checked));
  initInstallIds();
  initData();
  $('#quit').addEventListener('click', () => api.quit());
  initAbout(info);

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  // Клавиши внутри панели не должны переключать инструменты; Esc и клавиша настроек сворачивают панель.
  panel.addEventListener('keydown', (e) => {
    e.stopPropagation();
    const combo = comboFromEvent(e, isMac());
    if (e.key === 'Escape' || (combo && actionFor(combo) === 'settings')) {
      e.preventDefault();
      setOpen(false);
      toggle.focus();
    }
  });

  initUpdates(info);
  applyLanguage();
}
