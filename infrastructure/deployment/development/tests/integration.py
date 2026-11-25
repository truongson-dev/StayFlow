"""Opt-in live test. Creates only uniquely named test instances; removes them in finally."""
import concurrent.futures
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import time
import uuid
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, ProxyHandler

DEV = Path(__file__).resolve().parents[1]
REPO = DEV.parents[2]
sys.path[:0] = [str(DEV), str(DEV / 'lib')]
from state import Store, PREFIX, UID


def run(args, *, env=None, input=None, timeout=300):
    p = subprocess.run(args, cwd=REPO, env=env, input=input, capture_output=True, text=True, timeout=timeout)
    if p.returncode:
        # Runtime logs/config may include credentials. Keep failures bounded and private.
        descriptor, path = tempfile.mkstemp(prefix='stayflow-integration-failure-', suffix='.log')
        with os.fdopen(descriptor, 'w') as log:
            log.write(p.stdout + '\n' + p.stderr)
        raise RuntimeError('Command failed: ' + ' '.join(args[:3]) + f' (exit {p.returncode}); private log: {path}')
    return p.stdout


def dc(name, *args):
    return run(['bash', str(DEV/'compose.sh'), '--instance', name, *args], timeout=600)


def native_compose(store, *args):
    return run(['docker', 'compose', '-p', store.project, '-f', str(store.directory/'compose.json'), *args], timeout=600)


def docker(*args, **kwargs):
    return run(['docker', *args], **kwargs)


def health(record):
    ids = docker('ps','-aq','--filter','label='+PREFIX+'project='+record['project']).split()
    objects = json.loads(docker('inspect', *ids))
    apps = [c for c in objects if c['Config']['Labels'].get(PREFIX+'kind')=='app']
    seed = [c for c in apps if c['Config']['Labels'].get('com.docker.compose.service')=='seed']
    assert len(seed)==1 and seed[0]['State']['Status']=='exited' and seed[0]['State']['ExitCode']==0
    running = [c for c in apps if c not in seed]
    assert len(running)==8 and all(c['State'].get('Health',{}).get('Status')=='healthy' for c in running)
    return {c['Name']:c['Id'] for c in apps}


def http(url, expected, bind):
    parsed=urlsplit(url)
    code = run(['curl','--silent','--show-error','--resolve',f'{parsed.hostname}:{parsed.port}:{bind}','--noproxy','*','--output','/dev/null','--write-out','%{http_code}','--max-time','30',url])
    assert code==str(expected),(url,code)


def sql(record, query):
    return docker('exec','-i',record['project']+'-postgres-1','sh','-c',
                  'exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -v ON_ERROR_STOP=1',input=query)


def seed_api(record):
    opener = build_opener(ProxyHandler({}))
    base = 'http://127.0.0.1:' + str(record['ports']['backend'])

    mail = 'http://' + record['bind_address'] + ':' + str(record['ports']['mail'])

    def api(path, body=None, token=None, root=None):
        headers = {'Content-Type': 'application/json'}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        request = Request((root or base)+path, data=json.dumps(body).encode() if body else None, headers=headers)
        with opener.open(request, timeout=30) as response:
            return json.load(response)

    def mail_code(user):
        # Password sign-in always proves an emailed six-digit code; the code itself is never printed.
        for _ in range(50):
            for message in api('/api/v1/messages', root=mail)['messages']:
                if any(to['Address'] == user for to in message['To']):
                    text = api('/api/v1/message/'+message['ID'], root=mail)['Text']
                    code = re.search(r'^(?:Verification code|Mã xác minh|인증 코드): ([0-9]{6})\r?$', text, re.M)
                    if code:
                        return code.group(1)
            time.sleep(0.1)
        raise AssertionError('No six-digit sign-in code delivered to the disposable mail sink')

    owner = 'tung.nguyen@songhan.diid.vn'
    challenge = api('/api/authentication/otp/request', {'type': 'OWNER', 'email': owner, 'password': 'DevStaff-2026!'})
    identity = api('/api/authentication/otp/verify', {'challengeId': challenge['challengeId'], 'code': mail_code(owner)})
    assert identity['status'] == 'AUTHENTICATED'
    token = identity['accessToken']
    # The seed is catalog only: the hotel profile and its READY rooms are served, and no booking exists yet.
    hotel = api('/api/property/accommodations/dev-hotel-a', token=token)
    assert hotel['email'] == 'datphong@songhan.diid.vn' and hotel['address']
    rooms = api('/api/property/accommodations/dev-hotel-a/rooms?size=50', token=token)
    assert len(rooms['items']) == 30 and {room['roomStatusId'] for room in rooms['items']} == {'dev-room-status-a'}
    page = api('/api/booking/accommodations/dev-hotel-a/bookings', token=token)
    assert page['items'] == [] and not page['hasNext']


