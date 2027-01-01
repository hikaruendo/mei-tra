// 称号の絵。ホームの下のアイコン（scripts/menu-icons/build.mjs）と同じ、障子に映る影絵。
// viewBox は 0 0 96 96。
const C = {
  dark: { light:'#ffe2a0', edge:'#c98f3a', shadow:'#2a1710', petal:'#a8344c', red:'#a8382c', kaki:'#b8622e', green:'#2f5a45', gold:'#e0b24a', gold2:'#a9782a', paper:'#fff1cc' },
  light:{ light:'#fbf6e6', edge:'#e2d9bd', shadow:'#5a3d25', petal:'#c65a76', red:'#b5443a', kaki:'#c4733f', green:'#4a7a60', gold:'#dcb050', gold2:'#a47a30', paper:'#fffdf4' },
};
const PETAL='M0 0C-.62-.28-.66-.82-.24-1L0-.82L.24-1C.66-.82 .62-.28 0 0Z';
const SPADE='M0-16C5-8 15-3 15 6C15 13 7 15 2.5 10C3 14 4.5 16 7 18H-7C-4.5 16-3 14-2.5 10C-7 15-15 13-15 6C-15-3-5-8 0-16Z';
const HEART='M0 16C-4 9-15 3-15-6C-15-15-4-16 0-8C4-16 15-15 15-6C15 3 4 9 0 16Z';
const around=(n,d,o=0)=>Array.from({length:n},(_,i)=>`<g transform="rotate(${o+i*360/n})">${d}</g>`).join('');
const blossom=(x,y,r,p,h,t=0)=>`<g transform="translate(${x} ${y}) rotate(${t}) scale(${r})">${around(5,`<path d="${PETAL}" fill="${p}"/>`)}${around(5,`<path d="M0 0V-.45" transform="rotate(36)" stroke="${h}" stroke-width=".09"/>`)}<circle r=".16" fill="${h}"/></g>`;
const petal=(x,y,r,t,f)=>`<path d="${PETAL}" fill="${f}" transform="translate(${x} ${y}) rotate(${t}) scale(${r})"/>`;

// 初舞台: 定式幕が開いて、何もない舞台に花びらがひとつ
const debut=c=>{
  const cols=[c.shadow,c.kaki,c.green];
  const stripe=(x0,x1,b0,b1,i)=>`<path d="M${x0} 14C${x0} 40 ${b0} 58 ${b0} 74H${b1}C${b1} 58 ${x1} 40 ${x1} 14Z" fill="${cols[i%3]}"/>`;
  let s='';
  for(let i=0;i<6;i++){ s+=stripe(4+i*8,12.4+i*8,2+i*4.2,6.4+i*4.2,i); }
  for(let i=0;i<3;i++){ s+=stripe(92-i*6.5-7,92-i*6.5+.4,93-i*3.6-4,93-i*3.6+.4,i); }
  return `<path d="M0 74H96V96H0Z"/><path d="M0 79H96M0 86H96" stroke="${c.light}" stroke-width=".9" opacity=".35"/>${s}
  <path d="M0 8H96V16H0Z"/>${blossom(57,64,10,c.petal,c.light,14)}<ellipse cx="57" cy="76.5" rx="12" ry="1.8" fill="${c.light}" opacity=".35"/>${petal(47,38,5,40,c.petal)}${petal(66,28,4.4,-60,c.petal)}`;};

