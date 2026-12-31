'use strict';
const copyConfig = value=>JSON.parse(JSON.stringify(value));
const SETTINGS_SCHEMA = [
  ['general',[
    ['media.maxBoxes','maxBoxes','number',1,100,1],
    ['layout.gap','gap','number',0,40,1],
    ['appearance.theme','theme','select',['system','dark','light']],
    ['appearance.language','language','select',['system','es','en']]
  ]],
  ['media',[
    ['media.defaultFit','fit','select',['cover','contain','fill']],
    ['media.videoDefaults.volume','defaultVolume','percent',0,100,1],
    ['media.videoDefaults.autoplay','autoplay','bool'],
    ['media.videoDefaults.muted','muted','bool'],
    ['media.videoDefaults.loop','loop','bool'],
    ['media.loopMinSeconds','loopMinSeconds','number',0.1,60,0.1]
  ]],
  ['zoom',[
    ['media.zoom.initial','zoomInitial','percent',10,1000,1],
    ['media.zoom.min','zoomMin','percent',10,1000,1],
    ['media.zoom.max','zoomMax','percent',10,1000,1],
    ['media.zoom.step','zoomStep','percent',1,100,1]
  ]],
  ['layout',[
    ['layout.initialWeight','weightInitial','number',0.1,100,0.1],
    ['layout.minWeight','weightMin','number',0.1,100,0.1],
    ['layout.groupingEnabled','groupingEnabled','bool'],
    ['layout.groupingDelaySeconds','groupingDelaySeconds','number',0.5,10,0.5]
  ]],
  ['drawing',[
    ['drawing.initialTool','initialTool','select',['line','arrow','circle','freehand','select']],
    ['drawing.initialColor','initialColor','color'],
    ['drawing.colors','palette','colors'],
    ['drawing.thickness.initial','thicknessInitial','number',1,100,1],
    ['drawing.thickness.min','thicknessMin','number',1,100,1],
    ['drawing.thickness.max','thicknessMax','number',1,100,1],
    ['drawing.thickness.step','thicknessStep','number',1,100,1]
  ]],
  ['files',[
    ['media.imageExtensions','imageExtensions','extensions'],
    ['media.videoExtensions','videoExtensions','extensions']
  ]],
  ['shortcuts',[
    ['shortcuts.settingsKey','settingsKey','key']
  ]]
];
const Prefs = {
  get(obj,path){return path.split('.').reduce((v,k)=>v?.[k],obj);},
  set(obj,path,value){const keys=path.split('.');const last=keys.pop();keys.reduce((v,k)=>v[k],obj)[last]=value;},
  defaults(){return copyConfig(window.FACTORY_CONFIG);},
  validate(raw) {
    const value=this.defaults(),errors=[];
    for(const [,fields] of SETTINGS_SCHEMA)for(const [path,label,type,a,b,step] of fields){
      let v=this.get(raw,path);
      let valid=true;
      if(type==='number'||type==='percent'){
        const factor=type==='percent'?100:1;
        const n=typeof v==='number'?v*factor:NaN;
        valid=Number.isFinite(n)&&n>=a-1e-8&&n<=b+1e-8&&Math.abs((n-a)/step-Math.round((n-a)/step))<1e-6;
      } else if(type==='bool')valid=typeof v==='boolean';
      else if(type==='select')valid=a.includes(v);
      else if(type==='color')valid=typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
      else if(type==='colors'||type==='extensions'){
        valid=Array.isArray(v)&&v.length<=100&&(type==='extensions'||v.length>0)&&v.every(x=>typeof x==='string'&&(type==='colors'?/^#[0-9a-f]{6}$/i.test(x):/^[a-z0-9]{1,16}$/i.test(x)));
        if(valid)v=[...new Set(v.map(x=>x.toLowerCase()))];
      } else if(type==='key'){
        valid=typeof v==='string'&&/^[a-z]$/i.test(v);
        if(valid)v=v.toUpperCase();
      }
      if(!valid)errors.push(label);else this.set(value,path,v);
    }
    const z=value.media.zoom,d=value.drawing.thickness;
    if(z.min>z.initial||z.initial>z.max)errors.push('zoomOrder');
    if(d.min>d.initial||d.initial>d.max)errors.push('thicknessOrder');
    if(value.layout.initialWeight<value.layout.minWeight)errors.push('weightOrder');
    if(value.media.imageExtensions.some(x=>value.media.videoExtensions.includes(x)))errors.push('extensionOverlap');
    return {ok:errors.length===0,value,errors:[...new Set(errors)]};
  },
  load(){
    try{
      const raw=localStorage.getItem('matchplayer.preferences.v1');
      if(raw){
        const stored=JSON.parse(raw);
        // Migrate v5 preferences without discarding the rest of the user's settings.
        if(stored?.media&&stored.media.loopMinSeconds===undefined)
          stored.media.loopMinSeconds=window.FACTORY_CONFIG.media.loopMinSeconds;
        if(stored?.layout){
          for(const key of ['groupingEnabled','groupingDelaySeconds'])
            if(stored.layout[key]===undefined)stored.layout[key]=window.FACTORY_CONFIG.layout[key];
        }
        const result=this.validate(stored);if(result.ok)return result.value;
      }
    }catch{}
    return this.defaults();
  },
  save(value){
    try{localStorage.setItem('matchplayer.preferences.v1',JSON.stringify(value));return true;}catch{return false;}
  }
};
