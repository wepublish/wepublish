export const trailingSlashRedirect = ({ pathname, search }: URL) => {
  if (pathname.startsWith('//')) {
    return null;
  }

  if (pathname.includes('//')) {
    return `${pathname.replace(/\/{2,}/g, '/')}${search}`;
  }

  if (pathname === '/' || !pathname.endsWith('/')) {
    return null;
  }

  return `${pathname.slice(0, -1)}${search}`;
};