// 顔見世: 芝居小屋の軒に並ぶ提灯
const lantern=(c,x,y,s,mark)=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M0-24V-16" stroke="${c.shadow}" stroke-width="2"/><rect x="-7" y="-18" width="14" height="4" rx="1"/>
  <path d="M-8-14H8C15-9 16-4 16 2S15 13 8 18H-8C-15 13-16 8-16 2S-15-9-8-14Z" fill="${c.red}"/><path d="M-13.6-8.5H13.6M-15.7-2.5H15.7M-15.8 4H15.8M-14 11H14" stroke="${c.shadow}" stroke-width=".8" opacity=".55"/>
  <rect x="-7" y="18" width="14" height="4" rx="1"/><path d="${mark}" fill="${c.paper}" transform="translate(0 1.5) scale(.52)"/></g>`;
const kaomise=c=>`<path d="M0 26L48 6L96 26V33L48 14L0 33Z"/><path d="M0 34H96V39H0Z"/>${[12,24,36,48,60,72,84].map(x=>`<rect x="${x-1.2}" y="${20+Math.abs(48-x)*.25}" width="2.4" height="16"/>`).join('')}
  ${lantern(c,21,63,.8,SPADE)}${lantern(c,75,63,.8,SPADE)}${lantern(c,48,65,1,SPADE)}`;

// 花道: 客席から舞台へのびる道
const hanamichi=c=>{
  const lamps=[[14,84,5],[23,69,3.9],[30,57.5,3],[35,49,2.3]];
  return `<path d="M0 8H96V14H0Z"/><path d="M8 14H88V42H8Z" opacity=".16"/>
  <path d="M8 14C14 24 12 34 8 42H0V14ZM88 14C82 24 84 34 88 42H96V14Z" fill="${c.green}"/><path d="M4 14C8 24 7 34 4 42H0V14ZM92 14C88 24 89 34 92 42H96V14Z" fill="${c.kaki}"/>
  <path d="M0 42H96V47H0Z"/><path d="M41 47H55L80 96H16Z"/><path d="M45.5 47L34 96M50.5 47L62 96" stroke="${c.light}" stroke-width=".9" opacity=".4"/>
  ${lamps.flatMap(([x,y,r])=>[x,96-x].map(X=>`<path d="M${X} ${y}V${y+r*2}" stroke="${c.shadow}" stroke-width="${r*.35}"/><rect x="${X-r*.8}" y="${y-r}" width="${r*1.6}" height="${r*2.2}" fill="${c.paper}" stroke="${c.shadow}" stroke-width="${r*.3}"/><path d="M${X-r*1.1} ${y-r}H${X+r*1.1}" stroke="${c.shadow}" stroke-width="${r*.45}"/>`)).join('')}
  ${blossom(48,30,9,c.petal,c.light,10)}${petal(40,68,5,50,c.petal)}${petal(56,80,6,-40,c.petal)}${petal(51,57,3.6,120,c.petal)}`;};

// 立役者: 見得を切る番傘
const umbrella=c=>`<g transform="translate(48 50) rotate(18)">
  <path d="M-1.6-2H1.6V45H-1.6Z"/><path d="M0 45C0 50 7 50 7 45" fill="none" stroke="${c.shadow}" stroke-width="2.6"/>
  <path d="M-40 4C-36-22-18-34 0-34S36-22 40 4C35-1 30-1 26.5 4C22-1 17.5-1 13.3 4C9-1 4.5-1 0 4C-4.5-1-9-1-13.3 4C-17.5-1-22-1-26.5 4C-30-1-35-1-40 4Z" fill="${c.red}"/>
  <path d="M-30.5-17C-20-6 20-6 30.5-17L26-22C16-13-16-13-26-22Z" fill="${c.paper}"/>
  ${[-26.5,-13.3,0,13.3,26.5].map(x=>`<path d="M0-34Q${x*.85}-24 ${x} 4" fill="none" stroke="${c.shadow}" stroke-width=".9"/>`).join('')}
  <path d="M-4-33Q0-39 4-33Z"/></g>${petal(17,24,5,30,c.petal)}${petal(80,70,5.5,-50,c.petal)}${petal(24,76,6,70,c.petal)}`;

// 隈取の顔（中心0,0、高さ約56）
const makeup=c=>`<g fill="none" stroke="${c.red}" stroke-linecap="round">
   <path d="M-5-10C-9-17-14-20-17-26M5-10C9-17 14-20 17-26" stroke-width="3.6"/>
   <path d="M-6 3C-12 3-16-1-19-8M6 3C12 3 16-1 19-8" stroke-width="3"/>
   <path d="M-6 8C-10 12-14 9-17 5M6 8C10 12 14 9 17 5" stroke-width="2.6"/>
   <path d="M-3.4 5C-5.4 6.4-4.4 9-1.6 8M3.4 5C5.4 6.4 4.4 9 1.6 8" stroke-width="1.5"/>
   <path d="M-2.4-23V-15M2.4-23V-15" stroke-width="1.6"/></g>
  <path d="M-3.4-8.5C-7-14-12-15.4-17-15C-13-12.4-9-8.4-4.6-6.4ZM3.4-8.5C7-14 12-15.4 17-15C13-12.4 9-8.4 4.6-6.4Z"/>
  <path d="M-4.4-3.4C-8-6.6-12.4-6.8-15.4-4.6C-12.4-1.4-7.6-.8-4.4-3.4ZM4.4-3.4C8-6.6 12.4-6.8 15.4-4.6C12.4-1.4 7.6-.8 4.4-3.4Z"/>
  <circle cx="-9" cy="-3.9" r="1.3" fill="${c.paper}"/><circle cx="9" cy="-3.9" r="1.3" fill="${c.paper}"/>
  <path d="M-8.4 15.4C-5 12.8-2 13.6 0 14.6C2 13.6 5 12.8 8.4 15.4C5 20.4-5 20.4-8.4 15.4Z" fill="${c.red}"/><path d="M-8.4 15.4C-4 16.6 4 16.6 8.4 15.4" stroke="${c.shadow}" stroke-width="1.3" fill="none"/>`;
const face=c=>`<path d="M-20-22C-20-32 20-32 20-22C23-6 19 12 11 22C6 28-6 28-11 22C-19 12-23-6-20-22Z" fill="${c.paper}"/>
  ${makeup(c)}`;

// 看板役者: 小屋の正面に掛かる絵看板
const kanban=c=>`<path d="M16 24L48 9L80 24V29H16Z"/><rect x="20" y="28" width="56" height="60" fill="${c.shadow}"/><rect x="24" y="32" width="48" height="52" fill="${c.gold}"/>
  <path d="M24 84V70C32 60 40 66 48 66S64 60 72 70V84Z" fill="${c.green}"/>
  <g transform="translate(48 57) scale(.84)"><path d="M-25-8C-31-34-14-36 0-36S31-34 25-8C24 0 22 4 19 8V-20H-19V8C-22 4-24 0-25-8Z"/>${face(c)}<path d="M-20-22C-14-31 14-31 20-22C14-27-14-27-20-22Z"/><path d="M-4-35C-6-41 6-41 4-35Z"/></g>
  ${blossom(21,74,8,c.petal,c.light)}${blossom(80,34,7,c.petal,c.light,20)}`;

// 千両役者: 小判と、千両の実
const koban=(c,x,y,r)=>`<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-13" y="-22" width="26" height="44" rx="12.5" fill="${c.gold}" stroke="${c.shadow}" stroke-width="1.6"/>
  <path d="M-8-14H8M-10-9H10M-10-4H10M-10 1H10M-10 6H10M-10 11H10" stroke="${c.gold2}" stroke-width="1.1"/><rect x="-4.4" y="-13" width="8.8" height="8" rx="4" fill="${c.gold}" stroke="${c.shadow}" stroke-width="1.1"/><rect x="-4.4" y="5" width="8.8" height="8" rx="4" fill="${c.gold}" stroke="${c.shadow}" stroke-width="1.1"/></g>`;
const leaf=(x,y,r,s,f)=>`<path d="M0 0C5-6 6-14 0-22C-6-14-5-6 0 0Z" transform="translate(${x} ${y}) rotate(${r}) scale(${s})" fill="${f}"/>`;
const senryo=c=>`${koban(c,25,50,-34)}${koban(c,71,50,34)}${koban(c,36,42,-14)}${koban(c,60,42,14)}
  <path d="M48 94V66" stroke="${c.shadow}" stroke-width="2.4"/>${[-88,-52,52,88].map((r,i)=>leaf(48,74,r,1.25,i%3?c.green:c.shadow)).join('')}${leaf(48,84,-70,.95,c.green)}${leaf(48,84,70,.95,c.green)}
  ${[[42,64],[48,60],[54,64],[45,69],[51,69],[48,65]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3.7" fill="${c.red}" stroke="${c.shadow}" stroke-width=".7"/>`).join('')}`;

// 万両役者: 獅子の毛を振る
const lion=c=>{
  const strands=[];
  for(let i=-7;i<=7;i++){ if(!i)continue; const s=Math.sign(i),a=Math.abs(i); strands.push(`<path d="M${s*(3+a)} 18C${s*(14+a*4.4)} ${8-a} ${s*(20+a*4)} ${40+a*2} ${s*(12+a*4.6)} 100" fill="none" stroke="${a%2?c.red:c.petal}" stroke-width="5.6"/>`); }
  return `${around(16,`<path d="M-3.4-60L0-20L3.4-60Z" fill="${c.gold2}" opacity=".5"/>`).replace(/^/,'<g transform="translate(48 48)">')}</g>
  <path d="M48 8C22 8 12 28 14 52C15 72 8 84 6 100H90C88 84 81 72 82 52C84 28 74 8 48 8Z" fill="${c.red}"/><g transform="translate(48 0)">${strands.join('')}</g>
  <path d="M30 100C32 82 40 78 48 78S64 82 66 100Z" fill="${c.shadow}"/><path d="M39 79L48 92L57 79" fill="none" stroke="${c.gold}" stroke-width="3"/>
  <g transform="translate(48 54) scale(1.02)">${face(c)}<path d="M-21-20C-16-33 16-33 21-20C13-27-13-27-21-20Z" fill="${c.shadow}"/></g>
  <path d="M34 24C36 14 60 14 62 24C54 20 42 20 34 24Z" fill="${c.gold}" stroke="${c.shadow}" stroke-width="1"/>${blossom(48,17,8,c.paper,c.petal)}`;};

// 四人衆: 札を囲む4枚の座布団
const four=c=>`<g transform="translate(48 48)">${[c.red,c.green,c.red,c.green].map((f,i)=>`<g transform="rotate(${i*90}) translate(0 -26)"><path d="M-14-11Q0-8.6 14-11Q11.8 0 14 11Q0 8.6-14 11Q-11.8 0-14-11Z" fill="${f}" stroke="${c.shadow}" stroke-width="1.6"/><path d="M-9-6.4Q0-5 9-6.4M-9 6.4Q0 5 9 6.4" stroke="${c.gold}" stroke-width=".8" fill="none"/><path d="M-2 0H2M0-2V2" stroke="${c.paper}" stroke-width="1.2"/></g>`).join('')}
  ${[-24,-8,8,24].map((r,i)=>`<g transform="translate(0 9) rotate(${r}) translate(0 -9)"><rect x="-5.4" y="-9.5" width="10.8" height="16" rx="1.4" fill="${c.paper}" stroke="${c.shadow}" stroke-width="1"/><path d="${i%2?HEART:SPADE}" fill="${i%2?c.red:c.shadow}" transform="translate(0 -3.6) scale(.19)"/></g>`).join('')}</g>`;

// 名コンビ: 水引で結んだ2枚
const pair=c=>`<g><g transform="translate(34 44) rotate(-13)"><rect x="-17" y="-27" width="34" height="54" rx="3.4" fill="${c.paper}" stroke="${c.shadow}" stroke-width="1.6"/><path d="${SPADE}" transform="translate(0 -9) scale(.72)"/></g>
  <g transform="translate(62 44) rotate(13)"><rect x="-17" y="-27" width="34" height="54" rx="3.4" fill="${c.paper}" stroke="${c.shadow}" stroke-width="1.6"/><path d="${HEART}" fill="${c.red}" transform="translate(0 -9) scale(.68)"/></g>
  ${[[0,c.red],[2.8,c.gold],[5.6,c.red]].map(([d,f])=>`<g fill="none" stroke="${f}" stroke-width="2.1" stroke-linecap="round"><path d="M10 ${58+d}Q48 ${66+d} 86 ${58+d}"/><path d="M48 65C${36-d} ${48+d} ${22-d} ${55+d} ${27+d*.4} ${66-d*.4}S42 70 48 65C${60+d} ${48+d} ${74+d} ${55+d} ${69-d*.4} ${66-d*.4}S54 70 48 65"/><path d="M48 66Q${42-d} 78 ${31-d*1.2} ${86-d*.4}M48 66Q${54+d} 78 ${65+d*1.2} ${86-d*.4}"/></g>`).join('')}
  <circle cx="48" cy="66" r="4.4" fill="${c.red}" stroke="${c.shadow}" stroke-width=".8"/></g>`;

// 引っ張りだこ: 鉢巻きの蛸が、8本の足を四方へ引かれる。顔は看板役者と同じ隈取
const octopus=c=>{
  const legs=[[34,50,-4,40],[35,54,-2,66],[39,58,14,90],[45,60,36,102],[51,60,60,102],[57,58,82,90],[61,54,98,66],[62,50,100,40]];
  return `${legs.map(([a,b,x,y],i)=>{const d=`M${a} ${b}Q${(a+x)/2+(i<4?-3:3)} ${(b+y)/2-5} ${x} ${y}`;return `<g fill="none"><path d="${d}" stroke="${c.shadow}" stroke-width="8.6"/><path d="${d}" stroke="${c.red}" stroke-width="6.2"/><path d="${d}" stroke="${c.paper}" stroke-width="2" stroke-dasharray="0 5" stroke-linecap="round"/></g>`;}).join('')}
  <path d="M48 10C29 10 24 24 27 36C28 44 31 47 32 54C38 64 58 64 64 54C65 47 68 44 69 36C72 24 67 10 48 10Z" fill="${c.red}" stroke="${c.shadow}" stroke-width="1.6"/>
  <path d="M33 35C36 29 60 29 63 35C65 47 59 59 48 59S31 47 33 35Z" fill="${c.paper}" stroke="${c.shadow}" stroke-width="1"/><g transform="translate(48 45) scale(.68)">${makeup(c)}</g>
  <path d="M29 23C38 17 58 17 67 23L68 29C58 23 38 23 28 29Z" fill="${c.paper}" stroke="${c.shadow}" stroke-width="1"/><path d="M66 24L77 18L74 26L79 31L67 29Z" fill="${c.paper}" stroke="${c.shadow}" stroke-width="1"/>${blossom(48,22,4.6,c.petal,c.paper)}`;};

/** [絵, 縁の格]。キーは contracts/titles.ts と同じ。格 0: 影の色、1: 朱、2: 金、3: 金に金の地。 */
export const TITLES = {
  debut: [debut, 0],
  kaomise: [kaomise, 0],
  hanamichi: [hanamichi, 0],
  tateyakusha: [umbrella, 1],
  kanban: [kanban, 1],
  senryo: [senryo, 2],
  manryo: [lion, 3],
  quartet: [four, 0],
  duo: [pair, 1],
  circle: [octopus, 1],
};

export const THEMES = Object.keys(C);

export function picture(theme, key, size) {
  const [draw, rank] = TITLES[key];
  const c = C[theme];
  const gold = rank === 3;
  const rim = [c.shadow, theme === 'dark' ? '#8f2f26' : '#a8453a', c.gold, c.gold][rank];
  const light = gold ? '#ffe9a8' : c.light;
  const edge = gold ? '#c8922e' : c.edge;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 96 96"><defs>
  <radialGradient id="lamp" cx=".5" cy=".4" r=".65"><stop stop-color="${light}"/><stop offset="1" stop-color="${edge}"/></radialGradient>
  <clipPath id="window"><circle cx="48" cy="48" r="44"/></clipPath></defs>
  <circle cx="48" cy="48" r="45" fill="url(#lamp)"/><g clip-path="url(#window)" fill="${c.shadow}">
  <path d="M25 0V96M71 0V96M0 25H96M0 71H96" stroke="${c.shadow}" stroke-width="1.4" opacity="${gold ? 0 : 0.2}"/>${draw(c)}</g>
  <circle cx="48" cy="48" r="45" fill="none" stroke="${rim}" stroke-width="4"/>
  ${rank >= 2 ? `<circle cx="48" cy="48" r="47.2" fill="none" stroke="${c.shadow}" stroke-width="1"/><circle cx="48" cy="48" r="42.6" fill="none" stroke="${c.shadow}" stroke-width="1"/>` : ''}</svg>`;
}
