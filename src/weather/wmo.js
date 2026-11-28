// WMO weather interpretation codes (as used by Open-Meteo)
const T = {
  0: ['Clear sky', '☀️', 'clear'], 1: ['Mainly clear', '🌤️', 'clear'], 2: ['Partly cloudy', '⛅', 'cloudy'], 3: ['Overcast', '☁️', 'overcast'],
  45: ['Fog', '🌫️', 'fog'], 48: ['Depositing rime fog', '🌫️', 'fog'],
  51: ['Light drizzle', '🌦️', 'drizzle'], 53: ['Drizzle', '🌦️', 'drizzle'], 55: ['Dense drizzle', '🌧️', 'drizzle'],
  56: ['Freezing drizzle', '🌧️', 'drizzle'], 57: ['Dense freezing drizzle', '🌧️', 'drizzle'],
  61: ['Light rain', '🌦️', 'rain'], 63: ['Rain', '🌧️', 'rain'], 65: ['Heavy rain', '🌧️', 'rain'],
  66: ['Freezing rain', '🌧️', 'rain'], 67: ['Heavy freezing rain', '🌧️', 'rain'],
  71: ['Light snow', '🌨️', 'snow'], 73: ['Snow', '🌨️', 'snow'], 75: ['Heavy snow', '❄️', 'snow'], 77: ['Snow grains', '🌨️', 'snow'],
  80: ['Rain showers', '🌦️', 'rain'], 81: ['Heavy showers', '🌧️', 'rain'], 82: ['Violent showers', '⛈️', 'rain'],
  85: ['Snow showers', '🌨️', 'snow'], 86: ['Heavy snow showers', '❄️', 'snow'],
  95: ['Thunderstorm', '⛈️', 'storm'], 96: ['Thunderstorm, hail', '⛈️', 'storm'], 99: ['Severe thunderstorm, hail', '⛈️', 'storm'],
};
export function wmo(code) {
  const e = T[code] || ['Unknown', '❔', 'clear'];
  return { label: e[0], icon: e[1], kind: e[2] };
}
export function nightIcon(code, isDay) {
  if (isDay) return wmo(code).icon;
  if (code <= 1) return '🌙';
  if (code === 2) return '☁️';
  return wmo(code).icon;
}
export function aqiLabel(aqi) {
  if (aqi == null) return ['—', '#888'];
  if (aqi <= 50) return ['Good', '#5bbd6a'];
  if (aqi <= 100) return ['Moderate', '#d9c34a'];
  if (aqi <= 150) return ['Unhealthy (sensitive)', '#e8913a'];
  if (aqi <= 200) return ['Unhealthy', '#e0533d'];
  if (aqi <= 300) return ['Very unhealthy', '#9b4bb5'];
  return ['Hazardous', '#7e2236'];
}
