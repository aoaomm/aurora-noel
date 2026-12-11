import { useEffect, useId, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Aperture, ArrowUpRight, Check, CircleHelp, Copy, Gift, Hand, ImagePlus, Images,
  Loader2, Mouse, Music2, Pause, PenLine, Play, Settings2, Share2, Snowflake, Sparkles, Trash2,
  TreePine, Upload, X,
} from 'lucide-react'
import { dateCountdown, defaultGifts, defaultPhotos, localRead, localWrite, photoStorage, preset } from './data'
import { defaultTrack, useSound } from './sound'
import { HandController } from './hand'
import { Card } from './card'
import { Letter } from './letter'
import { MAX_AUDIO_BYTES, MAX_AUDIO_LABEL, createShareLink, loadGift, loadGiftAudio } from './share'
import './styles.css'

const params=new URLSearchParams(location.search)
const lite=params.has('lite') || (navigator.deviceMemory||8)<=2
const initialSettings={
  particles:lite?1500:6000,boxes:lite?80:220,bells:lite?80:220,
  primary:'#ffd98a',accent:'#ff5964',box1:'#8e2438',box2:'#245f4e',bellColor:'#f2c14e',
}
const emptyHand={x:.5,y:.5,present:false,gesture:'idle'}
const storageKeys={name:'aurora-noel:name',message:'aurora-noel:message',removed:'ct_removed_defaults'}
let sceneModule
const loadScene=()=>sceneModule??=import('./scene')
// 一解析到这里就开始拉 3D 那个包（~640KB），不等 React 挂载完再发起。
// 网络稍慢的机器上，这几百毫秒就是"点开贺卡后黑着"的那段。
const sceneWarm=loadScene()
void sceneWarm

const THUMB_MAX=1024
// 好友分享的照片是 data URL，进 3D 前同样缩一张，避免手机上一次性吃掉几十 MB 显存
async function dataUrlThumbnail(data,max=THUMB_MAX) {
  try {
    const image=new Image()
    image.src=data
    await image.decode()
    const width=image.naturalWidth||image.width, height=image.naturalHeight||image.height
    const ratio=Math.min(1,max/Math.max(width,height))
    if(ratio>=1)return null
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(width*ratio))
    canvas.height=Math.max(1,Math.round(height*ratio))
    const context=canvas.getContext('2d')
    context.imageSmoothingQuality='high'
    context.drawImage(image,0,0,canvas.width,canvas.height)
    return canvas.toDataURL('image/webp',.86)
  } catch {
    return null
  }
}
// 3D 相框只有 1.16 单位宽，1024 长边足够；原图留在相册面板与分享里，避免大图把显存吃穿
async function makeThumbnail(file) {
  const url=URL.createObjectURL(file)
  try {
    const image=new Image()
    image.src=url
    await image.decode()
    const width=image.naturalWidth||image.width, height=image.naturalHeight||image.height
    const ratio=Math.min(1,THUMB_MAX/Math.max(width,height))
    if(ratio>=1)return null
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(width*ratio))
    canvas.height=Math.max(1,Math.round(height*ratio))
    const context=canvas.getContext('2d')
    context.imageSmoothingQuality='high'
    context.drawImage(image,0,0,canvas.width,canvas.height)
    return await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.86))
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

/* 点开贺卡到 3D 出场之间那段空档。
   正常情况下 1~2 秒就过去了，几乎看不见；但 3D 那个包 640KB，
   遇上慢网（实测有的网络走 QUIC 只有 10KB/s）要十几秒——这段时间如果什么都不显示，
   画面就只剩一片黑，看着像"打开啥也没有"。所以这里给一个明确的等待态。 */
function SceneLoading({ slow }) {
  return <div className="scene-loading" role="status" aria-live="polite">
    <Snowflake className="scene-loading-mark" size={34} strokeWidth={1.1}/>
    <p className="scene-loading-title">正在布置这棵树…</p>
    <p className="scene-loading-sub">{slow?'网络有点慢，还在把雪和小灯挂上去':'稍等一下，它就亮了'}</p>
    {slow&&<button type="button" className="scene-loading-retry" onClick={()=>location.reload()}>重新加载</button>}
  </div>
}

function Countdown() {
  const [now,setNow]=useState(()=>new Date())
  useEffect(()=>{
    const timer=setInterval(()=>setNow(new Date()),1000)
    return ()=>clearInterval(timer)
  },[])
  const {festive,values}=dateCountdown(now)
  return <div className="countdown" aria-label="圣诞倒计时">
    <div className="countdown-label"><span/>{festive?'今天是圣诞节':'距离圣诞节'}<span/></div>
    <div className="countdown-digits">
      {values.map((value,index)=><div className="countdown-unit" key={index}>
        <strong>{String(value).padStart(2,'0')}</strong><span>{['天','时','分','秒'][index]}</span>
      </div>)}
    </div>
  </div>
}

