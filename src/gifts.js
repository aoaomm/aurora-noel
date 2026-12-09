import * as T from 'three'
import { startY } from './tree'

/* 三只可以点的礼物盒。
   树身上那 600 只小礼盒是 InstancedMesh（一批 draw call 画完），没有独立身份，
   也点不了。这三只是单独建的，摆在树前雪地的第一排：树的小礼盒撒在半径 3.15~5.4，
   相框那圈在半径 8，中间正好空出一条带子——礼物盒站在这条缝里，既挡不住树，
   也不会和相框抢位置。 */

const GROUND = startY - .418

const slots = [
  { id: 'gift-1', shape: 'tall', angle: -.66, radius: 6.20, spin: .26, scale: 1.00 },
  { id: 'gift-2', shape: 'hat', angle: .07, radius: 5.98, spin: -.14, scale: 1.04 },
  { id: 'gift-3', shape: 'hex', angle: .62, radius: 6.42, spin: .44, scale: 1.00 },
]

function paper(color, lift = 0) {
  // 纸的底色都很深，纯靠灯光在夜景里会糊成一团黑。加一点同色自发光把暗部提上来，
  // 量控制得很小——再大就变成"盒子在自己发光"，雪地上会显得假。
  const base = new T.Color(color)
  return new T.MeshPhysicalMaterial({
    color: lift ? base.clone().lerp(new T.Color('#fff3dd'), lift) : base,
    roughness: .60, metalness: .08,
    clearcoat: .38, clearcoatRoughness: .52,
    envMapIntensity: .9,
    emissive: base.clone().multiplyScalar(.20),
  })
}

function ribbonMaterial() {
  return new T.MeshPhysicalMaterial({
    color: '#f0c583', roughness: .28, metalness: .74,
    clearcoat: .62, clearcoatRoughness: .16, envMapIntensity: 1.7,
    emissive: new T.Color('#3a2508'),
  })
}

/* 蝴蝶结：两只环 + 一个结 + 两条尾巴。
   环是压扁的圆环，侧着看也还有厚度；整只蝴蝶结的**原点定在它最低处**，
   调用方直接放在盒盖平面上就不会陷进去——之前按中心定位，半个结都埋进了盒身里。 */
function bow(material, size = 1) {
  const group = new T.Group()
  const loopGeometry = new T.TorusGeometry(.165, .056, 8, 20)
  for (const side of [-1, 1]) {
    const loop = new T.Mesh(loopGeometry, material)
    loop.position.set(side * .152, -.086, 0)
    loop.rotation.z = side * .32
    loop.scale.set(1, .76, 1)
    group.add(loop)
  }
  const knot = new T.Mesh(new T.SphereGeometry(.086, 12, 9), material)
  knot.position.y = -.086
  group.add(knot)
  for (const side of [-1, 1]) {
    const tail = new T.Mesh(new T.BoxGeometry(.062, .24, .032), material)
    tail.position.set(side * .092, -.066, .010)
    tail.rotation.z = side * .40
    group.add(tail)
  }
  group.scale.setScalar(size)
  return group
}

// 高方盒：竖长条 + 横竖两条缎带（正面成十字）+ 一圈盖带 + 顶上一只大蝴蝶结
function tallGift(body, lid, ribbon) {
  const group = new T.Group()
  const width = .96, height = 1.46, capWidth = width + .10, capHeight = .15
  const box = new T.Mesh(new T.BoxGeometry(width, height, width), body)
  box.position.y = height / 2
  const cap = new T.Mesh(new T.BoxGeometry(capWidth, capHeight, capWidth), lid)
  cap.position.y = height + capHeight / 2

  // 横带：比盒身粗 0.014 的一圈腰封，四面的上沿都是这条
  const waist = new T.Mesh(new T.BoxGeometry(width + .014, height * .13, width + .014), ribbon)
  waist.position.y = height * .44
  // 竖带：一直穿过盒盖顶面，正面看就是一竖
  const spineHeight = height + capHeight + .008
  const spine = new T.Mesh(new T.BoxGeometry(width * .20, spineHeight, capWidth + .014), ribbon)
  spine.position.y = spineHeight / 2
  // 盖带：绕盖子一圈
  const capBand = new T.Mesh(new T.BoxGeometry(capWidth + .014, capHeight * 1.14, capWidth + .014), ribbon)
  capBand.position.y = height + capHeight / 2

  const knot = bow(ribbon, 1.06)
  knot.position.y = height + capHeight + .01
  group.add(box, cap, waist, spine, capBand, knot)
  return { group, footprint: 2.3 }
}

// 礼帽盒：矮圆柱 + 一顶更宽的盖，腰封一圈、盖沿一圈
function hatGift(body, lid, ribbon, lite) {
  const group = new T.Group()
  const segments = lite ? 26 : 48
  const radius = .80, height = .96
  const barrel = new T.Mesh(new T.CylinderGeometry(radius, radius, height, segments), body)
  barrel.position.y = height / 2
  const capRadius = radius + .085
  const cap = new T.Mesh(new T.CylinderGeometry(capRadius, capRadius, .20, segments), lid)
  cap.position.y = height + .10
  const band = new T.Mesh(new T.CylinderGeometry(radius + .009, radius + .009, .20, segments, 1, true), ribbon)
  band.position.y = height * .48
  const capBand = new T.Mesh(new T.CylinderGeometry(capRadius + .009, capRadius + .009, .12, segments, 1, true), ribbon)
  capBand.position.y = height + .10
  // 盖面上那道缎带要短一截：宽度等于直径的话，四个角会从圆盖的边上戳出来
  const top = new T.Mesh(new T.BoxGeometry(capRadius * 1.78, .16, .19), ribbon)
  top.position.y = height + .20
  const knot = bow(ribbon, .86)
  knot.position.set(0, height + .21, .06)
  group.add(barrel, cap, band, capBand, top, knot)
  return { group, footprint: 2.4 }
}

