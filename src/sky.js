import * as T from 'three'
import { random } from './random'

const screenVertex = `
  varying vec2 vUv;
  void main(){ vUv=uv; gl_Position=vec4(position.xy, 1.0, 1.0); }
`

const skyFragment = `
  uniform float time;
  uniform float aspect;
  uniform float mobile;
  uniform float lightweight;
  // 视角相关的三个量：横向视差、以及极光的两个色相锚点
  // （方位角由 JS 换算成 panX / tintA / tintB，转一圈颜色会走 青绿→靛蓝→紫→玫瑰）
  uniform float panX;
  uniform float panY;
  uniform vec3 tintA;
  uniform vec3 tintB;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453123); }
  float noise(vec2 p){
    vec2 i=floor(p), f=fract(p);
    vec2 u=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);
  }
  float clouds(vec2 p){
    return .54*noise(p)+.25*noise(p*2.1)+.12*noise(p*4.2)+.06*noise(p*8.4);
  }
  vec3 curtain(vec2 p,float id){
    float x=p.x;
    float arc=.69+id*.115+.113*sin(x*2.3+id*1.26+time*.062)
      +.065*sin(x*5.5+id*2.4-time*.075)+.036*sin(x*10.8+id*.8+time*.09);
    float height=p.y-arc;
    float folds=x+.038*sin(10.*x+time*.15+id*2.)+.018*sin(p.y*5.+x*14.);
    // 两层尺度混合的褶皱：单一高频噪声会把极光切成等宽的竖条（像条形码）
    float coarse=noise(vec2(folds*26.,id*3.1));
    float grainRib=noise(vec2(folds*83.,p.y*3.+id*5.3));
    float ribs=pow(.18+.82*(coarse*.55+grainRib*.45),1.38);
    float fine=noise(vec2(folds*220.,p.y*8.+time*.09));
    float vein=sin(folds*63.+id*7.)*.5+.5;
    float band=exp(-abs(height)*56.);
    float rays=smoothstep(-.052,.038,height)*exp(-max(height,0.)*7.2);
    float envelope=smoothstep(-.92,-.36,x)*(1.-smoothstep(.46,1.22,x));
    float variation=.28+.72*clouds(vec2(x*8.+id*9.,time*.14));
    // 颜色跟着方位走：同一屏里左边偏 tintA、右边偏 tintB，转起来看到的色相就不一样
    vec3 tint=mix(tintA,tintB,smoothstep(-.85,.85,x));
    // 暗端只能压到一半：原配色从 (.075,.90,.61) 退到 (.012,.45,.31)，绿意还留着，
    // 所以整片光幕是半透明的绿纱；压到接近黑就只剩一根亮芯，细密光丝全部消失。
    vec3 hi=mix(tint*.52,tint,pow(band,1.5));
    // 下缘偏紫红：真极光的底面是紫的，纯跟主色走会变成一根蓝管子
    vec3 acc=vec3(tint.r*.72+tint.g*.16,tint.g*.13+tint.b*.05,tint.b*.92);
    vec3 shade=mix(hi,acc,smoothstep(.025,.17,height)*(.55+.42*sin(x*4.+id)*sin(x*4.+id)));
    return (shade*(band*(.45+.33*fine)+rays*(.17+1.9*ribs*mix(.4,1.,vein)))+
      tint*.14*exp(-abs(height)*16.))*variation*envelope*(1.-id*.16);
  }
  float starfield(vec2 p,float grids,float cutoff) {
    vec2 g=p*grids, cell=floor(g), f=fract(g)-.5;
    float h=hash(cell+grids);
    vec2 s=vec2(hash(cell+56.),hash(cell-22.))-.5;
    float d=length(f-s*.70);
    return smoothstep(cutoff,1.,h) * (exp(-d*d*820.)+.19*exp(-d*d*115.))
      * (.82+.18*sin(time*.64+h*110.));
  }
  void main(){
    // 天幕挂在无穷远，只跟视线方向有关：panX 来自方位角（转头 → 整片天横着滑过一个画幅），
    // panY 来自俯仰角（低头 → 地平线连同极光一起抬上去）。
    // 地形层用同一组 panX/panY，两层才不会脱开。
    vec2 uv=vec2(vUv.x+panX,vUv.y+panY);
    vec2 p=vec2((vUv.x-.5)*mix(clamp(aspect,.82,2.1),1.30,mobile)+panX,uv.y);
    vec3 c=mix(vec3(.045,.135,.191),vec3(.012,.028,.068),smoothstep(.13,.96,uv.y));
    c+=vec3(.037,.026,.092)*exp(-length((uv-vec2(.76,.72))*vec2(2.,3.))*2.);
    c+=vec3(.009,.044,.054)*clouds(vec2(p.x*6.,p.y*11.))*sin(uv.y*3.1);
    vec2 st=vec2(uv.x*aspect,uv.y);
    float stars=starfield(st,mix(163.,102.,lightweight),.73)*.63+starfield(st,mix(73.,48.,lightweight),.94)*.92;
    c+=vec3(.58,.76,1.)*stars*smoothstep(.16,.48,uv.y);
    vec2 a=p;
    a.y+=.20*a.x+.035*sin(a.x*6.+time*.05);
    vec3 lights=curtain(a,0.)*.72+curtain(a+vec2(.25,.16),1.)*.61;
    if(lightweight<.5)lights+=curtain(a-vec2(.20,.002),2.)*.37;
    c+=lights*smoothstep(.28,.57,uv.y);
    vec2 moon=(uv-vec2(mix(.88,.82,mobile),.827))*vec2(aspect,1.);
    float moonR=length(moon);
    float moonMask=1.-smoothstep(.014,.015,moonR);
    vec2 moonSurface=moon*68.;
    float moonLight=.54+.28*clouds(moonSurface*8.)+.24*sqrt(max(0.,1.-length(moonSurface)));
    float crescent=smoothstep(.015,.023,length(moon-vec2(.008,.004)));
    c+=vec3(.73,.80,.82)*moonMask*moonLight*(.09+.91*crescent);
    c+=vec3(.15,.21,.30)*exp(-moonR*17.)*.58;
    // 抖动必须放在 pow 之后：暗部被 gamma 压过，放线性空间会被一起压没，条带照样在
    float grain=hash(gl_FragCoord.xy+fract(time)*.001)-.5;
    vec3 col=pow(max(c,0.),vec3(2.45))+grain*.014;
    gl_FragColor=vec4(max(col,0.),1.);
    #include <colorspace_fragment>
  }
`

