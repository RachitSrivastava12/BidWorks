import Image from "next/image";
import Link from "next/link";
import type { Photo } from "@/content/photos";
import { cn } from "@/lib/utils";

/**
 * Pre-optimized WebP photography (width/height set to prevent layout shift). Every rendering carries a
 * small "Representative photo" credit linking to /credits, so imagery is never presented as company work.
 */
export function SitePhoto({
  photo,
  size = "small",
  className,
  imgClassName,
  priority,
  fill,
  credit = "corner",
  sizes,
}: {
  photo: Photo;
  size?: "large" | "small";
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  fill?: boolean;
  credit?: "corner" | "none";
  sizes?: string;
}) {
  const src = size === "large" ? photo.large : photo.small;
  const width = size === "large" ? photo.width : 960;
  const height = size === "large" ? photo.height : photo.smallHeight;
  return (
    <figure className={cn("relative overflow-hidden", className)}>
      {fill ? (
        <Image
          src={src}
          alt={photo.alt}
          fill
          priority={priority}
          unoptimized
          sizes={sizes ?? "100vw"}
          className={cn("object-cover", imgClassName)}
        />
      ) : (
        <Image
          src={src}
          alt={photo.alt}
          width={width}
          height={height}
          priority={priority}
          unoptimized
          sizes={sizes}
          className={cn("h-full w-full object-cover", imgClassName)}
        />
      )}
      {credit === "corner" ? <PhotoCredit photo={photo} /> : null}
    </figure>
  );
}

export function PhotoCredit({ photo, className }: { photo: Photo; className?: string }) {
  return (
    <figcaption
      className={cn(
        "absolute right-2 bottom-2 z-10 rounded bg-black/55 px-1.5 py-0.5 text-[10px] leading-4 text-white/90",
        className,
      )}
    >
      <Link
        href="/credits"
        className="hover:underline"
        title={`${photo.subject} — ${photo.author}, ${photo.license}`}
      >
        Representative photo · {photo.author} · {photo.license}
      </Link>
    </figcaption>
  );
}
