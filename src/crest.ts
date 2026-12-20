// Les blasons des deux armées, dessinés en SVG : nets à toutes les tailles et sans rien à télécharger.
// Vivants : écu d'azur bordé d'or, soleil levant derrière la tour de l'abbaye, épée de veille.
// Morts : écu pourpre bordé de vert spectral, crâne couronné sur deux faux, croissant de lune.
const SHIELD = 'M50 3C63 11 80 14 96 13V58C96 89 75 106 50 118C25 106 4 89 4 58V13C20 14 37 11 50 3Z';
const INNER = 'M50 11C61 17 75 20 88 20V58C88 84 71 99 50 109C29 99 12 84 12 58V20C25 20 39 17 50 11Z';

const living = `
<defs>
  <linearGradient id="v-f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b6cf0"/><stop offset=".55" stop-color="#1a3aa6"/><stop offset="1" stop-color="#0b1a52"/></linearGradient>
  <linearGradient id="v-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset=".35" stop-color="#e8b23c"/><stop offset=".7" stop-color="#a8701a"/><stop offset="1" stop-color="#f3cf6a"/></linearGradient>
  <radialGradient id="v-s" cx=".5" cy=".42" r=".5"><stop offset="0" stop-color="#fff6cf"/><stop offset=".45" stop-color="#ffcf55"/><stop offset="1" stop-color="#ffb02e" stop-opacity="0"/></radialGradient>
  <linearGradient id="v-st" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#efe6d2"/><stop offset="1" stop-color="#a89a80"/></linearGradient>
  <linearGradient id="v-b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8d96a6"/><stop offset=".5" stop-color="#f4f7fb"/><stop offset="1" stop-color="#7d8696"/></linearGradient>
  <clipPath id="v-c"><path d="${INNER}"/></clipPath>
</defs>
<path d="${SHIELD}" fill="url(#v-g)" stroke="#3a2608" stroke-width="2"/>
<path d="${INNER}" fill="url(#v-f)" stroke="#5a3a0c" stroke-width="1.2"/>
<g clip-path="url(#v-c)">
  <circle cx="50" cy="52" r="34" fill="url(#v-s)" opacity=".9"/>
  <g fill="#ffd772" opacity=".55">${Array.from({ length: 16 }, (_, i) => `<path d="M50 52L${(50 + Math.cos((i / 16) * Math.PI * 2 - 0.1) * 60).toFixed(1)} ${(52 + Math.sin((i / 16) * Math.PI * 2 - 0.1) * 60).toFixed(1)}L${(50 + Math.cos((i / 16) * Math.PI * 2 + 0.1) * 60).toFixed(1)} ${(52 + Math.sin((i / 16) * Math.PI * 2 + 0.1) * 60).toFixed(1)}Z"/>`).join('')}</g>
  <circle cx="50" cy="52" r="13" fill="#fff1c0"/>
  <path d="M8 88Q30 76 50 80T92 86V118H8Z" fill="#0a1640" opacity=".85"/>
  <!-- la tour de l'abbaye -->
  <path d="M33 104V60H31V52H36V56H40V52H45V56H55V52H60V56H64V52H69V60H67V104Z" fill="url(#v-st)" stroke="#2a2018" stroke-width="1.2"/>
  <path d="M45 104V86A5 5 0 0 1 55 86V104Z" fill="#1b1410"/>
  <path d="M38 70h5v8h-5zM57 70h5v8h-5z" fill="#2a1d12"/>
  <path d="M38 70h5v8h-5zM57 70h5v8h-5z" fill="#ffcf55" opacity=".5"/>
</g>
<!-- l'épée de veille, pointe vers le bas -->
<path d="M48 22H52V82L50 90L48 82Z" fill="url(#v-b)" stroke="#2c3240" stroke-width=".9"/>
<path d="M38 26Q50 22 62 26L62 29Q50 26 38 29Z" fill="url(#v-g)" stroke="#3a2608" stroke-width=".8"/>
<rect x="48.3" y="12" width="3.4" height="11" rx="1" fill="#5a2a12"/>
<circle cx="50" cy="11" r="3.2" fill="url(#v-g)" stroke="#3a2608" stroke-width=".7"/>
<path d="${INNER}" fill="none" stroke="#fff3c4" stroke-width=".7" opacity=".45"/>`;

