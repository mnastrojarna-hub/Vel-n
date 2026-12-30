var MG=window.MG||{};window.MG=MG;MG._edgeHeaders=MG._edgeHeaders||async function(){/* 2026-10-11: edge doklady (scan/save) — JWT přihlášeného zákazníka, host jen apikey + booking_id */var h={"Content-Type":"application/json",apikey:window.MOTOGO_CONFIG.SUPABASE_ANON_KEY};try{var s=window.sb&&window.sb.auth?(await window.sb.auth.getSession()).data.session:null;s&&s.access_token&&(h.Authorization="Bearer "+s.access_token)}catch(x){}return h};
(function(){
/* Focení dokladů (2026-12-30): plná fotka z foťáku tam, kde to prohlížeč umí (jinak snímek z videa až 4K),
   výřez přesně podle rámečku na obrazovce, nejvýš 2400 bodů, náhled „Použít / Vyfotit znovu“ a měření ostrosti.
   Stejné měření má appka (doc_photo_quality.dart) i Velín (docPhotoQuality.js). Nic z toho zákazníka neblokuje. */
var MAX=2400,Q=.9,BURST=5,KEEP=3;
function T(k,p,f){try{var v=window.MG&&window.MG.t?window.MG.t(k,p):k;return v&&v!==k?v:f||k}catch(e){return f||k}}
function hasIC(){return typeof window.ImageCapture==="function"}
function mk(w,h){var c=document.createElement("canvas");c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c}
/* Výřez zdroje do plátna, nejdelší strana nejvýš MAX, nikdy nezvětšovat. */
function draw(src,r){var k=Math.min(1,MAX/Math.max(r.w,r.h)),c=mk(r.w*k,r.h*k),x=c.getContext("2d");try{x.imageSmoothingEnabled=!0,x.imageSmoothingQuality="high"}catch(e){}x.drawImage(src,r.x,r.y,r.w,r.h,0,0,c.width,c.height);return c}
function b64(c){return c.toDataURL("image/jpeg",Q).split(",")[1]}
/* Ostrost: šířka 640, rozptyl |Laplace| / rozptyl jasu × 100; rozmazané = jas má rozptyl ≥ 36 a skóre < 4. */
function blur(src){try{var sw=src.width||src.videoWidth,sh=src.height||src.videoHeight;if(!sw||!sh)return{score:-1,blurry:!1};var w=Math.min(640,sw),h=Math.max(1,Math.round(sh*w/sw)),c=mk(w,h),x=c.getContext("2d");x.drawImage(src,0,0,w,h);var d=x.getImageData(0,0,w,h).data,g=new Float32Array(w*h),i,j=0;for(i=0;i<d.length;i+=4)g[j++]=.299*d[i]+.587*d[i+1]+.114*d[i+2];var sl=0,sl2=0,sg=0,sg2=0,n=0,y,xx,k,v,l;for(y=1;y<h-1;y++)for(xx=1;xx<w-1;xx++){k=y*w+xx;v=g[k];l=Math.abs(4*v-g[k-1]-g[k+1]-g[k-w]-g[k+w]);sl+=l;sl2+=l*l;sg+=v;sg2+=v*v;n++}if(!n)return{score:-1,blurry:!1};var V=sl2/n-sl/n*(sl/n),S=sg2/n-sg/n*(sg/n),sc=100*V/Math.max(S,1);return{score:sc,blurry:S>=36&&sc<4}}catch(e){return{score:-1,blurry:!1}}}
function decode(blob){if(window.createImageBitmap)return window.createImageBitmap(blob,{imageOrientation:"from-image"}).catch(function(){return window.createImageBitmap(blob)}).catch(function(){return viaImg(blob)});return viaImg(blob)}
function viaImg(blob){return new Promise(function(ok,no){var u=URL.createObjectURL(blob),im=new Image;im.onload=function(){try{URL.revokeObjectURL(u)}catch(e){}ok(im)};im.onerror=function(){try{URL.revokeObjectURL(u)}catch(e){}no(new Error("decode"))};im.src=u})}
/* Soubor (galerie / systémový foťák) → JPEG base64, nejdelší strana MAX. */
function fileB64(f){return decode(f).then(function(im){var w=im.width,h=im.height;if(!w||!h)throw new Error("size");return b64(draw(im,{x:0,y:0,w:w,h:h}))})}
function nativeCam(cb){var a=document.createElement("input");a.type="file",a.accept="image/*",a.setAttribute("capture","environment"),a.style.display="none",document.body.appendChild(a),a.onchange=function(){var n=a.files&&a.files[0];document.body.removeChild(a),n?fileB64(n).then(function(t){cb([t])}).catch(function(){cb([])}):cb([])},a.click()}
MG._rezPickFromGallery=function(cb){var a=document.createElement("input");a.type="file",a.accept="image/*,.pdf",a.style.display="none",document.body.appendChild(a),a.onchange=function(){var n=a.files&&a.files[0];document.body.removeChild(a),n?n.type&&-1!==n.type.indexOf("image")?fileB64(n).then(function(t){cb(t,n)}).catch(function(){cb(null,n)}):cb(null,n):cb(null,null)},a.click()};
/* Rámeček na obrazovce → obdélník ve zdroji videa (video je „cover“), s rezervou 4 % šířky. */
MG._rezCamCrop=function(fr,vr,vw,vh,pad){var s=Math.max(vr.width/vw,vr.height/vh),dx=(vr.width-vw*s)/2,dy=(vr.height-vh*s)/2,w=fr.width/s,h=fr.height/s,m=w*(null==pad?.04:pad),x=(fr.left-vr.left-dx)/s-m,y=(fr.top-vr.top-dy)/s-m;w+=2*m;h+=2*m;var x2=Math.min(vw,x+w),y2=Math.min(vh,y+h);x=Math.max(0,x);y=Math.max(0,y);return{x:Math.round(x),y:Math.round(y),w:Math.round(x2-x),h:Math.round(y2-y)}};
/* Obdélník z videa → fotka; video bereme jako vystředěný výřez fotky (chyba jde k větší rezervě). */
MG._rezCamToPhoto=function(r,vw,vh,pw,ph){var k=Math.min(pw/vw,ph/vh),ox=(pw-vw*k)/2,oy=(ph-vh*k)/2,x=Math.max(0,ox+r.x*k),y=Math.max(0,oy+r.y*k),x2=Math.min(pw,ox+(r.x+r.w)*k),y2=Math.min(ph,oy+(r.y+r.h)*k);return{x:Math.round(x),y:Math.round(y),w:Math.round(x2-x),h:Math.round(y2-y)}};
MG._rezCamBlur=blur;
function still(track){return new Promise(function(ok){var done=!1,fin=function(v){done||(done=!0,ok(v))};setTimeout(function(){fin(null)},4e3);try{var ic=new window.ImageCapture(track),go=function(o){ic.takePhoto(o).then(fin,function(){o?ic.takePhoto().then(fin,function(){fin(null)}):fin(null)})};ic.getPhotoCapabilities?ic.getPhotoCapabilities().then(function(c){go(c&&c.fillLightMode&&-1!==c.fillLightMode.indexOf("off")?{fillLightMode:"off"}:void 0)},function(){go()}):go()}catch(e){fin(null)}})}
function wait(ms){return new Promise(function(r){setTimeout(r,ms)})}
MG._rezOpenCamera=function(type,cb){
if(!(navigator&&navigator.mediaDevices&&navigator.mediaDevices.getUserMedia&&window.HTMLCanvasElement&&mk(1,1).getContext))return nativeCam(cb);
var ov=document.createElement("div");ov.id="rez-cam-overlay";
ov.innerHTML='<div class="rez-cam-bg"></div><video class="rez-cam-video" autoplay playsinline muted></video><div class="rez-cam-mask"><div class="rez-cam-frame"'+("passport"===type?' style="aspect-ratio:1.42/1"':"")+'><div class="rez-cam-corner tl"></div><div class="rez-cam-corner tr"></div><div class="rez-cam-corner bl"></div><div class="rez-cam-corner br"></div></div></div><div class="rez-cam-top"><button type="button" class="rez-cam-close" aria-label="'+T("rez.cam.close")+'">&times;</button><div class="rez-cam-title">'+T("dl"!==type?"rez.cam.docs.id":"rez.cam.docs.license")+'</div></div><div class="rez-cam-hint">'+T("rez.cam.hint")+'</div><div class="rez-cam-bottom"><button type="button" class="rez-cam-shoot"><span class="rez-cam-shoot-inner"></span><span class="rez-cam-shoot-label">'+T("rez.cam.shoot")+'</span></button><div class="rez-cam-progress" style="display:none"><div class="rez-cam-progress-track"><div class="rez-cam-progress-bar"></div></div><div class="rez-cam-progress-text">'+T("rez.cam.progress")+'</div></div></div><div class="rez-cam-preview" style="display:none"><div class="rez-cam-preview-q">'+T("rez.cam.check",null,"Je doklad celý a dá se přečíst?")+'</div><img class="rez-cam-preview-img" alt=""><div class="rez-cam-warn" style="display:none">'+T("rez.cam.blurry",null,"Fotka vypadá rozmazaně. Zkuste to znovu — držte telefon v klidu a počkejte na zaostření.")+'</div><div class="rez-cam-actions"><button type="button" class="rez-cam-retake">'+T("rez.cam.retake",null,"Vyfotit znovu")+'</button><button type="button" class="rez-cam-use">'+T("rez.cam.use",null,"Použít fotku")+"</button></div></div>";
document.body.appendChild(ov);
var q=function(s){return ov.querySelector(s)},video=q(".rez-cam-video"),frame=q(".rez-cam-frame"),shoot=q(".rez-cam-shoot"),prog=q(".rez-cam-progress"),bar=q(".rez-cam-progress-bar"),ptxt=q(".rez-cam-progress-text"),prev=q(".rez-cam-preview"),pimg=q(".rez-cam-preview-img"),warn=q(".rez-cam-warn"),stream=null,closed=!1,busy=!1,noStill=!1,usedStill=!1,result=null;
function close(){if(!closed){closed=!0;try{window.MG&&(window.MG._rezCamClose=null)}catch(e){}try{stream&&stream.getTracks().forEach(function(t){t.stop()})}catch(e){}try{ov.parentNode&&ov.parentNode.removeChild(ov)}catch(e){}}}
q(".rez-cam-close").addEventListener("click",function(){close(),cb([])});
try{history.pushState({mgRezCam:1},"",location.href)}catch(e){}
try{window.MG&&(window.MG._rezCamClose=function(){close(),cb([])})}catch(e){}
var base={facingMode:{ideal:"environment"}},hi=hasIC()?{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}}:{facingMode:{ideal:"environment"},width:{ideal:3840},height:{ideal:2160}};
function start(s){if(closed){try{s.getTracks().forEach(function(t){t.stop()})}catch(e){}return}stream=s,video.srcObject=s;try{var t=s.getVideoTracks()[0];if(t&&t.getCapabilities){var a=t.getCapabilities(),n=[];a.focusMode&&-1!==a.focusMode.indexOf("continuous")&&n.push({focusMode:"continuous"}),a.exposureMode&&-1!==a.exposureMode.indexOf("continuous")&&n.push({exposureMode:"continuous"}),n.length&&t.applyConstraints({advanced:n}).catch(function(){})}}catch(e){}}
navigator.mediaDevices.getUserMedia({audio:!1,video:hi}).then(start,function(e){var n=e&&e.name||"";if("NotAllowedError"===n||"SecurityError"===n||"NotFoundError"===n)throw e;return navigator.mediaDevices.getUserMedia({audio:!1,video:base}).then(start)}).catch(function(){close(),nativeCam(cb)});
function step(n){bar.style.width=Math.round(100*n/BURST)+"%";ptxt.textContent=T("rez.cam.frame",{n:n},"Snímek "+n+"/"+BURST)}
function vidRect(){var vw=video.videoWidth||1280,vh=video.videoHeight||720;return{vw:vw,vh:vh,r:MG._rezCamCrop(frame.getBoundingClientRect(),video.getBoundingClientRect(),vw,vh)}}
async function capture(){
var list=[],g=vidRect();if(g.r.w<50||g.r.h<30)g.r={x:0,y:0,w:g.vw,h:g.vh};
await wait(250);
var track=null;try{track=stream&&stream.getVideoTracks()[0]}catch(e){}
usedStill=!1;
if(track&&hasIC()&&!noStill){try{var bl=await still(track);if(bl&&!closed){var im=await decode(bl),pw=im.width,ph=im.height;if(pw&&ph&&pw>=ph==g.vw>=g.vh&&pw>=g.vw&&ph>=g.vh){var pr=MG._rezCamToPhoto(g.r,g.vw,g.vh,pw,ph);if(pr.w>=200&&pr.h>=120){var pc=draw(im,pr),pb=blur(pc);list.push({b64:b64(pc),score:pb.score,blurry:pb.blurry,still:!0});usedStill=!0}}try{im.close&&im.close()}catch(e){}}}catch(e){}}
var n=usedStill?2:BURST,fr=[];
for(var i=0;i<n&&!closed;i++){var c=draw(video,g.r),s=blur(c);fr.push({b64:b64(c),score:s.score,blurry:s.blurry});step(usedStill?BURST-n+i+1:i+1);i<n-1&&await wait(350)}
fr.sort(function(a,b){return b.score-a.score});
/* Fotka první; když je rozmazaná a snímek z videa ne, jde první ostrý snímek. */
if(usedStill&&list[0].blurry&&fr[0]&&!fr[0].blurry)list=[fr[0],list[0]];else list=list.concat(fr);
return list.slice(0,KEEP)}
shoot.addEventListener("click",function(){if(busy||closed)return;busy=!0;shoot.disabled=!0;shoot.style.opacity=".5";prog.style.display="flex";step(0);
capture().then(function(list){if(closed)return;if(!list.length){close();cb([]);return}result=list;pimg.src="data:image/jpeg;base64,"+list[0].b64;warn.style.display=list[0].blurry?"block":"none";prev.style.display="flex"},function(){if(!closed){close();nativeCam(cb)}})});
q(".rez-cam-retake").addEventListener("click",function(){usedStill&&(noStill=!0);result=null;prev.style.display="none";pimg.removeAttribute("src");prog.style.display="none";shoot.disabled=!1;shoot.style.opacity="";busy=!1});
q(".rez-cam-use").addEventListener("click",function(){var l=result||[];close();cb(l.map(function(e){return e.b64}))});
};
MG._rezOcrBurst=async function(e,t,a){for(var _h=await MG._edgeHeaders(),n=null,r=0;r<e.length;r++)try{var i=await fetch(window.MOTOGO_CONFIG.SUPABASE_URL+"/functions/v1/scan-document",{method:"POST",headers:_h,body:JSON.stringify({image_base64:e[r],document_type:"dl"===t?"dl":"passport"===t?"passport":"id",user_id:a||null,booking_id:MG._rez&&MG._rez.bookingId||null})}),o=await i.json();n=o;var c=o&&o.data||o&&o.fields||null;if(c&&Object.keys(c).length>0)if("dl"!==t?c.idNumber||c.firstName||c.lastName||c.dateOfBirth:c.licenseNumber||c.licenseCategory||c.licenseExpiry)return{ok:!0,fields:c,frameIndex:r,frame:e[r]}}catch(e){n={error:String(e)}}return{ok:!1,response:n,frame:e[0]||null}}
})();
