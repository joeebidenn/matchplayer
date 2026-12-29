'use strict';

// Geometry is stored in MediaBox-relative coordinates, independent of the media.
class DrawingGeometry {
  static point(x,y,width,height) {
    const unit=v=>Math.max(0,Math.min(1,v));
    return {x:unit(x/width),y:unit(y/height)};
  }
  static pixels(point,w,h){return {x:point.x*w,y:point.y*h};}
  static distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
  static segmentDistance(p,a,b) {
    const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
    const t=length?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/length)):0;
    return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
  }
  static shape(tool,start,end,width,height,color,thickness) {
    if(tool==='circle') {
      return {tool,color,thickness,center:{...start},
        radius:Math.hypot((end.x-start.x)*width,(end.y-start.y)*height)/Math.min(width,height)};
    }
    return {tool:tool==='arrow'?'arrow':'line',color,thickness,start:{...start},end:{...end}};
  }
  static freehand(points,color,thickness) {
    return {tool:'freehand',color,thickness,points:points.map(p=>({...p}))};
  }
  static arrowHead(a,b,thickness) {
    const length=this.distance(a,b);
    if(!length)return [b,b];
    const size=Math.min(length*.65,Math.max(9,thickness*4));
    const angle=Math.atan2(b.y-a.y,b.x-a.x),spread=Math.PI/6;
    return [
      {x:b.x-size*Math.cos(angle-spread),y:b.y-size*Math.sin(angle-spread)},
      {x:b.x-size*Math.cos(angle+spread),y:b.y-size*Math.sin(angle+spread)}
    ];
  }
  static paint(ctx,shape,w,h) {
    const px=p=>this.pixels(p,w,h);
    ctx.beginPath();
    ctx.strokeStyle=shape.color;
    ctx.lineWidth=shape.thickness;
    ctx.lineCap='round';
    ctx.lineJoin='round';
    if(shape.tool==='circle') {
      ctx.arc(shape.center.x*w,shape.center.y*h,shape.radius*Math.min(w,h),0,Math.PI*2);
    } else if(shape.tool==='freehand') {
      const p=shape.points.map(px);
      if(!p.length)return;
      ctx.moveTo(p[0].x,p[0].y);
      // Quadratic midpoint smoothing, preserving the endpoints.
      for(let i=1;i<p.length-1;i++) {
        const a=p[i],b=p[i+1];
        ctx.quadraticCurveTo(a.x,a.y,(a.x+b.x)/2,(a.y+b.y)/2);
      }
      const last=p[p.length-1];
      if(p.length>1)ctx.lineTo(last.x,last.y);
    } else {
      const a=px(shape.start),b=px(shape.end);
      ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
      if(shape.tool==='arrow') {
        const [p,q]=this.arrowHead(a,b,shape.thickness);
        ctx.moveTo(p.x,p.y);ctx.lineTo(b.x,b.y);ctx.lineTo(q.x,q.y);
      }
    }
    ctx.stroke();
  }
  static bounds(shape,w,h) {
    const px=p=>this.pixels(p,w,h);
    if(shape.tool==='circle') {
      const c=px(shape.center),r=shape.radius*Math.min(w,h);
      return {x:c.x-r,y:c.y-r,width:2*r,height:2*r};
    }
    let points=shape.tool==='freehand'?shape.points.map(px):[px(shape.start),px(shape.end)];
    if(shape.tool==='arrow')points=points.concat(this.arrowHead(points[0],points[1],shape.thickness));
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const p of points) {
      minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);
      maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);
    }
    return {x:minX,y:minY,width:maxX-minX,height:maxY-minY};
  }
  static hit(shape,point,w,h) {
    const p=this.pixels(point,w,h),px=q=>this.pixels(q,w,h);
    const tolerance=Math.max(7,shape.thickness/2+4);
    if(shape.tool==='circle') {
      return this.distance(p,px(shape.center))<=shape.radius*Math.min(w,h)+tolerance;
    }
    if(shape.tool==='freehand') {
      const pts=shape.points.map(px);
      if(pts.length===1)return this.distance(p,pts[0])<=tolerance;
      for(let i=1;i<pts.length;i++)if(this.segmentDistance(p,pts[i-1],pts[i])<=tolerance)return true;
      return false;
    }
    const a=px(shape.start),b=px(shape.end);
    if(this.segmentDistance(p,a,b)<=tolerance)return true;
    if(shape.tool==='arrow')return this.arrowHead(a,b,shape.thickness).some(head=>this.segmentDistance(p,head,b)<=tolerance);
    return false;
  }
  static translate(shape,dx,dy) {
    const shift=p=>({x:p.x+dx,y:p.y+dy});
    if(shape.tool==='circle')return {...shape,center:shift(shape.center)};
    if(shape.tool==='freehand')return {...shape,points:shape.points.map(shift)};
    return {...shape,start:shift(shape.start),end:shift(shape.end)};
  }
  static length(points,w,h) {
    let n=0;
    for(let i=1;i<points.length;i++)n+=this.distance(this.pixels(points[i-1],w,h),this.pixels(points[i],w,h));
    return n;
  }
}

