import { bottlePulloutPattern, cabinetNumberFields, initialRules, isFittedCabinet, kinds, newModule } from './hardware.js';
import { areaOf } from './diagram.js';
import { normalizeCutListEvidence } from './cut-list.js';

export const uid = () => crypto.randomUUID();
const workshopRulesRevision = 4;

export function emptyProject(name, rules = initialRules) {
  return {
    key: uid(), name, aspect: 1.5, image: '', modules: [], annotations: [],
    extras: [], reviewedQuantities: [], checked: false, semiModular: true, screwsByFront: true,
    workshopRulesRevision, rules: structuredClone(rules),
  };
}

export function normalizeProject(project) {
  const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
  const position = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : .1;
  const fieldNumber = value => Number.isSafeInteger(value) && value >= 0 && value <= 15000 ? value : '';
  const arrays = ['modules', 'annotations', 'extras', 'rules', 'reviewedQuantities'];
  if (!project || !Array.isArray(project.modules) || !text(project.name, 120).trim() ||
      arrays.some(key => project[key] !== undefined && !Array.isArray(project[key]))) {
    throw new Error('Choose a Kitchen Hardware Maker project backup.');
  }
  const safe = { ...emptyProject(text(project.name, 120)), key: text(project.key, 90) || uid() };
  safe.sample = text(project.sample, 90);
  safe.language = project.language === 'eng+ben' ? 'eng+ben' : 'eng';
  safe.image = /^data:image\/(?:jpeg|png|webp);base64,[\w+/=]+$/.test(project.image ?? '') ? project.image : '';
  safe.aspect = Number.isFinite(project.aspect) && project.aspect > 0 ? project.aspect : 1.5;
  safe.semiModular = project.semiModular === true;
  safe.screwsByFront = project.screwsByFront === true;
  if (text(project.cutList?.name, 160)) {
    safe.cutList = {
      name: text(project.cutList.name, 160),
      panelCount: Number.isSafeInteger(project.cutList.panelCount) ? Math.max(0, project.cutList.panelCount) : 0,
    };
  }
  const rulesChanged = safe.semiModular && project.workshopRulesRevision !== workshopRulesRevision;
  const ids = new Set();
  for (const original of project.modules.slice(0, 300)) {
    if (!original || typeof original !== 'object') continue;
    const id = text(original.id, 30).trim();
    if (!id || ids.has(id)) continue;
    ids.add(id);
    const kind = Object.hasOwn(kinds, original.kind) ? original.kind : 'unknown';
    const cabinet = {
      ...newModule(id),
      name: text(original.name, 100),
      kind,
      note: text(original.note, 1000),
      confirmed: original.confirmed === true && !(rulesChanged && isFittedCabinet(kind)),
      hinge: ['standard', 'right', 'wide', 'offset'].includes(original.hinge) ? original.hinge : '',
      drawerSystem: ['tandem', 'metabox'].includes(original.drawerSystem) ? original.drawerSystem : 'slides',
      basket: original.basket === true, microwave: original.microwave === true,
      pullout: original.pullout === true || (original.pullout === undefined && bottlePulloutPattern.test(text(original.name, 100))),
      basketSize: text(original.basketSize, 24), pulloutSize: text(original.pulloutSize, 24),
      frameFixing: ['hardware', 'door', 'none'].includes(original.frameFixing) ? original.frameFixing : '',
    };
    if (typeof original.sketchGenerated === 'boolean') cabinet.sketchGenerated = original.sketchGenerated;
    if (typeof original.sketchOutline === 'boolean') cabinet.sketchOutline = original.sketchOutline;
    if (original.frontAxis === 'row' || original.frontAxis === 'column') cabinet.frontAxis = original.frontAxis;
    if (original.unplaced === true) cabinet.unplaced = true;
    const cutList = normalizeCutListEvidence(original.cutList);
    if (cutList) cabinet.cutList = cutList;
    for (const key of ['leftJoin', 'rightJoin']) {
      cabinet[key] = ['frame', 'granite', 'none'].includes(original[key]) ? original[key] : '';
    }
    for (const key of cabinetNumberFields) {
      cabinet[key] = fieldNumber(original[key]);
    }
    cabinet.fullVerticals = fieldNumber(original.fullVerticals ?? (cabinet.basket ? original.basketVerticals : ''));
    const bounds = areaOf(original);
    const w = Math.max(.02, position(bounds.w));
    const h = Math.max(.02, position(bounds.h));
    if (!cabinet.unplaced) cabinet.area = { x: Math.min(1 - w, position(bounds.x)), y: Math.min(1 - h, position(bounds.y)), w, h };
    if (original.ocr) {
      cabinet.ocr = {};
      for (const key of ['readings', 'warnings', 'evidence']) {
        cabinet.ocr[key] = Array.isArray(original.ocr[key]) ? original.ocr[key].slice(0, 30).map(value => text(value, 300)) : [];
      }
    }
    safe.modules.push(cabinet);
  }

  safe.annotations = (project.annotations ?? []).slice(0, 500).filter(value => value && text(value.text, 300).trim())
    .map(value => ({
      id: text(value.id, 80) || uid(), text: text(value.text, 300), x: position(value.x), y: position(value.y),
      kind: value.kind === 'dimension' ? 'dimension' : 'note', vertical: value.vertical === true,
      reviewed: value.reviewed === true, source: text(value.source, 300),
      cabinetId: ids.has(value.cabinetId) ? value.cabinetId : '',
      field: ['width', 'depth', 'height'].includes(value.field) ? value.field : 'width',
    }));
  const validUnit = value => ['pc', 'pair', 'set', 'pack'].includes(value);
  safe.extras = (project.extras ?? []).filter(item => item && text(item.item, 120).trim() &&
    validUnit(item.unit) && Number.isSafeInteger(item.quantity) && item.quantity > 0 && item.quantity <= 999999)
    .map(item => ({ item: text(item.item, 120), unit: item.unit, quantity: item.quantity,
      cabinetId: ids.has(item.cabinetId) ? item.cabinetId : '' }));
  safe.reviewedQuantities = (project.reviewedQuantities ?? []).filter(item => item && text(item.item, 120).trim() &&
    validUnit(item.unit) && Number.isSafeInteger(item.quantity) && item.quantity > 0 && item.quantity <= 999999)
    .map(item => ({ item: text(item.item, 120), unit: item.unit, quantity: item.quantity, needsSize: item.needsSize === true }));
  if (project.rules) {
    const sourceTypes = ['standard', 'right', 'wide', 'offset', 'handles', 'shelves', 'slides', 'tandem', 'metabox', 'microwave', 'modules'];
    safe.rules = project.rules.filter(rule => rule && sourceTypes.includes(rule.source) && text(rule.item, 120).trim() &&
      validUnit(rule.unit) && Number.isSafeInteger(rule.rate) && rule.rate > 0 && rule.rate <= 1000)
      .map(rule => ({ source: rule.source, item: text(rule.item, 120), unit: rule.unit, rate: rule.rate }));
  }
  safe.checked = project.checked === true && !rulesChanged;
  return safe;
}

export function openProjectDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('kitchen-hardware-maker', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function readProjects(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction('projects').objectStore('projects').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function saveProject(db, project) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('projects', 'readwrite');
    transaction.objectStore('projects').put(project);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}