function FileButton({ accept, multiple, onFiles, children, className='' }) {
  const input=useRef(null)
  return <>
    <button type="button" className={'secondary '+className} onClick={()=>input.current?.click()}>{children}</button>
    <input tabIndex={-1} hidden type="file" ref={input} accept={accept} multiple={multiple} onChange={event=>{
      onFiles(Array.from(event.target.files??[]))
      event.target.value=''
    }}/>
  </>
}

function Color({label,value,onChange}) {
  return <label className="color-control">
    <span>{label}</span>
    <input type="color" aria-label={label} value={value} onChange={e=>onChange(e.target.value)}/>
  </label>
}
function Range({label,value,min,max,step,onChange}) {
  const id=useId()
  return <div className="range-control">
    <span><label htmlFor={id}>{label}</label><output htmlFor={id}>{value.toLocaleString('zh-CN')}</output></span>
    <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={e=>onChange(Number(e.target.value))}/>
  </div>
}

function Settings({settings,setSettings,mode,setMode,sound}) {
  const set=(key,value)=>setSettings(previous=>({...previous,[key]:value}))
  return <>
    <section className="panel-section">
      <h3>圣诞音乐</h3>
      <div className="track">
        <button type="button" className="track-play" data-sound-toggle aria-label={sound.playing?'暂停音乐':'播放音乐'} onClick={sound.toggle}>
          {sound.playing?<Pause size={17}/>:<Play size={17}/>}
        </button>
        <div className="track-meta"><span>当前曲目</span><strong title={sound.title}>{sound.title}</strong></div>
      </div>
      {sound.failed&&<p className="notice" role="status">曲目无法播放，请试试其他音频文件。</p>}
      {sound.error&&<p className="notice" role="status">{sound.error}</p>}
      <FileButton accept=".mp3,.m4a,.aac,.wav,.ogg,.flac,audio/*" onFiles={files=>sound.upload(files[0])}><Upload size={15}/> 上传本地音乐</FileButton>
      {sound.ownFile&&<button type="button" className="secondary track-remove" onClick={sound.removeTrack}><Trash2 size={14}/> 换回默认曲</button>}
      <p className="hint">上传的曲只存在这台浏览器里，刷新不会丢。做分享链接时会一起带过去（18MB 以内）。</p>
    </section>
    <section className="panel-section">
      <h3>展示模式</h3>
      <div className="segmented" aria-label="展示模式">
        <button onClick={()=>setMode('tree')} aria-pressed={mode==='tree'}><TreePine size={15}/> 圣诞树</button>
        <button onClick={()=>setMode('float')} aria-pressed={mode==='float'}><Sparkles size={15}/> 星光漂浮</button>
      </div>
    </section>
    <section className="panel-section">
      <h3>星光粒子</h3>
      <Range label="粒子数量" min={1000} max={10000} step={500} value={settings.particles} onChange={value=>set('particles',value)}/>
      <div className="colors">
        <Color label="主色" value={settings.primary} onChange={value=>set('primary',value)}/>
        <Color label="点缀色" value={settings.accent} onChange={value=>set('accent',value)}/>
      </div>
    </section>
    <section className="panel-section">
      <h3>礼物盒与彩球</h3>
      <Range label="礼物盒数量" min={0} max={600} step={1} value={settings.boxes} onChange={value=>set('boxes',value)}/>
      <Range label="彩球数量" min={0} max={600} step={1} value={settings.bells} onChange={value=>set('bells',value)}/>
      <div className="colors">
        <Color label="礼盒主色" value={settings.box1} onChange={value=>set('box1',value)}/>
        <Color label="礼盒点缀" value={settings.box2} onChange={value=>set('box2',value)}/>
        <Color label="彩球主色" value={settings.bellColor} onChange={value=>set('bellColor',value)}/>
      </div>
    </section>
  </>
}

const titles={settings:'圣诞布置',gallery:'回忆相册',name:'祝福与分享',help:'操作指南'}
function Panel({kind,close,children}) {
  const ref=useRef(null)
  useEffect(()=>{
    const dialog=ref.current
    if(!dialog.open)dialog.showModal()
    return ()=>{if(dialog.open)dialog.close()}
  },[])
  return <dialog className="panel" ref={ref} aria-labelledby="panel-title"
    onCancel={event=>{event.preventDefault();close()}}
    onClick={event=>{if(event.target===event.currentTarget)close()}}>
    <div className="panel-inner">
      <header className="panel-heading">
        <h2 id="panel-title">{titles[kind]}</h2>
        <button type="button" className="icon-button" aria-label="关闭面板" onClick={close}><X size={19}/></button>
      </header>
      <div className="panel-content">{children}</div>
    </div>
  </dialog>
}