const dead = `
<defs>
  <linearGradient id="m-f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7d3bd6"/><stop offset=".55" stop-color="#3f1585"/><stop offset="1" stop-color="#16062f"/></linearGradient>
  <linearGradient id="m-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c8ffe0"/><stop offset=".35" stop-color="#3ee88e"/><stop offset=".7" stop-color="#0d7a45"/><stop offset="1" stop-color="#5dffa8"/></linearGradient>
  <radialGradient id="m-l" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#7dffb8" stop-opacity=".75"/><stop offset="1" stop-color="#3dff8e" stop-opacity="0"/></radialGradient>
  <linearGradient id="m-o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2ead8"/><stop offset=".6" stop-color="#cbbd9c"/><stop offset="1" stop-color="#7d6f56"/></linearGradient>
  <linearGradient id="m-c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a0"/><stop offset=".5" stop-color="#c9932e"/><stop offset="1" stop-color="#6a4512"/></linearGradient>
  <clipPath id="m-k"><path d="${INNER}"/></clipPath>
</defs>
<path d="${SHIELD}" fill="url(#m-g)" stroke="#05301a" stroke-width="2"/>
<path d="${INNER}" fill="url(#m-f)" stroke="#0b4a2a" stroke-width="1.2"/>
<g clip-path="url(#m-k)">
  <!-- croissant de lune -->
  <path d="M74 21A13 13 0 1 0 79 44A10 10 0 1 1 74 21Z" fill="#d9f5e4" opacity=".9"/>
  <circle cx="50" cy="66" r="30" fill="url(#m-l)"/>
  <!-- deux faux croisées -->
  <g stroke="#2a1a10" stroke-width="3.4" stroke-linecap="round"><path d="M22 104L76 30"/><path d="M78 104L24 30"/></g>
  <g fill="#c9d2dc" stroke="#1d2430" stroke-width=".8"><path d="M76 30Q90 30 96 44Q86 36 74 35Z"/><path d="M24 30Q10 30 4 44Q14 36 26 35Z"/></g>
</g>
<!-- le crâne couronné -->
<path d="M33 46L36 32L42 40L50 28L58 40L64 32L67 46Z" fill="url(#m-c)" stroke="#3a2608" stroke-width="1"/>
<circle cx="50" cy="35" r="2.2" fill="#3dff8e"/><circle cx="37" cy="36" r="1.5" fill="#3dff8e"/><circle cx="63" cy="36" r="1.5" fill="#3dff8e"/>
<path d="M50 44C64 44 70 53 69 64C68 71 64 74 62 76V83H38V76C36 74 32 71 31 64C30 53 36 44 50 44Z" fill="url(#m-o)" stroke="#2a2216" stroke-width="1.2"/>
<path d="M38 60Q43 55 47 60Q46 67 40 67Q37 65 38 60Z" fill="#0d1a12"/><path d="M62 60Q57 55 53 60Q54 67 60 67Q63 65 62 60Z" fill="#0d1a12"/>
<circle cx="42.5" cy="62" r="2.2" fill="#5dffa8"/><circle cx="57.5" cy="62" r="2.2" fill="#5dffa8"/>
<path d="M50 67L47.5 73H52.5Z" fill="#1a140c"/>
<path d="M40 77V83M44 77V84M48 77V84M52 77V84M56 77V84M60 77V83" stroke="#4a3d2a" stroke-width="1"/>
<path d="${INNER}" fill="none" stroke="#c8ffe0" stroke-width=".7" opacity=".4"/>`;

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 121">${body}</svg>`;
export const CRESTS = [svg(living), svg(dead)];
export const crestUrl = (side: number) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(CRESTS[side])}`;
/** Le blason en élément d'image, prêt à placer dans la page. */
export function crestImg(side: number, cls = 'crest') {
  const i = new Image();
  i.src = crestUrl(side); i.alt = side ? 'Les Morts' : 'Les Vivants'; i.className = cls; i.draggable = false;
  return i;
}
