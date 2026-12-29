'use strict';
// A private token ties each settings window to its opening presentation.
// BroadcastChannel and postMessage carry only validated preferences, never media.
const SettingsProtocol={
  name:'matchplayer-settings-v1',
  origin(){return location.protocol==='file:'?'*':location.origin;},
  token(){return Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');},
  channel(token){try{return new BroadcastChannel(this.name+'-'+token);}catch{return null;}},
  valid(data,token){return data&&data.protocol===this.name&&data.token===token;},
  envelope(token,type,extra={}){return {protocol:this.name,token,type,...extra};}
};
class SettingsBridge {
  constructor(getConfig,apply,onBlocked){
    this.getConfig=getConfig;this.apply=apply;this.onBlocked=onBlocked;
    this.popup=null;this.channel=null;this.token=null;this.lastSave=null;
    window.addEventListener('message',e=>{
      if(!this.popup||e.source!==this.popup)return;
      if(location.protocol!=='file:'&&e.origin!==location.origin)return;
      this.receive(e.data);
    });
  }
  send(type,extra={}){
    const msg=SettingsProtocol.envelope(this.token,type,extra);
    try{this.channel?.postMessage(msg);}catch{}
    try{this.popup?.postMessage(msg,SettingsProtocol.origin());}catch{}
  }
  open(){
    if(this.popup&&!this.popup.closed){try{this.popup.focus();}catch{}return true;}
    this.channel?.close();this.token=SettingsProtocol.token();this.lastSave=null;
    this.channel=SettingsProtocol.channel(this.token);
    if(this.channel)this.channel.onmessage=e=>this.receive(e.data);
    const url=new URL('./settings.html',location.href);
    url.hash=this.token;
    const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
    try{
      this.popup=standalone
        ?window.open(url.href,'matchplayer-settings-'+this.token,'popup,width=560,height=700,resizable=yes,scrollbars=yes')
        :window.open(url.href,'matchplayer-settings-'+this.token);
    }catch{this.popup=null;}
    if(!this.popup){this.channel?.close();this.channel=null;this.onBlocked();return false;}
    return true;
  }
  receive(msg){
    if(!SettingsProtocol.valid(msg,this.token))return;
    if(msg.type==='hello'){
      this.send('state',{config:copyConfig(this.getConfig())});
    }else if(msg.type==='save'&&typeof msg.request==='string'){
      if(this.lastSave?.request===msg.request){this.send('saved',this.lastSave);return;}
      const checked=Prefs.validate(msg.config);
      if(!checked.ok){this.send('invalid',{request:msg.request,errors:checked.errors});return;}
      const persisted=Prefs.save(checked.value);
      this.apply(checked.value);
      this.lastSave={request:msg.request,config:copyConfig(checked.value),persisted};
      this.send('saved',this.lastSave);
    }
  }
}
