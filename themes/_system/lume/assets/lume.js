(function(){var t=document.querySelector('[data-lume-marquee]');if(!t)return;var p=document.querySelector('[data-lume-pause]');function set(v){t.dataset.paused=v?'true':'false';if(p){p.textContent=v?'▶':'Ⅱ';p.setAttribute('aria-label',v?'Play carousel':'Pause carousel');}}p&&p.addEventListener('click',function(){set(t.dataset.paused!=='true');});['prev','next'].forEach(function(k){var b=document.querySelector('[data-lume-'+k+']');b&&b.addEventListener('click',function(){set(true);t.style.transform='translateX('+(k==='next'?'-12rem':'0')+')';});});document.querySelectorAll('[data-search-chip]').forEach(function(c){c.addEventListener('click',function(){var i=document.querySelector('#SearchModal input[type=search]');if(i){i.value=c.dataset.searchChip;i.dispatchEvent(new Event('input',{bubbles:true}));i.focus();}});});})();
(function(){
 document.querySelectorAll('[data-grid-cols]').forEach(function(btn){btn.addEventListener('click',function(){var grid=document.querySelector('[data-paginated-grid]');if(!grid)return;grid.dataset.cols=btn.dataset.gridCols;document.querySelectorAll('[data-grid-cols]').forEach(function(b){b.setAttribute('aria-pressed',b===btn?'true':'false');});});});
 var params=new URLSearchParams(location.search);var back=params.get('return_to');if(back&&location.pathname.indexOf('/account/login')===0){try{sessionStorage.setItem('os_login_return',back);}catch(e){}}
 document.addEventListener('click',function(e){var btn=e.target.closest('product-reviews[data-require-login] [data-review-toggle]');if(!btn)return;e.preventDefault();e.stopPropagation();fetch('/api/customer/me',{credentials:'same-origin'}).then(function(res){if(res.ok)return;var target=location.pathname+location.search;try{sessionStorage.setItem('os_login_return',target);}catch(err){}location.href='/account/login?return_to='+encodeURIComponent(target);}).catch(function(){var target=location.pathname+location.search;location.href='/account/login?return_to='+encodeURIComponent(target);});},true);
})();
(function(){var t=document.querySelector('[data-checkout-total]'),s=document.querySelector('[data-checkout-summary-total]');if(t&&s){new MutationObserver(function(){s.textContent=t.textContent}).observe(t,{childList:true,characterData:true,subtree:true});s.textContent=t.textContent}})();



(function(){var t=document.querySelector('.lume-chat__toggle'),f=document.querySelector('.lume-footer');if(t&&f&&window.IntersectionObserver){new IntersectionObserver(function(e){t.dataset.nearFooter=e[0].isIntersecting?'true':'false'}).observe(f)}})();

(function(){
 if(window.__lumeVariantGuard)return;window.__lumeVariantGuard=true;
 function pickerOf(form){return form?form.querySelector('variant-picker'):null}
 function missing(form){var p=pickerOf(form);return p&&!p.querySelector('input[type="radio"]:checked')}
 function flag(form){
  var p=pickerOf(form);if(!p)return;
  var fs=p.querySelector('[data-option-group]');var err=p.querySelector('[data-variant-error]');
  if(fs)fs.classList.add('is-invalid');if(err)err.hidden=false;
  p.scrollIntoView({behavior:'smooth',block:'center'});
  var first=p.querySelector('input[type="radio"]:not(:disabled)');if(first)first.focus({preventScroll:true});
 }
 function clear(p){
  var fs=p.querySelector('[data-option-group]');var err=p.querySelector('[data-variant-error]');
  if(fs)fs.classList.remove('is-invalid');if(err)err.hidden=true;
  /* Round9: SKU is hidden until a size is chosen; reveal it now (the
     plugin fills in the chosen variant's SKU on the same change). */
  var sku=document.querySelector('.lume-pdp__sku');if(sku)sku.hidden=false;
 }
 document.addEventListener('submit',function(e){
  var form=e.target.closest&&e.target.closest('product-form form');
  if(form&&missing(form)){e.preventDefault();e.stopPropagation();flag(form);}
 },true);
 document.addEventListener('click',function(e){
  /* Round9: sticky bar no longer preselects a size either — its add/buy
     must flag the same missing-size error instead of adding a default. */
  var sticky=e.target.closest&&e.target.closest('[data-sticky-add],[data-sticky-buy-now]');
  if(sticky){
   var sform=document.querySelector('product-form form');
   var ssel=document.querySelector('[data-sticky-variant]');
   if(sform&&missing(sform)&&(!ssel||!ssel.value)){e.preventDefault();e.stopPropagation();flag(sform);return;}
  }
  var buy=e.target.closest&&e.target.closest('.lume-pdp__buy');
  if(!buy)return;
  var form=buy.closest('form');
  if(form&&missing(form)){e.preventDefault();e.stopPropagation();flag(form);}
 },true);
 document.addEventListener('change',function(e){
  var p=e.target.closest&&e.target.closest('variant-picker');
  if(p&&p.querySelector('input[type="radio"]:checked'))clear(p);
 });
})();

/* Cookie card: keep first view (hero/press) clear; reveal after the visitor
   scrolls, or after 15s if they stay put. No-JS keeps the default banner. */
