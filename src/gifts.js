import * as T from 'three'

/* 三只可以点的礼物盒。
   树身上那 600 只小礼盒是 InstancedMesh（一批 draw call 画完），没有独立身份，
   也点不了。这三只是单独建的，和相框一样**浮在树周围那一圈上**：同一圈半径（相框 8，
   这里 8.4~8.6 稍外一点，免得和相框抢同一个位置），各自停在不同高度，
   上下轻轻浮、慢慢自转。

   角度避开相框：默认 8 张相框的前四张排在 ±0.95 内，礼盒不站在那几条正线上。
   高度也错开高度带：相框占的是 -3.67~1.13，礼盒在 -0.25~3.30，各占一层不打架。

   2026-12-10 三只的排法定成**关于树镜像对称**：红方盒与紫六角盒一左一右、同一圈半径、
   方位角互为相反数（∓0.95 rad，即 ±54°），奶油礼帽盒（gift-2）正好落在它们的对称面上
   ——也就是树的正后方（π）。三只高度错开（-0.30 / 1.15 / 3.25），
   所以正对镜头时不是一横排，而是一个"V"。

   围着树一起转（挂在 tree.root 下，见 scene.js）：树每圈约 52 秒，三只跟着绕，
   背面那只自己会转到正面来。原来怕礼物躲到树背后所以不跟转，现在就是要它转——
   转了才有"礼物在等你绕树找它"的意思。

   代价是转到背面时射线会先穿过树冠，而 raycast 只测礼盒本身（不测树）。
   所以 pick() 里加了一层圆锥遮挡判断：被树挡住的那只不算命中，看不见的盒子点不开。 */

const slots = [
  // ∓1.50：正好落在相框之间的空档里（正面 8 张相框排到 ±0.95，再往外到 ±2.19 是空的）。
  // 原来站在 ∓0.86 / ∓0.82，两只的方位刚好和相框重合，转到侧面就贴在人脸上了。
  { id: 'gift-1', shape: 'tall', angle: -1.50, radius: 7.30, y: -.30, spin: .26, scale: 1.06 },
  // 礼帽盒站在左右两只的对称面上：正后方 π（那里夹在两张背面相框中间，也是个空档）
  { id: 'gift-2', shape: 'hat', angle: Math.PI, radius: 7.30, y: 3.30, spin: -.14, scale: 1.08 },
  { id: 'gift-3', shape: 'hex', angle: 1.50, radius: 7.30, y: 1.15, spin: .44, scale: 1.04 },
]

// 树冠的近似轮廓（与 tree.js 的 startY / height / radius 对齐）：用来判断"这只盒子是不是在树背后"
const CROWN_BASE_Y = -5.5, CROWN_TOP_Y = 7.6, CROWN_RADIUS = 5.15