function BlessingForm({name,message,photos,removed,audioFile,audioTitle,onSave,onClose}) {
  const [draftName,setDraftName]=useState(name)
  const [draftMessage,setDraftMessage]=useState(message)
  const [link,setLink]=useState('')
  const [sharedAudio,setSharedAudio]=useState(false)
  const [busy,setBusy]=useState(false)
  const [progress,setProgress]=useState('')
  const [notice,setNotice]=useState('')
  const [copied,setCopied]=useState(false)
  const field=useRef(null)
  useEffect(()=>{field.current?.focus()},[])
  const nextName=()=>draftName.trim().replace(/\s+/g,' ')
  const nextMessage=()=>draftMessage.trim().replace(/\s+/g,' ')||preset.message
  const preview=(nextName()?nextName()+'，':'')+nextMessage()
  async function generate() {
    setBusy(true); setNotice(''); setLink(''); setCopied(false); setSharedAudio(false)
    const payload={name:nextName(),message:nextMessage()}
    onSave(payload)
    try {
      const result=await createShareLink({
        ...payload,removed,photos,audioFile,
        onProgress:(index,total)=>setProgress(`正在压缩照片 ${index}/${total}`),
        onAudioProgress:message=>setProgress(message),
      })
      setLink(result.url)
      setSharedAudio(result.hasAudio)
      setProgress('')
    } catch(error) {
      const messages={
        unavailable:'分享服务未启用：请通过 Netlify 部署（需 Functions）后再试。',
        network:'网络连接失败，请稍后重试。',
        'photo-too-large':'有照片体积过大，请换一张再试。',
        'too-large':'照片总大小超出限制，请减少照片数量。',
        'audio-too-large':`音乐文件超过 ${MAX_AUDIO_LABEL}，无法同步。请换一首更小的文件。`,
        'audio-failed':'音乐上传失败，链接未生成，请重试。',
        failed:'生成失败，请稍后重试。',
      }
      setNotice(messages[error.message]||'生成失败，请稍后重试。')
      setProgress('')
    } finally {
      setBusy(false)
    }
  }
  async function copyLink() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(()=>setCopied(false),1800) }
    catch { setNotice('复制失败，请手动选中链接复制。') }
  }
  async function shareLink() {
    if(!navigator.share)return copyLink()
    try { await navigator.share({title:'我的圣诞树',text:preview,url:link}) } catch {}
  }
  return <div className="blessing-form">
    <section className="panel-section">
      <h3>祝福对象</h3>
      <input ref={field} className="text-field" value={draftName} maxLength={24}
        placeholder="输入名字（可留空）" autoComplete="off" onChange={event=>setDraftName(event.target.value)}/>
      <h3 className="field-title">祝福语</h3>
      <textarea className="text-field" value={draftMessage} maxLength={60} rows={3}
        placeholder="写下想对朋友说的话" onChange={event=>setDraftMessage(event.target.value)}/>
      <p className="name-preview">{preview}</p>
      <div className="name-actions">
        <button type="button" className="secondary" onClick={()=>{onSave({name:nextName(),message:nextMessage()});onClose()}}>
          保存祝福
        </button>
      </div>
    </section>
    <section className="panel-section">
      <h3>分享给朋友</h3>
      <p className="share-hint">把祝福语和相册里的 {photos.length} 张照片打包成一个链接，朋友点开就能看到你的圣诞树。链接 30 天内有效。</p>
      <p className="share-hint">{audioFile?`会同步当前音乐：${audioTitle}${audioFile.size>MAX_AUDIO_BYTES?`（超过 ${MAX_AUDIO_LABEL}，无法同步）`:''}`:`没有另外上传音乐，朋友打开会听到站点自带的《${audioTitle}》`}</p>
      <button type="button" className="primary share-generate" onClick={generate} disabled={busy}>
        {busy?<Loader2 className="share-spin" size={16}/>:<Share2 size={16}/>}{busy?'正在生成…':'生成分享链接'}
      </button>
      {progress&&<p className="notice">{progress}</p>}
      {link&&<div className="share-result">
        <input readOnly value={link} onFocus={event=>event.target.select()} aria-label="分享链接"/>
        <button type="button" className="secondary" onClick={copyLink}>
          {copied?<Check size={15}/>:<Copy size={15}/>}{copied?'已复制':'复制'}
        </button>
        {navigator.share&&<button type="button" className="secondary" onClick={shareLink}><Share2 size={15}/>分享</button>}
      </div>}
      {link&&<p className="notice">已包含 {photos.length} 张照片{sharedAudio?'和 1 首音乐':''}。</p>}
      {notice&&<p className="notice">{notice}</p>}
      {!photos.length&&<p className="notice">相册里还没有照片，链接只会带上祝福语。</p>}
    </section>
  </div>
}

