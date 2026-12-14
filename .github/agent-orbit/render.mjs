import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const anonymous = new Set(['Auto','Unreported','Conflicting labels'])
const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt = n => n.toLocaleString('en-US')
const short = n => new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3}).format(n)
const pc = (n,t) => !t ? '—' : n > 0 && n/t < .0005 ? '<0.1%' : (100*n/t).toFixed(1)+'%'
const colors = {
  'GPT-6.3 Astra':'#51e1c1', 'GPT-6.2 Astra':'#39a797', 'GPT-6.2 Sol':'#87e5bd',
  'GPT-6.1 Sol':'#aceecb', 'GPT-6 Luna':'#b6f5e6', 'Gemini 4 Neon':'#58abff',
  'Gemini 4 Neon H':'#9acbff', 'Gemini 4 Hydrogen':'#70cff4',
  'Gemini 4 Hydrogen Tiered High':'#aedfff', 'DeepSeek Flash':'#a691ff', 'DeepSeek V4.1 Flash':'#d1acff'
}
function color(model) {
  if (colors[model]) return colors[model]
  if (/^GPT-|^o\d/.test(model)) return '#51e1c1'
  if (model.startsWith('Gemini ')) return '#68adff'
  if (model.startsWith('DeepSeek ')) return '#b49bff'
  if (model.startsWith('Claude ')) return '#f3a57b'
  return '#ffce7c'
}
const pt = (r,a) => [r*Math.sin(a),-r*Math.cos(a)].map(n=>n.toFixed(3)).join(' ')
const tau = Math.PI*2
function ring(items, total) {
  let start=0
  return items.map(({total:n,model,ink})=>{
    if (!n) return ''
    const width = tau*n/total
    const gap = Math.min(.022,width*.12)
    const a=start+gap/2, b=start+width-gap/2
    start+=width
    return '<path d="M '+pt(125,a)+' A 125 125 0 '+Number(b-a>Math.PI)+' 1 '+pt(125,b)+'" stroke="'+ink+'" stroke-width="11" fill="none"><title>'+esc(model)+' · '+fmt(n)+' tokens</title></path>'
  }).join('\n')
}

