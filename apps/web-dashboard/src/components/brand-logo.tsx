type BrandLogoProps = {
  className?: string;
  height?: number;
};

/** The Play B mark and the BeatHUB wordmark, as in the app. */
export function BrandLogo({ className = "", height = 36 }: BrandLogoProps) {
  return (
    <span
      className={`inline-flex select-none items-center gap-2.5 ${className}`}
    >
      <img
        src="/mark.svg"
        alt=""
        width={height}
        height={height}
        draggable={false}
      />
      <span
        className="font-black leading-none"
        style={{ fontSize: height * 0.62, letterSpacing: "-0.045em" }}
      >
        BeatHUB
      </span>
    </span>
  );
}