// 六角塔盒：六棱柱 + 六角尖顶，像一只小小的凉亭
function hexGift(body, lid, ribbon) {
  const group = new T.Group()
  const radius = .84, height = 1.02
  const face = Math.PI / 6   // 转 30° 让一个平面正对镜头，正对棱线的六边形看着像一根柱子
  const barrel = new T.Mesh(new T.CylinderGeometry(radius, radius, height, 6), body)
  barrel.position.y = height / 2
  const roof = new T.Mesh(new T.ConeGeometry(radius * 1.06, .56, 6), lid)
  roof.position.y = height + .28
  const bandLow = new T.Mesh(new T.CylinderGeometry(radius + .010, radius + .010, .16, 6), ribbon)
  bandLow.position.y = height * .26
  const bandHigh = new T.Mesh(new T.CylinderGeometry(radius + .010, radius + .010, .16, 6), ribbon)
  bandHigh.position.y = height * .72
  // 檐口：盖与盒身接缝上的一圈细金线，把两层分开，不然六棱柱会读成一根
  const eave = new T.Mesh(new T.TorusGeometry(radius * 1.055, .026, 6, 6), ribbon)
  eave.rotation.x = Math.PI / 2
  eave.rotation.z = face
  eave.position.y = height + .01
  for (const mesh of [barrel, roof, bandLow, bandHigh]) mesh.rotation.y = face
  const tip = new T.Mesh(new T.SphereGeometry(.088, 12, 10), ribbon)
  tip.position.y = height + .58
  group.add(barrel, roof, bandLow, bandHigh, eave, tip)
  return { group, footprint: 2.3 }
}

export function makeGifts(lite, reduce) {
  const root = new T.Group()
  const ray = new T.Raycaster()
  const pointer = new T.Vector2()
  const hits = []
  const list = []
  const hitMeshes = []
  // 蓝太"玩具"了，换成紫红：雪夜这套色里本来就有紫（极光那层），紫红既能和红/绿分开，也不出戏
  const colors = ['#8e2438', '#245f4e', '#5b2f52']
  const bodies = colors.map(color => paper(color))
  const lids = colors.map(color => paper(color, .10))
  const ribbon = ribbonMaterial()
  let hovered = null, opened = null
  let radiusScale = 1, sizeScale = 1

  slots.forEach((slot, index) => {
    const body = bodies[index % bodies.length]
    const lid = lids[index % lids.length]
    const built = slot.shape === 'tall' ? tallGift(body, lid, ribbon)
      : slot.shape === 'hat' ? hatGift(body, lid, ribbon, lite)
        : hexGift(body, lid, ribbon)
    const group = built.group
    group.userData.giftId = slot.id
    group.rotation.y = slot.spin

    const holder = new T.Group()
    holder.add(group)
    root.add(holder)
    list.push({ ...slot, index, group, holder, lift: 0 })
    group.traverse(object => {
      if (object.isMesh) {
        object.userData.giftId = slot.id
        hitMeshes.push(object)
      }
    })
  })

  root.position.y = GROUND

  function place() {
    for (const gift of list) {
      const radius = gift.radius * radiusScale
      gift.holder.position.set(Math.sin(gift.angle) * radius, 0, Math.cos(gift.angle) * radius)
      gift.holder.scale.setScalar(gift.scale * sizeScale)
    }
  }
  place()

  function pick(camera, x, y) {
    root.updateWorldMatrix(true, true)
    ray.setFromCamera(pointer.set(x, y), camera)
    hits.length = 0
    ray.intersectObjects(hitMeshes, false, hits)
    return hits[0]?.object.userData.giftId ?? null
  }

  function frame(camera, input, time, dt) {
    const canHover = input?.active && !opened
    hovered = canHover ? pick(camera, input.x, input.y) : null
    for (const gift of list) {
      const active = gift.id === opened
      const near = gift.id === hovered && !active
      const lift = active ? .34 : near ? .15 : 0
      const scale = active ? 1.09 : near ? 1.055 : 1
      // 悬停时盒子抬一点、轻轻转一点：这是"可以点"的唯一提示，动作要小但要看得见
      gift.lift = T.MathUtils.damp(gift.lift, lift, 6.5, dt)
      gift.group.position.y = gift.lift + (reduce ? 0 : Math.sin(time * .78 + gift.index * 2.1) * .014)
      gift.group.scale.setScalar(T.MathUtils.damp(gift.group.scale.x, scale, 8, dt))
      const spin = gift.spin + (active ? .34 : near ? .16 : 0) * (1 + Math.sin(time * .9 + gift.index) * .3)
      gift.group.rotation.y = T.MathUtils.damp(gift.group.rotation.y, spin, 4.2, dt)
    }
    return Boolean(hovered)
  }

  return {
    root, frame, pick,
    open(id) { opened = id || null },
    // 窄屏机位更远，同样的世界尺寸会显得小一圈；把盒子往里收一点、放大一点补回来
    resize(narrow) {
      const nextRadius = narrow ? .84 : 1
      const nextSize = narrow ? 1.14 : 1
      if (nextRadius === radiusScale && nextSize === sizeScale) return
      radiusScale = nextRadius
      sizeScale = nextSize
      place()
    },
    dispose() {
      for (const body of bodies) body.dispose()
      for (const lid of lids) lid.dispose()
      ribbon.dispose()
    },
  }
}
