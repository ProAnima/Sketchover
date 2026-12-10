import { render, resize } from './ui/canvas.js';
import { editText } from './ui/editor.js';
import { setMode, toggleMode } from './ui/mode.js';
import { initToolbar, relabelToolbar } from './ui/toolbar.js';
import { initHelp, renderHelp } from './ui/help.js';
import { setPlatform, formatKeys } from './ui/keys.js';
import { initKeyboard } from './ui/keyboard.js';
import { initShortcuts, onShortcutsChange } from './ui/shortcuts.js';
import { initKeysSettings, renderKeys } from './ui/keys-settings.js';
import { initGlobalsSettings, renderGlobals } from './ui/globals-settings.js';
import { initPointer } from './ui/pointer.js';
import { initSettings, setStatistics } from './ui/settings.js';
import { initOnboarding, startTour, closeTour } from './ui/onboarding.js';
import { initConsent, askConsent, closeConsent } from './ui/consent.js';
import { initScreenshot, cancelScreenshot } from './ui/screenshot.js';
import { selectTool } from './ui/toolbar.js';
import { state } from './core/state.js';
import { createTools } from './tools/index.js';
import { api } from './ui/api.js';
import { showToast } from './ui/toast.js';
import { t } from './i18n/index.js';

const tools = createTools({ render, edit: editText });
const info = await api.getSettings();

setPlatform(info.os);
// Клавиши — до панели и памятки: их подписи показывают текущие назначения.
initShortcuts(tools, info.keys, { onSave: (keys) => api.setKeys(keys).catch((e) => showToast(String(e))) });
initToolbar(tools);
initHelp(tools, info);
const relabel = () => { relabelToolbar(); renderHelp(); renderGlobals(); renderKeys(); };
initGlobalsSettings(info, { changed: relabel });
initKeysSettings();
onShortcutsChange(relabel);
// Вопрос о статистике — один раз, пока нет ответа; до ответа статистика не уходит.
const askStatistics = () => { if (!info.statisticsAsked) askConsent(); };
initConsent({ answer: setStatistics });
// Пройти обучение — отмечаем сразу, и при пропуске тоже: показывать его снова решает человек.
// Вопрос о статистике — последний шаг первого запуска.
initOnboarding(info, {
  done: () => {
    info.onboarded = true;
    api.setOnboarded(true).catch((e) => showToast(String(e)));
    askStatistics();
  },
});
initSettings(info, { relabel, tour: () => { setMode('draw'); startTour(); } });
// Скриншот сразу выделен: его можно двигать, тянуть за угол и вращать.
initScreenshot({ placed: (shape) => { selectTool('select'); state.sel = shape.id; render(); } });
initKeyboard();
initPointer(tools);
addEventListener('resize', resize);
function onShow() {
  setMode('draw');
  // Глобальный хоткей занят другой программой — без подсказки не понять, почему он не работает.
  if (!info.hotkeyOk) showToast(`${formatKeys(info.hotkey)} — ${t('settings.hotkey.taken')}`);
  // Первый показ после установки — обучение, за ним вопрос о статистике. Установкам постарше —
  // только вопрос, один раз.
  if (!info.onboarded) startTour(); else askStatistics();
}
api.on('overlay:show', onShow);
api.on('overlay:toggle', () => {
  cancelScreenshot();
  // В сквозном режиме карточки обучения и вопроса не кликаются — закрываем, покажутся в следующий раз.
  closeTour();
  closeConsent();
  toggleMode();
});
// Зажат Alt: мышь уходит окнам под холстом, рисунок полупрозрачный.
api.on('overlay:peek', (held) => document.body.classList.toggle('peek', held));
resize();
// При ручном запуске Rust показывает окно раньше, чем интерфейс подписался на overlay:show, —
// то событие теряется. Поэтому уже видимый холст встречаем сами (иначе нет обучения при первом
// запуске и подсказки о занятом хоткее). Спрятанный (автозапуск) дождётся события.
if (info.visible) onShow();
