/* pagefx.js — transisi halaman bergaya tirai (masuk + keluar). Dipasang di <head>, setelah css/alfari.css */
(function(){
  if(window.PT) return;
  var D=document, de=D.documentElement, N=7;
  var R=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var arrived=false;
  try{ arrived=sessionStorage.getItem('pt_nav')==='1'; sessionStorage.removeItem('pt_nav'); }catch(e){}

  var C=D.createElement('div'); C.id='ptCurtain';
  for(var k=0;k<N;k++){ var s=D.createElement('i'); s.style.setProperty('--i',k); C.appendChild(s); }

  function openCurtain(){
    C.classList.remove('cover','start');
    void C.offsetWidth;
    C.classList.add('open');
    setTimeout(function(){ C.classList.remove('open'); },900);
  }

  /* halaman baru dibuka lewat tirai → mulai tertutup lalu dibuka */
  if(arrived&&!R){
    C.classList.add('start'); de.appendChild(C);
    var go=function(){ requestAnimationFrame(function(){ requestAnimationFrame(openCurtain); }); };
    D.readyState==='loading'?D.addEventListener('DOMContentLoaded',go):go();
    setTimeout(openCurtain,2500); /* pengaman */
  } else { de.appendChild(C); }

  /* dipanggil sebelum pindah halaman; kembalikan lama animasi (ms) */
  function leave(){
    if(R) return 0;
    try{ sessionStorage.setItem('pt_nav','1'); }catch(e){}
    C.classList.remove('open','start'); void C.offsetWidth; C.classList.add('cover');
    return 560+N*55;
  }

  /* kembali dari cache (tombol back) → buka tirai */
  addEventListener('pageshow',function(e){
    if(e.persisted){ C.classList.remove('cover'); try{ sessionStorage.removeItem('pt_nav'); }catch(x){} }
  });

  /* indikator scroll: bar progres di atas + thumb di tepi kanan */
  function bars(){
    var P=D.createElement('div'); P.id='ptProg'; var B=D.createElement('div'); B.id='ptBar';
    D.body.appendChild(P); D.body.appendChild(B); var t;
    function upd(){
      var h=de.scrollHeight, v=innerHeight, y=scrollY||de.scrollTop, m=h-v;
      if(m<=8){ B.classList.remove('on'); P.style.transform='scaleX(0)'; return; }
      P.style.transform='scaleX('+Math.min(1,y/m)+')';
      var th=Math.max(40,v*v/h); B.style.height=th+'px'; B.style.transform='translateY('+((v-th)*y/m)+'px)';
      B.classList.add('on'); clearTimeout(t); t=setTimeout(function(){ B.classList.remove('on'); },900);
    }
    addEventListener('scroll',upd,{passive:true}); addEventListener('resize',upd); upd();
  }
  D.readyState==='loading'?D.addEventListener('DOMContentLoaded',bars):bars();

  /* ---- efek scroll & sentuh ---- */
  function fx(){
    if(R) return;
    var tick=false,last=scrollY,vel=0,idle;
    function frame(){
      tick=false; var y=scrollY, d=Math.abs(y-last); last=y;
      vel=vel*.75+Math.min(80,d)*.25;
      de.style.setProperty('--gy',(-((y*.25)%40)).toFixed(1)+'px');
      de.style.setProperty('--vel',Math.min(1,vel/35).toFixed(2));
      var hi=D.querySelector('.hero img'); if(hi) hi.style.setProperty('--py',Math.max(-28,Math.min(28,-y*.07)).toFixed(1)+'px');
      clearTimeout(idle); idle=setTimeout(function(){ vel=0; de.style.setProperty('--vel','0'); },140);
    }
    addEventListener('scroll',function(){ if(!tick){ tick=true; requestAnimationFrame(frame); } },{passive:true}); frame();

    /* judul/teks/gambar muncul saat masuk layar */
    var SEL='.sub,.badge,.hero img,.hero .row,.page>p,.wrap>p';
    var els=[].filter.call(D.querySelectorAll(SEL),function(e){ return !e.closest('dialog,#siteNav,nav,header.nb-top')&&!e.classList.contains('fx-in'); });
    if('IntersectionObserver' in window&&els.length){
      var io=new IntersectionObserver(function(es){ es.forEach(function(en){ if(en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target); setTimeout(function(t){ t.classList.remove('pt-r','in'); t.style.removeProperty('--d'); },1400,en.target); } }); },{threshold:.08});
      els.forEach(function(e,i){ e.style.setProperty('--d',(i%4)*.08+'s'); e.classList.add('pt-r'); io.observe(e); });
      setTimeout(function(){ els.forEach(function(e){ e.classList.add('in'); }); },3500);
    }
  }
  D.readyState==='loading'?D.addEventListener('DOMContentLoaded',fx):fx();

  window.PT={arrived:arrived&&!R,leave:leave};
})();
