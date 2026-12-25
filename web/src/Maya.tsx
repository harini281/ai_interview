export type Mood = "speaking" | "listening" | "thinking" | "idle";

type Props = { mood: Mood; picture: React.Ref<HTMLDivElement> };

export default function Maya({ mood, picture }: Props) {
  return (
    <div ref={picture} className={`maya-video ${mood}`}>
      <svg viewBox="-120 -20 840 420" preserveAspectRatio="xMidYMax slice" role="img" aria-label="Illustrated interviewer">
<rect x="-600" y="-300" width="1800" height="900" fill="#0b6478"/>
      <rect x="40" y="30" width="150" height="190" rx="6" fill="#8fd0dc"/>
      <path d="M40 160q40-50 80-15t70-20v95H40z" fill="#4ba3b4"/>
      <path d="M115 30v190M40 125h150" stroke="#e2f2f5" strokeWidth="7"/>
<path d="M430 90h140M430 170h140" stroke="#07495a" strokeWidth="9"/>
      <path d="M445 85V45h16v40M466 85V35h20v50M491 85V52h14v33" stroke="#f4b9a7" strokeWidth="12"/>
      <path d="M520 165v-34h36v34z" fill="#c93a1e"/>
      <path d="M538 132q-30-22-22-44q22 8 22 44q2-36 26-40q4 28-26 40" fill="#9bd18b"/>
<path d="M215 190Q200 70 302 66q104 2 88 124l16 110H200z" fill="#241a22"/>
<path d="M130 400q4-92 112-108h118q108 16 112 108z" fill="#c93a1e"/>
      <path d="M360 292q108 16 112 108h-70z" fill="#a52c14"/>
<path d="M262 250h78v48q-38 46-78 0z" fill="#b87350"/>
      <path d="M262 292l39 52 40-52 22 8-60 92-62-92z" fill="#fff"/>
<g className="head"><ellipse cx="301" cy="190" rx="68" ry="82" fill="#d18f69"/>
      <path d="M301 108q68 0 68 82t-68 82q42-30 38-86t-38-78" fill="#bf7b57"/>
<path d="M230 188q-4-92 72-92 74 0 70 92-14-48-52-62-44 34-90 62" fill="#241a22"/>
<g className="gaze"><g className="eyes" fill="#241a22"><ellipse cx="274" cy="190" rx="7" ry="8"/>
      <ellipse cx="328" cy="190" rx="7" ry="8"/>
      </g>
      </g>
<path d="M259 168q14-11 28-3M315 165q14-8 28 3" stroke="#241a22" strokeWidth="5" fill="none" strokeLinecap="round"/>
      <path d="M300 194l-6 24h11" stroke="#96583a" strokeWidth="4" fill="none"/>
<path className="smile" d="M277 230q24 24 49 0q-24 8-49 0" fill="#fff" stroke="#7a2218" strokeWidth="4" strokeLinejoin="round"/>
      <ellipse className="mouth" cx="301" cy="238" rx="20" ry="13" fill="#7a2218"/>
      </g>
      </svg>
    </div>
  );
}
