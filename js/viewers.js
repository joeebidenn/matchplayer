'use strict';
class MediaViewer {
  constructor(file, options, onError) {
    this.file = file;
    this.options = options;
    this.onError = onError;
    this.url = URL.createObjectURL(file);
    this.abort = new AbortController();
    this.disposed = false;
  }
  listen(target, event, fn) {
    target.addEventListener(event, fn, {signal: this.abort.signal});
  }
  attachElement(element) {
    this.element = element;
    element.className = 'media-content';
    element.draggable = false;
    element.style.objectFit = this.options.defaultFit;
    this.listen(element, 'error', () => {
      if (!this.disposed) this.onError();
    });
    return element;
  }
  mount(layer) {
    layer.append(this.element);
    this.element.src = this.url;
  }
  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    this.element.removeAttribute('src');
    this.element.remove();
    URL.revokeObjectURL(this.url);
  }
  createControls() { return null; }
}
class ImageViewer extends MediaViewer {
  constructor(file, options, onError) {
    super(file, options, onError);
    this.attachElement(document.createElement('img')).alt = file.name;
  }
}
function makeButton(label, symbol, onClick, className = '', args = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'control ' + className;
  I18n.label(b,label,args);
  b.textContent = symbol;
  if (onClick) b.addEventListener('click', onClick);
  return b;
}
function timeLabel(seconds) {
  if (!Number.isFinite(seconds)) return '0:00';
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  const tail = String(s % 60).padStart(2, '0');
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + tail : m + ':' + tail;
}
class VideoViewer extends MediaViewer {
  constructor(file, options, onError) {
    super(file, options, onError);
    const v = this.attachElement(document.createElement('video'));
    v.controls = false;
    v.playsInline = true;
    v.preload = 'auto';
    v.autoplay = options.videoDefaults.autoplay;
    v.defaultMuted = options.videoDefaults.muted;
    v.muted = options.videoDefaults.muted;
    v.loop = options.videoDefaults.loop;
    v.volume = Math.max(0,Math.min(1,options.videoDefaults.volume ?? 0.2));
    this.lastAudibleVolume = v.volume || 0.2;
  }
  mount(layer) {
    super.mount(layer);
    if(this.element.autoplay) this.element.play().catch(() => {});
  }
  createControls() {
    const v = this.element;
    const panel = document.createElement('div');
    panel.className = 'player-controls';
    const seek = document.createElement('input');
    seek.type = 'range'; seek.min = '0'; seek.max = '1000'; seek.step = '0.01'; seek.value = '0';
    seek.className = 'seek'; seek.disabled = true;
    I18n.bind(seek,'aria-label','position');
    const row = document.createElement('div'); row.className = 'control-row';
    const play = makeButton('play', '▶', () => {
      if(v.paused) v.play().catch(() => {}); else v.pause();
    });
    const mute = makeButton('unmute', '🔇', () => {
      if(v.muted || v.volume===0) {
        if(v.volume===0) v.volume=this.lastAudibleVolume;
        v.muted=false;
      } else {
        this.lastAudibleVolume=v.volume;
        v.muted=true;
      }
    });
    const volume=document.createElement('input');
    volume.type='range';volume.min='0';volume.max='100';volume.step='1';
    volume.className='volume-slider';
    I18n.bind(volume,'aria-label','volume');
    this.listen(volume,'input',()=>{
      v.volume=Number(volume.value)/100;
      if(v.volume>0) this.lastAudibleVolume=v.volume;
      v.muted=v.volume===0;
    });
    const clock = document.createElement('span'); clock.className = 'clock';
    const loopButton=makeButton('abEnable','↻',()=>this.abLoop.toggle(),'ab-toggle');
    const loopPanel=document.createElement('div');loopPanel.className='ab-panel';loopPanel.hidden=true;
    const track=document.createElement('div');track.className='ab-track';
    const fill=document.createElement('div');fill.className='ab-fill';track.append(fill);
    const aHandle=makeButton('abStart','A',null,'ab-handle');
    const bHandle=makeButton('abEnd','B',null,'ab-handle');
    for(const handle of [aHandle,bHandle]){
      handle.setAttribute('role','slider');handle.setAttribute('aria-orientation','horizontal');
      track.append(handle);
    }
    const times=document.createElement('div');times.className='ab-times';
    const aTime=document.createElement('span'),bTime=document.createElement('span');
    times.append(aTime,bTime);loopPanel.append(track,times);
    const refreshAB=()=>{
      const r=this.abLoop.range;
      loopButton.disabled=!r.ready;
      loopButton.setAttribute('aria-pressed',String(r.enabled));
      I18n.label(loopButton,r.enabled?'abDisable':'abEnable');
      loopPanel.hidden=!r.enabled;
      if(!r.ready)return;
      const a=100*r.a/r.duration,b=100*r.b/r.duration;
      fill.style.left=a+'%';fill.style.width=(b-a)+'%';
      aHandle.style.left=a+'%';bHandle.style.left=b+'%';
      aTime.textContent='A '+abTimeLabel(r.a);bTime.textContent='B '+abTimeLabel(r.b);
      aHandle.setAttribute('aria-valuemin','0');aHandle.setAttribute('aria-valuemax',String(Math.max(0,r.b-r.min)));
      bHandle.setAttribute('aria-valuemin',String(Math.min(r.duration,r.a+r.min)));bHandle.setAttribute('aria-valuemax',String(r.duration));
      aHandle.setAttribute('aria-valuenow',String(r.a));bHandle.setAttribute('aria-valuenow',String(r.b));
      aHandle.setAttribute('aria-valuetext',abTimeLabel(r.a));bHandle.setAttribute('aria-valuetext',abTimeLabel(r.b));
      I18n.label(aHandle,'abStartValue',{value:abTimeLabel(r.a)});
      I18n.label(bHandle,'abEndValue',{value:abTimeLabel(r.b)});
    };
    this.abLoop=new ABLoopController(this,this.options.loopMinSeconds,()=>{refreshAB();update();});
    let rangeDrag=null;
    const rangeTime=e=>{
      const box=track.getBoundingClientRect();
      if(box.width<=0)return 0;
      return Math.max(0,Math.min(1,(e.clientX-box.left)/box.width))*this.abLoop.range.duration;
    };
    this.listen(track,'pointerdown',e=>{
      if(e.button!==0||rangeDrag||!this.abLoop.range.enabled)return;
      e.preventDefault();e.stopPropagation();
      const r=this.abLoop.range,time=rangeTime(e);
      const choice=e.target===aHandle?'a':e.target===bHandle?'b':Math.abs(time-r.a)<=Math.abs(time-r.b)?'a':'b';
      rangeDrag={id:e.pointerId,choice};
      track.setPointerCapture(e.pointerId);
      this.abLoop.change(choice,time);
    });
    this.listen(track,'pointermove',e=>{
      if(rangeDrag?.id===e.pointerId)this.abLoop.change(rangeDrag.choice,rangeTime(e));
    });
    const endDrag=e=>{
      if(rangeDrag?.id!==e.pointerId)return;
      rangeDrag=null;
      if(track.hasPointerCapture(e.pointerId))track.releasePointerCapture(e.pointerId);
    };
    for(const event of ['pointerup','pointercancel','lostpointercapture'])this.listen(track,event,endDrag);
    for(const [handle,choice] of [[aHandle,'a'],[bHandle,'b']]){
      this.listen(handle,'keydown',e=>{
        if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        const r=this.abLoop.range;
        const increment=e.shiftKey?1:0.1;
        const time=e.key==='Home'?0:e.key==='End'?r.duration:r[choice]+(['ArrowLeft','ArrowDown'].includes(e.key)?-increment:increment);
        this.abLoop.change(choice,time);
      });
    }
    const update = () => {
      play.textContent = v.paused ? '▶' : 'Ⅱ';
      I18n.label(play,v.paused?'play':'pause');
      const silent=v.muted || v.volume===0;
      mute.textContent = silent ? '🔇' : '🔊';
      I18n.label(mute,silent?'unmute':'mute');
      volume.value=String(Math.round(v.volume*100));
      I18n.bind(volume,'title','volumeValue',{value:volume.value});
      volume.setAttribute('aria-valuetext',volume.value+'%');
      seek.disabled = !Number.isFinite(v.duration) || v.duration <= 0;
      if (!seek.disabled && !this.seeking) seek.value = String(v.currentTime / v.duration * 1000);
      clock.textContent = timeLabel(v.currentTime) + ' / ' + timeLabel(v.duration);
    };
    this.listen(seek,'pointerdown',()=>{ this.seeking = true; });
    this.listen(seek,'pointerup',()=>{ this.seeking = false; update(); });
    this.listen(seek,'pointercancel',()=>{ this.seeking = false; update(); });
    this.listen(seek,'change',()=>{ this.seeking = false; update(); });
    this.listen(seek,'input',()=>{
      if(Number.isFinite(v.duration) && v.duration > 0){
        this.abLoop.seek(Number(seek.value)/1000*v.duration);
        seek.value=String(v.currentTime/v.duration*1000);
      }
    });
    for(const event of ['loadedmetadata','durationchange','timeupdate','play','pause','volumechange','ended','seeked']) this.listen(v,event,update);
    row.append(play, mute, volume, loopButton, clock);
    panel.append(loopPanel, seek, row);
    refreshAB();update();
    return panel;
  }
  destroy() {
    if (this.disposed) return;
    this.abLoop?.destroy();
    this.element.pause();
    const v = this.element;
    super.destroy();
    v.load();
  }
}
class MediaViewerFactory {
  static typeFor(file, config) {
    const ext = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
    if(config.imageExtensions.includes(ext)) return 'image';
    if(config.videoExtensions.includes(ext)) return 'video';
    return null;
  }
  static create(file, config, onError) {
    switch(this.typeFor(file,config)) {
      case 'image': return new ImageViewer(file,config,onError);
      case 'video': return new VideoViewer(file,config,onError);
      default: return null;
    }
  }
}
