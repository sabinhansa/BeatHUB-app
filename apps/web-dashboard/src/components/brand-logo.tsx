import logoAsset from "@/assets/bheuabt-logo.png.asset.json";

type BrandLogoProps = {
  className?: string;
  height?: number;
};

/** BeatHub wordmark image — "B h E u A b T". */
export function BrandLogo({ className = "", height = 36 }: BrandLogoProps) {
  return (
    <img
      src={logoAsset.url}
      alt="BeatHub"
      height={height}
      style={{ height, width: "auto" }}
      className={`inline-block select-none ${className}`}
      draggable={false}
    />
  );
}

/** Compact mark — same wordmark, smaller. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return <BrandLogo height={size} />;
}
