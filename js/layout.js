'use strict';

// All weights are expressed to one decimal, calculated via integer tenths.
class WeightMath {
  static units(weight){return Math.round(weight*10);}
  static adjust(weight,delta,config) {
    const units=this.units(weight);
    if(delta<0&&units<=this.units(config.minWeight))return weight;
    // Decimal values come from manual splitter adjustments. Buttons jump
    // strictly to the next integer in their direction, except at the minimum.
    const integer=delta>0 ? Math.floor(units/10)+1 : Math.ceil(units/10)-1;
    const next=Math.max(this.units(config.minWeight),integer*10);
    return Number.isSafeInteger(next)?next/10:weight;
  }
  // Reduce all donors proportionally to their original weights, with floors.
  // Integer tenths and largest remainders keep the total exactly conserved.
  static distribute(weights,amount,minimum) {
    const floors=weights.map(w=>Math.min(w,minimum));
    const target=weights.reduce((a,b)=>a+b,0)-amount;
    const ideal=new Array(weights.length).fill(0);
    let free=weights.map((_,i)=>i),remaining=target;
    while(free.length) {
      const sum=free.reduce((a,i)=>a+weights[i],0);
      const saturated=free.filter(i=>remaining*weights[i]/sum<floors[i]);
      if(!saturated.length){
        for(const i of free)ideal[i]=remaining*weights[i]/sum;
        break;
      }
      for(const i of saturated){ideal[i]=floors[i];remaining-=floors[i];}
      free=free.filter(i=>!saturated.includes(i));
    }
    const result=ideal.map(x=>Math.floor(x+1e-9));
    let rest=target-result.reduce((a,b)=>a+b,0);
    const order=ideal.map((x,i)=>({i,f:x-result[i]})).sort((a,b)=>b.f-a.f||a.i-b.i);
    for(const {i} of order)if(rest>0&&result[i]<weights[i]){result[i]++;rest--;}
    return result;
  }
  static capacity(weights,minimum) {
    return weights.reduce((sum,w)=>sum+Math.max(0,w-minimum),0);
  }
  static resize(weights,index,deltaUnits,minWeight){
    const units=weights.map(w=>this.units(w)),minimum=this.units(minWeight);
    if(!deltaUnits||index<0||index>=units.length-1)return [...weights];
    const right=deltaUnits>0;
    const start=right?index+1:0,end=right?units.length:index+1;
    const donors=units.slice(start,end);
    const amount=Math.min(Math.abs(Math.round(deltaUnits)),this.capacity(donors,minimum));
    if(!amount)return [...weights];
    const resized=this.distribute(donors,amount,minimum);
    for(let i=start;i<end;i++)units[i]=resized[i-start];
    units[right?index:index+1]+=amount;
    return units.map(w=>w/10);
  }
  static split(left,right,deltaPx,availablePx,minWeight) {
    if(availablePx<=0)return [left,right];
    return this.resize([left,right],0,Math.round(deltaPx/availablePx*(this.units(left)+this.units(right))),minWeight);
  }

}

