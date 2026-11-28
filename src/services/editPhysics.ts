import { CATS, LOCK_CATALOG, type LockCatalog } from './lockCatalog.js';

export type EditPhysicsRuleId = 'rotation_tilt' | 'removal' | 'reframe_crop';
export type RotationCornerMode = 'fill' | 'crop';

export interface AutoExceptionChip {
  id: string;
  ruleId: EditPhysicsRuleId;
  categoryId: number;
  label: string;
  text: string;
  /** Item indexes within categoryId to release when this chip is active (all other items stay kept). */
  releaseItemIndexes?: number[];
}

export interface EditPhysicsMatchResult {
  matchedRuleIds: EditPhysicsRuleId[];
  touchedCategories: number[];
  autoExceptions: AutoExceptionChip[];
  changeBullets: string[];
  footerExceptionSuffix: string | null;
  hasRotationRule: boolean;
}

export interface EditPhysicsRule {
  id: EditPhysicsRuleId;
  name: string;
  keywords: readonly string[];
  pattern: RegExp;
  touchedCategories: readonly number[];
  build: (ctx: { task: string; rotationCorners: RotationCornerMode }) => {
    categoryExceptions: AutoExceptionChip[];
    changeBullets: string[];
    footerClause: string;
  };
}

export const EDIT_PHYSICS_RULES: readonly EditPhysicsRule[] = [
  {
    id: 'rotation_tilt',
    name: 'Rotation / Dutch / Tilt Fix',
    keywords: ['dutch', 'tilt', 'tilted', 'level', 'straighten', 'rotate', 'horizon'],
    pattern: /\b(dutch|tilt(?:ed)?|level(?:ed|ing)?|straighten(?:ed|ing)?|rotat(?:e|ed|ing|ion)|horizon)\b/i,
    touchedCategories: [10, 5, 8, 9, 11],
    build: ({ rotationCorners }) => {
      const isCrop = rotationCorners === 'crop';
      const categoryExceptions: AutoExceptionChip[] = [
        {
          id: 'physics_rotation_cat5',
          ruleId: 'rotation_tilt',
          categoryId: 5,
          label: 'Rigid rotation only (pose identical)',
          text: 'Only the rigid rotation of the whole image under CHANGE. The pose itself stays identical.',
        },
        {
          id: 'physics_rotation_cat9',
          ruleId: 'rotation_tilt',
          categoryId: 9,
          label: 'Rigid rotation only (lighting identical)',
          text: 'Only the rigid rotation of the whole image under CHANGE. The pose itself stays identical.',
        },
        {
          id: 'physics_rotation_cat10',
          ruleId: 'rotation_tilt',
          categoryId: 10,
          label: isCrop
            ? 'Release Dutch tilt & corner crop only'
            : 'Release Dutch tilt & corner edge fill only',
          text: isCrop
            ? "The camera angle (Dutch tilt) is released for rotation correction. 'No zoom, reframing, or padding' and 'Framing, crop' are released only for the rotation itself and cropping inward to remove the empty corners, then scaling back to the original resolution. The canvas size, resolution and aspect ratio stay the same."
            : "The camera angle (Dutch tilt) is released for rotation correction. 'No zoom, reframing, or padding' and 'Framing, crop' are released only for the rotation itself and the edge fill of the corners it creates. The canvas size, resolution and aspect ratio stay the same.",
          // Release ONLY index 1 ("Camera angle and perspective") in [10]
          releaseItemIndexes: [1],
        },
      ];

      if (!isCrop) {
        categoryExceptions.push(
          {
            id: 'physics_rotation_cat8',
            ruleId: 'rotation_tilt',
            categoryId: 8,
            label: 'Edge fill empty rotation corners',
            text: 'Edge fill of the empty corners created by the rotation, as defined under CHANGE.',
          },
          {
            id: 'physics_rotation_cat11',
            ruleId: 'rotation_tilt',
            categoryId: 11,
            label: 'Build corner edge fill from adjacent real content',
            text: 'The edge-fill areas may be built from the adjacent real content.',
          }
        );
      }

      const changeBullets: string[] = [
        "Level the image using vertical and horizontal lines of the environment, never the person's body or pose.",
        'Apply pure roll rotation only (no perspective correction, stretching, warping, or scaling).',
        'Keep the pose, head angle, hands, and light direction relative to the scene identical.',
        'Keep the same canvas size, resolution, and aspect ratio.',
        isCrop
          ? 'After rotating, crop inward just enough to remove the empty corners, then scale back to the original resolution. No fill.'
          : 'Edge fill extends the adjacent real background in matching texture, adds no new objects, and never touches the face, hair, or hands.',
      ];

      return {
        categoryExceptions,
        changeBullets,
        footerClause: isCrop
          ? 'the rotation and corner crop under CHANGE'
          : 'the rotation and edge fill under CHANGE',
      };
    },
  },
  {
    id: 'removal',
    name: 'Removal Edits',
    keywords: [
      'overlay',
      'overlays',
      'held object',
      'people',
      'flare',
      'watermark',
      'remove',
      'erase',
    ],
    pattern:
      /\b(overlays?|watermarks?|video[- ]?player|play\s+button|timestamps?|held\s+objects?|sunlight\s+flare|lens\s+flare|flare|glare|(?:remove|erase|delete|clean(?:\s+out)?|take\s+out)\s+(?:the\s+|any\s+|all\s+)?(?:overlays?|watermarks?|logos?|ui|icons?|text|captions?|held\s+objects?|objects?|items?|props?|phones?|cups?|bags?|bottles?|umbrella|people|person|persons|man|men|male|woman|women|guy|bystanders?|passers?by|crowd|flare|glare|shadows?|reflections?))\b/i,
    touchedCategories: [7, 8, 11, 12],
    build: () => ({
      categoryExceptions: [
        {
          id: 'physics_removal_cat7',
          ruleId: 'removal',
          categoryId: 7,
          label: 'Release held objects slated for removal',
          text: 'Held objects or items explicitly listed for removal under CHANGE are released; all other existing accessories and jewelry stay untouched.',
          releaseItemIndexes: [2], // "Nothing removed"
        },
        {
          id: 'physics_removal_cat8',
          ruleId: 'removal',
          categoryId: 8,
          label: 'Allow removals under CHANGE (nothing added)',
          text: "'Nothing added, nothing removed' is released solely for the removals specified under CHANGE; nothing new may be added.",
          releaseItemIndexes: [3], // "Nothing added, nothing removed"
        },
        {
          id: 'physics_removal_cat11',
          ruleId: 'removal',
          categoryId: 11,
          label: 'Reconstruct removed areas from surrounding picture',
          text: 'Rebuilt areas uncovered by the removals under CHANGE may be reconstructed cleanly from the surrounding picture.',
        },
        {
          id: 'physics_removal_cat12',
          ruleId: 'removal',
          categoryId: 12,
          label: 'Unedited look apart from removals',
          text: 'Looks like an unedited real photograph, apart from the removals under CHANGE.',
        },
      ],
      changeBullets: [
        'Remove all cast shadows, contact shadows, and reflections created by the removed items, overlays, or people, reconstructing the underlying surfaces naturally.',
      ],
      footerClause: 'the removals under CHANGE',
    }),
  },
  {
    id: 'reframe_crop',
    name: 'Reframe / Crop Edits',
    keywords: ['reframe', 'crop', 'aspect ratio', 'zoom', 'wider', 'tighter', 'padding'],
    pattern:
      /\b(refram(?:e|ed|ing)|crop(?:ped|ping)?|aspect\s+ratio|zoom(?:\s+in|\s+out|ed|ing)?|wider\s+(?:shot|frame)|tighter\s+(?:shot|frame)|expand\s+(?:frame|canvas)|outpaint|padding)\b/i,
    touchedCategories: [10, 12],
    build: () => ({
      categoryExceptions: [
        {
          id: 'physics_reframe_cat10',
          ruleId: 'reframe_crop',
          categoryId: 10,
          label: 'Allow reframe/crop under CHANGE',
          text: 'Framing, crop, zoom, and subject position in frame are released solely for the reframe or crop under CHANGE; camera angle, lens distortion, sharpness, and grain stay locked.',
          releaseItemIndexes: [0, 4, 5], // Framing/crop, No zoom/reframing/padding, Subject size/position
        },
        {
          id: 'physics_reframe_cat12',
          ruleId: 'reframe_crop',
          categoryId: 12,
          label: 'Allow aspect ratio or resolution to adapt',
          text: 'Aspect ratio or resolution may adapt to match the reframe or crop under CHANGE.',
          releaseItemIndexes: [0], // Same resolution and aspect ratio
        },
      ],
      changeBullets: [],
      footerClause: 'the reframe or crop under CHANGE',
    }),
  },
];

