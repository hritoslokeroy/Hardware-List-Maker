import { kinds, upperKinds } from './hardware.js';

const palette = {
  base: ['#e2ede1', '#556e5d'], drawer: ['#e6e6d6', '#666c46'],
  sink: ['#dcece9', '#397269'], corner: ['#e4eee5', '#58735b'],
  wall: ['#e9e9f4', '#6b6e89'], appliance: ['#edf0ee', '#758178'],
  unknown: ['#f2e9d9', '#856943'],
};

export function areaOf(cabinet) {
  if (cabinet.area) return cabinet.area;
  const x = Number.isFinite(cabinet.x) ? cabinet.x - .055 : .10;
  const y = Number.isFinite(cabinet.y) ? cabinet.y - .05 : .10;
  return { x: Math.max(0, x), y: Math.max(0, y), w: .11, h: .10 };
}

function showAnnotation(project, note) {
  return !project.cutList || note.reviewed || note.source !== note.text.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function drawPlan(canvas, project, { photo, selected, selectionBox, showSketch = false, exportImage = false } = {}) {
  const width = exportImage ? 1800 : 1400;
  const aspect = project.aspect || 1.5;
  const height = Math.round(width / Math.max(.43, Math.min(3, aspect)));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fbfcf7';
  ctx.fillRect(0, 0, width, height);
  if (showSketch && photo?.naturalWidth) {
    ctx.globalAlpha = .40;
    ctx.drawImage(photo, 0, 0, width, height);
    ctx.globalAlpha = 1;
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = showSketch ? '#69867822' : '#e1e8dd';
  ctx.beginPath();
  const spacing = 28;
  for (let x = spacing; x < width; x += spacing) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
  for (let y = spacing; y < height; y += spacing) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
  ctx.stroke();

  for (const cabinet of project.modules) {
    if (cabinet.unplaced) continue;
    const { x, y, w, h } = areaOf(cabinet);
    drawCabinet(ctx, cabinet, x * width, y * height, w * width, h * height, selected === cabinet.id, showSketch);
  }
  for (const annotation of project.annotations) {
    if (!showAnnotation(project, annotation)) continue;
    drawAnnotation(ctx, annotation, annotation.x * width, annotation.y * height,
      selected === annotation.id, Math.min(width * .42, width - annotation.x * width - 14));
  }
  if (selectionBox) {
    const { x, y, w, h } = selectionBox;
    ctx.fillStyle = '#2c826934';
    ctx.fillRect(x * width, y * height, w * width, h * height);
    ctx.strokeStyle = '#286f59';
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 5]);
    ctx.strokeRect(x * width, y * height, w * width, h * height);
    ctx.setLineDash([]);
  }

  if (!showSketch && !project.modules.length && !project.annotations.length) {
    ctx.fillStyle = '#45645a';
    ctx.font = '600 23px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Draw a cabinet to start the layout', width / 2, height / 2);
  }
  if (exportImage) {
    ctx.fillStyle = '#fbfcf7';
    ctx.fillRect(0, 0, width, 53);
    ctx.fillStyle = '#264c40';
    ctx.font = '600 24px Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(project.name, 21, 35, width - 45);
  }
}

