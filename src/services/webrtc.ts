// WebRTC Peer Connection & Signaling Architecture Layer for SIGNOVA
//
// Client-side WebRTC pipeline:
// 1. RTCPeerConnection initialization with standard STUN servers.
// 2. Transceiver setup for guaranteed audio/video reception even with camera off.
// 3. Local media track management (Audio & Video) with dynamic track replacement.
// 4. Remote media track handling and stream aggregation.
// 5. ICE candidate discovery, queueing, and signaling event dispatch.
// 6. Comprehensive diagnostic logging of all WebRTC/ICE connection states.

export interface WebRTCConfig {
  peerId?: string;
  iceServers?: RTCIceServer[];
  onRemoteStream?: (stream: MediaStream) => void;
  onIceCandidate?: (candidate: RTCIceCandidate) => void;
  onConnectionStateChange?: (state: RTCPeerConnectionState) => void;
  onIceConnectionStateChange?: (state: RTCIceConnectionState) => void;
}

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

export function getIceServers(): RTCIceServer[] {
  const customIce: RTCIceServer[] = [];
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    if (import.meta.env.VITE_STUN_SERVER) {
      customIce.push({ urls: import.meta.env.VITE_STUN_SERVER });
    }
    if (import.meta.env.VITE_TURN_SERVER) {
      customIce.push({
        urls: import.meta.env.VITE_TURN_SERVER,
        username: import.meta.env.VITE_TURN_USERNAME,
        credential: import.meta.env.VITE_TURN_PASSWORD,
      });
    }
  }
  return customIce.length > 0 ? [...customIce, ...DEFAULT_STUN_SERVERS] : DEFAULT_STUN_SERVERS;
}

export class WebRTCManager {
  private peerConnection: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private config: WebRTCConfig;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private peerLabel: string;

  constructor(config: WebRTCConfig = {}) {
    this.config = config;
    this.peerLabel = config.peerId ? `[Peer ${config.peerId}]` : '[WebRTC]';
  }

