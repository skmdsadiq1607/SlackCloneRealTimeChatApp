import React, { useEffect, useRef, useState } from 'react';
import { socket } from '../../hooks/useSocket';
import { useAuthStore } from '../../store/authSlice';

const peerConfig = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
};

function CallIcon({ name }) {
  const icons = {
    mic: <><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" /><path d="M5 10v2a7 7 0 0 0 14 0v-2" /><path d="M12 19v3" /></>,
    micOff: <><path d="M3 3l18 18" /><path d="M9 9v3a3 3 0 0 0 4.6 2.5" /><path d="M15 9.4V6a3 3 0 0 0-5.1-2.1" /><path d="M5 10v2a7 7 0 0 0 9.7 6.4" /><path d="M19 10v2c0 1-.2 1.9-.6 2.7" /><path d="M12 19v3" /></>,
    camera: <><path d="M4 7h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" /><path d="M16 10l5-3v10l-5-3" /></>,
    cameraOff: <><path d="M3 3l18 18" /><path d="M10.5 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 1.2-.4" /><path d="M16 10l5-3v8" /></>,
    rotate: <><path d="M21 12a9 9 0 0 0-15.3-6.4L3 8" /><path d="M3 3v5h5" /><path d="M3 12a9 9 0 0 0 15.3 6.4L21 16" /><path d="M16 16h5v5" /></>,
    volume: <><path d="M4 10v4h4l5 4V6l-5 4H4Z" /><path d="M16 9a4 4 0 0 1 0 6" /><path d="M19 6a8 8 0 0 1 0 12" /></>,
    volumeOff: <><path d="M4 10v4h4l5 4V6l-5 4H4Z" /><path d="M18 9l4 4" /><path d="M22 9l-4 4" /></>,
    expand: <><path d="M8 3H3v5" /><path d="M3 3l7 7" /><path d="M16 3h5v5" /><path d="M21 3l-7 7" /><path d="M8 21H3v-5" /><path d="M3 21l7-7" /><path d="M16 21h5v-5" /><path d="M21 21l-7-7" /></>,
    minimize: <><path d="M10 3v7H3" /><path d="M3 10l7-7" /><path d="M14 3v7h7" /><path d="M21 10l-7-7" /><path d="M10 21v-7H3" /><path d="M3 14l7 7" /><path d="M14 21v-7h7" /><path d="M21 14l-7 7" /></>
  };

  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{icons[name]}</svg>;
}

