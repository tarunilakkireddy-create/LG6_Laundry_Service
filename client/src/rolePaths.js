export function roleHomePath(role) {
  if (role === 'admin') return '/admin';
  if (role === 'delivery') return '/delivery';
  if (role === 'customer') return '/app';
  return '/';
}
