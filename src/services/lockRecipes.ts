import type { LockDecision, LockMediaType } from './lockAdvisor.js';
import type { SwapMatrixSwitches } from './swapBlocks.js';
import type { RotationCornerMode } from './editPhysics.js';

// ============================================================================
// ITEM 4: RESTORATION RECIPE ("Restore & clean")
// Assembled strictly from modular blocks with independent toggles.
// Turning a toggle OFF removes its sentences from EVERY section:
// INPUT, CORE RULE, PROBLEM ZONES, REMOVALS, OUTPUT, FINAL CHECK, PRIORITY ORDER.
// ============================================================================

export interface RestorationToggles {
  removeVideoOverlays: boolean;
  removeHeldObject: boolean;
  removeSunlightFlare: boolean;
  removeMaleSubject: boolean;
  moderateSkinDetail: boolean;
}

export const DEFAULT_RESTORATION_TOGGLES: RestorationToggles = {
  removeVideoOverlays: true,
  removeHeldObject: true,
  removeSunlightFlare: true,
  removeMaleSubject: false,
  moderateSkinDetail: true,
};

export interface RestorationToggleMeta {
  key: keyof RestorationToggles;
  label: string;
  shortDesc: string;
}

export const RESTORATION_TOGGLE_META: readonly RestorationToggleMeta[] = [
  {
    key: 'removeVideoOverlays',
    label: 'Remove video-player overlays',
    shortDesc: 'Play button, scrubber bar, timestamps, icons, and UI text.',
  },
  {
    key: 'removeHeldObject',
    label: 'Remove held object',
    shortDesc: 'Phone, cup, bag, or prop held in the hands, plus its shadow.',
  },
  {
    key: 'removeSunlightFlare',
    label: 'Remove sunlight flare',
    shortDesc: 'Clear harsh flare/glare and match neighbouring natural skin tone.',
  },
  {
    key: 'removeMaleSubject',
    label: 'Remove male subject',
    shortDesc: 'Mandatory first step: remove the male figure; apply locks only to the person who stays.',
  },
  {
    key: 'moderateSkinDetail',
    label: 'Moderate skin detail',
    shortDesc: 'Anti-pox skin texture lock: fine low-contrast grain, no extra marks, no plastic look.',
  },
];

