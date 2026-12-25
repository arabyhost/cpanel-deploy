import assert from 'node:assert/strict'
import {after, before, beforeEach, test} from 'node:test'
import {handler} from '../functions/publish-site/index.ts'
import {fakeGitHub} from './github.mjs'

let github: Awaited<ReturnType<typeof fakeGitHub>>
const run = (data: object | null = {id: 'post-1', type: 'post', what: 'update'}) => handler({event: {data}})

before(async () => {
  github = await fakeGitHub()
})
after(() => github.close())
beforeEach(() => {
  github.asked.length = 0
  github.answers.length = 0
  Object.assign(process.env, {GITHUB_API: github.url, GITHUB_REPOSITORY: 'demo/site', GITHUB_DEPLOY_TOKEN: 'secret-token'})
  delete process.env.GITHUB_WORKFLOW_FILE
  delete process.env.GITHUB_BRANCH
})

test('a change starts the workflow on the main branch', async () => {
  await run()
  assert.equal(github.asked.length, 1)
  const [call] = github.asked
  assert.equal(`${call.method} ${call.path}`, 'POST /repos/demo/site/actions/workflows/site.yml/dispatches')
  assert.equal(call.token, 'Bearer secret-token')
  assert.ok(call.agent)
  assert.equal(call.ref, 'main')
  assert.deepEqual(call.inputs, {reason: 'post update post-1'})
})

test('another workflow and branch', async () => {
  process.env.GITHUB_WORKFLOW_FILE = 'publish site.yml'
  process.env.GITHUB_BRANCH = 'live'
  await run()
  assert.match(github.asked[0].path, /workflows\/publish%20site\.yml\/dispatches$/)
  assert.equal(github.asked[0].ref, 'live')
})

test('a projection that returns nothing still starts it', async () => {
  await run(null)
  assert.equal(github.asked[0].inputs.reason, 'content changed')
})

test('the name of the run carries no symbols from the content', async () => {
  await run({id: '${{ secrets.X }}\n::set-output', type: 'مقال', what: 'create'})
  assert.equal(github.asked[0].inputs.reason, 'مقال create secrets.X set-output')
})

test('a broken connection and a server error are tried again', async () => {
  github.answers.push('drop', {status: 502})
  await run()
  assert.equal(github.asked.length, 3)
})

test('a refusal says what to change, once, without the token', async () => {
  for (const [status, words] of [[401, /wrong or has ended/], [403, /Actions: read and write/], [404, /not found/], [422, /workflow_dispatch/]] as const) {
    github.asked.length = 0
    github.answers.push({status, message: 'No'})
    await assert.rejects(run(), (error: Error) => {
      assert.match(error.message, words)
      assert.doesNotMatch(error.message, /secret-token/)
      return true
    })
    assert.equal(github.asked.length, 1)
  }
})

test('missing settings say so', async () => {
  process.env.GITHUB_REPOSITORY = 'https://github.com/demo/site'
  await assert.rejects(run(), /owner\/repository/)
  process.env.GITHUB_REPOSITORY = 'demo/site'
  delete process.env.GITHUB_DEPLOY_TOKEN
  await assert.rejects(run(), /GITHUB_DEPLOY_TOKEN is missing/)
  assert.equal(github.asked.length, 0)
})
