import { applyReviewedQuantities, assemble, baseKinds, basketDimensions, cabinetNumberFields, cornerKinds, exportRows, hardwareNameKey, hardwareQuantityKey, isFittedCabinet, kinds, missingDetails, newModule, sources, upperKinds } from './hardware.js';
import { createExample, examples } from './examples.js';
import { drawPlan, areaOf, hitObject } from './diagram.js';
import { convertPhoto, nextCabinetId, wholePlan } from './conversion.js';
import { applyCutList, cutListFittingCandidate } from './cut-list.js';
import { readCutListPDF } from './cut-list-pdf.js';
import { emptyProject, normalizeProject, openProjectDatabase, readProjects, saveProject, uid } from './projects.js';
import { cutListSketchHints } from './reviewed-sketch.js';

const $ = id => document.getElementById(id);
const plan = $('plan');
const cabinetForm = $('cabinet-form');
const annotationForm = $('annotation-form');
const itemForm = $('item-form');
const quantityForm = $('quantity-form');
const nameForm = $('name-form');
const importDialog = $('project-import-dialog');
const importForm = $('project-import-form');
const exampleById = new Map(examples.map(example => [example.id, example]));
const projects = new Map();
const units = { pc: 'pc', pair: 'pair', set: 'set', pack: 'pack' };

let db;
let project;
let photo;
let currentView = 'layout';
let objectView = 'cabinet';
let selected = '';
let mode = '';
let drag;
let scan;
let cabinetEdit;
let annotationEdit;
let itemEdit;
let quantityEdit;
let filter = '';
let toastTimer;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(label, className, action) {
  const element = node('button', label, className);
  element.type = 'button';
  element.addEventListener('click', action);
  return element;
}

function options(control, choices, value) {
  control.replaceChildren(...Object.entries(choices).map(([key, label]) => new Option(label, key)));
  control.value = value;
}

function notice(text) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000);
}

function persist(hardwareChanged = false) {
  if (hardwareChanged) project.checked = false;
  const key = project.key;
  projects.set(key, project);
  if (!db) return;
  saveProject(db, project).catch(() => {
    if (project.key === key) notice('Could not save locally. Save a project backup to keep these changes.');
  });
}

function setPhoto() {
  photo = undefined;
  if (!project.image) return;
  const image = new Image();
  image.onload = () => {
    if (photo !== image) return;
    if (!project.aspect || project.aspect === 1.5) project.aspect = image.naturalWidth / image.naturalHeight;
    draw();
    if (currentView === 'hardware') renderHardware();
  };
  image.onerror = () => {
    if (photo !== image) return;
    photo = undefined;
    render();
  };
  photo = image;
  image.src = project.image;
}

function switchProject(next) {
  scan?.abort();
  scan = undefined;
  updateScanButtons(false);
  project = next;
  projects.set(next.key, next);
  try { localStorage.setItem('hardware-active-project', next.key); } catch { /* Data stays in the open workspace. */ }
  currentView = 'layout';
  objectView = 'cabinet';
  selected = '';
  filter = '';
  $('underlay').checked = Boolean(project.image);
  $('scan-status').hidden = true;
  $('zoom').value = '100';
  plan.style.width = '100%';
  setPhoto();
  setMode('');
  render();
}

function setTab(id, active) {
  $(id).classList.toggle('active', active);
  $(id).setAttribute('aria-pressed', String(active));
}

function render() {
  const sample = exampleById.get(project.sample);
  $('project-type').textContent = sample ? 'Example project' : 'Kitchen project';
  $('project-title').textContent = project.name;
  $('project-meta').textContent = project.modules.length + ' cabinets · ' + project.annotations.length + ' measurements and notes' +
    (project.cutList ? ' · Cut list ' + project.cutList.name : '') +
    (sample ? ' · ' + sample.subtitle : '');
  const links = [...projects.values()].map(item => {
    const link = button(item.name, 'project-link' + (item.key === project.key ? ' active' : ''), () => switchProject(item));
    link.title = item.name;
    if (item.key === project.key) link.setAttribute('aria-current', 'true');
    return link;
  });
  $('project-list').replaceChildren(...links);
  $('reference-tab').hidden = !sample;
  $('attach-layout').hidden = Boolean(photo);
  for (const view of ['layout', 'hardware', 'reference']) {
    $(view).hidden = currentView !== view;
    setTab(view + '-tab', currentView === view);
  }
  $('underlay-label').hidden = !project.image;
  $('language-label').hidden = !project.image;
  $('language').value = project.language || 'eng';
  for (const id of ['convert', 'rescan', 'rotate']) $(id).hidden = !project.image;
  $('convert').textContent = project.cutList ? 'Match cabinets' : 'Convert sketch';
  $('plan-scale').textContent = project.image ? 'Editable trace of the sketch' : 'Dimensions shown in mm';
  renderObjects();
  draw();
  if (currentView === 'hardware') renderHardware();
  if (currentView === 'reference' && sample) renderComparison(sample);
}

function draw() {
  drawPlan(plan, project, {
    photo, selected, showSketch: $('underlay').checked,
    selectionBox: drag?.box,
  });
}

