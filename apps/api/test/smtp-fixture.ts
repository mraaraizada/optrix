import net from 'node:net'
import { once } from 'node:events'

export type CapturedMessage = { to: string[]; from: string; data: string }

export async function smtpFixture() {
  const messages: CapturedMessage[] = []
  const server = net.createServer((socket) => {
    socket.setEncoding('utf8')
    socket.write('220 startupreach.test local capture\r\n')
    let pending = ''
    let readingData = false
    let envelope: CapturedMessage = { to: [], from: '', data: '' }
    socket.on('data', (chunk) => {
      pending += chunk
      let end
      while ((end = pending.indexOf('\r\n')) >= 0) {
        const line = pending.slice(0, end)
        pending = pending.slice(end + 2)
        if (readingData) {
          if (line === '.') {
            messages.push(envelope)
            envelope = { to: [], from: '', data: '' }
            readingData = false
            socket.write('250 2.0.0 local capture stored\r\n')
          } else envelope.data += `${line.startsWith('..') ? line.slice(1) : line}\n`
        } else if (/^(EHLO|HELO) /i.test(line)) socket.write('250 startupreach.test\r\n')
        else if (/^MAIL FROM:/i.test(line)) { envelope.from = line.split('<')[1]?.split('>')[0] || ''; socket.write('250 OK\r\n') }
        else if (/^RCPT TO:/i.test(line)) { envelope.to.push(line.split('<')[1]?.split('>')[0] || ''); socket.write('250 OK\r\n') }
        else if (line === 'DATA') { readingData = true; socket.write('354 End with a period\r\n') }
        else if (line === 'QUIT') socket.end('221 Bye\r\n')
        else socket.write('502 Command unavailable\r\n')
      }
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address() as net.AddressInfo
  return { messages, port: address.port, close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())) }
}