// Operations replace shape objects rather than mutating them. Shallow snapshots
// therefore hold stable previous states, including drawings from earlier sessions.
class DrawingHistory {
  constructor(){this.entries=[];}
  get canUndo(){return this.entries.length>0;}
  push(shapes){this.entries.push(shapes.slice());}
  undo(){return this.entries.pop()??null;}
  clear(){this.entries.length=0;}
}

class DrawingController {
  constructor(root,layer,config,onMode) {
    this.root=root;this.layer=layer;this.config=config;this.onMode=onMode;
    this.active=false;this.shapes=[];this.draft=null;this.gesture=null;
    this.history=new DrawingHistory();this.selected=-1;this.movePreview=null;
    this.tool=config.initialTool;this.color=config.initialColor;
    this.thickness=config.thickness.initial;
    this.toolbarPosition={x:.5,y:0};this.toolbarDrag=null;
    this.abort=new AbortController();
    this.canvas=document.createElement('canvas');
    this.canvas.className='drawing-canvas';
    this.canvas.setAttribute('aria-hidden','true');
    this.context=this.canvas.getContext('2d');
    layer.append(this.canvas);
    this.toolbar=this.createToolbar();
    this.toggle=makeButton('drawEnter','✎',()=>this.setActive(!this.active),'drawing-toggle');
    this.toggle.setAttribute('aria-pressed','false');
    this.listen(layer,'pointerdown',e=>this.begin(e));
    this.listen(layer,'pointermove',e=>this.move(e));
    this.listen(layer,'pointerup',e=>this.end(e,true));
    this.listen(layer,'pointercancel',e=>this.end(e,false));
    this.listen(layer,'lostpointercapture',e=>this.end(e,false));
    this.listen(layer,'contextmenu',e=>{if(this.active)e.preventDefault();});
    this.observer=new ResizeObserver(()=>{this.resize();this.positionToolbar();});
    this.observer.observe(layer);
    this.observer.observe(this.toolbar);
  }
  listen(target,name,fn) {
    target.addEventListener(name,fn,{signal:this.abort.signal});
  }
  createToolbar() {
    const panel=document.createElement('div');
    panel.className='drawing-toolbar';
    panel.setAttribute('role','group');I18n.bind(panel,'aria-label','drawTools');

    const grip=makeButton('drawGrip','⠿',null,'drawing-toolbar-grip');
    this.toolbarGrip=grip;
    this.listen(grip,'pointerdown',e=>this.beginToolbar(e));
    this.listen(grip,'pointermove',e=>this.moveToolbar(e));
    this.listen(grip,'pointerup',e=>this.endToolbar(e));
    this.listen(grip,'pointercancel',e=>this.endToolbar(e));
    this.listen(grip,'lostpointercapture',e=>this.endToolbar(e));
    this.listen(grip,'keydown',e=>{
      const directions={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]};
      if(directions[e.key]){
        e.preventDefault();
        const p=this.toolbar.getBoundingClientRect(),r=this.root.getBoundingClientRect();
        this.setToolbarPosition(p.left-r.left+directions[e.key][0],p.top-r.top+directions[e.key][1]);
      }
    });
    const tools=document.createElement('div');tools.className='drawing-tools';
    this.toolButtons={};
    for(const [key,title,icon] of [
      ['select','drawSelect','↖'],
      ['line','drawLine','╱'],
      ['arrow','drawArrow','↗'],
      ['circle','drawCircle','○'],
      ['freehand','drawFreehand','∿']
    ]) {
      const b=makeButton(title,icon,()=>this.selectTool(key));
      b.dataset.tool=key;this.toolButtons[key]=b;tools.append(b);
    }
    this.selectTool(this.tool);
    this.undoButton=makeButton('undo','↶',()=>this.undo(),'drawing-undo');
    this.undoButton.disabled=true;
    const clean=makeButton('cleanAll','',()=>this.clear(),'drawing-clean');
    I18n.bind(clean,'text','clean');
    tools.append(this.undoButton,clean);