function renderObjects() {
  const reviewed = project.modules.filter(cabinet => cabinet.confirmed).length;
  const unplaced = project.modules.filter(cabinet => cabinet.unplaced).length;
  const unclassified = project.modules.filter(cabinet => cabinet.kind === 'unknown').length;
  $('layout-progress').textContent = reviewed + ' of ' + project.modules.length + ' cabinets checked' +
    (unplaced ? ' · ' + unplaced + ' to place' : '') +
    (unclassified ? ' · ' + unclassified + ' types to check' : '');
  setTab('cabinet-objects', objectView === 'cabinet');
  setTab('annotation-objects', objectView === 'annotation');
  const objects = objectView === 'cabinet' ? project.modules : project.annotations;
  const rows = objects.map(object => {
    const cabinet = objectView === 'cabinet';
    const label = cabinet ? object.name || kinds[object.kind] : object.text;
    const description = cabinet ? [object.width && 'W ' + object.width, object.depth && 'D ' + object.depth,
      object.height && 'H ' + object.height].filter(Boolean).join(' · ') ||
      (object.cutList?.parts.length ? object.cutList.parts.length + ' cut list rows · Check overall size' : 'Dimensions to check')
      : object.kind === 'dimension' ? 'Dimension' : 'Note';
    const review = cabinet ? object.confirmed : object.reviewed;
    const row = button(undefined, 'object' + (object.id === selected ? ' selected' : ''), () => {
      if (scan) return;
      selected = object.id;
      renderObjects();
      draw();
      if (cabinet) editCabinet(object);
      else editAnnotation(object);
    });
    const copy = node('span');
    copy.append(node('strong', label), node('small', description));
    row.append(node('span', cabinet ? object.id : object.kind === 'dimension' ? '↔' : '¶', 'object-code'),
      copy, node('span', cabinet && object.unplaced ? 'To place' : cabinet && object.kind === 'unknown' ? 'Set type' : review ? 'Checked' : 'Review',
        'badge ' + (review && !object.unplaced ? 'reviewed' : 'draft')));
    return row;
  });
  if (!rows.length) rows.push(node('p', objectView === 'cabinet'
    ? 'Draw a cabinet or import a sketch.'
    : 'Use Add annotation to place a note or measurement.', 'empty'));
  $('object-list').replaceChildren(...rows);
}

function chooseView(view) {
  currentView = view;
  setMode('');
  render();
}

function cabinetOptions(first) {
  return { '': first, ...Object.fromEntries(project.modules.map(cabinet => [
    cabinet.id, cabinet.id + ' · ' + (cabinet.name || kinds[cabinet.kind]),
  ])) };
}

function hardwareRequirement() {
  if (scan) return 'Wait for the current import or scan to finish.';
  const layout = Boolean(photo?.naturalWidth);
  const cutList = Boolean(project.cutList?.name);
  if (!layout && !cutList) return 'Add the layout image and cut list PDF to generate a hardware list.';
  if (!layout) return 'Add the layout image to generate a hardware list.';
  if (!cutList) return 'Add the cut list PDF to generate a hardware list.';
  return '';
}

function calculation() {
  const requirement = hardwareRequirement();
  if (requirement) return { items: [], allChecked: false, ready: false, requirement };
  const modules = filter ? project.modules.filter(cabinet => cabinet.id === filter) : project.modules;
  const extras = filter ? project.extras.filter(item => item.cabinetId === filter) : project.extras;
  const calculated = assemble(modules, project.rules, extras, project.semiModular, {
    includeKitchenConsumables: !filter, screwsByFront: project.screwsByFront,
  });
  const items = filter ? calculated : applyReviewedQuantities(calculated, project.reviewedQuantities);
  const allChecked = project.modules.length > 0 && project.modules.every(cabinet => cabinet.confirmed) &&
    items.every(item => !item.needsSize);
  return { items, allChecked, ready: allChecked && project.checked };
}

function tableRow(heading, values) {
  const row = node('tr');
  const name = node('th', heading);
  name.scope = 'row';
  row.append(name);
  for (const value of values) {
    const cell = node('td');
    cell.append(value instanceof Node ? value : String(value));
    row.append(cell);
  }
  return row;
}

function renderHardware() {
  const { items, allChecked, ready, requirement } = calculation();
  $('hardware-inputs').hidden = !requirement;
  $('hardware-controls').hidden = Boolean(requirement);
  $('hardware-table').hidden = Boolean(requirement);
  $('add-item').disabled = Boolean(requirement);
  $('export-csv').disabled = !items.length;
  if (requirement) {
    $('list-status').textContent = '';
    $('hardware-input-message').textContent = requirement;
    $('hardware-import').hidden = Boolean(scan);
    $('hardware-import').textContent = photo?.naturalWidth ? 'Add cut list PDF'
      : project.cutList ? 'Add layout image' : 'Import both files';
    $('hardware-rows').replaceChildren();
    $('manual-entries').hidden = true;
    return;
  }
  $('list-status').textContent = (ready ? 'Reviewed list' : 'Draft list') + ' · ' +
    (filter || 'Whole project') + ' · ' + items.length + ' item types';
  options($('cabinet-filter'), cabinetOptions('Whole project'), filter);
  $('semi-modular').checked = project.semiModular;
  $('check-order-label').hidden = Boolean(filter);
  $('check-order').disabled = !allChecked;
  $('check-order').checked = ready;
  const rows = items.map(item => {
    const quantity = filter ? item.quantity : button(item.quantity, 'quantity-button', () => editQuantity(item));
    if (!filter) quantity.setAttribute('aria-label', 'Review quantity for ' + item.item + ' (' + item.unit + ')');
    const status = item.needsSize ? 'Size to confirm' : item.calculatedQuantity !== undefined ? 'Reviewed quantity'
      : item.draftQuantity ? item.draftQuantity + ' to check' : 'Checked';
    return tableRow(item.item, [quantity, item.unit, item.sources.join(', '),
      node('span', status, 'badge ' + (item.draftQuantity ? 'draft' : 'reviewed'))]);
  });
  if (!rows.length) {
    const hint = project.modules.length
      ? 'Choose each cabinet’s type and fittings in the layout to calculate its hardware.'
      : 'Import a sketch, draw a cabinet or add an item.';
    rows.push(tableRow('No hardware yet', ['—', '—', hint, '']));
  }
  $('hardware-rows').replaceChildren(...rows);
  const manual = project.extras.flatMap((item, index) => filter && item.cabinetId !== filter ? []
    : [button(item.item + ' · ' + item.quantity + ' ' + item.unit, 'button outline compact', () => editItem(index))]);
  $('manual-entries').hidden = !manual.length;
  $('manual-rows').replaceChildren(...manual);
}

