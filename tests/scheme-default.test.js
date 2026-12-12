import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const windows=readFileSync(new URL('../windows/main.cjs',import.meta.url),'utf8');

test('Classic renderer fallback preserves an explicit palette on the web and native shells',()=>{
  const a=app.indexOf('let scheme='),b=app.indexOf('let barMaterial=',a);
  const run=new Function('native','localStorage','document',app.slice(a,b)+'return document.documentElement.dataset.scheme;');
  for(const value of [undefined,null,'broken','vice','classic']){
    const expected=value==='vice'?'vice':'classic';
    assert.equal(run(undefined,{getItem:()=>value},{documentElement:{dataset:{}}}),expected);
    assert.equal(run({scheme:value},{getItem:()=>assert.fail('native uses its own settings')},{documentElement:{dataset:{}}}),expected);
  }
  assert.equal(run(undefined,{getItem:()=>{throw Error('disabled');}},{documentElement:{dataset:{}}}),'classic');
});

test('Windows settings preserve a choice and never write a default when changing appearance',()=>{
  const a=windows.indexOf('const validPreferences ='),b=windows.indexOf('let activeProject',a);
  const c=windows.indexOf('function savePreferences('),d=windows.indexOf('function flushWorkspace(',c);
  let input,written;
  const settings=new Function('readText','atomicWrite','preferencesPath','nativeTheme','appearance',
    windows.slice(a,b)+windows.slice(c,d)+'return { readPreferences, savePreferences };')(
    ()=>JSON.stringify(input),(_path,bytes)=>written=JSON.parse(bytes),'fixture.json',{},()=>{}
  );
  input={appearance:'system'};
  settings.readPreferences();
  settings.savePreferences('appearance','dark');
  assert.equal(written.appearance,'dark');
  assert.equal(Object.hasOwn(written,'scheme'),false);
  settings.savePreferences('scheme','vice');
  input=written;
  settings.readPreferences();
  settings.savePreferences('barMaterial','glass');
  assert.equal(written.scheme,'vice');
  assert.equal(written.barMaterial,'glass');
});
