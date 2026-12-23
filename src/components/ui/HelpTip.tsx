import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, HelpCircle, X } from 'lucide-react';
import { FIELD_HELP, SECTION_GUIDES, type GuideSectionKey } from '../../config/helpGuides';
import { useHelpGuide } from '../../context/HelpGuideContext';

interface HelpTipProps {
  readonly fieldKey?: string;
  readonly sectionKey?: GuideSectionKey;
  readonly title?: string;
  readonly text?: string;
  readonly example?: string;
  readonly tip?: string;
  readonly variant?: 'field' | 'section';
  readonly className?: string;
}

interface PopoverCoords {
  readonly top: number;
  readonly left: number;
  readonly width: number;
}

export function HelpTip({
  fieldKey,
  sectionKey,
  title,
  text,
  example,
  tip,
  variant = 'field',
  className = '',
}: HelpTipProps) {
  const { hintsEnabled, openGuide } = useHelpGuide();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  const fieldEntry = fieldKey !== undefined ? FIELD_HELP[fieldKey] : undefined;
  const sectionEntry = sectionKey !== undefined ? SECTION_GUIDES[sectionKey] : undefined;

  const resolvedTitle = title ?? fieldEntry?.label ?? sectionEntry?.title ?? 'راهنما';
  const resolvedText = text ?? fieldEntry?.description ?? sectionEntry?.purpose ?? '';
  const resolvedExample = example ?? fieldEntry?.example;
  const resolvedTip = tip ?? fieldEntry?.tip;
  const linkedSection = sectionKey ?? fieldEntry?.section;

  const updatePosition = () => {
    const trigger = triggerRef.current;
    if (trigger === null || typeof window === 'undefined') return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxW = Math.min(304, vw - 24);
    const margin = 12;

    // Position right-aligned under trigger for RTL, clamped smoothly inside viewport.
    let left = rect.right - maxW;
    if (left < margin) left = margin;
    if (left + maxW > vw - margin) left = vw - maxW - margin;

    const estimatedH = popoverRef.current?.offsetHeight ?? 180;
    let top = rect.bottom + 8;
    if (top + estimatedH > vh - margin) {
      const aboveTop = rect.top - estimatedH - 8;
      top = aboveTop >= margin ? aboveTop : Math.max(margin, vh - estimatedH - margin);
    }

    setCoords({ top, left, width: maxW });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleResizeOrScroll = () => {
      updatePosition();
    };
    document.addEventListener('keydown', handleKey, true);
    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('scroll', handleResizeOrScroll, true);
    return () => {
      document.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
    };
  }, [open]);

  if (!hintsEnabled || resolvedText.length === 0) return null;

  const isSection = variant === 'section';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`راهنمای ${resolvedTitle}`}
        aria-expanded={open}
        title={`راهنمای ${resolvedTitle}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`inline-flex shrink-0 items-center justify-center rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-primary)] ${
          isSection
            ? 'h-7 w-7 border bm-border bm-text-muted hover:bg-[var(--bm-surface-muted)] hover:text-[var(--bm-text)]'
            : 'h-4 w-4 bm-text-subtle hover:text-[var(--bm-accent)]'
        } ${className}`}
      >
        <HelpCircle className={isSection ? 'h-3.5 w-3.5' : 'h-3.5 w-3.5'} aria-hidden="true" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70]"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
          >
            <div
              ref={popoverRef}
              role="dialog"
              aria-labelledby={titleId}
              dir="rtl"
              onClick={(e) => e.stopPropagation()}
              style={
                coords !== null
                  ? {
                      position: 'fixed',
                      top: `${String(coords.top)}px`,
                      left: `${String(coords.left)}px`,
                      width: `${String(coords.width)}px`,
                    }
                  : { position: 'fixed', visibility: 'hidden' }
              }
              className="rounded-xl border bm-surface p-3.5 text-right shadow-xl"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] bm-text-subtle">
                    {isSection ? 'راهنمای بخش' : 'راهنمای فیلد'}
                  </p>
                  <h3 id={titleId} className="mt-0.5 text-xs font-semibold bm-text">
                    {resolvedTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="بستن راهنما"
                  className="rounded-md p-1 bm-text-subtle hover:bg-[var(--bm-surface-muted)] hover:text-[var(--bm-text)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <p className="mt-2 text-xs leading-5 bm-text-muted">{resolvedText}</p>

              {resolvedExample !== undefined && resolvedExample.length > 0 && (
                <p className="mt-2 border-t bm-border pt-2 text-[11px] leading-5 bm-text-subtle">
                  مثال: <span className="bm-text">{resolvedExample}</span>
                </p>
              )}

              {resolvedTip !== undefined && resolvedTip.length > 0 && (
                <p className="mt-2 border-t bm-border pt-2 text-[11px] leading-5 bm-accent-text">
                  نکته: {resolvedTip}
                </p>
              )}

              {linkedSection !== undefined && isSection && (
                <div className="mt-3 flex justify-end border-t bm-border pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      openGuide(linkedSection);
                    }}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium bm-accent-text hover:underline"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>مشاهده راهنمای کامل بخش</span>
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
