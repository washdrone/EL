import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { createRequire } from 'node:module'

const site = 'https://www.griddrone.se'
const local = 'http://127.0.0.1:39171'
const liveOnly = process.argv.includes('--live')
const config = (await import('../next.config.mjs')).default
const rules = (await config.redirects()).filter(r => !r.has && !r.source.includes(':'))
const get = (url) => fetch(url, {redirect:'manual', signal: AbortSignal.timeout(12000)})
async function audit(origin) {
  const issues = []
  const fail = (path, reason) => issues.push(path + ' ' + reason)
  const map = await get(origin + '/sitemap.xml')
  const urls = [...(await map.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]))
  if (!map.ok || !urls.length || urls.some(u=>u.origin !== site)) throw Error('Sitemap empty or incorrect host')
  if (new Set(urls.map(u=>u.href)).size !== urls.length) fail('/sitemap.xml','duplicates')
  const robots = await (await get(origin + '/robots.txt')).text()
  if (!robots.includes(site + '/sitemap.xml') || /^Disallow:\s*\/\s*$/im.test(robots)) fail('/robots.txt','check sitemap or disallow')
  const work = urls.map(u=>u.pathname)
  const seen = new Set(work)
  let responses = 0
  async function check(path) {
    const res = await get(origin + path)
    const html = await res.text()
    if (res.status !== 200) return fail(path, res.status)
    responses++
    const head = html.split('</head>')[0]
    const canon = head.match(/<link\b[^>]*rel="canonical"[^>]*>/gi) || []
    const href = canon[0]?.match(/href="([^"]+)"/)?.[1]
    if (canon.length !== 1 || !href || new URL(href,site).href !== site+path) fail(path, 'canonical '+href)
    if (/noindex/i.test(res.headers.get('x-robots-tag')||'') || /<meta[^>]*name="(?:robots|googlebot)"[^>]*noindex/i.test(head)) fail(path,'noindex')
    if (!/<title>[^<]+<\/title>/i.test(head)) fail(path,'title')
    if ((html.match(/<h1(?:\s|>)/gi)||[]).length!==1) fail(path,'h1')
    for (const tag of head.match(/<link\b[^>]*hreflang=[^>]+>/ig)||[]) {
      const url = new URL(tag.match(/href="([^"]+)"/)?.[1]||'', site)
      if (url.origin !== site || !seen.has(url.pathname)) fail(path,'language '+url.pathname)
    }
  }
  async function worker() {
    while (work.length) {
      const path=work.shift()
      try { await check(path) } catch (e) { fail(path,e.message) }
      if(origin===site) await wait(120)
    }
  }
  await Promise.all([worker(),worker(),worker()])
  for (const rule of rules) {
    const res = await get(origin + rule.source)
    const dest = new URL(res.headers.get('location') || '/',origin)
    if (![301,308].includes(res.status) || dest.pathname!==rule.destination || !seen.has(dest.pathname)) fail(rule.source,'redirect '+res.status+' '+dest.pathname)
    await res.body?.cancel()
  }
  console.log('SEO-CHECK', origin, JSON.stringify({pages:urls.length,responses,redirects:rules.length,issues:issues.length,examples:issues.slice(0,15)}))
  if (issues.length) process.exitCode = 1
}
if (liveOnly) {
  await audit(site)
} else {
  const cli = createRequire(import.meta.url).resolve('next/dist/bin/next')
  const server = spawn(process.execPath,[cli,'start','-H','127.0.0.1','-p','39171'],{stdio:'inherit'})
  try {
    for(let i=0;i<60;i++){
      try {const response=await get(local+'/robots.txt'); await response.text(); break} catch { await wait(250) }
    }
    await audit(local)
  } finally {server.kill()}
}
