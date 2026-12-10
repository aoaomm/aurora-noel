import { useEffect, useRef, useState } from 'react'
import { Snowflake } from 'lucide-react'
import { random } from './random'

/* 一张纸卡，摆在极光夜空里。
   点卡片任意处（视觉引导是那枚火漆印）→ 卡片提起消散，树从夜色里浮出来。
   这一下点击同时把音频解锁了，所以收礼人不需要再点第二次。 */
export function Card({ name, message='愿今夜的星光，落在你身旁。', pending, onUnlock, onReveal, onFinish, toImage }) {
  const canvasRef=useRef(null)
  const [closing,setClosing]=useState(false)
  const timers=useRef([])
  const didOpen=useRef(false)
  const callbacks=useRef(null)
  callbacks.current={onUnlock,onReveal,onFinish}

  function open() {
    if(didOpen.current)return
    didOpen.current=true
    callbacks.current.onUnlock()
    // 先放树：卡片还在淡出时，3D 场景已经在后面就位，不能等卡片没了才黑屏加载
    callbacks.current.onReveal()
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
    if(reduce){callbacks.current.onFinish();return}
    setClosing(true)
    timers.current.push(setTimeout(()=>callbacks.current.onFinish(),1150))
  }

  useEffect(()=>{
    const canvas=canvasRef.current, context=canvas.getContext('2d')
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
    let width=0,height=0,scale=1,frame=0
    const start=performance.now(), rng=random(1205)
    // 比原来的开场少一半、也慢一半：贺卡是主角，雪只负责给空气一点动静
    const flakes=Array.from({length:150},()=>({
      x:rng(),y:rng(),a:rng(),speed:.1+rng()*.34,phase:rng()*Math.PI*2,
      size:.5+Math.pow(rng(),4)*4.4,
    }))
    function size(){
      width=canvas.clientWidth
      height=canvas.clientHeight
      scale=Math.min(1.5,devicePixelRatio)
      canvas.width=Math.max(1,Math.round(width*scale))
      canvas.height=Math.max(1,Math.round(height*scale))
      context.setTransform(scale,0,0,scale,0,0)
      if(reduced)paint(start)
    }
    function paint(now){
      if(!width||!height)return
      const time=(now-start)/1000
      context.clearRect(0,0,width,height)
      context.globalCompositeOperation='lighter'
      for(const p of flakes) {
        const x=p.x*width+Math.sin(time*.22+p.phase)*10
        const y=((p.y+time*p.speed*.022)%1)*height
        context.fillStyle=p.a>.72?'#ffe9c4':'#cdeaf5'
        context.globalAlpha=(.18+p.a*.5)*(.66+.34*Math.sin(time*.6+p.phase))
        context.beginPath()
        context.arc(x,y,p.size*.5,0,Math.PI*2)
        context.fill()
      }
      context.globalAlpha=1
      if(!reduced)frame=requestAnimationFrame(paint)
    }
    window.addEventListener('resize',size)
    size()
    if(!reduced)frame=requestAnimationFrame(paint)
    return ()=>{
      window.removeEventListener('resize',size)
      cancelAnimationFrame(frame)
      timers.current.forEach(clearTimeout)
    }
  },[])

  return <section className={'card-layer'+(closing?' is-open':'')} aria-label="圣诞贺卡">
    <canvas className="card-snow" ref={canvasRef} aria-hidden="true"/>
    <span className="card-halo" aria-hidden="true"/>
    <button type="button" className="card" onClick={open} aria-label="打开贺卡，走进圣诞树">
      <span className="card-frame" aria-hidden="true"/>
      <span className="card-kicker">For you</span>
      <span className="card-title">Merry<em>Christmas</em></span>
      <span className="card-rule" aria-hidden="true"><i/></span>
      <span className={'card-wish'+(pending?' is-pending':'')}>
        {pending
          ? <span className="card-loading">正在展开这封信…</span>
          : <>
              {/* 称呼用墨迹图时传 toImage；分享链接里那句"致 某某"是别人的名字，不能用写死的图 */}
              {name&&(toImage
                ? <img className="card-to-img" src={toImage} alt={'致 '+name}/>
                : <span className="card-to">致 {name}</span>)}
              <span className="card-body">{message}</span>
            </>}
      </span>
      <span className="card-foot" aria-hidden="true">
        <span>25 · 12</span><span>Aurora Christmas</span>
      </span>
      <span className="card-seal"><Snowflake size={25} strokeWidth={1.15}/></span>
      <span className="card-hint">轻触火漆印，打开这棵树</span>
    </button>
  </section>
}