const terrainFragment = `
  uniform sampler2D image;
  uniform float panX;
  uniform float panY;
  uniform float snowTop;
  varying vec2 vUv;
  void main(){
    // 横向走镜像平铺：跟着视角滑出去也不会在左右边缘留下空白（雪山左右对折，看不出接缝）
    float m=mod(vUv.x+panX,2.);
    // 纵向不能直接夹住：俯视时"雪线以下"会整个滑出画布，夹边等于把底边一行拉成一片死白。
    // 改成把画布里的整条雪带按比例摊到「屏幕底边 → 雪线」之间，颗粒、雪堆阴影都还在。
    // panY=0 时这就是恒等变换，默认构图不变；抬头（panY>0）则是把雪带压扁，正好是仰视该有的样子。
    float seam=snowTop-panY;
    float ty=vUv.y>=seam ? vUv.y+panY : snowTop*(vUv.y/max(seam,.0001));
    gl_FragColor=texture2D(image,vec2(1.-abs(m-1.),clamp(ty,0.,1.)));
    #include <colorspace_fragment>
  }
`

// 极光配色按方位轮换：转一圈依次是 青绿 → 冰蓝 → 靛蓝 → 紫罗兰 → 玫瑰。
// 数值是 shader 里 y 通道的原生尺度（后面还有一次 pow 2.45），别换成 sRGB 十六进制。
// 关键：各色的"pow 之后"亮度要压到接近，否则蓝色通道一饱和就把光束纹理糊平（绿是亮度主力，
// 蓝紫必须把通道值顶到 1 以上才追得回来，超过 1 让它自然削顶成白芯，反而更像真极光）。
const PHASE = [
  [.075,.90,.61],
  [.14,.78,.92],
  [.40,.52,1.15],
  [.92,.36,1.05],
  [1.00,.44,.60],
]

