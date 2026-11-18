"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";

export const MATERIAL_OPTIONS = ["SKS3", "S50C", "SKD11"] as const;

interface MaterialSelectProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function MaterialSelect({ value, onChange, disabled = false }: MaterialSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 140,
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  const selectedList = useMemo(() => {
    if (!value || !value.trim()) return [];
    return value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }, [value]);

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setCoords({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 140),
    });
  }, []);

  const toggleDropdown = () => {
    if (disabled) return;
    if (!isOpen) {
      updatePosition();
    }
    setIsOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleScrollOrResize = () => {
      updatePosition();
    };

    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen, updatePosition]);

  const toggleOption = (opt: string) => {
    let next: string[];
    if (selectedList.includes(opt)) {
      next = selectedList.filter((item) => item !== opt);
    } else {
      next = [...selectedList, opt];
    }
    onChange(next.join(", "));
  };

  const popoverContent = isOpen && mounted && typeof document !== "undefined" && (
    <div
      ref={popoverRef}
      style={{
        position: "fixed",
        top: coords.top,
        left: coords.left,
        width: coords.width,
        zIndex: 999999,
        backgroundColor: "var(--color-bg-raised)",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-md)",
        boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
        padding: "4px 0",
      }}
    >
      {MATERIAL_OPTIONS.map((opt) => {
        const isSelected = selectedList.includes(opt);
        return (
          <div
            key={opt}
            onClick={() => toggleOption(opt)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "7px 12px",
              fontSize: 12.5,
              cursor: "pointer",
              backgroundColor: isSelected ? "var(--color-bg-hover)" : "transparent",
              color: isSelected ? "var(--color-accent)" : "var(--color-text)",
              fontWeight: isSelected ? 600 : 400,
              userSelect: "none",
            }}
          >
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => {}}
              style={{ cursor: "pointer", accentColor: "var(--color-accent)" }}
            />
            <span>{opt}</span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div style={{ position: "relative", width: "100%" }}>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={toggleDropdown}
        className="input"
        style={{
          width: "100%",
          minHeight: 32,
          padding: "4px 8px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 4,
          cursor: disabled ? "not-allowed" : "pointer",
          textAlign: "left",
          background: "var(--color-bg)",
          fontSize: 12,
        }}
        aria-label="Pilih Material"
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 3, flex: 1, minHeight: 20, alignItems: "center" }}>
          {selectedList.map((item) => (
            <span
              key={item}
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: "1px 6px",
                borderRadius: "var(--radius-sm)",
                background: "var(--color-accent-subtle, rgba(37, 99, 235, 0.12))",
                color: "var(--color-accent)",
                border: "1px solid rgba(37, 99, 235, 0.25)",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              {item}
            </span>
          ))}
        </div>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            flexShrink: 0,
            transform: isOpen ? "rotate(180deg)" : "none",
            transition: "transform 150ms ease",
            color: "var(--color-text-muted)",
          }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {mounted && typeof document !== "undefined" && popoverContent && createPortal(popoverContent, document.body)}
    </div>
  );
}
