import * as T from 'three'

const turn = Math.PI * 2

function roundedOutline(path, width, height, radius) {
  const x = width / 2, y = height / 2
  path.moveTo(-x + radius, -y)
  path.lineTo(x - radius, -y)
  path.quadraticCurveTo(x, -y, x, -y + radius)
  path.lineTo(x, y - radius)
  path.quadraticCurveTo(x, y, x - radius, y)
  path.lineTo(-x + radius, y)
  path.quadraticCurveTo(-x, y, -x, y - radius)
  path.lineTo(-x, -y + radius)
  path.quadraticCurveTo(-x, -y, -x + radius, -y)
  return path
}

function metalRing(width, height, opening, depth, bevel, z) {
  const shape = roundedOutline(new T.Shape(), width, height, .044)
  shape.holes.push(roundedOutline(new T.Path(), opening, opening, .024))
  const ring = new T.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSegments: 2,
    bevelSize: bevel, bevelThickness: bevel, curveSegments: 4,
  })
  ring.translate(0, 0, z)
  return ring
}

// 专供相框使用的反射环境：暖主光 + 冷补光 + 细长灯条，金属边缘才会有锐利高光
function frameEnvironment(renderer) {
  const pmrem = new T.PMREMGenerator(renderer)
  const studio = new T.Scene()
  studio.background = new T.Color('#0a111c')
  const panel = (width, height, position, color, power) => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(width, height),
      new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power), side: T.DoubleSide })
    )
    mesh.position.set(...position)
    mesh.lookAt(0, 0, 0)
    studio.add(mesh)
  }
  panel(7.2, 3.4, [-4.6, 2.7, 5.4], '#fff2d8', 5.4)
  panel(4.4, 5.6, [5.1, .9, 4.4], '#cfe2ff', 2.1)
  panel(.62, 7.4, [-1.1, 3.4, -4.9], '#ffffff', 9)
  panel(.34, 6.2, [3.6, -1.4, -3.8], '#ffe4b4', 6.5)
  panel(6.4, 1.1, [0, -3.9, 2.7], '#ffd6a1', 2.8)
  const texture = pmrem.fromScene(studio, .015).texture
  studio.traverse(object => {
    object.geometry?.dispose()
    object.material?.dispose()
  })
  pmrem.dispose()
  return texture
}

// 细密横向拉丝，让平面反射带一点真实金属的粗糙感
function brushedMetal() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const context = canvas.getContext('2d')
  context.fillStyle = '#8f8f8f'
  context.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 12000; i++) {
    const value = 95 + Math.floor(Math.random() * 110)
    context.fillStyle = `rgba(${value},${value},${value},.22)`
    context.fillRect(0, Math.random() * 512, 512, 1)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.repeat.set(2, 2)
  return texture
}

function metalFrame(envMap, brushed) {
  const rail = metalRing(1.34, 1.34, 1.182, .102, .025, -.052)
  const lip = metalRing(1.208, 1.208, 1.154, .020, .008, .054)
  const plate = new T.BoxGeometry(1.196, 1.196, .087)
  const artPlane = new T.PlaneGeometry(1.159, 1.159)
  const gold = new T.MeshPhysicalMaterial({
    color: '#e7bd82', metalness: 1, roughness: .33, roughnessMap: brushed,
    envMap, envMapIntensity: 3.1, clearcoat: .65, clearcoatRoughness: .07,
  })
  const polished = new T.MeshPhysicalMaterial({
    color: '#fff0c8', metalness: 1, roughness: .055, envMap, envMapIntensity: 4,
  })
  const backing = new T.MeshStandardMaterial({
    color: '#292e34', metalness: .92, roughness: .3, envMap, envMapIntensity: 1.7,
  })
  const sealPoints = []
  for(let arm = 0; arm < 6; arm++) {
    const angle = arm * turn / 6 + Math.PI / 2
    const x = Math.cos(angle), y = Math.sin(angle)
    sealPoints.push(0, 0, -.046, x * .135, y * .135, -.046)
    sealPoints.push(x * .086, y * .086, -.046, x * .114 - y * .036, y * .114 + x * .036, -.046)
    sealPoints.push(x * .086, y * .086, -.046, x * .114 + y * .036, y * .114 - x * .036, -.046)
  }
  const seal = new T.BufferGeometry()
  seal.setAttribute('position', new T.Float32BufferAttribute(sealPoints, 3))
  const engraving = new T.LineBasicMaterial({ color: '#ad9471', transparent: true, opacity: .75 })

  return {
    make() {
      const pivot = new T.Group()
      const box = new T.Mesh(plate, backing)
      // 未加载时是一块深色空板，不是米白卡片——浅色占位在夜景里像一张白纸贴上去
      const art = new T.Mesh(artPlane, new T.MeshBasicMaterial({ color: '#1d232b', toneMapped: false, fog: false }))
      art.position.z = .053
      pivot.add(new T.Mesh(rail, gold), new T.Mesh(lip, polished), box, new T.LineSegments(seal, engraving), art)
      return { pivot, box, art }
    },
    dispose() {
      for (const resource of [rail, lip, plate, artPlane, seal, gold, polished, backing, engraving, brushed, envMap])resource.dispose()
    },
  }
}

