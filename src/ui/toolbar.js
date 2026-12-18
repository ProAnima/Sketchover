import { state, COLORS, WIDTHS } from '../core/state.js';
import { selected } from '../core/shapes.js';
import { commit } from '../core/history.js';
import { t } from '../i18n/index.js';
import { api } from './api.js';
import { render } from './canvas.js';
import { finishEdit } from './editor.js';
import { setMode, toggleMode, relabelMode, syncPassThrough } from './mode.js';
import { undo, redo, clearAll } from './actions.js';
import { icon, mountIcons } from '../brand/pa-icons.js';
import { takeScreenshot } from './screenshot.js';
import { copyImage, saveScene, openScene } from './export.js';
import { keysList, labelOf, firstKeyText } from './shortcuts.js';
import { setTip } from './tooltip.js';
import { showToast, hideToast } from './toast.js';
import { initAutohide, relabelAutohide } from './autohide.js';

const FADE_KEY = 'sketchover.fade';
const TOOLBAR_ICON = 20; // в кнопке 32 px; те же 20 стоят в data-icon-size кнопок разметки

const $ = (s) => document.querySelector(s);
const dock = $('#dock');
const bar = $('#toolbar');
// Кнопки панели и их действия в реестре клавиш (shortcuts.js).
const BUTTON_KEYS = {
  undo: 'undo', redo: 'redo', clear: 'clear', 'help-toggle': 'help', 'settings-toggle': 'settings',
  'shot-btn': 'shot', 'copy-btn': 'copy', 'save-btn': 'save', 'open-btn': 'open', 'fade-btn': 'fade',
};
let tools = [];

function button(className, onClick) {
  const b = document.createElement('button');
  if (className) b.className = className;
  b.addEventListener('click', onClick);
  return b;
}

export function selectTool(id) {
  finishEdit();
  state.tool = id;
  if (id !== 'select') state.sel = null;
  if (state.mode !== 'draw') setMode('draw');
  refreshToolbar();
  render();
}

export function applyStyle(patch) {
  Object.assign(state, patch);
  const s = selected();
  // У скриншота цвета и толщины нет — иначе каждый выбор цвета оставлял бы пустой шаг отмены.
  if (s && s.type !== 'image') {
    if (patch.color) s.color = patch.color;
    if (patch.width && s.type !== 'text') s.width = patch.width;
    commit();
  }
  refreshToolbar();
  render();
}

/** Исчезающие рисунки вкл/выкл; выбор помнится между запусками. */
export function toggleFade() {
  state.fade = !state.fade;
  try { localStorage.setItem(FADE_KEY, state.fade ? '1' : '0'); } catch { /* без памяти — не страшно */ }
  refreshToolbar();
  // Включили клавишей случайно — без подсказки непонятно, почему рисунки пропадают.
  showToast(state.fade ? t('toast.fadeOn', { key: firstKeyText('fade') }) : t('toast.fadeOff'));
}

/** Доска нужного цвета; та же ещё раз — убрать. Видна только в режиме рисования. */
export function toggleBoard(kind) {
  state.board = state.board === kind ? null : kind;
  if (state.board && state.mode !== 'draw') setMode('draw');
  refreshToolbar();
  render();
  // Доска закрывает экран целиком — сразу сказать, как вернуть его.
  if (state.board) {
    const board = t(state.board === 'white' ? 'toolbar.boardWhite' : 'toolbar.boardBlack');
    showToast(t('toast.board', { board, key: firstKeyText(`board.${state.board}`), esc: firstKeyText('pass') }));
  } else {
    hideToast(); // подсказка «как убрать доску» больше не нужна
  }
}

// Кнопка доски по кругу: нет → белая → тёмная → нет.
const cycleBoard = () => toggleBoard(state.board === null ? 'white' : state.board === 'white' ? 'black' : state.board);

// Включённое видно и экранному диктору: aria-pressed у инструмента, цвета, толщины и режимов.
function mark(button, on) {
  button.classList.toggle('active', on);
  button.setAttribute('aria-pressed', String(on));
}

function refreshToolbar() {
  mark($('#fade-btn'), state.fade);
  mark($('#board-btn'), state.board !== null);
  $('#board-btn').dataset.board = state.board ?? '';
  document.querySelectorAll('[data-tool]').forEach((b) => mark(b, b.dataset.tool === state.tool));
  document.querySelectorAll('[data-color]').forEach((b) => mark(b, b.dataset.color === state.color));
  document.querySelectorAll('[data-width]').forEach((b) => mark(b, Number(b.dataset.width) === state.width));
}

