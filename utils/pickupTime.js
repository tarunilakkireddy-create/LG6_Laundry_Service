const PICKUP_TIMEZONE_OFFSET = '+05:30';

function pickupStartsAt(slotDate, startTime) {
    const date = new Date(slotDate);
    if (Number.isNaN(date.getTime()) ||
        typeof startTime !== 'string' ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) {
        return null;
    }
    const day = date.toISOString().slice(0, 10);
    return new Date(`${day}T${startTime}:00${PICKUP_TIMEZONE_OFFSET}`);
}

module.exports = { pickupStartsAt };
