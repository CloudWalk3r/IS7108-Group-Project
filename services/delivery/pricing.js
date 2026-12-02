const PRICING = {
  currency: 'LKR',
  baseFee: 150,
  includedKm: 2,
  perKm: 50,
  maxDistanceKm: 25,
  prepMinutes: 20,
  minutesPerKm: 4,
};

// Simulated tracking runs fast so a full delivery fits in a few minutes.
const TIMELINE_SECONDS = {
  PICKED_UP: 30,
  ON_THE_WAY: 50,
  deliveredBase: 80,
  deliveredPerKm: 8,
  deliveredMax: 180,
};

// Set DELIVERY_AUTO_ADVANCE=false to let only riders move deliveries forward.
const AUTO_ADVANCE = process.env.DELIVERY_AUTO_ADVANCE !== 'false';

const STATUS_ORDER = ['ASSIGNED', 'PICKED_UP', 'ON_THE_WAY', 'DELIVERED'];
const MIN_PROGRESS = { ASSIGNED: 0, PICKED_UP: 35, ON_THE_WAY: 60, DELIVERED: 100 };

const RIDERS = [
  { name: 'Kasun Perera', phone: '+94 77 123 4567', vehicle: 'Motorbike BEQ-4521' },
  { name: 'Nimal Fernando', phone: '+94 71 234 5678', vehicle: 'Motorbike BHG-7810' },
  { name: 'Ishara Silva', phone: '+94 76 345 6789', vehicle: 'Scooter BIK-1209' },
  { name: 'Tharindu Jayasinghe', phone: '+94 70 456 7890', vehicle: 'Motorbike BFD-3345' },
];

/** Great-circle distance between two coordinates (haversine formula), in km. */
function distanceKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function quote(from, to) {
  // Roads are longer than straight lines; 1.3 is a common approximation.
  const km = Math.round(distanceKm(from, to) * 1.3 * 10) / 10;
  const extraKm = Math.max(0, km - PRICING.includedKm);
  const fee = Math.ceil((PRICING.baseFee + extraKm * PRICING.perKm) / 10) * 10;
  return {
    distanceKm: km,
    deliverable: km <= PRICING.maxDistanceKm,
    fee,
    currency: PRICING.currency,
    etaMinutes: Math.round(PRICING.prepMinutes + km * PRICING.minutesPerKm),
  };
}

function laterStatus(a, b) {
  return STATUS_ORDER.indexOf(a) >= STATUS_ORDER.indexOf(b) ? a : b;
}

/**
 * Current status = the further of (time-based simulation, last rider update).
 * Derived on every read instead of background timers, so it survives restarts.
 */
function trackingState(delivery, now = Date.now()) {
  if (delivery.status === 'CANCELLED') return { status: 'CANCELLED', progress: 0, secondsRemaining: 0 };

  const elapsed = (now - new Date(delivery.createdAt).getTime()) / 1000;
  const deliveredAt = Math.min(TIMELINE_SECONDS.deliveredBase + delivery.distanceKm * TIMELINE_SECONDS.deliveredPerKm, TIMELINE_SECONDS.deliveredMax);

  let timeStatus = 'ASSIGNED';
  if (AUTO_ADVANCE) {
    if (elapsed >= deliveredAt) timeStatus = 'DELIVERED';
    else if (elapsed >= TIMELINE_SECONDS.ON_THE_WAY) timeStatus = 'ON_THE_WAY';
    else if (elapsed >= TIMELINE_SECONDS.PICKED_UP) timeStatus = 'PICKED_UP';
  }
  const status = laterStatus(timeStatus, delivery.riderStatus || 'ASSIGNED');

  const timeProgress = AUTO_ADVANCE ? Math.round((elapsed / deliveredAt) * 100) : 0;
  const progress = status === 'DELIVERED' ? 100 : Math.min(99, Math.max(MIN_PROGRESS[status], timeProgress));
  const fraction = progress / 100;
  const riderLocation = {
    lat: +(delivery.pickup.lat + (delivery.dropoff.lat - delivery.pickup.lat) * fraction).toFixed(5),
    lng: +(delivery.pickup.lng + (delivery.dropoff.lng - delivery.pickup.lng) * fraction).toFixed(5),
  };
  const secondsRemaining = status === 'DELIVERED' ? 0 : Math.max(0, Math.round(deliveredAt * (1 - fraction)));
  return { status, progress, riderLocation, secondsRemaining };
}

module.exports = { PRICING, RIDERS, STATUS_ORDER, distanceKm, quote, trackingState };
