// Miniatures on the fire-control panel. The plates share a 96 × 64 art window.
// Prefix the paint servers per button so both factions can reuse the same drawing tools.
function ramp(id, colors, axis = 'x') {
  const stops = colors.map((color, i) =>
    `<stop offset="${i / (colors.length - 1)}" stop-color="#${color}"/>`).join('')
  const direction = axis === 'x' ? '' : ' x2="0" y2="1"'
  return `<linearGradient id="@${id}"${direction}>${stops}</linearGradient>`
}

function flare(id, core, rim) {
  return `<radialGradient id="@${id}">
    <stop stop-color="#${core}"/><stop offset=".36" stop-color="#${rim}" stop-opacity=".66"/>
    <stop offset="1" stop-color="#${rim}" stop-opacity="0"/>
  </radialGradient>`
}

function sunset(colors) {
  return `<defs>${ramp('sky', colors, 'y')}</defs>
    <rect width="96" height="64" fill="url(#@sky)"/>`
}

function relay() {
  return sunset(['172a36','68544a','ec9d4c','ffdb76','833b24']) + `
    <defs>${flare('sun','ffffc7','ffa333')}${flare('lamp','ffffe5','ff3e17')}</defs>
    <ellipse cx="38" cy="43" rx="58" ry="45" fill="url(#@sun)"/>
    <circle cx="36" cy="43" r="15" fill="#fffcc1"/>
    <path fill="#562d24" opacity=".66" d="M0 21L30 24L16 25L42 27L0 29Z M96 17L58 21L88 23L72 25H96Z"/>
    <path fill="#fff1aa" d="M0 31L23 32L0 33ZM15 38L43 37L48 38ZM75 30L96 28V30ZM57 36L92 35L65 37Z"/>
    <path fill="#6b4331" d="M0 40L7 38L13 43L18 41L30 48L59 48L79 37L85 40L96 34V64H0Z"/>
    <path fill="#1d2327" d="M0 43L9 44L17 50L23 48L37 55L66 50L79 44L84 45L96 41V64H0Z"/>
    <g fill="none" stroke="#ffea9b" stroke-width="2.8">
      <path d="M28 6Q12 20 28 34M68 6Q84 20 68 34"/>
      <path d="M34 11Q24 20 34 29M62 11Q72 20 62 29"/>
    </g>
    <g fill="none" stroke="#271e21">
      <path d="M47 9L29 64M49 9L67 64" stroke-width="4"/>
      <path d="M48 20V61 M43 27L56 36L35 49L64 62 M53 27L40 36L61 49L32 62" stroke-width="2"/>
      <path d="M34 36H62M35 27H61M29 48H67" stroke-width="3"/>
      <path d="M35 37Q14 55 0 57M61 37Q82 55 96 57"/>
    </g>
    <path stroke="#f9ae63" stroke-width="1.1" fill="none" d="M34 34H62M35 25H61M29 46H67M43 22L30 58M48 11V3"/>
    <path fill="#272732" d="M43 15H53V24H43ZM36 20H40V30H36ZM56 20H60V30H56Z"/>
    <path stroke="#fac372" stroke-width="1.5" d="M37 21V29M57 21V29M48 17V24M31 48H63"/>
    <circle cx="48" cy="12" r="16" fill="url(#@lamp)"/>
    <path fill="#fffbd6" d="M48 4L50 11L62 12L50 13L48 20L46 13L34 12L46 11Z"/>`
}

function airdrop() {
  return sunset(['0d2733','2d687b','64b3ca','ffd396']) + `
    <defs>
      ${ramp('silk',['6a5333','e2b053','ffea9d','eaba61','785735'])}
      ${ramp('stripe',['183034','506058','879082','484e40','17282a'])}
      ${ramp('under',['000e16','523821','9d6c32'],'y')}
    </defs>
    <path fill="#d4eeec" opacity=".72" d="M0 18Q12 13 20 19L32 21H0ZM96 12L84 15L70 17H96ZM96 28Q79 29 76 35Q68 34 65 38H96Z"/>
    <path fill="#fff9da" d="M0 31Q11 29 16 35Q28 34 33 39L44 41H0ZM75 43L96 40V46Z"/>
    <path fill="#215367" opacity=".63" d="M0 36Q10 33 15 39Q28 38 38 48L57 52Q68 40 81 36Q85 31 96 33V64H0Z"/>
    <g transform="rotate(-10 48 23)">
      <path d="M12 30C13 -7 83 -7 84 30Q48 18 12 30" fill="url(#@under)"/>
      <path d="M12 29L40 45L23 27L47 45L37 27L51 45L58 27L54 45L73 27L56 45L84 29" stroke="#22292a" stroke-width="1.65" fill="none"/>
      <path d="M12 29Q14 8 40 4Q26 9 23 28Q19 24 12 29 M37 28Q38 6 48 3Q58 6 59 28Q49 22 37 28 M73 28Q70 9 56 4Q82 8 84 29Q77 24 73 28" fill="url(#@silk)"/>
      <path d="M23 28Q26 6 47 3Q38 8 37 28Q30 22 23 28 M59 28Q58 8 49 3Q70 6 73 28Q66 22 59 28" fill="url(#@stripe)"/>
      <path d="M12 29C15 -6 81 -6 84 29M38 23Q41 3 49 4 M24 23Q28 9 40 5" fill="none" stroke="#fff6c6" stroke-width="1.6"/>
      <path d="M14 23Q19 19 24 22Q30 17 37 21Q48 16 59 21Q67 17 72 22Q78 19 82 23" stroke="#443b28" opacity=".6" fill="none"/>
      <path fill="#44311f" stroke="#091921" stroke-width="2" d="M37 42H61V56H37Z"/>
      <path fill="#eb9e43" d="M38 43H53V55H38Z"/>
      <path stroke="#1e2727" stroke-width="2.5" d="M41 43V56M50 43V56M37 49H60"/>
      <path stroke="#fff6b4" stroke-width="1.7" d="M36 42H61"/>
    </g>`
}