export function render({asOf,total,identified,groups}) {
  const valid = n => Number.isSafeInteger(n)&&n>=0
  assert(valid(total) && valid(identified) && identified<=total)
  assert(groups.every(g=>valid(g.total) && typeof g.model==='string' && g.model.length<=36))
  assert(groups.reduce((n,g)=>n+g.total,0)===total)
  const named = groups.filter(g=>!anonymous.has(g.model)&&g.total>0).sort((a,b)=>b.total-a.total)
  assert(named.reduce((n,g)=>n+g.total,0)===identified)
  const items = named.map(g=>({...g,ink:color(g.model)}))
  if (total>identified) items.push({model:'Unspecified model',total:total-identified,ink:'#72849e',unknown:true})
  const h=Math.max(412,122+items.length*29), cy=Math.round((h-6)/2)
  const updated=new Date(asOf).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})+'  ·  '+new Date(asOf).toISOString().slice(11,16)+' UTC'
  const header = fmt(total)+' tokens in the last 7 days across '+named.length+' named models and unspecified usage'
  const desc = items.map(g=>g.model+' – '+fmt(g.total)+' tokens').join('. ')+'. Includes cached input. Updated '+updated+'.'
  const rows=items.map(({model,total:n,ink,unknown},i)=>{
    const y=(h+11)/2+29*(i-(items.length-1)/2)
    const w=100*n/total
    return `<g transform="translate(0 ${y})">
    ${unknown?'<path d="M375 -17H930" stroke="#2a374d"/>':''}
    <circle cx="383" r="4.1" fill="${ink}"/>
    <text x="400" y="5" fill="${unknown?'#abbdd0':'#e0e9f6'}" font-size="${model.length>30?13:15}" font-weight="${i===0?650:500}">${esc(model)}</text>
    <g transform="translate(649 -3)">
      <rect width="100" height="6" rx="3" fill="#202f45"/>
      <rect width="${w.toFixed(4)}" height="6" rx="${Math.min(3,w/2).toFixed(4)}" fill="${ink}"/>
    </g>
    <text x="865" y="5" text-anchor="end" font-size="15" fill="#e1ecfa">${fmt(n)}</text>
    <text x="931" y="5" text-anchor="end" font-size="14" fill="${unknown?'#a1b1c7':ink}">${esc(pc(n,total))}</text>
  </g>`
  }).join('\n')
  const stars = Array.from({length:66},(_,i)=>{
    const x=((i*89+37)%339)+15,y=((i*i*41+i*37+5)%(h-104))+50
    if(Math.hypot(x-186,y-cy)<115) return ''
    return `<circle cx="${x}" cy="${y}" r="${.5+i%3*.25}" fill="#7bbbeb" opacity="${.19+i%4*.1}"/>`
  }).join('')
  return `<svg width="960" height="${h}" viewBox="0 0 960 ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="title desc">
<title id="title">${esc(header)}</title>
<desc id="desc">${esc(desc)}</desc>
<defs>
  <radialGradient id="field"><stop stop-color="#153449"/><stop offset=".64" stop-color="#102338"/><stop offset="1" stop-color="#0b1424"/></radialGradient>
  <radialGradient id="aura"><stop stop-color="#7ffde8" stop-opacity=".75"/><stop offset="1" stop-color="#39cbaf" stop-opacity="0"/></radialGradient>
  <linearGradient id="line"><stop stop-color="#547e99" stop-opacity=".8"/><stop offset=".5" stop-color="#203348"/><stop offset="1" stop-color="#58bdc9" stop-opacity=".8"/></linearGradient>
  <style>
  text {font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; font-variant-numeric:tabular-nums}
  .tag {font-size:11px;letter-spacing:1.7px;font-weight:600;fill:#94aec8}
  @media (prefers-reduced-motion: no-preference) {
    .satellite {animation:spin 30s linear infinite}
    @keyframes spin {to {transform: rotate(360deg)}}
  }
  </style>
</defs>
<rect x=".5" y=".5" width="959" height="${h-1}" rx="17" stroke="#26364d" fill="#0b1424"/>
<circle cx="186" cy="${cy}" r="185" fill="url(#field)"/>
${stars}
<g transform="translate(32 32) rotate(-32)">
  <circle r="9" stroke="#68edcf" fill="none" stroke-width="1.6"/>
  <ellipse rx="15" ry="4.3" stroke="#68edcf" stroke-width="1.45" fill="none"/>
  <circle cx="11.5" cy="-2.7" r="2.1" fill="#c2fff2"/>
</g>
<text x="56" y="38" font-size="19" font-weight="650" fill="#e5f1ff">Agent Orbit</text>
<g transform="translate(186 ${cy})">
  <ellipse rx="183" ry="56" transform="rotate(-30)" stroke="url(#line)" fill="none"/>
  <circle r="137" fill="#0d1c2e" stroke="#223b50"/>
  <circle r="147" stroke="#365066" stroke-dasharray="1 6.7" stroke-width="2" fill="none"/>
  <circle r="125" fill="none" stroke="#20344a" stroke-width="11"/>
  ${ring(items,total)}
  <circle r="112" stroke="#203b50" fill="url(#field)"/>
  <g class="satellite"><circle cx="117" cy="-89" r="16" fill="url(#aura)"/><circle cx="117" cy="-89" r="4" fill="#aaffed"/></g>
  <g text-anchor="middle">
    <text y="-45" class="tag" fill="#a9c6e1">TOTAL TOKENS</text>
    <text y="15" fill="#f1f9ff" letter-spacing="-2" font-size="56" font-weight="700">${short(total)}</text>
    <text y="42" font-size="15" fill="#b3ccdf">${fmt(total)}</text>
    <text y="75" font-size="14" fill="#6de6cc" font-weight="600">${named.length} ${named.length===1?'model':'models'}</text>
  </g>
</g>
<g transform="translate(375 0)">
  <text y="38" font-size="19" font-weight="600" fill="#edf5ff">Model usage</text>
  <rect x="455" y="17" rx="13" width="101" height="26" fill="#133333"/>
  <text x="505.5" y="35" font-size="13" font-weight="600" text-anchor="middle" fill="#7be7cd">Last 7 days</text>
</g>
<path d="M375 57H930" stroke="#27364a"/>
${rows}
${items.length?'':`<text x="650" y="${cy}" text-anchor="middle" fill="#a5bad0">No recorded token usage</text>`}
<path d="M24 ${h-46}H932" stroke="#24344a"/>
<text x="26" y="${h-18}" font-size="13" fill="#8fa9c1">Updated ${updated}</text>
<text x="916" y="${h-18}" font-size="13" fill="#83dece" text-anchor="end">View model details</text>
<path d="M925 ${h-19}l8 -8m-7 0h7v7" transform="translate(0 0)" stroke="#83dece" stroke-linecap="round" stroke-width="1.5" fill="none"/>
</svg>\n`
}

if(import.meta.url===pathToFileURL(process.argv[1]).href)
  writeFileSync(process.argv[3],render(JSON.parse(readFileSync(process.argv[2],'utf8'))))
