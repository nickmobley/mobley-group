#!/usr/bin/env node
/** Read-only audit of the LIVE site. Fetches every sitemap URL, checks status,
 *  same-site anchors and outbound links (purchase, booking, social), and
 *  writes live-audit-report.md. It changes nothing and sends nothing. */
import {writeFileSync} from 'node:fs';
const base=process.env.SITE_URL||'https://themobleygroup.com/';
const UA='Mozilla/5.0 (compatible; TMG-site-audit/1.0)';
const get=async(u,method='GET')=>{const t0=Date.now();try{const r=await fetch(u,{method,redirect:'follow',headers:{'user-agent':UA},signal:AbortSignal.timeout(20000)});const body=method==='GET'?await r.text():'';return{status:r.status,final:r.url,ms:Date.now()-t0,body}}catch(e){return{status:0,error:String(e.cause?.code||e.message),ms:Date.now()-t0,body:''}}};
const fails=[],warns=[],rows=[];
const sm=await get(new URL('sitemap.xml',base).href);
if(sm.status!==200)fails.push(`Sitemap unreachable: ${sm.status||sm.error}`);
const urls=sm.status===200?[...sm.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1].trim()).filter(Boolean):[];
if(sm.status===200&&!urls.length)fails.push('Sitemap contains no page URLs');
const pages={},outbound=new Map(),anchors=[];
for(const u of urls){
  const r=await get(u);pages[u]=r;rows.push(`| ${u.replace(base,'/')} | ${r.status} | ${r.ms} ms |`);
  if(r.status!==200){fails.push(`${u} returned ${r.status||r.error}`);continue}
  if(r.ms>3000)warns.push(`${u} took ${r.ms} ms`);
  for(const m of r.body.matchAll(/\s+href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)){
    const h=(m[1]??m[2]).replaceAll('&amp;','&');if(/^(mailto:|tel:|javascript:|data:)/i.test(h)||h.includes('${'))continue;
    let a;try{a=new URL(h,u)}catch{continue}
    if(a.origin===new URL(base).origin){if(a.hash){try{anchors.push({from:u,to:a.origin+a.pathname,frag:decodeURIComponent(a.hash.slice(1))})}catch{fails.push(`${u} links to ${a.href}, which has a malformed anchor escape`)}}}
    else{a.hash='';a.search='';const k=a.href;if(!outbound.has(k))outbound.set(k,new Set());outbound.get(k).add(u.replace(base,'/'))}
  }
}
const idCache={},deadTargets=new Set();
for(const {from,to,frag} of anchors){
  const key=to;
  if(!(key in idCache)){
    const known=pages[key]||pages[key.replace(/index\.html$/,'')];
    const r=known||await get(key);
    idCache[key]=r.status===200?new Set([...r.body.matchAll(/\s+id\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map(m=>m[1]??m[2])):null;
    // A sitemap page that failed is already reported above; an off-sitemap target is not, so report it here.
    if(!idCache[key]&&!known&&!deadTargets.has(key)){deadTargets.add(key);fails.push(`${from} links to ${to}, which returned ${r.status||r.error}`)}
  }
  if(idCache[key]&&!idCache[key].has(frag))fails.push(`${from} links to ${to}#${frag}, which has no such anchor`);
}
// Outbound: purchase and booking links must work. Social sites often block bots, so they only warn.
const belongs=(url,domains)=>{const host=new URL(url).hostname.toLowerCase().replace(/\.$/,'');return domains.some(d=>host===d||host.endsWith('.'+d))};
const strict=url=>belongs(url,['gumroad.com','calendly.com']);
const skip=url=>belongs(url,['threads.com','instagram.com','snapchat.com','linkedin.com']);
let attempted=0,skipped=0;
for(const [u,from] of outbound){
  if(skip(u)){skipped++;continue}
  attempted++;
  const r=await get(u);
  const where=[...from].slice(0,3).join(', ');
  if(r.status>=200&&r.status<400)continue;
  if(r.status===429){warns.push(`${u} rate-limited the check (429)`);continue}
  (strict(u)?fails:warns).push(`${u} returned ${r.status||r.error} (linked from ${where})`);
}
const stamp=new Date().toISOString();
const md=[`# Live site audit, ${stamp}`,'',`Site: ${base}`,`Pages in sitemap: ${urls.length} · Outbound links discovered: ${outbound.size} · Attempted: ${attempted} · Skipped: ${skipped}`,'',
 `## Failures (${fails.length})`,...(fails.length?fails.map(f=>'- '+f):['- none']),'',`## Warnings (${warns.length})`,...(warns.length?warns.map(w=>'- '+w):['- none']),'',
 '## Pages','| Page | Status | Time |','|---|---|---|',...rows,'','Read-only: this audit changed nothing on the site.'].join('\n');
writeFileSync('live-audit-report.md',md);
if(process.env.GITHUB_STEP_SUMMARY)writeFileSync(process.env.GITHUB_STEP_SUMMARY,md);
console.log(md);
if(fails.length)process.exitCode=1;
