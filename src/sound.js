import { useEffect, useRef, useState } from 'react'
import { createMusicBox } from './musicbox'
import { photoStorage } from './data'

/* 自己上传的音乐要活过刷新。
   原来 upload() 只做了 URL.createObjectURL(file)，URL 绑在这个页面的内存上，
   一刷新就失效——下次打开又得重新挑文件，等于每看一次都要重来一遍。
   现在把 Blob 存进 IndexedDB（跟照片同一个库，用 kind:'audio' 区分，
   读照片那侧会把它过滤掉），下次打开自动接回来，等第一次点击再出声。 */
const TRACK_ID = 'audio-track'
// 浏览器能直接解的就这几种。网易云早期下载的 .ncm 是它自己的加密封装，
// 浏览器认不出来，塞进 <audio> 只会静默失败，所以在这里先拦一道。
const PLAYABLE = /\.(mp3|m4a|aac|wav|ogg|oga|opus|webm|flac)$/i

const trackName = name => (name || '').replace(/\.[a-z0-9]{1,5}$/i, '') || '本地音乐'

function saveTrack(blob, name) {
  return photoStorage('put', { id: TRACK_ID, kind: 'audio', name, blob }).catch(() => {})
}
function clearTrack() {
  return photoStorage('delete', TRACK_ID).catch(() => {})
}
function loadTrack() {
  return photoStorage('getAll')
    .then(list => list.find(item => item.id === TRACK_ID && item.kind === 'audio'))
    .catch(() => null)
}

/* 默认曲：Ulli Bögershausen 的《We Wish You a Merry Christmas》（4.3MB / 320kbps / 1:32）。

   2026-12-11 之前这里是现场合成的音乐盒（Jingle Bells, 72 BPM）。换成这个的原因很直接：
   小狼要这首，而"自己上传"这条路在手机上走不通——窄屏那套 UI 是给收礼人看的，
   编辑入口（圣诞布置 / 相册 / 定制祝福）被整段收掉了，手机上根本没有上传入口。
   要让他自己的手机也听到，只能让它成为页面自带的曲目。

   文件在 public/audio/we-wish-you-a-merry-christmas.mp3，被 .gitignore 挡在仓库外，
   只随 wrangler 部署上传到 Cloudflare Pages。

   ⚠️ 这是 Laika Records 2012 年的商业录音，托管在这台公开可访问的站点上属于未授权使用。
   只做私人礼物用途；要撤掉就把本文件的 defaultTrack 改回音乐盒（下面那句注释有具体做法）。

   合成音乐盒（musicbox.js）仍然留着，作为 Web Audio 可用但音频文件加载失败时的兜底。 */
export const defaultTrack=import.meta.env.BASE_URL+'audio/we-wish-you-a-merry-christmas.mp3'
const DEFAULT_TITLE='We Wish You a Merry Christmas'
const BOX_TITLE='Jingle Bells · Music Box'

