'use strict';

// Independent geometry: all positions refer to the media viewport, not the UI
// or drawing layers. The focus point is stored in normalized media coordinates.
class PanZoomGeometry {
  constructor(config, fit) {
    this.config = config;
    this.fit = fit;
    this.zoom = config.initial;
    this.focusX = 0.5;
    this.focusY = 0.5;
    this.width = this.height = this.baseWidth = this.baseHeight = 0;
  }
  static clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  get ready() { return this.baseWidth > 0 && this.baseHeight > 0; }
  get scaledWidth() { return this.baseWidth * this.zoom; }
  get scaledHeight() { return this.baseHeight * this.zoom; }
  get x() { return this.width / 2 - this.focusX * this.scaledWidth; }
  get y() { return this.height / 2 - this.focusY * this.scaledHeight; }
  get canPan() {
    return this.ready && (this.scaledWidth > this.width + 0.01 || this.scaledHeight > this.height + 0.01);
  }
  resize(width, height, mediaWidth, mediaHeight) {
    if (![width,height,mediaWidth,mediaHeight].every(n=>Number.isFinite(n)&&n>0)) return false;
    this.width = width; this.height = height;
    if(this.fit === 'fill') {
      this.baseWidth = width; this.baseHeight = height;
    } else {
      const scale = (this.fit === 'contain' ? Math.min : Math.max)(width/mediaWidth,height/mediaHeight);
      this.baseWidth = mediaWidth*scale; this.baseHeight = mediaHeight*scale;
    }
    this.constrain();
    return true;
  }
  constrain() {
    const axis = (focus, viewport, content) => {
      if(content <= viewport) return 0.5;
      const edge = viewport / (2*content);
      return PanZoomGeometry.clamp(focus,edge,1-edge);
    };
    this.focusX = axis(this.focusX,this.width,this.scaledWidth);
    this.focusY = axis(this.focusY,this.height,this.scaledHeight);
  }
  zoomAt(direction, x, y) {
    if(!this.ready || !direction) return;
    // Additive steps: 100, 110, 120 ... 60 percent.
    const next = PanZoomGeometry.clamp(
      Math.round((this.zoom+Math.sign(direction)*this.config.step)*1e8)/1e8,
      this.config.min,this.config.max
    );
    if(next===this.zoom) return;
    const anchorX = (x-this.x)/this.scaledWidth;
    const anchorY = (y-this.y)/this.scaledHeight;
    this.zoom = next;
    this.focusX = anchorX + (this.width/2-x)/this.scaledWidth;
    this.focusY = anchorY + (this.height/2-y)/this.scaledHeight;
    this.constrain();
  }
  pan(dx,dy) {
    if(!this.canPan) return;
    this.focusX -= dx/this.scaledWidth;
    this.focusY -= dy/this.scaledHeight;
    this.constrain();
  }
  reset() {
    this.zoom = this.config.initial;
    this.focusX = this.focusY = 0.5;
    this.constrain();
  }
}

class PanZoomController {
  constructor(box, layer, viewer, config, onChange) {
    this.box = box;
    this.layer = layer;
    this.viewer = viewer;
    this.geometry = new PanZoomGeometry(config.zoom,config.defaultFit);
    this.onChange = onChange;
    this.abort = new AbortController();
    this.drag = null;
    this.element = viewer.element;
    const listen = (target,event,fn,options={}) =>
      target.addEventListener(event,fn,{...options,signal:this.abort.signal});
    // The viewer remains mounted; metadata and viewport changes only recalculate CSS.
    const resize = () => this.resize();
    for(const event of ['load','loadedmetadata','resize']) listen(this.element,event,resize);
    this.observer = new ResizeObserver(resize);
    this.observer.observe(layer);
    listen(box,'wheel',e=>{
      if(box.dataset.mode !== 'normal' || box.classList.contains('moving')) return;
      if(!this.geometry.ready || !e.deltaY) return;
      e.preventDefault();
      const bounds=layer.getBoundingClientRect();
      const x=PanZoomGeometry.clamp(e.clientX-bounds.left,0,bounds.width);
      const y=PanZoomGeometry.clamp(e.clientY-bounds.top,0,bounds.height);
      this.geometry.zoomAt(-Math.sign(e.deltaY),x,y);
      this.render();
    },{passive:false});
    listen(layer,'pointerdown',e=>{
      if(e.button!==0 || !e.isPrimary || this.drag ||
         box.dataset.mode!=='normal' || !this.geometry.canPan) return;
      e.preventDefault();
      this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};
      layer.setPointerCapture(e.pointerId);
      layer.classList.add('panning');
    });
    listen(layer,'pointermove',e=>{
      if(!this.drag || this.drag.id!==e.pointerId) return;
      const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;
      this.drag.x=e.clientX;this.drag.y=e.clientY;
      this.geometry.pan(dx,dy);
      this.render();
    });
    const finish=e=>{if(this.drag?.id===e.pointerId) this.cancelPan();};
    for(const event of ['pointerup','pointercancel','lostpointercapture']) listen(layer,event,finish);
    listen(layer,'dragstart',e=>e.preventDefault());
  }
  resize() {
    const w=this.element.videoWidth || this.element.naturalWidth;
    const h=this.element.videoHeight || this.element.naturalHeight;
    if(this.geometry.resize(this.layer.clientWidth,this.layer.clientHeight,w,h)) this.render();
  }
  render() {
    const g=this.geometry;
    if(!g.ready) return;
    const el=this.element;
    el.classList.add('media-transformed');
    el.style.width=g.baseWidth+'px';
    el.style.height=g.baseHeight+'px';
    // Base size already accounts for Fit/Fill/Stretch. Scale that entire
    // native media surface, not the viewport or any other layer.
    el.style.transform='translate3d('+g.x+'px,'+g.y+'px,0) scale('+g.zoom+')';
    this.layer.classList.toggle('can-pan',g.canPan);
    if(!g.canPan && this.drag) this.cancelPan();
    this.onChange(g.zoom);
  }
  reset() {
    this.cancelPan();
    this.geometry.reset();
    this.render();
  }
  cancelPan() {
    if(!this.drag) return;
    const id=this.drag.id;
    this.drag=null;
    this.layer.classList.remove('panning');
    if(this.layer.hasPointerCapture(id)) this.layer.releasePointerCapture(id);
  }
  destroy() {
    this.cancelPan();
    this.abort.abort();
    this.observer.disconnect();
  }
}
