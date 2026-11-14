import { describe, expect, it } from 'vitest';
import { canSwitchOwnerAccommodation, resolveOwnerAccommodationId } from './owner-accommodation';

const hotels = [
  { id: 'demo', ownerId: 'owner' },
  { id: 'second', ownerId: 'owner' },
  { id: 'foreign', ownerId: 'another-owner' },
];

describe('Owner accommodation resolution', () => {
  it('opens the sole owned hotel when the production build has no configured id', () => {
    expect(resolveOwnerAccommodationId([hotels[0]!, hotels[2]!], 'owner', '', '')).toBe('demo');
  });
  it('keeps a configured hotel only when the account owns it', () => {
    expect(resolveOwnerAccommodationId(hotels, 'owner', 'second', '')).toBe('second');
    expect(resolveOwnerAccommodationId(hotels, 'owner', 'foreign', '')).toBe('');
  });
  it('uses an explicit owned selection and refuses foreign selections', () => {
    expect(resolveOwnerAccommodationId(hotels, 'owner', 'demo', 'second')).toBe('second');
    expect(resolveOwnerAccommodationId(hotels, 'owner', '', 'foreign')).toBe('');
  });
  it('requires selection for multiple properties and does not invent a property for an empty list', () => {
    expect(resolveOwnerAccommodationId(hotels, 'owner', '', '')).toBe('');
    expect(resolveOwnerAccommodationId([], 'owner', 'demo', 'demo')).toBe('');
  });
});

describe('Owner hotel switch from the plan gate', () => {
  it("is hidden for a single hotel and offered from two, counting only the Owner's own hotels", () => {
    expect(canSwitchOwnerAccommodation([hotels[0]!], 'owner', '')).toBe(false);
    expect(canSwitchOwnerAccommodation([hotels[0]!, hotels[2]!], 'owner', '')).toBe(false);
    expect(canSwitchOwnerAccommodation([hotels[0]!, hotels[1]!], 'owner', '')).toBe(true);
    expect(canSwitchOwnerAccommodation([], 'owner', '')).toBe(false);
  });
  it('is hidden when the build pins one of the Owner hotels, because clearing the selection would resolve back to it', () => {
    expect(resolveOwnerAccommodationId(hotels, 'owner', 'second', '')).toBe('second');
    expect(canSwitchOwnerAccommodation(hotels, 'owner', 'second')).toBe(false);
    // A configured id the account does not own pins nothing.
    expect(resolveOwnerAccommodationId(hotels, 'owner', 'foreign', '')).toBe('');
    expect(canSwitchOwnerAccommodation(hotels, 'owner', 'foreign')).toBe(true);
  });
});
