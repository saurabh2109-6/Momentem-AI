'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Phone,
  PhoneOff,
  PictureInPicture2,
  Signal,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '@/utils/api';
import { getBattleSocket } from '@/utils/socket';
import { UserAvatar, formatDisplayName } from '@/components/ui/UiKit';
import {
  requestNotificationPermission,
  showBrowserNotification,
  startIncomingBell,
  startOutgoingRingtone,
  unlockAudio,
} from '@/utils/sounds';

type CallMode = 'audio' | 'video';
type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'reconnecting' | 'connected';

interface SignalMessage {
  id: string;
  callId: string;
  fromUserId: string;
  fromName: string;
  fromAvatarUrl?: string | null;
  toUserId: string;
  type: 'offer' | 'answer' | 'ice' | 'reject' | 'hangup';
  mode: CallMode;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  candidates?: RTCIceCandidateInit[];
  renegotiate?: boolean;
}

const FALLBACK_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ],
};

const PUBLIC_PATHS = new Set(['/', '/auth', '/login', '/signup', '/forgot-password']);
const RING_TIMEOUT_MS = 45_000;
const ICE_BATCH_MS = 120;
const IS_DEV = process.env.NODE_ENV === 'development';

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getMyUserId(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = JSON.parse(localStorage.getItem('momentum_user') || '{}');
    return String(raw?.id || raw?.userId || '');
  } catch {
    return '';
  }
}

function logPerf(stage: string, startMs: number, extra?: string) {
  if (!IS_DEV) return;
  const elapsed = Math.round(performance.now() - startMs);
  console.debug(`[CallPerf] ${stage} (+${elapsed}ms)${extra ? ` · ${extra}` : ''}`);
}

