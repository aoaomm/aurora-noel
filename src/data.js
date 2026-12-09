import { random } from './random'

const database = 'christmas-tree'
const store = 'gallery'
export function photoStorage(action, value) {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(database,1)
    request.onupgradeneeded=()=>{
      if(!request.result.objectStoreNames.contains(store))request.result.createObjectStore(store,{keyPath:'id'})
    }
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{
      const db=request.result
      const tx=db.transaction(store,action==='getAll'?'readonly':'readwrite')
      const table=tx.objectStore(store)
      const result=action==='getAll'?table.getAll():table[action](value)
      tx.oncomplete=()=>{ db.close(); resolve(result.result) }
      tx.onabort=tx.onerror=()=>{ db.close(); reject(tx.error??result.error) }
    }
  })
}

const palettes=[
  ['#162c36','#37666b','#badcd3','#f5d7a1'],
  ['#301b39','#77425a','#d99894','#f1c393'],
  ['#102746','#305b7a','#a4c9d5','#dfdafa'],
  ['#15302f','#406553','#96b7a2','#e9ce93'],
]
export function defaultPhotos() {
  return palettes.concat(palettes).map(([night,dusk,snow,moon],index)=>{
    const canvas=document.createElement('canvas')
    const size=360
    canvas.width=canvas.height=size
    const c=canvas.getContext('2d')
    const r=random(index+891)
    const bg=c.createLinearGradient(0,0,0,size)
    bg.addColorStop(0,night)
    bg.addColorStop(.76,dusk)
    bg.addColorStop(1,snow)
    c.fillStyle=bg
    c.fillRect(0,0,size,size)
    c.fillStyle=moon
    for(let i=0;i<85;i++){
      c.globalAlpha=.12+r()*.64
      c.fillRect(r()*size,r()*210,.6+r()*1.7,.6+r()*1.7)
    }
    c.globalAlpha=1
    c.beginPath()
    c.arc(81+r()*200,83+r()*61,21+r()*22,0,Math.PI*2)
    c.fill()
    for(let j=0;j<3;j++){
      c.fillStyle=j===2?night:j===1?dusk:snow
      c.globalAlpha=.78+j*.08
      c.beginPath()
      c.moveTo(-40,243+j*24)
      for(let x=-35;x<410;x+=28+r()*43){
        c.lineTo(x,215+j*26-r()*(85-j*20))
        c.lineTo(x+30,245+j*20-r()*31)
      }
      c.lineTo(390,360)
      c.lineTo(0,360)
      c.fill()
    }
    c.globalAlpha=1
    c.strokeStyle=moon
    c.lineWidth=1
    c.strokeRect(15,15,330,330)
    c.fillStyle='#fff2d3'
    c.font='11px Georgia'
    c.textAlign='center'
    c.letterSpacing='3px'
    c.fillText('CHRISTMAS '+String(index+1).padStart(2,'0'),180,322)
    return {id:'default-'+(index+1),name:'冬夜 '+(index+1),url:canvas.toDataURL('image/webp',.84),default:true}
  })
}

/* ---------- 三只礼物盒的卡片 ----------
   卡片上的图是现画的：这个项目没有任何外部素材（内置那 8 张相册插画也是 canvas 画的），
   断网、离线打开都不会掉图。想换成自己的照片，把下面的 image 换成图片地址就行。 */

// 折线山脊：从 base 往下填到画布底边，所以锯齿顶边就是远山轮廓
function ridge(c, base, color, alpha, wobble, rng, size) {
  c.globalAlpha = alpha
  c.fillStyle = color
  c.beginPath()
  c.moveTo(0, size)
  c.lineTo(0, base)
  for (let x = 0; x < size;) {
    const step = 22 + rng() * 48
    c.lineTo(x + step * .5, base - rng() * wobble)
    c.lineTo(x + step, base - rng() * wobble * .35)
    x += step
  }
  c.lineTo(size, size)
  c.closePath()
  c.fill()
  c.globalAlpha = 1
}