/**
 * Evaluate declarative edit-physics rules for a given user task.
 */
export function evaluateEditPhysics(params: {
  task: string;
  rotationCorners?: RotationCornerMode;
  disabledExceptionIds?: ReadonlySet<string> | readonly string[];
}): EditPhysicsMatchResult {
  const cleanTask = (params.task || '').trim();
  if (!cleanTask) {
    return {
      matchedRuleIds: [],
      touchedCategories: [],
      autoExceptions: [],
      changeBullets: [],
      footerExceptionSuffix: null,
      hasRotationRule: false,
    };
  }

  const rotationCorners: RotationCornerMode =
    params.rotationCorners === 'crop' ? 'crop' : 'fill';
  const disabledSet = new Set(params.disabledExceptionIds || []);

  const matchedRuleIds: EditPhysicsRuleId[] = [];
  const touchedSet = new Set<number>();
  const autoExceptions: AutoExceptionChip[] = [];
  const changeBullets: string[] = [];
  const footerClauses: string[] = [];

  for (const rule of EDIT_PHYSICS_RULES) {
    if (!rule.pattern.test(cleanTask)) continue;

    // Avoid firing generic reframe_crop when ONLY rotation_tilt matched via "crop corners"
    if (
      rule.id === 'reframe_crop' &&
      matchedRuleIds.includes('rotation_tilt') &&
      !/\b(refram(?:e|ed|ing)|aspect\s+ratio|zoom(?:\s+in|\s+out|ed|ing)?|wider\s+(?:shot|frame)|tighter\s+(?:shot|frame)|outpaint)\b/i.test(
        cleanTask
      )
    ) {
      continue;
    }

    matchedRuleIds.push(rule.id);
    for (const cid of rule.touchedCategories) {
      touchedSet.add(cid);
    }

    const built = rule.build({ task: cleanTask, rotationCorners });
    let anyActiveExceptionInRule = false;
    for (const ex of built.categoryExceptions) {
      autoExceptions.push(ex);
      if (!disabledSet.has(ex.id)) {
        anyActiveExceptionInRule = true;
      }
    }

    if (anyActiveExceptionInRule || built.categoryExceptions.length === 0) {
      for (const b of built.changeBullets) {
        if (!changeBullets.includes(b)) {
          changeBullets.push(b);
        }
      }
      if (built.footerClause && !footerClauses.includes(built.footerClause)) {
        footerClauses.push(built.footerClause);
      }
    }
  }

  const footerExceptionSuffix =
    footerClauses.length > 0 ? `, except for ${footerClauses.join(' and ')}` : null;

  return {
    matchedRuleIds,
    touchedCategories: Array.from(touchedSet).sort((a, b) => a - b),
    autoExceptions,
    changeBullets,
    footerExceptionSuffix,
    hasRotationRule: matchedRuleIds.includes('rotation_tilt'),
  };
}