export function ChatCallOverlay() {
  const pathname = usePathname();
  const isAuthPage = PUBLIC_PATHS.has(pathname);

  const [phase, setPhase] = useState<CallPhase>('idle');
  const [mode, setMode] = useState<CallMode>('audio');
  const [peerId, setPeerId] = useState<string | null>(null);
  const [peerName, setPeerName] = useState<string>('Friend');
  const [peerAvatarUrl, setPeerAvatarUrl] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [switchingCam, setSwitchingCam] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [networkQuality, setNetworkQuality] = useState<'good' | 'fair' | 'poor' | 'unknown'>('unknown');
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);
  const [isPipActive, setIsPipActive] = useState(false);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState<string>('default');
  const [speakerMenuOpen, setSpeakerMenuOpen] = useState(false);
  const prevStatsRef = useRef<{ lost: number; received: number } | null>(null);

  const modalRef = useRef<HTMLDivElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const miniRemoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const callIdRef = useRef<string | null>(null);
  const peerIdRef = useRef<string | null>(null);
  const phaseRef = useRef<CallPhase>('idle');
  const modeRef = useRef<CallMode>('audio');
  const pendingOfferRef = useRef<SignalMessage | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const seenSignalIdsRef = useRef<Set<string>>(new Set());
  const rtcConfigRef = useRef<RTCConfiguration>(FALLBACK_RTC_CONFIG);
  const turnConfiguredRef = useRef<boolean | null>(null);
  const callPerfStartRef = useRef<number>(0);

  // ICE batching & timer refs
  const outgoingIceQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const iceBatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failGraceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  phaseRef.current = phase;
  modeRef.current = mode;
  peerIdRef.current = peerId;

  // Fetch ICE/TURN config securely from backend once per session (no private credentials in frontend)
  const ensureIceConfig = useCallback(async (): Promise<RTCConfiguration> => {
    if (turnConfiguredRef.current !== null) return rtcConfigRef.current;
    try {
      const res = await api.get('/chat/call/ice-servers');
      if (Array.isArray(res.data?.iceServers) && res.data.iceServers.length > 0) {
        rtcConfigRef.current = { iceServers: res.data.iceServers };
        turnConfiguredRef.current = Boolean(res.data.turnConfigured);
        if (IS_DEV) {
          console.debug('[CallPerf] ICE servers loaded', {
            count: res.data.iceServers.length,
            turnConfigured: turnConfiguredRef.current,
          });
        }
      }
    } catch {
      turnConfiguredRef.current = false;
    }
    return rtcConfigRef.current;
  }, []);

  // Outgoing ringback tone & incoming harmonic bell + browser notification
  useEffect(() => {
    if (phase === 'outgoing') {
      unlockAudio();
      requestNotificationPermission();
      return startOutgoingRingtone();
    }
    if (phase === 'incoming') {
      unlockAudio();
      showBrowserNotification(
        `Incoming ${mode === 'video' ? 'video' : 'voice'} call`,
        `${peerName} is calling you on Momentum`,
      );
      return startIncomingBell();
    }
    return undefined;
  }, [phase, mode, peerName]);

  const clearTimers = useCallback(() => {
    if (iceBatchTimerRef.current) {
      clearTimeout(iceBatchTimerRef.current);
      iceBatchTimerRef.current = null;
    }
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (failGraceTimerRef.current) {
      clearTimeout(failGraceTimerRef.current);
      failGraceTimerRef.current = null;
    }
  }, []);

  const cleanupCall = useCallback(() => {
    clearTimers();
    outgoingIceQueueRef.current = [];

    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      // ignore
    }

    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.onicegatheringstatechange = null;
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }

    localStreamRef.current?.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    pendingOfferRef.current = null;
    pendingIceRef.current = [];
    callIdRef.current = null;

    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (miniRemoteVideoRef.current) miniRemoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

    setPhase('idle');
    setPeerId(null);
    setPeerAvatarUrl(null);
    setMicMuted(false);
    setCamOff(false);
    setFacingMode('user');
    setSwitchingCam(false);
    setIsFullscreen(false);
    setIsMinimized(false);
    setDurationSec(0);
    setNetworkQuality('unknown');
    setIsSwitchingMode(false);
    setIsPipActive(false);
    setSpeakerMenuOpen(false);
    prevStatsRef.current = null;
  }, [clearTimers]);

  const postSignal = useCallback(
    async (payload: {
      toUserId: string;
      callId: string;
      type: 'offer' | 'answer' | 'ice' | 'reject' | 'hangup';
      mode: CallMode;
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
      candidates?: RTCIceCandidateInit[];
      renegotiate?: boolean;
    }) => {
      try {
        await api.post('/chat/call/signal', payload);
      } catch (err: any) {
        const msg = err?.response?.data?.message;
        if (payload.type === 'offer') {
          setErrorMsg(typeof msg === 'string' ? msg : 'Could not start call.');
          cleanupCall();
        }
      }
    },
    [cleanupCall],
  );

  const flushOutgoingIce = useCallback(
    (targetUserId: string, activeCallId: string, activeMode: CallMode) => {
      if (iceBatchTimerRef.current) {
        clearTimeout(iceBatchTimerRef.current);
        iceBatchTimerRef.current = null;
      }
      if (outgoingIceQueueRef.current.length === 0) return;
      const batch = outgoingIceQueueRef.current.splice(0, 40);
      void postSignal({
        toUserId: targetUserId,
        callId: activeCallId,
        type: 'ice',
        mode: activeMode,
        candidates: batch,
      });
    },
    [postSignal],
  );

  const attachStreams = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      if (localVideoRef.current.srcObject !== localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      localVideoRef.current.play().catch(() => {});
    }
    if (remoteStreamRef.current) {
      if (remoteVideoRef.current) {
        if (remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
          remoteVideoRef.current.srcObject = remoteStreamRef.current;
        }
        remoteVideoRef.current.play().catch(() => {});
      }
      if (miniRemoteVideoRef.current) {
        if (miniRemoteVideoRef.current.srcObject !== remoteStreamRef.current) {
          miniRemoteVideoRef.current.srcObject = remoteStreamRef.current;
        }
        miniRemoteVideoRef.current.play().catch(() => {});
      }
      if (remoteAudioRef.current) {
        if (remoteAudioRef.current.srcObject !== remoteStreamRef.current) {
          remoteAudioRef.current.srcObject = remoteStreamRef.current;
        }
        remoteAudioRef.current.play().catch(() => {});
      }
    }
  }, []);

  useEffect(() => {
    attachStreams();
  }, [phase, mode, isMinimized, isFullscreen, attachStreams]);

  useEffect(() => {
    if (phase !== 'connected') return;
    const t = setInterval(() => setDurationSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Cleanly send hangup if user closes/refreshes tab during an active call
  useEffect(() => {
    const onUnload = () => {
      if (peerIdRef.current && callIdRef.current && phaseRef.current !== 'idle') {
        const token = localStorage.getItem('momentum_token');
        const base = api.defaults.baseURL || '';
        if (token && base) {
          fetch(`${base}/chat/call/signal`, {
            method: 'POST',
            keepalive: true,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              toUserId: peerIdRef.current,
              callId: callIdRef.current,
              type: 'hangup',
              mode: modeRef.current,
            }),
          }).catch(() => {});
        }
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const createPeerConnection = useCallback(
    (targetUserId: string, activeCallId: string, activeMode: CallMode, config: RTCConfiguration) => {
      const pc = new RTCPeerConnection(config);
      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      pc.ontrack = (evt) => {
        const incomingTracks = evt.streams[0]?.getTracks() || [evt.track];
        incomingTracks.forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
        logPerf(`remote_${evt.track.kind}_ready`, callPerfStartRef.current);
        attachStreams();
      };

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          outgoingIceQueueRef.current.push(evt.candidate.toJSON());
          if (!iceBatchTimerRef.current) {
            iceBatchTimerRef.current = setTimeout(() => {
              flushOutgoingIce(targetUserId, activeCallId, modeRef.current);
            }, ICE_BATCH_MS);
          }
        } else {
          flushOutgoingIce(targetUserId, activeCallId, modeRef.current);
        }
      };

      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          flushOutgoingIce(targetUserId, activeCallId, modeRef.current);
        }
      };

      const handleState = () => {
        const conn = pc.connectionState;
        const ice = pc.iceConnectionState;
        if (conn === 'connected' || ice === 'connected' || ice === 'completed') {
          if (reconnectTimerRef.current) {
            clearTimeout(reconnectTimerRef.current);
            reconnectTimerRef.current = null;
          }
          if (failGraceTimerRef.current) {
            clearTimeout(failGraceTimerRef.current);
            failGraceTimerRef.current = null;
          }
          if (ringTimeoutRef.current) {
            clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          if (phaseRef.current !== 'connected') {
            logPerf('ice_connected', callPerfStartRef.current);
            setPhase('connected');
          }
          attachStreams();
        } else if (conn === 'connecting' || ice === 'checking') {
          if (phaseRef.current === 'outgoing') setPhase('connecting');
        } else if (conn === 'disconnected' || ice === 'disconnected') {
          if (phaseRef.current === 'connected' || phaseRef.current === 'connecting') {
            setPhase('reconnecting');
            if (!reconnectTimerRef.current) {
              reconnectTimerRef.current = setTimeout(() => {
                reconnectTimerRef.current = null;
                try {
                  pc.restartIce?.();
                } catch {
                  // ignore unsupported
                }
              }, 2000);
            }
          }
        } else if (conn === 'failed' || ice === 'failed') {
          if (phaseRef.current !== 'idle' && !failGraceTimerRef.current) {
            failGraceTimerRef.current = setTimeout(() => {
              if (phaseRef.current !== 'idle' && pc.connectionState !== 'connected') {
                const hint =
                  turnConfiguredRef.current === false
                    ? ' Direct peer connection failed (restrictive network/firewall). A TURN relay server may be required across different networks.'
                    : '';
                setErrorMsg(`Call connection lost.${hint}`);
                cleanupCall();
              }
            }, 3500);
          }
        }
      };

      pc.onconnectionstatechange = handleState;
      pc.oniceconnectionstatechange = handleState;

      pcRef.current = pc;
      return pc;
    },
    [attachStreams, cleanupCall, flushOutgoingIce],
  );

  const flushPendingIce = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !pc.remoteDescription) return;
    const queued = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }, []);

  const acquireLocalMedia = useCallback(
    async (requestedMode: CallMode): Promise<{ stream: MediaStream; actualMode: CallMode }> => {
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      };
      if (requestedMode === 'audio') {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
        return { stream, actualMode: 'audio' };
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        return { stream, actualMode: 'video' };
      } catch (err: any) {
        if (err?.name === 'NotFoundError' || err?.name === 'NotReadableError' || err?.name === 'OverconstrainedError') {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
          setErrorMsg('Camera unavailable — switched to audio call.');
          return { stream, actualMode: 'audio' };
        }
        throw err;
      }
    },
    [],
  );

  const startOutgoingCall = useCallback(
    async (friendId: string, friendName: string, callMode: CallMode, friendAvatar?: string | null) => {
      if (phaseRef.current !== 'idle') return;
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setErrorMsg('Audio/video calling is not supported in this browser.');
        return;
      }

      callPerfStartRef.current = performance.now();
      setErrorMsg(null);
      setMode(callMode);
      setPeerId(friendId);
      setPeerName(formatDisplayName(friendName, 'Friend'));
      setPeerAvatarUrl(friendAvatar || null);
      setFacingMode('user');
      setIsMinimized(false);
      setIsFullscreen(false);
      setPhase('outgoing');

      const newCallId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      callIdRef.current = newCallId;

      ringTimeoutRef.current = setTimeout(() => {
        if (phaseRef.current === 'outgoing' && callIdRef.current === newCallId) {
          void postSignal({
            toUserId: friendId,
            callId: newCallId,
            type: 'hangup',
            mode: modeRef.current,
          });
          setErrorMsg(`${formatDisplayName(friendName, 'Friend')} did not answer.`);
          cleanupCall();
        }
      }, RING_TIMEOUT_MS);

      try {
        const [{ stream, actualMode }, iceConfig] = await Promise.all([
          acquireLocalMedia(callMode),
          ensureIceConfig(),
        ]);

        // Guard against user cancelling or glare takeover while getUserMedia was pending
        if (callIdRef.current !== newCallId || phaseRef.current === 'idle') {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        if (actualMode !== callMode) {
          setMode(actualMode);
        }
        localStreamRef.current = stream;

        const pc = createPeerConnection(friendId, newCallId, actualMode, iceConfig);
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        attachStreams();

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        logPerf('offer_ready', callPerfStartRef.current);

        await postSignal({
          toUserId: friendId,
          callId: newCallId,
          type: 'offer',
          mode: actualMode,
          sdp: { type: offer.type, sdp: offer.sdp },
        });
        logPerf('offer_sent', callPerfStartRef.current);
      } catch (err: any) {
        const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
        setErrorMsg(
          denied
            ? 'Microphone/camera permission denied. Allow access in your browser to call.'
            : 'Could not access microphone or camera.',
        );
        cleanupCall();
      }
    },
    [acquireLocalMedia, attachStreams, cleanupCall, createPeerConnection, ensureIceConfig, postSignal],
  );

  const acceptIncomingCall = useCallback(async (overrideOffer?: SignalMessage) => {
    const offerSig = overrideOffer || pendingOfferRef.current;
    if (!offerSig?.sdp) return;

    callPerfStartRef.current = performance.now();
    setErrorMsg(null);
    callIdRef.current = offerSig.callId;
    setMode(offerSig.mode);
    setPeerId(offerSig.fromUserId);
    setPeerName(formatDisplayName(offerSig.fromName, 'Friend'));
    setPeerAvatarUrl(offerSig.fromAvatarUrl || null);
    setFacingMode('user');
    setIsMinimized(false);
    setPhase('connecting');

    try {
      const [{ stream, actualMode }, iceConfig] = await Promise.all([
        acquireLocalMedia(offerSig.mode),
        ensureIceConfig(),
      ]);

      // Cancellation race guard: caller may have hung up while permission dialog was open
      if (callIdRef.current !== offerSig.callId || phaseRef.current === 'idle') {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      if (actualMode !== offerSig.mode) setMode(actualMode);
      localStreamRef.current = stream;

      const pc = createPeerConnection(offerSig.fromUserId, offerSig.callId, actualMode, iceConfig);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      await pc.setRemoteDescription(new RTCSessionDescription(offerSig.sdp));
      await flushPendingIce();

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      logPerf('answer_ready', callPerfStartRef.current);

      attachStreams();

      await postSignal({
        toUserId: offerSig.fromUserId,
        callId: offerSig.callId,
        type: 'answer',
        mode: actualMode,
        sdp: { type: answer.type, sdp: answer.sdp },
      });
      logPerf('answer_sent', callPerfStartRef.current);
      pendingOfferRef.current = null;
    } catch {
      setErrorMsg('Could not access microphone/camera to answer the call.');
      void postSignal({
        toUserId: offerSig.fromUserId,
        callId: offerSig.callId,
        type: 'reject',
        mode: offerSig.mode,
      });
      cleanupCall();
    }
  }, [acquireLocalMedia, attachStreams, cleanupCall, createPeerConnection, ensureIceConfig, flushPendingIce, postSignal]);

  const declineIncomingCall = useCallback(() => {
    const offerSig = pendingOfferRef.current;
    if (offerSig) {
      void postSignal({
        toUserId: offerSig.fromUserId,
        callId: offerSig.callId,
        type: 'reject',
        mode: offerSig.mode,
      });
    }
    cleanupCall();
  }, [cleanupCall, postSignal]);

  const endCall = useCallback(() => {
    if (peerIdRef.current && callIdRef.current) {
      void postSignal({
        toUserId: peerIdRef.current,
        callId: callIdRef.current,
        type: 'hangup',
        mode: modeRef.current,
      });
    }
    cleanupCall();
  }, [cleanupCall, postSignal]);

  const handleFlipCamera = useCallback(async () => {
    if (modeRef.current !== 'video' || switchingCam || !navigator.mediaDevices?.getUserMedia) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setSwitchingCam(true);
    setErrorMsg(null);

    try {
      const currentStream = localStreamRef.current;
      const oldVideoTrack = currentStream?.getVideoTracks()[0];
      const currentDeviceId = oldVideoTrack?.getSettings?.().deviceId;

      let newStream: MediaStream | null = null;
      try {
        newStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { exact: nextFacing } },
          audio: false,
        });
      } catch {
        try {
          newStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: nextFacing },
            audio: false,
          });
        } catch {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          if (videoInputs.length > 1) {
            const alt = videoInputs.find((d) => d.deviceId !== currentDeviceId) || videoInputs[0];
            newStream = await navigator.mediaDevices.getUserMedia({
              video: { deviceId: { exact: alt.deviceId } },
              audio: false,
            });
          }
        }
      }

      const newTrack = newStream?.getVideoTracks()[0];
      if (!newTrack) {
        setErrorMsg('No second camera detected on this device.');
        return;
      }

      newTrack.enabled = !camOff;

      const sender = pcRef.current
        ?.getSenders()
        .find((s) => s.track && s.track.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }

      if (currentStream) {
        if (oldVideoTrack) {
          currentStream.removeTrack(oldVideoTrack);
          oldVideoTrack.stop();
        }
        currentStream.addTrack(newTrack);
      }

      setFacingMode(nextFacing);
      attachStreams();
    } catch {
      setErrorMsg('Could not switch camera. Check camera permissions.');
    } finally {
      setSwitchingCam(false);
    }
  }, [attachStreams, camOff, facingMode, switchingCam]);

  // Live Audio -> Video upgrade during the same active call (no disconnect)
  const switchToVideo = useCallback(async () => {
    const pc = pcRef.current;
    const targetId = peerIdRef.current;
    const activeCallId = callIdRef.current;
    if (!pc || !targetId || !activeCallId || isSwitchingMode || modeRef.current === 'video') return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Camera is not supported in this browser.');
      return;
    }

    setIsSwitchingMode(true);
    setErrorMsg(null);
    try {
      const videoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const videoTrack = videoStream.getVideoTracks()[0];
      if (!videoTrack) throw new Error('No video track acquired');

      let currentStream = localStreamRef.current;
      if (!currentStream) {
        currentStream = new MediaStream();
        localStreamRef.current = currentStream;
      }
      currentStream.getVideoTracks().forEach((t) => {
        currentStream!.removeTrack(t);
        t.stop();
      });
      currentStream.addTrack(videoTrack);

      const existingVideoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (existingVideoSender) {
        await existingVideoSender.replaceTrack(videoTrack);
      } else {
        pc.addTrack(videoTrack, currentStream);
      }

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      setMode('video');
      setCamOff(false);
      setFacingMode('user');
      attachStreams();

      await postSignal({
        toUserId: targetId,
        callId: activeCallId,
        type: 'offer',
        mode: 'video',
        renegotiate: true,
        sdp: { type: offer.type, sdp: offer.sdp },
      });
    } catch (err: any) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      setErrorMsg(
        denied
          ? 'Camera permission denied — continuing in audio mode.'
          : 'Could not enable camera — continuing in audio mode.',
      );
    } finally {
      setIsSwitchingMode(false);
    }
  }, [attachStreams, isSwitchingMode, postSignal]);

  // Live Video -> Audio-only downgrade keeping the same active audio session
  const switchToAudioOnly = useCallback(async () => {
    const pc = pcRef.current;
    const targetId = peerIdRef.current;
    const activeCallId = callIdRef.current;
    if (!pc || !targetId || !activeCallId || isSwitchingMode || modeRef.current === 'audio') return;

    setIsSwitchingMode(true);
    setErrorMsg(null);
    try {
      const videoSenders = pc.getSenders().filter((s) => s.track?.kind === 'video');
      for (const sender of videoSenders) {
        try {
          pc.removeTrack(sender);
        } catch {
          await sender.replaceTrack(null).catch(() => {});
        }
      }
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        localStreamRef.current?.removeTrack(t);
        t.stop();
      });

      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture().catch(() => {});
        }
      } catch {
        // ignore
      }

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      setMode('audio');
      setCamOff(false);

      await postSignal({
        toUserId: targetId,
        callId: activeCallId,
        type: 'offer',
        mode: 'audio',
        renegotiate: true,
        sdp: { type: offer.type, sdp: offer.sdp },
      });
    } catch {
      setErrorMsg('Could not switch back to audio mode.');
    } finally {
      setIsSwitchingMode(false);
    }
  }, [isSwitchingMode, postSignal]);

  const togglePictureInPicture = useCallback(async () => {
    const videoEl = remoteVideoRef.current;
    if (!videoEl || typeof document === 'undefined' || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await videoEl.requestPictureInPicture();
      }
    } catch {
      // fallback to in-app minimize
      setIsMinimized(true);
    }
  }, []);

  const handleSelectAudioOutput = useCallback(async (deviceId: string) => {
    setSelectedAudioOutputId(deviceId);
    setSpeakerMenuOpen(false);
    try {
      const audioEl = remoteAudioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
      const videoEl = remoteVideoRef.current as (HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> }) | null;
      if (audioEl?.setSinkId) await audioEl.setSinkId(deviceId);
      if (videoEl?.setSinkId) await videoEl.setSinkId(deviceId);
    } catch {
      setErrorMsg('Could not switch audio output device.');
    }
  }, []);

  // Enumerate speaker/audio output devices when supported during active calls
  useEffect(() => {
    if (phase !== 'connected' && phase !== 'connecting') return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    const canSetSink = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
    if (!canSetSink) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        setAudioOutputs(devices.filter((d) => d.kind === 'audiooutput'));
      })
      .catch(() => {});
  }, [phase]);

  // Network quality monitor via WebRTC getStats() every 3 seconds
  useEffect(() => {
    if (phase !== 'connected') {
      setNetworkQuality('unknown');
      prevStatsRef.current = null;
      return;
    }
    const timer = setInterval(async () => {
      const pc = pcRef.current;
      if (!pc) return;
      try {
        const stats = await pc.getStats();
        let rttMs: number | null = null;
        let packetsLost = 0;
        let packetsReceived = 0;
        stats.forEach((report) => {
          if (report.type === 'candidate-pair' && (report.state === 'succeeded' || report.nominated)) {
            if (typeof report.currentRoundTripTime === 'number') {
              rttMs = report.currentRoundTripTime * 1000;
            }
          }
          if (report.type === 'inbound-rtp' && (report.kind === 'audio' || report.kind === 'video')) {
            packetsLost += Number(report.packetsLost || 0);
            packetsReceived += Number(report.packetsReceived || 0);
          }
        });
        let lossPct = 0;
        if (prevStatsRef.current) {
          const dLost = Math.max(0, packetsLost - prevStatsRef.current.lost);
          const dRecv = Math.max(0, packetsReceived - prevStatsRef.current.received);
          const total = dLost + dRecv;
          if (total > 0) lossPct = (dLost / total) * 100;
        }
        prevStatsRef.current = { lost: packetsLost, received: packetsReceived };
        if (rttMs === null && packetsReceived === 0) {
          setNetworkQuality('unknown');
        } else if ((rttMs ?? 0) < 180 && lossPct < 2) {
          setNetworkQuality('good');
        } else if ((rttMs ?? 0) < 400 && lossPct < 6) {
          setNetworkQuality('fair');
        } else {
          setNetworkQuality('poor');
        }
      } catch {
        // ignore transient stats error
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [phase]);

  // Sync native Picture-in-Picture events
  useEffect(() => {
    const videoEl = remoteVideoRef.current;
    if (!videoEl) return;
    const onEnter = () => setIsPipActive(true);
    const onLeave = () => setIsPipActive(false);
    videoEl.addEventListener('enterpictureinpicture', onEnter);
    videoEl.addEventListener('leavepictureinpicture', onLeave);
    return () => {
      videoEl.removeEventListener('enterpictureinpicture', onEnter);
      videoEl.removeEventListener('leavepictureinpicture', onLeave);
    };
  }, [mode, phase]);

  const toggleFullscreen = useCallback(async () => {
    const next = !isFullscreen;
    setIsMinimized(false);
    setIsFullscreen(next);
    try {
      if (next && modalRef.current?.requestFullscreen) {
        await modalRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback gracefully to CSS full-viewport modal
    }
  }, [isFullscreen]);

  const handleIncomingSignal = useCallback(
    async (sig: SignalMessage) => {
      if (!sig?.id || seenSignalIdsRef.current.has(sig.id)) return;
      seenSignalIdsRef.current.add(sig.id);
      if (seenSignalIdsRef.current.size > 400) {
        const first = seenSignalIdsRef.current.values().next().value;
        if (first) seenSignalIdsRef.current.delete(first);
      }

      if (sig.type === 'offer') {
        // In-call renegotiation offer (seamless live audio <-> video switching without reconnect)
        if (sig.renegotiate && sig.callId === callIdRef.current && pcRef.current && sig.sdp) {
          try {
            const pc = pcRef.current;
            if (pc.signalingState !== 'stable') {
              const myId = getMyUserId();
              if (myId > sig.fromUserId) {
                await pc.setLocalDescription({ type: 'rollback' });
              } else {
                return;
              }
            }
            if (sig.mode === 'audio') {
              // Peer switched back to audio-only: stop local video tracks cleanly too
              pc.getSenders()
                .filter((s) => s.track?.kind === 'video')
                .forEach((s) => {
                  try {
                    pc.removeTrack(s);
                  } catch {
                    // ignore
                  }
                });
              localStreamRef.current?.getVideoTracks().forEach((t) => {
                localStreamRef.current?.removeTrack(t);
                t.stop();
              });
              setMode('audio');
              setCamOff(false);
            } else if (sig.mode === 'video') {
              setMode('video');
            }
            await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
            await flushPendingIce();
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await postSignal({
              toUserId: sig.fromUserId,
              callId: sig.callId,
              type: 'answer',
              mode: sig.mode || modeRef.current,
              renegotiate: true,
              sdp: { type: answer.type, sdp: answer.sdp },
            });
            attachStreams();
          } catch {
            setErrorMsg('Video switch renegotiation failed — audio remains active.');
          }
          return;
        }

        // Polite-peer glare resolution when both friends call each other simultaneously
        if (phaseRef.current === 'outgoing' && peerIdRef.current === sig.fromUserId) {
          const myId = getMyUserId();
          const iAmPolite = myId > sig.fromUserId;
          if (iAmPolite) {
            logPerf('glare_yield_accept', callPerfStartRef.current);
            cleanupCall();
            pendingOfferRef.current = sig;
            await acceptIncomingCall(sig);
          } else {
            logPerf('glare_keep_offer', callPerfStartRef.current);
          }
          return;
        }

        if (phaseRef.current !== 'idle') {
          void postSignal({
            toUserId: sig.fromUserId,
            callId: sig.callId,
            type: 'reject',
            mode: sig.mode,
          });
          return;
        }

        callPerfStartRef.current = performance.now();
        logPerf('offer_received', callPerfStartRef.current);
        pendingOfferRef.current = sig;
        callIdRef.current = sig.callId;
        setPeerId(sig.fromUserId);
        setPeerName(formatDisplayName(sig.fromName, 'Friend'));
        setPeerAvatarUrl(sig.fromAvatarUrl || null);
        setMode(sig.mode || 'audio');
        setErrorMsg(null);
        setPhase('incoming');
        return;
      }

      if (sig.callId !== callIdRef.current) return;

      if (sig.type === 'answer' && sig.sdp && pcRef.current) {
        if (ringTimeoutRef.current) {
          clearTimeout(ringTimeoutRef.current);
          ringTimeoutRef.current = null;
        }
        try {
          if (pcRef.current.signalingState === 'have-local-offer') {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(sig.sdp));
            await flushPendingIce();
            logPerf('answer_applied', callPerfStartRef.current);
            if (!sig.renegotiate && phaseRef.current !== 'connected') {
              setPhase('connecting');
            }
            attachStreams();
          }
        } catch {
          if (!sig.renegotiate) {
            setErrorMsg('Failed to connect call.');
            cleanupCall();
          }
        }
        return;
      }

      if (sig.type === 'ice') {
        const list = Array.isArray(sig.candidates) && sig.candidates.length > 0
          ? sig.candidates
          : sig.candidate
          ? [sig.candidate]
          : [];
        for (const cand of list) {
          if (pcRef.current?.remoteDescription) {
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(cand));
            } catch {
              // ignore stale candidate
            }
          } else {
            pendingIceRef.current.push(cand);
          }
        }
        return;
      }

      if (sig.type === 'reject') {
        setErrorMsg(`${peerName} declined the call.`);
        cleanupCall();
        return;
      }

      if (sig.type === 'hangup') {
        cleanupCall();
      }
    },
    [acceptIncomingCall, attachStreams, cleanupCall, flushPendingIce, peerName, postSignal],
  );

  useEffect(() => {
    const onStartCall = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          friendId: string;
          friendName: string;
          friendAvatarUrl?: string | null;
          mode: CallMode;
        }>
      ).detail;
      if (detail?.friendId) {
        void startOutgoingCall(
          detail.friendId,
          detail.friendName || 'Friend',
          detail.mode || 'audio',
          detail.friendAvatarUrl || null,
        );
      }
    };
    window.addEventListener('momentum:start-call', onStartCall);
    return () => window.removeEventListener('momentum:start-call', onStartCall);
  }, [startOutgoingCall]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isFullscreen]);

  // Adaptive non-overlapping signal polling + instant Socket.IO listener when supported
  useEffect(() => {
    if (isAuthPage) return;
    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) return;

    let cancelled = false;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const socket = getBattleSocket();
    const onSignal = (sig: SignalMessage) => {
      void handleIncomingSignal(sig);
    };
    if (socket) {
      socket.on('call:signal', onSignal);
    }

    const scheduleNext = () => {
      if (cancelled) return;
      const hidden = document.visibilityState !== 'visible';
      const active = phaseRef.current !== 'idle';
      const delay = active ? 450 : hidden ? 6000 : 1600;
      timer = setTimeout(pollSignals, delay);
    };

    const pollSignals = async () => {
      if (cancelled) return;
      if (!inFlight) {
        inFlight = true;
        try {
          const res = await api.get('/chat/call/signals');
          const list = Array.isArray(res.data?.signals) ? (res.data.signals as SignalMessage[]) : [];
          for (const sig of list) {
            if (!cancelled) await handleIncomingSignal(sig);
          }
        } catch {
          // Silent
        } finally {
          inFlight = false;
        }
      }
      scheduleNext();
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (socket) {
        socket.off('call:signal', onSignal);
      }
    };
  }, [isAuthPage, phase, handleIncomingSignal]);

  const toggleMic = () => {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    const next = !micMuted;
    tracks.forEach((t) => {
      t.enabled = !next;
    });
    setMicMuted(next);
  };

  const toggleCamera = () => {
    const tracks = localStreamRef.current?.getVideoTracks() || [];
    const next = !camOff;
    tracks.forEach((t) => {
      t.enabled = !next;
    });
    setCamOff(next);
  };

  if (isAuthPage || (phase === 'idle' && !errorMsg)) return null;

  const isCallActive =
    phase === 'outgoing' || phase === 'connecting' || phase === 'reconnecting' || phase === 'connected';
  const callStatusLabel =
    phase === 'outgoing'
      ? 'Ringing...'
      : phase === 'connecting'
      ? 'Connecting...'
      : phase === 'reconnecting'
      ? 'Reconnecting...'
      : formatDuration(durationSec);

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <AnimatePresence>
        {errorMsg && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed top-5 right-5 z-[70] max-w-xs rounded-xl border border-[#F29B9B]/40 bg-[#171E2E] p-3.5 shadow-2xl flex items-start gap-2.5 text-xs text-[#F29B9B]"
          >
            <span className="flex-1 leading-relaxed">{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
              aria-label="Dismiss call error"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}

        {phase === 'incoming' && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.97 }}
            className="fixed top-5 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-white/[0.14] bg-[#171E2E] p-4 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <UserAvatar
                name={peerName}
                src={peerAvatarUrl}
                size="md"
                borderTone="border-[#171E2E]"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[#6EE7B7]">
                  Incoming {mode === 'video' ? 'video' : 'audio'} call
                </p>
                <p className="text-sm font-semibold text-[#E2E8F0] truncate">{peerName}</p>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => void acceptIncomingCall()}
                className="flex-1 h-9 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                {mode === 'video' ? <Video className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
                Answer
              </button>
              <button
                type="button"
                onClick={declineIncomingCall}
                className="flex-1 h-9 rounded-xl bg-[#F29B9B]/15 border border-[#F29B9B]/35 hover:bg-[#F29B9B]/25 text-[#F29B9B] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                Decline
              </button>
            </div>
          </motion.div>
        )}

        {/* Minimized Floating Picture-in-Picture Call Dock */}
        {isCallActive && isMinimized && (
          <motion.div
            key="call-mini"
            initial={{ opacity: 0, y: 20, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.94 }}
            className="fixed bottom-5 right-5 z-[60] w-60 rounded-2xl border border-white/[0.16] bg-[#171E2E]/96 backdrop-blur-md overflow-hidden shadow-[0_18px_42px_rgba(4,8,16,0.65)]"
          >
            {mode === 'video' ? (
              <div
                className="relative h-32 bg-[#0F141E] cursor-pointer"
                onClick={() => setIsMinimized(false)}
              >
                <video
                  ref={miniRemoteVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-[#0F141E]/90 to-transparent flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#E2E8F0] truncate">{peerName}</span>
                  <span className={`font-mono shrink-0 ${phase === 'reconnecting' ? 'text-[#E6CFA8]' : 'text-[#A8D8E8]'}`}>
                    {callStatusLabel}
                  </span>
                </div>
              </div>
            ) : (
              <div
                className="px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer"
                onClick={() => setIsMinimized(false)}
              >
                <UserAvatar
                  name={peerName}
                  src={peerAvatarUrl}
                  size="sm"
                  borderTone="border-[#171E2E]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#E2E8F0] truncate">{peerName}</p>
                  <p className={`text-[10px] font-mono ${phase === 'reconnecting' ? 'text-[#E6CFA8]' : 'text-[#A8D8E8]'}`}>
                    {callStatusLabel}
                  </p>
                </div>
              </div>
            )}

            <div className="px-2.5 py-2 border-t border-white/[0.08] bg-[#131A27] flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={toggleMic}
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  micMuted
                    ? 'bg-[#F29B9B]/20 border-[#F29B9B]/40 text-[#F29B9B]'
                    : 'bg-[#202A3D] border-white/[0.10] text-[#E2E8F0]'
                }`}
                aria-label={micMuted ? 'Unmute mic' : 'Mute mic'}
              >
                {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setIsMinimized(false)}
                className="flex-1 h-7 rounded-lg bg-[#202A3D] hover:bg-[#2B3750] text-[#A8D8E8] text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <Maximize2 className="w-3 h-3" /> Expand
              </button>
              <button
                type="button"
                onClick={endCall}
                className="p-1.5 rounded-lg bg-[#F29B9B]/20 hover:bg-[#F29B9B]/35 text-[#F29B9B] cursor-pointer transition-colors"
                aria-label="End call"
              >
                <PhoneOff className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}

        {/* Full / Normal Call Overlay */}
        {isCallActive && !isMinimized && (
          <motion.div
            key="call-full"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            className={`fixed inset-0 z-[60] bg-[#0F141E]/90 backdrop-blur-sm flex items-center justify-center ${
              isFullscreen ? 'p-0' : 'p-3 sm:p-5'
            }`}
          >
            <div
              ref={modalRef}
              className={`bg-[#131A27] border border-white/[0.10] overflow-hidden shadow-2xl flex flex-col ${
                isFullscreen
                  ? 'w-screen h-screen rounded-none max-w-none'
                  : 'w-full max-w-2xl rounded-2xl'
              }`}
            >
              {/* Header */}
              <div className="px-4 sm:px-5 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#131A27]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar
                    name={peerName}
                    src={peerAvatarUrl}
                    size="sm"
                    borderTone="border-[#131A27]"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#E2E8F0] truncate">{peerName}</p>
                    <div className="flex items-center gap-2">
                      <p className={`text-xs font-mono ${phase === 'reconnecting' ? 'text-[#E6CFA8]' : 'text-[#A8D8E8]'}`}>
                        {callStatusLabel}
                      </p>
                      {phase === 'connected' && networkQuality !== 'unknown' && (
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md border ${
                            networkQuality === 'good'
                              ? 'text-[#6EE7B7] border-[#6EE7B7]/30 bg-[#6EE7B7]/10'
                              : networkQuality === 'fair'
                                ? 'text-[#E6CFA8] border-[#E6CFA8]/30 bg-[#E6CFA8]/10'
                                : 'text-[#F29B9B] border-[#F29B9B]/30 bg-[#F29B9B]/10'
                          }`}
                          title={`Connection quality: ${networkQuality}`}
                        >
                          <Signal className="w-3 h-3" />
                          <span className="capitalize">{networkQuality}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {mode === 'video' && typeof document !== 'undefined' && document.pictureInPictureEnabled && (
                    <button
                      type="button"
                      onClick={() => void togglePictureInPicture()}
                      className={`p-2 rounded-lg transition-colors cursor-pointer ${
                        isPipActive
                          ? 'text-[#7C9BFF] bg-[#7C9BFF]/15'
                          : 'text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D]'
                      }`}
                      title="Picture-in-Picture"
                      aria-label="Toggle Picture-in-Picture"
                    >
                      <PictureInPicture2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsMinimized(true)}
                    className="p-2 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D] transition-colors cursor-pointer"
                    title="Minimize call"
                    aria-label="Minimize call"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    className="p-2 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D] transition-colors cursor-pointer"
                    title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  >
                    {isFullscreen ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Media Stage */}
              <div
                className={`relative bg-[#0F141E] flex items-center justify-center overflow-hidden ${
                  isFullscreen ? 'flex-1 min-h-0' : 'h-72 sm:h-[420px]'
                }`}
              >
                {mode === 'video' ? (
                  <>
                    <video
                      ref={remoteVideoRef}
                      autoPlay
                      playsInline
                      className="w-full h-full object-cover"
                    />
                    {phase !== 'connected' && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0F141E]/60 pointer-events-none">
                        <UserAvatar
                          name={peerName}
                          src={peerAvatarUrl}
                          size="xl"
                          borderTone="border-[#0F141E]"
                        />
                        <p className={`text-xs font-mono ${phase === 'reconnecting' ? 'text-[#E6CFA8]' : 'text-[#A8D8E8]'}`}>
                          {callStatusLabel}
                        </p>
                      </div>
                    )}
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className={`absolute bottom-4 right-4 w-28 sm:w-40 aspect-video object-cover rounded-xl border border-white/[0.20] shadow-xl bg-[#171E2E] ${
                        facingMode === 'user' ? '-scale-x-100' : ''
                      }`}
                    />
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-3">
                    <UserAvatar
                      name={peerName}
                      src={peerAvatarUrl}
                      size="xl"
                      borderTone="border-[#0F141E]"
                    />
                    <p className={`text-xs font-mono ${phase === 'reconnecting' ? 'text-[#E6CFA8]' : 'text-[#94A3B8]'}`}>
                      {phase === 'outgoing'
                        ? 'Calling...'
                        : phase === 'connecting'
                        ? 'Connecting audio...'
                        : phase === 'reconnecting'
                        ? 'Reconnecting audio...'
                        : formatDuration(durationSec)}
                    </p>
                  </div>
                )}
              </div>

              {/* Controls Bar */}
              <div className="px-4 sm:px-5 py-4 bg-[#131A27] border-t border-white/[0.08] flex items-center justify-center gap-2.5 sm:gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`w-11 h-11 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                    micMuted
                      ? 'bg-[#F29B9B]/20 border-[#F29B9B]/40 text-[#F29B9B]'
                      : 'bg-[#202A3D] border-white/[0.10] text-[#E2E8F0] hover:bg-[#2B3750]'
                  }`}
                  aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                >
                  {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>

                {mode === 'video' ? (
                  <>
                    <button
                      type="button"
                      onClick={toggleCamera}
                      className={`w-11 h-11 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                        camOff
                          ? 'bg-[#F29B9B]/20 border-[#F29B9B]/40 text-[#F29B9B]'
                          : 'bg-[#202A3D] border-white/[0.10] text-[#E2E8F0] hover:bg-[#2B3750]'
                      }`}
                      aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
                    >
                      {camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      disabled={switchingCam || camOff}
                      onClick={() => void handleFlipCamera()}
                      className="w-11 h-11 rounded-full flex items-center justify-center border bg-[#202A3D] border-white/[0.10] text-[#A8D8E8] hover:bg-[#2B3750] disabled:opacity-40 transition-colors cursor-pointer"
                      title={facingMode === 'user' ? 'Switch to rear camera' : 'Switch to front camera'}
                      aria-label="Flip camera"
                    >
                      <SwitchCamera className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={isSwitchingMode}
                      onClick={() => void switchToAudioOnly()}
                      className="px-3 h-11 rounded-full flex items-center justify-center gap-1.5 border bg-[#202A3D] border-white/[0.10] text-[11px] font-semibold text-[#A8D8E8] hover:bg-[#2B3750] disabled:opacity-40 transition-colors cursor-pointer"
                      title="Switch to audio only without disconnecting"
                      aria-label="Switch to audio only"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Audio</span>
                    </button>
                  </>
                ) : (
                  phase === 'connected' && (
                    <button
                      type="button"
                      disabled={isSwitchingMode}
                      onClick={() => void switchToVideo()}
                      className="px-3.5 h-11 rounded-full flex items-center justify-center gap-1.5 border bg-[#7C9BFF]/15 border-[#7C9BFF]/35 text-[11px] font-semibold text-[#7C9BFF] hover:bg-[#7C9BFF]/25 disabled:opacity-40 transition-colors cursor-pointer"
                      title="Switch to video call without disconnecting"
                      aria-label="Switch to video call"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>{isSwitchingMode ? 'Switching...' : 'Video'}</span>
                    </button>
                  )
                )}

                {audioOutputs.length > 1 && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSpeakerMenuOpen((v) => !v)}
                      className="w-11 h-11 rounded-full flex items-center justify-center border bg-[#202A3D] border-white/[0.10] text-[#E2E8F0] hover:bg-[#2B3750] transition-colors cursor-pointer"
                      title="Audio output device"
                      aria-label="Select audio output"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                    {speakerMenuOpen && (
                      <div className="absolute bottom-full mb-2 right-0 w-56 rounded-xl border border-white/[0.12] bg-[#171E2E] p-1.5 shadow-2xl z-20 space-y-0.5">
                        {audioOutputs.map((dev, i) => (
                          <button
                            key={dev.deviceId || i}
                            type="button"
                            onClick={() => void handleSelectAudioOutput(dev.deviceId)}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] truncate transition-colors cursor-pointer ${
                              selectedAudioOutputId === dev.deviceId
                                ? 'bg-[#7C9BFF]/20 text-[#7C9BFF] font-semibold'
                                : 'text-[#E2E8F0] hover:bg-[#202A3D]'
                            }`}
                          >
                            {dev.label || `Speaker ${i + 1}`}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={endCall}
                  className="px-5 h-11 rounded-full bg-[#F29B9B] hover:bg-[#F0AAAA] text-[#0F141E] text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
                  aria-label="End call"
                >
                  <PhoneOff className="w-4 h-4" />
                  End
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