function Gallery({items,upload,remove,notice,readOnly,builtInsHidden}) {
  const [opened,setOpened]=useState(null)
  useEffect(()=>{
    if(!opened)return
    const onKey=event=>{if(event.key==='Escape')setOpened(null)}
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  },[opened])
  return <>
  <div className="gallery-panel">
    <p>{readOnly?'这是好友分享的相册，照片不会保存到你的浏览器。':'相框里默认是八张内置照片。上传你自己的照片会替换它们，上传的只保存在当前浏览器。'}</p>
    {!readOnly&&<FileButton accept="image/jpeg,image/png,image/webp" multiple onFiles={upload}><ImagePlus size={16}/> 上传照片</FileButton>}
    {builtInsHidden&&<p className="gallery-note">内置的 8 张照片已自动收起，相框只放你自己的照片。删光上传的照片它们会回来。</p>}
    {notice&&<p className="notice" role="status">{notice}</p>}
    <div className="gallery-grid">
      {items.map(item=><figure className="gallery-tile" key={item.id}>
        <button type="button" className="tile-open" onClick={()=>setOpened(item)} aria-label={'放大查看 '+item.name}>
          <img src={item.url} alt={item.name} loading="lazy"/>
        </button>
        {!readOnly&&<button type="button" className="remove-photo" aria-label={'删除 '+item.name} onClick={()=>remove(item)}><Trash2 size={15}/></button>}
      </figure>)}
    </div>
    {!items.length&&<p className="gallery-empty">相册里还没有照片。</p>}
  </div>
  {opened&&<div className="lightbox" role="dialog" aria-modal="true" aria-label={'照片：'+opened.name} onClick={()=>setOpened(null)}>
    <img src={opened.url} alt={opened.name}/>
    <button type="button" className="lightbox-close" aria-label="关闭" onClick={()=>setOpened(null)}><X size={18}/></button>
    <p>{opened.name}</p>
  </div>}
  </>
}

function Help() {
  return <div className="help-list">
    <p><Mouse size={19}/><span><strong>旋转和缩放</strong>拖动画面旋转，滚轮或双指缩放。</span></p>
    <p><Sparkles size={19}/><span><strong>星光绽放</strong>按住画面让星光散开，松手后回到树上。</span></p>
    <p><Gift size={19}/><span><strong>打开礼盒</strong>树周围飘着三只礼盒，点一下会弹出一张卡片。有一只转到了树背后，转动画面或等它自己转回来。</span></p>
    <p><Images size={19}/><span><strong>查看照片</strong>悬停或轻点相框可翻转拉近。用拇指和食指捏合可抓住照片，分开手指可放回。</span></p>
    <p className="help-hand"><Hand size={19}/><span><strong>手势控制</strong>开启摄像头后，用食指移动光标，张开手掌或捏合绽放星光。</span></p>
  </div>
}

/* 点开礼盒后弹出来的那张卡片：上面一张图、下面礼物名、最下面是取件码。
   纸张、细线、字号对比跟开场贺卡是同一套语言，只是比例改成竖长的"取件卡"。 */
function GiftCard({ item, close }) {
  const [copied,setCopied]=useState(false)
  useEffect(()=>{
    const onKey=event=>{if(event.key==='Escape')close()}
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  },[close])
  async function copyCode() {
    // 车票就复制成一句能抄给别人的话；取件码/运单号就复制码本身
    const text=item.ticket
      ? `${item.ticket.train} 次 ${item.ticket.depart} ${item.ticket.from} → ${item.ticket.arrive} ${item.ticket.to}`
      : item.code
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(()=>setCopied(false),1800)
    } catch {}
  }
  // 围巾是快递寄的，那串是运单号不是驿站取件码，所以标签跟着数据走
  const codeLabel=item.codeLabel||'取件码'
  return <div className="gift-layer" role="dialog" aria-modal="true" aria-label={'礼物：'+item.name} onClick={close}>
    <div className="gift-sheet" onClick={event=>event.stopPropagation()}>
      <button type="button" className="gift-close" aria-label="收起卡片" onClick={close}><X size={17}/></button>
      <div className="gift-photo">
        <img src={item.image} alt={item.name} decoding="async"
          onLoad={event=>event.currentTarget.classList.add('is-ready')}
          onError={event=>{
            // 慢网里图可能只拉了一半就断（表现为"图没了"）。先换个参数重试一次，
            // 顺便绕开浏览器里那份坏掉的缓存；再失败就留在纸色占位上，不再重试。
            const img=event.currentTarget
            if(img.dataset.retry)return
            img.dataset.retry='1'
            const next=new URL(img.currentSrc||item.image,location.href)
            next.searchParams.set('r','1')
            img.src=next.href
          }}/>
      </div>
      <div className="gift-body">
        <span className="gift-kicker">A gift for you</span>
        <h2>{item.name}</h2>
        <span className="gift-rule" aria-hidden="true"><i/></span>
        {item.ticket
          ? <div className="gift-ticket">
              <div className="gift-ticket-bar">
                <span>车票</span>
                <strong>{item.ticket.train}</strong>
                <button type="button" className="gift-copy" aria-label="复制车票信息" onClick={copyCode}>
                  {copied?<Check size={14}/>:<Copy size={14}/>}
                </button>
              </div>
              <div className="gift-ticket-line">
                <div className="gift-stop">
                  <b>{item.ticket.from}</b>
                  <span>{item.ticket.depart} 开</span>
                </div>
                <i aria-hidden="true"/>
                <div className="gift-stop is-to">
                  <b>{item.ticket.to}</b>
                  <span>{item.ticket.arrive} 到</span>
                </div>
              </div>
            </div>
          : item.code
          ? <div className="gift-code">
              <span className="gift-code-label">{codeLabel}</span>
              <strong>{item.code}</strong>
              <button type="button" className="gift-copy" aria-label={'复制'+codeLabel} onClick={copyCode}>
                {copied?<Check size={14}/>:<Copy size={14}/>}
              </button>
            </div>
          : <p className="gift-pending">取件码 · 稍后公布</p>}
        <p className="gift-tip">轻触空白处或按 Esc 收起</p>
      </div>
    </div>
  </div>
}

