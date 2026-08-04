import { useEffect, useRef, useState } from 'react';
import client from '../api/client';
import { getSocket } from '../api/socket';

/**
 * Watches the device's GPS and POSTs a throttled stream of pings for an
 * active booking. Throttled two ways — whichever fires first wins — to
 * keep this cheap on mobile data and battery:
 *   - at most one ping every MIN_INTERVAL_MS
 *   - only if the device has moved more than MIN_DISTANCE_M since the last ping
 */
const MIN_INTERVAL_MS = 8000;
const MIN_DISTANCE_M = 20;

function distanceMeters(a, b) {
  if (!a || !b) return Infinity;
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export function useGeolocationPing(bookingId, enabled) {
  const [error, setError] = useState(null);
  const [lastSent, setLastSent] = useState(null);
  const lastSentRef = useRef({ position: null, at: 0 });

  useEffect(() => {
    if (!enabled || !bookingId) return undefined;
    if (!('geolocation' in navigator)) {
      setError('This device does not support location services.');
      return undefined;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const point = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const now = Date.now();
        const { position: lastPos, at } = lastSentRef.current;
        const movedEnough = distanceMeters(lastPos, point) >= MIN_DISTANCE_M;
        const enoughTimePassed = now - at >= MIN_INTERVAL_MS;

        if (!lastPos || movedEnough || enoughTimePassed) {
          lastSentRef.current = { position: point, at: now };
          client
            .post(`/tracking/${bookingId}/ping`, {
              lat: point.lat,
              lng: point.lng,
              speedKmh: pos.coords.speed != null ? pos.coords.speed * 3.6 : null,
              heading: pos.coords.heading,
            })
            .then(() => setLastSent(point))
            .catch((err) => setError(err.message));
        }
      },
      (err) => setError(err.message),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [bookingId, enabled]);

  return { error, lastSent };
}

/**
 * Joins the Socket.IO room for a booking and exposes the latest event of
 * each type. The server only allows joining rooms for bookings the caller
 * actually owns (see backend sockets/index.js), so no extra auth check
 * is needed here.
 */
export function useBookingSocket(bookingId) {
  const [location, setLocation] = useState(null);
  const [bookingUpdate, setBookingUpdate] = useState(null);
  const [paymentUpdate, setPaymentUpdate] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!bookingId) return undefined;
    const socket = getSocket();

    const onConnect = () => {
      setConnected(true);
      socket.emit('join-booking', bookingId);
    };
    const onLocation = (payload) => setLocation(payload);
    const onBookingUpdate = (payload) => setBookingUpdate(payload);
    const onPaymentUpdate = (payload) => setPaymentUpdate(payload);
    const onDisconnect = () => setConnected(false);

    socket.on('connect', onConnect);
    socket.on('location:update', onLocation);
    socket.on('booking:update', onBookingUpdate);
    socket.on('payment:update', onPaymentUpdate);
    socket.on('disconnect', onDisconnect);

    if (socket.connected) onConnect();

    return () => {
      socket.emit('leave-booking', bookingId);
      socket.off('connect', onConnect);
      socket.off('location:update', onLocation);
      socket.off('booking:update', onBookingUpdate);
      socket.off('payment:update', onPaymentUpdate);
      socket.off('disconnect', onDisconnect);
    };
  }, [bookingId]);

  return { location, bookingUpdate, paymentUpdate, connected };
}
