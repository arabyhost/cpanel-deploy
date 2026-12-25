import http from 'node:http'

/** A stand-in for the one address of GitHub's API that starts a workflow. */
export async function fakeGitHub() {
  const asked = []
  const answers = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (part) => (body += part))
    req.on('end', () => {
      asked.push({method: req.method, path: req.url, token: req.headers.authorization, agent: req.headers['user-agent'], ...JSON.parse(body)})
      const next = answers.shift() ?? {status: 204}
      if (next === 'drop') return req.socket.destroy()
      res.writeHead(next.status, {'Content-Type': 'application/json'})
      res.end(next.message ? JSON.stringify({message: next.message}) : '')
    })
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return {url: `http://127.0.0.1:${server.address().port}`, asked, answers, close: () => new Promise((done) => server.close(done))}
}