function giftArtwork(index) {
  const size = 480
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')
  const rng = random(index * 137 + 4211)
  const themes = [
    { sky: ['#071c31', '#103c4b', '#3d7f7c'], aurora: '#5ef0bd', moon: '#ffeec7' },
    { sky: ['#0b1526', '#241f38', '#4b3a4a'], aurora: '#a583e6', moon: '#ffe6b8' },
    { sky: ['#061626', '#123246', '#587c94'], aurora: '#8fb6ff', moon: '#f6f9ff' },
  ]
  const theme = themes[index % 3]

  const sky = c.createLinearGradient(0, 0, 0, size)
  sky.addColorStop(0, theme.sky[0])
  sky.addColorStop(.58, theme.sky[1])
  sky.addColorStop(1, theme.sky[2])
  c.fillStyle = sky
  c.fillRect(0, 0, size, size)

  for (let i = 0; i < 170; i++) {
    c.globalAlpha = .08 + rng() * .70
    c.fillStyle = rng() > .78 ? theme.moon : '#d2e7f4'
    const s = .6 + rng() * 1.7
    c.fillRect(rng() * size, rng() * size * .62, s, s)
  }
  c.globalAlpha = 1

  // 极光光带：三层薄纱叠着看才有"帘子"的感觉，单层只是一条色块。
  // 后两张（小屋 / 月亮）只留一两层很淡的，把焦点让给画面中间的东西。
  // 画在单独一张画布上再整体往下羽化：直接在正片上画的话，光带下沿会留一条横贯画面的硬边，
  // 读起来像天花板而不是极光。
  const curtain = document.createElement('canvas')
  curtain.width = curtain.height = size
  const cc = curtain.getContext('2d')
  const layers = index === 0 ? 3 : index === 1 ? 2 : 1
  const amp = index === 0 ? 24 : 15
  cc.globalCompositeOperation = 'lighter'
  for (let layer = 0; layer < layers; layer++) {
    const top = -26 + layer * 34
    cc.beginPath()
    cc.moveTo(-20, top)
    for (let x = -20; x <= size + 20; x += 14) {
      cc.lineTo(x, top + Math.sin(x * .016 + layer * 1.9) * amp + Math.sin(x * .0055 + layer) * 26)
    }
    for (let x = size + 20; x >= -20; x -= 14) {
      cc.lineTo(x, top + 58 + Math.sin(x * .016 + layer * 1.9) * amp + Math.sin(x * .0055 + layer) * 26)
    }
    cc.closePath()
    cc.fillStyle = theme.aurora
    cc.globalAlpha = Math.max(.035, (index === 0 ? .13 : .08) - layer * .017)
    cc.fill()
  }
  cc.globalCompositeOperation = 'destination-in'
  cc.globalAlpha = 1
  const fade = cc.createLinearGradient(0, 0, 0, size * .36)
  fade.addColorStop(0, 'rgba(255,255,255,1)')
  fade.addColorStop(.42, 'rgba(255,255,255,.52)')
  fade.addColorStop(1, 'rgba(255,255,255,0)')
  cc.fillStyle = fade
  cc.fillRect(0, 0, size, size)
  c.globalCompositeOperation = 'lighter'
  c.drawImage(curtain, 0, 0)
  c.globalCompositeOperation = 'source-over'

  // 小屋那张不放月亮：月亮一出现,暖窗就不是唯一的亮点了
  if (index !== 1) {
    const radius = index === 2 ? 60 : 30
    const mx = size * (index === 2 ? .66 : .70), my = size * (index === 2 ? .28 : .31)
    const halo = c.createRadialGradient(mx, my, radius * .7, mx, my, radius * 3.4)
    halo.addColorStop(0, 'rgba(255,244,214,.32)')
    halo.addColorStop(1, 'rgba(255,244,214,0)')
    c.fillStyle = halo
    c.beginPath()
    c.arc(mx, my, radius * 3.4, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = theme.moon
    c.beginPath()
    c.arc(mx, my, radius, 0, Math.PI * 2)
    c.fill()
  }

  ridge(c, size * .70, theme.sky[0], .58, 46, rng, size)
  ridge(c, size * .755, '#20323f', .62, 32, rng, size)

  if (index === 1) {
    const cx = size * .37, cy = size * .80
    const glow = c.createRadialGradient(cx, cy - 16, 6, cx, cy - 16, 96)
    glow.addColorStop(0, 'rgba(255,206,138,.52)')
    glow.addColorStop(1, 'rgba(255,206,138,0)')
    c.fillStyle = glow
    c.beginPath()
    c.arc(cx, cy - 16, 96, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#241a18'
    c.fillRect(cx - 46, cy - 34, 92, 48)
    c.beginPath()
    c.moveTo(cx - 60, cy - 32)
    c.lineTo(cx, cy - 78)
    c.lineTo(cx + 60, cy - 32)
    c.closePath()
    c.fill()
    c.fillStyle = '#120d0c'
    c.fillRect(cx + 28, cy - 74, 13, 26)
    c.fillStyle = '#ffcd8c'
    c.fillRect(cx - 15, cy - 22, 24, 22)
    c.fillStyle = '#fff1d2'
    c.fillRect(cx - 12, cy - 19, 18, 16)
  }

  ridge(c, size * .84, '#dbe9f6', .96, 16, rng, size)

  for (let i = 0; i < 420; i++) {
    c.globalAlpha = .08 + rng() * .46
    c.fillStyle = rng() > .88 ? '#ffe6bb' : '#ffffff'
    const s = .8 + rng() * 1.6
    c.fillRect(rng() * size, size * .82 + rng() * size * .18, s, s)
  }
  c.globalAlpha = 1

  return canvas.toDataURL('image/webp', .88)
}

// 三个 id 要和 gifts.js 里的 slot 对上（礼物盒 → 卡片的唯一线索）
export function defaultGifts() {
  return [
    { id: 'gift-1', name: '极光之下', code: 'AUR-2512-0731', image: giftArtwork(0) },
    { id: 'gift-2', name: '雪夜的暖灯', code: 'NOEL-2512-0816', image: giftArtwork(1) },
    { id: 'gift-3', name: '第一场雪', code: 'SNOW-2512-1225', image: giftArtwork(2) },
  ]
}

export function localRead(key,fallback) {
  try { return JSON.parse(localStorage.getItem(key))??fallback }
  catch { return fallback }
}
export function localWrite(key,value) {
  try { localStorage.setItem(key,JSON.stringify(value)) } catch {}
}

export function dateCountdown(now) {
  const y=now.getFullYear()
  const holiday=new Date(y,11,25)
  const festive=now>=holiday && now<new Date(y,11,26)
  if(now>=new Date(y,11,26))holiday.setFullYear(y+1)
  const seconds=Math.max(0,Math.ceil((holiday-now)/1000))
  return { festive, values:[Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60] }
}