function renderComparison(example) {
  const requirement = hardwareRequirement();
  $('example-note').textContent = [example.note, requirement].filter(Boolean).join(' ');
  const calculated = requirement ? [] : assemble(project.modules, project.rules, project.extras, project.semiModular, {
    screwsByFront: project.screwsByFront,
  });
  const rows = example.reference.map(([item, quantity, unit, remark]) => {
    const matchingNames = calculated.filter(entry => hardwareNameKey(entry.item) === hardwareNameKey(item));
    const candidate = unit ? matchingNames.find(entry => entry.unit === unit) : matchingNames.length === 1 && matchingNames[0];
    const compare = candidate && candidate.quantity !== quantity ? 'Check quantity against the sheet.' : '';
    const note = [remark, !unit && 'Verify the sheet unit.', !unit && candidate && 'App unit is ' + candidate.unit + '.', compare].filter(Boolean).join(' ');
    return tableRow(item, [quantity, unit || 'Review', candidate ? candidate.quantity : '—', note || '—']);
  });
  $('comparison-rows').replaceChildren(...rows);
}

function fileName(extension, suffix = '') {
  const stem = project.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'Kitchen';
  return stem + suffix + extension;
}

function download(data, name) {
  const url = URL.createObjectURL(data);
  const link = node('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function editCabinet(cabinet) {
  cabinetEdit = { id: project.modules.includes(cabinet) ? cabinet.id : '', cabinet: { ...cabinet } };
  for (const key of Object.keys(newModule())) {
    const control = cabinetForm.elements.namedItem(key);
    if (!control) continue;
    if (control.type === 'checkbox') control.checked = Boolean(cabinet[key]);
    else control.value = cabinet[key] ?? '';
  }
  $('cabinet-title').textContent = (cabinetEdit.id ? 'Edit ' : 'Add ') + cabinet.id;
  $('remove-cabinet').hidden = !cabinetEdit.id;
  $('place-cabinet').hidden = !cabinetEdit.id || !cabinet.unplaced || !project.image;
  $('cabinet-error').hidden = true;
  $('cabinet-evidence').hidden = !cabinet.ocr;
  $('ocr-readings').textContent = cabinet.ocr?.readings.join(' · ') || 'Check the parts and dimensions on the sketch.';
  $('ocr-warnings').replaceChildren(...(cabinet.ocr?.warnings ?? []).map(warning => node('li', warning)));
  $('ocr-warnings').hidden = !cabinet.ocr?.warnings.length;
  $('ocr-text').replaceChildren(...(cabinet.ocr?.evidence ?? []).map(line => node('li', line)));
  $('ocr-details').hidden = !cabinet.ocr?.evidence.length;
  $('ocr-details').open = false;
  const evidence = cabinet.cutList;
  $('cut-list-evidence').hidden = !evidence;
  if (evidence) {
    const dimensions = [['width', 'W'], ['depth', 'D'], ['height', 'H']].flatMap(([field, label]) =>
      evidence.dimensions[field] ? [label + ' ' + evidence.dimensions[field] + ' mm'] : []);
    $('cut-list-dimensions').textContent = dimensions.length ? 'Overall size · ' + dimensions.join(' · ')
      : 'The PDF provides cut sizes for the parts.';
    $('cut-list-warnings').hidden = !evidence.warnings.length;
    $('cut-list-warnings').replaceChildren(...evidence.warnings.map(warning => node('li', warning)));
    $('cut-list-parts-label').textContent = evidence.parts.length + ' part rows from the PDF';
    $('cut-list-parts').hidden = !evidence.parts.length;
    $('cut-list-parts').open = false;
    $('cut-list-rows').replaceChildren(...evidence.parts.map(row => tableRow(row.name, [row.length, row.width, row.quantity])));
  }
  previewCabinetParts();
  $('cabinet-dialog').showModal();
}

function cabinetFromForm(form) {
  const cabinet = { ...cabinetEdit.cabinet };
  for (const [key, raw] of form) {
    const value = raw.trim();
    cabinet[key] = cabinetNumberFields.includes(key) && value ? Number(value) : value;
  }
  cabinet.id = cabinet.id.toUpperCase();
  for (const key of ['microwave', 'basket', 'pullout']) cabinet[key] = form.has(key);
  return cabinet;
}

function previewCabinetParts() {
  const kind = cabinetForm.elements.namedItem('kind').value;
  const workshop = project.semiModular && isFittedCabinet(kind);
  const corner = workshop && cornerKinds.has(kind);
  $('hinge-label').textContent = corner ? 'Hinges for additional doors' : 'Hinge type';
  $('default-hinge').textContent = workshop ? '0° by default' : 'Select if required';
  $('corner-hinge-tip').hidden = !corner;
  $('manual-handles').hidden = workshop;
  cabinetForm.elements.namedItem('handles').disabled = workshop;
  $('basket-fronts').hidden = !workshop;
  cabinetForm.elements.namedItem('basketFronts').disabled = !workshop;
  for (const [id, applies] of [['upper-assembly', upperKinds.has(kind)], ['base-assembly', baseKinds.has(kind)]]) {
    const section = $(id);
    section.hidden = !workshop || !applies;
    section.disabled = section.hidden;
  }
  const cabinet = cabinetFromForm(new FormData(cabinetForm));
  const requirement = hardwareRequirement();
  const extras = project.extras.filter(item => item.cabinetId === cabinetEdit.id && cabinetEdit.id);
  const items = requirement ? [] : assemble([cabinet], project.rules, extras, project.semiModular, {
    includeKitchenConsumables: false, screwsByFront: project.screwsByFront,
  });
  const missing = missingDetails(cabinet, project.semiModular);
  $('cabinet-missing').textContent = requirement || (missing.length ? 'Still needed: ' + missing.join(', ') + '.'
    : items.length ? 'Confirm your choices before ordering.' : 'No fittings selected.');
  $('cabinet-parts').replaceChildren(...items.map(item => node('li',
    item.item + ' · ' + item.quantity + ' ' + item.unit + (item.needsSize ? ' · Size to confirm' : ''))));
}

cabinetForm.addEventListener('input', previewCabinetParts);
cabinetForm.addEventListener('submit', event => {
  event.preventDefault();
  const cabinet = cabinetFromForm(new FormData(cabinetForm));
  cabinet.confirmed = event.submitter?.value === 'confirmed';
  cabinet.sketchOutline = false;
  cabinet.sketchGenerated = false;
  const duplicate = project.modules.some(entry => entry.id === cabinet.id && entry.id !== cabinetEdit.id);
  let message = !cabinet.id || duplicate ? 'Enter a unique cabinet ID.' : '';
  const invalidSize = ['basketSize', 'pulloutSize'].some(field => cabinet[field] && !basketDimensions(cabinet[field]));
  if (!message && invalidSize) message = 'Enter size as width × depth in inches, such as 17 × 20.';
  const missing = missingDetails(cabinet, project.semiModular);
  if (!message && cabinet.confirmed && missing.length) message = 'Check ' + missing.join(', ') + ' before confirming.';
  if (message) {
    $('cabinet-error').hidden = false;
    $('cabinet-error').textContent = message;
    return;
  }
  const index = project.modules.findIndex(entry => entry.id === cabinetEdit.id);
  if (index === -1) project.modules.push(cabinet);
  else {
    project.modules[index] = cabinet;
    for (const item of [...project.extras, ...project.annotations]) {
      if (item.cabinetId === cabinetEdit.id) item.cabinetId = cabinet.id;
    }
    if (filter === cabinetEdit.id) filter = cabinet.id;
  }
  selected = cabinet.id;
  $('cabinet-dialog').close();
  if (event.submitter?.value === 'place') {
    $('underlay').checked = true;
    setMode('place');
  }
  persist(true);
  render();
});

$('remove-cabinet').addEventListener('click', () => {
  project.modules = project.modules.filter(cabinet => cabinet.id !== cabinetEdit.id);
  for (const entry of [...project.extras, ...project.annotations]) {
    if (entry.cabinetId === cabinetEdit.id) entry.cabinetId = '';
  }
  if (filter === cabinetEdit.id) filter = '';
  selected = '';
  $('cabinet-dialog').close();
  persist(true);
  render();
});

function editAnnotation(annotation) {
  annotationEdit = { annotation: { ...annotation }, exists: project.annotations.includes(annotation) };
  const form = annotationForm.elements;
  form.namedItem('text').value = annotation.text;
  form.namedItem('kind').value = annotation.kind;
  form.namedItem('vertical').checked = Boolean(annotation.vertical);
  form.namedItem('reviewed').checked = Boolean(annotation.reviewed);
  form.namedItem('field').value = annotation.field || 'width';
  options($('measurement-cabinet'), cabinetOptions('Keep as an annotation'), annotation.cabinetId || '');
  $('annotation-error').hidden = true;
  $('remove-annotation').hidden = !annotationEdit.exists;
  annotationLinkControls();
  $('annotation-dialog').showModal();
}

function annotationLinkControls() {
  const dimension = annotationForm.elements.namedItem('kind').value === 'dimension';
  for (const field of ['vertical', 'cabinetId', 'field']) {
    annotationForm.elements.namedItem(field).disabled = !dimension;
  }
}

annotationForm.elements.namedItem('kind').addEventListener('change', annotationLinkControls);
annotationForm.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(annotationForm);
  const text = data.get('text').trim();
  if (!text) return;
  const item = {
    ...annotationEdit.annotation, text, kind: data.get('kind'), vertical: data.has('vertical'),
    reviewed: data.has('reviewed'), cabinetId: data.get('cabinetId') || '', field: data.get('field') || 'width',
  };
  let changed = false;
  const cabinet = project.modules.find(entry => entry.id === item.cabinetId);
  if (cabinet) {
    const measurement = /^\s*(\d{1,5})\s*(?:mm)?\s*$/i.exec(text);
    if (!measurement || Number(measurement[1]) === 0 || Number(measurement[1]) > 15000) {
      $('annotation-error').hidden = false;
      $('annotation-error').textContent = 'To apply a dimension to a cabinet, enter one millimetre value, such as 600 mm.';
      return;
    }
    const value = Number(measurement[1]);
    changed = cabinet[item.field] !== value;
    cabinet[item.field] = value;
    if (changed) cabinet.confirmed = false;
  }
  if (annotationEdit.exists) project.annotations = project.annotations.map(note => note.id === item.id ? item : note);
  else project.annotations.push(item);
  selected = item.id;
  $('annotation-dialog').close();
  persist(changed);
  render();
});

