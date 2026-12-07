import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  template: `
    <header class="topnav">
      <a routerLink="/" class="brand">💼 Squad Clash</a>
      <nav>
        <a routerLink="/codex">Codex</a>
        <a routerLink="/pool">Ghost pool</a>
      </nav>
    </header>
    <router-outlet />
  `,
})
export class App {}
