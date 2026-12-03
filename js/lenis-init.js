/* lenis-init.js — smooth scroll memakai Lenis (CDN jsDelivr, versi dipatok). Sentuhan di HP tetap scroll native (paling mulus & hemat baterai). */
(function(){
  'use strict';
  var D=document, de=D.documentElement, V='1.3.17', B='https://cdn.jsdelivr.net/npm/lenis@'+V+'/dist/';
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if((navigator.hardwareConcurrency||4)<=4||(navigator.deviceMemory||8)<=4||matchMedia('(pointer:coarse)').matches) return; /* perangkat ringan/HP: pakai scroll native (paling mulus) */

  function css(h){ var l=D.createElement('link'); l.rel='stylesheet'; l.href=h; D.head.appendChild(l); }
  function js(s,ok){ var e=D.createElement('script'); e.src=s; e.onload=ok; D.head.appendChild(e); }

  /* area yang punya scroll sendiri (dialog, menu samping, kotak chat, textarea) dibiarkan native */
  function nested(node){
    for(var el=node;el&&el!==D.body&&el!==de;el=el.parentElement){
      if(el.nodeType!==1) continue;
      if(el.hasAttribute&&el.hasAttribute('data-lenis-prevent')) return true;
      if(el.tagName==='TEXTAREA'||el.tagName==='DIALOG'||el.id==='navMenu') return true;
      if(el.scrollHeight>el.clientHeight+1){ var o=getComputedStyle(el).overflowY; if(o==='auto'||o==='scroll') return true; }
    }
    return false;
  }

  function boot(){
    if(typeof Lenis==='undefined') return;
    var lenis=new Lenis({
      autoRaf:true, lerp:.12, wheelMultiplier:1, smoothWheel:true,
      anchors:true, stopInertiaOnNavigate:true, prevent:nested
    });
    window.__lenis=lenis;
  }

  function start(){ css(B+'lenis.css'); js(B+'lenis.min.js',boot); }
  D.readyState==='loading'?D.addEventListener('DOMContentLoaded',start):start();
})();
