module.exports = {
  name: 'reports',
  description: 'Sales and reconciliation reports (JSON / XML / CSV content negotiation)',
  requires: ['checkout', 'payments'],
  routes: [{ path: '/api/reports', router: require('./routes') }],
};
