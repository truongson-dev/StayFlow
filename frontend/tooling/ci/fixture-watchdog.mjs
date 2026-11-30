// Runs in a sibling container, survives a killed job. Docker socket stays inside the test runner.
import { request } from 'node:http';
const owner = process.env.FIXTURE_OWNER;
if (!/^[a-f0-9]{64}$/.test(owner ?? '')) throw new Error('Invalid fixture owner');
function api(method, path) {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath: '/var/run/docker.sock', method, path }, (response) => {
      let body = '';
      response.on('data', (data) => {
        body += data;
      });
      response.on('end', () => resolve({ status: response.statusCode, body }));
    });
    req.setTimeout(10000, () => req.destroy(new Error('Docker API timeout')));
    req.on('error', reject);
    req.end();
  });
}
const jobName = process.env.FIXTURE_JOB_NAME;
let workspaceVolumes = jobName ? [jobName, `${jobName}-env`] : [];
for (;;) {
  try {
    const parent = await api('GET', `/containers/${owner}/json`);
    if (parent.status === 200) {
      const details = JSON.parse(parent.body);
      const name = details.Name.slice(1);
      // Only the runner's per-job volumes, never act-toolcache or Gradle caches.
      workspaceVolumes = details.Mounts.filter(
        (mount) => mount.Type === 'volume' && [name, `${name}-env`].includes(mount.Name),
      ).map((mount) => mount.Name);
    }
    if (parent.status === 404 || (parent.status === 200 && !JSON.parse(parent.body).State.Running)) {
      const filters = encodeURIComponent(JSON.stringify({ label: [`io.stayflow.ci.owner=${owner}`] }));
      const list = await api('GET', `/containers/json?all=true&filters=${filters}`);
      if (list.status !== 200) throw new Error('Cannot list owned fixtures');
      for (const container of JSON.parse(list.body)) {
        const removed = await api('DELETE', `/containers/${container.Id}?force=true&v=true`);
        if (![204, 404].includes(removed.status)) throw new Error('Cannot remove owned fixture');
      }
      const volumeFilters = encodeURIComponent(
        JSON.stringify({
          label: [`io.stayflow.ci.owner=${owner}`, 'io.stayflow.ci.kind=postgres'],
        }),
      );
      const volumes = await api('GET', `/volumes?filters=${volumeFilters}`);
      if (volumes.status !== 200) throw new Error('Cannot inspect fixture volumes');
      for (const volume of JSON.parse(volumes.body).Volumes ?? []) {
        const removed = await api('DELETE', `/volumes/${encodeURIComponent(volume.Name)}`);
        if (![204, 404].includes(removed.status)) throw new Error('Fixture volume remains in use');
      }
      // A native sibling can delay the runner's volume deletion during force-cancel.
      // Once the owner is gone, finish that deletion without forcing in-use volumes.
      const current = await api('GET', `/containers/${owner}/json`);
      if (![200, 404].includes(current.status)) throw new Error('Cannot verify owner removal');
      if (current.status === 404) {
        // act_runner removes these same volumes after deleting the job container.
        // Give its normal teardown time to finish; only recover leftovers afterwards.
        await new Promise((done) => setTimeout(done, 20000));
        for (const volume of workspaceVolumes) {
          const removed = await api('DELETE', `/volumes/${encodeURIComponent(volume)}`);
          if (![204, 404].includes(removed.status)) throw new Error('Workspace volume remains in use');
        }
      }
      break;
    }
  } catch {
    /* daemon may be restarting; never interpret an API failure as a dead owner */
  }
  await new Promise((done) => setTimeout(done, 10000));
}
