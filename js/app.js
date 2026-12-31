'use strict';
class MediaBoxManager {
  constructor(container,empty,config){
    this.container=container;this.empty=empty;this.config=config;
    this.boxes=[];this.columns=[];this.nextId=1;this.nextColumnId=1;this.drawingTarget=null;
    this.layout=new LayoutManager(container,config.layout,(id,intent,whole)=>this.move(id,intent,whole));
    this.refresh();
  }
  columnFor(id){return this.columns.find(c=>c.boxes.some(b=>b.id===id));}
  newColumn(weight=this.config.layout.initialWeight){
    return new MediaColumn('column-'+this.nextColumnId++,weight,this.container);
  }
  cancelGestures(){
    this.layout.cancel?.();this.layout.cancelResize?.();this.layout.guide.clear();
  }
  addFiles(files,group=null){
    this.cancelGestures();
    let count=0;
    // Multiple files always get independent columns, including when some
    // extensions prove unsupported. A group must still be eligible at drop.
    const receiver=files.length===1&&this.config.layout.groupingEnabled&&
      group&&this.columns.includes(group.column)&&group.column.boxes.length===1?group:null;
    for(const file of files){
      if(this.boxes.length>=this.config.media.maxBoxes)break;
      if(!MediaViewerFactory.typeFor(file,this.config.media))continue;
      const box=new MediaBox('media-'+this.nextId++,file,copyConfig(this.config.media),this.config.layout,copyConfig(this.config.drawing),{
        remove:id=>this.remove(id),
        targetDrawing:id=>{this.drawingTarget=id;},
        changeWeight:(id,delta)=>this.changeWeight(id,delta),
        startMove:(id,event,whole)=>this.layout.start(this.boxes.find(b=>b.id===id),event,whole),
        moveBy:(id,delta,whole)=>this.moveBy(id,delta,whole),
        swapBy:(id,delta)=>this.swapBy(id,delta)
      });
      this.boxes.push(box);
      const column=receiver?receiver.column:this.newColumn();
      if(!receiver)this.columns.push(column);
      if(receiver?.side==='top')column.boxes.unshift(box);else column.boxes.push(box);
      box.mount(this.container);
      count++;
    }
    this.refresh();return count;
  }
  dropEmptyColumn(column){
    if(column.boxes.length)return;
    const i=this.columns.indexOf(column);
    if(i>=0)this.columns.splice(i,1);
    column.destroy();
  }
  remove(id){
    this.cancelGestures();
    const i=this.boxes.findIndex(b=>b.id===id);
    if(i<0)return;
    const [box]=this.boxes.splice(i,1),column=this.columnFor(id);
    if(column){column.boxes.splice(column.boxes.indexOf(box),1);this.dropEmptyColumn(column);}
    if(this.drawingTarget===id)this.drawingTarget=null;
    box.destroy();this.refresh();
  }
  move(id,intent,whole=false){
    this.cancelGestures();
    const source=this.columnFor(id),box=this.boxes.find(b=>b.id===id);
    if(!source||!box||!intent)return;
    const sourceIndex=this.columns.indexOf(source);
    if(intent.type==='group'){
      const target=intent.column;
      if(whole||!this.config.layout.groupingEnabled||!this.columns.includes(target)||target===source||target.boxes.length!==1)return;
      source.boxes.splice(source.boxes.indexOf(box),1);
      if(intent.side==='top')target.boxes.unshift(box);else target.boxes.push(box);
      this.dropEmptyColumn(source);
    }else if(intent.type==='swap'){
      if(whole||source.boxes.length!==2||![0,1].includes(intent.index)||source.boxes[intent.index]===box)return;
      source.boxes.reverse();
    }else if(intent.type==='insert'){
      let i=Math.max(0,Math.min(this.columns.length,intent.index));
      if(!Number.isInteger(i))return;
      if(whole||source.boxes.length===1){
        // Insertion indices refer to the order before removing the source.
        if(i>sourceIndex)i--;
        if(i===sourceIndex)return;
        this.columns.splice(sourceIndex,1);this.columns.splice(i,0,source);
      }else{
        source.boxes.splice(source.boxes.indexOf(box),1);
        const column=this.newColumn();column.boxes.push(box);
        this.columns.splice(i,0,column);
      }
    }else return;
    this.refresh();
  }
  moveBy(id,delta,whole=false){
    const source=this.columnFor(id);if(!source)return;
    const i=this.columns.indexOf(source);
    const split=source.boxes.length===2&&!whole;
    this.move(id,{type:'insert',index:delta<0?(split?i:i-1):(split?i+1:i+2)},whole);
  }
  swapBy(id,delta){
    const source=this.columnFor(id);if(!source||source.boxes.length!==2)return;
    const i=source.boxes.findIndex(b=>b.id===id);
    this.move(id,{type:'swap',index:i+delta});
  }
  changeWeight(id,delta){
    this.cancelGestures();
    const column=this.columnFor(id);if(!column)return;
    const next=WeightMath.adjust(column.weight,delta,this.config.layout);
    if(next===column.weight)return;
    column.weight=next;this.refresh();
  }
  undoDrawing(){
    const box=this.boxes.find(b=>b.id===this.drawingTarget);
    if(!box?.drawing.active)return false;
    box.drawing.undo();return true;
  }
  refresh(){
    this.layout.update(this.columns);
    this.empty.hidden=this.boxes.length!==0;
    I18n.bind(document.getElementById('status'),'text','count',{count:this.boxes.length,max:this.config.media.maxBoxes});
  }
}
class FileDropHandler {
  constructor(root,manager){
    this.depth=0;
    const guide=manager.layout.guide;
    const isFiles=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
    const reset=()=>{this.depth=0;root.classList.remove('file-drag');guide.clear();};
    const mayGroup=e=>{
      const items=Array.from(e.dataTransfer?.items||[]).filter(item=>item.kind==='file');
      return items.length<=1&&manager.boxes.length<manager.config.media.maxBoxes;
    };
    window.addEventListener('dragenter',e=>{
      if(!isFiles(e))return;
      e.preventDefault();this.depth++;root.classList.add('file-drag');
    });
    window.addEventListener('dragover',e=>{
      if(!isFiles(e))return;
      e.preventDefault();e.dataTransfer.dropEffect='copy';
      root.classList.add('file-drag');
      guide.update(e.clientX,e.clientY,{allow:mayGroup(e)});
    });
    window.addEventListener('dragleave',e=>{
      if(!isFiles(e))return;
      this.depth=Math.max(0,this.depth-1);
      if(this.depth===0||(!e.relatedTarget&&(e.clientX<=0||e.clientY<=0||e.clientX>=innerWidth||e.clientY>=innerHeight)))reset();
    });
    window.addEventListener('drop',e=>{
      if(!isFiles(e))return;
      e.preventDefault();
      const files=Array.from(e.dataTransfer.files);
      const target=guide.update(e.clientX,e.clientY,{allow:files.length===1&&mayGroup(e)});
      reset();manager.addFiles(files,target);
    });
    window.addEventListener('blur',reset);
    window.addEventListener('dragend',reset);
    document.addEventListener('keydown',e=>{if(e.key==='Escape')reset();});
  }
}
APP_CONFIG=Prefs.load();
I18n.apply(APP_CONFIG.appearance.language);Theme.apply(APP_CONFIG.appearance.theme);
const root = document.getElementById('workspace');
const manager = new MediaBoxManager(document.getElementById('layout'),document.getElementById('empty'),APP_CONFIG);
new FileDropHandler(root,manager);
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
  manager.cancelGestures();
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