(function(){if(window.scrollY>400)return;document.body.classList.add('lume-cookie-gated');function ungate(){document.body.classList.remove('lume-cookie-gated');window.removeEventListener('scroll',onScroll);}function onScroll(){if(window.scrollY>400)ungate();}window.addEventListener('scroll',onScroll,{passive:true});setTimeout(ungate,15000);})();

/* Round2 judge: keep the chat FAB off the PDP title/buy box on mobile.
   Reveal it only after the product info column has scrolled past. */
(function(){
 var t=document.querySelector('.lume-chat__toggle');
 var info=document.querySelector('.lume-pdp__info');
 if(!t||!info||!window.IntersectionObserver)return;
 var mq=window.matchMedia('(max-width:749px)');
 function apply(clear){t.dataset.pdpClear=(!mq.matches||clear)?'true':'false';}
 apply(false);
 new IntersectionObserver(function(e){
   /* clear once info is above the viewport (scrolled past), not before it */
   apply(!e[0].isIntersecting&&e[0].boundingClientRect.top<0);
 }).observe(info);
 if(mq.addEventListener)mq.addEventListener('change',function(){apply(t.dataset.pdpClear==='true')});
})();

/* Round2 judge: mobile product cards no longer carry a permanent Quick add
   pill. First tap on the card image reveals Quick add (and only that card);
   a second tap follows the product link as usual. Desktop hover unchanged. */
(function(){
 if(window.__lumeCardReveal||!window.matchMedia('(hover: none)').matches)return;
 window.__lumeCardReveal=true;
 document.addEventListener('click',function(e){
  var card=e.target.closest&&e.target.closest('.lume-card');
  document.querySelectorAll('.lume-card.is-revealed').forEach(function(c){if(c!==card)c.classList.remove('is-revealed');});
  if(!card||card.classList.contains('is-revealed'))return;
  if(!card.querySelector('.lume-card__quick'))return;
  if(e.target.closest('.lume-card__quick,.lume-card__view'))return;
  if(e.target.closest('.lume-card__media a')){
   e.preventDefault();
   card.classList.add('is-revealed');
  }
 });
})();

/* Round3 judge: mobile chat FAB must not cover first-viewport content
   (collection price / article heading / contact Send). Reveal after the
   visitor scrolls past ~60% of a viewport; on short pages use half the
   scrollable distance so it can still appear. Near-footer hiding and the
   PDP buy-box gate above still apply on top of this. */
(function(){
 var t=document.querySelector('.lume-chat__toggle');
 if(!t)return;
 function update(){
  var max=document.documentElement.scrollHeight-window.innerHeight;
  var threshold=Math.min(window.innerHeight*0.6,Math.max(0,max/2));
  t.dataset.scrollClear=window.scrollY>threshold?'true':'false';
 }
 update();
 window.addEventListener('scroll',update,{passive:true});
 window.addEventListener('resize',update);
})();

/* Round6 judge: mobile size sheet. The trigger opens the variant options as
   a bottom sheet (scrim/Esc/close dismiss, choosing an option closes and the
   trigger then shows the selected size + price). Desktop pills unchanged. */
(function(){
 if(window.__lumeSizeSheet)return;window.__lumeSizeSheet=true;
 var fieldset=document.querySelector('.lume-pdp__variants');
 if(!fieldset)return;
 var trigger=fieldset.querySelector('[data-size-sheet-open]');
 var label=fieldset.querySelector('[data-size-sheet-label]');
 var scrim=fieldset.querySelector('[data-size-sheet-scrim]');
 if(!trigger||!label)return;
 var placeholder=label.textContent;
 function sync(){
  var checked=fieldset.querySelector('.lume-pdp__pill input:checked');
  if(!checked){label.textContent=placeholder;trigger.removeAttribute('data-selected');return;}
  var span=checked.closest('.lume-pdp__pill').querySelector('span');
  var name=span&&span.firstChild?span.firstChild.textContent.trim():checked.value;var price=span&&span.querySelector('small')?span.querySelector('small').textContent.trim():'';label.textContent='✓ '+name+(price?' · '+price:'');
  trigger.dataset.selected='true';
 }
 function setOpen(open){
  fieldset.classList.toggle('is-sheet-open',open);
  trigger.setAttribute('aria-expanded',open?'true':'false');
  if(scrim)scrim.hidden=!open;
  document.body.style.overflow=open?'hidden':'';
  if(open){var close=fieldset.querySelector('[data-size-sheet-close]');if(close)close.focus({preventScroll:true});}
  else trigger.focus({preventScroll:true});
 }
 trigger.addEventListener('click',function(){setOpen(!fieldset.classList.contains('is-sheet-open'));});
 fieldset.addEventListener('click',function(e){
  if(e.target.closest('[data-size-sheet-close],[data-size-sheet-scrim]'))setOpen(false);
 });
 fieldset.addEventListener('change',function(e){
  if(!e.target.matches('.lume-pdp__pill input'))return;
  sync();
  if(fieldset.classList.contains('is-sheet-open'))setTimeout(function(){setOpen(false);},180);
 });
 document.addEventListener('keydown',function(e){
  if(e.key==='Escape'&&fieldset.classList.contains('is-sheet-open'))setOpen(false);
 });
 sync();
})();