export default function CallPanel({ channelId }) {
  const { user } = useAuthStore();
  const [incomingCall, setIncomingCall] = useState(null);
  const [status, setStatus] = useState('idle');
  const [callType, setCallType] = useState('audio');
  const [remotePeerId, setRemotePeerId] = useState(null);
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState('user');
  const [isExpanded, setIsExpanded] = useState(false);
  const [primaryVideo, setPrimaryVideo] = useState('remote');
  const [error, setError] = useState('');

  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(new MediaStream());
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);

  const attachLocalStream = (stream) => {
    localStreamRef.current = stream;
    if (localVideoRef.current && localVideoRef.current.srcObject !== stream) {
      localVideoRef.current.srcObject = stream;
      localVideoRef.current.play?.().catch(() => {});
    }
  };

  const attachRemoteStream = () => {
    if (remoteVideoRef.current && remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      remoteVideoRef.current.play?.().catch(() => {});
    }
  };

  const stopLocalStream = () => {
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    localStreamRef.current = null;
  };

  const resetCall = ({ preserveError = false } = {}) => {
    peerRef.current?.close();
    peerRef.current = null;
    stopLocalStream();
    remoteStreamRef.current = new MediaStream();
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setIncomingCall(null);
    setStatus('idle');
    setRemotePeerId(null);
    setMicEnabled(true);
    setCameraEnabled(true);
    setSpeakerEnabled(true);
    setIsExpanded(false);
    setPrimaryVideo('remote');
    if (!preserveError) {
      setError('');
    }
  };

  const getMedia = async (type) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Calling is not supported in this browser');
    }

    return navigator.mediaDevices.getUserMedia({
      audio: true,
      video: type === 'video' ? { facingMode } : false
    });
  };

  const toggleMic = () => {
    const audioTracks = localStreamRef.current?.getAudioTracks() || [];
    const nextEnabled = !micEnabled;
    audioTracks.forEach(track => {
      track.enabled = nextEnabled;
    });
    setMicEnabled(nextEnabled);
  };

  const toggleCamera = () => {
    const videoTracks = localStreamRef.current?.getVideoTracks() || [];
    const nextEnabled = !cameraEnabled;
    videoTracks.forEach(track => {
      track.enabled = nextEnabled;
    });
    setCameraEnabled(nextEnabled);
  };

  const toggleSpeaker = () => {
    const nextEnabled = !speakerEnabled;
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = !nextEnabled;
    }
    setSpeakerEnabled(nextEnabled);
  };

  const switchCamera = async () => {
    if (callType !== 'video') return;

    try {
      const nextFacingMode = facingMode === 'user' ? 'environment' : 'user';
      const nextStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: nextFacingMode }
      });
      const nextVideoTrack = nextStream.getVideoTracks()[0];
      const oldVideoTrack = localStreamRef.current?.getVideoTracks()[0];
      const sender = peerRef.current
        ?.getSenders()
        .find(item => item.track?.kind === 'video');

      if (sender && nextVideoTrack) {
        await sender.replaceTrack(nextVideoTrack);
      }

      if (localStreamRef.current && nextVideoTrack) {
        if (oldVideoTrack) {
          localStreamRef.current.removeTrack(oldVideoTrack);
          oldVideoTrack.stop();
        }
        localStreamRef.current.addTrack(nextVideoTrack);
        attachLocalStream(localStreamRef.current);
      }

      setFacingMode(nextFacingMode);
      setCameraEnabled(nextVideoTrack?.enabled ?? true);
    } catch (err) {
      setError('Could not switch camera');
    }
  };

  const createPeer = (peerId) => {
    const peer = new RTCPeerConnection(peerConfig);
    peerRef.current = peer;

    localStreamRef.current?.getTracks().forEach(track => {
      peer.addTrack(track, localStreamRef.current);
    });

    peer.ontrack = (event) => {
      event.streams[0].getTracks().forEach(track => {
        const alreadyAdded = remoteStreamRef.current
          .getTracks()
          .some(existingTrack => existingTrack.id === track.id);

        if (!alreadyAdded) {
          remoteStreamRef.current.addTrack(track);
        }
      });
      attachRemoteStream();
    };

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('call:ice-candidate', {
          to: peerId,
          candidate: event.candidate
        });
      }
    };

    peer.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(peer.connectionState)) {
        resetCall();
      }
    };

    return peer;
  };

  const startCall = async (type) => {
    if (!channelId || status !== 'idle') return;

    try {
      setError('');
      setCallType(type);
      const stream = await getMedia(type);
      attachLocalStream(stream);
      setMicEnabled(true);
      setCameraEnabled(type === 'video');
      setStatus('calling');

      socket.emit('call:request', {
        channelId,
        type,
        caller: user?.username || 'Someone'
      });
    } catch (err) {
      setError(err.message || 'Could not start call');
      resetCall({ preserveError: true });
    }
  };

  const acceptCall = async () => {
    if (!incomingCall) return;

    try {
      setError('');
      setCallType(incomingCall.type);
      const stream = await getMedia(incomingCall.type);
      attachLocalStream(stream);
      setMicEnabled(true);
      setCameraEnabled(incomingCall.type === 'video');
      setRemotePeerId(incomingCall.from);
      setStatus('active');

      socket.emit('call:accept', {
        to: incomingCall.from,
        channelId
      });
      setIncomingCall(null);
    } catch (err) {
      setError(err.message || 'Could not accept call');
      socket.emit('call:reject', { to: incomingCall.from });
      resetCall({ preserveError: true });
    }
  };

  const rejectCall = () => {
    if (incomingCall?.from) {
      socket.emit('call:reject', { to: incomingCall.from });
    }
    setIncomingCall(null);
  };

  const endCall = () => {
    if (remotePeerId) {
      socket.emit('call:end', { to: remotePeerId });
    }
    resetCall();
  };

  useEffect(() => {
    const handleIncoming = (call) => {
      if (call.channelId !== channelId || status !== 'idle') return;
      setIncomingCall(call);
      setCallType(call.type);
    };

    const handleAccepted = async ({ from }) => {
      if (status !== 'calling') return;

      setRemotePeerId(from);
      setStatus('active');
      const peer = createPeer(from);
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      socket.emit('call:offer', { to: from, offer });
    };

    const handleOffer = async ({ from, offer }) => {
      setRemotePeerId(from);
      const peer = createPeer(from);
      await peer.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      socket.emit('call:answer', { to: from, answer });
      setStatus('active');
    };

    const handleAnswer = async ({ answer }) => {
      if (!peerRef.current) return;
      await peerRef.current.setRemoteDescription(new RTCSessionDescription(answer));
    };

    const handleIceCandidate = async ({ candidate }) => {
      if (!peerRef.current || !candidate) return;
      await peerRef.current.addIceCandidate(new RTCIceCandidate(candidate));
    };

    const handleCallEnd = () => {
      resetCall();
    };

    const handleRejected = () => {
      resetCall();
      setError('Call declined');
    };

    socket.on('call:incoming', handleIncoming);
    socket.on('call:accepted', handleAccepted);
    socket.on('call:offer', handleOffer);
    socket.on('call:answer', handleAnswer);
    socket.on('call:ice-candidate', handleIceCandidate);
    socket.on('call:ended', handleCallEnd);
    socket.on('call:rejected', handleRejected);

    return () => {
      socket.off('call:incoming', handleIncoming);
      socket.off('call:accepted', handleAccepted);
      socket.off('call:offer', handleOffer);
      socket.off('call:answer', handleAnswer);
      socket.off('call:ice-candidate', handleIceCandidate);
      socket.off('call:ended', handleCallEnd);
      socket.off('call:rejected', handleRejected);
    };
  }, [channelId, incomingCall, status]);

  useEffect(() => {
    if (status !== 'idle') {
      attachLocalStream(localStreamRef.current);
      attachRemoteStream();
    }
  }, [status, callType]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = !speakerEnabled;
    }
  }, [speakerEnabled, status]);

  useEffect(() => resetCall, [channelId]);

  return (
    <div className="call-panel">
      <div className="call-actions">
        <button disabled={!channelId || status !== 'idle'} onClick={() => startCall('audio')}>
          Audio Call
        </button>
        <button disabled={!channelId || status !== 'idle'} onClick={() => startCall('video')}>
          Video Call
        </button>
        {status !== 'idle' && (
          <button className="end-call-btn" onClick={endCall}>
            End
          </button>
        )}
      </div>

      {incomingCall && (
        <div className="incoming-call">
          <span>{incomingCall.caller} is calling</span>
          <button onClick={acceptCall}>Accept</button>
          <button onClick={rejectCall}>Decline</button>
        </div>
      )}

      {status !== 'idle' && (
        <div className={[
          'call-stage',
          callType === 'video' ? 'video' : 'audio',
          isExpanded ? 'expanded' : ''
        ].filter(Boolean).join(' ')}>
          <div className="call-status">
            {status === 'calling' ? 'Calling...' : `${callType} call active`}
          </div>
          <div className="call-video-grid">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className={primaryVideo === 'remote' ? 'remote-video primary' : 'local-video secondary'}
              onClick={() => setPrimaryVideo('remote')}
            />
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className={primaryVideo === 'local' ? 'remote-video primary' : 'local-video secondary'}
              onClick={() => setPrimaryVideo('local')}
            />
          </div>
          <div className="call-controls">
            <button type="button" onClick={toggleMic} title={micEnabled ? 'Mute microphone' : 'Unmute microphone'} aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}>
              <CallIcon name={micEnabled ? 'mic' : 'micOff'} />
            </button>
            {callType === 'video' && (
              <>
                <button type="button" onClick={toggleCamera} title={cameraEnabled ? 'Disable camera' : 'Enable camera'} aria-label={cameraEnabled ? 'Disable camera' : 'Enable camera'}>
                  <CallIcon name={cameraEnabled ? 'camera' : 'cameraOff'} />
                </button>
                <button type="button" onClick={switchCamera} title="Turn camera" aria-label="Turn camera">
                  <CallIcon name="rotate" />
                </button>
              </>
            )}
            <button type="button" onClick={toggleSpeaker} title={speakerEnabled ? 'Speaker off' : 'Speaker on'} aria-label={speakerEnabled ? 'Speaker off' : 'Speaker on'}>
              <CallIcon name={speakerEnabled ? 'volume' : 'volumeOff'} />
            </button>
            <button type="button" onClick={() => setIsExpanded(value => !value)} title={isExpanded ? 'Minimize call' : 'Large screen'} aria-label={isExpanded ? 'Minimize call' : 'Large screen'}>
              <CallIcon name={isExpanded ? 'minimize' : 'expand'} />
            </button>
          </div>
        </div>
      )}

      {error && <div className="call-error">{error}</div>}
    </div>
  );
}
