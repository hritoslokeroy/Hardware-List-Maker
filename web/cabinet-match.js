import { overlapsBox } from './cabinet-scan.js';
import { upperKinds } from './hardware.js';

const areaSize = area => area.w * area.h;

function outlineOverlap(a, b) {
  const width = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const intersection = Math.max(0, width) * Math.max(0, height);
  return intersection / (areaSize(a) + areaSize(b) - intersection);
}

const sameOutline = (a, b) => outlineOverlap(a, b) >= .64;

function matchProfile(cabinet) {
  const parts = cabinet.cutList?.parts ?? [];
  const doors = parts.filter(part => /\bdoors?\b/i.test(part.name));
  const drawer = cabinet.kind === 'drawer' && cabinet.drawers >= 2;
  const count = drawer ? cabinet.drawers : cabinet.doors;
  if (!count || count < 2 || count > 6) return null;
  const fronts = doors.flatMap(part => Array(Math.min(count, part.quantity)).fill(drawer ? part.length : part.width));
  const lengths = fronts.length === count ? fronts : Array(count).fill(1);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let span = 0;
  const dividers = lengths.slice(0, -1).map(length => (span += length) / total);
  const wall = upperKinds.has(cabinet.kind);
  // The sketch may show an elevation rotated onto its side. Compare the
  // long-to-short aspect for wall units and groups of hinged fronts.
  const frontAspect = !drawer && fronts.length === count ? total / Math.max(...doors.map(part => part.length)) : 0;
  const ratio = wall && cabinet.width && cabinet.height ? cabinet.width / cabinet.height : frontAspect;
  if (!drawer && !wall && count < 3) return null;
  return { drawer, count, dividers, frontAspect, aspect: ratio ? Math.max(ratio, 1 / ratio) : 0 };
}

function alignedOutlines(first, second, direction) {
  const along = direction === 'row' ? 'y' : 'x';
  const length = direction === 'row' ? 'h' : 'w';
  const across = direction === 'row' ? 'x' : 'y';
  const breadth = direction === 'row' ? 'w' : 'h';
  const [a, b] = first.area[along] < second.area[along] ? [first, second] : [second, first];
  if ((a.direction && a.direction !== direction) || (b.direction && b.direction !== direction)) return null;
  const end = a.area[along] + a.area[length];
  const gap = b.area[along] - end;
  if (gap < -.19 * Math.min(a.area[length], b.area[length]) || gap > .014) return null;
  if (b.area[along] + b.area[length] <= end) return null;
  const crossStart = Math.min(a.area[across], b.area[across]);
  const crossEnd = Math.max(a.area[across] + a.area[breadth], b.area[across] + b.area[breadth]);
  const crossOverlap = a.area[breadth] + b.area[breadth] - (crossEnd - crossStart);
  if (crossOverlap < .77 * Math.max(a.area[breadth], b.area[breadth])) return null;
  const start = a.area[along];
  const span = b.area[along] + b.area[length] - start;
  const seam = (end + b.area[along]) / 2;
  const dividers = [...(a.seams ?? []), seam, ...(b.seams ?? [])].map(position => (position - start) / span);
  const area = { [along]: start, [across]: crossStart, [length]: span, [breadth]: crossEnd - crossStart };
  return {
    area, direction, seams: dividers.map(position => start + position * span),
    rowDividers: direction === 'row' ? dividers : [], columnDividers: direction === 'column' ? dividers : [],
    votes: Math.min(a.votes, b.votes), joined: true,
  };
}

function includeJoinedOutlines(outlines) {
  const distinct = [];
  for (const outline of outlines) {
    // Keep alternatives with distinct divider counts, even when their
    // outer edges are nearly the same.
    if (!distinct.some(other => outlineOverlap(outline.area, other.area) >= .86 &&
        outline.rowDividers.length === other.rowDividers.length &&
        outline.columnDividers.length === other.columnDividers.length)) distinct.push(outline);
    if (distinct.length === 144) break;
  }
  const joins = [];
  const join = (a, b) => {
    for (const direction of ['row', 'column']) {
      const result = alignedOutlines(a, b, direction);
      if (result && !joins.some(other => other.direction === result.direction &&
          other.seams.length === result.seams.length && sameOutline(other.area, result.area))) joins.push(result);
    }
  };
  for (const [index, outline] of distinct.entries()) {
    for (const other of distinct.slice(index + 1)) join(outline, other);
  }
  for (const pair of joins.slice(0, 100)) {
    for (const outline of distinct) join(pair, outline);
  }
  return [...outlines, ...joins.slice(0, 200)];
}

