import { state, BOARDS } from '../core/state.js';
import { fadeAlpha } from '../core/fade.js';
import { selected, isBox, canRotate, bounds, strokeWidth, setTextMeasurer, ROTATE_HANDLE_OFFSET } from '../core/shapes.js';
import { drawShape, enterShape } from './shapes-draw.js';
import { token } from './theme.js';

export const canvas = document.querySelector('#board');
const ctx = canvas.getContext('2d');
const LASER_LIFETIME_MS = 700;

setTextMeasurer((font, line) => {
  ctx.font = font;
  return ctx.measureText(line).width;
});

function drawSelection(s) {
  ctx.save();
  ctx.strokeStyle = token('--pa-accent');
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  if (!isBox(s)) {
    const b = bounds(s);
    // Рамка — снаружи штриха: широкий маркер иначе она перечёркивала бы.
    const pad = 6 + (s.type === 'marker' ? strokeWidth(s) / 2 : 0);
    ctx.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
    ctx.restore();
    return;
  }
  // Рамка и ручки — в системе фигуры: совпадают с handles() из core/shapes.js.
  enterShape(ctx, s);
  const hw = s.w / 2;
  const hh = s.h / 2;
  ctx.strokeRect(-hw - 6, -hh - 6, s.w + 12, s.h + 12);
  ctx.setLineDash([]);
  ctx.fillStyle = token('--pa-ink');
  ctx.fillRect(hw - 5, hh - 5, 10, 10);
  ctx.strokeRect(hw - 5, hh - 5, 10, 10);
  if (canRotate(s)) {
    ctx.beginPath();
    ctx.moveTo(0, -hh - 6);
    ctx.lineTo(0, -hh - ROTATE_HANDLE_OFFSET + 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -hh - ROTATE_HANDLE_OFFSET, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawLaser(now) {
  const pts = state.laser.points;
  while (pts.length && now - pts[0].t > LASER_LIFETIME_MS) pts.shift();
  for (let i = 1; i < pts.length; i++) {
    // Новый штрих начинается с чистого места — без линии от хвоста прошлого через весь экран.
    if (pts[i].start) continue;
    const age = (now - pts[i].t) / LASER_LIFETIME_MS;
    ctx.save();
    ctx.strokeStyle = `rgba(255,59,48,${1 - age})`;
    ctx.lineWidth = 3 + 6 * (1 - age);
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(255,59,48,.9)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
    ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
  }
  // Точка — по последнему месту указки: след угасает, а держать указку на месте можно сколько угодно.
  const p = state.laser.pos;
  if (state.laser.active && p) {
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Угасающие фигуры — поверх, с убывающей непрозрачностью; угасшие убираем.
function drawFading(now) {
  state.fading = state.fading.filter((f) => fadeAlpha(f.since, now) > 0);
  for (const f of state.fading) {
    ctx.save();
    ctx.globalAlpha = fadeAlpha(f.since, now);
    drawShape(ctx, f.shape);
    ctx.restore();
  }
}

function paint() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // Доска — только в режиме рисования: в сквозном режиме под ней должны быть видны окна.
  if (state.board && state.mode === 'draw') {
    ctx.fillStyle = BOARDS[state.board];
    ctx.fillRect(0, 0, innerWidth, innerHeight);
  }
  for (const s of state.shapes) drawShape(ctx, s, state.editing);
  const sel = selected();
  if (sel && state.tool === 'select' && sel !== state.editing) drawSelection(sel);
  const now = performance.now();
  if (state.fading.length) drawFading(now);
  if (state.laser.points.length || state.laser.active) drawLaser(now);
  // Пока что-то гаснет — анимируем; в простое кадры не рисуются.
  if (state.fading.length || state.laser.points.length) render();
}

// Перерисовка не чаще одного раза за кадр; в простое кадры не рисуются.
let frame = 0;
export function render() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    paint();
  });
}

export function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render();
}

