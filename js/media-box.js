'use strict';
class MediaBox {
  constructor(id, file, config, layoutConfig, drawingConfig, actions) {
    this.id = id;
    this.file = file;
    this.weight = layoutConfig.initialWeight;
    this.layoutConfig = layoutConfig;
    this.root = document.createElement('section');
    this.root.className = 'media-box';
    this.root.dataset.id = id;
    this.root.dataset.mode = 'normal';
    this.root.setAttribute('aria-label', file.name);
    this.root.tabIndex = 0;
    this.baseLayer = document.createElement('div');
    this.baseLayer.className = 'base-layer';
    this.mediaLayer = document.createElement('div');
    this.mediaLayer.className = 'media-layer';
    // Independent annotation surface, never transformed by PanZoomController.
    this.drawingLayer = document.createElement('div');
    this.drawingLayer.className = 'drawing-layer';
    this.drawingLayer.setAttribute('aria-hidden','true');
    this.uiLayer = document.createElement('div');
    this.uiLayer.className = 'ui-layer';
    this.root.append(this.baseLayer,this.mediaLayer,this.drawingLayer,this.uiLayer);
    this.viewer = MediaViewerFactory.create(file, config, () => actions.remove(id));
    this.root.dataset.type = MediaViewerFactory.typeFor(file, config);
    this.handle = makeButton('moveBox', '⠿', null, 'drag-handle');
    this.columnHandle = makeButton('moveColumn', '▤', null, 'column-handle');
    this.columnHandle.hidden=true;
    this.closeButton = makeButton('close', '×', () => actions.remove(id), 'close-button');
    this.weightControls = document.createElement('div');
    this.weightControls.className = 'weight-controls';
    this.weightDown = makeButton('weightDown', '−', () => actions.changeWeight(id,-1));
    this.weightUp = makeButton('weightUp', '+', () => actions.changeWeight(id,1));
    this.weightLabel = document.createElement('span');
    this.weightLabel.className = 'weight-label';
    this.weightControls.append(this.weightDown,this.weightLabel,this.weightUp);
    this.zoomReset = makeButton('zoomReset', '↺ 100%', () => this.panZoom.reset(), 'zoom-reset');
    this.panZoom = new PanZoomController(this.root,this.mediaLayer,this.viewer,config,zoom=>{
      const value=Math.round(zoom*100)+'%';
      this.zoomReset.textContent='↺ '+value;
      I18n.label(this.zoomReset,'zoomResetValue',{value});
    });
    this.updateWeight();
    this.uiLayer.append(this.handle, this.columnHandle, this.closeButton, this.weightControls, this.zoomReset);
    this.drawing = new DrawingController(this.root,this.drawingLayer,drawingConfig,active=>{
      if(active)this.panZoom.cancelPan();
    });
    this.uiLayer.append(this.drawing.toggle,this.drawing.toolbar);
    const controls = this.viewer.createControls();
    if(controls) this.uiLayer.append(controls);
    this.handle.addEventListener('pointerdown', e => actions.startMove(id,e,false));
    this.columnHandle.addEventListener('pointerdown', e => actions.startMove(id,e,true));
    this.columnHandle.addEventListener('keydown',e=>{
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();actions.moveBy(id,e.key==='ArrowLeft'?-1:1,true);
      }
    });
    this.handle.addEventListener('keydown', e => {
      if(e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        actions.moveBy(id, e.key === 'ArrowLeft' ? -1 : 1,false);
      } else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();actions.swapBy(id,e.key==='ArrowUp'?-1:1);
      }
    });
    this.root.addEventListener('pointerenter', () => actions.targetDrawing(id));
    this.root.addEventListener('pointerdown', () => actions.targetDrawing(id),true);
    this.root.addEventListener('focusin', () => actions.targetDrawing(id));
    this.root.addEventListener('pointerup', e => {
      if(e.pointerType === 'touch') this.root.classList.add('touch-active');
    });
  }
  updateWeight() {
    this.weightLabel.textContent = '×'+this.weight.toFixed(1).replace(/\.0$/,'');
    this.weightDown.disabled = this.weight <= this.layoutConfig.minWeight;
    I18n.bind(this.weightLabel,'title','weightValue',{value:this.weight});
  }
  mount(container) {
    container.append(this.root);
    this.viewer.mount(this.mediaLayer);
    this.panZoom.resize();
    this.drawing.resize();
  }
  destroy() {
    this.drawing.destroy();
    this.panZoom.destroy();
    this.viewer.destroy();
    this.root.remove();
  }
}
