/**
 * Guided Swap — Deterministic, two-image mobile-first prompt builder.
 *
 * Completely independent from Advanced Swap Studio recipes and persisted Advanced state.
 * - Image 1 = Pose Reference (always controls pose, head angle, framing, crop, camera viewpoint)
 * - Image 2 = Subject Reference (always controls facial identity, facial structure, body proportions)
 * - Zero AI calls; identical selections always produce byte-identical prompt text.
 */

export type GuidedBinarySource = 'image1' | 'image2';
export type GuidedBackgroundSource = 'image1' | 'image2' | 'image1_layout_image2_style';

export type GuidedSwapFieldKey =
  | 'expressionGaze'
  | 'skin'
  | 'outfit'
  | 'hairstyle'
  | 'ornaments'
  | 'background'
  | 'lighting';

export interface GuidedSwapSelections {
  expressionGaze: GuidedBinarySource;
  skin: GuidedBinarySource;
  outfit: GuidedBinarySource;
  hairstyle: GuidedBinarySource;
  ornaments: GuidedBinarySource;
  background: GuidedBackgroundSource;
  lighting: GuidedBinarySource;
}

export const DEFAULT_GUIDED_SWAP_SELECTIONS: Readonly<GuidedSwapSelections> = Object.freeze({
  expressionGaze: 'image2',
  skin: 'image2',
  outfit: 'image2',
  hairstyle: 'image2',
  ornaments: 'image2',
  background: 'image2',
  lighting: 'image2',
});

export interface GuidedLockedRowMeta {
  id: 'poseFraming' | 'identityBody';
  label: string;
  source: GuidedBinarySource;
  sourceLabel: string;
  includes: string;
}

export interface GuidedEditableRowMeta {
  key: GuidedSwapFieldKey;
  label: string;
  shortLabel: string;
  includes: string;
  hybridOptionLabel?: string;
  hybridOptionIncludes?: string;
}

export const GUIDED_LOCKED_ROWS: readonly GuidedLockedRowMeta[] = [
  {
    id: 'poseFraming',
    label: 'Pose & framing',
    source: 'image1',
    sourceLabel: 'Image 1',
    includes:
      'Body posture, head angle (tilt, turn, and pitch), limb and hand placement, camera viewpoint, crop, framing, and where the subject sits in the frame.',
  },
  {
    id: 'identityBody',
    label: 'Facial identity & body proportions',
    source: 'image2',
    sourceLabel: 'Image 2',
    includes:
      'Who the person is: facial identity, facial bone structure (eyes, brows, nose, lips, jawline, ears), and overall body build and proportions.',
  },
];

export const GUIDED_EDITABLE_ROWS: readonly GuidedEditableRowMeta[] = [
  {
    key: 'expressionGaze',
    label: 'Expression & gaze',
    shortLabel: 'expression & gaze',
    includes:
      'Smile or mouth shape, brow/cheek movement, eye openness, and eye gaze direction. Changes facial movement and eye direction only—never replaces Image 2’s face or Image 1’s head angle.',
  },
  {
    key: 'skin',
    label: 'Skin color, tone & texture',
    shortLabel: 'skin color, tone & texture',
    includes:
      'Visible skin color, undertone, natural pores, surface texture, marks, moles, freckles, and sheen. Does not alter Image 2’s facial structure or body proportions.',
  },
  {
    key: 'outfit',
    label: 'Outfit & footwear',
    shortLabel: 'outfit & footwear',
    includes:
      'Visible garment type, color, fabric, pattern, neckline, sleeves, hem, and visible footwear—refitted with natural drape and folds for Image 1’s pose and Image 2’s body.',
  },
  {
    key: 'hairstyle',
    label: 'Hairstyle',
    shortLabel: 'hairstyle',
    includes:
      'Hair shape, length, volume, texture, color, parting, and styling, adapted naturally to Image 1’s head angle without changing Image 2’s facial identity.',
  },
  {
    key: 'ornaments',
    label: 'Ornaments & accessories',
    shortLabel: 'ornaments & accessories',
    includes:
      'Visible jewelry, earrings, chains, watches, glasses, hair accessories, and similar worn items from the chosen image only, placed naturally with no invented extras.',
  },
  {
    key: 'background',
    label: 'Background & environment',
    shortLabel: 'background & environment',
    includes:
      'Room or scene layout, architectural surfaces, furniture or supports required by the pose, and visible background objects.',
    hybridOptionLabel: 'Image 1’s layout, styled like Image 2',
    hybridOptionIncludes:
      'Keeps Image 1’s room type, spatial layout, and pose supports while borrowing Image 2’s palette, materials, finishes, and decor style (for example, if Image 1 is a bedroom and Image 2 is a kitchen, the result stays a bedroom styled with Image 2’s colors and finishes—never a kitchen or a blend with kitchen appliances). Does not change Lighting.',
  },
  {
    key: 'lighting',
    label: 'Overall lighting',
    shortLabel: 'overall lighting',
    includes:
      'Light direction, softness, color temperature, brightness, contrast, highlights, and recalculated cast and contact shadows across subject and scene.',
  },
];

