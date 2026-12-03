import { ringProgress } from "@/lib/guest-ui/ring-progress";
import { copy } from "./copy";

const RADIUS = 87;
/** 12% of the ring's diameter, for both the track and the arc. */
const STROKE = 24;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * The status ring (#14 final design, V1). Decoration only (`aria-hidden`): the sentence, the
 * facts line, and the status announcer carry the same information for screen readers.
 */
export function QueueRing({
  status,
  ahead,
  number,
}: {
  status: "waiting" | "called";
  ahead: number;
  number: number;
}) {
  const progress = ringProgress(status, ahead);
  const circle = { cx: 100, cy: 100, r: RADIUS, fill: "none", strokeWidth: STROKE };

  return (
    <div
      aria-hidden="true"
      className="@container relative aspect-square w-[77%] max-w-[260px] lg:w-[360px] lg:max-w-none"
    >
      {/* Rotated so the arc starts at 12 o'clock and runs clockwise. */}
      <svg viewBox="0 0 200 200" className="absolute inset-0 size-full -rotate-90">
        {status === "waiting" ? <circle {...circle} className="stroke-ring-track" /> : null}
        {progress === 1 ? (
          <circle {...circle} className="stroke-ring-arc" />
        ) : progress > 0 ? (
          // Round caps drawn inside the arc's length: shorten by one stroke, start half a stroke in.
          <circle
            {...circle}
            className="stroke-ring-arc"
            strokeLinecap="round"
            strokeDasharray={`${progress * CIRCUMFERENCE - STROKE} ${CIRCUMFERENCE}`}
            strokeDashoffset={-STROKE / 2}
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none font-bold proportional-nums">
        {status === "called" ? (
          <span className="text-[29cqi]">{number}</span>
        ) : ahead === 0 ? (
          <span className="text-[14.5cqi]">{copy.ringNext}</span>
        ) : (
          <>
            <span className="text-[29cqi]">{ahead}</span>
            <span className="mt-[1cqi] text-[max(13px,6cqi)] font-semibold">{copy.ringAhead}</span>
          </>
        )}
      </div>
    </div>
  );
}
