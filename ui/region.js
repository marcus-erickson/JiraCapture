function region(start, end, display, width, height) {
  const x = value => Math.round(Math.max(0, Math.min(width, value)) * display.w / width);
  const y = value => Math.round(Math.max(0, Math.min(height, value)) * display.h / height);
  return {
    x: display.x + Math.min(x(start.x), x(end.x)),
    y: display.y + Math.min(y(start.y), y(end.y)),
    w: Math.abs(x(start.x) - x(end.x)),
    h: Math.abs(y(start.y) - y(end.y))
  };
}

function elapsed(accumulated, started, now) {
  return accumulated + (started === null ? 0 : now - started);
}

if (typeof module !== "undefined") module.exports = {region, elapsed};