/**
 * Append a footer exception clause cleanly right before the trailing period of STRICT_LOCK_FOOTER.
 */
export function formatStrictFooterWithSuffix(
  strictFooter: string,
  suffix?: string | null
): string {
  const cleanSuffix = (suffix || '').trim();
  if (!cleanSuffix) return strictFooter;
  if (strictFooter.includes(cleanSuffix)) return strictFooter;
  if (strictFooter.endsWith('.')) {
    return `${strictFooter.slice(0, -1)}${cleanSuffix}.`;
  }
  return `${strictFooter}${cleanSuffix}`;
}

export interface ApplyPhysicsCategoryInput {
  id: number;
  status: 'locked' | 'partial' | 'released';
  keep_item_indexes?: number[];
  note?: string;
  reason: string;
}

/**
 * Apply active edit-physics auto-added exceptions onto a sanitized category list.
 * - Preserves user-pinned locks unless explicitly handled via partial keep-all-items exception.
 * - Never drops locked items that were not explicitly released.
 */
export function applyEditPhysicsToCategories<T extends ApplyPhysicsCategoryInput>(
  categories: T[],
  physics: EditPhysicsMatchResult,
  options: {
    disabledExceptionIds?: ReadonlySet<string> | readonly string[];
    manualOverrideIds?: ReadonlySet<number> | readonly number[];
    catalog?: LockCatalog;
  } = {}
): T[] {
  if (physics.autoExceptions.length === 0) return categories;

  const catalog = options.catalog ?? LOCK_CATALOG;
  const disabledSet = new Set(options.disabledExceptionIds || []);
  const manualSet = new Set(options.manualOverrideIds || []);
  const activeByCat = new Map<number, AutoExceptionChip[]>();

  for (const ex of physics.autoExceptions) {
    if (disabledSet.has(ex.id)) continue;
    const list = activeByCat.get(ex.categoryId) || [];
    list.push(ex);
    activeByCat.set(ex.categoryId, list);
  }

  if (activeByCat.size === 0) return categories;

  return categories.map((cat) => {
    const chips = activeByCat.get(cat.id);
    if (!chips || chips.length === 0) return cat;
    if (manualSet.has(cat.id)) return cat;

    const catDef = catalog.cats.find((c) => c.id === cat.id);
    if (!catDef) return cat;

    const allIndexes = catDef.items.map((_, idx) => idx);
    const releaseSet = new Set<number>();
    for (const chip of chips) {
      for (const rIdx of chip.releaseItemIndexes || []) {
        if (rIdx >= 0 && rIdx < catDef.items.length) {
          releaseSet.add(rIdx);
        }
      }
    }

    // Start from kept items: if currently locked (or released by broad keyword like "rotate"), keep all non-released items
    const baseKeep =
      cat.status === 'partial' && Array.isArray(cat.keep_item_indexes) && cat.keep_item_indexes.length > 0
        ? cat.keep_item_indexes
        : allIndexes;

    const keep_item_indexes = baseKeep.filter((idx) => !releaseSet.has(idx));

    const existingNote = (cat.note || '').trim();
    const additions = chips
      .map((c) => c.text.trim())
      .filter((txt) => txt && !existingNote.includes(txt));

    const combinedNote = existingNote
      ? additions.length > 0
        ? `${existingNote} ${additions.join(' ')}`
        : existingNote
      : additions.join(' ');

    return {
      ...cat,
      status: 'partial' as const,
      keep_item_indexes,
      ...(combinedNote ? { note: combinedNote } : {}),
      reason:
        cat.status === 'locked' || cat.status === 'released'
          ? chips[0].label
          : cat.reason,
    };
  });
}

