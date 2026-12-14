import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {setupUpdates} from '../src/updates.js';
import updater from '../windows/update.cjs';
const file=Buffer.from('test');
const hash=createHash('sha256').update(file).digest('hex');
function fixture(version='0.10.110',arch='x64'){
  const name='RM-X-'+version+'-Windows-'+arch+'-Setup.exe';
  const url='https://github.com/yarosla7/roadmap-x/releases/download/v'+version+'/'+name;
  return {tag_name:'v'+version,draft:false,prerelease:false,assets:[
    {name,size:file.length,browser_download_url:url,digest:'sha256:'+hash},
    {name:name+'.sig',browser_download_url:url+'.sig',size:64},
  ]};
}
test('Only stable, newer and signed builds with fixed platform URLs are eligible',()=>{
  const pick=r=>updater.candidate(r,'0.10.109','x64');
  assert.equal(pick(fixture()).version,'0.10.110');
  for(const r of [fixture('0.10.99'),fixture('0.10.109'),fixture('0.10.111-rc.1'),fixture('0.10.112','arm64'),
    {...fixture(),draft:true},{...fixture(),prerelease:true},{...fixture(),assets:fixture().assets.slice(0,1)}])assert.equal(pick(r),null);
  const tamper=fixture();tamper.assets[0].browser_download_url='https://example.org/package';assert.equal(pick(tamper),null);
});
test('Authenticates version, filename, length, digest and package bytes',()=>{
  const a=updater.candidate(fixture(),'0.10.109','x64');
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const key=publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64');
  const sig=sign(null,Buffer.from(['yarosla7/roadmap-x','stable',a.version,a.name,a.size,a.hash].join('\n')),privateKey);
  assert.ok(updater.signed(a,sig,key));assert.ok(!updater.signed(a,sig));
  for(const prop of ['version','name','size','hash'])assert.ok(!updater.signed({...a,[prop]:'x'},sig,key));
  assert.ok(updater.matches(a,file));assert.ok(!updater.matches(a,Buffer.from('rest')));
});
test('Ignores incompatible Latest, refuses forged metadata on highest compatible stable',async()=>{
  const calls=[];
  await assert.rejects(updater.check('0.10.109','x64',async url=>{
    calls.push(url);return calls.length===1?JSON.stringify([fixture('0.11.0','arm64'),fixture('0.10.111'),fixture()]):Buffer.alloc(64);
  }),/signature/);
  assert.match(calls[1],/v0\.10\.111\//);
});
test('Manual check, offline retry, no automatic install, dirty guard and one click',async()=>{
  const slot=manual=>({hasAttribute:()=>manual,querySelector(){return this.button},button:{}});
  const top=slot(false),settings=slot(true);
  let onClick,dirty=true,installs=0,n=0;
  const root={querySelectorAll:()=>[top,settings],addEventListener:(name,fn)=>onClick=fn};
  const click=s=>onClick({target:{closest:()=>s},stopPropagation(){},preventDefault(){}});
  const ui=setupUpdates({checkUpdate:async()=>{if(!n++)throw Error();return '0.10.110'},installUpdate:async()=>{installs++;return 'cancelled'}},root,()=>dirty,()=>{});
  await ui.check();assert.equal(top.hidden,true);assert.match(settings.button.textContent,/повторить/);
  click(settings);await Promise.resolve();assert.equal(top.hidden,false);assert.equal(top.button.textContent,'Обновить');
  click(top);assert.equal(installs,0);dirty=false;click(top);click(top);assert.equal(installs,1);
});
