/* 程序化音乐盒：Jingle Bells，慢速（72 BPM），无缝循环。

   为什么不用 mp3：
   1. 本机没有 ffmpeg 可执行文件，拿到任何一段录音都没法压码率、没法裁长度；
   2. Kevin MacLeod 那版是 3.3MB / 319kbps —— 这页之前为了不跟 3D 包抢带宽，
      特意从 6.87MB 的 Ikson 换成了 398KB 的本地文件，再放一个 3.3MB 回去等于白改；
   3. 现成的「慢版」几乎没有（Jingle Bells 本身是快板），而合成能精确设成 72 BPM；
   4. 旋律是 1857 年的公有领域，音色是自己敲出来的，没有任何版权与署名义务。

   音色的依据：音乐盒的发音体是**悬臂梁**（一根金属齿），不是弦也不是膜。
   悬臂梁的泛音频率比是 1 : 6.27 : 17.55（不是整数倍），这就是它那股"叮"的金属味。
   所以每个音符要三路正弦：基频 + 6.27 倍 + 17.55 倍，后两路衰减极快。
   只用一个 PeriodicWave（只能做整数泛音）会变成钢片琴，不像音乐盒。

   调度用 look-ahead：每 60ms 排一次未来 300ms 内的音符。
   不预渲染整首，所以启动是零等待，也不会占内存；同时最多只有几个振荡器在响。 */

const BPM = 72
const BEAT = 60 / BPM          // 一拍 0.833 秒
const TOTAL_BEATS = 64         // 16 小节 × 4 拍，一轮约 53.3 秒

// 音高（MIDI）
const C4 = 60, D4 = 62, E4 = 64, F4 = 65, G4 = 67

/* 乐谱：[第几拍, 音高, 时长(拍)]
   Jingle Bells 主歌，4/4，16 小节。
   第 4 / 12 小节的 E 是长音（"all the way" 那个 way），故意留 1 拍空，让音乐盒的尾音散开。 */
const SCORE = [
  // A1  Jin-gle bells, jin-gle bells, jin-gle all the way
  [0, E4, 1], [1, E4, 1], [2, E4, 1],
  [4, E4, 1], [5, E4, 1], [6, E4, 1],
  [8, E4, 1], [9, G4, 1], [10, C4, 1], [11, D4, 1],
  [12, E4, 3],

  // B1  Oh what fun it is to ride in a one-horse open sleigh
  [16, F4, 1], [17, F4, 1], [18, F4, 1], [19, F4, 1],
  [20, F4, 1], [21, E4, 1], [22, E4, 2],
  [24, E4, 1], [25, D4, 1], [26, D4, 1], [27, E4, 1],
  [28, D4, 2], [30, G4, 2],

  // A2  同上
  [32, E4, 1], [33, E4, 1], [34, E4, 1],
  [36, E4, 1], [37, E4, 1], [38, E4, 1],
  [40, E4, 1], [41, G4, 1], [42, C4, 1], [43, D4, 1],
  [44, E4, 3],

  // B2  结尾换成 G G F D → C，落在主音上收尾
  [48, F4, 1], [49, F4, 1], [50, F4, 1], [51, F4, 1],
  [52, F4, 1], [53, E4, 1], [54, E4, 2],
  [56, G4, 1], [57, G4, 1], [58, F4, 1], [59, D4, 1],
  [60, C4, 4],
]

const midiToHz = m => 440 * Math.pow(2, (m - 69) / 12)

/* 混响的脉冲响应：指数衰减的噪声。
   2.2 秒、衰减指数 2.6 —— 近似一个小木屋，比干声暖，又不至于糊成教堂。 */
function impulse(ctx, seconds = 2.2, decay = 2.6) {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buffer = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay)
    }
  }
  return buffer
}

