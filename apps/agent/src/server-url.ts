const LOCAL_HOSTS = ['localhost', '127.0.0.1', 'host.docker.internal'];

/** El token viaja en cada peticion: sin HTTPS iria en claro por la red. */
export function serverUrl(value: string): string {
  const url = new URL(value);
  const isLocal = LOCAL_HOSTS.includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal)) {
    throw new Error('NETPULSE_URL tiene que ser https://');
  }
  return url.origin;
}