$('remove-annotation').addEventListener('click', () => {
  project.annotations = project.annotations.filter(note => note.id !== annotationEdit.annotation.id);
  selected = '';
  $('annotation-dialog').close();
  persist();
  render();
});

function editItem(index) {
  itemEdit = index;
  const extra = project.extras[index] ?? { item: '', quantity: 1, unit: 'pc', cabinetId: filter };
  for (const key of ['item', 'quantity', 'unit']) itemForm.elements.namedItem(key).value = extra[key];
  options($('item-cabinet'), cabinetOptions('Whole project'), extra.cabinetId || '');
  $('remove-item').hidden = index === undefined;
  $('item-dialog').showModal();
}

itemForm.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(itemForm);
  const item = data.get('item').trim();
  if (!item) return;
  const entry = { item, quantity: Number(data.get('quantity')), unit: data.get('unit'), cabinetId: data.get('cabinetId') };
  if (itemEdit === undefined) project.extras.push(entry);
  else project.extras[itemEdit] = entry;
  $('item-dialog').close();
  persist(true);
  renderHardware();
});

$('remove-item').addEventListener('click', () => {
  project.extras.splice(itemEdit, 1);
  $('item-dialog').close();
  persist(true);
  renderHardware();
});

function editQuantity(item) {
  quantityEdit = item;
  $('quantity-title').textContent = item.item;
  $('calculated-quantity').textContent = 'Calculated quantity · ' + (item.calculatedQuantity ?? item.quantity) + ' ' + item.unit;
  $('quantity-unit').textContent = item.unit;
  $('reviewed-quantity').value = item.quantity;
  $('restore-calculated-quantity').hidden = item.calculatedQuantity === undefined;
  $('quantity-dialog').showModal();
}

