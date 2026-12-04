import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-cart',
  template: `
    <h1>Your cart</h1>
    <p>{{ items().length }} items</p>
  `,
})
export class CartComponent {
  readonly items = signal<string[]>([]);
}
