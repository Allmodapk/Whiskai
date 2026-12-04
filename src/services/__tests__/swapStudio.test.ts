import assert from 'node:assert/strict';
import {
  SWAP_V1_TEXT,
  SWAP_V2_TEXT,
  SWAP_V3_1_TEXT,
  SWAP_V1_SUB_2_TEXT,
  POSE_TRANSFER_TEXT,
  SWAP_PRESET_TEXT_BY_ID,
  normalizePresetWhitespace,
  SwapPresetId,
} from '../swapPresets';
import {
  PRESET_SWITCHES,
  DEFAULT_SWAP_SWITCHES,
  DEFAULT_POSE_TRANSFER_SWITCHES,
  assembleSwapPrompt,
  assemblePoseTransferPrompt,
  getImagesNeeded,
  SwapMatrixSwitches,
} from '../swapBlocks';
import {
  checkSwapConflicts,
  hasBlockingSwapConflict,
} from '../swapConflicts';
import {
  LOCKED_SWAP_PRESETS,
  SWAP_STORAGE_KEYS,
  computeImageHash,
  getRecipeRunTally,
  getAllSwapRecipes,
  duplicateSwapRecipe,
  getSwapRecipeById,
  SwapRunLogEntry,
} from '../swapRecipes';
import {
  DEFAULT_GUIDED_SWAP_SELECTIONS,
  GUIDED_EDITABLE_ROWS,
  GUIDED_LOCKED_ROWS,
  createDefaultGuidedSelections,
  setGuidedSelection,
  buildGuidedSourceSummary,
  assembleGuidedSwapPrompt,
} from '../guidedSwap';
import { buildSwapResultChecklist } from '../lockRecipes';

console.log('Running Swap Studio unit tests...');

// 1. Test Determinism: identical switches and options always return byte-identical output
{
  const customSwitches: SwapMatrixSwitches = {
    body: 'mannequin',
    outfit: 'face',
    expression: 'face',
    background: 'template',
    lighting: 'face',
    ornaments: 'template',
  };
  const run1 = assembleSwapPrompt(customSwitches, { peopleCount: 2, secondPersonSwapped: true });
  const run2 = assembleSwapPrompt(customSwitches, { peopleCount: 2, secondPersonSwapped: true });
  assert.equal(run1, run2, 'assembleSwapPrompt must be 100% deterministic');
}

// 2. Test that locked presets output the exact verbatim preset constants
{
  assert.equal(
    assembleSwapPrompt(PRESET_SWITCHES.swap_v1, { lockedPresetId: 'swap_v1' }),
    SWAP_V1_TEXT,
    'Locked Swap v1 must equal SWAP_V1_TEXT verbatim'
  );
  assert.equal(
    assembleSwapPrompt(PRESET_SWITCHES.swap_v2, { lockedPresetId: 'swap_v2' }),
    SWAP_V2_TEXT,
    'Locked Swap v2 must equal SWAP_V2_TEXT verbatim'
  );
  assert.equal(
    assembleSwapPrompt(PRESET_SWITCHES.swap_v3_1, { lockedPresetId: 'swap_v3_1' }),
    SWAP_V3_1_TEXT,
    'Locked Swap v3.1 must equal SWAP_V3_1_TEXT verbatim'
  );
  assert.equal(
    assembleSwapPrompt(PRESET_SWITCHES.swap_v1_sub_2, { lockedPresetId: 'swap_v1_sub_2' }),
    SWAP_V1_SUB_2_TEXT,
    'Locked Swap v1 Sub 2 must equal SWAP_V1_SUB_2_TEXT verbatim'
  );
}

// 3. Test that block-assembled prompts (without lockedPresetId) match verbatim preset texts
{
  const presetIds: SwapPresetId[] = ['swap_v1', 'swap_v2', 'swap_v3_1', 'swap_v1_sub_2'];
  for (const id of presetIds) {
    const assembled = assembleSwapPrompt(PRESET_SWITCHES[id]);
    const normAssembled = normalizePresetWhitespace(assembled);
    const normVerbatim = normalizePresetWhitespace(SWAP_PRESET_TEXT_BY_ID[id]);
    assert.equal(
      normAssembled,
      normVerbatim,
      `Block-assembled output for ${id} must match verbatim preset text after whitespace normalization`
    );
  }
}

