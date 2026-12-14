import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { gunzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'

const week = 7 * 24 * 3600_000

// A single unauthenticated query against the dashboard's guest-only feed.
// Only anonymous, aggregated counters leave memory.
function guestQuery(project, start) {
  if (!/^[a-z0-9-]+$/.test(project)) throw Error('Invalid public project name')
  const url = 'https://firestore.googleapis.com/v1/projects/' + project + '/databases/(default)/documents:runQuery'
  const query = {
    select: {fields:['fromMs','toMs','payload'].map(fieldPath => ({fieldPath}))},
    from: [{collectionId:'orbitPublicV2'}],
    where: {fieldFilter:{field:{fieldPath:'fromMs'},op:'GREATER_THAN_OR_EQUAL',value:{integerValue:String(start)}}}
  }
  const raw = execFileSync('curl',['-q','--silent','--show-error','--max-time','50',
    '--header','Content-Type: application/json','--data-binary','@-',url],{
    input:JSON.stringify({structuredQuery:query}), maxBuffer:64*1024*1024,encoding:'utf8'
  })
  let data
  try { data = JSON.parse(raw) } catch { throw Error('Unexpected response from public feed') }
  const error = data.error ?? (Array.isArray(data) && data.find(d => d.error)?.error)
  if (error) throw Object.assign(Error('Guest read failed'),{status:Number(error.code)})
  if (!Array.isArray(data) || !data.length || data.some(d => !d.readTime)) throw Error('Incomplete snapshot')
  return data.filter(d => d.document).map(d => d.document.fields)
}

export function summarize(docs, now, decodeBatch, modelUsage) {
  const events = [], seen = new Set()
  for (const fields of docs) {
    const fromMs = Number(fields.fromMs.integerValue), toMs = Number(fields.toMs.integerValue)
    const payload = fields.payload.stringValue
    if (!payload.startsWith('gz:') || payload.length>204800 || Math.floor(fromMs/3600000)!==Math.floor(toMs/3600000))
      throw Error('Invalid guest page')
    const json = gunzipSync(Buffer.from(payload.slice(3),'base64'),{maxOutputLength:2*1024*1024})
    const parts = JSON.parse(json)
    if (!Array.isArray(parts)) throw Error('Invalid guest data')
    for (const part of parts) {
      const session = decodeBatch({data:()=>({fromMs,toMs,payload:JSON.stringify(part)})})
      if (session?.project !== 'Public') throw Error('Invalid guest fragment')
      for (const row of session.rows) {
        if (row[0] < now-week || row[0] > now) continue
        const key = session.family+':'+row[0]+':'+row[9]
        if (seen.has(key)) continue
        seen.add(key)
        events.push(row)
      }
    }
  }
  const {total,identified,groups} = modelUsage(events.sort((a,b)=>a[0]-b[0]))
  return {asOf:new Date(now).toISOString(),total,identified,groups:groups.map(({model,total})=>({model,total}))}
}

export async function loadDashboard(path) {
  const root = pathToFileURL(resolve(path,'docs')+'/')
  const {projectId} = JSON.parse(readFileSync(new URL('firebase-config.json',root),'utf8'))
  const {decodeBatch} = await import(new URL('cloud.mjs',root))
  const source = readFileSync(new URL('usage.js',root),'utf8')
  const modelUsage = runInNewContext(source+'\nmodelUsage',{})
  return {projectId,decodeBatch,modelUsage}
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Avoid logging Firestore responses or JSON fragments, even on failure.
  let phase = 'loading dashboard'
  try {
    const {projectId,decodeBatch,modelUsage} = await loadDashboard(process.argv[2])
    phase = 'reading guest feed'
    let pages, now
    for (const margin of [15000,120000,900000]) {
      now = Date.now()
      try {
        pages = guestQuery(projectId,now-week+margin)
        break
      } catch (error) {
        if (error.status !== 403 || margin === 900000) throw error
      }
    }
    phase = 'validating aggregate'
    const summary = summarize(pages,now,decodeBatch,modelUsage)
    writeFileSync(process.argv[3],JSON.stringify(summary)+'\n',{mode:0o600})
    console.log('Read '+pages.length+' guest pages')
  } catch (error) {
    const code = Number.isInteger(error?.status) ? ' ('+error.status+')' : ''
    console.error('Orbit failed while '+phase+code+'. Keeping the last published card.')
    process.exitCode = 1
  }
}
