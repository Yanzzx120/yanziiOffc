/* shell.js — dipasang di semua halaman.
   Semua halaman dimuat di dalam app.html (cangkang) supaya musik latar tidak putus saat pindah halaman. */
(function(){
  var inFrame=false;
  try{ inFrame = window.parent!==window && !!window.parent.__yzShell; }catch(e){}
  /* dibuka langsung (bukan lewat cangkang) -> alihkan ke cangkang */
  if(!inFrame && window.top===window && !/(^|\/)app\.html$/i.test(location.pathname)){
    var rel=(location.pathname.split('/').pop()||'index.html')+location.search+location.hash;
    location.replace('app.html#'+rel);
    return;
  }
  if(!inFrame) return;
  /* tautan keluar situs tanpa target: buka di jendela utama (iframe tidak boleh memuat situs lain) */
  document.addEventListener('click',function(e){
    var a=e.target&&e.target.closest&&e.target.closest('a[href]'); if(!a) return;
    try{ if(a.origin && a.origin!==location.origin && !a.target && /^https?:/.test(a.protocol)) a.target='_top'; }catch(x){}
  },true);
})();
