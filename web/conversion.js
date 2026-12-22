import { applyCabinetScan, cabinetFromLabel, findCabinetAreas, locateCabinetLabels, overlapsBox, readCabinet } from './cabinet-scan.js';
import { drawerFittingOutlines, matchCutListOutlines } from './cabinet-match.js';
import { areaOf } from './diagram.js';
import { applyCutList, cutListFittingCandidate, cutListId } from './cut-list.js';
import { applyFittingCallout, readFittingCallout } from './fitting-scan.js';
import { newModule } from './hardware.js';
import { withScanner } from './ocr.js';
import { uid } from './projects.js';
import { cutListSketchHints, reviewedSketch } from './reviewed-sketch.js';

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

async function convertArea(read, canvas, lines, project, area, targetId) {
  const modules = structuredClone(project.modules);
  const annotations = evidenceAnnotations(lines, area, canvas, project.annotations);
  const expectedId = cutListId(targetId) || targetId || undefined;
  let result = readCabinet(lines, expectedId);
  if (!result.warnings.length && Object.keys(result.details).length <= 1) {
    const alternate = readCabinet(await read(canvas, '6', true), expectedId || result.id);
    if (!alternate.warnings.length && Object.keys(alternate.details).length > Object.keys(result.details).length) {
      result = { ...alternate, id: alternate.id ?? result.id };
    }
  }
  const id = targetId || result.id;
  const index = modules.findIndex(cabinet => cabinet.id === id || (project.cutList && cutListId(cabinet.id) === id));
  let added = 0;
  if (index >= 0) {
    const cabinet = modules[index];
    modules[index] = applyCabinetScan(cabinet.unplaced ? { ...cabinet, area, unplaced: false } : cabinet, result);
  } else if (project.cutList) {
    return { modules, annotations, added, message: 'Select an existing cut list cabinet or use Place on sketch to match this area.' };
  } else if (locateCabinetLabels(lines, { ...area, width: canvas.width, height: canvas.height }).length <= 1) {
    const cabinet = newModule(id || nextCabinetId(modules));
    modules.push({ ...applyCabinetScan(cabinet, result), area });
    added++;
  }
  return { modules, annotations, added, message: result.warnings[0] };
}

async function convertLayout({ photo, canvas, project, signal, progress, lines, read }) {
  const bounds = { ...wholePlan, width: canvas.width, height: canvas.height };
  const labels = locateCabinetLabels(lines, bounds).slice(0, 100);
  const modules = structuredClone(project.modules);
  const annotations = evidenceAnnotations(lines, wholePlan, canvas, project.annotations);
  progress('Tracing cabinet outlines…');
  const { areas, unlabelled, alternatives } = findCabinetAreas(canvas, labels, bounds, {
    includeAlternatives: Boolean(project.cutList && modules.some(cabinet => cabinet.unplaced)),
  });

  async function readOutline(cabinet, outline, labelled) {
    if (!read) return cabinet;
    progress('Reading notes inside ' + cabinet.id + '…');
    const x = Math.max(0, outline.x - outline.w * .06);
    const y = Math.max(0, outline.y - outline.h * .06);
    const w = Math.min(1, outline.x + outline.w * 1.06) - x;
    const h = Math.min(1, outline.y + outline.h * 1.06) - y;
    const focus = photoCanvas(photo, { x, y, w, h }, true);
    try {
      const readings = await read(focus);
      const details = readCabinet(readings, labelled ? cutListId(cabinet.id) || cabinet.id : undefined);
      const draft = applyCabinetScan(cabinet, details);
      if (!labelled && details.id && !modules.some(other => other.id === details.id)) {
        draft.id = details.id;
        draft.sketchOutline = false;
      }
      return draft;
    } catch {
      signal.throwIfAborted();
      // Keep the traced outlines even when the OCR worker stops responding.
      read = undefined;
      const details = {
        details: {}, evidence: [],
        warnings: ['The writing could not be read. Use Read area to retry this cabinet.'],
      };
      return applyCabinetScan(cabinet, details);
    }
  }

  for (const label of labels) {
    signal.throwIfAborted();
    const current = modules.find(cabinet => (cabinet.cutList?.id || cutListId(cabinet.id)) === label.id);
    if (current && !current.unplaced) continue;
    if (project.cutList && !current) continue;
    const outline = areas.get(label.id);
    if (current && !outline) continue;
    const box = outline ?? centerArea(label.x, label.y);
    if (modules.some(cabinet => !cabinet.unplaced && overlapsBox(areaOf(cabinet), box))) continue;
    let draft = current ? applyCabinetScan(current, readCabinet([label.line], label.id)) : cabinetFromLabel(label);
    if (outline) draft = await readOutline(draft, outline, true);
    else draft.ocr.warnings.push('The box is placed by the label. Adjust it to the cabinet edges.');
    if (current) modules[modules.indexOf(current)] = { ...draft, area: box, unplaced: false, sketchGenerated: current.sketchGenerated !== false };
    else modules.push({ ...draft, area: box, sketchGenerated: true });
  }
  for (const outline of project.cutList ? [] : unlabelled) {
    signal.throwIfAborted();
    if (modules.some(cabinet => overlapsBox(areaOf(cabinet), outline))) continue;
    const id = nextCabinetId(modules);
    const draft = await readOutline({ ...newModule(id), sketchOutline: true }, outline, false);
    modules.push({
      ...draft, area: outline, sketchGenerated: true,
      note: 'Outline suggested from the photo. Check this cabinet and its fittings.',
    });
  }
  if (alternatives.length) {
    progress('Matching outlines to the cut list…');
    const matched = matchCutListOutlines(modules, alternatives, canvas.width / canvas.height);
    for (const { cabinet, area, frontAxis, reason } of matched) {
      signal.throwIfAborted();
      const draft = await readOutline(cabinet, area, true);
      const ocr = draft.ocr ?? { readings: [], evidence: [], warnings: [] };
      ocr.readings = [reason, ...ocr.readings];
      modules[modules.indexOf(cabinet)] = {
        ...draft, ocr, area, frontAxis, unplaced: false, sketchGenerated: cabinet.sketchGenerated !== false,
      };
    }
  }
  if (project.cutList && read) {
    for (const [index, cabinet] of modules.entries()) {
      const fitting = cutListFittingCandidate(cabinet, { includeUnplaced: true });
      if (!fitting) continue;
      if (cabinet.unplaced && (fitting === 'pullout' || modules.some(other => other !== cabinet &&
          other.unplaced && other.drawers === cabinet.drawers &&
          cutListFittingCandidate(other, { includeUnplaced: true }) === fitting))) continue;
      signal.throwIfAborted();
      progress('Checking fitting labels in ' + cabinet.id + '…');
      try {
        if (fitting === 'pullout' && cabinet.pullout) {
          modules[index] = applyFittingCallout(cabinet, fitting, '');
          continue;
        }
        const regions = cabinet.unplaced
          ? drawerFittingOutlines(cabinet, alternatives, canvas.width / canvas.height,
            modules.filter(other => !other.unplaced).map(areaOf))
          : [{ area: areaOf(cabinet), frontAxis: cabinet.frontAxis }];
        for (const { area, frontAxis } of regions) {
          const callout = await readFittingCallout(read, photo, area, fitting, { frontAxis, drawers: cabinet.drawers });
          if (!callout) continue;
          modules[index] = applyFittingCallout({ ...cabinet, area, frontAxis, unplaced: false, sketchGenerated: true }, fitting, callout);
          break;
        }
      } catch {
        signal.throwIfAborted();
        break;
      }
    }
  }
  const added = modules.length - project.modules.length;
  const cutListCabinets = modules.filter(cabinet => cabinet.cutList);
  const unplaced = cutListCabinets.filter(cabinet => cabinet.unplaced).length;
  const unclassified = cutListCabinets.filter(cabinet => cabinet.kind === 'unknown').length;
  return { modules, annotations, added,
    message: project.cutList
      ? (cutListCabinets.length - unplaced) + ' of ' + cutListCabinets.length + ' cut list cabinets placed · ' +
        unplaced + ' to place · ' + unclassified + ' types to check.'
      : undefined,
  };
}

