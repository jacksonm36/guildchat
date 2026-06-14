"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

export type ContextMenuItem = {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
};

type MenuState = {
  x: number;
  y: number;
  items: ContextMenuItem[];
};

type ContextMenuApi = {
  openMenu: (event: MouseEvent, items: ContextMenuItem[]) => void;
};

const ContextMenuContext = createContext<ContextMenuApi | null>(null);

function clampMenuPosition(x: number, y: number, width: number, height: number) {
  const padding = 8;
  const maxX = Math.max(padding, window.innerWidth - width - padding);
  const maxY = Math.max(padding, window.innerHeight - height - padding);
  return {
    x: Math.min(Math.max(padding, x), maxX),
    y: Math.min(Math.max(padding, y), maxY),
  };
}

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const menuRef = useRef<HTMLDivElement>(null);

  const closeMenu = useCallback(() => setMenu(null), []);

  const openMenu = useCallback((event: MouseEvent, items: ContextMenuItem[]) => {
    event.preventDefault();
    event.stopPropagation();
    const actionable = items.filter((item) => item.separator || item.onClick);
    if (actionable.length === 0) return;
    setMenu({ x: event.clientX, y: event.clientY, items });
    setPosition({ x: event.clientX, y: event.clientY });
  }, []);

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    setPosition(clampMenuPosition(menu.x, menu.y, rect.width, rect.height));
  }, [menu]);

  useEffect(() => {
    if (!menu) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      closeMenu();
    };
    const onScroll = () => closeMenu();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", onScroll, true);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [menu, closeMenu]);

  return (
    <ContextMenuContext.Provider value={{ openMenu }}>
      {children}
      {menu &&
        createPortal(
          <div
            ref={menuRef}
            className="fixed z-[9999] min-w-[188px] overflow-hidden rounded-md border border-[#1e1f22] bg-[#111214] py-1.5 shadow-xl"
            style={{ left: position.x, top: position.y }}
            role="menu"
          >
            {menu.items.map((item, index) =>
              item.separator ? (
                <div
                  key={`sep-${index}`}
                  className="my-1 border-t border-[#3f4147]"
                  role="separator"
                />
              ) : (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    if (item.disabled || !item.onClick) return;
                    item.onClick();
                    closeMenu();
                  }}
                  className={`flex w-full px-3 py-1.5 text-left text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
                    item.danger
                      ? "text-[#da373c] hover:bg-[#da373c] hover:text-white"
                      : "text-[#dbdee1] hover:bg-[#4752c4] hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </ContextMenuContext.Provider>
  );
}

export function useContextMenu() {
  const context = useContext(ContextMenuContext);
  if (!context) {
    throw new Error("useContextMenu must be used within ContextMenuProvider");
  }
  return context;
}
