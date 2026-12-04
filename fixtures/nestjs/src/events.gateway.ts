import {
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server } from 'ws';

@WebSocketGateway({ path: '/events' })
export class EventsGateway {
  @WebSocketServer()
  server: Server;

  @SubscribeMessage('booking')
  handleBooking(@MessageBody() data: unknown) {
    return { event: 'booking', data };
  }
}