export function createDefaultGuidedSelections(): GuidedSwapSelections {
  return { ...DEFAULT_GUIDED_SWAP_SELECTIONS };
}

/**
 * Pure single-field updater. Guarantees changing one row (such as Background)
 * never mutates any other row (such as Lighting).
 */
export function setGuidedSelection<K extends GuidedSwapFieldKey>(
  current: GuidedSwapSelections,
  key: K,
  value: GuidedSwapSelections[K]
): GuidedSwapSelections {
  if (current[key] === value) return current;
  return {
    ...current,
    [key]: value,
  };
}

export interface GuidedSourceSummary {
  headline: string;
  fromImage1: string[];
  fromImage2: string[];
  hybridBackground: string | null;
}

function formatReadableList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

export function isDefaultGuidedSelections(selections: GuidedSwapSelections): boolean {
  return (
    selections.expressionGaze === 'image2' &&
    selections.skin === 'image2' &&
    selections.outfit === 'image2' &&
    selections.hairstyle === 'image2' &&
    selections.ornaments === 'image2' &&
    selections.background === 'image2' &&
    selections.lighting === 'image2'
  );
}

/**
 * Builds the plain-language source summary shown above the prompt preview.
 */
export function buildGuidedSourceSummary(selections: GuidedSwapSelections): GuidedSourceSummary {
  const fromImage1: string[] = ['Pose & framing (locked)'];
  const fromImage2: string[] = ['Facial identity & body proportions (locked)'];
  let hybridBackground: string | null = null;

  const image1EditableShorts: string[] = [];
  const image2EditableShorts: string[] = [];

  for (const row of GUIDED_EDITABLE_ROWS) {
    const val = selections[row.key];
    if (row.key === 'background' && val === 'image1_layout_image2_style') {
      hybridBackground = 'Background & environment (Image 1’s layout, styled like Image 2)';
    } else if (val === 'image1') {
      fromImage1.push(row.label);
      image1EditableShorts.push(row.shortLabel);
    } else {
      fromImage2.push(row.label);
      image2EditableShorts.push(row.shortLabel);
    }
  }

  let headline: string;
  if (isDefaultGuidedSelections(selections)) {
    headline =
      'Put the person from Image 2 in Image 1’s pose and framing; keep the other visible details from Image 2.';
  } else {
    const parts: string[] = ['Put the person from Image 2 in Image 1’s pose and framing'];
    if (image1EditableShorts.length > 0) {
      parts.push(`take ${formatReadableList(image1EditableShorts)} from Image 1`);
    }
    if (hybridBackground) {
      parts.push('use Image 1’s layout styled like Image 2 for background & environment');
    }
    if (image2EditableShorts.length > 0) {
      parts.push(`keep ${formatReadableList(image2EditableShorts)} from Image 2`);
    }
    headline = `${parts.join('; ')}.`;
  }

  return {
    headline,
    fromImage1,
    fromImage2,
    hybridBackground,
  };
}

