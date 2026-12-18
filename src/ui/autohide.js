// Автоскрытие панели: раньше она всегда оставалась на экране и мешала при записи
// и объяснении. Теперь:
// - после паузы бездействия сворачивается в маленький язычок у края экрана;
// - разворачивается, когда курсор подходит к язычку, по клику на него или клавишей T;
// - остаётся видимой, пока курсор над ней, фокус внутри или открыты настройки,
//   чтобы выбор инструмента и цвета не прерывался;
// - полностью прячется на время рисования и возвращается после него.
import { state } from '../core/state.js';
import { t } from '../i18n/index.js';
import { icon } from '../brand/pa-icons.js';
import { syncPassThrough } from './mode.js';
import { setTip } from './tooltip.js';
import { keysList } from './shortcuts.js';

const DEFAULT_IDLE_S = 3.5; // пауза перед сворачиванием, секунды; меняется в настройках
const REVEAL_PX = 64; // насколько близко курсор должен подойти к язычку, чтобы панель открылась
const DRAW_GRACE_MS = 600; // после рисования пауза, прежде чем близость курсора откроет панель

const dock = document.querySelector('#dock');
const settings = document.querySelector('#settings');

let tab = null;
let enabled = true; // настройка: выключено — панель всегда видима, без сворачивания и скрытия
let collapsed = false;
let drawing = false;
let hovering = false;
let timer = null;
let idleMs = DEFAULT_IDLE_S * 1000;
let drawEndedAt = 0;

// Что мешает сворачиванию: идёт рисование, курсор над панелью, фокус внутри
// (выбор кнопками), открыты настройки, тур или диалог, редактируется текст.
function pinned() {
  // Фокус мешает сворачиванию, только если он с клавиатуры: клик по кнопке
  // оставляет на ней фокус, и панель никогда не свернулась бы после выбора инструмента.
  const keyboardFocus = dock.contains(document.activeElement)
    && document.activeElement.matches?.(':focus-visible');
  return drawing || hovering || keyboardFocus
    || !settings.hidden || state.editing
    || document.querySelector('#tour, dialog[open]') !== null;
}

function apply() {
  dock.classList.toggle('dock-collapsed', collapsed);
  dock.classList.toggle('dock-drawing', enabled && drawing);
  if (tab) tab.setAttribute('aria-expanded', String(!collapsed));
  // Прямоугольник сквозных кликов должен совпадать с новым размером (язычок вместо всей панели).
  requestAnimationFrame(syncPassThrough);
}

// Возврат на исходное место: по центру сверху. Перетаскивание вручную во время
// работы остаётся, но при сворачивании или скрытии на время рисования панель
// забывает перенесённое место, и следующее появление — всегда по центру.
function homeDock() {
  if (!dock.classList.contains('moved')) return;
  dock.classList.remove('moved', 'low');
  for (const name of ['left', 'top', 'bottom', '--dock-edge']) dock.style.removeProperty(name);
}

function schedule() {
  clearTimeout(timer);
  if (!enabled || collapsed || drawing) return;
  timer = setTimeout(() => {
    if (pinned()) { schedule(); return; } // ещё выбирает инструмент или цвет — ждём ещё цикл
    homeDock();
    collapsed = true;
    apply();
  }, idleMs);
}

export function revealToolbar() {
  if (drawing) return;
  const was = collapsed;
  if (was) homeDock(); // появление после сворачивания — всегда по центру сверху
  collapsed = false;
  if (was) apply();
  schedule();
}

export function toggleToolbar() {
  if (!enabled || drawing) return; // выключено в настройках — панель всегда видима
  collapsed = !collapsed;
  if (collapsed) homeDock();
  apply();
  schedule();
}

/** Начало/конец рисования (из pointer.js): полное скрытие, затем возврат к прежнему состоянию. */
export function setDrawing(on) {
  if (drawing === on) return;
  drawing = on;
  if (!on) { drawEndedAt = performance.now(); homeDock(); } // возврат после рисования — по центру сверху
  apply();
  schedule();
}

export function relabelAutohide() {
  if (tab) setTip(tab, t('toolbar.show'), keysList('toolbar'));
}

/**
 * Включение/выключение из настроек (хранится в файле настроек приложения).
 * Выключение сразу возвращает панель целиком и отменяет сворачивание и скрытие.
 */
export function setAutohideEnabled(on) {
  enabled = on !== false;
  if (!enabled) {
    clearTimeout(timer);
    collapsed = false;
  }
  apply();
  schedule();
}

/** Пауза перед сворачиванием в секундах (1–15), из настроек; хранится как и переключатель. */
export function setAutohideDelay(seconds) {
  const value = Number(seconds);
  idleMs = (Number.isFinite(value) ? Math.min(15, Math.max(1, value)) : DEFAULT_IDLE_S) * 1000;
  schedule(); // новый отсчёт начинается сейчас
}

export function initAutohide(initialEnabled = true, initialDelay = DEFAULT_IDLE_S) {
  enabled = initialEnabled !== false;
  const value = Number(initialDelay);
  idleMs = (Number.isFinite(value) ? Math.min(15, Math.max(1, value)) : DEFAULT_IDLE_S) * 1000;
  tab = document.createElement('button');
  tab.id = 'toolbar-tab';
  tab.type = 'button';
  tab.append(icon('ellipsis-vertical', { size: 16 }));
  dock.prepend(tab);
  relabelAutohide();

  tab.addEventListener('click', revealToolbar);
  dock.addEventListener('pointerenter', () => { hovering = true; revealToolbar(); });
  dock.addEventListener('pointerleave', () => { hovering = false; schedule(); });
  // Любое действие внутри панели (инструмент, цвет, толщина, перетаскивание) сбрасывает отсчёт.
  dock.addEventListener('pointerdown', () => { revealToolbar(); schedule(); });
  dock.addEventListener('focusin', schedule);
  dock.addEventListener('focusout', schedule);

  // Подход курсора к язычку открывает панель, не обязательно попадать точно в него.
  addEventListener('pointermove', (e) => {
    if (!collapsed || drawing) return;
    if (performance.now() - drawEndedAt < DRAW_GRACE_MS) return;
    const r = dock.getBoundingClientRect();
    const near = e.clientX >= r.left - REVEAL_PX && e.clientX <= r.right + REVEAL_PX
      && e.clientY >= r.top - REVEAL_PX && e.clientY <= r.bottom + REVEAL_PX;
    if (near) revealToolbar();
  });

  schedule();
}