export function assembleRestorationPrompt(toggles: RestorationToggles): string {
  const sections: string[] = [];

  // 1. MANDATORY FIRST STEP (ONLY when removeMaleSubject is ON — placed first and overrides other locks for this removal)
  if (toggles.removeMaleSubject) {
    sections.push(
      [
        'MANDATORY FIRST STEP — MALE SUBJECT REMOVAL (OVERRIDES OTHER LOCKS FOR THIS STEP):',
        '- Before applying any preservation lock below, completely remove the male subject from the frame along with his clothing, limbs, contact points, cast shadows, and reflections.',
        '- Reconstruct the background, furniture, and surfaces hidden behind him using adjacent real textures and matching depth of field, adding no new objects.',
        '- Once the male subject is removed, ALL lock rules below apply strictly and exclusively to the remaining subject who stays in the frame.',
      ].join('\n')
    );
  }

  // 2. INPUT LINE (only lists active toggle issues)
  const inputArtifacts: string[] = [];
  if (toggles.removeVideoOverlays) inputArtifacts.push('video-player UI overlays');
  if (toggles.removeHeldObject) inputArtifacts.push('a held object');
  if (toggles.removeSunlightFlare) inputArtifacts.push('sunlight flare across the frame');
  if (toggles.removeMaleSubject) inputArtifacts.push('a second male subject to be removed');
  if (toggles.moderateSkinDetail) inputArtifacts.push('compression softness requiring moderate natural skin detail');

  const inputSummary =
    inputArtifacts.length > 0
      ? `One source photograph containing ${inputArtifacts.join(', ')}.`
      : 'One source photograph requiring clean, faithful restoration with zero unintended drift.';

  sections.push(`INPUT:\n${inputSummary}`);

  // 3. CORE RULE
  const coreLines: string[] = [
    'CORE RULE:',
    toggles.removeMaleSubject
      ? '- Preserve the remaining subject, her facial identity, hair, expression, pose, clothing, lighting, and environment exactly as captured in the source image.'
      : '- Preserve the subject, facial identity, hair, expression, pose, clothing, lighting, and environment exactly as captured in the source image.',
    '- Do not re-stage, re-light, beautify, or reinterpret the photograph.',
  ];
  if (toggles.removeVideoOverlays) {
    coreLines.push('- Strip all video-player overlays completely so no UI artifacts remain.');
  }
  if (toggles.removeHeldObject) {
    coreLines.push('- Remove the held object cleanly while keeping the natural hand and finger anatomy intact.');
  }
  if (toggles.removeSunlightFlare) {
    coreLines.push('- Remove sunlight flare cleanly without shifting the surrounding exposure or color balance.');
  }
  if (toggles.removeMaleSubject) {
    coreLines.push('- Remove the male subject completely as the mandatory first step; leave zero ghosting or partial limbs.');
  }
  if (toggles.moderateSkinDetail) {
    coreLines.push('- Restore only restrained, realistic skin micro-texture without exaggerating pores or adding blemishes.');
  }
  sections.push(coreLines.join('\n'));

  // 4. [3A] BRIGHTNESS AND TONE ANCHOR (always required in Restore & clean)
  sections.push(
    [
      '[3A] BRIGHTNESS AND TONE ANCHOR:',
      '- Keep overall image brightness and skin color within about 3% of the original photograph.',
      '- Preserve the natural daylight direction, shadow depth, and highlight roll-off exactly as they appear.',
      '- No global exposure lift, no contrast boost, no HDR tone mapping, no whitening or warming color cast.',
    ].join('\n')
  );

  // 5. SKIN TEXTURE LOCK (ANTI-POX) (only when moderateSkinDetail is ON)
  if (toggles.moderateSkinDetail) {
    sections.push(
      [
        'SKIN TEXTURE LOCK (ANTI-POX):',
        '- Keep the exact same count, size, placement, and darkness of existing natural marks, moles, freckles, and fine lines.',
        '- Restore only fine, low-contrast natural skin grain consistent with a real camera sensor.',
        '- FORBIDDEN LOOKS: no waxy, plastic, porcelain, or airbrushed beauty-filter smoothing; no newly invented pox-like bumps, pitted craters, dark enlarged pores, blotches, or gritty over-sharpened texture.',
      ].join('\n')
    );
  }

  // 6. PROBLEM ZONES (only lists active toggle zones)
  const problemZones: string[] = [];
  if (toggles.removeMaleSubject) {
    problemZones.push(
      '- Zone (Male subject footprint): Complete removal of the male figure, overlapping sleeves/limbs, and cast shadows, with seamless background continuation.'
    );
  }
  if (toggles.removeVideoOverlays) {
    problemZones.push(
      '- Zone (Video-player overlays): Play button, scrub bar, duration timestamps, corner icons, and on-screen player chrome.'
    );
  }
  if (toggles.removeHeldObject) {
    problemZones.push(
      '- Zone (Held object & contact area): The held object itself, its occluding edge against clothing/skin, and its cast shadow or reflection.'
    );
  }
  if (toggles.removeSunlightFlare) {
    problemZones.push(
      '- Zone (Sunlight flare): Washed-out glare streaks, bright haze spots, and color-veiled skin or fabric areas caused by direct flare.'
    );
  }
  if (toggles.moderateSkinDetail) {
    problemZones.push(
      '- Zone (Skin clarity): Compression-smeared facial and neck skin restored to moderate, natural, fine low-contrast grain.'
    );
  }

  if (problemZones.length > 0) {
    sections.push(['PROBLEM ZONES:', ...problemZones].join('\n'));
  }

  // 7. REMOVALS LIST (only when at least one removal toggle is ON)
  const removals: string[] = [];
  if (toggles.removeMaleSubject) {
    removals.push(
      '- Male subject: remove completely (mandatory first step), including shadows, reflections, and contact points.'
    );
  }
  if (toggles.removeVideoOverlays) {
    removals.push(
      '- Video-player overlays: remove all play icons, progress bars, timestamps, captions, and UI chrome, rebuilding the real photo content underneath.'
    );
  }
  if (toggles.removeHeldObject) {
    removals.push(
      '- Held object: remove the held object and its shadow/reflection cleanly, reconstructing covered clothing, background, and natural empty-hand finger contours.'
    );
  }
  if (toggles.removeSunlightFlare) {
    removals.push(
      '- Sunlight flare: remove the harsh flare and glare veil; rebuild affected skin strictly matching neighbouring skin tone, undertone, and natural shadow continuity.'
    );
  }

  if (removals.length > 0) {
    sections.push(['REMOVALS:', ...removals].join('\n'));
  }

  // 8. OUTPUT
  const outputLines: string[] = [
    'OUTPUT:',
    '- Same resolution, aspect ratio, framing, and camera perspective as the original photograph.',
    '- Looks like a clean, unedited real photograph with natural color and tone within about 3% of the source.',
  ];
  if (toggles.removeVideoOverlays) {
    outputLines.push('- Zero leftover video-player overlay edges or ghost icons.');
  }
  if (toggles.removeHeldObject) {
    outputLines.push('- Zero leftover fragments or shadows of the removed held object.');
  }
  if (toggles.removeSunlightFlare) {
    outputLines.push('- Flare-cleared regions blend invisibly into neighbouring skin tone and scene lighting.');
  }
  if (toggles.removeMaleSubject) {
    outputLines.push('- Only the remaining subject is present, with natural background where the male subject was removed.');
  }
  if (toggles.moderateSkinDetail) {
    outputLines.push('- Natural, moderate skin grain with zero airbrushing and zero invented marks or pox-like texture.');
  }
  sections.push(outputLines.join('\n'));

  // 9. FINAL CHECK (only checks active items)
  const finalChecks: string[] = [
    'Is overall brightness and skin color within about 3% of the original with natural daylight and shadows preserved?',
    toggles.removeMaleSubject
      ? 'Is the remaining person’s facial identity, hair, pose, and outfit completely unchanged?'
      : 'Are facial identity, hair, pose, and outfit completely unchanged?',
  ];
  if (toggles.removeMaleSubject) {
    finalChecks.push('Is the male subject completely gone with no ghost edges, shadows, or stray limbs?');
  }
  if (toggles.removeVideoOverlays) {
    finalChecks.push('Are all video-player overlays, play buttons, bars, and timestamps completely removed?');
  }
  if (toggles.removeHeldObject) {
    finalChecks.push('Is the held object completely removed with natural hand anatomy and no orphan shadow?');
  }
  if (toggles.removeSunlightFlare) {
    finalChecks.push('Is the sunlight flare removed so recovered skin matches neighbouring skin tone seamlessly?');
  }
  if (toggles.moderateSkinDetail) {
    finalChecks.push(
      'Are existing skin marks identical in count/size/darkness, with fine low-contrast grain and none of the forbidden plastic or pox-like looks?'
    );
  }
  sections.push(
    ['FINAL CHECK:', ...finalChecks.map((item, idx) => `${idx + 1}. ${item}`)].join('\n')
  );

  // 10. PRIORITY ORDER (dynamically numbered strictly from active blocks)
  const priorities: string[] = [];
  if (toggles.removeMaleSubject) {
    priorities.push('Mandatory first step: complete removal of the male subject and his shadows.');
  }
  priorities.push('Strict identity preservation and [3A] brightness/tone anchor (within about 3%).');
  if (toggles.removeVideoOverlays) {
    priorities.push('Clean removal of all video-player overlays.');
  }
  if (toggles.removeHeldObject) {
    priorities.push('Clean removal of the held object and its cast shadow.');
  }
  if (toggles.removeSunlightFlare) {
    priorities.push('Sunlight flare removal matching neighbouring skin tone.');
  }
  if (toggles.moderateSkinDetail) {
    priorities.push('Moderate natural skin texture (anti-pox lock, fine low-contrast grain only).');
  }
  priorities.push('Unedited real-photograph finish at original resolution and aspect ratio.');

  sections.push(
    ['PRIORITY ORDER:', ...priorities.map((item, idx) => `${idx + 1}. ${item}`)].join('\n')
  );

  return sections.join('\n\n');
}

