// Ovo da Temporada 2: racha conforme o progresso (0 a 1) e abre no final.
const CSS = `
.sv-egg{overflow:visible}
.sv-egg .top{transform-box:fill-box;transform-origin:80% 100%}
.sv-egg .crack{stroke-dasharray:100;transition:stroke-dashoffset .6s cubic-bezier(.2,.8,.3,1)}
.sv-egg .glow{transform-box:fill-box;transform-origin:center;opacity:0}
.sv-egg .t2{transform-box:fill-box;transform-origin:center;opacity:0}
.sv-idle{animation:sv-idle 4s ease-in-out infinite;transform-origin:50% 90%}
.sv-wobble{animation:sv-wobble .55s ease-out;transform-origin:50% 90%}
.sv-egg.open .top{animation:sv-lid .9s cubic-bezier(.2,.9,.3,1.2) .5s both}
.sv-egg.open .glow{animation:sv-glow .8s ease-out .7s both}
.sv-egg.open .t2{animation:sv-rise .8s cubic-bezier(.2,.9,.3,1.3) .85s both}
@keyframes sv-idle{0%,86%,100%{transform:rotate(0)}89%{transform:rotate(-5deg)}93%{transform:rotate(5deg)}97%{transform:rotate(-2deg)}}
@keyframes sv-wobble{0%,100%{transform:rotate(0)}20%{transform:rotate(-10deg)}50%{transform:rotate(8deg)}75%{transform:rotate(-4deg)}}
@keyframes sv-lid{to{transform:translate(20px,-34px) rotate(32deg)}}
@keyframes sv-glow{from{opacity:0;transform:scale(.3)}to{opacity:.9;transform:none}}
@keyframes sv-rise{from{opacity:0;transform:translateY(34px) scale(.5)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.sv-idle,.sv-wobble,.sv-egg *{animation-duration:.01ms!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important}}
`;
const CRACK = "M14 74 L28 66 L38 79 L50 65 L62 80 L73 67 L86 75";

export function SurveyEgg({ progress = 0, open = false, className = "" }: { progress?: number; open?: boolean; className?: string }) {
  const shell = "M50 6 C74 6 90 48 90 78 C90 104 72 122 50 122 C28 122 10 104 10 78 C10 48 26 6 50 6Z";
  const art = (
    <g clipPath="url(#sv-shell)">
      <path d={shell} fill="#f8edcf" />
      <ellipse cx="60" cy="24" rx="13" ry="10" fill="#7db46c" transform="rotate(18 60 24)" />
      <ellipse cx="20" cy="56" rx="8" ry="14" fill="#8fc27c" transform="rotate(14 20 56)" />
      <ellipse cx="80" cy="60" rx="13" ry="19" fill="#6fa662" />
      <circle cx="37" cy="98" r="15" fill="#7db46c" />
      <ellipse cx="70" cy="104" rx="6" ry="9" fill="#8fc27c" transform="rotate(32 70 104)" />
      <path d="M50 122 C72 122 90 104 90 78 C90 70 89 61 86 52 C84 88 66 110 24 112 C31 118 40 122 50 122Z" fill="#1a1a2e" opacity=".14" />
      <ellipse cx="34" cy="30" rx="6" ry="11" fill="#fff" opacity=".85" transform="rotate(28 34 30)" />
    </g>
  );
  return (
    <svg viewBox="0 0 100 128" className={`sv-egg ${open ? "open" : ""} ${className}`} aria-hidden>
      <style>{CSS}</style>
      <defs>
        <clipPath id="sv-top"><path d={`${CRACK} L110 60 L110 -10 L-10 -10 L-10 74Z`} /></clipPath>
        <clipPath id="sv-bottom"><path d={`${CRACK} L110 75 L110 140 L-10 140 L-10 74Z`} /></clipPath>
        <clipPath id="sv-shell"><path d={shell} /></clipPath>
        <radialGradient id="sv-light"><stop offset="0" stopColor="#ffe681" /><stop offset="1" stopColor="#ffcb05" stopOpacity="0" /></radialGradient>
      </defs>
      <circle className="glow" cx="50" cy="60" r="62" fill="url(#sv-light)" />
      <g className="t2">
        <path d="M50 22 L57.6 37.5 L74.7 40 L62.3 52 L65.3 69 L50 61 L34.7 69 L37.7 52 L25.3 40 L42.4 37.5Z" fill="#ffcb05" stroke="#1a1a2e" strokeWidth="2.5" strokeLinejoin="round" />
        <text x="50" y="54" textAnchor="middle" fontSize="13" fontWeight="900" fill="#1a1a2e">T2</text>
      </g>
      {open ? <><g clipPath="url(#sv-bottom)">{art}</g><g className="top"><g clipPath="url(#sv-top)">{art}</g></g></> : art}
      {!open && <path d={CRACK} className="crack" clipPath="url(#sv-shell)" pathLength={100} fill="none" stroke="#1a1a2e" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" style={{ strokeDashoffset: 100 - Math.round(progress * 100), opacity: progress > 0 ? 1 : 0 }} />}
    </svg>
  );
}
