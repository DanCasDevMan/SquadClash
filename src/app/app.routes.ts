import { Routes } from '@angular/router';
import { Home } from './pages/home';
import { Play } from './pages/play';
import { Codex } from './pages/codex';
import { GhostPage } from './pages/ghost';
import { Pool } from './pages/pool';

export const routes: Routes = [
  { path: '', component: Home, title: 'Squad Clash' },
  { path: 'play', component: Play, title: 'Squad Clash — Run' },
  { path: 'ghost', component: GhostPage, title: 'Squad Clash — Challenge' },
  { path: 'codex', component: Codex, title: 'Squad Clash — Codex' },
  { path: 'pool', component: Pool, title: 'Squad Clash — Ghost pool' },
  { path: '**', redirectTo: '' },
];
