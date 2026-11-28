import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  Film,
  HelpCircle,
  Image as ImageIcon,
  Lock,
  Pin,
  PinOff,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import type { ImageDataItem } from '../types';
import { postApiJson, extractApiErrorMessage } from '../services/apiClient';
import { StorageService } from '../services/storage';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  CATS,
  ADDS,
  LOCK_CATALOG,
} from '../services/lockCatalog';
import {
  assembleLockPrompt,
  buildLocalDraftDecision,
  defaultPartialKeepIndexes,
  detectTouchedCategories,
  evaluateLocalConflicts,
  mergeAndDedupeConflicts,
  sanitizeDecision,
  type Conflict,
  type ConflictFixAction,
  type LockCategoryDecision,
  type LockDecision,
  type LockMediaType,
  type LockStatus,
} from '../services/lockAdvisor';
import {
  evaluateEditPhysics,
  type RotationCornerMode,
} from '../services/editPhysics';
import {
  DEFAULT_RESTORATION_TOGGLES,
  RESTORATION_TOGGLE_META,
  LOOK_AT_CAMERA_SEPARATE_PASS_WARNING,
  LOOK_AT_CAMERA_HEAD_TURN_RISK_NOTE,
  assembleRestorationPrompt,
  assembleLookAtCameraPrompt,
  buildLockResultChecklist,
  type RestorationToggles,
  type LookAtCameraMode,
} from '../services/lockRecipes';
import {
  LockAdvisorStorage,
  type LockAdvisorHistoryItem,
  type LockAdvisorPinPreset,
} from '../services/lockAdvisorStorage';
import {
  CollapsibleSection,
  SegmentedTabs,
  StatusBanner,
} from './ui/StudioPrimitives';
import { ResultChecklist } from './ResultChecklist';

export type LockAdvisorRecipeMode = 'custom' | 'restore' | 'look_at_camera';

interface LockAdvisorProps {
  optimizeImageFile: (file: File, label?: string) => Promise<ImageDataItem>;
  initialRecipe?: LockAdvisorRecipeMode;
  initialRecipeNonce?: number;
}

const BEGINNER_CATEGORY_LABELS: Readonly<Record<number, string>> = {
  1: 'Colors',
  2: 'Face',
  3: 'Skin',
  4: 'Hair',
  5: 'Pose',
  6: 'Clothes',
  7: 'Jewelry',
  8: 'Background',
  9: 'Light',
  10: 'Camera',
  11: 'Realism',
  12: 'Photo quality',
  13: 'Video motion',
};

const BEGINNER_ADDON_LABELS: Readonly<Record<'A' | 'B', string>> = {
  A: 'Match newly revealed areas',
  B: 'Blend edges & shadows naturally',
};

const EXAMPLE_TASKS: ReadonlyArray<{ label: string; text: string }> = [
  {
    label: 'outfit to full sleeves and trousers',
    text: 'I want to modify current outfit to full sleeve and trousers while keeping rest everything untouched.',
  },
  {
    label: 'change background only',
    text: 'Change only the background to a sunlit outdoor café terrace, keep everything else untouched.',
  },
  {
    label: 'change hairstyle',
    text: 'Change hairstyle to a neat low bun while keeping face, outfit, and scene untouched.',
  },
  {
    label: 'make her smile',
    text: 'Make her smile warmly while keeping identity, pose, outfit, and lighting untouched.',
  },
];

async function copyTextWithFallback(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch {
      // ignore fallback errors
    }
    ta.remove();
  }
}