function drawCabinet(ctx, cabinet, x, y, w, h, selected, showSketch) {
  const upper = upperKinds.has(cabinet.kind);
  const [fill, ink] = palette[upper ? 'wall' : cabinet.kind] ?? palette.unknown;
  ctx.globalAlpha = showSketch ? .72 : 1;
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  ctx.lineWidth = selected ? 5 : 2;
  ctx.strokeStyle = selected ? '#167053' : ink;
  ctx.setLineDash(upper && !selected ? [8, 5] : []);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);

  ctx.strokeStyle = ink;
  ctx.globalAlpha = .45;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const drawers = cabinet.drawers > 1 && cabinet.drawers <= 8;
  const fronts = drawers ? cabinet.drawers : cabinet.doors;
  const rows = cabinet.frontAxis ? cabinet.frontAxis === 'row' : drawers;
  for (let i = 1; i < fronts && fronts <= (drawers ? 8 : 5); i++) {
    if (rows) {
      const offset = y + i * h / fronts;
      ctx.moveTo(x, offset);
      ctx.lineTo(x + w, offset);
    } else {
      const offset = x + i * w / fronts;
      ctx.moveTo(offset, y);
      ctx.lineTo(offset, y + h);
    }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '700 19px Segoe UI, sans-serif';
  ctx.fillStyle = selected ? '#23634f' : ink;
  const labelWidth = Math.min(w - 12, ctx.measureText(cabinet.id).width + 16);
  if (w >= 36 && h >= 27) {
    ctx.beginPath();
    ctx.roundRect(x + 6, y + 6, labelWidth, 25, 5);
    ctx.fill();
    ctx.fillStyle = 'white';
    ctx.fillText(cabinet.id, x + 12, y + 24, Math.max(8, w - 23));
  }
  if (w >= 63 && h >= 54) {
    ctx.fillStyle = '#24483d';
    ctx.font = '600 18px Segoe UI, sans-serif';
    ctx.fillText(cabinet.name || kinds[cabinet.kind], x + 7, y + h * .60, w - 14);
    const measurements = [cabinet.width && 'W ' + cabinet.width, cabinet.depth && 'D ' + cabinet.depth,
      cabinet.height && 'H ' + cabinet.height].filter(Boolean).join(' · ');
    ctx.fillStyle = '#45685b';
    ctx.font = '600 15px Segoe UI, sans-serif';
    if (measurements) ctx.fillText(measurements, x + 7, y + h * .60 + 23, w - 14);
  }
  if (selected) {
    ctx.fillStyle = '#23634f';
    ctx.fillRect(x + w - 11, y + h - 11, 15, 15);
  }
}

function drawAnnotation(ctx, annotation, x, y, selected, available) {
  ctx.save();
  ctx.translate(x, y);
  if (annotation.kind === 'dimension' && annotation.vertical) ctx.rotate(-Math.PI / 2);
  ctx.font = '600 19px Segoe UI, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const text = annotation.text.replaceAll('\n', ' ');
  const w = Math.max(45, Math.min(available, ctx.measureText(text).width + 13));
  ctx.fillStyle = selected ? '#cce6d9' : '#fbfcf5e9';
  ctx.fillRect(-4, -12, w, 24);
  ctx.fillStyle = annotation.reviewed || selected ? '#245b4d' : '#625333';
  ctx.fillText(text, 0, 0, w - 10);
  if (annotation.kind === 'dimension') {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-4, 12);
    ctx.lineTo(w - 4, 12);
    ctx.moveTo(-7, 16);
    ctx.lineTo(0, 8);
    ctx.moveTo(w - 8, 16);
    ctx.lineTo(w - 1, 8);
    ctx.stroke();
  }
  ctx.restore();
}

export function pointInArea(point, area, slack = 0) {
  return point.x >= area.x - slack && point.x <= area.x + area.w + slack &&
    point.y >= area.y - slack && point.y <= area.y + area.h + slack;
}

export function hitObject(project, point) {
  const annotation = project.annotations.findLast(item => {
    if (!showAnnotation(project, item)) return false;
    const w = Math.min(.34, .008 * item.text.length + .017);
    if (item.kind === 'dimension' && item.vertical) {
      return Math.abs(point.x - item.x) < .017 && point.y <= item.y + .012 && point.y > item.y - w;
    }
    return Math.abs(point.y - item.y) < .018 && point.x >= item.x - .009 && point.x < item.x + w;
  });
  if (annotation) return { kind: 'annotation', object: annotation };
  const cabinet = project.modules.findLast(item => !item.unplaced && pointInArea(point, areaOf(item), .003));
  if (cabinet) return { kind: 'cabinet', object: cabinet };
  return null;
}
