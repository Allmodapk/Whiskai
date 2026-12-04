import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Info,
  Lock,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import {
  GUIDED_EDITABLE_ROWS,
  GUIDED_LOCKED_ROWS,
  GuidedBackgroundSource,
  GuidedBinarySource,
  GuidedSwapFieldKey,
  GuidedSwapSelections,
  assembleGuidedSwapPrompt,
  buildGuidedSourceSummary,
} from '../services/guidedSwap';
import { ImageDataItem } from '../types';

export interface GuidedSwapViewProps {
  poseImage: ImageDataItem | null;
  subjectImage: ImageDataItem | null;
  onUploadPoseImage: (file: File | null | undefined) => void | Promise<void>;
  onUploadSubjectImage: (file: File | null | undefined) => void | Promise<void>;
  onClearPoseImage: () => void;
  onClearSubjectImage: () => void;
  selections: GuidedSwapSelections;
  onChangeSelection: <K extends GuidedSwapFieldKey>(
    key: K,
    value: GuidedSwapSelections[K]
  ) => void;
  onOpenAdvanced: () => void;
}

type CopyStatus = 'idle' | 'copied' | 'failed';

export const GuidedSwapView: React.FC<GuidedSwapViewProps> = ({
  poseImage,
  subjectImage,
  onUploadPoseImage,
  onUploadSubjectImage,
  onClearPoseImage,
  onClearSubjectImage,
  selections,
  onChangeSelection,
  onOpenAdvanced,
}) => {
  const poseInputRef = useRef<HTMLInputElement | null>(null);
  const subjectInputRef = useRef<HTMLInputElement | null>(null);
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [showIncludes, setShowIncludes] = useState(false);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');

  const summary = useMemo(() => buildGuidedSourceSummary(selections), [selections]);
  const guidedPrompt = useMemo(() => assembleGuidedSwapPrompt(selections), [selections]);
  const canCopy = Boolean(poseImage && subjectImage);

  // Reset copy feedback whenever selections or prompt text changes
  useEffect(() => {
    setCopyStatus('idle');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [guidedPrompt]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyPrompt = async () => {
    if (!canCopy) return;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }

    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(guidedPrompt);
      setCopyStatus('copied');
      copyTimerRef.current = window.setTimeout(() => {
        setCopyStatus('idle');
        copyTimerRef.current = null;
      }, 2400);
    } catch {
      setCopyStatus('failed');
      if (promptTextareaRef.current) {
        promptTextareaRef.current.focus();
        promptTextareaRef.current.select();
      }
    }
  };

  const renderCheckSquare = (checked: boolean, accent: 'cyan' | 'violet' = 'cyan') => (
    <span
      aria-hidden="true"
      className={`w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition ${
        checked
          ? accent === 'cyan'
            ? 'bg-cyan-400 border-cyan-300 text-slate-950'
            : 'bg-violet-400 border-violet-300 text-slate-950'
          : 'bg-black/40 border-white/25 text-transparent'
      }`}
    >
      <Check className="w-3 h-3 stroke-[3]" />
    </span>
  );

  return (
    <div className="space-y-4 max-w-3xl mx-auto w-full min-w-0 overflow-x-hidden">
      {/* Hidden File Inputs for Guided Mode (exactly 2 required references) */}
      <input
        ref={poseInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Upload Image 1 Pose Reference"
        onChange={(e) => {
          onUploadPoseImage(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={subjectInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Upload Image 2 Subject Reference"
        onChange={(e) => {
          onUploadSubjectImage(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Top Header Bar with Clear Advanced Entry */}
      <div className="studio-panel rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
            Guided Swap
          </h2>
          <p className="text-xs text-zinc-400 leading-snug">
            Pick two photos and choose what to take from each.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAdvanced}
          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-zinc-100 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          <span>Advanced</span>
        </button>
      </div>

      {/* Step 1: Two Side-by-Side Numbered Upload Previews */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
        {/* Image 1 · Pose Reference */}
        <div className="studio-panel rounded-2xl p-2.5 sm:p-3.5 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="space-y-1 min-w-0">
            <div className="flex items-start justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-5 h-5 rounded-md bg-cyan-400/20 border border-cyan-400/45 text-cyan-200 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="font-display text-xs sm:text-sm font-bold text-white leading-tight">
                  Image 1 · Pose Reference
                </span>
              </div>
            </div>
            <p className="text-[11px] text-zinc-400 leading-snug">
              The pose and framing to recreate
            </p>
          </div>

          {poseImage ? (
            <div className="space-y-2">
              <div className="relative aspect-[4/5] sm:aspect-[4/3] rounded-xl overflow-hidden bg-black border border-cyan-400/40">
                <img
                  src={poseImage.previewUrl}
                  alt="Image 1 Pose Reference preview"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={onClearPoseImage}
                  aria-label="Remove Image 1 Pose Reference"
                  className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/80 text-white hover:bg-red-600 flex items-center justify-center transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => poseInputRef.current?.click()}
                className="w-full min-h-[40px] px-2.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 text-xs font-semibold transition cursor-pointer"
              >
                Replace Image 1
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => poseInputRef.current?.click()}
              className="w-full aspect-[4/5] sm:aspect-[4/3] rounded-xl border-2 border-dashed border-white/20 hover:border-cyan-400/70 bg-black/25 flex flex-col items-center justify-center gap-2 p-2 text-center text-zinc-300 hover:text-white transition cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-cyan-400/12 border border-cyan-400/30 flex items-center justify-center">
                <Upload className="w-4 h-4 text-cyan-300" />
              </span>
              <span className="text-xs font-semibold leading-tight">Add Image 1</span>
              <span className="text-[10px] font-mono text-amber-300">Required</span>
            </button>
          )}
        </div>

        {/* Image 2 · Subject Reference */}
        <div className="studio-panel rounded-2xl p-2.5 sm:p-3.5 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="space-y-1 min-w-0">
            <div className="flex items-start justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-5 h-5 rounded-md bg-violet-400/20 border border-violet-400/45 text-violet-200 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="font-display text-xs sm:text-sm font-bold text-white leading-tight">
                  Image 2 · Subject Reference
                </span>
              </div>
            </div>
            <p className="text-[11px] text-zinc-400 leading-snug">
              The person to keep
            </p>
          </div>

          {subjectImage ? (
            <div className="space-y-2">
              <div className="relative aspect-[4/5] sm:aspect-[4/3] rounded-xl overflow-hidden bg-black border border-violet-400/40">
                <img
                  src={subjectImage.previewUrl}
                  alt="Image 2 Subject Reference preview"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={onClearSubjectImage}
                  aria-label="Remove Image 2 Subject Reference"
                  className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/80 text-white hover:bg-red-600 flex items-center justify-center transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => subjectInputRef.current?.click()}
                className="w-full min-h-[40px] px-2.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 text-xs font-semibold transition cursor-pointer"
              >
                Replace Image 2
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => subjectInputRef.current?.click()}
              className="w-full aspect-[4/5] sm:aspect-[4/3] rounded-xl border-2 border-dashed border-white/20 hover:border-violet-400/70 bg-black/25 flex flex-col items-center justify-center gap-2 p-2 text-center text-zinc-300 hover:text-white transition cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-violet-400/12 border border-violet-400/30 flex items-center justify-center">
                <Upload className="w-4 h-4 text-violet-300" />
              </span>
              <span className="text-xs font-semibold leading-tight">Add Image 2</span>
              <span className="text-[10px] font-mono text-amber-300">Required</span>
            </button>
          )}
        </div>
      </div>

      {/* Step 2: ONE Shared List — Choose what to take from each image */}
      <div className="studio-panel rounded-2xl p-3.5 sm:p-5 space-y-3">
        <div className="border-b border-white/[0.08] pb-2.5">
          <h3 className="font-display text-sm sm:text-base font-bold text-white">
            Choose what to take from each image.
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Tap Image 1 or Image 2 on any row to switch its source right away.
          </p>
        </div>

        <div className="space-y-2.5">
          {/* Two Read-Only Locked Rows */}
          {GUIDED_LOCKED_ROWS.map((row) => (
            <div
              key={row.id}
              aria-readonly="true"
              className="p-3 rounded-xl bg-white/[0.025] border border-white/[0.08] flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span className="text-xs sm:text-sm font-semibold text-zinc-100 leading-snug">
                  {row.label}
                </span>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold shrink-0 border ${
                  row.source === 'image1'
                    ? 'bg-cyan-400/12 text-cyan-200 border-cyan-400/35'
                    : 'bg-violet-400/12 text-violet-200 border-violet-400/35'
                }`}
              >
                → {row.sourceLabel}
              </span>
            </div>
          ))}

          {/* Seven Editable Rows */}
          {GUIDED_EDITABLE_ROWS.map((row) => {
            const currentValue = selections[row.key];
            const isBackgroundRow = row.key === 'background';
            const isHybridSelected =
              isBackgroundRow && currentValue === 'image1_layout_image2_style';

            return (
              <div
                key={row.key}
                className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs sm:text-sm font-bold text-white leading-snug">
                    {row.label}
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label={row.label}
                  className="space-y-2"
                >
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'image1', label: 'Image 1', accent: 'cyan' },
                        { id: 'image2', label: 'Image 2', accent: 'violet' },
                      ] as Array<{
                        id: GuidedBinarySource;
                        label: string;
                        accent: 'cyan' | 'violet';
                      }>
                    ).map((opt) => {
                      const checked = currentValue === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={checked}
                          onClick={() =>
                            onChangeSelection(
                              row.key,
                              opt.id as GuidedSwapSelections[typeof row.key]
                            )
                          }
                          className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                            checked
                              ? opt.accent === 'cyan'
                                ? 'bg-cyan-400/15 border-cyan-400/70 text-white'
                                : 'bg-violet-400/15 border-violet-400/70 text-white'
                              : 'bg-black/25 border-white/10 text-zinc-400 hover:text-zinc-100 hover:border-white/25'
                          }`}
                        >
                          {renderCheckSquare(checked, opt.accent)}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Third Mutually Exclusive Option — Background & environment ONLY */}
                  {isBackgroundRow && row.hybridOptionLabel && (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={isHybridSelected}
                      onClick={() =>
                        onChangeSelection(
                          'background',
                          'image1_layout_image2_style' as GuidedBackgroundSource
                        )
                      }
                      className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2.5 text-left transition cursor-pointer ${
                        isHybridSelected
                          ? 'bg-cyan-400/15 border-cyan-400/70 text-white'
                          : 'bg-black/25 border-white/10 text-zinc-300 hover:text-white hover:border-white/25'
                      }`}
                    >
                      {renderCheckSquare(isHybridSelected, 'cyan')}
                      <span className="leading-snug">{row.hybridOptionLabel}</span>
                    </button>
                  )}

                  {isHybridSelected && (
                    <p className="text-[11px] text-cyan-200/90 leading-relaxed px-1">
                      Keeps Image 1’s room type, layout, and pose supports, restyled with Image 2’s
                      colors, materials, and decor. Lighting stays independent below.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Expandable "What this includes" Section */}
        <div className="pt-1 border-t border-white/[0.08]">
          <button
            type="button"
            aria-expanded={showIncludes}
            onClick={() => setShowIncludes((prev) => !prev)}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 text-xs font-semibold text-zinc-200 flex items-center justify-between gap-2 transition cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Info className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span>What this includes</span>
            </span>
            {showIncludes ? (
              <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
            )}
          </button>

          {showIncludes && (
            <div className="mt-2.5 p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2.5 text-xs text-zinc-300 leading-relaxed">
              {GUIDED_LOCKED_ROWS.map((row) => (
                <div key={row.id}>
                  <span className="font-semibold text-white">
                    {row.label} (locked to {row.sourceLabel}):
                  </span>{' '}
                  <span>{row.includes}</span>
                </div>
              ))}

              {GUIDED_EDITABLE_ROWS.map((row) => (
                <div key={row.key} className="space-y-1">
                  <div>
                    <span className="font-semibold text-white">{row.label}:</span>{' '}
                    <span>{row.includes}</span>
                  </div>
                  {row.hybridOptionLabel && row.hybridOptionIncludes && (
                    <div className="pl-3 border-l border-cyan-400/35 text-zinc-400">
                      <span className="font-semibold text-cyan-200">
                        {row.hybridOptionLabel}:
                      </span>{' '}
                      <span>{row.hybridOptionIncludes}</span>
                    </div>
                  )}
                </div>
              ))}

              <p className="pt-2 border-t border-white/[0.08] text-[11px] text-zinc-400">
                These choices compile into explicit prompt instructions for your external image
                model; final adherence depends on the destination image tool.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Step 3: Plain-Language Source Summary, Selectable Prompt Preview & Copy Prompt */}
      <div className="studio-panel rounded-2xl p-3.5 sm:p-5 space-y-3.5">
        <div className="space-y-2">
          <h3 className="font-display text-sm sm:text-base font-bold text-white">
            Source summary &amp; prompt
          </h3>
          <p className="text-xs sm:text-sm text-zinc-100 leading-relaxed font-medium">
            {summary.headline}
          </p>

          <div className="p-3 rounded-xl bg-black/35 border border-white/[0.08] space-y-1.5 text-xs">
            <div className="text-zinc-300 leading-relaxed">
              <strong className="text-cyan-300">Image 1 (Pose Reference):</strong>{' '}
              {summary.fromImage1.join(', ')}
            </div>
            <div className="text-zinc-300 leading-relaxed">
              <strong className="text-violet-300">Image 2 (Subject Reference):</strong>{' '}
              {summary.fromImage2.join(', ')}
            </div>
            {summary.hybridBackground && (
              <div className="text-zinc-300 leading-relaxed">
                <strong className="text-cyan-200">Layout + Style:</strong>{' '}
                {summary.hybridBackground}
              </div>
            )}
            <div className="pt-1.5 border-t border-white/[0.06] text-[11px] text-zinc-400">
              Attach in your image tool in order: <strong className="text-zinc-200">Image 1</strong>{' '}
              first, then <strong className="text-zinc-200">Image 2</strong> second.
            </div>
          </div>
        </div>

        {/* Visible & Selectable Prompt Preview */}
        <div className="space-y-1.5">
          <label
            htmlFor="guided-swap-prompt-preview"
            className="block text-[11px] font-mono uppercase tracking-wider text-zinc-400"
          >
            Prompt preview
          </label>
          <textarea
            id="guided-swap-prompt-preview"
            ref={promptTextareaRef}
            readOnly
            value={guidedPrompt}
            rows={15}
            className="w-full glass-panel text-white p-3.5 sm:p-4 rounded-xl text-xs font-mono leading-relaxed outline-none select-text selection:bg-cyan-400 selection:text-slate-950 shadow-inner resize-y min-h-[240px]"
          />
        </div>

        {/* Copy Prompt Button (disabled until both references are uploaded) */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={!canCopy}
            onClick={handleCopyPrompt}
            className="w-full min-h-[48px] py-3.5 px-5 rounded-xl studio-cta-primary font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg transition flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {copyStatus === 'copied' ? (
              <>
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 stroke-[2.5]" />
                <span>Copy prompt</span>
              </>
            )}
          </button>

          {!canCopy && (
            <p className="text-xs text-amber-200/90 text-center">
              Add both Image 1 (Pose Reference) and Image 2 (Subject Reference) above to enable Copy
              prompt.
            </p>
          )}

          {copyStatus === 'failed' && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-amber-950/45 border border-amber-500/40 text-amber-100 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>
                Could not copy automatically. The prompt above is still visible and selected so you
                can copy it manually.
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