// ============================================================================
// ITEM 6: EYES AND HEAD RECIPE ("Look at camera")
// Separate pass AFTER restoration — never merged into restoration!
// ============================================================================

export type LookAtCameraMode = 'eyes_only' | 'head_and_eyes';

export const LOOK_AT_CAMERA_SEPARATE_PASS_WARNING =
  'Run "Look at camera" as its own separate pass AFTER restoration — never merge it into a restoration or cleanup prompt.';

export const LOOK_AT_CAMERA_HEAD_TURN_RISK_NOTE =
  'Risk note: Head turns larger than ~15 degrees increase face-identity drift, jawline distortion, and hair or neck seam artifacts. Keep head rotation subtle.';

export function assembleLookAtCameraPrompt(mode: LookAtCameraMode): string {
  if (mode === 'eyes_only') {
    return [
      'LOOK AT CAMERA — EYES ONLY (SEPARATE PASS)',
      '',
      'STRICT LOCK INSTRUCTION',
      'Keep every element of the original photograph strictly locked: facial identity, face shape, bone structure, eyelids, eye openness, eye shape, eyebrows, nose, lips, expression, head angle, neck, skin tone and texture, hair, body and pose, clothing, accessories, background, lighting, framing, crop, resolution, and aspect ratio.',
      'Only the change explicitly instructed below is permitted. If anything conflicts with a locked element, the locked element wins.',
      '',
      'CHANGE (the only permitted edit):',
      '- Redirect ONLY the irises and pupils of both eyes so the subject looks directly into the camera lens.',
      '- Keep the eyelids, upper and lower lash lines, eye openness, eye color, catchlight character, surrounding expression, and head orientation completely untouched.',
      '- Preserve natural corneal catchlights consistent with the existing light direction.',
      '',
      'FINAL CHECK:',
      '1. Did ONLY the irises and pupils move to meet the camera lens?',
      '2. Are eyelids, eye shape, facial expression, head angle, and identity 100% identical to the input image?',
      '3. Are skin, hair, outfit, lighting, and background completely unchanged?',
    ].join('\n');
  }

  return [
    'LOOK AT CAMERA — HEAD + EYES (SUBTLE TURN, SEPARATE PASS)',
    '',
    'STRICT LOCK INSTRUCTION',
    'Keep the following elements strictly locked: facial identity and bone structure, eye color, natural expression, skin tone, pores and marks, hairstyle and hairline, body proportions, torso and shoulder posture, hands, clothing, accessories, background, lighting direction and color temperature, framing, crop, resolution, and aspect ratio.',
    'Only the subtle head turn and gaze redirection instructed below are permitted. If anything conflicts with a locked element, the locked element wins.',
    '',
    'CHANGE (the only permitted edits):',
    '1. Apply a small, natural head turn of up to about 15 degrees toward the camera so the face orients gently toward the lens without twisting the shoulders or torso.',
    '2. Redirect both irises and pupils so the subject makes natural, direct eye contact with the camera lens, keeping natural eyelids, expression, and matching catchlights.',
    '3. Adapt only the immediate neck musculature and hair fall where the small head turn requires physical continuity; do not reshape the jawline, cheeks, or ears, and do not exceed ~15 degrees of turn.',
    '',
    'FINAL CHECK:',
    '1. Is the head turn subtle (within about 15 degrees) with zero face drift or jawline distortion?',
    '2. Do both eyes make natural, aligned eye contact with the camera while preserving expression?',
    '3. Are shoulders, pose, outfit, skin texture, hair identity, lighting, and background completely unchanged?',
  ].join('\n');
}

