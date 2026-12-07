import { createSelectTool } from './select-tool.js';
import { createShapeTool } from './shape-tool.js';
import { createTextTool } from './text-tool.js';
import { createLaserTool } from './laser-tool.js';
import { createEraserTool } from './eraser-tool.js';

// host — { render(), edit(shape) }: то, что инструменты берут у UI, не импортируя его.
// label — ключ локализации, icon — имя иконки из набора бренда (brand/pa-icons.js), key — клавиша по умолчанию (e.code).
// Порядок = порядок кнопок на панели.
// Новый инструмент — одна строка.
export function createTools(host) {
  return [
    createSelectTool({ id: 'select', icon: 'mouse-pointer-2', label: 'tool.select', key: 'Digit1' }, host),
    createShapeTool({ id: 'pen', icon: 'pencil', label: 'tool.pen', key: 'Digit2' }, host),
    // Маркер — рядом с кистью, но клавиша буквой: у остальных инструментов цифры не сдвигаются.
    createShapeTool({ id: 'marker', icon: 'highlighter', label: 'tool.marker', key: 'KeyM' }, host),
    createShapeTool({ id: 'line', icon: 'slash', label: 'tool.line', key: 'Digit3' }, host),
    createShapeTool({ id: 'arrow', icon: 'arrow-up-right', label: 'tool.arrow', key: 'Digit4' }, host),
    createShapeTool({ id: 'rect', icon: 'square', label: 'tool.rect', key: 'Digit5' }, host),
    createShapeTool({ id: 'ellipse', icon: 'circle', label: 'tool.ellipse', key: 'Digit6' }, host),
    createShapeTool({ id: 'node', icon: 'rectangle-ellipsis', label: 'tool.node', key: 'Digit7' }, host),
    createTextTool({ id: 'text', icon: 'type', label: 'tool.text', key: 'Digit8' }, host),
    createLaserTool({ id: 'laser', icon: 'target', label: 'tool.laser', key: 'Digit9' }, host),
    createEraserTool({ id: 'eraser', icon: 'eraser', label: 'tool.eraser', key: 'Digit0' }, host),
  ];
}
