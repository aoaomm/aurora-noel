import { useEffect, useRef } from 'react'
import { ArrowRight } from 'lucide-react'

/* 圣诞老人那封信——拆完贺卡、树出来之前先读它。

   正文按段落拆成数组：手机上要能滚，段与段之间得留气口，不能糊成一整块。
   文本是小狼 2026-12-10 下午定的稿，别自己改词——尤其别加"特批券""揉揉脑袋"这类
   他没写的句子。要换小名只改 `to` 这一行（贺卡上的称呼在 data.js 的 preset.to）。

   ⚠️ 改了这封信里的任何一个字，都要重跑一次 `node ../.fontsrc/make-subset.js`：
   站里的楷体是按"用得到的字"裁出来的子集，新字不在里面会回落成宋体，
   页面不会报错，只是那一个字长得和旁边不一样，很难被发现。 */

export const letter = {
  to: '亲爱的小朋友咪咪',
  paragraphs: [
    '圣诞快乐！',
    '我是圣诞老人。此刻北极下着很大的雪，鲁道夫正在门口跺蹄子催我出发。但我坚持要先给你写完这封信——因为你在我的礼物名单上，排得很靠前。',
    '我翻看了你这一年的记录：你有认真学习，有好好吃饭（虽然老偷偷熬夜），有坚强地扛过难过的时候。',
    '所以，我决定送你一些礼物。精灵们已经用金丝带包好了。',
    '不过我要悄悄告诉你：礼物不是因为你“乖”才有的，是因为有人爱你。你不用总是懂事，不用每次都坚强，偶尔耍赖、撒娇、掉眼泪，都没关系。',
    '这一年你有许多不开心的时候，新的一年，我的小愿望是：你少熬一点夜，多笑一点；想要什么就说，不开心也说出来。',
    '我得走了，驯鹿已经不耐烦了。记得圣诞夜早点睡，我会把礼物放在圣诞树上。如果听到铃铛声，别害怕——那是我在替某个人说：“你值得被当成小孩一样爱。”',
  ],
  // 落款三排靠右（小狼特意提的）：前两排是"谁写的"，第三排是"在哪儿写的"
  sign: ['永远站你这边的，', '圣诞老人 🎅'],
  place: '写于北极的小木屋',
  ps: [
    '附：鲁道夫用蹄子画了一个歪歪扭扭的爱心 ❤️',
    '再附：本信由某位“大朋友”代收转交',
  ],
  // 信里写的是"把礼物放在圣诞树上"，按钮就别写成"树下"，两处别打架
  next: '去看看那棵树',
}

export function Letter({ onNext }) {
  const sheet = useRef(null)
  // 一进来先把信纸顶到最上面：上一屏滚到哪儿了不该带进来
  useEffect(() => { if (sheet.current) sheet.current.scrollTop = 0 }, [])

  return <div className="letter-layer" role="dialog" aria-modal="true" aria-label="圣诞老人的来信">
    <div className="letter-sheet" ref={sheet}>
      <p className="letter-to">{letter.to}：</p>
      {letter.paragraphs.map((text, index) => <p key={index} className="letter-p">{text}</p>)}
      <div className="letter-sign">
        {letter.sign.map(text => <span key={text}>{text}</span>)}
        <span className="letter-place">{letter.place}</span>
      </div>
      <div className="letter-ps">
        {letter.ps.map(text => <span key={text}>{text}</span>)}
      </div>
      <button type="button" className="letter-next" onClick={onNext}>
        {letter.next}<ArrowRight size={14}/>
      </button>
    </div>
  </div>
}