function saveReviewedQuantity(quantity) {
  const key = hardwareQuantityKey(quantityEdit);
  project.reviewedQuantities = project.reviewedQuantities.filter(item => hardwareQuantityKey(item) !== key);
  if (quantity !== undefined) {
    const { item, unit, needsSize } = quantityEdit;
    project.reviewedQuantities.push({ item, unit, needsSize: Boolean(needsSize), quantity });
  }
  $('quantity-dialog').close();
  persist(true);
  renderHardware();
}

quantityForm.addEventListener('submit', event => {
  event.preventDefault();
  saveReviewedQuantity($('reviewed-quantity').valueAsNumber);
});
$('restore-calculated-quantity').addEventListener('click', () => saveReviewedQuantity());

function addRuleRow(rule = { source: 'modules', item: '', unit: 'pc', rate: 1 }) {
  const row = node('div', undefined, 'rule-row');
  const source = node('select');
  options(source, sources, rule.source);
  const item = node('input');
  item.required = true;
  item.maxLength = 120;
  item.value = rule.item;
  const unit = node('select');
  options(unit, units, rule.unit);
  const rate = node('input');
  rate.type = 'number';
  rate.required = true;
  rate.min = '1';
  rate.max = '1000';
  rate.value = rule.rate;
  for (const [key, title, control] of [['source', 'Per', source], ['item', 'Item', item], ['unit', 'Unit', unit], ['rate', 'Qty', rate]]) {
    control.name = key;
    const label = node('label', title);
    label.append(control);
    row.append(label);
  }
  const remove = button('×', 'icon-button', () => row.remove());
  remove.setAttribute('aria-label', 'Remove rule');
  row.append(remove);
  $('rules-list').append(row);
}

const modeText = {
  cabinet: 'Drag around a cabinet, then enter its measurements and fittings.',
  annotation: 'Click where the measurement or note belongs.',
  rescan: 'Drag around one cabinet or its writing to read that area again.',
};

function setMode(next) {
  mode = next;
  drag = undefined;
  plan.classList.toggle('editing', Boolean(mode));
  for (const [id, current] of [['draw-cabinet', 'cabinet'], ['place-note', 'annotation'], ['rescan', 'rescan']]) {
    $(id).setAttribute('aria-pressed', String(mode === current));
  }
  $('plan-help').textContent = mode === 'place' ? 'Drag a box around ' + selected + ' on the sketch.'
    : modeText[mode] || 'Drag to move. Double-click to edit. Use the corner grip to resize a cabinet.';
}

function pointer(event) {
  const rect = plan.getBoundingClientRect();
  const limit = value => Math.max(0, Math.min(1, value));
  return { x: limit((event.clientX - rect.left) / rect.width), y: limit((event.clientY - rect.top) / rect.height) };
}

