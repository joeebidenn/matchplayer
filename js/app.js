'use strict';
class MediaBoxManager {
  constructor(container, empty, config) {
    this.container = container;
    this.empty = empty;
    this.config = config;
    this.boxes = [];
    this.nextId = 1;
    this.drawingTarget = null;
    this.layout = new LayoutManager(container,config.layout,(id,i)=>this.move(id,i));
    this.refresh();
  }
  addFiles(files) {
    this.layout.cancel?.();
    this.layout.cancelResize?.();
    let count=0;
    for(const file of files) {
      if(this.boxes.length >= this.config.media.maxBoxes) break;
      if(!MediaViewerFactory.typeFor(file,this.config.media)) continue;
      const box = new MediaBox('media-'+this.nextId++,file,copyConfig(this.config.media),this.config.layout,copyConfig(this.config.drawing),{
        remove:id=>this.remove(id),
        targetDrawing:id=>{this.drawingTarget=id;},
        changeWeight:(id,delta)=>this.changeWeight(id,delta),
        startMove:(id,event)=>this.layout.start(id,event),
        moveBy:(id,delta)=>this.move(id,this.boxes.findIndex(b=>b.id===id)+delta)
      });
      this.boxes.push(box);
      box.mount(this.container);
      count++;
    }
    this.refresh();
    return count;
  }
  remove(id) {
    this.layout.cancel?.();
    this.layout.cancelResize?.();
    const i = this.boxes.findIndex(b=>b.id===id);
    if(i<0) return;
    const [box] = this.boxes.splice(i,1);
    if(this.drawingTarget===id)this.drawingTarget=null;
    box.destroy();
    this.refresh();
  }
  move(id,target) {
    this.layout.cancelResize?.();
    const i=this.boxes.findIndex(b=>b.id===id);
    if(i<0 || target<0 || target>=this.boxes.length || target===i) return;
    const [box]=this.boxes.splice(i,1);
    this.boxes.splice(target,0,box);
    this.refresh();
  }
  changeWeight(id,delta) {
    this.layout.cancel?.();
    this.layout.cancelResize?.();
    const box=this.boxes.find(b=>b.id===id);
    if(!box) return;
    const cfg=this.config.layout;
    const next=WeightMath.adjust(box.weight,delta,cfg);
    if(next===box.weight) return;
    box.weight=next;
    box.updateWeight();
    this.refresh();
  }
  undoDrawing() {
    const box=this.boxes.find(b=>b.id===this.drawingTarget);
    if(!box?.drawing.active)return false;
    box.drawing.undo();
    return true;
  }
  refresh() {
    this.layout.update(this.boxes);
    this.empty.hidden = this.boxes.length!==0;
    I18n.bind(document.getElementById('status'),'text','count',{count:this.boxes.length,max:this.config.media.maxBoxes});
  }
}
class FileDropHandler {
  constructor(root,overlay,onFiles) {
    this.depth=0;
    const isFiles=e=>Array.from(e.dataTransfer?.types || []).includes('Files');
    const reset=()=>{this.depth=0; root.classList.remove('file-drag');};
    window.addEventListener('dragenter',e=>{
      if(!isFiles(e))return;
      e.preventDefault(); this.depth++; root.classList.add('file-drag');
    });
    window.addEventListener('dragover',e=>{
      if(!isFiles(e))return;
      e.preventDefault(); e.dataTransfer.dropEffect='copy';
    });
    window.addEventListener('dragleave',e=>{
      if(!isFiles(e))return;
      this.depth=Math.max(0,this.depth-1);
      if(this.depth===0)reset();
    });
    window.addEventListener('drop',e=>{
      if(!isFiles(e))return;
      e.preventDefault(); reset(); onFiles(Array.from(e.dataTransfer.files));
    });
    window.addEventListener('blur',reset);
  }
}
APP_CONFIG=Prefs.load();
I18n.apply(APP_CONFIG.appearance.language);Theme.apply(APP_CONFIG.appearance.theme);
const root = document.getElementById('workspace');
const manager = new MediaBoxManager(document.getElementById('layout'),document.getElementById('empty'),APP_CONFIG);
new FileDropHandler(root,document.getElementById('drop-overlay'), files=>manager.addFiles(files));
const picker=document.getElementById('files');

document.getElementById('browse').addEventListener('click',()=>picker.click());
picker.addEventListener('change',()=>{manager.addFiles(Array.from(picker.files));picker.value='';});
const settingsLink=document.getElementById('settings-link');
const notice=document.getElementById('settings-notice');
function updateInitial(){
  picker.accept=[...APP_CONFIG.media.imageExtensions,...APP_CONFIG.media.videoExtensions].map(ext=>'.'+ext).join(',');
  I18n.bind(document.getElementById('limit'),'text','limit',{max:APP_CONFIG.media.maxBoxes});
  I18n.bind(settingsLink,'text','shortcutHint',{key:APP_CONFIG.shortcuts.settingsKey});
}
function applySettings(next){
  // Keep manager/layout references valid, but replace defaults for future items.
  Object.assign(APP_CONFIG.media,next.media);
  Object.assign(APP_CONFIG.layout,next.layout);
  Object.assign(APP_CONFIG.drawing,next.drawing);
  Object.assign(APP_CONFIG.appearance,next.appearance);
  Object.assign(APP_CONFIG.shortcuts,next.shortcuts);
  manager.container.style.setProperty('--media-gap',APP_CONFIG.layout.gap+'px');
  for(const box of manager.boxes){
    // New zoom rules take effect at the next operation, without changing the current zoom.
    box.panZoom.geometry.config=copyConfig(APP_CONFIG.media.zoom);
    box.updateWeight();
  }
  manager.layout.separators.forEach((_,i)=>manager.layout.updateAria(i));
  updateInitial();I18n.apply(APP_CONFIG.appearance.language);Theme.apply(APP_CONFIG.appearance.theme);
  I18n.bind(document.getElementById('status'),'text','count',{count:manager.boxes.length,max:APP_CONFIG.media.maxBoxes});
}
const settingsBridge=new SettingsBridge(()=>APP_CONFIG,applySettings,()=>{
  I18n.bind(notice,'text','popupBlocked');notice.hidden=false;
});
function openSettings(){notice.hidden=true;settingsBridge.open();}
settingsLink.addEventListener('click',openSettings);
updateInitial();
document.getElementById('app-version').textContent='v'+APP_VERSION;
document.getElementById('contact-link').href = APP_CONTACT_URL;
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>Theme.apply(APP_CONFIG.appearance.theme));
window.addEventListener('languagechange',()=>I18n.apply(APP_CONFIG.appearance.language));
document.addEventListener('keydown',e=>{
  if(e.ctrlKey&&e.altKey&&!e.shiftKey&&!e.metaKey&&e.key.toUpperCase()===APP_CONFIG.shortcuts.settingsKey){e.preventDefault();if(!e.repeat)openSettings();return;}
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='z') {
    const t=e.target;
    if(t?.isContentEditable||t?.tagName==='TEXTAREA'||(t?.tagName==='INPUT'&&['text','search','url','email','password','number'].includes(t.type)))return;
    if(manager.undoDrawing())e.preventDefault();
  }
  if((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase()==='o') { e.preventDefault(); picker.click(); }
});
document.addEventListener('pointerdown',e=>{
  for(const box of manager.boxes) if(!box.root.contains(e.target)) box.root.classList.remove('touch-active');
});
if('serviceWorker' in navigator && ['http:','https:'].includes(location.protocol)) {
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(console.warn);
}
