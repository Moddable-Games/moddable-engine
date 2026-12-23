// Saving a file from the page: a blob handed to the browser as a download,
// text as a file, and an image drawn to a PNG. Every gallery, the board
// studio, the create page and the character generator save through these;
// each once carried its own copy.

export function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadText(text, type, filename) {
  triggerDownload(new Blob([text], { type }), filename)
}

// An image (a URL, or SVG markup) drawn at `scale` times its width and height
// and saved as a PNG. Resolves once the file is handed over.
export function downloadPng({ src, svg, width, height, scale = 2 }, filename) {
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  const objectUrl = svg ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })) : null
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (!svg) img.crossOrigin = 'anonymous'
    img.onload = () => {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      canvas.toBlob(blob => { triggerDownload(blob, filename); resolve() }, 'image/png')
    }
    img.onerror = reject
    img.src = objectUrl || src
  })
}