  public initialize(localStream: MediaStream | null): RTCPeerConnection | null {
    if (typeof window === 'undefined' || !window.RTCPeerConnection) {
      console.warn(`${this.peerLabel} WebRTC RTCPeerConnection is not supported in this environment.`);
      return null;
    }

    if (this.peerConnection) {
      this.close();
    }

    this.localStream = localStream;
    this.remoteStream = new MediaStream();
    this.pendingCandidates = [];

    const iceServers = this.config.iceServers || getIceServers();
    this.peerConnection = new RTCPeerConnection({ iceServers });
    console.log(`${this.peerLabel} RTCPeerConnection created with ${iceServers.length} ICE servers.`);

    // Add local tracks if stream is active
    let addedAudio = false;
    let addedVideo = false;
    if (localStream) {
      localStream.getTracks().forEach((track) => {
        if (this.peerConnection) {
          try {
            this.peerConnection.addTrack(track, localStream);
            if (track.kind === 'audio') addedAudio = true;
            if (track.kind === 'video') addedVideo = true;
            console.log(`${this.peerLabel} Added local ${track.kind} track to peer connection.`);
          } catch (e) {
            console.warn(`${this.peerLabel} Error adding local track`, e);
          }
        }
      });
    }

    // Ensure transceivers exist to receive remote audio & video even if local camera/mic is off
    try {
      if (!addedAudio) {
        this.peerConnection.addTransceiver('audio', { direction: 'sendrecv' });
        console.log(`${this.peerLabel} Added sendrecv audio transceiver.`);
      }
      if (!addedVideo) {
        this.peerConnection.addTransceiver('video', { direction: 'sendrecv' });
        console.log(`${this.peerLabel} Added sendrecv video transceiver.`);
      }
    } catch (e) {
      console.warn(`${this.peerLabel} Error setting up transceivers:`, e);
    }

    // Track remote incoming tracks
    this.peerConnection.ontrack = (event) => {
      console.log(`${this.peerLabel} Remote track received: kind=${event.track.kind}, id=${event.track.id}, readyState=${event.track.readyState}`);

      if (!this.remoteStream) {
        this.remoteStream = new MediaStream();
      }

      event.track.onmute = () => {
        console.log(`${this.peerLabel} Remote track muted: ${event.track.kind}`);
      };
      event.track.onunmute = () => {
        console.log(`${this.peerLabel} Remote track unmuted: ${event.track.kind}`);
      };
      event.track.onended = () => {
        console.log(`${this.peerLabel} Remote track ended: ${event.track.kind}`);
      };

      if (event.streams && event.streams[0]) {
        event.streams[0].getTracks().forEach((track) => {
          if (this.remoteStream && !this.remoteStream.getTracks().some((t) => t.id === track.id)) {
            this.remoteStream.addTrack(track);
          }
        });
      } else if (event.track) {
        if (!this.remoteStream.getTracks().some((t) => t.id === event.track.id)) {
          this.remoteStream.addTrack(event.track);
        }
      }

      // Notify with a fresh MediaStream wrapper so React components detect track changes
      const aggregatedStream = new MediaStream(this.remoteStream.getTracks());
      console.log(`${this.peerLabel} Remote stream attached. Total tracks: ${aggregatedStream.getTracks().length}`);
      if (this.config.onRemoteStream) {
        this.config.onRemoteStream(aggregatedStream);
      }
    };

    // ICE Candidate generation
    this.peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        console.log(`${this.peerLabel} ICE candidate generated: ${event.candidate.candidate.substring(0, 48)}…`);
        if (this.config.onIceCandidate) {
          this.config.onIceCandidate(event.candidate);
        }
      } else {
        console.log(`${this.peerLabel} ICE gathering complete.`);
      }
    };

    // Peer connection state
    this.peerConnection.onconnectionstatechange = () => {
      const state = this.peerConnection?.connectionState || 'closed';
      console.log(`${this.peerLabel} Peer connection state changed to: ${state}`);
      if (this.config.onConnectionStateChange) {
        this.config.onConnectionStateChange(state);
      }
    };

    // ICE connection state
    this.peerConnection.oniceconnectionstatechange = () => {
      const iceState = this.peerConnection?.iceConnectionState || 'closed';
      console.log(`${this.peerLabel} ICE connection state changed to: ${iceState}`);
      if (this.config.onIceConnectionStateChange) {
        this.config.onIceConnectionStateChange(iceState);
      }
    };

    return this.peerConnection;
  }

  // Update or attach local tracks dynamically
  public updateLocalStream(newStream: MediaStream | null): void {
    this.localStream = newStream;
    if (!this.peerConnection || !newStream) return;

    const currentSenders = this.peerConnection.getSenders();
    newStream.getTracks().forEach((newTrack) => {
      const existingSender = currentSenders.find(
        (s) => s.track && s.track.kind === newTrack.kind
      );
      if (existingSender) {
        existingSender.replaceTrack(newTrack).catch((e) => {
          console.warn(`${this.peerLabel} Failed to replace track dynamically`, e);
        });
      } else {
        try {
          this.peerConnection?.addTrack(newTrack, newStream);
          console.log(`${this.peerLabel} Added new ${newTrack.kind} track to peer connection.`);
        } catch (e) {
          console.warn(`${this.peerLabel} Failed to add track dynamically`, e);
        }
      }
    });
  }

  // Create an SDP Offer for remote peer
  public async createOffer(): Promise<RTCSessionDescriptionInit | null> {
    if (!this.peerConnection) return null;
    try {
      const offer = await this.peerConnection.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      });
      await this.peerConnection.setLocalDescription(offer);
      console.log(`${this.peerLabel} Offer created and set as local description.`);
      return offer;
    } catch (e) {
      console.error(`${this.peerLabel} Failed to create WebRTC offer`, e);
      return null;
    }
  }

  // Handle an incoming SDP Offer from remote peer
  public async handleRemoteOffer(
    offer: RTCSessionDescriptionInit,
    isPolite: boolean = true
  ): Promise<RTCSessionDescriptionInit | null> {
    if (!this.peerConnection) return null;
    try {
      console.log(`${this.peerLabel} Handling remote offer, current signalingState=${this.peerConnection.signalingState}`);

      if (this.peerConnection.signalingState !== 'stable') {
        if (!isPolite) {
          console.warn(`${this.peerLabel} Impolite peer ignoring colliding offer.`);
          return null;
        }
        console.log(`${this.peerLabel} Polite peer rolling back to accept remote offer.`);
        await Promise.all([
          this.peerConnection.setLocalDescription({ type: 'rollback' }),
          this.peerConnection.setRemoteDescription(new RTCSessionDescription(offer)),
        ]);
      } else {
        await this.peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
      }

      await this.flushPendingCandidates();
      const answer = await this.peerConnection.createAnswer();
      await this.peerConnection.setLocalDescription(answer);
      console.log(`${this.peerLabel} Answer created and set as local description.`);
      return answer;
    } catch (e) {
      console.error(`${this.peerLabel} Failed to handle remote offer and create answer`, e);
      return null;
    }
  }

  // Handle an incoming SDP Answer
  public async handleRemoteAnswer(answer: RTCSessionDescriptionInit): Promise<void> {
    if (!this.peerConnection) return;
    try {
      console.log(`${this.peerLabel} Handling remote answer.`);
      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
      await this.flushPendingCandidates();
      console.log(`${this.peerLabel} Remote answer set successfully.`);
    } catch (e) {
      console.error(`${this.peerLabel} Failed to set remote description answer`, e);
    }
  }

  // Add received ICE candidate from signaling channel (or queue if remote description isn't set yet)
  public async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.peerConnection) return;

    if (!this.peerConnection.remoteDescription || !this.peerConnection.remoteDescription.type) {
      console.log(`${this.peerLabel} Queuing ICE candidate (remote description not set yet).`);
      this.pendingCandidates.push(candidate);
      return;
    }

    try {
      await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
      console.log(`${this.peerLabel} Added remote ICE candidate.`);
    } catch (e) {
      console.error(`${this.peerLabel} Failed to add remote ICE candidate`, e);
    }
  }

  private async flushPendingCandidates(): Promise<void> {
    if (!this.peerConnection || !this.peerConnection.remoteDescription) return;
    if (this.pendingCandidates.length > 0) {
      console.log(`${this.peerLabel} Flushing ${this.pendingCandidates.length} queued ICE candidates.`);
    }
    while (this.pendingCandidates.length > 0) {
      const candidate = this.pendingCandidates.shift();
      if (candidate) {
        try {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (e) {
          console.warn(`${this.peerLabel} Error flushing queued ICE candidate`, e);
        }
      }
    }
  }

  // Replace video track for Screen Sharing or Camera switching
  public async replaceVideoTrack(newTrack: MediaStreamTrack | null): Promise<void> {
    if (!this.peerConnection) return;
    try {
      const senders = this.peerConnection.getSenders();
      const videoSender = senders.find((s) => s.track && s.track.kind === 'video');
      if (videoSender) {
        await videoSender.replaceTrack(newTrack);
        console.log(`${this.peerLabel} Replaced video track with ${newTrack ? newTrack.id : 'null'}`);
      }
    } catch (e) {
      console.error(`${this.peerLabel} Failed to replace video track in WebRTC`, e);
    }
  }

  // Clean teardown
  public close(): void {
    console.log(`${this.peerLabel} Closing peer connection.`);
    if (this.peerConnection) {
      this.peerConnection.close();
      this.peerConnection = null;
    }
    if (this.remoteStream) {
      this.remoteStream.getTracks().forEach((t) => t.stop());
      this.remoteStream = null;
    }
    this.pendingCandidates = [];
    this.localStream = null;
  }
}
