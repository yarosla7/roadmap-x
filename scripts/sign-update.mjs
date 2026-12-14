import {generateKeyPairSync,sign,createPrivateKey,createPublicKey,createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,statSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,basename} from 'node:path';

const dir=join(homedir(),'.config','rmx-release'), file=join(dir,'update-ed25519.pem');
const args=process.argv.slice(2);
if(args[0]==='--init'){
  mkdirSync(dir,{recursive:true,mode:0o700});
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  writeFileSync(file,privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600,flag:'wx'});
  console.log(publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64'));
}else{
  if(!args.length || statSync(file).mode&0o077)throw Error('Provide release assets and restrict key permissions');
  const key=createPrivateKey(readFileSync(file));
  const pub=createPublicKey(key).export({format:'der',type:'spki'}).subarray(-32).toString('base64');
  for(const src of ['windows/update.cjs','native/Update.swift'])
    if(!readFileSync(new URL('../'+src,import.meta.url),'utf8').includes(pub))throw Error('Signing key mismatch');
  const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;
  for(const path of args){
    const name=basename(path);
    if(!['macos-arm64.zip','Windows-x64-Setup.exe','Windows-arm64-Setup.exe'].includes(name.slice(('RM-X-'+version+'-').length))||!name.startsWith('RM-X-'+version+'-'))throw Error('Unexpected artifact');
    const bytes=readFileSync(path),hash=createHash('sha256').update(bytes).digest('hex');
    const message=Buffer.from(['yarosla7/roadmap-x','stable',version,name,bytes.length,hash].join('\n'));
    writeFileSync(path+'.sig',sign(null,message,key),{flag:'wx'});
  }
}