// ============================================================================
// NOTE SANITIZER (Item 2)
// ============================================================================

export const MAX_FREE_NOTE_LENGTH = 260;

const VAGUE_ITEM_REF_RE = /\b(?:items?|lines?|bullets?)\s*#?\s*(\d+(?:\s*(?:,|and|&)\s*#?\s*\d+)*)/gi;
const VAGUE_CAT_REF_RE = /\b(?:category|cat\.?|section)\s*#?\s*(\d+)\b/gi;
const BRACKET_CAT_REF_RE = /\[(\d+)\](?!\s+[A-Z][a-z])/g;

function resolveCatalogItemText(
  catItems: readonly string[],
  rawNum: number,
  keepItemIndexes?: number[]
): string | null {
  if (!Number.isInteger(rawNum) || rawNum < 0) return null;
  const keepSet = new Set(keepItemIndexes || []);

  // Exact 0-based index 0
  if (rawNum === 0 && catItems[0]) {
    return catItems[0];
  }

  // Handle 0-based vs 1-based ambiguity: prefer whichever index was actually released
  const zeroBasedValid = rawNum >= 0 && rawNum < catItems.length;
  const oneBasedValid = rawNum >= 1 && rawNum <= catItems.length;

  if (zeroBasedValid && oneBasedValid) {
    const zeroReleased = !keepSet.has(rawNum);
    const oneReleased = !keepSet.has(rawNum - 1);
    if (zeroReleased && !oneReleased) return catItems[rawNum];
    if (oneReleased && !zeroReleased) return catItems[rawNum - 1];
    // Default to 0-based (matches catalog JSON prompt schema) when both or neither released
    return catItems[rawNum];
  }

  if (zeroBasedValid) return catItems[rawNum];
  if (oneBasedValid) return catItems[rawNum - 1];
  return null;
}

