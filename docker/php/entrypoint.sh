#!/bin/sh
set -e

# Make sure Apache can write uploads into the bind-mounted storage folder.
mkdir -p /var/www/html/api/storage/uploads
# (chmod instead of chown so files stay owned by you on the host)
chmod -R a+rwX /var/www/html/api/storage 2>/dev/null || true

# Create schema, default items, dev accounts and demo data (idempotent).
if [ "$APP_ENV" = "dev" ]; then
  php /var/www/html/api/bin/dev-setup.php || echo "dev-setup failed (see above), continuing"
fi

exec docker-php-entrypoint "$@"
