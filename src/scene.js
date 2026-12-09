import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { Pass } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { makeSky } from './sky'
import { random } from './random'
import { makeTree, startY } from './tree'
import { makeGallery } from './gallery'
import { makeGifts } from './gifts'

const TAU=Math.PI*2
const fit=(a,b,speed,dt)=>T.MathUtils.damp(a,b,speed,dt)

class WorldPass extends Pass {
  constructor(sky, scene, camera) {
    super()
    this.sky=sky
    this.scene=scene
    this.camera=camera
    this.needsSwap=false
  }
  render(renderer, writeBuffer, readBuffer) {
    renderer.setRenderTarget(this.renderToScreen?null:readBuffer)
    renderer.clear()
    renderer.render(this.sky.scene,this.sky.camera)
    renderer.clearDepth()
    renderer.render(this.scene,this.camera)
  }
}

// 背景里的雪原是屏幕空间的一张画，俯视时它被拉长、颗粒全糊，整片地变成白板。
// 这一层是按世界坐标算的雪面：大尺度雪脊雪窝给起伏，细雪粒按视线与地面的夹角淡出（不然掠射角下全是摩尔纹）。
// 只铺在树周围，边缘 alpha 收到 0，接回背后那张画，接缝看不出来。
const groundVertex=`
  varying vec3 vWorld;
  void main(){
    vec4 wp=modelMatrix*vec4(position,1.);
    vWorld=wp.xyz;
    gl_Position=projectionMatrix*viewMatrix*wp;
  }
`
const groundFragment=`
  uniform float lift;
  varying vec3 vWorld;
  float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
  float noise(vec2 p){
    vec2 i=floor(p), f=fract(p), u=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);
  }
  void main(){
    vec2 p=vWorld.xz;
    // 雪脊 / 雪窝：三种尺度叠起来才有起伏，单层大噪声会读成一块很脏的云。
    // 值噪声的取值挤在 0.3~0.7，必须 smoothstep 拉开——直接线性用，经过 ACES 之后什么都不剩。
    float drift=noise(p*.20)*.52+noise(p*.62)*.30+noise(p*1.9)*.18;
    float d=smoothstep(.30,.72,drift);
    vec3 base=mix(vec3(.62,.70,.84),vec3(.95,.97,1.),d);
    // 再叠一层更细的雪面起伏：只有大尺度的话，一屏里就四五个大团，读成"光照不匀"而不是雪
    float fine=noise(p*2.6)*.58+noise(p*5.6)*.42;
    base*=.94+.12*smoothstep(.33,.67,fine);
    // 雪粒：掠射角下会糊成摩尔纹，用视线与地面的夹角（而不是距离）来控制，
    // 俯视时夹角接近 1 就全开，平视时远处理所当然地淡掉。
    vec3 V=normalize(cameraPosition-vWorld);
    float graze=smoothstep(.12,.5,V.y);
    float grain=smoothstep(.32,.70,noise(p*7.)*.6+noise(p*17.)*.4);
    base*=.93+.13*grain*graze;
    float r=length(p);
    // 衰减半径要卡准：俯视时整帧只到 r≈20（34×22 的画幅对角），所以 22 以内必须全实；
    // 再往外到 38 就收干净——默认视角下的雪山在 r>40，被这层盖住就会蒙一层白雾。
    // lift：俯视强度（0=默认机位，1=压到底）。这层是按世界坐标铺的，默认视角下
    // 远山和那排松树全在它的覆盖范围里，所以平时只给两成，让它退成一层薄质感；
    // 真正俯视、背后那张画被拉平的时候才铺满。
    float alpha=(1.-smoothstep(22.,38.,r))*(.90-.05*noise(p*.35))*mix(.20,1.,clamp(lift,0.,1.));
    gl_FragColor=vec4(base,alpha);
    #include <colorspace_fragment>
  }
`

