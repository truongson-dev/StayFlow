/* global localStorage, window */
import { useCallback, useEffect, useRef, useState } from 'react';

const KEY = 'diid-brochure-sound';

/**
 * Tieng giay lat tong hop bang WebAudio — khong can file am thanh.
 *
 * Hai lop khop voi dien bien lat trang (flippingTime ~780ms):
 *  1. tieng truot/ma sat giay: noise qua bandpass quet tan so len dan;
 *  2. tieng "phach" nhe khi trang dap xuong: burst noise cao tan rat ngan.
 *
 * AudioContext chi khoi tao trong lan play dau (sau user gesture — bam nut
 * hoac vuot deu la gesture nen khong vuong autoplay policy). Loi am thanh
 * duoc nuot im lang: sound la phu, khong duoc lam hong lat trang.
 */
export function useFlipSound() {
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(KEY) !== '0';
    } catch {
      return true;
    }
  });
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const ctxRef = useRef(null);
  const noiseRef = useRef(null);

  const play = useCallback(() => {
    if (!enabledRef.current) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!ctxRef.current) ctxRef.current = new Ctx();
      const ctx = ctxRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});

      if (!noiseRef.current) {
        /* Noise hoi "nau" (loc thap nhe) nghe giong ma sat giay hon white noise */
        const len = Math.floor(ctx.sampleRate * 0.5);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i += 1) {
          const w = Math.random() * 2 - 1;
          last = (last + 0.05 * w) / 1.05;
          d[i] = last * 3.2 + w * 0.35;
        }
        noiseRef.current = buf;
      }

      const t0 = ctx.currentTime;

      /* Lop 1 — truot giay */
      const slide = ctx.createBufferSource();
      slide.buffer = noiseRef.current;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.8;
      bp.frequency.setValueAtTime(650, t0);
      bp.frequency.exponentialRampToValueAtTime(3200, t0 + 0.3);
      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.exponentialRampToValueAtTime(0.16, t0 + 0.09);
      g1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
      slide.connect(bp);
      bp.connect(g1);
      g1.connect(ctx.destination);
      slide.start(t0);
      slide.stop(t0 + 0.45);

      /* Lop 2 — trang dap xuong */
      const snap = ctx.createBufferSource();
      snap.buffer = noiseRef.current;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1500;
      const g2 = ctx.createGain();
      const t1 = t0 + 0.3;
      g2.gain.setValueAtTime(0.0001, t1);
      g2.gain.exponentialRampToValueAtTime(0.13, t1 + 0.018);
      g2.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.12);
      snap.connect(hp);
      hp.connect(g2);
      g2.connect(ctx.destination);
      snap.start(t1);
      snap.stop(t1 + 0.14);
    } catch {
      /* im lang — am thanh khong duoc chan luong lat trang */
    }
  }, []);

  const toggle = useCallback(() => {
    setEnabled((v) => {
      try {
        localStorage.setItem(KEY, v ? '0' : '1');
      } catch {
        /* private mode */
      }
      return !v;
    });
  }, []);

  useEffect(
    () => () => {
      ctxRef.current?.close?.().catch?.(() => {});
    },
    [],
  );

  return { enabled, toggle, play };
}