function cycle(t, out) {
  const n=PHASE.length
  const f=(((t%1)+1)%1)*n
  const i=Math.floor(f)%n, j=(i+1)%n, k=f-Math.floor(f)
  const w=k*k*(3-2*k), a=PHASE[i], b=PHASE[j]
  out.set(a[0]+(b[0]-a[0])*w, a[1]+(b[1]-a[1])*w, a[2]+(b[2]-a[2])*w)
}

// scene.js 里的相机是 PerspectiveCamera(40, …)，半视角 20°
const TAN_HALF=Math.tan(20*Math.PI/180)
const TAU=Math.PI*2
// 与 scene.js 的 controls.minPolarAngle=.55 对应：压到底时视线向下 58.5°，俯仰曲线的满量程
const LOOK_MAX=Math.PI/2-.55
const horizonAt=look=>.5+.5*Math.tan(look)/TAN_HALF

export function makeSky(lite) {
  const scene = new T.Scene()
  const camera = new T.Camera()
  const quad = new T.PlaneGeometry(2, 2)
  const uniforms = {
    time:{value:0}, aspect:{value:1}, mobile:{value:0}, lightweight:{value:lite?1:0},
    panX:{value:0}, panY:{value:0},
    tintA:{value:new T.Vector3(...PHASE[0])}, tintB:{value:new T.Vector3(...PHASE[1])},
  }
  const sky = new T.Mesh(quad, new T.ShaderMaterial({ uniforms, vertexShader:screenVertex, fragmentShader:skyFragment, depthTest:false, depthWrite:false }))
  sky.frustumCulled = false
  scene.add(sky)
  const texture = new T.CanvasTexture(document.createElement('canvas'))
  texture.colorSpace = T.SRGBColorSpace
  // 地形和天幕要用同一组平移量，否则山会从极光上飘开
  const terrainUniforms = { image:{value:texture}, panX:{value:0}, panY:{value:0}, snowTop:{value:.272} }
  const terrain = new T.Mesh(quad, new T.ShaderMaterial({
    uniforms:terrainUniforms, vertexShader:screenVertex, fragmentShader:terrainFragment,
    transparent:true, depthTest:false, depthWrite:false,
  }))
  terrain.frustumCulled = false
  terrain.renderOrder = 1
  scene.add(terrain)
  let drawnWidth = 0, drawnHeight = 0, repaint = 0
  // 方位角是累加的：绕过 ±180° 时 atan2 会跳一整圈，不接起来背景会瞬移
  const view = { yaw:0, prev:null, base:null, snowTop:0 }
  const paint = (width, height) => {
    drawnWidth = width
    drawnHeight = height
    // 雪线的位置（纹理 v 坐标）：俯视时 panY 最多推到雪线刚好退出画面顶部，再往上就只剩拉长的底边
    view.snowTop = 1 - (drawTerrain(texture.image, width, height, lite) + .062)
    terrainUniforms.snowTop.value = view.snowTop
    texture.needsUpdate = true
  }
  return {
    scene, camera, uniforms,
    // azimuth：视线方位角（弧度，可任意累积）；lookDown：视线向下压了多少弧度（抬头为负）
    setView(azimuth, lookDown) {
      if(view.prev === null) view.prev = azimuth
      let step = azimuth - view.prev
      if(step > Math.PI) step -= TAU
      else if(step < -Math.PI) step += TAU
      view.yaw += step
      view.prev = azimuth
      // 转满一圈，天空横着走完 0.78 个画幅（走满一圈会因为镜像平铺露馅）
      uniforms.panX.value = -view.yaw / TAU * .78
      terrainUniforms.panX.value = uniforms.panX.value
      // 地平线本该落在哪：小孔成像下 tan(俯角) 占半视角的比例就是画面高度的一半
      const horizon = horizonAt(lookDown)
      // 第一帧的机位当基准，默认构图一点不动
      if(view.base === null) view.base = horizon
      const gap = horizon - view.base
      // 往下：理论位移就是 -gap（地平线跟着真实地平线走），但地形画只有一屏高，
      // 最多推到「雪线刚好退出画面顶部」。曲线用幂函数而不是 tanh——
      // tanh 头一两成就吃掉大半行程，稍微一拖天就没了；幂曲线全程均匀：
      // 小俯角几乎与物理一致，拖到底刚好铺满，中间那几档"三分之四视角"才留得住。
      const floor = view.snowTop ? view.snowTop - 1 - .02 : -.75
      if(gap >= 0) {
        const span = horizonAt(LOOK_MAX) - view.base
        uniforms.panY.value = floor * Math.pow(Math.min(gap / (span > .001 ? span : 1), 1), .72)
      } else {
        uniforms.panY.value = .24 * (1 - Math.exp(gap / .26))
      }
      terrainUniforms.panY.value = uniforms.panY.value
      // 色相跟着方位走，转 90° 换一种；tintA/tintB 差一点相位，一屏之内左右还有渐变
      const turn = -view.yaw / TAU
      cycle(turn, uniforms.tintA.value)
      cycle(turn + .07, uniforms.tintB.value)
    },
    resize(width, height) {
      uniforms.aspect.value = width / height
      uniforms.mobile.value = width < 760 ? 1 : 0
      // 首帧必须同步画好；之后的地形重绘防抖，避免手机地址栏收起时反复跑 1.3 万个矩形
      if(!drawnWidth || !drawnHeight) {
        paint(width, height)
        return
      }
      const changed = Math.abs(width - drawnWidth) / Math.max(1, drawnWidth) > .02
        || Math.abs(height - drawnHeight) / Math.max(1, drawnHeight) > .02
      if(!changed) return
      clearTimeout(repaint)
      // 防抖窗口内保留旧贴图，shader 按 uv 采样只会轻微拉伸，肉眼无感
      repaint = setTimeout(() => paint(width, height), 200)
    },
    dispose() {
      clearTimeout(repaint)
      quad.dispose(); sky.material.dispose(); terrain.material.dispose(); texture.dispose()
    },
  }
}