function ground() {
  const group=new T.Group()
  const snowField=new T.Mesh(new T.PlaneGeometry(140,140),new T.ShaderMaterial({
    uniforms:{ lift:{value:0} },
    vertexShader:groundVertex,fragmentShader:groundFragment,
    transparent:true,depthWrite:false,
  }))
  snowField.rotation.x=-Math.PI/2
  snowField.position.y=startY-.428
  snowField.renderOrder=-5
  group.add(snowField)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=256
  const ctx=canvas.getContext('2d')
  // 雪地接暖光：整条渐变只走「暖白 → 中性灰 → 冷蓝」，暖色靠色相不靠饱和度。
  // 白雪上叠暖光不会更白，只会更暖——所以底色必须是冷白，树下的暖才站得住。
  // 光池半径要盖过树冠（半径 5.15）：核心只做到 2 个单位的话，暖色全被树枝挡住，
  // 露在外面的只剩已经衰减到发灰的外圈，看着就像没有反光。
  const gradient=ctx.createRadialGradient(128,128,10,128,128,128)
  gradient.addColorStop(0,'rgba(255,209,148,.90)')
  gradient.addColorStop(.16,'rgba(255,198,132,.78)')
  gradient.addColorStop(.30,'rgba(255,193,130,.56)')
  gradient.addColorStop(.42,'rgba(252,196,150,.33)')
  gradient.addColorStop(.54,'rgba(243,203,175,.15)')
  gradient.addColorStop(.68,'rgba(228,214,206,.04)')
  gradient.addColorStop(.80,'rgba(20,20,20,0)')
  gradient.addColorStop(1,'rgba(20,20,20,0)')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,256,256)
  const rng=random(1818)
  for(let i=0;i<4300;i++){
    const a=rng()*TAU,r=Math.sqrt(rng())*124,s=.2+rng()*1.75
    // 颗粒强度别跟着半径掉：光池边缘会因此从"有纹理的雪"突变成"一块光板"，像铺了张地毯
    const grain=.5+.5*(1-r/124)
    // 雪面颗粒是冰晶的冷白反光，只留 1/7 的暖点当灯光碎屑，否则颗粒读成沙砾
    ctx.fillStyle=i%7?'rgba(226,241,255,'+(grain*.19)+')':'rgba(255,216,166,'+(grain*.075)+')'
    ctx.fillRect(128+Math.cos(a)*r,128+Math.sin(a)*r,s,s*.83)
  }
  // 灯光在雪面上碎成的小高光：越靠近树越密、越亮
  for(let i=0;i<1500;i++){
    const a=rng()*TAU,r=Math.sqrt(rng())*60,s=.35+rng()*1.6
    ctx.fillStyle='rgba(255,234,190,'+(.09+(1-r/60)*.36)+')'
    ctx.fillRect(128+Math.cos(a)*r,128+Math.sin(a)*r,s,s)
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  // 相机几乎贴着地平线看，地面在屏幕上被压得极扁：平面太小的话光池只够铺到树根一圈。
  // 44×44 让暖光能真正铺开成一道光晕，而不是树下一小块。
  const glow=new T.Mesh(new T.PlaneGeometry(44,44),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}))
  glow.rotation.x=-Math.PI/2
  glow.position.y=startY-.42
  glow.renderOrder=-4
  group.add(glow)
  const ringMaterial=new T.MeshBasicMaterial({color:'#ebb278',transparent:true,opacity:.13,depthWrite:false,toneMapped:false,side:T.DoubleSide})
  const ring=new T.Mesh(new T.RingGeometry(6.51,6.55,128),ringMaterial)
  ring.rotation.x=-Math.PI/2
  ring.position.y=startY-.405
  ring.renderOrder=-3
  group.add(ring)
  return { group,ringMaterial,snow:snowField }
}

const snowVertex=`
  uniform float time; uniform float pixels;
  attribute float seed; attribute float size;
  varying float vAlpha;
  void main(){
    vec3 p=position;
    p.y=mod(p.y-time*(.36+seed*.77)+32.,28.)-10.;
    p.x+=sin(time*.5+seed*37.+p.y*.32)*(.38+seed*.5);
    p.z+=cos(time*.39+seed*41.)*.53;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    vAlpha=smoothstep(3.,11.,-mv.z)*(.24+seed*.61)*smoothstep(-9.5,-6.,p.y);
    gl_PointSize=clamp(size*pixels*38./max(2.,-mv.z),1.,12.);
    gl_Position=projectionMatrix*mv;
  }
`
const snowFragment=`
  varying float vAlpha;
  void main(){
    float r=length(gl_PointCoord-.5);
    float a=(1.-smoothstep(.07,.48,r))*vAlpha;
    if(a<.018)discard;
    gl_FragColor=vec4(.63,.81,1.,a);
    #include <colorspace_fragment>
  }
`