export function useSound(level) {
  const element=useRef(null), graph=useRef(null), requested=useRef(true), revision=useRef(0), localUrl=useRef(null)
  // 'file' = <audio> 里的东西（默认曲 / 自己上传的 / 好友分享的）
  // 'box'  = 合成音乐盒，只在音频文件加载失败时兜底
  const mode=useRef('file')
  // 好友分享里已经指定了音乐的话，启动时别拿本机存的曲去盖掉它
  const shared=useRef(false)
  const [playing,setPlaying]=useState(false)
  const [blocked,setBlocked]=useState(false)
  const [title,setTitle]=useState(DEFAULT_TITLE)
  const [failed,setFailed]=useState(false)
  const [error,setError]=useState('')
  // 当前放的是不是"自己传上来的"——只有它会显示"换回默认曲"
  const [ownFile,setOwnFile]=useState(false)
  const [file,setFile]=useState(null)

  function connect() {
    const AudioContext=window.AudioContext||window.webkitAudioContext
    if(!AudioContext)return
    if(!graph.current) {
      const context=new AudioContext()
      const source=context.createMediaElementSource(element.current)
      const analyser=context.createAnalyser()
      analyser.fftSize=256
      analyser.smoothingTimeConstant=.79
      source.connect(analyser)
      analyser.connect(context.destination)
      // 音乐盒也接到同一个 analyser 上，树上的光才照样跟着声音抖
      const box=createMusicBox(context, analyser)
      graph.current={context,analyser,values:new Uint8Array(analyser.frequencyBinCount),box}
    }
    const context=graph.current.context
    if(context.state==='suspended')context.resume().catch(()=>{})
  }

  async function play(interaction=false) {
    const id=++revision.current
    requested.current=true
    if(interaction){try{connect()}catch{}}
    const chain=graph.current

    // 默认曲走合成。没有 graph 说明还没拿到用户手势，安静地等 unlock，别报错
    if(mode.current==='box') {
      if(!chain?.box)return
      if(chain.context.state==='suspended'){try{await chain.context.resume()}catch{}}
      if(chain.context.state!=='running'){setBlocked(true);return}
      if(id!==revision.current)return
      chain.box.start()
      setPlaying(true)
      setBlocked(false)
      setFailed(false)
      return
    }

    const audio=element.current
    if(!audio)return
    // 还没拿到用户手势（graph 没建起来）时别去撞自动播放策略：
    // 合成曲那边是安静等 unlock，文件这边原来会直接 audio.play() 然后被拒，
    // 页面一打开就顶着一条"音乐被拦住"，没必要。
    if(!chain && !interaction)return
    try {
      await audio.play()
      if(id!==revision.current)return
      setPlaying(true)
      setBlocked(false)
      setFailed(false)
    } catch(error) {
      if(id!==revision.current)return
      setBlocked(error.name==='NotAllowedError')
      setFailed(error.name==='NotSupportedError')
    }
  }

  function pause() {
    revision.current++
    requested.current=false
    graph.current?.box?.stop()
    element.current?.pause()
    setPlaying(false)
    setBlocked(false)
  }
  function unlock() {
    const audio=element.current
    if(!audio)return
    // 这一步必须无条件做：好友的音乐可能还在下载，此时没有"播放意图"，
    // 但这是页面上唯一一次真实的用户手势，不趁现在把 AudioContext 建好并 resume，
    // 等歌下载完再 play() 就出了手势窗口，iOS/Safari 会直接拒掉，收礼人一点声音都没有。
    try{connect()}catch{}
    const already=graph.current?.box?.playing || !audio.paused
    if(!requested.current || already)return
    play(true)
  }
  // 好友分享的音乐拉不下来时退回默认曲（不是音乐盒——默认曲现在是这首 mp3）
  function fallback() {
    mode.current='file'
    setOwnFile(false)
    setTitle(DEFAULT_TITLE)
    const audio=element.current
    if(audio&&audio.src!==defaultTrack){ audio.src=defaultTrack; try{audio.load()}catch{} }
    requested.current=true
    play(true)
  }
  // 默认曲本身放不出来（文件缺失 / 编码不支持）才退到合成音乐盒
  function toBox() {
    mode.current='box'
    setOwnFile(false)
    setTitle(BOX_TITLE)
    element.current?.pause()
    play(true)
  }

  function upload(file) {
    if(!file)return
    setError('')
    // .ncm 这类加密格式直接拦下：<audio> 认不出来只会静默失败，
    // 让人对着一个"曲目无法播放"发呆，不如当场说清楚要换成什么格式
    if(!PLAYABLE.test(file.name||'')) {
      setError('这个文件浏览器放不了——网易云下载的 .ncm 是它自己的加密封装，得先换成 mp3 / m4a / wav 才能用。')
      return
    }
    if(localUrl.current)URL.revokeObjectURL(localUrl.current)
    localUrl.current=URL.createObjectURL(file)
    mode.current='file'
    graph.current?.box?.stop()
    element.current.src=localUrl.current
    // 标题只留曲名：清单里显示 "We Wish You a Merry Christmas.mp3" 太长，
    // 扩展名对听的人也没意义（全名还在 <strong title> 里，鼠标停上去能看）
    const name=trackName(file.name)
    setTitle(name)
    setFile(file)
    setOwnFile(true)
    setFailed(false)
    if(file.size>18*1024*1024)setError('文件超过 18MB，本机可以播，但做分享链接时会被拒。')
    // 存一份到 IndexedDB，刷新 / 关页面之后还在
    saveTrack(file,name)
    play(true)
  }
  // 刷新后把上次传的曲接回来。不自动出声（浏览器不允许），
  // 只把 src 和标题准备好，等第一次真实点击由 unlock() 放响。
  async function restore() {
    if(shared.current)return false
    const item=await loadTrack()
    if(!item?.blob)return false
    if(localUrl.current)URL.revokeObjectURL(localUrl.current)
    localUrl.current=URL.createObjectURL(item.blob)
    mode.current='file'
    if(element.current)element.current.src=localUrl.current
    // file 这个状态必须一起还原。它不只是"当前曲目"的标记：
    // 做分享链接时 main.jsx 把它当 audioFile 传给 createShareLink，
    // 只还原 src 不还原它，刷新之后生成的链接就变成"只有照片没有音乐"（静默丢，不报错）。
    // IndexedDB 里存的是 Blob，没有文件名，所以补一层 File 壳把名字带回来。
    setFile(new File([item.blob],item.name||'本地音乐.mp3',{type:item.blob.type||'audio/mpeg'}))
    setTitle(item.name||'本地音乐')
    setOwnFile(true)
    requested.current=true
    return true
  }
  // 换回默认曲：清掉存的那份，否则下次打开它又自己回来了
  async function removeTrack() {
    await clearTrack()
    if(localUrl.current)URL.revokeObjectURL(localUrl.current)
    localUrl.current=null
    const audio=element.current
    // 换回默认曲 = 换成站点自带的那首 mp3，不是音乐盒
    if(audio){ audio.pause(); audio.src=defaultTrack; try{audio.load()}catch{} }
    mode.current='file'
    setFile(null)
    setOwnFile(false)
    setTitle(DEFAULT_TITLE)
    setFailed(false)
    setError('')
    requested.current=true
    play(true)
  }
  function setSource(url,name='好友分享的音乐') {
    if(localUrl.current)URL.revokeObjectURL(localUrl.current)
    localUrl.current=url
    mode.current='file'
    graph.current?.box?.stop()
    if(element.current)element.current.src=url
    setTitle(name)
    setOwnFile(false)
    setFailed(false)
    play(true)
  }
  // 已知好友分享里带音乐：先把默认曲停掉并撤下自动播放意图，
  // 否则收礼人会先听到平台默认曲、几秒后才被切成对方选的歌
  function expectSource() {
    shared.current=true
    revision.current++
    requested.current=false
    mode.current='file'
    graph.current?.box?.stop()
    element.current?.pause()
    setPlaying(false)
    setBlocked(false)
    setTitle('正在载入 TA 选的音乐…')
  }

  useEffect(()=>{
    const audio=element.current
    const start=()=>setPlaying(true)
    const stop=()=>setPlaying(false)
    const error=()=>{
      setPlaying(false)
      // 默认曲放不出来（文件没上传上去 / 编码不支持）→ 退到合成音乐盒，
      // 别让整页变成静音。其它来源出错就照实提示。
      if(audio.src===defaultTrack||audio.src.endsWith('/we-wish-you-a-merry-christmas.mp3')) {
        toBox()
      }else setFailed(true)
    }
    audio.addEventListener('playing',start)
    audio.addEventListener('pause',stop)
    audio.addEventListener('error',error)
    audio.volume=.58
    // 先看上次传的曲还在不在：在就接回来（不出声，等点击），不在就放默认曲
    restore().then(restored=>{ if(!restored)play() })
    let frame
    function analyse(){
      const chain=graph.current
      // 合成曲不会触发 audio 的 playing/pause 事件，得直接问音乐盒
      const active=mode.current==='box'
        ? Boolean(chain?.box?.playing)
        : Boolean(element.current && !element.current.paused)
      if(chain && active){
        chain.analyser.getByteFrequencyData(chain.values)
        let sum=0
        for(let i=1;i<chain.values.length;i++)sum+=chain.values[i]
        level.current=Math.min(1,sum/((chain.values.length-1)*72))
      }else level.current=0
      frame=requestAnimationFrame(analyse)
    }
    frame=requestAnimationFrame(analyse)
    return ()=>{
      revision.current++
      audio.pause()
      audio.removeEventListener('playing',start)
      audio.removeEventListener('pause',stop)
      audio.removeEventListener('error',error)
      cancelAnimationFrame(frame)
      graph.current?.box?.dispose()
      graph.current?.context.close().catch(()=>{})
      if(localUrl.current)URL.revokeObjectURL(localUrl.current)
    }
  },[level])

  return {element,playing,blocked,title,failed,error,ownFile,file,upload,removeTrack,unlock,setSource,expectSource,fallback,toggle:()=>playing?pause():play(true)}
}