def main():
    token=uuid.uuid4().hex[:8]
    names=['verify-'+token+'-a','verify-'+token+'-b']
    stores=[Store(name,REPO) for name in names]
    fixture=None
    guards=[]
    try:
        # Concurrent config creation exercises allocation locking before any container exists.
        with concurrent.futures.ThreadPoolExecutor() as pool:
            list(pool.map(lambda name: dc(name,'config','--quiet'), names))
        records=[store.read() for store in stores]
        assert not set(records[0]['ports'].values()) & set(records[1]['ports'].values())
        # The seed must be tested against this checkout's migrations, not an old shared backend image.
        dc(names[0], 'build', 'backend')
        for name,record in zip(names,records):
            # Reuse installed application binaries to test infrastructure without upgrading them.
            if record != records[0]:
                docker('image','tag',records[0]['project']+'-backend:dev',record['project']+'-backend:dev')
            for service in ['pwa','console']:
                docker('image','tag','stayflow-'+service+':dev',record['project']+'-'+service+':dev')
        with concurrent.futures.ThreadPoolExecutor() as pool:
            # Start with native Compose: no lifecycle helper may orchestrate the seed.
            list(pool.map(lambda store: native_compose(store,'up','-d','--no-build','--pull','never','--wait','--wait-timeout','180'),stores))
        records=[store.read() for store in stores]
        a,b=records
        before_b=health(b);health(a)
        assert a['secrets']!=b['secrets']
        for record in records:
            assert sql(record,"select count(*) from stayflow_development.seed_runs;").strip()=='1'
            assert sql(record,"select name from accommodations where id='dev-hotel-a';").strip()=='Sông Hàn Boutique'
            assert sql(record,"select count(*) from rooms where accommodation_id='dev-hotel-a';").strip()=='30'
            assert sql(record,"select count(*) from reservations;").strip()=='0'
            seed_api(record)
            for endpoint,path,status in [('api','/api/authentication/me',401),('guest','/',200),('console','/login',200),('website','/',200)]:
                http(record['urls'][endpoint]+path,status,record['bind_address'])
            voice=json.loads(docker('inspect',record['project']+'-livekit-1'))[0]
            env=dict(v.split('=',1) for v in voice['Config']['Env'] if '=' in v)
            rtc=json.loads(env['LIVEKIT_CONFIG'])['rtc']
            assert rtc['udp_port']==record['ports']['rtc_udp'] and rtc['tcp_port']==record['ports']['rtc_tcp']
        print('PASS: two full instances healthy; ports, images, URLs, RTC configuration and credentials isolated.',flush=True)
        sql(a,'create table lifecycle_marker(value text); insert into lifecycle_marker values (\'instance-a\');')
        sql(a,"update accommodations set name='Developer hotel' where id='dev-hotel-a'; delete from vouchers where id='dev-voucher-a-opening2026';")
        with concurrent.futures.ThreadPoolExecutor() as pool:
            list(pool.map(lambda _: native_compose(stores[0],'run','--rm','--no-deps','seed'), range(2)))
        assert sql(a,"select name from accommodations where id='dev-hotel-a';").strip()=='Developer hotel'
        assert sql(a,"select count(*) from vouchers where id='dev-voucher-a-opening2026';").strip()=='0'
        assert sql(b,"select to_regclass('public.lifecycle_marker');").strip()==''
        ports=a['ports'];secret=a['secrets']
        dc(names[0],'down')
        assert stores[0].read()['ports']==ports
        # An unrelated listener on a saved port must fail without silently changing the URL.
        with socket.socket() as listener:
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            listener.bind(('0.0.0.0',ports['backend']))
            listener.listen(1)
            result=subprocess.run(['bash',str(DEV/'compose.sh'),'--instance',names[0],'up','--no-build'],cwd=REPO,capture_output=True,text=True)
            assert result.returncode!=0 and 'port is busy' in result.stderr
        dc(names[0],'up','--no-build','--pull','never','--wait','--wait-timeout','180')
        assert stores[0].read()['ports']==ports and stores[0].read()['secrets']==secret
        assert sql(a,'select value from lifecycle_marker;').strip()=='instance-a'
        assert sql(a,"select name from accommodations where id='dev-hotel-a';").strip()=='Developer hotel'
        assert sql(a,"select count(*) from vouchers where id='dev-voucher-a-opening2026';").strip()=='0'
        assert health(b)==before_b
        print('PASS: down/up retains data and URLs; occupied port is rejected; second instance unchanged.',flush=True)
        # Exercise the real Node registration adapter without requiring a locally built backend JAR.
        harness=r'''
import {registerDevFixture} from './frontend/tooling/verification/dev-instance.mjs';
import {spawn,spawnSync} from 'node:child_process';
const context=registerDevFixture();
const name=process.env.PROBE_NAME;
const volume=name+'-data';
function docker(args){const r=spawnSync('docker',args,{encoding:'utf8'});if(r.status!==0)throw new Error('fixture Docker operation failed');return r.stdout.trim();}
docker(['volume','create',...context.labels,volume]);
docker(['run','-d','--name',name,...context.labels,'--mount',`type=volume,src=${volume},dst=/var/lib/postgresql/data`,'--entrypoint','sleep','postgres:16.14-alpine','300']);
const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{detached:true,stdio:'ignore'});
context.child(child);
console.log(JSON.stringify({name,volume,child:child.pid}));
process.on('SIGTERM',()=>{context.close();process.exit(0)});
setInterval(()=>{},1000);
'''
        env={**os.environ,'STAYFLOW_DEV_INSTANCE':names[0],'PROBE_NAME':'stayflow-lifecycle-fixture-'+token}
        env.pop('CI',None);env.pop('FE_DOCKER_NAMESPACE',None)
        fixture=subprocess.Popen(['node','--input-type=module','-e',harness],cwd=REPO,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        info=json.loads(fixture.stdout.readline())
        assert stores[0].read()['runs']
        guard='stayflow-lifecycle-guard-'+token
        guards.append(guard)
        docker('run','-d','--name',guard,'--mount','type=volume,src='+a['project']+'-postgres-data,dst=/guard','--tmpfs','/var/lib/postgresql/data','--entrypoint','sleep','postgres:16.14-alpine','300')
        result=subprocess.run(['bash',str(DEV/'compose.sh'),'--instance',names[0],'destroy','--yes'],cwd=REPO,capture_output=True,text=True)
        assert result.returncode!=0 and 'outside consumer' in result.stderr
        health(a);assert health(b)==before_b
        docker('rm','-f',guard);guards.remove(guard)
        # Another user's labels must remain untouched by A's destroy.
        docker('run','-d','--name',guard,'--label',PREFIX+'managed=1','--label',PREFIX+'product=stayflow','--label',PREFIX+'environment=development','--label',PREFIX+'uid=99999','--label',PREFIX+'project=stayflow-dev-u99999-guard','--label',PREFIX+'instance=guard','--tmpfs','/var/lib/postgresql/data','--entrypoint','sleep','postgres:16.14-alpine','300')
        guards.append(guard)
        dc(names[0],'destroy','--yes')
        fixture.wait(timeout=15)
        assert not Path('/proc',str(info['child']),'stat').exists() or ' Z ' in Path('/proc',str(info['child']),'stat').read_text()
        assert docker('ps','-aq','--filter','label='+PREFIX+'project='+a['project']).strip()==''
        assert docker('volume','ls','-q','--filter','label='+PREFIX+'project='+a['project']).strip()==''
        assert docker('ps','-q','--filter','name=^/'+guard+'$').strip()
        assert health(b)==before_b
        http(b['urls']['api']+'/api/authentication/me',401,b['bind_address'])
        print('PASS: destroy cleans fixtures/processes/data of A; refuses shared volumes; B and foreign-owner guard survive.',flush=True)
        # Cleanup must remain possible even if the generated Compose snapshot is lost.
        (stores[1].directory/'compose.json').unlink()
        dc(names[1],'destroy','--yes')
        assert docker('ps','-aq','--filter','label='+PREFIX+'project='+b['project']).strip()==''
        assert docker('volume','ls','-q','--filter','label='+PREFIX+'project='+b['project']).strip()==''
        print('PASS: cleanup recovers from missing Compose snapshot using ownership labels.',flush=True)
    except Exception:
        evidence = Path(tempfile.mkdtemp(prefix='stayflow-integration-logs-'))
        for store in stores:
            for service in ['backend', 'seed']:
                result = subprocess.run(['docker','logs','--tail','200',store.project+'-'+service+'-1'],capture_output=True,text=True)
                path = evidence/(store.instance+'-'+service+'.log')
                path.write_text(result.stdout+'\n'+result.stderr)
                path.chmod(0o600)
        print(f'Private runtime logs: {evidence}', flush=True)
        raise
    finally:
        for guard in guards:
            subprocess.run(['docker','rm','-f',guard],capture_output=True)
        for name in names:
            subprocess.run(['bash',str(DEV/'compose.sh'),'--instance',name,'destroy','--yes'],cwd=REPO,capture_output=True)
        if fixture and fixture.poll() is None:
            fixture.terminate();fixture.wait(timeout=15)


if __name__=='__main__':
    main()
