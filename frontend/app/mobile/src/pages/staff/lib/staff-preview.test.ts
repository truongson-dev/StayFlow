import { describe, expect, it } from 'vitest';
import { staffActivityPageSchema, staffPageSchema } from '@repo/entities/staff';
import { developmentStaffActivities, developmentStaffPage } from './staff-preview';

describe('development staff preview', () => {
  it('provides valid staff and applies the screen filters', () => {
    const page = developmentStaffPage('hotel', { active: true, name: 'Lan' });

    expect(staffPageSchema.parse(page).items.map((staff) => staff.name)).toEqual(['Nguyễn Ngọc Lan']);
  });

  it('provides valid recent activities', () => {
    const page = developmentStaffActivities('hotel', 'staff', { size: 2 });

    expect(staffActivityPageSchema.parse(page).items).toHaveLength(2);
  });
});