function sourceTag(source: GuidedBinarySource): string {
  return source === 'image1' ? 'Image 1' : 'Image 2';
}

function otherSourceTag(source: GuidedBinarySource): string {
  return source === 'image1' ? 'Image 2' : 'Image 1';
}

function buildExpressionGazeBlock(source: GuidedBinarySource): string {
  const chosen = sourceTag(source);
  const other = otherSourceTag(source);
  return `EXPRESSION & GAZE (Source: ${chosen}):
- Take facial expression (mouth shape, smile, brow movement, cheek tension, and eye openness) and eye gaze direction from ${chosen} rather than ${other}.
- Expression adjusts facial muscle movement only and must NOT replace Image 2’s facial identity or facial bone structure.
- Gaze controls eye direction only and must NOT alter Image 1’s locked head angle, head tilt, or head turn.`;
}

function buildSkinBlock(source: GuidedBinarySource): string {
  const chosen = sourceTag(source);
  const other = otherSourceTag(source);
  return `SKIN COLOR, TONE & TEXTURE (Source: ${chosen}):
- Take visible skin color, undertone, natural pores, surface texture, marks, moles, freckles, and natural sheen consistently across all visible skin from ${chosen} rather than ${other}.
- Applying ${chosen}’s skin appearance must NOT alter Image 2’s facial identity, facial structure, or body proportions.
- Keep natural photographic skin detail with no airbrushing, plastic smoothing, or invented marks.`;
}

function buildOutfitBlock(source: GuidedBinarySource): string {
  const chosen = sourceTag(source);
  const other = otherSourceTag(source);
  return `OUTFIT & FOOTWEAR (Source: ${chosen}):
- Take the visible garment type, color, fabric, pattern, neckline, sleeves, hem, trims, and visible footwear from ${chosen}, replacing ${other}’s clothing completely.
- Recalculate garment fit, tension, drape, and folds naturally for Image 1’s pose and Image 2’s body proportions.
- Show only clothing and footwear visible within Image 1’s framing; do not invent hidden layers or unshown footwear.`;
}

function buildHairstyleBlock(source: GuidedBinarySource): string {
  const chosen = sourceTag(source);
  const other = otherSourceTag(source);
  return `HAIRSTYLE (Source: ${chosen}):
- Take hair shape, length, volume, texture, color, parting, hairline, and overall styling from ${chosen} rather than ${other}.
- Adapt hair fall and perspective naturally to Image 1’s locked head angle and posture without replacing Image 2’s facial identity, facial structure, or body proportions.`;
}

function buildOrnamentsBlock(source: GuidedBinarySource): string {
  const chosen = sourceTag(source);
  const other = otherSourceTag(source);
  return `ORNAMENTS & ACCESSORIES (Source: ${chosen}):
- Keep only the visible jewelry, earrings, necklaces, bracelets, watches, glasses, or accessories shown in ${chosen}; do not carry over accessories from ${other}.
- Place and orient each visible accessory naturally on Image 1’s pose and Image 2’s body proportions.
- Do not invent extra jewelry or unshown accessories.`;
}