class LayoutManager {
  constructor(container, config, onMove) {
    this.container = container;
    this.config=config;
    this.onMove = onMove;
    this.container.style.gap = '0px';
    this.container.style.setProperty('--media-gap',config.gap+'px');
    this.drag = null;
    this.resizeDrag=null;
    this.separators=[];
    this.boxes=[]; // logical columns, not individual players
    this.guide=new ColumnDropGuide(container,()=>this.boxes,config);
  }
  update(boxes) {
    this.boxes = boxes;
    this.setTracks();
    boxes.forEach((column,i)=>{
      const track=String(i*2+1);
      column.root.style.gridColumn=track;
      column.root.style.gridRow='1 / 4';
      column.boxes.forEach((box,j)=>{
        // Keep every media element attached to the same DOM parent for its
        // entire lifetime. Grouping changes grid coordinates, not nodes.
        box.root.style.gridColumn=track;
        box.root.style.gridRow=column.boxes.length===1?'1 / 4':String(j*2+1);
        box.root.dataset.column=column.id;
        box.root.dataset.grouped=String(column.boxes.length===2);
      });
      column.updateWeight();
    });
    const count=Math.max(0,boxes.length-1);
    while(this.separators.length>count)this.separators.pop().remove();
    while(this.separators.length<count) {
      const index=this.separators.length;
      const sep=document.createElement('div');
      sep.className='media-separator';
      sep.setAttribute('role','separator');
      sep.setAttribute('aria-orientation','vertical');
      sep.tabIndex=0;
      I18n.bind(sep,'title','separator');
      sep.addEventListener('pointerdown',e=>this.startResize(index,e));
      sep.addEventListener('keydown',e=>{
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
          e.preventDefault();
          this.keyboardResize(index,e.key==='ArrowRight'?1:-1);
        }
      });
      this.separators.push(sep);this.container.append(sep);
    }
    this.separators.forEach((s,i)=>{s.style.gridColumn=String(i*2+2);s.style.gridRow="1 / 4";this.updateAria(i);});
  }
  setTracks(){
    const tracks=this.boxes.map(c=>'minmax(0,'+WeightMath.units(c.weight)+'fr)').join(' var(--media-gap) ');
    this.container.style.gridTemplateColumns=tracks||'minmax(0,1fr)';
  }
  updateAria(i) {
    const sep=this.separators[i],left=this.boxes[i],right=this.boxes[i+1];
    if(!sep||!left||!right)return;
    I18n.bind(sep,'aria-label','separatorBetween',{left:left.label,right:right.label});
    const weights=this.boxes.map(b=>WeightMath.units(b.weight));
    const leftGroup=weights.slice(0,i+1),rightGroup=weights.slice(i+1);
    const current=leftGroup.reduce((a,b)=>a+b,0),min=WeightMath.units(this.config.minWeight);
    sep.setAttribute('aria-valuemin',String((current-WeightMath.capacity(leftGroup,min))/10));
    sep.setAttribute('aria-valuemax',String((current+WeightMath.capacity(rightGroup,min))/10));
    sep.setAttribute('aria-valuenow',String(current/10));
  }
  applyWeights(weights) {
    if(weights.length!==this.boxes.length)return;
    for(let i=0;i<weights.length;i++){
      const box=this.boxes[i];
      if(box.weight===weights[i])continue;
      box.weight=weights[i];
      box.updateWeight();
    }
    this.setTracks();
    this.separators.forEach((_,i)=>this.updateAria(i));
  }
  keyboardResize(index,direction) {
    if(this.drag||this.resizeDrag)return;
    this.applyWeights(WeightMath.resize(this.boxes.map(b=>b.weight),index,
      direction*WeightMath.units(this.config.weightStep),this.config.minWeight));
  }
  startResize(index,e) {
    if(e.button!==0||this.drag||this.resizeDrag)return;
    const sep=this.separators[index],left=this.boxes[index],right=this.boxes[index+1];
    if(!sep||!left||!right)return;
    e.preventDefault();
    const abort=new AbortController();
    const initialWeights=this.boxes.map(b=>b.weight);
    const total=initialWeights.reduce((sum,w)=>sum+WeightMath.units(w),0);
    const available=this.boxes.reduce((sum,b)=>sum+b.root.getBoundingClientRect().width,0);
    const drag={id:e.pointerId,x:e.clientX,abort};
    this.resizeDrag=drag;
    sep.setPointerCapture(e.pointerId);
    sep.classList.add('resizing');this.container.classList.add('resizing-layout');
    const finish=commit=>{
      if(this.resizeDrag!==drag)return;
      this.resizeDrag=null;this.cancelResize=null;
      abort.abort();
      if(sep.hasPointerCapture(drag.id))sep.releasePointerCapture(drag.id);
      sep.classList.remove('resizing');this.container.classList.remove('resizing-layout');
      if(!commit)this.applyWeights(initialWeights);
    };
    const opts={signal:abort.signal};
    sep.addEventListener('pointermove',ev=>{
      if(ev.pointerId!==drag.id)return;
      if(available<=0)return;
      const delta=Math.round((ev.clientX-drag.x)/available*total);
      this.applyWeights(WeightMath.resize(initialWeights,index,delta,this.config.minWeight));
    },opts);
    sep.addEventListener('pointerup',ev=>{if(ev.pointerId===drag.id)finish(true);},opts);
    sep.addEventListener('pointercancel',()=>finish(false),opts);
    sep.addEventListener('lostpointercapture',()=>finish(false),opts);
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape')finish(false);},opts);
    this.cancelResize=()=>finish(false);
  }

  start(box,e,whole=false) {
    if(e.button!==0||this.drag||this.resizeDrag||!box)return;
    const source=this.boxes.find(c=>c.boxes.includes(box));
    if(!source)return;
    const handle=whole?box.columnHandle:box.handle;
    const abort=new AbortController();
    const drag=this.drag={box,source,whole,handle,abort,id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const moving=whole?[...source.boxes]:[box];
    const intent=(x,y)=>{
      const target=this.guide.update(x,y,{exclude:source,allow:!whole});
      if(target)return {type:'group',column:target.column,side:target.side};
      const hit=this.guide.hit(x,y);
      if(!whole&&hit?.column===source&&source.boxes.length===2&&(hit.inner||Math.abs(x-drag.x)<15&&Math.abs(y-drag.y)>12)){
        const side=y<hit.rect.top+hit.rect.height/2?0:1;
        this.guide.showSwap(source,side);
        return {type:'swap',index:side};
      }
      if(!this.guide.candidate)this.guide.showInsertion(x);
      return {type:'insert',index:this.guide.insertionIndex(x)};
    };
    const finish=(commit,ev)=>{
      if(this.drag!==drag)return;
      const r=this.container.getBoundingClientRect();
      const inside=ev&&ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom;
      const result=commit&&drag.moved&&inside?intent(ev.clientX,ev.clientY):null;
      this.drag=null;this.cancel=null;abort.abort();
      if(handle.hasPointerCapture(drag.id))handle.releasePointerCapture(drag.id);
      this.guide.clear();
      moving.forEach(b=>b.root.classList.remove('moving'));
      this.container.classList.remove('reordering');
      if(result)this.onMove(box.id,result,whole);
    };
    const opts={signal:abort.signal};
    handle.addEventListener('pointermove',ev=>{
      if(ev.pointerId!==drag.id)return;
      if(!drag.moved&&Math.hypot(ev.clientX-drag.x,ev.clientY-drag.y)<5)return;
      if(!drag.moved){
        drag.moved=true;moving.forEach(b=>b.root.classList.add('moving'));
        this.container.classList.add('reordering');
      }
      intent(ev.clientX,ev.clientY);
    },opts);
    handle.addEventListener('pointerup',ev=>{if(ev.pointerId===drag.id)finish(true,ev);},opts);
    handle.addEventListener('pointercancel',()=>finish(false),opts);
    handle.addEventListener('lostpointercapture',()=>finish(false),opts);
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape')finish(false);},opts);
    window.addEventListener('blur',()=>finish(false),opts);
    this.cancel=()=>finish(false);
  }
}