function paper(color, lift = 0) {
  // 纸的底色都很深，纯靠灯光在夜景里会糊成一团黑。加一点同色自发光把暗部提上来，
  // 量控制得很小——再大就变成"盒子在自己发光"，雪地上会显得假。
  const base = new T.Color(color)
  // 深色纸靠自发光把暗部提上来；浅色纸本来就不缺亮度，给同样的系数会整个人亮起来、
  // 变成一只被打了光的纸杯，所以按亮度分两档
  const lum = base.r * .3 + base.g * .59 + base.b * .11
  return new T.MeshPhysicalMaterial({
    color: lift ? base.clone().lerp(new T.Color('#fff3dd'), lift) : base,
    roughness: .60, metalness: .08,
    clearcoat: .38, clearcoatRoughness: .52,
    envMapIntensity: .9,
    emissive: base.clone().multiplyScalar(lum > .52 ? .10 : .25),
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
  return { group, footprint: 2.3, height: height + capHeight + .34, hoop: .68 }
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
  return { group, footprint: 2.4, height: height + .48, hoop: 1.02 }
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
  return { group, footprint: 2.3, height: height + .66, hoop: 1.00 }
}

export function makeGifts(lite, reduce) {
  const root = new T.Group()
  const ray = new T.Raycaster()
  const pointer = new T.Vector2()
  const hits = []
  const list = []
  const hitMeshes = []
  // 三只要互相分得开，也要和树分得开。中间那只原来是墨绿，浮到树身上之后
  // 直接和针叶糊成一片、看着像"挂在树上"，所以换成奶油色（配金缎带就是一只礼帽盒）。
  const colors = ['#8e2438', '#ded0b6', '#5b2f52']
  const bodies = colors.map(color => paper(color))
  // 奶油色那只（礼帽盒）盖子要和盒身分开，否则整只读成一个白筒，看不出"帽盒"的形状
  const lidTones = ['#8e2438', '#c2ae8b', '#5b2f52']
  const lids = lidTones.map((tone, index) => paper(tone, index === 1 ? .04 : .10))
  const ribbon = ribbonMaterial()
  // 雪地上一圈呼吸的金环：这是"能点"的第一层提示，比任何贴纸都直接。
  // 刻意用不透明的纯色环（transparent:true 但 opacity 恒为 1），亮度靠 color 乘系数来做——
  // 这一层压在世界坐标雪面上，alpha 一低于 1 就会被整块吃掉。
  // 颜色取偏橙的琥珀而不用浅金：雪是低饱和的冷白，同明度的浅金会糊进去，靠饱和度才分得开。
  const ringColor = new T.Color('#ff9a34')
  const ringMaterial = new T.MeshBasicMaterial({
    color: ringColor.clone(), transparent: true, opacity: 1,
    depthWrite: false, side: T.DoubleSide, toneMapped: false,
  })
  // 盒子周围绕着浮的暖光尘：这是"这盒子有点特别"最直接的暗示。
  // 用不透明的实心小球 + 缩放做闪烁，不用带 alpha 的点精灵/贴片——
  // 这一带压在雪地那层上，alpha 小于 1 的片元会被整块吃掉（踩过的坑）。
  const MOTES = 9
  const moteGeometry = new T.SphereGeometry(.072, 7, 6)
  const moteMaterial = new T.MeshBasicMaterial({ color: '#fff0cd', toneMapped: false })
  const moteDummy = new T.Object3D()
  let hovered = null, opened = null
  let radiusScale = 1, sizeScale = 1, spreadScale = 1, liftScale = 1

  slots.forEach((slot, index) => {
    const body = bodies[index % bodies.length]
    // 中间的礼帽盒：奶油盒身配酒红盖，宽檐才看得出来；不然整只读成一根白筒
    const lid = index === 1 ? lids[0] : lids[index % lids.length]
    const built = slot.shape === 'tall' ? tallGift(body, lid, ribbon)
      : slot.shape === 'hat' ? hatGift(body, lid, ribbon, lite)
        : hexGift(body, lid, ribbon)
    const group = built.group
    group.userData.giftId = slot.id
    group.rotation.y = slot.spin

    // 绕在盒子腰上的一圈金丝：盒子浮在空中，地上那圈光环就没有落点了，
    // 改成随身带着的一圈细环——它比盒子宽一圈、悬在腰线高度、慢慢转，
    // 读起来是"这件东西被托着"，不会像贴在地上的光斑。
    const ring = new T.Mesh(new T.TorusGeometry(built.hoop, .015, 8, 84), ringMaterial.clone())
    ring.rotation.x = -Math.PI / 2 + .12
    ring.position.y = built.height * .44
    ring.renderOrder = 1

    const holder = new T.Group()
    holder.add(group, ring)
    // 光尘挂在 holder 上，跟着盒子一起缩放、抬升，环绕半径按盒子自身占地定
    const motes = new T.InstancedMesh(moteGeometry, moteMaterial, MOTES)
    motes.instanceMatrix.setUsage(T.DynamicDrawUsage)
    motes.frustumCulled = false
    holder.add(motes)
    root.add(holder)
    list.push({ ...slot, index, group, holder, ring, motes, height: built.height, footprint: built.footprint, lift: 0, baseY: 0 })
    group.traverse(object => {
      if (object.isMesh) {
        object.userData.giftId = slot.id
        hitMeshes.push(object)
      }
    })
  })

  function place() {
    for (const gift of list) {
      const radius = gift.radius * radiusScale
      const angle = gift.angle * spreadScale
      const x = Math.sin(angle) * radius, z = Math.cos(angle) * radius
      gift.baseY = gift.y * liftScale
      gift.holder.position.set(x, gift.baseY, z)
      gift.holder.scale.setScalar(gift.scale * sizeScale)
    }
  }
  place()

  // 沿视线采样，看这条线有没有穿过树冠。半径再收 15%：宁可少挡一点，
  // 也不能把看得见的盒子误判成"点不着"——漏挡只是偶尔能点到躲在树后的盒子，
  // 误挡是点了没反应，后者更糟。
  const probe = new T.Vector3()
  function hidden(camera, point) {
    const from = camera.position
    for (let i = 1; i < 20; i++) {
      probe.lerpVectors(from, point, i / 20)
      if (probe.y <= CROWN_BASE_Y || probe.y >= CROWN_TOP_Y) continue
      const shrink = (CROWN_TOP_Y - probe.y) / (CROWN_TOP_Y - CROWN_BASE_Y)
      if (Math.hypot(probe.x, probe.z) < CROWN_RADIUS * Math.pow(shrink, .82) * .85) return true
    }
    return false
  }

  function pick(camera, x, y) {
    root.updateWorldMatrix(true, true)
    ray.setFromCamera(pointer.set(x, y), camera)
    hits.length = 0
    ray.intersectObjects(hitMeshes, false, hits)
    // raycast 里只有礼盒、没有树，所以转到背面那只也会被命中。按远近逐个看，
    // 跳过被树冠挡住的，返回第一只真正看得见的。
    for (const hit of hits) {
      if (!hidden(camera, hit.point)) return hit.object.userData.giftId ?? null
    }
    return null
  }

  function frame(camera, input, time, dt) {
    const canHover = input?.active && !opened
    hovered = canHover ? pick(camera, input.x, input.y) : null
    // 金环整体一个呼吸：三只同步，读起来是"这一排礼盒在等你"，而不是三个各自乱闪
    const pulse = .5 + .5 * Math.sin(time * 1.45)
    ribbon.emissive.setRGB(.07 + .19 * pulse, .045 + .11 * pulse, .008 + .022 * pulse)

    for (const gift of list) {
      const active = gift.id === opened
      const near = gift.id === hovered && !active
      const lift = active ? .34 : near ? .21 : 0
      const scale = active ? 1.09 : near ? 1.075 : 1
      // 悬停时盒子抬一点、轻轻转一点
      gift.lift = T.MathUtils.damp(gift.lift, lift, 6.5, dt)
      // 进场招呼：三只依次弹一下，像在招手。只弹这一轮，之后安静，
      // 免得画面一直在动，反而看不出"静态的是可以点的"。
      const hopTime = time - (2.0 + gift.index * .38)
      const hop = !reduce && hopTime > 0 && hopTime < .74 ? Math.sin(hopTime / .74 * Math.PI) * .27 : 0
      // 浮着的东西本来就该一直在动：上下起伏 + 一点侧倾，幅度小，但静止和悬浮的区别全靠它
      const drift = reduce ? 0 : Math.sin(time * .62 + gift.index * 1.9) * .085
      gift.group.position.y = gift.lift + hop + drift
      gift.group.scale.setScalar(T.MathUtils.damp(gift.group.scale.x, scale, 8, dt))
      const spin = gift.spin + (active ? .34 : near ? .16 : 0) * (1 + Math.sin(time * .9 + gift.index) * .3)
      gift.group.rotation.y = T.MathUtils.damp(gift.group.rotation.y, spin, 4.2, dt)
      if (!reduce) {
        gift.group.rotation.z = Math.sin(time * .47 + gift.index * 1.3) * .035
        gift.group.rotation.x = Math.cos(time * .39 + gift.index * 2.6) * .028
      }

      // 环挂在 holder 上，尺寸已经跟着 holder 缩放过了，这里只加呼吸和自转
      gift.ring.scale.setScalar(1 + .03 * pulse)
      if (!reduce) gift.ring.rotation.z += dt * .42
      // 指到哪只，哪只脚下的环就烧起来：位置反馈比放大更早被眼睛抓到
      const glow = near ? 1 : active ? .8 : .34 + .66 * pulse
      gift.ring.material.color.copy(ringColor).multiplyScalar(glow)

      // 光尘：绕着盒子慢慢转圈 + 一路上浮，首尾用缩放淡入淡出
      for (let m = 0; m < MOTES; m++) {
        const seed = m * 1.73 + gift.index * 2.4
        const rise = reduce ? (m + .5) / MOTES : (time * .19 + m / MOTES + seed * .07) % 1
        const angle = seed + (reduce ? 0 : time * .42)
        const spread = gift.footprint * .30 + .07 * Math.sin(time * .8 + m)
        moteDummy.position.set(
          Math.cos(angle) * spread,
          .16 + rise * (gift.height * .92),
          Math.sin(angle) * spread,
        )
        const fade = Math.sin(Math.PI * rise)
        moteDummy.scale.setScalar(Math.pow(fade, 1.3) * (reduce ? .7 : .95))
        moteDummy.updateMatrix()
        gift.motes.setMatrixAt(m, moteDummy.matrix)
      }
      gift.motes.instanceMatrix.needsUpdate = true
    }

    const hot = hovered ? list.findIndex(gift => gift.id === hovered) : -1
    return { over: Boolean(hovered), hot, open: Boolean(opened) }
  }

  return {
    root, frame, pick,
    count: slots.length,
    open(id) { opened = id || null },
    // 窄屏机位更远，同样的世界尺寸会显得小一圈；把盒子往里收一点、放大一点补回来
    resize(narrow) {
      // 跟着相框那一圈的窄屏比例走：半径 ×.62、高度 ×.70。
      // 竖屏水平半视角只有 9.5° 左右，不缩环的话最外侧那只直接飞到画面外。
      // 2026-12-10 两只的方位挪到 ∓1.50 之后更靠两侧了，半径比例也从 .72 收到 .62
      // （原来是 .72，红盒的锚点投到 390 宽的屏上是 x=26，半个身子在画面外）。
      const nextRadius = narrow ? .62 : 1
      const nextSize = narrow ? 1.00 : 1
      const nextSpread = narrow ? 1 : 1
      const nextLift = narrow ? .78 : 1
      if (nextRadius === radiusScale && nextSize === sizeScale && nextSpread === spreadScale && nextLift === liftScale) return
      radiusScale = nextRadius
      sizeScale = nextSize
      spreadScale = nextSpread
      liftScale = nextLift
      place()
    },
    dispose() {
      for (const body of bodies) body.dispose()
      for (const lid of lids) lid.dispose()
      ribbon.dispose()
      ringMaterial.dispose()
      for (const gift of list) gift.ring.material.dispose()
      moteGeometry.dispose()
      moteMaterial.dispose()
      for (const gift of list) gift.motes.dispose()
    },
  }
}
