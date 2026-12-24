type BrandLogoProps = {
  className?: string;
  height?: number;
  /** On a cyan field the cyan mark would vanish, so it sits on its app-icon tile. */
  tile?: boolean;
};

/** The Play B mark and the BeatHUB wordmark, as in the app. */
export function BrandLogo({
  className = "",
  height = 36,
  tile = false,
}: BrandLogoProps) {
  return (
    <span
      className={`inline-flex select-none items-center gap-2.5 ${className}`}
    >
      <span
        className={`grid shrink-0 place-items-center ${tile ? "bg-background p-[0.18em]" : ""}`}
        style={{
          width: height,
          height,
          borderRadius: height * 0.24,
          fontSize: height,
        }}
      >
        <img
          src="/mark.svg"
          alt=""
          width={height}
          height={height}
          className="h-full w-full"
          draggable={false}
        />
      </span>
      <span
        className="font-black leading-none"
        style={{ fontSize: height * 0.62, letterSpacing: "-0.045em" }}
      >
        BeatHUB
      </span>
    </span>
  );
}