function capNoteLength(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const trimmed = lastSpace > maxLen * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${trimmed.replace(/[,;:\s]+$/, '')}…`;
}

/**
 * Rejects or rewrites vague partial-lock notes like "Releasing item 1", "See category 10",
 * or "Keep [6]" so the actual verbatim catalog line text is always named explicitly.
 * Caps free-text note length cleanly while preserving exact edit-physics exception text.
 */
export function sanitizeCategoryNote(
  categoryId: number,
  rawNote: string | undefined,
  keepItemIndexes?: number[],
  options: {
    catalog?: LockCatalog;
    maxLength?: number;
    preserveExactPhysicsNote?: boolean;
  } = {}
): string | undefined {
  if (typeof rawNote !== 'string') return undefined;
  let note = rawNote.replace(/\s+/g, ' ').trim();
  if (!note) return undefined;

  const catalog = options.catalog ?? LOCK_CATALOG;
  const catDef = catalog.cats.find((c) => c.id === categoryId) ?? CATS.find((c) => c.id === categoryId);
  const catById = new Map(catalog.cats.map((c) => [c.id, c]));

  if (!catDef) {
    return capNoteLength(note, options.maxLength ?? MAX_FREE_NOTE_LENGTH);
  }

  let hadUnresolvedRef = false;

  // 1. Rewrite "item N" / "items 1 and 2" / "line 3" -> explicit quoted catalog line text
  note = note.replace(VAGUE_ITEM_REF_RE, (_full, numGroup: string) => {
    const nums = (numGroup.match(/\d+/g) || []).map((s) => Number(s));
    const resolved: string[] = [];
    for (const n of nums) {
      const text = resolveCatalogItemText(catDef.items, n, keepItemIndexes);
      if (text) {
        resolved.push(`'${text}'`);
      } else {
        hadUnresolvedRef = true;
      }
    }
    if (resolved.length === 0) {
      hadUnresolvedRef = true;
      return '';
    }
    return resolved.join(' and ');
  });

  // 2. Rewrite "category N" / "cat N" / "section N" -> explicit category name (unless already named right after)
  note = note.replace(VAGUE_CAT_REF_RE, (_full, numStr: string) => {
    const cid = Number(numStr);
    const target = catById.get(cid);
    if (!target) {
      hadUnresolvedRef = true;
      return '';
    }
    return `'${target.name}'`;
  });

  // 3. Rewrite bare "[N]" that does not already name the category
  note = note.replace(BRACKET_CAT_REF_RE, (full, numStr: string) => {
    const cid = Number(numStr);
    const target = catById.get(cid);
    if (!target) {
      hadUnresolvedRef = true;
      return '';
    }
    if (note.toLowerCase().includes(target.name.toLowerCase())) {
      return full;
    }
    return `'${target.name}'`;
  });

  note = note.replace(/\s+/g, ' ').replace(/\s+([.,;:])/g, '$1').trim();

  // 4. If vague refs failed to resolve (e.g., "Releasing item 99") or produced an empty stub,
  // build an explicit fallback from the released catalog lines
  const isBrokenStub =
    !note ||
    /^(?:releasing|release|keeping|keep|unlocking|only|except)\s*[.,;:]?$/i.test(note) ||
    hadUnresolvedRef;

  if (isBrokenStub) {
    const keepSet = new Set(keepItemIndexes || []);
    const releasedItems = catDef.items.filter((_, idx) => !keepSet.has(idx));
    if (releasedItems.length > 0 && releasedItems.length < catDef.items.length) {
      const explicit = releasedItems.map((line) => `'${line}'`).join(', ');
      note = `Releasing ${explicit} only; all other '${catDef.name}' items stay locked.`;
    } else if (!note || /^(?:releasing|release|keeping|keep|unlocking|only|except)\s*[.,;:]?$/i.test(note)) {
      return undefined;
    }
  }

  if (options.preserveExactPhysicsNote) {
    return note;
  }

  return capNoteLength(note, options.maxLength ?? MAX_FREE_NOTE_LENGTH);
}

// ============================================================================
// OFFLINE CHANGE TEXT CLEANER (Item 3)
// ============================================================================

const TYPO_REPLACEMENTS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\b(slleve|sleve|sleev)s\b/gi, replacement: 'sleeves' },
  { pattern: /\b(slleve|sleve|sleev)\b/gi, replacement: 'sleeve' },
  { pattern: /\b(trouserz|trowsers|trousres|trousars)\b/gi, replacement: 'trousers' },
  { pattern: /\b(bakground|backround|backgroung|backgorund)\b/gi, replacement: 'background' },
  { pattern: /\b(outift|oufit|outfti)\b/gi, replacement: 'outfit' },
  { pattern: /\b(strighten|straigten|straiten)\b/gi, replacement: 'straighten' },
  { pattern: /\b(roate|roatte|rotatte)\b/gi, replacement: 'rotate' },
  { pattern: /\b(horrizon|horison)\b/gi, replacement: 'horizon' },
  { pattern: /\b(overaly|overlyas)\b/gi, replacement: 'overlay' },
  { pattern: /\b(watermak|watremark)\b/gi, replacement: 'watermark' },
  { pattern: /\b(jewlery|jewelery|jwellery)\b/gi, replacement: 'jewelry' },
  { pattern: /\b(hairstlye|haristyle|hairstye)\b/gi, replacement: 'hairstyle' },
  { pattern: /\b(expresion|expresssion)\b/gi, replacement: 'expression' },
  { pattern: /\b(lightng|lighing|ligting)\b/gi, replacement: 'lighting' },
  { pattern: /\b(refelction|reflecion)\b/gi, replacement: 'reflection' },
  { pattern: /\b(shaddow|shadwo)\b/gi, replacement: 'shadow' },
  { pattern: /\b(untoched|untouchd)\b/gi, replacement: 'untouched' },
  { pattern: /\b(evrything|everyting)\b/gi, replacement: 'everything' },
];

/**
 * Cleans a raw user sentence for the offline draft CHANGE block:
 * - Strips conversational/prompt filler ("a prompt for", "I want to", "while keeping rest locked", etc.)
 * - Normalizes obvious safe typos
 * - Ensures clean capitalization and punctuation
 */
export function cleanOfflineChangeText(rawTask: string): string {
  let text = (rawTask || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';

  // Normalize safe typos first so filler matching works even on typo'd trailing filler
  for (const { pattern, replacement } of TYPO_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  // Strip leading prompt-request filler (iteratively in case chained)
  const leadingFillers: RegExp[] = [
    /^(?:please\s+)?(?:can\s+you\s+|could\s+you\s+|help\s+me\s+)?(?:write|create|generate|make|give\s+me|build)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+)?(?:i2i\s+|image\s+)?prompt\s+(?:for|to)\s+/i,
    /^(?:a\s+|an\s+)?(?:i2i\s+|image\s+)?prompt\s+(?:for|to)\s+/i,
    /^(?:i\s+want\s+to|i\s+would\s+like\s+to|i'd\s+like\s+to|i\s+need\s+to)\s+/i,
    /^(?:please|just)\s+/i,
  ];
  for (let pass = 0; pass < 3; pass++) {
    const before = text;
    for (const re of leadingFillers) {
      text = text.replace(re, '').trim();
    }
    if (text === before) break;
  }

  // Strip trailing "keep everything else locked/untouched" filler (redundant with STRICT LOCK INSTRUCTION)
  const trailingFillers: RegExp[] = [
    /[,;]?\s*(?:while\s+)?(?:keeping|keep|leave|leaving)\s+(?:the\s+)?(?:rest\s+(?:of\s+)?(?:everything|it|all)?|everything\s+else|all\s+else|other\s+things?)\s+(?:completely\s+|strictly\s+|exactly\s+)?(?:untouched|locked|unchanged|the\s+same|as\s+it\s+is|intact)\.?\s*$/i,
    /[,;]?\s*(?:and\s+)?(?:do\s+not|don't)\s+change\s+(?:anything\s+else|the\s+rest)\.?\s*$/i,
  ];
  for (const re of trailingFillers) {
    text = text.replace(re, '').trim();
  }

  // Clean trailing dangling punctuation
  text = text.replace(/[,;:\s]+$/, '').trim();
  if (!text) return (rawTask || '').trim();

  // Capitalize first letter and end with a period if no sentence punctuation
  text = text.charAt(0).toUpperCase() + text.slice(1);
  if (!/[.!?]$/.test(text)) {
    text += '.';
  }

  return text;
}