function dividerError(expected, seen) {
  if (seen.length !== expected.length) return Infinity;
  const direct = Math.max(...expected.map((position, i) => Math.abs(position - seen[i])));
  const reversed = Math.max(...expected.map((position, i) => Math.abs(position - (1 - seen[seen.length - 1 - i]))));
  return Math.min(direct, reversed);
}

function rankOutline(cabinet, profile, outline, imageAspect, allowSidewaysDrawers = false) {
  const rows = outline.rowDividers;
  const columns = outline.columnDividers;
  const physicalRatio = outline.area.w * imageAspect / outline.area.h;
  const aspect = Math.max(physicalRatio, 1 / physicalRatio);
  const rowError = dividerError(profile.dividers, rows);
  const columnError = dividerError(profile.dividers, columns);
  const frontAxis = rowError <= columnError ? 'row' : 'column';
  const across = frontAxis === 'row' ? columns : rows;
  const error = Math.min(rowError, columnError);
  if (error > .13 || across.length >= profile.count - 1) return null;
  if (profile.drawer && !allowSidewaysDrawers && (rowError > .13 || physicalRatio < 1.15)) return null;
  if (upperKinds.has(cabinet.kind)) {
    if (profile.aspect >= 1.6 && aspect < 1.55) return null;
    // One division can also be a shelf or another cabinet edge. Check the
    // cut fronts along the division axis when matching two-door elevations.
    const frontAspect = frontAxis === 'row' ? 1 / physicalRatio : physicalRatio;
    if (profile.count === 2 && profile.frontAspect && Math.abs(Math.log(frontAspect / profile.frontAspect)) > .30) return null;
  }
  const aspectError = profile.aspect ? Math.abs(Math.log(aspect / profile.aspect)) : 0;
  if (aspectError > .60) return null;
  const score = 1 - 1.55 * error - .53 * aspectError - .03 * across.length -
    (outline.joined ? .045 : 0) + .035 * Math.min(1, outline.votes / 5);
  return { area: outline.area, score, frontAxis };
}

function lowerSideDepth(cabinet) {
  const sides = cabinet.cutList?.parts.filter(part => /\bside\s+panel\b/i.test(part.name)) ?? [];
  return sides.length >= 2 && Math.min(...sides.map(part => part.width)) >= 420
    ? Math.round(sides.reduce((sum, side) => sum + side.width, 0) / sides.length) : 0;
}

function neighbouringBay(cabinet, matched, outlines, blocked) {
  const depth = lowerSideDepth(cabinet);
  const fronts = cabinet.cutList?.parts.filter(part => /\bdoors?\b/i.test(part.name)) ?? [];
  if (!depth || cabinet.doors !== 1 || fronts.length !== 1) return null;
  const candidates = [];
  for (const { cabinet: anchor, area } of matched) {
    if (anchor.kind !== 'drawer' || Math.abs(lowerSideDepth(anchor) - depth) > 25) continue;
    const anchorFront = anchor.cutList.parts.find(part => /\bdoors?\b/i.test(part.name));
    if (!anchorFront) continue;
    const proportion = fronts[0].width / anchorFront.width;
    for (const outline of outlines) {
      const box = outline.area;
      if (blocked.some(other => overlapsBox(other, box))) continue;
      const gap = Math.max(area.x, box.x) - Math.min(area.x + area.w, box.x + box.w);
      if (Math.abs(gap) > .025 || Math.abs(box.y - area.y) > .021 ||
          Math.abs(box.y + box.h - area.y - area.h) > .022) continue;
      const error = Math.abs(box.w / area.w - proportion);
      if (error <= .15 * proportion) {
        const alignment = Math.abs(box.y - area.y) + Math.abs(box.y + box.h - area.y - area.h);
        candidates.push({ area: box, error: error + Math.abs(gap) + 2 * alignment });
      }
    }
  }
  candidates.sort((a, b) => a.error - b.error);
  const best = candidates[0];
  if (!best || candidates.some(candidate => !sameOutline(candidate.area, best.area) && candidate.error < best.error + .04)) return null;
  return best.area;
}

function averageOutline(options) {
  const weighted = options.reduce((sum, option) => {
    const weight = option.score ** 4;
    return {
      x: sum.x + weight * option.area.x, y: sum.y + weight * option.area.y,
      w: sum.w + weight * option.area.w, h: sum.h + weight * option.area.h, weight: sum.weight + weight,
    };
  }, { x: 0, y: 0, w: 0, h: 0, weight: 0 });
  return { x: weighted.x / weighted.weight, y: weighted.y / weighted.weight,
    w: weighted.w / weighted.weight, h: weighted.h / weighted.weight };
}