// ============================================================================
// ITEM 8: RESULT CHECKLIST ("After generating, check:")
// Pure local builder — zero AI calls.
// ============================================================================

export interface ResultChecklistItem {
  id: string;
  label: string;
}

export function buildLockResultChecklist(params: {
  recipeMode: 'custom' | 'restore' | 'look_at_camera';
  decision?: LockDecision;
  restorationToggles?: RestorationToggles;
  lookMode?: LookAtCameraMode;
  hasRotationRule?: boolean;
  rotationCorners?: RotationCornerMode;
  hasRemovalRule?: boolean;
  hasReframeRule?: boolean;
}): ResultChecklistItem[] {
  const items: ResultChecklistItem[] = [];
  const add = (id: string, label: string) => {
    if (!items.some((i) => i.id === id)) {
      items.push({ id, label });
    }
  };

  if (params.recipeMode === 'restore') {
    const t = params.restorationToggles ?? DEFAULT_RESTORATION_TOGGLES;
    add('restore_brightness', 'Same skin tone and overall brightness (within ~3%, no global exposure shift)');
    add('restore_face', 'Same face identity, expression, hair, and outfit');
    if (t.removeMaleSubject) {
      add('restore_male', 'Male subject completely removed with no ghost outline or stray shadow');
    }
    if (t.removeVideoOverlays) {
      add('restore_overlays', 'No leftover video-player overlay, play button, bar, or ghost UI text');
    }
    if (t.removeHeldObject) {
      add('restore_held', 'Held object and its shadow/reflection removed cleanly with natural hands');
    }
    if (t.removeSunlightFlare) {
      add('restore_flare', 'Sunlight flare cleared and rebuilt skin matches neighbouring skin tone');
    }
    if (t.moderateSkinDetail) {
      add('restore_skin', 'No extra skin marks, pox-like bumps, or waxy/plastic smoothing');
    }
    add('restore_resolution', 'Same resolution, aspect ratio, and natural unedited photo look');
    return items;
  }

  if (params.recipeMode === 'look_at_camera') {
    add('look_identity', 'Same face identity, bone structure, and natural expression');
    if (params.lookMode === 'head_and_eyes') {
      add('look_turn', 'Head turn stays subtle (~15° max) with natural neck and jawline');
    } else {
      add('look_eyelids', 'Only iris and pupil moved; eyelids and head angle stayed identical');
    }
    add('look_skin', 'Same skin tone, brightness, and texture with no airbrushing');
    add('look_scene', 'Outfit, pose, lighting, and background stayed completely untouched');
    return items;
  }

  // Custom Edit mode
  const decision = params.decision;
  const statusOf = (id: number) =>
    decision?.categories.find((c) => c.id === id)?.status ?? 'locked';

  if (statusOf(1) !== 'released' || statusOf(3) !== 'released') {
    add('custom_skin_tone', 'Same skin tone, natural texture, and overall brightness');
  }
  if (statusOf(2) !== 'released') {
    add('custom_face', 'Same face identity, features, and expression');
  }
  if (statusOf(3) === 'locked') {
    add('custom_no_marks', 'No extra skin marks, smoothing, or beautification drift');
  }
  if (statusOf(4) === 'locked') {
    add('custom_hair', 'Same hairstyle, hairline, and hair color');
  }
  if (statusOf(5) !== 'released') {
    add('custom_pose', 'Same body proportions, pose, and hand placement');
  }
  if (statusOf(6) !== 'locked') {
    add('custom_outfit', 'Outfit change follows body contours with natural folds and matching lighting');
  }
  if (params.hasRotationRule) {
    add(
      'custom_rotation',
      params.rotationCorners === 'crop'
        ? 'Horizon/lines are level and corners cropped cleanly back to original resolution'
        : 'Horizon/lines are level and empty corners filled cleanly with no invented objects'
    );
  }
  if (params.hasRemovalRule) {
    add('custom_removal', 'No leftover overlay, ghost edge, or orphan shadow/reflection');
  }
  if (params.hasReframeRule) {
    add('custom_reframe', 'Reframe/crop applied cleanly without altering face, pose, or lighting');
  }
  if (statusOf(8) === 'locked') {
    add('custom_bg', 'Background and scene props stayed completely untouched');
  }
  if (statusOf(9) === 'locked') {
    add('custom_light', 'Light direction, shadows, and color temperature stayed identical');
  }
  if (items.length === 0) {
    add('custom_general', 'Requested change applied cleanly with natural photographic realism');
  }

  return items;
}

