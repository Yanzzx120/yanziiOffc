/* showfx-all.js — efek scroll global: judul outline terisi, kartu muncul, objek 3D melayang, marquee, huruf footer */
(function(){
  var D=document; if(window.__sxg||D.getElementById('sx')) return; window.__sxg=1;
  var R=matchMedia('(prefers-reduced-motion: reduce)').matches, S=window.SHOP||{}, vh=innerHeight, tick=false, t0=performance.now();
  var cl=function(v){return Math.max(0,Math.min(1,v));};
  var CARD='.panel,.cat-card,.tool-card,.stat,.service-card,.skill-category,.content-card,.ord,.card';
  var obs=[];
  /* judul */
  var h1=D.querySelector('h1'); if(h1&&!h1.closest('dialog,#siteNav,nav')){ h1.classList.add('sxg-h'); h1.style.setProperty('--f',0); }
  var host=h1&&h1.parentElement; host=host&&host.matches('.wrap,.page')?host:D.querySelector('.wrap,.page');
  /* marquee kategori */
  /* huruf footer */
  var ft=null;
  /* kartu */
  var rv=[]; function scan(){ [].forEach.call(D.querySelectorAll(CARD),function(c){ if(c.__sxg||c.closest('dialog,#siteNav,.sxg-r')&&c.closest('.sxg-r')!==c) return; if(c.getBoundingClientRect().top<vh*.95){ c.__sxg=1; return; } c.__sxg=1; if(!R){ c.classList.add('sxg-r'); c.style.setProperty('--e',0); rv.push(c); } }); }
  function frame(){ tick=false; vh=innerHeight; var y=scrollY, lo=cl((performance.now()-t0)/900);
    if(h1&&h1.classList.contains('sxg-h')) h1.style.setProperty('--f',(R?1:Math.min(lo,cl((vh*.95-h1.getBoundingClientRect().top)/(vh*.4)))).toFixed(3));
    obs.forEach(function(o){ o[0].style.transform='translateY('+(-y*o[1]*.25).toFixed(0)+'px) rotate('+(y*o[1]*.12).toFixed(0)+'deg)'; });
    if(ft) ft.style.setProperty('--e',cl((vh*1.05-ft.getBoundingClientRect().top)/(vh*.45)).toFixed(3));
    rv=rv.filter(function(c){ var e=cl((vh*.95-c.getBoundingClientRect().top)/(vh*.35)); c.style.setProperty('--e',e.toFixed(3)); if(e>=1){ c.classList.remove('sxg-r'); c.style.removeProperty('--e'); return false; } return true; });
  }
  function req(){ if(!tick){ tick=true; requestAnimationFrame(frame); } }
  addEventListener('scroll',req,{passive:true}); addEventListener('resize',req);
  scan(); frame(); var f=0; (function loop(){ if(performance.now()-t0<1000){ frame(); requestAnimationFrame(loop); } })();
  var mo=new MutationObserver(function(){ clearTimeout(mo.t); mo.t=setTimeout(function(){ scan(); req(); },150); }); mo.observe(D.body,{childList:true,subtree:true});
})();
