// Decides, before first paint, whether this load gets the launch intro. Runs inline in <head> (see layout.tsx), so it is plain ES5 in a string.
// It only ever sets html.fs-splash-pending + data attributes; the SSR/static HTML has no splash markup at all, so link-preview bots, OG scrapers and
// anything that doesn't run JS never see it. Splash.tsx (client) takes over from the class once it mounts.
//
// Rules: skipped for bots, ?splash=off, deep links / share landings (any query param other than standalone, theme, splash, or a path other than /),
// and in standalone for reloads / back-forward. Standalone (Home Screen app): every launch. Browser: once per session.
// ?splash=force|orange|red shows it regardless (red is the default; orange is a preview of the old brand-orange version).
export const SPLASH_BOOT = "(function(){try{" +
  "var d=document.documentElement,l=location,q=new URLSearchParams(l.search),f=q.get('splash');" +
  "if(f==='off'||f==='0')return;" +
  "if(/bot|crawl|spider|slurp|facebookexternalhit|facebot|embedly|iframely|whatsapp|telegram|discord|skypeuripreview|pinterest|vkshare|lighthouse|pagespeed/i.test(navigator.userAgent||''))return;" +
  "var force=f==='force'||f==='orange'||f==='red';" +
  "var sa=navigator.standalone===true||q.has('standalone')||(window.matchMedia&&matchMedia('(display-mode: standalone)').matches);" +
  "if(!force){" +
    "var deep=!(l.pathname==='/'||l.pathname==='/index.html'),k;" +
    "q.forEach(function(v,key){if(key!=='standalone'&&key!=='theme'&&key!=='splash')deep=true});" +
    "if(deep)return;" +
    "if(sa){var nav=performance.getEntriesByType&&performance.getEntriesByType('navigation')[0];if(nav&&(nav.type==='reload'||nav.type==='back_forward'))return}" +
    "else{if(sessionStorage.getItem('fs_splash')==='1')return;sessionStorage.setItem('fs_splash','1')}" +
  "}" +
  "d.classList.add('fs-splash-pending');d.setAttribute('data-fs-splash',f==='orange'?'orange':'red');" +
  "if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)d.setAttribute('data-fs-splash-motion','reduced');" +
"}catch(e){}})();";
