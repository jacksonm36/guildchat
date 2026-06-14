"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { HoverHint } from "./hover-hint";

function MoreIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  );
}

function clampPosition(x: number, y: number, width: number, height: number) {
  const padding = 8;
  const maxX = Math.max(padding, window.innerWidth - width - padding);
  const maxY = Math.max(padding, window.innerHeight - height - padding);
  return {
    x: Math.min(Math.max(padding, x), maxX),
    y: Math.min(Math.max(padding, y), maxY),
  };
}

export function VoiceAdvancedMenu({
  label = "Advanced voice settings",
  description = "Noise removal and mic monitor while in a call",
  children,
  align = "right",
}: {
  label?: string;
  description?: string;
  children: ReactNode;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !panelRef.current) return;
    const buttonRect = buttonRef.current.getBoundingClientRect();
    const panelRect = panelRef.current.getBoundingClientRect();
    const x =
      align === "right"
        ? buttonRect.right - panelRect.width
        : buttonRect.left;
    const y = buttonRect.bottom + 6;
    setPosition(clampPosition(x, y, panelRect.width, panelRect.height));
  }, [open, align]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, close]);

  return (
    <>
      <HoverHint label={label} description={description} side="top">
        <button
          ref={buttonRef}
          type="button"
          aria-label={label}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex h-8 w-8 items-center justify-center rounded text-[#b5bac1] transition hover:bg-[#404249] hover:text-white"
        >
          <MoreIcon className="h-5 w-5" />
        </button>
      </HoverHint>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={label}
            className="fixed z-[100] w-80 rounded-lg border border-[#1f2023] bg-[#111214] p-4 shadow-xl"
            style={{ left: position.x, top: position.y }}
          >
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#949ba4]">
              Advanced
            </p>
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