export function makeGallery(reduce, renderer) {
  const root = new T.Group()
  const cards = new Map()
  const ray = new T.Raycaster()
  const pointer = new T.Vector2(), anchor = new T.Vector2()
  const releasePoint = new T.Vector2()
  const desired = new T.Vector3(), previewWorld = new T.Vector3(), scratch = new T.Vector3()
  const facing = new T.Quaternion(), desiredRotation = new T.Quaternion(), pitch = new T.Quaternion()
  const up = new T.Vector3(0, 1, 0)
  const envMap = frameEnvironment(renderer)
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy()
  const frameModel = metalFrame(envMap, brushedMetal())
  const loader = new T.TextureLoader()
  const results = []
  let hitTargets = [], hovered = null, grabbed = null, tapped = null, selected = null
  let grabbedByHand = false, releasedPhoto = null, pinchLostAt = null
  let lastHitAt = 0
  let holdClock = 0
  let nextPosition = 0
  // 窄屏水平半视角只有 9.5°（fov 40 × 宽高比 0.46），桌面那圈半径 8 的环在手机上
  // 有一半落在画面外——实测 8 张照片只有 1 张在屏幕内，其余 px 是 -3 / 416 这种。
  // 相框还贴着地面排（y 从 -3.67 起），手机上正好压在屏幕最下缘和底部按钮底下。
  // 所以窄屏同时缩环 + 抬高：半径 ×.62、纵向 ×.70，让它们浮在树腰外侧。
  let radiusScale = 1, liftScale = 1, restScale = .87
  const ringRadius = index => (8 + Math.floor(index / 8) % 3 * .47) * radiusScale
  const homeFor = (angle, index) => new T.Vector3(
    Math.sin(angle) * ringRadius(index),
    (-3.67 + (index * 7 % 9) * .60) * liftScale,
    Math.cos(angle) * ringRadius(index),
  )

  // 黄金角螺旋的前两张几乎都落在 x≈0（一前一后），背面那张会被树整个挡住。
  // 所以前 4 张改成排在树的前半圈（±54°）上，按总数均分——只传 2 张时正好一左一右。
  //
  // 背面那几张原来直接回到黄金角，撞了：index 5 算出来是 5×2.4+.53 ≈ 12.53，
  // 绕回一圈正好落在 0 rad——夹在正面第 2、3 张（±0.32）正中间，
  // 三张同在半径 8 的环上、相邻只差 0.32 rad（约 18°），从侧面看过去两张就叠在一起了。
  // 所以背面 4 张以内也改成在树后方 ±0.95 的弧上均分：相邻 0.63 rad，
  // 离正面最近的那张也有 1.24 rad 的空档。超过 8 张才回到黄金角（照片很多时它更均匀）。
  const FRONT_ARC = 4, ARC_HALF = .95, BACK_HALF = .95
  function angleFor(position, total, index) {
    if (position < FRONT_ARC) {
      const slots = Math.min(FRONT_ARC, Math.max(2, total))
      return -ARC_HALF + (position / (slots - 1)) * ARC_HALF * 2
    }
    const back = total - FRONT_ARC
    if (back > 0 && back <= 4) {
      if (back === 1) return Math.PI
      return Math.PI - BACK_HALF + ((position - FRONT_ARC) / (back - 1)) * BACK_HALF * 2
    }
    return index * 2.399963 + .53
  }

  function update(items) {
    const current = new Set(items.map(item => item.id))
    for (const [id, card] of cards) {
      if (current.has(id)) continue
      root.remove(card.group)
      card.art.material.map?.dispose()
      card.art.material.dispose()
      cards.delete(id)
    }
    for (const item of items) {
      if (cards.has(item.id)) continue
      const index = nextPosition++
      const angle = angleFor(items.indexOf(item), items.length, index)
      const home = homeFor(angle, index)
      const group = new T.Group()
      group.position.copy(home)
      group.scale.setScalar(restScale)
      const frame = frameModel.make()
      frame.box.userData.id = item.id
      group.add(frame.pivot)
      root.add(group)
      const card = {...frame, group, home, index, angle, id: item.id, flipTime: 1,
        // 放大时按世界坐标缓动，需要自己记一份世界位置；wasActive 用来在切换瞬间对齐
        worldPos: new T.Vector3(), wasActive: false}
      cards.set(item.id, card)
      // 3D 只用缩略图：原图（可能 12MP）直接贴会吃掉几十 MB 显存
      loader.load(item.texture || item.url, texture => {
        if (cards.get(item.id) !== card) {
          texture.dispose()
          return
        }
        texture.colorSpace = T.SRGBColorSpace
        texture.anisotropy = maxAnisotropy
        const ratio = texture.image.width / texture.image.height
        if (ratio > 1) {
          texture.repeat.x = 1 / ratio
          texture.offset.x = (1 - texture.repeat.x) / 2
        } else if (ratio > 0) {
          texture.repeat.y = ratio
          texture.offset.y = (1 - ratio) / 2
        }
        card.art.material.color.set('#ffffff')
        card.art.material.map = texture
        card.art.material.needsUpdate = true
      }, undefined, () => {})
    }
    hitTargets = [...cards.values()].map(card => card.box)
    if (!cards.has(tapped)) tapped = null
    if (!cards.has(hovered)) hovered = null
    if (!cards.has(grabbed)) grabbed = null
    if (!cards.has(releasedPhoto)) releasedPhoto = null
    if (!cards.has(selected)) selected = null
  }

  function hitTest(camera, x, y) {
    root.updateWorldMatrix(true, true)
    ray.setFromCamera(pointer.set(x, y), camera)
    results.length = 0
    ray.intersectObjects(hitTargets, false, results)
    return results[0]?.object.userData.id ?? null
  }

  function tap(camera, x, y) {
    const hit = hitTest(camera, x, y)
    tapped = hit && hit !== tapped ? hit : null
    return Boolean(hit)
  }

  function frame(camera, input, time, dt, orbitAngle) {
    // time 在“减少动效”模式下不推进，抓取宽限单独计时
    holdClock += dt
    if (grabbedByHand) {
      if (input.pinch) pinchLostAt = null
      else if (pinchLostAt === null) pinchLostAt = holdClock
    }
    // 手势识别偶尔会漏掉一帧捏合，短暂宽限内仍视为抓着照片
    const pinchGrace = grabbedByHand && pinchLostAt !== null && holdClock - pinchLostAt < .1
    const holding = grabbedByHand
      ? input.hand && (input.pinch || pinchGrace)
      : !input.hand && input.pinch
    if (grabbed && !holding) {
      if (grabbedByHand) {
        releasedPhoto = grabbed
        releasePoint.set(input.x, input.y)
        hovered = null
      }
      grabbed = null
      grabbedByHand = false
      pinchLostAt = null
    }
    const target = !grabbed && input.active ? hitTest(camera, input.x, input.y) : null
    if (input.hand && releasedPhoto && (input.pinch || (input.active && target !== releasedPhoto && releasePoint.distanceToSquared(pointer) > .14**2))) {
      releasedPhoto = null
    }
    const canHover = input.active && !grabbed && !(input.hand && releasedPhoto)
    const hit = canHover ? target : null
    if (!canHover) {
      hovered = null
    } else if (hit) {
      if (hit !== hovered) {
        hovered = hit
        anchor.copy(pointer)
      }
      lastHitAt = holdClock
    } else if (hovered) {
      // 手部光标有细微抖动，短暂丢失命中时保持悬停，避免照片刚碰到就回缩
      const nearAnchor = anchor.distanceTo(pointer) < .2
      if (!nearAnchor || holdClock - lastHitAt > .18) hovered = null
    }
    if (input.pinch && hovered && !grabbed) {
      grabbed = hovered
      grabbedByHand = Boolean(input.hand)
      pinchLostAt = null
    }
    const selection = tapped || grabbed || hovered
    if (selection && selection !== selected && !reduce) cards.get(selection).flipTime = 0
    selected = selection

    root.getWorldQuaternion(facing).invert().multiply(camera.quaternion)
    // 点开的照片要"整张完整落在屏幕里"，所以距离要按视口算，不能写死。
    // 原来固定 5.4：桌面（宽高比 1.6）照片只占屏宽 32%，竖屏（宽高比 .46）却胀到 113%——
    // 左右各被切一刀，而且右边切得比左边多，看着就是"照片偏右"。
    // 现在按宽度、高度两条约束各算一个"刚好放得下"的距离，取远的那个：
    // 桌面算出来仍是 5.4（观感不变），竖屏会被推远到让照片占屏宽 92%、两边各留 4%。
    let hasPreview = false
    if (selected) {
      const halfFov = Math.tan(T.MathUtils.degToRad(camera.fov / 2))
      const fitted = 1.34 * restScale * 1.5
      const fit = Math.max(5.4,
        fitted / (2 * halfFov * .92),
        fitted / (2 * halfFov * camera.aspect * .92))
      // x 归零还不够：scene.js 用 setViewOffset 挪过整个取景（桌面右移 8.3%、手机左移 2%），
      // 投影中心因此不在屏幕中线上。照片这时是画面里唯一的主体，必须正对屏幕中心，
      // 所以把那段偏移换算回世界单位补上。
      const view = camera.view
      const recenter = view && view.enabled ? 2 * view.offsetX / view.fullWidth : 0
      // 算成**世界坐标**存在这里，不再转成本地坐标。
      // 照片的落点固定在"相机正前方"，而相机不动；相框却挂在会自转的 tree.root 底下。
      // 原来的做法是转成本地坐标、再用 5.6/s 的缓动去追——追一个每秒转 0.12 弧度、
      // 半径 31 个单位的目标，稳态就落后 0.7 个世界单位（手机上 100 多像素），
      // 而且方向固定，看起来就是"照片被推到了一边"。改成在世界坐标里缓动，
      // 目标静止，滞后自然消失。
      previewWorld.set(recenter * fit * halfFov * camera.aspect, -.14 * fit / 5.4, -fit)
        .applyQuaternion(camera.quaternion).add(camera.position)
      hasPreview = true
    }

    const movement = 1 - Math.exp(-dt * 5.6)
    const alignment = 1 - Math.exp(-dt * 9)
    for (const card of cards.values()) {
      const active = card.id === selected
      // 刚变成"正在看的那张"时，先把世界坐标对齐到它此刻的位置，后面才在世界坐标里缓动
      if (active !== card.wasActive) {
        card.wasActive = active
        if (active) card.group.getWorldPosition(card.worldPos)
      }
      desired.copy(card.home)
      if (!reduce) desired.y += Math.sin(time * .92 + card.index * 1.3) * .16
      const tilt = active ? 0 : Math.sin(orbitAngle + card.angle) * .36
      desiredRotation.copy(facing).multiply(pitch.setFromAxisAngle(up, tilt))
      // 正在看的那张走世界坐标缓动；其余仍按本地坐标回自己的家（家跟着树转，不该有滞后感）
      if (active && hasPreview) {
        card.worldPos.lerp(previewWorld, movement)
        card.group.position.copy(root.worldToLocal(scratch.copy(card.worldPos)))
      } else {
        card.group.position.lerp(desired, movement)
      }
      card.group.quaternion.slerp(desiredRotation, alignment)
      card.group.scale.setScalar(T.MathUtils.damp(card.group.scale.x, active ? restScale * 1.5 : restScale, 5.6, dt))

      if (card.flipTime < 1) {
        card.flipTime = Math.min(1, card.flipTime + dt / .76)
        const eased = T.MathUtils.smoothstep(card.flipTime, 0, 1)
        card.pivot.rotation.y = eased < 1 ? eased * turn : 0
      }
    }
    return Boolean(selected)
  }

  return {
    root, update, frame, tap,
    // 测试用：读出当前放大的是哪张、它这一帧实际渲染的世界坐标。
    // 外部在两帧之间读 group.position 会差一帧（树在自转），这里给的是渲染所用的那个点。
    probe: () => ({
      selected,
      cards: [...cards.values()].map(card => ({
        id: card.id, scale: card.group.scale.x,
        // world 是这一帧实际渲染所用的点（世界坐标）；groupWorld 是按当前矩阵即时算的，
        // 只用来定位还没点开的小相框
        world: card.worldPos.toArray(), local: card.group.position.toArray(),
        groupWorld: card.group.getWorldPosition(new T.Vector3()).toArray(),
      })),
    }),
    // 窄屏水平视角只有桌面的一半，同半径会把两侧相框切掉半张，所以缩环 + 抬高
    resize(narrow) {
      const nextRadius = narrow ? .62 : 1
      const nextLift = narrow ? .70 : 1
      const nextRest = narrow ? 1.02 : .87
      if (nextRadius === radiusScale && nextLift === liftScale && nextRest === restScale) return
      radiusScale = nextRadius
      liftScale = nextLift
      restScale = nextRest
      for (const card of cards.values()) card.home.copy(homeFor(card.angle, card.index))
    },
    dispose() {
      update([])
      frameModel.dispose()
    },
  }
}
