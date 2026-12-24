import type { Cover } from "./content";

/** Generated artwork in the app's own shapes and colors. */
export function CoverArt({
  kind,
  tall = false,
}: {
  kind: Cover;
  tall?: boolean;
}) {
  const h = tall ? 200 : 100;
  const box = `0 0 100 ${h}`;
  const cy = tall ? 78 : 50;
  return (
    <svg
      viewBox={box}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="l-cover"
    >
      {kind === "disc" && (
        <>
          <rect width="100" height={h} fill="#abeaff" />
          <rect y={cy + 8} width="100" height={h} fill="#006e92" />
          <g className="l-beat">
            <circle cx="50" cy={cy} r="38" fill="#05080b" />
            <circle cx="50" cy={cy} r="27" fill="#00b4f0" />
            <circle cx="50" cy={cy} r="15" fill="#e3f8ff" />
            <circle cx="50" cy={cy} r="5" fill="#05080b" />
          </g>
        </>
      )}
      {kind === "rain" && (
        <>
          <rect width="100" height={h} fill="#0b3a4a" />
          <g className="l-beat">
            <circle cx="50" cy={cy - 30} r="34" fill="#66d2f6" />
          </g>
          {[52, 70, 40, 84, 62, 92, 48, 74, 58].map((v, i) => (
            <rect
              key={i}
              x={3 + i * 10.6}
              y={cy - 16}
              width="8"
              height={v * (tall ? 0.8 : 0.5)}
              rx="4"
              fill={i % 3 === 1 ? "#ffffff" : "#00b4f0"}
            />
          ))}
        </>
      )}
      {kind === "slope" && (
        <>
          <rect width="100" height={h} fill="#006e92" />
          <path d={`M0 ${h * 0.62} 100 ${h * 0.24}V${h}H0Z`} fill="#66d2f6" />
          <circle cx="34" cy={h * 0.42} r="17" fill="#e3f8ff" />
        </>
      )}
      {kind === "dots" && (
        <>
          <rect width="100" height={h} fill="#152a3b" />
          {Array.from({ length: 16 }, (_, i) => (
            <circle
              key={i}
              cx={14 + (i % 4) * 24}
              cy={14 + Math.floor(i / 4) * 24}
              r={i % 5 === 0 ? 9 : 4.5}
              fill={i % 5 === 0 ? "#00b4f0" : "#92a9bc"}
            />
          ))}
        </>
      )}
    </svg>
  );
}
