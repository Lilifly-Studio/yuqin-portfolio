(()=>{'use strict';
const data=JSON.parse(document.getElementById('film-data').textContent);
let library;
function hlsLibrary(){
  if(window.Hls)return Promise.resolve(window.Hls);
  if(library)return library;
  library=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='assets/festival/hls.light.min.js';
    script.onload=()=>resolve(window.Hls);
    script.onerror=()=>{library=null;script.remove();reject(Error('Player unavailable'))};
    document.head.append(script);
  });return library;
}
if('requestIdleCallback' in window)requestIdleCallback(()=>hlsLibrary().catch(()=>{}));else setTimeout(()=>hlsLibrary().catch(()=>{}),1500);
function createPlayer(video,button,status,getEntry){
  let hls,loaded=false,version=0,quality='auto',stallTimer,retries=0,started=false;
  const toolbar=document.createElement('div');toolbar.className='player-options';
  const label=document.createElement('label');label.append('播放画质 ');
  const select=document.createElement('select');select.setAttribute('aria-label','播放画质');
  for(const [value,text] of [['auto','自动 · 优先流畅'],['smooth','流畅'],['clear','清晰 · 原版']]){
    const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);
  }
  label.append(select);toolbar.append(label);
  const note=document.createElement('span');note.textContent='网络较慢时可选流畅画质';toolbar.append(note);
  video.closest('.video-wrap,.documentary-embed').after(toolbar);
  function setStatus(text){status.textContent=text}
  function reset(){
    version++;clearTimeout(stallTimer);video.pause();
    if(hls){hls.destroy();hls=null}
    video.removeAttribute('src');video.load();loaded=false;started=false;retries=0;button.hidden=false;
  }
  function failure(){
    clearTimeout(stallTimer);loaded=false;button.hidden=false;
    setStatus('网络连接中断，点击画面重试，或选择流畅画质。 / Connection interrupted. Retry or choose Smooth.');
  }
  async function start(seek=0){
    const id=version,entry=getEntry();button.hidden=true;started=true;
    document.querySelectorAll('video').forEach(v=>{if(v!==video)v.pause()});
    if(loaded){video.play().catch(()=>{button.hidden=false});return}
    const src=quality==='clear'?entry.src:(quality==='auto'&&entry.autoSrc?entry.autoSrc:entry.smoothSrc||entry.src);
    if(hls){hls.destroy();hls=null}
    setStatus('正在连接影片 / Connecting to the film');
    const seekBack=()=>{if(id===version&&seek>0&&Number.isFinite(video.duration))video.currentTime=Math.min(seek,video.duration-.1)};
    video.addEventListener('loadedmetadata',seekBack,{once:true});
    try{
      if(src.endsWith('.m3u8')){
        let Hls;try{Hls=await hlsLibrary()}catch(_){}
        if(id!==version)return;
        if(Hls&&Hls.isSupported()){
          hls=new Hls({startLevel:0,maxBufferLength:30,backBufferLength:10,
            manifestLoadingTimeOut:20000,manifestLoadingMaxRetry:4,
            levelLoadingTimeOut:20000,levelLoadingMaxRetry:4,
            fragLoadingTimeOut:30000,fragLoadingMaxRetry:6,fragLoadingRetryDelay:1000,
            capLevelToPlayerSize:true});
          hls.on(Hls.Events.ERROR,(_,event)=>{
            if(!event.fatal||id!==version)return;
            if(event.type===Hls.ErrorTypes.NETWORK_ERROR&&retries++<3){
              setStatus('网络波动，正在重新连接 / Reconnecting');hls.startLoad(video.currentTime||0);
            }else if(event.type===Hls.ErrorTypes.MEDIA_ERROR&&retries++<3){hls.recoverMediaError()}
            else failure();
          });
          hls.on(Hls.Events.MANIFEST_PARSED,()=>{
            if(id!==version)return;loaded=true;video.play().catch(()=>{button.hidden=false;setStatus('已就绪，点击播放 / Ready. Press play.')});
          });
          hls.loadSource(src);hls.attachMedia(video);video.play().catch(()=>{});return;
        }
        if(!video.canPlayType('application/vnd.apple.mpegurl'))throw Error('Unsupported player');
      }
      video.src=src;loaded=true;await video.play();
    }catch(error){if(id===version)failure()}
  }
  button.onclick=()=>start();
  select.onchange=()=>{
    const position=video.currentTime||0,resume=started&&!video.paused;
    quality=select.value;reset();setStatus('画质已切换，点击播放 / Quality changed. Press play.');
    if(resume)start(position);
  };
  video.addEventListener('play',()=>{button.hidden=true;document.querySelectorAll('video').forEach(v=>{if(v!==video)v.pause()})});
  video.addEventListener('playing',()=>{clearTimeout(stallTimer);setStatus(quality==='clear'?'正在放映 · 清晰 / Now playing · Original':'正在放映 / Now playing')});
  video.addEventListener('waiting',()=>{
    if(video.paused)return;setStatus('缓冲中 / Buffering');clearTimeout(stallTimer);
    stallTimer=setTimeout(()=>{
      if(video.paused||video.readyState>=3)return;
      setStatus('连接较慢，可选择流畅画质或点击重试。 / Slow connection. Choose Smooth or retry.');
      loaded=false;button.hidden=false;
    },15000);
  });
  video.addEventListener('pause',()=>{clearTimeout(stallTimer);if(loaded)setStatus('已暂停 / Paused')});
  video.addEventListener('ended',()=>setStatus('放映结束 / End of film'));
  video.addEventListener('error',()=>{
    if(!video.getAttribute('src'))return;
    if(retries++<2){
      const position=video.currentTime||0;loaded=false;
      setStatus('网络波动，正在重试 / Reconnecting');
      const id=version;setTimeout(()=>{if(id===version)start(position)},1200);
    }else failure();
  });
  return {reset};
}
document.querySelectorAll('[data-cinema]').forEach(cinema=>{
  const entries=data[cinema.dataset.cinema],video=cinema.querySelector('video'),button=cinema.querySelector('.play-film');
  const caption=cinema.querySelector('.film-caption'),buttons=cinema.querySelectorAll('[data-film]');
  let selected=Object.keys(entries)[0],player;
  function choose(key){
    player?.reset();selected=key;const entry=entries[key];video.poster=entry.poster;
    video.setAttribute('aria-label',entry.title+' 完整影片');button.setAttribute('aria-label','播放 '+entry.title);
    cinema.querySelector('.film-project-heading').innerHTML='<p class="eyebrow">'+entry.role+'</p><h3>'+entry.title+'</h3><p class="project-honor">'+entry.honor+'</p>';
    caption.innerHTML='<p>'+entry.detail+'</p><p class="english" lang="en">'+entry.en+'</p><p class="status" role="status">点击播放 / Press play to begin</p>';
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.film===key)));
    if(!player)player=createPlayer(video,button,{set textContent(value){caption.querySelector('.status').textContent=value}},()=>entries[selected]);
  }
  buttons.forEach(b=>{const badge=document.createElement('span');badge.className='film-video-badge';badge.textContent='▶ 视频 · 点击切换';b.prepend(badge)});
  buttons.forEach(b=>b.onclick=()=>{if(b.dataset.film!==selected)choose(b.dataset.film)});choose(selected);
});
const docVideo=document.getElementById('documentary-video'),docButton=document.getElementById('documentary-play');
if(docVideo&&docButton)createPlayer(docVideo,docButton,document.getElementById('documentary-status'),()=>({
  src:'assets/documentary-1080p/film.m3u8',smoothSrc:'assets/playback/documentary-smooth-8s/film.m3u8',autoSrc:'assets/playback/documentary-auto.m3u8'}));