function dragArea(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

const contained = (value, size) => Math.max(0, Math.min(1 - size, value));

plan.addEventListener('pointerdown', event => {
  if (scan || event.button !== 0 || !event.isPrimary) return;
  const point = pointer(event);
  if (mode === 'annotation') {
    setMode('');
    editAnnotation({ id: uid(), text: '', kind: 'note', reviewed: false, ...point });
    return;
  }
  if (mode === 'cabinet' || mode === 'rescan' || mode === 'place') {
    drag = { start: point };
  } else {
    const sizeTarget = project.modules.find(cabinet => cabinet.id === selected && !cabinet.unplaced);
    const size = sizeTarget && areaOf(sizeTarget);
    if (size && Math.abs(size.x + size.w - point.x) < .018 && Math.abs(size.y + size.h - point.y) < .018) {
      drag = { start: point, resize: true, object: sizeTarget, area: { ...size } };
    } else {
      const target = hitObject(project, point);
      selected = target?.object.id || '';
      if (target) {
        objectView = target.kind;
        drag = { start: point, object: target.object,
          area: target.kind === 'cabinet' ? { ...areaOf(target.object) } : undefined,
          position: { x: target.object.x, y: target.object.y } };
      }
    }
    renderObjects();
  }
  if (drag) plan.setPointerCapture(event.pointerId);
  draw();
});

plan.addEventListener('pointermove', event => {
  if (!drag) return;
  const point = pointer(event);
  const dx = point.x - drag.start.x;
  const dy = point.y - drag.start.y;
  if (mode === 'cabinet' || mode === 'rescan' || mode === 'place') {
    drag.box = dragArea(drag.start, point);
  } else if (drag.object && (drag.moved || Math.abs(dx) + Math.abs(dy) > .006)) {
    drag.moved = true;
    if (drag.area) {
      drag.object.sketchGenerated = false;
      const { x, y, w, h } = drag.area;
      drag.object.area = drag.resize
        ? { x, y, w: Math.max(.026, Math.min(1 - x, w + dx)), h: Math.max(.026, Math.min(1 - y, h + dy)) }
        : { x: contained(x + dx, w), y: contained(y + dy, h), w, h };
    } else {
      drag.object.x = contained(drag.position.x + dx, .01);
      drag.object.y = contained(drag.position.y + dy, .01);
    }
  }
  draw();
});

plan.addEventListener('pointerup', event => {
  if (!drag) return;
  const start = drag.start;
  const moved = drag.moved;
  const action = mode;
  drag = undefined;
  if (action === 'cabinet' || action === 'rescan' || action === 'place') {
    const area = dragArea(start, pointer(event));
    if (area.w > .025 && area.h > .025) {
      setMode('');
      if (action === 'cabinet') {
        editCabinet({ ...newModule(nextCabinetId(project.modules)), area });
      } else if (action === 'place') {
        const cabinet = project.modules.find(item => item.id === selected);
        if (cabinet?.unplaced) {
          cabinet.area = area;
          cabinet.unplaced = false;
          persist();
          render();
        }
      } else {
        const chosen = project.modules.find(cabinet => cabinet.id === selected);
        const insideChosen = chosen && hitObject(project, { x: area.x + area.w / 2, y: area.y + area.h / 2 })?.object === chosen;
        scanSketch(area, insideChosen ? chosen.id : '');
      }
    }
  } else if (moved) {
    persist();
  }
  draw();
});

plan.addEventListener('pointercancel', () => {
  if (drag?.moved) persist();
  setMode('');
  draw();
});

plan.addEventListener('dblclick', event => {
  if (mode || scan) return;
  const target = hitObject(project, pointer(event));
  if (!target) return;
  if (target.kind === 'cabinet') editCabinet(target.object);
  else editAnnotation(target.object);
});

function updateScanButtons(busy) {
  for (const id of ['convert', 'draw-cabinet', 'place-note', 'rescan', 'rotate', 'import-sketch', 'attach-layout', 'import-cut-list']) {
    $(id).disabled = busy;
  }
  if (busy && currentView === 'hardware') renderHardware();
}

function finishScan(job) {
  if (scan !== job) return;
  scan = undefined;
  updateScanButtons(false);
  if (currentView !== 'layout') render();
}

async function scanSketch(area = wholePlan, cabinetId = '') {
  if (scan || !photo) return;
  const job = new AbortController();
  const active = project;
  scan = job;
  updateScanButtons(true);
  $('scan-status').hidden = false;
  const status = text => { if (!job.signal.aborted) $('scan-status').textContent = text; };
  status(area === wholePlan ? 'Reading cabinet labels and sketch writing…' : 'Reading the selected area…');
  try {
    await photo.decode();
    job.signal.throwIfAborted();
    project.aspect = photo.naturalWidth / photo.naturalHeight;
    const result = await convertPhoto(photo, active, job.signal, status, area, cabinetId);
    job.signal.throwIfAborted();
    const found = result.annotations.length - project.annotations.length;
    const changed = project.modules !== result.modules || project.annotations !== result.annotations;
    project.modules = result.modules;
    project.annotations = result.annotations;
    if (!project.modules.length) $('underlay').checked = true;
    else if (result.added && area === wholePlan) $('underlay').checked = false;
    if (changed) persist(true);
    render();
    status(result.message || (
      project.modules.length
        ? result.added + ' cabinet' + (result.added === 1 ? '' : 's') + ' added · ' + found +
          ' measurements or notes placed. Review the cabinet types, measurements and fittings.'
        : 'No cabinets were found. Use Read area on one cabinet or draw its outline to start the layout.'
    ));
  } catch (error) {
    status(error.message || 'Could not read the photo. Try selecting a smaller area.');
  } finally {
    finishScan(job);
  }
}

async function readSketch(file) {
  const url = URL.createObjectURL(file);
  try {
    const source = new Image();
    source.src = url;
    await source.decode();
    const ratio = Math.min(1, 2400 / Math.max(source.naturalWidth, source.naturalHeight));
    const canvas = node('canvas');
    canvas.width = Math.max(1, Math.round(source.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(source.naturalHeight * ratio));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return { image: canvas.toDataURL('image/jpeg', .91), aspect: canvas.width / canvas.height };
  } catch {
    throw new Error('Could not open the layout image. Choose a JPG, PNG, WebP or BMP file.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function importSketch(file) {
  if (!file || scan) return;
  const active = project;
  const job = new AbortController();
  scan = job;
  updateScanButtons(true);
  try {
    const sketch = await readSketch(file);
    job.signal.throwIfAborted();
    Object.assign(active, sketch);
    switchProject(active);
    persist(true);
    await scanSketch();
  } catch (error) {
    if (!job.signal.aborted) notice(error.message);
  } finally {
    finishScan(job);
  }
}

function updateImportForm(busy = false) {
  const layout = $('client-layout-file');
  const cutList = $('client-cut-list-file');
  layout.disabled = busy;
  cutList.disabled = busy;
  $('import-client-files').disabled = busy || !layout.files.length || !cutList.files.length;
}

function openImportDialog() {
  if (scan) return;
  importForm.reset();
  $('project-import-status').textContent = '';
  updateImportForm();
  importDialog.showModal();
}

async function importClientFiles(event) {
  event.preventDefault();
  const layoutFile = $('client-layout-file').files[0];
  const pdfFile = $('client-cut-list-file').files[0];
  if (!layoutFile || !pdfFile || scan) return;
  const job = new AbortController();
  const active = project;
  const cancel = () => job.abort();
  const status = text => { if (!job.signal.aborted) $('project-import-status').textContent = text; };
  scan = job;
  updateScanButtons(true);
  updateImportForm(true);
  importDialog.addEventListener('close', cancel, { once: true });
  try {
    status('Opening the layout image…');
    const sketch = await readSketch(layoutFile);
    job.signal.throwIfAborted();
    const cutList = await readCutListPDF(pdfFile, job.signal, status);
    job.signal.throwIfAborted();
    const name = layoutFile.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Kitchen project';
    const next = {
      ...emptyProject(name, active.rules), ...sketch, language: active.language || 'eng',
      modules: applyCutList([], cutList),
      cutList: { name: cutList.name, panelCount: cutList.panels.length },
    };
    importDialog.removeEventListener('close', cancel);
    importDialog.close();
    switchProject(next);
    persist();
    await scanSketch();
  } catch (error) {
    status(error.message || 'Could not import the layout and cut list.');
  } finally {
    importDialog.removeEventListener('close', cancel);
    updateImportForm();
    finishScan(job);
  }
}

async function importCutList(file) {
  if (!file || scan) return;
  const active = project;
  const job = new AbortController();
  scan = job;
  updateScanButtons(true);
  chooseView('layout');
  $('scan-status').hidden = false;
  const status = text => { if (!job.signal.aborted) $('scan-status').textContent = text; };
  let matchCabinets = false;
  status('Opening the cut list…');
  try {
    const cutList = await readCutListPDF(file, job.signal, status);
    if (photo) await photo.decode();
    job.signal.throwIfAborted();
    const hints = photo ? cutListSketchHints(photo) : new Map();
    const linkedIds = new Set([...active.extras, ...active.annotations].map(entry => entry.cabinetId).filter(Boolean));
    active.modules = applyCutList(active.modules, cutList, hints, linkedIds);
    active.cutList = { name: cutList.name, panelCount: cutList.panels.length };
    const unplaced = active.modules.filter(cabinet => cabinet.cutList && cabinet.unplaced).length;
    matchCabinets = Boolean(photo?.naturalWidth && (unplaced || active.modules.some(cabinet => cutListFittingCandidate(cabinet))));
    $('underlay').checked = Boolean(unplaced && active.image);
    const rows = cutList.cabinets.reduce((count, cabinet) => count + cabinet.parts.length, 0);
    const placement = unplaced ? unplaced + ' need placement. Open a cabinet and select Place on sketch.'
      : hints.size ? 'Matched to the reviewed sketch. Open Hardware list to check the draft.' : 'Open Hardware list to check the draft.';
    persist(true);
    render();
    status([
      cutList.cabinets.length + ' cabinets and ' + rows + ' cabinet part rows read.',
      cutList.panels.length ? cutList.panels.length + ' separate panel row' + (cutList.panels.length === 1 ? '.' : 's.') : '',
      placement, ...cutList.warnings,
    ].filter(Boolean).join(' '));
  } catch (error) {
    status(error.message || 'Could not read the cut list PDF.');
  } finally {
    finishScan(job);
  }
  if (matchCabinets && project === active && !job.signal.aborted) await scanSketch();
}

async function rotatePhoto() {
  const current = project;
  try {
    await photo.decode();
    if (project !== current) return;
    const canvas = node('canvas');
    canvas.width = photo.naturalHeight;
    canvas.height = photo.naturalWidth;
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(photo, 0, 0);
    for (const cabinet of project.modules) {
      if (cabinet.unplaced) continue;
      const { x, y, w, h } = areaOf(cabinet);
      cabinet.area = { x: 1 - y - h, y: x, w: h, h: w };
      if (cabinet.frontAxis) cabinet.frontAxis = cabinet.frontAxis === 'row' ? 'column' : 'row';
    }
    for (const note of project.annotations) {
      [note.x, note.y] = [1 - note.y, note.x];
      if (note.kind === 'dimension') note.vertical = !note.vertical;
    }
    project.image = canvas.toDataURL('image/jpeg', .91);
    project.aspect = canvas.width / canvas.height;
    setPhoto();
    persist();
    draw();
  } catch {
    notice('Could not rotate the photo.');
  }
}

for (const close of document.querySelectorAll('dialog .close')) {
  close.addEventListener('click', () => close.closest('dialog').close());
}
for (const view of ['layout', 'hardware', 'reference']) {
  $(view + '-tab').addEventListener('click', () => chooseView(view));
}
for (const [id, type] of [['cabinet-objects', 'cabinet'], ['annotation-objects', 'annotation']]) {
  $(id).addEventListener('click', () => { objectView = type; renderObjects(); });
}
for (const [id, current] of [['draw-cabinet', 'cabinet'], ['place-note', 'annotation'], ['rescan', 'rescan']]) {
  $(id).addEventListener('click', () => { setMode(mode === current ? '' : current); draw(); });
}
options($('kinds'), kinds, 'unknown');

$('convert').addEventListener('click', () => scanSketch());
$('language').addEventListener('change', event => { project.language = event.target.value; persist(); });
$('rotate').addEventListener('click', rotatePhoto);
$('underlay').addEventListener('change', draw);
$('zoom').addEventListener('input', event => { plan.style.width = event.target.value + '%'; });
$('save-layout').addEventListener('click', () => {
  const canvas = node('canvas');
  drawPlan(canvas, project, { exportImage: true });
  const name = fileName('.png', '-layout');
  canvas.toBlob(blob => { if (blob) download(blob, name); }, 'image/png');
});
$('review-hardware').addEventListener('click', () => chooseView('hardware'));
$('import-sketch').addEventListener('click', openImportDialog);
$('attach-layout').addEventListener('click', () => $('sketch-file').click());
$('hardware-import').addEventListener('click', () => {
  if (scan) return;
  if (photo?.naturalWidth) $('cut-list-file').click();
  else if (project.cutList) $('sketch-file').click();
  else openImportDialog();
});
importForm.addEventListener('change', () => updateImportForm(Boolean(scan)));
importForm.addEventListener('submit', importClientFiles);
$('sketch-file').addEventListener('change', event => {
  importSketch(event.target.files[0]);
  event.target.value = '';
});
$('import-cut-list').addEventListener('click', () => $('cut-list-file').click());
$('cut-list-file').addEventListener('change', event => {
  importCutList(event.target.files[0]);
  event.target.value = '';
});
$('new-project').addEventListener('click', () => {
  switchProject(emptyProject('Untitled kitchen', project.rules));
  persist();
});
$('example-library').addEventListener('click', () => $('examples-dialog').showModal());
for (const example of examples) {
  const card = button(undefined, 'example-card', () => {
    $('examples-dialog').close();
    switchProject(projects.get(example.id) ?? createExample(example));
    persist();
  });
  const copy = node('span');
  copy.append(node('strong', example.title), node('small', example.subtitle));
  card.append(copy, node('span', 'Open →'));
  $('example-list').append(card);
}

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
$('backup').addEventListener('click', () => {
  const data = new Blob([JSON.stringify({ schema: 2, project })], { type: 'application/json' });
  download(data, fileName('.kitchen.json'));
});
$('restore-project').addEventListener('click', () => $('backup-file').click());
$('backup-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 28 * 1024 * 1024) throw new Error('This project backup exceeds the 28 MB limit.');
    const backup = JSON.parse(await file.text());
    const restored = normalizeProject(backup.project ?? backup);
    restored.key = uid();
    switchProject(restored);
    persist();
    notice('Opened a copy of the saved project.');
  } catch (error) {
    notice(error instanceof SyntaxError ? 'That file is not a valid project backup.' : error.message);
  }
});
$('edit-rules').addEventListener('click', () => {
  $('rules-list').replaceChildren();
  $('screws-by-front').checked = project.screwsByFront;
  for (const rule of project.rules) addRuleRow(rule);
  $('rules-dialog').showModal();
});
$('add-rule').addEventListener('click', () => addRuleRow());
$('rules-form').addEventListener('submit', event => {
  event.preventDefault();
  const screwsByFront = $('screws-by-front').checked;
  if (project.screwsByFront !== screwsByFront) {
    project.screwsByFront = screwsByFront;
    for (const cabinet of project.modules) {
      if (baseKinds.has(cabinet.kind)) cabinet.confirmed = false;
    }
  }
  project.rules = [...$('rules-list').children].map(row => {
    const get = key => row.querySelector('[name="' + key + '"]').value;
    return { source: get('source'), item: get('item').trim(), unit: get('unit'), rate: Number(get('rate')) };
  }).filter(rule => rule.item);
  $('rules-dialog').close();
  persist(true);
  render();
});

$('add-item').addEventListener('click', () => editItem());
$('cabinet-filter').addEventListener('change', event => { filter = event.target.value; renderHardware(); });
$('semi-modular').addEventListener('change', event => {
  project.semiModular = event.target.checked;
  for (const cabinet of project.modules) {
    if (isFittedCabinet(cabinet.kind)) cabinet.confirmed = false;
  }
  persist(true);
  render();
});
$('check-order').addEventListener('change', event => {
  if (!calculation().allChecked) return;
  project.checked = event.target.checked;
  persist();
  renderHardware();
});
$('export-csv').addEventListener('click', () => {
  const { items, ready } = calculation();
  if (!items.length) return;
  const data = new Blob(['\uFEFF', exportRows(items, project.name, ready)], { type: 'text/csv;charset=utf-8' });
  download(data, fileName('.csv', (filter ? '-' + filter : '') + (ready ? '-hardware' : '-hardware-draft')));
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && mode) {
    setMode('');
    draw();
  }
});

let active;
try {
  db = await openProjectDatabase();
  for (const saved of await readProjects(db)) {
    try {
      const normalized = normalizeProject(saved);
      projects.set(normalized.key, normalized);
    } catch { /* Leave unreadable projects stored for recovery. */ }
  }
  active = localStorage.getItem('hardware-active-project');
} catch {
  notice('Local storage is unavailable. Save project backups before closing.');
}
switchProject(projects.get(active) ?? projects.get(examples[0].id) ?? createExample(examples[0]));
persist();
