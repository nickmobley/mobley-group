/** Synthetic tests for the actual browser script in memberships.html.
 * DOM events are modeled without network or customer data.
 * Does not replace rendered browser/screen-reader QA or a real email receipt.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html=readFileSync('memberships.html','utf8');
const script=html.match(/<script>\s*([\s\S]+?)<\/script>/)?.[1];
assert(script,'Membership script missing');
let checks=0;
const ck=(condition,label)=>{assert(condition,label);checks++;console.log('PASS',label)};
class El{
  constructor(){this.value='';this.hidden=false;this.disabled=false;this.required=false;this.textContent='';this.href='';this.options=[];this.events={};this.valid=true;}
  addEventListener(n,f){(this.events[n]??=[]).push(f)}
  emit(n){for(const f of this.events[n]??[])f({preventDefault(){}})}
  replaceChildren(){this.options=[]}
  add(o){this.options.push(o)}
  reportValidity(){return this.valid}
  setCustomValidity(v){this.validationMessage=v}
  scrollIntoView(){}
}
const ids=['membership-form','plan','devices','company','company-field','estimate','application-result','application-body','open-email','copy-email','copy-status','applicant-name','needs','consent'];
const els=Object.fromEntries(ids.map(n=>[n,new El()]));
const el=n=>els[n];
el('plan').value='business';
const business=new El(), home=new El();
business.dataset={plan:'business'};home.dataset={plan:'home'};
let copied='';
vm.runInNewContext(script,{
 document:{getElementById:el,querySelectorAll:()=>[business,home]},
 navigator:{clipboard:{writeText:async x=>{copied=x}}},
 Option:class {constructor(text,value){this.text=text;this.value=value;}}
});
const bill=()=>el('estimate').textContent;
const submit=()=>el('membership-form').emit('submit');
const generated=()=>new URL(el('open-email').href);
ck(bill().includes('$399 / month'),'Base business price');
ck(el('devices').options.length===9,'Eight endpoints plus custom choice');
el('devices').value='8';el('devices').emit('change');
ck(bill().includes('$824 / month'),'Eight endpoint estimate includes five add-ons');
el('devices').value='custom';el('devices').emit('change');
ck(bill().includes('Custom scope'),'Above pilot cap is custom quote');
el('devices').value='4';el('devices').emit('change');
ck(el('company').required&&!el('company').disabled,'Business requires company');
el('applicant-name').value='Synthetic Tester';
el('company').value='Example & Co';
el('needs').value='Printer help? & line break\nEmail support';
el('membership-form').valid=false;submit();
ck(el('application-result').hidden,'Invalid application remains hidden');
el('membership-form').valid=true;submit();
ck(!el('application-result').hidden,'Valid application creates preview');
ck(generated().protocol==='mailto:'&&generated().pathname==='info@themobleygroup.com','Only designated TMG mailbox');
ck(generated().searchParams.get('subject').includes('TMG Business'),'Business subject');
let content=generated().searchParams.get('body');
ck(content.includes('$484 / month'),'Four endpoint rate is $484');
ck(content.includes('Example & Co')&&content.includes('Printer help? & line break\nEmail support'),'URI correctly preserves special characters and line breaks');
ck(content.includes('not enrolling or authorizing a charge'),'No payment authorization language');
await el('copy-email').events.click[0]();
ck(copied===content,'Copy matches visible application');
home.emit('click');
ck(el('application-result').hidden&&el('application-body').textContent==='','Changing plan invalidates stale draft');
ck(el('company').disabled&&!el('company').required&&el('company-field').hidden,'Home excludes company data');
ck(bill().includes('$149 / quarter'),'Quarterly home price');
ck(el('devices').options.length===6,'Five household devices plus custom choice');
el('devices').value='5';el('devices').emit('change');submit();
content=generated().searchParams.get('body');
ck(generated().searchParams.get('subject').includes('TMG Home')&&content.includes('$149 / quarter'),'Home draft matches plan');
ck(!content.includes('Example & Co'),'No business details in home application');
el('membership-form').emit('input');ck(el('application-result').hidden,'Editing invalidates prepared email');
ck(!/\b(?:fetch|XMLHttpRequest|localStorage|sessionStorage)\b/.test(script),'No browser network submission or persistent storage');
ck(html.includes('id="consent" type="checkbox" required'),'Consent uses a native required checkbox');
ck(html.includes('You won\'t be charged for requesting an invitation.'),'Pre-payment invitation notice is explicit');
console.log('PASS: '+checks+' synthetic intake checks; rendered browser QA not asserted.');
