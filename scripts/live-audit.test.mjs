import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawnSync} from 'node:child_process';import {fileURLToPath,pathToFileURL} from 'node:url';
// Offline regression fixtures: no requests to live websites.
const base='https://fixture.invalid/';
const cases=[
['healthy',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[200,'<a href="#ok">x</a><div id="ok"></div>']},0,'Failures (0)'],
['sitemap404',{'sitemap.xml':[404,'']},1,'Sitemap unreachable'],
['empty',{'sitemap.xml':[200,'<urlset/>']},1,'Sitemap contains no page URLs'],
['page404',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[404,'']},1,'returned 404'],
['missing anchor',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[200,'<a href="#absent">x</a>']},1,'no such anchor'],
['off-sitemap dead',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[200,'<a href="/other#x">x</a>'],'other':[404,'']},1,'which returned 404'],
['purchase dead',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[200,'<a href="https://example.gumroad.com/l/demo">x</a>'],'https://example.gumroad.com/l/demo':[404,'']},1,'returned 404'],
['booking rate limit',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[200,'<a href="https://calendly.com/demo">x</a>'],'https://calendly.com/demo':[429,'']},0,'rate-limited'],
['non-strict dead',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[200,'<a href="https://other.invalid/">x</a>'],'https://other.invalid/':[503,'']},0,'Warnings (1)'],
['social skipped',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[200,'<a href="https://instagram.com/demo">x</a>']},0,'Skipped: 1'],
['bad percent escape',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[200,'<a href="#%ZZ">x</a>']},1,'Failures (1)'],
['single quoted anchor',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[200,"<a href='#absent'>x</a>"]},1,'no such anchor'],
['strict domain lookalike',{'sitemap.xml':[200,'<loc>'+base+'</loc>'],'':[200,'<a href="https://other.invalid/gumroad.com">x</a>'],'https://other.invalid/gumroad.com':[404,'']},0,'Warnings (1)'],
];
const path=process.argv[2]??fileURLToPath(new URL('./live-audit.mjs',import.meta.url));const rows=[];
for(const [name,fixtures,rc,expected] of cases){const d=mkdtempSync(join(tmpdir(),'tmg-audit-'));try{const stub='const fixtures='+JSON.stringify(fixtures)+';globalThis.fetch=async (u)=>{const key=u.startsWith('+JSON.stringify(base)+')?u.slice('+base.length+'):u;if(!Object.hasOwn(fixtures,key)){console.error("UNEXPECTED_FETCH:"+u);throw Error("UNEXPECTED_FETCH:"+u)};const [status,body]=fixtures[key];return {status,url:u,text:async()=>body}};';const mock=join(d,'mock.mjs');writeFileSync(mock,stub);const r=spawnSync(process.execPath,['--import',pathToFileURL(mock).href,path],{cwd:d,env:{...process.env,SITE_URL:base,GITHUB_STEP_SUMMARY:''},encoding:'utf8',timeout:5000});let report='';try{report=readFileSync(join(d,'live-audit-report.md'),'utf8')}catch{};rows.push({name,expected_rc:rc,actual_rc:r.status,report:!!report,pass:r.status===rc&&report.includes(expected)&&!r.stderr?.includes('UNEXPECTED_FETCH:'),detail:r.stderr?.slice(0,350)||report.split('\n').filter(x=>x.startsWith('- ')&&x!=='- none').join('; ').slice(0,300)});}finally{rmSync(d,{recursive:true,force:true})}}
console.log(JSON.stringify({total:rows.length,passed:rows.filter(x=>x.pass).length,rows},null,2));process.exitCode=rows.every(x=>x.pass)?0:1;
