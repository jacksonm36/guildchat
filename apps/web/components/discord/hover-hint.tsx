"use client";

import type { ReactElement } from "react";

type Side = "top" | "bottom" | "left" | "right";

type Props = {
  label: string;
  description?: string;
  side?: Side;
  /** Stretch wrapper to full width (channel rows, inputs). */
  block?: boolean;
  children: ReactElement;
};

const sideClasses: Record<Side, string> = {
  top: "bottom-full left-1/2 mb-2 -translate-x-1/2",
  bottom: "top-full left-1/2 mt-2 -translate-x-1/2",
  left: "right-full top-1/2 mr-2 -translate-y-1/2",
  right: "left-full top-1/2 ml-2 -translate-y-1/2",
};

export function HoverHint({
  label,
  description,
  side = "top",
  block = false,
  children,
}: Props) {
  return (
    <span
      className={`group/hint relative ${block ? "flex w-full min-w-0" : "inline-flex max-w-full"}`}
    >
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-[200] w-max max-w-[240px] rounded-md border border-[#1f2023] bg-[#111214] px-2.5 py-1.5 text-left text-xs text-white opacity-0 shadow-lg transition-opacity delay-300 duration-100 group-hover/hint:opacity-100 group-focus-within/hint:opacity-100 ${sideClasses[side]}`}
      >
        <span className="block font-semibold leading-snug">{label}</span>
        {description ? (
          <span className="mt-0.5 block font-normal leading-snug text-[#b5bac1]">
            {description}
          </span>
        ) : null}
      </span>
    </span>
  );
}
