import { useEffect, useRef, useState } from 'react'
import { createMusicBox } from './musicbox'

/* 默认曲：程序化音乐盒，Jingle Bells，72 BPM，现场合成。

   原来是 `public/audio/silent-night-music-box.mp3`（398KB、40.8 秒、24kHz / 80kbps 单声道）。
   换成合成的原因：
   - 那首采样率只有 24kHz，音乐盒的金属泛音全被砍在 12kHz 以上，听上去发闷；
   - 40 秒循环，接缝落在乐句中间，每圈都听得见"跳回来"；
   - 想换慢版 Jingle Bells，现成录音（Kevin MacLeod）是 3.3MB / 319kbps，
     而本机没有 ffmpeg，压不了也裁不了——这页之前为带宽吃过大亏
     （原来 6.87MB 的 Ikson 把 3D 包拖到十几秒才出来，才换成的 398KB）。
   合成之后：0 字节下载、无版权无署名、循环无缝、速度写在代码里（BPM 常量）。

   mp3 仍然留着，只在 Web Audio 不可用时兜底；preload 已改成 none，不抢首屏带宽。 */
export const defaultTrack=import.meta.env.BASE_URL+'audio/silent-night-music-box.mp3'
const fallbackTrack='https://nobody-r.github.io/christmas-tree/audio/christmas-by-ikson.mp3'

export function useSound(level) {
  const element=useRef(null), graph=useRef(null), requested=useRef(true), revision=useRef(0), localUrl=useRef(null)
  // 'box' = 合成音乐盒；'file' = <audio> 里的东西（自己上传的 / 好友分享的）
  const mode=useRef('box')
  const [playing,setPlaying]=useState(false)
  const [blocked,setBlocked]=useState(false)
  const [title,setTitle]=useState('Jingle Bells · Music Box')
  const [failed,setFailed]=useState(false)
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
  // 好友分享的音乐拿不到时退回默认曲，别让收礼人一点声音都没有
  function fallback() {
    mode.current='box'
    setTitle('Jingle Bells · Music Box')
    play(true)
  }

  function upload(file) {
    if(!file)return
    if(localUrl.current)URL.revokeObjectURL(localUrl.current)
    localUrl.current=URL.createObjectURL(file)
    mode.current='file'
    graph.current?.box?.stop()
    element.current.src=localUrl.current
    setTitle(file.name)
    setFile(file)
    setFailed(false)
    play(true)
  }
  function setSource(url,name='好友分享的音乐') {
    if(localUrl.current)URL.revokeObjectURL(localUrl.current)
    localUrl.current=url
    mode.current='file'
    graph.current?.box?.stop()
    if(element.current)element.current.src=url
    setTitle(name)
    setFailed(false)
    play(true)
  }
  // 已知好友分享里带音乐：先把默认曲停掉并撤下自动播放意图，
  // 否则收礼人会先听到平台默认曲、几秒后才被切成对方选的歌
  function expectSource() {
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
      if(audio.src===defaultTrack) {
        audio.src=fallbackTrack
        setTitle('Christmas by Ikson')
        if(requested.current)play()
      }else setFailed(true)
    }
    audio.addEventListener('playing',start)
    audio.addEventListener('pause',stop)
    audio.addEventListener('error',error)
    audio.volume=.58
    play()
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

  return {element,playing,blocked,title,failed,file,upload,unlock,setSource,expectSource,fallback,toggle:()=>playing?pause():play(true)}
}
