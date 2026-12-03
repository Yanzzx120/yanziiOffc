/* stack-split.js — kartu produk menumpuk, lalu membelah ke grid saat digeser (scroll) / diketuk / di-swipe */
(function(){
  var g=document.getElementById('grid'); if(!g||matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var st=document.createElement('style'); st.textContent=
   '.sps-host{position:relative}'+
   '.pcard.sps{position:relative;will-change:translate,rotate,scale;box-shadow:0 12px 30px rgba(0,0,0,.45);cursor:pointer}'+
   '.sps-go .pcard.sps{transition:translate .85s cubic-bezier(.2,.85,.25,1),rotate .85s cubic-bezier(.2,.85,.25,1),scale .85s ease;transition-delay:calc(var(--i)*35ms)}'+
   '.sps-hint{width:fit-content;margin:14px auto -6px;padding:8px 16px;border-radius:99px;border:1.5px dashed var(--bd2,#38bdf8);font-size:13px;font-weight:700;color:var(--mut,#9fb3c8);animation:spsp 1.6s ease-in-out infinite}'+
   '@keyframes spsp{50%{transform:translateY(-4px)}}';
  document.head.appendChild(st);
  var hint=document.createElement('div'); hint.className='sps-hint'; hint.textContent='👆 Geser atau ketuk untuk membelah';
  g.parentNode.insertBefore(hint,g);
  var cards=[],geo=[],done=true,forcing=false,lastP=0,tick=false,vh=innerHeight,tmr=0,px=0,py=0;
  var cl=function(v){return Math.max(0,Math.min(1,v));};
  function measure(){ var gw=g.clientWidth; geo=cards.map(function(c,i){ return {dx:(gw-c.offsetWidth)/2-c.offsetLeft, dy:14+Math.min(i,6)*4-c.offsetTop, r:((i*53)%17-8)*.9}; }); }
  function write(p){ var n=cards.length; lastP=p; cards.forEach(function(c,i){ var q=cl((p-(i/n)*.35)/.65), e=1-Math.pow(1-q,3), o=geo[i]; if(!o) return;
    c.style.translate=(o.dx*(1-e)).toFixed(1)+'px '+(o.dy*(1-e)).toFixed(1)+'px'; c.style.rotate=(o.r*(1-e)).toFixed(2)+'deg'; c.style.scale=(.94+.06*e).toFixed(3); }); }
  function finish(){ done=true; forcing=false; clearTimeout(tmr); cards.forEach(function(c){ c.classList.remove('sps'); c.style.translate=c.style.rotate=c.style.scale=c.style.zIndex=''; }); g.classList.remove('sps-go'); hint.style.display='none'; }
  function split(){ if(done||forcing) return; forcing=true; g.classList.add('sps-go'); cards.forEach(function(c){ c.style.translate='0px 0px'; c.style.rotate='0deg'; c.style.scale='1'; }); tmr=setTimeout(finish,950+cards.length*35); }
  function frame(){ tick=false; if(done||forcing) return; vh=innerHeight; var p=cl((vh*.92-g.getBoundingClientRect().top)/(vh*.5)); if(p>=1) finish(); else write(p); }
  function req(){ if(!tick){ tick=true; requestAnimationFrame(frame); } }
  function setup(){ clearTimeout(tmr); cards=[].slice.call(g.querySelectorAll('.pcard')); forcing=false;
    if(cards.length<2){ finish(); return; }
    g.classList.remove('sps-go'); g.classList.add('sps-host'); done=false; hint.style.display='';
    cards.forEach(function(c,i){ c.classList.add('sps'); c.style.setProperty('--i',i); c.style.zIndex=cards.length-i; });
    measure(); vh=innerHeight;
    if(g.getBoundingClientRect().top<vh*.55){ write(0); requestAnimationFrame(function(){ requestAnimationFrame(split); }); } else frame(); }
  g.addEventListener('click',function(e){ if(done) return; if(lastP>=.8&&!forcing){ finish(); return; } e.preventDefault(); e.stopPropagation(); split(); },true);
  g.addEventListener('pointerdown',function(e){ px=e.clientX; py=e.clientY; });
  g.addEventListener('pointermove',function(e){ if(!done&&!forcing&&e.buttons&&Math.hypot(e.clientX-px,e.clientY-py)>16) split(); });
  addEventListener('scroll',req,{passive:true});
  addEventListener('resize',function(){ if(!done&&!forcing){ measure(); req(); } });
  new MutationObserver(function(){ clearTimeout(setup.t); setup.t=setTimeout(setup,40); }).observe(g,{childList:true});
  setup();
})();
