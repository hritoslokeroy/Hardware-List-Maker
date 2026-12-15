import {
  assemble, basketDimensions, examples, exportRows, initialRules, kinds,
  missingDetails, newModule, sources,
} from './hardware.js';
import { applyCabinetScan, cabinetFromLabel, findCabinetAreas, locateCabinetLabels, readCabinet } from './cabinet-scan.js';
import { withScanner } from './ocr.js';

const $ = id => document.getElementById(id);
const sketch = $('sketch');
const drawing = $('drawing');
const surface = $('plan-surface');
const moduleForm = $('module-form');
const itemForm = $('item-form');
const nameForm = $('name-form');
const examplesSelect = $('example-select');
const projects = new Map();
const units = { pc: 'pc', pair: 'pair', set: 'set', pack: 'pack' };
const accessoryNames = [
  '1 × 1 L bracket', '5/8″ screw', '25 mm screw', '30 mm screw', '36 mm screw',
  '50 mm screw', '36 mm mirror screw', 'PVC corner', 'PVC middle', 'PVC leg',
  'Aralite', 'Hetex', 'Microwave shelf bracket', 'PVC cutlery tray',
];

let db;
let project;
let tab = 'calculated';
let moduleIndex;
let moduleSeed;
let itemIndex;
let mode = '';
let crop = null;
let dragStart = null;
let cabinetSelection;
let activeScan;
let hardwareCabinet = '';
let toastTimer;

