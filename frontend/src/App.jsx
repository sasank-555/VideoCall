import React, { useEffect, useRef, useState } from "react";
import {
  Phone,
  PhoneOff,
  PhoneIncoming,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Monitor,
  Users,
  User,
} from "lucide-react";

export default function App() {
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const pcRef = useRef(null);
  const socketRef = useRef(null);
  const localStreamRef = useRef(null);
  const [callState, setCallState] = useState("idle"); // 'idle', 'calling', 'incoming', 'connected', 'ended'
  const [incomingOffer, setIncomingOffer] = useState(null);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("disconnected");

  useEffect(() => {
    initializeWebRTC();
    return () => {
      cleanup();
    };
  }, []);

  const cleanup = () => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (socketRef.current) {
      socketRef.current.close();
      socketRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
  };

  const initializeWebRTC = async () => {
    try {
      // 1. Create RTCPeerConnection
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });
      pcRef.current = pc;

      // 2. Capture local video
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      localStreamRef.current = stream;

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      // 3. Handle remote video
      pc.ontrack = (event) => {
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = event.streams[0];
        }
      };

      // 4. Handle connection state changes
      pc.onconnectionstatechange = () => {
        setConnectionStatus(pc.connectionState);
        if (pc.connectionState === "connected") {
          setCallState("connected");
        } else if (
          pc.connectionState === "disconnected" ||
          pc.connectionState === "failed"
        ) {
          handleCallEnd();
        }
      };

      // 5. Connect to signaling server
      const socket = new WebSocket("ws://localhost:8080");
      socketRef.current = socket;

      socket.onopen = () => {
        console.log("WebSocket connected");
      };

      socket.onerror = (error) => {
        console.error("WebSocket error:", error);
      };

      // 6. Handle ICE candidates
      pc.onicecandidate = (event) => {
        if (event.candidate && socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              type: "ice-candidate",
              candidate: event.candidate,
            })
          );
        }
      };

      // 7. Handle messages from server
      socket.onmessage = async (event) => {
        const data = JSON.parse(event.data);
        console.log("Received message:", data);

        if (data.type === "offer") {
          console.log("Received offer:", data.offer);
          setIncomingOffer(data.offer);
          setCallState("incoming");
        } else if (data.type === "answer") {
          console.log("Received answer:", data.answer);
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
        } else if (data.candidate) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          } catch (err) {
            console.error("Error adding received ICE candidate", err);
          }
        } else if (data.type === "call-ended") {
          handleCallEnd();
        }
      };
    } catch (error) {
      console.error("Error initializing WebRTC:", error);
    }
  };

  const createOffer = async () => {
    const pc = pcRef.current;
    const socket = socketRef.current;

    if (pc && socket && socket.readyState === WebSocket.OPEN) {
      try {
        setCallState("calling");
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.send(JSON.stringify({ type: "offer", offer }));
        console.log("Offer created and sent:", offer);
      } catch (error) {
        console.error("Error creating offer:", error);
        setCallState("idle");
      }
    } else {
      console.log("PeerConnection or WebSocket not ready");
    }
  };

  const acceptCall = async () => {
    const pc = pcRef.current;
    const socket = socketRef.current;

    if (pc && socket && incomingOffer) {
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.send(JSON.stringify({ type: "answer", answer }));
        console.log("Answer created and sent:", answer);
        setCallState("connected");
        setIncomingOffer(null);
      } catch (error) {
        console.error("Error accepting call:", error);
      }
    }
  };

  const declineCall = () => {
    setCallState("idle");
    setIncomingOffer(null);
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "call-declined" }));
    }
  };

  const endCall = () => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "call-ended" }));
    }
    handleCallEnd();
  };

  const handleCallEnd = () => {
    setCallState("ended");
    setTimeout(() => setCallState("idle"), 2000);
    if (pcRef.current) {
      pcRef.current.close();
    }
    // Reinitialize for next call
    setTimeout(() => {
      initializeWebRTC();
    }, 1000);
  };

  const toggleAudio = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsAudioMuted(!audioTrack.enabled);
      }
    }
  };

  const toggleVideo = () => {
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoOff(!videoTrack.enabled);
      }
    }
  };

  const getCallStatusText = () => {
    switch (callState) {
      case "calling":
        return "Calling...";
      case "incoming":
        return "Incoming call";
      case "connected":
        return "Connected";
      case "ended":
        return "Call ended";
      default:
        return "Ready to call";
    }
  };

  return (
    <div className="w-full h-screen bg-white flex flex-col">
      {/* Clean Header */}
      <div className="bg-white shadow-sm border-b px-6 py-4 w-full">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <h1 className="text-xl font-semibold text-gray-900">Video Call</h1>
          <div className="flex items-center space-x-3">
            <span className="text-sm text-gray-600">{getCallStatusText()}</span>
            <div
              className={`w-2 h-2 rounded-full ${
                connectionStatus === "connected"
                  ? "bg-green-500"
                  : connectionStatus === "connecting"
                  ? "bg-yellow-500"
                  : "bg-gray-400"
              }`}
            ></div>
          </div>
        </div>
      </div>

      {/* Incoming Call Modal */}
      {callState === "incoming" && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 shadow-xl max-w-sm w-full mx-4">
            <div className="text-center">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <PhoneIncoming className="w-8 h-8 text-green-600" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                Incoming Call
              </h3>
              <p className="text-gray-600 mb-6">
                Someone wants to video call you
              </p>

              <div className="flex space-x-3">
                <button
                  onClick={declineCall}
                  className="flex-1 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg font-medium transition-colors"
                >
                  Decline
                </button>
                <button
                  onClick={acceptCall}
                  className="flex-1 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg font-medium transition-colors"
                >
                  Accept
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Video Area */}
      <div className="flex-1 p-4">
        <div className="max-w-4xl mx-auto h-full">
          <div className="relative bg-black rounded-lg overflow-hidden h-full min-h-[500px]">
            {/* Remote Video */}
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />

            {/* No Call State Overlay */}
            {callState !== "connected" && (
              <div className="absolute inset-0 bg-gray-900 flex items-center justify-center">
                <div className="text-center">
                  <div className="w-20 h-20 bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
                    {callState === "calling" ? (
                      <Phone className="w-10 h-10 text-gray-400 animate-pulse" />
                    ) : (
                      <User className="w-10 h-10 text-gray-400" />
                    )}
                  </div>
                  <p className="text-white text-lg mb-2">
                    {callState === "calling"
                      ? "Calling..."
                      : callState === "ended"
                      ? "Call Ended"
                      : "No active call"}
                  </p>
                  <p className="text-gray-400 text-sm">
                    {callState === "calling"
                      ? "Waiting for answer..."
                      : 'Click "Start Call" to begin'}
                  </p>
                </div>
              </div>
            )}

            {/* Local Video (PiP) */}
            <div className="absolute top-4 right-4 w-48 h-36 bg-black rounded-lg overflow-hidden border-2 border-white shadow-lg">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${
                  isVideoOff ? "hidden" : ""
                }`}
              />
              {isVideoOff && (
                <div className="w-full h-full bg-gray-800 flex items-center justify-center">
                  <VideoOff className="w-8 h-8 text-gray-400" />
                </div>
              )}
              <div className="absolute bottom-1 left-1 bg-black/70 text-white text-xs px-2 py-1 rounded">
                You
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="bg-white border-t px-4 py-6">
        <div className="max-w-4xl mx-auto">
          <div className="flex i tems-center justify-center space-x-4">
            {/* Audio Toggle */}
            {(callState === "connected" || callState === "calling") && (
              <button
                onClick={toggleAudio}
                className={`p-3 rounded-full ${
                  isAudioMuted
                    ? "bg-red-500 hover:bg-red-600 text-white"
                    : "bg-gray-200 hover:bg-gray-300 text-gray-700"
                }`}
              >
                {isAudioMuted ? (
                  <MicOff className="w-5 h-5" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </button>
            )}

            {/* Video Toggle */}
            {(callState === "connected" || callState === "calling") && (
              <button
                onClick={toggleVideo}
                className={`p-3 rounded-full ${
                  isVideoOff
                    ? "bg-red-500 hover:bg-red-600 text-white"
                    : "bg-gray-200 hover:bg-gray-300 text-gray-700"
                }`}
              >
                {isVideoOff ? (
                  <VideoOff className="w-5 h-5" />
                ) : (
                  <Video className="w-5 h-5" />
                )}
              </button>
            )}

            {/* Screen Share */}
            {callState === "connected" && (
              <button
                onClick={() => console.log("Screen sharing...")}
                className="p-3 rounded-full bg-gray-200 hover:bg-gray-300 text-gray-700"
              >
                <Monitor className="w-5 h-5" />
              </button>
            )}

            {/* Main Call Button */}
            {callState === "idle" ? (
              <button
                onClick={createOffer}
                className="px-8 py-3 bg-green-500 hover:bg-green-600 text-white rounded-full font-medium flex items-center space-x-2"
              >
                <Phone className="w-5 h-5" />
                <span>Start Call</span>
              </button>
            ) : (
              (callState === "calling" || callState === "connected") && (
                <button
                  onClick={endCall}
                  className="px-8 py-3 bg-red-500 hover:bg-red-600 text-white rounded-full font-medium flex items-center space-x-2"
                >
                  <PhoneOff className="w-5 h-5" />
                  <span>End Call</span>
                </button>
              )
            )}
          </div>

          {/* Status Text */}
          {(isAudioMuted || isVideoOff) && (
            <div className="flex items-center justify-center mt-4 space-x-4">
              {isAudioMuted && (
                <span className="text-sm text-red-600">Microphone muted</span>
              )}
              {isVideoOff && (
                <span className="text-sm text-red-600">Camera off</span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
