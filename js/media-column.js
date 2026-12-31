'use strict';

// A column owns width and membership. Its measurement cell is independent of
// its MediaBoxes, which stay in the same grid parent to preserve native playback.
class MediaColumn {
  constructor(id,weight,container){
    this.id=id;this.weight=weight;this.boxes=[];
    this.root=document.createElement('div');
    this.root.className='media-column';
    this.root.setAttribute('aria-hidden','true');
    container.append(this.root);
  }
  get label(){return this.boxes.map(b=>b.file.name).join(' / ');}
  updateWeight(){
    for(const box of this.boxes){
      box.weight=this.weight;
      box.updateWeight();
      box.columnHandle.hidden=this.boxes.length!==2;
    }
  }
  destroy(){this.root.remove();}
}

// The same dwell and insertion geometry is used by OS files and internal moves.
// The overlay never receives pointer events: pointer capture and native drops
// keep their original target.
class ColumnDropGuide {
  constructor(container,getColumns,config){
    this.container=container;this.getColumns=getColumns;this.config=config;
    this.candidate=null;this.timer=null;this.armed=false;this.point=null;
    this.root=document.createElement('div');this.root.className='column-drop-guide';this.root.hidden=true;
    this.top=document.createElement('div');this.top.className='column-drop-zone';
    this.center=document.createElement('div');this.center.className='column-drop-zone';
    this.bottom=document.createElement('div');this.bottom.className='column-drop-zone';
    this.root.append(this.top,this.center,this.bottom);container.append(this.root);
  }
  hit(x,y){
    for(const column of this.getColumns()){
      const rect=column.root.getBoundingClientRect();
      if(x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom&&rect.width>0&&rect.height>0){
        const edge=Math.min(24,rect.width*.18);
        return {column,rect,inner:x>=rect.left+edge&&x<=rect.right-edge};
      }
    }
    return null;
  }
  insertionIndex(x){
    return this.getColumns().filter(c=>{
      const r=c.root.getBoundingClientRect();return x>=r.left+r.width/2;
    }).length;
  }
  position(rect){
    const r=this.container.getBoundingClientRect();
    Object.assign(this.root.style,{left:(rect.left-r.left)+'px',top:(rect.top-r.top)+'px',width:rect.width+'px',height:rect.height+'px'});
    this.root.hidden=false;
  }
  clear(){
    clearTimeout(this.timer);this.timer=null;this.candidate=null;this.armed=false;this.point=null;
    this.root.hidden=true;this.container.classList.remove('group-targeting');
  }
  update(x,y,{exclude=null,allow=true}={}){
    const hit=this.hit(x,y);
    const candidate=allow&&this.config.groupingEnabled&&hit?.inner&&hit.column!==exclude&&hit.column.boxes.length===1?hit.column:null;
    if(candidate!==this.candidate){
      this.clear();this.candidate=candidate;
      if(candidate){
        this.timer=setTimeout(()=>{
          this.timer=null;
          if(this.candidate!==candidate||!this.point||!this.config.groupingEnabled||candidate.boxes.length!==1)return;
          this.armed=true;this.paintGroup();
        },this.config.groupingDelaySeconds*1000);
      }
    }
    this.point={x,y};
    if(!candidate){this.root.hidden=true;return null;}
    this.paintGroup();
    if(!this.armed)return null;
    const f=(y-hit.rect.top)/hit.rect.height;
    return f<.36?{column:candidate,side:'top'}:f>.64?{column:candidate,side:'bottom'}:null;
  }
  paintGroup(){
    if(!this.candidate||!this.point)return;
    const r=this.candidate.root.getBoundingClientRect();this.position(r);
    this.container.classList.add('group-targeting');
    this.root.dataset.mode=this.armed?'group':'wait';
    this.top.textContent=I18n.t('groupAbove');
    this.center.textContent=I18n.t(this.armed?'independentColumn':'groupWait',{seconds:this.config.groupingDelaySeconds});
    this.bottom.textContent=I18n.t('groupBelow');
    const f=(this.point.y-r.top)/Math.max(1,r.height);
    this.root.dataset.selected=f<.36?'top':f>.64?'bottom':'center';
  }
  showInsertion(x){
    const cols=this.getColumns();if(!cols.length)return;
    const i=this.insertionIndex(x),r=this.container.getBoundingClientRect();
    const left=i?cols[i-1].root.getBoundingClientRect().right:r.left;
    const right=i<cols.length?cols[i].root.getBoundingClientRect().left:r.right;
    const line=Math.max(r.left+2,Math.min(r.right-2,(left+right)/2));
    this.position({left:line-2,top:r.top,width:4,height:r.height});
    this.root.dataset.mode='insert';
  }
  showSwap(column,index){
    const r=column.boxes[index].root.getBoundingClientRect();this.position(r);
    this.root.dataset.mode='swap';this.center.textContent=I18n.t('swapVertical');
  }
}