    const palette=document.createElement('div');palette.className='drawing-palette';
    const custom=document.createElement('input');
    custom.type='color';custom.value=this.color;custom.className='drawing-custom-color';
    I18n.label(custom,'customColor');
    this.swatches=[];
    const choose=color=>{
      this.color=color.toLowerCase();custom.value=this.color;
      for(const b of this.swatches)b.setAttribute('aria-pressed',String(b.dataset.color===this.color));
    };
    for(const color of this.config.colors) {
      const b=makeButton('colorValue','',()=>choose(color),'drawing-swatch',{value:color});
      b.dataset.color=color.toLowerCase();b.style.setProperty('--swatch',color);
      this.swatches.push(b);palette.append(b);
    }
    choose(this.color);this.listen(custom,'input',()=>choose(custom.value));palette.append(custom);
    const thicknessRow=document.createElement('label');thicknessRow.className='drawing-thickness-row';
    const label=document.createElement('span');I18n.bind(label,'text','thickness');
    const slider=document.createElement('input');
    slider.type='range';slider.min=this.config.thickness.min;slider.max=this.config.thickness.max;
    slider.step=this.config.thickness.step;slider.value=this.thickness;I18n.bind(slider,'aria-label','stroke');
    const value=document.createElement('output');
    const update=()=>{
      this.thickness=Number(slider.value);value.textContent=this.thickness+' px';
      slider.setAttribute('aria-valuetext',value.textContent);
    };
    this.listen(slider,'input',update);update();thicknessRow.append(label,slider,value);
    panel.append(grip,tools,palette,thicknessRow);
    return panel;
  }
  selectTool(tool) {
    this.cancelGesture();this.tool=tool;this.root.dataset.drawingTool=tool;
    if(tool!=='select')this.selected=-1;
    for(const [key,b] of Object.entries(this.toolButtons))b.setAttribute('aria-pressed',String(key===tool));
    this.redraw();
  }
  syncHistory(){if(this.undoButton)this.undoButton.disabled=!this.history.canUndo;}
  record(){this.history.push(this.shapes);this.syncHistory();}
  undo() {
    if(!this.active)return false;
    this.cancelGesture();
    const previous=this.history.undo();
    if(previous===null)return false;
    this.shapes=previous;this.selected=-1;this.syncHistory();this.redraw();
    return true;
  }
  setActive(active) {
    if(this.active===active)return;
    this.cancelGesture();this.endToolbar();
    this.active=active;this.history.clear();this.syncHistory();this.selected=-1;
    this.root.dataset.mode=active?'drawing':'normal';
    this.toggle.textContent=active?'✓':'✎';
    I18n.label(this.toggle,active?'drawExit':'drawEnter');
    this.toggle.setAttribute('aria-pressed',String(active));
    this.onMode(active);
    if(active)this.positionToolbar();
    this.redraw();
  }
  size(){return {width:this.layer.clientWidth,height:this.layer.clientHeight};}
  point(e) {
    const r=this.layer.getBoundingClientRect();
    if(!r.width||!r.height)return null;
    return DrawingGeometry.point(e.clientX-r.left,e.clientY-r.top,r.width,r.height);
  }
  findShape(point) {
    const {width,height}=this.size();
    for(let i=this.shapes.length-1;i>=0;i--)
      if(DrawingGeometry.hit(this.shapes[i],point,width,height))return i;
    return -1;
  }
  begin(e) {
    if(!this.active||e.button!==0||!e.isPrimary||this.gesture||this.toolbarDrag)return;
    const start=this.point(e);if(!start)return;
    e.preventDefault();
    if(this.tool==='select') {
      this.selected=this.findShape(start);this.redraw();
      if(this.selected<0)return;
      this.gesture={id:e.pointerId,start,tool:'select',index:this.selected,original:this.shapes[this.selected]};
      this.layer.classList.add('moving-annotation');
    } else {
      this.gesture={id:e.pointerId,start,tool:this.tool,color:this.color,thickness:this.thickness,points:[start]};
    }
    this.layer.setPointerCapture(e.pointerId);this.updateDraft(start);
  }
  updateDraft(end) {
    const g=this.gesture;if(!g||!end)return;
    const {width,height}=this.size();if(!width||!height)return;
    if(g.tool==='select') {
      this.movePreview=DrawingGeometry.translate(g.original,end.x-g.start.x,end.y-g.start.y);
      g.end=end;
    } else if(g.tool==='freehand') {
      const last=g.points[g.points.length-1];
      if(Math.hypot((end.x-last.x)*width,(end.y-last.y)*height)>=.7)g.points.push(end);
      this.draft=DrawingGeometry.freehand(g.points,g.color,g.thickness);
    } else this.draft=DrawingGeometry.shape(g.tool,g.start,end,width,height,g.color,g.thickness);
    this.redraw();
  }
  move(e) {
    if(this.gesture?.id!==e.pointerId)return;
    this.updateDraft(this.point(e));
  }
  end(e,commit) {
    const g=this.gesture;if(!g||g.id!==e.pointerId)return;
    if(commit) {
      const end=this.point(e);if(end)this.updateDraft(end);
      const {width,height}=this.size();
      const movement=end?Math.hypot((end.x-g.start.x)*width,(end.y-g.start.y)*height):0;
      if(g.tool==='select') {
        if(this.movePreview&&movement>=1) {
          this.record();this.shapes[g.index]=this.movePreview;
        }
      } else if(this.draft&&(g.tool==='freehand'?DrawingGeometry.length(g.points,width,height)>=2:movement>=2)) {
        this.record();this.shapes.push(this.draft);
      }
    }
    this.cancelGesture();
  }
  cancelGesture() {
    const id=this.gesture?.id;
    this.gesture=null;this.draft=null;this.movePreview=null;
    this.layer.classList.remove('moving-annotation');
    if(id!==undefined&&this.layer.hasPointerCapture(id))this.layer.releasePointerCapture(id);
    this.redraw();
  }
  clear() {
    this.cancelGesture();
    if(!this.active||!this.shapes.length)return;
    this.record();this.shapes=[];this.selected=-1;this.redraw();
  }
  toolbarMetrics() {
    if(!this.active||!this.toolbar.offsetWidth||!this.toolbar.offsetHeight)return null;
    const w=this.root.clientWidth,h=this.root.clientHeight,pw=this.toolbar.offsetWidth,ph=this.toolbar.offsetHeight;
    const mx=Math.max(0,Math.min(8,(w-pw)/2)),my=Math.max(0,Math.min(8,(h-ph)/2));
    return {mx,my,spanX:Math.max(0,w-pw-2*mx),spanY:Math.max(0,h-ph-2*my)};
  }
  positionToolbar() {
    const m=this.toolbarMetrics();if(!m)return;
    this.toolbar.style.left=(m.mx+this.toolbarPosition.x*m.spanX)+'px';
    this.toolbar.style.top=(m.my+this.toolbarPosition.y*m.spanY)+'px';
  }
  setToolbarPosition(x,y) {
    const m=this.toolbarMetrics();if(!m)return;
    const clamp=v=>Math.max(0,Math.min(1,v));
    if(m.spanX)this.toolbarPosition.x=clamp((x-m.mx)/m.spanX);
    if(m.spanY)this.toolbarPosition.y=clamp((y-m.my)/m.spanY);
    this.positionToolbar();
  }
  beginToolbar(e) {
    if(!this.active||e.button!==0||!e.isPrimary||this.toolbarDrag)return;
    e.preventDefault();
    this.cancelGesture();
    const r=this.toolbar.getBoundingClientRect();
    this.toolbarDrag={id:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top};
    this.toolbarGrip.setPointerCapture(e.pointerId);
    this.root.classList.add('drawing-toolbar-moving');
  }
  moveToolbar(e) {
    const g=this.toolbarDrag;if(!g||g.id!==e.pointerId)return;
    const r=this.root.getBoundingClientRect();
    this.setToolbarPosition(e.clientX-r.left-g.dx,e.clientY-r.top-g.dy);
  }
  endToolbar(e) {
    const g=this.toolbarDrag;if(!g||(e&&g.id!==e.pointerId))return;
    this.toolbarDrag=null;
    if(this.toolbarGrip.hasPointerCapture(g.id))this.toolbarGrip.releasePointerCapture(g.id);
    this.root.classList.remove('drawing-toolbar-moving');
  }
  resize() {
    const {width,height}=this.size();if(!width||!height)return;
    const dpr=window.devicePixelRatio||1;
    const pw=Math.max(1,Math.round(width*dpr)),ph=Math.max(1,Math.round(height*dpr));
    if(this.canvas.width!==pw)this.canvas.width=pw;
    if(this.canvas.height!==ph)this.canvas.height=ph;
    this.redraw();
  }
  redraw() {
    const {width,height}=this.size();if(!width||!height||!this.context)return;
    const ctx=this.context;
    ctx.setTransform(this.canvas.width/width,0,0,this.canvas.height/height,0,0);
    ctx.clearRect(0,0,width,height);
    this.shapes.forEach((shape,i)=>DrawingGeometry.paint(ctx,this.movePreview&&i===this.selected?this.movePreview:shape,width,height));
    if(this.draft)DrawingGeometry.paint(ctx,this.draft,width,height);
    const selected=this.movePreview||this.shapes[this.selected];
    if(this.active&&this.tool==='select'&&selected) {
      const b=DrawingGeometry.bounds(selected,width,height),pad=5+selected.thickness/2;
      ctx.save();ctx.strokeStyle='#000';ctx.lineWidth=3;ctx.setLineDash([5,4]);
      ctx.strokeRect(b.x-pad,b.y-pad,b.width+2*pad,b.height+2*pad);
      ctx.strokeStyle='#fff';ctx.lineWidth=1.5;
      ctx.strokeRect(b.x-pad,b.y-pad,b.width+2*pad,b.height+2*pad);ctx.restore();
    }
  }
  destroy() {
    this.cancelGesture();this.endToolbar();this.abort.abort();this.observer.disconnect();
    this.shapes.length=0;this.history.clear();
  }
}
