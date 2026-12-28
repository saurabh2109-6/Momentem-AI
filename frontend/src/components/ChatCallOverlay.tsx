'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { api } from '@/utils/api';
import { getBattleSocket } from '@/utils/socket';

type CallMode = 'audio' | 'video';
type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connected';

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
  const [durationSec, setDurationSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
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

  const cleanupCall = useCallback(() => {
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
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

    setPhase('idle');
    setPeerId(null);
    setMicMuted(false);
    setCamOff(false);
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
    }
    if (remoteStreamRef.current) {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStreamRef.current;
      }
    }
  }, []);

  useEffect(() => {
    attachStreams();
  }, [phase, mode, attachStreams]);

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
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (phaseRef.current !== 'idle') {
            setErrorMsg('Call disconnected.');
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
      setPhase('outgoing');

      const newCallId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      callIdRef.current = newCallId;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callMode === 'video',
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
          sdp: offer,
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

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: offerSig.mode === 'video',
      });
      localStreamRef.current = stream;

      const pc = createPeerConnection(offerSig.fromUserId, offerSig.callId, offerSig.mode);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      await pc.setRemoteDescription(new RTCSessionDescription(offerSig.sdp));
      await flushPendingIce();

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      setPhase('connected');
      attachStreams();

      await postSignal({
        toUserId: offerSig.fromUserId,
        callId: offerSig.callId,
        type: 'answer',
        mode: offerSig.mode,
        sdp: answer,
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
          setPhase('connected');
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

  // Listen for Start Call events dispatched from Encrypted Chat header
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

  // Real-time Socket.IO listener + lightweight signaling queue poll (serverless-safe!)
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

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <AnimatePresence>
        {errorMsg && phase === 'idle' && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed top-5 right-5 z-[60] max-w-xs rounded-2xl border border-rose-400/40 bg-[#0b1024]/98 p-3.5 shadow-2xl flex items-start gap-2.5 text-xs text-rose-200"
          >
            <span className="flex-1">{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Dismiss call error"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}

        {phase === 'incoming' && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.96 }}
            className="fixed top-5 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-emerald-400/45 bg-[#090e22]/98 p-5 shadow-2xl shadow-emerald-950/60"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-400 flex items-center justify-center text-white font-black text-lg animate-pulse shrink-0">
                {peerName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  Incoming {mode === 'video' ? 'Video' : 'Audio'} Call
                </p>
                <p className="text-base font-extrabold text-white truncate">{peerName}</p>
              </div>
            </div>
            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                onClick={acceptIncomingCall}
                className="flex-1 h-10 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95 cursor-pointer"
              >
                {mode === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                Answer
              </button>
              <button
                type="button"
                onClick={declineIncomingCall}
                className="flex-1 h-10 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-rose-500/30 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                Decline
              </button>
            </div>
          </motion.div>
        )}

        {(phase === 'outgoing' || phase === 'connected') && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-2xl rounded-3xl border border-white/15 bg-[#070b1a] overflow-hidden shadow-2xl flex flex-col">
              {/* Top Bar */}
              <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
                <div>
                  <p className="text-sm font-extrabold text-white">{peerName}</p>
                  <p className="text-[11px] text-emerald-300 font-semibold">
                    {phase === 'outgoing'
                      ? `Calling (${mode === 'video' ? 'Video' : 'Audio'})...`
                      : `Connected · ${formatDuration(durationSec)}`}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[10px] font-bold text-slate-300 uppercase">
                  P2P Encrypted
                </span>
              </div>

              {/* Media Stage */}
              <div className="relative h-72 sm:h-96 bg-[#030612] flex items-center justify-center overflow-hidden">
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
                      className="absolute bottom-4 right-4 w-28 sm:w-36 aspect-video object-cover rounded-2xl border border-white/20 shadow-xl -scale-x-100 bg-[#0b1024]"
                    />
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-4">
                    <div
                      className={`w-24 h-24 rounded-full bg-gradient-to-br from-indigo-500 via-purple-500 to-sky-400 flex items-center justify-center text-3xl font-black text-white shadow-2xl shadow-indigo-500/30 ${
                        phase === 'outgoing' ? 'animate-pulse' : ''
                      }`}
                    >
                      {peerName.charAt(0).toUpperCase()}
                    </div>
                    <p className="text-sm font-semibold text-slate-300">
                      {phase === 'outgoing' ? 'Ringing...' : formatDuration(durationSec)}
                    </p>
                  </div>
                )}
              </div>

              {/* Call Controls */}
              <div className="px-5 py-4 bg-[#050816] border-t border-white/[0.08] flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center border transition-colors cursor-pointer ${
                    micMuted
                      ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                      : 'bg-white/[0.06] border-white/10 text-white hover:bg-white/[0.12]'
                  }`}
                  aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                >
                  {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                {mode === 'video' && (
                  <button
                    type="button"
                    onClick={toggleCamera}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center border transition-colors cursor-pointer ${
                      camOff
                        ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                        : 'bg-white/[0.06] border-white/10 text-white hover:bg-white/[0.12]'
                    }`}
                    aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
                  >
                    {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                  </button>
                )}

                <button
                  type="button"
                  onClick={endCall}
                  className="px-6 h-12 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-extrabold flex items-center gap-2 transition-colors cursor-pointer"
                  aria-label="End call"
                >
                  <PhoneOff className="w-4 h-4" />
                  End Call
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
