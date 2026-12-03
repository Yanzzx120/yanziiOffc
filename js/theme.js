/* theme.js — ganti tema siang/malam (tersimpan di perangkat). Dipasang di <head> agar tidak berkedip. */
(function(){
  var K='sx_theme',h=document.documentElement,t='dark',b;
  try{ t=localStorage.getItem(K)||(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'); }catch(e){}
  h.setAttribute('data-theme',t);
  function icon(){ if(!b) return; var l=h.getAttribute('data-theme')==='light'; b.textContent=l?'🌙':'☀️'; b.title=l?'Ganti ke tema malam':'Ganti ke tema siang'; b.setAttribute('aria-label',b.title); }
  function mk(){ if(document.getElementById('themeBtn')) return; b=document.createElement('button'); b.id='themeBtn'; b.type='button';
    b.onclick=function(){ var n=h.getAttribute('data-theme')==='light'?'dark':'light'; h.classList.add('theme-anim'); h.setAttribute('data-theme',n); try{ localStorage.setItem(K,n); }catch(e){} icon(); setTimeout(function(){ h.classList.remove('theme-anim'); },450); };
    document.body.appendChild(b); icon(); }
  addEventListener('storage',function(e){ if(e.key===K&&e.newValue){ h.setAttribute('data-theme',e.newValue); icon(); } });
  document.body?mk():document.addEventListener('DOMContentLoaded',mk);
})();