function buildBackgroundBlock(source: GuidedBackgroundSource): string {
  if (source === 'image1') {
    return `BACKGROUND & ENVIRONMENT (Source: Image 1):
- Take the room or scene type, spatial layout, architectural surfaces, furniture or pose supports, and visible background objects from Image 1 under Image 1’s camera viewpoint and framing.
- Keep physical contact between the subject and any supporting surface natural; do not invent unrelated props or change Image 1’s setting.`;
  }

  if (source === 'image2') {
    return `BACKGROUND & ENVIRONMENT (Source: Image 2):
- Take the room or scene type, background surfaces, materials, decor, and visible environment objects from Image 2, adapted cleanly to Image 1’s camera viewpoint and framing.
- If Image 1’s pose relies on a physical support (such as a chair, bed, railing, or wall), integrate a matching support naturally into Image 2’s environment without inventing unrelated clutter.`;
  }

  return `BACKGROUND & ENVIRONMENT (Source: Image 1’s layout, styled like Image 2):
- Keep Image 1’s exact room type, spatial layout, architecture, camera perspective, and any furniture or physical supports required by Image 1’s pose.
- Borrow only Image 2’s color palette, materials, surface finishes, textures, and decor style to re-style Image 1’s surfaces and supports.
- Strictly preserve Image 1’s room identity: never convert Image 1’s room into Image 2’s room type and never import room-specific fixtures or appliances from Image 2 (for example, if Image 1 is a bedroom and Image 2 is a kitchen, keep the scene a bedroom with Image 2’s colors and finishes—not a kitchen and with no kitchen appliances).`;
}

function buildLightingBlock(source: GuidedBinarySource): string {
  const chosen = sourceTag(source);
  const other = otherSourceTag(source);
  return `OVERALL LIGHTING (Source: ${chosen}):
- Take light direction, softness or hardness, color temperature, brightness, contrast balance, and highlight/shadow character from ${chosen} rather than ${other}.
- Recalculate all cast shadows, contact shadows, and ambient occlusion consistently across the subject, outfit, accessories, and background surfaces under ${chosen}’s lighting.`;
}

/**
 * Deterministic Guided Swap prompt compiler.
 * - No AI calls; pure function of `selections`.
 * - Explicit ordered roles at the top (Image 1 = Pose Reference; Image 2 = Subject Reference).
 * - Each editable selection updates only its own source assignment and the concise GOAL summary,
 *   leaving zero contradictory source instructions elsewhere in the prompt.
 */
export function assembleGuidedSwapPrompt(selections: GuidedSwapSelections): string {
  const summary = buildGuidedSourceSummary(selections);

  const sections: string[] = [
    `IMAGE ROLES (attach photos in this exact order in your destination image tool):
Image 1 = Pose Reference; Image 2 = Subject Reference.
Attach Image 1 first, then Image 2 second.`,

    `GOAL:
${summary.headline}`,

    `POSE & FRAMING (Locked to Image 1):
- Image 1 always controls full posture, head angle (pitch, yaw, and tilt), neck orientation, torso twist, shoulder angle, limb and hand/finger placement, camera viewpoint, lens perspective, crop, framing, and subject placement in the frame.
- Match Image 1’s framing and visible body extent strictly; do not widen or narrow the crop or invent unshown body parts.`,

    `FACIAL IDENTITY & BODY PROPORTIONS (Locked to Image 2):
- Image 2 always controls facial identity, facial bone structure (face shape, eyes, eyebrows, nose, lips, jawline, chin, cheeks, and ears), and overall body proportions (build, shoulder width, waist, hips, and limb proportions).
- No expression, gaze, skin, or hairstyle selection may replace Image 2’s facial identity or body proportions.`,

    buildExpressionGazeBlock(selections.expressionGaze),
    buildSkinBlock(selections.skin),
    buildOutfitBlock(selections.outfit),
    buildHairstyleBlock(selections.hairstyle),
    buildOrnamentsBlock(selections.ornaments),
    buildBackgroundBlock(selections.background),
    buildLightingBlock(selections.lighting),

    `CONSISTENCY & RESTRAINT:
- Follow every source assignment above without blending conflicting sources.
- Recalculate garment drape, accessory placement, and shadows naturally for Image 1’s pose, Image 2’s body, and the selected lighting.
- Do not invent hidden details, extra accessories, or unshown objects.`,
  ];

  return sections.join('\n\n');
}
