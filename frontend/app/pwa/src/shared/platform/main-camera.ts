export function cameraRank(label = '') {
  const s = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/front|user|facetime|truoc|avant|vorne/.test(s)) return -1;
  if (/ultra|tele|macro|depth|dual|triple|0[.,]5|sieu rong/.test(s)) return -1;
  if (!/back|rear|environment|sau|arriere|ruck/.test(s)) return 0;
  if (/main|primary|chinh|principal|\b1[.,]0x\b|\b1x\b/.test(s)) return 40;
  if (/wide|goc rong|grand.angle|weitwinkel/.test(s)) return 30;
  return 10;
}
export function selectMainCamera(devices: readonly MediaDeviceInfo[], currentId?: string) {
  const eligible = devices.filter((d) => d.kind === 'videoinput' && d.deviceId && cameraRank(d.label) > 0);
  eligible.sort((a, b) => cameraRank(b.label) - cameraRank(a.label));
  if (!eligible.length) return null;
  const top = eligible.filter((d) => cameraRank(d.label) === cameraRank(eligible[0]?.label));
  // Never guess from numeric camera index or ambiguous equally ranked labels.
  return top.find((d) => d.deviceId === currentId) || (top.length === 1 ? top[0] : null);
}
