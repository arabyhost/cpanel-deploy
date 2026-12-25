// Starts the workflow that builds the site and uploads it to cPanel, whenever published content changes.
// What counts as a change is decided in sanity.blueprint.ts. This file needs no change and no package.

const API = 'https://api.github.com'
const TIMEOUT = 15_000
const TURNS = 3

interface Change {
  id?: string | null
  type?: string | null
  /** What happened: create, update or delete. Only for the name of the run. */
  what?: string | null
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))
const word = (value: unknown) => String(value ?? '').replace(/[^\p{L}\p{N}._-]+/gu, ' ').trim().slice(0, 60)

export async function handler({event}: {event: {data: Change | null}}): Promise<void> {
  const {env} = process
  const repository = env.GITHUB_REPOSITORY
  const token = env.GITHUB_DEPLOY_TOKEN
  if (!repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) {
    throw new Error('GITHUB_REPOSITORY is missing. Write it as owner/repository in sanity.blueprint.ts')
  }
  if (!token) {
    throw new Error('GITHUB_DEPLOY_TOKEN is missing. Add it with: npx sanity functions env add <function> GITHUB_DEPLOY_TOKEN <token>')
  }
  const workflow = env.GITHUB_WORKFLOW_FILE || 'site.yml'
  const ref = env.GITHUB_BRANCH || 'main'
  const reason = [word(event.data?.type) || 'content', word(event.data?.what) || 'changed', word(event.data?.id)].filter(Boolean).join(' ')

  const url = `${env.GITHUB_API ?? API}/repos/${repository}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`
  for (let turn = 1; ; turn++) {
    const answer = await ask(url, token, {ref, inputs: {reason}})
    if (!answer.reason) {
      console.log(`Build of ${repository} started: ${reason}`)
      return
    }
    if (!answer.again || turn === TURNS) throw new Error(`The build did not start: ${answer.reason}`)
    await pause(1000 * 2 ** turn)
  }
}

async function ask(url: string, token: string, body: object): Promise<{reason?: string; again?: boolean}> {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'sanity-cpanel-publish',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    })
  } catch (error) {
    const {cause, name} = error as {cause?: {code?: string}; name: string}
    return {again: true, reason: `no answer from GitHub (${cause?.code ?? name})`}
  }
  if (response.ok) return {}

  const {message} = (await response.json().catch(() => ({}))) as {message?: string}
  const hint: Record<number, string> = {
    401: 'the token is wrong or has ended',
    403: 'the token may not start workflows: it needs "Actions: read and write" on this repository',
    404: 'the repository or the workflow file was not found, or the token cannot see it',
    422: 'the workflow needs "workflow_dispatch" with the input "reason", on this branch',
  }
  return {
    again: response.status === 429 || response.status >= 500,
    reason: `${hint[response.status] ?? message ?? 'no reason given'} (HTTP ${response.status})`,
  }
}