// 4. Test Switch-to-Block Filtering
{
  // 4a. Outfit = 'template' vs Outfit = 'face'
  const promptOutfitTemplate = assembleSwapPrompt({
    ...DEFAULT_SWAP_SWITCHES,
    body: 'mannequin',
    outfit: 'template',
  });
  assert.ok(
    promptOutfitTemplate.includes(
      '- Exact outfit design, color, fabric, pattern, trims and details, refitted to the new body'
    ),
    'Outfit=template must include outfit bullet in KEEP EXACTLY FROM TEMPLATE'
  );
  assert.ok(
    !promptOutfitTemplate.includes("SUBJECT 1 OUTFIT (from FACE, replaces TEMPLATE's outfit completely):"),
    'Outfit=template must NOT include SUBJECT 1 OUTFIT from FACE block'
  );

  const promptOutfitFace = assembleSwapPrompt({
    ...DEFAULT_SWAP_SWITCHES,
    body: 'mannequin',
    outfit: 'face',
  });
  assert.ok(
    !promptOutfitFace.includes(
      '- Exact outfit design, color, fabric, pattern, trims and details, refitted to the new body'
    ),
    'Outfit=face must remove outfit bullet from KEEP EXACTLY FROM TEMPLATE'
  );
  assert.ok(
    promptOutfitFace.includes("SUBJECT 1 OUTFIT (from FACE, replaces TEMPLATE's outfit completely):"),
    'Outfit=face must add SUBJECT 1 OUTFIT block'
  );

  // 4b. Body = 'template' vs Body = 'mannequin'
  const promptBodyTemplate = assembleSwapPrompt({
    ...DEFAULT_SWAP_SWITCHES,
    body: 'template',
  });
  assert.ok(
    promptBodyTemplate.includes('HEAD AND BODY MATCH:'),
    'Body=template must include HEAD AND BODY MATCH block'
  );
  assert.ok(
    !promptBodyTemplate.includes('SUBJECT 1 BODY (from MANNEQUIN only, HIGHEST PRIORITY):'),
    'Body=template must NOT include SUBJECT 1 BODY from MANNEQUIN block'
  );

  // 4c. Text Anchors insertion
  const promptWithAnchors = assembleSwapPrompt(
    {
      ...PRESET_SWITCHES.swap_v3_1,
    },
    {
      lockedPresetId: 'swap_v3_1',
      anchors: {
        faceLightingEnabled: true,
        faceLightingText: 'Warm golden key light from camera-left.',
        faceOutfitEnabled: true,
        faceOutfitText: 'Emerald silk blouse with structured collar.',
        mannequinBuildEnabled: true,
        mannequinBuildText: 'Curvy hourglass proportions with 0.7 waist-to-hip ratio.',
      },
    }
  );
  assert.ok(
    promptWithAnchors.includes('- TEXT ANCHOR: Warm golden key light from camera-left.'),
    'Lighting text anchor must be inserted when enabled'
  );
  assert.ok(
    promptWithAnchors.includes('- TEXT ANCHOR: Emerald silk blouse with structured collar.'),
    'Outfit text anchor must be inserted when enabled'
  );
  assert.ok(
    promptWithAnchors.includes(
      '- TEXT ANCHOR: Curvy hourglass proportions with 0.7 waist-to-hip ratio.'
    ),
    'Mannequin build text anchor must be inserted when enabled'
  );
}