function barrage() {
  // Separate streaks and a stepped copper driving band keep the rounds readable in a small crop.
  const round = `<path d="M-8 -77L-6 0H6L8 -77L0 -48Z" fill="url(#@tracer)"/>
    <path d="M-6 -8H6V15Q6 22 0 29Q-6 22 -6 15Z" fill="url(#@case)" stroke="#321c16"/>
    <path d="M-6 -5H6M-6 -1H6M-6 15H6" stroke="#ffe398" stroke-width="2"/>
    <path d="M-6 12H6M-6 9H6" stroke="#16181d" stroke-width="2"/>
    <path d="M-2 25L-4 16L-3 4" stroke="#fff0bd" fill="none"/>
    <ellipse rx="16" ry="20" cy="-12" fill="url(#@fire)"/>
    <path d="M-1 -54L2 -8H-3Z" fill="#fff9cc"/>`
  return sunset(['211720','7f2916','fd7119','ffcc6b']) + `
    <defs>
      ${ramp('case',['181418','fca34b','a66434','533728','231f21','201619','ea631e'])}
      ${ramp('tracer',['e9381700','ff731bbf','fffbc5','ff9c23c0','f6341000'])}
      ${flare('fire','fffad2','ff6910')}
    </defs>
    <path d="M0 0H35L0 36ZM96 13L65 50Q82 36 96 39V64H0V47L33 45L73 0H96Z" fill="#321c20" opacity=".74"/>
    <path d="M3 21L22 0M40 42L60 16M75 47L96 25M62 51L70 42M6 16L10 11M15 55L30 39" stroke="#ffb134" stroke-width="1.7"/>
    <g transform="translate(24 18) rotate(36) scale(.8)">${round}</g>
    <g transform="translate(77 28) rotate(36) scale(.9)">${round}</g>
    <g transform="translate(51 18) rotate(36) scale(1.27)">${round}</g>`
}

function silo() {
  return sunset(['340f1c','9c2830','fa5330','ff9e45']) + `
    <defs>
      ${ramp('casing',['7f271d','fff8cb','d6bfb0','8a7672','473038','2e1b25','e93714'])}
      ${ramp('nose',['381627','f4541e','fb3412','aa1713','5e1016','38121a','f4371d'])}
      ${flare('blast','ffffee','ffbe39')}
    </defs>
    <circle cx="29" cy="44" r="45" fill="url(#@blast)"/>
    <path fill="#321522" d="M0 5H6L11 10L17 12L10 14H0ZM96 7Q80 6 80 14L72 17H96ZM96 23Q85 22 84 28Q72 26 76 35Q66 33 59 45H96Z"/>
    <path d="M0 47Q8 40 15 42Q15 35 32 36Q45 39 41 49Q63 43 66 54H96V64H0" fill="#ffeea6"/>
    <path d="M3 7L21 61M87 31L65 51M93 36L83 45" stroke="#ffb843" stroke-width="1.2"/>
    <g transform="translate(67 3) rotate(39)">
      <path d="M-10 47L-19 64L-17 69L-7 65H9L18 69L18 60L10 47" fill="#4b1523" stroke="#f5893d" stroke-width="1.8"/>
      <path d="M-11 22L-10 61H10L11 22Z" fill="url(#@casing)" stroke="#35141b" stroke-width="1.6"/>
      <path d="M-11 22Q-10 11 0 0Q10 11 11 22Z" fill="url(#@nose)" stroke="#3f111b"/>
      <path d="M-8 21Q-7 12 -1 5" stroke="#ffce82" fill="none" stroke-width="2"/>
      <path d="M-11 26H11M-10 51H10M-10 55H10" stroke="#351b25" stroke-width="2"/>
      <path d="M-12 29H10M-10 48H10" stroke="#fff5cd" stroke-width="1"/>
      <path d="M-10 24H11M-11 50H10" stroke="#28131e" stroke-dasharray="1 2"/>
      <path d="M-8 29V48M8 29V48" stroke="#4d2a29" stroke-width="1.1"/>
      <path d="M-7 32H5V44H-7Z" fill="#2b1820"/>
      <circle cx="-1" cy="38" r="4.6" fill="none" stroke="#ffb33c" stroke-width="4" stroke-dasharray="4.82 4.82"/>
      <path d="M-6 64L0 95L6 64" fill="#fffed1"/>
    </g>`
}

