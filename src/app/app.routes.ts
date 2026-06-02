import { Routes } from '@angular/router';
import { VideoCallComponent } from './video-call/video-call.component';

export const routes: Routes = [
  { path: '', component: VideoCallComponent },
  { path: '**', redirectTo: '' }
];