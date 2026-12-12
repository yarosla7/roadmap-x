import test from 'node:test';
import assert from 'node:assert/strict';
import backdrop from '../windows/backdrop.cjs';

const {supportsAcrylic,applyBackdrop}=backdrop;
const allowed={prefersReducedTransparency:false,shouldUseHighContrastColors:false,inForcedColorsMode:false};

test('Acrylic is available only on supported Windows builds',()=>{
  assert.equal(supportsAcrylic('win32','10.0.22621'),true);
  assert.equal(supportsAcrylic('win32','10.0.26100.1234'),true);
  for(const version of ['10.0.19045','10.0.22000','10.0.22620','unknown']){
    assert.equal(supportsAcrylic('win32',version),false);
  }
  assert.equal(supportsAcrylic('darwin','27.0.0'),false);
});

test('Switch between system Acrylic and the solid background without recreating the window',()=>{
  const calls=[];
  const win={setBackgroundMaterial(value){calls.push(value);},setBackgroundColor(value){calls.push(value);}};
  const first=applyBackdrop(win,allowed,true);
  assert.deepEqual(first,{acrylic:true,color:'#00000000'});
  assert.equal(applyBackdrop(win,allowed,true,first),first);
  const dark=applyBackdrop(win,{...allowed,prefersReducedTransparency:true,shouldUseDarkColors:true},true,first);
  assert.deepEqual(dark,{acrylic:false,color:'#1c2330'});
  assert.deepEqual(calls,['acrylic','#00000000','#1c2330','none']);
  assert.equal(applyBackdrop(win,{...allowed,inForcedColorsMode:true,shouldUseDarkColors:true},true,dark),dark);
  assert.equal(applyBackdrop(win,allowed,true,dark).acrylic,true);
});

test('Solid fallback survives forced colors, missing Windows support and Acrylic failures',()=>{
  const colors=[];
  const win={setBackgroundColor:value=>colors.push(value)};
  assert.equal(applyBackdrop(win,allowed,false).acrylic,false);
  assert.equal(applyBackdrop(win,allowed,true).acrylic,false);
  const failed={...win,setBackgroundMaterial(){throw Error('DWM unavailable');}};
  assert.equal(applyBackdrop(failed,allowed,true).acrylic,false);
  let material;
  assert.equal(applyBackdrop({...win,setBackgroundMaterial:value=>{material=value;}},{...allowed,shouldUseHighContrastColors:true},true).acrylic,false);
  assert.equal(material,'none');
  assert.deepEqual(colors,['#eef0f7','#eef0f7','#eef0f7','#eef0f7']);
});
