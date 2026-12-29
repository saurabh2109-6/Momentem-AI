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
  SwitchCamera,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { api } from '@/utils/api';
import { getBattleSocket } from '@/utils/socket';
import {
  requestNotificationPermission,
  showBrowserNotification,
  startIncomingBell,
  startOutgoingRingtone,
  unlockAudio,
} from '@/utils/sounds';

type CallMode = 'audio' | 'video';
type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'connected';

interface SignalMessage {
  id: string;
  callId: string;
  fromUserId: string;
  fromName: string;
  toUserId: string;
  type: 'offer' | 'answer' | 'ice' | 'reject' | 'hangup';
  mode: CallMode;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ],
};

const PUBLIC_PATHS = new Set(['/', '/auth', '/login', '/signup', '/forgot-password']);

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ChatCallOverlay() {
  const pathname = usePathname();
  const isAuthPage = PUBLIC_PATHS.has(pathname);

  const [phase, setPhase] = useState<CallPhase>('idle');
  const [mode, setMode] = useState<CallMode>('audio');
  const [peerId, setPeerId] = useState<string | null>(null);
  const [peerName, setPeerName] = useState<string>('Friend');
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [switchingCam, setSwitchingCam] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  phaseRef.current = phase;
  modeRef.current = mode;
  peerIdRef.current = peerId;

  // Real-time outgoing ringback tone & incoming harmonic bell + browser notification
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

  const cleanupCall = useCallback(() => {
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      // ignore
    }

    try {
      pcRef.current?.close();
    } catch {
      // ignore
    }
    pcRef.current = null;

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
    setMicMuted(false);
    setCamOff(false);
    setFacingMode('user');
    setSwitchingCam(false);
    setIsFullscreen(false);
    setIsMinimized(false);
    setDurationSec(0);
  }, []);

  const postSignal = useCallback(
    async (payload: {
      toUserId: string;
      callId: string;
      type: 'offer' | 'answer' | 'ice' | 'reject' | 'hangup';
      mode: CallMode;
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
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

  const attachStreams = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      localVideoRef.current.play().catch(() => {});
    }
    if (remoteStreamRef.current) {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
        remoteVideoRef.current.play().catch(() => {});
      }
      if (miniRemoteVideoRef.current) {
        miniRemoteVideoRef.current.srcObject = remoteStreamRef.current;
        miniRemoteVideoRef.current.play().catch(() => {});
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStreamRef.current;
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

  const createPeerConnection = useCallback(
    (targetUserId: string, activeCallId: string, activeMode: CallMode) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      pc.ontrack = (evt) => {
        evt.streams[0]?.getTracks().forEach((track) => {
          remoteStream.addTrack(track);
        });
        attachStreams();
      };

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          void postSignal({
            toUserId: targetUserId,
            callId: activeCallId,
            type: 'ice',
            mode: activeMode,
            candidate: evt.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setPhase('connected');
          attachStreams();
        } else if (pc.connectionState === 'connecting') {
          if (phaseRef.current === 'outgoing') setPhase('connecting');
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (phaseRef.current !== 'idle') {
            setErrorMsg('Call connection lost (network/firewall may block peer-to-peer).');
            cleanupCall();
          }
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [attachStreams, cleanupCall, postSignal],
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

  const startOutgoingCall = useCallback(
    async (friendId: string, friendName: string, callMode: CallMode) => {
      if (phaseRef.current !== 'idle') return;
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setErrorMsg('Audio/video calling is not supported in this browser.');
        return;
      }

      setErrorMsg(null);
      setMode(callMode);
      setPeerId(friendId);
      setPeerName(friendName || 'Friend');
      setFacingMode('user');
      setIsMinimized(false);
      setIsFullscreen(false);
      setPhase('outgoing');

      const newCallId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      callIdRef.current = newCallId;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callMode === 'video' ? { facingMode: 'user' } : false,
        });
        localStreamRef.current = stream;

        const pc = createPeerConnection(friendId, newCallId, callMode);
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        attachStreams();

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        await postSignal({
          toUserId: friendId,
          callId: newCallId,
          type: 'offer',
          mode: callMode,
          sdp: { type: offer.type, sdp: offer.sdp },
        });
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
    [attachStreams, cleanupCall, createPeerConnection, postSignal],
  );

  const acceptIncomingCall = useCallback(async () => {
    const offerSig = pendingOfferRef.current;
    if (!offerSig?.sdp) return;

    setErrorMsg(null);
    callIdRef.current = offerSig.callId;
    setMode(offerSig.mode);
    setPeerId(offerSig.fromUserId);
    setPeerName(offerSig.fromName || 'Friend');
    setFacingMode('user');
    setIsMinimized(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: offerSig.mode === 'video' ? { facingMode: 'user' } : false,
      });
      localStreamRef.current = stream;

      const pc = createPeerConnection(offerSig.fromUserId, offerSig.callId, offerSig.mode);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      await pc.setRemoteDescription(new RTCSessionDescription(offerSig.sdp));
      await flushPendingIce();

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      setPhase('connecting');
      attachStreams();

      await postSignal({
        toUserId: offerSig.fromUserId,
        callId: offerSig.callId,
        type: 'answer',
        mode: offerSig.mode,
        sdp: { type: answer.type, sdp: answer.sdp },
      });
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
  }, [attachStreams, cleanupCall, createPeerConnection, flushPendingIce, postSignal]);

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

      if (sig.type === 'offer') {
        if (phaseRef.current !== 'idle') {
          void postSignal({
            toUserId: sig.fromUserId,
            callId: sig.callId,
            type: 'reject',
            mode: sig.mode,
          });
          return;
        }
        pendingOfferRef.current = sig;
        callIdRef.current = sig.callId;
        setPeerId(sig.fromUserId);
        setPeerName(sig.fromName || 'Friend');
        setMode(sig.mode || 'audio');
        setErrorMsg(null);
        setPhase('incoming');
        return;
      }

      if (sig.callId !== callIdRef.current) return;

      if (sig.type === 'answer' && sig.sdp && pcRef.current) {
        try {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          await flushPendingIce();
          setPhase('connecting');
          attachStreams();
        } catch {
          setErrorMsg('Failed to connect call.');
          cleanupCall();
        }
        return;
      }

      if (sig.type === 'ice' && sig.candidate) {
        if (pcRef.current?.remoteDescription) {
          try {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(sig.candidate));
          } catch {
            // ignore
          }
        } else {
          pendingIceRef.current.push(sig.candidate);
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
    [attachStreams, cleanupCall, flushPendingIce, peerName, postSignal],
  );

  useEffect(() => {
    const onStartCall = (ev: Event) => {
      const detail = (ev as CustomEvent<{ friendId: string; friendName: string; mode: CallMode }>)
        .detail;
      if (detail?.friendId) {
        void startOutgoingCall(detail.friendId, detail.friendName || 'Friend', detail.mode || 'audio');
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

  useEffect(() => {
    if (isAuthPage) return;
    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) return;

    let cancelled = false;
    const socket = getBattleSocket();
    const onSignal = (sig: SignalMessage) => {
      void handleIncomingSignal(sig);
    };
    if (socket) {
      socket.on('call:signal', onSignal);
    }

    const pollSignals = async () => {
      if (cancelled) return;
      try {
        const res = await api.get('/chat/call/signals');
        const list = Array.isArray(res.data?.signals) ? (res.data.signals as SignalMessage[]) : [];
        for (const sig of list) {
          if (!cancelled) await handleIncomingSignal(sig);
        }
      } catch {
        // Silent
      }
    };

    const intervalMs = phase === 'idle' ? 2500 : 750;
    const timer = setInterval(pollSignals, intervalMs);

    return () => {
      cancelled = true;
      clearInterval(timer);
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

  const isCallActive = phase === 'outgoing' || phase === 'connecting' || phase === 'connected';
  const callStatusLabel =
    phase === 'outgoing'
      ? 'Ringing...'
      : phase === 'connecting'
      ? 'Connecting...'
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
            <span className="flex-1">{errorMsg}</span>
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
            className="fixed top-5 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-[#FFFFFF]/15 bg-[#171E2E] p-4 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-[#202A3D] border border-[#7C9BFF]/35 flex items-center justify-center text-[#7C9BFF] font-semibold text-base shrink-0">
                {peerName.charAt(0).toUpperCase()}
              </div>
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
                onClick={acceptIncomingCall}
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
            className="fixed bottom-5 right-5 z-[60] w-60 rounded-2xl border border-[#FFFFFF]/18 bg-[#171E2E]/96 backdrop-blur-md overflow-hidden shadow-[0_18px_42px_rgba(4,8,16,0.65)]"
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
                  <span className="font-mono text-[#7C9BFF] shrink-0">{callStatusLabel}</span>
                </div>
              </div>
            ) : (
              <div
                className="px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer"
                onClick={() => setIsMinimized(false)}
              >
                <div className="w-8 h-8 rounded-full bg-[#202A3D] border border-[#7C9BFF]/35 flex items-center justify-center text-xs font-semibold text-[#7C9BFF] shrink-0">
                  {peerName.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#E2E8F0] truncate">{peerName}</p>
                  <p className="text-[10px] font-mono text-[#7C9BFF]">{callStatusLabel}</p>
                </div>
              </div>
            )}

            <div className="px-2.5 py-2 border-t border-[#FFFFFF]/10 bg-[#131A27] flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={toggleMic}
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  micMuted
                    ? 'bg-[#F29B9B]/20 border-[#F29B9B]/40 text-[#F29B9B]'
                    : 'bg-[#202A3D] border-[#FFFFFF]/12 text-[#E2E8F0]'
                }`}
                aria-label={micMuted ? 'Unmute mic' : 'Mute mic'}
              >
                {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setIsMinimized(false)}
                className="flex-1 h-7 rounded-lg bg-[#202A3D] hover:bg-[#2F424E] text-[#93AEFF] text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" /> Expand
              </button>
              <button
                type="button"
                onClick={endCall}
                className="p-1.5 rounded-lg bg-[#F29B9B]/20 hover:bg-[#F29B9B]/35 text-[#F29B9B] cursor-pointer"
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
            className={`fixed inset-0 z-[60] bg-[#0B1218]/90 backdrop-blur-sm flex items-center justify-center ${
              isFullscreen ? 'p-0' : 'p-3 sm:p-5'
            }`}
          >
            <div
              ref={modalRef}
              className={`bg-[#131A27] border border-[#FFFFFF]/12 overflow-hidden shadow-2xl flex flex-col ${
                isFullscreen
                  ? 'w-screen h-screen rounded-none max-w-none'
                  : 'w-full max-w-2xl rounded-2xl'
              }`}
            >
              {/* Header */}
              <div className="px-4 sm:px-5 py-3 border-b border-[#FFFFFF]/10 flex items-center justify-between gap-2 bg-[#131A27]">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#E2E8F0] truncate">{peerName}</p>
                  <p className="text-xs font-mono text-[#7C9BFF]">{callStatusLabel}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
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
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className={`absolute bottom-4 right-4 w-28 sm:w-40 aspect-video object-cover rounded-xl border border-[#FFFFFF]/25 shadow-xl bg-[#171E2E] ${
                        facingMode === 'user' ? '-scale-x-100' : ''
                      }`}
                    />
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-3">
                    <div className="w-24 h-24 rounded-full bg-[#171E2E] border border-[#7C9BFF]/30 flex items-center justify-center text-3xl font-semibold text-[#7C9BFF]">
                      {peerName.charAt(0).toUpperCase()}
                    </div>
                    <p className="text-xs font-mono text-[#94A3B8]">
                      {phase === 'outgoing'
                        ? 'Calling...'
                        : phase === 'connecting'
                        ? 'Connecting audio...'
                        : formatDuration(durationSec)}
                    </p>
                  </div>
                )}
              </div>

              {/* Controls Bar */}
              <div className="px-4 sm:px-5 py-4 bg-[#131A27] border-t border-[#FFFFFF]/10 flex items-center justify-center gap-2.5 sm:gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`w-11 h-11 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                    micMuted
                      ? 'bg-[#F29B9B]/20 border-[#F29B9B]/40 text-[#F29B9B]'
                      : 'bg-[#202A3D] border-[#FFFFFF]/12 text-[#E2E8F0] hover:bg-[#2F424E]'
                  }`}
                  aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                >
                  {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>

                {mode === 'video' && (
                  <>
                    <button
                      type="button"
                      onClick={toggleCamera}
                      className={`w-11 h-11 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                        camOff
                          ? 'bg-[#F29B9B]/20 border-[#F29B9B]/40 text-[#F29B9B]'
                          : 'bg-[#202A3D] border-[#FFFFFF]/12 text-[#E2E8F0] hover:bg-[#2F424E]'
                      }`}
                      aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
                    >
                      {camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      disabled={switchingCam || camOff}
                      onClick={() => void handleFlipCamera()}
                      className="w-11 h-11 rounded-full flex items-center justify-center border bg-[#202A3D] border-[#FFFFFF]/12 text-[#93AEFF] hover:bg-[#2F424E] disabled:opacity-40 transition-colors cursor-pointer"
                      title={facingMode === 'user' ? 'Switch to rear camera' : 'Switch to front camera'}
                      aria-label="Flip camera"
                    >
                      <SwitchCamera className="w-4 h-4" />
                    </button>
                  </>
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