function App() {
  const [card,setCard]=useState(true)
  // 贺卡收起之后先读信，读完才放树出来（小狼要的仪式感）。
  // 信是整屏的不透明层，所以 3D 照旧在背后搭，读完点「去圣诞树下」正好接上。
  const [letter,setLetter]=useState(false)
  const [revealing,setRevealing]=useState(false)
  // 3D 场景要赶在贺卡淡出之前建好，否则点击瞬间是「纸消失了 → 黑屏 → 树慢慢出现」
  const [mounted,setMounted]=useState(false)
  const [sceneReady,setSceneReady]=useState(false)
  const [slowScene,setSlowScene]=useState(false)
  // 兜一层 `|| preset.to`：以前在编辑面板里存过空称呼的浏览器，localStorage 里是""，
  // ?? 只挡 null/undefined，挡不住空串，贺卡会一直空着
  const [name,setName]=useState(()=>localRead(storageKeys.name,preset.to)||preset.to)
  const [message,setMessage]=useState(()=>localRead(storageKeys.message,preset.message))
  const [panel,setPanel]=useState(null)
  const [mode,setMode]=useState('tree')
  const [settings,setSettings]=useState(initialSettings)
  const [tracking,setTracking]=useState(false)
  const [cameraStatus,setCameraStatus]=useState('off')
  const [status,setStatus]=useState('idle')
  const [auto,setAuto]=useState(false)
  const [error,setError]=useState(false)
  const [defaults]=useState(defaultPhotos)
  const [removed,setRemoved]=useState(()=>localRead(storageKeys.removed,[]))
  const [uploads,setUploads]=useState([])
  const [notice,setNotice]=useState('')
  const [gift,setGift]=useState(null)
  const [giftState,setGiftState]=useState('idle')
  const [gifts]=useState(defaultGifts)
  const [openGift,setOpenGift]=useState(null)
  const [audioPhase,setAudioPhase]=useState('idle')
  const view=useRef(null), world=useRef(null), hand=useRef(emptyHand), audio=useRef(0), photoUrls=useRef(new Set()), openGiftRef=useRef(null)
  // 3D 那侧只认 id，卡片内容留在这边：回调走 ref，避免 createWorld 抓到旧的闭包
  openGiftRef.current=id=>{
    const found=gifts.find(item=>item.id===id)
    if(found)setOpenGift(found)
  }
  const sound=useSound(audio)
  const giftActive=Boolean(gift)
  // 贺卡称呼那张墨迹图里写死的是"致 咪咪"：只有称呼没被改过、也不是别人的分享链接时才用，
  // 换了称呼要重新出图（tools/ink-render.js）
  const toImage=!giftActive&&name===preset.to?import.meta.env.BASE_URL+'card/to.webp':null
  const displayName=giftActive?gift.name:name
  const displayMessage=giftActive?gift.message:message
  const activeRemoved=giftActive?gift.removed:removed
  // 内置那 8 张插画只是"空相册时的垫底素材"。一旦有了自己的照片，它们整体让位，
  // 否则发出去是「8 张通用插画 + 我传的几张」，朋友分不清哪些是你挑的。
  const ownPhotos=giftActive?gift.photos:uploads
  const photos=ownPhotos.length?ownPhotos:defaults.filter(item=>!activeRemoved.includes(item.id))
  const builtInsHidden=!giftActive && ownPhotos.length>0 && defaults.some(item=>!activeRemoved.includes(item.id))
  const sceneSettings=useRef(null)
  sceneSettings.current={settings,photos,mode}

  useEffect(()=>{loadScene().catch(()=>{})},[])
  // 8 秒还没就绪就按"慢网"处理：换个说法并给一个重试入口
  useEffect(()=>{
    if(sceneReady)return
    const timer=setTimeout(()=>setSlowScene(true),8000)
    return ()=>clearTimeout(timer)
  },[sceneReady])

  // 贺卡先亮相，1.1 秒后（入场动画放完）悄悄在它背后把 3D 场景搭起来。
  // 这么做是为了让「点开」那一刻是纯合成的淡出，而不是等 WebGL 初始化 + shader 编译。
  // 有人手快、一秒内就点了，那就在 reveal 里立刻补一次，别让点击落空。
  useEffect(()=>{
    const timer=setTimeout(()=>setMounted(true),1100)
    return ()=>clearTimeout(timer)
  },[])
  function reveal() {
    setMounted(true)
    setRevealing(true)
  }
  // 点贺卡只是"拆开第一层"：把 3D 场景提前搭起来，但不放出来，先递信。
  function unwrap() {
    setMounted(true)
  }
  // 读完信才真的把树放出来。分享链接里（别人家的礼物）不塞这封信。
  function afterLetter() {
    setLetter(false)
    reveal()
  }

  useEffect(()=>{
    let cancelled=false
    const urls=photoUrls.current
    ;(async()=>{
      let items=[]
      try{ items=await photoStorage('getAll') }catch{ return }
      // 同一个库里还存着"自己上传的音乐"那条记录（kind:'audio'），
      // 它不是照片，别拿去生成缩略图
      items=items.filter(item=>item.kind!=='audio')
      const hydrated=await Promise.all(items.map(async item=>{
        const url=URL.createObjectURL(item.blob)
        urls.add(url)
        // 老数据没有缩略图，就地补一张并写回，之后不再重复生成
        let thumb=item.thumb
        if(!thumb) {
          thumb=await makeThumbnail(item.blob)
          if(thumb) { try{ await photoStorage('put',{...item,thumb}) }catch{} }
        }
        const texture=thumb?URL.createObjectURL(thumb):null
        if(texture)urls.add(texture)
        return {...item,thumb,url,texture}
      }))
      if(!cancelled)setUploads(hydrated)
    })()
    return ()=>{
      cancelled=true
      for(const url of urls)URL.revokeObjectURL(url)
      urls.clear()
    }
  },[])

  useEffect(()=>{
    if(!mounted)return
    let cancelled=false
    loadScene().then(({createWorld})=>{
      if(cancelled)return
      const latest=sceneSettings.current
      world.current=createWorld(view.current,{lite,config:latest.settings,hand,audio,onStatus:setStatus,onGift:id=>openGiftRef.current?.(id),onDegraded:()=>{
        setAuto(true)
        setSettings(current=>current.particles<=2500?current:{...current,
          particles:2500,boxes:Math.min(current.boxes,120),bells:Math.min(current.bells,120)})
      }})
      world.current.photos(latest.photos)
      world.current.setMode(latest.mode)
      setSceneReady(true)
    }).catch(error=>{
      if(cancelled)return
      console.error(error)
      setError(true)
    })
    return ()=>{cancelled=true;world.current?.dispose();world.current=null}
  },[mounted])
  useEffect(()=>{
    const id=new URLSearchParams(location.search).get('gift')
    if(!id)return
    let cancelled=false
    setGiftState('loading')
    loadGift(id).then(data=>{
      if(cancelled)return
      const list=Array.isArray(data.photos)?data.photos:[]
      // 先上文字，照片等缩略图备好再挂上去：相框一旦建好就不会再替换贴图
      setGift({
        name:data.name||'',
        message:data.message||'愿今夜的星光，落在你身旁。',
        removed:Array.isArray(data.removed)?data.removed:[],
        photos:[],
      })
      setGiftState('ready')
      if(data.hasAudio) {
        setAudioPhase('loading')
        sound.expectSource()
        loadGiftAudio(id).then(blob=>{
          if(cancelled)return
          const url=URL.createObjectURL(blob)
          sound.setSource(url,data.audioName||'好友分享的音乐')
          setAudioPhase('ready')
        }).catch(()=>{
          if(cancelled)return
          setAudioPhase('failed')
          sound.fallback()
        })
      }
      Promise.all(list.map(async (photo,index)=>({
        id:'gift-'+index,
        name:photo.name||'照片',
        url:photo.data,
        texture:await dataUrlThumbnail(photo.data)||undefined,
        gift:true,
      }))).then(items=>{
        if(cancelled)return
        setGift(current=>current?{...current,photos:items}:current)
      })
    }).catch(error=>{
      if(cancelled)return
      setGiftState(error.message==='expired'?'expired':'error')
    })
    return ()=>{cancelled=true}
  },[])
  useEffect(()=>{world.current?.config(settings)},[settings])
  useEffect(()=>{world.current?.setMode(mode)},[mode])
  useEffect(()=>{world.current?.gift(openGift?.id||null)},[openGift])
  // 三张礼物图提前暖好：卡片是弹出才挂 <img> 的，不预载的话点开那一下图还没到，
  // 纸卡上会先露出一块空的深色底
  // 礼物图改由 index.html 里的 <link rel="preload" as="image"> 预载（见 index.html 注释），
  // 这里不再重复发起：慢网里那次请求会排在会卡住的通道上，反而让人看见一块空白。
  useEffect(()=>{world.current?.photos(photos)},[defaults,removed,uploads,gift])

  async function uploadPhotos(files) {
    const valid=files.filter(file=>['image/jpeg','image/png','image/webp'].includes(file.type)
      ||(!file.type&&/\.(jpe?g|png|webp)$/i.test(file.name)))
    if(!valid.length){if(files.length)setNotice('请选择 JPG、PNG 或 WEBP 格式的照片。');return}
    const results=await Promise.all(valid.map(async file=>{
      const preview=URL.createObjectURL(file)
      try{
        const image=new Image()
        image.src=preview
        await image.decode()
      }catch{
        URL.revokeObjectURL(preview)
        return null
      }
      const thumb=await makeThumbnail(file)
      const record={id:crypto.randomUUID?.()??Date.now()+'-'+Math.random().toString(36).slice(2),name:file.name,blob:file}
      if(thumb)record.thumb=thumb
      let persisted=true
      try{await photoStorage('put',record)}catch{persisted=false}
      photoUrls.current.add(preview)
      const texture=thumb?URL.createObjectURL(thumb):null
      if(texture)photoUrls.current.add(texture)
      return {...record,url:preview,texture,persisted}
    }))
    const pictures=results.filter(Boolean)
    setUploads(current=>[...current,...pictures])
    setNotice(pictures.length!==files.length?'部分文件无法作为照片读取。':pictures.some(item=>!item.persisted)?'浏览器未能保存部分照片，刷新后可能丢失。':'')
  }
  async function deletePhoto(item) {
    if(item.default) {
      setRemoved(current=>{
        const next=[...current,item.id]
        localWrite(storageKeys.removed,next)
        return next
      })
      return
    }
    if(item.persisted!==false) {
      try{await photoStorage('delete',item.id)}
      catch{setNotice('照片未能删除，请重试。');return}
    }
    setUploads(current=>current.filter(photo=>photo.id!==item.id))
    for(const url of [item.url,item.texture]) {
      if(!url)continue
      photoUrls.current.delete(url)
      URL.revokeObjectURL(url)
    }
  }
  function saveBlessing(next) {
    const value=(next.name||'').trim().replace(/\s+/g,' ')
    const wish=(next.message||'').trim().replace(/\s+/g,' ')||preset.message
    setName(value)
    setMessage(wish)
    localWrite(storageKeys.name,value)
    localWrite(storageKeys.message,wish)
  }
  function toggleHand() {
    setCameraStatus(tracking?'off':'loading')
    setTracking(!tracking)
  }
  const gestureLabel={idle:'静待星光',burst:'绽放',hover:'悬停'}[status]
  return <div className="app" data-lite={lite} data-live={revealing} data-ready={sceneReady} onPointerDownCapture={event=>{
    if(!event.target.closest('[data-sound-toggle]'))sound.unlock()
  }}>
    {/* 默认曲是站点自带的那首 mp3（public/audio/，不进 git 只随部署上传）。
        preload 用 metadata：先把头部几十 KB 拿下来，首屏不被 4.3MB 的音频抢带宽，
        用户点开贺卡时再边下边播。 */}
    <audio ref={sound.element} src={defaultTrack} preload="metadata" loop/>
    <div className="world" ref={view}/>
    {revealing&&<>
      <div className="scene-shade" aria-hidden="true"/>
      {!sceneReady&&!error&&<SceneLoading slow={slowScene}/>}
      <header className="topbar">
        <div className="brand"><div className="brand-icon"><Snowflake size={23} strokeWidth={1.35}/></div><span>Aurora <em>Christmas</em></span></div>
        <div className="header-actions">
          <div className="status" data-active={status!=='idle'} aria-live="polite">
            <span className="status-dot"/><span>{mode==='tree'?'圣诞树':'星光漂浮'}</span><i/><span>{gestureLabel}</span>{lite&&<small>LITE</small>}{auto&&<small>AUTO</small>}
          </div>
          <button type="button" className="icon-button music-toggle" data-sound-toggle aria-label={sound.playing?'暂停音乐':'播放音乐'}
            title={sound.playing?'暂停音乐':'播放音乐'} onClick={sound.toggle} aria-pressed={sound.playing}>
            {sound.playing?<Pause size={17}/>:<Music2 size={19}/>}
          </button>
        </div>
      </header>
      <main className="hero">
        <div className="hero-copy">
          {giftState==='loading'&&<p className="gift-badge">正在加载好友的祝福…</p>}
          {giftState==='error'&&<p className="gift-badge is-error">分享链接已失效或不存在</p>}
          {giftState==='expired'&&<p className="gift-badge is-error">这份分享已过期</p>}
          {giftActive&&<p className="gift-badge"><Gift size={13}/>来自 {gift.name||'朋友'} 的圣诞分享</p>}
          {giftActive&&audioPhase==='loading'&&<p className="gift-badge">♪ 正在载入 TA 选的音乐…</p>}
          {giftActive&&audioPhase==='ready'&&!sound.playing&&<button type="button" className="gift-badge is-action" onClick={()=>sound.toggle()}><Music2 size={13}/> 轻点播放 TA 选的音乐</button>}
          <h1 lang="en">Merry <em>Christmas</em></h1>
          <p className={'hero-wish'+(displayName?' is-personal':'')}>
            {displayName?<><strong>{displayName}</strong>，{displayMessage}</>:displayMessage}
          </p>
          <div className="hero-actions">
            <Countdown/>
            {giftActive
              ?<button type="button" className="name-button" onClick={()=>location.assign(location.pathname)}>
                <Gift size={13}/>我也要做一棵<ArrowUpRight size={12} className="name-arrow"/>
              </button>
              :<button type="button" className="name-button" onClick={()=>setPanel('name')}>
                <PenLine size={13}/>{name?'编辑祝福':'定制祝福'}<ArrowUpRight size={12} className="name-arrow"/>
              </button>}
          </div>
        </div>
      </main>
      <nav className="dock" aria-label="场景工具">
        <button onClick={()=>setPanel('settings')}><Settings2 size={20}/><span>圣诞布置</span></button>
        <button onClick={()=>setPanel('gallery')}><Images size={20}/><span>回忆相册</span></button>
        <button onClick={toggleHand} aria-pressed={tracking} data-camera={cameraStatus}>
          <Hand size={20}/><span>手势控制</span>
        </button>
      </nav>
      <footer className="footer">
        <div className="quick-hints">
          <span><Mouse size={15}/><span className="mouse-text">拖动旋转 · 滚轮缩放</span><span className="touch-text">拖动旋转 · 双指缩放</span></span>
          <i/>
          <span><Sparkles size={15}/>按住绽放</span>
          <i/>
          <span><Gift size={15}/>点礼盒</span>
        </div>
        <button className="help-button" onClick={()=>setPanel('help')}><CircleHelp size={17}/><span>操作指南</span></button>
      </footer>
      {tracking&&<HandController currentHand={hand} onStatus={setCameraStatus}/>}
      {error&&<div className="world-error" role="alert">
        <img src={import.meta.env.BASE_URL+'og.jpg'} alt="极光和雪山下的圣诞树"/>
        <span><Aperture size={16}/> 当前设备无法打开 3D 场景</span>
        <p>浏览器没有可用的 WebGL。换用较新的 Chrome / Safari，或试试轻量模式。</p>
        <a href="?lite">试用轻量模式</a>
      </div>}
      {panel&&<Panel key={panel} kind={panel} close={()=>setPanel(null)}>
        {panel==='settings'&&<Settings settings={settings} setSettings={setSettings} mode={mode} setMode={setMode} sound={sound}/>}
        {panel==='gallery'&&<Gallery items={photos} upload={uploadPhotos} remove={deletePhoto} notice={notice} readOnly={giftActive} builtInsHidden={builtInsHidden}/>}
        {/* 这里以前传的是 uploads（只有手动上传的），内置照片一律被挡在分享之外。
            内置换成真实照片以后，那八张就是"要送出去的东西"，所以改成传 photos：
            有上传就用上传的，没有就用内置的，跟相框里看到的完全一致。 */}
        {panel==='name'&&<BlessingForm name={name} message={message} photos={photos} removed={removed} audioFile={sound.file} audioTitle={sound.title} onSave={saveBlessing} onClose={()=>setPanel(null)}/>}
        {panel==='help'&&<Help/>}
      </Panel>}
    </>}
    {card&&<Card name={displayName} message={displayMessage} pending={giftState==='loading'} toImage={toImage}
      onUnlock={sound.unlock} onReveal={unwrap} onFinish={()=>{setCard(false);setLetter(!giftActive)}}/>}
    {letter&&<Letter onNext={afterLetter}/>}
    {openGift&&<GiftCard item={openGift} close={()=>setOpenGift(null)}/>}
  </div>
}
createRoot(document.getElementById('root')).render(<App/>)