export const LockAdvisor: React.FC<LockAdvisorProps> = ({
  optimizeImageFile,
  initialRecipe = 'custom',
  initialRecipeNonce = 0,
}) => {
  const isOnline = useOnlineStatus();
  const img1InputRef = useRef<HTMLInputElement | null>(null);
  const img2InputRef = useRef<HTMLInputElement | null>(null);
  const taskInputRef = useRef<HTMLTextAreaElement | null>(null);

  // Recipe mode: Custom Edit | Restore & clean | Look at camera
  const [recipeMode, setRecipeMode] = useState<LockAdvisorRecipeMode>(initialRecipe);
  const [isAdvancedMode, setIsAdvancedMode] = useState<boolean>(false);

  // Restoration recipe toggles (Item 4)
  const [restorationToggles, setRestorationToggles] = useState<RestorationToggles>(
    DEFAULT_RESTORATION_TOGGLES
  );

  // Look at camera recipe mode (Item 6)
  const [lookAtCameraMode, setLookAtCameraMode] = useState<LookAtCameraMode>('eyes_only');

  useEffect(() => {
    setRecipeMode(initialRecipe);
  }, [initialRecipe, initialRecipeNonce]);

  const [task, setTask] = useState<string>('');
  const [debouncedTask, setDebouncedTask] = useState<string>('');
  const [media, setMedia] = useState<LockMediaType>('image');
  const [image1, setImage1] = useState<ImageDataItem | null>(null);
  const [image2, setImage2] = useState<ImageDataItem | null>(null);

  // Edit-Physics controls (Item 1) & Offline draft editable CHANGE text (Item 3)
  const [rotationCorners, setRotationCorners] = useState<RotationCornerMode>('fill');
  const [disabledAutoExceptionIds, setDisabledAutoExceptionIds] = useState<Set<string>>(new Set());
  const [offlineChangeOverride, setOfflineChangeOverride] = useState<string | null>(null);

  const [pinnedLocks, setPinnedLocks] = useState<number[]>([]);
  const [presets, setPresets] = useState<LockAdvisorPinPreset[]>(() =>
    LockAdvisorStorage.getPresets()
  );
  const [presetNameInput, setPresetNameInput] = useState<string>('');
  const [isPinsOpen, setIsPinsOpen] = useState<boolean>(false);

  const [aiDecision, setAiDecision] = useState<LockDecision | null>(null);
  const [overrides, setOverrides] = useState<Record<number, LockCategoryDecision>>({});
  const [addonOverrides, setAddonOverrides] = useState<('A' | 'B')[] | null>(null);
  const [dismissedConflictIds, setDismissedConflictIds] = useState<Set<string>>(new Set());

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [clarifyingAnswer, setClarifyingAnswer] = useState<string>('');
  const [expandedCatIds, setExpandedCatIds] = useState<Set<number>>(new Set());

  const [outputMode, setOutputMode] = useState<'full' | 'short'>('full');
  const [copyToast, setCopyToast] = useState<string | null>(null);

  const [history, setHistory] = useState<LockAdvisorHistoryItem[]>(() =>
    LockAdvisorStorage.getHistory()
  );
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);

  // Debounce task typing for instant local conflict checks
  useEffect(() => {
    const t = setTimeout(() => setDebouncedTask(task), 220);
    return () => clearTimeout(t);
  }, [task]);

  const showToast = (msg: string) => {
    setCopyToast(msg);
    setTimeout(() => {
      setCopyToast((prev) => (prev === msg ? null : prev));
    }, 1800);
  };

  const getCategoryDisplayName = (catId: number, fallbackName: string): string =>
    isAdvancedMode ? fallbackName : BEGINNER_CATEGORY_LABELS[catId] || fallbackName;

  // Instant local category detection & edit-physics preview from typed task
  const localDetection = useMemo(
    () => detectTouchedCategories(debouncedTask),
    [debouncedTask]
  );

  const physicsPreview = useMemo(
    () =>
      evaluateEditPhysics({
        task: task.trim() || debouncedTask,
        rotationCorners,
        disabledExceptionIds: disabledAutoExceptionIds,
      }),
    [task, debouncedTask, rotationCorners, disabledAutoExceptionIds]
  );

  // Base decision: AI decision when available, otherwise instant deterministic local draft
  const baseDecision = useMemo<LockDecision>(() => {
    if (aiDecision) {
      return sanitizeDecision(aiDecision, {
        media,
        task: task.trim() || aiDecision.change_block,
        pinnedLocks,
        hasImage2: Boolean(image2),
        overrides,
        rotationCorners,
        disabledAutoExceptionIds,
      });
    }
    const draft = buildLocalDraftDecision({
      task: debouncedTask,
      media,
      pinnedLocks,
      hasImage2: Boolean(image2),
      rotationCorners,
      disabledAutoExceptionIds,
    });
    return sanitizeDecision(draft, {
      media,
      task: debouncedTask,
      pinnedLocks,
      hasImage2: Boolean(image2),
      overrides,
      rotationCorners,
      disabledAutoExceptionIds,
    });
  }, [
    aiDecision,
    debouncedTask,
    task,
    media,
    pinnedLocks,
    image2,
    overrides,
    rotationCorners,
    disabledAutoExceptionIds,
  ]);

  // Final working decision with manual add-on toggles and optional offline CHANGE edit applied
  const workingDecision = useMemo<LockDecision>(() => {
    const addons = addonOverrides !== null ? addonOverrides : baseDecision.addon_ids;
    const isOfflineDraft = !aiDecision && Boolean(task.trim());
    const effectiveChangeBlock =
      isOfflineDraft && offlineChangeOverride !== null
        ? offlineChangeOverride
        : baseDecision.change_block;
    return {
      ...baseDecision,
      addon_ids: addons,
      change_block: effectiveChangeBlock,
      is_offline_draft: isOfflineDraft,
    };
  }, [baseDecision, addonOverrides, aiDecision, task, offlineChangeOverride]);

  const toggleAutoExceptionChip = (chipId: string) => {
    setDisabledAutoExceptionIds((prev) => {
      const next = new Set(prev);
      if (next.has(chipId)) next.delete(chipId);
      else next.add(chipId);
      return next;
    });
  };

  // Merge debounced local conflicts with AI conflicts, deduped by id
  const activeConflicts = useMemo<Conflict[]>(() => {
    const localConflicts = evaluateLocalConflicts({
      task: debouncedTask,
      media,
      categories: workingDecision.categories,
      pinnedLocks,
    });
    const aiConflicts = aiDecision?.conflicts || [];
    const merged = mergeAndDedupeConflicts(localConflicts, aiConflicts);
    return merged.filter((c) => !dismissedConflictIds.has(c.id));
  }, [debouncedTask, media, workingDecision.categories, pinnedLocks, aiDecision, dismissedConflictIds]);

  const hasUserOverrides = Object.keys(overrides).length > 0 || addonOverrides !== null;

  // Check whether user overrides introduced conflicts not present in original AI result
  const overrideCreatedConflicts = useMemo(() => {
    if (!aiDecision || !hasUserOverrides) return false;
    const aiIds = new Set((aiDecision.conflicts || []).map((c) => c.id));
    return activeConflicts.some((c) => !aiIds.has(c.id));
  }, [aiDecision, hasUserOverrides, activeConflicts]);

  // Assembled prompt (pure deterministic output — identical in Beginner & Advanced modes)
  const assembledPrompt = useMemo(() => {
    if (recipeMode === 'restore') {
      return assembleRestorationPrompt(restorationToggles);
    }
    if (recipeMode === 'look_at_camera') {
      return assembleLookAtCameraPrompt(lookAtCameraMode);
    }
    if (!task.trim() && !aiDecision && !image2) return '';
    return assembleLockPrompt(workingDecision, LOCK_CATALOG, {
      short: outputMode === 'short',
    });
  }, [
    recipeMode,
    restorationToggles,
    lookAtCameraMode,
    task,
    aiDecision,
    image2,
    workingDecision,
    outputMode,
  ]);

  // Local post-generation checklist (zero AI calls)
  const resultChecklistItems = useMemo(
    () =>
      buildLockResultChecklist({
        recipeMode,
        decision: workingDecision,
        restorationToggles,
        lookMode: lookAtCameraMode,
        hasRotationRule: physicsPreview.hasRotationRule,
        rotationCorners,
        hasRemovalRule: physicsPreview.matchedRuleIds.includes('removal'),
        hasReframeRule: physicsPreview.matchedRuleIds.includes('reframe_crop'),
      }),
    [
      recipeMode,
      workingDecision,
      restorationToggles,
      lookAtCameraMode,
      physicsPreview,
      rotationCorners,
    ]
  );

  const lockedCount = useMemo(
    () =>
      workingDecision.categories.filter(
        (c) => !(c.id === 13 && media === 'image') && c.status !== 'released'
      ).length,
    [workingDecision.categories, media]
  );

  const handleImageUpload = async (slot: 1 | 2, file: File | null | undefined) => {
    if (!file) return;
    setAnalyzeError(null);
    try {
      const item = await optimizeImageFile(
        file,
        slot === 1 ? 'Image 1 (Photo to Edit)' : 'Image 2 (Reference)'
      );
      if (slot === 1) setImage1(item);
      else setImage2(item);
    } catch (err) {
      setAnalyzeError(extractApiErrorMessage(err, 'Could not read image file.'));
    }
  };

  const togglePin = (catId: number) => {
    setPinnedLocks((prev) => {
      const next = prev.includes(catId)
        ? prev.filter((id) => id !== catId)
        : [...prev, catId].sort((a, b) => a - b);
      return next;
    });
    setDismissedConflictIds(new Set());
  };

  const handleSavePinPreset = () => {
    if (!presetNameInput.trim() || pinnedLocks.length === 0) return;
    const updated = LockAdvisorStorage.savePreset(presetNameInput, pinnedLocks);
    setPresets(updated);
    setPresetNameInput('');
    showToast('Pin preset saved');
  };

  const handleDeletePinPreset = (id: string) => {
    setPresets(LockAdvisorStorage.deletePreset(id));
  };

  const setCategoryOverride = (
    catId: number,
    updater: (current: LockCategoryDecision) => LockCategoryDecision
  ) => {
    const current =
      overrides[catId] ||
      workingDecision.categories.find((c) => c.id === catId) || {
        id: catId,
        status: 'locked' as LockStatus,
        reason: 'Manual adjustment.',
      };
    const next = updater(current);
    setOverrides((prev) => ({ ...prev, [catId]: next }));
    setDismissedConflictIds((prev) => {
      const copy = new Set(prev);
      copy.delete(`local_locked_${catId}`);
      return copy;
    });
  };

  const handleStatusChange = (catId: number, status: LockStatus) => {
    setCategoryOverride(catId, (cur) => {
      if (status === 'partial') {
        const keepIndexes =
          cur.keep_item_indexes && cur.keep_item_indexes.length > 0
            ? cur.keep_item_indexes
            : defaultPartialKeepIndexes(catId);
        return {
          id: catId,
          status: 'partial',
          keep_item_indexes: keepIndexes,
          note: cur.note || '',
          reason: cur.reason || 'Adjusted to partial by you.',
        };
      }
      return {
        id: catId,
        status,
        reason:
          status === 'locked'
            ? 'Locked by you.'
            : 'Released by you.',
      };
    });
  };

  const handleTogglePartialItem = (catId: number, itemIndex: number) => {
    setCategoryOverride(catId, (cur) => {
      const existing = cur.keep_item_indexes || [];
      const nextIndexes = existing.includes(itemIndex)
        ? existing.filter((i) => i !== itemIndex)
        : [...existing, itemIndex].sort((a, b) => a - b);
      return {
        ...cur,
        status: 'partial',
        keep_item_indexes: nextIndexes,
      };
    });
  };

  const handlePartialNoteChange = (catId: number, note: string) => {
    setCategoryOverride(catId, (cur) => ({
      ...cur,
      status: 'partial',
      keep_item_indexes: cur.keep_item_indexes || [],
      note,
    }));
  };

  const handleToggleAddon = (addonId: 'A' | 'B') => {
    const current = workingDecision.addon_ids;
    const next = current.includes(addonId)
      ? current.filter((id) => id !== addonId)
      : (['A', 'B'] as const).filter((id) => current.includes(id) || id === addonId);
    setAddonOverrides(next);
  };

  const applyConflictFix = (conflict: Conflict, action: ConflictFixAction) => {
    if (action.type === 'release' && action.category_id) {
      const cid = action.category_id;
      setPinnedLocks((prev) => prev.filter((id) => id !== cid));
      handleStatusChange(cid, 'released');
      setDismissedConflictIds((prev) => new Set(prev).add(conflict.id));
      return;
    }

    if (action.type === 'partial' && action.category_id) {
      const cid = action.category_id;
      setPinnedLocks((prev) => prev.filter((id) => id !== cid));
      setCategoryOverride(cid, (cur) => ({
        id: cid,
        status: 'partial',
        keep_item_indexes:
          action.keep_item_indexes && action.keep_item_indexes.length > 0
            ? action.keep_item_indexes
            : defaultPartialKeepIndexes(cid),
        note: cur.note || 'Adjusted to partial to resolve conflict.',
        reason: 'Made partial to resolve conflict.',
      }));
      setDismissedConflictIds((prev) => new Set(prev).add(conflict.id));
      return;
    }

    if (action.type === 'lock' && action.category_id) {
      handleStatusChange(action.category_id, 'locked');
      setDismissedConflictIds((prev) => new Set(prev).add(conflict.id));
      return;
    }

    if (action.type === 'set_media') {
      const nextMedia: LockMediaType = action.value === 'video' ? 'video' : 'image';
      setMedia(nextMedia);
      setDismissedConflictIds((prev) => new Set(prev).add(conflict.id));
      return;
    }

    if (action.type === 'edit_task') {
      if (action.value) {
        setTask(action.value);
      }
      taskInputRef.current?.focus();
      setDismissedConflictIds((prev) => new Set(prev).add(conflict.id));
    }
  };

  const runAnalyze = async (opts?: { overrideTask?: string; includeOverrides?: boolean }) => {
    const effectiveTask = (opts?.overrideTask ?? task).trim();
    if (!effectiveTask || isAnalyzing) return;
    if (!isOnline) {
      setAnalyzeError(
        'You are offline. Local lock rules and prompt assembly remain available; connect to the internet for AI analysis.'
      );
      return;
    }

    setIsAnalyzing(true);
    setAnalyzeError(null);

    try {
      const customKey = StorageService.getCustomApiKey();
      const payload: Record<string, unknown> = {
        task: effectiveTask,
        media,
        pinnedLocks,
        rotationCorners,
      };
      if (image1) {
        payload.image1 = { data: image1.data, mimeType: image1.mimeType };
      }
      if (image2) {
        payload.image2 = { data: image2.data, mimeType: image2.mimeType };
      }
      if (opts?.includeOverrides && Object.keys(overrides).length > 0) {
        payload.overrides = Object.values(overrides);
      }

      const res = await postApiJson<{ success: boolean; decision: LockDecision }>(
        '/api/lock-advisor/analyze',
        payload,
        { customKey, timeoutMs: 48000, maxRetries: 0 }
      );

      if (!res?.decision) {
        throw new Error('Lock Advisor did not return a valid decision.');
      }

      const cleanDecision = sanitizeDecision(res.decision, {
        media,
        task: effectiveTask,
        pinnedLocks,
        hasImage2: Boolean(image2),
        rotationCorners,
        disabledAutoExceptionIds,
      });

      setAiDecision(cleanDecision);
      setOfflineChangeOverride(null);
      setOverrides({});
      setAddonOverrides(null);
      setDismissedConflictIds(new Set());
      setClarifyingAnswer('');

      const updatedHistory = LockAdvisorStorage.saveHistoryItem({
        task: effectiveTask,
        media,
        pinnedLocks,
        decision: cleanDecision,
      });
      setHistory(updatedHistory);
    } catch (err) {
      setAnalyzeError(
        extractApiErrorMessage(
          err,
          'Could not complete AI analysis. Local lock rules remain active below.'
        )
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSubmitClarifyingAnswer = () => {
    const answer = clarifyingAnswer.trim();
    if (!answer) return;
    const combinedTask = `${task.trim()}\nClarification: ${answer}`;
    setTask(combinedTask);
    setDebouncedTask(combinedTask);
    runAnalyze({ overrideTask: combinedTask });
  };

  const handleClearAll = () => {
    if (recipeMode === 'restore') {
      setRestorationToggles(DEFAULT_RESTORATION_TOGGLES);
      showToast('Reset restoration toggles');
      return;
    }
    if (recipeMode === 'look_at_camera') {
      setLookAtCameraMode('eyes_only');
      showToast('Reset to Eyes only');
      return;
    }
    setTask('');
    setDebouncedTask('');
    setImage1(null);
    setImage2(null);
    setAiDecision(null);
    setOfflineChangeOverride(null);
    setDisabledAutoExceptionIds(new Set());
    setRotationCorners('fill');
    setOverrides({});
    setAddonOverrides(null);
    setDismissedConflictIds(new Set());
    setAnalyzeError(null);
    setClarifyingAnswer('');
    showToast('Cleared');
  };

  const handleCopyPrompt = async () => {
    if (!assembledPrompt) return;
    await copyTextWithFallback(assembledPrompt);
    showToast('Copied prompt');
  };

  const handleReloadHistoryItem = (item: LockAdvisorHistoryItem) => {
    setRecipeMode('custom');
    setTask(item.task);
    setDebouncedTask(item.task);
    setMedia(item.media);
    setPinnedLocks(item.pinnedLocks);
    setAiDecision(item.decision);
    setOfflineChangeOverride(null);
    setDisabledAutoExceptionIds(new Set());
    setOverrides({});
    setAddonOverrides(null);
    setDismissedConflictIds(new Set());
    setAnalyzeError(null);
    setIsHistoryOpen(false);
    showToast('Loaded from history');
  };

  const visibleCategories = useMemo(
    () =>
      workingDecision.categories.filter((c) => !(c.id === 13 && media === 'image')),
    [workingDecision.categories, media]
  );

  const isCopyDisabled = recipeMode === 'custom' ? !task.trim() && !assembledPrompt : !assembledPrompt;

  return (
    <div className="space-y-4 pb-28">
      {/* Hidden image inputs */}
      <input
        ref={img1InputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleImageUpload(1, e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={img2InputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleImageUpload(2, e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-violet-500/20 border border-violet-400/40 text-violet-300 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
              Lock Advisor
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5 max-w-2xl">
              Describe an edit in plain words, restore &amp; clean a photo, or redirect gaze — with strict deterministic locks.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {recipeMode === 'custom' && (
            <button
              type="button"
              onClick={() => setIsAdvancedMode((v) => !v)}
              aria-pressed={isAdvancedMode}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                isAdvancedMode
                  ? 'bg-violet-500/20 border-violet-400/50 text-violet-100'
                  : 'bg-[#101521] border-white/[0.1] text-zinc-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{isAdvancedMode ? 'Advanced view' : 'Advanced'}</span>
            </button>
          )}
          {recipeMode === 'custom' && isAdvancedMode && (
            <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
              <span>
                <strong className="text-cyan-300">{lockedCount}</strong>/
                {media === 'video' ? 13 : 12} active
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-violet-300">{workingDecision.addon_ids.length}</strong> add-ons
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Recipe Mode Bar: Custom Edit | Restore & clean | Look at camera */}
      <div className="studio-panel rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="grid grid-cols-3 gap-1.5 w-full sm:w-auto sm:flex">
          {(
            [
              { id: 'custom', label: 'Custom edit', icon: ShieldCheck },
              { id: 'restore', label: 'Restore & clean', icon: Wand2 },
              { id: 'look_at_camera', label: 'Look at camera', icon: Eye },
            ] as const
          ).map((tab) => {
            const TabIcon = tab.icon;
            const active = recipeMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRecipeMode(tab.id)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                  active
                    ? 'bg-cyan-400/18 border-cyan-400/60 text-cyan-100'
                    : 'bg-transparent border-transparent text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <TabIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
        <div className="text-[11px] text-zinc-400 px-2 hidden md:block">
          {recipeMode === 'custom'
            ? isAdvancedMode
              ? 'Advanced view: catalog IDs & technical lock states'
              : 'Simple view: plain-language lock controls (identical prompt output)'
            : recipeMode === 'restore'
            ? 'Modular photo cleanup with [3A] ~3% tone anchor & anti-pox skin lock'
            : 'Separate post-restoration gaze & subtle head-turn pass'}
        </div>
      </div>

      {/* Offline notice (respects existing offline status while allowing local rules) */}
      {!isOnline && recipeMode === 'custom' && (
        <StatusBanner
          tone="warning"
          icon={<WifiOff className="w-4 h-4 text-amber-400" />}
          title="Offline Mode"
        >
          Local keyword rules, manual overrides, and prompt assembly still work offline. Reconnect to run Gemini analysis.
        </StatusBanner>
      )}

      {/* RECIPE VIEW 2: RESTORE & CLEAN (Item 4) */}
      {recipeMode === 'restore' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5 studio-panel rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-cyan-300" />
                <span>Restore &amp; clean switches</span>
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Toggle only the issues present in your photo. Turning a switch off removes its instructions from every section of the prompt automatically.
              </p>
            </div>

            <div className="space-y-2">
              {RESTORATION_TOGGLE_META.map((item) => {
                const active = restorationToggles[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setRestorationToggles((prev) => ({
                        ...prev,
                        [item.key]: !prev[item.key],
                      }))
                    }
                    className={`w-full min-h-[54px] p-3 rounded-xl border text-left flex items-start gap-3 transition cursor-pointer ${
                      active
                        ? 'bg-cyan-400/12 border-cyan-400/50 text-white'
                        : 'bg-[#0a0e17] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                        active
                          ? 'bg-cyan-400 border-cyan-400 text-slate-950'
                          : 'border-zinc-500 bg-[#080b13]'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white">{item.label}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                        {item.shortDesc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl bg-[#090d16] border border-white/[0.08] p-3 text-[11px] text-zinc-400 leading-relaxed space-y-1">
              <div className="font-semibold text-zinc-200">Always included in Restore &amp; clean:</div>
              <div>
                • [3A] Brightness &amp; tone anchor (keeps overall brightness &amp; skin color within ~3%, preserving natural daylight and shadows).
              </div>
              <div>
                • Need the subject to look at the camera too? Run <strong className="text-cyan-300">Look at camera</strong> as a separate pass afterward.
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="studio-panel rounded-2xl p-4 sm:p-5 space-y-3">
              <div>
                <h2 className="font-display text-sm font-bold text-white">
                  Copy-ready restoration prompt
                </h2>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Assembled deterministically from active switches only — zero leftover clauses for disabled items.
                </p>
              </div>
              <div className="rounded-xl bg-[#070a11] border border-white/[0.1] p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words select-text min-h-[220px] max-h-[480px] overflow-y-auto text-zinc-100">
                {assembledPrompt}
              </div>
              <ResultChecklist items={resultChecklistItems} />
            </div>
          </div>
        </div>
      )}

      {/* RECIPE VIEW 3: LOOK AT CAMERA (Item 6) */}
      {recipeMode === 'look_at_camera' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5 space-y-4">
            <StatusBanner
              tone="warning"
              title="Run as a separate pass AFTER restoration"
              icon={<AlertTriangle className="w-4 h-4 text-amber-400" />}
            >
              {LOOK_AT_CAMERA_SEPARATE_PASS_WARNING}
            </StatusBanner>

            <div className="studio-panel rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Eye className="w-4 h-4 text-cyan-300" />
                  <span>Choose gaze adjustment</span>
                </h2>
                <p className="text-xs text-zinc-400">
                  Pick Eyes only for zero head-angle risk, or Head + eyes for a subtle turn up to ~15°.
                </p>
              </div>

              <div className="space-y-2.5">
                {(
                  [
                    {
                      id: 'eyes_only' as const,
                      title: 'Eyes only (safest)',
                      desc: 'Redirects only the irises and pupils toward the lens. Eyelids, expression, and head angle stay 100% locked.',
                    },
                    {
                      id: 'head_and_eyes' as const,
                      title: 'Head + eyes (~15° max)',
                      desc: 'Adds a subtle natural head turn of up to about 15 degrees plus direct eye contact while locking identity and shoulders.',
                    },
                  ] as const
                ).map((opt) => {
                  const active = lookAtCameraMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLookAtCameraMode(opt.id)}
                      className={`w-full p-3.5 rounded-xl border text-left transition cursor-pointer space-y-1 ${
                        active
                          ? 'bg-cyan-400/12 border-cyan-400/60 text-white'
                          : 'bg-[#0a0e17] border-white/[0.08] text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold text-white flex items-center justify-between gap-2">
                        <span>{opt.title}</span>
                        {active && <Check className="w-4 h-4 text-cyan-300 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              <div
                className={`rounded-xl border p-3 text-xs leading-relaxed ${
                  lookAtCameraMode === 'head_and_eyes'
                    ? 'bg-amber-950/35 border-amber-500/45 text-amber-100'
                    : 'bg-[#090d16] border-white/[0.08] text-zinc-400'
                }`}
              >
                {LOOK_AT_CAMERA_HEAD_TURN_RISK_NOTE}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="studio-panel rounded-2xl p-4 sm:p-5 space-y-3">
              <div>
                <h2 className="font-display text-sm font-bold text-white">
                  Copy-ready gaze prompt
                </h2>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Deterministic separate-pass prompt — copy and run on your already-restored image.
                </p>
              </div>
              <div className="rounded-xl bg-[#070a11] border border-white/[0.1] p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words select-text min-h-[220px] max-h-[480px] overflow-y-auto text-zinc-100">
                {assembledPrompt}
              </div>
              <ResultChecklist items={resultChecklistItems} />
            </div>
          </div>
        </div>
      )}

      {/* RECIPE VIEW 1: CUSTOM EDIT (Main Responsive Layout: Task + Results & Lock Grid + Output) */}
      {recipeMode === 'custom' && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (Task Card, Results, Conflicts, History) */}
        <div className="lg:col-span-5 space-y-4">
          {/* 1. TASK CARD */}
          <div className="studio-panel rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-sm font-bold text-white">
                Describe your edit
              </h2>
              <SegmentedTabs
                size="sm"
                value={media}
                onChange={(val) => {
                  setMedia(val);
                  setDismissedConflictIds(new Set());
                }}
                options={[
                  { id: 'image', label: 'Image', icon: ImageIcon },
                  { id: 'video', label: 'Video', icon: Film },
                ]}
              />
            </div>

            <textarea
              ref={taskInputRef}
              rows={3}
              value={task}
              onChange={(e) => {
                setTask(e.target.value);
                setOfflineChangeOverride(null);
              }}
              placeholder="e.g. Change the current outfit to full sleeves and trousers, keep everything else untouched."
              className="w-full bg-[#090d16] border border-white/[0.12] focus:border-cyan-400 rounded-xl p-3 text-sm text-white placeholder:text-zinc-500 outline-none resize-y min-h-[92px] leading-relaxed"
            />

            {/* Edit-Physics: Rotation Corners (Fill | Crop) option when tilt/rotate detected */}
            {physicsPreview.hasRotationRule && (
              <div className="rounded-xl bg-cyan-400/8 border border-cyan-400/35 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-cyan-200">
                    Rotation detected · Empty corners
                  </div>
                  <div className="text-[11px] text-zinc-300">
                    {rotationCorners === 'fill'
                      ? 'Fill empty corners seamlessly from adjacent background.'
                      : 'Crop inward to remove empty corners, then scale back to original resolution.'}
                  </div>
                </div>
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#080c15] border border-white/10 shrink-0">
                  {(
                    [
                      { id: 'fill', label: 'Fill (default)' },
                      { id: 'crop', label: 'Crop' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRotationCorners(opt.id)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                        rotationCorners === opt.id
                          ? 'bg-cyan-400 text-slate-950 font-bold'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Edit-Physics: Auto-added exception chips (visible & untickable) */}
            {(workingDecision.auto_exceptions || []).length > 0 && (
              <div className="rounded-xl bg-[#090d16] border border-violet-400/30 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-violet-200">
                    Auto-added exceptions (tap to untick)
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {(workingDecision.auto_exceptions || []).filter(
                      (c) => !disabledAutoExceptionIds.has(c.id)
                    ).length}
                    /{(workingDecision.auto_exceptions || []).length} active
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(workingDecision.auto_exceptions || []).map((chip) => {
                    const isActive = !disabledAutoExceptionIds.has(chip.id);
                    const catDef = CATS.find((c) => c.id === chip.categoryId);
                    const catLabel = catDef
                      ? isAdvancedMode
                        ? `[${catDef.id}]`
                        : getCategoryDisplayName(catDef.id, catDef.name)
                      : '';
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => toggleAutoExceptionChip(chip.id)}
                        title={chip.text}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium border flex items-center gap-1.5 transition cursor-pointer ${
                          isActive
                            ? 'bg-violet-500/20 border-violet-400/50 text-violet-100'
                            : 'bg-[#101521] border-white/[0.08] text-zinc-500 line-through'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-violet-400 border-violet-400 text-slate-950'
                              : 'border-zinc-600'
                          }`}
                        >
                          {isActive && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                        <span>
                          Auto-added exception · {catLabel}: {chip.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4 Example Chips */}
            <div className="space-y-1.5">
              <div className="text-[11px] text-zinc-400">Quick examples</div>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLE_TASKS.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setTask(ex.text);
                      setDebouncedTask(ex.text);
                      setAiDecision(null);
                      setOfflineChangeOverride(null);
                      setDisabledAutoExceptionIds(new Set());
                      setOverrides({});
                      setAddonOverrides(null);
                      setDismissedConflictIds(new Set());
                    }}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#111622] hover:bg-violet-500/15 border border-white/[0.09] hover:border-violet-400/45 text-xs text-zinc-200 hover:text-white transition cursor-pointer"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Detected categories before AI answers */}
            {!aiDecision && localDetection.categoryIds.length > 0 && (
              <div className="pt-1 border-t border-white/[0.07] space-y-1.5">
                <div className="text-[11px] text-zinc-400">
                  {isAdvancedMode ? 'Detected categories (local rules)' : 'What your edit touches'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {localDetection.categoryIds.map((cid) => {
                    const cat = CATS.find((c) => c.id === cid);
                    if (!cat) return null;
                    const isPinned = pinnedLocks.includes(cid);
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => togglePin(cid)}
                        title={isPinned ? 'Unpin category' : 'Pin as always locked'}
                        className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-medium border flex items-center gap-1.5 transition cursor-pointer ${
                          isPinned
                            ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                            : 'bg-cyan-400/10 border-cyan-400/35 text-cyan-200 hover:bg-cyan-400/20'
                        }`}
                      >
                        {isAdvancedMode && <span className="font-mono">[{cat.id}]</span>}
                        <span>{getCategoryDisplayName(cat.id, cat.name)}</span>
                        {isPinned && <Pin className="w-3 h-3" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional Image 1 & Image 2 slots */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {/* Image 1 */}
              <div className="rounded-xl bg-[#090d16] border border-white/[0.09] p-2.5">
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className="text-[11px] font-semibold text-zinc-200 truncate">
                    Image 1 <span className="text-zinc-500 font-normal">(edit)</span>
                  </span>
                  {image1 && (
                    <button
                      type="button"
                      onClick={() => setImage1(null)}
                      aria-label="Remove Image 1"
                      className="w-6 h-6 rounded-md bg-white/[0.06] hover:bg-red-500/25 text-zinc-400 hover:text-red-300 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {image1 ? (
                  <img
                    src={image1.previewUrl}
                    alt="Image 1 photo to edit"
                    className="w-full h-24 object-cover rounded-lg border border-white/10"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => img1InputRef.current?.click()}
                    className="w-full h-24 rounded-lg border border-dashed border-white/15 hover:border-cyan-400/50 bg-[#0d121e] flex flex-col items-center justify-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-cyan-400" />
                    <span>Photo to edit</span>
                    <span className="text-[10px] text-zinc-500">Optional</span>
                  </button>
                )}
              </div>

              {/* Image 2 */}
              <div className="rounded-xl bg-[#090d16] border border-white/[0.09] p-2.5">
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className="text-[11px] font-semibold text-zinc-200 truncate">
                    Image 2 <span className="text-zinc-500 font-normal">(ref)</span>
                  </span>
                  {image2 && (
                    <button
                      type="button"
                      onClick={() => setImage2(null)}
                      aria-label="Remove Image 2"
                      className="w-6 h-6 rounded-md bg-white/[0.06] hover:bg-red-500/25 text-zinc-400 hover:text-red-300 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {image2 ? (
                  <img
                    src={image2.previewUrl}
                    alt="Image 2 reference"
                    className="w-full h-24 object-cover rounded-lg border border-white/10"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => img2InputRef.current?.click()}
                    className="w-full h-24 rounded-lg border border-dashed border-white/15 hover:border-violet-400/50 bg-[#0d121e] flex flex-col items-center justify-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-violet-400" />
                    <span>Reference</span>
                    <span className="text-[10px] text-zinc-500">Uses Image Rules</span>
                  </button>
                )}
              </div>
            </div>

            {/* Always-Lock Pins & Presets */}
            <div className="rounded-xl bg-[#090d16] border border-white/[0.08] overflow-hidden">
              <button
                type="button"
                onClick={() => setIsPinsOpen((v) => !v)}
                aria-expanded={isPinsOpen}
                className="w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-zinc-200 hover:bg-white/[0.03] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Pin className="w-3.5 h-3.5 text-violet-400" />
                  <span>Always-lock pins &amp; presets</span>
                  {pinnedLocks.length > 0 && (
                    <span className="font-mono text-[11px] text-violet-300">
                      ({pinnedLocks.length} pinned)
                    </span>
                  )}
                </span>
                {isPinsOpen ? (
                  <ChevronUp className="w-4 h-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-zinc-400" />
                )}
              </button>

              {isPinsOpen && (
                <div className="p-3 border-t border-white/[0.07] space-y-3">
                  {/* Saved Presets */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-zinc-400">Saved pin presets</div>
                    <div className="flex flex-wrap gap-1.5">
                      {presets.map((preset) => (
                        <div
                          key={preset.id}
                          className="inline-flex items-center rounded-lg bg-[#111622] border border-white/[0.09] overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setPinnedLocks(preset.pinnedLocks);
                              setDismissedConflictIds(new Set());
                              showToast(`Applied "${preset.name}"`);
                            }}
                            className="min-h-[32px] px-2.5 py-1 text-[11px] text-zinc-200 hover:text-white hover:bg-violet-500/20 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Bookmark className="w-3 h-3 text-violet-400" />
                            <span>{preset.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePinPreset(preset.id)}
                            aria-label={`Delete preset ${preset.name}`}
                            className="min-h-[32px] px-1.5 text-zinc-500 hover:text-red-300 hover:bg-red-500/15 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      {pinnedLocks.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPinnedLocks([])}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] text-zinc-400 hover:text-red-300 border border-white/[0.08] cursor-pointer"
                        >
                          Clear pins
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Per-category pin toggles */}
                  <div className="flex flex-wrap gap-1.5">
                    {CATS.filter((c) => !(c.id === 13 && media === 'image')).map((cat) => {
                      const active = pinnedLocks.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => togglePin(cat.id)}
                          className={`min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                            active
                              ? 'bg-violet-500/25 border-violet-400/60 text-violet-100'
                              : 'bg-[#111622] border-white/[0.08] text-zinc-400 hover:text-white'
                          }`}
                        >
                          {isAdvancedMode && <span className="font-mono">[{cat.id}] </span>}
                          {getCategoryDisplayName(cat.id, cat.name)}
                        </button>
                      );
                    })}
                  </div>

                  {/* Save current pins as preset */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={presetNameInput}
                      onChange={(e) => setPresetNameInput(e.target.value)}
                      placeholder="Save current pins as preset..."
                      className="flex-1 min-h-[36px] bg-[#111622] border border-white/10 focus:border-violet-400 rounded-lg px-2.5 text-xs text-white outline-none min-w-0"
                    />
                    <button
                      type="button"
                      disabled={!presetNameInput.trim() || pinnedLocks.length === 0}
                      onClick={handleSavePinPreset}
                      className="min-h-[36px] px-3 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/45 text-violet-200 text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Primary Analyze CTA */}
            <button
              type="button"
              disabled={!task.trim() || isAnalyzing || !isOnline}
              onClick={() => runAnalyze()}
              className="w-full min-h-[46px] px-4 rounded-xl studio-cta-primary font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer transition"
            >
              {isAnalyzing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Analyzing task vs locks...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Analyze with AI</span>
                </>
              )}
            </button>

            {analyzeError && (
              <StatusBanner
                tone="error"
                title="AI Analysis Notice"
                icon={<AlertTriangle className="w-4 h-4 text-red-400" />}
              >
                {analyzeError}
              </StatusBanner>
            )}
          </div>

          {/* Offline draft review banner + editable CHANGE text (Item 3) */}
          {!aiDecision && task.trim().length > 0 && (
            <div className="studio-panel rounded-2xl p-4 border-amber-400/45 bg-amber-950/20 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Offline draft: review the CHANGE text</span>
                </div>
                {offlineChangeOverride !== null && (
                  <button
                    type="button"
                    onClick={() => setOfflineChangeOverride(null)}
                    className="text-[11px] text-amber-300 hover:text-white underline cursor-pointer"
                  >
                    Reset draft
                  </button>
                )}
              </div>
              <p className="text-[11px] text-zinc-300 leading-relaxed">
                Filler words were trimmed locally. Edit the CHANGE line below before copying, or run Analyze with AI for a full review.
              </p>
              <textarea
                rows={2}
                value={workingDecision.change_block}
                onChange={(e) => setOfflineChangeOverride(e.target.value)}
                aria-label="Editable offline draft CHANGE text"
                className="w-full bg-[#090d16] border border-amber-400/35 focus:border-amber-400 rounded-xl p-2.5 text-xs text-white outline-none resize-y min-h-[60px] leading-relaxed"
              />
            </div>
          )}

          {/* 2. RESULT: UNDERSTOOD AS + CLARIFYING QUESTION + CONFLICTS */}
          {aiDecision && (
            <div className="studio-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-cyan-300">Understood as</span>
                <span className="text-[11px] font-mono text-zinc-400">
                  {workingDecision.uses_image_roles
                    ? 'Image 1 + Image 2 rules'
                    : workingDecision.uses_body_rules
                    ? 'Body rules active'
                    : media === 'video'
                    ? 'Video mode'
                    : 'Image mode'}
                </span>
              </div>
              <p className="text-sm text-white leading-relaxed">
                {workingDecision.understood_task}
              </p>

              {workingDecision.changes.length > 0 && (
                <div className="pt-2 border-t border-white/[0.07] space-y-1.5">
                  <div className="text-[11px] text-zinc-400">Planned changes</div>
                  <ul className="space-y-1.5">
                    {workingDecision.changes.map((ch, idx) => (
                      <li
                        key={`${ch.what}_${idx}`}
                        className="text-xs text-zinc-200 flex items-start justify-between gap-2"
                      >
                        <span className="leading-snug">{ch.what}</span>
                        {ch.category_ids.length > 0 && (
                          <span className="font-mono text-[11px] text-violet-300 shrink-0">
                            {ch.category_ids.map((id) => `[${id}]`).join(' ')}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Clarifying question card */}
          {aiDecision?.clarifying_question && (
            <div className="studio-panel rounded-2xl p-4 border-violet-400/35 space-y-3">
              <div className="flex items-start gap-2.5">
                <HelpCircle className="w-4 h-4 text-violet-300 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-bold text-white">Clarifying question</div>
                  <p className="text-xs text-zinc-200 leading-relaxed">
                    {aiDecision.clarifying_question}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={clarifyingAnswer}
                  onChange={(e) => setClarifyingAnswer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSubmitClarifyingAnswer();
                  }}
                  placeholder="Type your answer to refine..."
                  className="flex-1 min-h-[40px] bg-[#090d16] border border-white/15 focus:border-violet-400 rounded-xl px-3 text-xs text-white outline-none min-w-0"
                />
                <button
                  type="button"
                  disabled={!clarifyingAnswer.trim() || isAnalyzing || !isOnline}
                  onClick={handleSubmitClarifyingAnswer}
                  className="min-h-[40px] px-3.5 rounded-xl bg-violet-500/25 hover:bg-violet-500/35 border border-violet-400/50 text-violet-100 text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                >
                  Re-analyze
                </button>
              </div>
            </div>
          )}

          {/* Conflict cards (merged local + AI, deduped, one-tap local fixes, never blocks Copy) */}
          {activeConflicts.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs px-1">
                <span className="font-semibold text-amber-300">
                  Conflicts &amp; warnings ({activeConflicts.length})
                </span>
                <span className="text-[11px] text-zinc-400">
                  Warnings never block Copy
                </span>
              </div>
              {activeConflicts.map((conflict) => (
                <StatusBanner
                  key={conflict.id}
                  tone="warning"
                  icon={<AlertTriangle className="w-4 h-4 text-amber-400" />}
                  action={
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyConflictFix(conflict, conflict.fix.action)}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-amber-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {conflict.fix.label}
                      </button>
                      {conflict.secondary_fix && (
                        <button
                          type="button"
                          onClick={() =>
                            applyConflictFix(conflict, conflict.secondary_fix!.action)
                          }
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-zinc-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          {conflict.secondary_fix.label}
                        </button>
                      )}
                    </div>
                  }
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {conflict.category_ids.length > 0 && (
                      <span className="font-mono text-[11px] text-amber-300">
                        {conflict.category_ids.map((id) => `[${id}]`).join(' ')}
                      </span>
                    )}
                    <span>{conflict.message}</span>
                  </div>
                </StatusBanner>
              ))}
            </div>
          )}

          {/* 5. HISTORY (last 10 tasks, no images stored) */}
          <CollapsibleSection
            title="Recent history"
            subtitle="Last 10 tasks and decisions (no images stored)"
            isOpen={isHistoryOpen}
            onToggle={() => setIsHistoryOpen((v) => !v)}
            rightMeta={
              <span className="text-xs font-mono text-zinc-400 tabular-nums">
                {history.length}/10
              </span>
            }
          >
            {history.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No analyzed tasks yet. Run Analyze with AI to save tasks here.
              </p>
            ) : (
              <div className="space-y-2">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#090d16] border border-white/[0.08] hover:border-cyan-400/40 p-3 flex items-start justify-between gap-2 transition"
                  >
                    <button
                      type="button"
                      onClick={() => handleReloadHistoryItem(item)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-white line-clamp-2">
                        {item.task}
                      </div>
                      <div className="text-[11px] text-zinc-400 mt-1 flex items-center gap-2 font-mono">
                        <span>{item.media}</span>
                        <span aria-hidden="true">·</span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(item.timestamp).toLocaleDateString()}
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistory(LockAdvisorStorage.deleteHistoryItem(item.id))}
                      aria-label="Delete history entry"
                      className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-500 hover:text-red-300 hover:bg-red-500/15 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </CollapsibleSection>
        </div>

        {/* RIGHT COLUMN (Lock Grid + Output Block) */}
        <div className="lg:col-span-7 space-y-4">
          {/* 3. LOCK GRID (13 categories + 2 add-ons) */}
          <div className="studio-panel rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-white">
                  {isAdvancedMode ? 'Lock controls' : 'What stays the same'}
                </h2>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {isAdvancedMode
                    ? 'Tap Locked, Partial, or Released to override any category.'
                    : 'Choose Keep the same, Let it adapt, or Change this for each part of the photo.'}
                </p>
              </div>

              {(overrideCreatedConflicts || (aiDecision && hasUserOverrides)) && (
                <button
                  type="button"
                  disabled={isAnalyzing || !isOnline || !task.trim()}
                  onClick={() => runAnalyze({ includeOverrides: true })}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-violet-100 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
                  <span>Re-check with AI</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {visibleCategories.map((catDecision) => {
                const catDef = CATS.find((c) => c.id === catDecision.id);
                if (!catDef) return null;
                const isOverridden = Boolean(overrides[catDef.id]);
                const isPinned = pinnedLocks.includes(catDef.id);
                const isExpanded = expandedCatIds.has(catDef.id);
                const catAutoChips = (workingDecision.auto_exceptions || []).filter(
                  (chip) => chip.categoryId === catDef.id
                );
                const displayName = getCategoryDisplayName(catDef.id, catDef.name);

                return (
                  <div
                    key={catDef.id}
                    className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                      catDecision.status === 'locked'
                        ? 'bg-[#111622] border-cyan-400/25'
                        : catDecision.status === 'partial'
                        ? 'bg-[#141428] border-violet-400/40'
                        : 'bg-[#0a0e16] border-white/[0.06] opacity-80'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {isAdvancedMode && (
                          <span className="font-mono text-xs text-cyan-300 shrink-0">
                            [{catDef.id}]
                          </span>
                        )}
                        <span className="text-sm font-semibold text-white truncate">
                          {displayName}
                        </span>
                        {isOverridden && (
                          <span className="text-[10px] font-mono font-semibold text-violet-300 bg-violet-500/20 border border-violet-400/40 rounded px-1.5 py-0.5 shrink-0">
                            you
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => togglePin(catDef.id)}
                          aria-label={isPinned ? `Unpin ${displayName}` : `Pin ${displayName} always locked`}
                          title={isPinned ? 'Pinned always locked' : 'Pin always locked'}
                          className={`min-h-[30px] min-w-[30px] rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                            isPinned
                              ? 'text-amber-300 bg-amber-500/15'
                              : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]'
                          }`}
                        >
                          {isPinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
                        </button>
                        {isAdvancedMode && catDecision.status === 'locked' && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCatIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(catDef.id)) next.delete(catDef.id);
                                else next.add(catDef.id);
                                return next;
                              })
                            }
                            aria-label={`Toggle items for ${catDef.name}`}
                            className="min-h-[30px] px-1.5 rounded-lg text-[11px] text-zinc-400 hover:text-white flex items-center gap-0.5 cursor-pointer shrink-0"
                          >
                            <span>{catDef.items.length}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      {/* Tri-state: Beginner ("Keep the same / Let it adapt / Change this") vs Advanced ("Locked / Partial / Released") */}
                      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#070a11] border border-white/[0.08] shrink-0">
                        {(
                          isAdvancedMode
                            ? ([
                                { id: 'locked', label: 'Locked', Icon: Lock },
                                { id: 'partial', label: 'Partial', Icon: Sparkles },
                                { id: 'released', label: 'Released', Icon: Unlock },
                              ] as const)
                            : ([
                                { id: 'locked', label: 'Keep the same', Icon: Lock },
                                { id: 'partial', label: 'Let it adapt', Icon: Sparkles },
                                { id: 'released', label: 'Change this', Icon: Unlock },
                              ] as const)
                        ).map(({ id, label }) => {
                          const active = catDecision.status === id;
                          const activeClass =
                            id === 'locked'
                              ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/50'
                              : id === 'partial'
                              ? 'bg-violet-500/25 text-violet-200 border border-violet-400/50'
                              : 'bg-zinc-700/40 text-zinc-100 border border-zinc-500/50';
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => handleStatusChange(catDef.id, id)}
                              className={`min-h-[34px] px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                                active
                                  ? activeClass
                                  : 'text-zinc-400 hover:text-white border border-transparent'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Auto-added exception chips attached to this category (untickable) */}
                    {catAutoChips.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {catAutoChips.map((chip) => {
                          const isActive = !disabledAutoExceptionIds.has(chip.id);
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              aria-pressed={isActive}
                              onClick={() => toggleAutoExceptionChip(chip.id)}
                              title={chip.text}
                              className={`min-h-[28px] px-2 py-0.5 rounded-md text-[11px] font-medium border flex items-center gap-1.5 transition cursor-pointer ${
                                isActive
                                  ? 'bg-violet-500/20 border-violet-400/50 text-violet-100'
                                  : 'bg-[#0b101b] border-white/[0.08] text-zinc-500 line-through'
                              }`}
                            >
                              <span
                                className={`w-3 h-3 rounded border flex items-center justify-center shrink-0 ${
                                  isActive
                                    ? 'bg-violet-400 border-violet-400 text-slate-950'
                                    : 'border-zinc-600'
                                }`}
                              >
                                {isActive && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                              <span>Auto-added exception: {chip.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* One-line muted reason */}
                    <p className="text-xs text-zinc-400 leading-snug">
                      {catDecision.reason}
                    </p>

                    {/* Locked items preview on expand (Advanced view) */}
                    {isAdvancedMode && catDecision.status === 'locked' && isExpanded && (
                      <ul className="text-[11px] text-zinc-400 space-y-1 pl-3 border-t border-white/[0.06] pt-2 list-disc">
                        {catDef.items.map((itemText) => (
                          <li key={itemText}>{itemText}</li>
                        ))}
                      </ul>
                    )}

                    {/* Partial kept items + Exception note */}
                    {catDecision.status === 'partial' && (
                      <div className="pt-2 border-t border-violet-400/20 space-y-2.5">
                        <div className="text-[11px] font-medium text-violet-200">
                          {isAdvancedMode
                            ? 'Kept items (tick what stays locked):'
                            : 'Tick what should stay the same:'}
                        </div>
                        <div className="space-y-1.5">
                          {catDef.items.map((itemText, idx) => {
                            const kept = (catDecision.keep_item_indexes || []).includes(idx);
                            return (
                              <label
                                key={itemText}
                                className="flex items-start gap-2.5 text-xs text-zinc-200 cursor-pointer min-h-[28px]"
                              >
                                <input
                                  type="checkbox"
                                  checked={kept}
                                  onChange={() => handleTogglePartialItem(catDef.id, idx)}
                                  className="mt-0.5 accent-violet-400"
                                />
                                <span className={kept ? 'text-white' : 'text-zinc-500 line-through'}>
                                  {itemText}
                                </span>
                              </label>
                            );
                          })}
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-violet-200 block">
                            {isAdvancedMode ? 'Exception note' : 'How it should adapt'}
                          </label>
                          <input
                            type="text"
                            value={catDecision.note || ''}
                            onChange={(e) => handlePartialNoteChange(catDef.id, e.target.value)}
                            placeholder="e.g. Color, fabric, and pattern carry over; only sleeve length changes."
                            className="w-full min-h-[38px] bg-[#080b13] border border-violet-400/30 focus:border-violet-400 rounded-lg px-2.5 text-xs text-white outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 2 Add-ons */}
            <div className="pt-3 border-t border-white/[0.08] space-y-2">
              <div className="text-xs font-semibold text-zinc-300">
                {isAdvancedMode
                  ? 'Add-ons for edits that reveal new areas'
                  : 'Extra polish for newly exposed areas'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ADDS.map((addon) => {
                  const active = workingDecision.addon_ids.includes(addon.id);
                  return (
                    <button
                      key={addon.id}
                      type="button"
                      onClick={() => handleToggleAddon(addon.id)}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-start gap-2.5 ${
                        active
                          ? 'bg-cyan-400/12 border-cyan-400/50 text-white'
                          : 'bg-[#0b101b] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                          active
                            ? 'bg-cyan-400 border-cyan-400 text-slate-950'
                            : 'border-zinc-500 bg-[#090d16]'
                        }`}
                      >
                        {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white">
                          {isAdvancedMode ? addon.name : BEGINNER_ADDON_LABELS[addon.id]}{' '}
                          {isAdvancedMode && (
                            <span className="font-mono text-cyan-300">[{addon.id}]</span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                          {addon.items.join(', ')}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 4. OUTPUT BLOCK (Dark mono block + Full | Short toggle + ResultChecklist) */}
          <div className="studio-panel rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-white">
                  Copy-ready prompt
                </h2>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Assembled verbatim from the lock catalog — never paraphrased by AI.
                </p>
              </div>
              <SegmentedTabs
                size="sm"
                value={outputMode}
                onChange={setOutputMode}
                options={[
                  { id: 'full', label: 'Full' },
                  { id: 'short', label: 'Short' },
                ]}
              />
            </div>

            <div
              className={`rounded-xl bg-[#070a11] border border-white/[0.1] p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words select-text min-h-[140px] max-h-[460px] overflow-y-auto ${
                assembledPrompt ? 'text-zinc-100' : 'text-zinc-500 font-sans text-sm'
              }`}
            >
              {assembledPrompt || 'Describe an edit above to assemble your locked i2i prompt.'}
            </div>

            {assembledPrompt && <ResultChecklist items={resultChecklistItems} />}
          </div>
        </div>
      </div>
      )}

      {/* Toast notification */}
      {copyToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 bottom-20 z-50 px-4 py-2 rounded-full bg-cyan-400 text-slate-950 font-semibold text-xs shadow-xl"
        >
          {copyToast}
        </div>
      )}

      {/* FIXED BOTTOM ACTION BAR (Clear + Copy prompt) */}
      <div className="fixed bottom-0 left-0 right-0 lg:left-64 xl:left-68 z-30 bg-[#080b13]/95 backdrop-blur-md border-t border-white/[0.1] px-4 py-2.5 pb-safe-nav">
        <div className="max-w-7xl mx-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleClearAll}
            className="min-h-[46px] px-4 rounded-xl bg-transparent hover:bg-red-500/15 border border-red-400/50 text-red-300 font-bold text-xs sm:text-sm cursor-pointer shrink-0 transition"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={isCopyDisabled}
            onClick={handleCopyPrompt}
            className="flex-1 min-h-[46px] px-5 rounded-xl studio-cta-primary font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
          >
            <Copy className="w-4 h-4" />
            <span>Copy prompt</span>
          </button>
        </div>
      </div>
    </div>
  );
};
