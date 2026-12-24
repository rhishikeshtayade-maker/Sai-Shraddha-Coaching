"use client";

import * as React from "react";

interface StudentAvatarProps {
  name: string;
  photoUrl?: string | null;
  size?: "sm" | "md" | "lg";
}

function getInitials(name: string): string {
  const source = name.trim() || "S";
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

const sizeClasses = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
};

export function StudentAvatar({
  name,
  photoUrl,
  size = "md",
}: StudentAvatarProps) {
  const normalizedUrl = photoUrl?.trim() || "";
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);

  const showImage = Boolean(normalizedUrl) && failedUrl !== normalizedUrl;

  if (showImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={normalizedUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(normalizedUrl)}
        className={`${sizeClasses[size]} rounded-full object-cover border border-white/25 shrink-0 bg-forest`}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={name}
      className={`${sizeClasses[size]} rounded-full bg-forest border border-white/25 text-white font-bold flex items-center justify-center shrink-0 select-none`}
    >
      {getInitials(name)}
    </div>
  );
}
