"""Exercise the real workflow graph locally without scanners, publishing or deployment.

Requires an already installed act_runner and PyYAML. All commits are confined to
an isolated fixture repository; the project repository is never committed/pushed.
"""
import argparse
import copy,json,os,shutil,subprocess,time,yaml
from pathlib import Path
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', type=Path, required=True, help='New directory for isolated fixtures and logs')
parser.add_argument('--runner', default=shutil.which('act_runner'))
args = parser.parse_args()
if not args.runner:
    parser.error('act_runner must already be installed; pass --runner if outside PATH')
ROOT=Path(__file__).resolve().parents[4]
OUT=args.output.resolve()
OUT.mkdir(parents=True, exist_ok=False)
SNAP=OUT/'snapshot'; SNAP.mkdir(exist_ok=True)
# Minimal fixture checkout: real policy/gates plus generated heavy-job stand-ins.
for directory in ['frontend/tooling/ci', 'backend/ci']:
    shutil.copytree(ROOT/directory,SNAP/directory,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__'))
subprocess.run(['git','init','-q'],cwd=SNAP,check=True)
subprocess.run(['git','remote','add','origin','https://example.test/ci/fixture.git'],cwd=SNAP,check=True)
subprocess.run(['git','-c','user.name=CI fixture','-c','user.email=ci@example.test','add','.'],cwd=SNAP,check=True)
subprocess.run(['git','-c','user.name=CI fixture','-c','user.email=ci@example.test','commit','--allow-empty','-qm','Local runner graph fixture'],cwd=SNAP,check=True)
fixture=SNAP/'fixture.py'
fixture.write_text(r"""import json,os,sys
case=os.environ['SCENARIO'];job=sys.argv[1]
print('FIXTURE '+job+' '+os.environ.get('CHECK',os.environ.get('APP','')),flush=True)
if job=='plan':
    if case in ('plan-failure','expired-proof'):sys.exit(1)
    mode='promote' if case=='promote-success' else 'publish' if case in ('publish-success','image-failure','reuse-success','verification-failure') else 'check'
    inherited=case=='inherited'
    checks=case not in ('docs','inherited','secrets-failure','reuse-success','promote-success','verification-failure')
    values={'mode':mode,'checks':str(checks).lower(),
            'inherited':str(inherited).lower(),
            'apps':json.dumps(['pwa'] if case=='pwa-only' else ['console','extension','mobile','pwa']),
            'matrix':json.dumps({'app':['console','extension','mobile','pwa']})}
    with open(os.environ['GITHUB_OUTPUT'],'a') as out:
        for key,value in values.items():out.write(key+'='+value+'\n')
if job=='builds':
    release=case in ('release-build','ipa-failure','aab-failure','release-reuse')
    built=release and case!='release-reuse'
    builds={'release_build':release,'build_web':['pwa','extension'] if built else [],'build_ipa':built,'build_aab':built}
    values={**{key:json.dumps(value) for key,value in builds.items()},'fingerprints':'{}','builds':json.dumps(builds)}
    with open(os.environ['GITHUB_OUTPUT'],'a') as out:
        for key,value in values.items():out.write(key+'='+value+'\n')
failed=(job=='checks' and case==os.environ.get('CHECK','')+'-failure') or (case=='setup-failure' and job=='check-setup') or (case in ('build-console-failure','pwa-failure') and job=='e2e') or (case=='ios-failure' and job=='ios') or (case=='secrets-failure' and job=='secrets') or (case=='image-failure' and job=='image') or (case=='verification-failure' and job=='verification') or (case=='ipa-failure' and job=='build-ipa') or (case=='aab-failure' and job=='build-aab')
sys.exit(1 if failed else 0)
""")
class D(yaml.SafeDumper):
    def ignore_aliases(self,data):return True
original=yaml.safe_load((ROOT/'.github/workflows/ci-frontend.yaml').read_text())
original.pop(True,None);original['on']={'workflow_dispatch':{}}
cases=['docs','inherited','source','pwa-only','unit-failure','format-failure','quality-failure','types-failure','dependencies-failure','setup-failure','build-console-failure','pwa-failure','ios-failure','secrets-failure','plan-failure','publish-success','image-failure','reuse-success','promote-success','expired-proof','verification-failure','release-build','ipa-failure','aab-failure','release-reuse']
passed=[]
for case in cases:
    wf=copy.deepcopy(original);wf['env']={'SCENARIO':case};wf.pop('concurrency',None)
    for name,job in wf['jobs'].items():
        job.pop('container',None);job.pop('env',None);job['defaults']={'run':{'working-directory':str(SNAP)}}
        if name == 'merge-gate':
            job['env'] = {'APPS': '${{ needs.plan.outputs.apps }}', 'BUILDS': '${{ needs.plan.outputs.builds }}'}
            steps = [{'run': 'python3 fixture.py merge-gate'}]
            for original_step in job['steps']:
                command = original_step.get('run', '')
                if command.startswith('python3 frontend/tooling/ci/gate.py'):
                    steps.append(original_step)
                    continue
                stage = 'image' if command == 'bash frontend/tooling/ci/image.sh build' else (
                    'verification' if original_step.get('id') == 'verification' else 'release-setup')
                step = {'run': 'python3 fixture.py ' + stage}
                for key in ('id', 'if'):
                    if key in original_step: step[key] = original_step[key]
                steps.append(step)
            job['steps'] = steps
        elif name == 'checks':
            # Keep the real five step conditions/outcomes and terminal batch gate, replacing only workloads.
            steps = [{'run': 'python3 fixture.py check-setup', 'id': 'packages'}]
            for original_step in job['steps']:
                check = original_step.get('id')
                if check in ('format', 'quality', 'types', 'unit', 'dependencies'):
                    steps.append({**original_step, 'run': 'python3 fixture.py checks', 'env': {'CHECK': check}})
                elif original_step.get('run') == 'python3 frontend/tooling/ci/gate.py batch':
                    steps.append(original_step)
            job['steps'] = steps
        else:
            step={'run':'python3 fixture.py '+name,'id':'plan' if name=='plan' else 'fixture'}
            if name=='build':
                step['env']={'APP':'${{ matrix.target }}'}
                step['if']=job['steps'][0]['if']
            artifacts = []
            for original_step in job['steps']:
                if original_step.get('run', '').startswith('bash frontend/tooling/ci/artifact.sh pack'):
                    artifact = {**original_step, 'run': 'python3 fixture.py artifact'}
                    artifacts.append(artifact)
            if name=='plan':
                artifacts.append({'run':'python3 fixture.py builds','id':'builds'})
            if name in ('build-ipa','build-aab'):
                step['continue-on-error']=True  # The real job's steps are continue-on-error; the warning remains.
            job['steps']=[step, *artifacts]
    path=OUT/(case+'.yaml');path.write_text(yaml.dump(wf,Dumper=D,sort_keys=False))
    begin=time.monotonic()
    with open(OUT/(case+'.log'),'w') as log:
        run=subprocess.run([args.runner,'exec','--image=-self-hosted','--env-file','/dev/null','--artifact-server-port','0','--directory',str(SNAP),'--workflows',str(path),'--event','workflow_dispatch'],stdout=log,stderr=subprocess.STDOUT)
    log=(OUT/(case+'.log')).read_text()
    success=case in ('docs','inherited','source','pwa-only','publish-success','reuse-success','promote-success','release-build','ipa-failure','aab-failure','release-reuse')
    assert (run.returncode==0)==success,(case,run.returncode,log[-1500:])
    assert 'FIXTURE merge-gate' in log,(case,'final gate did not execute',log[-1500:])
    if case in ('docs', 'inherited', 'source', 'pwa-only', 'unit-failure', 'format-failure', 'secrets-failure', 'plan-failure'):
        assert 'FIXTURE image' not in log and 'FIXTURE verification' not in log, (case, 'unexpected publication')
    if case == 'inherited':
        for skipped in ('checks', 'e2e', 'ios', 'cve', 'sast', 'secrets'):
            assert 'FIXTURE '+skipped not in log, (case, 'redundant job ran', skipped)
    if case in ('unit-failure', 'format-failure', 'quality-failure', 'types-failure', 'dependencies-failure'):
        assert 'FIXTURE e2e' in log, (case, 'cancelled independent E2E')
        assert 'FIXTURE cve' in log and 'FIXTURE sast' in log, (case, 'cancelled independent security scans')
    if case == 'secrets-failure':
        assert 'FIXTURE e2e' not in log, (case, 'E2E ran when the plan selected no checks')
    if case == 'image-failure':
        assert 'FIXTURE verification' not in log, 'Failed image allowed release verification'
    if case in ('unit-failure','format-failure','quality-failure','types-failure','dependencies-failure'):
        for cell in ['format','quality','types','unit','dependencies']:assert 'FIXTURE checks '+cell in log,(case,cell,'cancelled sibling')
    if case in ('source', 'pwa-only', 'build-console-failure', 'pwa-failure'):
        assert 'FIXTURE e2e' in log, (case, 'required E2E orchestration did not execute')
    if case in ('source', 'build-console-failure', 'pwa-failure', 'ios-failure'):
        assert 'FIXTURE ios' in log and 'FIXTURE e2e' in log, (case, 'a native job suppressed its sibling')
    if case in ('docs', 'pwa-only', 'reuse-success', 'promote-success'):
        assert 'FIXTURE ios' not in log, (case, 'iOS ran when the plan did not require it')
    if case in ('release-build', 'ipa-failure', 'aab-failure'):
        for job in ('build-web', 'build-ipa', 'build-aab', 'release-manifest'):
            assert 'FIXTURE '+job in log, (case, 'release build job did not execute', job)
    if case == 'release-reuse':
        assert 'FIXTURE release-manifest' in log and 'FIXTURE build-' not in log, (case, 'rebuilt a reusable artifact')
    if case in ('docs', 'source', 'publish-success', 'promote-success'):
        assert 'FIXTURE build-' not in log and 'FIXTURE release-manifest' not in log, (case, 'release build outside release')
    passed.append({'case':case,'exit_code':run.returncode,'expected_success':success,'seconds':round(time.monotonic()-begin,2)})
    print(json.dumps(passed[-1]),flush=True)
(OUT/'results.json').write_text(json.dumps(passed,indent=2))
