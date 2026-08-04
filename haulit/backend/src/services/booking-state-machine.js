/**
 * Booking status state machine.
 *
 * Keeping this as one explicit map (rather than scattering "if status ==="
 * checks across controllers) means there is exactly one place that can ever
 * answer "is this transition legal" — which is also exactly the property
 * that keeps escrow release safe (see escrow.service.js): a booking can only
 * ever reach 'completed' by walking this graph, never by a client setting a
 * status field directly.
 */
const TRANSITIONS = {
  requested: ['accepted', 'cancelled'],
  accepted: ['en_route_to_pickup', 'cancelled'],
  en_route_to_pickup: ['arrived_at_pickup', 'cancelled'],
  arrived_at_pickup: ['loaded', 'cancelled'],
  loaded: ['in_transit'],
  in_transit: ['arrived_at_dropoff'],
  arrived_at_dropoff: ['completed', 'disputed'],
  completed: ['disputed'], // within the dispute window only — enforced by the caller
  cancelled: [],
  disputed: [],
};

// Which role is allowed to *drive* each transition (who can call the action).
// 'system' = triggered by server-side logic only (e.g. the auto-release job),
// never directly reachable via an API call.
const TRANSITION_ACTOR = {
  accepted: 'mover',
  en_route_to_pickup: 'mover',
  arrived_at_pickup: 'mover',
  loaded: 'mover',
  in_transit: 'mover',
  arrived_at_dropoff: 'mover',
  completed: 'customer', // customer confirms delivery — this is what triggers escrow release
  cancelled: 'customer_or_mover',
  disputed: 'customer_or_mover',
};

function canTransition(from, to) {
  return Boolean(TRANSITIONS[from] && TRANSITIONS[from].includes(to));
}

function actorFor(to) {
  return TRANSITION_ACTOR[to];
}

function isTerminal(status) {
  return TRANSITIONS[status] && TRANSITIONS[status].length === 0;
}

module.exports = { TRANSITIONS, canTransition, actorFor, isTerminal };