document.querySelectorAll('img:not(#full-image)').forEach(img=>{
  img.decoding='async';let attempts=0;
  img.addEventListener('error',()=>{
    if(attempts++>=2)return;
    const source=img.getAttribute('src').split('?')[0];
    setTimeout(()=>{img.src=source+'?retry='+attempts},1200*attempts);
  });
});
const paintingTrack=document.querySelector('.paintings-gallery');if(paintingTrack){const previous=document.getElementById('paintings-prev'),next=document.getElementById('paintings-next');function movePainting(direction){const cards=[...paintingTrack.querySelectorAll('.painting-work')];const current=paintingTrack.scrollLeft;const positions=cards.map(card=>card.getBoundingClientRect().left-paintingTrack.getBoundingClientRect().left+current);let target=direction>0?positions.find(x=>x>current+5):positions.filter(x=>x<current-5).at(-1);if(target===undefined)target=direction>0?paintingTrack.scrollWidth-paintingTrack.clientWidth:0;paintingTrack.scrollTo({left:target,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})}previous.onclick=()=>movePainting(-1);next.onclick=()=>movePainting(1);function updatePaintingControls(){previous.disabled=paintingTrack.scrollLeft<=2;next.disabled=paintingTrack.scrollLeft>=paintingTrack.scrollWidth-paintingTrack.clientWidth-3}paintingTrack.addEventListener('scroll',updatePaintingControls,{passive:true});new ResizeObserver(updatePaintingControls).observe(paintingTrack);paintingTrack.querySelectorAll('img').forEach(img=>img.addEventListener('load',updatePaintingControls));paintingTrack.addEventListener('keydown',e=>{if(e.target!==paintingTrack)return;if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();movePainting(e.key==='ArrowRight'?1:-1)}});updatePaintingControls();}const travelReader=document.getElementById('travel-reader'),travelScroll=document.getElementById('travel-reader-scroll'),travelRead=document.getElementById('travel-read'),travelCover=document.getElementById('travel-cover-open');if(travelReader){let travelOpener,travelPreviousOverflow='',travelSavedScroll=0;const travelChapters=[...travelScroll.querySelectorAll('.travel-chapter')],travelChapterButtons=[...document.querySelectorAll('[data-travel-chapter]')];function updateTravelProgress(){const max=travelScroll.scrollHeight-travelScroll.clientHeight,percent=max>0?Math.round(travelScroll.scrollTop/max*100):0;document.getElementById('travel-progress').value=percent;document.getElementById('travel-progress-label').textContent=percent+'%';let active='1';for(const chapter of travelChapters){if(chapter.getBoundingClientRect().top<=travelScroll.getBoundingClientRect().top+travelScroll.clientHeight*.35)active=chapter.id.split('-').at(-1)}travelChapterButtons.forEach(b=>{if(b.dataset.travelChapter===active)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current')})}function openTravel(e){travelOpener=e.currentTarget;travelPreviousOverflow=document.body.style.overflow;document.querySelectorAll('video').forEach(v=>v.pause());travelReader.showModal();document.body.style.overflow='hidden';travelScroll.scrollTop=travelSavedScroll;requestAnimationFrame(updateTravelProgress);document.getElementById('travel-close').focus()}travelRead.addEventListener('click',openTravel);travelCover.addEventListener('click',openTravel);document.getElementById('travel-close').addEventListener('click',()=>travelReader.close());travelReader.addEventListener('close',()=>{travelSavedScroll=travelScroll.scrollTop;document.body.style.overflow=travelPreviousOverflow;travelOpener?.focus({preventScroll:true});if(travelSavedScroll>100)travelRead.innerHTML='继续阅读 <span lang="en">Continue reading</span>'});travelScroll.addEventListener('scroll',updateTravelProgress,{passive:true});new ResizeObserver(()=>{if(travelReader.open)updateTravelProgress()}).observe(travelScroll);travelChapterButtons.forEach(b=>b.addEventListener('click',()=>{const chapter=document.getElementById('travel-chapter-'+b.dataset.travelChapter);travelScroll.scrollTo({top:chapter.getBoundingClientRect().top-travelScroll.getBoundingClientRect().top+travelScroll.scrollTop-20,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})}));travelScroll.querySelectorAll('img').forEach(img=>img.addEventListener('load',()=>{if(travelReader.open)updateTravelProgress()}))}
const dialog=document.getElementById('lightbox'),image=document.getElementById('full-image'),arts=[...document.querySelectorAll('[data-image]')];let current=0,opener,imageTimer;
const imageStatus=document.createElement('div');imageStatus.className='image-load-status';imageStatus.setAttribute('role','status');
const imageMessage=document.createElement('span'),imageRetry=document.createElement('button');imageRetry.type='button';imageRetry.textContent='重新加载图片';imageRetry.hidden=true;
imageStatus.append(imageMessage,imageRetry);dialog.append(imageStatus);
function show(i){
 current=(i+arts.length)%arts.length;const b=arts[current];let fallback=false;
 clearTimeout(imageTimer);image.style.opacity='0';image.removeAttribute('src');image.alt=b.dataset.caption;
 imageStatus.hidden=false;imageRetry.hidden=true;imageMessage.textContent='正在加载图片 / Loading image';
 image.onload=()=>{clearTimeout(imageTimer);image.style.opacity='1';imageStatus.hidden=!fallback;if(fallback){imageMessage.textContent='已显示预览图，可重试加载原图。';imageRetry.hidden=false}};
 image.onerror=()=>{clearTimeout(imageTimer);const preview=b.querySelector('img')?.currentSrc;if(!fallback&&preview){fallback=true;image.src=preview;return}imageMessage.textContent='图片连接中断，请重试。 / Image unavailable. Please retry.';imageRetry.hidden=false};
 imageRetry.onclick=()=>show(current);image.src=b.dataset.image;
 imageTimer=setTimeout(()=>{imageMessage.textContent='连接较慢，正在加载原图。 / Still loading the original image.';imageRetry.hidden=false},15000);
 document.getElementById('image-caption').textContent=b.dataset.caption;
 document.getElementById('image-position').textContent=(current+1)+' / '+arts.length;
}
arts.forEach((b,i)=>b.onclick=()=>{opener=b;show(i);dialog.showModal();document.body.style.overflow='hidden'});document.getElementById('close-image').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{document.body.style.overflow=document.getElementById('travel-reader')?.open?'hidden':'';opener?.focus()});document.getElementById('prev-image').onclick=()=>show(current-1);document.getElementById('next-image').onclick=()=>show(current+1);dialog.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){e.preventDefault();show(current-1)}if(e.key==='ArrowRight'){e.preventDefault();show(current+1)}});document.addEventListener('visibilitychange',()=>{if(document.hidden)document.querySelectorAll('video').forEach(v=>v.pause())});const links=[...document.querySelectorAll('nav>div>a')];new IntersectionObserver(entries=>{entries.forEach(e=>{if(e.isIntersecting)links.forEach(a=>a.classList.toggle('active',a.hash==='#'+e.target.id))})},{rootMargin:'-15% 0px -55% 0px'}).observe(document.getElementById('films'));for(const id of ['about','tencent','social','documentary','visual','events','book','paintings','games','travel'])new IntersectionObserver(entries=>{if(entries[0].isIntersecting)links.forEach(a=>a.classList.toggle('active',a.hash===((id==='paintings'||id==='games')?'#play-art':id==='about'?'#resume':'#'+id)))},{rootMargin:'-15% 0px -55% 0px'}).observe(document.getElementById(id));})();

(()=>{const toggle=document.querySelector('.ins-monitor-expand'),stage=document.querySelector('.ins-monitor-stage');const options=document.querySelector('.ins-monitor-aperture .player-options');if(options&&stage)stage.after(options);if(toggle&&stage)toggle.addEventListener('click',()=>{const expanded=stage.classList.toggle('is-expanded');toggle.setAttribute('aria-expanded',String(expanded));toggle.textContent=expanded?'收回电脑屏幕':'展开播放器'});})();
(()=>{const cover=document.querySelector('.desktop-cover');if(!cover)return;const update=()=>document.body.classList.toggle('at-desktop',cover.getBoundingClientRect().bottom>140);new IntersectionObserver(update,{threshold:[0,.05,.2]}).observe(cover);window.addEventListener('scroll',update,{passive:true});update()})();
