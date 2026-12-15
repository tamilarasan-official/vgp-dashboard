/** Every page / action a role can be given. The owner role always has all of them. */
export const PERMISSIONS = [
  { key: 'overview', label: 'Overview', group: 'Dashboard' },
  { key: 'insights', label: 'Insights, forecast & targets', group: 'Dashboard' },
  { key: 'alerts', label: 'Alerts (bell)', group: 'Dashboard' },
  { key: 'tickets', label: 'Tickets & Rides (Semnox)', group: 'Revenue' },
  { key: 'velocity', label: 'Velocity Arcade (FunSquare)', group: 'Revenue' },
  { key: 'fnb', label: 'Food & Beverage (Petpooja)', group: 'Revenue' },
  { key: 'retail', label: 'Retail (Petpooja)', group: 'Revenue' },
  { key: 'tally.view', label: 'Accounts – view (Tally)', group: 'Revenue' },
  { key: 'tally.upload', label: 'Accounts – upload files', group: 'Revenue' },
  { key: 'crm', label: 'Leads & Calls (Zoho)', group: 'Customers' },
  { key: 'reviews', label: 'Google Reviews', group: 'Customers' },
  { key: 'feedback.view', label: 'Guest Feedback – view', group: 'Customers' },
  { key: 'feedback.upload', label: 'Guest Feedback – upload files', group: 'Customers' },
  { key: 'hr', label: 'Staff & Attendance (greytHR)', group: 'People' },
  { key: 'settings', label: 'Data sources & mappings', group: 'Admin' },
  { key: 'notify', label: 'Alerts & mail settings, targets', group: 'Admin' },
  { key: 'users', label: 'Users & roles', group: 'Admin' },
] as const;

export type Permission = (typeof PERMISSIONS)[number]['key'];
export const PERMISSION_KEYS: string[] = PERMISSIONS.map((p) => p.key);
export const OWNER_ROLE = 'owner';
