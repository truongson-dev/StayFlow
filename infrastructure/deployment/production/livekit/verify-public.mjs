// Run from the repo root. Uses installed Playwright/LiveKit; installs nothing.
// Creates one temporary provider room, never app users or business records.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const require = createRequire(path.resolve('frontend/package.json'));
const { chromium } = require('playwright');
const sdkRequire = createRequire(path.resolve('frontend/app/mobile/package.json'));
const sdk = path.join(path.dirname(sdkRequire.resolve('livekit-client')), 'livekit-client.umd.js');
const host = process.env.LIVEKIT_VERIFY_SSH_HOST || 'prod-diid';
const mode = process.env.LIVEKIT_VERIFY_TRANSPORT || 'udp';
assert(['udp', 'tcp', 'auto'].includes(mode));
const output = process.env.LIVEKIT_VERIFY_OUTPUT || `artifacts/livekit-public-20260922/${mode}.json`;
const roomName = `verification-public-${crypto.randomUUID()}`;

function remote(action) {
  // Secrets stay in the prod process; only short-lived join tokens cross SSH.
  const script = `
import pathlib,json,time,base64,hmac,hashlib,urllib.request
cfg=json.loads(pathlib.Path('/srv/stayflow/state/livekit.yaml').read_text())
key,secret=next(iter(cfg['keys'].items()))
room=${JSON.stringify(roomName)}
def encode(value): return base64.urlsafe_b64encode(json.dumps(value).encode()).rstrip(b'=').decode()
def token(grants,subject):
 now=int(time.time())
 value=encode({'alg':'HS256','typ':'JWT'})+'.'+encode({'iss':key,'sub':subject,'iat':now,'nbf':now-5,'exp':now+600,'video':grants})
 return value+'.'+base64.urlsafe_b64encode(hmac.new(secret.encode(),value.encode(),hashlib.sha256).digest()).rstrip(b'=').decode()
if ${JSON.stringify(action)} == 'fixture':
 env=dict(line.split('=',1) for line in pathlib.Path('/etc/stayflow/backend.production.env').read_text().splitlines() if '=' in line and not line.startswith('#'))
 print(json.dumps({'url':env['LIVEKIT_URL'].strip().strip('"'), 'tokens':[token({'roomJoin':True,'room':room,'canPublish':True,'canSubscribe':True,'canPublishData':False,'canPublishSources':['microphone']},'synthetic-'+str(i)) for i in range(2)]}))
else:
 request=urllib.request.Request('http://172.27.10.40:7880/twirp/livekit.RoomService/DeleteRoom',data=json.dumps({'room':room}).encode(),headers={'Content-Type':'application/json','Authorization':'Bearer '+token({'roomCreate':True},'verification-cleanup')})
 with urllib.request.urlopen(request,timeout=10) as response: print(response.status)
`;
  return execFileSync('ssh', [host, 'python3 -'], { input: script, encoding: 'utf8', timeout: 20000 });
}

const fixture = JSON.parse(remote('fixture'));
let browser;
const pages = [];
const report = { testedAt: new Date().toISOString(), roomName, url: fixture.url, mode, browserLocation: process.env.LIVEKIT_VERIFY_CDP_URL ? 'remote CDP browser' : 'local dev browser', syntheticClients: 2, physicalDevice: false, tokenSource: 'short-lived provider test tokens (no app accounts)' };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function snapshot(page) {
  return page.evaluate(async () => {
    const remote = [];
    for (const participant of window.room.remoteParticipants.values()) {
      for (const publication of participant.audioTrackPublications.values()) {
        const stats = await publication.track?.getRTCStatsReport();
        let audioEnergy = 0, packetsReceived = 0;
        const selected = [];
        stats?.forEach(s => {
          if (s.type === 'inbound-rtp') { audioEnergy += s.totalAudioEnergy || 0; packetsReceived += s.packetsReceived || 0; }
          if (s.type === 'transport' && s.selectedCandidatePairId) {
            const pair = stats.get(s.selectedCandidatePairId);
            const candidate = stats.get(pair.remoteCandidateId);
            selected.push({ protocol: candidate.protocol, address: candidate.address, port: candidate.port, candidateType: candidate.candidateType });
          }
        });
        remote.push({ subscribed: publication.isSubscribed, muted: publication.isMuted, audioEnergy, packetsReceived, selected });
      }
    }
    return { state: window.room.state, events: [...window.events], local: window.room.localParticipant.audioTrackPublications.size, remote };
  });
}

async function audioIncreasing(label) {
  const before = await Promise.all(pages.map(snapshot));
  await delay(2200);
  const after = await Promise.all(pages.map(snapshot));
  assert(after.every((s, i) => s.state === 'connected' && s.local === 1 && s.remote.length === 1 && s.remote[0].subscribed && s.remote[0].audioEnergy > before[i].remote[0].audioEnergy), `${label}: bidirectional audio did not increase`);
  assert(after.every(s => s.remote[0].selected.some(c => (mode === 'auto' || c.protocol === mode) && c.address === '157.66.47.192' && c.port === (c.protocol === 'udp' ? 7882 : 7881))), `${label}: wrong public media candidate: ${JSON.stringify(after)}`);
  report[label] = { before, after };
}

