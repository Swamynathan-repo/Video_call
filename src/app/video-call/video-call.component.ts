import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { WebrtcService } from '../services/webrtc.service';

@Component({
  selector: 'app-video-call',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './video-call.component.html',
  styleUrl: './video-call.component.css'
})
export class VideoCallComponent implements AfterViewInit, OnDestroy {
  @ViewChild('localVideo') localVideoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('remoteVideo') remoteVideoRef!: ElementRef<HTMLVideoElement>;

  roomId = 'demo-room';
  userId = `user-${Math.floor(Math.random() * 10000)}`;
  signalingServerUrl = 'http://localhost:3000';
  status = 'Ready to join';
  joined = false;
  audioEnabled = true;
  videoEnabled = true;

  constructor(private readonly webrtcService: WebrtcService) {}

  ngAfterViewInit(): void {
    this.remoteVideoRef.nativeElement.srcObject = this.webrtcService.getRemoteStream();
  }

  async joinRoom(): Promise<void> {
    if (!this.roomId.trim()) {
      this.status = 'Please enter a room ID';
      return;
    }

    try {
      const localStream = await this.webrtcService.initializeLocalStream();

      this.localVideoRef.nativeElement.srcObject = localStream;
      this.localVideoRef.nativeElement.muted = true;
      this.localVideoRef.nativeElement.play().catch((e) => console.warn('local play failed', e));

      this.webrtcService.connectSocket(
        this.signalingServerUrl,
        this.roomId.trim(),
        this.userId,
        (message) => {
          this.status = message;
          this.remoteVideoRef.nativeElement.srcObject = this.webrtcService.getRemoteStream();
          // Attempt to play the remote video (may be required on some browsers)
          this.remoteVideoRef.nativeElement.play().catch((e) => console.warn('remote play failed', e));
        }
      );

      this.joined = true;
    } catch (error) {
      console.error(error);
      this.status = 'Could not access camera/microphone. Allow permission and retry.';
    }
  }

  toggleAudio(): void {
    this.audioEnabled = !this.audioEnabled;
    this.webrtcService.toggleAudio(this.audioEnabled);
  }

  toggleVideo(): void {
    this.videoEnabled = !this.videoEnabled;
    this.webrtcService.toggleVideo(this.videoEnabled);
  }

  leaveRoom(): void {
    this.webrtcService.leaveRoom();
    this.localVideoRef.nativeElement.srcObject = null;
    this.remoteVideoRef.nativeElement.srcObject = null;
    this.joined = false;
    this.status = 'Left room';
    this.audioEnabled = true;
    this.videoEnabled = true;
  }

  ngOnDestroy(): void {
    this.webrtcService.leaveRoom();
  }
}