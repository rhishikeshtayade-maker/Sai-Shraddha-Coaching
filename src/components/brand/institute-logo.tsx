import * as React from "react";

interface InstituteLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<InstituteLogoProps["size"]>, string> = {
  sm: "h-9 w-9 rounded-lg p-0.5",
  md: "h-10 w-10 rounded-xl p-0.5",
  lg: "h-16 w-16 rounded-2xl p-1",
};

export function InstituteLogo({
  size = "md",
  className = "",
}: InstituteLogoProps) {
  return (
    <div
      className={`bg-white border border-sage-border flex items-center justify-center shrink-0 overflow-hidden shadow-xs ${SIZE_CLASSES[size]} ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/sai-shraddha-logo.jpg"
        alt="Sai Shraddha Classes"
        className="h-full w-full object-contain"
      />
    </div>
  );
}
