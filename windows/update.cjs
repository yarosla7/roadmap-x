const {createHash,createPublicKey,verify}=require('node:crypto');
const {mkdtemp,writeFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const publicKey='KO5gY8SeYa7uU/ofVwAFsDfoGi3zTqA6JG7kNtWktC8=';
const repo='yarosla7/roadmap-x';
const api='https://api.github.com/repos/'+repo+'/releases?per_page=100';
const valid=s=>typeof s==='string'&&/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.test(s);
function candidate(release,installed,arch){
  if(!['arm64','x64'].includes(arch)||!valid(installed)||release?.draft!==false||release.prerelease!==false||!Array.isArray(release.assets))return null;
  const version=release.tag_name?.slice(1);
  if(!valid(version)||release.tag_name!=='v'+version)return null;
  const current=installed.split('.').map(Number);
  if(!(version.split('.').map((x,i)=>Number(x)-current[i]).find(n=>n!==0)>0))return null;
  const name='RM-X-'+version+'-Windows-'+arch+'-Setup.exe';
  const base='https://github.com/'+repo+'/releases/download/v'+version+'/'+name;
  const asset=release.assets.find(a=>a.name===name&&a.browser_download_url===base);
  if(!asset||!Number.isSafeInteger(asset.size)||asset.size<=0||asset.size>300000000||!/^sha256:[a-f0-9]{64}$/.test(asset.digest))return null;
  if(!release.assets.some(a=>a.name===name+'.sig'&&a.size===64&&a.browser_download_url===base+'.sig'))return null;
  return {version,name,url:base,size:asset.size,hash:asset.digest.slice(7)};
}
function signed(a,sig,pub=publicKey){
  const key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(pub,'base64')]),type:'spki',format:'der'});
  return sig.length===64&&verify(null,Buffer.from([repo,'stable',a.version,a.name,a.size,a.hash].join('\n')),key,sig);
}
async function bytes(url,limit){
  const result=await fetch(url,{signal:AbortSignal.timeout(limit>2000000?180000:15000),headers:{'User-Agent':'RM-X-Updater'}});
  if(!result.ok||new URL(result.url).protocol!=='https:')throw Error('GitHub unavailable');
  const chunks=[];let total=0;
  for await(const chunk of result.body){
    total+=chunk.length;if(total>limit)throw Error('Unexpected size');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function check(installed,arch,read=bytes){
  const releases=JSON.parse(await read(api,5000000));
  if(!Array.isArray(releases))throw Error('Invalid release');
  const a=releases.reduce((best,item)=>candidate(item,best?.version||installed,arch)||best,null);
  if(a&&!signed(a,await read(a.url+'.sig',64)))throw Error('Invalid signature');
  return a;
}
function matches(a,data){
  return data.length===a.size&&createHash('sha256').update(data).digest('hex')===a.hash;
}
async function stage(a){
  const data=await bytes(a.url,a.size);
  if(!matches(a,data))throw Error('Invalid package');
  const dir=await mkdtemp(join(tmpdir(),'RM-X-'));
  const file=join(dir,a.name);
  try{
    await writeFile(file,data,{flag:'wx'});
    await writeFile(file+':Zone.Identifier','[ZoneTransfer]\r\nZoneId=3\r\n');
    const powershell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    await promisify(execFile)(powershell,['-NoProfile','-NonInteractive','-Command',
      "if ((Get-AuthenticodeSignature -LiteralPath $env:RMX_PACKAGE).Status -ne 'Valid') {exit 1}"],
      {windowsHide:true,timeout:30000,env:{...process.env,RMX_PACKAGE:file}});
    return file;
  }catch(error){await rm(dir,{recursive:true,force:true});throw error;}
}
module.exports={candidate,signed,matches,check,stage};
