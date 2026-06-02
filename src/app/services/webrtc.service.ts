import { Injectable } from '@angular/core';
import { io, Socket } from 'socket.io-client';

@Injectable({ providedIn: 'root' })
export class WebrtcService {
  private socket!: Socket;
  private peerConnection: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream = new MediaStream();
  private roomId = '';
  private userId = '';

  private readonly config: RTCConfiguration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  };

  async initializeLocalStream(): Promise<MediaStream> {
    if (this.localStream) return this.localStream;

    this.localStream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    });

    return this.localStream;
  }

  getRemoteStream(): MediaStream {
    return this.remoteStream;
  }

  getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  connectSocket(
    serverUrl: string,
    roomId: string,
    userId: string,
    onStatus: (message: string) => void
  ): void {
    this.roomId = roomId;
    this.userId = userId;

    this.socket = io(serverUrl, {
      transports: ['websocket']
    });

    this.socket.on('connect', () => {
      onStatus('Connected to signaling server');
      console.debug('[webrtc] socket connected', { id: this.socket.id });
      this.socket.emit('join-room', { roomId: this.roomId, userId: this.userId });
    });

    this.socket.on('waiting', () => {
      onStatus('Waiting for another user to join...');
    });

    this.socket.on('room-full', () => {
      onStatus('Room is full. Only 2 users allowed.');
    });

    this.socket.on('ready', async ({ shouldCreateOffer }: { shouldCreateOffer: boolean }) => {
      onStatus('Another user joined. Preparing connection...');
      console.debug('[webrtc] ready event', { shouldCreateOffer });
      await this.createPeerConnection(onStatus);

      if (shouldCreateOffer) {
        await this.createOffer(onStatus);
      }
    });

    this.socket.on('offer', async ({ sdp }: { sdp: RTCSessionDescriptionInit }) => {
      console.debug('[webrtc] received offer');
      await this.createPeerConnection(onStatus);

      if (!this.peerConnection) return;

      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await this.peerConnection.createAnswer();
      await this.peerConnection.setLocalDescription(answer);

      this.socket.emit('answer', {
        roomId: this.roomId,
        sdp: answer
      });

      onStatus('Received offer and sent answer');
    });

    this.socket.on('answer', async ({ sdp }: { sdp: RTCSessionDescriptionInit }) => {
      console.debug('[webrtc] received answer');
      if (!this.peerConnection) return;

      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(sdp));
      onStatus('Call connected successfully');
    });

    this.socket.on('ice-candidate', async ({ candidate }: { candidate: RTCIceCandidateInit }) => {
      console.debug('[webrtc] received ice-candidate', { candidate });
      if (!this.peerConnection || !candidate) return;
      try {
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('[webrtc] addIceCandidate failed', err);
      }
    });

    this.socket.on('user-left', () => {
      onStatus('Other user left the room');

      this.remoteStream.getTracks().forEach((track) => {
        this.remoteStream.removeTrack(track);
      });

      this.peerConnection?.close();
      this.peerConnection = null;
    });
  }

  private async createPeerConnection(onStatus: (message: string) => void): Promise<void> {
    if (this.peerConnection) return;

    const stream = await this.initializeLocalStream();
    this.peerConnection = new RTCPeerConnection(this.config);

    stream.getTracks().forEach((track) => {
      this.peerConnection?.addTrack(track, stream);
    });

    this.peerConnection.ontrack = (event) => {
      console.debug('[webrtc] ontrack event', { event });

      // Prefer provided streams if available
      if (event.streams && event.streams.length > 0) {
        event.streams[0].getTracks().forEach((track) => {
          const alreadyExists = this.remoteStream.getTracks().some((t) => t.id === track.id);
          if (!alreadyExists) {
            this.remoteStream.addTrack(track);
          }
        });
      } else if ((event as any).track) {
        // Fallback for browsers that provide track directly
        const track = (event as any).track as MediaStreamTrack;
        const alreadyExists = this.remoteStream.getTracks().some((t) => t.id === track.id);
        if (!alreadyExists) {
          this.remoteStream.addTrack(track);
        }
      }

      onStatus('Remote stream received');
    };

    this.peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        this.socket.emit('ice-candidate', {
          roomId: this.roomId,
          candidate: event.candidate
        });
      }
    };

    this.peerConnection.onconnectionstatechange = () => {
      onStatus(`Connection state: ${this.peerConnection?.connectionState ?? 'unknown'}`);
    };
  }

  private async createOffer(onStatus: (message: string) => void): Promise<void> {
    if (!this.peerConnection) return;

    const offer = await this.peerConnection.createOffer();
    await this.peerConnection.setLocalDescription(offer);

    this.socket.emit('offer', {
      roomId: this.roomId,
      sdp: offer
    });

    onStatus('Offer created and sent');
  }

  toggleAudio(enabled: boolean): void {
    this.localStream?.getAudioTracks().forEach((track) => {
      track.enabled = enabled;
    });
  }

  toggleVideo(enabled: boolean): void {
    this.localStream?.getVideoTracks().forEach((track) => {
      track.enabled = enabled;
    });
  }

  leaveRoom(): void {
    this.socket?.emit('leave-room', {
      roomId: this.roomId,
      userId: this.userId
    });

    this.socket?.disconnect();

    this.peerConnection?.close();
    this.peerConnection = null;

    this.localStream?.getTracks().forEach((track) => track.stop());
    this.localStream = null;

    this.remoteStream.getTracks().forEach((track) => {
      this.remoteStream.removeTrack(track);
    });
  }
}