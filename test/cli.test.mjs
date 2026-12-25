// Through Sanity's own command, which applies the filter and the projection of sanity.blueprint.ts.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {after, before, beforeEach, test} from 'node:test'
import {promisify} from 'node:util'
import {fakeGitHub} from './github.mjs'

const run = promisify(execFile)
let github
const sanity = (args) =>
  run('npx', ['sanity', 'functions', 'test', 'publish-site', ...args], {
    env: {...process.env, GITHUB_API: github.url, GITHUB_REPOSITORY: 'demo/site', GITHUB_DEPLOY_TOKEN: 'secret-token'},
    timeout: 120_000,
  })

before(async () => {
  github = await fakeGitHub()
})
after(() => github.close())
beforeEach(() => {
  github.asked.length = 0
})

const post = {_id: 'post-1', _rev: 'a', _type: 'post', title: 'A new clinic opens'}

for (const [what, args] of [
  ['create', ['--event', 'create', '--data', JSON.stringify(post)]],
  ['update', ['--event', 'update', '--data-before', JSON.stringify(post), '--data-after', JSON.stringify({...post, _rev: 'b', title: 'Changed'})]],
  ['delete', ['--event', 'delete', '--data', JSON.stringify(post)]],
]) {
  test(`${what} starts a build`, async () => {
    const {stdout, stderr} = await sanity(args)
    assert.equal(github.asked.length, 1, stdout + stderr)
    // Sanity's local tester knows both versions only for an update, so the other two may be named "changed" here.
    assert.match(github.asked[0].inputs.reason, new RegExp(`^post (${what}|changed) post-1$`))
  })
}

test('a type outside the filter starts nothing', async () => {
  await sanity(['--event', 'create', '--data', JSON.stringify({...post, _type: 'note'})]).catch(() => {})
  assert.equal(github.asked.length, 0)
})