function snowfall(lite) {
  const rng=random(4817), points=[], sizes=[], seeds=[]
  for(let i=0;i<(lite?400:1400);i++){
    const angle=rng()*TAU,r=Math.sqrt(rng())*30
    points.push(Math.cos(angle)*r,rng()*28,Math.sin(angle)*r)
    sizes.push(.85+Math.pow(rng(),4)*4.3)
    seeds.push(rng())
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('seed',new T.Float32BufferAttribute(seeds,1))
  geo.setAttribute('size',new T.Float32BufferAttribute(sizes,1))
  const snow=new T.Points(geo,new T.ShaderMaterial({ uniforms:{time:{value:0},pixels:{value:1}},
    vertexShader:snowVertex,fragmentShader:snowFragment,transparent:true,depthWrite:false,toneMapped:false }))
  snow.frustumCulled=false
  return snow
}

// 雪面晶光：俯视时整片地面只剩画布底边被拉长，一片死白；这层世界坐标的碎钻贴着地面铺开，
// 远的按距离淡出（不然掠射角下全是摩尔纹），近的带闪，俯视时就是「满野雪的细碎反光」。
const glintVertex=`
  uniform float time; uniform float pixels;
  attribute float seed;
  varying float vAlpha;
  void main(){
    vec4 mv=modelViewMatrix*vec4(position,1.);
    float dist=-mv.z;
    float twinkle=.5+.5*sin(time*(.55+seed*1.9)+seed*77.);
    vAlpha=smoothstep(52.,16.,dist)*(.22+seed*.78)*(.22+.78*twinkle*twinkle);
    gl_PointSize=clamp(pixels*30./max(2.,dist),1.,3.4);
    gl_Position=projectionMatrix*mv;
  }
`
const glintFragment=`
  varying float vAlpha;
  void main(){
    float r=length(gl_PointCoord-.5);
    float a=(1.-smoothstep(.06,.5,r))*vAlpha;
    if(a<.01)discard;
    gl_FragColor=vec4(.80,.90,1.,a);
    #include <colorspace_fragment>
  }
`

function glints(lite) {
  const rng=random(9241), points=[], seeds=[]
  for(let i=0;i<(lite?700:3200);i++){
    // 面积均匀取样：sqrt 让圆盘内密度一致，否则全挤在树根
    const angle=rng()*TAU, r=Math.sqrt(rng())*46
    points.push(Math.cos(angle)*r, 0, Math.sin(angle)*r)
    seeds.push(rng())
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('seed',new T.Float32BufferAttribute(seeds,1))
  const mesh=new T.Points(geo,new T.ShaderMaterial({ uniforms:{time:{value:0},pixels:{value:1}},
    vertexShader:glintVertex,fragmentShader:glintFragment,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,toneMapped:false }))
  mesh.frustumCulled=false
  mesh.position.y=startY-.411
  mesh.renderOrder=-2
  return mesh
}

export function createWorld(element, options) {
  const { lite, config, hand, audio, onStatus, onDegraded, onGift }=options
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer=new T.WebGLRenderer({alpha:false,antialias:lite,powerPreference:'high-performance', preserveDrawingBuffer:false})
  renderer.autoClear=false
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.12
  renderer.domElement.setAttribute('role','img')
  renderer.domElement.setAttribute('aria-label','极光与星雪中的三维圣诞树，拖动旋转，滚动缩放')
  element.append(renderer.domElement)
  const scene=new T.Scene()
  scene.fog=new T.Fog('#142b3b',37,72)
  const camera=new T.PerspectiveCamera(40,1,.3,150)
  let initialPosition=false
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.enablePan=false
  controls.enableDamping=!reduce
  controls.dampingFactor=.085
  controls.minDistance=8
  controls.maxDistance=45
  controls.minPolarAngle=.55
  controls.maxPolarAngle=Math.PI*.55
  controls.target.set(0,.74,0)
  const sky=makeSky(lite)
  const tree=makeTree(lite,config)
  const gallery=makeGallery(reduce,renderer)
  tree.root.add(gallery.root)
  // 礼物盒挂在场景根上而不是 tree.root 上：树会慢慢自转，礼物盒是摆在雪地里的，不该跟着转
  const giftBoxes=makeGifts(lite,reduce)
  const snow=snowfall(lite)
  const field=ground()
  const fieldGlints=glints(lite)
  scene.add(tree.root,snow,field.group,fieldGlints,giftBoxes.root)
  // 地面反照率上来了：半球光的"地面色"要跟着提亮，否则树底会挂在白雪上一片死黑
  // 顺带偏暖一点——雪面把树上的灯反上来，枝条底部是暖的
  scene.add(new T.HemisphereLight('#b0e2f4','#9c9080',1.18))
  const cool=new T.DirectionalLight('#a0dfff',1.92)
  cool.position.set(-8,6,-6)
  const warm=new T.DirectionalLight('#ffe1a6',1.90)
  warm.position.set(6,5,9)
  const rim=new T.DirectionalLight('#69cba3',.77)
  rim.position.set(-6,3,7)
  scene.add(cool,warm,rim)
  const generator=new T.PMREMGenerator(renderer)
  const studio=new RoomEnvironment()
  const environment=generator.fromScene(studio,.032)
  scene.environment=environment.texture
  scene.environmentIntensity=.39
  studio.dispose()
  generator.dispose()
  // 盒子顶上那行"轻点"：DOM 做比在 3D 里画字省事得多，字体也更清楚。
  // 每帧只改 transform，状态变化才改 dataset（CSS 负责淡入淡出）。
  const giftHints=[]
  for(let i=0;i<giftBoxes.count;i++){
    const el=document.createElement('div')
    el.className='gift-hint'
    el.setAttribute('aria-hidden','true')
    el.appendChild(document.createElement('i'))
    element.appendChild(el)
    giftHints.push(el)
  }
  let uiClock=0
  const worldPass=new WorldPass(sky,scene,camera)
  const composer=lite?null:new EffectComposer(renderer)
  // 阈值抬高：白雪本身亮度就够过阈值，不抬的话整片地会被 bloom 糊上一层白雾，
  // 树下的暖光就再也显不出来了。真正需要发光的灯串/星星是 HDR 值，照样过。
  const bloom=lite?null:new UnrealBloomPass(new T.Vector2(1,1),.34,.49,1.02)
  const output=lite?null:new OutputPass()
  if(composer) {
    composer.addPass(worldPass)
    composer.addPass(bloom)
    composer.addPass(output)
  }
  let mode='tree', frameId=0, prev=null, time=0, spread=0, floating=0, level=0, pixels=1, burstWidth=1, status='', disposed=false, degraded=false
  const mouse={x:0,y:0,active:false,pinch:false}
  let activePointer=null
  let giftPress=null
  const surface=renderer.domElement
  function coordinates(event) {
    const rect=surface.getBoundingClientRect()
    if(!rect.width || !rect.height)return
    mouse.x=(event.clientX-rect.left)/rect.width*2-1
    mouse.y=1-(event.clientY-rect.top)/rect.height*2
    mouse.active=event.clientX>=rect.left && event.clientX<=rect.right && event.clientY>=rect.top && event.clientY<=rect.bottom
  }
  const down=event=>{
    if(event.button!==0 || activePointer!==null)return
    activePointer=event.pointerId
    coordinates(event)
    // 按在礼物盒上时先不启动"星光绽放"：不然每点一次礼盒，树都先炸开半下再收回去
    const hit=giftBoxes.pick(camera,mouse.x,mouse.y)
    if(hit) {
      giftPress={id:hit,at:performance.now(),x:event.clientX,y:event.clientY}
      return
    }
    if(event.pointerType==='touch' && gallery.tap(camera,mouse.x,mouse.y)) {
      mouse.active=false
      return
    }
    mouse.pinch=true
  }
  const up=event=>{
    if(event.pointerId!==activePointer)return
    activePointer=null
    mouse.pinch=false
    if(giftPress) {
      // 松手时既没超时、也没移开，才算"点了一下"；拖着转视角时松手不该顺手弹卡片
      const quick=performance.now()-giftPress.at<520
      const still=Math.hypot((event.clientX||0)-giftPress.x,(event.clientY||0)-giftPress.y)<10
      if(quick && still && event.type!=='pointercancel') onGift?.(giftPress.id)
      giftPress=null
    }
    if(event.pointerType==='touch' || event.type==='pointercancel')mouse.active=false
  }
  const leave=()=>{ mouse.active=false }
  const blur=()=>{ activePointer=null; mouse.active=false; mouse.pinch=false; giftPress=null }
  surface.addEventListener('pointermove',coordinates)
  surface.addEventListener('pointerleave',leave)
  surface.addEventListener('pointerdown',down)
  window.addEventListener('pointerup',up)
  window.addEventListener('pointercancel',up)
  window.addEventListener('blur',blur)
  function resize() {
    const w=element.clientWidth,h=element.clientHeight
    viewW=w; viewH=h
    if(!w||!h)return
    const mobile=w<760, ratio=w/h
    burstWidth=T.MathUtils.clamp(ratio*.81,.43,1)
    pixels=degraded?1:Math.min(lite?1:1.45,window.devicePixelRatio||1)
    renderer.setPixelRatio(pixels)
    renderer.setSize(w,h,false)
    if(composer){composer.setPixelRatio(pixels);composer.setSize(w,h)}
    sky.resize(w,h)
    camera.aspect=ratio
    scene.fog.near=mobile?45:37
    gallery.resize(mobile)
    giftBoxes.resize(mobile)
    if(!initialPosition) {
      // 窄屏别退太远：树只占一半画高，下面会空出一大片死地
      camera.position.set(0,3.45,mobile?Math.min(38,Math.max(33,18.2/ratio)):29.5)
      camera.lookAt(controls.target)
      initialPosition=true
    }
    // 手机上把取景往左挪 2%：树的枝叶是随机长的，右半边比左半边多出几像素，
    // 树尖虽然压在正中，整棵看过去仍会"偏右一点"。挪一点点就正了。
    camera.setViewOffset(w,h,mobile?w*.02:-w*.083,mobile?-h*.012:-h*.005,w,h)
    camera.updateProjectionMatrix()
    controls.update()
  }
  let viewW=0, viewH=0
  const observer=new ResizeObserver(resize)
  observer.observe(element)
  resize()

  // 真机兜底：预热 1 秒后开始计样，采满 90 帧或 2 秒就判定；均值 >26ms 降一档，只降一次不回弹
  // 全程按时间推进，避免"卡到凑不满帧数就永远不判定"
  let probeStart=0, sampling=false, sampleFrames=0, sampleElapsed=0, probed=Boolean(lite)
  function degrade() {
    if(degraded||lite)return
    degraded=true
    pixels=1
    renderer.setPixelRatio(1)
    const w=element.clientWidth,h=element.clientHeight
    renderer.setSize(w,h,false)
    if(composer){composer.setPixelRatio(1);composer.setSize(w,h)}
    if(bloom)bloom.enabled=false
    onDegraded?.()
  }

  function tick(now) {
    if(disposed)return
    frameId=requestAnimationFrame(tick)
    const dt=prev===null?1/60:Math.min(.14,Math.max(0,(now-prev)/1000))
    prev=now
    if(!probed) {
      if(!probeStart)probeStart=now
      // 前一秒不采样：着色器编译与首帧上传的尖峰不算数
      if(!sampling && now-probeStart>=1000)sampling=true
      if(sampling) {
        sampleFrames++
        sampleElapsed+=dt
        if(sampleElapsed>=2 || sampleFrames>=90) {
          probed=true
          if(sampleElapsed/sampleFrames>.026)degrade()
        }
      }
    }
    if(!reduce)time+=dt
    controls.update()
    const current=hand.current
    const control=current.present && !mouse.pinch
      ? {x:current.x*2-1,y:1-current.y*2,active:current.gesture!=='fist',pinch:current.gesture==='pinch',hand:true}
      : mouse
    const handBurst=current.present && (current.gesture==='pinch'||current.gesture==='open')
    const burst=mouse.pinch || handBurst
    spread=fit(spread,burst?1:0,burst?7.6:5.9,dt)
    if(burst && spread>.999)spread=1
    if(!burst && spread<.0007)spread=0
    floating=fit(floating,mode==='float'?1:0,2.8,dt)
    level=fit(level,audio.current,6,dt)
    tree.frame({time,dt,spread,burstWidth,floating,audio:level,pixels,reduce})
    snow.material.uniforms.time.value=time
    snow.material.uniforms.pixels.value=pixels
    fieldGlints.material.uniforms.time.value=time
    fieldGlints.material.uniforms.pixels.value=pixels
    sky.uniforms.time.value=time
    // 背景没有真正的三维几何，只能每帧按镜头方向反推：方位角决定横向滑动与色相，
    // 俯仰角决定地平线落在画面哪个高度——俯视时雪原会真的铺满画面。
    const dx=controls.target.x-camera.position.x, dz=controls.target.z-camera.position.z
    sky.setView(Math.atan2(dx,dz), Math.atan2(camera.position.y-controls.target.y, Math.hypot(dx,dz)))
    field.snow.material.uniforms.lift.value=Math.min(1,Math.max(0,-sky.uniforms.panY.value/.55))
    field.ringMaterial.opacity=.10+Math.sin(time*.8)*.035
    const hovered=gallery.frame(camera,control,time,dt,tree.root.rotation.y)
    const giftFrame=giftBoxes.frame(camera,control,time,dt)
    const overGift=giftFrame.over
    // 标签等 2.6 秒再出来：先让人看一眼树，再提示礼盒。reduce 模式下 time 不推进，
    // 所以这里用自己累加的 uiClock，不然"减少动效"的用户永远看不到提示。
    uiClock+=dt
    // 卡片开着的时候标签收起来（不然会浮在卡片边上），关掉就回来——
    // 第一次点完就永久收掉的话，另外两只盒子她可能就不知道也能点。
    const ready=uiClock>2.6 && !giftFrame.open
    for(let i=0;i<giftHints.length;i++){
      const anchor=giftFrame.anchors[i], el=giftHints[i]
      const on=Boolean(anchor?.on) && ready
      const flag=on?'1':'0'
      if(el.dataset.on!==flag)el.dataset.on=flag
      // 被指到的那只，标签也换一身亮色，和脚下烧起来的环对上
      const hotFlag=giftFrame.hot===i?'1':'0'
      if(el.dataset.hot!==hotFlag)el.dataset.hot=hotFlag
      if(on)el.style.transform=`translate3d(${((anchor.x*.5+.5)*viewW).toFixed(1)}px,${((-.5*anchor.y+.5)*viewH).toFixed(1)}px,0) translate(-50%,-100%)`
    }
    const next=burst?'burst':(hovered||overGift)?'hover':'idle'
    if(next!==status){status=next;onStatus(next);surface.style.cursor=burst?'grabbing':(hovered||overGift)?'pointer':'grab'}
    if(composer)composer.render(dt)
    else {worldPass.renderToScreen=true;worldPass.render(renderer,null,null)}
  }
  frameId=requestAnimationFrame(tick)
  // 开发期调试入口（生产构建里 import.meta.env.DEV 为 false，会被摇掉）
  if(import.meta.env.DEV)globalThis.__aurora={degrade,probe:()=>({sampleFrames,sampleElapsed,probed,degraded})}

  return {
    config: tree.update,
    photos: gallery.update,
    gift(id){ giftBoxes.open(id) },
    setMode(next){ mode=next },
    degrade,
    dispose(){
      disposed=true
      cancelAnimationFrame(frameId)
      observer.disconnect()
      controls.dispose()
      surface.removeEventListener('pointermove',coordinates)
      surface.removeEventListener('pointerleave',leave)
      surface.removeEventListener('pointerdown',down)
      window.removeEventListener('pointerup',up)
      window.removeEventListener('pointercancel',up)
      window.removeEventListener('blur',blur)
      for(const el of giftHints)el.remove()
      gallery.dispose()
      giftBoxes.dispose()
      sky.dispose()
      environment.dispose()
      scene.traverse(object=>{
        object.geometry?.dispose()
        object.material?.map?.dispose()
        object.material?.dispose()
      })
      bloom?.dispose()
      output?.dispose()
      composer?.dispose()
      renderer.dispose()
      surface.remove()
    },
  }
}