// 5. Test Conflict Checker rules (missing required image is the ONLY blocking condition)
{
  // Missing Template and Face -> 2 blocking conflicts
  const missingBoth = checkSwapConflicts({
    switches: DEFAULT_SWAP_SWITCHES,
    hasTemplateImage: false,
    hasFaceImage: false,
    hasMannequinImage: false,
    hasManImage: false,
    peopleCount: 1,
  });
  assert.equal(hasBlockingSwapConflict(missingBoth), true);
  assert.equal(
    missingBoth.filter((c) => c.blocking).length,
    2,
    'Missing Template and Face must both be blocking'
  );

  // Present Template and Face, but trigger all 7 warning conditions -> 0 blocking, all warnings
  const allWarnings = checkSwapConflicts({
    switches: {
      body: 'mannequin',
      outfit: 'face',
      expression: 'face',
      background: 'face_style',
      lighting: 'template',
      ornaments: 'face',
    },
    hasTemplateImage: true,
    hasFaceImage: true,
    hasMannequinImage: false, // Warning 1: Body=Mannequin and no mannequin
    hasManImage: true, // Warning 5: Man uploaded while peopleCount=1
    peopleCount: 1,
    faceShowsOnlyUpperBody: true, // Warning 2: Outfit=Face with upper-body-only Face & empty bottom wear
    typedBottomWearLine: '',
    faceHasClearExpression: false, // Warning 6: Expression=Face without clear expression
  });

  assert.equal(
    hasBlockingSwapConflict(allWarnings),
    false,
    'None of the matrix/image warnings may block Copy when Template and Face are uploaded'
  );
  const warningIds = allWarnings.map((w) => w.id);
  assert.ok(warningIds.includes('body_mannequin_missing_image'));
  assert.ok(warningIds.includes('outfit_face_upper_body_only'));
  assert.ok(warningIds.includes('background_face_lighting_template_mismatch'));
  assert.ok(warningIds.includes('man_uploaded_single_person_template'));
  assert.ok(warningIds.includes('expression_face_unclear'));

  // Warning 4: Body = Template while a mannequin was uploaded
  const unusedMannequin = checkSwapConflicts({
    switches: { ...DEFAULT_SWAP_SWITCHES, body: 'template' },
    hasTemplateImage: true,
    hasFaceImage: true,
    hasMannequinImage: true,
    hasManImage: false,
    peopleCount: 1,
  });
  assert.ok(
    unusedMannequin.some((w) => w.id === 'body_template_with_mannequin_uploaded' && !w.blocking)
  );

  // Warning 7: Saved / Typed switch with empty text
  const emptyTyped = checkSwapConflicts({
    switches: { ...DEFAULT_SWAP_SWITCHES, outfit: 'typed', background: 'saved' },
    hasTemplateImage: true,
    hasFaceImage: true,
    hasMannequinImage: false,
    hasManImage: false,
    peopleCount: 1,
    typedOutfitText: '   ',
    savedBackgroundText: '',
  });
  assert.ok(emptyTyped.some((w) => w.id === 'outfit_typed_empty' && !w.blocking));
  assert.ok(emptyTyped.some((w) => w.id === 'background_saved_empty' && !w.blocking));
}

// 6. Test getImagesNeeded logic
{
  assert.deepEqual(getImagesNeeded({ ...DEFAULT_SWAP_SWITCHES, body: 'template' }, 1, false), [
    'Template',
    'Face',
  ]);
  assert.deepEqual(getImagesNeeded({ ...DEFAULT_SWAP_SWITCHES, body: 'mannequin' }, 1, false), [
    'Template',
    'Face',
    'Mannequin',
  ]);
  assert.deepEqual(getImagesNeeded({ ...DEFAULT_SWAP_SWITCHES, body: 'mannequin' }, 2, true), [
    'Template',
    'Face',
    'Mannequin',
    'Man',
  ]);
  assert.deepEqual(getImagesNeeded({ ...DEFAULT_SWAP_SWITCHES, body: 'template' }, 2, true), [
    'Template',
    'Face',
    'Man',
  ]);
  assert.deepEqual(getImagesNeeded({ ...DEFAULT_SWAP_SWITCHES, body: 'template' }, 2, false), [
    'Template',
    'Face',
  ]);
}

// 7. Test Locked Presets Metadata, Image Hash, and Run Tally
{
  assert.equal(LOCKED_SWAP_PRESETS.length, 5);
  assert.ok(
    LOCKED_SWAP_PRESETS.some((p) => p.presetId === 'pose_transfer' && p.name === 'Pose Transfer'),
    'Pose Transfer must be registered in LOCKED_SWAP_PRESETS'
  );
  const hashA = computeImageHash('data_sample_alpha_12345');
  const hashB = computeImageHash('data_sample_alpha_12345');
  const hashC = computeImageHash('data_sample_beta_67890');
  assert.equal(hashA, hashB);
  assert.notEqual(hashA, hashC);

  const sampleLogs: SwapRunLogEntry[] = [
    { id: '1', recipeId: 'preset_swap_v1', recipeName: 'Swap v1', tag: 'Worked', timestamp: 1 },
    { id: '2', recipeId: 'preset_swap_v1', recipeName: 'Swap v1', tag: 'Worked', timestamp: 2 },
    { id: '3', recipeId: 'preset_swap_v1', recipeName: 'Swap v1', tag: 'Body drift', timestamp: 3 },
  ];
  const tally = getRecipeRunTally(sampleLogs, 'preset_swap_v1');
  assert.equal(tally.Worked, 2);
  assert.equal(tally['Body drift'], 1);
  assert.equal(tally['Lighting random'], 0);
}

