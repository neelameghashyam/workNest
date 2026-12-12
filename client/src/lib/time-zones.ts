export const ownZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const timeZones = [...new Set([ownZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].map(
  (zone) => ({
    value: zone,
    label: zone.replaceAll('_', ' '),
  }),
);
