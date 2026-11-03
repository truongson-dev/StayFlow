import { expect, it } from 'vitest';
import { ticketRoute, ticketWorkspace } from './ticket-route';

it('tells hotel tickets, Agency tickets and the Agency own list apart', () => {
  expect(ticketRoute('', false)).toEqual({ kind: 'list', own: false });
  expect(ticketRoute('mine', false)).toEqual({ kind: 'list', own: true });
  expect(ticketRoute('', true)).toEqual({ kind: 'list', own: true });
  expect(ticketRoute('h%2F1/t%2F1', false)).toEqual({ kind: 'thread', accommodationId: 'h/1', id: 't/1' });
  expect(ticketRoute('agency/t-1', true)).toEqual({ kind: 'thread', accommodationId: null, id: 't-1' });
});

it('keeps inbox selection and own scope in reloadable routes without changing legacy links', () => {
  expect(ticketWorkspace('inbox', false)).toEqual({ inbox: true, route: { kind: 'list', own: false } });
  expect(ticketWorkspace('inbox/mine', false)).toEqual({ inbox: true, route: { kind: 'list', own: true } });
  expect(ticketWorkspace('inbox', true).route).toEqual({ kind: 'list', own: true });
  expect(ticketWorkspace('inbox/h%2F1/t%2F1', false).route).toEqual({
    kind: 'thread',
    accommodationId: 'h/1',
    id: 't/1',
  });
  expect(ticketWorkspace('inbox/agency/t-1', false).route).toEqual({
    kind: 'thread',
    accommodationId: null,
    id: 't-1',
  });
  expect(ticketWorkspace('hotel/t-1', false).inbox).toBe(false);
});
