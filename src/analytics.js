// Browser-side GA4 and Google Tag Manager integration. This file is inserted only when the Worker
// has a valid measurement ID, and never on invitation URLs.
(function(){
 const id=document.currentScript.dataset.measurementId;
 const containerId='GTM-PMQ5F5HJ';
 if(!/^G-[A-Z0-9]{4,20}$/.test(id))return;
 const storageKey='rodeoAnalyticsConsentV1';
 const modes=new Set(['bot','party','friend']);
 const events=new Set(['game_started','round_completed','room_created','room_joined','invite_shared']);
 const disableKey='ga-disable-'+id;
 let choice=null,loaded=false,counted=false;
 try{choice=localStorage.getItem(storageKey)}catch{}
 const page=new URL(location.origin+location.pathname);
 const query=new URLSearchParams(location.search);
 // Only ordinary campaign tags are retained. Never send room codes, arbitrary
 // query values, fragments, nicknames, account IDs, or recovery keys.
 for(const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term']){
  const value=query.get(key);
  if(value&&/^[a-zA-Z0-9_-]{1,64}$/.test(value))page.searchParams.set(key,value);
 }
 let referrer='';
 try{if(document.referrer)referrer=new URL(document.referrer).origin+'/'}catch{}
 const context={page_location:page.href,page_referrer:referrer,page_title:document.title};
 const gtag=function(){window.dataLayer.push(arguments)};
 const consent=allow=>({analytics_storage:allow?'granted':'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
 function start(){
  window[disableKey]=false;
  if(!loaded){
   loaded=true;
   window.dataLayer=window.dataLayer||[];
   window.gtag=gtag;
   gtag('consent','default',consent(false));
   gtag('consent','update',consent(true));
   gtag('js',new Date());
   gtag('set',context);
   gtag('config',id,{...context,send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,cookie_flags:'SameSite=Lax;Secure'});
   const script=document.createElement('script');
   script.async=true;script.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(id);
   script.referrerPolicy='no-referrer';document.head.append(script);
   // Initialize the requested GTM container using the same consent-aware dataLayer.
   window.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
   const container=document.createElement('script');
   container.async=true;container.src='https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(containerId);
   container.referrerPolicy='no-referrer';document.head.append(container);
  }else gtag('consent','update',consent(true));
  if(!counted){counted=true;gtag('event','page_view',context)}
 }
 function stop(){
  window[disableKey]=true;
  if(loaded)gtag('consent','update',consent(false));
  // Clear this site's GA cookies; leave login, game and preference storage intact.
  try{for(const entry of document.cookie.split(';')){
   const name=entry.trim().split('=')[0];
   if(name==='_ga'||name.startsWith('_ga_')){
    document.cookie=name+'=; Max-Age=0; path=/; Secure; SameSite=Lax';
    if(location.hostname==='cactusrodeogame.com'||location.hostname.endsWith('.cactusrodeogame.com'))
     document.cookie=name+'=; Max-Age=0; path=/; domain=cactusrodeogame.com; Secure; SameSite=Lax';
   }
  }}catch{}
 }
 window.rodeoAnalytics=(event,mode)=>{
  if(choice==='allow'&&loaded&&events.has(event)&&modes.has(mode))gtag('event',event,{...context,game_mode:mode});
 };
 const banner=document.createElement('section');
 banner.id='rodeo-analytics-banner';banner.setAttribute('aria-label','Analytics preferences');banner.hidden=true;
 banner.innerHTML='<strong>Help improve Cactus Rodeo?</strong><p>Optional Google Analytics and Tag Manager measure visits and game activity. They use cookies. Advertising consent is denied. You can decline and still play free. <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">How Google uses data</a>.</p><div><button type="button" data-choice="deny">Decline</button><button type="button" data-choice="allow">Allow analytics</button></div>';
 // Defer automatic prompting while playing; an explicit settings request still opens it.
 const style=document.createElement('style');
 style.textContent='#rodeo-analytics-banner[hidden],body:has(#game:not([hidden])) #rodeo-analytics-banner:not([data-presentation=requested]){display:none!important}#rodeo-analytics-banner{position:fixed;z-index:9999;bottom:12px;left:12px;width:min(440px,calc(100vw - 24px));padding:14px 17px;border:1px solid #b38c57;border-radius:12px;box-shadow:0 4px 26px #0007;background:#241910;color:#ffe8c0;font:14px/1.45 system-ui,sans-serif}#rodeo-analytics-banner[data-presentation=inline]{position:static;width:min(440px,100%);box-sizing:border-box;margin:16px auto 0}#rodeo-analytics-banner strong{font-size:16px}#rodeo-analytics-banner p{margin:7px 0 11px}#rodeo-analytics-banner a{color:#ffd28a;text-decoration:underline}#rodeo-analytics-banner div{display:flex;gap:8px;flex-wrap:wrap}#rodeo-analytics-banner button{flex:1;min-width:100px;border:1px solid #b38c57;background:#3b2a1b;color:#ffe8c0;padding:8px 10px;border-radius:6px;font:600 13px system-ui,sans-serif;cursor:pointer}#rodeo-analytics-banner button[data-choice=allow]{background:#ffd28a;color:#27160c}.rodeo-analytics-settings{font:inherit;font-size:12px;color:inherit;background:none;border:0;text-decoration:underline;text-underline-offset:2px;cursor:pointer;padding:0 3px}';
 document.head.append(style);
 const lobbyLinks=document.querySelector('#lobby .lobby-resources');
 if(lobbyLinks){banner.dataset.presentation='inline';lobbyLinks.before(banner);}else document.body.append(banner);
 function choose(value){choice=value;try{localStorage.setItem(storageKey,value)}catch{}banner.hidden=true;if(value==='allow')start();else{stop();if(loaded)location.reload();}}
 for(const button of banner.querySelectorAll('[data-choice]'))button.addEventListener('click',()=>choose(button.dataset.choice));
 function settings(container){
  if(!container)return;
  let button=container.querySelector('.rodeo-analytics-settings');
  if(!button){button=document.createElement('button');button.type='button';button.className='rodeo-analytics-settings';button.textContent='Analytics settings';container.append(button);}
  button.addEventListener('click',()=>{const dialog=button.closest('dialog');if(dialog?.open)dialog.close();document.body.append(banner);banner.dataset.presentation='requested';banner.hidden=false;banner.querySelector('button').focus()});
 }
 settings(document.querySelector('.lobby-resources')||document.querySelector('footer nav'));
 settings(document.querySelector('#rules .dialog-content'));
 if(choice==='allow')start();else if(choice==='deny')stop();else banner.hidden=false;
})();
