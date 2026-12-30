import { EventEmitter } from 'node:events';
import type { ConfirmChannel, Options } from 'amqplib';
import { ConfirmedChannel } from './confirmed-channel.js';

type Confirm = (error: Error | null) => void;

class FakeChannel extends EventEmitter {
  readonly published: { exchange: string; key: string; options: Options.Publish }[] = [];
  confirm: Confirm = () => {};

  publish(exchange: string, key: string, _: Buffer, options: Options.Publish, confirm: Confirm) {
    this.published.push({ exchange, key, options });
    this.confirm = confirm;
    return true;
  }
}

const event = {
  id: 'event-1',
  routingKey: 'task.created',
  payload: new Uint8Array([1]),
  traceId: 'a'.repeat(32),
};

describe('ConfirmedChannel', () => {
  let channel: FakeChannel;
  let confirmed: ConfirmedChannel;

  beforeEach(() => {
    channel = new FakeChannel();
    confirmed = new ConfirmedChannel(channel as unknown as ConfirmChannel);
  });

  it('publishes as the contract requires and resolves on confirmation', async () => {
    const publication = confirmed.publish(event);
    channel.confirm(null);
    await expect(publication).resolves.toBeUndefined();

    expect(channel.published).toEqual([
      {
        exchange: 'taskflow.events',
        key: 'task.created',
        options: {
          persistent: true,
          mandatory: true,
          messageId: 'event-1',
          contentType: 'application/x-protobuf',
          type: 'task.created',
          correlationId: 'a'.repeat(32),
        },
      },
    ]);
  });

  it('publishes an event stored before trace ids without one', async () => {
    const publication = confirmed.publish({ ...event, traceId: null });
    channel.confirm(null);
    await publication;
    expect(channel.published[0]?.options).not.toHaveProperty('correlationId');
  });

  it('fails when the message was returned, even though it is confirmed', async () => {
    const publication = confirmed.publish(event);
    channel.emit('return', { properties: { messageId: 'event-1' } });
    channel.confirm(null);
    await expect(publication).rejects.toThrow('No queue is bound');

    // The retry starts clean once the queue is bound.
    const retry = confirmed.publish(event);
    channel.confirm(null);
    await expect(retry).resolves.toBeUndefined();
  });

  it('fails when the broker rejects the message', async () => {
    const publication = confirmed.publish(event);
    channel.confirm(new Error('message nacked'));
    await expect(publication).rejects.toThrow('message nacked');
  });
});
