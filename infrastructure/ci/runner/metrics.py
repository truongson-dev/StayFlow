#!/usr/bin/python3
"""Sample host and CI containers each second; rotate logs and retain job peaks."""
import http.client,socket,json,time,pathlib,logging,logging.handlers,urllib.request,os
BASE=pathlib.Path("/opt/stacks/infrastructure/gitea-runner/metrics")
BASE.mkdir(exist_ok=True)
log=logging.getLogger("samples");log.setLevel(logging.INFO)
handler=logging.handlers.RotatingFileHandler(BASE/"samples.jsonl",maxBytes=20*1024*1024,backupCount=4)
handler.setFormatter(logging.Formatter("%(message)s"));log.addHandler(handler)
class UnixHTTP(http.client.HTTPConnection):
 def __init__(self,path):super().__init__("localhost",timeout=3);self.path=path
 def connect(self):self.sock=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);self.sock.settimeout(3);self.sock.connect(self.path)
def api(sock,path):
 c=UnixHTTP(sock)
 try:
  c.request("GET",path);r=c.getresponse()
  if r.status!=200:raise RuntimeError(r.status)
  return json.loads(r.read())
 finally:c.close()
def mapping(p):return dict(line.split()[:2] for line in p.read_text().splitlines())
tracked={};previous={};previous_host=None;last_refresh=0
try:peaks=json.loads((BASE/"peaks.json").read_text())
except (OSError,ValueError):peaks={}
try:family_peaks=json.loads((BASE/"family-peaks.json").read_text())
except (OSError,ValueError):family_peaks={}
while True:
 now=time.time()
 if now-last_refresh>=5:
  fresh={}
  for engine,sock in (("host","/var/run/docker.sock"),("ci","/run/user/20000/docker.sock")):
   try:
    for item in api(sock,"/containers/json"):
     name=item["Names"][0].lstrip("/")
     if engine=="host" and not name.startswith("gitea"):continue
     detail=api(sock,"/containers/"+item["Id"]+"/json")
     labels=detail.get("Config",{}).get("Labels") or {}
     owner=item["Id"] if name.startswith("GITEA-ACTIONS-TASK-") else labels.get("io.stayflow.ci.owner") or labels.get("io.stayflow.ci.watchdog")
     pid=detail["State"]["Pid"]
     cg=pathlib.Path("/proc")/str(pid)/"cgroup"
     cpath=cg.read_text().strip().split("::")[-1]
     fresh[item["Id"]]={"name":name,"engine":engine,"path":pathlib.Path("/sys/fs/cgroup")/cpath.lstrip("/"),"created":detail["Created"],"owner":owner}
   except Exception:pass
  tracked=fresh;last_refresh=now
 records=[]
 for cid,d in tracked.items():
  try:
   p=d["path"];cpu=int(mapping(p/"cpu.stat")["usage_usec"])
   mem=int((p/"memory.current").read_text());kernel_peak=int((p/"memory.peak").read_text())
   ms=mapping(p/"memory.stat");anon=int(ms.get("anon",0));events=mapping(p/"memory.events")
   old=previous.get(cid);pct=(cpu-old[1])/(now-old[0])/10000 if old else None;previous[cid]=(now,cpu)
   row={"id":cid[:12],"name":d["name"],"engine":d["engine"],"cpu_pct_one_core":pct,"memory_bytes_including_cache":mem,"anon_bytes":anon,"kernel_memory_peak_bytes":kernel_peak,"oom_kill":int(events.get("oom_kill",0))}
   io={"rbytes":0,"wbytes":0,"rios":0,"wios":0}
   io_path=p/"io.stat"
   for line in (io_path.read_text().splitlines() if io_path.exists() else []):
    for pair in line.split()[1:]:
     key,val=pair.split("=",1)
     if key in io:io[key]+=int(val)
   row["io_cumulative"]=io if io_path.exists() else None
   row["owner"]=d["owner"]
   records.append(row)
   peak=peaks.setdefault(cid,{"name":d["name"],"engine":d["engine"],"first_sample":now,"cpu_pct_one_core_peak":0,"memory_peak_bytes_including_cache":0,"anon_peak_bytes":0})
   peak["io_cumulative"]=row["io_cumulative"]
   peak.update(last_sample=now,cpu_pct_one_core_peak=max(peak["cpu_pct_one_core_peak"],pct or 0),memory_peak_bytes_including_cache=max(peak["memory_peak_bytes_including_cache"],kernel_peak),anon_peak_bytes=max(peak["anon_peak_bytes"],anon),oom_kill=row["oom_kill"])
  except (OSError,KeyError,ValueError):pass
 families={}
 for row in records:
  owner=row.get("owner")
  if not owner:continue
  f=families.setdefault(owner,{"cpu_pct_one_core":0,"memory_bytes_including_cache":0,"anon_bytes":0,"containers":[]})
  f["cpu_pct_one_core"]+=row["cpu_pct_one_core"] or 0
  f["memory_bytes_including_cache"]+=row["memory_bytes_including_cache"]
  f["anon_bytes"]+=row["anon_bytes"]
  f["containers"].append(row["name"])
 for owner,f in families.items():
  peak=family_peaks.setdefault(owner,{"first_sample":now,"cpu_pct_one_core_peak":0,"memory_sampled_peak_bytes_including_cache":0,"anon_sampled_peak_bytes":0})
  peak.update(last_sample=now,containers=f["containers"],cpu_pct_one_core_peak=max(peak["cpu_pct_one_core_peak"],f["cpu_pct_one_core"]),memory_sampled_peak_bytes_including_cache=max(peak["memory_sampled_peak_bytes_including_cache"],f["memory_bytes_including_cache"]),anon_sampled_peak_bytes=max(peak["anon_sampled_peak_bytes"],f["anon_bytes"]))
 mi=mapping(pathlib.Path("/proc/meminfo"));cpu=[int(v) for v in pathlib.Path("/proc/stat").read_text().splitlines()[0].split()[1:9]]
 total=sum(cpu);host={"memory_used_bytes":(int(mi["MemTotal:"])-int(mi["MemAvailable:"]))*1024,"cpus":os.cpu_count()}
 if previous_host:
  dt=total-previous_host[0]
  if dt:host.update(cpu_busy_pct=100*(dt-(cpu[3]-previous_host[1])-(cpu[4]-previous_host[2]))/dt,iowait_pct=100*(cpu[4]-previous_host[2])/dt)
 host["disk_io_cumulative"]={}
 for line in pathlib.Path("/proc/diskstats").read_text().splitlines():
  fields=line.split()
  if len(fields)>=14 and fields[2]=="sda":
   host["disk_io_cumulative"][fields[2]]={"read_bytes":int(fields[5])*512,"write_bytes":int(fields[9])*512,"busy_ms":int(fields[12])}
 previous_host=(total,cpu[3],cpu[4])
 if int(now)%5==0:
  start=time.monotonic()
  try:
   with urllib.request.urlopen("http://100.95.210.7:3000/api/v1/version",timeout=2) as r:host["gitea_http_status"]=r.status
  except Exception:host["gitea_http_status"]=0
  host["gitea_http_ms"]=round((time.monotonic()-start)*1000,2)
  # Summaries contain only names/resource counters, never environments or logs.
  peaks={k:v for k,v in peaks.items() if now-v.get("last_sample",now)<30*86400}
  tmp=BASE/"peaks.tmp";tmp.write_text(json.dumps(peaks));tmp.replace(BASE/"peaks.json")
  family_peaks={k:v for k,v in family_peaks.items() if now-v.get("last_sample",now)<30*86400}
  tmp=BASE/"family-peaks.tmp";tmp.write_text(json.dumps(family_peaks));tmp.replace(BASE/"family-peaks.json")
 log.info(json.dumps({"time":now,"host":host,"containers":records,"job_families":families},separators=(",",":")))
 time.sleep(max(0.1,1-(time.time()-now)))
