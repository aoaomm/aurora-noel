const endpoint = '/api/gift'
const MAX_PHOTO_CHARS = 900 * 1024
export const MAX_AUDIO_BYTES = 18 * 1024 * 1024
export const MAX_AUDIO_LABEL = '18MB'

async function loadBitmap(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file) } catch {}
  }
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function compressPhoto(file, max = 1440, quality = .82) {
  const source = await loadBitmap(file)
  const width = source.width || source.naturalWidth
  const height = source.height || source.naturalHeight
  const ratio = Math.min(1, max / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * ratio))
  canvas.height = Math.max(1, Math.round(height * ratio))
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
  source.close?.()
  let data = canvas.toDataURL('image/webp', quality)
  if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', quality)
  return data
}

export async function createShareLink({ name, message, removed, photos, audioFile, onProgress, onAudioProgress }) {
  if (location.protocol === 'file:') throw new Error('unavailable')
  if (audioFile && audioFile.size > MAX_AUDIO_BYTES) throw new Error('audio-too-large')
  const payloadPhotos = []
  for (let index = 0; index < photos.length; index++) {
    const item = photos[index]
    // 上传的照片带 File 对象；站点内置的那八张只有 url（图打包在 public/photos 里）。
    // 这里以前是 `if (!item.blob) continue`，结果内置照片全被跳过，
    // 分享出去的链接里一张照片都没有——所以先把内置图取回来再用同一套压。
    let blob = item.blob
    if (!blob && item.url) {
      try {
        const response = await fetch(item.url)
        if (response.ok) blob = await response.blob()
      } catch {}
    }
    if (!blob) continue
    const data = await compressPhoto(blob)
    if (data.length > MAX_PHOTO_CHARS) throw new Error('photo-too-large')
    payloadPhotos.push({ name: item.name, data })
    onProgress?.(index + 1, photos.length)
  }

  const body = JSON.stringify({
    name,
    message,
    removed,
    photos: payloadPhotos,
    audioName: audioFile?.name || '',
    hasAudio: Boolean(audioFile),
  })
  if (body.length > 10 * 1024 * 1024) throw new Error('too-large')

  let response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })
  } catch {
    throw new Error('network')
  }
  const type = response.headers.get('content-type') || ''
  if (!type.includes('application/json')) throw new Error('unavailable')
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'failed')

  let hasAudio = false
  if (audioFile) {
    onAudioProgress?.('正在上传音乐…')
    let audioResponse
    try {
      audioResponse = await fetch(`${endpoint}?id=${encodeURIComponent(result.id)}`, {
        method: 'PUT',
        headers: { 'content-type': audioFile.type || 'audio/mpeg' },
        body: audioFile,
      })
    } catch {
      await fetch(`${endpoint}?id=${encodeURIComponent(result.id)}`, { method: 'DELETE' }).catch(() => {})
      throw new Error('network')
    }
    if (!audioResponse.ok) {
      await fetch(`${endpoint}?id=${encodeURIComponent(result.id)}`, { method: 'DELETE' }).catch(() => {})
      throw new Error(audioResponse.status === 413 ? 'audio-too-large' : 'audio-failed')
    }
    hasAudio = true
    onAudioProgress?.('')
  }

  // 保留页面原有的查询参数（有些托管平台靠 ?sharecode= 之类放行访问），
  // 但把只影响本机的 gift / lite 剔掉：收礼人该看到完整版
  const params = new URLSearchParams(location.search)
  params.delete('gift')
  params.delete('lite')
  params.set('gift', result.id)
  return { id: result.id, hasAudio, url: `${location.origin}${location.pathname}?${params}` }
}

async function fetchWithRetry(url, attempts = 3) {
  let response
  for (let index = 0; index < attempts; index++) {
    response = await fetch(url)
    if (response.status !== 404 || index === attempts - 1) return response
    await new Promise(resolve => setTimeout(resolve, 1500))
  }
  return response
}

export async function loadGift(id) {
  if (location.protocol === 'file:') throw new Error('unavailable')
  let response
  try {
    response = await fetchWithRetry(`${endpoint}?id=${encodeURIComponent(id)}`)
  } catch {
    throw new Error('network')
  }
  const type = response.headers.get('content-type') || ''
  if (!type.includes('application/json')) throw new Error('unavailable')
  const result = await response.json().catch(() => ({}))
  if (response.status === 404) throw new Error('not-found')
  if (response.status === 410) throw new Error('expired')
  if (!response.ok) throw new Error(result.error || 'failed')
  return result
}

export async function loadGiftAudio(id) {
  if (location.protocol === 'file:') throw new Error('unavailable')
  const response = await fetchWithRetry(`${endpoint}?id=${encodeURIComponent(id)}&audio=1`)
  if (!response.ok) throw new Error('audio-failed')
  return response.blob()
}