// 8. Test Pose Transfer Preset, Role Naming, Required Blocks, Source Switches & Checklist
{
  // Default locked Pose Transfer returns exact verbatim POSE_TRANSFER_TEXT
  const defaultPt = assembleSwapPrompt(PRESET_SWITCHES.pose_transfer, {
    lockedPresetId: 'pose_transfer',
    poseTransferSwitches: DEFAULT_POSE_TRANSFER_SWITCHES,
  });
  assert.equal(
    defaultPt,
    POSE_TRANSFER_TEXT,
    'Default Pose Transfer preset must equal POSE_TRANSFER_TEXT verbatim'
  );

  // Required role names & blocks
  assert.ok(defaultPt.includes('POSE SOURCE'));
  assert.ok(defaultPt.includes('SUBJECT REFERENCE'));
  assert.ok(defaultPt.includes('IMAGE ROLES (upload order does NOT matter'));
  assert.ok(defaultPt.includes('POSE OVERRIDE'));
  assert.ok(defaultPt.includes('SKIN (from SUBJECT REFERENCE only):'));
  assert.ok(defaultPt.includes('LIGHTING (always from SUBJECT REFERENCE):'));
  assert.ok(
    defaultPt.includes('SCENE AND LIGHTING SOURCE (background and environment from SUBJECT REFERENCE):')
  );
  assert.ok(/chair|bed|support/i.test(defaultPt), 'Must instruct recreating support in scene style');
  assert.ok(/recalculat/i.test(defaultPt) && /shadow/i.test(defaultPt), 'Must instruct recalculating shadows');

  // Switching outfit & background to POSE SOURCE changes those sections cleanly
  const poseSourceBoth = assemblePoseTransferPrompt({
    outfit: 'pose_source',
    background: 'pose_source',
  });
  assert.ok(poseSourceBoth.includes('OUTFIT (from POSE SOURCE):'));
  assert.ok(
    poseSourceBoth.includes(
      'SCENE AND LIGHTING SOURCE (background and environment from POSE SOURCE, lit by SUBJECT REFERENCE):'
    )
  );
  // Skin, face, body proportions & overall lighting still stay locked to SUBJECT REFERENCE
  assert.ok(poseSourceBoth.includes('SKIN (from SUBJECT REFERENCE only):'));
  assert.ok(poseSourceBoth.includes('LIGHTING (always from SUBJECT REFERENCE):'));
  // Framing, crop, aspect ratio, camera angle & subject-to-frame ratio stay locked to POSE SOURCE
  assert.ok(
    poseSourceBoth.includes(
      'Framing, crop, aspect ratio, camera angle, camera height, lens perspective, and subject-to-frame ratio must match POSE SOURCE exactly.'
    )
  );

  // Checklist builder for Pose Transfer vs standard Swap
  const ptChecklist = buildSwapResultChecklist({
    isPoseTransfer: true,
    switches: PRESET_SWITCHES.pose_transfer,
    poseTransferOutfitSource: 'pose_source',
    poseTransferBgSource: 'subject_reference',
  });
  assert.ok(ptChecklist.length >= 5);
  assert.ok(ptChecklist.some((i) => /Outfit matches Pose Source/i.test(i.label)));
  assert.ok(ptChecklist.some((i) => /Background matches Subject Reference/i.test(i.label)));
}

// 9. Guided Swap: Defaults, Determinism, Ordered Roles & Plain-Language Summary
{
  const defaults = createDefaultGuidedSelections();
  assert.deepEqual(defaults, DEFAULT_GUIDED_SWAP_SELECTIONS);
  assert.equal(GUIDED_LOCKED_ROWS.length, 2);
  assert.equal(GUIDED_LOCKED_ROWS[0].label, 'Pose & framing');
  assert.equal(GUIDED_LOCKED_ROWS[0].source, 'image1');
  assert.equal(GUIDED_LOCKED_ROWS[1].label, 'Facial identity & body proportions');
  assert.equal(GUIDED_LOCKED_ROWS[1].source, 'image2');
  assert.equal(GUIDED_EDITABLE_ROWS.length, 7);

  for (const row of GUIDED_EDITABLE_ROWS) {
    assert.equal(
      defaults[row.key],
      'image2',
      `Default Guided choice for ${row.label} must be image2`
    );
  }

  const promptRun1 = assembleGuidedSwapPrompt(defaults);
  const promptRun2 = assembleGuidedSwapPrompt(defaults);
  assert.equal(promptRun1, promptRun2, 'Guided Swap prompt must be deterministic');

  // Explicit ordered roles at top; never asks model to guess from image contents
  assert.ok(
    promptRun1.startsWith('IMAGE ROLES (attach photos in this exact order'),
    'Must start with explicit ordered IMAGE ROLES block'
  );
  assert.ok(
    promptRun1.includes('Image 1 = Pose Reference; Image 2 = Subject Reference.'),
    'Must state explicit Image 1 and Image 2 roles'
  );
  assert.ok(
    !/upload order does NOT matter|identify each image by its content/i.test(promptRun1),
    'Guided prompt must NOT ask model to guess roles from image contents'
  );

  // Default goal and plain-language summary
  const defaultSummary = buildGuidedSourceSummary(defaults);
  assert.equal(
    defaultSummary.headline,
    'Put the person from Image 2 in Image 1’s pose and framing; keep the other visible details from Image 2.'
  );
  assert.ok(promptRun1.includes(defaultSummary.headline));
  assert.equal(defaultSummary.hybridBackground, null);
}

