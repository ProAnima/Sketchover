// Цвета интерфейса для рисования на canvas (рамка выделения, ручки): значения токенов ProAnima Brand
// из brand/proanima.css. Тема одна, поэтому значение читается один раз.
const cache = new Map();

export function token(name) {
  if (!cache.has(name)) {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (!value) return value; // стили ещё не применены — спросим снова
    cache.set(name, value);
  }
  return cache.get(name);
}
