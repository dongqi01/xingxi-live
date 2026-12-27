// Captions retain their original UTF-16 offsets, including whitespace. Split
// only at grapheme boundaries so emoji and combining marks remain intact.
const DEFAULT_UNITS = 46;
const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });
const unitsFor = value => /^[\r\n]+$/.test(value) ? 0 : /^\s+$/.test(value) ? .35 : /^[\x00-\x7f]+$/.test(value) ? .55 : 1;
const sentenceEnd = /[。！？!?；;\n]/;
const clauseEnd = /[，、,:：\s]/;
const closingMark = /^[”’」』】）》〉）\]})]+$/;
const trailingMark = /^[。！？!?，,、；;：:….”’」』】）》〉）\]})]+$/u;
const wordSegmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });

/** A unit is approximately one Chinese glyph, not one UTF-16 code unit. */
export function paginateCaption(value, { maxUnits = DEFAULT_UNITS, fits = null } = {}) {
  const text = typeof value === 'string' ? value : '';
  if (!text) return [];
  const limit = Number.isFinite(maxUnits) && maxUnits > 0 ? Math.min(maxUnits, 256) : DEFAULT_UNITS;
  const segments = Array.from(segmenter.segment(text), part => ({
    text: part.segment, start: part.index, end: part.index + part.segment.length, units: unitsFor(part.segment),
  }));
  const pages = [];
  const measured=typeof fits==='function';
  for (let start = 0; start < segments.length;) {
    let end = start, units = 0, sentence = -1, clause = -1;
    while (end < segments.length && (end === start || units + segments[end].units <= limit + 1e-9)) {
      if(measured&&end>start&&!fits(text.slice(segments[start].start,segments[end].end)))break;
      units += segments[end].units;
      end++;
      if ((measured||units >= limit * .5) && sentenceEnd.test(segments[end - 1].text)) sentence = end;
      if ((measured||units >= limit * .65) && clauseEnd.test(segments[end - 1].text)) clause = end;
      if (closingMark.test(segments[end - 1].text)) {
        if (sentence === end - 1) sentence = end;
        if (clause === end - 1) clause = end;
      }
    }
    if(measured){
      const budgetAt=index=>segments.slice(start,index).reduce((sum,part)=>sum+part.units,0);
      if(sentence>start&&budgetAt(sentence)<units*.5)sentence=-1;
      if(clause>start&&budgetAt(clause)<units*.65)clause=-1;
    }
    if (end < segments.length) {
      end = sentence > start ? sentence : clause > start ? clause : end;
      // When a full line ends just before punctuation, carry its final word
      // forward. The next page is measured normally, with the same UTF-16 cursor.
      if (end > start + 1 && trailingMark.test(segments[end].text)) {
        let lastWord = end - 1;
        while (lastWord > start && trailingMark.test(segments[lastWord].text)) lastWord--;
        const prefix = text.slice(segments[start].start, segments[lastWord].end);
        const word = wordSegmenter.segment(prefix).containing(prefix.length - 1);
        let carry = lastWord;
        if (word.index > 0) {
          while (carry > start && segments[carry - 1].start >= segments[start].start + word.index) carry--;
        }
        if (carry > start) end = carry;
      }
    }
    const from = segments[start].start, to = segments[end - 1].end;
    pages.push({ text: text.slice(from, to), start: from, end: to,
      units: segments.slice(start, end).reduce((total, part) => total + part.units, 0),
      ...(measured?{oversized:!fits(text.slice(from,to))}:{}) });
    start = end;
  }
  return pages;
}

/**
 * Offset is a JS string (UTF-16) offset into the same unmodified subtitle.
 * Exact page boundaries belong to the following page; text.length to the last.
 * Missing/invalid offsets use a deterministic four-second loop from arrival.
 */
export function selectCaptionPage(pages, { offset = null, elapsedSeconds = 0, secondsPerPage = 4 } = {}) {
  if (!Array.isArray(pages) || !pages.length) return -1;
  const end = pages.at(-1).end;
  if (Number.isInteger(offset) && offset >= 0 && offset <= end) {
    const match = pages.findIndex(page => offset >= page.start && offset < page.end);
    return match >= 0 ? match : pages.length - 1;
  }
  const interval = Number.isFinite(secondsPerPage) && secondsPerPage > 0 ? secondsPerPage : 4;
  const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0;
  const steps = elapsed / interval;
  return Number.isFinite(steps) ? Math.floor(steps) % pages.length : 0;
}
