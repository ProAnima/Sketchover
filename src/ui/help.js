// Памятка по клавишам сбоку экрана. Открыта по умолчанию, F1 или кнопка справки — свернуть/развернуть.
import { t, isRtl } from '../i18n/index.js';
import { formatKeys, formatCombo, formatModifierKey } from './keys.js';
import { icon } from '../brand/pa-icons.js';
import { combosOf, firstKeyText as firstKey, groupKeysText as groupKeys } from './shortcuts.js';

const aside = document.querySelector('#help');
const toggle = document.querySelector('#help-toggle');
const STORAGE_KEY = 'sketchover.help';

let tools = [];
let info = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// Строка памятки, как в меню: действие слева, клавиши справа. Несколько клавиш — варианты через точку.
function row(label, ...keys) {
  const r = el('div', 'help-row');
  const box = el('span', 'help-keys');
  keys.forEach((key, i) => {
    if (i) box.append(el('span', 'help-or', '·'));
    box.append(el('kbd', null, key));
  });
  r.append(el('span', null, label), box);
  return r;
}

const pair = (a, b) => [firstKey(a), firstKey(b)];

export function renderHelp() {
  aside.dir = isRtl() ? 'rtl' : 'ltr';
  aside.replaceChildren(el('h3', null, t('help.title')));
  aside.append(row(t('help.toggle'), formatKeys(info.hotkey)));
  const hold = info.holdSupported && info.holdKey !== 'off' ? formatModifierKey(info.holdKey) : null;
  if (hold) aside.append(row(t('help.peek'), `${hold} (${t('help.hold')})`));
  const tap = info.holdSupported && info.tapKey !== 'off' ? formatModifierKey(info.tapKey) : null;
  aside.append(row(t('help.pass'), firstKey('pass'), ...(tap ? [`${tap} ${tap}`] : [])));
  // Необязательные глобальные хоткеи — только если назначены.
  for (const [action, label] of [['mode', 'keys.globalMode'], ['hide', 'keys.globalHide']]) {
    const accelerator = info.globals?.[action]?.accelerator;
    if (accelerator) aside.append(row(t(label), formatKeys(accelerator)));
  }

  aside.append(el('h4', null, t('help.tools')));
  const grid = el('div', 'help-tools');
  tools.forEach((tool) => {
    const chip = el('span', 'help-tool');
    const combo = combosOf(`tool.${tool.id}`)[0];
    chip.append(el('kbd', null, combo ? formatCombo(combo) : '—'), icon(tool.icon, { size: 16, label: t(tool.label) }));
    grid.append(chip);
  });
  aside.append(grid);

  aside.append(row(t('toolbar.show'), firstKey('toolbar')));
  aside.append(row(t('help.colors'), groupKeys('colors')));
  aside.append(row(t('help.widths'), groupKeys('widths')));
  aside.append(row(t('help.shot'), firstKey('shot')));
  aside.append(row(t('toolbar.fade'), firstKey('fade')));
  aside.append(row(t('toolbar.board'), ...pair('board.white', 'board.black')));
  aside.append(row(t('help.undo'), ...pair('undo', 'redo')));
  aside.append(row(t('help.copy'), firstKey('copy')));
  aside.append(row(t('help.save'), ...pair('save', 'open')));
  aside.append(row(t('help.delete'), ...pair('delete', 'clear')));
  aside.append(row(t('toolbar.settings'), firstKey('settings')));
}

function setOpen(open) {
  aside.hidden = !open;
  toggle.classList.toggle('active', open);
  toggle.setAttribute('aria-pressed', String(open));
  try { localStorage.setItem(STORAGE_KEY, open ? '1' : '0'); } catch { /* без памяти — не страшно */ }
}

export const toggleHelp = () => setOpen(aside.hidden);

export function initHelp(toolList, appInfo) {
  tools = toolList;
  info = appInfo;
  let saved = null;
  try { saved = localStorage.getItem(STORAGE_KEY); } catch { /* приватный режим и т. п. */ }
  setOpen(saved !== '0');
  toggle.addEventListener('click', toggleHelp);
  renderHelp();
}
