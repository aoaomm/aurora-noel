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

/* ---------- 内置的八张照片 ----------
   2026-12-11 换掉了原来那八张用 canvas 生成的星空插画，改成真实照片。
   图在 public/photos/，方形、最长边不超过 1024、webp，八张合计约 700KB。

   ⚠️ 这里的数组顺序就是相框里的方位顺序，不是随便排的：
   gallery.js 的 angleFor 按"第几张"分方位 —— 前 4 张落在树正面那半圈
   （-0.95 ~ 0.95 rad），一开始就看得见；第 5~8 张落在背面弧（2.19 ~ 4.09 rad），
   要绕到树后面才看到（树自转一圈约 52 秒，转过来也会到正面）。
   所以想换哪张先露面，改这个数组的顺序就行，不用碰方位代码。

   name 是相册面板里的小标题（收礼人看不到，那边是只读的）。 */
const photoImage = file => import.meta.env.BASE_URL + 'photos/' + file

const PHOTOS = [
  { id: 'photo-1', file: 'photo-01.webp', name: '雪地' },
  { id: 'photo-2', file: 'photo-02.webp', name: '暖光' },
  { id: 'photo-3', file: 'photo-03.webp', name: '笑' },
  { id: 'photo-4', file: 'photo-04.webp', name: '路上' },
  { id: 'photo-5', file: 'photo-05.webp', name: '幕前' },
  { id: 'photo-6', file: 'photo-06.webp', name: '教室' },
  { id: 'photo-7', file: 'photo-07.webp', name: '车里' },
  { id: 'photo-8', file: 'photo-08.webp', name: '合影' },
]

export function defaultPhotos() {
  return PHOTOS.map(photo => ({
    id: photo.id,
    name: photo.name,
    url: photoImage(photo.file),
    default: true,
  }))
}

/* ---------- 三只礼物盒的卡片 ----------
   三个 id 要和 gifts.js 里的 slot 对上（礼物盒 → 卡片的唯一线索）。
   name 是卡片上那行礼物名；code 是取件码，留空则卡片底部显示"稍后公布"；
   codeLabel 改那行小字，默认"取件码"——围巾走的是快递，写的是运单号，
   所以它单独传"运单号"，不然一个 14 位单号顶着"取件码"的帽子会让人去驿站白跑。
   ticket 是车票（有它就不显示取件码，改成一块票面：车次 / 两站 / 两段时间）。
   image 走 public/gifts/ 下的图，用 import.meta.env.BASE_URL 拼，
   这样部署到子路径时也不会找不到。 */

const giftImage = file => import.meta.env.BASE_URL + 'gifts/' + file

export function defaultGifts() {
  return [
    { id: 'gift-1', name: '护手霜', code: '141-1-3203', image: giftImage('gift-1.webp') },
    // 围巾走快递，本来只有运单号（79053739780117），后来取件码出来了就用取件码——
    // 去驿站要看的是这串，运单号反而会让人拿错。codeLabel 留空即默认"取件码"。
    { id: 'gift-2', name: '围巾', code: '12-1-0117', image: giftImage('gift-2.webp') },
    // 第三只不放取件码，放的是一张车票：票面信息就是"我怎么去见你"这件事本身
    {
      id: 'gift-3', name: '小狼', image: giftImage('gift-3.webp'),
      ticket: { train: 'Z87', from: '北京西', to: '长沙', depart: '12月25日 16:10', arrive: '12月26日 06:19' },
    },
  ]
}

/* ---------- 包好的那一份 ----------
   手机上（以及任何没有本地数据的浏览器）打开时看到的，就是这里的内容。
   to 是称呼，会出现在贺卡的"某某："和页面上"某某，……"里；
   message 是祝福语，60 字以内最稳。
   ⚠️ 改这两个字段就等于改了要送出去的那句话。 */
export const preset = {
  to: '咪咪',
  message: '愿今夜的星光，落在你身旁。',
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
