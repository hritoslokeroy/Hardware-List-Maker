import { applyCabinetScan, cabinetFromLabel, findCabinetAreas, locateCabinetLabels, readCabinet } from './cabinet-scan.js';
import { newModule } from './hardware.js';
import { withScanner } from './ocr.js';
import { uid } from './projects.js';

export const wholePlan = { x: 0, y: 0, w: 1, h: 1 };

export function photoCanvas(photo, area = wholePlan, focused = false) {
  const sourceW = photo.naturalWidth * area.w;
  const sourceH = photo.naturalHeight * area.h;
  const minimum = focused ? Math.max(1, 500 / Math.min(sourceW, sourceH)) : 1;
  const ratio = Math.min(3, 2200 / Math.max(sourceW, sourceH), minimum);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sourceW * ratio));
  canvas.height = Math.max(1, Math.round(sourceH * ratio));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.filter = 'grayscale(1) contrast(1.27)';
  ctx.drawImage(photo, photo.naturalWidth * area.x, photo.naturalHeight * area.y,
    sourceW, sourceH, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function nextCabinetId(modules) {
  const taken = new Set(modules.map(cabinet => cabinet.id.toUpperCase()));
  let number = 1;
  while (taken.has('C-' + number)) number++;
  return 'C-' + number;
}

function centerArea(x, y) {
  return {
    x: Math.min(.86, Math.max(0, x - .07)), y: Math.min(.87, Math.max(0, y - .065)), w: .14, h: .13,
  };
}

function evidenceAnnotations(lines, area, canvas, existing) {
  const result = [...existing];
  for (const line of lines) {
    const text = line.text.trim().slice(0, 300);
    if (!text || (line.confidence >= 15 && /^C\s*[-–.]?\s*\d{1,3}$/i.test(text))) continue;
    const key = text.toLowerCase().replace(/\s+/g, ' ');
    const x = Math.max(.015, Math.min(.94, area.x + line.box[0] / canvas.width * area.w));
    const y = Math.max(.02, Math.min(.96, area.y + (line.box[1] + line.box[3]) / 2 / canvas.height * area.h));
    if (result.some(note => note.source === key && Math.abs(note.x - x) < .07 && Math.abs(note.y - y) < .06)) continue;
    const isDimension = /\b(?:width|height|depth|dip|dep)\b|\b[whd]\s*[:=]|\d\s*(?:mm\b|cm\b|[″”"](?=\s|$))|^\s*[<>←→\d×x.\- ]{2,24}\s*$/i.test(text);
    result.push({ id: uid(), text, kind: isDimension ? 'dimension' : 'note', x, y, reviewed: false, source: key });
    if (result.length >= 500) break;
  }
  return result;
}

export async function convertPhoto(photo, project, signal, progress, area = wholePlan, targetId = '') {
  return withScanner(signal, async read => {
    const focused = area !== wholePlan;
    const canvas = photoCanvas(photo, area, focused);
    const lines = await read(canvas);
    signal.throwIfAborted();
    const bounds = { ...area, width: canvas.width, height: canvas.height };
    const labels = locateCabinetLabels(lines, bounds);
    const modules = structuredClone(project.modules);
    const annotations = evidenceAnnotations(lines, area, canvas, project.annotations);
    let added = 0;
    if (focused) {
      let result = readCabinet(lines, targetId || undefined);
      if (!result.warnings.length && Object.keys(result.details).length <= 1) {
        const alternate = readCabinet(await read(canvas, '6', true), targetId || result.id);
        if (!alternate.warnings.length && Object.keys(alternate.details).length > Object.keys(result.details).length) {
          result = { ...alternate, id: alternate.id ?? result.id };
        }
      }
      const id = targetId || result.id;
      const index = modules.findIndex(cabinet => cabinet.id === id);
      if (index >= 0) modules[index] = applyCabinetScan(modules[index], result);
      else if (labels.length <= 1) {
        const cabinet = newModule(id || nextCabinetId(modules));
        modules.push({ ...applyCabinetScan(cabinet, result), area });
        added++;
      }
      return { modules, annotations, added, message: result.warnings[0] };
    }

    const { areas, unlabelled } = findCabinetAreas(canvas, labels, bounds);
    for (const label of labels.slice(0, 100)) {
      signal.throwIfAborted();
      const index = modules.findIndex(cabinet => cabinet.id === label.id);
      if (index >= 0) continue;
      const outline = areas.get(label.id);
      let draft = cabinetFromLabel(label);
      if (outline) {
        progress('Reading notes inside ' + label.id + '…');
        const focus = photoCanvas(photo, outline, true);
        try {
          const detail = readCabinet(await read(focus), label.id);
          draft = applyCabinetScan(draft, detail);
        } catch (error) {
          if (signal.aborted) throw error;
          draft.ocr.warnings.push('The cabinet area could not be read. Select it and use Read area to retry.');
        }
      } else {
        draft.ocr.warnings.push('The box is placed by the label. Adjust it to the cabinet edges.');
      }
      modules.push({ ...draft, area: outline ?? centerArea(label.x, label.y) });
      added++;
    }
    if (!modules.length) {
      for (const outline of unlabelled) {
        const draft = newModule(nextCabinetId(modules));
        modules.push({ ...draft, area: outline, note: 'Outline suggested from the image. Check this cabinet and its fittings.' });
        added++;
      }
    }
    return { modules, annotations, added };
  }, project.language);
}