// Подсказки с параметрами (клавиша, номер) — их нельзя задать статично в разметке.
export function relabelToolbar() {
  tools.forEach((tool) => setTip($(`[data-tool="${tool.id}"]`), t(tool.label), keysList(`tool.${tool.id}`)));
  COLORS.forEach((c, i) => setTip($(`[data-color="${c}"]`), t('toolbar.color', { n: i + 1 }), keysList(`color.${i + 1}`)));
  WIDTHS.forEach((w, i) => setTip($(`[data-width="${w}"]`), t('toolbar.width', { n: w }), keysList(`width.${i + 1}`)));
  // Кнопки с клавишами: подпись из словаря, клавиша — текущая.
  for (const [id, action] of Object.entries(BUTTON_KEYS)) setTip($(`#${id}`), labelOf(action), keysList(action));
  setTip($('#board-btn'), t('toolbar.board'), [...keysList('board.white'), ...keysList('board.black')]);
  relabelAutohide();
  relabelMode();
}

function buildGroups() {
  tools.forEach((tool, i) => {
    // Первая кнопка новой группы инструментов отодвинута — так панель читается кучками.
    const b = button(i > 0 && tool.group !== tools[i - 1].group ? 'cluster' : '', () => selectTool(tool.id));
    b.append(icon(tool.icon, { size: TOOLBAR_ICON }));
    b.dataset.tool = tool.id;
    $('#tools').append(b);
  });
  for (const c of COLORS) {
    const b = button('swatch', () => applyStyle({ color: c }));
    b.style.backgroundColor = c; // не shorthand: он сбросил бы background-clip из стилей
    b.dataset.color = c;
    $('#colors').append(b);
  }
  for (const w of WIDTHS) {
    const b = button('width', () => applyStyle({ width: w }));
    const line = document.createElement('i');
    line.style.height = `${Math.max(2, w / 1.5)}px`;
    b.append(line);
    b.dataset.width = String(w);
    $('#widths').append(b);
  }
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Панель стоит там, куда её перетащили (left, top — угол строки инструментов). В нижней половине
// экрана она держится за нижний край, и настройки раскрываются вверх: под ней им не хватило бы места.
function moveDock(left, top) {
  const r = bar.getBoundingClientRect();
  const x = clamp(left, 0, innerWidth - r.width);
  const y = clamp(top, 0, innerHeight - r.height);
  const low = y + r.height / 2 > innerHeight / 2;
  const edge = low ? innerHeight - y - r.height : y;
  dock.classList.add('moved');
  dock.classList.toggle('low', low);
  dock.style.left = `${x}px`;
  dock.style.top = low ? 'auto' : `${edge}px`;
  dock.style.bottom = low ? `${edge}px` : 'auto';
  dock.style.setProperty('--dock-edge', `${edge}px`); // от него считается высота настроек
}

function resetDock() {
  dock.classList.remove('moved', 'low');
  for (const name of ['left', 'top', 'bottom', '--dock-edge']) dock.style.removeProperty(name);
  syncPassThrough();
}

// Перетаскивание панели (вместе с настройками) за «ручку»; двойной клик возвращает её на место.
function enableDrag() {
  const grip = $('#grip');
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const r = bar.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    // Захват указателя: быстрый рывок мыши не «роняет» панель, когда курсор обгоняет ручку.
    grip.setPointerCapture(e.pointerId);
    grip.classList.add('dragging');
    const onMove = (ev) => moveDock(ev.clientX - dx, ev.clientY - dy);
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('lostpointercapture', () => {
      grip.removeEventListener('pointermove', onMove);
      grip.classList.remove('dragging');
      syncPassThrough();
    }, { once: true });
  });
  grip.addEventListener('dblclick', resetDock);
  // Другой монитор или разрешение: перетащенная панель остаётся на экране, а Rust узнаёт её новое место.
  addEventListener('resize', () => {
    if (dock.classList.contains('moved')) {
      const r = bar.getBoundingClientRect();
      moveDock(r.left, r.top);
    }
    syncPassThrough();
  });
}

export function initToolbar(toolList, autohideEnabled = true, autohideDelay = 3.5) {
  tools = toolList;
  try { state.fade = localStorage.getItem(FADE_KEY) === '1'; } catch { /* приватный режим и т. п. */ }
  buildGroups();
  relabelToolbar();
  refreshToolbar();
  enableDrag();
  mountIcons(); // кнопки из разметки: имя иконки — в data-icon, размер — в data-icon-size
  $('#shot-btn').addEventListener('click', takeScreenshot);
  $('#copy-btn').addEventListener('click', copyImage);
  $('#save-btn').addEventListener('click', saveScene);
  $('#open-btn').addEventListener('click', openScene);
  $('#fade-btn').addEventListener('click', toggleFade);
  $('#board-btn').addEventListener('click', cycleBoard);
  $('#undo').addEventListener('click', undo);
  $('#redo').addEventListener('click', redo);
  $('#clear').addEventListener('click', clearAll);
  $('#mode').addEventListener('click', toggleMode);
  $('#hide').addEventListener('click', () => api.hide());
  initAutohide(autohideEnabled, autohideDelay); // автоскрытие после паузы и на время рисования
}
