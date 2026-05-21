import React, { useEffect, useRef, useState } from 'react';
import { socket } from '../../hooks/useSocket';
import { useAuthStore } from '../../store/authSlice';

const peerConfig = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
};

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
            <video ref={remoteVideoRef} autoPlay playsInline className="remote-video" />
            <video ref={localVideoRef} autoPlay playsInline muted className="local-video" />
          </div>
          <div className="call-controls">
            <button type="button" onClick={toggleMic} title={micEnabled ? 'Mute microphone' : 'Unmute microphone'} aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}>
              {micEnabled ? '🎙' : '🔇'}
            </button>
            {callType === 'video' && (
              <>
                <button type="button" onClick={toggleCamera} title={cameraEnabled ? 'Disable camera' : 'Enable camera'} aria-label={cameraEnabled ? 'Disable camera' : 'Enable camera'}>
                  {cameraEnabled ? '📷' : '🚫'}
                </button>
                <button type="button" onClick={switchCamera} title="Turn camera" aria-label="Turn camera">
                  🔄
                </button>
              </>
            )}
            <button type="button" onClick={toggleSpeaker} title={speakerEnabled ? 'Speaker off' : 'Speaker on'} aria-label={speakerEnabled ? 'Speaker off' : 'Speaker on'}>
              {speakerEnabled ? '🔊' : '🔈'}
            </button>
            <button type="button" onClick={() => setIsExpanded(value => !value)} title={isExpanded ? 'Minimize call' : 'Large screen'} aria-label={isExpanded ? 'Minimize call' : 'Large screen'}>
              {isExpanded ? '🗕' : '⛶'}
            </button>
          </div>
        </div>
      )}

      {error && <div className="call-error">{error}</div>}
    </div>
  );
}
