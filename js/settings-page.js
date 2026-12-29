'use strict';
const token=location.hash.slice(1);
const connectedToken=/^[a-f0-9]{32}$/.test(token);
const channel=connectedToken?SettingsProtocol.channel(token):null;
let saved=Prefs.load(),connected=false,pendingRequest=null,dirty=false,lastStatus=null;
const fields=new Map(),groups=document.getElementById('groups');
const form=document.getElementById('settings-form'),saveBtn=document.getElementById('save');
const resetBtn=document.getElementById('reset'),cancelBtn=document.getElementById('cancel'),status=document.getElementById('settings-status');
function message(key,args={},error=false){
  lastStatus={key,args,error};status.dataset.error=String(error);I18n.bind(status,'text',key,args);
}
function applyLocale(config){
  I18n.apply(config.appearance.language);Theme.apply(config.appearance.theme);
  document.title='MatchPlayer · '+I18n.t('settings');
  if(lastStatus)message(lastStatus.key,lastStatus.args,lastStatus.error);
}
function createForm(){
  for(const [section,defs] of SETTINGS_SCHEMA){
    const detail=document.createElement('details');if(section==='general')detail.open=true;
    const summary=document.createElement('summary');I18n.bind(summary,'text',section);detail.append(summary);
    const container=document.createElement('div');container.className='fields';
    for(const def of defs){
      const [path,label,type,a,b,step]=def;
      const row=document.createElement('div');row.className='field';
      const title=document.createElement('label');title.htmlFor='pref-'+path;I18n.bind(title,'text',label);row.append(title);
      let input;
      if(type==='select'){
        input=document.createElement('select');
        for(const key of a){const opt=document.createElement('option');opt.value=key;I18n.bind(opt,'text',key);input.append(opt);}
      } else if(type==='extensions'||type==='colors'){
        row.classList.add('multiline');input=document.createElement('textarea');input.rows=2;
      } else {
        input=document.createElement('input');
        input.type=type==='bool'?'checkbox':type==='color'?'color':type==='key'?'text':'number';
        if(type==='number'||type==='percent'){input.min=a;input.max=b;input.step=step;}
        if(type==='key'){input.maxLength=1;input.autocomplete='off';}
      }
      input.id=title.htmlFor;input.setAttribute('autocomplete','off');row.append(input);
      if(type==='extensions'||type==='colors'){
        const hint=document.createElement('p');hint.className='hint';I18n.bind(hint,'text',type==='extensions'?'extensionsHelp':'colorsHelp');row.append(hint);
      }
      fields.set(path,{input,def,detail});container.append(row);
    }
    detail.append(container);groups.append(detail);
  }
}
function fill(config){
  for(const [path,{input,def}] of fields){
    const type=def[2],value=Prefs.get(config,path);
    if(type==='bool')input.checked=value;
    else if(type==='percent')input.value=Math.round(value*100);
    else if(Array.isArray(value))input.value=value.join(', ');
    else input.value=value;
    input.removeAttribute('aria-invalid');
  }
}
function draft(){
  const conf=Prefs.defaults();
  for(const [path,{input,def}] of fields){
    const type=def[2];let v=input.value;
    if(type==='number'||type==='percent')v=v.trim()===''?NaN:Number(v)/(type==='percent'?100:1);
    else if(type==='bool')v=input.checked;
    else if(type==='extensions'||type==='colors')v=v.split(/[\s,;]+/).filter(Boolean).map(x=>type==='extensions'?x.replace(/^\./,'').toLowerCase():x);
    else if(type==='key')v=v.trim().toUpperCase();
    Prefs.set(conf,path,v);
  }
  return conf;
}
function setEnabled(){
  saveBtn.disabled=!connected||!!pendingRequest;
  resetBtn.disabled=!connected||!!pendingRequest;
  cancelBtn.disabled=!connected||!!pendingRequest;
  for(const {input} of fields.values())input.disabled=!connected||!!pendingRequest;
}
function send(type,extra={}){
  const msg=SettingsProtocol.envelope(token,type,extra);
  try{channel?.postMessage(msg);}catch{}
  try{window.opener?.postMessage(msg,SettingsProtocol.origin());}catch{}
}
let handshake,timeout;
function receive(msg){
  if(!SettingsProtocol.valid(msg,token))return;
  if(msg.type==='state'&&!connected){
    const result=Prefs.validate(msg.config);if(!result.ok)return;
    connected=true;clearInterval(handshake);saved=result.value;
    fill(saved);applyLocale(saved);setEnabled();message('cancelled');status.textContent='';
  }
  if(msg.type==='saved'&&msg.request===pendingRequest){
    const result=Prefs.validate(msg.config);if(!result.ok)return;
    pendingRequest=null;clearTimeout(timeout);saved=result.value;dirty=false;
    fill(saved);applyLocale(saved);setEnabled();message(msg.persisted?'saved':'savedVolatile',{},!msg.persisted);
  }
  if(msg.type==='invalid'&&msg.request===pendingRequest){
    pendingRequest=null;clearTimeout(timeout);setEnabled();showErrors(msg.errors||[]);
  }
}
function showErrors(errors){
  let first=null;
  for(const {input,def,detail} of fields.values()){
    if(errors.includes(def[1])){input.setAttribute('aria-invalid','true');detail.open=true;first ||= input;}
  }
  message('invalid',{fields:errors.map(x=>I18n.t(x)).join(' · ')},true);first?.focus();
}
document.getElementById('app-version').textContent='v'+APP_VERSION;
document.getElementById('contact-link').href = APP_CONTACT_URL;
createForm();fill(saved);applyLocale(saved);setEnabled();
if(channel)channel.onmessage=e=>receive(e.data);
window.addEventListener('message',e=>{
  if(e.source!==window.opener)return;
  if(location.protocol!=='file:'&&e.origin!==location.origin)return;
  receive(e.data);
});
if(connectedToken){
  message('connecting');let attempts=0;
  const hello=()=>{if(connected)return;if(++attempts>24){clearInterval(handshake);message('disconnected',{},true);return;}send('hello');};
  handshake=setInterval(hello,400);hello();
}else message('disconnected',{},true);
form.addEventListener('input',()=>{
  if(!connected)return;dirty=true;message('pending');
});
resetBtn.addEventListener('click',()=>{fill(Prefs.defaults());dirty=true;message('factoryPending');});
cancelBtn.addEventListener('click',()=>{fill(saved);dirty=false;message('cancelled');});
form.addEventListener('submit',e=>{
  e.preventDefault();if(!connected||pendingRequest)return;
  for(const {input} of fields.values())input.removeAttribute('aria-invalid');
  const checked=Prefs.validate(draft());
  if(!checked.ok){showErrors(checked.errors);return;}
  pendingRequest=SettingsProtocol.token();const request=pendingRequest;
  setEnabled();message('saving');send('save',{request,config:checked.value});
  timeout=setTimeout(()=>{
    if(pendingRequest!==request)return;pendingRequest=null;setEnabled();message('noConnection',{},true);
  },5000);
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>Theme.apply(saved.appearance.theme));
window.addEventListener('languagechange',()=>applyLocale(saved));
