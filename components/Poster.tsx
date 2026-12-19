"use client";

import Image from "next/image";
import { useState } from "react";

interface PosterProps {
  src: string | null;
  title: string;
  sizes: string;
  priority?: boolean;
  className?: string;
}

/**
 * Poster image with a designed fallback. If there is no URL, or the image
 * fails to load, a gradient placeholder with the title's initial and a
 * clapperboard motif is shown instead of a broken image.
 */
export function Poster(props: PosterProps) {
  // Re-mount when the source changes so the failure state resets cleanly.
  return <PosterInner key={props.src ?? "none"} {...props} />;
}

function PosterInner({ src, title, sizes, priority = false, className = "" }: PosterProps) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden rounded-2xl bg-surface-2 ${className}`}
    >
      {showImage ? (
        <Image
          src={src as string}
          alt={`Poster for ${title}`}
          fill
          sizes={sizes}
          preload={priority}
          className="object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <PosterPlaceholder title={title} />
      )}
    </div>
  );
}

export function PosterPlaceholder({ title }: { title: string }) {
  const initial = title.trim().charAt(0).toUpperCase() || "?";
  return (
    <div
      role="img"
      aria-label={`No poster available for ${title}`}
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#3a2d57] via-[#2a2140] to-[#1d1729] p-4 text-center"
    >
      <svg
        viewBox="0 0 48 40"
        className="h-8 w-10 text-lavender/70"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 16h40v20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V16Z" />
        <path d="M4 16 3 8.5a2 2 0 0 1 1.7-2.2l35.6-4.2a2 2 0 0 1 2.2 1.7L43 9.5 4 16Z" />
        <path d="m13 5 5 8M24 4l5 7.5M35 2.5l4.5 7" />
      </svg>
      <span className="font-semibold text-5xl leading-none text-lavender">{initial}</span>
      <span className="line-clamp-2 text-xs text-mauve">{title}</span>
    </div>
  );
}