try {
  browser = process.env.LIVEKIT_VERIFY_CDP_URL ? await chromium.connectOverCDP(process.env.LIVEKIT_VERIFY_CDP_URL) : await chromium.launch({ headless: true, args: [
    '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream',
    ...(mode === 'tcp' ? ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'] : []),
  ] });
  for (let i = 0; i < 2; i++) {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      window.iceDiagnostics = [];
      const NativePeerConnection = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends NativePeerConnection {
        constructor(...args) {
          super(...args);
          const interval = setInterval(async () => {
            if (this.connectionState === 'closed') { clearInterval(interval); return; }
            const stats = await this.getStats();
            const pairs = [];
            stats.forEach(s => {
              if (s.type === 'candidate-pair') pairs.push({ state: s.state, requestsSent: s.requestsSent, responsesReceived: s.responsesReceived, local: stats.get(s.localCandidateId)?.address, remote: stats.get(s.remoteCandidateId)?.address });
            });
            if (pairs.length) window.iceDiagnostics = pairs;
          }, 500);
        }
      };
    });
    if (mode === 'udp') {
      // Exclude TCP candidates in this test only, so a silent TCP fallback cannot pass.
      await context.addInitScript(() => {
        const originalDescription = RTCPeerConnection.prototype.setRemoteDescription;
        const originalCandidate = RTCPeerConnection.prototype.addIceCandidate;
        RTCPeerConnection.prototype.setRemoteDescription = function (description) {
          return originalDescription.call(this, { type: description.type, sdp: description.sdp?.split('\r\n').filter(line => !/^a=candidate:.* tcp /i.test(line)).join('\r\n') });
        };
        RTCPeerConnection.prototype.addIceCandidate = function (candidate) {
          if (candidate?.candidate && / tcp /i.test(candidate.candidate)) return Promise.resolve();
          return originalCandidate.call(this, candidate);
        };
      });
    }
    const page = await context.newPage(); pages.push(page);
    // A real HTTPS origin, with no application JS involved in provider tests.
    await page.route('https://room.diid.vn/__voice_verification', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Voice verification</title>' }));
    await page.goto('https://room.diid.vn/__voice_verification');
    await page.addScriptTag({ path: sdk });
    await page.evaluate(async ({ url, token, frequency }) => {
      window.events = [];
      window.room = new LivekitClient.Room({ adaptiveStream: false, dynacast: false });
      for (const event of ['reconnecting', 'reconnected', 'disconnected', 'signalReconnecting']) window.room.on(event, () => window.events.push(event));
      window.room.on(LivekitClient.RoomEvent.TrackSubscribed, track => {
        if (track.kind === LivekitClient.Track.Kind.Audio) { const element = track.attach(); document.body.appendChild(element); element.play().catch(() => {}); }
      });
      await window.room.connect(url, token);
      await window.room.startAudio();
      window.audioContext = new AudioContext(); await window.audioContext.resume();
      window.oscillator = window.audioContext.createOscillator(); window.oscillator.frequency.value = frequency;
      const sink = window.audioContext.createMediaStreamDestination(); window.oscillator.connect(sink); window.oscillator.start();
      window.voiceTrack = new LivekitClient.LocalAudioTrack(sink.stream.getAudioTracks()[0]);
      await window.room.localParticipant.publishTrack(window.voiceTrack, { source: LivekitClient.Track.Source.Microphone });
    }, { url: fixture.url, token: fixture.tokens[i], frequency: 440 + i * 220 });
  }
  await delay(3000);
  await audioIncreasing('initialAudio');
  await pages[0].evaluate(() => window.voiceTrack.mute()); await delay(1200);
  const muteBefore = await Promise.all(pages.map(snapshot)); await delay(2000);
  const muted = await Promise.all(pages.map(snapshot));
  assert(muted[1].remote[0].muted, 'remote client did not observe mute');
  assert(muted[0].remote[0].audioEnergy > muteBefore[0].remote[0].audioEnergy, 'other speaker stopped while first muted');
  report.mute = { otherSpeakerContinued: true, muted };
  await pages[0].evaluate(() => window.voiceTrack.unmute()); await delay(1000);
  await audioIncreasing('unmutedAudio');
  // Force the SDK to tear down and rebuild its signaling/media connections.
  await pages[0].evaluate(() => window.room.simulateScenario('full-reconnect'));
  await pages[0].waitForFunction(() => window.events.includes('reconnected') && window.room.state === 'connected', null, { timeout: 30000 });
  await delay(3000);
  await audioIncreasing('reconnectedAudio');
  const idleSeconds = Number(process.env.LIVEKIT_VERIFY_IDLE_SECONDS || 0);
  if (idleSeconds > 0) {
    await Promise.all(pages.map(p => p.evaluate(() => window.voiceTrack.mute())));
    await delay(idleSeconds * 1000);
    await Promise.all(pages.map(p => p.evaluate(() => window.voiceTrack.unmute())));
    await delay(1500);
    await audioIncreasing('audioAfterIdle');
    report.bothMutedSeconds = idleSeconds;
  }
  await pages[0].evaluate(() => window.room.disconnect());
  await pages[1].waitForFunction(() => window.room.remoteParticipants.size === 0, null, { timeout: 15000 });
  report.leaveRemovedParticipant = true;
  report.passed = true;
  console.log(JSON.stringify({ passed: true, mode, initialAudio: true, muteUnmute: true, reconnectAudio: true, leave: true }));
} catch (error) {
  report.passed = false;
  // Browser exceptions may include token-bearing URLs; keep error text sanitized.
  report.error = String(error.message).replace(/access_token=[^&\s"']+/g, 'access_token=[redacted]');
  report.lastState = await Promise.all(pages.map(p => snapshot(p).catch(() => null)));
  report.iceDiagnostics = await Promise.all(pages.map(p => p.evaluate(() => window.iceDiagnostics).catch(() => null)));
  console.error(report.error); process.exitCode = 1;
} finally {
  await browser?.close();
  try { report.cleanupStatus = remote('delete').trim(); } catch { report.cleanupStatus = 'failed'; process.exitCode = 1; }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
}