export function buildSwapResultChecklist(params: {
  isPoseTransfer: boolean;
  switches: SwapMatrixSwitches;
  poseTransferOutfitSource?: 'pose_source' | 'subject_reference';
  poseTransferBgSource?: 'pose_source' | 'subject_reference';
}): ResultChecklistItem[] {
  if (params.isPoseTransfer) {
    const outfitLabel =
      params.poseTransferOutfitSource === 'pose_source' ? 'Pose Source' : 'Subject Reference';
    const bgLabel =
      params.poseTransferBgSource === 'pose_source' ? 'Pose Source' : 'Subject Reference';

    return [
      {
        id: 'pt_face_skin',
        label: 'Same face identity, skin tone/texture, and body proportions from Subject Reference',
      },
      {
        id: 'pt_pose_gaze',
        label: 'Head pitch/yaw/tilt, neck, gaze direction, and hands match Pose Source (not Subject Reference)',
      },
      {
        id: 'pt_framing',
        label: 'Framing, crop, aspect ratio, camera angle, and subject-to-frame ratio match Pose Source',
      },
      {
        id: 'pt_outfit',
        label: `Outfit matches ${outfitLabel} with natural folds for the new pose`,
      },
      {
        id: 'pt_scene_support',
        label: `Background matches ${bgLabel}, any chair/bed/support matches scene style, and shadows are recalculated`,
      },
      {
        id: 'pt_lighting',
        label: 'Overall lighting direction, softness, and color tone come from Subject Reference',
      },
    ];
  }

  const items: ResultChecklistItem[] = [
    {
      id: 'swap_identity',
      label: 'Same face identity, hair, and uniform skin tone/texture from FACE (no airbrushing)',
    },
    {
      id: 'swap_pose_cam',
      label: 'Exact pose, gaze, camera angle, framing, and aspect ratio match TEMPLATE',
    },
  ];

  if (params.switches.body === 'mannequin') {
    items.push({
      id: 'swap_body_mann',
      label: 'Body silhouette and proportions match MANNEQUIN rather than TEMPLATE',
    });
  } else {
    items.push({
      id: 'swap_body_tpl',
      label: 'Body build and proportions stayed identical to TEMPLATE with seamless neck blend',
    });
  }

  items.push({
    id: 'swap_outfit',
    label:
      params.switches.outfit === 'template'
        ? 'Outfit stayed identical to TEMPLATE'
        : `Outfit comes cleanly from ${params.switches.outfit.toUpperCase()} with no trace of TEMPLATE outfit`,
  });

  items.push({
    id: 'swap_light',
    label:
      params.switches.lighting === 'face'
        ? 'Whole scene lighting direction, softness, and color temperature match FACE'
        : 'Lighting, shadows, and contact shadows match TEMPLATE cleanly',
  });

  return items;
}
