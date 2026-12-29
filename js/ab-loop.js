'use strict';

// Pure, per-video range model. B is a temporal endpoint, not a frame number.
class ABRange {
  constructor(minimum=1){
    this.minimum=Number.isFinite(minimum)&&minimum>0?minimum:1;
    this.duration=0;this.a=0;this.b=0;this.enabled=false;
  }
  get ready(){return this.duration>0&&Number.isFinite(this.duration);}
  get min(){return Math.min(this.minimum,this.duration);}
  setDuration(duration){
    if(!Number.isFinite(duration)||duration<=0){
      this.duration=0;this.a=0;this.b=0;this.enabled=false;return;
    }
    const old=this.duration,fullEnd=old===0||Math.abs(this.b-old)<1e-6;
    this.duration=duration;
    this.b=fullEnd?duration:Math.max(this.min,Math.min(duration,this.b));
    this.a=Math.max(0,Math.min(this.a,this.b-this.min));
  }
  change(which,time){
    if(!this.ready||!Number.isFinite(time))return;
    if(which==='a')this.a=Math.max(0,Math.min(this.b-this.min,time));
    if(which==='b')this.b=Math.min(this.duration,Math.max(this.a+this.min,time));
  }
  clamp(time){return this.enabled?Math.max(this.a,Math.min(this.b,time)):Math.max(0,Math.min(this.duration,time));}
  outside(time){return this.enabled&&(time<this.a||time>=this.b);}
}
function abTimeLabel(seconds){
  const centis=Math.max(0,Math.round(seconds*100));
  const whole=Math.floor(centis/100),fraction=centis%100;
  const base=timeLabel(whole);
  return fraction?base+'.'+String(fraction).padStart(2,'0').replace(/0$/,''):base;
}

class ABLoopController {
  constructor(viewer,minimum,onChange){
    this.viewer=viewer;this.video=viewer.element;this.range=new ABRange(minimum);
    this.onChange=onChange;this.timer=null;this.frame=null;this.disposed=false;
    this.savedNativeLoop=this.video.loop;
    const v=this.video,listen=(event,fn)=>viewer.listen(v,event,fn);
    const metadata=()=>{
      const wasEnabled=this.range.enabled;
      this.range.setDuration(v.duration);
      if(wasEnabled&&!this.range.enabled){v.loop=this.savedNativeLoop;this.stopScheduling();}
      if(this.range.enabled)this.ensureInside(true);
      this.onChange();this.schedule();
    };
    listen('loadedmetadata',metadata);listen('durationchange',metadata);
    listen('timeupdate',()=>this.tick());
    listen('playing',()=>{this.ensureInside(false);this.schedule();});
    listen('play',()=>{this.ensureInside(false);this.schedule();});
    listen('pause',()=>this.stopScheduling());
    listen('seeking',()=>this.stopScheduling());
    listen('seeked',()=>{this.ensureInside(false);this.schedule();});
    listen('ratechange',()=>this.schedule());
    listen('ended',()=>{
      if(!this.range.enabled||!this.range.ready||this.disposed)return;
      this.jumpToStart();
      v.play().catch(()=>{});
      this.schedule();
    });
    this.range.setDuration(v.duration);
  }
  toggle(){
    const r=this.range,v=this.video;
    if(!r.ready||this.disposed)return;
    if(r.enabled){r.enabled=false;v.loop=this.savedNativeLoop;this.stopScheduling();}
    else {
      this.savedNativeLoop=v.loop;v.loop=false;r.enabled=true;
      this.ensureInside(true);this.schedule();
    }
    this.onChange();
  }
  change(which,time){
    this.range.change(which,time);
    this.ensureInside(true);this.schedule();this.onChange();
  }
  seek(time){
    const r=this.range,v=this.video;
    if(!r.ready)return;
    const target=r.clamp(time);
    // At B, paused scrubbing may inspect the boundary; playing restarts at A.
    v.currentTime=r.enabled&&!v.paused&&target>=r.b?r.a:target;
  }
  ensureInside(force){
    const r=this.range,v=this.video;
    if(!r.enabled||!r.ready||this.disposed||(!force&&v.seeking))return;
    if(v.currentTime<r.a||v.currentTime>r.b||((force||!v.paused)&&v.currentTime>=r.b))this.jumpToStart();
  }
  jumpToStart(){
    if(Math.abs(this.video.currentTime-this.range.a)>1e-6)this.video.currentTime=this.range.a;
  }
  tick(){
    if(!this.range.enabled||this.disposed)return;
    this.ensureInside(false);this.schedule();
  }
  stopScheduling(){
    if(this.timer!==null){clearTimeout(this.timer);this.timer=null;}
    if(this.frame!==null){this.video.cancelVideoFrameCallback?.(this.frame);this.frame=null;}
  }
  schedule(){
    this.stopScheduling();
    const v=this.video,r=this.range;
    if(this.disposed||!r.enabled||!r.ready||v.paused||v.seeking||v.ended)return;
    // Use the actual media clock, not accumulated wall time. A short timeout
    // complements timeupdate and frame callbacks, including audio-only tracks.
    const ms=Math.max(15,Math.min(250,(r.b-v.currentTime)*1000/(v.playbackRate||1)));
    this.timer=setTimeout(()=>{this.timer=null;this.tick();},ms);
    if(typeof v.requestVideoFrameCallback==='function'){
      this.frame=v.requestVideoFrameCallback(()=>{this.frame=null;this.tick();});
    }
  }
  destroy(){this.disposed=true;this.stopScheduling();}
}