function storm() {
  const bolt = 'M59 0L48 8L46 13L36 22L47 21L41 29L37 30L26 41L41 37L26 58L42 44L53 31L40 34L49 27L51 22L59 16L47 18L63 0Z'
  return sunset(['090d2b','241b53','7065ea','79e2ff']) + `
    <defs>
      ${flare('arc','e9ffff','3993ff')}
      ${ramp('cloud',['111531','19244f','312d67','8c94ff'],'y')}
    </defs>
    <circle cx="49" cy="25" r="46" fill="url(#@arc)"/>
    <path d="M-8 1Q19 0 25 14Q39 10 49 23Q34 25 31 32Q24 29 17 34Q3 29 -8 34ZM96 5Q86 0 83 9Q64 6 63 23Q78 20 78 29Q88 27 96 32Z" fill="url(#@cloud)"/>
    <path d="M0 10Q9 8 13 18Q24 15 29 22Q23 19 17 26Q7 22 0 29ZM96 7Q76 8 76 16Q86 13 90 22L96 20Z" fill="#101b39"/>
    <path fill="#151433" d="M0 50L11 44L33 53L58 48L74 51L83 39L96 44V64H0Z"/>
    <path d="M48 23L57 25L60 24L65 36L67 33L71 42L76 45L77 49M44 21L29 22L25 29L16 29L11 40L6 39M52 8L43 10L39 7L35 9L30 3M46 35L54 45L52 49L62 58M71 42H77L86 36L93 37M25 29L27 34L19 41L20 44" stroke="#e1fdff" stroke-width="1.55" fill="none"/>
    <path d="${bolt}" fill="none" stroke="#5590ff" stroke-linejoin="round" stroke-width="8" opacity=".52"/>
    <path d="${bolt}" fill="#fff" stroke="#bcffff" stroke-linejoin="round" stroke-width="1.8"/>
    <path d="M18 19L46 17L50 4L49 17L79 16L48 20L45 25L44 20Z" fill="#e6fafc" opacity=".68"/>
    <ellipse cx="32" cy="50" rx="38" ry="13" fill="url(#@arc)"/>
    <path d="M8 50L29 48L39 35L35 48L58 50L34 52L28 59L29 52Z" fill="#fff"/>`
}

function phasePanel(red){
  const tint=red?'ff642b':'48eeff'
  const etching=red?
    '<path d="M48 5L76 14V28Q75 46 48 58Q21 46 20 28V14Z M48 11L70 18V28Q69 43 48 52Q27 43 26 28V18Z"/><path d="M38 22V35L47 42V14M58 22V35L49 42V14" stroke-width="4"/>':
    '<ellipse cx="49" cy="30" rx="28" ry="22" transform="rotate(-35 49 30)"/><ellipse cx="49" cy="30" rx="20" ry="16" transform="rotate(-35 49 30)"/><path d="M2 27L53 29L84 15M94 33L43 31L12 45" stroke-width="3"/>'
  const rays=Array.from({length:18},(_,i)=>'<path d="M47 28L'+(i*57%96)+' '+(i%2?64:0)+'" opacity=".'+(i%4+1)+'"/>').join('')
  return `${ramp('dark',red?['240d14','7a2415','130b12']:['041429','135274','030b17'],'y')}${flare('sun','ffffff',tint)}
    <rect width="96" height="64" fill="url(#@dark)"/>
    <g stroke="#${tint}">${rays}</g><ellipse cx="48" cy="29" rx="46" ry="30" fill="url(#@sun)" opacity=".54"/>
    <g fill="none" stroke="#${tint}" stroke-width="5" opacity=".4">${etching}</g>
    <g fill="none" stroke="#fffce6" stroke-width="1.6">${etching}</g>
    <circle cx="48" cy="29" r="15" fill="url(#@sun)"/>`
}

export function dressSupport(faction) {
  const drawings = { beacon: relay, drop: airdrop, barrage, phase:()=>phasePanel(faction==='soviet'), super: faction === 'soviet' ? silo : storm }
  for (const button of document.querySelectorAll('#support button')) {
    const key = button.dataset.value || button.id
    if (!drawings[key]) continue
    button.dataset.payload = key
    const scene = drawings[key]().replaceAll('@', 'payload-' + key + '-')
    button.firstElementChild.outerHTML = `<svg class="payload-art" viewBox="0 0 96 64" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${scene}</svg>`
  }
}