function sample(key) {
  const example = examples[key];
  return {
    key, name: example.name, modules: example.modules(), extras: [],
    rules: structuredClone(initialRules), checked: false, image: '',
  };
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('kitchen-hardware-maker', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function savedProjects() {
  return new Promise((resolve, reject) => {
    const request = db.transaction('projects').objectStore('projects').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function persist() {
  projects.set(project.key, project);
  if (!db) return;
  const transaction = db.transaction('projects', 'readwrite');
  const key = project.key;
  $('project-saved').textContent = 'Saving…';
  transaction.oncomplete = () => {
    if (project.key === key) $('project-saved').textContent = 'Saved locally';
  };
  transaction.onerror = () => notice('Could not save this project to your browser.');
  transaction.objectStore('projects').put(project);
}

function switchProject(next) {
  cancelScan();
  project = next;
  projects.set(next.key, next);
  try { localStorage.setItem('hardware-active-project', next.key); } catch { /* Storage can be disabled. */ }
  $('scan-result').hidden = true;
  $('project-saved').textContent = '';
  tab = 'calculated';
  hardwareCabinet = '';
  crop = null;
  setMode('');
  render();
}

function notice(message) {
  window.clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = window.setTimeout(() => { $('toast').hidden = true; }, 5500);
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function optionList(target, options, selected) {
  target.replaceChildren(...Object.entries(options).map(([value, label]) => new Option(label, value)));
  target.value = selected;
}

function button(text, className, action) {
  const result = node('button', text, className);
  result.type = 'button';
  result.addEventListener('click', action);
  return result;
}

function render() {
  const isSample = Boolean(examples[project.key]);
  optionList($('projects'), Object.fromEntries([...projects.values()].map(value => [value.key, value.name])), project.key);
  $('project-name').textContent = project.name;
  $('project-tag').textContent = isSample ? 'Sample project' : 'Client project';
  $('layout-subtitle').textContent = isSample ? 'Sample redrawn from the hand sketch' : 'Scan the layout, then review each cabinet and its parts';
  $('layout-tools').hidden = !project.image;
  $('scan').hidden = !project.image;
  drawing.hidden = Boolean(project.image);
  sketch.hidden = !project.image;
  if (project.image && sketch.getAttribute('src') !== project.image) sketch.src = project.image;
  $('plan-scale').textContent = isSample ? 'Diagram is illustrative' : 'Uploaded sketch';
  if (!project.image) drawSample(project.key);
  renderModules();
  renderTable();
  renderCrop();
}

function renderModules() {
  const count = project.modules.filter(module => module.confirmed).length;
  const all = project.modules.length;
  $('review-count').textContent = count + ' of ' + all + ' cabinets reviewed';
  $('review-progress').max = Math.max(1, all);
  $('review-progress').value = count;
  const pins = [];
  const areas = [];
  const rows = project.modules.map((module, index) => {
    const edit = () => { if (!activeScan && !mode) editModule(index); };
    if (module.area) {
      const area = node('span', undefined, module.areaMarked ? 'cabinet-area marked' : 'cabinet-area');
      positionBox(area, module.area);
      areas.push(area);
    }
    if (Number.isFinite(module.x) && Number.isFinite(module.y)) {
      const pin = button(module.id, 'pin' + (module.confirmed ? ' done' : ''), edit);
      pin.style.left = Math.max(4, Math.min(96, module.x * 100)) + '%';
      pin.style.top = Math.max(4, Math.min(96, module.y * 100)) + '%';
      pin.title = (module.name || kinds[module.kind]) + (module.confirmed ? ' · Reviewed' : ' · Needs review');
      pins.push(pin);
    }
    const row = button(undefined, 'module', edit);
    const copy = node('span', undefined, 'module-copy');
    const details = [kinds[module.kind]];
    if (module.width) details.push(module.width + ' mm');
    if (module.area) details.push('Area scanned');
    else if (module.confidence !== undefined && !module.confirmed) details.push('Label found');
    copy.append(node('strong', module.name || kinds[module.kind]), node('small', details.join(' · ')));
    row.append(node('span', module.id, 'module-id'), copy,
      node('span', module.confirmed ? 'Reviewed' : 'Review', 'badge ' + (module.confirmed ? 'reviewed' : 'pending')),
      node('span', '›', 'chevron'));
    return row;
  });
  $('modules').replaceChildren(...(rows.length ? rows : [node('p', 'Scan the sketch or draw around a cabinet to read it.', 'empty')]));
  $('plan-pins').replaceChildren(...pins);
  $('cabinet-areas').replaceChildren(...areas);
}

function cabinetOptions(first) {
  return { '': first, ...Object.fromEntries(project.modules.map(module => [module.id, module.id + ' · ' + (module.name || kinds[module.kind])])) };
}

function hardwareView() {
  const modules = hardwareCabinet ? project.modules.filter(module => module.id === hardwareCabinet) : project.modules;
  const extras = hardwareCabinet ? project.extras.filter(item => item.cabinetId === hardwareCabinet) : project.extras;
  const items = assemble(modules, project.rules, extras);
  const allReviewed = project.modules.length > 0 && project.modules.every(module => module.confirmed);
  return { items, allReviewed, ready: allReviewed && project.checked };
}

function renderTable() {
  const { items, allReviewed, ready } = hardwareView();
  const ref = tab === 'reference' && examples[project.key];
  optionList($('hardware-cabinet'), cabinetOptions('Whole project'), hardwareCabinet);
  $('item-count').textContent = (ref ? ref.reference.length : items.length) + ' items';
  $('hardware-status').textContent = ref ? 'Transcribed from the example sheet. Check uncertain quantities and units.'
    : hardwareCabinet ? 'Calculated fittings and manual additions for ' + hardwareCabinet + '.'
      : ready ? 'Cabinets and job-specific fittings reviewed.'
      : 'Draft quantities update as cabinets and fittings are reviewed.';
  $('hardware-tabs').hidden = !examples[project.key];
  $('hardware-filter').hidden = Boolean(ref) || !project.modules.length;
  $('completion-label').hidden = Boolean(ref) || Boolean(hardwareCabinet);
  $('completion').checked = project.checked;
  $('completion').disabled = !allReviewed;
  $('export').disabled = Boolean(ref) || !items.length;
  $('export').setAttribute('aria-label', hardwareCabinet ? 'Export ' + hardwareCabinet + ' CSV' : 'Export CSV');
  $('calculated-tab').classList.toggle('active', !ref);
  $('reference-tab').classList.toggle('active', Boolean(ref));
  $('calculated-tab').setAttribute('aria-pressed', String(!ref));
  $('reference-tab').setAttribute('aria-pressed', String(Boolean(ref)));
  const headings = node('tr');
  for (const title of ['Hardware item', 'Qty', 'Unit', ref ? 'Check against source' : 'Source', ...(ref ? [] : ['Status'])]) {
    const cell = node('th', title);
    cell.scope = 'col';
    headings.append(cell);
  }
  $('hardware-head').replaceChildren(headings);
  const rows = (ref ? ref.reference : items.map(item => [
    item.item, item.quantity, item.unit, item.sources.join(', '), item.draftQuantity,
  ])).map(([item, quantity, unit, source, draft]) => {
    const row = node('tr');
    const title = node('th', item);
    title.scope = 'row';
    row.append(title, node('td', quantity), node('td', unit), node('td', source ?? '—'));
    if (!ref) {
      const status = node('td');
      status.append(node('span', draft ? draft + ' to review' : 'Reviewed', 'badge ' + (draft ? 'pending' : 'reviewed')));
      row.append(status);
    }
    return row;
  });
  if (!rows.length) {
    const row = node('tr');
    const cell = node('td', 'Add cabinet details or a manual item to build the list.');
    cell.colSpan = 5;
    row.append(cell);
    rows.push(row);
  }
  $('hardware-rows').replaceChildren(...rows);
  const manual = project.extras.flatMap((item, index) => {
    if (hardwareCabinet && item.cabinetId !== hardwareCabinet) return [];
    const label = item.item + ' · ' + item.quantity + ' ' + item.unit + (item.cabinetId ? ' · ' + item.cabinetId : '');
    return [button(label + ' ✎', 'button outline compact', () => editItem(index))];
  });
  $('manual-items').hidden = Boolean(ref) || !manual.length;
  $('manual-rows').replaceChildren(...manual);
}

function changed() {
  project.checked = false;
  persist();
  render();
}

function editModule(index, details) {
  moduleIndex = index;
  const base = index === undefined ? newModule(nextId()) : project.modules[index];
  const defaults = newModule();
  moduleSeed = { ...defaults, ...base, ...details };
  const form = moduleForm.elements;
  for (const field of Object.keys(defaults)) {
    const control = form.namedItem(field);
    if (!control) continue;
    if (control.type === 'checkbox') control.checked = Boolean(moduleSeed[field]);
    else control.value = moduleSeed[field] ?? defaults[field];
  }
  $('module-dialog-title').textContent = index === undefined ? 'Add cabinet' : 'Review ' + moduleSeed.id;
  $('module-error').hidden = true;
  $('delete-module').hidden = index === undefined;
  $('cabinet-scan-actions').hidden = !project.image;
  $('rescan-cabinet').hidden = !moduleSeed.area;
  renderCabinetEvidence(moduleSeed.ocr);
  renderCabinetHardware();
  $('module-dialog').showModal();
}

function renderCabinetEvidence(ocr) {
  $('cabinet-evidence').hidden = !ocr;
  if (!ocr) return;
  $('cabinet-readings').textContent = ocr.readings.length
    ? ocr.readings.join(' · ')
    : 'No hardware details read. Check the drawing and fill in the cabinet details below.';
  $('cabinet-warnings').replaceChildren(...ocr.warnings.map(warning => node('li', warning)));
  $('cabinet-warnings').hidden = !ocr.warnings.length;
  $('cabinet-text-lines').replaceChildren(...ocr.evidence.map(text => node('li', text)));
  $('cabinet-text').hidden = !ocr.evidence.length;
  $('cabinet-text').open = false;
}

function renderCabinetHardware() {
  const cabinet = readModuleForm();
  const previousId = moduleIndex === undefined ? null : project.modules[moduleIndex].id;
  const extras = previousId ? project.extras.filter(item => item.cabinetId === previousId) : [];
  const items = assemble([cabinet], project.rules, extras);
  const missing = missingDetails(cabinet);
  $('cabinet-missing').textContent = missing.length ? 'Still needed: ' + missing.join(', ') + '.'
    : items.length ? 'Check these quantities before confirming.' : 'No fittings selected for this cabinet.';
  $('cabinet-parts').replaceChildren(...items.map(item => node('li', item.item + ' · ' + item.quantity + ' ' + item.unit)));
}

function nextId() {
  const ids = new Set(project.modules.map(module => module.id.toUpperCase()));
  let next = 1;
  while (ids.has('C-' + next)) next++;
  return 'C-' + next;
}

function readModuleForm() {
  const form = new FormData(moduleForm);
  const module = { ...moduleSeed };
  for (const [name, raw] of form) {
    const value = raw.trim();
    module[name] = ['width', 'depth', 'doors', 'drawers', 'shelves', 'handles', 'slide', 'pulloutSlide'].includes(name) && value
      ? Number(value) : value;
  }
  for (const name of ['microwave', 'basket']) module[name] = form.has(name);
  module.id = module.id.toUpperCase();
  return module;
}

moduleForm.addEventListener('input', renderCabinetHardware);
moduleForm.addEventListener('submit', event => {
  event.preventDefault();
  const module = readModuleForm();
  module.confirmed = event.submitter?.value === 'reviewed';
  const invalid = !module.id || project.modules.some((entry, index) =>
    index !== moduleIndex && entry.id.toUpperCase() === module.id);
  const missing = missingDetails(module);
  const badSize = ['basketSize', 'pulloutSize'].some(name => module[name] && !basketDimensions(module[name]));
  const message = invalid ? 'Enter a unique cabinet ID.'
    : badSize ? 'Enter the size as width × depth in inches, for example 17 × 20.'
      : module.confirmed && missing.length ? 'Confirm these details first. ' + missing.join(', ') + '.' : '';
  if (message) {
    $('module-error').textContent = message;
    $('module-error').hidden = false;
    return;
  }
  if (moduleIndex === undefined) project.modules.push(module);
  else {
    const originalId = project.modules[moduleIndex].id;
    for (const item of project.extras) {
      if (item.cabinetId === originalId) item.cabinetId = module.id;
    }
    if (hardwareCabinet === originalId) hardwareCabinet = module.id;
    project.modules[moduleIndex] = module;
  }
  $('module-dialog').close();
  changed();
});

$('delete-module').addEventListener('click', () => {
  if (moduleIndex === undefined) return;
  const id = project.modules[moduleIndex].id;
  let moved = false;
  for (const item of project.extras) {
    if (item.cabinetId === id) {
      item.cabinetId = '';
      moved = true;
    }
  }
  if (moved) notice('Manual items for ' + id + ' moved to the whole-project list.');
  if (hardwareCabinet === id) hardwareCabinet = '';
  project.modules.splice(moduleIndex, 1);
  $('module-dialog').close();
  changed();
});

function editItem(index) {
  itemIndex = index;
  const extra = project.extras[index] ?? { item: '', quantity: 1, unit: 'pc' };
  optionList($('item-cabinet'), cabinetOptions('Whole project'), extra.cabinetId ?? (index === undefined ? hardwareCabinet : ''));
  for (const key of ['item', 'quantity', 'unit']) itemForm.elements.namedItem(key).value = extra[key];
  $('item-dialog-title').textContent = index === undefined ? 'Add hardware item' : 'Edit hardware item';
  $('delete-item').hidden = index === undefined;
  $('item-dialog').showModal();
}

itemForm.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(itemForm);
  const item = data.get('item').trim();
  if (!item) return;
  const extra = { item, quantity: Number(data.get('quantity')), unit: data.get('unit'), cabinetId: data.get('cabinetId') };
  if (itemIndex === undefined) project.extras.push(extra);
  else project.extras[itemIndex] = extra;
  $('item-dialog').close();
  tab = 'calculated';
  changed();
});

$('delete-item').addEventListener('click', () => {
  if (itemIndex === undefined) return;
  project.extras.splice(itemIndex, 1);
  $('item-dialog').close();
  changed();
});

function ruleField(label, control, name) {
  const field = node('label', label);
  control.name = name;
  field.append(control);
  return field;
}

function ruleRow(rule = { source: 'modules', item: '', unit: 'pc', rate: 1 }) {
  const row = node('div', undefined, 'rule-row');
  const source = node('select');
  optionList(source, sources, rule.source);
  const item = node('input');
  item.value = rule.item;
  item.required = true;
  item.maxLength = 120;
  const unit = node('select');
  optionList(unit, units, rule.unit);
  const rate = node('input');
  rate.type = 'number';
  rate.min = '1';
  rate.max = '1000';
  rate.required = true;
  rate.value = rule.rate;
  const remove = button('×', 'icon-button', () => row.remove());
  remove.setAttribute('aria-label', 'Remove rule');
  row.append(ruleField('Per', source, 'source'), ruleField('Hardware item', item, 'item'),
    ruleField('Unit', unit, 'unit'), ruleField('Qty', rate, 'rate'), remove);
  return row;
}

$('rules-button').addEventListener('click', () => {
  $('rule-rows').replaceChildren(...project.rules.map(ruleRow));
  $('rules-dialog').showModal();
});
$('add-rule').addEventListener('click', () => {
  const row = ruleRow();
  $('rule-rows').append(row);
  row.querySelector('input').focus();
});
$('rules-form').addEventListener('submit', event => {
  event.preventDefault();
  project.rules = [...$('rule-rows').children].map(row => {
    const value = name => row.querySelector('[name="' + name + '"]').value;
    return { source: value('source'), item: value('item').trim(), unit: value('unit'), rate: Number(value('rate')) };
  }).filter(rule => rule.item);
  $('rules-dialog').close();
  changed();
});

function saveCsv() {
  const { items, ready } = hardwareView();
  if (!items.length) return;
  const data = new Blob(['\uFEFF', exportRows(items, project.name, ready)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(data);
  const link = node('a');
  link.href = url;
  const label = [project.name, hardwareCabinet].filter(Boolean).join(' ');
  const name = label.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'kitchen';
  link.download = name + (ready ? '-hardware.csv' : '-hardware-draft.csv');
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice(ready ? 'Reviewed hardware list exported.' : 'Draft CSV exported with unconfirmed quantities marked.');
}

function toCanvas(source, angle = 0) {
  const ratio = Math.min(1, 2000 / Math.max(source.naturalWidth, source.naturalHeight));
  const width = Math.max(1, Math.round(source.naturalWidth * ratio));
  const height = Math.max(1, Math.round(source.naturalHeight * ratio));
  const canvas = node('canvas');
  [canvas.width, canvas.height] = angle ? [height, width] : [width, height];
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (angle) {
    ctx.translate(height, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

async function importSketch(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const name = file.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Client kitchen';
    switchProject({
      key: crypto.randomUUID?.() ?? 'client-' + Date.now(), name, rules: structuredClone(project.rules),
      image: toCanvas(image).toDataURL('image/jpeg', .9), modules: [], extras: [], checked: false,
    });
    persist();
    await scan();
  } catch {
    notice('Could not open that image. Try a JPG, PNG, WebP or BMP file.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function setMode(next) {
  mode = next;
  dragStart = null;
  cabinetSelection = undefined;
  surface.classList.toggle('editing', Boolean(mode));
  $('mark').setAttribute('aria-pressed', String(mode === 'mark'));
  $('crop').setAttribute('aria-pressed', String(mode === 'crop'));
  $('scan-cabinet').setAttribute('aria-pressed', String(mode === 'cabinet'));
}

function surfacePoint(event) {
  const rect = surface.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
  };
}

function cropBetween(start, end) {
  return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
    w: Math.abs(start.x - end.x), h: Math.abs(start.y - end.y) };
}

function renderCrop(active = crop) {
  $('crop-box').hidden = !active;
  $('clear-crop').hidden = !crop;
  if (!active) return;
  positionBox($('crop-box'), active);
}

function positionBox(element, area) {
  element.style.left = area.x * 100 + '%';
  element.style.top = area.y * 100 + '%';
  element.style.width = area.w * 100 + '%';
  element.style.height = area.h * 100 + '%';
}

surface.addEventListener('pointerdown', event => {
  if (!mode || !event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  dragStart = surfacePoint(event);
  surface.setPointerCapture(event.pointerId);
});
surface.addEventListener('pointermove', event => {
  if (dragStart && mode !== 'mark') renderCrop(cropBetween(dragStart, surfacePoint(event)));
});
surface.addEventListener('pointerup', event => {
  if (!dragStart) return;
  const point = surfacePoint(event);
  if (mode === 'mark') {
    setMode('');
    editModule(undefined, point);
  } else {
    const selected = cropBetween(dragStart, point);
    if (selected.w > .02 && selected.h > .02) {
      const cabinet = mode === 'cabinet';
      const target = cabinetSelection;
      setMode('');
      if (cabinet) {
        scanCabinet(selected, target, true);
      } else {
        crop = selected;
        notice('Scan area selected.');
      }
    } else {
      dragStart = null;
    }
    renderCrop();
  }
});
surface.addEventListener('pointercancel', () => {
  setMode('');
  renderCrop();
});

function scanCanvas(source, area, focused = false) {
  const canvas = node('canvas');
  const width = source.width * area.w;
  const height = source.height * area.h;
  const scale = focused ? Math.min(3, 2000 / Math.max(width, height), Math.max(1, 500 / Math.min(width, height))) : 1;
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.filter = 'grayscale(1) contrast(1.32)';
  context.drawImage(source, area.x * source.width, area.y * source.height,
    width, height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function updateScannerControls() {
  for (const id of ['scan', 'scan-cabinet', 'mark', 'crop', 'rotate', 'add-module']) {
    $(id).disabled = Boolean(activeScan);
  }
  $('scan').textContent = activeScan ? 'Scanning…' : '⌖  Scan sketch';
}

function cancelScan() {
  activeScan?.abort();
  activeScan = undefined;
  updateScannerControls();
}

async function runScan(message, work) {
  if (!project.image || activeScan) return;
  const controller = new AbortController();
  const { signal } = controller;
  activeScan = controller;
  updateScannerControls();
  $('scan-result').hidden = false;
  $('scan-notes').hidden = true;
  $('scan-message').textContent = message;
  try {
    await sketch.decode();
    signal.throwIfAborted();
    const source = toCanvas(sketch);
    const result = await withScanner(signal, read => work(source, read, signal));
    signal.throwIfAborted();
    return result;
  } catch (error) {
    if (!signal.aborted) $('scan-message').textContent = error.message || 'The sketch could not be read. Try scanning one cabinet.';
  } finally {
    if (activeScan === controller) {
      activeScan = undefined;
      updateScannerControls();
    }
  }
}

async function readArea(source, area, read, id, tryAnotherMode = false) {
  const image = scanCanvas(source, area, true);
  const result = readCabinet(await read(image), id);
  const fieldsRead = Object.keys(result.details).length;
  if (tryAnotherMode && fieldsRead <= 1 && !result.warnings.length) {
    const alternate = readCabinet(await read(image, '6', true), id ?? result.id);
    if (Object.keys(alternate.details).length > fieldsRead && !alternate.warnings.length) {
      return { ...alternate, id: alternate.id ?? result.id };
    }
  }
  return result;
}

function showScanText(lines) {
  $('scan-lines').replaceChildren(...lines.map(line => node('li', line.text + ' · ' + line.confidence + '%')));
  $('scan-notes').hidden = !lines.length;
  $('scan-notes').open = false;
}

async function scan() {
  const area = crop ?? { x: 0, y: 0, w: 1, h: 1 };
  setMode('');
  renderCrop();
  await runScan('Finding cabinet labels in the sketch…', async (source, read, signal) => {
    const canvas = scanCanvas(source, area);
    const lines = await read(canvas);
    signal.throwIfAborted();
    const bounds = { ...area, width: canvas.width, height: canvas.height };
    const labels = locateCabinetLabels(lines, bounds);
    const areas = findCabinetAreas(canvas, labels, bounds);
    let added = 0;
    let scanned = 0;
    for (const label of labels) {
      signal.throwIfAborted();
      const index = project.modules.findIndex(entry => entry.id === label.id);
      const outline = areas.get(label.id);
      if (index !== -1 && (project.modules[index].area || !outline || project.modules[index].confirmed)) continue;
      let cabinet = index === -1 ? cabinetFromLabel(label) : project.modules[index];
      if (outline) {
        $('scan-message').textContent = 'Reading cabinet ' + label.id + '…';
        try {
          const result = await readArea(source, outline, read, label.id, true);
          signal.throwIfAborted();
          cabinet = { ...applyCabinetScan(cabinet, result), area: outline };
          scanned++;
        } catch (error) {
          if (signal.aborted) throw error;
          cabinet = { ...cabinet, ocr: {
            ...(cabinet.ocr ?? { readings: [], evidence: [], warnings: [] }),
            warnings: ['The cabinet area could not be read. Select it and try scanning again.'],
          } };
        }
      }
      if (index === -1) {
        project.modules.push(cabinet);
        added++;
      } else {
        project.modules[index] = cabinet;
      }
      changed();
    }
    showScanText(lines);
    const status = added ? added + ' new cabinet label' + (added === 1 ? '' : 's') + ' found.' : 'No new cabinet IDs found.';
    $('scan-message').textContent = status + (scanned ? ' Scanned ' + scanned + ' cabinet area' + (scanned === 1 ? '.' : 's.') : '') +
      ' To read a missed or unclear cabinet, select Scan a cabinet and draw around it.';
  });
}

function beginCabinetArea(target) {
  setMode('cabinet');
  cabinetSelection = target;
  surface.scrollIntoView({ block: 'nearest' });
  notice('Drag around one cabinet and include its notes and dimensions.');
}

async function scanCabinet(area, target, marked) {
  const expectedId = target?.index === undefined ? undefined : target.cabinet.id;
  const result = await runScan('Reading the selected cabinet…', (source, read) =>
    readArea(source, area, read, expectedId, true));
  if (!result) {
    if (target && target.project === project && !activeScan) editModule(target.index, target.cabinet);
    return;
  }
  const sameId = project.modules.findIndex(cabinet => cabinet.id === result.id);
  const inArea = project.modules.flatMap((cabinet, index) =>
    cabinet.x >= area.x && cabinet.x <= area.x + area.w &&
    cabinet.y >= area.y && cabinet.y <= area.y + area.h ? [index] : []);
  const matched = sameId === -1 && !result.id && !result.warnings.length && inArea.length === 1 ? inArea[0] : sameId;
  const index = target ? target.index : matched === -1 ? undefined : matched;
  const seed = target?.cabinet ?? project.modules[index] ?? newModule(result.id ?? nextId());
  const scanned = applyCabinetScan(seed, result);
  if (target && target.index === undefined && result.id && sameId === -1 && target.cabinet.id === nextId()) {
    scanned.id = result.id;
  }
  scanned.area = area;
  scanned.areaMarked = marked;
  scanned.x = area.x + area.w / 2;
  scanned.y = area.y + area.h / 2;
  $('scan-message').textContent = 'Check the readings and hardware for ' + scanned.id + '.';
  editModule(index, scanned);
}

async function rotateSketch() {
  const key = project.key;
  try {
    await sketch.decode();
    if (key !== project.key) return;
    project.image = toCanvas(sketch, 90).toDataURL('image/jpeg', .9);
    for (const module of project.modules) {
      if (Number.isFinite(module.x) && Number.isFinite(module.y)) {
        [module.x, module.y] = [1 - module.y, module.x];
      }
      if (module.area) {
        const { x, y, w, h } = module.area;
        module.area = { x: 1 - y - h, y: x, w: h, h: w };
      }
    }
    cancelScan();
    $('scan-result').hidden = true;
    crop = null;
    setMode('');
    persist();
    render();
  } catch {
    notice('Could not rotate the sketch.');
  }
}

function drawSample(key) {
  const ctx = drawing.getContext('2d');
  const W = drawing.width;
  const H = drawing.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#f5f3ff';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#e8e4f8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 12; x < W; x += 25) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = 15; y < H; y += 25) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();

  const first = key === 'sample-one';
  const rightReturn = key === 'sample-four' || key === 'sample-five';
  const start = rightReturn ? .17 : .15;
  const end = .87;
  const top = first ? .27 : .30;
  const lower = first ? .88 : .84;
  const side = rightReturn ? .71 : .15;
  const inner = rightReturn ? .87 : .33;
  const fill = '#e8e2fa';
  const outline = '#746995';
  function box(x, y, width, height, color = fill) {
    ctx.fillStyle = color;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2;
    ctx.fillRect(x * W, y * H, width * W, height * H);
    ctx.strokeRect(x * W, y * H, width * W, height * H);
  }
  function line(x, y, endX, endY, color = outline) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.moveTo(x * W, y * H);
    ctx.lineTo(endX * W, endY * H);
    ctx.stroke();
  }
  function text(words, x, y, size = 16) {
    ctx.font = '600 ' + size + 'px Segoe UI, sans-serif';
    ctx.fillStyle = '#625587';
    ctx.textAlign = 'center';
    ctx.fillText(words, x * W, y * H);
  }

  box(start, top, end - start, .16);
  box(side, top + .16, inner - side, lower - top - .16);
  for (const x of first ? [.33, .46, .64, .77] : [.33, .49, .65, .74]) line(x, top, x, top + .16);
  for (const y of [.55, .69, .78]) line(side, y, inner, y);
  const sinkX = first ? .67 : rightReturn ? .73 : .175;
  const sinkY = first ? .296 : .73;
  box(sinkX, sinkY, .11, .095, '#f8f6ff');
  line(sinkX + .075, sinkY, sinkX + .075, sinkY + .095);
  ctx.setLineDash([5, 4]);
  if (first) {
    box(.61, .62, .32, .16, '#eeeafa');
    line(.76, .62, .76, .78);
  } else {
    box(.22, .093, .20, .12, '#eeeafa');
    if (key !== 'sample-five') box(.63, .093, .22, .12, '#eeeafa');
    if (key === 'sample-four') {
      box(.43, .093, .16, .12, '#eeeafa');
      box(.25, .65, .20, .15, '#eeeafa');
    }
    if (key === 'sample-five') box(.42, .65, .19, .15, '#eeeafa');
  }
  ctx.setLineDash([]);
  text('BASE CABINETS', .50, top - .036);
  if (first) {
    text('WALL CABINETS', .77, .586);
    text('SINK', .74, .495, 13);
    text('3 DRAWERS', .24, .845, 13);
    text('CORNER', .405, .49, 13);
  } else {
    text('WALL CABINETS', .52, .07);
  }
}

for (const close of document.querySelectorAll('dialog .close')) {
  close.addEventListener('click', () => close.closest('dialog').close());
}
for (const nav of document.querySelectorAll('nav a')) {
  nav.addEventListener('click', () => {
    for (const link of document.querySelectorAll('nav a')) link.classList.toggle('active', nav === link);
  });
}

optionList($('kinds'), kinds, 'unknown');
const catalog = node('datalist');
catalog.id = 'hardware-catalog';
catalog.append(...accessoryNames.map(item => new Option(item, item)));
itemForm.append(catalog);
itemForm.elements.namedItem('item').setAttribute('list', catalog.id);
$('load-example').addEventListener('click', () => {
  const key = examplesSelect.value;
  if (!examples[key]) {
    examplesSelect.focus();
    return;
  }
  switchProject(projects.get(key) ?? sample(key));
  persist();
});
$('projects').addEventListener('change', event => switchProject(projects.get(event.target.value)));
$('rename').addEventListener('click', () => {
  nameForm.elements.namedItem('name').value = project.name;
  $('name-dialog').showModal();
});
nameForm.addEventListener('submit', event => {
  event.preventDefault();
  const name = nameForm.elements.namedItem('name').value.trim();
  if (!name) return;
  project.name = name;
  $('name-dialog').close();
  persist();
  render();
});
$('import-button').addEventListener('click', () => $('image-input').click());
$('image-input').addEventListener('change', event => {
  importSketch(event.target.files[0]);
  event.target.value = '';
});
$('scan-cabinet').addEventListener('click', () => {
  if (mode === 'cabinet') {
    setMode('');
    renderCrop();
  } else {
    beginCabinetArea();
  }
});
$('select-cabinet-area').addEventListener('click', () => {
  const target = { index: moduleIndex, cabinet: readModuleForm(), project };
  $('module-dialog').close();
  beginCabinetArea(target);
});
$('rescan-cabinet').addEventListener('click', () => {
  const target = { index: moduleIndex, cabinet: readModuleForm(), project };
  $('module-dialog').close();
  scanCabinet(target.cabinet.area, target, Boolean(target.cabinet.areaMarked));
});
$('mark').addEventListener('click', () => {
  setMode(mode === 'mark' ? '' : 'mark');
  if (mode) notice('Click the cabinet location on the sketch.');
});
$('crop').addEventListener('click', () => {
  setMode(mode === 'crop' ? '' : 'crop');
  if (mode) notice('Drag around the area you want to scan.');
});
$('clear-crop').addEventListener('click', () => {
  crop = null;
  setMode('');
  renderCrop();
});
$('rotate').addEventListener('click', rotateSketch);
$('scan').addEventListener('click', scan);
$('add-module').addEventListener('click', () => editModule());
$('add-hardware').addEventListener('click', () => editItem());
$('export').addEventListener('click', saveCsv);
$('hardware-cabinet').addEventListener('change', event => {
  hardwareCabinet = event.target.value;
  renderTable();
});
$('calculated-tab').addEventListener('click', () => { tab = 'calculated'; renderTable(); });
$('reference-tab').addEventListener('click', () => { tab = 'reference'; renderTable(); });
$('completion').addEventListener('change', event => {
  project.checked = event.target.checked;
  persist();
  renderTable();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && mode) {
    const target = cabinetSelection;
    setMode('');
    renderCrop();
    if (target?.project === project) editModule(target.index, target.cabinet);
  }
});

let active;
try {
  db = await openDatabase();
  for (const saved of await savedProjects()) projects.set(saved.key, saved);
  active = localStorage.getItem('hardware-active-project');
} catch {
  notice('Local storage is unavailable. Export your list before closing this page.');
}
switchProject(projects.get(active) ?? projects.get('sample-one') ?? sample('sample-one'));
if (!projects.has(active)) persist();
