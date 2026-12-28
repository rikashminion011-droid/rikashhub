import "./sleep-sky.css";
import { memo } from "react";
import { cn } from "@/lib/utils";
import { SCENES, SCENE_LOOK, type Scene } from "./sleep-theme";

/** Star positions as "x y size", fixed so the server and the browser draw the same sky. Two layers twinkle out of step. */
const STARS: readonly (readonly [number, number, number])[][] = [
  [[6, 12, 1.3], [17, 34, 0.9], [29, 9, 1], [38, 26, 0.8], [71, 8, 1.2], [83, 30, 1], [93, 14, 0.9], [12, 58, 0.8], [90, 52, 1.1], [55, 5, 0.8]],
  [[10, 27, 0.8], [23, 19, 1.2], [34, 44, 0.8], [47, 14, 0.9], [64, 22, 0.8], [77, 44, 1], [88, 6, 0.8], [96, 36, 1.2], [4, 42, 1], [70, 60, 0.7]],
];

const Stars = ({ leaving }: { leaving?: boolean }) => (
  <div className={cn("absolute inset-0", leaving && "ss-stars-out")}>
    {STARS.map((layer, i) => (
      <div key={i} className={cn("ss-twinkle absolute inset-0", i === 1 && "ss-twinkle-late")}>
        {layer.map(([x, y, r]) => (
          <span key={`${x}-${y}`} className="absolute rounded-full" style={{ left: `${x}%`, top: `${y}%`, width: r * 2.4, height: r * 2.4, backgroundColor: "#fff", boxShadow: "0 0 6px 1px rgb(255 255 255 / 45%)" }} />
        ))}
      </div>
    ))}
  </div>
);

const Cloud = ({ className, opacity }: { className: string; opacity: number }) => (
  <svg viewBox="0 0 200 70" className={cn("ss-cloud absolute", className)} style={{ opacity }} fill="#fff">
    <path d="M34 62a22 22 0 0 1 2-44 34 34 0 0 1 62-6 26 26 0 0 1 42 14 19 19 0 0 1 28 36z" />
  </svg>
);

const Moon = ({ dim, id }: { dim?: boolean; id: string }) => (
  <div className={cn("ss-float ss-center size-32", dim && "ss-moon-dim")}>
    <span className="ss-glow absolute -inset-14 rounded-full" />
    <svg viewBox="0 0 100 100" className="relative size-full">
      <defs>
        <radialGradient id={id} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#fffdf2" />
          <stop offset="0.6" stopColor="#e4e0f7" />
          <stop offset="1" stopColor="#a9a3dc" />
        </radialGradient>
      </defs>
      <path d="M62 8a43 43 0 1 0 30 60A37 37 0 0 1 62 8z" fill={`url(#${id})`} />
      <circle cx="34" cy="50" r="5" fill="#8f89c4" opacity="0.25" />
      <circle cx="46" cy="72" r="7" fill="#8f89c4" opacity="0.2" />
      <circle cx="28" cy="67" r="3" fill="#8f89c4" opacity="0.25" />
    </svg>
  </div>
);

const Sun = ({ rays }: { rays?: boolean }) => (
  <div className={cn("ss-center", rays ? "ss-sun-high size-28" : "ss-sunrise size-32")}>
    {rays ? <span className="ss-rays absolute -inset-28" /> : null}
    <span className="ss-glow absolute -inset-16 rounded-full" />
    <span className="absolute inset-0 rounded-full" style={{ background: rays ? "radial-gradient(circle at 40% 35%,#fff6d0,#f7cf63 60%,#e3a72e)" : "radial-gradient(circle at 45% 35%,#ffeccb,#ffbe7d 55%,#f08a4b)" }} />
  </div>
);

const Eye = () => (
  <div className="ss-center size-32">
    <span className="ss-glow absolute -inset-12 rounded-full" />
    <svg viewBox="0 0 100 100" className="ss-blink relative size-full" fill="none" stroke="#ffd9a0" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 50c11-19 25-28 42-28s31 9 42 28c-11 19-25 28-42 28S19 69 8 50z" fill="rgb(255 198 107 / 10%)" />
      <circle cx="50" cy="50" r="14" fill="#ffc66b" stroke="none" />
      <circle cx="50" cy="50" r="6" fill="#231a12" stroke="none" />
      <circle cx="45.5" cy="45" r="2.6" fill="#fff" stroke="none" />
    </svg>
  </div>
);

const SmallMoon = () => (
  <svg viewBox="0 0 100 100" className="ss-float absolute top-[27%] right-[9%] size-11 opacity-70">
    <path d="M62 8a43 43 0 1 0 30 60A37 37 0 0 1 62 8z" fill="#dfe6ff" />
  </svg>
);

const Breath = () => (
  <div className="ss-center size-32">
    {[0, 1, 2].map((i) => (
      <span key={i} className="ss-breath absolute inset-0 rounded-full" style={{ animationDelay: `${i * 0.35}s`, opacity: 0.32 - i * 0.08, ["--ss-grow" as string]: 1.35 + i * 0.4 }} />
    ))}
    <span className="absolute inset-8 rounded-full" style={{ background: "radial-gradient(circle at 40% 35%,#e3e4ff,#8d8ff0 70%)" }} />
  </div>
);

function Picture({ scene }: { scene: Scene }) {
  switch (scene) {
    case "bed":
      return (
        <>
          <Stars />
          <Moon id="ss-moon" />
          <Cloud className="ss-cloud-a top-[52%] w-44" opacity={0.14} />
          <Cloud className="ss-cloud-b top-[22%] w-32" opacity={0.09} />
        </>
      );
    case "restless":
      return (
        <>
          <Stars />
          <Breath />
        </>
      );
    case "awake":
      return (
        <>
          <Stars />
          <SmallMoon />
          <Eye />
        </>
      );
    case "back":
      return (
        <>
          <Stars />
          <Moon id="ss-moon-dim" dim />
          <Cloud className="ss-cloud-b top-[30%] w-44" opacity={0.24} />
          <Cloud className="ss-cloud-a top-[54%] w-56" opacity={0.2} />
          <Cloud className="ss-cloud-c top-[12%] w-32" opacity={0.12} />
        </>
      );
    case "wake":
      return (
        <>
          <Stars leaving />
          <Sun />
          <Cloud className="ss-cloud-a top-[58%] w-48" opacity={0.2} />
        </>
      );
    case "up":
      return (
        <>
          <Sun rays />
          <Cloud className="ss-cloud-b top-[60%] w-40" opacity={0.14} />
        </>
      );
  }
}

/**
 * The sky behind the Sleep screen: every scene's colours are stacked and faded between, and only the pictures of the scene
 * showing and the one leaving are drawn. All movement is transform and opacity, so the phone's graphics chip does the work.
 */
export const SleepSky = memo(function SleepSky({ scene, leaving }: { scene: Scene; leaving: Scene | null }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {SCENES.map((s) => (
        <div key={s} className="ss-sky absolute inset-0" style={{ background: SCENE_LOOK[s].sky, opacity: s === scene ? 1 : 0 }} />
      ))}
      {[leaving, scene].map((s) =>
        s && (s !== leaving || s !== scene) ? (
          <div key={s} className={cn("absolute inset-x-0 top-0 h-72", s === scene ? "ss-picture-in" : "ss-picture-out")} style={{ ["--ss-light" as string]: SCENE_LOOK[s].light }}>
            <Picture scene={s} />
          </div>
        ) : null,
      )}
    </div>
  );
});