/* 敲一个音。三路正弦对应悬臂梁的三个模态，各自独立的包络。 */
function pluck(ctx, dest, freq, when, beats, velocity) {
  const dur = beats * BEAT
  // 尾音长度：短音也要留够余韵（音乐盒不会一按就停），长音最多 2.4 秒
  const tail = Math.min(2.4, Math.max(0.7, dur * 0.9 + 0.5))

  // ---- 基频 ----
  const body = ctx.createGain()
  body.gain.setValueAtTime(0.0001, when)
  body.gain.linearRampToValueAtTime(velocity, when + 0.004)   // 4ms 起音，慢了就不像敲击
  body.gain.exponentialRampToValueAtTime(0.0008, when + tail)
  body.connect(dest)

  const o1 = ctx.createOscillator()
  o1.type = 'sine'
  o1.frequency.value = freq
  o1.connect(body)
  o1.start(when)
  o1.stop(when + tail + 0.05)

  // ---- 6.27 倍：金属齿的主泛音，给"叮"的骨架 ----
  const upper = ctx.createGain()
  upper.gain.setValueAtTime(0.0001, when)
  upper.gain.linearRampToValueAtTime(velocity * 0.17, when + 0.003)
  upper.gain.exponentialRampToValueAtTime(0.0006, when + 0.42)
  upper.connect(dest)

  const o2 = ctx.createOscillator()
  o2.type = 'sine'
  o2.frequency.value = Math.min(freq * 6.27, ctx.sampleRate * 0.46)  // 别越过奈奎斯特
  o2.connect(upper)
  o2.start(when)
  o2.stop(when + 0.45)

  // ---- 17.55 倍：极短的高频擦亮，音量很低，衰减 0.16 秒 ----
  const sparkle = ctx.createGain()
  sparkle.gain.setValueAtTime(0.0001, when)
  sparkle.gain.linearRampToValueAtTime(velocity * 0.055, when + 0.002)
  sparkle.gain.exponentialRampToValueAtTime(0.0005, when + 0.16)
  sparkle.connect(dest)

  const o3 = ctx.createOscillator()
  o3.type = 'sine'
  o3.frequency.value = Math.min(freq * 17.55, ctx.sampleRate * 0.46)
  o3.connect(sparkle)
  o3.start(when)
  o3.stop(when + 0.18)
}

/* 一台会自己一直弹下去的音乐盒。
   返回 { start, stop, setVolume, get playing }，接口刻意做得和 audio 元素接近，
   这样 sound.js 里两条音源可以互换。 */
export function createMusicBox(ctx, dest) {
  const master = ctx.createGain()
  master.gain.value = 0

  const dry = ctx.createGain()
  dry.gain.value = 0.86
  const wet = ctx.createGain()
  wet.gain.value = 0.26
  const verb = ctx.createConvolver()
  verb.buffer = impulse(ctx)

  master.connect(dry).connect(dest)
  master.connect(verb).connect(wet).connect(dest)

  let timer = null
  let beat = 0                 // 下一个要排到第几拍
  let nextTime = 0             // 那一拍落在 AudioContext 时间轴的哪一刻
  let playing = false

  // 力度：每小节第一拍重一点，长音收尾稍轻，避免逐音一模一样像节拍器
  function velocityFor(beatIndex, dur) {
    const inBar = beatIndex % 4
    if (dur >= 3) return 0.46          // 长音本来就响，压低一点
    if (inBar === 0 && beatIndex % 16 === 0) return 0.62  // 乐句开头
    if (inBar === 0) return 0.54
    return 0.42 + Math.random() * 0.05
  }

  function schedule() {
    const horizon = ctx.currentTime + 0.3
    while (nextTime < horizon) {
      const bar = beat % TOTAL_BEATS
      for (const [b, midi, dur] of SCORE) {
        if (b !== bar) continue
        // humanize：±7ms 的随机偏移，让机械感淡一点
        const jitter = (Math.random() - 0.5) * 0.014
        pluck(ctx, master, midiToHz(midi), nextTime + jitter, dur, velocityFor(b, dur))
        break
      }
      nextTime += BEAT
      beat = (beat + 1) % TOTAL_BEATS
      // 绕回第一拍时不留缝：把时间轴推过去就行，尾音自然接上
    }
  }

  return {
    get playing() { return playing },
    start() {
      if (playing) return
      playing = true
      nextTime = ctx.currentTime + 0.08
      // 从乐句开头起，不从半空中进
      beat = beat % TOTAL_BEATS
      master.gain.cancelScheduledValues(ctx.currentTime)
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), ctx.currentTime)
      // 淡入只给 60ms。这不是"音乐的开头"，是"敲第一个音"——音乐盒不会自己渐强，
      // 渐入反而会把"Jin-gle bells"的 Jin 压成听不见的嗡嗡声（0.35 秒和 1.6 秒都试过，两个音的包络峰都消失了）
      master.gain.exponentialRampToValueAtTime(0.9, ctx.currentTime + 0.06)
      schedule()
      timer = setInterval(schedule, 60)
    },
    stop(fade = 0.35) {
      if (!playing) return
      playing = false
      if (timer) { clearInterval(timer); timer = null }
      const now = ctx.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now)
      master.gain.exponentialRampToValueAtTime(0.0001, now + fade)
    },
    dispose() {
      if (timer) { clearInterval(timer); timer = null }
      playing = false
      try { master.disconnect(); dry.disconnect(); wet.disconnect(); verb.disconnect() } catch {}
    },
  }
}

export const musicBoxBpm = BPM