// 10. Guided Swap: Outfit changes ONLY its own source and GOAL, reversible byte-for-byte
{
  const defaults = createDefaultGuidedSelections();
  const basePrompt = assembleGuidedSwapPrompt(defaults);
  const outfitImg1 = setGuidedSelection(defaults, 'outfit', 'image1');
  const outfitPrompt = assembleGuidedSwapPrompt(outfitImg1);

  assert.equal(outfitImg1.outfit, 'image1');
  assert.equal(outfitImg1.lighting, 'image2');
  assert.equal(outfitImg1.background, 'image2');
  assert.equal(outfitImg1.expressionGaze, 'image2');

  const splitSections = (text: string) => text.split('\n\n');
  const baseSections = splitSections(basePrompt);
  const outfitSections = splitSections(outfitPrompt);
  assert.equal(baseSections.length, outfitSections.length);

  // Find which sections changed: ONLY GOAL (index 1) and OUTFIT & FOOTWEAR (index 6)
  const changedIndices = baseSections
    .map((sec, idx) => (sec !== outfitSections[idx] ? idx : -1))
    .filter((idx) => idx >= 0);
  assert.deepEqual(
    changedIndices,
    [1, 6],
    'Switching Outfit must alter only GOAL and the OUTFIT & FOOTWEAR section'
  );
  assert.ok(outfitSections[6].startsWith('OUTFIT & FOOTWEAR (Source: Image 1):'));
  assert.ok(
    outfitSections[6].includes('replacing Image 2’s clothing completely'),
    'Outfit=Image 1 must have no contradictory Image 2 outfit instruction'
  );
  assert.ok(
    !outfitPrompt.includes('OUTFIT & FOOTWEAR (Source: Image 2):'),
    'Must not retain old Outfit source heading'
  );

  // Switching back to Image 2 restores exact default prompt
  const restored = setGuidedSelection(outfitImg1, 'outfit', 'image2');
  assert.equal(assembleGuidedSwapPrompt(restored), basePrompt);
}

// 11. Guided Swap: All 3 Background choices (incl. bedroom/kitchen hybrid) never alter Lighting
{
  const base = createDefaultGuidedSelections();
  const baseLightingPrompt = assembleGuidedSwapPrompt(base)
    .split('\n\n')
    .find((s) => s.startsWith('OVERALL LIGHTING'));
  assert.ok(baseLightingPrompt?.includes('OVERALL LIGHTING (Source: Image 2):'));

  const bgImage1 = setGuidedSelection(base, 'background', 'image1');
  assert.equal(bgImage1.lighting, 'image2', 'Background=Image 1 must not change Lighting');
  const bg1Prompt = assembleGuidedSwapPrompt(bgImage1);
  assert.ok(bg1Prompt.includes('BACKGROUND & ENVIRONMENT (Source: Image 1):'));
  assert.equal(
    bg1Prompt.split('\n\n').find((s) => s.startsWith('OVERALL LIGHTING')),
    baseLightingPrompt
  );

  const bgHybrid = setGuidedSelection(bgImage1, 'background', 'image1_layout_image2_style');
  assert.equal(bgHybrid.lighting, 'image2', 'Hybrid background must not change Lighting');
  const bgHybridPrompt = assembleGuidedSwapPrompt(bgHybrid);
  assert.ok(
    bgHybridPrompt.includes(
      'BACKGROUND & ENVIRONMENT (Source: Image 1’s layout, styled like Image 2):'
    )
  );
  assert.ok(
    bgHybridPrompt.includes('bedroom') && bgHybridPrompt.includes('kitchen'),
    'Hybrid background must clearly explain keeping Image 1 room type (bedroom vs kitchen)'
  );
  assert.ok(
    bgHybridPrompt.includes('never convert Image 1’s room into Image 2’s room type'),
    'Hybrid background must forbid converting room type'
  );
  assert.ok(
    !bgHybridPrompt.includes('BACKGROUND & ENVIRONMENT (Source: Image 1):') &&
      !bgHybridPrompt.includes('BACKGROUND & ENVIRONMENT (Source: Image 2):'),
    'Hybrid background must replace direct background choices with zero contradiction'
  );
  assert.equal(
    bgHybridPrompt.split('\n\n').find((s) => s.startsWith('OVERALL LIGHTING')),
    baseLightingPrompt
  );

  // Also test when Lighting is Image 1 and Background cycles through all 3 modes
  const lightImg1 = setGuidedSelection(base, 'lighting', 'image1');
  const lightImg1BgHybrid = setGuidedSelection(
    lightImg1,
    'background',
    'image1_layout_image2_style'
  );
  assert.equal(lightImg1BgHybrid.lighting, 'image1');
  assert.ok(
    assembleGuidedSwapPrompt(lightImg1BgHybrid).includes('OVERALL LIGHTING (Source: Image 1):')
  );
}

