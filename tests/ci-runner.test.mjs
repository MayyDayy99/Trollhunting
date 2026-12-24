// The repository is public, and the tests may run on a machine of the owner's (tools/ci-runner). These checks keep two promises
// of its README: somebody else's pull request goes to GitHub's machine, and the box shares nothing of the machine it runs on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), read = f => readFileSync(root + f, 'utf8');
const flows = readdirSync(root + '.github/workflows').map(f => [f, read('.github/workflows/' + f)]);

test('a pull request from a fork never gets the own machine', () => {
  const github = (event_name, from) => ({ event_name, repository: 'me/game', event: from ? { pull_request: { head: { repo: { full_name: from } } } } : {} });
  let own = 0;
  for (const [file, text] of flows) {
    const jobs = [...text.matchAll(/^ +runs-on: *(.+)$/gm)].map(m => m[1]);
    assert.ok(jobs.length, `${file}: no job found`);
    for (const job of jobs) {
      const expr = /^\$\{\{(.+)\}\}$/.exec(job), on = (gh, vars) => expr ? new Function('github', 'vars', `return ${expr[1]}`)(gh, vars) : job;
      const vars = { CI_RUNNER: 'mine', DEPLOY_RUNNER: 'mine' };
      if (on(github('push'), vars) === 'mine') own++;
      assert.equal(on(github('push'), {}), 'ubuntu-latest', `${file}: without a variable it has to be GitHub's machine`);
      if (!/^ +pull_request/m.test(text)) continue;
      assert.equal(on(github('pull_request', 'me/game'), vars), on(github('push'), vars), `${file}: a branch of the repository itself`);
      assert.equal(on(github('pull_request', 'stranger/game'), vars), 'ubuntu-latest', `${file}: a fork`);
    }
    assert.doesNotMatch(text, /pull_request_target|workflow_run/, `${file}: such a run would skip the approval of outside pull requests`);
  }
  assert.ok(own >= 2, 'the variables choose the machine');
});

test('the box sees nothing of the machine around it', () => {
  const box = read('tools/ci-runner/docker-compose.yml').replace(/#.*$/gm, '');
  assert.deepEqual([...box.matchAll(/^ +- *(\S+:\/\S*)/gm)].map(m => m[1]), ['runner:/home/runner'], 'one volume of its own, no folder of the machine');
  for (const no of ['privileged', 'docker.sock', 'network_mode', 'cap_add', 'devices', 'env_file', 'ports']) assert.ok(!box.includes(no), no);
  assert.match(box, /cap_drop: \[ALL\]/); assert.match(box, /no-new-privileges:true/);
  assert.match(read('tools/ci-runner/Dockerfile'), /\nUSER runner\n(?![\s\S]*\nUSER )/, 'the jobs do not run as root');
});
