'use strict';
const I18n = {
  language:'en', bindings:new WeakMap(),
  resolve(pref){
    if(pref==='es'||pref==='en')return pref;
    for(const name of navigator.languages||[navigator.language||'en']){
      const base=name.toLowerCase().split('-')[0];
      if(base==='es'||base==='en')return base;
    }
    return 'en';
  },
  t(key,args={}){
    const s=window.TRANSLATIONS[this.language]?.[key]??window.TRANSLATIONS.en?.[key]??key;
    return s.replace(/\{(\w+)\}/g,(_,k)=>String(args[k]??''));
  },
  bind(el,attr,key,args={}){
    let bindings=this.bindings.get(el);
    if(!bindings){bindings={};this.bindings.set(el,bindings);el.setAttribute('data-i18n-bound','');}
    bindings[attr]={key,args};
    this.paint(el,attr,key,args);
  },
  paint(el,attr,key,args){
    const text=this.t(key,args);
    if(attr==='text')el.textContent=text;else el.setAttribute(attr,text);
  },
  label(el,key,args={}){this.bind(el,'title',key,args);this.bind(el,'aria-label',key,args);},
  apply(pref){
    this.language=this.resolve(pref);
    document.documentElement.lang=this.language;
    for(const el of document.querySelectorAll('[data-i18n]'))this.paint(el,'text',el.dataset.i18n,{});
    for(const el of document.querySelectorAll('[data-i18n-aria]'))this.paint(el,'aria-label',el.dataset.i18nAria,{});
    for(const el of document.querySelectorAll('[data-i18n-bound]')){
      for(const [attr,b] of Object.entries(this.bindings.get(el)||{}))this.paint(el,attr,b.key,b.args);
    }
  }
};
const Theme = {
  apply(pref){
    document.documentElement.dataset.theme=pref;
    const dark=pref==='dark'||(pref==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#121417':'#e9eef4');
  }
};