// 12. Guided Swap: Expression & gaze, Skin, and Hair never override locked head angle or identity/body
{
  const base = createDefaultGuidedSelections();
  const exprImg1 = setGuidedSelection(base, 'expressionGaze', 'image1');
  const exprPrompt = assembleGuidedSwapPrompt(exprImg1);
  assert.ok(exprPrompt.includes('EXPRESSION & GAZE (Source: Image 1):'));
  assert.ok(
    exprPrompt.includes('must NOT replace Image 2’s facial identity or facial bone structure')
  );
  assert.ok(
    exprPrompt.includes('must NOT alter Image 1’s locked head angle, head tilt, or head turn')
  );

  const skinHairImg1 = setGuidedSelection(
    setGuidedSelection(base, 'skin', 'image1'),
    'hairstyle',
    'image1'
  );
  const shPrompt = assembleGuidedSwapPrompt(skinHairImg1);
  assert.ok(shPrompt.includes('SKIN COLOR, TONE & TEXTURE (Source: Image 1):'));
  assert.ok(
    shPrompt.includes(
      'must NOT alter Image 2’s facial identity, facial structure, or body proportions'
    )
  );
  assert.ok(shPrompt.includes('HAIRSTYLE (Source: Image 1):'));
  assert.ok(
    shPrompt.includes(
      'without replacing Image 2’s facial identity, facial structure, or body proportions'
    )
  );
}

// 13. Saved Custom Recipes Reopen Cleanly & Guided Mode Never Mutates Advanced Recipes
{
  const memoryStore = new Map<string, string>();
  const prevLocalStorage = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (k: string) => (memoryStore.has(k) ? memoryStore.get(k)! : null),
    setItem: (k: string, v: string) => {
      memoryStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      memoryStore.delete(k);
    },
    clear: () => {
      memoryStore.clear();
    },
  };

  try {
    const custom = duplicateSwapRecipe(LOCKED_SWAP_PRESETS[1], 'My Saved Studio Custom');
    const savedSnapshotBefore = memoryStore.get(SWAP_STORAGE_KEYS.USER_RECIPES);

    // Run Guided selections & compilation across multiple fields
    let guided = createDefaultGuidedSelections();
    guided = setGuidedSelection(guided, 'outfit', 'image1');
    guided = setGuidedSelection(guided, 'background', 'image1_layout_image2_style');
    guided = setGuidedSelection(guided, 'lighting', 'image1');
    assembleGuidedSwapPrompt(guided);

    // Verify saved custom recipe is untouched and reopens cleanly
    assert.equal(
      memoryStore.get(SWAP_STORAGE_KEYS.USER_RECIPES),
      savedSnapshotBefore,
      'Guided selections must never mutate saved custom recipes'
    );
    const reopened = getSwapRecipeById(custom.id);
    assert.equal(reopened.id, custom.id);
    assert.equal(reopened.name, 'My Saved Studio Custom');
    assert.deepEqual(reopened.switches, LOCKED_SWAP_PRESETS[1].switches);
    assert.ok(getAllSwapRecipes().some((r) => r.id === custom.id));
  } finally {
    if (prevLocalStorage === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevLocalStorage;
    }
  }
}

console.log('All Swap Studio unit tests passed!');