function drawTerrain(canvas, width, height, lite) {
  const scale = Math.min(1.6, devicePixelRatio || 1)
  canvas.width = Math.round(width*scale)
  canvas.height = Math.round(height*scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  const w=width, h=height, rng=random(8072), narrow=w<760
  const horizon = narrow ? .585 : .694
  const fill= (points, color) => {
    ctx.fillStyle=color
    ctx.beginPath()
    points.forEach(([x,y],i) => i ? ctx.lineTo(x*w,y*h) : ctx.moveTo(x*w,y*h))
    ctx.closePath()
    ctx.fill()
  }

  const ranges = [
    { offset:0, height: .17, color:'#152e44', snow:'#456274', shade:'#1c384c', haze:'#163644' },
    { offset:.034, height:.121, color:'#132b3c', snow:'#3c5969', shade:'#152e3e', haze:'#142d3c' },
    { offset:.068, height:.086, color:'#0e2634', snow:'#294854', shade:'#102a39', haze:'#122b38' },
  ]
  for(const [index, layer] of ranges.entries()) {
    const base=horizon-.052+layer.offset
    const outline=[[-.14,base]]
    const faces=[]
    let x=-.16+index*.03
    while(x<1.21) {
      const span=.067+rng()*.18, elevation=layer.height*(.38+rng()*.68)
      const peak=x+span*(.30+rng()*.28), top=base-elevation
      const left=[x,base-.003], tip=[peak,top], right=[x+span,base]
      const a=[x+(peak-x)*.57,base-elevation*.51], b=[peak+(x+span-peak)*.26,base-elevation*.69]
      const c=[peak+(x+span-peak)*.58,base-elevation*.36]
      outline.push(left,a,tip,b,c,right)
      faces.push({left,tip,right,a,b,c,elevation,span})
      x+=span*.87
    }
    const body=ctx.createLinearGradient(0,(base-layer.height)*h,0,(base+.06)*h)
    body.addColorStop(0,layer.color)
    body.addColorStop(1,layer.haze)
    fill([...outline,[1.2,horizon+.1],[-.2,horizon+.1]],body)
    for(const {tip,right,a,b,c,elevation,span} of faces) {
      const [px,py]=tip
      const ridge=[px+span*.13,py+elevation*.75]
      fill([tip,b,c,right,ridge,[px+span*.024,py+elevation*.31]], layer.shade)
      ctx.globalAlpha=.69
      fill([a,tip,b,[px+span*.045,py+elevation*.22],[px+span*.059,py+elevation*.45],
        [px-span*.013,py+elevation*.34],[px-span*.064,py+elevation*.51],
        [px-span*.082,py+elevation*.43]],layer.snow)
      ctx.globalAlpha=.27
      fill([tip,[px+span*.018,py+elevation*.27],ridge,[px+span*.085,py+elevation*.55],b],layer.snow)
      ctx.globalAlpha=1
    }
  }

  // 空气透视：从地平线往上压一层雾，把远山的多边形硬边和过亮雪面吃掉
  const haze=ctx.createLinearGradient(0,h*(horizon-.205),0,h*(horizon+.03))
  haze.addColorStop(0,'rgba(16,37,52,0)')
  haze.addColorStop(.58,'rgba(18,41,56,.30)')
  haze.addColorStop(1,'rgba(21,45,60,.60)')
  ctx.fillStyle=haze
  ctx.fillRect(0,h*(horizon-.205),w,h*.235)

  function pine(x,y,height,color,widthFactor) {
    const half=height*widthFactor
    ctx.fillStyle=color
    ctx.beginPath()
    ctx.moveTo(x,y-height)
    for(let i=1;i<=7;i++) {
      const k=i/7, yy=y-height+height*k*.94, xx=half*k
      ctx.lineTo(x-xx,yy)
      ctx.lineTo(x-xx*.55,yy-height*.028)
    }
    ctx.lineTo(x-half*.12,y)
    ctx.lineTo(x+half*.12,y)
    for(let i=7;i>0;i--) {
      const k=i/7, yy=y-height+height*k*.94, xx=half*k
      ctx.lineTo(x+xx*.5,yy-height*.023)
      ctx.lineTo(x+xx,yy+height*.027)
    }
    ctx.closePath()
    ctx.fill()
  }
  for(let row=0;row<3;row++) {
    const y=h*(horizon+row*.018)
    const color=['#193647','#102b3a','#0a2331'][row]
    for(let x=-20;x<w+20;x+=4+rng()*10) {
      const slope=Math.pow(Math.abs(x/w-.57)*1.75,1.5)
      pine(x,y+rng()*h*.017+Math.sin(x/w*9+row)*h*.013,(.012+rng()*.039)*(1+slope*.62)*h,color,.18+rng()*.12)
    }
  }

  // 雪面：整体走冷白（月光下的雪是蓝白的），亮度留给树下的暖光去抢
  const snow=ctx.createLinearGradient(0,(horizon+.022)*h,0,h)
  snow.addColorStop(0,'#a8c1d5')
  snow.addColorStop(.10,'#cfe1ee')
  snow.addColorStop(.34,'#e6f1f8')
  snow.addColorStop(.62,'#ecf5fb')
  snow.addColorStop(1,'#eaf3fb')
  fill([[-.1,horizon+.034],[.04,horizon+.043],[.2,horizon+.025],[.35,horizon+.047],[.55,horizon+.038],[.74,horizon+.045],[.9,horizon+.023],[1.1,horizon+.041],[1.1,1],[-.1,1]],snow)

  // 地平线羽化：山脚原本在白雪山面上切出一条硬直线
  const shore=ctx.createLinearGradient(0,h*(horizon-.006),0,h*(horizon+.045))
  shore.addColorStop(0,'rgba(196,216,231,0)')
  shore.addColorStop(.55,'rgba(200,219,233,.40)')
  shore.addColorStop(1,'rgba(206,224,237,.86)')
  ctx.fillStyle=shore
  ctx.fillRect(0,h*(horizon-.006),w,h*.052)

  // 雪堆背光面：大尺度冷蓝软斑，才是"雪原有厚度"的来源；小噪点在这个尺寸下全被缩没了
  // 纵向范围必须用 (.98-horizon) 收口：窄屏 horizon 是 .585，写死 .85 会把大半画到画布外，
  // 手机底部就剩一片白板。
  for(let i=0;i<22;i++) {
    const x=rng()*w, y=h*(horizon+.075+rng()*(.97-horizon-.075))
    const radius=(.07+rng()*.20)*w, squash=.14+rng()*.20
    const pool=ctx.createRadialGradient(x,y,0,x,y,radius)
    pool.addColorStop(0,'rgba(96,132,164,.17)')
    pool.addColorStop(.55,'rgba(96,132,164,.075)')
    pool.addColorStop(1,'rgba(96,132,164,0)')
    ctx.save()
    ctx.translate(x,y); ctx.scale(1,squash); ctx.translate(-x,-y)
    ctx.fillStyle=pool
    ctx.beginPath(); ctx.arc(x,y,radius,0,Math.PI*2); ctx.fill()
    ctx.restore()
  }
  // 雪脊：白高光 + 紧跟一道冷蓝，成对出现才有起伏
  for(let i=0;i<44;i++) {
    const y=h*(horizon+.055+rng()*(.96-horizon-.055))
    const length=(.05+rng()*.24)*w, x=rng()*w-length*.25
    const bend=h*(.003+rng()*.008), weight=Math.max(1,(y/h-horizon)*4.5)
    ctx.beginPath()
    ctx.moveTo(x,y)
    ctx.quadraticCurveTo(x+length*.5,y-bend,x+length,y)
    ctx.lineCap='round'
    ctx.strokeStyle='rgba(255,255,255,.54)'
    ctx.lineWidth=weight
    ctx.stroke()
    ctx.strokeStyle='rgba(104,140,172,.27)'
    ctx.lineWidth=weight*.9
    ctx.translate(0,weight*1.5)
    ctx.stroke()
    ctx.translate(0,-weight*1.5)
  }
  for(let i=0;i<(lite?2600:narrow?9500:13500);i++) {
    const x=rng()*w, y=h*(horizon+.05+rng()*(.95-horizon))
    const depth=(y/h-horizon)*3
    ctx.fillStyle=rng()<.58?'rgba(255,255,255,.42)':'rgba(126,158,186,.16)'
    ctx.fillRect(x,y,(.2+rng()*4.6)*depth,.3+depth*rng())
  }
  // 近处雪面的细碎晶光
  for(let i=0;i<(lite?420:narrow?1100:2100);i++) {
    const x=rng()*w, y=h*(horizon+.08+rng()*(.94-horizon))
    const size=.5+rng()*1.6
    ctx.fillStyle='rgba(255,255,255,'+(.3+rng()*.55)+')'
    ctx.fillRect(x,y,size,size)
  }
  for(let i=0;i<34;i++) {
    const side=i%2, x=(side ? .84+rng()*.19 : rng()*.18-.01)*w
    const y=h*(horizon+.039+rng()*.025)
    pine(x,y,h*(.022+rng()*.057)*(narrow?.8:1),side?'#0a202d':'#0b202c',.19+rng()*.09)
  }
  // 底部只压一层淡的冷影：既要保住左下角提示文字的可读性，又不能把白雪压回灰
  const vignette=ctx.createLinearGradient(0,h*.84,0,h)
  vignette.addColorStop(0,'rgba(10,26,40,0)')
  vignette.addColorStop(1,'rgba(10,26,40,.10)')
  ctx.fillStyle=vignette
  ctx.fillRect(0,h*.78,w,h*.22)
  return horizon
}
