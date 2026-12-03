/* Menu pill di atas  untuk semua halaman. Dipasang di <div id="siteNav"></div> */
(function(){
  const LINKS=[['index.html','Home'],['produk.html','Toko'],['kategori.html','Kategori'],['faq.html','FAQ'],['tools.html','Tools'],['dasboard.html','Dashboard'],['payment.html','Payment'],["Alqur'an.html","Al-Qur'an"]];
  const cur=(location.pathname.split('/').pop()||'index.html');
  const host=document.getElementById('siteNav')||document.body.insertBefore(Object.assign(document.createElement('div'),{id:'siteNav'}),document.body.firstChild);
  host.className='pill'; host.setAttribute('role','navigation'); host.setAttribute('aria-label','Menu utama'); host.textContent='';
  LINKS.forEach(([h,t])=>{ const a=document.createElement('a'); a.href=h; a.textContent=t; if(h===cur||(h==='kategori.html'&&window.STORE_CAT)) a.className='on'; host.appendChild(a); });
  const so=document.createElement('a'); so.href='login.html'; so.textContent='Keluar'; so.className='out-link';
  so.onclick=()=>{ try{ sessionStorage.removeItem('isLoggedIn'); sessionStorage.removeItem('loggedUser'); localStorage.removeItem('session_v1'); }catch(e){} };
  host.appendChild(so);
  document.body.classList.add('has-pill');
  const on=host.querySelector('a.on'); if(on) host.scrollLeft=Math.max(0,on.offsetLeft-(host.clientWidth-on.offsetWidth)/2);
})();
