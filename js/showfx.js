/* showfx.js — #sx: judul terisi, teks per kata, kartu produk menumpuk, marquee ke samping (CSS), tanpa objek 3D melayang */
(function(){
  var D=document,sx=D.getElementById('sx'); if(!sx) return;
  var S=window.SHOP||{}, cats=(S.cats||[]).slice(), R=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $=function(s,r){return [].slice.call((r||sx).querySelectorAll(s));}, clamp=function(v){return Math.max(0,Math.min(1,v));};
  function el(t,c,h){var e=D.createElement(t); if(c) e.className=c; if(h!=null) e.innerHTML=h; return e;}
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  /* 2 baris ubin, arah berlawanan */
  var tl=$('.sx-tiles')[0];
  if(tl) [0,1].forEach(function(r){ var part=cats.slice(r*6,r*6+6); if(!part.length) return; var row=el('div','sx-row'); row.dataset.dir=r?1:-1;
    part.concat(part).forEach(function(c){ var n=(S.products||[]).filter(function(x){return x.cat===c.id;}).length, t=el('a','sx-t','<i>'+esc(c.icon)+'</i><b>'+esc(c.name)+'</b><span>'+esc(c.desc||'')+'</span>'+(n?'<em>'+n+' produk</em>':'')); t.href=c.id+'.html'; t.style.cssText='--a:'+c.c1+';--b:'+c.c2; row.appendChild(t); }); tl.appendChild(row); });
  /* layanan */
  var sv=$('.sx-svc')[0]; if(sv) cats.slice(0,5).forEach(function(c,i){ var a=el('a','sx-li','<b>0'+(i+1)+'</b><div><h3>'+esc(c.name)+'</h3><p>'+esc(c.desc)+'</p></div>'); a.href=c.id+'.html'; sv.appendChild(a); });
  /* produk: 6 kartu menumpuk */
  var st=$('.sx-stk')[0];
  if(st) [[4,'Apps Premium'],[0,'Hosting & Server'],[7,'Script & Bot'],[1,'VPS'],[2,'Panel'],[5,'Jasa Developer']].forEach(function(x,i){ var c=cats[x[0]]; if(!c) return;
    var d=el('div','sx-c','<div class="sx-ch"><b>0'+(i+1)+'</b><div>'+esc(x[1])+'<small>'+esc(c.desc)+'</small></div><a class="sx-pill" href="'+esc(c.id)+'.html">Lihat Produk</a></div><div class="sx-ci"><i>'+esc(c.icon)+'</i><i>'+esc(cats[(x[0]+1)%cats.length].icon)+'</i></div>');
    d.style.cssText='--i:'+i+';--a:'+c.c1+';--b:'+c.c2; st.appendChild(d); });
  /* teks per kata */
  $('.sx-tx').forEach(function(p){ p.innerHTML=p.textContent.trim().split(/\s+/).map(function(w){return '<span>'+esc(w)+'</span>';}).join(' '); });
  /* bubble testimoni: bukti pembelian + ulasan asli */
  var tr=$('.sx-tr>div')[0];
  window.sxReviews=function(rv){ if(!tr) return; var L=[];
    (rv||S.reviews||[]).forEach(function(r){ if(r&&r.text) L.push('<em>'+esc((r.name||'?').charAt(0).toUpperCase())+'</em><div>'+esc(r.text)+'<b>'+esc((r.name||'Pembeli')+(r.product?', '+r.product:''))+'</b></div>'); });
    (S.proofs||[]).forEach(function(p){ if(p&&p.img) L.push('<img src="'+esc(p.img)+'" alt="" loading="lazy"><div>'+esc(p.caption||'Bukti pembelian')+'<b>Terverifikasi'+(p.date?' • '+esc(p.date):'')+'</b></div>'); });
    if(!L.length) L.push('<em>⭐</em><div>Ulasan pembeli akan tampil di sini.<b>yanziiOffc</b></div>');
    var half=[]; while(half.length<8) half=half.concat(L); var all=half.concat(half);
    tr.innerHTML=all.map(function(h){return '<div class="sx-b">'+h+'</div>';}).join(''); };
  window.sxReviews();
  var big=$('.big')[0]; if(big) big.innerHTML='YANZII'.split('').map(function(c){return '<span>'+c+'</span>';}).join('');
  /* bukti pembelian: geser ke samping (native) */
  var pg=D.getElementById('pfGrid'); if(pg&&pg.querySelector('.pf')&&!pg.parentNode.classList.contains('pf-roll')){ var rl=el('div','pf-roll'); pg.parentNode.insertBefore(rl,pg); rl.appendChild(pg); }
  /* mesin scroll ringan */
  var vh=innerHeight, tick=false;
  function sb(){ sx.style.setProperty('--sbw',(innerWidth-D.documentElement.clientWidth)+'px'); }
  function frame(){ tick=false; if(R) return; vh=innerHeight;
    $('.sx-hd').forEach(function(h){ h.style.setProperty('--f',clamp((vh*.95-h.getBoundingClientRect().top)/(vh*.55)).toFixed(3)); });
    var hero=$('.sx-hero')[0], im=hero&&$('.im',hero)[0]; if(im){ var hp=clamp(-hero.getBoundingClientRect().top/vh); im.style.setProperty('--py',(-hp*140)+'px'); im.style.setProperty('--sc',(1+hp*.15).toFixed(3)); }
    $('.sx-tx').forEach(function(p){ var r=p.getBoundingClientRect(), q=clamp((vh-r.top)/(vh+r.height)), sp=$('span',p), t=clamp((q-.3)/.35)*sp.length; sp.forEach(function(s,i){ s.style.setProperty('--w',clamp(t-i).toFixed(2)); }); });
    $('.sx-li,.sx-ft .big').forEach(function(e){ e.style.setProperty('--e',clamp((vh*.95-e.getBoundingClientRect().top)/(vh*.4)).toFixed(3)); });
    var cs=$('.sx-c'); cs.forEach(function(c,i){ var n=cs[i+1]; if(!n) return; var d=clamp((n.getBoundingClientRect().top-(parseFloat(getComputedStyle(n).top)||0))/(vh*.7)); c.style.setProperty('--k',(0.94+0.06*d).toFixed(3)); });
  }
  function req(){ if(!tick){ tick=true; requestAnimationFrame(frame); } }
  addEventListener('scroll',req,{passive:true}); addEventListener('resize',function(){ sb(); req(); }); sb(); frame();
  if(R) $('.sx-hd').forEach(function(h){ h.style.setProperty('--f',1); });
})();
