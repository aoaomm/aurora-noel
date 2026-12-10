import { useEffect, useRef, useState } from 'react'

/* 默认曲换成本地那首音乐盒（400KB，同源、跟着 CDN 一起缓存）。
   原来默认的是别人 GitHub Pages 上那首《Christmas by Ikson》——6.87MB，
   而且在 preload="auto" 下会跟 3D 包抢带宽：慢网里 6.9MB 反过来把树拖到十几秒才出来。
   现在把它降级成兜底曲（本地文件放不出来时才去拿）。 */
export const defaultTrack=import.meta.env.BASE_URL+'audio/silent-night-music-box.mp3'
const fallbackTrack='https://nobody-r.github.io/christmas-tree/audio/christmas-by-ikson.mp3'

export function useSound(level) {
  const element=useRef(null), graph=useRef(null), requested=useRef(true), revision=useRef(0), localUrl=useRef(null)
  const [playing,setPlaying]=useState(false)
  const [blocked,setBlocked]=useState(false)
  const [title,setTitle]=useState('Silent Night · Music Box')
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
      graph.current={context,analyser,values:new Uint8Array(analyser.frequencyBinCount)}
    }
    const context=graph.current.context
    if(context.state==='suspended')context.resume().catch(()=>{})
  }
  async function play(interaction=false) {
    const audio=element.current
    if(!audio)return
    const id=++revision.current
    requested.current=true
    if(interaction){try{connect()}catch{}}
    try {
      await audio.play()
      if(id!==revision.current)return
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
    element.current?.pause()
    setBlocked(false)
  }
  function unlock() {
    const audio=element.current
    if(!audio)return
    // 这一步必须无条件做：好友的音乐可能还在下载，此时没有"播放意图"，
    // 但这是页面上唯一一次真实的用户手势，不趁现在把 AudioContext 建好并 resume，
    // 等歌下载完再 play() 就出了手势窗口，iOS/Safari 会直接拒掉，收礼人一点声音都没有。
    try{connect()}catch{}
    if(!requested.current || !audio.paused)return
    play(true)
  }
  // 好友分享的音乐拿不到时退回默认曲，别让收礼人一点声音都没有
  function fallback() {
    setTitle('Silent Night · Music Box')
    play(true)
  }

  function upload(file) {
    if(!file)return
    if(localUrl.current)URL.revokeObjectURL(localUrl.current)
    localUrl.current=URL.createObjectURL(file)
    element.current.src=localUrl.current
    setTitle(file.name)
    setFile(file)
    setFailed(false)
    play(true)
  }
  function setSource(url,name='好友分享的音乐') {
    if(localUrl.current)URL.revokeObjectURL(localUrl.current)
    localUrl.current=url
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
      if(chain && !audio.paused){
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
      graph.current?.context.close().catch(()=>{})
      if(localUrl.current)URL.revokeObjectURL(localUrl.current)
    }
  },[level])

  return {element,playing,blocked,title,failed,file,upload,unlock,setSource,expectSource,fallback,toggle:()=>playing?pause():play(true)}
}
