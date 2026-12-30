import { describe, expect, it } from 'vitest';
import { parseContact } from './postContacts';

describe('parseContact', () => {
  it('keeps the stored contact when contact_info is missing or null', () => {
    expect(parseContact({})).toEqual({ action: 'keep' });
    expect(parseContact({ contact_type: 'phone', contact_info: null })).toEqual({ action: 'keep' });
  });

  it('clears on an empty or blank string', () => {
    expect(parseContact({ contact_info: '  ' })).toEqual({ action: 'clear' });
  });

  it('trims and defaults the type to kakao', () => {
    expect(parseContact({ contact_info: ' id1 ' })).toEqual({
      action: 'save',
      contact: { contact_type: 'kakao', contact_info: 'id1' },
    });
  });

  it.each([
    [{ contact_info: 123 }],
    [{ contact_info: 'x'.repeat(101) }],
    [{ contact_info: 'id', contact_type: 'email' }],
  ])('rejects invalid input %#', (body) => {
    expect(parseContact(body).action).toBe('invalid');
  });
});
