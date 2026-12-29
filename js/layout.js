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
    this.boxes=[];
  }
  update(boxes) {
    this.boxes = boxes;
    boxes.forEach((b,i)=>{
      b.root.style.order = i*2;
      b.root.style.flexGrow = WeightMath.units(b.weight);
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
    this.separators.forEach((s,i)=>{s.style.order=i*2+1;this.updateAria(i);});
  }
  updateAria(i) {
    const sep=this.separators[i],left=this.boxes[i],right=this.boxes[i+1];
    if(!sep||!left||!right)return;
    I18n.bind(sep,'aria-label','separatorBetween',{left:left.file.name,right:right.file.name});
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
      box.root.style.flexGrow=WeightMath.units(box.weight);
      box.updateWeight();
    }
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
  start(id,e) {
    if(e.button !== 0 || this.drag || this.resizeDrag || this.boxes.length < 2) return;
    e.preventDefault();
    const initial = this.boxes.findIndex(b=>b.id===id);
    if(initial < 0) return;
    const box = this.boxes[initial], handle = box.handle;
    const original = [...this.boxes];
    // Capture original centers to keep the destination stable during preview.
    const centers = original.filter(b=>b.id!==id).map(b=>{
      const r=b.root.getBoundingClientRect();
      return r.left+r.width/2;
    });
    const abort = new AbortController();
    const drag = this.drag = {id,initial,target:initial,box,handle,original,abort,x:e.clientX,pointerId:e.pointerId};
    handle.setPointerCapture(e.pointerId);
    box.root.classList.add('moving');
    this.container.classList.add('reordering');
    const finish = commit => {
      if(this.drag !== drag) return;
      this.drag = null;
      this.cancel = null;
      abort.abort();
      if(handle.hasPointerCapture(drag.pointerId)) handle.releasePointerCapture(drag.pointerId);
      box.root.classList.remove('moving');
      this.container.classList.remove('reordering');
      if(commit && drag.initial !== drag.target) this.onMove(id,drag.target);
      else this.update(original);
    };
    const opts = {signal:abort.signal};
    handle.addEventListener('pointermove', ev=>{
      if(ev.pointerId!==drag.pointerId) return;
      if(Math.abs(ev.clientX-drag.x)<5 && drag.target===initial) return;
      const target = centers.filter(center=>ev.clientX>=center).length;
      if(target===drag.target) return;
      drag.target = target;
      const preview = original.filter(b=>b.id!==id);
      preview.splice(target,0,box);
      preview.forEach((b,i)=>b.root.style.order=i*2);
    },opts);
    handle.addEventListener('pointerup',ev=>{if(ev.pointerId===drag.pointerId) finish(true);},opts);
    handle.addEventListener('pointercancel',()=>finish(false),opts);
    handle.addEventListener('lostpointercapture',()=>finish(false),opts);
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape') finish(false);},opts);
    this.cancel = ()=>finish(false);
  }
}