export async function convertPhoto(photo, project, signal, progress, area = wholePlan, targetId = '') {
  const focused = area !== wholePlan;
  if (!focused && project.cutList && project.modules.some(cabinet => cabinet.cutList && cabinet.unplaced)) {
    const hints = cutListSketchHints(photo);
    if (hints.size) {
      const cabinets = project.modules.filter(cabinet => cabinet.cutList).map(cabinet => cabinet.cutList);
      const linked = new Set([...project.extras, ...project.annotations].map(entry => entry.cabinetId).filter(Boolean));
      return {
        modules: applyCutList(project.modules, { cabinets }, hints, linked), annotations: project.annotations, added: 0,
        message: 'Matched cut list cabinets to the reviewed sketch. Open Hardware list to check the draft.',
      };
    }
  }
  if (!focused && !project.cutList) {
    const reviewed = reviewedSketch(photo);
    if (reviewed && project.modules.length) {
      return {
        modules: project.modules, annotations: project.annotations, added: 0,
        message: 'This sketch has an editable layout. Use Read area to check writing in one cabinet.',
      };
    }
    if (reviewed) {
      const added = reviewed.modules.length;
      return {
        modules: reviewed.modules, annotations: [...project.annotations, ...reviewed.annotations], added,
        message: 'Matched the previously reviewed sketch. ' + added + ' editable cabinets and ' +
          reviewed.annotations.length + ' measurements or notes placed. Open Hardware list for the draft quantities.',
      };
    }
  }
  const canvas = photoCanvas(photo, area, focused);
  let readWriting = false;
  try {
    return await withScanner(signal, async read => {
      const lines = await read(canvas);
      signal.throwIfAborted();
      readWriting = true;
      if (focused) return convertArea(read, canvas, lines, project, area, targetId);
      return convertLayout({ photo, canvas, project, signal, progress, lines, read });
    }, project.language);
  } catch (error) {
    if (signal.aborted || focused || readWriting) throw error;
    const result = await convertLayout({ photo, canvas, project, signal, progress, lines: [] });
    return {
      ...result,
      message: result.message ? result.message + ' ' + error.message : result.added
        ? result.added + ' cabinet outlines added. ' + error.message + ' Check dimensions and fittings in the layout.'
        : error.message,
    };
  }
}