// Try drawer outlines whose divisions agree with the cut fronts. The caller
// needs a readable fitting callout before using these less certain outlines.
export function drawerFittingOutlines(cabinet, outlines, imageAspect, occupied) {
  const profile = matchProfile(cabinet);
  if (!profile?.drawer) return [];
  const parts = cabinet.cutList.parts;
  const front = parts.find(part => /\bdoors?\b/i.test(part.name));
  const side = parts.find(part => /\bside\s+panel\b/i.test(part.name));
  const planRatio = front && side ? front.width / side.width : 0;
  const ranked = [];
  for (const outline of outlines) {
    const match = rankOutline(cabinet, profile, outline, imageAspect, true);
    if (!match || occupied.some(area => overlapsBox(area, match.area))) continue;
    if (planRatio) {
      const ratio = match.area.w * imageAspect / match.area.h;
      const shownRatio = match.frontAxis === 'row' ? ratio : 1 / ratio;
      match.score -= .18 * Math.abs(Math.log(shownRatio / planRatio));
    }
    if (match.score >= .73) ranked.push(match);
  }

  const regions = [];
  for (const match of ranked.sort((a, b) => b.score - a.score)) {
    const region = regions.find(group => sameOutline(group[0].area, match.area) && group[0].frontAxis === match.frontAxis);
    if (region) {
      if (region.length < 2 && outlineOverlap(region[0].area, match.area) < .96) region.push(match);
    } else if (regions.length < 6) regions.push([match]);
  }
  return regions.flat();
}

export function matchCutListOutlines(cabinets, outlines, imageAspect) {
  const open = cabinets.filter(cabinet => cabinet.cutList && cabinet.unplaced);
  const blocked = cabinets.filter(cabinet => !cabinet.unplaced && cabinet.area).map(cabinet => cabinet.area);
  const alternatives = includeJoinedOutlines(outlines).filter(outline => !blocked.some(area => overlapsBox(area, outline.area)));
  const choices = [];
  for (const cabinet of open) {
    const profile = matchProfile(cabinet);
    if (!profile) continue;
    const ranked = alternatives.map(outline => rankOutline(cabinet, profile, outline, imageAspect))
      .filter(choice => choice && choice.score >= .73).sort((a, b) => b.score - a.score);
    if (ranked.length) choices.push({ cabinet, ranked, profile });
  }
  const matches = [];
  // A four-front run can contain a convincing two- or three-front
  // subrectangle. Resolve the more specific patterns first.
  choices.sort((a, b) => Number(b.profile.drawer) - Number(a.profile.drawer) ||
    b.profile.count - a.profile.count || b.ranked[0].score - a.ranked[0].score);
  for (const { cabinet, ranked, profile } of choices) {
    const available = ranked.filter(option => !blocked.some(area => overlapsBox(area, option.area)));
    const best = available[0];
    if (!best) continue;
    if (available.some(other => outlineOverlap(other.area, best.area) < .48 && other.score > best.score - .072)) continue;
    const contested = choices.some(other => {
      if (other.cabinet === cabinet || other.profile.count !== profile.count ||
          matches.some(match => match.cabinet === other.cabinet)) return false;
      const candidates = other.ranked.filter(option => !blocked.some(area => overlapsBox(area, option.area)));
      const bothWall = upperKinds.has(cabinet.kind) && upperKinds.has(other.cabinet.kind);
      return candidates.some(option => sameOutline(option.area, best.area) &&
        (option.score > best.score - .075 || bothWall && option.score >= .80) &&
        candidates[0].score < option.score + (bothWall ? .13 : .08));
    });
    if (contested) continue;
    const similar = available.filter(option => option.frontAxis === best.frontAxis &&
      outlineOverlap(option.area, best.area) >= .55 && option.score >= best.score - .12);
    const area = averageOutline(similar);
    blocked.push(area);
    matches.push({
      cabinet, area, frontAxis: best.frontAxis,
      reason: 'The sketch divisions match ' + profile.count + ' ' + (profile.drawer ? 'drawer fronts' : 'doors') + ' in the cut list.',
    });
  }
  const adjacent = open.filter(cabinet => !matches.some(match => match.cabinet === cabinet))
    .map(cabinet => ({ cabinet, area: neighbouringBay(cabinet, matches, outlines, blocked) })).filter(match => match.area);
  for (const match of adjacent) {
    if (adjacent.some(other => other !== match && overlapsBox(other.area, match.area))) continue;
    matches.push({ ...match, reason: 'The adjacent bay matches the cut-list front width and side depth.' });
  }
  return matches;
}
