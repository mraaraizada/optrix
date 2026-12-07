const limit = 5 * 1024 * 1024

export async function parsePdf(file) {
  if (!file || (!file.name.toLowerCase().endsWith('.pdf')) || (file.type && file.type !== 'application/pdf')) {
    throw new Error('Choose a PDF file.')
  }
  if (file.size > limit) throw new Error('Choose a PDF under 5 MB.')
  const data = new Uint8Array(await file.arrayBuffer())
  if (!new TextDecoder().decode(data.subarray(0, 5)).startsWith('%PDF-')) throw new Error('This file does not have a valid PDF header.')
  const [{ getDocument, GlobalWorkerOptions }, { default: workerUrl }] = await Promise.all([
    import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  GlobalWorkerOptions.workerSrc = workerUrl
  const loading = getDocument({ data, isEvalSupported: false, stopAtErrors: true, useWasm: false })
  try {
    const document = await loading.promise
    if (document.numPages > 30) throw new Error('Use a CV with 30 pages or fewer.')
    const pages = []
    for (let number = 1; number <= document.numPages; number += 1) {
      const page = await document.getPage(number)
      const content = await page.getTextContent()
      const lines = []
      let current = ''
      let y
      for (const item of content.items) {
        if (!('str' in item)) continue
        const nextY = item.transform[5]
        if (current && y !== undefined && Math.abs(nextY - y) > 3) { lines.push(current); current = '' }
        current += `${current ? ' ' : ''}${item.str}`
        y = nextY
        if (item.hasEOL) { lines.push(current); current = ''; y = undefined }
      }
      if (current) lines.push(current)
      pages.push(lines.join('\n'))
      page.cleanup()
    }
    const text = pages.join('\n\n').trim()
    if (text.length < 20) throw new Error('This PDF has little or no selectable text. Enter your background manually.')
    return text.slice(0, 24000)
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error('This PDF is password protected. Use an unlocked copy or enter your details manually.')
    if (error.name === 'InvalidPDFException') throw new Error('This PDF could not be read. Check the file or enter your details manually.')
    throw error
  } finally {
    await loading.destroy()
  }
}
